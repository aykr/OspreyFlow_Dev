"""ADR-052 §8: the level each case route needs, as a table, and the check that no route is left
without one. The table is the specification; the app is compared against it in both directions,
so a new route with no declared level, or a declared level that drifts, fails here."""

from __future__ import annotations

from datetime import UTC, datetime

import pytest
from fastapi.routing import APIRoute
from services.api.app import (
    app,
    get_audit,
    get_investigations,
    get_principal,
)
from services.api.investigations import (
    AccessLevel,
    InsufficientAccessError,
    Investigation,
    InvestigationNotFoundError,
)

from schemas.domain import Principal

V, E, A = AccessLevel.VIEWER, AccessLevel.EDITOR, AccessLevel.AUTHOR
P = "/v1/investigations/{investigation_id}"

#: (method, path) -> the level the route needs. Reads, queries and previews need Viewer; anything
#: that changes the case needs Editor; export needs Editor (owner's rulings P1, P2).
NEEDS: dict[tuple[str, str], AccessLevel] = {
    ("GET", P): V,
    # ADR-144: a view holds no data, so each view route needs only a level; saving, sharing and
    # deleting also need `investigate`, and only a view's creator shares or deletes it.
    ("GET", P + "/views"): V,
    ("POST", P + "/views"): V,
    ("GET", P + "/views/{view_id}"): V,
    ("POST", P + "/views/{view_id}/share"): V,
    ("DELETE", P + "/views/{view_id}"): V,
    # R68: the working set as the reader may see it, read for the map's "the graph now" mode.
    ("GET", P + "/working-set/members"): V,
    # ADR-143 decisions 4 to 7 (L3.3): reading a board needs a level (and `investigate`); drawing
    # needs Editor (and `draw_on_boards`), and only a board's creator draws on it.
    ("GET", P + "/boards"): V,
    ("POST", P + "/boards"): E,
    ("GET", P + "/boards/{board_id}"): V,
    ("POST", P + "/boards/{board_id}/share"): E,
    ("DELETE", P + "/boards/{board_id}"): E,
    ("POST", P + "/boards/{board_id}/items"): E,
    ("POST", P + "/boards/{board_id}/links"): E,
    ("PUT", P + "/boards/{board_id}/layout"): E,
    ("PATCH", P + "/board-items/{item_id}"): E,
    ("POST", P + "/board-items/{item_id}/withdraw"): E,
    ("GET", P + "/boards/{board_id}/matches"): V,
    ("POST", P + "/boards/{board_id}/matches"): E,
    ("PUT", P + "/boards/{board_id}/nodes/{node_id}/picture"): E,
    ("POST", P + "/boards/{board_id}/nodes/{node_id}/picture"): E,
    ("GET", P + "/boards/{board_id}/pictures"): V,
    ("GET", P + "/boards/{board_id}/nodes/{node_id}/picture"): V,
    ("GET", P + "/drawn-watches"): V,
    # R94 (FS1): a case's submitted items are read at Viewer; verifying or rejecting one there is
    # Editor's (the draft ADR-143 Amendment 10, question 1 (a)).
    ("GET", P + "/submissions"): V,
    ("POST", P + "/submissions/{item_id}/verify"): E,
    ("POST", P + "/submissions/{item_id}/reject"): E,
    # ADR-143 decision 8 (L3.4): promoting is the case's Author's (ADR-112 Amendment 4, I12, with
    # promote_to_dataset); the board's own promotions are read at Viewer.
    ("GET", P + "/boards/{board_id}/promotion-sheet"): A,
    ("POST", P + "/boards/{board_id}/promotions"): A,
    ("GET", P + "/boards/{board_id}/promotions"): V,
    # Closing or reopening a tab (ADR-084) changes only the caller's own strip, so Viewer suffices.
    ("PUT", P + "/tab"): V,
    ("POST", P + "/seed"): E,
    ("POST", P + "/expand"): E,
    # ADR-151: started at Editor as `expand` is; read at the level, the requester's own job alone.
    ("POST", P + "/batch-expansions"): E,
    ("GET", P + "/batch-expansions/{job_id}"): V,
    ("POST", P + "/expand/preview"): V,
    ("DELETE", P + "/nodes"): E,
    ("GET", P + "/resolution/threshold"): V,
    ("PUT", P + "/resolution/threshold"): E,
    ("POST", P + "/resolution/link"): E,
    ("POST", P + "/resolution/split"): E,
    ("GET", P + "/resolution/explain/{cluster_id}"): V,
    ("POST", P + "/compute/{metric}"): V,
    # ADR-139: strength and rarity are reads; a case's influencer override is its Author's.
    ("POST", P + "/connection-strength"): V,
    ("POST", P + "/rarity"): V,
    ("GET", P + "/strength-influencers"): V,
    ("PUT", P + "/strength-influencers"): A,
    ("POST", P + "/ingest/extract"): E,
    ("GET", P + "/ingest/candidates"): V,
    ("POST", P + "/ingest/candidates/{candidate_id}/accept"): E,
    ("POST", P + "/ingest/candidates/{candidate_id}/reject"): E,
    ("GET", P + "/dossier/documents/{document_id}"): V,
    # The security batch S6: an item's documents are a read, at Viewer (and `investigate`).
    ("GET", P + "/nodes/{node_id}/documents"): V,
    ("GET", P + "/history"): V,
    ("GET", P + "/data-feeds"): V,  # ADR-110 decision 9
    ("GET", P + "/ingest/recipes/{recipe_id}/runs"): V,  # ADR-110 decision 7
    ("POST", P + "/ingest/recipes/{recipe_id}/schedule/pause"): E,
    ("POST", P + "/ingest/recipes/{recipe_id}/schedule/resume"): E,
    # L1.7 (ADR-141 decisions 6 and 11): Owned externally, read by a viewer and set or taken back
    # by an editor, and the Runs tab's quota bar.
    ("GET", P + "/ingest/recipes/{recipe_id}/owned-externally"): V,
    ("PUT", P + "/ingest/recipes/{recipe_id}/owned-externally"): E,
    ("DELETE", P + "/ingest/recipes/{recipe_id}/owned-externally"): E,
    ("GET", P + "/ingest/recipes/{recipe_id}/quota"): V,
    ("POST", P + "/history/{step_id}"): E,
    ("POST", P + "/judgements"): E,
    ("GET", P + "/judgements"): V,
    ("POST", P + "/gaps"): E,
    ("GET", P + "/gaps"): V,
    ("POST", P + "/assumptions"): E,
    ("GET", P + "/assumptions"): V,
    # Link notes (ADR-075): reading is Viewer; adding, changing and removing a note changes the case.
    ("GET", P + "/links/{edge_id}/notes"): V,
    # The security batch S5: a link's end types are a read, at Viewer (and `investigate`).
    ("GET", P + "/links/{edge_id}/ends"): V,
    ("POST", P + "/links/{edge_id}/notes"): E,
    ("PUT", P + "/links/{edge_id}/notes/{note_id}"): E,
    ("DELETE", P + "/links/{edge_id}/notes/{note_id}"): E,
    # The case brief (ADR-128 decision 3): anyone who may read the case reads it; its Author edits.
    ("GET", P + "/brief"): V,
    ("PUT", P + "/brief/priority"): A,
    ("POST", P + "/brief/requirements"): A,
    ("PUT", P + "/brief/requirements/{requirement_id}"): A,
    ("DELETE", P + "/brief/requirements/{requirement_id}"): A,
    ("PUT", P + "/brief/requirements/{requirement_id}/status"): A,
    ("POST", P + "/brief/requirements/{requirement_id}/attachments"): A,
    ("DELETE", P + "/brief/requirements/{requirement_id}/attachments/{kind}/{attachment_id}"): A,
    # The case's purpose and questions (R97, FS5): anyone who may read the case reads them; its
    # Author changes them.
    ("GET", P + "/purpose"): V,
    ("PUT", P + "/purpose"): A,
    ("POST", P + "/purpose/questions"): A,
    ("PUT", P + "/purpose/questions/{question_id}"): A,
    ("DELETE", P + "/purpose/questions/{question_id}"): A,
    ("PUT", P + "/purpose/questions/{question_id}/status"): A,
    # The case's dossiers (R96, R97, FS2): read at Viewer (with `investigate`); every change at
    # Editor (with `record_assessment`), as the assessments they fold in.
    ("GET", P + "/dossiers"): V,
    ("POST", P + "/dossiers"): E,
    ("GET", P + "/dossiers/{dossier_id}"): V,
    ("GET", P + "/dossiers/{dossier_id}/versions"): V,
    ("GET", P + "/dossiers/{dossier_id}/compare"): V,
    ("POST", P + "/dossiers/{dossier_id}/items"): E,
    ("POST", P + "/dossiers/{dossier_id}/citations"): E,
    ("PUT", P + "/dossiers/{dossier_id}/entries/{entry_id}/comment"): E,
    ("PUT", P + "/dossiers/{dossier_id}/entries/{entry_id}/version"): E,
    ("DELETE", P + "/dossiers/{dossier_id}/entries/{entry_id}"): E,
    ("POST", P + "/dossiers/{dossier_id}/gaps"): E,
    ("DELETE", P + "/dossiers/{dossier_id}/gaps/{gap_id}"): E,
    ("PUT", P + "/dossiers/{dossier_id}/conclusion"): E,
    ("POST", P + "/dossiers/{dossier_id}/close"): E,
    ("PUT", P + "/dossiers/{dossier_id}/question"): E,
    ("POST", P + "/dossiers/{dossier_id}/restore"): E,
    # Saved results (R96, R97, FS3): read at Viewer (with `investigate`); saved, and cited in a
    # dossier, at Editor (with `record_assessment`).
    ("GET", P + "/results"): V,
    ("POST", P + "/results"): E,
    ("GET", P + "/results/{result_id}"): V,
    ("POST", P + "/dossiers/{dossier_id}/results"): E,
    # Publishing a closed dossier's version (R98, FS4): published, withdrawn and reopened at Editor (with
    # `record_assessment`); what was published read at Viewer with `read_reports`, as packs' are.
    ("POST", P + "/dossiers/{dossier_id}/publish"): E,
    ("POST", P + "/dossiers/{dossier_id}/publications/{version}/withdraw"): E,
    ("POST", P + "/dossiers/{dossier_id}/reopen"): E,
    ("GET", P + "/published/dossiers"): V,
    ("GET", P + "/published/dossiers/{dossier_id}"): V,
    # The report canvas (FS6; R99, R100), as the dossiers: drafts read at Viewer and changed at Editor; what was
    # published read at Viewer with `read_reports`.
    ("GET", P + "/canvas-reports"): V,
    ("POST", P + "/canvas-reports"): E,
    ("GET", P + "/canvas-reports/{report_id}"): V,
    ("PUT", P + "/canvas-reports/{report_id}/title"): E,
    ("POST", P + "/canvas-reports/{report_id}/blocks"): E,
    ("PUT", P + "/canvas-reports/{report_id}/blocks/{block_id}"): E,
    ("PUT", P + "/canvas-reports/{report_id}/blocks/{block_id}/place"): E,
    ("POST", P + "/canvas-reports/{report_id}/blocks/{block_id}/order"): E,
    ("DELETE", P + "/canvas-reports/{report_id}/blocks/{block_id}"): E,
    ("POST", P + "/canvas-reports/{report_id}/tidy"): E,
    ("POST", P + "/canvas-reports/{report_id}/publish"): E,
    ("POST", P + "/canvas-reports/{report_id}/publications/{version}/withdraw"): E,
    ("GET", P + "/published/reports"): V,
    ("GET", P + "/published/reports/{report_id}"): V,
    # The case's History (R96, FS7): case steps, dossier versions, data events and case events, read at
    # Viewer with `investigate`, as the step history is.
    ("GET", P + "/case-history"): V,
    # Changing a link (ADR-080) changes the case; reading a link's history is a read of it.
    ("POST", P + "/links/{edge_id}/change"): E,
    # ADR-090: the types a link may take here is a read; proposing one and withdrawing it change
    # what the case offers. Withdrawing is the proposer's or an Author's, checked in the service.
    ("GET", P + "/link-types"): V,
    ("POST", P + "/link-types"): E,
    ("POST", P + "/link-types/{proposal_id}/withdraw"): E,
    ("POST", P + "/link-types/promotable"): V,
    ("GET", P + "/links/{edge_id}/history"): V,
    ("GET", P + "/links/{edge_id}/events"): V,
    ("POST", P + "/links/{edge_id}/events/{event_id}/extract"): E,
    ("POST", P + "/links/{edge_id}/events/documents"): E,
    ("GET", P + "/documents/{document_id}/reader"): V,
    ("POST", P + "/documents"): E,
    ("GET", P + "/documents/{document_id}/file"): V,
    # ADR-105: one entity's own picture.
    ("PUT", P + "/nodes/{node_id}/picture"): E,
    ("DELETE", P + "/nodes/{node_id}/picture"): E,
    ("GET", P + "/nodes/{node_id}/picture"): V,
    ("POST", P + "/pictures"): V,
    ("POST", P + "/documents/{document_id}/extract"): E,
    ("POST", P + "/documents/{document_id}/candidates/accept"): E,
    ("POST", P + "/documents/{document_id}/candidates/{candidate_id}/accept"): E,
    ("POST", P + "/links/{edge_id}/events/{event_id}/candidates/{candidate_id}/accept"): E,
    # Owner, 6 October 2026: a finding rejected writes nothing, but changes the case's review list.
    ("POST", P + "/documents/{document_id}/candidates/{candidate_id}/reject"): E,
    ("POST", P + "/links/{edge_id}/events/{event_id}/candidates/{candidate_id}/reject"): E,
    # ADR-098: adds links to the case's working set.
    ("POST", P + "/links-among"): E,
    # ADR-128 decision 1 (B2): adds a list's nodes to the case's working set.
    ("POST", P + "/working-set/add-by-identifiers"): E,
    # v0.6.0 #5: an Ask & Chat answer's items put on the canvas by id, at Editor as a seed is.
    ("POST", P + "/working-set/add-by-ids"): E,
    # ADR-098 decision 5: writes the marked entity into the case.
    ("POST", P + "/documents/{document_id}/designations"): E,
    # ADR-099: what a case reads is the Author's to change.
    ("GET", P + "/datasets"): V,
    ("PUT", P + "/datasets"): A,
    # ADR-136 decision 3: the engines this case's data may reach; a Viewer may ask.
    ("GET", P + "/models/engines"): V,
    # ADR-099: reads over the whole graph moved under the case, so they read only its datasets.
    ("POST", P + "/search"): V,
    ("POST", P + "/suggest"): V,
    # ADR-147 Amendment 1 (P4): the map's place search, as the case's other searches.
    ("POST", P + "/map/places"): V,
    # ADR-147 Amendment 2 (the owner's ruling 6): the gazetteers the case's dataset holds, read.
    ("GET", P + "/map/gazetteers"): V,
    # The Explore panel (ADR-100): reads.
    ("GET", P + "/explore/counts"): V,
    ("GET", P + "/explore/most-connected"): V,
    ("GET", P + "/explore/busiest-links"): V,
    ("GET", P + "/explore/busiest-days"): V,
    ("GET", P + "/explore/groups"): V,
    ("GET", P + "/explore/whats-new"): V,
    ("GET", P + "/explore/starter-questions"): V,
    ("POST", P + "/explore/starter-questions/{question_id}/run"): E,
    ("GET", P + "/nodes/{node_id}/shared-contacts"): V,
    ("POST", P + "/nodes/{node_id}/shared-contacts/{other_id}/canvas"): E,
    ("POST", P + "/patterns/preview"): V,
    ("POST", P + "/patterns/run"): V,
    ("POST", P + "/patterns/ask"): V,  # ADR-129 decision 2: proposes, writes nothing
    # ADR-099 Amendment 3: a saved pattern is the dataset's, read and saved in a case reading it.
    ("POST", P + "/patterns/save"): E,
    ("GET", P + "/patterns"): V,
    ("GET", P + "/patterns/{pattern_id}"): V,
    # ADR-099 Amendment 3: watches and their alerts are the dataset's.
    ("POST", P + "/hotlists"): E,
    ("GET", P + "/hotlists"): V,
    ("POST", P + "/hotlists/check"): V,  # R53: what an entry would match, counted as the reader
    ("POST", P + "/monitors"): E,
    ("GET", P + "/monitors"): V,
    # ADR-146 decision 4 (G16): the owner's schedule for their watch, read in a case reading it.
    ("PUT", P + "/monitors/{monitor_id}/schedule"): V,
    # ADR-099 Amendment 3: the Ingest Studio's recipes and source files are the dataset's.
    ("GET", P + "/ingest/source-files"): V,
    ("POST", P + "/ingest/source-files"): E,
    ("POST", P + "/ingest/recipes"): E,
    ("GET", P + "/ingest/recipes"): V,
    ("GET", P + "/ingest/recipes/{recipe_id}"): V,
    ("PATCH", P + "/ingest/recipes/{recipe_id}"): E,
    ("GET", P + "/ingest/recipes/{recipe_id}/profile"): V,
    ("PUT", P + "/ingest/recipes/{recipe_id}/row-template"): E,
    ("PUT", P + "/ingest/recipes/{recipe_id}/pipeline"): E,
    # ADR-140 decision 3 (phase 8): Show YAML (Viewer, as the draft is), its save and Check SQL
    # (Editor, as the pipeline's save is).
    ("GET", P + "/ingest/recipes/{recipe_id}/pipeline/yaml"): V,
    ("PUT", P + "/ingest/recipes/{recipe_id}/pipeline/yaml"): E,
    ("POST", P + "/ingest/recipes/{recipe_id}/sql-check"): E,
    # ADR-109 phase A: an Author deploys and retires a typology rule (ruling 4); the rule list is
    # the case team's; the rule audit is an Author's (or the admin's safety net, ruling 1); held rows
    # are listed at Editor and decided at Author (Amendment 1).
    # ADR-109 phase C: ownership traced at Viewer, drawn on the canvas at Editor.
    ("GET", P + "/ownership/{node_id}"): V,
    # ADR-109 phase F: a customer's KYC status, computed at read.
    ("GET", P + "/kyc/{node_id}"): V,
    # ADR-109 phase E: neighbourhood risk, computed at read.
    ("GET", P + "/risk/{node_id}"): V,
    ("POST", P + "/ownership/{node_id}/canvas"): E,
    # ADR-109 phase B: the case team's alert queue — read at Viewer, triaged at Editor.
    ("GET", P + "/alert-queue"): V,
    ("GET", P + "/alert-queue/counts"): V,
    # ADR-111: the Reports view and the dashboards' feed, both at Viewer.
    ("GET", P + "/reports"): V,
    ("GET", P + "/reports/feed"): V,
    ("GET", P + "/alert-queue/{alert_id}"): V,
    ("POST", P + "/alert-queue/{alert_id}/claim"): E,
    ("POST", P + "/alert-queue/{alert_id}/release"): E,
    ("POST", P + "/alert-queue/{alert_id}/disposition"): E,
    ("POST", P + "/alert-queue/{alert_id}/canvas"): E,
    # ADR-133 stage (a): giving an alert to a member, and the members it may be given to, at Editor
    # (who triages); a hotlist's audience is its owner's change, at Editor as making one is.
    ("POST", P + "/alert-queue/{alert_id}/assign"): E,
    ("POST", P + "/alert-queue/{alert_id}/suppress"): E,  # ADR-146 Amendment 1
    ("GET", P + "/alert-teams"): V,  # ADR-146 decision 8
    ("GET", P + "/alert-sources"): V,  # ADR-146 decision 5
    ("POST", P + "/raised-alerts"): E,  # ADR-146 decision 7: raising writes into the case's queue
    # ADR-133 decision 7, stage (d): approving or sending back a proposed close, at Editor (who
    # triages); `test_alert_close_approval.py` has the second-person rule.
    ("POST", P + "/alert-queue/{alert_id}/approve-close"): E,
    ("POST", P + "/alert-queue/{alert_id}/send-back"): E,
    ("GET", P + "/alert-assignees"): E,
    ("PUT", P + "/hotlists/{hotlist_id}/audience"): E,
    ("GET", P + "/rules"): V,
    ("POST", P + "/rules"): A,
    ("POST", P + "/rules/{rule_id}/retire"): A,
    # ADR-133 decision 7, stage (d): approving and rejecting a whole-deployment rule's change at
    # Author (with the administrator's right, in the route); changing a sentence at Editor ("just
    # me") and Author otherwise, in the route as deploying one; its versions and schedule read at
    # Viewer, as the rules are.
    ("POST", P + "/rules/{rule_id}/approve"): A,
    # ADR-146 decision 3 (L2.11): the rule editor's datasets, draft, Test and Make live.
    ("GET", P + "/rules/datasets"): A,
    ("POST", P + "/rules/drafts"): A,
    ("PUT", P + "/rules/{rule_id}/draft"): A,
    ("GET", P + "/rules/{rule_id}/draft"): V,
    ("POST", P + "/rules/{rule_id}/test"): A,
    ("POST", P + "/rules/{rule_id}/make-live"): A,
    ("POST", P + "/rules/{rule_id}/reject"): A,
    ("POST", P + "/rules/{rule_id}/change"): E,
    ("GET", P + "/rules/{rule_id}/versions"): V,
    ("GET", P + "/rules/{rule_id}/runs"): V,
    # ADR-146 decision 3 (L2.11a): a rule's .bpmn and .dmn exported at Viewer, as the rules are
    # read; an import, which writes nothing but opens a draft, at Author (`author_rules`).
    ("GET", P + "/rules/{rule_id}/export.{kind}"): V,
    ("POST", P + "/rules/import"): A,
    # ADR-133 stage (b): compiling, reading back and previewing a sentence read only, as a pattern
    # preview does; deploying one needs Editor ("just me") and, in the route, Author for a case or
    # the whole deployment (`test_rule_sentence_routes.py`).
    ("POST", P + "/rules/sentence/compile"): V,
    ("POST", P + "/rules/sentence/read"): V,
    ("POST", P + "/rules/preview"): V,
    ("POST", P + "/rules/sentence"): E,
    ("GET", P + "/rules/audit"): A,
    ("GET", P + "/held-rows"): E,
    ("POST", P + "/held-rows/reject"): A,
    ("POST", P + "/ingest/recipes/{recipe_id}/held-rows/release"): A,
    ("GET", P + "/ingest/recipes/{recipe_id}/map/sample-rows/{row_index}"): V,
    ("POST", P + "/ingest/recipes/{recipe_id}/staging-preview"): V,
    ("POST", P + "/ingest/recipes/{recipe_id}/map/handling-preview"): V,
    ("POST", P + "/ingest/recipes/{recipe_id}/verify"): E,
    # Phase 6 (ADR-140 Amendment 8): the graph Preview, Test's dry run marking nothing.
    ("POST", P + "/ingest/recipes/{recipe_id}/preview-graph"): E,
    # ADR-133 decision 6, stage (d): the "Checks on load" step, at Editor as the pipeline is.
    ("GET", P + "/ingest/recipes/{recipe_id}/checks"): E,
    ("PUT", P + "/ingest/recipes/{recipe_id}/checks"): E,
    ("GET", P + "/ingest/recipe-registry"): V,
    ("POST", P + "/ingest/recipes/{recipe_id}/publish"): E,
    ("PATCH", P + "/ingest/recipes/{recipe_id}/schedule"): E,
    ("POST", P + "/ingest/recipes/{recipe_id}/versions"): E,
    ("POST", P + "/paths"): V,
    ("POST", P + "/connections"): V,
    ("POST", P + "/nodes/{node_id}/confirm"): E,
    ("POST", P + "/nodes/{node_id}/retract"): E,
    ("POST", P + "/nodes/{node_id}/suppression-mark"): E,
    ("DELETE", P + "/nodes/{node_id}/suppression-mark"): E,
    # v0.5.2 route row S7: the canvas reads its marks back, at Viewer as the canvas is.
    ("GET", P + "/suppression-marks"): V,
    # ADR-098 decision 4: a question writes pending findings; its conversation is the case's.
    ("POST", P + "/questions"): E,
    ("POST", P + "/questions/will-read"): E,  # ADR-098 Amendment 7: as asking
    ("GET", P + "/questions"): V,
    ("POST", P + "/questions/candidates/{candidate_id}/accept"): E,
    ("POST", P + "/questions/candidates/{candidate_id}/reject"): E,
    ("POST", P + "/export"): E,
    # The security batch S7: listing a case's site plans is a read, at Viewer (and `investigate`).
    ("GET", P + "/sites"): V,
    ("POST", P + "/sites"): E,
    ("GET", P + "/sites/{site_id}"): V,
    ("GET", P + "/sites/{site_id}/image"): V,
    ("PATCH", P + "/sites/{site_id}/control-points"): E,
    ("POST", P + "/sites/{site_id}/grid"): E,
    ("POST", P + "/ingest/recipes/{recipe_id}/run"): E,
    # IS6b1: a whole-dataset load, as Run now (a load needs the case at editor level).
    ("POST", P + "/datasets/{dataset_id}/loads"): E,
    # Stage 2: naming, and reading and changing who holds what. Reading needs only Viewer because
    # everyone may see their own level; the handler shows the full list to an Author only.
    ("PATCH", P): A,
    ("DELETE", P): A,
    ("GET", P + "/access"): V,
    # R90: the case's history is Case settings', read by whoever can open the case.
    ("GET", P + "/access/history"): V,
    # R90: Hand over, the case's Author's.
    ("PUT", P + "/author/{account_id}"): A,
    ("GET", P + "/author-candidates"): A,
    # Trends, event holders and report packs (spec 03's routes list gives each level; added
    # 15 October 2026, when CI first ran this table against routes built without a row here).
    ("GET", P + "/events/holders"): V,
    ("GET", P + "/trends/options"): V,
    ("POST", P + "/trends/preview"): V,
    ("POST", P + "/trends"): E,
    ("GET", P + "/trends"): V,
    ("GET", P + "/trends/{trend_id}/figures"): V,
    ("DELETE", P + "/trends/{trend_id}"): E,
}


