# IS6b2 — a whole-dataset load's report, read back: away report (29 November 2026)

Branch `away/IS6b2`, made from `away/IS6b1` at `3704d8dba`. Built from the brief `IS6b2.md` (on `drafts/dataset-load`) and to
the owner's answer L5 (a). **ADR-141 Amendment 4 is not applied**; this part is built to its item 8 as written.

**Size: M**, one round.

## What was built

- **Two reads**, both under the dataset's own gate (`StudioDatasetDep`) with `edit_pipelines`:
  - **`GET /v1/datasets/{dataset_id}/loads?limit=&before=`** (`list_dataset_loads`):
    - newest first;
    - `limit` from 1 to 50 (`MAX_LOADS_A_PAGE`), refused 422 above it, never cut;
    - `before`, an opaque cursor of (start time, id). A cursor this route did not give is 422;
    - `next_before` when more follow;
    - **filtered before it is cut**: a load the reader may not see is neither listed, counted nor moves the cursor.
  - **`GET /v1/datasets/{dataset_id}/loads/{load_id}`** (`read_dataset_load`): one load's report. Three cases are one 404,
    `{"detail":"not_found"}`, the dataset gate's own bytes:
    - a load of another dataset;
    - a load holding a pipeline the reader cannot see;
    - a load that does not exist.
- **Who sees a load** (`may_read`): a reader whose own listing (`pipelines_of(list_all(reader))`) holds every pipeline in its
  plan. **A load with no step is shown only to readers of its starter's unit** (see the findings).
- **The report** (`report_for`, pure, with `DatasetLoadReport` in `packages/schemas/dataset_load.py`):
  - who started it and when, and the order's number or "No run order was stored, so the pipelines ran one at a time by name.";
  - its status: `running`, `finished`, or `did_not_finish` for a running load whose heartbeat is past `HEARTBEAT_BOUND`
    (`state_of`). It is never read as running past the bound;
  - a summary, for example "2 ran, 1 failed, 1 not run";
  - `where_it_stopped`: each failure or start refusal and every pipeline it stopped, directly or through another;
  - the steps in plan order, each with:
    - the reader's own label, and the version;
    - the outcome in words: ran, running, "waiting to run", "failed: <the run's own words>" (only where the ledger gives them to
      this reader), or "not run: …". In a load that did not finish, a step is "stopped part way" or "not run: the load did not
      finish";
    - **`counts`, the ledger's own `_schedule_run_view` for this reader**, so a count the reader may not see is withheld exactly
      as the ledger withholds it, never 0. `counts_words` says "withheld" (`COUNTS_WITHHELD`), or "could not be read"
      (`COUNTS_UNREADABLE`) when the ledger row raises or is missing.
- **The list's lines** (`summary_of`) use the same state and counts as the report.
- **Schemas** `DatasetLoadStepView`, `DatasetLoadReport`, `DatasetLoadSummary` and `DatasetLoadList`, with their TypeScript
  generated.
- **The specification.**
  - `spec/09` §1.2 gains "The report".
  - Scenario DL gains rows **DL21 to DL34**. The section's status line names the routes and the test.
  - `spec/03` gains the two routes.

## Red, then green

The commands are run as in IS6b1's report, from the worktree's `OspreyFlow_Core` through `~/osprey-d246/d246_ns.sh`.

- **Red first.** Commit `fcf46046e` holds the test, run on IS6b1's tip:
  `ImportError: cannot import name 'COUNTS_UNREADABLE' from 'services.api.dataset_loads'`. There is no read route there.
- **Green.** `test_dataset_load_report.py` and `test_dataset_load.py` give **65 passed**.
- **Planted faults** (`~/away-load-tools/plants_is6b2.py`). Each puts one fault in the real code and puts the file back after.
  **All 14 are red.**

  | Plant | Cases | Result |
  | --- | --- | --- |
  | steps sorted by name | DL21 | 1 failed |
  | a withheld count shown (the run read as a SECRET reader) | DL22 | 2 failed |
  | the summary counts more than the steps | DL23 | 1 failed |
  | **the list filtered after it is cut** | DL24 | 1 failed |
  | a hidden load answered 403 | DL25, DL26 | 3 failed |
  | the empty plan shown to every unit | DL26 | 1 failed |
  | the load's dataset not checked | DL27 | 1 failed |
  | the gate and the right dropped | DL28 | 3 failed |
  | running read without the heartbeat | DL29, DL30 | 1 failed |
  | a bare slice of 50, no cursor | DL31 | 1 failed |
  | a limit past 50 accepted | DL31 | 1 failed |
  | an unreadable run drawn as no run | DL32 | 1 failed |
  | no order said as an order | DL33 | 1 failed |
  | the chain named by its direct wait alone | DL21 | 2 failed |

