# IS5d3b, away build report (29 November 2026)

An away build session on the server's build account, on the owner's word of 29 November 2026, in `~/away-studio3`, branch
`away/IS5d3b`, cut from `away/IS5d4` at its report (`ff62f2237`). Built to `drafts/studio:…/drafts_2026-11-28/studio/IS5d3b.md`.
Nothing pushed, nothing merged into main. **It closes the `studio-runs-promotions` row**: its route is now
`/studio/runs/promotions`. **A Default twin is owed for 0.7.5.**

**This run was a restart.** The earlier session stopped before IS5e2 was built, so this part was not begun before the restart. It was
built in full in this session, in one round.

## What was built

On IS5d3a's page, **below the promotions, a section "Removed cases' layers"** (React's heading and sentence). It is drawn only when
`GET /v1/datasets/{d}/removed-cases` answers, which it does for the dataset's Authors alone (`_an_author`). For anyone else no section
is drawn, as React draws none.

- **The table:** each removed case's name, as a row header, and its count ("4 items"). It shows counts only, with nothing of what was
  drawn, as the route sends.
- **Merge into the dataset** is a **POST button** in a form, never a link, named " from {case}" for a screen reader. Pressing it opens
  the audited read grant (`POST …/removed-cases/{case}/merge-sheet`), so a render, a reload, a prefetch or a link never opens one
  (RP14). The sheet that comes back shows:
  - "Merge {case}'s layer into {dataset}";
  - React's grant sentence;
  - "What goes": the items, as IS5d4's checklist, with an item that fails a check disabled and its checks beside it;
  - the checks and `recorded_as`;
  - **Merge** (or **Send for review**) and **Cancel**.

  React's layer sheet has no map or match steps (it is items and checks), so neither has the page. The brief's "IS5d4's map, match and
  item steps" is read as the checklist IS5d4 shares.
- **Merge** first reads the sheet again through the grant (`GET …/layer-merges/{grant}`), so an item that fails a check is never
  sent, ticked or not. It then posts `{"item_ids": […]}` to `…/layer-merges/{grant}`. With none ticked, it says "Tick at least one
  item to go." and sends nothing. The banner is React's "Merged from {case}: {status}.".
- **Cancel** is a POST button that sends the `DELETE …/layer-merges/{grant}`, which closes the grant. The banner says "The merge was
  cancelled: nothing was merged, and the layer is closed to you again."
- **Delete…** posts the dry run (`…/delete/dry-run`) and redraws the row with its words and React's "Delete it? Its items are withdrawn
  and kept in the audit.", **Delete the layer** and **Keep it** (a link back).
  - **Delete the layer** is sent only for the case whose dry run ran: the session holds which, never the form.
  - Without it: "Ask to delete it first: Delete… shows what deleting the layer would do.", and nothing is sent.
  - The banner is "{case}: {the route's words}", which say "Promoted items were not touched."