def _declared_levels(route: APIRoute) -> set[AccessLevel]:
    found: set[AccessLevel] = set()

    def walk(dependant: object) -> None:
        for sub in dependant.dependencies:  # type: ignore[attr-defined]
            level = getattr(sub.call, "required_level", None)
            if level is not None:
                found.add(level)
            walk(sub)

    walk(route.dependant)
    return found


def _case_routes() -> dict[tuple[str, str], APIRoute]:
    routes: dict[tuple[str, str], APIRoute] = {}
    for route in app.routes:
        if isinstance(route, APIRoute) and "{investigation_id}" in route.path:
            for method in route.methods:
                routes[(method, route.path)] = route
    return routes


#: Routes naming a case that take no case level, each with its reason. They are held instead to
#: an Admin section's right, and to no level, by
#: `test_each_route_outside_case_levels_declares_no_level_and_its_right`.
OUTSIDE_CASE_LEVELS: dict[tuple[str, str], str] = {
    # ADR-143 Amendment 2 decisions 1 and 2: an administrator runs a removed case's merge or delete
    # dry, as counts, for cases they are no member of; Admin › Datasets' right is the gate, and
    # the counts are under the administrator's own handling.
    ("POST", "/v1/admin/datasets/{dataset_id}/cases/{investigation_id}/{action}/dry-run"):
        "Admin › Datasets: administer_system, never a case level",
    # L3.4: an administrator deletes a removed case's layer after that dry run, the same way.
    ("POST", "/v1/admin/datasets/{dataset_id}/cases/{investigation_id}/delete"):
        "Admin › Datasets: administer_system, never a case level",
}  # fmt: skip


