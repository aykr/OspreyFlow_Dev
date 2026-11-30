# PV2 away report: the graph preview drawn with the graph module; the preview's row closed (29 November 2026)

Branch `away/PV2`, made from `away/IS4m2b` at `55cb5befd`. The brief is `drafts/studio-editor:…/studio_editor/PV2.md`.
**It merges only after WS4b**, as your instruction says for parts 16 to 18. The window gate is red on this branch by design,
and now also names this page: the Studio's graph preview, the page I20's own planted fault names. There was nothing to merge,
and nothing of the owner's kind: no Conduit change, right, key or secret. **This is the chain's last part.**

## What was built

1. **Scenario PD, rows PD39 to PD46**, in place after IS4d's PD38, red first (below). The brief's PD37 to PD44 are each two
   higher, because PV1 and IS4d hold PD15 to PD38. IS4b's drawer scenario test holds:
   - the new rows, owned by `studio-preview`;
   - the preview row's route, unique.
2. **The data** (`server/pipelinePreview.ts`, `previewGraphOf` and `previewGraphData`): the dry run's own nodes and links,
   from the same `POST …/preview-graph` read PV1 makes.
   - **What is kept:** type by type, no more than its tables count, and none of a type they do not list. A link is kept only
     between two kept nodes.
   - **No identifier reaches the page:** each node is re-keyed (`n1`, `e1`, …) and labelled by its type and its place among
     its type's ("Organisation 1").
   - **Rejected rows** stay in their table alone.
3. **The drawing** (`modules/graph/preview-graph.page.ts`, a page entry of the graph module):
   - `mountGraph`, read-only, links as arrows labelled by type;
   - one tab stop, the arrow keys, Home and End reaching every node and then every link, each said ("Organisation 1:
     Organisation.", "SUPPLIED_BY: Delivery 1 to Organisation 1.");
   - it reads and writes nothing more.

   It is loaded only with its data block, and only for a reader with `verify_pipelines`: without it the dry run is never
   asked, and PV1's sentence stands. With scripts off the region says "The graph needs scripts; the tables below show the
   same rows."
4. **The preview's own address, `/studio/pipelines/preview?case=…&pipeline=…&step=<id>`** (or `&item=<n>`, `&link=<n>`;
   `studioPreviewGovuk`). As the canvas's and the Map step's addresses, it reads nothing and sends the person on.
   **`FUNCTIONS.yaml` `studio-preview`** gives that route and PD39 to PD46. It stays `planned`, because the Default tree's twin
   is owed.
5. **spec/09 §1.5**: item 9 marked as built, and a paragraph, "The graph preview".

## Red, then green

| What | Red | Green |
| --- | --- | --- |
| `vitest run test/govuk/pipeline-preview-graph.test.ts` | Committed first (`003e16565`): 4 of 7 failed. The 3 that passed assert something absent, which held while nothing was drawn; their plants below are red | 7 of 7 |
| `playwright … keyboard/pipeline-drawer.spec.ts scripts-off/pipeline-drawer.spec.ts` (PD45, PD46; real Sigma) | both failed | 8 of 8 |
| Planted in the real code, each restored after (`/home/ospreyflow_build/.cache/pv2-plants.sh`) | The cap by type removed: PD39, PD42 red. The node's own id in the page: PD42 red. The page's rights check removed: PD41 red (after tightening it, below). The entry mounted by a name not written in the template: PD43 red. The scripts-off sentence removed: its case red | all green |

**What I found and changed on the way:**
- **The rights plant passed at first.** The editor's fake refuses the dry run without `verify_pipelines` too, so nothing was
  drawn either way. PD41 now also checks PV1's own sentence, and that the dry run is never asked. The plant is red.
- **A jsdom case titled PD46 belonged to a row that names the scripts-off walk.** It is retitled as the page half of PD46.
- **PD44 cited words with escaped quotes**, which the drawer scenario test's citation reader doesn't take. It now cites the
  name alone.
