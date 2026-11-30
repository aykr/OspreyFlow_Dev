# IS4m1a away report: the Map step's bindings by form, in the GOV.UK editor (29 November 2026)

Branch `away/IS4m1a`, made from `away/IS4g2c` at `5897c46e9`. The brief is `drafts/studio-editor:…/studio_editor/IS4m1.md`.
**IS4m1 is size L, so I split it as your instruction and the brief allow:**
- **IS4m1a (this part):** the bindings;
- **IS4m1b (next):** the suggested mapping, and the handling override and its preview (MF8).

There was nothing to merge. Nothing of the owner's kind: no Conduit change, no right, key or secret.

## What was built

1. **Scenario MF, first** (`spec/08`, directly after Scenario PC). It has IS4m1a's rows: MF1 to MF7, MF9, MF13 to MF18, with
   the brief's numbers. MF8 and MF10 to MF12 are left for IS4m1b. **`tests/glass_trees/test_govuk_map_step_scenario.py`**
   (new) checks:
   - the rows against their tests and their citations;
   - spec/09's words, and the FUNCTIONS row;
   - the walk's keys (no pointer), and the template: no script, style or handler, and no text field named for an adapter,
     transform, part or column (rule 8).

   Seven planted faults, in memory.
2. **The Map step** (`apps/pages/server/mapStep.ts`, `tree-govuk/studio/map-step.njk`), opened from an item's drawer or a
   link's (*Map its fields*), or from an address (`&view=map&item=<ref>`, or `&link=<n>` counted from 1). It is a section of
   the editor, drawn from the working copy:
   - **the columns of the one table every target reads**: each with what the profile recognised it as (at 0.6 or more),
     its value in the current sample row, and what reads it ("Bound: delivery.delivered_at"; "Ignored: …"; "Not
     mapped");
   - **the count of columns no binding reads and nobody ignored**, named: "9 columns not mapped: …";
   - **the item's fields**: its type's identifiers, then its properties, each once, each with its binding in words, *Bind*
     and, when bound, *Remove the binding*;
   - **binding a field, in three choices, each from a list:**
     - the adapter first (or none: the column as it is), from `GET /v1/ingest/transforms`;
     - then that adapter's arity of column selects, leaving out a column the profile tried that adapter on and found
       none of its values parse;
     - then, for a structured adapter, its part. `person_name(part=family)` is written, never the bare transform.

     Each refusal is in words and changes nothing: too few columns, a column the adapter does not fit, no part, a part not
     the adapter's, a part for an adapter with none, an adapter not in the catalogue.
   - **a link's time**: *Not recorded* or *From a column*, saved only as chosen. Set with neither chosen, or From a column
     with no column, it is refused;
   - **Ignore** on each column, with a labelled note; *Map it again* undoes it;
   - **the sample, one row a read**: "Row 5 of the sample", ◂ *Previous row*, ▸ *Next row*, with no ▸ on the last row. A
     shape-masked row is shown as sent, and said to be masked.
3. **Its reads are the person's** (the profile, one sample row, the catalogue).
   - A read refused (403, 404) is one sentence for the whole step: "The source's columns cannot be shown to you here." No
     column's name, value or count is drawn, and no binding of the stored template. The catalogue refused is a sentence of
     its own, and no adapter is drawn.
   - A read that failed is an alert, never an empty list.
   - An address naming an item the working copy does not hold says so.
4. **The working copy carries the ignored columns** (`unmapped`, in every editor form, re-read and never trusted), and
   *Save the pipeline* sends them with the template (`PUT …/row-template`'s `unmapped_fields`). A save with only ignored
   columns changed is sent too. The save's refusals are the Conduit's (a Document's `object_ref`; a viewer; a composite case).
5. **The editor's fake** (`test/support/pipelineEditorConduit.ts`), and a new fixture, `test/support/mapStepFixture.ts`:
   - the fake answers `GET …/profile` in the real route's order, and `GET /v1/ingest/transforms` (any signed-in person, the
     real catalogue's names, arities and parts);
   - its save keeps `unmapped_fields`;
   - its rules refuse a Document's `object_ref` and `media_kind`, in the real rule's words;
   - its ontology gains a Delivery's properties and a Document type.
6. **spec/09 §1.5**: a paragraph, "The Map step, by form", and item 12 marks the bindings as built. **`FUNCTIONS.yaml`
   `studio-map-step`**: MF's rows, IS4, and its `where`. It stays without a route until the drawn template (IS4m2a).

## Red, then green

| What | Red | Green |
| --- | --- | --- |
| `vitest run test/govuk/map-step.test.ts` | Committed first (`ae13ec935`): 12 of 12 failed (no Map step) | 13 of 13 (MF16b added with a fix) |
| `playwright … keyboard/map-step.spec.ts scripts-off/map-step.spec.ts` | both failed | both pass |
| `pytest … test_govuk_map_step_scenario.py` | 4 failed (spec/09's words, the FUNCTIONS row, the template) | 14 of 14 |
| Planted in the real code, each restored after (`/home/ospreyflow_build/.cache/is4m1a-plants.sh`) | The part check removed: MF1 red. The columns capped at two: MF1, MF2 red. Unfit columns offered: MF3 red. "Not recorded" taken when neither is chosen: MF4 red. A note not kept: MF5 red. Six rows read to draw one: MF6 red. The adapter typed into a text field: MF13 red, and the scenario test's template check red. The stored template drawn after a refused read: MF14 red | all green |

**Two of my first expectations were wrong, and I corrected the tests, not the page:**
- MF6 pressed ▸ straight to row 4 from row 1, which the page never offers. It now presses ▸ four times and asserts each press
  reads one row.
- MF14 checked the section's raw HTML, which holds the working copy in hidden fields (the person's own pipeline). It now checks
  what is drawn, and that no table is.

**The checks** (`/home/ospreyflow_build/.cache/is4b-checks.sh`, at `839f332de`):
- **Green:** lint, `no_react_check`, `ruff check .`, glass-shared (494), and `npm test --workspace apps/pages` (all).
- **Typecheck was red** on three type errors in my test. Fixed; `npm run typecheck` now reports none.
- **The Python list: 886 passed, 2 failed**, both in IS4b's drawer scenario test. It holds spec/09's item 12 to the name
  `IS4m1`. The split makes it `IS4m1b`, and that test's list now says so, with the reason. Re-run green, 22 of 22.
- **The GOV.UK browser folders: 174 passed, 2 failed.** IS4c3's PE44 and PE45 walk *What to add* by counting arrow presses,
  and the new Document type adds one option before Organisation. Both counts are corrected (11 to 12, 12 to 13). Re-run:
  176 of 176.

## Files touched

- **New:**
  - `apps/pages/server/mapStep.ts`
  - `apps/pages/tree-govuk/studio/map-step.njk`
  - `apps/pages/test/govuk/map-step.test.ts`, `mapStepWalk.ts`, `keyboard/map-step.spec.ts`, `scripts-off/map-step.spec.ts`
  - `apps/pages/test/support/mapStepFixture.ts`
  - `OspreyFlow_Build/tests/glass_trees/test_govuk_map_step_scenario.py`
- **Changed:**
  - `server/pipelineEditor.ts`, `server/pipelines.ts`, `server/pipelineEditing.ts` (the save sends `unmapped_fields`),
    `server/pipelineTargets.ts` (a type's identifiers and properties)
  - `tree-govuk/studio/pipeline-editor.njk`
  - `test/support/pipelineEditorConduit.ts`, `test/govuk/pipeline-canvas-edit.test.ts` (PC17 lists the new carried field),
    `test/govuk/pipelineEditingWalk.ts` (the two counts)
  - `FUNCTIONS.yaml`, `spec/08`, `spec/09`, `tests/glass_trees/test_govuk_pipeline_drawer_scenario.py`

## Shared lists added to

`FUNCTIONS.yaml` `studio-map-step`: MF's rows, its slice, its `where`.

## Built to (a), for the owner to confirm

- **The split:** IS4m1a the bindings; IS4m1b the suggested mapping and the handling override (MF8).
- **The Map step is a section of the editor**, not a view of its own (the brief's question 2, (a)), because every change
  must ride in the working copy. Paging is therefore a button, not a link: a link would lose the unsaved bindings.
  `&view=map&item=<ref>` still opens it from an address.
- **The adapter is chosen before the columns.** A form cannot change its own column list without a round trip. Choosing the
  adapter first gives the right number of column selects, and lets an unfit column be left out (MF3's "not offered").
- **The columns are the profile's** (the pipeline's own source). With steps before Map, the one table may have columns the
  source does not; their recognised patterns and sample values would then be blank. Reading the last step's table for the
  Map step is a gap (below).
- **MF1's example uses `person_name`'s part.** The brief's "datetime (part: instant)" names a part `datetime` does not have
  (`STRUCTURED_PARTS` gives parts to `person_name` and `address` alone).

## Gaps, and what I could not check

- **The handling override and its preview** (MF8, brief item 2's last line) are not built here. They are IS4m1b's.
- **A link's properties and content** are not offered. The domain model's link types in this build declare no properties,
  and content binding (`spec/09` §4, ADR-094) is not in this part.
- **The one table, when a pipeline has steps**: the Map step reads the source's profile. A staging preview of the last
  step would give its true columns, but it has no recognised patterns (the profiler reads the source alone).
- **The Conduit's own refusal of an unknown transform at save** is not modelled by the fake. The page refuses an adapter
  outside the catalogue before anything is sent.
- **The browser specs' CI job** is still the owner's patch; I ran them by hand.
- **The Default tree** has none of this; its twin is owed for 0.7.5.

## Catch-up, 29 November 2026

Reviewed on 30 November 2026 as part of unit EDIT1 (`process/lanes/v062/away/EDIT1_UNIT_REPORT.md`), on branch `catchup/editor`.

- **Level with** origin/main `d0027a2a4` (`merge: slice GRAPH1b (GG2)`), with `catchup/studio3` (`5ef783e1b`) and `away/PV2` (`d338ffb41`)
  merged in; this part's tip ``2c5b4d13b`` is an ancestor.
- **Tests run** (through `d246_ns.sh`, nice 19): root `npm run typecheck` 0 errors; `mypy packages services harness` clean; the page
  service's whole vitest suite 2,060 of 2,061 (CS38, load: green alone); all of `tests/glass_trees` 2,376 passed, 2 failed, the two
  fixed (MF25's citation) and then green; the unit's browser specs (keyboard and scripts-off: pipeline*, map-step, studio-dataset-map)
  43 of 43; IS4f's and IS4e's Conduit tests 26 of 27 (the one needs Postgres, not in the wrapper).
- **Fixed** (the unit's, none in this part's own code unless named): the page list's and route list's union duplicates, the test world's
  `tree` option, IS4a's fake recipe read shadowing Connect's, SN14's link, main's MapLibre manifest filter, the no-branches gate's
  `PIPELINE_FILES`, MF25's citation (`be33a06ca`, `6ea8ae679`, `ed2c2c4f7`, `5d650699e`). This part's scenario: MF25's citation (`5d650699e`).
