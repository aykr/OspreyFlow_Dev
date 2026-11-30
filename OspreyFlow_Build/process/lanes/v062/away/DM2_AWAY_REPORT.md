# DM2 away report: the dataset map's detail panel, and a pipeline's actions from the map (29 November 2026)

Branch `away/DM2`, made from `away/DM1` at `fe1fee80c`. The brief is `drafts/studio-editor:…/studio_editor/DM2.md`.
- **Its "After" is DM1 and IS4e, both in this chain.** There was nothing to merge.
- **Load now is one pipeline's *Deploy and run now*, as you answered in O1.** A whole dataset's load is X3, and is not here.
- **Nothing of the owner's kind**: no Conduit change, right, key or secret.

## What was built

1. **Scenario DM, rows DM39 to DM49**, in place after DM1's, each on the GOV.UK tree naming its one test, red first (below).
   GS2's scenario test now knows the panel's test and the GOV.UK scripts-off walk, and holds spec/09 §1.2 to the panel's
   words.
2. **The panel** (`server/views/datasetMapPanel.ts`, pure, and `tree-govuk/studio/dataset-map-drawing.njk`). A box chosen
   (`&chosen=<kind>:<id>`) opens an `<aside>` beside the drawing, named by the box, a GOV.UK summary card. It is built from
   what the map read and **reads nothing of its own** (DM39 counts the calls):
   - **a pipeline:** status, version, stages, reads, writes, runs after (only with a stored order), and last run, from the
     frame's own runs read: "Not run yet", "Not deployed, so not run", or the last run's outcome and time. *Open in the
     editor* is drawn where the editor is a page of the tree;
   - **a source:** the pipelines that read it. *Open the source* is drawn for a holder of `add_ingest_files` where the
     sources page is;
   - **a type or a link:** its class or kind, the pipelines that write it, and *Open the domain model*.

   *Close* goes back to the map at the box (each box now has an id, `box-<slug>`). A box the map does not draw, whether it
   holds none or holds one hidden, is the same notice, "That is not on this dataset's map.", and no panel.
3. **A pipeline's actions, from the map.**
   - *Test*, *Deploy as v{n}* and *Deploy and run now*, each a POST form of the map (`_csrf`, case, dataset, chosen,
     action).
   - Each is offered by its right alone (IS4e's `actionsView`), and none for a pipeline that writes nothing (the finish
     rule's words).
   - The handler calls **IS4e's own `runAction`**, the Test and Deploy pages' functions, never a copy. The outcome is drawn
     in the panel by one include, `studio/action-outcome.njk`, which IS4e's pipeline page now uses too, so the outcome is
     drawn once, for both.
   - "Uses the saved pipeline: unsaved changes in the editor are not tested or deployed."
   - A post the Conduit refuses is sent and its refusal said: no right, a viewer, a composite case, a pipeline not the
     person's. A refused deploy in *Deploy and run now* sends no run.
4. **A fault in IS4e's `runAction`, fixed there.** A Deploy's draft read that was *refused* (403, 404) was said as a
   failure: "could not be read just now … Try again", with a 502. It is now a refusal, "This pipeline is not one you may
   deploy, so nothing was deployed.", with the read's own status. IS4e's own tests still pass, 8 of 8.
5. **spec/09 §1.2**: a paragraph, "The detail panel". **`FUNCTIONS.yaml` `studio-dataset-map`**: DM39 to DM49, and its
   `where`.
6. **The fixture** of DM1's test moved to `test/support/datasetMapFixture.ts`, which both tests import. The panel's world
   uses the editor's fake, which answers Test, Deploy and Run in the real routes' order.

## Red, then green

| What | Red | Green |
| --- | --- | --- |
| `vitest run test/govuk/dataset-map-panel.test.ts` | Committed first (`723096cd6`): 8 of 9 failed. **DM47 passed already**: the anti-forgery check refuses any POST without its token, before any page's code (the brief's fault for it is "—") | 9 of 9 |
| `playwright … keyboard/studio-dataset-map.spec.ts scripts-off/studio-dataset-map.spec.ts` (DM48, DM49) | both failed | 9 of 9 |
| Planted in the real code, each restored after (`/home/ospreyflow_build/.cache/dm2-plants.sh`) | A second registry read when a box is chosen: DM39 red. A count added to a type's panel: DM40 red (after tightening it to the panel's exact facts). Test as a copy of the call: DM42, DM46 red. A run sent after the deploy: DM43, DM46 red. Actions offered for a pipeline that writes nothing: DM44 red. Actions offered without their right: DM46 red. A forged post refused by the page before the Conduit is asked: DM46 red | all green |

