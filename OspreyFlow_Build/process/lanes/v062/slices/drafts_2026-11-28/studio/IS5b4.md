# Slice IS5b4 · IS5 · Register a source on the GOV.UK tree, step by step by form, and *Add files* to the case from Sources (a draft)

**Status: a draft, not ruled.** Away drafting session, 28 November 2026 (D295, D297), branch `drafts/studio`, read at
`fa7861f67`. No row in `slices.tsv`. **Size M, two rounds.** `GOVUK_GAP.md` §3.2 names IS5b4 "adding files, multipart, on
`studio.ts:544-560`'s pattern". **Read against the code, it is different** (question 1):
- React's *Add files* on Sources is the case's **documents** upload (`apps/workspace/src/content/AddFiles.tsx:28-39`,
  `POST /v1/investigations/{id}/documents`), which is GG3e's (cut).
- *Register a source* takes a file **already in the dataset's folder** (`GET /v1/datasets/{d}/source-files`), or a
  connection's read. It is a JSON post, with no upload.

So this part uploads nothing and edits no `upload.ts` or `staging.ts`. It is the GOV.UK page only, and **a Default twin is
owed. It closes the `studio-sources` row.**

- **Build id:** IS5.
- **Dial setting:** balanced.
- **Rounds limit:** 2.
- **After:** IS5b3 (the governance macro) and GG3e (the add-a-file form this page links to).

## What exists today (re-read at `fa7861f67`)

- **Registering.** `POST /v1/datasets/{d}/sources` (`register_dataset_source`, `OspreyFlow_Core/services/api/app.py`
  :12620-12691), 201 `SourceTable`.
  - It sits behind `ADD_INGEST_FILES`, `NoLoadingAComposite` and the dataset's gate.
  - The body is `RegisterSourceInput` (`packages/schemas/sources.py:637-652`): `connection_id`, `name` (1 to 200
    characters), `location`, `connector_profile` (default `generic-csv`), `handling`, `legal_basis`, `refresh`, and `read`
    for a `sql`, `api`, `json`, `s3` or `athena` connection (`SqlRead` :464, `ApiRead` :481, `JsonRead` :498, `S3Read`
    :515, `AthenaRead` :531).
  - Refusals:
    - 404 `not_found`, "There is no such connection." (:12734-12738);
    - 422 `source_not_offered` (:12664-12671);
    - 409 `source_already_registered` (:12677-12684);
    - 422 `refresh_needs_a_key` (:10785-10798);
    - for a connector read: 422 `read_needed` (:12773-12778), `source_name_refused` (:12783-12786), and `read_refused` or
      `read_over_cap` (:12741-12756). An administrator gets the read's detail; others get fixed words.
- **What the form offers.**
  - The connections: `GET /v1/ingest/connections` (:10825, `ADD_INGEST_FILES`).
  - The dataset's files: `GET /v1/datasets/{d}/source-files` (:10948-10964, `ADD_INGEST_FILES`, `IngestSourceListing`).
  - The scheme: `GET /v1/handling-scheme` (:13189).
