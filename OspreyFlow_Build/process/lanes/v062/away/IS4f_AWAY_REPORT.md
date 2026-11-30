# IS4f away report: "use it only" in the ingest engine

Away build session, 29 November 2026. I worked alone on branch `away/IS4f`, made from `origin/main` at `cb78fbec1`,
under the owner's word of that day. The brief is `drafts/studio-editor`'s
`slices/drafts_2026-11-29/studio_editor/IS4f.md`. Its two blocking questions are settled by the owner's answers:

- **O1 (a):** "use it only" is in 0.7.0.
- **O4 (a):** a released row is re-run as the held run's own principal.

This is a Conduit and engine part. It builds no page and has no Default twin.

## What was built

1. **The schema.** `RecipeEntity.on_match` now takes a third value, `reference_only`, shown as "use it only"
   (`packages/schemas/ingest.py`). The TypeScript is regenerated (`OnMatch = "reference" | "reference_only" | "create"`).
   New fields:
   - `LoadReport.held_by_item`;
   - `LoadReport.release_notes`;
   - `LoadReport.unmatched`, excluded from every dump, so no route or view carries it;
   - the same counts on `LoadReportView`, `PipelineRunReport` and `PipelineRunReportView`;
   - `VerifyReport.would_hold`.
2. **The engine** (`services/ingest/engine.py`).
   - Before any element of a row is written, `_use_it_only_miss` looks up each `reference_only` item. It looks first in
     the run's own index, then calls `find_node` as the run's principal.
   - On a miss, the row writes nothing at all: not its other items, and no link that names the item. It goes into
     `LoadReport.unmatched` with its reason: "No Organisation with org_ref AAA-#### was found; this pipeline uses it
     only." The reason gives the type and the field, and the value only shape-masked (`profiler._shape_mask`).
   - A node the principal may not read is a miss, and nothing tells it apart from a missing node (rule 3).
   - A held row keeps no row key, so its release can load it.
   - `_write_entity` refuses to create a `reference_only` item, as a second line of defence.
   - The dry run (Test) skips such a row and counts it in `would_hold`, by item.
   - `run_recipe` now takes `holds_unmatched`. A caller that cannot hold rows is refused in words, so no row is ever
     dropped silently. Those callers are the CLI, the seeds, the site grid and the basemap builder.
3. **The hold** (`services/api/studio_publish.load_with_rules`). Each miss becomes a `HeldRow`. It carries:
   - `rule_id` `use_it_only`, and its reason;
   - its own row's marking, from `row_marking`, as a rule's hold is marked;
   - the recipe and its version, and the load.

   The rows go into the held-rows store passed as `held_store`, or the rules' own store. A run with neither is refused
   before commit, and nothing is written. `rows_held` counts these rows. The run paths in `recipe_run.py` and
   `pipeline_run.py` pass `deps.held_rows`, so rows are held whether or not the case has rules.
4. **The match rule** (`services/ingest/recipe_rules.py`).
   - `reference_match_problems` now judges `reference_only` as it judges `reference`. The old `!= "reference"` test is
     gone.
   - It refuses `reference_only` with no `match_on`.
   - Its words say "every row would be held". It runs at Map save, at publish and at run.
5. **Release** (`services/api/app.py`, `_release_use_it_only` and `_held_runs_principal`; `services/api/rule_holds.py`,
   `release_use_it_only_rows`).
   - Use-it-only rows are re-run against the version they were held under. They run as the held run's own principal:
     `RecipeRunStore.run_as_of_load`, a new read, resolved afresh through the identity resolver. They never run as the
     releaser.
   - The releaser's own principal is used only when they are that same identity.
   - A row whose item is found now is written, and its hold is closed as released.
   - A row whose item is still not found stays held. No second copy is written, and the answer's `release_notes` says
     so in words. The words are the same whether the item is missing or only the releaser may see it.
   - A release whose run is not on record, or whose principal cannot be resolved, is refused in words and loads nothing.
   - Rule holds and use-it-only holds must be released separately.
   - The case's rules judge the re-run and fail closed.
   - Drawn-watch alerts are counted to the releaser only when the load ran as them (rule 7).
   - Rejection is unchanged.
6. **The specification** (rule 11).
   - `spec/09_INGEST_STUDIO.md` §4, "Match on, and on match", has a new "Three choices" passage: what a miss does,
     where the row goes, who releases it, as whom, and what release does.
   - `spec/03_CONDUIT_MIDDLEWARE.md` changes in three places: the held-rows routes in §3.8a, the held-rows paragraph,
     and Verify's would-hold.
   - The brief's "§5 where it names `on_match`" does not exist: §5 never names it. I edited the places that do.

## Red and green

