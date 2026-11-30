# IS4g2b away report: boxes joined by their dots, and a line removed by keyboard (29 November 2026)

Branch `away/IS4g2b`, made from `away/IS4g2a` at `b53105895`. The brief is `drafts/studio-editor:…/studio_editor/IS4g2b.md`.
There was nothing to merge. Nothing of the owner's kind. The dots send nothing of their own: each line goes through IS4c2's
line form, with its refusals.

## What was built

1. **Scenario PC, rows PC25 to PC34** (`spec/08`), in place, red first (below).
2. **The dots** (`modules/pipeline-canvas.ts`), drawn by the module in the editor alone. Each dot is an SVG `<g role="button"
   tabindex="0">` with a circle, an `aria-label` and `aria-pressed`, placed after its box:
   - an output on a source or a step: every box the line form offers as *From*;
   - an input on a step: every box the line form offers as *To*. A Join and a fuzzy match have two, marked by the server's
     `data-sides`: "Left input of …" and "Right input of …";
   - an input on each target item: the line form's *To* "the domain model's items";
   - no input on a source, and no dot on the load.
3. **Press one dot, then the other.**
   - By keyboard: Enter on each.
   - By pointer: drag from one to the other (a dashed line follows the pointer), or click each.
   - The first press holds the dot and the canvas's status region says so ("Output of Suppliers chosen: now choose an
     input, or press Escape."). An input may be pressed first.
   - Escape, or the held dot pressed again, lets it go and says so. Nothing is sent.
   - The second press sends *Join two boxes* with From, To and the input's own side. A drag released anywhere but a dot of
     the other kind sends nothing.
