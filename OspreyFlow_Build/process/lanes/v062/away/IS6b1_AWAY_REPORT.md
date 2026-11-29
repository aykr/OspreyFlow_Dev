# IS6b1 — the whole-dataset load in the Conduit: away report (29 November 2026)

Branch `away/IS6b1`, made from `origin/main` at `9e7f1cfc2`. Built on the owner's word of 29 November 2026, from the brief
`drafts/dataset-load:…/drafts_2026-11-29/dataset_load/IS6b1.md`, the INDEX beside it, and `ADR141_AMENDMENT_4.diff`. The owner has
approved the amendment, and applying it is his job. **It is not applied**: `spec/06_DECISIONS.md` is untouched. The owner's answers
L1 to L8 are each (a), and this part is built to them.

**Size: M.** It was one round, not split. Item 6 (the background run) is in this part.

## What was built

- **The start route.** `POST /v1/investigations/{investigation_id}/datasets/{dataset_id}/loads`, with the body
  `{expected_order_version}`. The number is required, strict, and 0 or more. The route answers 202 with
  `{load_id, status: "running"}` and nothing else.
  - **Gates, in Run now's order:** `run_pipelines` (the Loader role is the same right, `_STUDIO_ROLE_RIGHT`), then
    `NoLoadingInACompositeCase` (which also refuses a drawn case), then the case at editor level, then the Loader role.
  - **The dataset check.** The dataset must be in the principal's case-scoped `datasets`. If it is not, the answer is 404
    `not_found`, the same bytes for a dataset the case does not read and for one that does not exist. That refusal is audited.
- **`services/api/dataset_loads.py` (new).** Each rule is its own function:
  - `refuse_an_order_that_moved_on`
  - `refuse_an_order_through_hidden`: the one sentence, `HIDDEN_ORDER_REFUSAL`, exactly the brief's words.
  - `refuse_a_visible_cycle`: in `refuse_a_cycle`'s words.
  - `judge_the_order`: runs the three checks above on the listing and the stored links **before any `deployed` read**.
  - `order_of_running`: Kahn's order, ties broken by name with case ignored, then by identifier.
  - `plan_steps`: each pipeline's deployed version, or "not run: not deployed". A source above the starter's clearance is
    "not run" in Run now's words. An incomplete marking is "not run" too.
  - `waits_for`: "not run: runs after X, which failed / is not deployed / was not run".
  - `run_the_load`: a step is written "running" before its run starts, and again once the ledger row exists, and again when it
    ends. A heartbeat task beats every 60 s.
  - `plan_a_load`, `counts_of`.
  - The `DatasetLoadStore` Protocol, with an in-memory store and `PostgresDatasetLoadStore`. The new table is
    `dataset_loads`, with JSONB steps. The start's check and insert are one transaction under
    `pg_advisory_xact_lock(hashtext('dataset_loads:' || dataset || ':' || unit))`.
- **The run.** Each step calls `run_recipe_as`'s own two halves, `begin_run` then `continue_run`, as `external_runs.py` does,
  so the step keeps its ledger `run_id`. It runs with the principal the start resolved, scoped to the case, and the trigger
  `dataset_load`. Before each run it calls Run now's file check.
  - **The file check moved.** It is now `run_source.refuse_files_changed_since_test`, and **Run now's route calls the same
    function** (`app.py`, in `run_studio_recipe`). The route's behaviour is unchanged.
  - **What a step's outcome is:**
    - a quota refusal from `begin_run` is "not run", in the quota's words, and the ledger keeps its refused row;
    - an exception from the run is "failed";
    - an exception outside the run's own `try` (for example the ledger's `start`) is "failed" too;
    - in each case the load carries on and finishes.
- **`RunTrigger` gains `dataset_load`.** So do the schema Literals that read it, `operations.TriggerName` and
  `admin.ScheduleRunView.trigger`, with their TypeScript regenerated. The ledger's CHECK constraint is built from `RunTrigger`,
  so it admits the new value with no migration of its own.
- **The audit.** `start_dataset_load`, `refuse_dataset_load` (with a reason code: `not_found`, `order_moved_on`,
  `order_through_hidden`, `cycle` or `already_running`) and `finish_dataset_load` (the counts of ran, failed and not run). All
  three are under the **Datasets** kind (`audit_section.py`), whose words only `administer_system` reads.
- **The schema.** `packages/schemas/dataset_load.py` (`DatasetLoadStart`, `DatasetLoadStarted`) is in `generate_ts.py`, with
  `generated/DatasetLoadStart.ts` and `generated/DatasetLoadStarted.ts`.
- **The specification (rule 11).**
  - `spec/09_INGEST_STUDIO.md` §1.2 gains "The whole-dataset load". The sentence at :285-290 is corrected to Amendment 4 item 6,
    and so is the "no code runs an order yet" sentence.
  - `spec/08` gains **Scenario DL**, rows DL1 to DL20, directly after Scenario AC.
  - `spec/03_CONDUIT_MIDDLEWARE.md` gains the route's row.
  - `dataset_run_order.py`'s docstring now names the part that runs the order.

