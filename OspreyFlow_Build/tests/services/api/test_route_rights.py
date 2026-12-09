"""Every route names the right it needs (`06_DECISIONS.md` ADR-112), and every right is refused both
ways: the right without the case level, and the case level without the right.

`ROUTE_RIGHTS` below is the table, written here as the test's own data: a route added without a right,
or with a right other than this table's, fails `test_every_route_names_the_right_the_table_gives_it`
(the same shape as `test_investigation_levels.py`'s table). `None` is a decision, not an omission:
any signed-in person, the case level still applying — reference catalogues, the case list, health.
"""

from __future__ import annotations

import asyncio
import re
from collections.abc import Iterator
from typing import Any

import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
from services.api.config import PostgresConfig
from services.api.investigations import AccessLevel, InvestigationStore

from schemas.domain import Principal
from schemas.rights import Right
from tests.conftest import default_claims, sign_token
from tests.services.api.case_dataset import dataset_for, give_case_its_dataset

# endpoint name -> right value (None = any signed-in person; the case level still applies)
ROUTE_RIGHTS = {
    "create_investigation": "create_case",
    "list_datasets_route": None,
    "create_dataset_route": "edit_pipelines",
    "create_composite_route": "edit_pipelines",
    # ADR-143 Amendment 2 decision 5: a drawn dataset, made with its case.
    "make_drawn_dataset": "create_case",
    # A dataset's domain model (ADR-112 Amendment 6, L3.1b), behind the dataset's own gate.
    "read_dataset_model": "edit_target_model",
    # B1 (ADR-140 Amendment 24, draft): the dataset's own ontology, behind the map's right and gate.
    "read_dataset_ontology": "edit_pipelines",
    "read_dataset_access": "edit_pipelines",
    # ADR-003 Amendment 2 (rulings R6 and R22): the database commands view.
    "read_store_commands": "read_store_commands",
    "open_dataset_model_draft": "edit_target_model",
    "save_dataset_model_draft": "edit_target_model",
    "discard_dataset_model_draft": "edit_target_model",
    "dataset_model_impact": "edit_target_model",
    "make_dataset_model_live": "edit_target_model",
    "revert_dataset_model": "edit_target_model",
    # IS2c1: the model's versions (ADR-152 X6), behind the dataset's own gate as the model read is.
    "read_dataset_model_versions": "edit_target_model",
    # IS2c2: a dataset's own reference lists, made without a Make live (ADR-152 X6), and read, behind the dataset's gate.
    "create_dataset_reference_list": "edit_target_model",
    "read_dataset_reference_lists": "edit_target_model",
    # ADR-140 Amendment 9 decision 4: Studio › Releases, behind the dataset's own gate; export also
    # asks publish_pipelines, import edit_pipelines (each route names both).
    "export_dataset_release": "edit_target_model",
    "import_dataset_release": "edit_target_model",
    # IS6a: a dataset's run order, behind the dataset's own gate; read and save both need edit_pipelines.
    "read_dataset_run_order": "edit_pipelines",
    "save_dataset_run_order": "edit_pipelines",
    # IS6b1 (ADR-141 Amendment 4 item 2): a whole-dataset load, started from a case with Run now's
    # rights (run_pipelines; the Loader role is that right; the case at editor level).
    "start_dataset_load": "run_pipelines",
    # IS6b2 (Amendment 4 item 8): its report, read under the dataset's own gate with the dataset map's right.
    "list_dataset_loads": "edit_pipelines",
    "dataset_provenance_route": "edit_pipelines",
    "read_dataset_load": "edit_pipelines",
    # ADR-141 (phase 10): owned externally, the run API, the quota bar and Operations' figures.
    "read_pipeline_owned_externally": "schedule_pipelines",
    "mark_pipeline_owned_externally": "schedule_pipelines",
    "clear_pipeline_owned_externally": "schedule_pipelines",
    # A service identity's routes: no person's right, since no person calls them; the client's
    # grant is the pipeline's own (`owned_externally_by`), checked in the route.
    "start_external_run_route": None,
    "read_external_run": None,
    "read_pipeline_quota": "run_pipelines",
    "operations_runs": "operate_schedules",
    "set_run_quota": "administer_system",
    "case_datasets_route": None,
    "set_case_datasets_route": "work_cases",
    "list_investigations": None,
    "set_tab_state": None,
    "rename_investigation": "work_cases",
    "remove_investigation": "remove_case",
    "get_investigation_access": None,
    # The G4 fixes (R100): the case's access history is a case read, `investigate`'s.
    "get_investigation_access_history": "investigate",
    "get_investigation": None,
    # ADR-144: case views, behind the case's level; saving, sharing and deleting work the case.
    # R103 (the owner, 6 December 2026): reading one asks investigate too, as the case's graph does.
    "list_case_views": "investigate",
    "save_case_view": "investigate",
    "open_case_view": "investigate",
    "share_case_view": "investigate",
    "delete_case_view": "investigate",
    # R68 (the owner, 4 December 2026): the working set as the reader may see it, as the stream is:
    # every reader of the case's graph reads it. R103 (6 December): that reader holds investigate.
    "working_set_members": "investigate",
    # ADR-151: the cap's third choice. Starting one works the case (Editor, as `expand`); reading one
    # back asks investigate as opening a view does (R103).
    "start_batch_expansion": "investigate",
    "get_batch_expansion": "investigate",
    # ADR-143 decisions 4 to 7 (L3.3): boards, behind the case's level; reading needs investigate,
    # drawing needs submit_data at Editor (R94, R127 Q3; FC8: each item drawn is submitted data). A drawing with no case also
    # needs create_case, which
    # it names first.
    "list_boards": "investigate",
    "make_board": "submit_data",
    "open_board": "investigate",
    "share_board": "submit_data",
    "delete_board": "submit_data",
    "declare_drawn_item": "submit_data",
    "draw_link": "submit_data",
    "move_board_items": "submit_data",
    "edit_drawn_item": "submit_data",
    "withdraw_drawn_item": "submit_data",
    "board_match_suggestions": "investigate",
    "decide_board_match": "submit_data",
    # FC8 part 2 (R94): *Same as…* on the board, submitted data like any drawn link.
    "board_same_as": "submit_data",
    "place_on_board": "submit_data",
    "attach_evidence": "submit_data",
    "analysis_link_route": "submit_data",
    "upload_drawn_picture": "submit_data",
    "choose_drawn_picture": "submit_data",
    "board_pictures": "investigate",
    "board_picture_file": "investigate",
    "list_drawn_watches": "investigate",
    # R94 (FS1; the draft ADR-143 Amendment 10): each submitted item's state. Listing a case's is a
    # case read; verifying or rejecting one there needs verify_submitted at Editor; Load data's
    # queue of verified items, and rejecting one from it, need merge_submitted.
    "list_submissions_route": "investigate",
    "verify_submission_route": "verify_submitted",
    "reject_submission_route": "verify_submitted",
    "submissions_queue_route": "merge_submitted",
    "reject_queued_submission_route": "merge_submitted",
    "merge_submitted_route": "merge_submitted",
    # ADR-143 decisions 8 and 10 (L3.4): promoting at the case's Author level with
    # promote_to_dataset; the Studio's Analyst promotions behind the dataset's gate and
    # review_promotions; a removed case's layer merged or deleted by one of the dataset's Authors
    # (ADR-145 Amendment 4 decision 3: owning needs no Studio right; the route asks it), or deleted
    # by an administrator.
    # FC8 (R127 Q3): the board's Promote sheet and its POST are gone; a promotion in flight is still read and decided.
    "list_board_promotions": "investigate",
    "list_dataset_promotions": "review_promotions",
    "promotion_details": "review_promotions",
    "decide_promotion": "review_promotions",
    "removed_case_layers": None,
    "open_layer_merge": "investigate",
    "read_layer_merge": None,
    "merge_removed_case_layer": "investigate",
    "cancel_layer_merge": "investigate",
    "delete_removed_case_layer": "investigate",
    "dry_run_delete_removed_case_layer": "investigate",
    "admin_delete_removed_case_layer": "administer_system",
    # ADR-143 Amendment 3 decision 2 (L3.9): a drawn dataset merged into another by an Author of the
    # target holding merge_datasets, every step of it; the target's Author level asked by the route.
    "drawn_merge_targets": "merge_datasets",
    "drawn_merge_sheet": "merge_datasets",
    "drawn_merge_dry_run": "merge_datasets",
    "merge_drawn_dataset": "merge_datasets",
    "start_a_drawing": "create_case",
    "seed": "investigate",
    "expand": "investigate",
    "links_among_route": "investigate",
    "add_by_identifiers_route": "investigate",
    "add_by_ids_route": "investigate",
    "expand_preview": "investigate",
    "remove_nodes": "investigate",
    "get_resolution_threshold_route": "investigate",
    "set_resolution_threshold_route": "investigate",
    # C-2309: Confirm on a scored SAME_AS alone; a new same-as is the board's (`board_same_as`).
    "link_resolution_route": "resolve_entities",
    "split_resolution_route": "resolve_entities",
    "explain_resolution_route": "investigate",
    "compute_metric_route": "run_analysis",
    "run_extraction_route": "extract_files",
    "list_extraction_candidates_route": "extract_files",
    "reject_extraction_candidate_route": "extract_files",
    "get_dossier_document_route": "investigate",
    "confirm_node_route": "confirm_inferred",
    "mark_node_for_suppression": "edit_graph",
    "unmark_node_for_suppression": "edit_graph",
    "list_suppression_marks": "investigate",
    "retract_node_route": "confirm_inferred",
    "get_investigation_history": "investigate",
    "restore_history_step": "investigate",
    "search_route": "investigate",
    "suggest_route": "investigate",
    "explore_counts_route": "investigate",
    "explore_most_connected_route": "investigate",
    "explore_busiest_links_route": "investigate",
    "explore_busiest_days_route": "investigate",
    "explore_groups_route": "investigate",
    "explore_whats_new_route": "investigate",
    "explore_starter_questions_route": "investigate",
    "explore_starter_run_route": "investigate",
    "shared_contacts_route": "investigate",
    "shared_pair_canvas_route": "investigate",
    "patterns_preview_route": "investigate",
    "ask_to_search_route": "ask_model",  # ADR-129 decision 2
    "patterns_run_route": "investigate",
    "patterns_save_route": "investigate",
    "patterns_list_route": "investigate",
    "patterns_load_route": "investigate",
    "create_hotlist_route": "keep_watches",
    "list_hotlists_route": "keep_watches",
    "check_hotlist_route": "keep_watches",  # R53: how many values an entry would match
    "set_hotlist_audience_route": "keep_watches",  # ADR-133 ruling 3
    "save_judgement_route": "record_assessment",
    "list_judgements_route": "investigate",
    "change_link_route": "edit_graph",
    "case_link_types_route": "investigate",
    # ADR-143 decision 9 (L3.5): the Analyst's `propose_types`, never with `accept_types`.
    # A case's own link-type proposal and withdrawal went with FC8 part 2: a new kind is the board's (`draw_link`).
    "promotable_link_types_route": "investigate",
    # The Studio's Model tab decides them, behind the dataset's gate (ADR-090 Amendment 4).
    "list_model_proposals": "accept_types",
    "accept_model_proposal": "accept_types",
    "decline_model_proposal": "accept_types",
    "list_link_type_proposals_route": "manage_ontology",
    "promote_link_type_route": "manage_ontology",
    "reject_link_type_route": "manage_ontology",
    "retire_link_type_route": "manage_ontology",
    "link_history_route": "investigate",
    "link_ends_route": "investigate",
    "item_documents_route": "investigate",
    # FC4 (C-2135; ADR-112 Amendment 15): one item's provenance, a case read, `investigate`'s.
    "item_provenance_route": "investigate",
    "list_link_events_route": "investigate",
    "extract_email_route": "extract_files",
    "read_document_route": "investigate",
    "designate_in_document_route": "extract_files",
    "upload_document_route": "extract_files",
    "document_file_route": "investigate",
    "set_entity_picture_route": "edit_graph",
    "remove_entity_picture_route": "edit_graph",
    "entity_pictures_route": "investigate",
    "entity_picture_file_route": "investigate",
    "extract_document_route": "extract_files",
    "reject_document_candidate_route": "extract_files",
    # FC10 (R94; C-0529): a finding placed on the placer's board is a board write (`_DRAWS`, as `declare_drawn_item`).
    "place_document_finding_route": "submit_data",
    "ask_question_route": "ask_model",
    # ADR-098 Amendment 7: what a question would read, and the engine that would answer it.
    "will_read_route": "ask_model",
    "list_questions_route": "investigate",
    "accept_question_candidate_route": "extract_files",
    "reject_question_candidate_route": "extract_files",
    "show_emails_as_documents_route": "extract_files",
    "accept_email_candidate_route": "extract_files",
    "reject_email_candidate_route": "extract_files",
    "list_link_notes_route": "investigate",
    "add_link_note_route": "edit_graph",
    "edit_link_note_route": "edit_graph",
    "remove_link_note_route": "edit_graph",
    # ADR-128 decision 3: the brief is read by anyone who may read the case, edited by its Author.
    "get_case_brief_route": "investigate",
    # R97 (FS5): the case's purpose and questions, read as the brief is, changed by its Author.
    "get_case_purpose_route": "investigate",
    "set_case_purpose_route": "work_cases",
    "add_case_question_route": "work_cases",
    "edit_case_question_route": "work_cases",
    "remove_case_question_route": "work_cases",
    "set_case_question_status_route": "work_cases",
    # R96, R97 (FS2): the case's dossiers, read with `investigate` (a Reports viewer reads published
    # versions only, R100), changed with `record_assessment`, as the assessments they fold in.
    "list_dossiers_route": "investigate",
    "read_dossier_route": "investigate",
    "dossier_versions_route": "investigate",
    "compare_dossier_route": "investigate",
    "start_dossier_route": "record_assessment",
    "add_dossier_item_route": "record_assessment",
    "cite_dossier_route": "record_assessment",
    "set_dossier_comment_route": "record_assessment",
    "use_dossier_version_route": "record_assessment",
    "take_out_dossier_entry_route": "record_assessment",
    "add_dossier_gap_route": "record_assessment",
    "remove_dossier_gap_route": "record_assessment",
    "set_dossier_conclusion_route": "record_assessment",
    "close_dossier_route": "record_assessment",
    "set_dossier_question_route": "record_assessment",
    "restore_dossier_route": "record_assessment",
    # FS3: saved results, read with `investigate`, saved and cited with `record_assessment`.
    "list_results_route": "investigate",
    "read_result_route": "investigate",
    "save_result_route": "record_assessment",
    "cite_result_route": "record_assessment",
    # FS4 (R98): publishing a closed dossier's version, withdrawing it and reopening are record_assessment;
    # reading what was published is read_reports, as packs' are.
    "publish_dossier_route": "record_assessment",
    "withdraw_dossier_version_route": "record_assessment",
    "reopen_dossier_route": "record_assessment",
    "list_published_dossiers_route": "read_reports",
    "read_published_dossier_route": "read_reports",
    # FS6 (R99, R100): the report canvas, as the dossiers: a draft read with `investigate` and changed with
    # `record_assessment`; what was published read with `read_reports`.
    "list_reports_route": "investigate",
    "read_report_route": "investigate",
    "start_report_route": "record_assessment",
    "set_report_title_route": "record_assessment",
    "add_report_block_route": "record_assessment",
    "change_report_block_route": "record_assessment",
    "move_report_block_route": "record_assessment",
    "order_report_block_route": "record_assessment",
    "remove_report_block_route": "record_assessment",
    "tidy_report_route": "record_assessment",
    "publish_report_route": "record_assessment",
    "withdraw_report_version_route": "record_assessment",
    "list_published_reports_route": "read_reports",
    "read_published_report_route": "read_reports",
    # FS7: the case's History, read as the step history is.
    "get_case_history_route": "investigate",
    "set_brief_priority_route": "work_cases",
    "add_brief_requirement_route": "work_cases",
    "edit_brief_requirement_route": "work_cases",
    "remove_brief_requirement_route": "work_cases",
    "set_brief_requirement_status_route": "work_cases",
    "attach_to_brief_requirement_route": "work_cases",
    "detach_from_brief_requirement_route": "work_cases",
    "save_gap_route": "record_assessment",
    "list_gaps_route": "investigate",
    "save_assumption_route": "record_assessment",
    "list_assumptions_route": "investigate",
    "submit_export_route": "export",
    "list_exports_route": "read_export_ledger",
    "create_monitor_route": "keep_watches",
    "list_monitors_route": "keep_watches",
    # ADR-146 decision 4 (G16): a watched pattern's own schedule. (The inbox's two routes went in
    # L2.10, decision 1.)
    "set_monitor_schedule": "keep_watches",
    "open_alert_at_address": "read_alert_queue",
    "paths_route": "investigate",
    "connections_route": "investigate",
    "resolve_now_route": "resolve_entities",
    # C249, L06: what became of a matching job, in words; a reader of reports (run reports).
    "resolution_job_status_route": "read_reports",
    "readiness_route": None,
    "liveness_route": None,
    # The API's OpenAPI document (`03_CONDUIT_MIDDLEWARE.md` §3.0a; GDS remediation O1): behind
    # sign-in as every `/v1` route is, and no right beyond it, as the ontology below.
    "openapi_document_route": None,
    "get_ontology_route": None,
    "get_map_providers_route": None,
    "get_map_tile_route": None,
    "get_map_local_source_route": None,
    # ADR-147 Amendment 1 (P4): the map's place search over the case's gazetteer, as its other searches.
    "map_place_search_route": "investigate",
    # ADR-147 Amendment 2 (the owner's ruling 6): a case's gazetteers, read as the place search is;
    # added to or removed from a dataset by the right that loads into it (the review of P5, item 6).
    "case_gazetteers_route": "investigate",
    "add_dataset_gazetteer_route": "run_pipelines",
    "remove_dataset_gazetteer_route": "run_pipelines",
    "build_basemap_route": "manage_geospatial",
    "verify_map_route": "manage_geospatial",
    "histogram_route": "investigate",
    "case_events_list_route": "investigate",
    "case_event_holders_route": "investigate",
    "cross_filter_route": "investigate",
    "first_seen_route": "investigate",
    "geo_bins_route": "investigate",
    "sightings_route": "investigate",
    # 0.7.5 piece 6 (R30): who was near an incident, and seen together.
    "near_incidents_route": "investigate",
    "seen_together_route": "investigate",
    "geometries_route": "investigate",
    # ADR-112 Amendment 11 (WP part A, M3): a site plan is added and pinned with Add site plans; its grid writes the graph.
    "create_site": "add_site_plans",
    "list_sites": "investigate",
    "get_site": "investigate",
    "get_site_image": "investigate",
    "set_site_control_points": "add_site_plans",
    # C-0137b: a held PDF plan's page chosen (Add a site, step 2).
    "choose_site_plan_page": "add_site_plans",
    "set_site_grid": "edit_graph",
    "list_connectors": None,
    "list_domain_packs": None,
    "get_handling_scheme_route": None,
    "get_yardstick_route": None,
    # ADR-143 decision 11: the deployment's grading scheme, as the yardstick.
    "get_grading_scheme_route": None,
    "list_ingest_source_files": "add_ingest_files",
    # ADR-140 Amendment 4: connections and registered sources, on dataset routes.
    "list_ingest_connections": "add_ingest_files",
    "list_admin_connections": "administer_system",
    # 0.7.5 lane B2 (FC13; R101): Admin › Menu, the rights by place (Manage people), and its order (Administer system).
    "menu_route": "manage_people",
    "change_menu_route": "manage_people",
    "menu_order_route": "administer_system",
    # R89 (ADR-145 Amendment 21): Admin › Organisation and units.
    "list_units_route": "manage_people",
    "add_unit_route": "manage_organisation",  # ADR-145 Amendment 25 (R126)
    "remove_unit_route": "manage_organisation",  # C3 (R101)
    # R90: Admin › Cases, and a person's "What <name> can reach".
    "admin_cases_route": "administer_system",
    "person_reach_route": "manage_people",
    # The owner's answer to Q2 (ADR-052 Amendment 14): Admin › Dashboards chooses each one's cases.
    "read_dashboard_route": "manage_dashboards",
    "dashboard_cases_route": "manage_dashboards",
    "choose_dashboard_cases_route": "manage_dashboards",
    "add_admin_connection": "administer_system",
    "list_dataset_source_files": "add_ingest_files",
    "list_dataset_sources": "add_ingest_files",
    "register_dataset_source": "add_ingest_files",
    "get_dataset_source": "add_ingest_files",
    "get_dataset_source_profile": "add_ingest_files",
    "get_dataset_source_lineage": "add_ingest_files",
    "edit_dataset_source_governance": "edit_pipelines",
    # ADR-140 Amendment 19: a source's declared default marking, a source approver's.
    "set_dataset_source_default_marking": "publish_pipelines",
    "pause_source_refresh": "schedule_pipelines",
    "resume_source_refresh": "schedule_pipelines",
    # ADR-140 Amendment 13: the screening-list connector, subscriptions by id, a dataset's lists.
    "read_connector_source": "add_ingest_files",
    "test_admin_connection": "administer_system",
    "list_deployment_lists": "load_screening_lists",
    "add_deployment_list": "load_screening_lists",
    "refresh_deployment_list": "load_screening_lists",
    "list_deployment_list_imports": "load_screening_lists",
    "set_deployment_list_schedule": "load_screening_lists",
    "dataset_list_subscriptions": "add_ingest_files",
    "subscribe_dataset_to_list": "add_ingest_files",
    "unsubscribe_dataset_from_list": "add_ingest_files",
    "offered_reference_lists": "edit_pipelines",
    "import_dataset_own_list": "add_ingest_files",
    "upload_ingest_source_file": "add_ingest_files",
    "create_studio_recipe_draft": "edit_pipelines",
    "update_studio_recipe_draft": "edit_pipelines",
    "update_studio_recipe_pipeline": "edit_pipelines",
    # ADR-140 decision 3 (phase 8): Show YAML and its save; Check SQL behind the expert right.
    "get_studio_recipe_pipeline_yaml": "edit_pipelines",
    "update_studio_recipe_pipeline_yaml": "edit_pipelines",
    "check_studio_recipe_sql": "write_sql_transforms",
    "get_studio_recipe_draft": "edit_pipelines",
    "list_studio_recipe_drafts": "edit_pipelines",
    "get_studio_recipe_profile": "edit_pipelines",
    "list_transforms": None,
    "update_studio_recipe_row_template": "edit_pipelines",
    "get_studio_recipe_sample_row": "edit_pipelines",
    "preview_studio_recipe_staging": "edit_pipelines",
    "preview_studio_recipe_element_handling": "edit_pipelines",
    "verify_studio_recipe": "verify_pipelines",
    "preview_studio_recipe_graph": "verify_pipelines",
    # ADR-133 decision 6, stage (d): the "Checks on load" step, an engineer's (D1).
    "read_load_checks": "edit_pipelines",
    "set_load_checks": "edit_pipelines",
    "list_studio_recipe_registry": "edit_pipelines",
    "publish_studio_recipe": "publish_pipelines",
    "update_studio_recipe_schedule": "schedule_pipelines",
    "create_studio_recipe_version": "edit_pipelines",
    "run_studio_recipe": "run_pipelines",
    "trace_ownership_route": "trace_ownership",
    "ownership_canvas": "trace_ownership",
    "kyc_status_route": "trace_ownership",
    "neighbourhood_risk_route": "trace_ownership",
    "read_case_report": "read_reports",
    "list_embedded_dashboards": "read_reports",
    "embedded_dashboard_guest_token": "read_reports",
    # ADR-113 decision 7: building, saving and reading trends is run_analysis.
    "trend_options_route": "run_analysis",
    "preview_trend": "run_analysis",
    "save_trend": "run_analysis",
    "list_trends": "run_analysis",
    "trend_figures": "run_analysis",
    "delete_trend": "run_analysis",
    "read_report_feed": "read_report_feed",
    "read_alert_queue": "read_alert_queue",
    "read_alert_queue_counts": "read_alert_queue",
    "explain_alert": "read_alert_queue",
    "claim_alert": "triage_alerts",
    "release_alert": "triage_alerts",
    "dispose_alert": "triage_alerts",
    # ADR-133 decision 7, stage (d): a second member approves (or sends back) a high-severity close.
    "approve_alert_close": "triage_alerts",
    "send_back_alert_close": "triage_alerts",
    "alert_canvas": "triage_alerts",
    "assign_alert": "triage_alerts",  # ADR-133 stage (a)
    # ADR-146 Amendment 1: *Suppress until…*, the team lead's; decision 8: the teams a rule may go to.
    "suppress_alert": "triage_alerts",
    "read_alert_teams": "read_alert_queue",
    # ADR-146 decision 5: *What raises alerts*, counted from the reader's own queue.
    "read_alert_sources": "read_alert_queue",
    # ADR-146 decision 7: *Raise an alert…*, from the Glass's query results and selection bar.
    "raise_an_alert": "investigate",
    "read_alert_assignees": "triage_alerts",
    "list_typology_rules": "read_alert_queue",
    "deploy_typology_rule": "deploy_rules",
    "retire_typology_rule": "deploy_rules",
    # ADR-133 decision 7, stage (d): maker–checker — approving, rejecting and changing a rule need
    # the deployer's right (and, for a whole-deployment rule, the administrator's too, in the
    # route); reading a rule's versions and its schedule is the case team's, as reading rules is.
    "approve_rule_change": "deploy_rules",
    "reject_rule_change": "deploy_rules",
    "change_rule_sentence": "deploy_rules",
    "read_rule_versions": "read_alert_queue",
    "read_rule_schedule": "read_alert_queue",
    # ADR-146 decision 3 (L2.11a): a rule's files exported as the rules are read; imported as a
    # draft is written, by a rule author (ADR-112 Amendment 5).
    "export_rule_standard_file": "read_alert_queue",
    "import_rule_standard_files": "author_rules",
    # ADR-146 Amendment 9 (the S4 review's M2): the draft's own parts in words, at the draft's right.
    "compile_rule_sentence": "read_alert_queue",
    "read_rule_sentence": "investigate",
    "preview_rule_sentence": "investigate",
    "deploy_rule_sentence": "deploy_rules",
    # ADR-146 decision 3 (L2.11): the rule editor writes drafts and tests under author_rules; making
    # one live is deploy_rules; the draft is read as the rules are.
    "list_rule_datasets": "author_rules",
    "save_new_rule_draft": "author_rules",
    "save_rule_draft": "author_rules",
    # ADR-146 Amendment 9 decision 4 (R113, part 5): a rule over several items drafted from a saved pattern.
    "save_new_pattern_rule_draft": "author_rules",
    "save_pattern_rule_draft": "author_rules",
    "read_rule_draft": "read_alert_queue",
    "test_rule_draft": "author_rules",
    "make_rule_live": "deploy_rules",
    # ADR-139: installation-wide influencers by maker–checker; the case's reads and its Author's
    # override are investigation (the case level applying).
    "list_strength_influencers_route": "manage_strength_influencers",
    "propose_strength_influencers_route": "manage_strength_influencers",
    "approve_strength_influencers_route": "manage_strength_influencers",
    "send_back_strength_influencers_route": "manage_strength_influencers",
    "case_strength_influencers_route": "investigate",
    "set_case_strength_influencers_route": "investigate",
    "connection_strength_route": "investigate",
    "rarity_route": "investigate",
    "list_screening_lists": "read_alert_queue",
    "manage_screening_lists": "load_screening_lists",
    "subscribe_screening_list": "load_screening_lists",
    "refresh_screening_list_route": "load_screening_lists",
    # ADR-133 Amendment 3 item 4, stage (d): a list's refresh schedule.
    "set_screening_list_schedule": "load_screening_lists",
    "read_rule_audit": "read_rule_audit",
    "list_held_rows": "read_held_rows",
    "release_held_rows_route": "decide_held_rows",
    "reject_held_rows": "decide_held_rows",
    "issue_ws_ticket": None,
    # SE8c: the page service's own report of a sign-in or sign-out. `None` names no person's right
    # (none exists for it): the route's gate is `page_service_only`, a client check, not a right:
    # the bearer token must resolve to a person (401 if not), and must have been issued to the page
    # service's own client (`azp`, `appid` on Entra ID v1.0), or every caller is the same 403.
    # Held by `test_sign_in_events_ingress.py`, not by this table.
    "record_session_event": None,
    "my_rights_route": None,
    # ADR-148 Amendment 8: the caller's own principal as resolved, which the Glass shows.
    "me_route": None,
    # FC16 (R100): the caller's own Welcome flag, read and marked by the principal's id alone; every signed-in person's, its
    # access cases in `test_welcome_seen_route_store.py`.
    "my_welcome_route": None,
    "mark_my_welcome_seen_route": None,
    # L2.7 (ADR-145 decision 11, A2): the reader's own Needs you; each half gated by what it lists
    # (`needs_you.py`), its access cases in `test_needs_you.py`.
    "my_needs_you_route": None,
    # ADR-135 decision 5: the engines an analyst may choose; any signed-in person, never a key.
    "model_engines_route": None,
    # ADR-136: the same within a case (its datasets' egress), the case's Viewer level applying.
    "case_model_engines_route": None,
    "list_people_route": "manage_people",
    "set_person_roles_route": "manage_people",
    # ADR-114 Amendment 5 (B4b)
    "invite_person_route": "manage_people",
    # ADR-148 Amendment 8: on Entra ID sign-in, a person added by object id.
    "add_person_by_object_id_route": "manage_people",
    "sign_in_kind_route": "manage_people",
    "guest_sign_in_route": "manage_people",
    "set_guest_sign_in_route": "manage_people",
    "dashboards_sign_in_kind_route": "manage_dashboards",
    "set_person_access_route": "manage_people",
    "disable_person_route": "manage_people",
    "enable_person_route": "manage_people",
    "reset_person_sign_in_route": "manage_people",
    "remove_person_route": "manage_people",
    "list_organisation_arrivals_route": "manage_people",
    "link_organisation_account_route": "manage_people",
    "list_demo_packs_route": "administer_system",
    "list_dashboards_route": "manage_dashboards",
    "register_dashboard_route": "manage_dashboards",
    "remove_dashboard_route": "manage_dashboards",
    "system_status_route": "administer_system",
    # ADR-135 Amendment 2, ADR-112 Amendment 7: Admin › Models.
    "models_admin_view_route": "manage_models",
    "models_admin_history_route": "manage_models",
    "models_admin_edit_engine_route": "manage_models",
    "models_admin_remove_engine_route": "manage_models",
    "models_admin_defaults_route": "manage_models",
    "models_admin_ask_route": "manage_models",
    "models_admin_set_key_route": "manage_models",
    "models_admin_remove_key_route": "manage_models",
    "models_admin_test_route": "manage_models",
    # ADR-135 Amendment 3 (P2), missed from this table at P2's merge: added in P3.
    "models_admin_limits_route": "manage_models",
    "models_admin_usage_route": "manage_models",
    # ADR-135 Amendment 14: the check before Add, its Add and its Cancel, the only way an engine is
    # added (the owner's ruling 18).
    "models_admin_check_route": "manage_models",
    "models_admin_add_checked_route": "manage_models",
    "models_admin_cancel_check_route": "manage_models",
    # ADR-152 Amendment 6 (AD4a1): Admin › Themes. The read answers with no sign-in at all (point
    # 7; `test_principal_free_routes.py` tells it from a signed-in-only route); the change needs
    # administer_system.
    "get_appearance_route": None,
    "put_appearance_route": "administer_system",
    # AD4a2: the logo, read before sign-in as the appearance is; set and removed by administer_system.
    "get_appearance_logo_route": None,
    "put_appearance_logo_route": "administer_system",
    "delete_appearance_logo_route": "administer_system",
    # ADR-147 (P3): Admin › Maps.
    "maps_admin_view_route": "manage_geospatial",
    "maps_admin_history_route": "manage_geospatial",
    # Admin › Maps' site plans (WP part A, M2).
    "admin_site_plans_route": "manage_geospatial",
    "admin_remove_site_plan_route": "manage_geospatial",
    "maps_admin_add_provider_route": "manage_geospatial",
    "maps_admin_edit_provider_route": "manage_geospatial",
    "maps_admin_remove_provider_route": "manage_geospatial",
    "maps_admin_set_key_route": "manage_geospatial",
    "maps_admin_remove_key_route": "manage_geospatial",
    "maps_admin_default_route": "manage_geospatial",
    "maps_admin_areas_route": "manage_geospatial",
    "maps_admin_schedule_route": "manage_geospatial",
    "maps_admin_prefetch_route": "manage_geospatial",
    # R105 (ADR-147 Amendment 7): a tile server added from osprey.yaml's approved list, by its id.
    "maps_admin_add_approved_route": "manage_geospatial",
    # ADR-136 decision 2: every dataset's egress, set by an administrator alone, audited.
    "admin_datasets_route": "administer_system",
    # ADR-145 Amendment 4 decision 7: Admin › System's *Dataset owners may be*.
    "read_dataset_owner_setting": "administer_system",
    "set_dataset_owner_setting": "administer_system",
    # ADR-145 decisions 9 and 10 (L2.6): Admin › Audit, and Operations' ageing and its N days.
    "read_audit_section": "read_audit",
    "read_audit_section_rules": "read_audit",
    "read_audit_section_models": "read_audit",
    "read_operations_ageing": "operate_schedules",
    "set_promotion_alert_days": "operate_schedules",
    "set_dataset_egress_route": "administer_system",
    # ADR-145 decision 8 and Amendment 4 decision 6; ADR-143 Amendment 2 decision 1 (L2.4 part 2,
    # missing from this table at its merge: this module is outside the offline `make test`).
    "admin_dataset_authors_route": "administer_system",
    "admin_dataset_cases_route": "administer_system",
    "change_dataset_owners_route": "administer_system",
    "layer_action_dry_run_route": "administer_system",
    "set_dataset_promotion_policy_route": "administer_system",
    # ADR-145 decisions 6 and 7 and Amendment 5 (L2.5): roles, teams, the People rows, Disable….
    "list_roles_route": "manage_people",
    "create_role_route": "manage_people",
    "change_role_route": "manage_people",
    "role_versions_route": "manage_people",
    "make_team_route": "manage_people",
    "set_team_lead_route": "manage_people",
    "set_team_cover_route": "manage_people",
    "people_rows_route": "manage_people",
    "disable_plan_route": "manage_people",
    # L3.8: what a person owns that the case lane keeps, which Disable… lists (ADR-145 A4).
    "person_ownership_route": "manage_people",
    # R90: Admin › Cases' Change Author, on administer_system (the owner's answer, 5 December).
    "name_an_author_route": "administer_system",
    # R90: the case's Author hands it over from Case settings.
    "hand_over_case_route": "work_cases",
    # The access pages review M1: who may be the Author, for Hand over and Change Author.
    "author_candidates_route": "work_cases",
    "admin_author_candidates_route": "administer_system",
    "list_schedules_route": "operate_schedules",
    "schedule_runs_route": "operate_schedules",
    "pause_schedule_route": "operate_schedules",
    "resume_schedule_route": "operate_schedules",
    "data_feeds_route": "read_data_feeds",
    "run_schedule_now_route": "operate_schedules",
    "change_schedule_route": "operate_schedules",
    "schedule_preview_route": "schedule_pipelines",
    "pause_recipe_schedule": "schedule_pipelines",
    "resume_recipe_schedule": "schedule_pipelines",
    "recipe_runs_route": "run_pipelines",  # ADR-145 Amendment 1: the Studio's alone
    # ADR-145 Amendment 10: a guide's PDF, to whoever's rights open its place; a place opens on any
    # one of several rights, so no single right is named and the place's check is the route's
    # (`guides.py`; `test_guides.py`, and the live case below).
    "read_guide_route": None,
}


