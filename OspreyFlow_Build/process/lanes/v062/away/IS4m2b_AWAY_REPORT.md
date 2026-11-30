# IS4m2b away report: a column bound by drag or by keyboard; the Map step's row closed (29 November 2026)

Branch `away/IS4m2b`, made from `away/IS4m2a` at `8f38ecc17`. The brief is `drafts/studio-editor:…/studio_editor/IS4m2b.md`.
- **It merges only after WS4b**, like IS4m2a; the window gate is red by design until then.
- **There was nothing to merge.** GG2g4 and I7a came in with IS4m2a.
- **Nothing of the owner's kind**: no Conduit change, right, key or secret.

## What was built

1. **Scenario MF, rows MF28 to MF37**, in place, red first (below). The scenario test holds them, spec/09's words and the
   row's route.
2. **What a column fits** (`server/mapStep.ts`'s `fieldsFitting`), a rule the brief leaves open, now written in spec/09:
   - the item's **free** fields (none bound) whose name is the column's, or the adapter the profile recognised it as (0.6 or
     more);
   - where none is named so, every free field, for the person to choose;
   - none when every field is bound.
3. **By keyboard (React's path, kept), each a form:**
   - *Choose ‹column›* on a column's row holds it ("delivered_at chosen: choose the field it binds, or let it go.");
   - each field it fits offers *Bind ‹column› here*; Enter binds through the Map step's own bind and its checks, with the
     adapter the profile recognised the column as;
   - *Let go* lets it go and says so.

   **The held column rides in the Map step's forms** (`mheld`). With scripts off it all works the same.
4. **By drag** (`modules/graph/map-template.page.ts`). With scripts on, the Columns table's rows become draggable. A row
   dropped on a drawn item, the nearest within reach of the drop, sends the Map step's own `drop:item:<ref>` with the column
   by the step's own form. The server then:
   - binds the one free field that fits;
   - holds the column where several fit, every fitting field offering *Bind here*, and binds nothing;
   - says "No field of org is free for depot_code: each is bound." where none is free, and changes nothing.

   **The module binds nothing of its own.**
5. **A bound column's row is outlined** (`map-step__column--bound`: an outline, no opacity, its text the page's own colour)
   and reads "Bound: …". A column forged that is not in the table is refused in words.
6. **The Map step's own address, `/studio/pipelines/map?case=…&pipeline=…&item=<ref>`** (or `&link=<n>`;
   `studioMapStepGovuk`). As the canvas's address, it reads nothing and sends the person on to the pipeline's Map step, or to
   the editor.
   - It is in the page list and `routes.yaml`, with no place of its own.
   - **`FUNCTIONS.yaml` `studio-map-step`** now gives that route, MF1 to MF37, and its `where`. It stays `planned`, because
     the Default tree's twin is owed.
7. **spec/09 §1.5**: a paragraph, "Binding by drag, and by keyboard".

## Red, then green

| What | Red | Green |
| --- | --- | --- |
| `vitest run test/govuk/map-template.test.ts` | Committed first (`8c1cc90ff`): the nine new cases failed (no Choose, no route); IS4m2a's eight passed | 17 of 17 |
| `playwright … keyboard/map-step.spec.ts scripts-off/map-step.spec.ts` (MF36, MF37) | both failed | 6 of 6 |
| Planted in the real code, each restored after (`/home/ospreyflow_build/.cache/is4m2b-plants.sh`) | A drop bound without its adapter: MF28, MF31 red. The first of several fields taken: MF29 red. A bound field taken as free: MF30 red. Bind here not offered: MF29, MF31, MF33 red. Let go saying nothing: MF32 red. A bound column faded (opacity): MF33 red. A forged column taken as the table's: MF34 red | all green |
| The Python tests that read rows and routes (`test_govuk_map_step_scenario`, `test_functions_yaml`, `test_tree_parity`, `test_route_pins`, `test_govuk_pipeline_canvas_scenario`) | — | 133 of 133 |