- **The neighbouring suites.** One run took **823 passed**:
  - the two load tests and `test_dataset_run_order.py`;
  - `test_route_rights.py`'s pure table cases;
  - `test_investigation_levels.py`, `test_place_routes.py`, `test_composite_schedules.py` and `test_audit_kinds.py`;
  - the doc-citation, UI-words and no-client gates;
  - `tests/schemas` and `test_schedule_admin_routes.py`.

  `ruff check services/api packages/schemas`, `ruff format` and `mypy` on the changed modules are clean. The schema drift check's
  result is at the end of this file.

## Files touched

- **Code:**
  - `services/api/dataset_loads.py`: the report section;
  - `services/api/app.py`: the two routes;
  - `packages/schemas/dataset_load.py`, with four new generated `.ts` files and `generated/index.ts`.
- **Tests:**
  - `tests/services/api/test_dataset_load_report.py`, which is new;
  - `test_route_rights.py`, which gains two rows;
  - `test_place_routes.py`, which gains a rule (ingest). `placesByRole.json` is unchanged, because `edit_pipelines` already opens
    the Studio.
- **The specification:** `spec/03`, `spec/08` and `spec/09`.

## Shared lists added to

- `ROUTE_RIGHTS` (`list_dataset_loads` and `read_dataset_load`, both `edit_pipelines`)
- `PLACE_RULES`
- `generate_ts.ALL_MODELS`, through `schemas.dataset_load.ALL_MODELS`
- `spec/03`'s route table

**Scan map:** `test_dataset_load_report.py` walks no folder.

## Not checked here

- **The live store.** The list reads `PostgresDatasetLoadStore.of_dataset` whole, then filters and pages in the Conduit. Its live
  case is IS6b1's, unrun here for the same reason: there is no Postgres under this wrapper.
