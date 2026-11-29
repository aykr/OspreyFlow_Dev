# IS6b3 — Load this dataset, on the GOV.UK tree: away report (29 November 2026)

Branch `away/IS6b3`, made from `away/IS6b2` at `5ae567cb3`. **Its first commit, `d03205f61`, merges `away/GS2`** (the owner's
exception for work built on the server and not on main). The merge was clean. Built from the brief `IS6b3.md` (on
`drafts/dataset-load`), on the GOV.UK tree only. **A Default twin is owed for 0.7.5**, for the conductor's
`DEFAULT_TWINS_0.7.5.md`, which this part does not edit.

**Size: M**, one round with the walks in it.

## What was built

- **"Load this dataset" on the GOV.UK dataset map** (`tree-govuk/studio/dataset-map.njk`, and `LoadSection` in
  `server/datasetMap.ts`). It is a section under the order holding the brief's sentence and one POST form needing no script.
  - **The form's hidden fields:** `_csrf`, `action=load`, `case`, `dataset` and `expected_order_version`, the number of the order
    the page drew (0 when none is stored). Its one button is **"Load the dataset"**.
  - **Offered by right:** the form is drawn when the frame's rights hold `run_pipelines`. If the rights could not be read, it is
    offered and the Conduit decides.
  - **With no deployed Pipeline:** "No Pipeline in this dataset is deployed, so there is nothing to load." and no button.
  - **When the order could not be read:** no form, since there is no number to send. The map already says the order is
    unreadable.
  - The page draws **no count of what will run**.
  - **"Loads of this dataset"** is a link drawn for every reader of the map.
