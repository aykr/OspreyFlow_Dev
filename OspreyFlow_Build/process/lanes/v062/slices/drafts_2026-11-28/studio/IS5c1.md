# Slice IS5c1 · IS5 · Screening lists on the GOV.UK tree: the deployment's lists as this dataset sees them, and subscribing by form (a draft)

**Status: a draft, not ruled.** Away drafting session, 28 November 2026 (D295, D297), branch `drafts/studio`, read at
`fa7861f67`. No row in `slices.tsv`. **Size S, one round.** It is `GOVUK_GAP.md` §3.2 `studio-screening-lists`, IS5c1. It is
the GOV.UK page only, and **a Default twin is owed**. **The row has no scenario** (`apps/pages/FUNCTIONS.yaml:72-78`,
scenario empty; the paper's "C2" is Scenario C's KYC row, `spec/08_ACCEPTANCE_SCENARIOS.md:680`, not this screen). So this
part writes Scenario SL first, from the React screen (decision 12; question 1).

- **Build id:** IS5.
- **Dial setting:** balanced.
- **Rounds limit:** 1.
- **After:** IS5b4 (stream S3's order; the Sources page links here).

## What exists today (re-read at `fa7861f67`)

- **The reads** (`OspreyFlow_Core/services/api/app.py`):
  - `GET /v1/datasets/{d}/screening-subscriptions` (:11119-11133) sits behind `ADD_INGEST_FILES` and the dataset's gate
    (404 `not_found` alike, :10612-10618). It answers `DatasetSubscriptions` (`packages/schemas/list_connector.py:179`).
    The lists go through `_subscribable` (:10974-10989), which drops the file's location and the failure's words.
  - `GET /v1/studio/screening-lists` (:10999-11011) sits behind `LOAD_SCREENING_LISTS`, deployment-wide. It answers
    `list[DeploymentList]` (`list_connector.py:99`), with failures in words. A person without the right gets 403
    `right_required` (:2768-2773).
- **The writes.** `PUT` and `DELETE /v1/datasets/{d}/screening-subscriptions/{list_id}` (:11136-11159, :11162-11182) sit
  behind `ADD_INGEST_FILES`, the Source author role and `NoLoadingAComposite`. An unknown list is 404 `not_found`, "There
  is no deployment-wide list of that id." (:10992-10996, :11151-11152). Both answer `DatasetSubscriptions`.
- **The React screen.** `apps/workspace/src/ingest/sources/ScreeningLists.tsx`:
  - "Screening lists" (:110) and its intro (:117);
  - "No screening list is imported for this deployment yet." (:149);
  - the columns List, Template, Version, Entries, Last import, Refreshed and This dataset, with Manage only for whoever may
    load lists (:153-161);
  - the table drawn from the subscriptions read (:149, :166);
  - a failure's own words only for whoever may load lists (`lastImport`, :64-66; `managed`, :74-75);
  - the subscribe checkbox "Subscribe this dataset to {name}" (:178), then "This dataset now reads {name}." or "no longer
    reads" (:185).

  Its keyboard cases are `apps/workspace/keyboard/sources-connectors.spec.ts:145` (subscribe), :157 (the list) and :367
  (unsubscribe).
- **The spec.** `spec/09_INGEST_STUDIO.md:1489-1495`: a dataset reads a deployment-wide list it subscribes to by id
  (Studio › Sources' *Screening lists*). "A refusal uses the same words as for a list that does not exist."

## What

1. **Scenario SL, first**, from the React screen.
2. **`/studio/screening-lists?case=…`**: id `studio-screening-lists`, `trees: ["govuk"]`, GET and POST, in GS0's frame with
   Sources as the open place. It is linked from IS5b1's Sources page ("Screening lists").
   - A GOV.UK table with React's columns, drawn from `DatasetSubscriptions`.
   - **Manage, and a failure's own words, appear only when `GET /v1/studio/screening-lists` answered 200** to this
     person. Otherwise the column is not drawn, and "Last import" says only that it failed. This is not a guess at the
     right: the read decides.
   - "This dataset" is Subscribed or Not subscribed, with a button each way: *Subscribe this dataset* or *Stop reading
     this list*. Each is a POST with `_csrf` and the list's id, then the `PUT` or `DELETE`, then a `303` with React's
     sentence in a banner.
3. **Refusals.** An unknown list is said in React's words, the same as a list that does not exist. A composite's refusal is
   in its words. The dataset's 403 and 404 use the frame's one sentence.
4. **The lists.** The path goes in `routes.yaml` and `pageList.ts`. The row's scenario becomes SL1 onward. Its route stays
   empty until IS5c2.

## Round 1's steps

Write Scenario SL, `test_govuk_screening_lists_scenario.py` and `test/govuk/screening-lists.test.ts`, red on main. Build
the page. Then the keyboard and scripts-off specs, and the checks.

## Acceptance test

- `OspreyFlow_Core/apps/pages/test/govuk/screening-lists.test.ts`: new, red on main.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_screening_lists_scenario.py`: new, red on main.
- `test/govuk/keyboard/screening-lists.spec.ts` and `test/govuk/scripts-off/screening-lists.spec.ts`: new.

The fake refuses as the routes do. Without `load_screening_lists` it answers 403 to the deployment read. The subscription
read has its own right and the dataset's gate. An unknown list is 404.

| # | Case | Expected | The planted fault that shows it red |
| --- | --- | --- | --- |
| SL1 | Two deployment lists (synthetic "Sanctions sample A", "Watch list B"), one subscribed | a table with React's seven columns, one row each, the subscribed one said | the subscription read from the deployment read |
| SL2 | No list imported | React's empty sentence and no table | — |
| SL3 | **Access control, the deployment read (rule 4):** a person with `add_ingest_files` but not `load_screening_lists` | no Manage column, and no failure's own words anywhere, even when a list failed; nothing of the deployment read in the page | Manage drawn from the person's rights rather than the read's 200 |
| SL4 | **Access control, the subscription read:** without `add_ingest_files`; a dataset not theirs; one that does not exist | one sentence, no list name, no count; the last two byte for byte alike | a list name in the refusal page |
| SL5 | Subscribe | one `PUT .../screening-subscriptions/<id>`, no body; 303; "This dataset now reads …" | `_csrf` sent to the Conduit |
| SL6 | Stop reading | one `DELETE`; 303; "This dataset no longer reads …" | — |
| SL7 | An unknown list id posted by hand | the same words as a list that does not exist; nothing else | the Conduit's detail with the id |
| SL8 | A composite dataset | its refusal in words; the buttons not offered after it | — |
| SL9 | `_csrf` missing | refused; nothing sent | — |
| SL10 | A failure of either read | an alert, never "No screening list is imported" | — |
| SL11 | Keyboard (rule 13): React's subscribe, list and unsubscribe cases | each by Tab and Enter | — |
| SL12 | Scripts off | the same by posting | — |

## Checks

GS0's list with `test_govuk_screening_lists_scenario.py` and `test_govuk_studio_sources_scenario.py` added. The full
command is in the row.

## Out of scope

- Importing, refreshing and scheduling a list, and a dataset's own list rows (IS5c2).
- Any Conduit change.

## Where a new scenario section goes

**Scenario SL goes directly after Scenario SN** (IS5b1's section, merged before this part in stream S3).

## Proposed `slices.tsv` row

| Column | Value |
| --- | --- |
| id | `IS5c1` |
| build | `IS5` |
| what | `Screening lists on the GOV.UK tree at /studio/screening-lists, scripts off and by keyboard: the deployment's lists as this dataset sees them (Manage and a failure's words only to whoever may load lists), and subscribing and stopping by form, with Scenario SL written first (GOVUK_GAP.md §3.2 IS5c1; D295, D297)` |
| after | `IS5b4` |
| track | `-` |
| branch | `lane/slice-IS5c1` |
| env | `full` |
| acceptance_files | `OspreyFlow_Core/apps/pages/test/govuk/screening-lists.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_screening_lists_scenario.py` |
| acceptance | `cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/screening-lists.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5c1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_screening_lists_scenario.py` |
| checks | `cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5c1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_screening_lists_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_sources_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5c1 uv run --frozen ruff check .` |

## Questions (answered (a); none is of the owner's kind)

1. **The scenario.** (a) **This part writes SL from the React screen**, as IS5a and IS3 did (decision 12 asks for a
   scenario before the page, not for the owner to write it). (b) Wait for the owner's C2. C2 is a different scenario (KYC
   screening of owners), so waiting would not supply this one.
2. **Its own path.** (a) **`/studio/screening-lists`**, the row's own route. (b) A query on `/studio/sources`: two rows
   would then share a route.
