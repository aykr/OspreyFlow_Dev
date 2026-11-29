# IS5d2, away build report (29 November 2026)

An away build session on the server's build account, on the owner's word of 29 November 2026, in `~/away-studio3`, branch
`away/IS5d2`, cut from `away/IS5d1` at its report (`c7cae984a`). Built to `drafts/studio:…/drafts_2026-11-28/studio/IS5d2.md`.
Nothing pushed, nothing merged into main. **It closes the `studio-runs` row**: its route is now `/studio/runs`. **A Default twin is
owed for 0.7.5.**

**This run was a restart.** The earlier session stopped before IS5e2 was built, so this part was not begun before the restart. It was
built in full in this session.

## What was built

There is no revert route and React has no revert button, so neither does the page. React shows the operator's command as text (a
revert runs with the Conduit stopped). The page does the same, on IS5d1's day list:

- **Under each of a day's runs that made a load** (`load_id`), for a person whose `GET /v1/me/rights` holds `revert_loads` (React's
  `canRevert`), the page shows:
  - React's "Revert this load, from OspreyFlow_Core:";
  - the command in `<pre class="studio-command"><code>`. It is built by the page's copy of React's `revertCommand`, with React's
    placeholder "<your username>" (escaped by the template), and the pack chosen from the dataset's id as React chooses it;
  - React's "A revert is the operator's command, not a button: …", once under the list.
- **Anyone else** gets `whyNot`'s "You need Revert loads. Ask an administrator to give it to you." (React's `WhyNotLine`), and **no
  command and no load id anywhere in the page**: the run's line carries no load id, as React's does not.
- **Rights that could not be read** show no command, with "Your rights could not be read, so a revert command is not shown. Try again
  in a few minutes." React shows none when its rights are unknown, and says nothing.
- A day whose runs made no load shows no command, no sentence and no reason.
- **The row:** `studio-runs`' route is `/studio/runs`, and its ids run to RN17.

### Files

- `server/views/runsWords.ts`: `revertCommand` and the three sentences.
- `server/runs.ts`: each line of the chosen day carries its command or none, and the day carries its sentence or its reason.
- `tree-govuk/studio/runs.njk`: both drawn.
- No shared Studio file was edited (IS5d1's `runsByPipeline` is unchanged).

### Held to React's own code

`studio-runs-revert.test.ts` loads React's `RunsTab.tsx` and `admin/Schedules.tsx` by URL at test time (both load in vitest: tried
first). RN14 runs the page's `revertCommand` against React's on six inputs:
- a prison-intelligence dataset;
- a plain one;
- none;
- an empty username and a named one;
- `xprison-intelligence`, which tells `startsWith` from `includes`.

**It also holds IS5d1's `runInWords` and `triggerInWords` to the Admin area's on the same runs** (a watched run, a withheld one, a
source refresh, a run with metering and held rows, a missed one), which IS5d1 could only hold by strings.

### Scenario RN, RN12 to RN17

The rows are added in place after RN11, with a paragraph after the section's first. The section is still directly after PB.
`test_govuk_studio_runs_scenario.py` changes:
- it holds `studio-runs-revert.test.ts` as a fourth page test;
- it adds six brief lines;
- it now **requires** the route, with its plant turned round.

## Red and green

- **Red:** commit `da7304b8f` (`~/osprey-d246/studio3/IS5d2-red.log`).
  - vitest: **4 failed, 2 passed**. RN15 passes on the base, because no command is drawn anywhere. RN17 passes because the red commit
    already wrote the route with the rows; its own red is the plant below.
  - The scenario test passed at red, with its rows and route in the same commit. Its red is the plant.
- **Green:** commit `c3f634276`. `studio-runs-revert.test.ts` and `studio-runs.test.ts`: **15 passed**.

### Planted faults (rule 15)

`PLANT_WT=away-studio3 python3 ~/osprey-d246/studio_tools/plants_wt.py plants_is5d2`, logged at
`~/osprey-d246/studio3/IS5d2-plants.log`. **All 7 went red**, and the tree was clean after:

