# The gates, the test suites and the release steps (`spec/06_DECISIONS.md` ADR-114 Amendment 2,
# the owner's ruling "New Makefile in Build"). They moved here from `OspreyFlow_Core/Makefile` so
# the product folder stands on its own. Each recipe runs in the product folder, as it always did,
# with this folder on `PYTHONPATH` — so every command and every relative path in it is unchanged.
# The reasoning each target used to carry in Core's Makefile is in git history (`git log -p
# OspreyFlow_Core/Makefile`) and in each tool's own docstring.
.PHONY: publish-user-repo test-pages ci ci-release client-name-check cp-policy-check lanes-check core-check lint-tools licence-check design-check chart-check schemas-check authorized-query-check demo-guide-check demo-manifest domain-model-coverage-check route-coverage-check product-tree-link-check provenance-annotation-check decision-log-publication-check citation-check test-file-coverage-check conformance-guard conformance conformance-recognise conformance-model conformance-model-vision golden-set test test-all idp-test exit-over-the-wire ci-status ci-local bundle live-collect

# The day's stamp each image's upgrade layer is keyed on (`harness/upgrade_stamp.py`, v0.6.0): an
# upgrade layer is made again each day, never kept from a builder's cache.
UPGRADE_STAMP ?= $(shell date -u +%F)
CORE := ../OspreyFlow_Core
BUILD := $(CURDIR)
PY := .venv/bin/python
PYTEST := .venv/bin/pytest -c $(BUILD)/pytest.ini
# `make test`'s pytest-xdist workers (admin's T1 part 4): `auto` is as many as the host's CPUs and Valkey's free
# databases allow; TEST_WORKERS=0 runs it serially. Each worker has its own stores, and the files that cannot share a
# process run on one worker (tests/worker_isolation.py).
TEST_WORKERS ?= auto
IN_CORE := cd $(CORE) &&
TOOLS := PYTHONPATH=$(BUILD)

# Phase 0's exit criterion: CI green; a GPL dependency fails; a schema drift fails. Core's own
# gates first (lint, type check, image scans, the harness's accessibility suite), then these.
ci: core-check lint-tools licence-check design-check ui-words-check model-names-check model-allow-check opentofu-check chart-check cp-policy-check schemas-check authorized-query-check demo-guide-check domain-model-coverage-check route-coverage-check product-tree-link-check decision-log-publication-check provenance-annotation-check test-file-coverage-check citation-check conformance-guard confinement-check no-branches-check no-langchain-check client-name-check bundle

# The owner's ruling of 29 November 2026: the build line's own tests (slice-line-check, lanes-check) test the line's
# scripts, not the product, and the line is frozen; they leave the per-merge proof (`ci`) and run once, on the
# release commit, here.
ci-release: ci slice-line-check lanes-check

# ADR-142: the lease, the heartbeat, the launcher, the friction assembler, the reservation check and the
# widened spec scan, each shown red first (rule 15); the reservation check also runs over the real log.
# The v0.6.2 slice line's gates (process/lanes/v062/slice-line/README.md), each shown red first: the gate cases in
# tests/test_gates.py, and tests/plant_faults.py's planted faults, each of which must turn its case red (rule 15).
slice-line-check:
	../OspreyFlow_Build/scripts/slice_line/tests/run.sh

# BL1b: the reservations table takes git's union merge (.gitattributes at the repository root). `--against`
# compares the file with its merge-base with main and allows only appended rows and a reserved-to-written
# flip; where there is no main to take a base from (a shallow clone) it says so and skips.
lanes-check:
	$(IN_CORE) $(PYTEST) ../OspreyFlow_Build/tests/test_stack_lease.py ../OspreyFlow_Build/tests/test_lanes_heartbeat.py ../OspreyFlow_Build/tests/test_lanes_heartbeat_route.py ../OspreyFlow_Build/tests/test_lanes_launch.py ../OspreyFlow_Build/tests/test_friction_assemble.py ../OspreyFlow_Build/tests/test_adr_reservations.py ../OspreyFlow_Build/tests/test_adr_reservations_against.py ../OspreyFlow_Build/tests/test_ledger_union_merge.py ../OspreyFlow_Build/tests/test_spec_doc_paths.py
	$(IN_CORE) $(TOOLS) $(PY) -m tools.adr_reservations_check
	$(IN_CORE) $(TOOLS) $(PY) -m tools.adr_reservations_check --against

# Rule 3: each unfiltered internal graph lookup named only by the module allowed it (the revert's,
# the engine's write path, the alert store's repoint settle). Static; shown red with a third caller
# planted (process/lanes/glass/l2.8b/red-b1-confined.txt).
confinement-check:
	$(IN_CORE) $(PYTEST) ../OspreyFlow_Build/tests/test_unfiltered_node_lookup_confined.py

# ADR-144 Amendment 1: no case's branch named in the Glass, the Conduit or packages/schemas (a pipeline's
# branch kept by file, a git flag by token). Shown red with each shape the code used and with one word
# planted in a real Glass file of the real tree (L3.2b, process/lanes/case/L3.2b_RED_RECORD.md).
no-branches-check:
	$(IN_CORE) $(TOOLS) $(PY) -m tools.no_branches_check
	$(IN_CORE) $(PYTEST) ../OspreyFlow_Build/tests/test_no_branches_check.py

# The owner's rulings of 18 November 2026 (slice BL6): the client's name only in the four keep-files, Laurium's never in
# a published website file. Hashed names, a count and a place printed, never the name; where the owner's list is absent it
# says so and passes (the merge gate copies it in). The tool reads only the standard library, so it runs under the product's
# environment where there is one and under the machine's python3 where there is not (a fresh worktree). The proof it can
# fail is tests/test_client_name_check.py and tests/test_client_name_check_compressed.py, which `make test` runs.
client-name-check:
	$(IN_CORE) $(TOOLS) $(if $(wildcard $(CORE)/.venv/bin/python),$(PY),python3) -m tools.client_name_check

# ADR-135 Amendment 6: no LangChain, spaCy or Laurium outside Laurium's own image. The source leg here,
# offline; the image leg (`--image`) is carried: no CI step runs it yet. Each refusal shown red
# (tests/test_no_langchain_check.py; process/lanes/case-b/P12_RED_RECORD.md).
no-langchain-check:
	$(IN_CORE) $(TOOLS) $(PY) -m tools.no_langchain_check
	$(IN_CORE) $(PYTEST) ../OspreyFlow_Build/tests/test_no_langchain_check.py

