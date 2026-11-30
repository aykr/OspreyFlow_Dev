# Slice IS5g2 · IS5 · Verify's graph on the GOV.UK tree: the dry run's nodes and links drawn by the graph module with scripts on, the tables in its place with scripts off (a draft)

**Status: a draft, not ruled.** Away drafting session, 28 November 2026 (D295, D297), branch `drafts/studio`, read at
`fa7861f67`. No row in `slices.tsv`. **Size M, one or two rounds. Canvas: yes** (Sigma 4, through GG2a's module). It is
`GOVUK_GAP.md` §3.2 IS5g2, and **it closes the `studio-verify` row.** "IS5g Verify waits for GG2 (no table exception)"
(`process/lanes/v062/RULINGS.md:885`): with scripts on, the graph is required. With scripts off, `scripts-off-drawn-canvas`
(`apps/pages/PARITY_EXCEPTIONS.yaml:45-48`) takes IS5g1's tables in its place. It is the GOV.UK page only, and **a Default
twin is owed**. **It merges after WS4b** (ADR-152 decision 9), and may be written before.

- **Build id:** IS5.
- **Dial setting:** balanced.
- **Rounds limit:** 2.
- **After:** IS5g1, GG2b (the graph module on a GOV.UK page: `slices/GG2b.md:69`, `apps/pages/modules/graph/index.ts`
  `mountGraph(container, data, options)`, with Sigma allowed only in that bundle, :108) and WS4b.

## What exists today (re-read at `fa7861f67`)

- **The data.** IS5g1's POST receives `VerifyReport` with `nodes` and `edges`, the dry run's graph over the sample
  (`OspreyFlow_Core/services/api/app.py:13993` onward).
- **React.** `apps/workspace/src/ingest/verify/VerifyScreen.tsx` draws it with the ordinary `GlassCanvas` (:273), fed by
  `workingSetOfDryRun` (:82). Nothing is drawn there that the tables do not count.
- **The graph module.** On `away/GG2a` and planned by GG2b: `modules/graph/index.ts`, mounted from the page's JSON data
  block (`tree-govuk/layout.njk:30`). On main, `scripts/assets.mjs:31` has `ALLOWED_DRAWING = []` (`GG2b.md:76`). GG2b
  widens it for `modules/graph` alone.
- **I20's planted fault** names "the Studio's graph preview" (`GOVUK_GAP.md` §3.2, PV2). This part's graph is Verify's,
  so the builder checks whether I20 names it too, and says which in the report.

## What

1. **On IS5g1's report**, with scripts on, a region "The graph this sample would make" above the tables. The page's data
   block carries the report's nodes and links, in the shape `mountGraph` takes, and only what the tables already count.
   The graph module draws it read-only: no expansion, no drag, no write.
2. **The keyboard.** The module's own keyboard routes (GG2b's) reach every node and link, and each node's label and type
   are said. The keyboard spec has one case per action the region offers (rule 13). An action the module offers here and
   the page does not is not mounted.
3. **Scripts off.** The region says "The graph needs scripts; the tables below show the same sample." and nothing else.
   IS5g1's tables are the content.
4. **The row.** `studio-verify`'s route becomes `/studio/verify`.

## Round 1's steps

Add VF's graph rows and the tests, red on IS5g1's tip. Build the data block and the mount. Run the keyboard spec and the
scripts-off spec, then the checks. **Merge only after WS4b.**

## Acceptance test

- `OspreyFlow_Core/apps/pages/test/govuk/studio-verify-graph.test.ts`: new, red.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_studio_verify_scenario.py`: changed, which also requires the route.
- `test/govuk/keyboard/studio-verify.spec.ts` and `test/govuk/scripts-off/studio-verify.spec.ts`: changed.

| # | Case | Expected | The planted fault that shows it red |
| --- | --- | --- | --- |
| VF12 | A report of four nodes and three links (synthetic) | the data block holds exactly those, in `mountGraph`'s shape; the module mounts one canvas | a node the tables do not count put in the block |
| VF13 | Scripts on (Playwright) | the canvas drawn; each node reachable by the module's keys, its label and type said | a node out of the keyboard's reach |
| VF14 | Scripts off | the sentence and the tables; no canvas, no empty region | an empty canvas element |
| VF15 | No action beyond reading | no expand, drag or write mounted | the module's full action set mounted |
| VF16 | **Access control (rule 4):** the data block for a forged POST by a person without `verify_pipelines`, or for another unit's recipe | no block and no graph; the refusal sentence | a block left from an earlier render |
| VF17 | Sigma only in `modules/graph` | the build's drawing check green; a planted Sigma import in the Studio's module red | — |
| VF18 | The performance budget (rule 10) | under GG2a's gate for a sample's size | — |
| VF19 | The row | `studio-verify` route `/studio/verify`, listed once | — |

## Checks

IS5g1's list, and GG2b's build and drawing checks (`scripts/assets.mjs`' drawing list test). The full command is in the row.

## Out of scope

- The Studio's graph preview of a node (PV2, stream S2).
- Any action on the graph.
- Any Conduit change.

## Where a new scenario section goes

None. Rows are added to Scenario VF.

## Proposed `slices.tsv` row

| Column | Value |
| --- | --- |
| id | `IS5g2` |
| build | `IS5` |
| what | `Verify's graph on the GOV.UK tree: the dry run's nodes and links drawn read-only by the graph module with scripts on, by keyboard, and IS5g1's tables in its place with scripts off; merges after WS4b (decision 9); closes the studio-verify row (GOVUK_GAP.md §3.2 IS5g2; D295, D297)` |
| after | `IS5g1,GG2b,WS4b` |
| track | `-` |
| branch | `lane/slice-IS5g2` |
| env | `full` |
| acceptance_files | `OspreyFlow_Core/apps/pages/test/govuk/studio-verify-graph.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_studio_verify_scenario.py` |
| acceptance | `cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/studio-verify-graph.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5g2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_verify_scenario.py` |
| checks | `cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5g2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_verify_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_load_rules_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5g2 uv run --frozen ruff check .` |

## Questions (answered (a); none is of the owner's kind)

1. **Read-only.** (a) **Yes**: React's Verify graph is a picture of a dry run, and nothing on it is the case's to act on.
   (b) The live page's actions: not parity.
