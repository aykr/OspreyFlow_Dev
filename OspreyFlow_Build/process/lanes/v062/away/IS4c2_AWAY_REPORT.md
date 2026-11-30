# IS4c2 away report: Join, Union and the line form on the GOV.UK tree (29 November 2026)

Branch `away/IS4c2`, made from `away/IS4c1` at `9f53b6938`. The brief is `drafts/studio-editor:…/studio_editor/IS4c2.md`.
There was nothing to merge.

## What was built

1. **Scenario PE's rows PE19 to PE30**, in place after IS4c1's. They are numbered one higher than the brief's, because
   IS4c1 took PE18. IS4c3 will start at PE31. `spec/09` §1.5: items 3 and 4 are now "as built (IS4c2)", and Join,
   Union and the line form are described.
2. **Join and Union in Add to the pipeline.**
   - Each reads the box chosen in **Reads** and a second, different box chosen in **Right (for a Join or a Union)**.
     The same box twice is refused.
   - A new Join's `how` is left unset (React's `emptyRecord` sets `inner`), so no choice is ticked for the person.
3. **A Join's drawer.**
   - Its two tables.
   - Its two key columns, each a select of that side's columns as the person may read them: a step's from its staging
     preview, the pipeline's own source's from its sample. A box whose columns are withheld (403 or 404, or a masked
     preview with no columns) lists none and says so. One whose columns are not known yet (another source, an empty
     sample) is a text field with a hint.
   - `normalise`, from the text adapters.
   - **Keep**, two radios, "Keep only rows that match" and "Keep every left row", none ticked by default.
   - The right side's columns to bring across: tick boxes where the right's columns are known, each with an optional
     name, otherwise typed rows.
   - A Join with no key, or no Keep chosen, is refused in words with the copy unchanged.
4. **A Union's drawer**: the tables to stack as tick boxes. Fewer than two is refused in words.
5. **The line form, "Join two boxes"** (the twin of the dots, IS4g2b): **From** (a source or a step), **To** (a step),
   **Which side (for a Join)**, then **Add the line**. It sets what the To step reads:
   - a one-input step's input is replaced, and the page says so ("Open orders read Orders with suppliers; it now reads
     Suppliers.", in a `role="status"` inset);
   - a Join's (or fuzzy match's) chosen side is filled;
   - a Union (or SQL step) gains the table.

   These are refused in words naming both boxes, with the copy unchanged:
   - a line into anything but a step;
   - a line from anything but a source or a step;
   - a line that would make a cycle (the From box already reads the To, directly or through steps);
   - a line into a Join with no side;
   - a line naming a box the copy doesn't hold ("That box is not in this pipeline.").

   Each step's drawer lists its **Lines into this step**, each with **Remove this line**, which empties that side.
6. **No container** is named or drawn (Amendment 22 item 5). A case holds the page to it.
7. **The editor fake's gate** now also refuses a Join with a side or key unset, and a Union of fewer than two tables.

## Red, then green

| What | Red | Green |
| --- | --- | --- |
| `vitest run test/govuk/pipeline-joining.test.ts` | Committed first (`test(pages): IS4c2 Scenario PE rows …`) and run with the code set aside: 7 of 10 failed. PE21 (the gate's words), PE26 (no container) and PE28 (a forged save sent) held already with IS4c1's code | 10 of 10 |
| Planted in the real code, each restored after | the cycle check removed: PE24 red; a Join's Keep defaulted: PE20 red; the replaced input not said: PE23 red | 10 of 10 |
| IS4c1's `pipeline-editing.test.ts` | PE10 red once Join and Union joined the menu (it pins the menu) | Updated: 15 of 15 |
| `playwright … keyboard/pipeline-editing scripts-off/pipeline-editing` (PE29, PE30 added) | IS4c1's walk went red at the new second Reads select, a new tab stop; it now passes through it | 4 of 4 |
| The scenario test | — | 45 passed, with IS4a's |

**The brief's checks**, with the shared package's tests and the editing scenario test, **all green**:
`npm test --workspace apps/pages` 1609 of 1609, lint, typecheck, `no_react_check`, the Python list 893 passed, `ruff`,
glass-shared 486 of 486, and the GOV.UK browser folders 160 of 160.

## Files touched

- **New:** `apps/pages/test/govuk/pipeline-joining.test.ts`.
- **Changed:**
  - `server/pipelineEditing.ts` (`TWO_INPUT`, `SETTABLE`, `lineTo`, `unlineFrom`, `linesInto`, `columnsOf`, and Join's
    and Union's settings)
  - `server/pipelineEditor.ts` (the new field kinds, Join's and Union's drawers, the line form, `said`)
  - `tree-govuk/studio/pipeline-editor.njk`
  - `test/support/pipelineEditorConduit.ts` (the gate)
  - `test/govuk/pipelineEditingWalk.ts` and both `pipeline-editing.spec.ts` files
  - `test/govuk/pipeline-editing.test.ts` (PE10's menu)
  - `FUNCTIONS.yaml` (PE19 to PE30)
  - `spec/08`, `spec/09`
  - `tests/glass_trees/test_govuk_pipeline_editing_scenario.py`

## Shared lists added to

`FUNCTIONS.yaml` `studio-pipelines-place`: PE19 to PE30.

## Built to (a), for the owner to confirm

- **A line into a one-input step replaces its input, and says so** (the brief's (a)). Keep is in plain words (the
  brief's (a)).
- **The keys' columns come from the staging preview** (a step) **or the sample** (the pipeline's own source). Another
  source's columns can't be read before it is profiled, so they are typed, with a hint.
- **The side for a line into a Join is a third select.** A line into a fuzzy match takes a side the same way. Its
  editor is IS4h's.

## Gaps, and what I could not check

- **The marking guard (Amendment 19) and different Union columns** are the real gate's. The fake does not model them;
  the tests seed the gate's own words and show they are drawn as the gate's.
- **A Join whose side's columns are withheld** can be read but not set by the person: no key can be chosen. That
  follows rule 3, and the person is told why. It may want a word from the owner if such a person should still edit the
  Join's other settings.
- **The Default tree** has none of this. Its twin is owed for 0.7.5.

## Catch-up, 29 November 2026

Reviewed on 30 November 2026 as part of unit EDIT1 (`process/lanes/v062/away/EDIT1_UNIT_REPORT.md`), on branch `catchup/editor`.

- **Level with** origin/main `d0027a2a4` (`merge: slice GRAPH1b (GG2)`), with `catchup/studio3` (`5ef783e1b`) and `away/PV2` (`d338ffb41`)
  merged in; this part's tip ``7790daef6`` is an ancestor.
- **Tests run** (through `d246_ns.sh`, nice 19): root `npm run typecheck` 0 errors; `mypy packages services harness` clean; the page
  service's whole vitest suite 2,060 of 2,061 (CS38, load: green alone); all of `tests/glass_trees` 2,376 passed, 2 failed, the two
  fixed (MF25's citation) and then green; the unit's browser specs (keyboard and scripts-off: pipeline*, map-step, studio-dataset-map)
  43 of 43; IS4f's and IS4e's Conduit tests 26 of 27 (the one needs Postgres, not in the wrapper).
- **Fixed** (the unit's, none in this part's own code unless named): the page list's and route list's union duplicates, the test world's
  `tree` option, IS4a's fake recipe read shadowing Connect's, SN14's link, main's MapLibre manifest filter, the no-branches gate's
  `PIPELINE_FILES`, MF25's citation (`be33a06ca`, `6ea8ae679`, `ed2c2c4f7`, `5d650699e`).
