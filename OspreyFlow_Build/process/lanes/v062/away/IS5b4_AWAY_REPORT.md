# IS5b4, away build report (29 November 2026)

An away build session on the server's build account, on the owner's word of 29 November 2026, in `~/away-studio3`, branch
`away/IS5b4`. It was cut from `away/IS5b3` (at `eeca5a304`, IS5b3's report), then given `git merge --no-edit away/GG3e`, as instructed.
Built to `drafts/studio:…/drafts_2026-11-28/studio/IS5b4.md`. Nothing was pushed or merged into main. **This part closes the
`studio-sources` row on the GOV.UK tree. A Default twin is owed for 0.7.5.**

**This run was a restart.** The earlier session stopped before IS5e2 was built, so this part was begun and built in full in this
session.

**GG3e's report exists** (`git show away/GG3e:…/GG3e_AWAY_REPORT.md` succeeded), so the parts after IS5b3 were built.

**The merge of `away/GG3e`** had one conflict, in `apps/pages/server/types/glassShared.d.ts`. Both sides added a declaration block in
the same place: ours for Ask & Chat (GA1a), theirs for the timeline (GG3c). Both were kept, one after the other (merge commit
`ed598682a`). `pageList.ts` and `routes.yaml` merged by union with no conflict.

## What was built

### Register a source, as steps (`server/sourceRegister.ts`, `server/views/sourceRegisterWords.ts`, `tree-govuk/studio/source-register.njk`)

The Sources list gains *Register a source*, a link to `/studio/sources?case=…&register=1&step=connection`. The page module stays
`studioSources.ts`, which hands `register=1` and `action=register` to the new module. The steps are React's:
1. **Connection.** Radios of the person's connections (`GET /v1/ingest/connections`). The built-in files connection is "A file in this
   dataset's folder"; any other is its name, with its kind as a hint.
2. **File** (for a file): radios of the folder's files not yet registered (`GET /v1/datasets/{d}/source-files`, less the locations
   the dataset's sources already read). With none, React's sentence ("Every file of this dataset is registered already, or there are
   none in its folder yet.") and no Next.
   **Or What to read** (for a connection): each kind's fields in React's labels:
   - SQL: the table and the columns;
   - API: the path and where the records are;
   - JSON: the file names and where the records are;
   - S3: the folder, and the format as radios;
   - Athena: a table or a named query, as radios, and both fields.
3. **Governance and refresh:** the source's name, then IS5b3's `governanceFields` macro with the scheme's classifications at or below
   the reader's clearance. A file's name is the file's own until another is given, as React fills it. A connection's name shows "Each
   read lands as {file}.csv in the dataset's folder.", from React's `fileNameOf`.
4. **Check and register:** a GOV.UK summary list of the answers, each with a *Change* link to its step, then **Register** (GS0's
   `gated` control, on the route's rights: Add ingest files and Edit pipelines).

Each step is a `GET` form; its earlier answers travel as hidden fields (question 2 (a)). Back is a link to the previous step and carries
every answer. The dataset is always the case's own (the frame's), never an answer. A step asked for before an earlier one is complete
draws the first incomplete step instead, with "Still to give: …".

**Register** is one `POST /studio/sources` (with `_csrf`), then one `POST /v1/datasets/{d}/sources` of **exactly `RegisterSourceInput`**:
`connection_id`, `name` trimmed, and `location` (the file chosen, or `fileNameOf(name)` for a connection). Then `read` (React's
`readOf`, or `null` for a file), `connector_profile: "generic-csv"`, `handling` (React's `handlingOf`), `legal_basis` trimmed and the
refresh's five fields. React's own `register()` builds the same.
- **Success:** a `303` to the new source's page (IS5b2), with "Registered {name}. Its profile is below." in the banner.
- **Each refusal is said on the step it belongs to**, with the answers kept:
  - `not_found` ("There is no such connection.") on Connection;
  - `source_not_offered`, `read_needed`, `read_refused` and `read_over_cap` on File or What to read;
  - `source_already_registered` on File for a file, and on Governance (the name) for a connection;
  - `refresh_needs_a_key` and `source_name_refused` on Governance.
- **Other answers:**
  - a composite or a drawn dataset: its words, and no step after them;
  - 401, 403 and an uncoded 404: one sentence;
  - any other 4xx: on the check;
  - a failing Conduit: "Registering the source could not be carried out just now. Nothing was changed. …".
- **Posted whatever the page guesses.** Before posting, the page reads the connections again for the kind. A refusal of that read
  decides nothing: the registration is posted all the same, as a file's, and the route judges it.

### Add files (React's "Files added to the dataset")

Below the list, React's heading and sentence ("Images, video and text added straight to the dataset, each a Document with its own
marking."). Then *Add files*, a link to GG3e's form, `/cases/document?case=…&add=1`.

### The row

`studio-sources` names SN1 to SN46, and **its route is `/studio/sources`**, listed once in `tree-govuk/routes.yaml` (already there
since IS5b1). Its status stays `planned`, as every Studio row with a route has it.

### The fake Conduit (`test/govuk/sourceRegisterConduit.ts`, new)

It answers `GET /v1/ingest/connections`, `GET /v1/datasets/{d}/source-files` and `POST /v1/datasets/{d}/sources` in the route's real
order:
1. the right;
2. `NoLoadingAComposite` (the gate, then a composite or drawn dataset);
3. `StudioDatasetDep` and `SourceAuthorDep`;
4. the body (`RegisterSourceInput` and each read's `extra="forbid"`);
5. the handler.

The handler checks, in order:
- the connection, and another dataset's connection answered as no such connection;
- for a file: the location offered, then the refresh's key, then already registered;
- for a connection: the read of its kind, the name, already present, the key, then the read. The administrator's words go to an
  administrator only.

**The brief's order differs from the route's** in one place. The brief puts "the read" last and "already registered" straight after
"the location offered"; the route checks the refresh's key between those two for a file. The fake follows the route, as rule 15 asks.

`fakeConduit.ts` gains one line that hands those routes to it. The connections, files and lists are synthetic.

### Scenario SN, SN33 to SN46

The rows are added in place after SN32. SN43, SN45 and SN46 are the page's own duties, with no counterpart in React. The section's
intro now says the route is written. The scenario test:
- holds `studio-source-register.test.ts`, fourteen brief lines and the two new walks;
- requires the FUNCTIONS row's route to be `/studio/sources`. Its planted fault is now a row with no route.

## Acceptance tests

- `apps/pages/test/govuk/studio-source-register.test.ts` (new): SN33 to SN43 and SN46. SN35 loads React's own
  `RegisterSourceWizard.tsx` at test time and holds the page's `readOf` and `fileNameOf` to React's on eight reads and four names.
- `test/govuk/keyboard/studio-sources.spec.ts` (SN44) and `scripts-off/studio-sources.spec.ts` (SN45), through `studioSourcesWalk.ts`'s
  new walks:
  - `registersAFileSource`: React's "a source is registered by keyboard, through every step";
  - `registersThroughAConnection`: React's six connector cases (`sql`, `api`, `json`, `s3`, `athena-table`, `athena-named`).

  Each walk uses Tab, Space or the arrow keys on a radio, and Enter; it ends on the new source's banner and checks the body sent.
- `tests/glass_trees/test_govuk_studio_sources_scenario.py` (changed).
- `test/govuk/studio-sources.test.ts`'s SN1 now expects the *Register a source* link where it expected none.
- SN9's tab order gains *Register a source* and *Add files*.

### Red

Commit `e2c9cbeba` (`~/osprey-d246/studio3/IS5b4-red.log`):
- vitest: the file fails to load (no `sourceRegisterWords.ts`);
- pytest: **2 failed, 12 passed** (the real inputs; the walks).

### Green

Commits `538adf897` (the page), `40652f2e2` (the walks) and `b9571b740` (one fix, below).
- `studio-source-register`, `studio-sources`, `studio-source` and `studio-source-governance` tests: **39 passed**.
- The Sources walks: **26 passed**.
- The scenario test, `test_route_pins.py`, `test_functions_yaml.py`, the copy and UI-word tests: **74 passed**.

**Found on the way:** the walks first shared `SOURCES_PERSON`'s one array of sources. A registration in one test (the fake adds the new
source to the person's sources) then showed in the next. Each registering walk now has a person of its own (`registerPerson()`). The
vitest file makes its sources fresh each time.

### Planted faults (rule 15)

`PLANT_WT=away-studio3 python3 ~/osprey-d246/studio_tools/plants_wt.py plants_is5b4`, logged at `~/osprey-d246/studio3/IS5b4-plants.log`.
**All 13 went red**, and the tree was clean after:

| Plant | Red |
| --- | --- |
| a field the steps did not ask, sent (`dataset_id` in the body) | SN33 |
| an empty radio list for no files | SN34 |
| Next offered with no file to choose | SN34 |
| a SQL read's columns sent as one string | SN35, SN38 |
| the answers lost from Back and *Change* | SN36 |
| `refresh_needs_a_key` said on the check, not on Governance | SN37 |
| the administrator's words given to everyone (the fake) | SN38 |
| connections drawn before the dataset's gate | SN39 |
| a composite told as "not available" | SN37, SN40 |
| the hidden dataset id trusted | SN41 |
| *Add files* not linked to GG3e's form | SN42 |
| the row's route left empty | SN46 |
| Register not drawn | the walks (SN44, SN45) |

SN38's plant is in the fake, not the page. The page says the route's words as given and holds no administrator's words of its own, so
nothing in the page can leak them. The plant shows the test would catch a route, or a fake, that did.

### Checks

One fuller run on `b9571b740`, through `~/osprey-d246/d246_ns.sh` at `nice -n 19` (`~/osprey-d246/studio3/IS5b4-checks.log`):

| Step | Result |
| --- | --- |
| `npm test --workspace apps/pages` | **1497 passed (1497)**, 75 files |
| lint, typecheck, `no_react_check` | clean |
| the brief's pytest list (with the scenario test) | **910 passed** |
| ruff | clean |
| the checks' walks; `npm run test:keyboard` | 21 passed; **130 passed** |
| gates: citation, ui-words, route-coverage, test-file-coverage, design | all exit 0 |


## Review against the brief (as the line's verifier would)

- **Every acceptance point has a test**, SN43 included (the anti-forgery middleware, shown by the post's refusal and nothing sent).
- **Real call sites:**
  - the body is read from the fake's received request;
  - `readOf` and `fileNameOf` are held to React's own file;
  - the walks run the real service, by keyboard alone.
- **Access control (rule 4):**
  - every read the steps make (the dataset's sources, the connections, the folder's files, the scheme and the reader's clearance) and
    the registration;
  - without the right, without the role, and a dataset not theirs, at every step;
  - a dataset that does not exist answers byte for byte as one not theirs;
  - no connection name, file name or marking in any refusal;
  - the forged registration was sent and refused by the Conduit.

  **The dataset's sources are read first at every step**, so the gate is met before a connection is drawn. The connections route has
  no dataset of its own, so without that read a dataset not theirs would still see its step 1.
- **Rights on a merge, a promotion or a revert:** none here.
- **Silent truncation:** found and fixed. The first build cut each answer at 2,000 characters. An answer is now passed whole, and the
  route judges it (`b9571b740`).
- **Citations re-read.** The brief's lines have moved:
  - `register_dataset_source` is `app.py:12668` (not :12620);
  - "There is no such connection." is `_no_such_connection` :12777;
  - `source_not_offered` :12710;
  - `source_already_registered` :12724 (a file) and :12834 / :12857 (a connection);
  - `refresh_needs_a_key` :10830;
  - `read_needed` :12819, `source_name_refused` :12828, `read_over_cap` :12792 and `read_refused` :12797;
  - `list_ingest_connections` :10871 (not :10825);
  - `list_dataset_source_files` :10997 (not :10948);
  - `/v1/handling-scheme` :13232 (not :13189);
  - `RegisterSourceInput` is `sources.py:637`, `SqlRead` :464, `ApiRead` :481, `JsonRead` :498, `S3Read` :515 and `AthenaRead`
    :531, as the brief says;
  - React's wizard lines are as the brief says.
- **No folder walk, no fixed port, and no section moved** (rows added in place in Scenario SN).

## Deviations from the brief, and why

1. **The source's name is on step 3**, as the brief's step list says; React has it on step 2. A file's name is filled from the file, as
   React fills it, and React's connector cases type it a step later.
2. **The steps are `GET` forms, and their answers travel in the address** until Register, which is a `POST`. This follows the brief's
   question 2 (a) (hidden fields), its "Back is a link … carrying the answers" and its *Change* links. The answers are a connection id,
   a file, a read, a name and the governance: nothing secret, and each is judged again by the Conduit. **The legal basis therefore
   appears in the address of the check page.** If the owner would rather not, each step can be a `POST` that draws the next, with Back
   and *Change* as buttons.
3. **"Add another file" after each upload is not built.** The brief lists it beside the link, as GG3e's question 1 (a). GG3e's page
   (`document.ts`) does not draw it, and the documents upload is out of this part's scope ("The documents upload itself (GG3e)"). It
   is GG3e's to add.
4. **Register's `gated` reason cannot be reached.** As with IS5b3's SN27, both rights it says (Add ingest files and Edit pipelines) are
   needed to read the steps at all, so a person lacking either never sees the check. The control is drawn on the route's rights all the
   same, and the forged post is SN39's.

## What was not done

- The Default twin (owed for 0.7.5).
- "Add another file" on GG3e's page (above).
- Uploading a data file into the dataset's folder (Connect's *Choose file*, IS5f1).
- Any Conduit change.

## Questions

None of the owner's kind. Both of the brief's are built as (a): registration plus a link to GG3e's form, and answers in hidden fields.

**For the morning (not the owner's kind):** deviation 2, the answers in the address, is the one a reviewer may want changed.

## Diffs for the owner

None.

## Catch-up, 29 November 2026

A review session on the server's build account, on the owner's word of 29 November 2026, in `~/away-rv-studio`, branch
`catchup/studio3`. It did not build this part. Nothing was pushed, and nothing was merged into main. The unit's report is
`STU2_UNIT_REPORT.md`, beside this one.

- **Level with `origin/main` at `7a256e323`.** The branch is `origin/main`, then `catchup/studio`, `away/IS5g1` and `away/IS5f3`
  merged in that order, then `origin/main` again. The merge of `away/IS5f3` had three conflicts in shared lists; the merge commit
  `e0f7b58d7` records each one.
- **Tests,** through `d246_ns.sh` at nice 19 from the worktree's `OspreyFlow_Core`, with `REPO` set to the worktree, on the final tree
  (the unit report has each command): on `666194a0d`, the whole page service `npm test --workspace apps/pages`: **1642 passed, 3 failed**. None of the three is this unit's. CS61 (`case-views.test.ts`) failed under load from other sessions' runs and passes alone. The two asset traversal probes (`assetsTraversal.test.ts`, `foundation.test.ts`'s "the traversal probe is red…") fail the same way on a bare checkout of `origin/main` `7a256e323`, run in the same wrapper. `tests/glass_trees`: **2073 passed, 24 skipped**. The GOV.UK walks by keyboard and with scripts off: **206 passed**. lint, typecheck, `no_react_check` and ruff: clean. `ui_words_check` and its test (8 passed), `design_check`, `colour_drift_check`, `route_coverage_check`, `doc_citations_check` and `test_file_coverage_check`: all exit 0. Each fix's own test files were also run red and then green, alone (the commit says which).
- **How it was read.** The brief, this report and the part's own commits were read against the real routes (`app.py`) and the React
  screen, with a second, independent read by a read-only reviewer. Every finding marked *checked* below was confirmed in the code by
  this session. Each fix was shown red first.
- **Event ends and the analytics routes:** this part draws, counts and groups nothing by an event's end (source or target). It reads
  none of `POST /v1/analytics/cross-filter`, histogram or first-seen. **It is not held for the analytics store's leak.**

**Findings**
1. *Kind 2, open, checked. It holds this part.* The registration route never judges the marking. `register_dataset_source` and
   `sources.register` call no `marking_problems`, while the governance edit does (`governance_marking_problems`). A forged hidden
   `classification` on the check step is stored as sent: above the person's own clearance, above the deployment's highest marking,
   or a word the scheme does not know. Editing it afterwards is refused. This is a Conduit gap, which React's form shares. A
   page-side check would narrow it, not close it, because any client can post the route. The page's comment that every answer is
   "judged again by the Conduit" is untrue for the marking. See the unit report, Q2.
2. *Kind 1, open, with a fake gap.* The fake accepts a SQL table with no schema, and does not model `SQL_COLUMN`, the system-schema
   refusal, `..` in an API read, the S3 and Athena patterns, or `SourceRefresh._complete`. The real Conduit answers these with
   FastAPI's 422 list, which the page says as "Registering the source was refused (422)." on the check step. Each should be said on
   its own step.
3. *Kind 1, open, minor.* When the connections read fails, a connector registration is sent as a file one.
4. *Kind 3, open.* SN39 posts forged writes for no right and no role only, never for a dataset not theirs. The fake's right refusal
   shape differs from the real one.
5. *Kind 4 (owner).* The steps are GET forms, so the legal basis, originator and owning unit go into the address, browser history and
   proxy logs. See the unit report, Q8.
6. *Kind 4, minor.* Step 1 offers connections bound only to the person's other datasets (each is then refused). "Add another file"
   is left to GG3e.

No forged hidden field reaches another dataset or a connection the person may not use. The dataset always comes from the person's
own case list; a forged connection gets the same 404 as an unknown one; a location is confined by the files read. Checked by the
reviewer.
