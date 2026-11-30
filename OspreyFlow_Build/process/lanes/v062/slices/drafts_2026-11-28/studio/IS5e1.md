# Slice IS5e1 · IS5 · Publish on the GOV.UK tree: Deploy as vN, Deploy and run now, and Run now, by form (a draft)

**Status: a draft, not ruled.** Away drafting session, 28 November 2026 (D295, D297), branch `drafts/studio`, read at
`fa7861f67`. No row in `slices.tsv`. **Size M, one or two rounds.** It is `GOVUK_GAP.md` §3.2 `studio-publish`, IS5e1. It is
the GOV.UK page only, and **a Default twin is owed**.

- **Build id:** IS5.
- **Dial setting:** balanced.
- **Rounds limit:** 2.
- **After:** CK1 (stream S4's order, and its pipeline chooser, which this page reuses).

## What exists today (re-read at `fa7861f67`)

- **Deploy.** `POST /v1/investigations/{id}/ingest/recipes/{rid}/publish` (`publish_studio_recipe`,
  `OspreyFlow_Core/services/api/app.py:14195-14307`).
  - It sits behind `PUBLISH_PIPELINES`, the Source approver role (`publish_pipelines`, :2795-2799) and
    `NoLoadingInACompositeCase`.
  - The body is `PublishRecipeInput` (`packages/schemas/ingest.py:824-833`): three optional schedule fields, which the page
    sends empty. It answers `StudioRecipeDraft`. It is synchronous: it writes the YAML and commits.
  - Refusals:
    - 422 `pipeline_invalid` (:14236-14239), `pipeline_not_runnable` (:14241-14245), `recipe_not_mapped`
      (:14259-14267) and `pack_not_composed` (:14274-14276);
    - 409 `studio_recipe_not_verified` (:4094-4098) and `studio_recipe_not_a_draft` (:4067-4071).
- **Run.** `POST .../run` (`run_studio_recipe`, :14474 onward).
  - It sits behind `RUN_PIPELINES`, the Loader role (`run_pipelines`) and `RunnableStudioRecipeDep` (:3135-3147).
  - The body is `RunRecipeInput` (`ingest.py:864-872`): an optional `source_location`, which the page sends empty, so the
    run repeats against the file Test checked.
  - It answers `LoadReportView` (`ingest.py:1281`) or `PipelineRunReportView` (:1424), **synchronously**.
  - Refusals: `recipe_not_runnable` (:4112-4117), `source_above_clearance` (:4034-4040) and `studio_recipe_not_verified`.
- **The React screen.** `apps/workspace/src/ingest/publish/PublishScreen.tsx`:
  - "Deploying commits a version; it does not run it or schedule it." (:400-401);
  - "Deploy as v{n}" (:481-483), "Deploy and run now" (:486-488, needing `publish_pipelines` and `run_pipelines`) and
    "Run now" (:505-513);
  - "Runs on the file Test checked …" (:472-474);
  - the refusal words (:146-157). There is no confirmation.

  Its keyboard cases are `apps/workspace/keyboard/ingest-studio.spec.ts:293`, :305 ("Deploy and run now"), :502 and :549.
- **The spec.** `spec/09_INGEST_STUDIO.md:139-140`: Publish is *Deploy as vN*, "which commits a version and **neither runs
  nor schedules it**". :1004: "**Verify must pass before publish.**"

## What

1. **Scenario PB, first**, from the React screen.
2. **`/studio/publish?case=…[&pipeline=<id>]`**: id `studio-publish`, `trees: ["govuk"]`, GET and POST, in GS0's frame.
   With no pipeline it shows CK1's chooser. With one, it reads the draft (`GET …/recipes/{rid}`, `app.py:13625`, the read IS5f1 uses) and
   draws React's words and three buttons, each a POST form with `_csrf`:
   - *Deploy as v{n}* (`action=deploy`): the publish, with `{}`;
   - *Deploy and run now* (`action=deploy-run`): the publish, then the run. If the publish is refused, nothing is run, and
     the page says which step stopped;
   - *Run now* (`action=run`): the run, with `{}`.

   After each, a `303` to the page with a banner: the version deployed, or the run's outcome in words (rows read, loaded
   and held), from the report.