AUTHOR = Principal(id="rights-author", clearance="OFFICIAL", org_unit="unit-1")


@pytest.fixture
def api_env(jwks_url: str) -> Iterator[None]:
    import os

    previous = {
        k: os.environ.get(k) for k in ("OIDC_JWKS_URL", "OIDC_ALGORITHMS", "ARCADEDB_DATABASE")
    }
    os.environ.update(
        OIDC_JWKS_URL=jwks_url, OIDC_ALGORITHMS="RS256", ARCADEDB_DATABASE="ospreyflow"
    )
    try:
        yield
    finally:
        for key, value in previous.items():
            os.environ.pop(key, None) if value is None else os.environ.__setitem__(key, value)


def _routes() -> dict[str, APIRoute]:
    from services.api.app import app

    return {r.endpoint.__name__: r for r in app.routes if isinstance(r, APIRoute)}


def _declared(route: APIRoute) -> str | None:
    for dependency in route.dependant.dependencies:
        right = getattr(dependency.call, "required_right", None)
        if right is not None:
            return str(right)
    return None


def test_every_route_names_the_right_the_table_gives_it() -> None:
    routes = _routes()
    assert set(routes) == set(ROUTE_RIGHTS), (
        f"in the app, not the table: {sorted(set(routes) - set(ROUTE_RIGHTS))}; "
        f"in the table, not the app: {sorted(set(ROUTE_RIGHTS) - set(routes))}"
    )
    wrong = {name: (_declared(r), ROUTE_RIGHTS[name]) for name, r in routes.items()
             if _declared(r) != ROUTE_RIGHTS[name]}  # fmt: skip
    assert wrong == {}, wrong