The commands are run from `OspreyFlow_Core` in the worktree, through `~/osprey-d246/d246_ns.sh` with
`REPO=/home/ospreyflow_build/away-model`:

```
.venv/bin/python -m pytest -c ../OspreyFlow_Build/pytest.ini -q -p no:randomly \
  ../OspreyFlow_Build/tests/ingest/test_use_it_only.py \
  ../OspreyFlow_Build/tests/services/api/test_use_it_only_held_rows_routes.py
```

- **Red on main.** The tests were committed first (`30a9164d0`). They failed with `ImportError: cannot import name
  'USE_IT_ONLY_RULE_ID'`, since there was no third value.
- **Green.** 24 passed and 1 failed. The one failure is
  `test_a_held_row_shows_nothing_its_reader_may_not_read`, X4's live test against Postgres. It fails here on
  `Connect call failed ('127.0.0.1', 59992)`, because the wrapper has no stores (see "What I could not check").
- **Each planted fault, alone, at its real call site** (`/tmp/is4f/plant.py`, restored with `git checkout` after each).
  Every one turns its case red.

| Fault planted | Red case |
| --- | --- |
| today's fall-through to create (the hold and the second-line refusal removed) | `test_a_miss_under_use_it_only_creates_no_node`, `test_a_held_row_writes_no_element_of_it` |
| the reason saying "not visible" | `test_a_node_above_the_principals_clearance_is_held_exactly_as_a_miss` |
| the rule's old `!= "reference"` | `test_use_it_only_on_an_unindexed_property_is_refused` |
| the no-`match_on` rule asked only at save | `test_use_it_only_without_match_on_is_refused_at_save_publish_and_run` |
| the dry run writing the held row's elements | `test_a_dry_run_says_would_hold_and_holds_nothing` |
| a release that does not re-run the row | `test_a_release_after_the_item_was_loaded_writes_the_row_and_closes_the_hold` |
| the re-run made as the releaser | `test_a_release_finding_an_item_only_the_releaser_may_see_holds_the_row_again` |
| the held count given where the counts are withheld | `test_the_run_report_counts_the_held_rows_by_item_and_withholds_them` |
| no store, and the rows dropped | `test_a_hold_with_no_store_refuses_the_load_and_writes_nothing` |
| the held row's key kept | `test_a_held_row_keeps_no_row_key` |
| a direct caller dropping held rows | `test_a_caller_that_cannot_hold_is_refused_and_drops_no_row` |
| Verify dropping `would_hold` | `test_test_reports_what_a_load_would_hold` |

**The brief's checks.** I ran `test_reference_match_guard`, `test_studio_map_routes`, `test_studio_publish_routes`,
`test_doc_citations_check`, `test_recipe_engine_end_to_end`, `test_typology_rule_routes`, `test_route_rights`,
`test_row_keys`, `test_drawn_watch_release`, `test_load_records`, `test_load_record_created_and_merged` and
`test_recipe_run_path`. The result was 148 passed and 30 failed. Every one of the 30 failures is a store connection
refused, to ArcadeDB on httpx or to Postgres on 59992. None is an assertion.

- `schemas-check`: "634 generated types match committed output."
- `ruff check .`: clean.
- The whole of `tests/ingest`, run with `-n 6 --dist loadgroup --tb=line`: 1204 passed, 14 skipped, 95 failed and 247
  errors. Every one of the 342 failures and errors is a store connection refused, to ArcadeDB, Postgres or the object store
  (`localhost port 59995`). I filtered the tracebacks: none is an assertion.
- `tests/schemas`, `test_report_figures_withheld` and `test_load_checks`, beside this part's two files: 317 passed. The
  1 failure and 4 errors are store connections.

## Files touched

- `OspreyFlow_Core/packages/schemas/ingest.py`, and the regenerated `packages/schemas/generated/*.ts`.
- `OspreyFlow_Core/services/ingest/engine.py`, `recipe_rules.py`.
- `OspreyFlow_Core/services/api/studio_publish.py`, `rule_holds.py`, `app.py` (the release route),
  `recipe_runs.py` (`run_as_of_load`), `recipe_run.py`, `pipeline_run.py`, `studio_verify.py`, `load_records.py`.
- `OspreyFlow_Build/spec/09_INGEST_STUDIO.md`, `spec/03_CONDUIT_MIDDLEWARE.md`.
- New: `OspreyFlow_Build/tests/ingest/test_use_it_only.py`,
  `OspreyFlow_Build/tests/services/api/test_use_it_only_held_rows_routes.py`.

**Shared lists added to:** none. There is no new route, so `ROUTE_RIGHTS` is unchanged, and there is no page list
entry. The store gets **no new column or table**: the run's principal is read from the run ledger (`recipe_runs.run_as`,
by `load_id`), so the brief's point 6 (a migration waits for the owner) does not arise.