3. **Rights.** Each button is a real disabled control with `whyNot`'s sentence when the right is missing. Deploy and run
   now needs both rights.
4. **Refusals.** Each code is React's sentence. "Not verified" links to Verify once IS5g1 lands, and is plain words
   before. A 403 or 404 on the recipe gives the frame's one sentence.

## Round 1's steps

Write Scenario PB, `test_govuk_studio_publish_scenario.py` and `test/govuk/studio-publish.test.ts`, red on main. Build the
three actions. Then the keyboard and scripts-off specs, and the checks.

## Acceptance test

- `OspreyFlow_Core/apps/pages/test/govuk/studio-publish.test.ts`: new, red on main.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_studio_publish_scenario.py`: new, red on main.
- `test/govuk/keyboard/studio-publish.spec.ts` and `test/govuk/scripts-off/studio-publish.spec.ts`: new.

The fake refuses as the routes do, in order: the right, then the role, then the case, then the composite, then the
recipe, then `studio_recipe_not_verified`, then each 422.

| # | Case | Expected | The planted fault that shows it red |
| --- | --- | --- | --- |
| PB1 | A verified draft at v3 (synthetic) | React's words and three buttons | "Deploy" said to schedule or run |
| PB2 | Deploy | one `POST .../publish` with `{}`; 303; "Deployed as v3" | a schedule sent |
| PB3 | Deploy and run now | publish then run, in that order; one banner naming both | the run sent before the publish's answer |
| PB4 | Deploy refused (409 `studio_recipe_not_verified`) in Deploy and run now | React's sentence; **no run sent**; the banner names the step that stopped | the run sent anyway |
| PB5 | Run now | one `POST .../run` with `{}`; the outcome in words | `source_location` sent |
| PB6 | `source_above_clearance` | React's sentence, naming no marking above the reader's | the marking named |
| PB7 | Each 422 code | its React sentence | — |
| PB8 | **Access control, every read and write (rule 4):** the draft read and the three writes, as a person without `publish_pipelines` (Deploy disabled, with the reason), without `run_pipelines` (Run disabled), for a recipe of another unit and an unknown one | disabled with reasons; forged posts refused and said; unknown and forbidden alike | Deploy and run now offered with one right |
| PB9 | `_csrf` missing | refused; nothing sent | — |
| PB10 | Keyboard (rule 13): React's four cases | each by Tab and Enter | — |
| PB11 | Scripts off | each by posting | — |

## Checks

GS0's list with `test_govuk_studio_publish_scenario.py` added. The full command is in the row.

## Out of scope

- The schedule (IS5e2) and *Reopen for editing* (IS5e3).
- The runs grid (IS5d1).
- "Use it only" (X4: for the owner).
- Any Conduit change.

## Where a new scenario section goes

**Scenario PB goes directly after Scenario CH** (CK1's, merged before this part in stream S4).

## Proposed `slices.tsv` row

| Column | Value |
| --- | --- |
| id | `IS5e1` |
| build | `IS5` |
| what | `Publish on the GOV.UK tree at /studio/publish, scripts off and by keyboard: Deploy as vN, Deploy and run now (no run when the deploy is refused) and Run now by form, the outcome in words, with Scenario PB written first (GOVUK_GAP.md §3.2 IS5e1; D295, D297)` |
| after | `CK1` |
| track | `-` |
| branch | `lane/slice-IS5e1` |
| env | `full` |
| acceptance_files | `OspreyFlow_Core/apps/pages/test/govuk/studio-publish.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_studio_publish_scenario.py` |
| acceptance | `cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/studio-publish.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5e1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_publish_scenario.py` |
| checks | `cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5e1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_publish_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_load_rules_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5e1 uv run --frozen ruff check .` |

## Questions (answered (a); none is of the owner's kind)

1. **A long run, with scripts off.** The run route is synchronous. (a) **The page waits for it, as React's screen does**,
   and the front proxy's timeout is the deployment's. A run that outlasts it is said as one that could not be confirmed,
   and the Runs grid (IS5d1) shows its outcome. (b) A job and a polling page: a Conduit change, beyond parity.
2. **Confirmation.** (a) **None, as React.** A deploy commits a version, which Reopen undoes for the next draft, and a run
   is what the person asked for. (b) A confirmation page.