def test_every_right_guards_at_least_one_route() -> None:
    """A right no route checks is a right stated and exercised by nothing (rule 12) — except the
    two the Conduit has no route for yet: people, dashboards and data feeds arrive with the Admin
    area (ADR-110 Amendment 1, ADR-112); reverting a load has no route (spec 09 §6). Screening
    lists gained theirs with ADR-133 stage (c); the domain model's editor, its routes in L3.1b. A
    promotion's reviewer (`review_promotions`, ADR-112 Amendment 4) is held today only to count a
    dataset's approvers in Admin › Datasets and guards the promotion's review (L3.4).
    `manage_models` (ADR-112 Amendment 7) guards *Admin › Models*' routes (platform's P1).
    `draw_on_boards` guards the boards' routes (L3.3); `read_audit` guards Admin › Audit (L2.6);
    `author_rules` the rule editor's drafts and tests (L2.11)."""
    not_yet = {"revert_loads",
               # FC8 part 2: its one route, a case's own link-type proposal, went with the board's new kind of link.
               # It stays a right until the owner answers whether analysts propose entity types in 0.7.5 (the
               # conductor, 22:21); it guards no route meanwhile.
               "propose_types",
               "export_override",
               # ADR-112 Amendment 5's rights came with their steps' routes: `merge_datasets`
               # guards the drawn-dataset merge's four routes since L3.9, `author_rules` the rule
               # import since L2.11a.
               # R90 gave `read_cases` to the Reports viewer; since R100 (ADR-112 Amendment 10)
               # no route names it: what it opens is by the case's level, not a route's right.
               "read_cases",
               }  # fmt: skip
    guarded = {r for r in ROUTE_RIGHTS.values() if r}
    assert {r.value for r in Right} - guarded == not_yet


