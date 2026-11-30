# Slice IS5g1 · IS5 · Verify (the pipeline's Test) on the GOV.UK tree as tables: the dry run's counts, what it would create, its rejections and the alerts it would raise, scripts off (a draft)

**Status: a draft, not ruled.** Away drafting session, 28 November 2026 (D295, D297), branch `drafts/studio`, read at
`fa7861f67`. No row in `slices.tsv`. **Size S, one round.** It is `GOVUK_GAP.md` §3.2 `studio-verify`, IS5g1, the
scripts-off half. "IS5g Verify waits for GG2 (no table exception)" (`process/lanes/v062/RULINGS.md:885`): the graph is
required with scripts on, which is IS5g2. This part's tables are what `scripts-off-drawn-canvas` asks for in the graph's
place with scripts off (`apps/pages/PARITY_EXCEPTIONS.yaml:45-48`). It is the GOV.UK page only, and **a Default twin is
owed**.

- **Build id:** IS5.
- **Dial setting:** balanced.
- **Rounds limit:** 1.
- **After:** IS5d5 (stream S4's order). **Not IS4b**, which the paper names: React's Test is a pipeline-level button
  (`apps/workspace/src/ingest/dag/PipelineStudio.tsx:307`) that needs no node drawer, so it is reached through CK1's
  pipeline chooser (question 1).

## What exists today (re-read at `fa7861f67`)

- **The route.** `POST /v1/investigations/{id}/ingest/recipes/{rid}/verify` (`verify_studio_recipe`,
  `OspreyFlow_Core/services/api/app.py:13993-14000`), behind `VERIFY_PIPELINES` and the recipe's gate.
  - It answers `VerifyReport`: `rows_read`, `rows_deduplicated`, `entities_by_type` and `edges_by_type` (each `created`
    and `referenced`), the rejections by cause, `nodes` and `edges` (for the graph), `would_raise`, `checks_not_judged`
    and `checks_judged`.
  - It runs inline, not as a job.
  - **It writes one thing:** `mark_verified` (:14042-14044), which Publish gates on (`studio_recipe_not_verified`). Its own
    docstring (:14021) says "No persistent write of any kind happens here". The page therefore treats Test as a POST,
    never a GET.
- **The React screen.** `apps/workspace/src/ingest/verify/VerifyScreen.tsx`:
  - "Test — {label}" (:160) and "Run the test" or "Testing…" (:162-164, on `verify_pipelines`);
  - the intro "A dry run over the profiled sample. Nothing is written, but …" (:183);
  - "{n} row(s) read" (:192) and "{n} deduplicated" (:195);
  - Entities, with Entity type, Would create and Would reference (:138-140), and Edges (:144);
  - "Rejected rows, by cause" (:237);
  - "Alerts this sample would raise" (:266), from `WouldRaisePanel.tsx`: "would load with an alert" and "would hold its
    rows …" (:6), "The sample would raise no alert." (:30), and "Checks a dry run cannot judge" (:33);
  - `ERROR_MESSAGES` (:52-62);
  - the graph, `GlassCanvas` (:273), fed by `workingSetOfDryRun` (:82).

  Its keyboard cases are `apps/workspace/keyboard/ingest-studio.spec.ts:357-360` and `checks-on-load.spec.ts:136`.
- **The spec.** `spec/09_INGEST_STUDIO.md:957-959` ("Stage 4 — Verify. A dry run over the sample that produces no
  persistent writes and three outputs"), :1004 ("Verify must pass before publish") and :1016-1017 (the alerts it would
  raise).

## What

1. **Scenario VF, first**, from the React screen.
2. **`/studio/verify?case=…[&pipeline=<id>]`**: id `studio-verify`, `trees: ["govuk"]`, GET and POST, in GS0's frame. With
   no pipeline it shows CK1's chooser. It is linked from IS5e1's "not verified" words and from CK1's saved sentence ("Run
   Test …").
   - **GET** shows React's heading and intro, and *Run the test*, a POST button.
   - **POST** runs the test and renders the report in the response. It is not a `303`, because the report is the
     response and nothing about it is kept to show again. The report is drawn as:
     - the counts in React's words;
     - Entities and Edges as GOV.UK tables;
     - the rejections by cause as a table;
     - the alerts it would raise as a list in React's words, or "The sample would raise no alert.";
     - "Checks a dry run cannot judge", each with why.
   - A refresh of the POST's page asks the browser to resend, which runs the test again. That is harmless, and is said
     in the intro.
3. **Refusals.** Each code is its React sentence (`ERROR_MESSAGES`). A 403 or 404 gives the frame's one sentence.

## Round 1's steps

Write Scenario VF, `test_govuk_studio_verify_scenario.py` and `test/govuk/studio-verify.test.ts`, red on main. Build the
page. Then the keyboard and scripts-off specs, and the checks.

## Acceptance test

- `OspreyFlow_Core/apps/pages/test/govuk/studio-verify.test.ts`: new, red on main.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_studio_verify_scenario.py`: new, red on main.
- `test/govuk/keyboard/studio-verify.spec.ts` and `test/govuk/scripts-off/studio-verify.spec.ts`: new.

| # | Case | Expected | The planted fault that shows it red |
| --- | --- | --- | --- |
| VF1 | A report of 120 rows read, 4 deduplicated, two entity types and one edge type (synthetic) | the counts in React's words; Entities and Edges as tables with captions and headers | a table with no caption |
| VF2 | Rejected rows by two causes | a table of cause and count | — |
| VF3 | Two would-raise items, one alert and one hold, and one check not judged | the list in `WouldRaisePanel`'s words; the not-judged item with its why | the hold said as an alert |
| VF4 | None would raise, with checks judged | "The sample would raise no alert." | — |
| VF5 | Test on GET | never: only the button's POST runs it | a GET that runs the test (it marks verified) |
| VF6 | Each `ERROR_MESSAGES` code | its React sentence | — |
| VF7 | **Access control (rule 4):** without `verify_pipelines` (the button disabled, with the reason); a recipe of another unit; an unknown one; a forged POST | one sentence; unknown and forbidden alike; the forged POST refused and said | — |
| VF8 | The report's `nodes` and `edges` | not drawn as a graph and not put into the page here (IS5g2's); nothing of a node beyond what the tables say | node ids printed |
| VF9 | `_csrf` missing | refused; nothing sent | — |
| VF10 | Keyboard (rule 13): React's two cases | Run the test by Enter; the tables read | — |
| VF11 | Scripts off | the same, the tables in the graph's place | — |

## Checks

GS0's list with `test_govuk_studio_verify_scenario.py` and `test_govuk_studio_load_rules_scenario.py` added. The full
command is in the row.

## Out of scope

- The graph (IS5g2, after WS4b).
- The docstring's contradiction (a Conduit doc fix, listed in INDEX.md, not this part's).
- Any Conduit change.

## Where a new scenario section goes

**Scenario VF goes directly after Scenario XO** (IS5d5's, merged before this part in stream S4).

## Proposed `slices.tsv` row

| Column | Value |
| --- | --- |
| id | `IS5g1` |
| build | `IS5` |
| what | `Verify (Test) on the GOV.UK tree at /studio/verify, scripts off and by keyboard: run by a POST button, the dry run's counts, entities and edges, rejections and the alerts it would raise as tables and lists, with Scenario VF written first; the graph is IS5g2's (GOVUK_GAP.md §3.2 IS5g1; D295, D297)` |
| after | `IS5d5` |
| track | `-` |
| branch | `lane/slice-IS5g1` |
| env | `full` |
| acceptance_files | `OspreyFlow_Core/apps/pages/test/govuk/studio-verify.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_studio_verify_scenario.py` |
| acceptance | `cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/studio-verify.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5g1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_verify_scenario.py` |
| checks | `cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5g1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_verify_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_load_rules_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5g1 uv run --frozen ruff check .` |

## Questions (answered (a); none is of the owner's kind)

1. **After IS4b?** (a) **No: after IS5d5, reached by the pipeline chooser**, because React's Test needs no node drawer.
   (b) After IS4b, as the paper says: it would wait on stream S2 for nothing.
2. **The report after a POST.** (a) **Rendered in the response**, because the report is not kept. (b) Post, redirect, get:
   it would have to hold the report, which the page has no reason to keep.
