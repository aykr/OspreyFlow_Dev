# LOAD1 unit report: the whole-dataset load (catch-up review, 29 November 2026)

A review session, alone, on the owner's word of 29 November 2026. Branch `catchup/load`, made from `origin/main` at
`28979a5de`, in worktree `~/away-rv-load`.
- Nothing was pushed or rebased, and main was not touched.
- No protected file was edited: the Makefile, `ci.yml`, `06_DECISIONS.md` and `ADR_RESERVATIONS.md`.
- `osprey.yaml` and `data/` were not staged.
- No container was started or stopped.

Each part's away report ends with a "Catch-up, 29 November 2026" section, which has its commands, counts and findings.

**Level with `origin/main` at `7a256e323`.** The branch merged:
1. `away/IS6b3` (`1e69e3208`), the stream's one tip, which holds IS6b1 (`3704d8dba`) and IS6b2 (`5ae567cb3`). IS6b3 had
   merged `away/GS2` in, a part of the first Studio unit.
2. `origin/main` again, when main moved during the session.

No merge had a conflict.

## The parts, in order

There are three parts, so no split is needed.

| # | Part | What | Verdict |
| --- | --- | --- | --- |
| 1 | IS6b1 | The Conduit's whole-dataset load: `POST /v1/investigations/{case}/datasets/{dataset}/loads`, the plan, the run in the stored order as the starter, one at a time per unit, the audit. **Security part.** | **The hidden-order refusal holds as the owner asked.** No open fault. |
| 2 | IS6b2 | The report read back: `GET /v1/datasets/{dataset}/loads` and `…/loads/{id}` | **Ready after this review's security fix** (file names to the starter alone). |
| 3 | IS6b3 | "Load the dataset" on the GOV.UK dataset map; the load's report and list on the map's path | Ready after this review's fix (the composite and drawn refusals' words). One minor fault is open. |

## The owner's security check on IS6b1

**The check:** an order through a pipeline the starter cannot see is refused before anything runs, in one sentence that
names and counts nothing, with the same status, count and timing whatever is hidden. **It holds.**
- **Judged before any read.** It is judged on the stored links and the starter's own listing alone (`judge_the_order` inside
  `plan_a_load`). That comes before any per-pipeline `deployed()` read, any `begin_run`, any ledger row and any load record.
- **One answer, whatever is hidden.** The answer is 409 `dataset_load_refused` with the one sentence. It is the same for
  one hidden link, three, a cycle through the hidden pipeline, a chain through visible ones, and a link to an id no pipeline
  has. DL11 checks this byte for byte.
- **What the audit keeps:** only the reason code, with cardinality 0. The kind is read whole only by `administer_system`
  (DL19).
- **My own faults**, planted at the real call site and each red:
  - a count in the sentence;
  - the hidden pipelines read for their versions before the judgement (timing);
  - a dead link told apart from a hidden one.

## DL1 against Amendment 4 item 4 (the conductor's report)

**Item 4 is right, by L2 (a)** (the amendment approved as drafted), and L7 (a) agrees with it. It says "among the pipelines
that are ready, the first by name". Depot visits and Suppliers are ready together at the start, so Depot visits runs first:
Depot visits, Suppliers, Orders, Deliveries.
- **The stale text** is in the brief on `drafts/dataset-load`: "Suppliers, Orders, Deliveries, then Depot visits".
- **The row on this branch is already right.** IS6b1's `15d9dd841` rewrote `spec/08` DL1 and DL6 to item 4.
  `test_dl1_every_pipeline_runs_in_the_stored_order_as_the_starter` asserts that order, and the tie rule has its own test.

No row needed fixing. Nothing is set out for the owner on this. The drafts branch's brief file is the only place with the old
words, and I did not edit it.

## Acceptance commands (the union)

Each is run from `OspreyFlow_Core`:

```
ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/LOAD1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/services/api/test_dataset_load.py ../OspreyFlow_Build/tests/services/api/test_dataset_load_report.py ../OspreyFlow_Build/tests/glass_trees/test_dataset_load_scenario.py
npm exec --workspace apps/pages -- vitest run test/govuk/dataset-load.test.ts
```

