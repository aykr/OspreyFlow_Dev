# Slice IS5f2 · IS5 · Profile on the GOV.UK tree: a pipeline draft's source profiled for the reader, read-only, scripts off (a draft)

**Status: a draft, not ruled.** Away drafting session, 28 November 2026 (D295, D297), branch `drafts/studio`, read at
`fa7861f67`. No row in `slices.tsv`. **Size S, one round.** It is `GOVUK_GAP.md` §3.2, IS5f2. It is the GOV.UK page only, and
**a Default twin is owed**.

- **Build id:** IS5.
- **Dial setting:** balanced.
- **Rounds limit:** 1.
- **After:** IS5f1.

## What exists today (re-read at `fa7861f67`)

- **The route.** `GET /v1/investigations/{id}/ingest/recipes/{rid}/profile` (`get_studio_recipe_profile`,
  `OspreyFlow_Core/services/api/app.py:13694-13712`).
  - It sits behind `EDIT_PIPELINES`, `InvestigationViewerDep` and `AuthorizedStudioRecipeDep`. That last dependency makes
    an unknown recipe and one of another unit one `StudioRecipeNotFoundError`, audited `access_denied` (:3104-3127).
  - It reads the sample inline (`profile_recipe_source`, not a job) and answers `SourceProfile`.
  - It refuses with 409 `recipe_not_ready_for_profile` (:4074-4081), and with `connector_not_available`,
    `source_unreadable` and `source_handling_incomplete`.
- **The React screen.** `apps/workspace/src/ingest/ProfileScreen.tsx`:
  - "Profile — {label}" (:189-191) and "Profiling the source…" (:194);
  - the columns Field, Inferred type, Nulls / distinct, Sample values and Pattern matches (:109-159);
  - the masked notice, "… shown shape-masked — letters as A, digits as #" (:219-233);
  - "What will hurt later" (:240-246);
  - "← Back to the pipeline" (:188);
  - `ERROR_MESSAGES` (:50-57), one sentence for each refusal above.

  Its keyboard case is `apps/workspace/keyboard/ingest-studio.spec.ts:217-227`.
- **The spec.** `spec/09_INGEST_STUDIO.md:602-604`: "Profile. Automatic, and the studio does not let you map until it has
  run."

## What

1. **`/studio/connect?case=…&pipeline=<id>&step=profile`**, on IS5f1's module. It shows "Profile — {label}" in GS0's
   frame:
   - a GOV.UK table with React's five columns, with sample values as the route sends them (masked by the route, never by
     the page) and the masked notice in React's words when `values_masked` is set;
   - the anomalies as a list under "What will hurt later";
   - "Back to Connect" as a link.
2. **IS5f1's *Continue to Profile*** link is drawn now, when `ready_for_profile`.
3. **Each refusal** is its React sentence in an error summary, with a link back to Connect. A 403 or 404 gives the frame's
   one sentence.

## Round 1's steps

Add CN's profile rows and the tests, red on IS5f1's tip. Build the step. Run the checks.

## Acceptance test

- `OspreyFlow_Core/apps/pages/test/govuk/studio-profile.test.ts`: new, red.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_studio_connect_scenario.py`: changed.
- The keyboard and scripts-off specs gain the step.

| # | Case | Expected | The planted fault that shows it red |
| --- | --- | --- | --- |
| CN15 | A profiled source of three columns (synthetic) | the table with five column headers and a row header per field | a column dropped |
| CN16 | `values_masked` | the notice in React's words; the values as sent, and no other values in the page | the page "unmasking" by reading the file itself |
| CN17 | 409 `recipe_not_ready_for_profile` | React's sentence and the link back | the 409 said as "try again" |
| CN18 | `source_unreadable`, `connector_not_available`, `source_handling_incomplete` | each React sentence | — |
| CN19 | **Access control (rule 4):** without `edit_pipelines`; a case not theirs; a recipe of another unit; an unknown recipe | one sentence; the last two byte for byte alike but for the nonce | the recipe's label in the refusal |
| CN20 | A body missing a required `SourceProfile` field | "could not be read" | each field removed in turn |
| CN21 | Keyboard (rule 13): React's case | Continue to Profile, read the table, Back to Connect | — |
| CN22 | Scripts off | the same | — |

## Checks

IS5f1's list. The full command is in the row.

## Out of scope

- Mapping (S2's IS4m).
- Re-profiling a registered source (IS5b2's).
- Any Conduit change.

## Where a new scenario section goes

None. Rows are added to Scenario CN.

## Proposed `slices.tsv` row

| Column | Value |
| --- | --- |
| id | `IS5f2` |
| build | `IS5` |
| what | `Profile on the GOV.UK tree, scripts off and by keyboard: a pipeline draft's source profiled for the reader as a table, masked values said, what will hurt later, each refusal in words (GOVUK_GAP.md §3.2 IS5f2; D295, D297)` |
| after | `IS5f1` |
| track | `-` |
| branch | `lane/slice-IS5f2` |
| env | `full` |
| acceptance_files | `OspreyFlow_Core/apps/pages/test/govuk/studio-profile.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_studio_connect_scenario.py` |
| acceptance | `cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/studio-profile.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5f2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_connect_scenario.py` |
| checks | `cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5f2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_connect_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_sources_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5f2 uv run --frozen ruff check .` |

## Questions

None.
