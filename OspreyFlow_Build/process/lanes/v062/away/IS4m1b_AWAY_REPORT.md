# IS4m1b away report: the suggested mapping, and Preview handling, in the Map step (29 November 2026)

Branch `away/IS4m1b`, made from `away/IS4m1a` at `2c5b4d13b`. This is the second half of IS4m1, which I split (IS4m1a's report
says why). The brief is `drafts/studio-editor:…/studio_editor/IS4m1.md`.

There was nothing to merge. **The suggested mapping is under INDEX.md O10 (a), as you answered:**
- worked out by the page from the profile's recognised patterns;
- each suggestion confirmed one by one;
- never stored;
- no "accept all".

No Conduit change, no right, key or secret.

## What was built

1. **Scenario MF, rows MF8 and MF10 to MF12**, in place, red first (below). The scenario test holds them. It also refuses a
   control in the template that accepts every suggestion, and reads the new test file
   (`packages/glass-shared/src/ingest/suggestMapping.test.ts`).
2. **The suggested mapping's rule** (`packages/glass-shared/src/ingest/suggestMapping.ts`, exported as `suggestedMapping`), a
   pure function with seven golden cases. **The domain model names no adapter for a field**, so the brief's "an identifier
   whose adapter is the column's recognised pattern" needed a rule of its own. I wrote it into spec/09 §1.5, because a gap in
   the spec is fixed in the spec (rule 11):
   - **a candidate:** a column is suggested for a field when the profile recognised it as an adapter at 0.6 or more
     (`PATTERN_MATCH_THRESHOLD`), and either that adapter is the field's name (`msisdn` from `contact_number`) or the column
     is the field's name (`delivered_at`, through what it was recognised as);
   - **only a plain adapter:** one of the catalogue that takes one column and no part;
   - **never a clash:** never a column already read or ignored, never one column for two fields, never a field already bound;
   - **the winner:** the best rate wins, the profile's order breaking a tie.
3. **In the Map step** (`server/mapStep.ts`, `tree-govuk/studio/map-step.njk`):
   - each suggestion is drawn beside its field: "Suggested: contact_number (msisdn, 98%)";
   - each has its own *Use this suggestion* (named "… for msisdn"). It is a form of its own carrying that adapter and that
     column, with its own action, `use:<field>`, and it goes through the bind path's checks;
   - **nothing is bound until that one is used**; the suggestions are worked out afresh each time the step is drawn and are
     never stored. Saved unused, the template holds no binding for them.
4. **Preview handling**: a button that asks `POST …/map/handling-preview` as the person, with the element's own override,
   for the current sample row. It says the answer in words: "For row 1 of the sample, this item is marked
   OFFICIAL-SENSITIVE, handling code H1, owned by unit-1; its provenance is asserted." A preview refused is one sentence.
5. **A Conduit refusal worded in its `detail` is now said.** `refusedWords` turned a 422 whose words are in `detail` (the
   Conduit's `handling_loosened`: an override looser than the source's marking) into "not sent". It now says the Conduit's
   own words. This was a real gap; MF8 shows it.
6. **The fake**:
   - answers `POST …/map/handling-preview` in the real route's order;
   - refuses a looser override at the template save as `validate_handling_tightens` does (422 `handling_loosened`, the
     real words);
   - gives a Delivery an `msisdn` field.
7. **spec/09 §1.5**: item 12 marks the suggestions as built, and a paragraph, "The suggested mapping, by form", with the rule.
   **`FUNCTIONS.yaml` `studio-map-step`** names MF1 to MF18.
8. **The walks** (MF17, MF18) now also use a suggestion and preview the handling, by keyboard, with scripts on and off.

## Red, then green

| What | Red | Green |
| --- | --- | --- |
| `vitest run src/ingest/suggestMapping.test.ts` (glass-shared) | Committed first (`7c8f74e40`) with the rule empty: 6 of 7 failed. **The seventh passed against the empty rule**, because it asserts nothing is suggested; it proves nothing alone, and the planted faults below cover it | 7 of 7 |
| `vitest run test/govuk/map-step.test.ts` | MF8, MF10 and MF12 failed; IS4m1a's 13 passed | 16 of 16 |
| Planted in the real code, each restored after (`/home/ospreyflow_build/.cache/is4m1b-plants.sh`) | The threshold read as 0.5: MF10 and MF11 red. A bound field suggested again: MF10 red. The suggestions put into the working copy before one is used: MF1, MF4, MF5, MF10, MF12 red. An "Accept all suggestions" button: MF12 red, and the scenario test's template check red. The `detail` words dropped: MF8 red | all green |
| `playwright … keyboard/map-step.spec.ts scripts-off/map-step.spec.ts` | — | 2 of 2 |