def test_every_case_route_is_in_the_table_and_every_table_row_is_a_route() -> None:
    assert set(_case_routes()) - set(OUTSIDE_CASE_LEVELS) == set(NEEDS)
    assert set(OUTSIDE_CASE_LEVELS) <= set(_case_routes()), "an exemption with no route"


@pytest.mark.parametrize("key", sorted(OUTSIDE_CASE_LEVELS))
def test_each_route_outside_case_levels_declares_no_level_and_its_right(
    key: tuple[str, str],
) -> None:
    route = _case_routes()[key]
    assert _declared_levels(route) == set()
    rights: set[str] = set()

    def walk(dependant: object) -> None:
        for sub in dependant.dependencies:  # type: ignore[attr-defined]
            right = getattr(sub.call, "required_right", None)
            if right is not None:
                rights.add(str(right))
            walk(sub)

    walk(route.dependant)
    assert rights == {"administer_system"}, rights


@pytest.mark.parametrize(("key", "need"), sorted(NEEDS.items(), key=lambda kv: kv[0]))
def test_each_route_declares_exactly_the_level_the_table_gives_it(
    key: tuple[str, str], need: AccessLevel
) -> None:
    assert _declared_levels(_case_routes()[key]) == {need}


def test_the_stream_route_is_not_an_http_route_and_is_covered_by_its_own_test() -> None:
    """The delta WebSocket is checked by `test_the_stream_needs_a_viewer_grant` below; it is not
    in `app.routes` as an `APIRoute`, which is why this table cannot see it."""
    assert all(path != P + "/stream" for _method, path in NEEDS)


