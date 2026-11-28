# Slice IS5d2 · IS5 · A load's revert on the GOV.UK tree: the operator's command shown for a run's load, to whoever may revert one (a draft)

**Status: a draft, not ruled.** Away drafting session, 28 November 2026 (D295, D297), branch `drafts/studio`, read at
`fa7861f67`. No row in `slices.tsv`. **Size S, one round.** It is `GOVUK_GAP.md` §3.2, IS5d2, whose "Below: yes if no route
exists" is **answered no**. There is no revert route, and **React has no revert button either**. It shows the operator's
command as text, because "a revert is the operator's command, not a button: it runs with the Conduit stopped"
(`apps/workspace/src/ingest/runs/RunsTab.tsx:220-225`). Parity is that text. It is the GOV.UK page only, and **a Default twin
is owed. It closes the `studio-runs` row.**

- **Build id:** IS5.
- **Dial setting:** balanced.
- **Rounds limit:** 1.
- **After:** IS5d1.

## What exists today (re-read at `fa7861f67`)

- **No route.** A grep of `OspreyFlow_Core/services/api/app.py` for "revert" finds only the model's revert (:12096-12113)
  and comments. The operator's modules are `OspreyFlow_Core/scripts/revert_load.py` (`run`, :148-211, which calls
  `services.ingest.load_revert.revert` at :165) and `scripts/seed_internal.py`, which routes `--revert-load` there
  (:31-32, :642-643, :780-806). `spec/09_INGEST_STUDIO.md:1146-1150`: "Revert is a function in `services/ingest`
  (`revert_load`) … it is a function call today".
- **The React screen.** `RunsTab.tsx`:
  - `revertCommand` (:48-55) builds `python -m scripts.seed_internal <pack> --revert-load <load_id> --reverted-by <username>
    --stop-api`. The pack is chosen from the dataset's id. The username falls back to "<your username>" when unknown.
  - It is shown under a day's run that has a `load_id`, with "Revert this load, from OspreyFlow_Core:" (:208-215), only
    when `canRevert`. That is the right `revert_loads` (`ingest/IngestStudio.tsx:255`).
  - Then "A revert is the operator's command, not a button …" (:220-225).
  - Anyone else is told who can, through `WhyNotLine right="revert_loads"` (:227).
  - The keyboard spec only checks that the text appears (`apps/workspace/keyboard/ingest-studio.spec.ts:80`).
- **The username.** React takes it from its own principal (`apps/workspace/src/App.tsx:2170`). `GET /v1/me` has no username
  (`packages/schemas/rights.py:240-250`: `id`, `clearance`, `org_unit`, `roles`, `receivable_handling_codes`).

## What

1. **On IS5d1's day list**, under each run with a `load_id`, for a person whose `GET /v1/me/rights` holds `revert_loads`:
   - React's label;
   - the command in a `<code>` block, built by a server-side copy of `revertCommand`. The copy is held to the React one by a
     test on the same inputs, as `test/server/studioShared.test.ts` holds its copies;
   - React's sentence.

   For anyone else, `whyNot`'s sentence for `revert_loads`, and no command and no load id.
2. **The username** is React's placeholder, "<your username>" (question 1).
3. **The row.** `studio-runs`' route becomes `/studio/runs`, and RN's ids join its B13.

## Round 1's steps

Add RN's revert rows and the tests, red on IS5d1's tip. Build the copy and its parity test, then the text. Run the checks.

## Acceptance test

- `OspreyFlow_Core/apps/pages/test/govuk/studio-runs-revert.test.ts`: new, red.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_studio_runs_scenario.py`: changed, which also requires the route.

| # | Case | Expected | The planted fault that shows it red |
| --- | --- | --- | --- |
| RN12 | A run with `load_id` `load-0042` (synthetic), the person holding `revert_loads` | the label, the command with `--revert-load load-0042 --reverted-by <your username> --stop-api`, and React's sentence | the command as a button or form |
| RN13 | The same run, the person without `revert_loads` | `whyNot`'s sentence; **no command and no load id** anywhere in the page or its attributes | the load id left in a `data-` attribute |
| RN14 | The page's `revertCommand` and React's, on the same inputs | equal | the pack's choice drifting |
| RN15 | A run with no load | no command and no sentence | — |
| RN16 | **Access control (rule 4):** the rights read refused or failing | the command not shown (unknown rights do not show a command), and the reason said | a command shown when the rights are unknown |
| RN17 | The row | `studio-runs` route `/studio/runs`, listed once | — |

## Checks

IS5d1's list. The full command is in the row.

## Out of scope

- A revert route or button (none exists, and React has none: a Conduit part would be the owner's).
- Promotions' revert command (IS5d3).

## Where a new scenario section goes

None. Rows are added to Scenario RN.

## Proposed `slices.tsv` row

| Column | Value |
| --- | --- |
| id | `IS5d2` |
| build | `IS5` |
| what | `A load's revert on the GOV.UK tree: the operator's command shown as text under a day's run, only to whoever holds revert_loads, as the React screen shows it (no route, no button); closes the studio-runs row (GOVUK_GAP.md §3.2 IS5d2; D295, D297)` |
| after | `IS5d1` |
| track | `-` |
| branch | `lane/slice-IS5d2` |
| env | `full` |
| acceptance_files | `OspreyFlow_Core/apps/pages/test/govuk/studio-runs-revert.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_studio_runs_scenario.py` |
| acceptance | `cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/studio-runs-revert.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5d2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_runs_scenario.py` |
| checks | `cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5d2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_runs_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_publish_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5d2 uv run --frozen ruff check .` |

## Questions (answered (a); none is of the owner's kind)

1. **The username in the command.** (a) **React's placeholder "<your username>"**: no Conduit read gives a username, and
   the page shows nothing taken from a token's claims (`MeResponse`'s own words). (b) A username from the session: a new
   reader of claims, not proposed.
2. **Rights unknown.** React's `canRevert` is false when rights are unknown (`?? false`). (a) **The same: no command**,
   because a command is an operator's instruction, not an action the Conduit would refuse. (b) Shown: not proposed.
