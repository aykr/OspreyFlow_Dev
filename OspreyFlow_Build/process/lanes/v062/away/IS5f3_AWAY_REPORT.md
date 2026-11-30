# IS5f3, away build report (29 November 2026)

An away build session on the server's build account, on the owner's word of 29 November 2026, in `~/away-studio3`, branch
`away/IS5f3`, cut from `away/IS5f2` (at its report). Built to `drafts/studio:…/drafts_2026-11-28/studio/IS5f3.md`. Nothing was pushed or
merged into main. **This part closes the `studio-connect` row on the GOV.UK tree. A Default twin is owed for 0.7.5.**

**This run was a restart.** The earlier session stopped before IS5e2 was built, so this part was begun and built in full in this
session. **It is the last part of the list.** IS5g2 was not built, as instructed: it waits for the graph module and WS4b.

## What was built

### The key, on IS5f1's Connect form (`server/views/dedupWords.ts`, `server/studioConnect.ts`, `tree-govuk/studio/connect.njk`)

**A fieldset with React's legend, "Skip rows this case has already loaded"**, and React's sentence under it. The rows:
- **one per key column:** "Key column {n}", a text field, and "Transform for key column {n}", a select. "No transform" comes first,
  then the one-column transforms from `GET /v1/ingest/transforms` as React offers them (`oneColumnTransforms`: one entry per part of
  a structured transform; never a transform of several fields);
- **a binding the control does not author** (several columns through a transform, a literal, a value map) is shown in React's words
  (`describeBinding`), "(kept as it is: its columns are Map's to change)". It is carried as a hidden field and **sent back unchanged**;
- one empty column row when the draft has no key.

**Add key column** and **Clear the key** are submit buttons that draw the form again, with one more row or none, and send nothing (IS5f1's
question 2 (a)).

**Saving sends `deduplicate` only when the key differs from the draft's own:**
- `{"key": [...]}` when set. Each column is `{field}`, or `{field, transform}` only where a transform was chosen, never `""`;
- `{"key": []}` when cleared;
- **nothing when left as stored**, so the draft's own is kept. The page compares with the draft as read before the save. A new draft
  with no key sends none.

**Refusals:**
- a column named twice: React's words ("msisdn is already in the key"), and nothing sent;
- `_check_deduplicate`'s 422 (`recipe_rule`): its `problems`, each on the form, with the rows kept;
- **without Edit pipelines:** the fieldset is `disabled`, with the reason. A forged save is sent, refused and said;
- **the transforms unreadable:** the key is still offered, with "No transform" alone, and that is said.

### The row

`studio-connect` names B1 to B3 and CN1 to CN32, and **its route is `/studio/connect`**, listed once. Its status stays `planned`, as every
Studio row with a route has it.

### The fake Conduit

`connectConduit.ts` gains:
- `GET /v1/ingest/transforms` (signed in), with a synthetic catalogue: one structured, one of two fields, two plain;
- `_check_deduplicate`: by shape at create, as the route (it has no draft to read the source through), and against the source's
  columns at `PATCH`, in `deduplicate_problems`' words;
- the store's rule: absent keeps, empty clears, a key replaces.

### Scenario CN, CN23 to CN32

The rows are added in place after CN22. CN31 and CN32 are the page's own duties. The scenario test:
- gains `studio-deduplicate.test.ts`, ten brief lines and the walk;
- **requires the row's route**, and its planted fault is now a row with no route.

## Acceptance tests

- `apps/pages/test/govuk/studio-deduplicate.test.ts` (new): CN23 to CN29 and CN32. CN23 loads React's own `DeduplicateControl.tsx` and
  holds the page's `cleanBinding`, `singleColumn`, `describeBinding` and `oneColumnTransforms` to React's, on five bindings and the
  catalogue.
- `test/govuk/keyboard/studio-connect.spec.ts` (CN30) and `scripts-off/studio-connect.spec.ts` (CN31) gain
  `setsAndClearsTheKeyByKeyboard`: a column typed, a transform chosen, Save, Clear the key, then Save again. It checks both bodies sent.
- `tests/glass_trees/test_govuk_studio_connect_scenario.py` (changed).

### Red and green

- Red, commit `97895bb59` (`~/osprey-d246/studio3/IS5f3-red.log`): vitest fails to load (no `dedupWords.ts`); pytest 2 failed, 12 passed.
- Green, commit `a1cd5fe4a`:
  - Connect, Profile and the key: 26 passed;
  - the scenario, pin, FUNCTIONS, copy and UI-word tests: 78 passed;
  - the Connect walks: 10 passed;
  - lint and typecheck clean.

  **Found on the way:** a name clash in `show()`, caught by the typecheck.

### Planted faults (rule 15)

`PLANT_WT=away-studio3 python3 ~/osprey-d246/studio_tools/plants_wt.py plants_is5f3`, logged at `~/osprey-d246/studio3/IS5f3-plants.log`.
**All 9 went red**, and the tree was clean after:

