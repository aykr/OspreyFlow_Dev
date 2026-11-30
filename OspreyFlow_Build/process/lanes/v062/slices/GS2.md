# Slice GS2 · IS3 · The dataset map on the GOV.UK tree, scripts off and by keyboard: the pipelines table and the run order form (a draft)

**Status: a draft, not ruled.** Away drafting session, 28 November 2026 (D295, D297), branch `drafts/studio`, read at
`fa7861f67`. No row in `slices.tsv`. **Size M, one or two rounds.** `GOVUK_GAP.md` §3.2 GS2 and §6. It is the GOV.UK page
only, and no twin is owed. **It closes the `studio-dataset-map` row** (status "built", route empty).

- **Build id:** IS3.
- **Dial setting:** balanced.
- **Rounds limit:** 2.
- **After:** GS0. GS3 should also be first, because both edit `test_studio_frame_scenarios.py`'s neighbour lists in the
  same stream; the stream's order is GS0 → GS3 → GS2 → GS1.

## What exists today (re-read at `fa7861f67`)

- **The page.** `OspreyFlow_Core/apps/pages/server/datasetMap.ts:250-258` (`studioDatasetMap`, GET and POST, no `trees`).
  - It takes the registry from the frame (`frame.registry`, `studio.ts:101`, read at :277).
  - It reads the stored order at `GET /v1/datasets/{id}/run-order` (`datasetMap.ts:108`, :125). The route is
    `services/api/app.py:12359-12377`, behind `edit_pipelines`.
  - It saves by `PUT` of the same path (`datasetMap.ts:224`; `app.py:12379` onward, `edit_pipelines`), carrying the number
    read. The POST is at `datasetMap.ts:190`.
  - The words are `server/views/datasetMapWords.ts`, and the template `tree-default/studio/dataset-map.njk`.
- **Its scenario.** DM1 to DM24 (`spec/08_ACCEPTANCE_SCENARIOS.md:707-730`), all "Default".
  `tests/glass_trees/test_dataset_map_scenario.py` is red on another tree (:178-179) and on a route in the row (:271,
  :358). The keyboard spec is `apps/pages/keyboard/studio-dataset-map.spec.ts`.
- **DM10's link to Model** is plain words until Model is a page of the tree (`datasetMapWords.ts:56`). On the GOV.UK tree
  that is after GS1.

## What

1. `studioDatasetMap` names both trees. `tree-govuk/studio/dataset-map.njk` extends GS0's frame:
   - the pipelines as a GOV.UK table with its caption and header cells;
   - the order form as a fieldset per pipeline (legend "<name> runs after"), with labelled `govuk-checkboxes`, the
     hidden case, dataset and number fields and `_csrf`, and a submit button;
   - a cycle, a stale number and a failure each as an error summary.
2. `/studio/dataset-map` at the end of `routes.yaml`. **The row's route becomes `/studio/dataset-map`**, and the scenario
   test then requires it.
3. DM1 to DM24's Tree column becomes "Default, GOV.UK", with the GOV.UK tests added.
4. DM10 on the GOV.UK tree: the Model words become a link once a GOV.UK Model page exists. The page asks F1's places
   whether Model is served by its tree, so GS1 then needs no edit here.

## Round 1's steps

Write the GOV.UK tests and edit the DM rows, red first. Then the template, `trees`, the route and the scenario test's tree
and route checks, each with its planted fault. Then the checks.

## Acceptance test

- `OspreyFlow_Core/apps/pages/test/govuk/dataset-map.test.ts`: new, red on main.
- `test/govuk/keyboard/studio-dataset-map.spec.ts` and `test/govuk/scripts-off/studio-dataset-map.spec.ts`: new.
- `OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py`: changed.

The fake Conduit is the Default suite's. It refuses as the route does: 403 `right_required` without `edit_pipelines`,
404 `not_found` alike for an unknown dataset and one not the person's, 409 for a stale number, and 422 naming the cycle.

