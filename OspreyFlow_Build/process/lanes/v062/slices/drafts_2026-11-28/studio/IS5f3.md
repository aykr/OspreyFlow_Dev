# Slice IS5f3 · IS5 · Deduplicate on the GOV.UK tree: a draft's key columns set by form on Connect, judged at save (a draft)

**Status: a draft, not ruled.** Away drafting session, 28 November 2026 (D295, D297), branch `drafts/studio`, read at
`fa7861f67`. No row in `slices.tsv`. **Size S, one round.** It is `GOVUK_GAP.md` §3.2, IS5f3, whose "Below: to confirm" is
**confirmed no**. There is no deduplicate route. The key is the `deduplicate` field of `ConnectDraftInput`, judged at save.
It is the GOV.UK page only, and **a Default twin is owed. It closes the `studio-connect` row.**

- **Build id:** IS5.
- **Dial setting:** balanced.
- **Rounds limit:** 1.
- **After:** IS5f2.

## What exists today (re-read at `fa7861f67`)

- **The field.** `ConnectDraftInput.deduplicate` (`OspreyFlow_Core/packages/schemas/ingest.py:367-370`):
  `DeduplicateConfig | None`. When it is absent, the draft keeps its own key. An empty `key` clears it.
  `DeduplicateConfig` (:655-660) is `key: list[FieldBinding]`, and `FieldBinding` (:628 onward) is a source `field`
  optionally through a Knowledge Adapter `transform`, never an expression (rule 8).
- **Where it is judged.**
  - At create: `_check_deduplicate` (`services/api/app.py:13377-13385`), refused in words (422, `RecipeRuleError`).
  - At `PATCH`: against the source's columns (:13405-13426).
  - The one-column transforms come from `GET /v1/ingest/transforms` (:13724).
- **The React control.** `apps/workspace/src/ingest/DeduplicateControl.tsx`:
  - the legend "Skip rows this case has already loaded" (:108), "Add key column" (:178) and "Clear the key" (:179);
  - an optional transform per column, from the one-column transforms (`oneColumnTransforms`, :55-64);
  - a binding the control does not author (several columns, a literal) is kept as it is and shown in words (:10, :38-39).

  It is mounted only in Connect (`ConnectScreen.tsx:739-744`). Its keyboard case is
  `apps/workspace/keyboard/pipeline-studio.spec.ts:381-425`.
- **The spec.** `spec/09_INGEST_STUDIO.md:121-123`: *The draft's own settings* keeps the deduplication key. Where it is
  authored is otherwise silent (`DeduplicateControl.tsx:5-7` says so). Parity is where React has it: on Connect.

## What

1. **On IS5f1's Connect form**, a fieldset with React's legend:
   - one row per key column: a labelled text field for the column, and an optional transform select (from
     `/v1/ingest/transforms`; "None" first);
   - *Add key column*, which redraws the form with one more row and sends nothing (IS5f1's question 2);
   - *Clear the key*;
   - a binding the control does not author, kept and said in React's words, and sent back unchanged.
2. **Saving.** The form's save sends `deduplicate` only when the person changed the key:
   - `{"key": [...]}` when they set one;
   - `{"key": []}` when they press *Clear the key*;
   - nothing otherwise, so the draft's own key is kept.

   A refusal (422) is said in its words, on the fieldset, with the rows kept.
3. **The row.** `studio-connect`'s route becomes `/studio/connect`. FUNCTIONS names B1, B2 and B3 for this row, and they
   stay. CN's ids are added.

## Round 1's steps

Add CN's deduplicate rows and the tests, red on IS5f2's tip. Build the fieldset. Run the checks.

## Acceptance test

- `OspreyFlow_Core/apps/pages/test/govuk/studio-deduplicate.test.ts`: new, red.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_studio_connect_scenario.py`: changed, which also requires the route.
- The keyboard and scripts-off specs gain the key.

| # | Case | Expected | The planted fault that shows it red |
| --- | --- | --- | --- |
| CN23 | Set a key of two columns (synthetic `msisdn`, `call_start`), one through a transform | `deduplicate: {"key":[{"field":"msisdn"},{"field":"call_start","transform":…}]}` in the save | the transform sent as an empty string |
| CN24 | Save with the key untouched | no `deduplicate` in the body | `{"key": []}` sent, clearing it |
| CN25 | Clear the key | `{"key": []}` | — |
| CN26 | A several-column binding already on the draft | shown in React's words and sent back unchanged | dropped on save |
| CN27 | A column the source does not have (422) | the words on the fieldset; rows kept | — |
| CN28 | **Access control (rule 4):** the transforms read and the save, as a person without `edit_pipelines`, for a recipe of another unit, and an unknown one | the fieldset disabled with the reason; forged saves refused and said; unknown and forbidden alike | the transforms list shown on a refused page |
| CN29 | The transforms catalogue unreadable | the key still offered without transforms, and said in words | the fieldset dropped |
| CN30 | Keyboard (rule 13): React's case | add a key column, type, choose a transform, save, clear | — |
| CN31 | Scripts off | each by posting | — |
| CN32 | The row | `studio-connect` route `/studio/connect`, listed once | — |

## Checks

IS5f1's list. The full command is in the row.

## Out of scope

- Where else the key might be authored (spec 09 is silent; the pipeline canvas is S2's).
- Any Conduit change.

## Where a new scenario section goes

None. Rows are added to Scenario CN.

## Proposed `slices.tsv` row

| Column | Value |
| --- | --- |
| id | `IS5f3` |
| build | `IS5` |
| what | `Deduplicate on the GOV.UK tree, scripts off and by keyboard: a draft's key columns (each with an optional Knowledge Adapter transform) set, kept or cleared on Connect's form and judged at save; no route of its own; closes the studio-connect row (GOVUK_GAP.md §3.2 IS5f3; D295, D297)` |
| after | `IS5f2` |
| track | `-` |
| branch | `lane/slice-IS5f3` |
| env | `full` |
| acceptance_files | `OspreyFlow_Core/apps/pages/test/govuk/studio-deduplicate.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_studio_connect_scenario.py` |
| acceptance | `cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/studio-deduplicate.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5f3 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_connect_scenario.py` |
| checks | `cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5f3 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_connect_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_sources_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5f3 uv run --frozen ruff check .` |

## Questions

None. The paper's "to confirm" is answered above: no route.
