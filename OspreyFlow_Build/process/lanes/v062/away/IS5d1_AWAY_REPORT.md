# IS5d1, away build report (29 November 2026)

An away build session on the server's build account, on the owner's word of 29 November 2026, in `~/away-studio3`, branch
`away/IS5d1`, cut from `away/IS5e3` at its report (`0741b3fe7`). Built to `drafts/studio:…/drafts_2026-11-28/studio/IS5d1.md`.
Nothing pushed, nothing merged into main. **No row is closed:** `studio-runs` closes with IS5d2, which writes the route. **A Default
twin is owed for 0.7.5.**

**This run was a restart.** The earlier session stopped before IS5e2 was built, so this part was not begun before the restart. It was
built in full in this session.

## What was built

### Scenario RN, first

Scenario RN is **directly after Scenario PB**, before DM, as INDEX.md places it. It has eleven rows, written from React's Runs tab
(`RunsTab.tsx`, `runsGrid.ts`) and the runs route. RN11 (scripts off) is the page's own duty.

The FUNCTIONS row `studio-runs` names B13 and RN1 to RN11. Its route stays `""` until IS5d2.

`tests/glass_trees/test_govuk_studio_runs_scenario.py` (new), on PB's pattern, holds:
- the rows, the page tests and the cited words;
- the section's place;
- the row's ids, and the route still empty;
- the module's id, path, method, tree and **place**;
- the page on its own line;
- the route once;
- the shown words for "recipe" and "publish";
- the walks.

Each has a planted fault. It is in `test_route_pins.py`'s `SCENARIO_TESTS` (one line).

### The page: `/studio/runs?case=…[&pipeline=<id>&day=YYYY-MM-DD]`

`server/runs.ts` (new) is the module `studioRuns`:
- id `studio-runs`, GET, `trees: ["govuk"]`, and `place: { area: "studio", id: "runs" }`, so **the GOV.UK frame's Runs tab opens it**;
- the Default tree's tab still goes to the workspace;
- its import and module are each on a line of their own in `pageList.ts`, last;
- `/studio/runs` is added to `tree-govuk/routes.yaml`.

The template is `tree-govuk/studio/runs.njk` (new), and the words are in `server/views/runsWords.ts` (new).

- **The table** (`govuk-table`):
  - caption "Runs for {dataset}", with React's intro sentence above it;
  - column headers: "Pipeline", then the nine days oldest first, each in words ("Wed 18 Nov", in UTC);
  - a row header for each deployed pipeline of the dataset: "{name} · v{n} · {deployed | needs attention}", the dataset map's words;
  - **each cell is a link** to `?pipeline=…&day=…` (the brief's question 1 (a), and INDEX's "cells are links"). Its text is the
    state in React's `STATE_WORDS`, with a visually hidden "{pipeline}, {day}: " before it, so the link's name is React's cell name.
    No mark is drawn. The chosen cell has `aria-current="true"`.
- **The legend** is a list in words, React's states and what each means.
- **The chosen day** is a `section` under the table: "{pipeline} · {day}", then the runs as a list in React's words:
  "{HH:MM} UTC — {trigger}, as {run_as}: {outcome and counts}". A watched run names its file, and withheld counts are said to be. Or
  React's "No run that day." or "Scheduled, not yet run today.".
- **Run now or schedule**: a link for each pipeline, "Run now or schedule {name} (v{n})", to IS5e1's page. React's select and button
  carry the same words.