## Red, then green

All commands are run from the worktree's `OspreyFlow_Core` through the wrapper, which runs at nice 19:
`REPO=~/away-load bash ~/osprey-d246/d246_ns.sh .venv/bin/python -m pytest -c ../OspreyFlow_Build/pytest.ini -q …`.

- **Red first.** Commit `6bb8519e9` holds the test before any code. `test_dataset_load.py` fails to collect:
  `ModuleNotFoundError: No module named 'services.api.dataset_loads'`. That is origin/main, where there is no route.
- **Green.** `test_dataset_load.py` gives **42 passed**.
- **Planted faults** (rule 15). `~/away-load-tools/plants_is6b1.py` (outside the repository) plants one fault at a time in the
  real code at its call site, runs the named cases, and restores the file. **Every plant below is red.**

  | Plant | Cases | Result |
  | --- | --- | --- |
  | hidden-order rule removed | DL10 to DL12 | 7 failed |
  | the refusal names the pipeline | DL10, DL11 | 6 failed |
  | the order judged after the version reads | DL12 | 1 failed |
  | visible cycle rule removed | DL13 | 1 failed |
  | the order's number not checked | DL14 | 3 failed |
  | name order, links ignored | DL1 | 3 failed |
  | ties by identifier, not name | DL1 | 1 failed |
  | status taken from the listing | DL4 | 1 failed |
  | clearance not judged | DL8 | 1 failed |
  | a failure stops nothing after it | DL2, DL3, DL5 | 4 failed |
  | a failure stops the whole load | DL2 | 2 failed |
  | the wait named on the root failure | DL3 | 1 failed |
  | the file check left in the route alone | DL7 | 1 failed |
  | a quota refusal counted as ran | DL6 | 1 failed |
  | a step run as the pipeline's creator, unscoped | DL18 | 2 failed |
  | the one-at-a-time check removed | DL16 | 2 failed |
  | one load per dataset, whatever the unit | DL16 | 1 failed |
  | running read without its heartbeat | DL16 | 1 failed |
  | an unexpected exception at a step's start kills the load | DL20 | 1 failed |
  | the step written only when it ends | DL20 | 1 failed |
  | the dataset not checked against the case | DL17 | 3 failed |
  | the composite refusal dropped | DL17 | 1 failed |
  | the viewer level admitted (see below) | DL17 | 2 failed |
  | the audit in a kind a unit administrator reads | DL19 | 1 failed |

  **Two first attempts stayed green, and each was a second guard, not a hole:**
  - **The viewer level.** Swapping only the route's own `InvestigationEditorDep` for the viewer one stays green, because
    `NoLoadingInACompositeCase` depends on `InvestigationEditorDep` itself. Dropping both is red.
  - **The step written before its run.** Removing only the first write stays green, because the step is written "running" again
    once its ledger row exists. Removing both writes is red.
