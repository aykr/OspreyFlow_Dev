# IS4g1 away report: the pipeline canvas, drawn by the server on the GOV.UK tree (29 November 2026)

Branch `away/IS4g1`, made from `away/IS4e` at `f49f5acde`. The brief is `drafts/studio-editor:…/studio_editor/IS4g1.md`.
There was nothing to merge. Nothing of the owner's kind: no right, key, secret or unapplied decision record is touched.

## What was built

1. **Scenario PC, rows PC1 to PC13** (`spec/08`), first, with the canvas test red on IS4e's tip (below).
2. **The shared layout** (`packages/glass-shared/src/ingest/pipelineLayout.ts`, exported as the `pipelineCanvas` namespace):
   - `pipelineLayout`, React's own (`apps/workspace/src/ingest/dag/pipelineLayout.ts`), ported unchanged: columns by the
     longest path from a root, rows in the node list's order;
   - `canvasLayout`, the owner's additions: the domain root, each source's profile and the map are **folded out** (a line
     that ran through one runs past it, PC2); the row template's items stand in a column after the last transformation,
     its links in a column after the items, and the load's end box last (PC1).
   - Its tests (`pipelineLayout.test.ts`) run every case of React's `describe("pipelineLayout")` under the same titles
     (PC13, which the scenario test checks title by title), and the owner's columns.