def _token(key: rsa.RSAPrivateKey, sub: str, roles: list[str]) -> dict[str, str]:
    return {"Authorization": f"Bearer {sign_token(key, default_claims(sub=sub, roles=roles))}"}


def _call(client: TestClient, route: APIRoute, case: str, headers: dict[str, str]) -> int:
    path = route.path.replace("{investigation_id}", case)
    path = re.sub(r"\{[a-z_]+\}", "x", path)
    method = sorted(route.methods)[0]
    return client.request(method, path, headers=headers, json={}).status_code


async def _case(viewer_and_author: str) -> str:
    store = await InvestigationStore.connect(PostgresConfig.from_env().dsn)
    try:
        case = await store.create(AUTHOR, name="Rights case")
        await give_case_its_dataset(case.id, AUTHOR)
        await store.set_grant(case.id, viewer_and_author, AccessLevel.AUTHOR, by=AUTHOR)
        return case.id
    finally:
        await store.close()


def test_each_right_is_refused_without_it_and_needs_the_case_level_too(
    api_env: None, keypair: tuple[rsa.RSAPrivateKey, rsa.RSAPublicKey]
) -> None:
    """For each right, one route it guards: a person holding every other right, and Author on the
    case, is refused (403) — the right is necessary; a person holding only that right and no level
    on the case is refused too (403 or 404) — the right is not sufficient. A case route only, since
    a system route has no case level to withhold."""
    key, _ = keypair
    case = asyncio.run(_case("rights-member"))
    routes = _routes()
    everything = [f"right:{r.value}" for r in Right]
    checked = set()
    with TestClient(__import__("services.api.app", fromlist=["app"]).app) as client:
        for name, right in sorted(ROUTE_RIGHTS.items()):
            route = routes[name]
            if right is None or right in checked or "{investigation_id}" not in route.path:
                continue
            checked.add(right)
            without = [r for r in everything if r != f"right:{right}"]
            assert _call(client, route, case, _token(key, "rights-member", without)) == 403, (
                name,
                right,
            )
            assert _call(
                client, route, case, _token(key, "rights-outsider", [f"right:{right}"])
            ) in (403, 404), (name, right)
    assert len(checked) >= 25, f"only {len(checked)} rights reached a case route"