# ADR-135 Amendment 6: Laurium's service code on Python 3.13 in its own environment, built by hash from
# services/laurium/requirements.txt (never the image's own pip, never the Conduit's lock), with the test
# tools the Build suite needs, also by hash (laurium_test_requirements.txt, compiled from its .in); then
# its cases, ModelPort.extract's refusals on both engines and its findings reaching the review queue
# pending, all through the gateway's stand-in served over HTTP on 127.0.0.1. No container and no stack.
# (`laurium-env` alone builds the environment, for a leased live run of test_suite.py on the stack.)
LAURIUM_ENV := $(BUILD)/laurium-env/.venv
laurium-env:
	uv venv --python 3.13 --allow-existing $(LAURIUM_ENV)
	uv pip install --python $(LAURIUM_ENV)/bin/python --require-hashes --only-binary :all: --no-deps -r $(CORE)/services/laurium/requirements.txt
	uv pip install --python $(LAURIUM_ENV)/bin/python --require-hashes --only-binary :all: --no-deps -r $(BUILD)/tests/conformance/model_port/laurium_test_requirements.txt
laurium-service: laurium-env
	$(IN_CORE) ARCADEDB_HTTP_PORT=59991 POSTGRES_PORT=59992 VALKEY_PORT=59993 CLICKHOUSE_HTTP_PORT=59994 OPENSEARCH_PORT=59999 \
	  $(LAURIUM_ENV)/bin/python -m pytest -c $(BUILD)/pytest.ini -p no:cacheprovider \
	  ../OspreyFlow_Build/tests/conformance/model_port/test_laurium_service.py \
	  ../OspreyFlow_Build/tests/conformance/model_port/test_suite_extract.py \
	  ../OspreyFlow_Build/tests/conformance/model_port/test_laurium_findings_pending.py

core-check:
	$(MAKE) -C $(CORE) check

# This folder's own Node checks, linted with the product's ESLint configuration.
lint-tools:
	$(CORE)/node_modules/.bin/eslint -c $(CORE)/eslint.config.js tools

