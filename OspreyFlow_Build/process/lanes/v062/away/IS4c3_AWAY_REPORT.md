# IS4c3 away report: target items and links on the GOV.UK editor (29 November 2026)

Branch `away/IS4c3`, made from `away/IS4c2` at `7790daef6`. The brief is `drafts/studio-editor:…/studio_editor/IS4c3.md`.
IS4f ("use it only" in the engine) is in this branch's base, merged into IS4b's. Amendment 23 is applied (O2) and O3 is
answered (a); the Conduit's half of the finish rule is IS4e's. There was nothing to merge.

## What was built

1. **Scenario PE's rows PE31 to PE45**, in place. They are one higher than the brief's PE30 to PE44, because IS4c2
   holds PE30. `spec/09` §1.5: items 6, 7 and 8 (the page's half) are now "as built (IS4c3)", and the targets are
   described.
2. **The target edits in `glass-shared`** (`pipelineEdit.ts`, beside IS4c1's port), for the forms and the drawn canvas
   (IS4g2c) alike:
   - `linkTypesBetween`, React's `edgeTypesForEndpoints`, ported with its `*` rule. It leaves out any system or
     probabilistic type, `SAME_AS` and `NOT_SAME_AS`.
   - `addItem`, which mints a ref from the type and makes no choice for the person.
   - `addLink`, `renameItem` (refused onto a taken name; carries its links' ends), `withItem`, `removeItem` (with its
     links), `removeLink`, and `writesSomething` (the finish rule).
   - Tests: 11 of 11 in `pipelineEdit.test.ts`.
   - The build's declaration, with its type-level check: 18 of 18 conform.
3. **The targets on the editor** (`server/pipelineTargets.ts`, `pipelineEditor.ts`, `pipeline-editor.njk`).
   - **The working copy carries the template** (`template`, and `baseTemplate`, the stored one it began from). It is
     re-read on every form: a size cap, unique refs, each link between two of them.
   - **Add to the pipeline's Domain model groups:**
     - an item of each type the model holds, grouped by POLE class (`GET /v1/ontology`, as the person);
     - **A link between two items**: once its **From item** and **To item** are chosen, a chooser offers the link
       types the model allows between the two types (radios, none ticked), or React's sentence, "No ontology edge type
       connects these two entity types."
     - A type or link type the model does not offer, forged, is refused.
     - A failed read of the model is said, and no item is offered.
   - **What this pipeline makes**: each item and link is a button to its drawer.
   - **An item's drawer:**
     - its name, where a taken name is refused and a rename carries its links' ends;
     - **When a record matches**, three radios, "Use it, or create" (`reference`), "Use it only" (`reference_only`) and
       "Create" (`create`), each with what a miss does, none ticked on a new item;
     - **Match on**: the type's identifiers and indexed properties alone. It is required for the first two choices, and
       a property outside them is refused.
     - Applying with no choice is refused in words.
   - **A link's drawer**: its type and its two items, and Remove selected.
   - **One table for every target** (point 3): "Every item and link reads the table of Supplier names." stands above
     them. The line form's **To** offers "The domain model's items and links"; a line into them from any box but that
     table is refused, naming it.
   - **The finish rule in words** (point 4): while the template holds no item and no link, a GOV.UK warning says "This
     pipeline writes nothing yet. A pipeline must finish in at least one item or link of the domain model." It shows on
     the pipeline's page and in the editor, and the draft may still be saved.
4. **The two-part save.**
   - The stored pipeline is read again, and both its graph and its template are held to the copy's bases (O7 (a)).
   - Then `PUT …/pipeline`, then, if the template changed, `PUT …/row-template` with `{row_template, unmapped_fields}`
     (the stored `unmapped_fields` kept).
   - If the second is refused: "The pipeline's steps were saved; its items and links were not.", with the Conduit's
     words. The copy is kept, and its graph base moves to what was saved, so the next save is not judged stale. Never
     "saved" for both.
5. **The editor fake** answers `GET /v1/ontology` (a synthetic model: Organisation, Depot, Delivery, Parcel, and the
   link types SUPPLIES and SUPPLIED_BY). The model also has a probabilistic type, `SAME_AS`, `NOT_SAME_AS` and a named
   system type, RESOLVED_INTO, so that "no system type" is tested past the name check.

   It answers `PUT …/row-template` in the real order: the bearer, Edit pipelines, composite (409), the case and its
   level, the pipeline, `ready_for_profile` (409), then the recipe rules (422 `recipe_rule`, every problem), and
   draft-only. The rules are IS4f's "use it only" with no `match_on`, `match_on` not findable, a type not in the model,
   and a link type not allowed between its two items.

## Red, then green

| What | Red | Green |
| --- | --- | --- |
| `vitest run test/govuk/pipeline-targets.test.ts` | Committed first (`6a3430323`), on IS4c2's code: 13 of 13 failed | 13 of 13 |
| Planted in the real code, each restored after | a system link type let through (`linkTypesBetween`): PE35 red, **once the fixtures held a system type not named `SAME_AS`** (the first run passed, because the name check alone hid it); a rename that leaves the links on the old ref: PE37 red; "Create" ticked for the person: PE33 red; "saved" for both when the template was refused: PE40 red | 13 of 13 |
| `vitest run src/ingest/pipelineEdit.test.ts` | — | 11 of 11 |
| IS4c1's PE10 | Red once the domain model's group joined the menu | Pinned to the sources and transformations: 15 of 15 |
| IS4c1's and IS4c2's walks | Red where the Add form's new link selects came between Reads and Add | Updated: 6 of 6, with PE44 and PE45 |
| The scenario tests | — | 67 passed |

The full checks are in "The checks" below.

## The checks

IS4b's list, with the shared package's tests and the editing scenario test:
- Lint, typecheck, `no_react_check`, `ruff`, the Python list (893 passed), glass-shared (488 of 488) and the GOV.UK
  browser folders (162 of 162): all green.
- `npm test --workspace apps/pages`: 1620 of 1622. The two failures:
  - **`buildLayout.test.ts` was this part's.** It checks that every server file importing the shared package is built
    with no bare package import left. Its pattern (`from "…"`) matched the bracketed property `l["from"] !== "…"` in
    `pipelineTargets.ts`, then the constant `"from";` I first replaced it with.
  - **The fix is in my code, not the check.** The key is read as a typed property (`fromOf`), with no quoted "from" in
    the file, and a comment says why. Rerun: 48 of 48 with this part's test and `document.test.ts`.
  - **The check's pattern can be fooled by a property named `from`.** A finding for the conductor: the check is stricter
    than an import parser, and I left it as it is.
  - **`document.test.ts` DR11 failed under load** (not this chain's file). It passed alone, in the same rerun.

## Files touched

- **New:** `apps/pages/server/pipelineTargets.ts`, `apps/pages/test/govuk/pipeline-targets.test.ts`.
- **Changed:**
  - `packages/glass-shared/src/ingest/pipelineEdit.ts` and its test
  - `server/types/glassShared.d.ts`
  - `server/pipelineEditing.ts` (the two-part save, `notReady`)
  - `server/pipelineEditor.ts`
  - `server/pipelines.ts` (the finish warning on the pipeline's page)
  - `tree-govuk/pipelines.njk`, `tree-govuk/studio/pipeline-editor.njk`
  - `test/support/pipelineEditorConduit.ts`
  - `test/govuk/pipelineEditingWalk.ts` and both `pipeline-editing.spec.ts` files
  - `test/govuk/pipeline-editing.test.ts` (PE10; the type-level check)
  - `FUNCTIONS.yaml`
  - `spec/08`, `spec/09`
  - `tests/glass_trees/test_govuk_pipeline_editing_scenario.py`

## Shared lists added to

`FUNCTIONS.yaml` `studio-pipelines-place`: PE31 to PE45.

## Built to (a), for the owner to confirm

- **No choice is ticked by default.** One *Save the pipeline* saves the graph and the template, and says exactly what
  was saved (the brief's (a)).
- **"Class, then type" is one select grouped by class** (an `optgroup` for each POLE class), not two forms one after
  the other. The class is still chosen before the type, and it saves a round trip with scripts off.
- **The types come from `GET /v1/ontology`.** The domain pack's own read (`GET /v1/ingest/packs`) is not added: the
  ontology already holds every type the pack adds.
- **The table named above the targets** is the last step's (the step no other step reads), or "each source's rows" with
  no step.
- **A line into the targets from their own table** is taken as already true, and said ("The items and links already
  read …"). It changes nothing.

## Gaps, and what I could not check

- **The Conduit's half of the finish rule** (`pipeline_writes_nothing` at Test and Deploy, row X10) is IS4e's round 2.
  Until then, only the page says it.
- **The handling override's refusal** (`validate_handling_tightens`) is not modelled by the fake. The page shows the
  Conduit's words for any 422 with problems, as PE40 shows for a recipe rule.
- **An item's properties, its time and its content** are IS4m1's (the Map step's bindings).
- **The Default tree** has none of this. Its twin is owed for 0.7.5.

## Catch-up, 29 November 2026

Reviewed on 30 November 2026 as part of unit EDIT1 (`process/lanes/v062/away/EDIT1_UNIT_REPORT.md`), on branch `catchup/editor`.

- **Level with** origin/main `d0027a2a4` (`merge: slice GRAPH1b (GG2)`), with `catchup/studio3` (`5ef783e1b`) and `away/PV2` (`d338ffb41`)
  merged in; this part's tip ``fc1a67fe4`` is an ancestor.
- **Tests run** (through `d246_ns.sh`, nice 19): root `npm run typecheck` 0 errors; `mypy packages services harness` clean; the page
  service's whole vitest suite 2,060 of 2,061 (CS38, load: green alone); all of `tests/glass_trees` 2,376 passed, 2 failed, the two
  fixed (MF25's citation) and then green; the unit's browser specs (keyboard and scripts-off: pipeline*, map-step, studio-dataset-map)
  43 of 43; IS4f's and IS4e's Conduit tests 26 of 27 (the one needs Postgres, not in the wrapper).
- **Fixed** (the unit's, none in this part's own code unless named): the page list's and route list's union duplicates, the test world's
  `tree` option, IS4a's fake recipe read shadowing Connect's, SN14's link, main's MapLibre manifest filter, the no-branches gate's
  `PIPELINE_FILES`, MF25's citation (`be33a06ca`, `6ea8ae679`, `ed2c2c4f7`, `5d650699e`).
