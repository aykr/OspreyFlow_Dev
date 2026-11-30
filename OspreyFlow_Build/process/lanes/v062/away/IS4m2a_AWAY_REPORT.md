# IS4m2a away report: the Map step's row template drawn with the graph module (29 November 2026)

Branch `away/IS4m2a`, made from `away/DM2` at `55314d428`. The brief is `drafts/studio-editor:…/studio_editor/IS4m2a.md`.

**This part merges only after WS4b**, as your instruction says for parts 16 to 18. The window gate
(`test_no_sigma_page_merges_in_the_window.py`, ADR-152 I20) is red on this branch, and that is meant: it holds every page
that mounts Sigma while the version window is open. Its six findings are GG2g4's live graph and saved view pages and this
part's drawn template. Nothing here changes the gate.

## The merges (your exception, the first commits)

1. **`away/GG2g4` (`bbabf2ca7`)**: the graph spine, with GG2b's `mountGraph` on a GOV.UK page, which this part draws with.
   Before merging I checked that no session works in its worktree (`away-spine2`: no process there) and that its tip is
   its away report, 11:20.
   - **Five conflicts, each a list both sides appended to or a docstring:** `glass-shared/src/index.ts`,
     `server/types/glassShared.d.ts`, `test_functions_yaml.py`, `test_route_pins.py` (both sides kept whole), and
     `test_tree_parity.py`, a docstring rewritten to hold both.
