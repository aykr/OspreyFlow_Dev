# IS5f1, away build report (29 November 2026)

An away build session on the server's build account, on the owner's word of 29 November 2026, in `~/away-studio3`, branch
`away/IS5f1`, cut from `away/IS5c2` (at its report). Built to `drafts/studio:…/drafts_2026-11-28/studio/IS5f1.md`. **Both rounds were
built.** Nothing was pushed or merged into main. **No row is closed:** `studio-connect` closes with IS5f3. **A Default twin is owed for
0.7.5.**

**This run was a restart.** The earlier session stopped before IS5e2 was built, so this part was begun and built in full in this
session.

## First, for the owner: round 2 rests on GG3e's question 3, and so on its open condition

The brief stops round 2 "if the owner has not answered GG3e's question 3 (a)". **GG3e's report records your answer: (a), on three
conditions.** So round 2 was built, on exactly that answer:
- the upload goes through GG3e's one shared function, `formUpload.ts`'s `translateFormUpload`;
- its allow-list already held this route (`POST …/ingest/source-files`);
- the page reads no multipart body of its own.

**GG3e's report also says one of your conditions cannot be met as worded.** Its planted faults at the shared function cannot turn
`csrf.test.ts` red, and it asks you to accept or refuse its replacement, `csrf-form-upload.test.ts`. This part rests on the same
function, so that answer covers it too.
- **If you accept GG3e's replacement:** nothing more is needed here.
- **If you refuse it:** round 2 is one commit (`e456569e0`, with `server/connectUpload.ts`), and can be dropped alone without touching
  round 1.

## What was built

### Scenario CN, written first

`spec/08`'s new **Scenario CN** follows Scenario SL directly, as the brief says. It has fourteen rows from React's Connect and its
routes; CN10 and CN14 are the page's own duties. `tests/glass_trees/test_govuk_studio_connect_scenario.py` (new) is written from
Scenario SL's test, on CN's inputs. It holds:
- the table, and the section's place;
- the three page tests and the cited words;
- the fourteen brief lines;
- the row's ids beside B1 to B3, with **its route still empty until IS5f3**;
- the route listed once;
- the module: GOV.UK only, GET and POST, `place: "pipelines"` in its frame, and **no place of its own**;
- the page list's line, the forbidden words and the walks.

It is added to `test_route_pins.py`'s `SCENARIO_TESTS`.

### The page (`server/studioConnect.ts`, `server/views/connectWords.ts`, `tree-govuk/studio/connect.njk`)

**`GET /studio/connect?case=…[&pipeline=<id>]`** opens in the Studio's frame, with Pipelines as the open place. It is linked from the
Sources page ("Start a pipeline from a file"). With no pipeline it starts a draft; with one, it edits that draft's own settings, filled
as stored (React's `draftToForm`).

**One form in React's order and words:**
1. Label.
2. Connector: radios grouped as React groups them. One not yet available is a **disabled** radio, with "(not yet available)" and
   "Greyed formats have no connector built yet.".
3. Where is the data?: radios for "A file already on the server" (the case's files, each "{name} ({size}[, uploaded])", React's
   `describeFileSize`) or "Type a path or address". With no files, React's sentence.
4. Handling marking: the classification as radios, at or below the reader's clearance, **none chosen** ("Leave blank"). It shows
   React's "Left blank: recorded as {PUBLIC or the scheme's lowest}". Then the handling code, the originator and the owning unit.
5. Units this source's rows may name: each a field. **Add unit** is a submit button that draws one more and saves nothing (question
   2 (a)).
6. Columns that carry the marking: React's six parts.
7. Legal basis.

**Create draft, or Save:**
- One `POST …/ingest/recipes` (new) or `PATCH …/ingest/recipes/{id}` (editing) of **exactly React's `formToInput`**, never
  `deduplicate`, which is IS5f3's. A declaration emptied on an edit is sent empty, as React sends it; the page reads the draft as stored
  to know.
- React's own checks come first: a label and a connector ("Still to give: …"), and `sourceDeclarationProblem`. A form that fails them
  sends nothing.
- Then a `303` to `?pipeline=<id>`, with the banner "Draft created: {label}." or "Saved: {label}, version {n}.".

**A draft not ready for Profile** shows React's "Answer location, handling marking and legal basis to continue.". **Continue to Profile
is not drawn** until IS5f2, as the brief says.

**The rights tip:**
- Create draft or Save is GS0's `gated` control, a real disabled button with `whyNot`'s reason, on Edit pipelines.
- Without Add ingest files, the files say "The files on the server could not be listed for you." with the reason, and the upload's
  button is disabled with it.