def test_a_person_from_the_organisation_with_no_role_reads_nothing_on_any_route(
    api_env: None, keypair: tuple[rsa.RSAPrivateKey, rsa.RSAPublicKey]
) -> None:
    """ADR-114 Amendment 33 decision 4 and the owner's answer 6 (rules 3 and 4): a person signed in
    through the organisation's identity provider arrives with exactly the claims the realm's
    arrival mappers give (`harness.realm.ORGANISATION_ARRIVAL_ATTRIBUTES`; the real Keycloak's
    token is shown to carry them in `tests/harness/test_organisation_sign_in.py`) — no role, no
    handling code, a clearance and a unit no scheme knows. On every read route of the Conduit, with
    a real case in the store, they are refused (403, or 404 for a case they cannot see), or answered
    with nothing: an empty list, never a count."""
    from harness.realm import ORGANISATION_ARRIVAL_ATTRIBUTES

    key, _ = keypair
    case = asyncio.run(_case("rights-member"))
    claims = default_claims(sub="from-the-organisation", roles=[], receivable_handling_codes=[],
                            **ORGANISATION_ARRIVAL_ATTRIBUTES)  # fmt: skip
    claims.pop("roles")
    headers = {"Authorization": f"Bearer {sign_token(key, claims)}"}
    answered: dict[str, object] = {}
    reads = 0
    with TestClient(__import__("services.api.app", fromlist=["app"]).app) as client:
        # The gate sweep (R185, R188), OWN_PRINCIPAL: someone else's Welcome flag is set, through the real route, so an answer that
        # read anyone's but the caller's would say it.
        assert client.post("/v1/me/welcome/seen", headers=_token(key, "rights-member", ["analyst"])).status_code == 200
        for name, route in sorted(_routes().items()):
            if "GET" not in route.methods:
                continue
            reads += 1
            path = route.path.replace("{investigation_id}", case)
            for number in ("{z}", "{x}", "{y}"):
                path = path.replace(number, "0")
            path = re.sub(r"\{[a-z_]+(:path)?\}", "x", path)
            response = client.get(path, headers=headers)
            if response.status_code in (403, 404):
                continue
            # A route that answers must answer with nothing of the deployment's.
            assert response.status_code == 200, (name, path, response.status_code, response.text)
            answered[name] = response.json()
    assert reads >= 40, f"only {reads} read routes reached"
    unexpected = answered.keys() - REFERENCE_CATALOGUES - EMPTY_FOR_NO_ROLE - OWN_PRINCIPAL
    assert not unexpected, {name: str(answered[name])[:300] for name in unexpected}
    # The case and its dataset exist (made above); this person is shown neither, nor any right.
    for name in EMPTY_FOR_NO_ROLE:
        assert name in answered and _holds_nothing(answered[name]), (name, answered.get(name))
    # Their own principal and nothing else: their own id, no role, no code.
    assert answered["me_route"] == {
        "id": "from-the-organisation", "clearance": claims["clearance"],
        "org_unit": claims["org_unit"], "roles": [], "receivable_handling_codes": [],
        # FC16: their own Welcome flag, nobody else's.
        "welcome_seen": False,
    }  # fmt: skip
    # The gate sweep (R185, R188), OWN_PRINCIPAL's other route: their own Welcome flag, never seen, though another's is.
    assert answered["my_welcome_route"] == {"seen": False, "seen_at": None}, answered["my_welcome_route"]
    assert set(answered) >= OWN_PRINCIPAL