2. **`away/I7a` (`fe7c48073`)**: the pages' action-coverage test.
   - **One conflict**, the comment on `playwright.config.ts`'s `globalSetup` line, which I7a's report foresaw ("whichever
     merges second keeps one comment"). I kept I7a's words, which its test holds, and named GG2b's in it.
3. **The merged state's checks found three faults, fixed in `950f0c1f4`:**
   - **My union of `glassShared.d.ts` split a doc comment.** Its opening `/*` was the context both sides shared, so the
     second side lost its own. Typecheck was red; it is green.
   - **GG2g3 moved `communities.ts` to glass-shared, and its records and spec/08 still cite the old path.** I added the
     move to `tools/doc_citations_check.py`'s `MOVED`.
   - **Two page entries cited the pages' build script without its folder.** They now cite `apps/pages/scripts/assets.mjs`.

## What was built

1. **Scenario MF, rows MF19 to MF27**, in place, red first (below). The scenario test holds them and spec/09's words.
2. **The data block** (`server/mapStep.ts`'s `drawnOf` and `drawnData`). While the Map step is open and read, the pipeline
   page's data block (`tree-govuk/studio/map-template-data.njk`, escaped so no `<` ends it) holds the row template for the
   current row, **and only what the forms show**:
   - each item's type, class, and bound fields' values, as the Conduit sent them (masked as sent);
   - each link;
   - each SAME_AS a fuzzy match of the working copy writes between two of its items, marked inferred;
   - each element's action, which is the Map step's own (`map:item:<ref>`, `map:link:<n>`).

   A Map step whose reads are refused writes no block.
3. **The drawing** (`modules/graph/map-template.page.ts`, a page entry of the graph module, so Sigma stays in that bundle).
   - **What it draws:** `mountGraph` draws the items in a row, coloured by class (each POLE class a `--ch-*` token),
     labelled by class, name and type. The links are arrows labelled by type; an inferred link is muted and labelled so.
   - **The keyboard:** one tab stop. The arrow keys, Home and End move between the elements, each said in the region's live
     text.
   - **Choosing:** Enter, or a click, sends the element's Map step action by the step's own form, so its fields open in the
     forms.
   - **Scripts off:** the region says "The drawing needs scripts; the forms below do the same job."
4. **Loaded only with its data block** (`pipeline-canvas-module.njk`), and styled by `primitives.css` (its height, its focus).
5. **spec/09 §1.5**: a paragraph, "The row template, drawn". **`FUNCTIONS.yaml` `studio-map-step`**: MF19 to MF27 and the
   page entry. It still has no route; IS4m2b closes it.

## Red, then green

| What | Red | Green |
| --- | --- | --- |
| `vitest run test/govuk/map-template.test.ts` | Committed first (`0b22a165b`): 7 of 8 failed. **MF24 passed already**: it asserts that nothing is drawn, which held while nothing was; its plant below is red | 8 of 8 |
| `playwright … keyboard/map-step.spec.ts scripts-off/map-step.spec.ts` (MF26, MF27; real Sigma in Chromium) | both failed | 4 of 4 |
| Planted in the real code, each restored after (`/home/ospreyflow_build/.cache/is4m2a-plants.sh`) | Every column of the row in the block: MF19, MF21, MF23 red. SAME_AS drawn as asserted: MF20 red. Another field's value standing in: MF21, MF23 red. An element opening the drawer instead: MF22 red. The drawing fixed to row 0: MF23 red. A block written with a refused read: MF24 red. The scripts-off sentence removed: MF27 red. A `sigma` import planted in `server/`: MF25 red | all green |

**The checks** (`/home/ospreyflow_build/.cache/is4b-checks.sh`, with `test_same_drawing_versions.py` and
`test_no_sigma_page_merges_in_the_window.py`, at `dc52f22d2`):
- **Green:** `npm run lint`, `no_react_check`, `ruff check .`, glass-shared (549 of 549), the GOV.UK browser folders (255 of
  255), and `test_same_drawing_versions.py`.
- **`npm test --workspace apps/pages`: one failure, mine.** `bundleRules.test.ts` pins the graph module's page entries, and
  this part adds a third. The list now names it. Re-run: 22 of 22 with this part's own test.
- **`npm run typecheck`: two errors, mine**, in the test's field types. Fixed; none now.
- **The Python list: 934 passed, 2 failed.**
  - The window gate: meant, until WS4b.
  - The citation gate: this report cited the build script without its folder. Fixed; 10 of 10.

## Files touched

- **New:**
  - `apps/pages/modules/graph/map-template.page.ts`
  - `apps/pages/tree-govuk/studio/map-template-data.njk`
  - `apps/pages/test/govuk/map-template.test.ts`
- **Changed:**
  - `server/mapStep.ts`, `server/pipelineEditor.ts`, `server/pipelines.ts`
  - `tree-govuk/pipelines.njk` (the data block's include), `tree-govuk/studio/map-step.njk`,
    `tree-govuk/studio/pipeline-canvas-module.njk`
  - `packages/design/primitives.css`
  - `test/govuk/mapStepWalk.ts`, both `map-step.spec.ts` files
  - `FUNCTIONS.yaml`, `spec/08`, `spec/09`, `tests/glass_trees/test_govuk_map_step_scenario.py`
  - Through the merges and their fixes: the files above, and `tools/doc_citations_check.py`.

## Shared lists added to

`FUNCTIONS.yaml` `studio-map-step`: MF19 to MF27 and its `where`. The merges' shared lists, kept whole on both sides.

## Built to (a), for the owner to confirm

- **GG2b's module, not a second drawing module** (the brief's question 1, (a)).
- **Shapes by class and dashed inferred links are not drawn.** They need Sigma's node and edge programs of `@sigma/*`, which
  the drawing gate does not allow (`DRAWING_MODULES = { graph: ["sigma"] }`). Allowing them is an edit the conductor would
  weigh, so I left it. The class is the node's colour and its label's first word; an inferred link is muted and labelled.
- **Choosing an element posts the Map step's own action** rather than following an `&item=` link, because a link would drop
  the working copy's unsaved bindings.

## Gaps, and what I could not check

- **I7a's table** (`pageRegistries.ts`) lists no action of this region. The region's keyboard actions (the arrows, Enter) are
  not ids of a glass-shared registry. A new registry there would reach the workspace's own coverage test, which enumerates
  every declared registry. MF26's browser case proves each action instead.
- **The window gate is red until WS4b**, as above.
- **The drawing's look** was checked by Playwright's ready signal and its keyboard, not by eye.
- **The Default tree** has none of this; its twin is owed for 0.7.5.

## Catch-up, 29 November 2026

Reviewed on 30 November 2026 as part of unit EDIT1 (`process/lanes/v062/away/EDIT1_UNIT_REPORT.md`), on branch `catchup/editor`.

- **Level with** origin/main `d0027a2a4` (`merge: slice GRAPH1b (GG2)`), with `catchup/studio3` (`5ef783e1b`) and `away/PV2` (`d338ffb41`)
  merged in; this part's tip ``8f38ecc17`` is an ancestor.
- **Tests run** (through `d246_ns.sh`, nice 19): root `npm run typecheck` 0 errors; `mypy packages services harness` clean; the page
  service's whole vitest suite 2,060 of 2,061 (CS38, load: green alone); all of `tests/glass_trees` 2,376 passed, 2 failed, the two
  fixed (MF25's citation) and then green; the unit's browser specs (keyboard and scripts-off: pipeline*, map-step, studio-dataset-map)
  43 of 43; IS4f's and IS4e's Conduit tests 26 of 27 (the one needs Postgres, not in the wrapper). The Sigma window gate is green: WS4b is on main.
- **Fixed** (the unit's, none in this part's own code unless named): the page list's and route list's union duplicates, the test world's
  `tree` option, IS4a's fake recipe read shadowing Connect's, SN14's link, main's MapLibre manifest filter, the no-branches gate's
  `PIPELINE_FILES`, MF25's citation (`be33a06ca`, `6ea8ae679`, `ed2c2c4f7`, `5d650699e`). This part's: `map-template.page.ts` no longer caught by main's MapLibre manifest filter (`ed2c2c4f7`); MF25's citation (`5d650699e`).