**The briefs' checks:**
- `test_dataset_run_order.py`, `test_recipe_run_path.py`, `test_recipe_run_module.py`, `test_external_run_routes.py`,
  `test_route_rights.py`, `test_doc_citations_check.py`, `test_ui_words_check.py`, `test_copy_says_no_client.py`,
  `glass_trees/test_page_lists_merge.py` and `glass_trees/test_dataset_map_scenario.py`;
- `make -C ../OspreyFlow_Build design-check`, `schemas_check` and `ruff check .`;
- the walks: `playwright test --config test/govuk/playwright.config.ts keyboard/studio-dataset-load.spec.ts scripts-off/studio-dataset-load.spec.ts`.

**Live, in CI's live-service job:** `tests/services/api/test_recipe_runs.py`, the load store's cases. They were not run here,
because there are no stores.

**What I ran, with the results** (each part's section has the detail):
- **pytest**, over the unit's and the checks' files and all of `glass_trees`: 2401 passed. Every failure and error is a store
  connection.
- **On the merged tree:** the acceptance and scenario files, 138 passed; `dataset-load` and `dataset-map` vitest, 45 passed.
- **Pages, `npm test`:** 1388 passed and 4 failed.
  - AC9 passed when run alone.
  - CS61 and two traversal probes fail the same way on a clean `origin/main` checkout.
- **The walks:** 7 passed.
- **The five Makefile checks, `schemas_check` and `ruff`:** green.

## Files shared with other streams

- **`services/api/app.py`:**
  - IS6b1's start route;
  - Run now's file check, moved into `run_source.refuse_files_changed_since_test`, a route IS4e round 2 also touches;
  - IS6b2's two read routes.
- **The Conduit modules:**
  - `services/api/dataset_loads.py` (new);
  - `run_source.py`;
  - `recipe_runs.py`: `RunTrigger` gains `dataset_load`;
  - `audit_section.py` and `dataset_run_order.py`.
- **The schemas:** `packages/schemas` (the load's response models), `generated/*.ts` and `generated/index.ts`.
- **`packages/glass-shared/src/shell/placesByRole.json`.**
- **The specs:**
  - `spec/03_CONDUIT_MIDDLEWARE.md` and `spec/09_INGEST_STUDIO.md` §1.2 (all three parts);
  - `spec/08_ACCEPTANCE_SCENARIOS.md`: Scenario DL, directly after AC, rows DL1 to DL50.
- **The Conduit's test tables:** `test_route_rights.py`, `test_place_routes.py`, `test_audit_kinds.py`,
  `test_investigation_levels.py` and `test_recipe_runs.py`.
- **The pages service:**
  - `FUNCTIONS.yaml`: the `studio-dataset-map` row's scenario ids only;
  - `test/support/fakeConduit.ts` and `server/app.ts` (one line);
  - GS2's `server/datasetMap.ts`, `tree-govuk/studio/dataset-map.njk`, the map's tab-order pin, `test/govuk/dataset-map.test.ts`
    (DM10 and DM12 loosened) and `glass_trees/test_dataset_map_scenario.py`.

  The dataset map's files are DM1's and DM2's too.
- **Not touched:** `pageList.ts`, `routes.yaml`, `studioWords.ts`, `help.test.ts`, `RUN_RECORD.md`, `primitives.css` and
  `build.mjs`'s page words.

## Fixed in this review (each shown red first)

| # | Part | Kind | Fix | Commit |
| --- | --- | --- | --- | --- |
| 1 | IS6b2 | 2 | A files-changed step's file names are said to the load's starter alone. Before, every reader of the load read names the ledger withholds from a reader below the source. `spec/09` says so. | `e240e33ee`, `9a10a36c8` |
| 2 | IS6b3 | 1 | A composite's or drawn dataset's refusal of the start is shown in the Conduit's words, not "not understood". The fake now refuses as the route does. | `a22529b48` |
| 3 | IS6b2 | 1 | `build_basemap_route`'s two status constants, changed outside the part, are restored to main's. The status was 422 either way. | `a22529b48` |

## Every open finding

1. **IS6b3, kind 1 (minor, plausible).** A missing `rows_rejected` or `rows_held` is drawn as `0` in a view that is not
   withheld. No real answer has been shown to carry one.
2. **IS6b3, kind 1, for the conductor (the brief contradicts itself).** The load section's heading and sentence are drawn to
   every reader of the map, though the form is offered by right only. DL36 asks for the link to stay; the brief's text says to
   draw the section for those who may run.
3. **Backlog (kind 3), listed in each part's section:**
   - **IS6b1:** the live store cases are unrun; `of_dataset` has no bound.
   - **IS6b2:** one plant script is stale; the gate plant is coarse; the cursor words are overstated.
   - **IS6b3:**
     - no "did not finish" page case;
     - DL43 compares a fragment only, and its plant is red for another reason;
     - there are no keyboard cases for "Older loads" and "Back to the dataset map" (rule 13);
     - no axe scan is recorded;
     - GS2's map-scenario gate now skips every DL id.

**Event ends and analytics:** no part draws, counts or groups by an event's end, or reads `POST /v1/analytics/cross-filter`,
histogram or first-seen. None is held for the analytics store's known leak.

## Questions for the owner

**Q-A. IS6b3: the page's path.** The INDEX's answer (a), which the owner gave, was a path of its own, `/studio/dataset-load`.
A page's id must be a row of `FUNCTIONS.yaml`, which is the owner's inventory, pinned at 50 rows, and the brief said "IS6b3
adds no row". So the builder put the start, the report and the list on the map's own path, with `action=load`, `&load=<id>`
and `&view=loads`.
- **(a) Recommended:** keep the map's path, as built and as `spec/09` §1.2 now says. No row is added.
- (b) Its own path, with a new `FUNCTIONS.yaml` row (51), as the INDEX's (a) first said. The module moves in a small change.

**Q-B. IS6b2: a load with no step.** Item 8's words ("shown only to a reader who can see every pipeline the load ran") would
show an empty load to every reader of the dataset, another unit's included, with its starter and time. It is built narrower:
shown only to the starter's unit.
- **(a) Recommended:** a start with no pipeline the starter can see is refused at the start, in words, so no empty load is
  ever recorded.
- (b) As built: shown only to the starter's unit.

**Q-C. IS6b1: "This source is marked above your clearance…"** These words are stored on the step and read by every reader
of the load. To another person of the unit, "your" means the starter, and it tells them how the starter's clearance compares
with the source.
- **(a) Recommended:** as with the files-changed words, these are said to the starter alone. Anyone else reads "not run: its
  source is marked above the clearance of the person who started the load".
- (b) As built.

**Q-D. IS6b1: the stale-order refusal names who saved the order** (`saved_by`), who may be a person of another unit. IS6a's
run-order read and save already return it.
- **(a) Recommended:** accept it, as IS6a's established disclosure.
- (b) The load's refusal names no one, only the number the order is now.

## What the unit waits for before it can merge

1. **ADR-141 Amendments 3 and 4 applied.** The owner approved Amendment 4 by hash (`11d1310b`). Amendment 3 was never
   applied, and its diff no longer applies. The conductor's re-cuts, `ADR141_AMENDMENT_3_recut.diff` and
   `ADR141_AMENDMENT_4_after_3.diff`, wait for the owner's approval and for the numbers to be reserved (RULINGS, 29 November).
   Neither is in `spec/06` today.
2. **The first Studio unit on main**, for GS2, which IS6b3 merged in. IS6b1 and IS6b2 do not need it.
3. **The new table `dataset_loads`** has the owner's word (RULINGS, 29 November, item 2), so nothing waits for it.
4. **Q-A to Q-D answered.** None of them holds a part. Each (a) is either as built (Q-A, Q-D) or a small change made after
   (Q-B, Q-C).
5. **CI's live-service job green** on `test_recipe_runs.py`'s load-store cases.
6. **The GOV.UK keyboard and scripts-off specs' CI wiring** (the studio editor drafts' finding 9). If they are to run in CI,
   that needs `ci.yml`, which is the owner's.
