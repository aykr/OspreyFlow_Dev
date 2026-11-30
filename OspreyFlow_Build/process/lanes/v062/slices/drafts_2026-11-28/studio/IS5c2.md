# Slice IS5c2 · IS5 · Screening lists managed on the GOV.UK tree: import a list from the ingest folder, refresh, schedule, and a dataset's own list rows, by form (a draft)

**Status: a draft, not ruled.** Away drafting session, 28 November 2026 (D295, D297), branch `drafts/studio`, read at
`fa7861f67`. No row in `slices.tsv`. **Size M, two rounds.** It is `GOVUK_GAP.md` §3.2 IS5c2 ("import upload and
schedule"). **Read against the code, an import is not an upload.** The list's file must already be in the ingest folder
(`DeploymentListInput.location`). So this part edits no `upload.ts` or `staging.ts`, and runs beside GG3e and GG4f2. It is
the GOV.UK page only, and **a Default twin is owed. It closes the `studio-screening-lists` row.**

- **Build id:** IS5.
- **Dial setting:** balanced.
- **Rounds limit:** 2.
- **After:** IS5c1.

## What exists today (re-read at `fa7861f67`)

- **Routes** (`OspreyFlow_Core/services/api/app.py`):
  - **Import a list.** `POST /v1/studio/screening-lists` (:11014-11037), behind `LOAD_SCREENING_LISTS`, 201
    `DeploymentList`. The body is `DeploymentListInput` (`packages/schemas/list_connector.py:74-96`, `extra="forbid"`):
    `name`, `template`, `location` (a file in the ingest folder, at most 400 characters), and `mapping`, required for the
    `blank` template only. `dataset` and `use` concern a real list admitted by the local exceptions file (rule 9). React
    never sends them, and neither does the page (question 2). It refuses with 422 `list_refused` (:11029-11032).
  - **Refresh.** `POST .../screening-lists/{id}/refresh` (:11040-11064) answers `ListImport` (`list_connector.py:125`).
    An unknown list is 404.
  - **Schedule.** `PUT .../screening-lists/{id}/schedule` (:11087-11116). The body is `ListScheduleInput`
    (`packages/schemas/monitoring.py:126-131`): `schedule`, or left out to stop it. It refuses with 422
    `schedule_refused`, and an unknown list is 404.
  - **A dataset's own list rows.** `GET /v1/datasets/{d}/reference-lists/offered` (:11193-11212, `EDIT_PIPELINES`) and
    `POST .../reference-lists/{list_id}/import` (:11215-11241, `ADD_INGEST_FILES`, `NoLoadingAComposite`). The body is
    `DatasetOwnListImportInput` (`list_connector.py:139-149`): `location`, plus `name` and `key_column` on the first
    import only. It refuses with 422 `source_not_offered`.
  - `GET .../screening-lists/{id}/imports` (:11067-11084) has no React client, so it is not needed for parity.
- **The React screen.** `apps/workspace/src/ingest/sources/ScreeningLists.tsx`:
  - *Import a list* (:113, on `load_screening_lists`), and the form "Import a list" (:304) with List name, Template, "File
    in the ingest folder" (:323) and the blank template's mapping fields (from :326);
  - "Still to give: …" (:355) and "Add and import" (:361);
  - the schedule form "Schedule {name}" (:380), "At (UK time)" (:404), "Refresh by hand only" (:416) and "Save schedule"
    (:419);
  - the own list form "Import rows for one of this dataset's lists" (from :425).

  Its keyboard cases are `apps/workspace/keyboard/sources-connectors.spec.ts:157` (a template import, scheduled), :195
  (the blank template), :223 (own list rows) and :380 (the schedule stopped).

## What

On IS5c1's page, for whoever's deployment read answered 200:
1. ***Import a list*** at `?…&import=1`: GOV.UK fields with React's labels, the template as radios, and the blank
   template's mapping fieldset shown with the template. With scripts off, a template is chosen first, then Continue
   redraws the form with its fields. "Still to give" is said as an error summary when fields are missing, and nothing is
   sent then. The POST sends exactly `{name, template, location, mapping}`. Then a `303` with a banner naming the list
   and its entries.
2. ***Refresh now*** per row, as a POST, then a `303` with the import's outcome in words.
3. ***Schedule*** per row at `?…&schedule=<id>`: Refresh every day or week, On (a weekday), At (UK time), *Save schedule*,
   and *Refresh by hand only*, which sends `{}`, the schedule left out. Refusals are in `schedule_refused`'s words.
4. ***Import rows for one of this dataset's lists***: the offered lists as radios, a file of the dataset's
   (`GET /v1/datasets/{d}/source-files`), and the first-import fields. The POST sends exactly
   `DatasetOwnListImportInput`.
5. **The row's route becomes `/studio/screening-lists`.**

## Round 1's steps

Add SL's management rows and the tests, red on IS5c1's tip. Build import and refresh first, then schedule and own rows
(round 2 if needed). Then the checks.

## Acceptance test

- `OspreyFlow_Core/apps/pages/test/govuk/screening-lists-manage.test.ts`: new, red.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_screening_lists_scenario.py`: changed, which also requires the route.
- The keyboard and scripts-off specs gain the four flows.

The fake is `extra="forbid"` as each body is, and refuses as the routes do. **Every fixture list is synthetic**, a file
named under the in-repo fixtures (rule 9).

| # | Case | Expected | The planted fault that shows it red |
| --- | --- | --- | --- |
| SL13 | Import a template list (synthetic `lists/sample_sanctions.csv`) | one `POST` with exactly `name`, `template`, `location`; 201; the banner names it | `dataset` or `use` sent |
| SL14 | The blank template with no mapping | "Still to give: …" in React's words; nothing sent | the post made and refused by the Conduit instead |
| SL15 | `list_refused` | its detail in an error summary; the form kept | — |
| SL16 | Refresh | `POST .../refresh`; 303; the outcome in words | — |
| SL17 | Schedule weekly on Monday at 06:00, then by hand only | `PUT` with the schedule, then `PUT` with `{}` | `{"schedule": null}` sent where React sends none |
| SL18 | `schedule_refused` | its words; nothing changed | — |
| SL19 | Own list rows, first import | `POST .../reference-lists/<id>/import` with `location`, `name`, `key_column` | — |
| SL20 | **Access control, every read and write (rule 4):** without `load_screening_lists`, the import, refresh and schedule controls are not drawn and forged posts are refused by the Conduit and said; without `edit_pipelines` the offered lists are not shown; a dataset not theirs and one that does not exist read alike | a forged post skipped by the page's guess |
| SL21 | An unknown list's refresh or schedule | the same words as a list that does not exist | — |
| SL22 | `_csrf` missing on each form | refused; nothing sent | — |
| SL23 | Keyboard (rule 13): React's four cases | each by Tab, Space and Enter | — |
| SL24 | Scripts off | each by posting, the template chosen before its fields | — |
| SL25 | The row | route `/studio/screening-lists`, listed once | — |

## Checks

IS5c1's list. The full command is in the row.

## Out of scope

- The imports history (`/imports`, no React client).
- Uploading a list's file.
- A real list or the real-data exceptions file (rule 9).
- Any Conduit change.

## Where a new scenario section goes

None. Rows are added to Scenario SL.

## Proposed `slices.tsv` row

| Column | Value |
| --- | --- |
| id | `IS5c2` |
| build | `IS5` |
| what | `Screening lists managed on the GOV.UK tree, scripts off and by keyboard: import a list from the ingest folder (the blank template's mapping included), refresh, schedule or by hand only, and a dataset's own list rows, by form; closes the studio-screening-lists row (GOVUK_GAP.md §3.2 IS5c2, read against the code; D295, D297)` |
| after | `IS5c1` |
| track | `-` |
| branch | `lane/slice-IS5c2` |
| env | `full` |
| acceptance_files | `OspreyFlow_Core/apps/pages/test/govuk/screening-lists-manage.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_screening_lists_scenario.py` |
| acceptance | `cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/screening-lists-manage.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5c2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_screening_lists_scenario.py` |
| checks | `cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5c2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_screening_lists_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_sources_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5c2 uv run --frozen ruff check .` |

## Questions (answered (a); none is of the owner's kind)

1. **Upload.** (a) **None: the file is named in the ingest folder, as React's form names it.** (b) An upload: a new
   function, beyond parity.
2. **`dataset` and `use`.** (a) **Not offered and not sent**, as React does. They concern a real list (rule 9), which is
   the operator's, by the command line. (b) Fields on the form: that would put real data a click away, so not proposed.