- **`bundleRules.test.ts` pins the graph module's page entries**, and now names the fourth.

**The checks** (`/home/ospreyflow_build/.cache/is4b-checks.sh`, with the two drawing gates, at `d382521cc`):
- **Green:** `npm test --workspace apps/pages` (1827 of 1827), `npm run lint`, `npm run typecheck`, `no_react_check`,
  `ruff check .`, glass-shared (549 of 549), the GOV.UK browser folders (259 of 259).
- **The Python list: 958 passed, 1 failed:** the window gate, red by design until WS4b. Its findings are now GG2g4's two pages
  and this chain's two drawn pages.

## Files touched

- **New:**
  - `apps/pages/modules/graph/preview-graph.page.ts`
  - `apps/pages/test/govuk/pipeline-preview-graph.test.ts`, `previewGraphWalk.ts`
- **Changed:**
  - `server/pipelinePreview.ts`, `server/pipelines.ts` (the data block, the address), `server/pageList.ts`
  - `tree-govuk/studio/pipeline-drawer.njk`, `map-template-data.njk`, `pipeline-canvas-module.njk`, `tree-govuk/routes.yaml`
  - `test/server/bundleRules.test.ts`, both `pipeline-drawer.spec.ts` files
  - `FUNCTIONS.yaml`, `spec/08`, `spec/09`, `tests/glass_trees/test_govuk_pipeline_drawer_scenario.py`

## Shared lists added to

- `tree-govuk/routes.yaml`: `/studio/pipelines/preview`.
- `server/pageList.ts`: `studioPreviewGovuk`.
- `FUNCTIONS.yaml` `studio-preview`: its route, PD39 to PD46, its `where`.

## Built to (a), for the owner to confirm

- **Its place in the chain: last, as your order puts it** (the brief's question 1, (a)).
- **The drawing keeps, of each type, no more than the tables count.** The report's nodes are the dry run's, and its counts are
  the tables', so a node beyond them would be drawn and not counted.
- **Labels by type and place ("Organisation 1")**, not by any property: a property is the item's data and is shown in the
  tables' own way, and no identifier reaches the page.

## Gaps, and what I could not check

- **I7a's table** lists no action of this region (as IS4m2a and IS4m2b).
- **Shapes and colours by class** are as IS4m2a's: the core draws circles only.
- **The window gate is red until WS4b**, by design, and names this page.
- **The Default tree** has none of this; its twin is owed for 0.7.5.

## Catch-up, 29 November 2026

Reviewed on 30 November 2026 as part of unit EDIT1 (`process/lanes/v062/away/EDIT1_UNIT_REPORT.md`), on branch `catchup/editor`.

- **Level with** origin/main `d0027a2a4` (`merge: slice GRAPH1b (GG2)`), with `catchup/studio3` (`5ef783e1b`) and `away/PV2` (`d338ffb41`)
  merged in; this part's tip ``d338ffb41`` is an ancestor.
- **Tests run** (through `d246_ns.sh`, nice 19): root `npm run typecheck` 0 errors; `mypy packages services harness` clean; the page
  service's whole vitest suite 2,060 of 2,061 (CS38, load: green alone); all of `tests/glass_trees` 2,376 passed, 2 failed, the two
  fixed (MF25's citation) and then green; the unit's browser specs (keyboard and scripts-off: pipeline*, map-step, studio-dataset-map)
  43 of 43; IS4f's and IS4e's Conduit tests 26 of 27 (the one needs Postgres, not in the wrapper). The Sigma window gate is green: WS4b is on main.
- **Fixed** (the unit's, none in this part's own code unless named): the page list's and route list's union duplicates, the test world's
  `tree` option, IS4a's fake recipe read shadowing Connect's, SN14's link, main's MapLibre manifest filter, the no-branches gate's
  `PIPELINE_FILES`, MF25's citation (`be33a06ca`, `6ea8ae679`, `ed2c2c4f7`, `5d650699e`).