licence-check:
	$(IN_CORE) $(TOOLS) $(PY) -m tools.licence_check
	$(IN_CORE) node $(BUILD)/tools/licence_check.mjs
	$(IN_CORE) node --test $(BUILD)/tests/licence_check/*.test.mjs
	@echo "licence-check: tests/licence_check/test_gpl_rejection.py and test_licence_check_mjs.test.mjs hold the proof"

# ADR-115 (E1): the design detector against DESIGN.md §9, Core's DESIGN.md held to the contract, and
# no colour literal in the Glass that DESIGN.md does not hold. tests/test_design_check.py and
# tests/test_colour_drift_check.py hold the proof that each can fail.
# 0.7.5 group 4 (the owner's frame ruling of 5 December 2026; FRAME_SKETCH_v3 section 6): the frame's six checks and each layer's look,
# on every page of the route table at 1280 and 1440 (frame-layers.test.ts FX1), each shown red on a planted page (FX0); the brand, the
# one face and the full-width frame (frame-look.test.ts); and the live graph's strip, raised as the module draws (live-graph-marking.spec.ts,
# check 6). They need Playwright's Chromium, as test-pages does.
design-check:
	$(IN_CORE) $(TOOLS) $(PY) -m tools.design_check
	$(IN_CORE) $(TOOLS) $(PY) -m tools.colour_drift_check
	$(IN_CORE) node --test $(BUILD)/tests/keycloak_theme/*.test.mjs
	$(IN_CORE) npx vitest run --root apps/pages test/kit/frame-layers.test.ts test/kit/frame-look.test.ts
	$(IN_CORE) npx playwright test --config apps/pages/test/govuk/playwright.config.ts live-graph-marking

# ADR-041: mechanical control for the fetch-then-check authorization bug class.
authorized-query-check:
	$(IN_CORE) $(TOOLS) $(PY) -m tools.authorized_query_check

demo-guide-check:
	$(IN_CORE) $(TOOLS) $(PY) -m tools.demo_guide_check

# ADR-140 Amendment 9 decision 1 (L1.8): no "target model" in the Glass's copy; the screens say "domain
# model". tests/test_ui_words_check.py holds the proof that it can fail, planted at the Glass's own shapes.
ui-words-check:
	$(IN_CORE) $(TOOLS) $(PY) -m tools.ui_words_check
	$(IN_CORE) $(PYTEST) ../OspreyFlow_Build/tests/test_ui_words_check.py

# ADR-095 Amendment 3 (landing M): no model named in the product's code outside the model catalogue.
# tests/test_model_names_check.py holds the proof that it can fail, planted at the code's old shapes.
model-names-check:
	$(IN_CORE) $(TOOLS) $(PY) -m tools.model_names_check
	$(IN_CORE) $(PYTEST) ../OspreyFlow_Build/tests/test_model_names_check.py

# ADR-154 (landing M step 3): every model's publisher and origin in the US, the UK, the EU or EEA, or
# Switzerland, its licence Apache-2.0 or MIT; an unread seat is said, and refused by `--release`.
# tests/test_model_allow_check.py holds the proof that it can fail, each refusal planted in the files' shapes.
model-allow-check:
	$(IN_CORE) $(TOOLS) $(PY) -m tools.model_allow_check
	$(IN_CORE) $(PYTEST) ../OspreyFlow_Build/tests/test_model_allow_check.py

demo-manifest:
	$(IN_CORE) $(PY) scripts/demo_registry.py
	$(IN_CORE) PYTHONPATH=. $(PY) -m scripts.demo_packs

# ADR-049 Stage 2 §5b: the bundle, manifest only (no --images); every packaging-time assertion runs
# against its staged files. `tests/harness/test_bundle_exit_test.py` is the opt-in exit test.
bundle:
	$(IN_CORE) PYTHONPATH=packages:$(BUILD) $(PY) -m tools.osprey_bundle --profile local-lite --out $(BUILD)/dist

domain-model-coverage-check:
	$(IN_CORE) $(TOOLS) $(PY) -m tools.domain_model_coverage_check

route-coverage-check:
	$(IN_CORE) $(TOOLS) $(PY) -m tools.route_coverage_check

# ADR-034 §B8: documentation-to-documentation references only.
product-tree-link-check:
	$(IN_CORE) $(TOOLS) $(PY) -m tools.product_tree_link_check

provenance-annotation-check:
	$(IN_CORE) $(TOOLS) $(PY) -m tools.provenance_annotation_check

decision-log-publication-check:
	$(IN_CORE) $(TOOLS) $(PY) -m tools.decision_log_publication_check

citation-check:
	$(IN_CORE) $(TOOLS) $(PY) -m tools.doc_citations_check

test-file-coverage-check:
	$(IN_CORE) $(TOOLS) $(PY) -m tools.test_file_coverage_check

schemas-check:
	$(IN_CORE) $(TOOLS) $(PY) -m tools.schemas_check

# The four guard tests, one per port.
conformance-guard:
	$(IN_CORE) $(PYTEST) ../OspreyFlow_Build/tests/conformance -k test_guard

# GraphPort's suite and the recipe engine end to end — both need a live ArcadeDB:
# `docker run --rm -p 2480:2480 -e JAVA_OPTS="-Darcadedb.server.rootPassword=playwithdata123 -Darcadedb.gremlin.engine=groovy" arcadedata/arcadedb:26.10.1`
conformance:
	$(IN_CORE) $(PYTEST) ../OspreyFlow_Build/tests/conformance/graph_port ../OspreyFlow_Build/tests/ingest

# ModelPort's suite — needs LiteLLM in front of Ollama (`make -C ../OspreyFlow_Core dev-up`).
conformance-model:
	$(IN_CORE) $(PYTEST) ../OspreyFlow_Build/tests/conformance/model_port --ignore=../OspreyFlow_Build/tests/conformance/model_port/test_suite_vision.py ../OspreyFlow_Build/tests/scenarios/test_witness_statement_extraction.py

# `describe_image()` alone, on a slower cadence (ADR-020's Stage 2 addendum: a 1.8 GB model).
conformance-model-vision:
	$(IN_CORE) $(PYTEST) ../OspreyFlow_Build/tests/conformance/model_port/test_suite_vision.py

# The golden set's precision/recall gate — the same live LiteLLM/Ollama.
golden-set:
	$(IN_CORE) $(PYTEST) ../OspreyFlow_Build/tests/golden

# ADR-114 Amendment 15: the install package's guides printed to `docs/pdf/` from their Markdown, and
# the manifest `tests/test_docs_pdf.py` holds them to. A person's step after editing a guide — it
# needs a headless Chromium (`--chrome`, `OSPREY_CHROME`, or Playwright's cache); CI only checks.
docs-pdf:
	$(IN_CORE) $(TOOLS) $(PY) -m tools.docs_pdf --write

# Kept in sync with `ci.yml`'s `test` job ignore list by `test-file-coverage-check`. `SKIP_JS=1` leaves out
# test-js, for a run on a host with no Node (`stack_lease.sh offline`, 9 November 2026); run test-js where Node is.
# Each of the three runs whatever the one before it did, and the target fails after them if any failed (12 November
# 2026: a known failure in the first line stopped make before live-collect and test-js, on every lane's gate).
# Each part is its own recipe line, never one shell line holding $(MAKE): make runs such a line even under -n, and
# `make -n test` then ran the suite itself (12 November 2026). A part that fails leaves $(TEST_FAILED); the last line fails on it.
TEST_FAILED := $(CURDIR)/.make-test-failed
test:
	@rm -f $(TEST_FAILED)
	$(IN_CORE) $(PYTEST) "../OspreyFlow_Build/tests/services/api/test_route_rights.py::test_every_route_names_the_right_the_table_gives_it" || touch $(TEST_FAILED)
	( $(IN_CORE) $(PYTEST) -n $(TEST_WORKERS) --dist loadgroup --ignore=../OspreyFlow_Build/tests/conformance/graph_port --ignore=../OspreyFlow_Build/tests/test_worker_isolation_live.py --ignore=../OspreyFlow_Build/tests/conformance/analytics_port --ignore=../OspreyFlow_Build/tests/test_analytics_clickhouse.py --ignore=../OspreyFlow_Build/tests/test_media_blob.py --ignore=../OspreyFlow_Build/tests/services/api/test_statelessness_clickhouse.py --ignore=../OspreyFlow_Build/tests/services/api/test_recipe_runs.py --ignore=../OspreyFlow_Build/tests/services/api/test_recipe_run_ledger.py --ignore=../OspreyFlow_Build/tests/services/api/test_schedule_executor.py --ignore=../OspreyFlow_Build/tests/services/api/test_scheduler_lifespan.py --ignore=../OspreyFlow_Build/tests/services/api/test_recipe_pins_lifespan.py --ignore=../OspreyFlow_Build/tests/services/api/test_schedule_notice.py --ignore=../OspreyFlow_Build/tests/services/api/test_schedule_notices_needs_you.py --ignore=../OspreyFlow_Build/tests/conformance/model_port --ignore=../OspreyFlow_Build/tests/golden --ignore=../OspreyFlow_Build/tests/ingest --ignore=../OspreyFlow_Build/tests/scenarios/test_hmp_graph.py --ignore=../OspreyFlow_Build/tests/scenarios/test_witness_statement_extraction.py --ignore=../OspreyFlow_Build/tests/services/api/test_sites_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_tile_cache.py --ignore=../OspreyFlow_Build/tests/services/api/test_prefetch.py --ignore=../OspreyFlow_Build/tests/geocoder/test_match_live.py --ignore=../OspreyFlow_Build/tests/services/api/test_assessments.py --ignore=../OspreyFlow_Build/tests/test_case_seed.py --ignore=../OspreyFlow_Build/tests/services/api/test_investigation_access_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_custom_roles_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_disable_l38_transfers.py --ignore=../OspreyFlow_Build/tests/services/api/test_admin_converted_views.py --ignore=../OspreyFlow_Build/tests/services/api/test_audit_section_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_promotion_sweep_live.py --ignore=../OspreyFlow_Build/tests/services/api/test_lifespan_leaves_no_closed_dataset_types.py --ignore=../OspreyFlow_Build/tests/services/api/test_link_notes_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_case_brief_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_link_changes_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_entity_pictures.py --ignore=../OspreyFlow_Build/tests/services/api/test_link_type_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_suppression.py --ignore=../OspreyFlow_Build/tests/services/api/test_assessment_routes.py --ignore=../OspreyFlow_Build/tests/services/api/test_export.py --ignore=../OspreyFlow_Build/tests/services/api/test_export_routes.py --ignore=../OspreyFlow_Build/tests/services/api/test_valkey_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_ws_ticket.py --ignore=../OspreyFlow_Build/tests/services/api/test_statelessness.py --ignore=../OspreyFlow_Build/tests/scenarios/test_phase3_working_set.py --ignore=../OspreyFlow_Build/tests/services/api/test_change_stream.py --ignore=../OspreyFlow_Build/tests/services/api/test_alerts.py --ignore=../OspreyFlow_Build/tests/services/api/test_pattern_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_hotlists.py --ignore=../OspreyFlow_Build/tests/services/api/test_history_relabel.py --ignore=../OspreyFlow_Build/tests/services/api/test_monitors.py --ignore=../OspreyFlow_Build/tests/services/api/test_evaluation.py --ignore=../OspreyFlow_Build/tests/scenarios/test_phase6_extraction_and_resolution.py --ignore=../OspreyFlow_Build/tests/resolve/test_projection_access_control.py --ignore=../OspreyFlow_Build/tests/resolve/test_trigger.py --ignore=../OspreyFlow_Build/tests/scenarios/test_phase6a_glass_surfaces.py --ignore=../OspreyFlow_Build/tests/services/api/test_access.py --ignore=../OspreyFlow_Build/tests/services/api/test_pid_access_control.py --ignore=../OspreyFlow_Build/tests/services/api/test_dossier_access_control.py --ignore=../OspreyFlow_Build/tests/services/api/test_review.py --ignore=../OspreyFlow_Build/tests/services/api/test_review_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_studio_recipes_store.py --ignore=../OspreyFlow_Build/tests/services/api/working_set/test_compute_access_control.py --ignore=../OspreyFlow_Build/tests/services/api/working_set/test_no_corpus_count_reveals_a_secret_link.py --ignore=../OspreyFlow_Build/tests/services/api/working_set/test_seed_against_the_vault.py --ignore=../OspreyFlow_Build/tests/services/api/working_set/test_link_weight_on_the_wire.py --ignore=../OspreyFlow_Build/tests/services/api/working_set/test_explain_cluster_access_control.py --ignore=../OspreyFlow_Build/tests/services/api/working_set/test_manual_resolution_access_control.py --ignore=../OspreyFlow_Build/tests/services/api/working_set/test_resolution_threshold_access_control.py --ignore=../OspreyFlow_Build/tests/scenarios/test_phase7_stage6c_watch_routes.py --ignore=../OspreyFlow_Build/tests/scenarios/test_fixture_corp_shape.py --ignore=../OspreyFlow_Build/tests/services/api/test_worker.py --ignore=../OspreyFlow_Build/tests/services/api/test_worker_replicas.py --ignore=../OspreyFlow_Build/tests/services/api/test_revoked_principal_precheck.py --ignore=../OspreyFlow_Build/tests/harness/test_restore_exit_test.py --ignore=../OspreyFlow_Build/tests/harness/test_sustained_load.py --ignore=../OspreyFlow_Build/tests/harness/test_bundle_exit_test.py --ignore=../OspreyFlow_Build/tests/harness/test_harness_image.py --ignore=../OspreyFlow_Build/tests/harness/test_access_key_proxy.py --ignore=../OspreyFlow_Build/tests/harness/test_postgres_connections_live.py --ignore=../OspreyFlow_Build/tests/scenarios/test_phase8_exit_criterion_end_to_end.py --ignore=../OspreyFlow_Build/tests/scenarios/test_phase8_exit_over_the_wire.py --ignore=../OspreyFlow_Build/tests/adapters/graph_arcadedb/test_client_row_limit.py --ignore=../OspreyFlow_Build/tests/adapters/graph_arcadedb/test_datasets_index.py --ignore=../OspreyFlow_Build/tests/harness/test_identity.py --ignore=../OspreyFlow_Build/tests/scenarios/test_ledger_graph.py --ignore=../OspreyFlow_Build/tests/services/api/test_dataset_names_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_dataset_egress_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_datasets_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_explore_whats_new.py --ignore=../OspreyFlow_Build/tests/services/api/test_pack_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_packs.py --ignore=../OspreyFlow_Build/tests/services/api/test_questions_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_report_freshness.py --ignore=../OspreyFlow_Build/tests/services/api/test_reports.py --ignore=../OspreyFlow_Build/tests/services/api/test_route_rights.py --ignore=../OspreyFlow_Build/tests/services/api/test_add_by_identifiers_live.py --ignore=../OspreyFlow_Build/tests/adapters/graph_arcadedb/test_sources_withheld_live.py --ignore=../OspreyFlow_Build/tests/services/api/test_sources_withheld_routes.py --ignore=../OspreyFlow_Build/tests/services/api/test_alert_view_explains_live.py --ignore=../OspreyFlow_Build/tests/services/api/test_alert_address_live.py --ignore=../OspreyFlow_Build/tests/services/api/test_link_changes_withheld_live.py --ignore=../OspreyFlow_Build/tests/services/api/test_pid_scale_seed_live.py --ignore=../OspreyFlow_Build/tests/services/api/test_starter_run.py --ignore=../OspreyFlow_Build/tests/services/api/test_studio_recipe_datasets_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_trend_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_watch_datasets_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_monitoring_queue.py --ignore=../OspreyFlow_Build/tests/services/api/test_monitoring_routes.py --ignore=../OspreyFlow_Build/tests/services/api/test_monitoring_settings.py --ignore=../OspreyFlow_Build/tests/services/api/test_alert_facts.py --ignore=../OspreyFlow_Build/tests/services/api/test_pack_store_query.py --ignore=../OspreyFlow_Build/tests/services/api/test_monitoring_dashboard.py --ignore=../OspreyFlow_Build/tests/services/api/test_case_queue_reads.py --ignore=../OspreyFlow_Build/tests/services/api/test_sentence_rule_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_screening_list_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_screening_refresh.py --ignore=../OspreyFlow_Build/tests/services/api/test_screening_list_routes.py --ignore=../OspreyFlow_Build/tests/services/api/test_rule_maker_checker_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_rule_maker_checker_routes.py --ignore=../OspreyFlow_Build/tests/services/api/test_strength_influencer_routes.py --ignore=../OspreyFlow_Build/tests/services/api/test_strength_sentence_rules.py --ignore=../OspreyFlow_Build/tests/services/api/working_set/test_connection_strength_access_control.py --ignore=../OspreyFlow_Build/tests/services/api/test_alert_close_approval.py --ignore=../OspreyFlow_Build/tests/services/api/test_rule_schedule.py --ignore=../OspreyFlow_Build/tests/services/api/test_case_routes_without_investigate_live.py --ignore=../OspreyFlow_Build/tests/services/api/test_private_rule_owner_alone.py --ignore=../OspreyFlow_Build/tests/services/api/test_rule_audit_owners_alone_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_private_rule_old_alerts.py --ignore=../OspreyFlow_Build/tests/services/api/test_list_refresh_schedule.py --ignore=../OspreyFlow_Build/tests/services/api/test_load_checks.py --ignore=../OspreyFlow_Build/tests/services/api/test_pin_calls_refresh_live.py --ignore=../OspreyFlow_Build/tests/services/api/test_row_key_withdrawal_ledger.py --ignore=../OspreyFlow_Build/tests/services/api/test_run_metering_ledger.py --ignore=../OspreyFlow_Build/tests/services/api/test_source_refresh_incremental_live.py --ignore=../OspreyFlow_Build/tests/services/api/test_source_refresh_snapshot_live.py --ignore=../OspreyFlow_Build/tests/services/api/test_snapshot_withdrawal_tells_nothing_live.py --ignore=../OspreyFlow_Build/tests/services/api/test_studio_load_stamps_its_case_dataset_live.py --ignore=../OspreyFlow_Build/tests/services/api/test_dataset_load_rule_gate_live.py --ignore=../OspreyFlow_Build/tests/services/api/test_studio_run_now_stamps_its_case_dataset_live.py --ignore=../OspreyFlow_Build/tests/services/api/test_source_watermark_ledger.py --ignore=../OspreyFlow_Build/tests/services/api/test_analyst_layer_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_case_writes_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_composite_writes_live.py --ignore=../OspreyFlow_Build/tests/test_migrate_cases_to_one_dataset_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_target_models_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_dataset_access_route_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_seed_pid_sites_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_submission_store_query.py --ignore=../OspreyFlow_Build/tests/services/api/test_dataset_ontology_route_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_store_commands_route_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_link_ends_route_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_item_documents_route_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_item_provenance_route_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_places_shown_route_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_sites_list_route_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_admin_datasets_unit_route_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_hotlist_values_route_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_org_units_route_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_case_author_routes_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_reports_viewer_case_reads.py --ignore=../OspreyFlow_Build/tests/services/api/test_new_case_reads_an_existing_dataset_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_admin_cases_and_reach_route_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_dashboard_cases_route_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_undeclared_unit_opens_nothing_route_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_submission_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_case_purpose_store.py --ignore=../OspreyFlow_Build/tests/test_seed_target_models_store.py --ignore=../OspreyFlow_Build/tests/test_make_home_cases_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_case_views_store.py --ignore=../OspreyFlow_Build/tests/test_migrate_branches_to_views_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_unconverted_case_merge_live.py --ignore=../OspreyFlow_Build/tests/resolve/test_trigger_layers.py --ignore=../OspreyFlow_Build/tests/scenarios/test_pid_monitoring_storyline.py --ignore=../OspreyFlow_Build/tests/scenarios/test_ledger_monitoring_storyline.py --ignore=../OspreyFlow_Build/tests/services/report_sync/test_report_sync.py --ignore=../OspreyFlow_Build/tests/test_seed_links_replace.py --ignore=../OspreyFlow_Build/tests/test_stamp_datasets.py --ignore=../OspreyFlow_Build/tests/test_stamp_records.py --ignore=../OspreyFlow_Build/tests/test_seed_ledger_screening_rule.py --ignore=../OspreyFlow_Build/tests/harness/test_apply_env.py --ignore=../OspreyFlow_Build/tests/services/api/test_object_transfer.py --ignore=../OspreyFlow_Build/tests/harness/test_first_admin.py --ignore=../OspreyFlow_Build/tests/services/api/test_postgres_dsn.py --ignore=../OspreyFlow_Build/tests/conformance/media_store/test_suite.py --ignore=../OspreyFlow_Build/tests/conformance/recognise_port/test_suite.py --ignore=../OspreyFlow_Build/tests/services/api/test_board_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_drawn_watch_queue_live.py --ignore=../OspreyFlow_Build/tests/services/api/test_rule_drafts_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_rule_editor_routes.py --ignore=../OspreyFlow_Build/tests/services/api/test_rule_editor_pattern_routes.py --ignore=../OspreyFlow_Build/tests/services/api/test_rule_editor_review.py --ignore=../OspreyFlow_Build/tests/test_seed_demo_rules.py --ignore=../OspreyFlow_Build/tests/test_migrate_rules_to_datasets_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_person_ownership_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_grading_change_live.py --ignore=../OspreyFlow_Build/tests/services/api/test_grading_registry.py --ignore=../OspreyFlow_Build/tests/harness/test_restore_drawn_layer.py --ignore=../OspreyFlow_Build/tests/services/api/test_list_connector_store.py --ignore=../OspreyFlow_Build/tests/connectors/test_sql_connector_live.py --ignore=../OspreyFlow_Build/tests/services/api/test_subscribed_lookup_live.py ../OspreyFlow_Build/tests --ignore=../OspreyFlow_Build/tests/services/api/test_promotion_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_external_runs_live.py --ignore=../OspreyFlow_Build/tests/services/api/test_entra_people_live.py --ignore=../OspreyFlow_Build/tests/test_seed_poc_live.py --ignore=../OspreyFlow_Build/tests/test_seed_clickhouse_live.py --ignore=../OspreyFlow_Build/tests/services/search_index/test_feed_live.py --ignore=../OspreyFlow_Build/tests/services/search_index/test_search_leak_live.py --ignore=../OspreyFlow_Build/tests/services/search_index/test_ask_whole_case_leak_live.py --ignore=../OspreyFlow_Build/tests/services/search_index/test_conduit_feed_live.py --ignore=../OspreyFlow_Build/tests/services/search_index/test_rebuild_waits_for_the_graph.py --ignore=../OspreyFlow_Build/tests/services/api/test_batch_expansion_live.py --ignore=../OspreyFlow_Build/tests/services/api/test_working_set_members_route_store.py --ignore=../OspreyFlow_Build/tests/services/api/working_set/test_working_set_record.py --ignore=../OspreyFlow_Build/tests/services/api/working_set/test_working_set_restore.py --ignore=../OspreyFlow_Build/tests/services/api/test_welcome_seen_route_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_unit_counts_in_the_query_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_recipe_runs_of_dataset_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_recipe_runs_counts_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_admin_site_plans_route_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_sites_admin_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_site_plan_purge_store.py --ignore=../OspreyFlow_Build/tests/test_migrate_loads_to_datasets_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_starter_questions_formed.py --ignore=../OspreyFlow_Build/tests/services/api/test_dossier_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_saved_result_store.py --ignore=../OspreyFlow_Build/tests/services/api/test_report_canvas_store.py ) || touch $(TEST_FAILED)
	$(MAKE) live-collect || touch $(TEST_FAILED)
	$(if $(SKIP_JS),,$(MAKE) -C $(CORE) test-js || touch $(TEST_FAILED))
	@if [ -f $(TEST_FAILED) ]; then rm -f $(TEST_FAILED); echo "make test: a part above failed" >&2; exit 1; fi

# 0.7.5's front-end suite (slice K4), the one every page batch adds to: the page service's tests (the kit in
# apps/pages/test/kit runs a page against recorded Conduit answers, with no store and no container), its type check,
# and the GOV.UK tree's scenario tests. On a host whose loopback is closed to the account, run it in a namespace of
# its own (the build server's d246_ns.sh).
test-pages:
	@rm -f $(TEST_FAILED)
	$(IN_CORE) npm run test --workspace apps/pages || touch $(TEST_FAILED)
	$(IN_CORE) npx tsc -p apps/pages/tsconfig.build.json --noEmit || touch $(TEST_FAILED)
	$(IN_CORE) $(PYTEST) -q ../OspreyFlow_Build/tests/glass_trees || touch $(TEST_FAILED)
	@if [ -f $(TEST_FAILED) ]; then rm -f $(TEST_FAILED); echo "make test-pages: a part above failed" >&2; exit 1; fi

# Every live file is imported, offline, though none of its tests runs here (admin's T1 part 2): a live file that
# cannot import (test_schedule_notice.py's alert_to_view, 10 November 2026) fails make test rather than waiting for
# a live run. Collection connects to nothing; the port guard and tests/store_mark.py stand as for any run.
live-collect:
	$(IN_CORE) $(PYTEST) --collect-only -qq -p no:cacheprovider $$(cd $(BUILD) && $(CORE)/.venv/bin/python -m tools.live_select --all | sed 's|^|../OspreyFlow_Build/|')

# AnalyticsPort's suite over both adapters, and the ClickHouse adapter's own cases, against a
# throwaway ClickHouse on 18123 (ADR-114 decision 9). Removed afterwards, pass or fail.
conformance-analytics:
	-docker rm -f osprey-test-clickhouse >/dev/null 2>&1
	docker run -d --name osprey-test-clickhouse -p 18123:8123 \
	  -e CLICKHOUSE_USER=osprey -e CLICKHOUSE_PASSWORD=throwaway \
	  -e CLICKHOUSE_DEFAULT_ACCESS_MANAGEMENT=1 clickhouse/clickhouse-server:25.8.33.6
	@for i in $$(seq 1 60); do curl -sf http://localhost:18123/ping >/dev/null && break; sleep 1; done
	$(IN_CORE) CLICKHOUSE_HTTP_PORT=18123 CLICKHOUSE_USER=osprey CLICKHOUSE_PASSWORD=throwaway \
	  $(PYTEST) ../OspreyFlow_Build/tests/conformance/analytics_port ../OspreyFlow_Build/tests/test_analytics_clickhouse.py \
	  ../OspreyFlow_Build/tests/test_seed_clickhouse_live.py; \
	  status=$$?; docker rm -f osprey-test-clickhouse >/dev/null 2>&1; exit $$status

# RecognisePort against a throwaway recogniser built from services/ner on 8090 (ADR-098 decision
# 2), the sidecar the Stanza adapter calls; spaCy and transformers join where they are installed.
conformance-recognise:
	-docker rm -f osprey-test-ner >/dev/null 2>&1
	cd $(CORE) && docker build --pull --build-arg OSPREY_UPGRADE_STAMP=$(UPGRADE_STAMP) -f services/ner/Dockerfile -t osprey/ner:conformance .
	docker run -d --name osprey-test-ner -p 127.0.0.1:8090:8000 osprey/ner:conformance
	@for i in $$(seq 1 90); do curl -sf http://127.0.0.1:8090/healthz >/dev/null && break; sleep 2; done
	$(IN_CORE) OSPREY_RECOGNISER_URL=http://127.0.0.1:8090 \
	  $(PYTEST) ../OspreyFlow_Build/tests/conformance/recognise_port; \
	  status=$$?; docker rm -f osprey-test-ner >/dev/null 2>&1; exit $$status

# MediaStore's Blob adapter against a throwaway Azurite on 10000, which checks the Shared Key
# signature as Azure does (ADR-114 decision 8); its key is Azurite's published development key.
conformance-media-blob:
	-docker rm -f osprey-test-azurite >/dev/null 2>&1
	docker run -d --name osprey-test-azurite -p 10000:10000 \
	  mcr.microsoft.com/azure-storage/azurite:3.35.0 azurite-blob --blobHost 0.0.0.0 --loose=false
	@for i in $$(seq 1 30); do curl -s http://localhost:10000/ >/dev/null && break; sleep 1; done
	$(IN_CORE) AZURE_STORAGE_ACCOUNT=devstoreaccount1 AZURE_STORAGE_KEY='Eby8vdM02xNOcqFlqUwJPLlmEtlCDXJ1OUzFT50uSRZ6IFsuFq2UVErCz4I6tq/K1SZFPTOtr/KBHBeksoGMGw==' \
	  AZURE_BLOB_ENDPOINT=http://127.0.0.1:10000/devstoreaccount1 \
	  $(PYTEST) ../OspreyFlow_Build/tests/conformance/media_store -k "blob" ../OspreyFlow_Build/tests/test_media_blob.py; \
	  status=$$?; docker rm -f osprey-test-azurite >/dev/null 2>&1; exit $$status

# ADR-114 decision 10: the Small and Enterprise (`cluster/`, Amendment 18) modules for both clouds
# formatted, valid, and holding their own promises (`tests/*.tftest.hcl`, against mock providers) —
# no cloud credentials needed.
TOFU := docker run --rm -v "$(CURDIR)/$(CORE)/deploy/opentofu:/w" ghcr.io/opentofu/opentofu:1.10.6
opentofu-check:
	$(TOFU) -chdir=/w fmt -check -recursive
	@for module in small/aws small/azure cluster/aws cluster/azure; do \
	  $(TOFU) -chdir=/w/$$module init -backend=false -input=false -no-color >/dev/null && \
	  $(TOFU) -chdir=/w/$$module validate -no-color && \
	  $(TOFU) -chdir=/w/$$module test -no-color || exit 1; \
	done

# 05 §3b: the Enterprise chart linted, and rendered from the cluster values both clouds produce —
# valid Kubernetes, no Secret, only the proxy published, every store on its own volumes; the
# images it names are ones the release builds; the proxy's own health check passes against the
# real Caddy on HTTPS and HTTP. Helm, kubeconform and Caddy as pinned images.
HELM := docker run --rm -v "$(CURDIR)/$(CORE)/deploy/helm/ospreyflow:/chart:ro" alpine/helm:3.16.3
# Its pytest half (test_helm_chart, test_cluster_render, test_release_matrix, test_proxy_health) runs in `make test`,
# which collects those files; it is not run twice (the owner's ruling of 29 November 2026).
chart-check:
	$(HELM) lint /chart

# ADR-148 decision 14: the `cloud-platform` profile rendered, templated by Helm and held to the shared
# platform's rules (root, a named or other UID or GID, privilege, a low port, RWX, hostPath, a foreign
# registry, no deny-egress, open egress, ingress from other tenants, no resources, a Dockerfile not 10001);
# each rule red on a planted fault by its own test (rule 15); the Terraform formatted and valid. Docker.
# Its rules' planted-fault tests (tests/cp_policy_check, test_cloud_platform_render) run in `make test`, which
# collects them; here, the real tree's run alone (the owner's ruling of 29 November 2026).
cp-policy-check:
	$(IN_CORE) PYTHONPATH=.:packages:$(BUILD) $(PY) -m tools.cp_policy_check

# ADR-114 decision 9: two Conduit processes on one ClickHouse, against the `dev-up` stores and a
# throwaway ClickHouse on 18123 (run by `test-all` once `dev-up` is up).
statelessness-clickhouse:
	-docker rm -f osprey-test-clickhouse >/dev/null 2>&1
	docker run -d --name osprey-test-clickhouse -p 18123:8123 \
	  -e CLICKHOUSE_USER=osprey -e CLICKHOUSE_PASSWORD=throwaway \
	  -e CLICKHOUSE_DEFAULT_ACCESS_MANAGEMENT=1 clickhouse/clickhouse-server:25.8.33.6
	@for i in $$(seq 1 60); do curl -sf http://localhost:18123/ping >/dev/null && break; sleep 1; done
	$(IN_CORE) CLICKHOUSE_HTTP_PORT=18123 CLICKHOUSE_USER=osprey CLICKHOUSE_PASSWORD=throwaway \
	  $(PYTEST) ../OspreyFlow_Build/tests/services/api/test_statelessness_clickhouse.py; \
	  status=$$?; docker rm -f osprey-test-clickhouse >/dev/null 2>&1; exit $$status

# The five token-exchange tests against a real Keycloak carrying this repository's own realm
# (owner ruling R8). Port 8082, so it never collides with a deployment's Keycloak on 8081.
idp-test:
	@$(IN_CORE) rm -rf .idp-test && mkdir -p .idp-test
	$(IN_CORE) PYTHONPATH=.:packages:$(BUILD) $(PY) -m tools.idp_test_realm --write-realm .idp-test/realm.json
	-docker rm -f osprey-idp-test >/dev/null 2>&1
	$(IN_CORE) docker run -d --name osprey-idp-test -p 8082:8080 \
	  -e KC_BOOTSTRAP_ADMIN_USERNAME=admin -e KC_BOOTSTRAP_ADMIN_PASSWORD=admin \
	  -e KC_HEALTH_ENABLED=true \
	  -v "$$PWD/.idp-test/realm.json:/opt/keycloak/data/import/realm.json:ro" \
	  quay.io/keycloak/keycloak:26.0 start-dev --import-realm --features=token-exchange
	$(IN_CORE) PYTHONPATH=.:packages:$(BUILD) $(PY) -m tools.idp_test_realm --configure --issuer http://localhost:8082
	$(IN_CORE) OSPREY_TEST_KEYCLOAK_URL=http://localhost:8082 \
	  $(PYTEST) -v ../OspreyFlow_Build/tests/services/api/test_revoked_principal_precheck.py; \
	  status=$$?; docker rm -f osprey-idp-test >/dev/null 2>&1; rm -rf .idp-test; exit $$status

# Everything `make test` skips because it needs a live store, against a fresh `dev-up` ArcadeDB
# (`rm -fsv arcadedb` resets it without deleting the model caches; measured 27 September 2026).
test-all: idp-test conformance-analytics conformance-media-blob
	$(IN_CORE) docker compose -f deploy/compose/dev.yaml rm -fsv arcadedb
	$(IN_CORE) docker compose -f deploy/compose/dev.yaml down
	$(IN_CORE) docker compose -f deploy/compose/dev.yaml up -d --wait
	$(IN_CORE) $(PYTEST) ../OspreyFlow_Build/tests/conformance/graph_port ../OspreyFlow_Build/tests/conformance/model_port ../OspreyFlow_Build/tests/golden ../OspreyFlow_Build/tests/scenarios/test_witness_statement_extraction.py ../OspreyFlow_Build/tests/ingest ../OspreyFlow_Build/tests/scenarios/test_phase3_working_set.py ../OspreyFlow_Build/tests/scenarios/test_hmp_graph.py ../OspreyFlow_Build/tests/services/api/test_valkey_store.py ../OspreyFlow_Build/tests/services/api/test_statelessness.py ../OspreyFlow_Build/tests/services/api/test_sites_store.py ../OspreyFlow_Build/tests/services/api/test_tile_cache.py ../OspreyFlow_Build/tests/services/api/test_prefetch.py ../OspreyFlow_Build/tests/geocoder/test_match_live.py ../OspreyFlow_Build/tests/services/api/test_assessments.py ../OspreyFlow_Build/tests/test_case_seed.py ../OspreyFlow_Build/tests/services/api/test_investigation_access_store.py ../OspreyFlow_Build/tests/services/api/test_custom_roles_store.py ../OspreyFlow_Build/tests/services/api/test_disable_l38_transfers.py ../OspreyFlow_Build/tests/services/api/test_admin_converted_views.py ../OspreyFlow_Build/tests/services/api/test_link_notes_store.py ../OspreyFlow_Build/tests/services/api/test_case_brief_store.py ../OspreyFlow_Build/tests/services/api/test_dossier_store.py ../OspreyFlow_Build/tests/services/api/test_saved_result_store.py ../OspreyFlow_Build/tests/services/api/test_report_canvas_store.py ../OspreyFlow_Build/tests/services/api/test_case_routes_without_investigate_live.py ../OspreyFlow_Build/tests/services/api/test_private_rule_owner_alone.py ../OspreyFlow_Build/tests/services/api/test_rule_audit_owners_alone_store.py ../OspreyFlow_Build/tests/services/api/test_private_rule_old_alerts.py ../OspreyFlow_Build/tests/services/api/test_link_changes_store.py ../OspreyFlow_Build/tests/services/api/test_entity_pictures.py ../OspreyFlow_Build/tests/services/api/test_link_type_store.py ../OspreyFlow_Build/tests/services/api/test_suppression.py ../OspreyFlow_Build/tests/services/api/test_assessment_routes.py ../OspreyFlow_Build/tests/services/api/test_export.py ../OspreyFlow_Build/tests/services/api/test_export_routes.py ../OspreyFlow_Build/tests/services/api/test_change_stream.py ../OspreyFlow_Build/tests/services/api/test_alerts.py ../OspreyFlow_Build/tests/services/api/test_pattern_store.py ../OspreyFlow_Build/tests/services/api/test_hotlists.py ../OspreyFlow_Build/tests/services/api/test_history_relabel.py ../OspreyFlow_Build/tests/services/api/test_monitors.py ../OspreyFlow_Build/tests/services/api/test_evaluation.py ../OspreyFlow_Build/tests/resolve/test_projection_access_control.py ../OspreyFlow_Build/tests/resolve/test_trigger.py ../OspreyFlow_Build/tests/scenarios/test_phase6a_glass_surfaces.py ../OspreyFlow_Build/tests/services/api/test_access.py ../OspreyFlow_Build/tests/services/api/test_pid_access_control.py ../OspreyFlow_Build/tests/services/api/test_dossier_access_control.py ../OspreyFlow_Build/tests/services/api/test_review.py ../OspreyFlow_Build/tests/services/api/test_review_store.py ../OspreyFlow_Build/tests/services/api/test_studio_recipes_store.py ../OspreyFlow_Build/tests/services/api/working_set/test_compute_access_control.py ../OspreyFlow_Build/tests/services/api/working_set/test_no_corpus_count_reveals_a_secret_link.py ../OspreyFlow_Build/tests/services/api/working_set/test_seed_against_the_vault.py ../OspreyFlow_Build/tests/services/api/working_set/test_link_weight_on_the_wire.py ../OspreyFlow_Build/tests/services/api/working_set/test_explain_cluster_access_control.py ../OspreyFlow_Build/tests/services/api/working_set/test_manual_resolution_access_control.py ../OspreyFlow_Build/tests/services/api/working_set/test_resolution_threshold_access_control.py ../OspreyFlow_Build/tests/scenarios/test_phase7_stage6c_watch_routes.py ../OspreyFlow_Build/tests/scenarios/test_fixture_corp_shape.py ../OspreyFlow_Build/tests/services/api/test_worker.py ../OspreyFlow_Build/tests/services/api/test_worker_replicas.py ../OspreyFlow_Build/tests/services/api/test_recipe_runs.py ../OspreyFlow_Build/tests/services/api/test_recipe_run_ledger.py ../OspreyFlow_Build/tests/services/api/test_schedule_executor.py ../OspreyFlow_Build/tests/services/api/test_scheduler_lifespan.py ../OspreyFlow_Build/tests/services/api/test_recipe_pins_lifespan.py ../OspreyFlow_Build/tests/services/api/test_schedule_notice.py
	$(MAKE) statelessness-clickhouse

# Owner ruling R5's closing-pass proof against a rendered deployment; never in `ci`.
exit-over-the-wire:
	$(IN_CORE) OSPREY_TEST_OVER_THE_WIRE=1 $(PYTEST) -p no:randomly \
	  ../OspreyFlow_Build/tests/scenarios/test_phase8_exit_over_the_wire.py

# Is CI green on the pushed commit — needs network access and an Actions-read token.
ci-status:
	$(IN_CORE) PYTHONPATH=.:packages:$(BUILD) $(PY) -m tools.ci_status_check

# CI's own jobs on this computer, with act (nektos/act, `brew install act`), as GitHub would run
# them for a pull request: the working tree as it is, in act's Ubuntu image, natively (arm64 on
# an Apple-silicon Mac). JOBS names them; `act -l` lists them. Example: make ci-local JOBS="lint
# typecheck test". What it does not reproduce: GitHub's hardware. The performance gate's thresholds
# are calibrated against GitHub's runners, and a first-frame cost seen only there (Sigma 4, 20 October
# 2026: 15 s on GitHub, nothing here, in Linux or in x86 emulation) shows only there.
JOBS ?= lint typecheck
ACT_IMAGE ?= catthehacker/ubuntu:act-latest
ci-local:
	@command -v act >/dev/null || { echo "ci-local: act is not installed (brew install act)"; exit 1; }
	@cd .. && for job in $(JOBS); do \
	  echo "== $$job"; \
	  act pull_request -W .github/workflows/ci.yml -j $$job -P ubuntu-latest=$(ACT_IMAGE) --pull=false || exit 1; \
	done

# The user repository (ADR-114 Amendment 2): Core exactly as committed at COMMIT, into the empty
# folder OUT outside this repository — or nothing, naming each file that must not leave. Pushing is
# the owner's. Example: make publish-user-repo COMMIT=HEAD OUT=../../ospreyflow-user
COMMIT ?= HEAD
publish-user-repo:
	@test -n "$(OUT)" || { echo "publish-user-repo: say where, e.g. OUT=../../ospreyflow-user"; exit 2; }
	$(IN_CORE) PYTHONPATH=.:packages:$(BUILD) $(PY) -m tools.publish_user_repo $(COMMIT) $(abspath $(OUT))
