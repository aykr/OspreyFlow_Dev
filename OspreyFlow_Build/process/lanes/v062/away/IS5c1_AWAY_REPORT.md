# IS5c1, away build report (29 November 2026)

An away build session on the server's build account, on the owner's word of 29 November 2026, in `~/away-studio3`, branch
`away/IS5c1`, cut from `away/IS5b4` (at its report). Built to `drafts/studio:…/drafts_2026-11-28/studio/IS5c1.md`. Nothing was pushed or
merged into main. **No row is closed:** `studio-screening-lists` closes with IS5c2. **A Default twin is owed for 0.7.5.**

**This run was a restart.** The earlier session stopped before IS5e2 was built, so this part was begun and built in full in this
session.

## What was built

### Scenario SL, written first (question 1 (a))

`spec/08`'s new **Scenario SL** follows Scenario SN directly, as the brief says. It holds twelve rows written from the React section
(`apps/workspace/src/ingest/sources/ScreeningLists.tsx`), its keyboard cases and the routes it reads. SL9 and SL12 are the page's own
duties (anti-forgery and scripts off), with no React counterpart. `tests/glass_trees/test_govuk_screening_lists_scenario.py` (new)
holds:
- the table, and the section's place (directly after SN);
- the three page tests and the cited words;
- the twelve brief lines;
- the FUNCTIONS row's ids, with **its route still empty until IS5c2**;
- the route listed once;
- the module (GOV.UK only, GET and POST, `place: "sources"` in its frame, and **no place of its own**: a tree gives each place to one
  page, and Sources is `studioSources.ts`'s);
- the page list's line, and the forbidden words.

Each check has its planted fault. The new test is added to `test_route_pins.py`'s `SCENARIO_TESTS`.

### The page (`server/screeningLists.ts`, `server/views/screeningListsWords.ts`, `tree-govuk/studio/screening-lists.njk`)

**`GET /studio/screening-lists?case=…`** opens in the Studio's frame, with Sources as the open place. The Sources page links to it
("Screening lists", beside *Register a source*). It reads side by side, as the person:
- `GET /v1/datasets/{d}/screening-subscriptions`, which draws the table;
- `GET /v1/studio/screening-lists`, which decides only Manage.

**The table** is a GOV.UK table with React's seven columns: List (the row header), Template (React's `TEMPLATES` words), Version ("none
yet"), Entries, Last import, Refreshed ("by hand") and This dataset. Last import is React's `lastImport`: a failure's own words, "Its
last import failed", "never imported", or the moment in UK time.

**Manage, and a failure's own words, are drawn only when the deployment read answered 200** and could be read whole. This is not a guess
at the right: a person holding `load_screening_lists` whose read failed gets no Manage column. They do get a note that the import details
could not be read.

**This dataset** says Subscribed or Not subscribed, with a form each way:
- *Subscribe this dataset* or *Stop reading this list*, each named for its list for a screen reader;
- `_csrf`, the case, the list and the action;
- the button is disabled, with the reason, where the person lacks a right the route needs.

The `PUT` or `DELETE …/screening-subscriptions/{id}` is sent with **no body**. Then a `303`, and React's sentence ("This dataset now
reads {name}." or "no longer reads") in a banner held in the session, said once.

**Refusals:**
- the subscriptions refused (401, 403 or 404: the right, the dataset's gate, the role): one sentence, with no list name and no count. A
  dataset not theirs and one that does not exist are alike, byte for byte;
- an unknown list: the route's words, "There is no deployment-wide list of that id.", and never the id. An id the page cannot use is
  said the same, and nothing is asked;
- a composite or a drawn dataset: its words, with no form after them;
- a failed subscriptions read: an alert, never "No screening list is imported";
- a failed change: "Changing what this dataset reads could not be carried out just now. Nothing was changed. …".

**The Manage column's cells are empty in this part.** IS5c2 fills them with *Refresh now* and *Schedule* (its brief's items 2 and 3).
React's Manage column holds only those two buttons, so the column is drawn as the brief asks, with what IS5c2 adds to come.

### The fake Conduit (`test/govuk/screeningConduit.ts`, new)

It answers the four routes in their real order:
1. the right (`require_right`'s `right_required` shape);
2. for the writes, `NoLoadingAComposite`;
3. the dataset's gate, then the Source author role;
4. the handler: an unknown list on subscribe is `_list_not_found`'s 404; stopping one is not checked, as the route does not check it.

The subscriptions answer is `_subscribable`'s: never a file, a maker or a failure's words. The lists are synthetic ("Sanctions sample
A", "Watch list B").

## Acceptance tests

- `apps/pages/test/govuk/screening-lists.test.ts` (new): SL1 to SL10. SL1 loads React's own `ScreeningLists.tsx` and holds `TEMPLATES`
  to it.
- `test/govuk/keyboard/screening-lists.spec.ts` (SL11) and `scripts-off/screening-lists.spec.ts` (SL12), through `screeningListsWalk.ts`.
  Three walks, by keyboard alone:
  - opened from Sources;
  - React's subscribe case;
  - React's unsubscribe case.
- `tests/glass_trees/test_govuk_screening_lists_scenario.py` (new).
- SN9's Sources tab order gains "Screening lists".

### Red

Commit `85a97a412` (`~/osprey-d246/studio3/IS5c1-red.log`):
- vitest: the file fails to load (no `screeningListsWords.ts`);
- pytest: **4 failed, 10 passed**.

### Green

Commit `141ece7d8`:
- the page test and `studio-sources.test.ts`: 18 passed;
- the scenario test and `test_route_pins.py`: 44 passed;
- the Sources and screening-lists walks: 32 passed;
- lint and typecheck clean.

Commit `67a9aa909`: SL10 now also holds a failed change (found in review, below).

### Planted faults (rule 15)

`PLANT_WT=away-studio3 python3 ~/osprey-d246/studio_tools/plants_wt.py plants_is5c1`, logged at `~/osprey-d246/studio3/IS5c1-plants.log`.
**All 9 went red**, and the tree was clean after:

| Plant | Red |
| --- | --- |
| the table read from the deployment read | SL1 to SL7 |
| Manage drawn from the person's rights, not the read's 200 | SL3 |
| a failure's words given to everyone | SL1, SL3 |
| the role's refusal not taken as a refusal | SL4 |
| the form (with `_csrf`) sent to the Conduit as a body | SL5, SL6 |
| the id said for an unknown list | SL7 |
| a composite told as "not available" | SL8 |
| a failed read drawn as no lists | SL10 |
| Subscribe not drawn | the walks (SL11, SL12) |

### Checks

One fuller run on `67a9aa909`, through `~/osprey-d246/d246_ns.sh` at `nice -n 19` (`~/osprey-d246/studio3/IS5c1-checks.log`):

| Step | Result |
| --- | --- |
| `npm test --workspace apps/pages` | **1507 passed (1507)**, 76 files |
| lint, typecheck, `no_react_check` | clean |
| the brief's pytest list (with both scenario tests) | **926 passed** |
| ruff | clean |
| the checks' walks; `npm run test:keyboard` | 21 passed; **136 passed** |
| gates: citation, ui-words, route-coverage, test-file-coverage, design | all exit 0 |


## Review against the brief (as the line's verifier would)

- **Every acceptance point has a test.** Found: SL10's title promised a failed change says nothing changed, but nothing tested it. It
  is now tested (`67a9aa909`).
- **Real call sites:**
  - the writes are read from the fake's received requests (the method, the path and an empty body);
  - `TEMPLATES` is held to React's file;
  - the walks run the real service.
- **Access control (rule 4):**
  - the deployment read: without the right, and with it but failing; neither draws Manage or a failure's words;
  - the subscriptions read: without the right, without the role, a dataset not theirs and one that does not exist, the last two byte
    for byte;
  - both writes: the composite, and an unknown list.

  A forged write without the right is refused by the fake's first check. The page posts it whatever it guesses: no page-side check
  skips it.
- **Rights on a merge, a promotion or a revert:** none here.
- **Citations re-read.** The brief's lines have moved:
  - `dataset_list_subscriptions` is `app.py:11168` (not :11119);
  - `subscribe_dataset_to_list` :11185 and `unsubscribe_dataset_from_list` :11211 (not :11136 and :11162);
  - `list_deployment_lists` :11048 (not :10999);
  - `_subscribable` :11019 (not :10974);
  - `_list_not_found` :11037 (not :10992);
  - `DeploymentList` is `list_connector.py:99`, `SubscribableList` :163 and `DatasetSubscriptions` :179, as the brief says;
  - React's lines are as the brief says, but `lastImport` is :65 (not :64);
  - `spec/09`'s subscription is :1493.
- **No folder walk** (the new scenario test reads named files only, so no `scan_map.tsv` row is needed), **no fixed port**, and the
  **section is directly after Scenario SN**.

## What was not done

- Import, refresh, schedule and a dataset's own list rows (IS5c2), and with them the row's route.
- The Default twin (owed for 0.7.5).
- Any Conduit change.

## Questions

None of the owner's kind. Both of the brief's are built as (a): Scenario SL written here from the React section, and the page's own
path, `/studio/screening-lists`.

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
1. *Kind 2 (rule 4), fixed (`86ae4f90b`), checked.* Subscribe and *Stop reading* had no access case of their own. The new SL4 case
   forges each without the right, without the role, and on a dataset not theirs. Each is sent, refused and said in one sentence,
   with no banner and nothing changed. It is green as built, and red with the page's refusal branch planted out.
2. *Kind 1, fixed (same commit), checked.* The DELETE checks no list and answers 200 for any id. So *Stop reading* a made-up id said
   "This dataset no longer reads list-made-up.", where the brief's SL7 wants the words for a list that does not exist. The page now
   says those words when the answer does not name the list. SL7's new step: red, then green.
3. *Kind 3, open.* SL4's "denied" and "gone" use the same fake branch. The real gate is one code path, so nothing leaks.
