# IS5c2, away build report (29 November 2026)

An away build session on the server's build account, on the owner's word of 29 November 2026, in `~/away-studio3`, branch
`away/IS5c2`, cut from `away/IS5c1` (at its report). Built to `drafts/studio:…/drafts_2026-11-28/studio/IS5c2.md`. Nothing was pushed or
merged into main. **This part closes the `studio-screening-lists` row on the GOV.UK tree. A Default twin is owed for 0.7.5.**

**This run was a restart.** The earlier session stopped before IS5e2 was built, so this part was begun and built in full in this
session. Both rounds were built in one.

## What was built

On IS5c1's page, `server/screeningManage.ts` (new, called from `screeningLists.ts`). Its words are `server/views/screeningManageWords.ts`
and its forms are drawn by `tree-govuk/studio/screening-manage.njk`.

### Import a list (`?…&import=1`)

**Offered only when the deployment read (`GET /v1/studio/screening-lists`) answered this person 200.** The list page then draws *Import a
list*, and the form page reads it again: a 403 there is one sentence and no form.

1. **The template first, as radios**, in React's `TEMPLATES` words, with Continue (a `GET`). This is the scripts-off order the brief
   asks, and it serves scripts on as well.
2. **Then its fields.** The template again as radios, then List name and "File in the ingest folder" (React's labels; the file is named,
   never uploaded, as question 1 (a) says).
3. **For the blank template, the mapping fieldset** ("The list's own columns, one for each screening field"): React's `MAPPED` labels,
   "(optional)" on the five optional ones, then the separator, "Each row is", and the party type column.

Missing fields get "Still to give: …" in React's words (React's `gaps`), and nothing is sent.