# --- behaviour through the real dependency ---------------------------------------------------

_PRINCIPAL = Principal(id="bob", clearance="OFFICIAL", org_unit="unit-1", roles=["analyst"])
_CASE = Investigation(
    id="inv-1",
    name="A case",
    created_at=datetime(2026, 1, 1, tzinfo=UTC),
    created_by="alice",
    owning_unit="unit-1",
)


class _LevelAwareInvestigations:
    """Holds one level for `bob` on `inv-1`, and applies it the way the real store does."""

    def __init__(self, held: AccessLevel | None) -> None:
        self.held = held
        self.asked: list[AccessLevel] = []

    async def get_authorized(
        self, investigation_id: str, principal: Principal, *, need: AccessLevel
    ) -> Investigation:
        self.asked.append(need)
        if investigation_id != "inv-1" or self.held is None:
            raise InvestigationNotFoundError(investigation_id)
        if self.held.rank < need.rank:
            raise InsufficientAccessError(f"{need.value} needed")
        return _CASE


class _Audit:
    def __init__(self) -> None:
        self.records: list[dict[str, object]] = []

    async def record(self, **kwargs: object) -> None:
        self.records.append(kwargs)


@pytest.fixture
def audit() -> _Audit:
    return _Audit()


def _client(held: AccessLevel | None, audit: _Audit):  # type: ignore[no-untyped-def]
    from fastapi.testclient import TestClient

    store = _LevelAwareInvestigations(held)
    app.dependency_overrides[get_investigations] = lambda: store
    app.dependency_overrides[get_principal] = lambda: _PRINCIPAL
    app.dependency_overrides[get_audit] = lambda: audit
    return TestClient(app, raise_server_exceptions=False), store