**One fault of my own: my plant script prefixed every path twice the first time**, so six of its seven plants changed
nothing and "passed". I fixed the path, and all seven are red.

**The checks** (`/home/ospreyflow_build/.cache/is4b-checks.sh`, with the two drawing gates, at `79dd420b5`):
- **Green:** `npm test --workspace apps/pages` (1820 of 1820), `npm run lint`, `npm run typecheck`, `no_react_check`,
  `ruff check .`, glass-shared (549 of 549), the GOV.UK browser folders (257 of 257).
- **The Python list: 936 passed, 1 failed:** the window gate, red by design until WS4b (as IS4m2a).

## Files touched

- **Changed:**
  - `server/mapStep.ts`, `server/pipelineEditor.ts`, `server/pipelines.ts` (the address), `server/pageList.ts`
  - `modules/graph/map-template.page.ts` (the drag)
  - `tree-govuk/studio/map-step.njk`, `tree-govuk/routes.yaml`
  - `packages/design/primitives.css`
  - `test/govuk/map-template.test.ts`, `mapStepWalk.ts`, both `map-step.spec.ts` files
  - `FUNCTIONS.yaml`, `spec/08`, `spec/09`, `tests/glass_trees/test_govuk_map_step_scenario.py`

## Shared lists added to

- `tree-govuk/routes.yaml`: `/studio/pipelines/map`.
- `server/pageList.ts`: `studioMapStepGovuk`.
- `FUNCTIONS.yaml` `studio-map-step`: its route, MF28 to MF37, its `where`.

## Built to (a), for the owner to confirm

- **Two fields fit: the person chooses** (the brief's question 1, (a)), with the column held.
- **The rule for what fits** (above), which is the brief's open point.
- **The drop is decided by the server**, not the module: the module sends the element and the column by the Map step's own
  form, and the bind's checks are the forms'.

## Gaps, and what I could not check

- **A real pointer drag in Chromium** is not driven; the drop is tested by posting what the module sends. The keyboard and
  scripts-off paths are driven in the browser.
- **The contrast of the bound row** is held by its rule (an outline, no opacity, the page's text colour). The 4.5:1 figure in
  both themes was not measured here.
- **I7a's table** lists no action of this part (as IS4m2a).
- **The Default tree** has none of this; its twin is owed for 0.7.5.

## Catch-up, 29 November 2026

Reviewed on 30 November 2026 as part of unit EDIT1 (`process/lanes/v062/away/EDIT1_UNIT_REPORT.md`), on branch `catchup/editor`.

- **Level with** origin/main `d0027a2a4` (`merge: slice GRAPH1b (GG2)`), with `catchup/studio3` (`5ef783e1b`) and `away/PV2` (`d338ffb41`)
  merged in; this part's tip ``55cb5befd`` is an ancestor.
- **Tests run** (through `d246_ns.sh`, nice 19): root `npm run typecheck` 0 errors; `mypy packages services harness` clean; the page
  service's whole vitest suite 2,060 of 2,061 (CS38, load: green alone); all of `tests/glass_trees` 2,376 passed, 2 failed, the two
  fixed (MF25's citation) and then green; the unit's browser specs (keyboard and scripts-off: pipeline*, map-step, studio-dataset-map)
  43 of 43; IS4f's and IS4e's Conduit tests 26 of 27 (the one needs Postgres, not in the wrapper). The Sigma window gate is green: WS4b is on main.
- **Fixed** (the unit's, none in this part's own code unless named): the page list's and route list's union duplicates, the test world's
  `tree` option, IS4a's fake recipe read shadowing Connect's, SN14's link, main's MapLibre manifest filter, the no-branches gate's
  `PIPELINE_FILES`, MF25's citation (`be33a06ca`, `6ea8ae679`, `ed2c2c4f7`, `5d650699e`).
