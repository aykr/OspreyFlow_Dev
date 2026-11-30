# IS4h away report: Edit as SQL and the fuzzy match, for holders of write_sql_transforms (29 November 2026)

Branch `away/IS4h`, made from `away/IS4c3` at `fc1a67fe4`. The brief is `drafts/studio-editor:…/studio_editor/IS4h.md`.
O5 is answered (a): Edit as SQL is the SQL step's editor. There was nothing to merge.

## What was built

1. **Scenario PE's rows PE46 to PE56**, in place. They are one higher than the brief's, because IS4c3 holds PE45. Row
   PE46's case carries the decision record's own name,
   `test_a_person_without_write_sql_transforms_is_not_offered_edit_as_sql` (ADR-140 Amendment 22), in its title.
   `spec/09` §1.5: item 11 is now "as built (IS4h)", and Edit as SQL and the fuzzy match are described.
2. **The right decides what is offered.** It is read from `GET /v1/me/rights` (the editor's existing read).
3. **Edit as SQL, under O5 (a), for a holder alone.**
   - The button is on every source's and step's drawer except a fuzzy match's.
   - On an SQL step it opens that step's form. On any other box it adds an SQL step reading that box
     (`{inputs: [box], select: "", summary: ""}`) and opens its form.
   - **It never writes SQL for the person** (React's `emptyRecord` writes `SELECT *\nFROM …`; the page clears it) and
     never changes or translates the box it was asked on.
4. **The SQL step's form:**
   - its name;
   - the tables it reads, as tick boxes, at least one;
   - **SELECT**, a labelled `govuk-textarea`, the editor's one field that holds a declaration in a language (ADR-140
     decision 12, rule 8's exception);
   - **What it does, in plain words**, required, with the schema's words when it's missing;
   - **Check SQL**: it applies the form to the copy, then sends one `POST …/sql-check` with the pipeline and the step,
     and shows the sandbox's gate's words or "The sandbox's gate refuses nothing in this SELECT.", saving nothing;
   - **Apply step settings**.
5. **The fuzzy match**, in Add to the pipeline for a holder alone, reading two different boxes. Its drawer:
   - its two tables;
   - its comparisons and blocking keys, each a pair of columns and a method from the catalogue (`FUZZY_METHODS`,
     `FUZZY_BLOCKS`), with one blank row more;
   - **Threshold**, sent as a number, strictly between 0 and 1 (refused otherwise);
   - the columns it brings across;
   - the two items its SAME_AS joins, as selects of the template's items.

   The drawer says what it writes: "A fuzzy match writes a scored SAME_AS link between the two items, marked inferred
   until a person confirms it, never a merge. Rows below the threshold are kept, unmatched, and counted." A fuzzy match
   that isn't the last step is the gate's words.
6. **Everyone else:**
   - No Edit as SQL anywhere, no fuzzy match offered.
   - An expert step's drawer is read whole and read-only, in IS4b's drawer rows, with its SQL in a `<pre>`: no field,
     no Apply, no Remove, and the sentence "Editing this step needs the right to write SQL transforms, which you do not
     hold."
   - A forged post is sent, and the Conduit's refusal said in its words:
     - the forged settings: the gate (the staging preview, 403 for an unsaved expert step) lists the Conduit's words, and
       the save is refused by `PUT …/pipeline`;
     - the forged Check SQL: 403 `right_required`, said as "Checking SQL needs the right to write SQL transforms, which
       you do not hold."
7. **The editor fake** answers `POST …/sql-check` in the real order: the bearer, `write_sql_transforms` (the route's own
   dependency, before the case), the case and its level, the pipeline. Then the gate's words for the step: one SELECT,
   no file read, `_ref` carried. The fake's gate also makes a fuzzy match the last step, and requires an SQL step's
   inputs, SELECT and summary.

## Red, then green

| What | Red | Green |
| --- | --- | --- |
| `vitest run test/govuk/pipeline-expert.test.ts` | Committed first (`6e921f611`), on IS4c3's code: 8 of 9 failed. PE52 (the gate's words for a fuzzy match not last) held already | 9 of 9 |
| Planted in the real code, each restored after | a SELECT written for the person: PE47 red; Edit as SQL offered to everyone: PE46 red; the threshold sent as text: PE51 red; the page refusing a forged Check SQL itself, never sending it: PE53 red | 9 of 9 |
| `playwright … keyboard/pipeline-editing scripts-off/pipeline-editing` (PE55, PE56 added) | — | 8 of 8 |
| The scenario test | Red on the new SQL field until its rule 8 check allowed the SQL step's SELECT alone; any other textarea still fails (its planted case still passes) | 45 passed, with IS4a's |
| The chain's page tests | — | 108 of 108 |

## Found while building

- **IS4a's GOV.UK keyboard walk PPK2 failed once in the chain's browser run** (the URL after "All pipelines of this
  dataset"). It then passed 42 of 42 over three repeats of every pipeline spec. It is IS4a's walk, untouched by this
  part. I note it as intermittent and could not make it fail again.

## The checks

IS4b's list, with the shared package's tests and the editing scenario test. **All green**:
- `npm test --workspace apps/pages`: 1631 of 1631;
- lint, typecheck, `no_react_check` and `ruff`;
- the Python list: 893 passed;
- glass-shared: 488 of 488;
- the GOV.UK browser folders: 164 of 164.

## Files touched

- **New:** `apps/pages/test/govuk/pipeline-expert.test.ts`.
- **Changed:**
  - `server/pipelineEditing.ts` (`EXPERT`, `editAsSql`, `sqlCheckOf`, the SQL and fuzzy settings, the gate's 403 words)
  - `server/pipelineEditor.ts` (what is offered by the right; the read-only drawer; Check SQL's result)
  - `tree-govuk/studio/pipeline-editor.njk`
  - `test/support/pipelineEditorConduit.ts`
  - `test/govuk/pipelineEditingWalk.ts` and both `pipeline-editing.spec.ts` files
  - `FUNCTIONS.yaml`
  - `spec/08`, `spec/09`
  - `tests/glass_trees/test_govuk_pipeline_editing_scenario.py` (its rule 8 check now allows the SQL step's SELECT
    alone)

## Shared lists added to

`FUNCTIONS.yaml` `studio-pipelines-place`: PE46 to PE56.

## Built to (a), for the owner to confirm

- **O5 (a), as you answered.** An SQL step is reached by Edit as SQL only: it is not in Add to the pipeline's list.
- **Edit as SQL on a source** adds an SQL step reading the source. The brief said "every transformation box"; a source
  is also a box a step may read.
- **Check SQL applies the form to the working copy before it checks**, so the check judges what was typed. It counts as
  one change; nothing is saved.
- **The SQL step's SELECT is the editor's only textarea.** The editing scenario test's rule 8 check holds the template to
  that.

## Gaps, and what I could not check

- **The fake models only part of the sandbox's gate**: one SELECT, a file read, `_ref`. The real gate (DuckDB's
  parser, the table functions, the memory and time limits) is `studio_staging.sql_check`'s. The page shows its words
  whatever they are.
- **A fuzzy match's comparison columns are typed**, not chosen from the sides' columns (IS4c2's key selects read those).
  This keeps the form within the brief's size.
- **The Default tree** has none of this. Its twin is owed for 0.7.5.

## Catch-up, 29 November 2026

Reviewed on 30 November 2026 as part of unit EDIT1 (`process/lanes/v062/away/EDIT1_UNIT_REPORT.md`), on branch `catchup/editor`.

- **Level with** origin/main `d0027a2a4` (`merge: slice GRAPH1b (GG2)`), with `catchup/studio3` (`5ef783e1b`) and `away/PV2` (`d338ffb41`)
  merged in; this part's tip ``76286c7e9`` is an ancestor.
- **Tests run** (through `d246_ns.sh`, nice 19): root `npm run typecheck` 0 errors; `mypy packages services harness` clean; the page
  service's whole vitest suite 2,060 of 2,061 (CS38, load: green alone); all of `tests/glass_trees` 2,376 passed, 2 failed, the two
  fixed (MF25's citation) and then green; the unit's browser specs (keyboard and scripts-off: pipeline*, map-step, studio-dataset-map)
  43 of 43; IS4f's and IS4e's Conduit tests 26 of 27 (the one needs Postgres, not in the wrapper).
- **Fixed** (the unit's, none in this part's own code unless named): the page list's and route list's union duplicates, the test world's
  `tree` option, IS4a's fake recipe read shadowing Connect's, SN14's link, main's MapLibre manifest filter, the no-branches gate's
  `PIPELINE_FILES`, MF25's citation (`be33a06ca`, `6ea8ae679`, `ed2c2c4f7`, `5d650699e`).
