# PV1 away report: a step's preview on the GOV.UK tree (29 November 2026)

Branch `away/PV1`, made from `away/IS4b` at `2bace0f10`. The brief is
`drafts/studio-editor:…/studio_editor/PV1.md`. There was nothing to merge.

## What was built

1. **Scenario PD's preview rows, PD15 to PD26**, in place after IS4b's PD14. **They are renumbered**: the brief began
   them at PD14, which is IS4b's planted-faults row, so every row of the brief is one higher here, and the keyboard and
   scripts-off rows are PD25 and PD26. IS4d's rows will start at PD27.
2. **The drawer's Preview** (`&view=preview`) takes the settings' place, with **Settings** as the link back. It says
   "A preview is not Test: nothing is marked tested and nothing is written." It offers no Test or Deploy. The code is in
   `server/pipelinePreview.ts`; `server/pipelines.ts` calls it only once the drawer is drawn.
   - **The pipeline's own source, and its profile.** The sample's rows, one read a row (`GET …/map/sample-rows/{i}`),
     from row 0 until the sample's last row (`is_last_row`), a 404 `row_index_out_of_range`, or ten rows, whichever comes
     first. The rows are a captioned GOV.UK table: column headers, each row headed by its number, and a caption of "The
     first 10 rows of the sample" or "All 4 rows of the sample".
     - **Which path was used, and why** (the brief asks): the sample-row reads. The staging preview refuses a source's
       id ("the pipeline has no step … to preview", `studio_staging.py`), so it can't take a source's table.
     - **Another source of the pipeline** has no reads of its own, because `sample-rows` reads the draft's own source.
       Its preview says it is previewed in the steps that read it.
   - **A staging step.** `POST …/staging-preview` with `{pipeline, step}`, the pipeline as the page read it. Its rows
     are captioned "The N rows this step gives from the first 10 rows of each source" ("all N rows" for a smaller
     sample), at most ten drawn. The gate's `problems` are listed above the table under React's heading, "What the save
     gate refuses". A sample withheld (masked, no rows) is said in words.
   - **A target item, a target link, the map and the load.** `POST …/preview-graph`, Test's dry run, which marks
     nothing. Its report is drawn as the Test page's tables, using IS5g1's own `readReport` and `VERIFY_WORDS`: rows read,
     items (created and used), links, and rejected rows by cause.
     - It needs `verify_pipelines`. The page asks `GET /v1/me/rights` first. Without the right it says React's words and
       **never asks for the dry run**.
3. **Masking, refusals and failures.**
   - A shape-masked value is shown as sent, and the masking is said.
   - Any 403 or 404 from a preview route (the right, the case's level, a pipeline gone since the page read it) is one
     sentence, with no row, count or column.
   - An unsaved expert step, previewed by a reader without `write_sql_transforms`, is that refusal's own words, with no
     SQL on the page.
   - A route's 409 code is React's `PREVIEW_ERRORS` words. A 401 says the sign-in has ended.
   - Anything else, including an answer that is not a preview, is an alert (`role="alert"`), never an empty table.
4. **The editor fake's three routes** (`test/support/pipelineEditorConduit.ts`, `editorConduit`).
   - A front server answers them in the real routes' order and passes every other request to `fakeConduit` unchanged,
     logging each call in the same `calls`.
   - The order: the bearer (401); the right (403 `right_required`: `edit_pipelines`, or `verify_pipelines` for the
     graph); the case (404), with the graph needing the editor's level (403 for a viewer); then the pipeline (404 alike
     for none, another unit's and another dataset's).
   - Then each route's own refusals: a row past the sample's end (404 `row_index_out_of_range`), and an expert step the
     saved pipeline doesn't hold for a person without `write_sql_transforms` (403), compared as `expert_steps_changed`
     compares.
   - `studioWorld.ts`'s `world()` takes an optional `conduit` factory, to start the editor fake. It is an addition only;
     `fakeConduit.ts` is not edited.

## Red, then green

All run through `~/osprey-d246/d246_ns.sh` from `OspreyFlow_Core`.

| What | Red | Green |
| --- | --- | --- |
| `vitest run test/govuk/pipeline-preview.test.ts` | Committed first (`717f399a9`), on IS4b's code: 10 of 11 failed. The planted-checks case passed, because its own checks are red by construction | 11 of 11 |
| A planted fault in the real reader: `sampleOf` ignores `is_last_row` | PD16 red: a fifth row asked for | 11 of 11 after restoring |
| A planted fault in the real reader: `stagingOf` drops the gate's problems | PD17 red | 11 of 11 after restoring |
| The checks' own planted faults (the "planted:" case) | the caption dropped while rows are cut to ten; a refusal removed; a count changed; a Test link added. Each check finds it | — |
| IS4b's PD5 | Red once the preview was filled ("not here yet" words gone) | Changed to the preview's words and its Settings link; 11 of 11 |
| `playwright … keyboard/pipeline scripts-off/pipeline --repeat-each 3` (PD25, PD26 added) | — | 18 of 18 |
| `pytest … test_govuk_pipeline_drawer_scenario.py` | Its function check went red on the `recipes` route segment as a "word", so it now judges only literals with a space; the planted "recipe" sentence is still caught | 22 of 22 |