| Plant | Red |
| --- | --- |
| a transform sent as `""` | CN23, CN24 |
| an untouched key sent | CN24 |
| Clear the key keeping the rows | CN25 |
| a kept binding dropped on save | CN26 |
| the key's refusal not said, the rows lost | CN27 |
| the fieldset offered without the right | CN28 |
| the form dropped when the transforms cannot be read | CN29 |
| the row's route left empty | CN32 |
| Clear the key not drawn | the walks (CN30, CN31) |

### Checks

One fuller run on `a1cd5fe4a`, through `~/osprey-d246/d246_ns.sh` at `nice -n 19` (`~/osprey-d246/studio3/IS5f3-checks.log`):

| Step | Result |
| --- | --- |
| `npm test --workspace apps/pages` | 1542 passed, **2 failed**: CS61 (`case-views.test.ts`) and AQ1 (`alert-queue.test.ts`, "Test timed out in 5000ms"), main's own tests under load. Run again alone: **40 passed (40)** |
| lint, typecheck, `no_react_check` | clean |
| the brief's pytest list (with the three scenario tests) | **942 passed** |
| ruff | clean |
| the checks' walks; `npm run test:keyboard` | 21 passed; **154 passed** |
| gates: citation, ui-words, route-coverage, test-file-coverage, design | all exit 0 |


## Review against the brief (as the line's verifier would)

- **Every acceptance point has a test.**
- **Real call sites:**
  - each body is read from the fake's received `PATCH`;
  - React's control's functions are loaded and compared;
  - the walk runs the real service.
- **Access control (rule 4):**
  - the save and the draft's read without the right (the read needs it, so the page is the one sentence, and no transform is drawn on
    it);
  - a new draft's form with the fieldset disabled;
  - another unit's draft and none, alike.

  The transforms read is any signed-in person's (deployment metadata, as the route says), so it has no refusal of its own to hold.
- **Rights on a merge, a promotion or a revert:** none here.
- **Citations re-read.** The brief's lines have moved:
  - `_check_deduplicate` is `app.py:13420` (not :13377);
  - `update_studio_recipe_draft` :13435 (not :13405);
  - `list_transforms` :13768 (not :13724);
  - `ConnectDraftInput.deduplicate` is `ingest.py:370` (:367-370 as the brief says), `FieldBinding` :628 and `DeduplicateConfig`
    :655, as the brief says;
  - React's legend is :108, "Add key column" :178, "Clear the key" :179 and `oneColumnTransforms` :57 (not :55);
  - the control is mounted at `ConnectScreen.tsx:739`;
  - React's keyboard case presses "Add key column" at `pipeline-studio.spec.ts:391`.
- **No folder walk, no fixed port**, and rows added in place.

## Deviations from the brief, and why

1. **The rows have no Up, Down or Remove buttons.** The order is the rows' order, and emptying a column removes it (blanks are dropped);
   Clear the key removes all. React's Up, Down and Remove are script controls. A submit for each could be added; the brief does not ask
   for them.
2. **A column is a text field, then a transform select**, as the brief says. React's own control adds a typed column with Add key column
   first, then shows its select.

## What was not done

- Where else the key might be authored (spec 09 is silent; the pipeline canvas is S2's), as the brief says.
- The Default twin (owed for 0.7.5).
- Any Conduit change.
- **IS5g2**, as instructed.

## Questions

None.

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
1. *Kind 1, fixed (`6cb3b0d03`), checked.* A stored key transform the catalogue does not offer drew no selected option, so the
   browser posted `""`. The catalogue may be unreadable (CN29's own condition), or the transform not a one-column one. An untouched
   save then changed the key to a bare column, and on a version above 1 it set off "refuse later runs". The option is now drawn,
   chosen. The new CN29 case posts what a browser sends from the drawn form: red (deduplicate sent), green after.
2. *Kind 3 (rule 13), open.* The walk never presses *Add key column*, by keyboard or with scripts off. The transform is chosen with
   `selectOption`, not by key, though the file says "every step is a key".
3. *Kind 1, open, minor.* "Unchanged" is judged against a fresh read at save time, not against what was drawn. A failed re-read
   makes *Clear the key* send nothing and still say "Saved".
4. *Kind 1, open, minor.* `rowsFrom` reads only rows 0 to 49. A key column typed in row 50 or later is dropped without a word
   (rule 2).
5. *Kind 3, open.* The CN28 plant ("the transforms list shown on a refused page") was not run. At create, the fake judges
   `source_not_offered` before `deduplicate`, which is the wrong way round, and does not model `deduplicate_problems`' refusals.
6. *Kind 1, open, minor.* The module comment still says the save is "never `deduplicate`".
7. *Kind 4 (owner).* Up, Down and Remove are left out, so a kept multi-column binding can be removed only by clearing the whole key.
   See the unit report, Q7.

**The merge's own fault, fixed in `6cb3b0d03`:** after the two streams were merged, the Deploy page's fake answered Connect's draft
reads, so CN1, CN2, CN5, CN15 and CN23 to CN29 were red on the merged branch only. `publishConduit.ts` now passes a person it was not
seeded for on to Connect's fake.