- **`test_route_rights.py`'s live cases**, as in IS6b1.
- **The read is unbounded.** `of_dataset` reads every load of the dataset before filtering. Filtering in the `WHERE` clause is not
  possible, because who may see a load depends on each reader's listing, so the read cannot be narrowed there. At the expected
  number of loads (a person's action, one at a time per unit) this is small. A dataset with tens of thousands of loads would want
  an index-ordered read in batches. That is not built.

## Built to (a), for the owner to confirm

1. **The starter's name** (IS6b2 Q1): the account id, as the run-order line names `saved_by`.
2. **The heartbeat bound** (Q2). See IS6b1's report: a beat every 60 s on its own timer, and a bound of 30 minutes. A slow
   pipeline is therefore never read as stopped, which is what (a) asked for.

## Of the owner's kind, or findings

1. **The empty load.** Under "a reader who may see every pipeline in it", a load with no step would be shown to every reader of
   the dataset, another unit's included, with its starter's name and time: a rule 3 disclosure. **It is shown only to readers of
   its starter's unit**, which is narrower than the record's words. A narrower rule widens nothing, so it is built and said here.
   A start with nothing to run could instead be refused at IS6b1's start; that is the owner's to choose.
2. **The words.** "withheld" is said as `COUNTS_WITHHELD`, "Its counts are withheld: its run wrote rows at a marking you may not
   view." The ledger's own views carry only the flag `withheld: true` and no sentence, so this sentence is new. IS6b3's page shows
   it.

## The schema drift check

`python -m tools.schemas_check`, run from `OspreyFlow_Build`: "schemas-check: 640 generated types match committed output."

## Catch-up, 29 November 2026

A review session, alone, on branch `catchup/load` (worktree `~/away-rv-load`), made from `origin/main` at `28979a5de`, on the
owner's word of 29 November 2026.
- It merged `away/IS6b3` (`1e69e3208`), which holds IS6b1, IS6b2 and IS6b3 and, through IS6b3, `away/GS2`.
- It then merged `origin/main` again, when main moved during the session.
- **Level with `origin/main` at `7a256e323`.** No merge had a conflict.
- The stream has one tip: `away/IS6b1` is in `away/IS6b2`, and `away/IS6b2` is in `away/IS6b3`.

**Tests run for the unit.** All through `~/osprey-d246/d246_ns.sh` at nice 19, from `OspreyFlow_Core`, with
`REPO=~/away-rv-load`.
- **pytest** (`-n 6 --dist loadgroup --tb=line`) over:
  - `test_dataset_load`, `test_dataset_load_report`, `test_recipe_runs`, `test_route_rights` and `test_place_routes`;
  - `test_dataset_run_order`, `test_recipe_run_path`, `test_recipe_run_module` and `test_external_run_routes`;
  - `test_doc_citations_check`, `test_ui_words_check`, `test_copy_says_no_client` and `tests/schemas`;
  - all of `tests/glass_trees`.

  The result was 2401 passed, 5 failed and 47 errors. Every failure and error is a store connection refused (Postgres
  59992), in `test_recipe_runs.py`'s live cases and three of `test_route_rights.py`. I read every final `E` line.
- **After the merge with `7a256e323`:**
  - `test_dataset_load`, `test_dataset_load_report`, `glass_trees/test_dataset_load_scenario`,
    `test_dataset_map_scenario` and `test_page_lists_merge`: **138 passed**;
  - `vitest run test/govuk/dataset-load.test.ts test/govuk/dataset-map.test.ts`: **45 passed**.
- **`npm test --workspace apps/pages`:** 1388 passed and 4 failed.
  - `ask.test.ts` AC9 passed when run alone (load).
  - CS61 and the two traversal probes fail the same way on a clean `origin/main` checkout.
- **`playwright test --config test/govuk/playwright.config.ts keyboard/studio-dataset-load.spec.ts scripts-off/studio-dataset-load.spec.ts keyboard/studio-dataset-map.spec.ts`:**
  7 passed.
- **The five Makefile checks** (`citation-check`, `ui-words-check`, `design-check`, `route-coverage-check`,
  `test-file-coverage-check`): green.
- **`schemas_check`:** 640 types match.
- **`ruff check .`:** clean, after my own comment line was wrapped.

**Event ends and analytics:** none. No part of this unit draws, counts or groups by an event's end, or reads cross-filter,
histogram or first-seen. I searched each part's own diff from its merge base.

**IS6b2's own findings.**
1. **Kind 2, security: FIXED** (`e240e33ee`, red first).
   - A step not run because its files changed since Test kept Run now's words, which name the files
     (`run_source.changed_since_verify`).
   - The report gave them to every reader of the load. The ledger gives a run's `file` only to a reader who may view its
     source (`_schedule_run_view`).
   - So a reader of the unit cleared below the source read a file name the ledger would withhold.
   - **Now** the names are said to the load's starter alone. The plan has already checked the starter against the source,
     since a step above their clearance never reaches the file check. Anyone else reads `FILES_CHANGED_FOR_OTHERS`: "not run:
     its files have changed since Test checked them. Nothing of it was loaded."
   - The new case is `test_a_files_changed_steps_file_names_are_said_to_its_starter_alone`, and DL34's expectation changed
     with it. `spec/09` §1.2 "The report" says so.
2. **Kind 1, outside the part: FIXED** (`a22529b48`). The diff changed `build_basemap_route`'s two
   `HTTP_422_UNPROCESSABLE_CONTENT` to `…_ENTITY`. That route is not this part's, and the brief does not name it. Both are
   restored to main's, so the response is still 422.
3. **Kind 3, backlog:**
   - One plant script (`plants_is6b2.py`, "the chain named by its direct wait alone") no longer matches the committed code,
     which is split over three lines. That plant cannot be re-run as recorded.
   - The gate plant removes the right and the dataset gate together, and on the single read only. DL28's cases do exercise
     both routes.
   - `spec/03` and the report say a cursor the route did not give is refused with 422. Any well-formed cursor is in fact
     accepted. It leaks nothing, but the words overstate it.
4. **Kind 4, the owner's:** Q-B in `LOAD1_UNIT_REPORT.md`, the empty load, built narrower than item 8's words.