**The brief's checks**:
- `npm run lint`, `npm run typecheck`, `no_react_check`, `ruff check .` and the Python list: all clean.
- The GOV.UK browser folders: 154 of 154.
- `npm test --workspace apps/pages`: 1571 of 1572. The one failure is `ask.test.ts` AC9, which also failed in IS4b's
  full run.
  - **The cause is the test's own race.** Its `closedAddress()` takes a free port and closes it, and under the full
    suite's parallel servers another test's server can open that port first and answer 401.
  - It passes alone. It touches nothing of this chain. It is the conductor's to look at.

## Files touched

- **New:** `apps/pages/server/pipelinePreview.ts`, `apps/pages/test/govuk/pipeline-preview.test.ts`.
- **Changed:**
  - `server/pipelines.ts` (calls the preview; words to the template)
  - `server/views/pipelineWords.ts` (`settingsHref`; the "not here yet" words removed)
  - `tree-govuk/studio/pipeline-drawer.njk` (the preview view)
  - `test/support/pipelineEditorConduit.ts` (the three routes; `editor()` holds `verify_pipelines`)
  - `test/support/studioWorld.ts` (the `conduit` option)
  - `test/govuk/pipelineDrawerWalk.ts` and both `pipeline-drawer.spec.ts` files (PD25, PD26)
  - `test/govuk/pipeline-drawer.test.ts` (PD5)
  - `FUNCTIONS.yaml`
  - `spec/08` (PD15 to PD26)
  - `spec/09` §1.5 (item 9 is now "as built", and the preview is described)
  - `tests/glass_trees/test_govuk_pipeline_drawer_scenario.py`

## Shared lists added to

`FUNCTIONS.yaml`'s `studio-preview` row only:
- its slice is now `IS4` (it was "R3 (F)"), as the brief says;
- its scenario is PD15 to PD26;
- its `where` names `pipelinePreview.ts`;
- it stays `planned` with no route, because the graph preview is PV2's.

## Built to (a), for the owner to confirm

- **A source's rows come from ten sample-row reads.** Q1's first choice, the staging preview, is not possible: that
  route refuses a source.
- **The targets' preview with scripts off is tables** (Q2).
- **The graph preview asks `/v1/me/rights` first**, so that a reader without `verify_pipelines` never sends the dry run.
  It is one more read than the brief lists, and it happens only on a target's preview.
- **Only the pipeline's own (first) source previews rows.** Another source is previewed through the steps that read it,
  because no route reads a second source's sample.
- **A preview read that answers 401** says the sign-in has ended, inside the drawer, rather than ending the page.

## Gaps, and what I could not check

- **PD22, the unsaved expert step, can't arise on this read-only page.** The page always sends the saved pipeline. It is
  tested by seeding the fake's saved copy to differ, standing for a pipeline changed between the two reads. The working
  copy (IS4c1) is where it will arise for real.
- **The fake doesn't run steps.** A step's staging preview is what the test seeds, or the sample's first ten rows. The
  real route's masking is proved by `tests/ingest/test_node_preview_access.py`, not here.
- **The 21 November finding is untouched, as the brief says.** `studio_map.py`'s sample read reads 10,000 rows per row.
  Each source preview makes up to ten such reads.
- **The Default tree** has none of this. Its twin is owed for 0.7.5.

## Catch-up, 29 November 2026

Reviewed on 30 November 2026 as part of unit EDIT1 (`process/lanes/v062/away/EDIT1_UNIT_REPORT.md`), on branch `catchup/editor`.

- **Level with** origin/main `d0027a2a4` (`merge: slice GRAPH1b (GG2)`), with `catchup/studio3` (`5ef783e1b`) and `away/PV2` (`d338ffb41`)
  merged in; this part's tip ``e76dfe002`` is an ancestor.
- **Tests run** (through `d246_ns.sh`, nice 19): root `npm run typecheck` 0 errors; `mypy packages services harness` clean; the page
  service's whole vitest suite 2,060 of 2,061 (CS38, load: green alone); all of `tests/glass_trees` 2,376 passed, 2 failed, the two
  fixed (MF25's citation) and then green; the unit's browser specs (keyboard and scripts-off: pipeline*, map-step, studio-dataset-map)
  43 of 43; IS4f's and IS4e's Conduit tests 26 of 27 (the one needs Postgres, not in the wrapper).
- **Fixed** (the unit's, none in this part's own code unless named): the page list's and route list's union duplicates, the test world's
  `tree` option, IS4a's fake recipe read shadowing Connect's, SN14's link, main's MapLibre manifest filter, the no-branches gate's
  `PIPELINE_FILES`, MF25's citation (`be33a06ca`, `6ea8ae679`, `ed2c2c4f7`, `5d650699e`).