## Built to (a), for the owner to confirm

1. **The value's name** (brief Q2): `reference_only`.
2. **A held row writes nothing at all** (brief point 3): not the row's other items, and not only the link naming the
   item. The whole row is what release re-runs.
3. **A row still not found on release stays held.** Its original hold stays open, and no second copy is written. The
   hold is not closed and re-held under the release's load.
4. **The case's rules judge a use-it-only release and fail closed.** A rule hold's release runs with
   `fail_closed=False`, because there the release is the human judgement. Here the person has judged only whether to try
   again, so a rule that cannot judge the row still holds it, as a rule hold.
5. **Rule holds and use-it-only holds must be released in separate requests.** Each kind runs as a different principal.
6. **Drawn-watch alerts** from a use-it-only release are counted to the releaser only when the load ran as them.

## Of the owner's kind

- **O4 is built as (a).** A release never runs as the releaser, and has no fallback to the releaser. When the run's
  identity cannot be resolved (it was revoked, or Token Exchange is unavailable), the release is refused, so those rows
  can only be rejected, or loaded by running the pipeline again. That is the fail-closed reading of (a). Please confirm
  it.
- **No decision record is needed.** X4 is accepted. I edited nothing in `spec/06_DECISIONS.md`.

## What I could not check, and the gaps a stranger would list

- **The live store cases.** The test wrapper starts no Postgres or ArcadeDB, so these were not run here:
  - X4's own `test_a_held_row_shows_nothing_its_reader_may_not_read`;
  - the live parts of the checks list;
  - `RecipeRunStore.run_as_of_load`'s SQL. Its branch-load match, `starts_with($1, load_id || ':')`, is unrun.

  CI's stores will run them.
- **A staged pipeline's held row cannot be released.** Its rows are the Map table's, and the plain run path refuses a
  recipe with staging steps without their refs (`_refuse_staging_without_its_refs`). The release is refused in words.
  This is the same today for a rule's hold on a staged pipeline. I left it alone. It is a backlog row if releases of
  staged rows are wanted.
- **Within one row, a `reference_only` item is not found by an item the same row creates.** The lookup runs before the
  row writes, so such a row is held. An earlier row of the same load does count.
- **A row with two use-it-only misses** gives the first one's reason only.
- **Not done here, as the brief says.** The React inspector still offers two choices (`ElementInspector.tsx:385-394`, a
  React backlog row), and the GOV.UK page's third choice is IS4c3's.

## Catch-up, 29 November 2026

Reviewed on 30 November 2026 as part of unit EDIT1 (`process/lanes/v062/away/EDIT1_UNIT_REPORT.md`), on branch `catchup/editor`.

- **Level with** origin/main `d0027a2a4` (`merge: slice GRAPH1b (GG2)`), with `catchup/studio3` (`5ef783e1b`) and `away/PV2` (`d338ffb41`)
  merged in; this part's tip ``1dc518bd6`` is an ancestor.
- **Tests run** (through `d246_ns.sh`, nice 19): root `npm run typecheck` 0 errors; `mypy packages services harness` clean; the page
  service's whole vitest suite 2,060 of 2,061 (CS38, load: green alone); all of `tests/glass_trees` 2,376 passed, 2 failed, the two
  fixed (MF25's citation) and then green; the unit's browser specs (keyboard and scripts-off: pipeline*, map-step, studio-dataset-map)
  43 of 43; IS4f's and IS4e's Conduit tests 26 of 27 (the one needs Postgres, not in the wrapper).
- **Fixed** (the unit's, none in this part's own code unless named): the page list's and route list's union duplicates, the test world's
  `tree` option, IS4a's fake recipe read shadowing Connect's, SN14's link, main's MapLibre manifest filter, the no-branches gate's
  `PIPELINE_FILES`, MF25's citation (`be33a06ca`, `6ea8ae679`, `ed2c2c4f7`, `5d650699e`).

A review session, alone, on branch `catchup/model` (worktree `~/away-rv-model`), on the owner's word of 29 November 2026.
**Level with `origin/main` at `7a256e323`.** The branch was first made level with `28979a5de`. It merged `catchup/studio`, then
`away/IS2c2`, which holds IS4f, IS2b, IS2c1 and IS2c2 and the first Studio unit through `away/IS5e1`. Main moved during the
session, so it merged `origin/main` again. No merge had a conflict.

**Tests run.** All through `~/osprey-d246/d246_ns.sh` at nice 19, from `OspreyFlow_Core`, with `REPO=~/away-rv-model`:
- `.venv/bin/python -m pytest -c ../OspreyFlow_Build/pytest.ini -q -n 6 --dist loadgroup --tb=line` over this part's two
  files, the brief's checks (`test_recipe_engine_end_to_end`, `test_reference_match_guard`, `test_typology_rule_routes`,
  `test_studio_map_routes`, `test_studio_publish_routes`, `test_route_rights`, `test_doc_citations_check`), the unit's other
  Conduit files and all of `tests/glass_trees`. The result was 2012 passed, 32 failed, 28 errors and 1 xfailed.
  - Every failure but one is a store connection refused (Postgres 59992, or ArcadeDB on httpx). I read every final `E` line.
  - The one assertion was `test_glass_shared_admin_clients.py::test_the_place_routes_record_is_written_and_read_at_the_package_path`,
    which is IS2c1's and IS2c2's (fixed, below).
