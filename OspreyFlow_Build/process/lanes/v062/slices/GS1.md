# Slice GS1 · IS2 · The Model step on the GOV.UK tree, scripts off and by keyboard: the draft's and the live model's types, and open, save and discard (a draft)

**Status: a draft, not ruled.** Away drafting session, 28 November 2026 (D295, D297), branch `drafts/studio`, read at
`fa7861f67`. No row in `slices.tsv`. **Size M, one or two rounds.** `GOVUK_GAP.md` §3.2 GS1 and §6. It is the GOV.UK page
only, and no twin is owed. **It closes the `studio-model-text` row.** The proposals are IS2d. Make-live, versions and
reference lists are plan scope (X6), listed for the owner in INDEX.md.

- **Build id:** IS2.
- **Dial setting:** balanced.
- **Rounds limit:** 2.
- **After:** GS2 (the stream's order: GS0 → GS3 → GS2 → GS1).

## What exists today (re-read at `fa7861f67`)

- **The page.** `OspreyFlow_Core/apps/pages/server/model.ts:346-354` (`studioModel`, id `studio-model-text`, GET and POST,
  no `trees`).
  - It reads `GET /v1/datasets/{id}/model` (`model.ts:90`, :137; `services/api/app.py:11949`, behind
    `edit_target_model`).
  - It opens a draft with `POST .../model/draft` (`model.ts:271`; `app.py:11959`), saves with `PUT .../model/draft` and
    the version and revision (`model.ts:326`; `app.py:11972`), and discards with `DELETE` and `expected_version` and
    `expected_revision` (`model.ts:293`; `app.py:12002`).
  - Only the draft's creator is offered the forms (`Frame.meId`, `studio.ts:90-91`). Its words are
    `server/views/modelWords.ts`, and its template `tree-default/studio/model.njk`.
- **Its scenario.** MS1 to MS19 (`spec/08_ACCEPTANCE_SCENARIOS.md:742-760`), all "Default".
  `tests/glass_trees/test_model_step_scenario.py` is red on another tree (:201-202) and on a route (:270, :357).
  `studio-model-proposals` borrows the MS ids (`apps/pages/FUNCTIONS.yaml:34-40`); IS2d gives it its own. The keyboard
  spec is `apps/pages/keyboard/studio-model.spec.ts`.
- **The proposals link** on this page goes to the workspace (`modelWords.ts:141`, `proposalsHref`). That stays until IS2d.

## What

1. `studioModel` names both trees. `tree-govuk/studio/model.njk` extends GS0's frame:
   - the draft's and the live model's types as two GOV.UK tables;
   - open, save and discard as forms, with the hidden version, revision, case and `_csrf`;
   - the save form's fields labelled and prefilled;
   - a stale copy said in an error summary, with what was typed kept.

   `MODEL_WORDS` is unchanged.
2. `/studio/model` at the end of `routes.yaml`. **The `studio-model-text` row's route becomes `/studio/model`.**
3. MS1 to MS19's Tree column becomes "Default, GOV.UK". The model-step scenario test now requires the route for
   `studio-model-text` only, and an empty route for `studio-model-proposals` until IS2d.
4. Through F1, the GOV.UK Model tab now opens this page, and GS2's DM10 words become a link.

## Round 1's steps

Write the GOV.UK tests and edit the MS rows, red first. Then the template, `trees`, the route and the scenario test's
checks, each with its planted fault. Then the checks.

## Acceptance test

- `OspreyFlow_Core/apps/pages/test/govuk/model-step.test.ts`: new, red on main.
- `test/govuk/keyboard/studio-model.spec.ts` and `test/govuk/scripts-off/studio-model.spec.ts`: new.
- `OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py`: changed.

The fake Conduit is the Default suite's (MS18). It refuses no bearer, no right, an unknown dataset, no version, an unusable
version, an unknown field, a stale version and another person's draft (the creator check first, then the version), and
grants only a creator's current version.

| # | Case | Expected on the GOV.UK app | The planted fault that shows it red |
| --- | --- | --- | --- |
| 1 | MS1: the tables | the draft's and the live model's types, each with a caption, column headers and row headers; a property's indexed flag in words | a table with no caption |
| 2 | MS9 and MS10: save and discard | the version and revision in hidden fields and sent as read; a stale copy is refused and said, with the typed text kept | the version read again by the page before the save |
| 3 | MS11: another's draft | no form; who holds it is said; a forged post is refused by the Conduit and its words shown with none of the draft's content | the forms shown by case level, not by creator |
| 4 | **Access control, every read and write (MS12, MS16):** the model read, open, save, discard and the frame's reads | asked as the person; no right, a dataset not theirs, one the Conduit no longer opens and one that does not exist give one sentence and nothing of the model, the unknown and forbidden pages alike byte for byte but for the nonce | the model's id echoed in the refusal |
| 5 | MS13: failures | an alert, never an empty model or "no draft" | — |
| 6 | MS14, MS15 and MS17 | forms with labelled fields and tokens; "Pipeline", never "recipe"; never "target model"; no handler | — |
| 7 | The places | the GOV.UK Model tab is `/studio/model?case=…` with `aria-current` here; `opensModel` is null on this tree | a tab still going to the workspace |
| 8 | DM10 on the GOV.UK tree | the Model words are now a link to this page | — |
| 9 | Keyboard (rule 13) | open, edit, save and discard by keyboard, and the help | — |
| 10 | Scripts off | the same with JavaScript disabled | — |
| 11 | The Default tree | unchanged and green | — |

## Checks

GS0's list, with the environment path named for GS1. The full command is in the row.

## Out of scope

- The proposals (IS2d).
- Make-live, versions, revert and reference lists (IS2c1 and IS2c2, X6: for the owner).
- Types per dataset (X7).
- Any Conduit or Default change.

## Where a new scenario section goes

None. GS1 edits Scenario MS's rows in place.

## Proposed `slices.tsv` row

| Column | Value |
| --- | --- |
| id | `GS1` |
| build | `IS2` |
| what | `The Studio's Model step on the GOV.UK tree, scripts off and by keyboard: the draft's and the live model's types, open, save and discard with the expected version and revision; closes the studio-model-text row (GOVUK_GAP.md §3.2 GS1; D295, D297)` |
| after | `GS2` |
| track | `-` |
| branch | `lane/slice-GS1` |
| env | `full` |
| acceptance_files | `OspreyFlow_Core/apps/pages/test/govuk/model-step.test.ts,OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py` |
| acceptance | `cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/model-step.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/GS1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py` |
| checks | `cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/GS1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/GS1 uv run --frozen ruff check .` |

## Questions

None. Every choice follows GS0's.

## The proposed row as `slices.tsv` takes it (one tab-separated line; copied by the away build session, slices.tsv not edited)

```
GS1	IS2	The Studio's Model step on the GOV.UK tree, scripts off and by keyboard: the draft's and the live model's types, open, save and discard with the expected version and revision; closes the studio-model-text row (GOVUK_GAP.md §3.2 GS1; D295, D297)	GS2	-	lane/slice-GS1	full	OspreyFlow_Core/apps/pages/test/govuk/model-step.test.ts,OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/model-step.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/GS1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/GS1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/GS1 uv run --frozen ruff check .
```