- **The start, the report and the list** (`server/datasetLoad.ts`, `tree-govuk/studio/dataset-load.njk`,
  `server/views/datasetLoadWords.ts`). These are answered on the GOV.UK tree only, and **on the map's own path** (see "Built
  differently" below).
  - **`POST /studio/dataset-map` with `action=load`.** The app's anti-forgery check runs first, then the form's shape (the number
    `^\d{1,9}$`, the dataset one of the person's). Then the start goes to the Conduit as the person.
    - A 202 answers **303** to `…&load=<id>`.
    - IS6b1's refusals draw **the map again with `datasetMap.draw`**, the map's own drawing and not a copy, with the Conduit's
      words in an error summary: `dataset_load_refused`, `run_order_cycle`, `run_order_refused` or `dataset_load_running`.
    - A 403 or 404 is the dataset map's one sentence. A 5xx says the load could not be started and nothing was run.
  - **`GET …&load=<id>`.** The report is drawn with:
    - a summary list (started by, started, finished or "Not yet", status, run order, outcome);
    - a **"Where it stopped"** inset when anything stopped;
    - a GOV.UK table captioned **"What ran"** with the columns Pipeline (the row's header), Version, Outcome and Counts. Withheld
      counts are said in the Conduit's own `counts_words` and never drawn as 0;
    - **"Check again"** to the same address while the load is running, with no automatic refresh and no script.
  - **`GET …&view=loads[&before=]`.** The dataset's loads, newest first, as a table with a link to each. "Older loads" is drawn
    only when the Conduit's answer has a cursor.
  - **Refusals and failures:**
    - a load or dataset not the reader's, one that does not exist, and a reader without the right all read **DM8's one
      sentence**;
    - a failed read is an error summary, never an empty table.
- **`server/app.ts`** gains one line: `app.locals["tree"]`. The map module serves both trees, so the load's views answer only on
  the GOV.UK tree. On the Default tree the same addresses draw the map.
- **The fake Conduit** (`test/support/fakeConduit.ts`) gains IS6b1's and IS6b2's routes. They refuse in the real routes' order:
  - **the start:** the right, then the case (404, or 403 at viewer level), then the dataset (404 `not_found`), then the body, then
    the order's number, then a planted refusal (`LOAD_REFUSALS`: the hidden sentence, a cycle, already running);
  - **the reads:** the right, then the dataset, then `limit` and `before`. A load hidden from a reader moves no cursor and is the
    same 404 as one that does not exist.
- **The specification.**
  - `spec/09` §1.2 gains "The page".
  - Scenario DL gains rows **DL35 to DL50**, Tree GOV.UK.
  - `FUNCTIONS.yaml` row `studio-dataset-map` gains `DL35`–`DL50` in its `scenario`. That is the row's only edit, and no row is
    added.

## Red, then green

The commands are run from the worktree's `OspreyFlow_Core` through `~/osprey-d246/d246_ns.sh`.

- **Red first.** Commit `b4de8eb59` holds `apps/pages/test/govuk/dataset-load.test.ts`, run on GS2's tip with IS6b1 and IS6b2:
  `npm exec --workspace apps/pages -- vitest run test/govuk/dataset-load.test.ts` gives **16 failed**. DL44 and DL48 passed
  vacuously there, because they are negative checks and nothing was drawn yet. Both are shown red by their own plants below.
- **Green.**
  - `dataset-load.test.ts`, with GS2's `test/govuk/dataset-map.test.ts` and `test/default/dataset-map.test.ts`: **68 passed**.
  - The walks: `npx playwright test --config test/govuk/playwright.config.ts keyboard/studio-dataset-load.spec.ts
    scripts-off/studio-dataset-load.spec.ts keyboard/studio-dataset-map.spec.ts scripts-off/studio-dataset-map.spec.ts` gives
    **10 passed**. That is GL1, GL2, GLO1 and GLO2, and GS2's six map walks with the new tab stops.
  - The scenario tests: `tests/glass_trees/test_dataset_load_scenario.py` with `test_dataset_map_scenario.py`, **50 passed**.
  - The whole `tests/glass_trees` folder, with the words, no-client and doc-citation gates: **1886 passed, 24 skipped**.
  - `make -C OspreyFlow_Build design-check`: **31 pass, 0 fail**.
  - `npm run lint` and `npm run typecheck` are clean, and `node scripts/no_react_check.mjs` reports PASS.
  - The final full pages suite is at the end of this file.
- **Planted faults** (`~/away-load-tools/plants_is6b3.py`, one at a time in the real files, each put back after). **All 15 are
  red:**
  - the form without its number (DL35);
  - the form offered without the right (DL36);
  - a button with nothing deployed (DL37);
  - two starts sent (DL38);
  - a meta refresh (DL39);
  - a withheld count drawn as 0 (DL40);
  - "(1 hidden pipeline)" added to the refusal (DL41);
  - a 404 told apart from a hidden load (DL43);
  - a forged form for another dataset sent (DL43);
  - "Load now" (DL44);
  - "1.5" or "-1" sent (DL45);
  - a page of 50 with no cursor (DL46);
  - a failing read drawn as an empty list (DL47);
  - a style attribute (DL48);
  - the walk with the form removed (GL1 red).

  The scenario test shows its own gates red too: a row without its test, a row removed, a citation spec/09 does not hold, the
  FUNCTIONS row without an id, a banned word ("Load now", "recipe", "job"), and a count of what will run planted on the map.

## Files touched

- **New:**
  - `apps/pages/server/datasetLoad.ts`
  - `server/views/datasetLoadWords.ts`
  - `tree-govuk/studio/dataset-load.njk`
  - `test/govuk/dataset-load.test.ts`
  - `test/govuk/studioDatasetLoadWalk.ts`
  - `test/govuk/keyboard/studio-dataset-load.spec.ts` and `test/govuk/scripts-off/studio-dataset-load.spec.ts`
  - `OspreyFlow_Build/tests/glass_trees/test_dataset_load_scenario.py`
- **Changed:**
  - `server/datasetMap.ts`: the load section, `draw` exported, and the handler handing the load's views on;
  - `tree-govuk/studio/dataset-map.njk` and `server/app.ts` (one line);
  - `test/support/fakeConduit.ts`;
  - GS2's `test/govuk/dataset-map.test.ts`:
    - `formOf` now picks the order form among the two;
    - DM10 checks there is no Model link instead of no link at all;
    - DM12 expects two forms and one link;
  - GS2's `test/govuk/studioDatasetMapWalk.ts`: `MAP_TAB_ORDER` gains "button: Load the dataset" and "a: Loads of this dataset";
  - `FUNCTIONS.yaml`, with the `studio-dataset-map` row's scenario ids;
  - `OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py`: the row check reads DM ids and leaves the DL ids to the new
    test;
  - `spec/08` and `spec/09`.

## Shared lists added to

- **None of the append-only lists.** `server/pageList.ts` and `tree-govuk/routes.yaml` are unchanged, because no new page was
  needed.
- `MAP_TAB_ORDER`, as above.
- **Scan map:** `test_dataset_load_scenario.py` walks no folder. It reads named files under `OspreyFlow_Build/spec/` and
  `OspreyFlow_Core/apps/pages/`.

## Built differently from (a), and why (for the owner or the conductor to confirm)

1. **The page's path** (IS6b3 Q3). (a) proposed a path of its own, `/studio/dataset-load`. **A page module's id must be a row of
   `FUNCTIONS.yaml`** (`server/pages.ts`, `checkTree`: "A page's id is its FUNCTIONS.yaml row; add the row first"). That file is
   the owner's inventory, pinned at 50 rows (`test_functions_yaml.py`, `EXPECTED_FUNCTIONS`), and the brief itself says "IS6b3
   adds no row: the action lives on the map". (a) and "no row" cannot both hold. **Built on the map's own path:** the start is
   `POST /studio/dataset-map` with `action=load`, the report is `?…&load=<id>`, and the list is `?…&view=loads`. The question
   was marked "not the owner's", and adding a row to the owner's inventory would have been the owner's to decide. If a row is
   wanted, the module moves to its own path in a small change.
2. **The button's words** (Q1): (a), "Load the dataset".
3. **A running report** (Q2): (a), "Check again" and no refresh.

## Not checked here, and why

- **The traversal probes.** `npm test --workspace apps/pages` fails two cases there, in `test/server/assetsTraversal.test.ts`
  and `test/server/foundation.test.ts`. **They fail the same on `origin/main`.** I checked in a temporary worktree of `origin/main`
  (removed afterwards); both expect a traversal to be seen, and see none, under this wrapper. They are not this part's, and are a
  finding for the conductor.
- **CI does not run the walks.** Whether `test/govuk/keyboard/` and `scripts-off/` run in CI is the studio editor drafts' finding
  9, still open. Wiring them would need `ci.yml`, which is the owner's, so it is not edited.
- **The real Conduit.** The page has not been run against the real Conduit. Its fake models IS6b1's and IS6b2's refusals from
  their code, and the live run is the stack's.
- **The Default twin** (0.7.5). The load's views are not answered on the Default tree, which draws the map at those addresses.

## Findings

1. **IS6b3's brief contradicts itself on the path** (above). The conductor may want the INDEX's shared-files table corrected:
   `pageList.ts` and `routes.yaml` take no line from IS6b3.
2. **The map's load section is drawn to every reader of the map, the link included.** The form is offered only by right. A
   reader without `run_pipelines` sees the heading and the sentence, with no button. The brief asks for the link "still there"
   (DL36), and the heading and sentence go with it.
3. **DM2's "Load now"**, one Pipeline's Deploy and run now, is not built yet. When it is, DL44's words test keeps the two apart.

## The final full pages run

- **`npm test --workspace apps/pages`** on the final tree: **1388 passed, 3 failed.**
  - **Two of the three** are the traversal probes above, which fail the same on `origin/main`.
  - **The third** is `test/govuk/boards-write.test.ts` BD26 ("a write with no answer, or a failing one"). It passed in this
    branch's first full run, and **passed 17 of 17, three times out of three**, when its file was run alone straight after. Its
    case waits for a write that gets no answer, so it is sensitive to timing, and the machine was shared with other sessions at
    the time. This part does not touch boards. It is a flaky case for the conductor, not this part's.
- **`npm run lint` and `npm run typecheck`** are clean.