- After the fixes, this part's two files: 23 passed and 1 xfailed (R1, below). The other failure is X4's live case, on the
  store connection.
- `python -m tools.schemas_check`: "639 generated types match committed output."
- `ruff check .`: clean.
- `make -C ../OspreyFlow_Build citation-check ui-words-check design-check route-coverage-check test-file-coverage-check`:
  - red at first on `test-file-coverage-check` (finding 3);
  - green after the fix.

**My own planted faults**, each applied alone and restored:
- **The re-run made as the releaser** (`_held_runs_principal` returning the releaser). Five cases went red: the three release
  cases and the two refusals. My R1 case went from expected-fail to an unexpected pass. That shows R1's leak exists only
  under O4 (a).
- **The held row marked at the pipeline's default, not `row_marking`.** My new case went red (finding 2). No existing case
  could see it.

**Findings.**
1. **Kind 2, security: OPEN, and it holds IS4f.** A release's outcome tells a less-cleared releaser that an item exists which
   they may not see. Under O4 (a), the row is re-run as the held run's principal. If that principal is cleared above the
   releaser, and an item the releaser may not see has been loaded since, the row is written and its hold closes as
   "released". With no such item, the row stays held and the answer says so. The releaser can tell the two apart, which
   breaks rule 3.
   - **Shown red:** `test_a_release_tells_its_releaser_nothing_of_an_item_only_the_run_may_see`
     (`tests/services/api/test_use_it_only_held_rows_routes.py`, strict xfail). An OFFICIAL releaser and a SECRET run give
     `('released', [])` against `('held', ['Row 0 is still held: …'])`.
   - **Not fixed.** Every fix narrows what O4 (a) lets a release do, so it is the owner's: question R1 in
     `MOD1_UNIT_REPORT.md`.
2. **Kind 2, an access rule unproven: FIXED.** No case showed that a held row takes its own row's marking. The existing
   case's row and pipeline are both OFFICIAL, so a hold made at the pipeline's default passed.
   - Added `test_a_held_row_is_held_at_its_rows_own_higher_marking` (`tests/ingest/test_use_it_only.py`).
   - Red with the default planted at `_use_it_only_held_rows`; green as built.
3. **Kind 2, rule 4's proof not wired into CI: FIXED.** X4's live case, `test_a_held_row_shows_nothing_its_reader_may_not_read`,
   was in `tests/services/api/test_use_it_only_held_rows_routes.py`.
   - That file was in no CI job: neither the test job's ignore list nor any live-service job.
     `test-file-coverage-check` said so, red.
   - I moved the case unchanged into `tests/ingest/test_use_it_only.py`. The test job ignores that folder, and the
     live-service job runs it whole.
   - The check is now green, and no CI file was touched.
4. **Kind 3, backlog:**
   - X4's live case and `RecipeRunStore.run_as_of_load`'s SQL (`starts_with($1, load_id || ':')`) have never run against
     Postgres. CI's live-service job is the first place they will run.
   - Held rows are written after the graph transaction commits, as rule holds already are. If that write fails, the rows
     are lost without a word (rule 2). This is the existing rule-hold pattern, extended.
   - A staged pipeline's held row cannot be released; the builder said so.
   - A row with two use-it-only misses gives the first one's reason only.
   - A `reference_only` item is never satisfied by an item the same row creates.
   - The away report's "24 passed" does not match the 23 tests in the two files at its tip. This is a count only.
5. **Kind 4, the owner's.** The builder asked for these to be confirmed:
   - a release fails closed when the run's identity cannot be resolved;
   - its rules judge it failing closed;
   - the two kinds of hold are released apart.

   They are in `MOD1_UNIT_REPORT.md` as R2.

**Event ends and analytics:** none. Nothing here draws, counts or groups by an event's end, or reads cross-filter,
histogram or first-seen. A release loads its events through `AnalyticsPort.load_events`, a write, as every load does.