3. **The drawing's words and geometry** (`apps/pages/server/views/pipelineCanvasWords.ts`, `canvasOf`): each box's title
   ("Join: Orders with suppliers", "Expert step, SQL transform: Late deliveries", "Link: SUPPLIES, Organisation to Depot",
   "Load: Loads into Supplier orders"), position, classes, the lines as paths with heads, and one sentence a line ("Orders
   feeds Orders with suppliers.").
4. **The template** (`tree-govuk/studio/pipeline-canvas.njk`), included by `pipelines.njk` above IS4a's list:
   - a `<figure>` with a caption, holding an `<svg role="group">`;
   - **each box an SVG `<a>` to its drawer** (the list's own address), with a `<title>` and `tabindex="-1"`, so the
     drawing adds no tab stop and the list stays the keyboard's way (PC4, PC11);
   - an expert step drawn dashed (PC5); the finish rule's words drawn where the items would stand (PC6);
   - the chosen drawer's box outlined;
   - the lines said in a list, visually hidden, in the figure (PC3);
   - no script, no style attribute, no handler; colours only from `primitives.css`'s `.pipeline-canvas*` classes, which
     use the tokens (PC8, PC10).
5. **Never a part of it** (rule 2, PC7): a pipeline of more than 60 boxes is not drawn; the page says so in words and the
   list shows it whole. 60 boxes are drawn, and the page with them is answered in under two seconds (asserted in PC7;
   about 0.1 s in the runs here).
6. **Access control (PC9)**: the canvas reads nothing; it is drawn from the pipeline's one read as the person. A pipeline
   they may not open is the page's 404, with no drawing.
7. **The keyboard and scripts-off cases** (PC11, PC12): `test/govuk/pipelineCanvasWalk.ts`, run by
   `keyboard/pipeline-canvas.spec.ts` (scripts on) and `scripts-off/pipeline-canvas.spec.ts` (scripts off). The walk reads
   the whole tab order, checks every step stop is the list's and comes in the drawing's order, presses Enter on a step,
   and sees the drawer and the outlined box; then a box's own link, focused and Entered, opens an item's drawer.
8. **The scenario test** (`tests/glass_trees/test_govuk_pipeline_canvas_scenario.py`): the rows against their tests, the
   rows' citations against their sources, spec/09 §1.5's words, the FUNCTIONS row, the port's titles against React's,
   the walk's keys (no pointer), and the template's inertness. Ten planted faults, each in an in-memory copy, are caught.
9. **spec/09 §1.5**: item 2 marked "as built (IS4g1)", and a paragraph, "The canvas, drawn by the server".
10. **`FUNCTIONS.yaml` `studio-pipeline-canvas`**: names PC1 to PC13 and where the canvas lives. Its route stays empty and
    it stays `planned`: the function is the canvas *edited* by gesture, which is IS4g2a to IS4g2c's.

## Red, then green

| What | Red | Green |
| --- | --- | --- |
| `vitest run test/govuk/pipeline-canvas.test.ts` | Committed first (`d7bc3bbb6`), with the page drawing no canvas: 8 of 10 failed (re-run at that commit's page and test for this report). The two that passed are the refusals that hold with no canvas at all: a pipeline the person may not open is a 404, and an inert page has no script or style | 10 of 10 |
| `vitest run` in glass-shared, `pipelineLayout.test.ts` | Written with the module, not shown red first (it is React's own cases, ported) | all pass |
| Planted in the real code, each restored after (`/home/ospreyflow_build/.cache/is4g1-plants.sh`) | folding removed (`FOLDED_KINDS` empty): PC1 and PC2 red. The links drawn in the items' column: PC1 red. The 60-box cap removed: PC7 red. `tabindex="-1"` removed from the template's boxes: PC4 red, PC11's browser walk red, and the scenario test's inertness check red | all green |
| `pytest … test_govuk_pipeline_canvas_scenario.py` | ten planted faults in memory, each caught | 18 of 18 |
| `playwright … keyboard/pipeline-canvas.spec.ts scripts-off/pipeline-canvas.spec.ts` | — | 2 of 2 |

**The checks** (`/home/ospreyflow_build/.cache/is4b-checks.sh`, through the wrapper):

- `npm run lint`, `npm run typecheck`, `no_react_check`: green.
- The Python list with this chain's scenario tests and `test_pipeline_writes_nothing.py`: 868 passed.
- `ruff check .`: clean.
- glass-shared: 494 of 494.
- The GOV.UK browser folders (`keyboard/`, `scripts-off/`): 168 of 168.
- `npm test --workspace apps/pages`: 1648 of 1649. The one failure is `case-views.test.ts` CS61, the timeout under load
  seen in every full run since IS4b, which passes alone.
- `design_check` and `colour_drift_check`, run by hand: green.

## Files touched

- **New:**
  - `packages/glass-shared/src/ingest/pipelineLayout.ts`, `pipelineLayout.test.ts`
  - `apps/pages/server/views/pipelineCanvasWords.ts`
  - `apps/pages/tree-govuk/studio/pipeline-canvas.njk`
  - `apps/pages/test/govuk/pipeline-canvas.test.ts`, `pipelineCanvasWalk.ts`, `keyboard/pipeline-canvas.spec.ts`,
    `scripts-off/pipeline-canvas.spec.ts`
  - `OspreyFlow_Build/tests/glass_trees/test_govuk_pipeline_canvas_scenario.py`
- **Changed:**
  - `packages/glass-shared/src/index.ts` (the `pipelineCanvas` export), `apps/pages/server/types/glassShared.d.ts`
  - `apps/pages/server/pipelines.ts` (the canvas built from the pipeline's read), `tree-govuk/pipelines.njk`
  - `packages/design/primitives.css` (the `.pipeline-canvas*` classes, tokens only)
  - `FUNCTIONS.yaml`, `spec/08`, `spec/09`
  - `tests/glass_trees/test_functions_yaml.py`: one case used `studio-pipeline-canvas` as its example of a row with no
    scenario; it now empties the row's scenario in memory first, and checks the same thing.

## Shared lists added to

`FUNCTIONS.yaml` `studio-pipeline-canvas`: its scenario (PC1 to PC13) and its `where`.

## Built to (a), for the owner to confirm

- **The drawing's boxes are links with `tabindex="-1"`**, so the drawing adds no tab stop: the list of steps beside it is
  the keyboard's way to every box, in the drawing's order. A pointer opens a drawer from a box; the keyboard from the list.
- **The lines are said once, in the figure's own visually hidden list**, rather than added to IS4a's words under each step.
- **The canvas is drawn on the pipeline's own page, from the stored pipeline.** In the editor (`&view=edit`) it still
  shows what is stored, not the working copy; IS4g2a draws the working copy there, because that is where the canvas is
  edited.
- **The 60-box cap** is this part's measure, not a figure from the spec. It is one constant, `MAX_BOXES`.

## Gaps, and what I could not check

- **React's layout is not switched to the shared copy.** `apps/workspace` keeps its own `pipelineLayout.ts`; the port runs
  its cases, so the two cannot drift silently in behaviour the cases cover, but the code is in two places until the
  Default tree's twin (0.7.5) or a later part moves React onto it.
- **The browser specs' CI job** is still the owner's patch (`apps/pages/test/govuk/ci-wiring.patch`); I ran them by hand.
- **A real screen reader** was not used. The figure's group label, the boxes' titles and the said lines are checked in the
  markup and by the accessibility tree in Playwright only.
- **The drawing's look** was not reviewed by eye at more than the default window size; very wide pipelines scroll inside
  `.pipeline-canvas__scroll`.
- **The Default tree** has none of this. Its twin is owed for 0.7.5.

## Catch-up, 29 November 2026

Reviewed on 30 November 2026 as part of unit EDIT1 (`process/lanes/v062/away/EDIT1_UNIT_REPORT.md`), on branch `catchup/editor`.

- **Level with** origin/main `d0027a2a4` (`merge: slice GRAPH1b (GG2)`), with `catchup/studio3` (`5ef783e1b`) and `away/PV2` (`d338ffb41`)
  merged in; this part's tip ``62c791c90`` is an ancestor.
- **Tests run** (through `d246_ns.sh`, nice 19): root `npm run typecheck` 0 errors; `mypy packages services harness` clean; the page
  service's whole vitest suite 2,060 of 2,061 (CS38, load: green alone); all of `tests/glass_trees` 2,376 passed, 2 failed, the two
  fixed (MF25's citation) and then green; the unit's browser specs (keyboard and scripts-off: pipeline*, map-step, studio-dataset-map)
  43 of 43; IS4f's and IS4e's Conduit tests 26 of 27 (the one needs Postgres, not in the wrapper).
- **Fixed** (the unit's, none in this part's own code unless named): the page list's and route list's union duplicates, the test world's
  `tree` option, IS4a's fake recipe read shadowing Connect's, SN14's link, main's MapLibre manifest filter, the no-branches gate's
  `PIPELINE_FILES`, MF25's citation (`be33a06ca`, `6ea8ae679`, `ed2c2c4f7`, `5d650699e`). This part's: `pipelineLayout.test.ts` named in the no-branches gate's `PIPELINE_FILES` (`be33a06ca`).
