# IS5e3, away build report (29 November 2026)

An away build session on the server's build account, on the owner's word of 29 November 2026, in `~/away-studio3`, branch
`away/IS5e3`, cut from `away/IS5e2` at its report (`842d5771f`). Built to `drafts/studio:…/drafts_2026-11-28/studio/IS5e3.md`.
Nothing pushed, nothing merged into main. **It closes the `studio-publish` row**: its route is now `/studio/publish`. **A Default twin
is owed for 0.7.5.**

**This run was a restart.** The earlier session stopped before IS5e2 was built, so this part was not begun before the restart. It was
built in full in this session, after IS5e2.

## What was built

On IS5e1's page, a deployed pipeline (`published`) or one that needs attention (`flagged`) now offers **Reopen for editing**, React's
button (`PublishScreen.tsx:500-504`). It is a secondary button in a form of its own (`action=reopen`, `_csrf`, `case`, `pipeline`).
- It is posted as `POST …/recipes/{id}/versions` with **no body**. On a 201 the page 303s to the same page, which now reads the new
  draft (the draft read answers the highest version). The banner, held in the session as IS5e1's are, says:

  > v4 is open for editing. v3 is no longer deployed, so it does not run, by hand or on a schedule, until a version is deployed
  > again. A schedule or folder watch is not carried to the new version: set it again once it is deployed.

- **A draft is not offered it.** A reopening posted for a draft all the same gets the route's `studio_recipe_cannot_version`, said
  in React's "Only a deployed pipeline, or one that needs attention, can be reopened for a further edit."