- **The neighbouring suites.** These passed in this branch's pure run:
  - `test_dataset_run_order.py`, `test_recipe_run_path.py`, `test_recipe_run_module.py`, `test_external_run_routes.py` and
    `test_verify_and_run_read_one_file.py`, all unchanged;
  - `test_place_routes.py` (109 passed with the route's right) and
    `test_route_rights.py::test_every_route_names_the_right_the_table_gives_it`;
  - `test_investigation_levels.py`, `test_audit_kinds.py` and `test_composite_schedules.py`;
  - `test_doc_citations_check.py`, `test_ui_words_check.py` and `test_copy_says_no_client.py`;
  - `ruff check services/api packages/schemas` ("All checks passed!"), and `mypy` on the new modules (no issues).

  The final combined run's figures, and the schema drift check, are at the end of this file.

## Files touched

- **New:**
  - `OspreyFlow_Core/services/api/dataset_loads.py`
  - `OspreyFlow_Core/packages/schemas/dataset_load.py`
  - `OspreyFlow_Core/packages/schemas/generated/DatasetLoadStart.ts` and `DatasetLoadStarted.ts`
  - `OspreyFlow_Build/tests/services/api/test_dataset_load.py`
- **Changed:**
  - `services/api/app.py`: the route, the store's getter and lifespan, the refusal handler, the task set, and Run now's file
    check now called as a function;
  - `services/api/run_source.py` and `services/api/recipe_runs.py` (`RunTrigger`);
  - `services/api/audit_section.py` and `services/api/dataset_run_order.py` (its docstring);
  - `packages/schemas/admin.py`, `operations.py`, `generate_ts.py` and five generated `.ts` files;
  - `packages/glass-shared/src/shell/placesByRole.json`, regenerated with `OSPREY_WRITE_PLACES_BY_ROLE=1`: the loader role and
    the `run_pipelines` grant answer `start_dataset_load` from a hidden place, as they answer `run_studio_recipe`;
  - `spec/03`, `spec/08` and `spec/09`;
  - the tests `test_route_rights.py`, `test_investigation_levels.py`, `test_place_routes.py`, `test_audit_kinds.py` and
    `test_recipe_runs.py` (live).

## Shared lists added to

- `ROUTE_RIGHTS` (`start_dataset_load: run_pipelines`)
- `NEEDS` in `test_investigation_levels.py` (editor)
- `PLACE_RULES` (ingest)
- `WORDS_SHOWN_ACTIONS` in `test_audit_kinds.py`
- `KIND_ACTIONS["datasets"]`
- `placesByRole.json`
- `generate_ts.ALL_MODELS`
- `spec/03`'s route table

**Scan-map row for the conductor:** `test_dataset_load.py` walks no folder.

## Not checked here, and why

- **The live cases.** Three were written in `test_recipe_runs.py`:
  - two starts at once, of which exactly one wins;
  - the steps' JSONB round trip, with a step written before its run kept;
  - a `dataset_load` ledger row admitted.

  **None was run.** The test wrapper starts no container and gives no Postgres, and this session may not start one, so no stack
  lease was taken. **The lock's red** (round 2: remove the advisory lock in a copy) **is owed with them**, from a lease of the
  conductor's.
- **`test_route_rights.py`'s three live cases.** These drive every route against Postgres; they include
  `test_each_right_is_refused_without_it_and_needs_the_case_level_too`. They fail here at connect (`127.0.0.1:59992`) for every
  route, as they do on main under this wrapper. They will exercise the new route when run live.
- **Operations' word for the new trigger** (brief item 6). The only screen that names triggers is
  `apps/workspace/src/admin/OperationsFigures.tsx` (`TRIGGER_WORDS`). It falls back to the raw value, so a dataset load shows
  as `dataset_load` until "Dataset load" is added there. **`apps/workspace` is out of this brief's scope**, so this is left for
  the conductor: one line, or the 0.7.5 twin. `Schedules.tsx` `triggerInWords` returns the raw trigger too.

## Built to (a), for the owner to confirm

1. **Where a refusal is said** (IS6b1 Q1): in the start's answer, with no load record. It leaves only an audit row.
2. **The start's path** (IS6b1 Q2): under the case.
3. **"Did not finish"** (item 7: "follow it, or say why not"). The ledger's rule is a row left `running`, with no bound. That
   cannot serve one-at-a-time, because a load whose Conduit died would block its unit forever. So the load writes a
   **heartbeat every 60 s on its own timer**, whatever a pipeline is doing, and a running load older than
   **`HEARTBEAT_BOUND` = 30 minutes** neither holds the next start nor (in IS6b2) reads as running. IS6b2's question 2 (a) asks
   for "a bound longer than the longest run". With a beat on a timer, the bound does not depend on the length of a run, which is
   what (a) was protecting. IS6b2 uses this constant.
4. **The starter's name in the "already running" words** is their account id, as the run-order line names its saver
   (`saved by {saved_by}`).

## Of the owner's kind, or findings

1. **The brief's DL1 expectation contradicts Amendment 4 item 4.** The brief expects "Suppliers, Orders, Deliveries, then Depot
   visits". Under "among the ready, the first by name", Depot visits and Suppliers are both ready at the start, and Depot visits
   is first by name. **Built to the approved amendment**, which gives Depot visits, Suppliers, Orders, Deliveries. Scenario DL's
   DL1 and DL6 rows say so. If the owner meant the links' own chain first, Amendment 4 item 4 needs its words changed.
2. **A Loader with no Studio place can start a load**, as they can Run now (`placesByRole.json`'s `answered_hidden`). This is
   L5 (a), Run now's rights, as written.
3. **The stale-number words name who saved the order** (`saved_by`), who may be of another unit. This is the same disclosure
   as the run-order read and save (IS6a), which already return `saved_by`. It is not new, but it is now on a second route.
4. **The new table `dataset_loads`.** The owner gave his word for it on 29 November (D225 item 6). IS6b2 reads it.
5. **ADR-141 Amendment 4 is not applied.** `spec/09`'s heading calls it "approved by the owner on 29 November 2026 and not yet
   applied". When the owner applies it, the reservation is the conductor's (INDEX finding 2: Amendment 3 first).

## The final combined run

- **The pure suites.** Every file named under "Red, then green", together with `tests/schemas`, `test_schedule_admin_routes.py`
  and `test_run_ledger_read_side.py`, run with `-n 6 --dist loadgroup`: **846 passed** in 275.58 s.
- **The schema drift check.** `python -m tools.schemas_check`, run from `OspreyFlow_Build`: "schemas-check: 636 generated types
  match committed output."