**Add and import** sends one `POST /v1/studio/screening-lists` of **exactly `{name, template, location, mapping}`**: the mapping as React's
`submit` builds it, `null` for a format's template. It never sends `dataset` or `use` (question 2 (a), rule 9). Then, as React does,
it sends the list's first import at once (`POST …/{id}/refresh`). Then a `303`, with the import's words in the banner ("Added and
imported: {name} is now version 1: 12 entries; …"). If the import could not be made, the banner says so and points to Refresh now.

`list_refused` and FastAPI's own 422s are said in their words, with the form kept.

### Refresh now (per row, in the Manage column)

Each row has a POST form, its button named for the list for a screen reader. It sends one `POST …/{id}/refresh` with no body. Then a
`303` with the import's own words ("Refreshed: …"). An outcome of `failed` or `refused` is answered 200 by the route with its words, so
it is said the same way.

### Schedule (`?…&schedule=<id>`, a link per row)

React's `ScheduleForm`:
- Refresh: every day or every week, as radios;
- On (a weekday), and At (UK time), each as a select;
- Save schedule, and Refresh by hand only.

The form is filled from the deployment read's schedule.

**Save schedule** sends `{"schedule": {every, hour, weekday}}`. A daily schedule sends `weekday: null` whatever the form held, and a
weekday left empty is `null`, never 0. **Refresh by hand only** sends `{}`, the schedule left out. Then a `303` with React's words
("{name}: refreshed every Monday at 06:00 (Europe/London)." or "… refreshed by hand only."). `schedule_refused` is said in its words,
the form kept and nothing changed.

### Import rows for one of this dataset's lists (`?…&own=1`)

React's `OwnListForm`:
- "Lists this dataset reads", in React's own lines (`GET …/reference-lists/offered`), or "This dataset reads no list yet.";
- the list's id, typed;
- one of the dataset's files, as radios (`GET …/source-files`);
- List name and Key column, each "(its first import only)".

**Import rows** is GS0's `gated` control, on Add ingest files and Edit pipelines. It sends exactly `{location, name, key_column}`, an
empty one as `null`, as React sends it. Then a `303` with the route's words. Refusals:
- `source_not_offered`: its words;
- a composite: its words, and no form;
- the right, the role or the gate: one sentence.

### The row

`studio-screening-lists` names SL1 to SL25, and **its route is `/studio/screening-lists`**, listed once.

### The fake Conduit (`test/govuk/screeningManageConduit.ts`, new)

It answers the five routes in their real order (the right, the composite, the gate, the role, the body, then the handler). It is
`extra="forbid"` as each model is, and it refuses as the routes do:
- a location outside the folder is `list_refused`;
- `check_list_schedule`'s words come **before** the list is looked up, as the route's `try` has it;
- an unknown list is `_list_not_found`;
- an own list's file not offered is `source_not_offered`;
- a refresh's words are `import_list`'s.

`screeningConduit.ts` gains the folder's files, the offered lists and a reader of its world.

## Acceptance tests

- `apps/pages/test/govuk/screening-lists-manage.test.ts` (new): SL13 to SL22 and SL25. SL14 reads React's file and holds the page's
  `MAPPED`, `WEEKDAYS` and gaps to it.
- `test/govuk/keyboard/screening-lists.spec.ts` (SL23) and `scripts-off/screening-lists.spec.ts` (SL24) gain React's four cases, by
  keyboard alone:
  - a template list imported, refreshed now and scheduled;
  - the blank template's columns;
  - a dataset's own list's rows;
  - a schedule stopped.
- `tests/glass_trees/test_govuk_screening_lists_scenario.py` (changed): thirteen brief lines and the four walks. It requires the route,
  and its planted fault is now a row with no route.

### Red

Commit `44815139a` (`~/osprey-d246/studio3/IS5c2-red.log`):
- vitest: the file fails to load (no `screeningManageWords.ts`);
- pytest: **2 failed, 12 passed**.

### Green

Commits `ed914aac4` (the page), `3a1883c7f` (the walks) and `534654c0d` (one test fix, below).
- The page test and IS5c1's: **21 passed**.
- The walks: **14 passed**.
- The scenario test, `test_route_pins.py`, `test_functions_yaml.py`, and the copy and UI-word tests: **76 passed**.
- **Found on the way:**
  - a weekday left empty was sent as `0`, not none; it is now none;
  - two cited words carry an apostrophe the page escapes (`&#39;`);
  - the walks raced the pages their presses open; `press` now waits for the page.

### Planted faults (rule 15)

`PLANT_WT=away-studio3 python3 ~/osprey-d246/studio_tools/plants_wt.py plants_is5c2`, logged at `~/osprey-d246/studio3/IS5c2-plants.log`.
**All 13 went red**, and the tree was clean after:

| Plant | Red |
| --- | --- |
| `dataset` and `use` sent | SL13, SL14 |
| the first import not made | SL13 |
| the blank template posted for the Conduit to refuse, without React's gaps | SL14 |
| the mapping's party column sent whatever the party | SL14 (see below) |
| `list_refused` not said, the form lost | SL15 |
| the refresh's words lost | SL16 |
| by hand only sent as `{"schedule": null}` | SL17 |
| `schedule_refused` not said | SL18 |
| an own list's empty name sent as `""` | SL19 |
| Import a list drawn without the deployment read's 200 | SL20 |
| the id said for an unknown list | SL21 |
| the row's route left empty | SL25 |
| Add and import not drawn | the walks (SL23, SL24) |

**One plant first stayed green.** "The mapping's party column sent whatever the party" passed, because SL14 only checked a mapping whose
rows were said by a column. The scripts-off form always draws the party type column's field, so text left in it when each row is a
person is a real case. SL14 now posts that case and holds the mapping to `entity_type: "Person"`, `entity_type_column: null`
(`534654c0d`); the plant then went red.

### Checks

One fuller run on `534654c0d`, through `~/osprey-d246/d246_ns.sh` at `nice -n 19` (`~/osprey-d246/studio3/IS5c2-checks.log`):

| Step | Result |
| --- | --- |
| `npm test --workspace apps/pages` | 1517 passed, **1 failed**: CS61 (`case-views.test.ts`), main's own test under load. Run again alone: **23 passed (23)** |
| lint, typecheck, `no_react_check` | clean |
| the brief's pytest list (with both scenario tests) | **926 passed** |
| ruff | clean |
| the checks' walks; `npm run test:keyboard` | 21 passed; **144 passed** |
| gates: citation, ui-words, route-coverage, test-file-coverage, design | all exit 0 |


## Review against the brief (as the line's verifier would)

- **Every acceptance point has a test**, the one gap above fixed.
- **Real call sites:**
  - every body is read from the fake's received requests;
  - the walks run the real service.
- **Access control (rule 4):**
  - without `load_screening_lists`: no import, refresh or schedule control, the form pages refused, and three forged posts sent and
    refused by the Conduit;
  - without `add_ingest_files`: a forged own import sent and refused;
  - without `edit_pipelines`: the own form refused and no offered list shown;
  - a dataset not theirs and one that does not exist read alike, byte for byte.
- **Rights on a merge, a promotion or a revert:** none here.
- **Citations re-read.** The brief's lines have moved:
  - `add_deployment_list` is `app.py:11064` (not :11014);
  - `list_refused` :11076;
  - `refresh_deployment_list` :11089 (not :11040);
  - `set_deployment_list_schedule` :11136 (not :11087), `schedule_refused` :11152;
  - `list_deployment_list_imports` :11116;
  - `offered_reference_lists` :11242 (not :11193);
  - `import_dataset_own_list` :11264 (not :11215);
  - `DeploymentListInput` is `list_connector.py:74`, `ListImport` :125, `DatasetOwnListImportInput` :139 and `ListScheduleInput`
    `monitoring.py:126`, as the brief says;
  - React's "File in the ingest folder" is :323, "Still to give" :355, "Add and import" :361, "Schedule {name}" :380, "At (UK
    time)" :404, "Refresh by hand only" :416 and "Save schedule" :419, as the brief says; "Import rows for one of this dataset's
    lists" is :239 and :447.
