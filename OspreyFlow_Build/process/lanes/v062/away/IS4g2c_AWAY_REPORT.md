# IS4g2c away report: items dropped and links drawn on the canvas; the canvas's row closed (29 November 2026)

Branch `away/IS4g2c`, made from `away/IS4g2b` at `0a8c110f2`. The brief is `drafts/studio-editor:…/studio_editor/IS4g2c.md`.
There was nothing to merge. Nothing of the owner's kind: no right, key, secret or unapplied decision record is touched. Every
item and link goes through IS4c3's forms and their refusals.

## What was built

1. **Scenario PC, rows PC35 to PC44** (`spec/08`), in place, red first (below).
2. **An item dropped.** Dragging a type from the palette's *Domain model* group, or pressing it, was already IS4g2a's add. It
   sends the editor's Add form with `item:<type>`, and the page opens the new item's drawer. New in this part:
   - **the drawing says when an item's choice is not made**: "Choose its match" in the box, "Choose: use it, or create; use
     it only; create" in its title, and a class of its own (`pipeline-canvas__box--unchosen`);
   - **Save the pipeline is refused in words** while any item has no choice ("Choose what happens when a record matches org
     before saving: …"), and nothing is sent. The Conduit's `RecipeEntity.on_match` defaults to `create`, so a save sent
     with no choice would have had one made for the person.
3. **A link drawn** (`modules/pipeline-canvas.ts`). Each item has a link dot ("Link dot of org"). Press one item's link
   dot, then another's: by keyboard, by clicking each, or by dragging. Escape lets go. The server writes the link types
   the domain model allows from each item to each other (`linkTypesOf`, IS4c3's `chooseLink`) into the module's words.
   - **One type:** the link form is sent with it: the Add form's fields with `link_from`, `link_to`, `link_type` and
     `action=addlink`, as the link form's own *Add the link* sends them.
   - **Several:** the Add form is sent with the two items, and the link form opens with them set and the types to choose,
     none ticked. Nothing is taken for the person; React's Map step takes the first that fits.
   - **None:** React's sentence, "No ontology edge type connects these two entity types.", and nothing is sent.
4. **What was done is said in the editor's status region:**
   - "Added the link SUPPLIES from org to depot.";
   - for the first item of a pipeline that wrote nothing: "Added an Organisation. This pipeline now finishes in an item,
     so once it is saved it may be tested." The drawn warning goes at the same time.
5. **The canvas's own address, `/studio/pipelines/canvas?case=…&pipeline=…`** (`studioPipelineCanvasGovuk` in
   `server/pipelines.ts`). IS4a has no separate path for one pipeline: it is `/studio/pipelines` with query fields, which
   `studio-pipelines-place` owns, and two rows may not share a route (`tree_parity.py`). This page reads nothing. It sends
   the person on (303) to the pipeline's editor, where every check is the editor's own. A case or pipeline that is not one
   plain name goes to the Pipelines page.
   - It is in `routes.yaml` and the page list, with no Studio place of its own (a place is one page in a tree).
   - **`FUNCTIONS.yaml` `studio-pipeline-canvas`** now gives that route, PC1 to PC44, and its `where`. It stays `planned`,
     because the Default tree's twin is owed.
6. **The fixture** (`test/support/pipelineEditorConduit.ts`, the editor's own fake) gains two link types from a Delivery
   to a Depot (`DELIVERED_TO`, `COLLECTED_FROM`), so that "two types fit" has a case.
7. **spec/09 §1.5**: items 1, 6 and 7 marked as built, and a paragraph, "Items and links on the canvas". **The scenario
   test** now holds the row's route: unique, in the route list, and not empty. Three more planted faults.

## Red, then green

| What | Red | Green |
| --- | --- | --- |
| `vitest run test/govuk/pipeline-canvas-edit.test.ts` | Committed first (`d755f2837`): PC35 to PC40 and PC42 failed. **PC41 passed already**: the form already refuses a type the domain model does not offer (the brief's fault is "—" for it, an access case held, not a fault fixed) | 27 of 27 |
| `playwright … keyboard/pipeline-canvas.spec.ts scripts-off/pipeline-canvas.spec.ts` | PC43 and PC44 failed | 8 of 8 |
| Planted in the real code, each restored after (`/home/ospreyflow_build/.cache/is4g2c-plants.sh`) | A new item given "use it, or create": PC35, PC36 red. The save's check taken out: PC36 red. The first of two types taken: PC38 red. A link sent where none fits: PC39 red. The finish's words not said: PC40 red. The canvas's address taken from the query unchecked: PC42 red. Its route given as `/studio/pipelines`: the scenario test and four `test_tree_parity.py` cases red | all green |
| The Python tests that read rows and routes (`test_govuk_pipeline_canvas_scenario`, `test_functions_yaml`, `test_tree_parity`, `test_route_pins`, `test_pipelines_page_scenarios`, `test_govuk_pipeline_editing_scenario`, `test_pages_foundation`) | — | 193 of 193 |

**The checks** (`/home/ospreyflow_build/.cache/is4b-checks.sh`, at `765d809ce`):
- **Green:** `npm run lint`, `npm run typecheck`, `no_react_check`, `ruff check .`. The Python list: 874 passed.
  glass-shared: 494 of 494. The GOV.UK browser folders: 174 of 174.
- **`npm test --workspace apps/pages`:** 1674 of 1676. The two failures are CS61 and BD26, the timeouts under load seen
  in earlier runs. Each passes alone.

## Files touched

- **Changed:**
  - `apps/pages/modules/pipeline-canvas.ts`
  - `server/pipelines.ts` (the canvas's address), `server/pageList.ts`, `server/pipelineEditor.ts` (the save's check,
    `linkTypesOf`, the said words), `server/pipelineTargets.ts` (words), `server/views/pipelineCanvasWords.ts`
  - `tree-govuk/routes.yaml`, `FUNCTIONS.yaml`
  - `test/govuk/pipeline-canvas-edit.test.ts`, `pipelineCanvasWalk.ts`, both `pipeline-canvas.spec.ts` files,
    `test/support/pipelineEditorConduit.ts`
  - `spec/08`, `spec/09`, `tests/glass_trees/test_govuk_pipeline_canvas_scenario.py`

## Shared lists added to

- `tree-govuk/routes.yaml`: `/studio/pipelines/canvas`, at the end.
- `server/pageList.ts`: `studioPipelineCanvasGovuk`.
- `FUNCTIONS.yaml` `studio-pipeline-canvas`: its route, PC35 to PC44, its `where`.

## Built to (a), for the owner to confirm

- **Two link types fit: the person chooses** (the brief's question 1, (a)).
- **The canvas's route is a new path, `/studio/pipelines/canvas`** (question 2, (a)), because IS4a's one-pipeline view has
  no path of its own. The page only sends the person on to the editor; it is not a second editor.
- **The save is refused by the page while an item has no choice.** This is new for the forms too: IS4c3's form path used to
  send such a save, and the Conduit would have stored `create`. IS4c3's own cases all still pass, because none saved an
  item with no choice.
- **One type fitting is sent without a second press.** The person named both items, and with one type nothing is chosen
  for them. With scripts off, IS4c3's link form still asks for the type even when there is one, as before.

## Gaps, and what I could not check

- **A real pointer drag in Chromium** is not driven (as in IS4g2a and IS4g2b).
- **`test_functions_yaml.py`'s `KNOWN_WITHOUT_SCENARIO`** still lists `studio-pipeline-canvas`, which now has scenarios. It
  is that test's own list of rows waiting for one. Leaving the id in is harmless, but it is stale; I did not edit that
  list.
- **The browser specs' CI job** is still the owner's patch; I ran them by hand.
- **The Default tree** has none of this; its twin is owed for 0.7.5.

## Catch-up, 29 November 2026

Reviewed on 30 November 2026 as part of unit EDIT1 (`process/lanes/v062/away/EDIT1_UNIT_REPORT.md`), on branch `catchup/editor`.

- **Level with** origin/main `d0027a2a4` (`merge: slice GRAPH1b (GG2)`), with `catchup/studio3` (`5ef783e1b`) and `away/PV2` (`d338ffb41`)
  merged in; this part's tip ``5897c46e9`` is an ancestor.
- **Tests run** (through `d246_ns.sh`, nice 19): root `npm run typecheck` 0 errors; `mypy packages services harness` clean; the page
  service's whole vitest suite 2,060 of 2,061 (CS38, load: green alone); all of `tests/glass_trees` 2,376 passed, 2 failed, the two
  fixed (MF25's citation) and then green; the unit's browser specs (keyboard and scripts-off: pipeline*, map-step, studio-dataset-map)
  43 of 43; IS4f's and IS4e's Conduit tests 26 of 27 (the one needs Postgres, not in the wrapper).
- **Fixed** (the unit's, none in this part's own code unless named): the page list's and route list's union duplicates, the test world's
  `tree` option, IS4a's fake recipe read shadowing Connect's, SN14's link, main's MapLibre manifest filter, the no-branches gate's
  `PIPELINE_FILES`, MF25's citation (`be33a06ca`, `6ea8ae679`, `ed2c2c4f7`, `5d650699e`).