#: Read routes any signed-in person may call (`ROUTE_RIGHTS` `None`, ADR-112) that hold the
#: product's own reference catalogues — the handling scheme, the ontology, the yardstick, the
#: grading scheme, the basemaps, the connectors, domain packs and transforms offered, the model
#: engines, the API's own description, liveness and readiness — and nothing of any case.
REFERENCE_CATALOGUES = frozenset({
    "get_handling_scheme_route", "get_map_providers_route", "get_ontology_route",
    "get_yardstick_route", "get_grading_scheme_route", "list_connectors", "list_domain_packs",
    "list_transforms",
    "model_engines_route", "openapi_document_route", "liveness_route", "readiness_route",
    # ADR-152 Amendment 6 point 7: how every page is drawn, told to everyone before sign-in.
    "get_appearance_route", "get_appearance_logo_route",
})  # fmt: skip
#: Read routes that answer the caller's own principal as resolved (ADR-148 Amendment 8), never
#: another person's.
OWN_PRINCIPAL = frozenset({"me_route", "my_welcome_route"})
#: Read routes any signed-in person may call that hold the deployment's data — its cases, its
#: datasets and the person's own rights — and answer this person with none.
EMPTY_FOR_NO_ROLE = frozenset({
    "list_investigations", "list_datasets_route", "my_rights_route", "my_needs_you_route",
})  # fmt: skip