- **The React wizard.** `apps/workspace/src/ingest/sources/RegisterSourceWizard.tsx`:
  - "Register a source" (:142);
  - the steps "Connection", "File" and "Governance and refresh" (:17), or "What to read" for a connector (:18);
  - each connector's read fields (:172-230), shaped by `readOf` (:47-64);
  - Next, Back and Register (:288-295);
  - "Every file of this dataset is registered already, or there are none in its folder yet." (:271);
  - the refusal shown as its message (:135).

  Its keyboard cases are `apps/workspace/keyboard/ingest-studio.spec.ts:127` ("a source is registered by keyboard,
  through every step") and `sources-connectors.spec.ts:239`, :299, :312, :327, :341 and :353.
- **Add files.** `SourcesTab.tsx:141-151` shows `AddFiles`, the documents upload with its marking and legal basis. GG3e
  builds that as a GOV.UK form on the documents page (`slices/GG3e.md`, question 2 (a): `GET /cases/document?case=…&add=1`).

## What

1. **Register a source, as steps** on `/studio/sources?case=…&register=1`. Each step is a form whose earlier answers
   travel as hidden fields; it is a small JSON, so nothing is held on the server.
   - **Step 1, Connection:** radios of the person's connections, or "A file in this dataset's folder".
   - **Step 2, File:** radios of the folder's files not yet registered, or React's empty sentence. **Or What to read:** the
     connector's own fields, labelled with React's words.
   - **Step 3, Governance and refresh:** IS5b3's macro, and the name.
   - **Register:** a summary list of the answers, each with a *Change* link to its step, then one `POST` of exactly
     `RegisterSourceInput`, then a `303` to the new source's page (IS5b2), with a banner.

   Back is a link to the previous step, carrying the answers. Each refusal is in an error summary on the step it belongs to.
2. ***Add files to the case*** on the Sources page is a link to GG3e's form (`/cases/document?case=…&add=1`), with React's
   heading words. One file a post, as GG3e's question 1 (a), with "Add another file" after each.
3. **The row.** `studio-sources`' route becomes `/studio/sources`, and its scenario ids SN1 onward. B1 to B13 stay
   Scenario B's (decision 12: they are the ingest rows).

## Round 1's steps

Add SN's registration rows and the tests, red on IS5b3's tip. Build the steps, the post and the link. Run the checks.
**Round 2, if needed:** the connector branches (`sql`, `api`, `json`, `s3`, `athena`) and their refusals.

## Acceptance test

- `OspreyFlow_Core/apps/pages/test/govuk/studio-source-register.test.ts`: new, red.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_studio_sources_scenario.py`: changed, which also requires the row's
  route.
- The keyboard and scripts-off specs gain the walk through every step.

The fake refuses as the route does, in its order: the right, then the dataset's gate, then the composite, then the
connection, then the location offered, then already registered, then the read.

| # | Case | Expected | The planted fault that shows it red |
| --- | --- | --- | --- |
| SN33 | A file source (synthetic `calls_2026.csv`) through every step | one `POST` with exactly the answers; 303 to the new source's page | a field the steps did not ask, sent |
| SN34 | Every file already registered | React's empty sentence on step 2, with no Next | an empty radio list |
| SN35 | A SQL connection: table and columns | `read: {"kind":"sql","table":…,"columns":[…]}` shaped as `readOf` shapes it | columns sent as one string |
| SN36 | Back from step 3 | step 2 with its answer kept | answers lost |
| SN37 | `source_already_registered`, `source_not_offered`, `refresh_needs_a_key` | each in an error summary on its step, the answers kept, nothing written | a refusal shown on the wrong step |
| SN38 | `read_refused` to a non-administrator | the route's fixed words only | the administrator's detail shown to everyone |
| SN39 | **Access control, every read and the write (rule 4):** connections, files and the scheme, read as a person without `add_ingest_files`, for a dataset not theirs and one that does not exist; a forged registration | one sentence, no connection name, no file name and no count; unknown and forbidden alike; the forged post refused by the Conduit | a file list shown before the gate |
| SN40 | A composite dataset | its refusal in words; no step offered after it | — |
| SN41 | A hidden field tampered with (another dataset's connection) | the Conduit's refusal said; nothing else | the page trusting the hidden dataset id, not the case's |
| SN42 | *Add files to the case* | a link to `/cases/document?case=…&add=1` | — |
| SN43 | `_csrf` missing | refused; nothing sent | — |
| SN44 | Keyboard (rule 13): React's register case, and the six connector cases | each step by Tab and Enter, Space on a radio | — |
| SN45 | Scripts off | every step by posting | — |
| SN46 | The row | `studio-sources` route `/studio/sources`, listed once; HP9 green | — |

## Checks

IS5b1's list. The full command is in the row.

## Out of scope

- Uploading a data file into the dataset's folder (Connect's *Choose file*, IS5f1).
- The documents upload itself (GG3e).
- Connections' administration (Admin, AD3k).
- Any Conduit change.

## Where a new scenario section goes

None. Rows are added to Scenario SN.

## Proposed `slices.tsv` row

| Column | Value |
| --- | --- |
| id | `IS5b4` |
| build | `IS5` |
| what | `Register a source on the GOV.UK tree as steps by form (connection, file or what to read, governance and refresh, then a summary and Register), scripts off and by keyboard, and Add files linked to GG3e's form; closes the studio-sources row (GOVUK_GAP.md §3.2 IS5b4, read against the code; D295, D297)` |
| after | `IS5b3,GG3e` |
| track | `-` |
| branch | `lane/slice-IS5b4` |
| env | `full` |
| acceptance_files | `OspreyFlow_Core/apps/pages/test/govuk/studio-source-register.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_studio_sources_scenario.py` |
| acceptance | `cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/studio-source-register.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5b4 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_sources_scenario.py` |
| checks | `cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5b4 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_sources_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5b4 uv run --frozen ruff check .` |

## Questions (answered (a); none is of the owner's kind)

1. **What IS5b4 is.** (a) **Registration and a link to GG3e's form**, as read from the code above. (b) The paper's
   multipart part. That would build a second documents upload beside GG3e's.
2. **Where the steps' answers are kept.** (a) **In hidden fields**: small, not secret, and re-judged by the Conduit.
   (b) In `staging.ts`: not needed for a few strings.
