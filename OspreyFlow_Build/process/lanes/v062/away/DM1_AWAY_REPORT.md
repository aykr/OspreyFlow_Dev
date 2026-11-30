# DM1 away report: the dataset map drawn on the GOV.UK tree (29 November 2026)

Branch `away/DM1`, made from `away/IS4m1b` at `6d875dc90`. The brief is `drafts/studio-editor:…/studio_editor/DM1.md`.
- **Its "After" is GS2 and IS4g1. Both are already in this chain:** GS2 came in with the base this run started from, and IS4g1
  is this chain's. So there was nothing to merge.
- **The owner's answers this part builds to:**
  - O1 (a): the map is drawn in 0.7.0, reversing the 20 November ruling;
  - O12 (a): no line between pipelines;
  - O13 (a): the files as the reader's own pipelines name them, and the registered names only for a holder of
    `add_ingest_files`.

  Nothing is widened: no new read, right, key or secret.

## What was built

1. **Scenario DM, rows DM25 to DM38** (`spec/08`), in place after GS2's, each on the GOV.UK tree and naming its one test, red
   first (below). **GS2's scenario test** (`test_dataset_map_scenario.py`) holds every DM row to both trees and both tests. It
   now holds the drawn rows to the GOV.UK tree and their own test, and spec/09 §1.2 to the drawing's words.
2. **The drawing's view model** (`server/views/datasetMapDrawing.ts`, pure: `mapDrawingOf`, `mapTableOf`), three columns:
   - **the sources:** each file a pipeline reads, one box a file. A source with no file recorded is that pipeline's own box,
     "File not recorded", so two are never drawn as one;
   - **the pipelines:** each with its status in the Studio's words;
   - **the domain model:** each item type a row template writes, under its class, then each link type, one box a type.

   A line runs from each source to each pipeline that reads it, and from each pipeline to each type it writes, each said once
   in the figure's words. **No line joins two pipelines**, order stored or not. Past 60 boxes nothing is drawn, the page says
   so, and the table shows every pipeline.
3. **The page** (`server/datasetMap.ts`, `tree-govuk/studio/dataset-map-drawing.njk`): on the GOV.UK tree, once the table is
   drawn, a section of its own after GS2's.
   - It holds the figure (plain SVG, each box an `<a>` to `&chosen=<kind>:<id>#detail`, a tab stop, column by column, its
     drawn words hidden from assistive technology behind its `<title>`).
   - It holds the table "What each pipeline reads and writes", one row a pipeline, its name the row's header.
   - Tokens only, by class (`primitives.css`). No script, style or handler.
4. **Who sees the registered names (O13 (a)).** The Studio frame's readiness strip already reads the dataset's sources on every
   Studio page. **The map makes no read of its own**: the frame keeps that answer's names (`frame.sourceNames`), and the drawing
   uses them only for a reader who holds `add_ingest_files`. A refused read names nothing and says nothing.
5. **Nothing hidden is drawn or counted.** The pipelines are the registry's for the person and the dataset. A pipeline of
   another of the case's datasets is not drawn, and every source and type comes from a pipeline that is.
6. **spec/09 §1.2**: a paragraph, "The drawing", with the owner's word of 29 November and the ruling it reverses.
   **RULINGS.md**: a dated entry recording the reversal, as INDEX.md O1 asks. **`FUNCTIONS.yaml` `studio-dataset-map`**
   names DM25 to DM38 and the drawing's files.
7. **`app.locals.tree`** (`server/app.ts`), so a page whose reads differ by tree can tell which it serves. The Default tree's
   map makes none of the drawing's work.

## Red, then green

| What | Red | Green |
| --- | --- | --- |
| `vitest run test/govuk/dataset-map-drawn.test.ts` | Committed first (`1bb9660cb`): 8 of 13 failed. The 5 that passed all assert that something is *not* drawn, which holds while nothing is; the planted faults below hold them | 14 of 14 (DM25b added) |
| `playwright … keyboard/studio-dataset-map.spec.ts` (DM37) | failed | passes |
| `pytest … test_dataset_map_scenario.py` | red on spec/09's words and the FUNCTIONS row | 36 of 36 |
| Planted in the real code, each restored after (`/home/ospreyflow_build/.cache/dm1-plants.sh`) | A type's line drawn back to its pipeline: DM25, DM26, DM28 red. A type drawn twice: DM26 red. The dataset filter removed: DM27 red (the case added for it, below). The table missing the links: DM28 red. A line between two pipelines: DM25, DM28, DM29 red. The source boxes dropped when the names are not readable: DM25, DM25b, DM30 red. A sources read of the map's own: DM30, DM31 red. The cap removed: DM33 red. A colour in the markup: DM36 red. "recipe" in the words: DM28, DM38 red | all green |

**What I found and changed on the way:**
- **GS2's own tests read the map's section**, its first table and its links. Placed above GS2's table, the drawing broke 14
  of them. It now stands in a section of its own after GS2's.