| Plant | Red |
| --- | --- |
| the command as a button in a form | RN12 |
| the load id left in the line for anyone | RN13, RN16 |
| the pack's choice drifting (`includes` for `startsWith`) | RN14 |
| a command shown when the rights are unknown | RN16 |
| React's sentence on a day with no load | RN15 |
| the row's route not written | RN17 |
| the same, in the scenario test | `test_the_real_inputs_have_no_problem` |

### Checks

`~/osprey-d246/studio3/IS5d2-checks.log`: checks.sh with the PB, CH and RN scenario files, the keyboard specs, and the gates.

| Check | Result |
| --- | --- |
| `npm test --workspace apps/pages` | **1457 passed** (74 files) |
| lint, typecheck, `no_react_check` | clean |
| pytest | **943 passed** |
| ruff | clean |
| keyboard | Default **21 passed**, GOV.UK **116 passed** |
| `doc_citations_check`, `ui_words_check`, `route_coverage_check`, `test_file_coverage_check`, `design_check` | all exit 0 |

## Review against the brief (as the line's verifier would)

- **Every acceptance point has a test:** RN12 to RN17.
- **Real call site:** React's own `revertCommand` and run words, not a copy.
- **Access control (rule 4):** the command is shown only for rights read and holding `revert_loads`. Rights not held show none, and
  the page holds no load id. Rights unread show none (RN16). The day's runs come from IS5d1's reads, whose refusals RN5 and RN6 hold.
- **Rights on a merge, promotion or revert:** this part *is* a revert's words. Nothing is posted, so no route can be reached. The
  command is text an operator runs with the Conduit stopped.
- **Citations re-read:**
  - `RunsTab.tsx`'s `revertCommand` is :48-55, the label :210, React's sentence :220-223 and `WhyNotLine` :227, as the brief says
    within a line;
  - `scripts/revert_load.py` `run` is :148;
  - `seed_internal.py`'s `--revert-load` is at :31 and :1216-1221, not :642-643 and :780-806;
  - `spec/09_INGEST_STUDIO.md`'s "Revert is a function in `services/ingest`" is :1148;
  - the model's revert is `app.py:12144`, not :12096-12113;
  - `MeResponse` is `rights.py:244-254`;
  - `IngestStudio.tsx:255` is where the brief says.
- **No folder walk, no fixed port, no section moved.**

**Findings:** none needing a change.

## What was not done

- A revert route or button. None exists, React has none, and a Conduit part would be the owner's.
- Promotions' revert (IS5d3a).
- **The Default twin** (owed for 0.7.5).

## Questions

None of the owner's kind. The brief's one question is built as (a): React's placeholder "<your username>". No Conduit read gives a
username, and the page reads no token's claims.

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
1. *Kind 4 (owner).* This part writes `studio-runs`' route, so the row counts as complete. But the GOV.UK day report lacks three things
   ADR-140 decision 16 gives every run report: the expert steps disclosed, *Open held rows*, and the schedules and watches. IS5d1's
   report lists them as not done, and no exception line covers them. See the unit report, Q6.
2. *Kind 3, open.* RN16 and RN17 cite page files rather than React, and the scenario check accepts any cited file. RN16's sentence is
   page-only.
3. *Kind 3, open.* RN16 plants only a failing rights read, not a refused one, which the brief also asks for.
4. *Kind 1, open, minor.* An empty `load_id` would draw a command; React tests it as falsy. `studio-command` has no wrapping rule.
5. *Kind 4 (owner), minor.* The revert command can draw a demo pack's name. That mirrors React exactly. Whether the name of a
   synthetic pack counts under the rule against naming a sector is the owner's call; see the unit report, Q8.

The command is drawn only to a reader whose rights were read and include `revert_loads`. Anyone else gets one sentence, and no load
id appears anywhere in the page. Checked, nothing found.
