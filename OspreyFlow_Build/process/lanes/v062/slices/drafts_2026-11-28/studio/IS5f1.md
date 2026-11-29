# Slice IS5f1 · IS5 · Connect on the GOV.UK tree: a pipeline draft's connector, source, handling marking and legal basis by form, with the rights tip and a file upload (a draft)

**Status: a draft, not ruled.** Away drafting session, 28 November 2026 (D295, D297), branch `drafts/studio`, read at
`fa7861f67`. No row in `slices.tsv`. **Size M, two rounds**: round 1 is the form, round 2 the upload. It is `GOVUK_GAP.md`
§3.2 `studio-connect`, IS5f1. It is the GOV.UK page only, and **a Default twin is owed**. "The pages carry the rights tip on
Connect" is settled (`process/lanes/v062/RULINGS.md:886`, 20 November).

- **Build id:** IS5.
- **Dial setting:** balanced.
- **Rounds limit:** 2.
- **After:**
  - IS5c2 (stream S3's order);
  - GG4d (`PATCH` in `apps/pages/server/conduit.ts`, as IS5b3);
  - GG3e (the page-side streaming of an upload into the Conduit, GG3e's question 3; **that question is with the owner**,
    and round 2 waits for his answer to it).

## What exists today (re-read at `fa7861f67`)

- **Routes** (`OspreyFlow_Core/services/api/app.py`):
  - `GET /v1/ingest/connectors` (:10599) is signed-in only and answers the catalogue.
  - `GET /v1/investigations/{id}/ingest/source-files` (:13219-13227) sits behind `ADD_INGEST_FILES` and the Source author
    role. It answers `IngestSourceListing`, the files already on the server, and is audited.
  - `POST .../ingest/source-files?name=` (`upload_ingest_source_file`, :13262-13300), 201:
    - it sits behind `ADD_INGEST_FILES`, `NoLoadingInACompositeCase`, the case's Editor gate and the Source author role;
    - **the raw body is streamed** (`request.stream()`);
    - a declared length over the cap is refused before a byte is read, with 413;
    - its other refusals are `_UPLOAD_REFUSAL_STATUS` (:13252-13259): 400, 415, 409, 413 and 503, each with a `detail`
      sentence;
    - the cap is `max_upload_bytes()`, 512 MiB by default (`services/api/ingest_sources.py:221-230`).
  - `POST .../ingest/recipes` (`create_studio_recipe_draft`, :13324-13331) sits behind `EDIT_PIPELINES`,
    `NoLoadingInACompositeCase` and the Source author role. `PATCH .../ingest/recipes/{rid}` (:13388-13395) has the same
    gates. The body is `ConnectDraftInput` (`packages/schemas/ingest.py:348-376`): `label`, `connector_profile`,
    `source_location`, `handling` (checked by `check_source_declarations`), `legal_basis` and `deduplicate` (IS5f3's).
    Both answer `StudioRecipeDraft` (:379 onward), whose `ready_for_profile` gates Profile. They refuse with 422
    `source_not_offered` (:13367-13373). A recipe that is unknown and one of another unit are one
    `StudioRecipeNotFoundError` (:3104-3124).
- **The page service.**
  - `server/forward.ts` already carries `POST ingest/source-files` raw and streamed (:107-112), and translates a scripts-off
    multipart post for `/v1/…` (:48-53). Its answer is JSON, not a page, which is GG3e's whole point.
  - `server/conduit.ts:28` has no `PATCH` and sends JSON only (:59-62).
- **The React screen.** `apps/workspace/src/ingest/ConnectScreen.tsx`:
  - "Choose a connector…" (:488-507), "(not yet available)", and "Greyed formats have no connector built yet." (:512);
  - "Choose file…" as a `RightButton` on `add_ingest_files` (:540-547), "From your computer" (:548), "Or choose one already
    on the server…" (:582) and "Or type a path or address" (:610-612);
  - "Handling marking *" (:623-672), with "Left blank: recorded as PUBLIC" (:668-669);
  - "Units this source's rows may name", "Add unit" and "Columns that carry the marking" (:677-737);
  - the legal basis (:746-754);
  - "Create draft" or "Save", and "Continue to Profile" (:756-782), disabled until `ready_for_profile` with "Answer
    location, handling marking and legal basis to continue." (:779).

  It is mounted in the pipeline drawer (`ingest/dag/NodeDrawer.tsx:140-146`) and standalone with a Sources sidebar
  (`ConnectScreen.tsx:411-451`). The rights tip is the frame's: a missing right is a disabled control with its reason
  (`ingest/studio/rightsGate.tsx`). **No React keyboard case** presses "Create draft" or "Continue to Profile"
  (`apps/workspace/keyboard/pipeline-studio.spec.ts:287-304` shows and hides "Choose file…" only), so this part's
  keyboard spec is the first (rule 13).
- **The spec.** `spec/09_INGEST_STUDIO.md:358` onward (Connect); :516-519: "Connect asks three things regardless of
  source: where the data is, what the handling marking on it is, and what the legal basis … None can be answered later".

## What

1. **`/studio/connect?case=…[&pipeline=<recipe_id>]`**: id `studio-connect`, `trees: ["govuk"]`, GET and POST, in GS0's
   frame. With no pipeline it starts a new draft; with one, it edits that draft's own settings. It is linked from IS5b1's
   Sources page ("Start a pipeline from a file"), and from IS4a's pipeline page once both are on main.
2. **The form, in React's order and words.**
   - The connector as radios; a connector not yet available is a disabled radio with React's words.
   - The source as radios: "A file already on the server" (the listing) or "Type a path or address".
   - The handling marking: the scheme's classifications at or below the reader's clearance as radios, none chosen, with
     React's words for left blank.
   - Units and marking columns as repeating fields, each added by a submit button. With scripts off the form is redrawn
     with one more row; nothing is saved.
   - The legal basis.
   - *Create draft* or *Save* posts exactly `ConnectDraftInput` (without `deduplicate`, which is IS5f3's): `POST` when
     new, `PATCH` when editing. Then a `303` to the same page for the draft, with a banner.
   - *Continue to Profile* is a link, offered only when `ready_for_profile`, else React's sentence. It goes to IS5f2's
     step, and until IS5f2 it is not drawn.
3. **The rights tip.** Each control that needs a right (`add_ingest_files` for the file, `edit_pipelines` to save) is a
   real disabled control with `whyNot`'s sentence when the person's rights lack it. With rights unknown, it is offered.
4. **Round 2: "From your computer".** A file input in its own multipart form (`_csrf` first). The page streams the file
   into `POST .../ingest/source-files?name=` through GG3e's shared function, never holding it. Then a `303` back with the
   new file chosen as the source. The upload's refusals are its `detail` sentences. **If the owner has not answered GG3e's
   question 3 (a), round 2 stops and asks** (see INDEX.md).

## Round 1's steps

Write Scenario CN, first, from the React screen, with `test_govuk_studio_connect_scenario.py` and
`test/govuk/studio-connect.test.ts`, red on main. Build the form, then the keyboard and scripts-off specs. Run the checks.

## Acceptance test

- `OspreyFlow_Core/apps/pages/test/govuk/studio-connect.test.ts`: new, red on main.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_studio_connect_scenario.py`: new, red on main.
- `test/govuk/keyboard/studio-connect.spec.ts` and `test/govuk/scripts-off/studio-connect.spec.ts`: new.

The fake refuses as the routes do, in order: the right, then the role, then the case's gate, then the composite, then the
location offered, then `check_source_declarations`. Each upload refusal is its `detail`, with no `error` code.

| # | Case | Expected | The planted fault that shows it red |
| --- | --- | --- | --- |
| CN1 | A new draft from a file on the server (synthetic `calls_2026.csv`), marking OFFICIAL, a legal basis | one `POST .../recipes` with exactly the form's `ConnectDraftInput`; 303 to `?pipeline=<id>`; the banner | `deduplicate` sent as `null` (it would clear a key) |
| CN2 | Editing that draft's legal basis | one `PATCH .../recipes/<id>` with the form | a `POST` that makes a second draft |
| CN3 | No marking chosen | React's "Left blank: recorded as PUBLIC" said before saving; the post sends no classification | a default classification chosen |
| CN4 | Add a unit, with scripts off | the form redrawn with a second unit field and the first kept; nothing sent | a save on "Add unit" |
| CN5 | `ready_for_profile` false | "Answer location, handling marking and legal basis to continue." and no Continue link | the link drawn anyway |
| CN6 | `source_not_offered` | its words; the form kept | — |
| CN7 | **The rights tip:** without `add_ingest_files`; without `edit_pipelines` | the file controls, or Save, as disabled buttons with the reason as hint text; forged posts refused by the Conduit and said | an `aria-disabled` link |
| CN8 | **Access control, every read (rule 4):** the connectors, the server's file listing and the draft (`?pipeline=`), for a case not theirs, a recipe of another unit and an unknown recipe | one sentence each, the recipe's unknown and forbidden pages byte for byte alike; no file name of another case | a file listed from another case |
| CN9 | A composite case | its refusal in words; no form | — |
| CN10 | `_csrf` missing | refused; nothing sent | — |
| CN11 | Round 2: an upload of 1 KB (synthetic) | streamed, never buffered by the page (a spy on `readUploadForm` sees no call); 303 with the file chosen | the file read into memory |
| CN12 | Round 2: an upload over the cap | 413's `detail` said; nothing written | — |
| CN13 | Keyboard (rule 13): connector, source, marking, units, legal basis, Create draft, Continue to Profile, and Choose file | each reached and working by keyboard | Create draft out of the walk |
| CN14 | Scripts off | the whole form and the upload by posting | — |

## Checks

GS0's list with `test_govuk_studio_connect_scenario.py` and `test_govuk_studio_sources_scenario.py` added. The full
command is in the row.

## Out of scope

- Profile (IS5f2) and the deduplication key (IS5f3).
- The pipeline's own steps (S2).
- Connections' administration.
- Any Conduit change.
- The streaming function itself (GG3e).

## Where a new scenario section goes

**Scenario CN goes directly after Scenario SL** (IS5c1's, merged before this part in stream S3).

## Proposed `slices.tsv` row

| Column | Value |
| --- | --- |
| id | `IS5f1` |
| build | `IS5` |
| what | `Connect on the GOV.UK tree at /studio/connect, scripts off and by keyboard: a pipeline draft's connector, source, handling marking, units, marking columns and legal basis by form, with the rights tip, and round 2's upload streamed through GG3e's function, with Scenario CN written first (GOVUK_GAP.md §3.2 IS5f1; D295, D297)` |
| after | `IS5c2,GG4d,GG3e` |
| track | `-` |
| branch | `lane/slice-IS5f1` |
| env | `full` |
| acceptance_files | `OspreyFlow_Core/apps/pages/test/govuk/studio-connect.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_studio_connect_scenario.py` |
| acceptance | `cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/studio-connect.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5f1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_connect_scenario.py` |
| checks | `cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5f1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_connect_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_sources_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5f1 uv run --frozen ruff check .` |

## Questions

1. **The upload's path through the page service.** It is GG3e's question 3, which is the owner's (security: it moves the
   anti-forgery boundary for an upload path). This part takes whatever he rules for GG3e and adds
   `ingest/source-files` to the same function. It is listed under "For the owner" in INDEX.md as the same question, not a
   new one.
2. **Repeating fields with scripts off.** (a) **A submit button per "Add", which redraws the form with one more row and
   saves nothing.** That is the GOV.UK "add another" pattern without scripts. (b) A fixed number of empty rows.