- A forged post is sent all the same.

**Refusals:**
- the draft (another unit's, or none), a case not theirs, or a session ended: one sentence. Another unit's draft and an unknown one
  are alike byte for byte, and an id the page cannot use is said the same;
- `source_not_offered` and `check_source_declarations`'s 422s: their words, with the form kept;
- a composite: its words, and no form.

### Round 2: From your computer (`server/connectUpload.ts`)

Its own form, above the main one, posts `multipart/form-data` with `_csrf` first. The module is `upload: true`, so `csrf.ts` defers the
token for that body only. The handler calls `translateFormUpload` with the route's path:
- the token must be the first part and right before a byte of the file is read;
- the file's bytes are streamed to `POST …/ingest/source-files?name=` and never held;
- a declared length over the cap is refused before a byte is read.

The page reads the route's answer itself:
- **201:** a `303` back to Connect, with the file **chosen as where the data is**, held once in the session, never in the address, and
  a banner;
- a refusal: its `detail` sentence on the form;
- the right, the role or the gate: the one sentence;
- a bad address: the 404 page, byte for byte (`NOT_FOUND`).

**A finding:** the upload's own form cannot carry what the person has typed in the main form, so an upload before saving keeps only
the file's choice. React keeps the whole form, being one page in memory; the banner says "Save to keep it.".

### The fake Conduit (`test/govuk/connectConduit.ts`, new)

It answers the connectors, the listing, the draft's `GET`, `POST` and `PATCH`, and the upload. Each refuses in the route's real order:
1. the right;
2. the case's gate, and the composite for a write;
3. the draft (`studio_recipe_not_found`, alike for another unit's and none);
4. the role;
5. the body (`check_source_declarations`'s words);
6. the handler (`_refuse_a_file_not_offered`; ADR-068's default classification).

**The upload refuses in `validate_upload_name`'s and `save_upload`'s own words and order:** the name (400), the type (415, the route's
real extension list), a name already there (409), the size as it streams (413), then empty (400). See the finding below.

## Acceptance tests

- `apps/pages/test/govuk/studio-connect.test.ts` (new): CN1 to CN12.
  - CN1 loads React's own `ConnectScreen.tsx` and `fileSize.ts` and holds the page's `formToInput` (with and without a previous
    draft), `draftToForm`, `sourceDeclarationProblem` and `describeFileSize` to React's.
  - CN11 holds that `connectUpload.ts` calls `translateFormUpload` and reads no multipart body itself (GG3e's DR36, for this page).
    It also holds that the route received the file's bytes exactly, and that a token sent after the file is refused with nothing sent.
- `test/govuk/keyboard/studio-connect.spec.ts` (CN13) and `scripts-off/studio-connect.spec.ts` (CN14): three walks through
  `studioConnectWalk.ts`.
  1. A draft by keyboard: label, connector, file, marking by the arrow keys, legal basis, Create draft.
  2. A unit added, then saved.
  3. A file chosen and uploaded. The system's picker cannot be driven, so the file is set on the focused control; the rest is keys.

  **These are the first keyboard cases for Connect**: React has none that presses Create draft.
- `tests/glass_trees/test_govuk_studio_connect_scenario.py` (new).
- SN9's Sources tab order gains the new link.

### Red

Commit `c0cd54f20` (`~/osprey-d246/studio3/IS5f1-red.log`):
- vitest: the file fails to load;
- pytest: the real inputs, the route, the walks, the section and the module checks fail.

### Green

- Round 1, `496793229`: the page tests 18 passed, the walks 17, and the scenario test held only CN11 and CN12 back.
- Round 2, `e456569e0`: 12 page tests, 6 walks, and the scenario and pin tests 60 passed.
- **Found on the way:**
  - the forbidden-word check caught `recipeId` in the template (a variable's name, never shown); the view's field is now
    `pipelineId`;
  - the copied scenario test still said "Scenario SL follows" in one message;
  - the walk raced its own presses; `press` now waits for the page.

### Planted faults (rule 15)

`PLANT_WT=away-studio3 python3 ~/osprey-d246/studio_tools/plants_wt.py plants_is5f1`, logged at `~/osprey-d246/studio3/IS5f1-plants.log`.
**All 12 went red**, and the tree was clean after:

| Plant | Red |
| --- | --- |
| `deduplicate: null` sent (it would clear a key) | CN1 |
| an edit made as a second draft (a POST) | CN2, CN8 |
| a default classification chosen | CN3 |
| a unit lost on Add unit | CN4 |
| a draft not ready said nothing | CN5 |
| `source_not_offered` not said | CN6 |
| Save gated by an `aria-disabled` link | CN1, CN7 |
| the listing's gate ignored | CN8 |
| a composite told as "not available" | CN9 |
| the upload not chosen as the source | CN11 |
| the upload's refusal not its own sentence | CN12 |
| Create draft not drawn | the walks (CN13, CN14) |

The two upload plants were run again after the fake's fix below, and both are still red.

### Checks

One fuller run on `71d1cc2b1`, through `~/osprey-d246/d246_ns.sh` at `nice -n 19` (`~/osprey-d246/studio3/IS5f1-checks.log`):

| Step | Result |
| --- | --- |
| `npm test --workspace apps/pages` | 1529 passed, **1 failed**: CS61 (`case-views.test.ts`), main's own test under load; it passed alone on this tree's parent (IS5c2's report) |
| lint, typecheck, `no_react_check` | clean |
| the brief's pytest list (with the three scenario tests) | **942 passed** |
| ruff | clean |
| the checks' walks; `npm run test:keyboard` | 21 passed; **150 passed** |
| gates: citation, ui-words, route-coverage, test-file-coverage, design | all exit 0 |


## Review against the brief (as the line's verifier would)

- **A fake that accepted what the real dependency refuses** (rule 15's second example), **found and fixed.** The first fake's upload
  refusals were sentences of my own, in the wrong order. Re-read against `services/api/ingest_sources.py`, they are now the route's own
  words and order, its extension list included (`71d1cc2b1`). CN12 holds four of them: the size as it streams,
  the name, the type, and a name already there.
- **Every acceptance point has a test.** CN11's "a spy on `readUploadForm` sees no call" is held, as GG3e held it for its page, by the
  module's source:
  - it calls `translateFormUpload`, and nothing reads a multipart body itself;
  - the bytes reach the route exactly.

  An ES module's export cannot be spied on from the test.
- **Access control (rule 4):**
  - every read: the connectors (any signed-in person), the listing, and the draft;
  - another unit's draft and an unknown one, byte for byte;
  - a case not theirs, naming no file;
  - without each right;
  - forged saves and a forged upload, sent and refused.
- **Rights on a merge, a promotion or a revert:** none here.
- **Citations re-read.** The brief's lines have moved:
  - `list_connectors` is `app.py:10645` (not :10599);
  - `list_ingest_source_files` :13266 (not :13219);
  - `_UPLOAD_REFUSAL_STATUS` :13295 (not :13252);
  - `upload_ingest_source_file` :13310 (not :13262);
  - `create_studio_recipe_draft` :13372 (not :13324);
  - `_refuse_a_file_not_offered` :13405;
  - `update_studio_recipe_draft` :13435 (not :13388);
  - `get_studio_recipe_draft` :13672;
  - `ConnectDraftInput` is `ingest.py:348-376`, as the brief says;
  - `max_upload_bytes` is `ingest_sources.py:224`;
  - React's lines:
    - "Choose a connector…" :495;
    - "Greyed formats…" :512;
    - "Choose file…" :546;
    - "From your computer" :548;
    - "Or choose one already on the server…" :582;
    - "Or type a path or address" :611;
    - "Handling marking" :625;
    - "Left blank" :668;
    - the units :678;
    - the columns :712;
    - the legal basis :747;
    - Create draft :758;
    - the sentence :779.
- **No folder walk, no fixed port**, and the section is directly after Scenario SL.

## Deviations from the brief, and why

1. **The label is drawn.** The brief's form list leaves it out, but `ConnectDraftInput.label` is required and React's form has it first.
2. **The units are fields, with no Remove button.** Emptying a field removes the unit, since blanks are dropped. React's per-unit
   Remove is a script control; a submit per unit could be added later.
3. **The upload keeps only the file's choice** (above), not the main form's unsaved typing.

## What was not done

- Profile (IS5f2) and the deduplication key (IS5f3).
- *Continue to Profile* (IS5f2's to draw).
- The Default twin (owed for 0.7.5).
- Any Conduit change.

## Questions

**One for the owner: GG3e's question 3 condition** (above). Round 2 is built on your answer (a) and stands or falls with GG3e's
replacement test. Nothing else is of the owner's kind. The brief's question 2 is built as (a): a submit button per Add, which redraws
and saves nothing.

## Diffs for the owner

None.
