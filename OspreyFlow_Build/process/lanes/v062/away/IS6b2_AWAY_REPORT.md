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