@pytest.fixture(autouse=True)
def _clear_overrides():  # type: ignore[no-untyped-def]
    yield
    app.dependency_overrides.clear()


def test_a_viewer_can_read_a_case(audit: _Audit) -> None:
    client, _store = _client(AccessLevel.VIEWER, audit)

    response = client.get("/v1/investigations/inv-1")

    assert response.status_code == 200
    assert response.json()["name"] == "A case"


def test_a_viewer_is_refused_a_route_that_changes_the_case_with_a_403_and_an_audit_record(
    audit: _Audit,
) -> None:
    client, store = _client(AccessLevel.VIEWER, audit)

    response = client.post("/v1/investigations/inv-1/link-types/p-1/withdraw")

    assert response.status_code == 403
    assert store.asked == [AccessLevel.EDITOR]
    assert [r["action"] for r in audit.records] == ["access_denied"]


def test_an_account_with_no_level_gets_the_same_404_as_a_case_that_does_not_exist(
    audit: _Audit,
) -> None:
    no_grant, _ = _client(None, audit)
    unshared = no_grant.get("/v1/investigations/inv-1")
    missing, _ = _client(AccessLevel.AUTHOR, audit)  # replaces the shared app's overrides
    absent = missing.get("/v1/investigations/no-such-case")

    assert unshared.status_code == absent.status_code == 404
    assert unshared.json() == absent.json()