def _holds_nothing(body: object) -> bool:
    if isinstance(body, list):
        return body == []
    if isinstance(body, dict):
        return all(_holds_nothing(v) for v in body.values() if isinstance(v, (list, dict)))
    return True


def test_each_guide_answers_only_whom_its_place_opens_signed_in_for_real(
    api_env: None, keypair: tuple[rsa.RSAPrivateKey, rsa.RSAPublicKey]
) -> None:
    """ADR-145 Amendment 10 (rule 4), through the real `get_principal` with a signed token, against
    the stack: each guide's PDF for a role whose rights open its place, byte for byte the file the
    image was built from (the checkout's `docs/pdf/`, which the stack's Conduit image copies), and
    403 in words, without a byte of it, for one whose rights do not, and for a person with no
    role."""
    from tools.layout import REPO

    key, _ = keypair
    carried = {g: (REPO / "docs" / "pdf" / f"{g}-guide.pdf").read_bytes()
               for g in ("user", "developer", "administration")}  # fmt: skip
    expected = {
        "analyst": {"user": 200, "developer": 403, "administration": 403},
        "data_engineer": {"user": 200, "developer": 200, "administration": 200},
        "osprey-admin": {"user": 200, "developer": 403, "administration": 200},
        "reports_viewer": {"user": 200, "developer": 403, "administration": 403},
    }
    with TestClient(__import__("services.api.app", fromlist=["app"]).app) as client:
        for role, statuses in expected.items():
            headers = _token(key, f"guide-{role}", [role])
            for guide, wanted in statuses.items():
                response = client.get(f"/v1/guides/{guide}", headers=headers)
                assert response.status_code == wanted, (role, guide, response.status_code)
                assert response.content.startswith(b"%PDF-") == (wanted == 200), (role, guide)
                if wanted == 200:
                    assert response.content == carried[guide], (role, guide, "not the file carried")
                if wanted == 403:
                    assert response.json()["detail"]["error"] == "place_required"
        nobody = _token(key, "guide-nobody", [])
        # And a person arriving from the organisation's identity provider, with no roles claim at
        # all (ADR-114 Amendment 33 decision 4), as the no-role sweep above signs in.
        from harness.realm import ORGANISATION_ARRIVAL_ATTRIBUTES

        claims = default_claims(
            sub="guide-from-the-organisation",
            roles=[],
            receivable_handling_codes=[],
            **ORGANISATION_ARRIVAL_ATTRIBUTES,
        )
        claims.pop("roles")
        arrived = {"Authorization": f"Bearer {sign_token(key, claims)}"}
        for guide in ("user", "developer", "administration"):
            for who in (nobody, arrived):
                response = client.get(f"/v1/guides/{guide}", headers=who)
                assert response.status_code == 403, guide
                assert response.json()["detail"]["error"] == "place_required", guide


