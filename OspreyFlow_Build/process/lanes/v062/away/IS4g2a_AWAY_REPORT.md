# IS4g2a away report: the palette, and boxes added, chosen and removed on the canvas (29 November 2026)

Branch `away/IS4g2a`, made from `away/IS4g1` at `62c791c90`. The brief is `drafts/studio-editor:…/studio_editor/IS4g2a.md`.
There was nothing to merge. Nothing of the owner's kind: no right, key, secret or unapplied decision record is touched. The
module widens nothing: it sends no request of its own, and every change goes through IS4c's forms and their refusals.

## What was built

1. **Scenario PC, rows PC14 to PC24** (`spec/08`), in place, with the editing test and the two browser cases red on IS4g1's
   tip (below). Their numbers are the brief's: IS4g1 ended at PC13.
2. **In the editor, the canvas draws the working copy** (`views/pipelineCanvasWords.ts`, `canvasOf` with `edit`):
   - each box names the editor's own buttons that open it and remove it (`data-open`, `data-remove`);
   - `data-remove` is set where the drawer offers Remove: a source or a step, an expert step to a holder of
     `write_sql_transforms` alone, an item, a link;
   - each box's link goes to its entry in the editor's list (`#edit-<slug>`; the list's entries gain those ids). A link to
     the read-only drawer would leave the working copy behind;
   - the figure carries the module's words (`data-words`, from `CANVAS_EDIT_WORDS`) and, after an add, the box to focus
     (`data-focus`).
3. **`apps/pages/modules/pipeline-canvas.ts`**, loaded in the editor alone (`tree-govuk/studio/pipeline-canvas-module.njk`):
   - **the palette**, drawn beside the canvas from the editor's own *Add to the pipeline* select: its groups and items in
     its order (so no Sources without `add_ingest_files`), each a `<button type="button" draggable="true">`;
   - **a drag** onto a box adds the item reading that box; a Join or a Union also reads the chosen box. Dropped on empty
     canvas, it reads the chosen box, or nothing;
   - **Enter on an item** adds it reading the chosen box. Each item's description says what it will do: "Adds a Filter
     reading Orders with suppliers", or "… reading nothing yet: choose a box on the canvas first";
   - **the choice**: one box is a tab stop (roving `tabindex`), the arrow keys and Home and End move it in the list's
     order, Enter (or a click) opens the drawer by the list's own button, and Delete removes the box by the editor's own
     Remove. A box with no Remove is said so in a status region of the module's own.
   - **It sends no request of its own.** Each gesture sets the form's fields and calls `requestSubmit` with the form's own
     button. A value the form does not offer is never sent.
4. **The server says what an add or a remove did** (`EDIT_WORDS.added`, `addedAlone`, `removed`), in the editor's existing
   status region, for the forms and the gestures alike: "Added a Filter reading Orders with suppliers.", "Removed Filter."
5. **Only an add moves the focus** (`focusAfter`): the step just added, or the source, or the item. Opening a drawer or
   applying settings keeps the person's place.
6. **`primitives.css`**: the palette's layout and a focused box's outline, tokens only.
7. **spec/09 §1.5**: items 1 and 2 marked "as built (IS4g2a)", and a paragraph, "Editing on the canvas".
8. **`FUNCTIONS.yaml` `studio-pipeline-canvas`**: PC1 to PC24, and the module named. It still has no route and stays
   `planned` until IS4g2c.
9. **The scenario test** (`test_govuk_pipeline_canvas_scenario.py`) now:
   - holds PC14 to PC24 to their tests;
   - checks spec/09's new words;
   - holds the module to the forms: no `fetch`, `XMLHttpRequest`, `sendBeacon`, `WebSocket` or `EventSource`, no
     `.submit()`, no `innerHTML`, no sentence of its own, and a `requestSubmit`.

   Five more planted faults in memory, each caught.

## Red, then green

| What | Red | Green |
| --- | --- | --- |
| `vitest run test/govuk/pipeline-canvas-edit.test.ts` | Committed first (`5f63ab814`), with the module empty: 10 of 10 failed, each for its own reason (no palette item, no form submitted, no module script, no `data-words`) | 11 of 11 (PC14b added with a fix, below) |
| `playwright … keyboard/pipeline-canvas.spec.ts scripts-off/pipeline-canvas.spec.ts` | PC22 and PC23 failed; PC11 and PC12 passed | 4 of 4 |
| Planted in the real code, each restored after (`/home/ospreyflow_build/.cache/is4g2a-plants.sh`, `…plants2.sh`) | A `fetch` of the module's own: PC14, PC15 red. Enter on an item reading another box: PC15 red. A drop on empty canvas reading the first box the form offers: PC16 red. Delete taking the box off the drawing with no form: PC17 red. Sources offered without the right, at the form the palette reads: PC18 red. The module loaded on every pipeline page: PC19 red. An item only in the palette: PC21 red. An inline handler on the figure: PC24 red. The focus moved after every action: PC14b red. The end box's link to its own key: PC17b red | all green |
| `pytest … test_govuk_pipeline_canvas_scenario.py` | 15 planted faults in memory, each caught | all pass |

**One planted fault proved nothing the first time.** The first "guessed box" plant guessed the second-last box, the end box,
which no step may read. The field stayed empty, and the case passed for a reason other than the one it claims (rule 15). I
replanted it as the realistic guess (the first box the form offers), and PC16 is red.

**The checks** (`/home/ospreyflow_build/.cache/is4b-checks.sh`, run at `43de13262`, then the failures re-run after the fix):
- **`npm run lint`, `npm run typecheck`, `no_react_check`, `ruff check .`:** green. glass-shared: 494 of 494. The GOV.UK
  browser folders: 170 of 170.
- **`npm test --workspace apps/pages`:** 1658 of 1659. The one failure is CS61, the timeout under load seen since IS4b.
- **The Python list: 867 passed, 3 failed, all mine. Each is fixed and re-run green (84 of 84 across those files):**
  - `test_pages_foundation`'s word rule read `"#add-what"` in the module as the colour `#add`. The module now reads the
    select by id.
  - IS4a's `test_pipelines_page_scenarios` refuses a `<script` in `tree-govuk/pipelines.njk`. The module's script tag is
    now in `studio/pipeline-canvas-module.njk`, drawn only with the editor. See "Built to (a)".
- **After the fix**, the pipeline browser specs: 21 of 22. The failure was IS4a's PPK2 (a URL wait). It passes alone,
  twice; it is the intermittent case seen once before in this chain.
- **`design_check`, `colour_drift_check`, `ui_words_check`, run by hand:** green.

## Files touched

- **New:**
  - `apps/pages/modules/pipeline-canvas.ts`
  - `apps/pages/tree-govuk/studio/pipeline-canvas-module.njk`
  - `apps/pages/test/govuk/pipeline-canvas-edit.test.ts`
- **Changed:**
  - `apps/pages/server/views/pipelineCanvasWords.ts`, `server/pipelineEditor.ts`, `server/pipelineEditing.ts` (the said
    words), `server/pipelines.ts`
  - `tree-govuk/pipelines.njk`, `tree-govuk/studio/pipeline-canvas.njk`, `tree-govuk/studio/pipeline-editor.njk`
  - `test/govuk/pipelineCanvasWalk.ts`, both `pipeline-canvas.spec.ts` files
  - `test/support/studioWorld.ts`: an `assets` option, so a test reads which module a page loads
  - `packages/design/primitives.css`
  - `FUNCTIONS.yaml`, `spec/08`, `spec/09`, `tests/glass_trees/test_govuk_pipeline_canvas_scenario.py`

## Shared lists added to

`FUNCTIONS.yaml` `studio-pipeline-canvas`: PC14 to PC24 and the module in its `where`. The brief's "build's page-word list,
append-only" is not a file I could find. The module's words are in `server/views/pipelineCanvasWords.ts`, which
`ui_words_check` already scans with every file under `server/views`.

## Built to (a), for the owner to confirm

- **The module is loaded in the editor (`&view=edit`) alone**, not on the read-only page for a person who may save: the
  working copy, which a gesture changes, lives in the editor.
- **In the editor the drawing has one tab stop** (the chosen box, moved by the arrow keys). This is how the brief's "arrows to
  choose" can work from the keyboard. On the read-only page (PC11) it still adds none.
- **Delete with the drawer closed** sends the list entry's own form, with Remove's name and value as its submitter. Those are
  the working copy's fields and `action=remove:<id>`, the same as the drawer's Remove sends, without the drawer's settings
  fields, which Remove ignores. With the drawer open, the drawer's own Remove is pressed.
- **A Join or a Union added by keyboard** reads the chosen box only. The form's own refusal asks for a second box; a drop
  onto a box with another chosen reads both. Joining by dots is IS4g2b's.
- **PC16's outcome is the form's own refusal of an empty Reads** ("Reads: that is not one the Studio offers…"), not the
  gate's words. The form refuses a step that reads nothing before the gate is asked.
- **The focus after a POST is `data-focus`, written by the server**, not an `&focus=` address: the editor's POSTs answer
  with the page itself, not a redirect.
- **The module's script tag lives in an include of the editor's**, so `pipelines.njk` stays free of `<script`, as IS4a's
  scenario test asks. That rule was written when the page was read-only; the read-only page still loads no script.
- **jsdom is the workspace's, not declared by `apps/pages`.** The test reads it by name. Adding it to `apps/pages`'
  `devDependencies` would change the lock file, which I left alone.

## Gaps, and what I could not check

- **A real pointer drag is not run in a browser.** The jsdom test dispatches `dragstart`, `dragover` and `drop`, and the
  browser case is keyboard only (rule 13's walk uses no pointer). A drag by mouse in Chromium was not driven.
- **The browser specs' CI job** is still the owner's patch; I ran them by hand.
- **The status region on a page that is drawn again** is read by Playwright's role query. Whether a screen reader announces
  a status region that is present at load was not checked with one.
- **Items and links dropped as targets, and links drawn,** are IS4g2c's; the palette's Domain model group adds an item or a
  link through the form today, with its refusals.
- **The Default tree** has none of this. Its twin is owed for 0.7.5.

## Catch-up, 29 November 2026

Reviewed on 30 November 2026 as part of unit EDIT1 (`process/lanes/v062/away/EDIT1_UNIT_REPORT.md`), on branch `catchup/editor`.

- **Level with** origin/main `d0027a2a4` (`merge: slice GRAPH1b (GG2)`), with `catchup/studio3` (`5ef783e1b`) and `away/PV2` (`d338ffb41`)
  merged in; this part's tip ``b53105895`` is an ancestor.
- **Tests run** (through `d246_ns.sh`, nice 19): root `npm run typecheck` 0 errors; `mypy packages services harness` clean; the page
  service's whole vitest suite 2,060 of 2,061 (CS38, load: green alone); all of `tests/glass_trees` 2,376 passed, 2 failed, the two
  fixed (MF25's citation) and then green; the unit's browser specs (keyboard and scripts-off: pipeline*, map-step, studio-dataset-map)
  43 of 43; IS4f's and IS4e's Conduit tests 26 of 27 (the one needs Postgres, not in the wrapper).
- **Fixed** (the unit's, none in this part's own code unless named): the page list's and route list's union duplicates, the test world's
  `tree` option, IS4a's fake recipe read shadowing Connect's, SN14's link, main's MapLibre manifest filter, the no-branches gate's
  `PIPELINE_FILES`, MF25's citation (`be33a06ca`, `6ea8ae679`, `ed2c2c4f7`, `5d650699e`).