- **GS2's GOV.UK test asserted the page draws no line and no SVG.** That is the 20 November ruling the owner reversed. Its
  `strip` helper now reads the page without the drawn section, so every GS2 check still holds of GS2's own section (the
  table and the order). The drawn section has its own test, where DM29 holds "no line between pipelines".
- **GS2's GD1 and GDO1 walk the page's exact tab order.** They now list the drawing's four stops after the order form.
- **"Source: n0".** A source with no file recorded was named by its node's id, and two such would have merged into one box.
  It is now its pipeline's own box (DM25b).
- **DM27's fixture could not fail through the page.** "Hidden returns" is kept from the reader by the Conduit, so nothing the
  page did could draw it. I added the case that can fail through the page: a pipeline of another of the case's datasets,
  which the registry does give the page. The dataset filter's plant is now red.
- **DM30 as written ("no sources read is made") was not true of the page**, because the frame reads the sources for its
  readiness strip. The row and test now say what holds: the map makes no read of its own, and draws nothing from a refused
  one.

**The checks** (`/home/ospreyflow_build/.cache/is4b-checks.sh`, with `test_dataset_map_scenario.py`, at `1cc1c9124`): every step
green.
- `npm test --workspace apps/pages`: 1706 of 1706.
- `npm run lint`, `npm run typecheck`, `no_react_check`, `ruff check .`: green.
- The Python list: 925 passed.
- glass-shared: 501 of 501.
- The GOV.UK browser folders: 177 of 177.
- `design_check` and `colour_drift_check`, run by hand: green.

## Files touched

- **New:**
  - `apps/pages/server/views/datasetMapDrawing.ts`
  - `apps/pages/tree-govuk/studio/dataset-map-drawing.njk`
  - `apps/pages/test/govuk/dataset-map-drawn.test.ts`
- **Changed:**
  - `server/datasetMap.ts`, `server/studio.ts` (`sourceNames`), `server/app.ts` (`tree`)
  - `tree-govuk/studio/dataset-map.njk`
  - `packages/design/primitives.css`
  - `test/govuk/dataset-map.test.ts` (`strip`), `studioDatasetMapWalk.ts` (`MAP_TAB_ORDER`, `drawnBoxesWalk`),
    `keyboard/studio-dataset-map.spec.ts` (DM37)
  - `FUNCTIONS.yaml`, `spec/08`, `spec/09`, `process/lanes/v062/RULINGS.md`,
    `tests/glass_trees/test_dataset_map_scenario.py`

## Shared lists added to

`FUNCTIONS.yaml` `studio-dataset-map`: DM25 to DM38, and its `where`. `RULINGS.md`: the dated reversal.

## Built to (a), for the owner to confirm

- **The drawing stands after GS2's table and order form**, not above them as the brief says. GS2's section and its tests are
  left as they were.
- **The boxes are named by their files, the pipelines by their names, the types by their stored names**
  (`SUPPLIED_BY`, not "supplied by").
- **The registered sources' names come from the Studio frame's own read**, which every Studio page makes already. The map
  adds no read.
- **The part's name** clashes with Scenario DM's row DM1, as the brief warns; the conductor may rename it.

## Gaps, and what I could not check

- **The drawing was not looked at by eye** at more than the default window; very wide maps scroll in their own box.
- **DM32 and DM34 are held by structure**: the drawing is made only when the table is, so a refusal and an empty dataset
  never reach it. No plant could make the page draw them without changing that structure.
- **The browser specs' CI job** is still the owner's patch; I ran them by hand.
- **The Default tree** has no drawing; its twin is owed for 0.7.5.

## Catch-up, 29 November 2026

Reviewed on 30 November 2026 as part of unit EDIT1 (`process/lanes/v062/away/EDIT1_UNIT_REPORT.md`), on branch `catchup/editor`.

- **Level with** origin/main `d0027a2a4` (`merge: slice GRAPH1b (GG2)`), with `catchup/studio3` (`5ef783e1b`) and `away/PV2` (`d338ffb41`)
  merged in; this part's tip ``fe1fee80c`` is an ancestor.
- **Tests run** (through `d246_ns.sh`, nice 19): root `npm run typecheck` 0 errors; `mypy packages services harness` clean; the page
  service's whole vitest suite 2,060 of 2,061 (CS38, load: green alone); all of `tests/glass_trees` 2,376 passed, 2 failed, the two
  fixed (MF25's citation) and then green; the unit's browser specs (keyboard and scripts-off: pipeline*, map-step, studio-dataset-map)
  43 of 43; IS4f's and IS4e's Conduit tests 26 of 27 (the one needs Postgres, not in the wrapper).
- **Fixed** (the unit's, none in this part's own code unless named): the page list's and route list's union duplicates, the test world's
  `tree` option, IS4a's fake recipe read shadowing Connect's, SN14's link, main's MapLibre manifest filter, the no-branches gate's
  `PIPELINE_FILES`, MF25's citation (`be33a06ca`, `6ea8ae679`, `ed2c2c4f7`, `5d650699e`).