- **No folder walk, no fixed port**, and rows added in place in Scenario SL.

## Deviations from the brief, and why

1. **"Refresh by hand only" sends `{}`,** as the brief asks. **The brief is wrong that React "sends none":** React calls
   `setDeploymentListSchedule(api, id, { schedule: null })`, which sends `{"schedule": null}`. The route reads both as no schedule
   (`ListScheduleInput.schedule` defaults to `None`). The plant holds the brief's `{}`.
2. **The own list is typed, not radios.** The brief says "the offered lists as radios", but a list's *first* import is of a list not
   yet offered: `_own_lists` gives only lists with rows kept. Radios would make a first import impossible. The page follows React: the
   list's id typed, with the lists the dataset reads listed above it in React's words.
3. **Import does the first import at once**, as React's `act(addDeploymentList, then refreshDeploymentList)` does. The brief's
   "a banner naming the list and its entries" can only be said after it.

## What was not done

- The imports history (`/imports`, no React client), as the brief says.
- The Default twin (owed for 0.7.5).
- Any Conduit change.

## Questions

None of the owner's kind. Both of the brief's are built as (a): no upload (the file named in the ingest folder), and `dataset` and `use`
never offered or sent.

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
1. *Kind 1, fixed (`852a6ca9a`), checked.* `import_list` answers 200 with `outcome` `refused` or `failed` and its words. The page
   drew any 200's words in the success banner, for example "Refreshed: there is no file at …". The fake's "new_version" outcome is
   not a `ListImportOutcome`; it is now "updated", and the fake can answer refused or failed. In the new SL16 case, *Refresh now*
   says the words in the error summary, and an import whose first load did not go through says the list was added and why. Red,
   then green.
2. *Kind 3 (rule 15), open.* The schedule fake has no weekday range check (1 to 7), and does not refuse a daily schedule with a
   weekday, though its header says it does.
3. *Kind 3, open.* The composite or drawn refusal on "Import rows" has no test.
4. *Kind 1, open, minor.* "Import rows for one of this dataset's lists" is a plain link for everyone, where React gates it with its
   reason. "Lists this dataset reads" has moved into the own-rows form.
5. *Kind 4 (owner).* Two parity lines the report calls "none of the owner's kind": the list's id is typed, not chosen; and "Refresh by
   hand only" sends `{}`, where React sends `{schedule: null}`. See the unit report, Q7.
6. *Kind 3, open.* The walks set the On and At selects with `selectOption`, not by key (rule 13).