- **Rights:**
  - without `edit_pipelines`, the draft is not read at all (IS5e1's PB8);
  - at **Viewer level** in the case (`frame.servingCase.level`), the button is disabled with "You can read this case but not change
    it: reopening a pipeline needs editor access to the case." (the brief's plant, "the button offered at Viewer level");
  - a post is always sent, whatever the page guesses.
- **Refusals:**
  - 401, 404, and a 403 that is not `source_above_clearance` get one sentence ("Reopening this pipeline is not available to you:
    …"), byte for byte the page a refused read draws, but for its sentence's subject;
  - the composite's 409 in the Conduit's words;
  - a failing Conduit: "Reopening could not be carried out just now. Nothing was changed. …".
- **The row:** `studio-publish`'s route is `/studio/publish`, and its scenario ids now run to PB30. `routes.yaml` already listed the
  path once (IS5e1).

### Files

- `server/publish.ts`: the `reopen` action, and `why.reopen`.
- `server/views/publishWords.ts`: the button's words, the banner, the viewer's reason, and `studio_recipe_cannot_version`'s React
  words.
- `tree-govuk/studio/publish.njk`: the form.
- The fake `test/govuk/publishConduit.ts` answers `…/versions` in the real order:
  1. the right;
  2. the case at the editor's level;
  3. the composite and drawn refusals;
  4. the recipe;
  5. the Source author role (the route's own right);
  6. the handler: `studio_recipe_cannot_version` for anything but published or flagged. Else the new draft one version ahead, with no
     schedule, watch or Test. External ownership is kept, since it is held by recipe in `studio_external_owners`.

  `fakeConduit.ts`'s pattern takes `versions`.
- **No shared Studio file was edited.**

### Scenario PB, PB23 to PB30

The rows are added in place after PB22, with a paragraph after the section's first. The section is still directly after CH.
- PB27 (anti-forgery) and PB29 (scripts off) are the page's own duties.
- **PB28 is the first keyboard case for Reopen anywhere** (React has none, rule 13). It is in `studioScheduleWalk.ts`
  (`reopenForEditing`), run by both walk specs.
- PB30 (the row) is held twice: by `studio-reopen.test.ts`, which reads `FUNCTIONS.yaml` and `routes.yaml`, and by the scenario test,
  which now requires the route.

## Red and green

- **Red:** commit `e3505c5f0`, red on IS5e2's tip (`~/osprey-d246/studio3/IS5e3-red.log`).
  - vitest: **4 failed, 2 passed**. PB27 passes on the base, because the anti-forgery check refuses before any route. PB30 passes
    because the red commit already wrote the route with the rows; its own red is the plant below.
  - The scenario test passed at red, because the rows, the FUNCTIONS row and the walk came in the same commit. Its red is the plant
    below.
- **Green:** commit `58b0c58fd`.
  - `studio-reopen.test.ts`, `studio-publish.test.ts` and `studio-schedule.test.ts`: **24 passed**.
  - Walks: **14 passed** (`IS5e3-walks.log`).
  - Two walk fixes: the frame has more than one `govuk-tag`, so the walk reads the Deploy button instead; and the banner's
    paragraphs have no space between them in `textContent`, so a regular expression reads it.

### Planted faults (rule 15)

`PLANT_WT=away-studio3 python3 ~/osprey-d246/studio_tools/plants_wt.py plants_is5e3`, logged at
`~/osprey-d246/studio3/IS5e3-plants.log`. **All 10 went red**, and the tree was clean after:

| Plant | Red |
| --- | --- |
| a body sent | PB23 |
| the banner saying the deployed version keeps running | PB23 |
| offered on a draft | PB24 |
| offered at Viewer level | PB25 |
| a post skipped on the page's guess (a viewer's) | PB25 |
| another unit's pipeline worded apart | PB25 |
| the refusal's words lost | PB24, PB25, PB26 |
| the row's route not written | PB30 |
| the same, in the scenario test | `test_the_real_inputs_have_no_problem` |
| Reopen not drawn | the walks (PB28, PB29) |

### Checks

One fuller run, `~/osprey-d246/studio3/IS5e3-checks.log`, the same command as IS5e2's:

| Check | Result |
| --- | --- |
| `npm test --workspace apps/pages` | **1442 passed** (72 files) |
| lint, typecheck, `no_react_check` | clean |
| pytest (the brief's list with the PB and CH scenario files, `test_tree_parity.py` and `test_functions_yaml.py` among them, now with the route) | **927 passed** |
| ruff | clean |
| keyboard | Default passed (the GOV.UK half runs only after it, by `&&`), GOV.UK **112 passed** |

## Review against the brief (as the line's verifier would)

- **Every acceptance point has a test:** PB23 to PB27 and PB30 in `studio-reopen.test.ts`, and PB28 and PB29 in the walks.
- **Real call site:** the body and headers are read from the fake's received request.
- **Access control (rule 4):**
  - the reopening forged without `edit_pipelines`, and by a viewer, each refused by the Conduit;
  - another unit's recipe against an unknown one, byte for byte;
  - **the refused write's page against the refused read's page, byte for byte** but for the subject of its one sentence.
- **Rights on a merge, promotion or revert:** none here.
- **Citations re-read:**
  - `create_studio_recipe_version` is `app.py:14488-14514`, not :14445-14471;
  - its 409 handler is :4134-4140;
  - `create_new_version` is `studio_recipes.py:959-1001`;
  - `PublishScreen.tsx:500-504` and React's words at :150-151 are where the brief says.
- **No folder walk, no fixed port, and no section moved in spec/08.**

**The finding, fixed:** see Questions 1. Nothing else.

## What was not done

- The load rules (CK1), "use it only" (X4), and any Conduit change, as scoped.
- **The Default twin** (owed for 0.7.5).

## Questions

None of the owner's kind. The brief's question 1 is built as (a): IS5e3 is *Reopen for editing*.

**1. The brief's question 2 (a), the banner, is false against the code, so it was not built as written.** The brief's sentence is
"v{n} is open for editing. The deployed version keeps running until a new one is deployed." The index's answer for IS5e3 ("the banner
says that the deployed version keeps running") says the same. But `studio_recipes.py` `create_new_version` (:959-1001):
- **flips the deployed version to `superseded`** "in the same breath", so at most one version is ever published or flagged;
- inserts the new draft **with no schedule columns**.

The scheduler reads only `published` and `flagged` rows (`scheduled`, :891-903), and a run needs a published pipeline
(`recipe_not_runnable`). So once reopened, the old version neither runs on its schedule nor by hand, and the schedule is gone: deploying
v{n} carries the draft's own schedule, which is none (IS5e1).

The banner built says what the code does (above), and PB23's plant is "the banner saying the deployed version keeps running". This is
the brief's own option (a) corrected to the facts, not a different choice. It is a correctness fix to words a person reads, not a
permission or a decision record.

- **For the morning (not the owner's kind):**
  - whether reopening *should* keep the deployed version running is a product question for the Conduit, not this page;
  - React's screen says nothing of either effect (a React backlog row);
  - the store's own test (`test_studio_recipes_store.py`) publishes with no schedule, so nothing holds the dropped schedule either way.

**2. The Viewer-level disable** is additive to React, which offers the button to a viewer and lets the route refuse. The brief's plant
asks for it. It is words only: the post is still sent, and refused, as PB25 shows.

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
1. *Kind 4 (owner), checked.* `create_new_version` (`studio_recipes.py`) marks the deployed version superseded and inserts a draft
   with no schedule. So Reopen stops the live pipeline, by hand and on schedule, and its schedule and watch are lost. The builder's
   banner says so; the brief's answer to its question assumed the opposite. Reopen is one button with no confirmation, as in React.
   See the unit report, Q5. `spec/09` §6 says nothing of this effect (rule 11).
2. *Kind 1, open, minor.* A 201 whose body `readDraft` cannot read is said as "Reopening could not be carried out just now. Nothing
   was changed.", though the deployed version is already superseded. It should redirect, so the draft is read again.
3. *Kind 3, open (backlog; shared with IS5e2's 2).* The byte-for-byte case compares two ids that are both absent from the seed. Its
   plant (the id's length appended) is not a call-site fault.
4. *Kind 4, minor.* PB25's "without `edit_pipelines`: disabled, with the reason" cannot be drawn, because the draft read itself needs
   the right. A forged-post test was built instead, without saying so under Questions. The `whyNot(REOPEN_NEEDS)` branch is dead.
