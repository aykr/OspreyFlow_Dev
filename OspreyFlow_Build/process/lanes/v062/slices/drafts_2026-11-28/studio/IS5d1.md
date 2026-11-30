# Slice IS5d1 · IS5 · The Runs place on the GOV.UK tree: each deployed pipeline's runs by day as a table, and a day's runs, scripts off (a draft)

**Status: a draft, not ruled.** Away drafting session, 28 November 2026 (D295, D297), branch `drafts/studio`, read at
`fa7861f67`. No row in `slices.tsv`. **Size S, one round.** It is `GOVUK_GAP.md` §3.2 `studio-runs`, IS5d1. It is the GOV.UK
page only, and **a Default twin is owed**.

- **Build id:** IS5.
- **Dial setting:** balanced.
- **Rounds limit:** 1.
- **After:** IS5e3 (stream S4's order; the grid links to IS5e1's page) and F1.

## What exists today (re-read at `fa7861f67`)

- **The reads.**
  - The case's pipelines are the frame's registry (`apps/pages/server/studio.ts:277`).
  - Each deployed pipeline's runs: `GET /v1/investigations/{id}/ingest/recipes/{rid}/runs` (`recipe_runs_route`,
    `OspreyFlow_Core/services/api/app.py:14426-14442`), behind `RUN_PIPELINES` and the recipe's gate. It answers
    `list[ScheduleRunView]` (`packages/schemas/admin.py:472`).
  - **The frame already reads this per deployed pipeline** for the strip (`studio.ts:289-296`), and keeps only "last run".
- **The React screen.** `apps/workspace/src/ingest/runs/RunsTab.tsx`:
  - "Runs for {dataset}" (:102);
  - a grid of pipelines by day (`runs/runsGrid.ts`: `lastDays` :25, `stateOf` :34, `rowCells` :44), its
    cell words `STATE_WORDS` (:57-64: succeeded, needs a person, running, "scheduled, not yet run", skipped or missed, no
    run) and its marks (`RunsTab.tsx:40-47`);
  - the legend "✓ succeeded · ! needs a person …" (:185-188);
  - a selected day's runs as a list, "No run that day." or "Scheduled, not yet run today." (:200-217);
  - "Run now or schedule" (:118-122), which opens Publish.

  Its keyboard cases are in `apps/workspace/keyboard/ingest-studio.spec.ts` (the header, :1-3, and :80-114).

## What

1. **Scenario RN, first**, from the React screen.
2. **`/studio/runs?case=…[&pipeline=<id>&day=<YYYY-MM-DD>]`**: id `studio-runs`, `trees: ["govuk"]`, GET,
   `place: { area: "studio", id: "runs" }`. It is in GS0's frame, so the Runs tab opens it on this tree.
   - A GOV.UK table, caption "Runs for {dataset}". Each deployed pipeline is a row header, and the columns are React's
     days, oldest first, each with a header in words ("Mon 23 Nov").
   - Each cell is its state in `STATE_WORDS`' words, never a mark alone. A cell with runs is a link to `?pipeline=…&day=…`.
   - The legend is in words.
   - The chosen day's runs are a list under the table, in React's words: the time (UTC), how it was triggered, who it ran
     as, and its outcome. Or React's two sentences.
   - "Run now or schedule" per pipeline links to IS5e1's page.
3. **Reads.** The page takes each pipeline's runs from the frame: one additive field on `Frame`, `runsByPipeline`, beside
   `registry` (`studio.ts:101`). That avoids a second read of the same route, and changes nothing the Default frame draws.
   A pipeline whose runs could not be read says so in its row ("Its runs could not be read"), never "no run" (rule 2, as
   `studio.ts:292-294` already does for the strip).
4. **The row's route** stays empty until IS5d2.

## Round 1's steps

Write Scenario RN, `test_govuk_studio_runs_scenario.py` and `test/govuk/studio-runs.test.ts`, red on main. Add the field and
build the page. Then the keyboard and scripts-off specs, and the checks.

## Acceptance test

- `OspreyFlow_Core/apps/pages/test/govuk/studio-runs.test.ts`: new, red on main.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_studio_runs_scenario.py`: new, red on main.
- `test/govuk/keyboard/studio-runs.spec.ts` and `test/govuk/scripts-off/studio-runs.spec.ts`: new.

| # | Case | Expected | The planted fault that shows it red |
| --- | --- | --- | --- |
| RN1 | Two deployed pipelines, runs on three of the last days (synthetic) | a table with a caption, day column headers and pipeline row headers; each cell's state in words | a cell's mark with no words |
| RN2 | A failed run and a held run on one day | "needs a person" | — |
| RN3 | A cell chosen | that day's runs as a list in React's words, times in UTC | local time shown |
| RN4 | A day with none, and a day scheduled and not yet run | React's two sentences | — |
| RN5 | One pipeline's runs refused or failing | "Its runs could not be read" in that row; the others drawn | the row drawn as "no run" |
| RN6 | **Access control, every read (rule 4):** without `run_pipelines`; a case not theirs; a recipe of another unit in a forged `?pipeline=` | no runs and no count; one sentence; a forged pipeline id drawn as nothing, the same as an unknown one | the forged id echoed |
| RN7 | A draft pipeline | not a row (React shows deployed only) | — |
| RN8 | One render | the frame's runs reads only, none doubled | a second read per pipeline |
| RN9 | The place | the GOV.UK Runs tab opens this page; the Default tab is unchanged | — |
| RN10 | Keyboard (rule 13): React's grid cases | Tab to a cell's link, Enter, read the day; "Run now or schedule" followed | — |
| RN11 | Scripts off | the same with JavaScript disabled | — |

## Checks

GS0's list with `test_govuk_studio_runs_scenario.py` added. The full command is in the row.

## Out of scope

- A load's revert (IS5d2).
- Promotions, drawn merge and external orchestration (IS5d3 to IS5d5).
- Any Conduit change.

## Where a new scenario section goes

**Scenario RN goes directly after Scenario PB** (IS5e1's, merged before this part in stream S4).

## Proposed `slices.tsv` row

| Column | Value |
| --- | --- |
| id | `IS5d1` |
| build | `IS5` |
| what | `The Runs place on the GOV.UK tree at /studio/runs, scripts off and by keyboard: each deployed pipeline's runs by day as a table in words, a day's runs as a list, Run now or schedule linked, with Scenario RN written first (GOVUK_GAP.md §3.2 IS5d1; D295, D297)` |
| after | `IS5e3,F1` |
| track | `-` |
| branch | `lane/slice-IS5d1` |
| env | `full` |
| acceptance_files | `OspreyFlow_Core/apps/pages/test/govuk/studio-runs.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_studio_runs_scenario.py` |
| acceptance | `cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/studio-runs.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5d1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_runs_scenario.py` |
| checks | `cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5d1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_runs_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_publish_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5d1 uv run --frozen ruff check .` |

## Questions (answered (a); none is of the owner's kind)

1. **The grid with scripts off.** (a) **A table whose cells are links to the same page with the day chosen.** (b) A
   details element per cell: too many tab stops in a long grid.
2. **The frame's runs.** (a) **One additive field on `Frame`**, which `studio.ts` gains in this part. The S1 parts that
   share `studio.ts` will have merged by then. (b) Read again: doubles the reads.