**Two faults of my own, found by the planted faults:**
- **The "bound field" plant passed at first.** MF10's only bound case bound `msisdn` to `contact_number`, which then made the
  column taken, so a bound field suggested again could not show. I added the case that can (the field bound to another
  column while a fitting column is still free), and the plant is now red.
- **The suggestion and the field editor shared one action value, `bind:<field>`.** That made the test helper press the wrong
  form. A browser keeps them apart, but one action value for two controls is a trap, so the suggestion now has `use:<field>`.

**The checks** (`/home/ospreyflow_build/.cache/is4b-checks.sh`, at `451325203`): every step green.
- `npm test --workspace apps/pages`: 1692 of 1692.
- `npm run lint`, `npm run typecheck`, `no_react_check`, `ruff check .`: green.
- The Python list: 889 passed.
- glass-shared: 501 of 501.
- The GOV.UK browser folders: 176 of 176.

## Files touched

- **New:** `packages/glass-shared/src/ingest/suggestMapping.ts`, `suggestMapping.test.ts`.
- **Changed:**
  - `packages/glass-shared/src/index.ts`, `apps/pages/server/types/glassShared.d.ts`
  - `apps/pages/server/mapStep.ts`, `server/pipelineEditor.ts`, `server/pipelineEditing.ts` (`refusedWords`)
  - `tree-govuk/studio/map-step.njk`
  - `test/govuk/map-step.test.ts`, `mapStepWalk.ts`, both `map-step.spec.ts` files, `test/support/mapStepFixture.ts`,
    `test/support/pipelineEditorConduit.ts`
  - `FUNCTIONS.yaml`, `spec/08`, `spec/09`, `tests/glass_trees/test_govuk_map_step_scenario.py`

## Shared lists added to

`FUNCTIONS.yaml` `studio-map-step`: MF8, MF10 to MF12, its `where`.

## Built to (a), for the owner to confirm

- **The suggestion rule above**: the field's name as the adapter's, or as the column's. It is the narrowest rule I could
  state from what the profile and the domain model hold. A richer one (an identifier's declared adapter in the domain
  model) would need the domain model to say so.
- **A suggestion is offered only for a plain adapter** (one column, no part). A structured or many-column binding is left to
  the person.
- **Preview handling previews the element as it is.** Setting a per-element handling override by form is not built: it needs
  the handling scheme's reads (its classifications and codes), which this part does not add. A looser override, however it
  came into the template, is refused by the Conduit at the save, and the page now says its words.

## Gaps, and what I could not check

- **A handling override set by form** (above).
- **The suggestions read the catalogue each time the step is drawn**: one extra read of `GET /v1/ingest/transforms` a draw.
  It is deployment metadata, and cheap, but it is a read.
- **The browser specs' CI job** is still the owner's patch; I ran them by hand.
- **The Default tree** has none of this; its twin is owed for 0.7.5.

## Catch-up, 29 November 2026

Reviewed on 30 November 2026 as part of unit EDIT1 (`process/lanes/v062/away/EDIT1_UNIT_REPORT.md`), on branch `catchup/editor`.

- **Level with** origin/main `d0027a2a4` (`merge: slice GRAPH1b (GG2)`), with `catchup/studio3` (`5ef783e1b`) and `away/PV2` (`d338ffb41`)
  merged in; this part's tip ``6d875dc90`` is an ancestor.
- **Tests run** (through `d246_ns.sh`, nice 19): root `npm run typecheck` 0 errors; `mypy packages services harness` clean; the page
  service's whole vitest suite 2,060 of 2,061 (CS38, load: green alone); all of `tests/glass_trees` 2,376 passed, 2 failed, the two
  fixed (MF25's citation) and then green; the unit's browser specs (keyboard and scripts-off: pipeline*, map-step, studio-dataset-map)
  43 of 43; IS4f's and IS4e's Conduit tests 26 of 27 (the one needs Postgres, not in the wrapper).
- **Fixed** (the unit's, none in this part's own code unless named): the page list's and route list's union duplicates, the test world's
  `tree` option, IS4a's fake recipe read shadowing Connect's, SN14's link, main's MapLibre manifest filter, the no-branches gate's
  `PIPELINE_FILES`, MF25's citation (`be33a06ca`, `6ea8ae679`, `ed2c2c4f7`, `5d650699e`).