# --- the delta stream ----------------------------------------------------------------------


class _FakeSocket:
    def __init__(self, store: object, audit: _Audit) -> None:
        class _State:
            pass

        self.app = type("A", (), {"state": _State()})()
        self.app.state.investigations = store
        self.app.state.audit = audit
        self.closed_with: int | None = None
        self.accepted = False

    async def close(self, code: int) -> None:
        self.closed_with = code

    async def accept(self) -> None:
        self.accepted = True
        raise _Stop  # everything after the access check is out of scope here


class _Stop(Exception):
    pass


async def test_the_stream_needs_a_viewer_grant_and_closes_without_one(audit: _Audit) -> None:
    from unittest.mock import patch

    from services.api.app import stream

    no_grant = _LevelAwareInvestigations(None)
    socket = _FakeSocket(no_grant, audit)
    with patch("services.api.app._authenticate_websocket", return_value=_PRINCIPAL):
        await stream(socket, "inv-1")  # type: ignore[arg-type]
    assert no_grant.asked == [AccessLevel.VIEWER]
    assert socket.closed_with == 1008 and not socket.accepted

    viewer = _LevelAwareInvestigations(AccessLevel.VIEWER)
    socket = _FakeSocket(viewer, audit)
    with (
        patch("services.api.app._authenticate_websocket", return_value=_PRINCIPAL),
        pytest.raises(_Stop),
    ):
        await stream(socket, "inv-1")  # type: ignore[arg-type]
    assert viewer.asked == [AccessLevel.VIEWER] and socket.accepted