def case_data_answered(client: TestClient, headers: dict[str, str], names: frozenset[str], case: str, dataset: str) -> dict[str, Any]:
    """Each named read route, asked by `headers`' reader: what of the case or its dataset (id or name) its answer holds, or its status
    where it would not answer them at all (a refusal cannot show a catalogue is clean)."""
    found: dict[str, Any] = {}
    routes = _routes()
    for name in sorted(names):
        path = re.sub(r"\{[a-z_]+(:path)?\}", "x", routes[name].path.replace("{investigation_id}", case))
        response = client.get(path, headers=headers)
        if response.status_code in (401, 403):
            found[name] = response.status_code
            continue
        held = [w for w in (case, "Rights case", dataset, "Route test data") if w in response.text]
        if held:
            found[name] = held
    return found


def test_each_reference_catalogue_holds_nothing_of_a_case_for_a_reader_with_a_role(
    api_env: None, keypair: tuple[rsa.RSAPrivateKey, rsa.RSAPublicKey]
) -> None:
    """The gate sweep (R185, R188): REFERENCE_CATALOGUES was run only for a person with no role, who holds no case to leak. Here an
    Author of a real case over a real dataset, an Analyst, asks each catalogue: none answers with the case's or the dataset's id or
    name. Red (rule 15) with a route that does hold the case planted among the catalogues: `list_investigations`."""
    key, _ = keypair
    case = asyncio.run(_case("rights-member"))
    dataset = dataset_for(AUTHOR)
    headers = _token(key, "rights-member", ["analyst"])
    with TestClient(__import__("services.api.app", fromlist=["app"]).app) as client:
        assert case_data_answered(client, headers, REFERENCE_CATALOGUES, case, dataset) == {}
        planted = case_data_answered(client, headers, REFERENCE_CATALOGUES | {"list_investigations"}, case, dataset)
    assert set(planted) == {"list_investigations"} and case in planted["list_investigations"], planted


#: The non-GET routes any signed-in person may call (`ROUTE_RIGHTS` `None`) that write only the caller's own state, and so may answer
#: them: a WebSocket ticket bound to them, their Welcome flag, their own sign-in event. Each is run below.
OWN_WRITES = frozenset({"issue_ws_ticket", "mark_my_welcome_seen_route", "record_session_event"})
#: A body each open write takes as it is (the route's own model), so a refusal is the route's and never the body's.
OPEN_WRITE_BODIES: dict[str, Any] = {
    "issue_ws_ticket": None,
    "mark_my_welcome_seen_route": None,
    "record_session_event": {"kind": "sign_in"},
    "set_tab_state": {"hidden": True},
    "start_external_run_route": {"dataset_id": "ds-x", "pipeline_id": "p-x", "version": "latest", "external_run_id": "run-sweep-1"},
}


def open_writes() -> dict[str, APIRoute]:
    """The routes `ROUTE_RIGHTS` opens to anyone signed in (None) that take a method other than GET."""
    return {n: r for n, r in _routes().items() if ROUTE_RIGHTS.get(n, "") is None and r.methods - {"GET", "HEAD"}}


def open_write_problems(client: TestClient, headers: dict[str, str], case: str, dataset: str) -> list[str]:
    """Each open write, asked by `headers`' reader with its body: a 500, a success that is not the caller's own write, or an answer
    holding the case or its dataset."""
    found = []
    for name, route in sorted(open_writes().items()):
        assert name in OPEN_WRITE_BODIES, f"{name} has no body to run it with"
        method = sorted(route.methods - {"GET", "HEAD"})[0]
        path = route.path.replace("{investigation_id}", case)
        response = client.request(method, path, headers=headers, json=OPEN_WRITE_BODIES[name])
        if response.status_code >= 500:
            found.append(f"{name}: {response.status_code}")
        elif response.status_code < 300 and name not in OWN_WRITES:
            found.append(f"{name}: {response.status_code}, written for a person with no role")
        held = [w for w in (case, "Rights case", dataset, "Route test data") if w in response.text]
        if held:
            found.append(f"{name}: {held}")
    return found


def test_each_open_write_answers_a_person_with_no_role_with_their_own_state_alone(
    api_env: None, keypair: tuple[rsa.RSAPrivateKey, rsa.RSAPublicKey]
) -> None:
    """The gate sweep (R185, R188): the "anyone signed in" routes were walked for their GETs alone. Here each non-GET one is run as the
    organisation's person with no role, with a real case in the store: it writes their own state (a ticket, their Welcome flag, their
    sign-in) or refuses them (the case's tab: no level; an orchestrator's run: not a service identity), never answers 500, and holds
    nothing of the case. Red (rule 15) with the tab's case gate dropped at its route."""
    from harness.realm import ORGANISATION_ARRIVAL_ATTRIBUTES

    key, _ = keypair
    case = asyncio.run(_case("rights-member"))
    claims = default_claims(sub="from-the-organisation-writes", roles=[], receivable_handling_codes=[],
                            **ORGANISATION_ARRIVAL_ATTRIBUTES)  # fmt: skip
    claims.pop("roles")
    headers = {"Authorization": f"Bearer {sign_token(key, claims)}"}
    assert set(open_writes()) == set(OPEN_WRITE_BODIES), sorted(set(open_writes()) ^ set(OPEN_WRITE_BODIES))
    with TestClient(__import__("services.api.app", fromlist=["app"]).app) as client:
        assert open_write_problems(client, headers, case, dataset_for(AUTHOR)) == []


def _no_role_headers(key: rsa.RSAPrivateKey, sub: str) -> dict[str, str]:
    from harness.realm import ORGANISATION_ARRIVAL_ATTRIBUTES

    claims = default_claims(sub=sub, roles=[], receivable_handling_codes=[], **ORGANISATION_ARRIVAL_ATTRIBUTES)
    claims.pop("roles")
    return {"Authorization": f"Bearer {sign_token(key, claims)}"}


def test_the_open_writes_check_finds_the_tabs_case_gate_dropped(
    api_env: None, keypair: tuple[rsa.RSAPrivateKey, rsa.RSAPublicKey]
) -> None:
    """The review of list 4 (S1): the plant the sweep showed red by hand, kept. The case's tab route's own gate, the dependency
    `_authorized_at(AccessLevel.VIEWER)` made (`required_level` names it), is replaced at the route by one that reads the case and
    checks nothing: the person with no role then sets the tab of a case they hold no level in, and the check names that write."""
    from fastapi import Depends
    from services.api import app as app_module

    key, _ = keypair
    case = asyncio.run(_case("rights-member"))
    tab = _routes()["set_tab_state"]
    gates = [d.call for d in tab.dependant.dependencies if getattr(d.call, "required_level", None) == AccessLevel.VIEWER]
    assert len(gates) == 1, "the tab route has no case gate to drop, so this plant would prove nothing"

    async def dropped(
        investigation_id: str, investigations: InvestigationStore = Depends(app_module.get_investigations)
    ) -> Any:
        return await investigations.get(investigation_id)

    app_module.app.dependency_overrides[gates[0]] = dropped
    try:
        with TestClient(app_module.app) as client:
            found = open_write_problems(client, _no_role_headers(key, "from-the-organisation-plant"), case, dataset_for(AUTHOR))
    finally:
        app_module.app.dependency_overrides.pop(gates[0], None)
    assert any(f.startswith("set_tab_state: 2") and f.endswith("written for a person with no role") for f in found), found