4. **L and Delete.** With a box chosen, *L* says each line into it in turn ("Line 1 of 2 into Orders with suppliers, from
   Orders. Press L for the next, Delete to remove it, or Escape."). Delete then removes the line said, by the drawer's
   *Remove this line* value.
   - The server marks each drawn line a drawer lists with `data-unline`, from `linesInto` (the editor's `inputsOf`).
   - Delete presses the open drawer's own button, or sends the box's list form with that value (IS4g2a's `pressFor`).
   - Escape, or choosing another box, stops the listing, and Delete removes the box again.
5. **The server says each line joined or removed** in the editor's status region: "Joined … to …." (new),
   IS4c2's "… read …; it now reads …." where a line replaces another, and "Removed the line from … to …." The box the
   line goes into is given the focus.
6. **`primitives.css`**: the dots, a held dot, and the line being drawn, tokens only.
7. **spec/09 §1.5**: item 3 marked as built, and a paragraph, "The dots". **`FUNCTIONS.yaml`**: PC1 to PC34, and the
   dots named in its `where`. **The scenario test**: the new rows and words, and two more planted faults.
8. **IS4g1's walk hardened.** Under load, PC12 once pressed Enter before a box's focus had landed and followed the page's
   own address. The walk now waits for the focus before pressing.

## Red, then green

| What | Red | Green |
| --- | --- | --- |
| `vitest run test/govuk/pipeline-canvas-edit.test.ts` | Committed first (`020b91fa2`): the eight dot cases failed (no dot drawn); IS4g2a's 11 passed | 19 of 19 |
| `playwright … keyboard/pipeline-canvas.spec.ts scripts-off/pipeline-canvas.spec.ts` | PC33 failed. **PC34 passed already**: with scripts off there are no dots, and IS4c2's form already joins boxes, which is what the row asks | 6 of 6 |
| Planted in the real code, each restored after (`/home/ospreyflow_build/.cache/is4g2b-plants.sh`) | The side guessed as left: PC25 red. A lone press sending the form: PC26 to PC29 red. Escape leaving the dot held: PC27 red. An input held first replaced by the output: PC28 red. The cycle check taken out of `lineTo`: PC29 red. L always saying the first line: PC30 red. A dot with no label: PC26, PC27, PC28, PC31 red. A dot with `tabindex="-1"`: PC31 red, and PC33 in the browser red | all green |
| `pytest … test_govuk_pipeline_canvas_scenario.py` and the other files that read what this part changed | — | 104 of 104 |

**The checks** (`/home/ospreyflow_build/.cache/is4b-checks.sh`, at `53b3933ce`):
- **Green:** `npm run lint`, `npm run typecheck`, `no_react_check`, `ruff check .`. The Python list: 872 passed.
  glass-shared: 494 of 494. The GOV.UK browser folders: 172 of 172.
- **`npm test --workspace apps/pages`:** 1667 of 1668. The one failure is CS61, the timeout under load seen in every full
  run since IS4b.

## Files touched

- **Changed:**
  - `apps/pages/modules/pipeline-canvas.ts`
  - `server/views/pipelineCanvasWords.ts` (the dots' words, `sides`, `unline`), `server/pipelineEditor.ts`
    (`inputsOf`, the said words, the focus after a line), `server/pipelineEditing.ts` (`lined`, `unlined`)
  - `tree-govuk/studio/pipeline-canvas.njk`
  - `test/govuk/pipeline-canvas-edit.test.ts`, `pipelineCanvasWalk.ts`, both `pipeline-canvas.spec.ts` files
  - `packages/design/primitives.css`
  - `FUNCTIONS.yaml`, `spec/08`, `spec/09`, `tests/glass_trees/test_govuk_pipeline_canvas_scenario.py`

## Shared lists added to

`FUNCTIONS.yaml` `studio-pipeline-canvas`: PC25 to PC34, and its `where`.

## Built to (a), for the owner to confirm

- **L lists a box's lines** (the brief's question 1, (a)), said in the canvas's help line.
- **Each dot is an SVG `g role="button"`, not an HTML `<button>`.** An HTML button cannot stand inside the SVG, and laying
  one over the drawing would need positions set by style, which the page's policy refuses in markup. The dot behaves as a
  button: focusable, named, `aria-pressed`, Enter and Space.
- **Every dot is its own tab stop** (PC33, as the brief asks). A large pipeline therefore has many stops in the drawing; the
  list beside it is still the shorter way.
- **The focus after a line joined or removed** goes to the box the line goes into, so that L and Delete can follow at once.
- **The lines L lists are the ones a drawer lists** (`linesInto`), so a folded profile between a source and a Join is not
  a line of its own. Lines into the target items are drawn but not listed: the one-table rule makes them the targets' and
  not a removable line.

## Gaps, and what I could not check

- **A real pointer drag in Chromium** is not driven. The jsdom test dispatches the pointer events; the browser case is
  keyboard alone.
- **The line drawn while dragging** uses `getScreenCTM`, which jsdom lacks; it is drawn only in a browser and was not looked
  at by eye.
- **The browser specs' CI job** is still the owner's patch; I ran them by hand.
- **The Default tree** has none of this; its twin is owed for 0.7.5.

## Catch-up, 29 November 2026

Reviewed on 30 November 2026 as part of unit EDIT1 (`process/lanes/v062/away/EDIT1_UNIT_REPORT.md`), on branch `catchup/editor`.

- **Level with** origin/main `d0027a2a4` (`merge: slice GRAPH1b (GG2)`), with `catchup/studio3` (`5ef783e1b`) and `away/PV2` (`d338ffb41`)
  merged in; this part's tip ``0a8c110f2`` is an ancestor.
- **Tests run** (through `d246_ns.sh`, nice 19): root `npm run typecheck` 0 errors; `mypy packages services harness` clean; the page
  service's whole vitest suite 2,060 of 2,061 (CS38, load: green alone); all of `tests/glass_trees` 2,376 passed, 2 failed, the two
  fixed (MF25's citation) and then green; the unit's browser specs (keyboard and scripts-off: pipeline*, map-step, studio-dataset-map)
  43 of 43; IS4f's and IS4e's Conduit tests 26 of 27 (the one needs Postgres, not in the wrapper).
- **Fixed** (the unit's, none in this part's own code unless named): the page list's and route list's union duplicates, the test world's
  `tree` option, IS4a's fake recipe read shadowing Connect's, SN14's link, main's MapLibre manifest filter, the no-branches gate's
  `PIPELINE_FILES`, MF25's citation (`be33a06ca`, `6ea8ae679`, `ed2c2c4f7`, `5d650699e`).