- **Refusals:**
  - the route's coded refusals are said in their words above the list: `not_an_author`, `no_layer`, `case_not_linked`,
    `composite_never_merged`, `no_open_grant` and `check_failed`;
  - a 401, 403 or 404 without a code (the right to investigate, the dataset's gate) is one sentence ("Changing this layer is not
    available to you: …").
- **The row:** `studio-runs-promotions`' route is `/studio/runs/promotions`.

### Files

- `server/promotions.ts`: the section, the sheet view and `layerPost`.
- `server/views/promotionsWords.ts`: the words, `readRemovedCases`, `readLayerSheet` and `layerItemLabel`.
- `tree-govuk/studio/promotions.njk`: both drawn, and the list's error summary, which IS5d3a's list had not needed.
- The fake `test/govuk/removedLayersConduit.ts` (new) answers the seven routes in the real order:
  1. the right to investigate on writes;
  2. the dataset's gate;
  3. the body;
  4. `_an_author`;
  5. `_removed_case`;
  6. the composite;
  7. the grant open and the holder's;
  8. a merge's re-check.

  It records every grant opened, which is how RP14 counts them.

### Scenario RP, RP13 to RP23

The rows are added in place after RP12, with a paragraph after the section's first. RP20 and RP22 are the page's own duties. The
scenario test holds `studio-removed-layers.test.ts`, eleven brief lines and the three new walks, and **requires** the route.

## Red and green

- **Red:** commit `9b375d1b8` (`~/osprey-d246/studio3/IS5d3b-red.log`).
  - vitest: **7 failed, 2 passed**. RP20 passes on the base (the anti-forgery check). RP23 passes because the red commit already wrote
    the route with the rows; its own red is a plant.
  - The scenario test passed at red, with its rows in the same commit.
- **Green:** commit `f89b91231`.
  - `studio-removed-layers.test.ts` and `studio-promotions.test.ts`: **19 passed**.
  - The scenario test: **14 passed**.
  - Walks: **14 passed**.
  - Typecheck clean.
- **Found on the way:**
  - the layer actions were dispatched after the promotion id's check, so they were answered as a missing promotion; they are now
    dispatched first;
  - a second `layerMerge` key would have shadowed IS5d3a's; it is now `layerMergeButton`;
  - the list view had no error summary.

### Planted faults (rule 15)

`PLANT_WT=away-studio3 python3 ~/osprey-d246/studio_tools/plants_wt.py plants_is5d3b`, logged at
`~/osprey-d246/studio3/IS5d3b-plants.log`. **All 8 went red**, and the tree was clean after:

| Plant | Red |
| --- | --- |
| a layer's contents drawn in the list | RP13 |
| the grant opened by a render (a GET) | RP14 |
| Cancel as a link, leaving the grant open | RP15 |
| an item that fails a check sent through the grant | RP16 |
| Delete the layer offered before its dry run | RP17 |
| Delete the layer sent without its dry run | RP17 |
| the section drawn from the person's rights | RP19 |
| Delete… not drawn | the walks (RP21, RP22) |

### Checks

`~/osprey-d246/studio3/IS5d3b-checks.log`: checks.sh with the PB, CH, RN, RP and DW scenario files, the keyboard specs, and the gates.

| Check | Result |
| --- | --- |
| `npm test --workspace apps/pages` | **1488 passed** (77 files) |
| lint, typecheck, `no_react_check` | clean |
| pytest | **975 passed** |
| ruff | clean |
| keyboard | Default **21 passed**, GOV.UK **140 passed** |
| `doc_citations_check`, `ui_words_check`, `route_coverage_check`, `test_file_coverage_check`, `design_check` | all exit 0 |

## Review against the brief (as the line's verifier would)

- **Every acceptance point has a test.**
- **The grant (the brief's heart):**
  - only the button's POST opens one, shown against renders, reloads and a crafted link;
  - Cancel closes it with its `DELETE`;
  - a merge goes through it and closes it.
- **Rights check on the merge:** the items are re-read through the grant and a failing one is never sent; the route re-checks every
  item (the fake's `check_failed`).
- **Access control (rule 4):**
  - the list for a non-Author (no section);
  - each write forged by a non-Author (refused, nothing granted: the fake's grant list stays empty);
  - a write without the right to investigate (one sentence);
  - a grant not open.
- **Citations re-read.** The brief's lines have moved:
  - `_an_author` is `app.py:11719-11724`, not :11674-11679;
  - `_LAYER_WRITES` is :5501, not :5469;
  - `removed_case_layers` is :11733, not :11688;
  - `open_layer_merge` is :11774, not :11729;
  - the merge is :11836, not :11791;
  - the cancel is :11908, not :11863;
  - the dry run is :11875, not :11830;
  - the delete is :11951, not :11906.

  React's `promotions.tsx:276-467` holds the panel as the brief says.
- **No folder walk, no fixed port, and no section moved.**

## What was not done

- Admin's own case-delete (AD3j).
- Any Conduit change.
- **The Default twin** (owed for 0.7.5).

## Questions

None of the owner's kind. Both of the brief's are built as (a):
1. it follows IS5d4;
2. a grant left open is the Conduit's to end, and Cancel is on the sheet.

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
1. *Kind 2, fixed (`4ca98f31d`), checked.* The merge sheet was the 200 body of the press's POST, so a reload or Back re-sent
   `merge-sheet` and opened a second audited grant. The first was left open for up to 8 hours. The brief: "a render, a prefetch or a
   back button must never open one". The press now answers 303 to `?sheet=<grant>`, a GET that reads the sheet through
   `GET …/layer-merges/{grant}` and opens nothing. RP14 now presses, follows the redirect and reloads: red before, green after.
2. *Kind 2, fixed (same commit), checked.* The sheet's "Back to the analyst promotions" link left the grant open. That is the very
   shape RP15's own plant names. It is removed; Cancel, a POST, is the way out. RP14 holds that the sheet has no such link. The
   promotions walks by keyboard and with scripts off pass (14).
3. *Kind 1, open, checked.* An Author without `review_promotions` gets no layers section. `showList` stops at the list's 403 before
   `layersOf`. The removed-cases route needs no review right, and React draws the panel whatever the list answers. Only the Data
   Engineer holds `review_promotions`, so an analyst Author cannot merge or delete a layer here. A fix needs a new view state, and
   RP9's "no table" expectation changes with it.
4. *Kind 1, open.* Merge re-reads the sheet and drops, without a word, a ticked item that now fails a check. It merges the rest and
   says "Committed." The merged promotion's `left_out` is never drawn, where React shows "Left out, and why".
5. *Kind 1, open, minor.* A coded merge refusal (`check_failed`) drops the sheet but leaves the grant open, with no Cancel on screen.
6. *Kind 1, open, minor.* The sheet leaves out React's `warnings`, and its "Nothing here is waiting to be promoted." line.
7. *Kind 1, open, minor.* *Delete…* makes two extra audited reads, only for the case's name. `layerDeleteAsked` is not cleared by
   *Keep it* or by a refused delete.
8. *Kind 3, open.* RP19 has no case for a dataset not theirs. No test reaches the Conduit's merge POST or layer DELETE through a
   refusal. The fake cannot express another Author's grant.
9. *Kind 3, open.* The keyboard walk never ticks or unticks an item (rule 13), and RP20 was never shown red.
10. *Kind 4, minor.* Two departures, recorded in the report but not raised: no map or match steps (`LayerMergeSheet` has no mapping,
    nor has React), and four coded refusals said in the route's words. Both match React.
