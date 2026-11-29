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