| # | Case | Expected on the GOV.UK app | The planted fault that shows it red |
| --- | --- | --- | --- |
| 1 | DM1 to DM7: the table | caption, column headers and row headers; four columns with no order stored; stages in the Studio's words; sorted by name; "No pipeline loads this dataset yet." with no table | a fifth, empty column |
| 2 | DM15 and DM16: an order stored | the "Runs after" column with names, "(not deployed)" said, and the version line | the column drawn for an order that names nothing in the table |
| 3 | DM17 and DM18: saving | one fieldset per pipeline; the save sends the ticks and the number read; the new version said | the number taken from the stored order, not the form |
| 4 | DM19 and DM20: refusals | a cycle named in an error summary with the ticks kept; a stale number said, with the current order shown and the ticks kept; nothing written | ticks dropped on refusal |
| 5 | DM22: a form not the page's own | refused, nothing sent (no number, a bad pair, another dataset, no `_csrf`) | — |
| 6 | **Access control, every read and the write (DM8, DM11, DM21, DM24):** the registry, the order, the save | asked as the person; without `edit_pipelines`, a case the Conduit no longer opens, a dataset not theirs and one that does not exist all give one sentence with no row, count or name, byte for byte alike but for the nonce; a pipeline hidden from them is never named, counted or implied | a count from the registry's length before filtering |
| 7 | DM9 and DM23: failures | an alert, never an empty table or "none stored" | — |
| 8 | DM10 | words on the GOV.UK tree while Model is not its page; a link once a GOV.UK Model page is in the tree (a fixture page) | the link drawn from `PLACES` alone |
| 9 | DM12 and DM13: no script, GET and POST only | no handler, no tab stop above 0, every control labelled | — |
| 10 | Keyboard (rule 13) | Tab to a tick box, Space ticks it, Enter on Save saves it; the result read | a box out of the tab order |
| 11 | Scripts off | the same with JavaScript disabled | — |
| 12 | The Default tree | its tests unchanged and green | — |

## Checks

GS0's list, with the environment path named for GS2. The full command is in the row.

## Out of scope

- The whole-dataset load (IS6b, X3, the owner's: see INDEX.md).
- Lines drawn between pipelines (an enhancement: RULINGS.md, 20 November).
- Any Default change; Model (GS1).

## Where a new scenario section goes

None. GS2 edits Scenario DM's rows in place. **IS4a adds its own section directly after DM** (`slices/IS4a.md`, the last
section). GS2 edits only DM's table rows, which `git merge-tree` shows do not touch the lines after DM's last paragraph.
If IS4a is in flight, the builder confirms this with `git merge-tree` before the merge.

## Proposed `slices.tsv` row

| Column | Value |
| --- | --- |
| id | `GS2` |
| build | `IS3` |
| what | `The Studio's dataset map on the GOV.UK tree, scripts off and by keyboard: the pipelines table and the run order form; closes the studio-dataset-map row (GOVUK_GAP.md §3.2 GS2; D295, D297)` |
| after | `GS0,GS3` |
| track | `-` |
| branch | `lane/slice-GS2` |
| env | `full` |
| acceptance_files | `OspreyFlow_Core/apps/pages/test/govuk/dataset-map.test.ts,OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py` |
| acceptance | `cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/dataset-map.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/GS2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py` |
| checks | `cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/GS2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/GS2 uv run --frozen ruff check .` |

## Questions

None. Every choice follows GS0's.

## The proposed row as `slices.tsv` takes it (one tab-separated line; copied by the away build session, slices.tsv not edited)

```
GS2	IS3	The Studio's dataset map on the GOV.UK tree, scripts off and by keyboard: the pipelines table and the run order form; closes the studio-dataset-map row (GOVUK_GAP.md §3.2 GS2; D295, D297)	GS0,GS3	-	lane/slice-GS2	full	OspreyFlow_Core/apps/pages/test/govuk/dataset-map.test.ts,OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/dataset-map.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/GS2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/GS2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/GS2 uv run --frozen ruff check .
```