- **Read the runs again**: a link to the page, as React's button. It carries the chosen day only when that day is one of the table's.
- **Reads (the brief's question 2 (a)): one additive `Frame` field, `runsByPipeline`**, in `server/studio.ts`. It holds the status and
  list of each deployed pipeline's runs as the readiness strip already reads them, beside `registry`. Nothing the Default frame draws
  changes, and no read is doubled (RN8). This is the one edit to a shared Studio file that INDEX.md allows IS5d1.
- **Refusals and failures:**
  - the registry refused (no `edit_pipelines`): one sentence, and no runs read;
  - every deployed pipeline's runs refused (no `run_pipelines`, or the case): one sentence, "Reading the runs is not available to you:
    …", with no row and no count;
  - one pipeline's runs refused or failing: its row says "Its runs could not be read." across the nine days, never "no run" (rule 2),
    and the others are drawn;
  - a run the page cannot read whole marks its pipeline's row the same.
- **A forged `pipeline`** (another unit's, another dataset's, a draft, or none) is drawn as nothing: no day section and nothing echoed.
  The page is byte for byte the plain page. A day that is not a date, or not on the grid, is the same.
- A draft, and another dataset's pipeline, is not a row. With none deployed, React's sentence and no table.

### The page's copies of React's grid

`runsWords.ts` holds `lastDays`, `stateOf`, `rowCells` and `STATE_WORDS`. RN1 runs each against React's own `runsGrid.ts`, loaded by URL
at test time, on the same inputs: every outcome with held counts of none, 0 and 3, both trees of schedule, and two dates. Two plants
show the comparison fails.

`runInWords`, `triggerInWords` and `meteringInWords` are copied from `admin/Schedules.tsx`. That file draws a screen, so it is not
loaded: RN3 holds the strings.

### Tests that pinned the Runs tab to the workspace, changed

- `test/server/places.test.ts`:
  - P3's GOV.UK tabs now say `4 Runs` → `/studio/runs`;
  - P4 and P6's fixtures took the id `studio-runs`, so they run on the real pages less the Runs page (`PAGES_BUT_RUNS`).
- `test/govuk/studio-frame.test.ts`:
  - SF6's GOV.UK tabs now include Runs;
  - SF6's throw-away Runs page leaves the real one out.
- `test/govuk/keyboard/studio-frame.spec.ts` (GF4) and `scripts-off/studio-frame.spec.ts` (GO3) followed "4 Runs" to the workspace.
  They now follow "3 Pipelines", which is still the workspace's (IS4a).
- `tests/glass_trees/test_page_lists_merge.py`: the two-places merge test named its fixture modules `studioRuns` and `studioSources`,
  which are now real names. It now uses `fixture{Place}Place`, **the identical hunk `away/IS5b2` already carries**, so the two lines
  merge cleanly.

## Acceptance tests

- `apps/pages/test/govuk/studio-runs.test.ts` (new): RN1 to RN9.
- `test/govuk/keyboard/studio-runs.spec.ts` (RN10) and `scripts-off/studio-runs.spec.ts` (RN11), through `test/govuk/studioRunsWalk.ts`
  (new), with Tab and Enter only:
  1. `openADaysRuns`: yesterday's cell, which held rows, opened and read;
  2. `runNowFromRuns`: "Run now or schedule Subscribers (v2)" followed to the Deploy page, and Run now pressed there.
- `tests/glass_trees/test_govuk_studio_runs_scenario.py` (new).

### Red

Commit `22d9e6f27` (`~/osprey-d246/studio3/IS5d1-red.log`):
- vitest: the file fails to load (no `server/views/runsWords.ts`);
- pytest: **5 failed, 41 passed**. That is the real inputs, the route once, the forbidden-word plant, and the two route-pin cases for
  the new test.

### Green

Commits `94a2c0278` (the page) and `9cc1ad488` (the frame walks).
- `studio-runs.test.ts`, `places.test.ts` and `studio-frame.test.ts`: **37 passed**.
- The scenario, route-pin and page-list tests: **68 passed**.
- The Runs walks: **4 passed**.

### Planted faults (rule 15)

`PLANT_WT=away-studio3 python3 ~/osprey-d246/studio_tools/plants_wt.py plants_is5d1`, logged at
`~/osprey-d246/studio3/IS5d1-plants.log`. **All 12 went red**, and the tree was clean after:

| Plant | Red |
| --- | --- |
| `STATE_WORDS` drifting | RN1, RN2, RN5 |
| `stateOf` drifting (blocked not needing a person) | RN1 |
| a cell's mark with no words | RN1, RN2, RN5 |
| a day header that is not a header | RN1 |
| local time shown | RN3 |
| an unread row drawn as no run | RN5 |
| the forged id echoed | RN6 |
| runs shown without the right | RN6 |
| a draft drawn as a row | RN1, RN2, RN5, RN6, RN7 |
| a second read per pipeline | RN8 |
| not the Runs place | RN9 |
| Run now or schedule not drawn | the walks (RN10, RN11) |

### Checks

`~/osprey-d246/studio3/IS5d1-checks.log`: checks.sh with the PB, CH and RN scenario files, the keyboard specs, and the repository
gates (`~/osprey-d246/studio3/tools/gates.sh`).

| Check | Result |
| --- | --- |
| `npm test --workspace apps/pages` | **1450 passed, 1 failed**: BD26 in main's own `boards-write.test.ts`, under load. It passes alone (17 passed), as the IS5e1 catch-up found for CS61. |
| lint, typecheck, `no_react_check` | clean |
| pytest (the brief's list with the PB, CH and RN files) | **943 passed** |
| ruff | clean |
| keyboard, first run | Default 21 passed, GOV.UK **2 failed**: GF4 and GO3 followed "4 Runs" to the workspace. Fixed as above (`9cc1ad488`). |
| keyboard, again | Default **21 passed**, GOV.UK **116 passed** (`IS5d1-keyboard2.log`) |
| `doc_citations_check`, `ui_words_check`, `route_coverage_check`, `test_file_coverage_check`, `design_check` | all exit 0 |

## Review against the brief (as the line's verifier would)

- **Every acceptance point has a test:** RN1 to RN9 in vitest, and RN10 and RN11 in the walks.
- **Real call site:** the grid copies are run against React's own module. The reads are counted from the fake's received requests.
- **Access control (rule 4), for every read:**
  - the registry without `edit_pipelines`;
  - the runs without `run_pipelines`;
  - a case not theirs;
  - a forged id, byte for byte against an unknown one and against the plain page.
- **The fake's runs route** refuses the right, then the case. It has **no recipe gate**: that was there before this part, and the page
  never asks for the runs of a pipeline outside the registry, so the gate is never reached. A forged `pipeline` is never sent to the
  Conduit (RN6, RN8).
- **Rights on a merge, promotion or revert:** none here.
- **Citations re-read.** The brief's lines have moved:
  - `recipe_runs_route` is `app.py:14469-14485`, not :14426-14442;
  - the frame's registry is `studio.ts:300` and its runs read :311, not :277 and :289-296;
  - `Frame`'s `registry` is :110, not :101;
  - React's legend is `RunsTab.tsx:185-188`.

  `RunsTab.tsx:102`, :118-122 and :200-217, and `runsGrid.ts:25`, :34, :44 and :57-64, are where the brief says.
- **No folder-walking test, no fixed port**, and the scenario section is in its place, which its test checks.

## What was not done (each React's, none in the brief)

- **A load's revert command** (IS5d2).
- React's "Open held rows" from a day (Monitoring's held rows).
- The expert steps disclosure on a day's report.
- The "Schedules and folder watches" table under the grid.
- Promotions, the drawn merge and external orchestration (IS5d3 to IS5d5).
- **The Default twin** (owed for 0.7.5).

## Questions

None of the owner's kind. Both of the brief's are built as (a): the cells are links, and the runs are one additive `Frame` field.

**For the morning (not the owner's kind; places where the page and React differ):**
1. **The day headers say the weekday** ("Wed 18 Nov"), as the brief asks. React's say "18 Nov".
2. **A run's time is said in UTC** ("06:00 UTC"), as RN3 asks. React shows the browser's local time with no zone.
3. **The rows are sorted by name**, through the dataset map's `mapRows` (DM5), as every GOV.UK Studio list is. React keeps the
   registry's order.

## Diffs for the owner

None.