**What I found and changed on the way:**
- **DM46's forged deploy**: IS4e's Deploy reads the draft before it publishes, for its schedule. A forged post therefore
  reaches the Conduit as that read, which refuses it, and nothing is published. The case first expected a publish call, and
  now checks the read.
- **DM40 first checked a subset of the facts**, so a count added to the panel passed. It now checks them exactly.
- **My spec/09 paragraph repeated "only when an order is stored"** across a line break, and that hid GS2's own planted fault
  for the phrase. GS2's planted case only replaces the phrase where it sits on one line, so the wrapped copy survived the
  plant and the check still found the phrase. I reworded mine, and GS2's case is red again under its plant.

**The checks** (`/home/ospreyflow_build/.cache/is4b-checks.sh`, at `542155ba8`): every step green.
- `npm test --workspace apps/pages`: 1715 of 1715.
- `npm run lint`, `npm run typecheck`, `no_react_check`, `ruff check .`: green.
- The Python list: 925 passed.
- glass-shared: 501 of 501.
- The GOV.UK browser folders: 179 of 179.

## Files touched

- **New:**
  - `apps/pages/server/views/datasetMapPanel.ts`
  - `apps/pages/tree-govuk/studio/action-outcome.njk`
  - `apps/pages/test/govuk/dataset-map-panel.test.ts`
  - `apps/pages/test/support/datasetMapFixture.ts`
- **Changed:**
  - `server/datasetMap.ts` (the panel, the actions' POST), `server/views/datasetMapDrawing.ts` (`slug`),
    `server/pipelineActions.ts` (the refused read)
  - `tree-govuk/studio/dataset-map-drawing.njk`, `tree-govuk/pipelines.njk` (the shared include)
  - `test/govuk/dataset-map-drawn.test.ts`, `studioDatasetMapWalk.ts` (`PANEL_PERSON`, `panelWalk`), both
    `studio-dataset-map.spec.ts` files
  - `FUNCTIONS.yaml`, `spec/08`, `spec/09`, `tests/glass_trees/test_dataset_map_scenario.py`

## Shared lists added to

`FUNCTIONS.yaml` `studio-dataset-map`: DM39 to DM49, and its `where`.

## Built to (a), for the owner to confirm

- **Load now on the map is one pipeline's Deploy and run now** (the brief's question 1, (a), and your O1).
- **The panel is an `<aside>` by query** (question 2, (a)). It stands in the drawn map's section, after the figure.
- **A forged post is sent, never refused by the page**, as IS4e does, so the Conduit's refusal is the only rule.

## Gaps, and what I could not check

- **DM41's *Open the source* cannot be drawn on this tree.** The sources page (IS5b2) is not in this chain, so the link is
  never drawn, with the right or without it. The case holds the half that matters now (no link without the right); the
  other half waits for that page.
- **DM42's "a spy at the function"** is not an ESM spy. The case asserts that the Test page's own call was made once and that
  its own words, "Test's report", are drawn. A copy of the call (a plant) is red.
- **The browser specs' CI job** is still the owner's patch; I ran them by hand.
- **The Default tree** has no panel; its twin is owed for 0.7.5.

## Catch-up, 29 November 2026

Reviewed on 30 November 2026 as part of unit EDIT1 (`process/lanes/v062/away/EDIT1_UNIT_REPORT.md`), on branch `catchup/editor`.

- **Level with** origin/main `d0027a2a4` (`merge: slice GRAPH1b (GG2)`), with `catchup/studio3` (`5ef783e1b`) and `away/PV2` (`d338ffb41`)
  merged in; this part's tip ``55314d428`` is an ancestor.
- **Tests run** (through `d246_ns.sh`, nice 19): root `npm run typecheck` 0 errors; `mypy packages services harness` clean; the page
  service's whole vitest suite 2,060 of 2,061 (CS38, load: green alone); all of `tests/glass_trees` 2,376 passed, 2 failed, the two
  fixed (MF25's citation) and then green; the unit's browser specs (keyboard and scripts-off: pipeline*, map-step, studio-dataset-map)
  43 of 43; IS4f's and IS4e's Conduit tests 26 of 27 (the one needs Postgres, not in the wrapper).
- **Fixed** (the unit's, none in this part's own code unless named): the page list's and route list's union duplicates, the test world's
  `tree` option, IS4a's fake recipe read shadowing Connect's, SN14's link, main's MapLibre manifest filter, the no-branches gate's
  `PIPELINE_FILES`, MF25's citation (`be33a06ca`, `6ea8ae679`, `ed2c2c4f7`, `5d650699e`).
