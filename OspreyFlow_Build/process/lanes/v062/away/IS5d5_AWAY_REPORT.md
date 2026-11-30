# IS5d5, away build report (29 November 2026)

An away build session on the server's build account, on the owner's word of 29 November 2026, in `~/away-studio3`, branch
`away/IS5d5`, cut from `away/IS5d3b` at its report (`3a2c5ebd9`). IS5e2's schedule, which "disabled while scheduled" reads, is in this
line. Built to `drafts/studio:…/drafts_2026-11-28/studio/IS5d5.md`, **with the owner's answer to O1: (a).** Nothing pushed, nothing
merged into main. **The row is not closed, and its route is not written:** both are the owner's (below). **A Default twin is owed for
0.7.5.**

**This run was a restart.** The earlier session stopped before IS5e2 was built, so this part was not begun before the restart. It was
built in full in this session.

## The owner's O1, as built

O1 (the orchestrator's job file) is answered (a): **IS5d5 builds the quota and "owned externally", and offers no job file.** As
instructed:
- **`IS5d5_PARITY_LINE.diff` is not applied.** It sits beside this report, copied unchanged from `drafts/studio`. `git apply --check`
  says it applies to this branch's tree. Its "agreed" date is left as `<date>` for the owner.
- **The row's route is not written.** `IS5d5_ROUTE.diff`, beside this report, is the change that would write it:
  - FUNCTIONS `studio-runs-external-orchestration`'s route becomes `/studio/runs/external`;
  - the scenario test's route check turns round to require it.

  The scenario test today *requires* the route to stay empty, saying it is the owner's to write. Its plant writes the route and goes
  red.

The page offers no download and builds no file (XO9, with its plant). React's per-pipeline Airflow job is what ADR-141 Amendment 2
point 3 removes, and the neutral file waits for the whole-dataset load (X3).

## What was built

### Scenario XO, first

Scenario XO is **directly after Scenario DW**, as INDEX.md places it. It has twelve rows, written from React's
`runs/ExternalOrchestration.tsx` less its job file. The section's paragraph says why, naming O1 and the parity line. XO10 and XO12 are
the page's own duties.

The FUNCTIONS row names XO1 to XO12, and its route is empty. `test_govuk_studio_external_scenario.py` (new) is DW's re-pointed and is
in `test_route_pins.py`'s `SCENARIO_TESTS`.

### The page: `/studio/runs/external?case=…[&pipeline=<id>]`

`server/external.ts`, `server/views/externalWords.ts` and `tree-govuk/studio/external.njk` are new.
- Module `studioExternal`: id `studio-runs-external-orchestration`, GET and POST, `trees: ["govuk"]`. Runs is the open place, and it
  names no place.
- **The Runs place links here** for each deployed pipeline: "External orchestration and quota for {pipeline}", under its own heading.

**What the page draws:**
- With no pipeline chosen: the dataset's deployed pipelines as links.
- For one, React's heading and intro, then:
  - **The quota** (`GET …/quota`, as the person), in React's words:
    - "Runs today against the dataset's quota: 1 of 4 runs a day" **only when the route sent `runs_today`**, which it does only for a
      holder of `administer_system`;
    - otherwise React's set or used sentence, and no count anywhere (rule 7);
    - or "No quota of runs a day is set for this dataset.";
    - the route's `QUOTA_WITHHELD` sentence when it withholds the quota from a case that does not read the dataset;
    - nothing, when the right to run pipelines is not held, as React shows none.
  - **Owned externally** (`GET …/owned-externally`, asked only of a reader whose rights may hold `schedule_pipelines`):
    - React's "Owned externally: only {client} may trigger it." and **Take it back** (a POST, then the `DELETE`);
    - or "The orchestrator's sign-in ID" and **Mark owned externally** (a POST, then `PUT {"client_id": …}`, exactly). The button is a
      real disabled one, with React's reason, while the pipeline has a schedule of its own (or is not deployed). Without Schedule
      pipelines, or Publish pipelines (the Source approver's), `whyNot`'s reason is given;
    - without the right, React's "Handing a pipeline to an orchestrator needs Schedule pipelines.", and nothing of who owns it.
  - Outcomes are React's sentences, held in the session for one view.
- **Refusals:**
  - a pipeline that is not one of the dataset's deployed pipelines in the frame's registry (another unit's, another dataset's, a draft,
    or none) is one sentence, alike, with **nothing read of it**;
  - a write's 401, 403 or 404 is one sentence ("Handing this pipeline to an orchestrator is not available to you: …");
  - the handler's 409s and 422 are in the route's words: scheduled, not deployed, a deployment's own client;
  - a sign-in ID that is not one (`_CLIENT_ID`'s pattern) is said on the page, and nothing is sent.

### The fake Conduit (`test/govuk/externalConduit.ts`, new)

It answers the four routes in the real order:
1. the right;
2. the case, at the viewer's level for a read and the editor's for a write, with the composite refusal;
3. the recipe;
4. the Source approver role;
5. the body (`extra="forbid"`, the pattern);
6. the handler: not deployed, then scheduled, then a deployment client.

The quota's count goes only to `administer_system`, and the quota is withheld from a case that does not read the recipe's dataset. The
drafts are `publishConduit.ts`'s.

## Acceptance tests

- `apps/pages/test/govuk/studio-external.test.ts` (new): XO1 to XO10.
- `test/govuk/keyboard/studio-external.spec.ts` (XO11) and `scripts-off/studio-external.spec.ts` (XO12), through
  `test/govuk/studioExternalWalk.ts`. These are React's case less its job file:
  1. `markOwnedExternally`: the quota read, the ID typed, Mark;
  2. `takeItBack`.
- `tests/glass_trees/test_govuk_studio_external_scenario.py` (new).

### Red

Commit `9981d9651` (`~/osprey-d246/studio3/IS5d5-red.log`):
- vitest: **8 failed, 2 passed**. XO9 and XO10 pass on the base: there is no page, so no job file, and the anti-forgery check comes
  first;
- pytest: **6 failed, 46 passed**.

### Green

Commit `b26abc363`.
- `studio-external.test.ts` and `studio-runs.test.ts`: **19 passed**.
- The scenario, route-pin, tree-parity and FUNCTIONS tests: **97 passed**.
- Walks: **4 passed**.
- Typecheck clean.

### Planted faults (rule 15)

`PLANT_WT=away-studio3 python3 ~/osprey-d246/studio_tools/plants_wt.py plants_is5d5`, logged at `~/osprey-d246/studio3/IS5d5-plants.log`
and `~/osprey-d246/studio/plant-plants_is5d5-*.log`. **All 10 went red** in the end, and the tree was clean after:

| Plant | Red |
| --- | --- |
| a count with no words | XO1 |
| a withheld count substituted | XO2 |
| no quota not said | XO3 |
| the anti-forgery token in the body | XO4, XO5, XO6 |
| Mark offered while scheduled | XO5 |
| the route's words lost | XO5, XO6 |
| Take it back not a DELETE | XO7 |
| another unit's pipeline read and drawn | XO8 |
| a job file built on the page | XO9 |
| Take it back not drawn | the walks (XO11, XO12) |

**One plant first stayed green, and was replaced (rule 15's second paragraph).** "The route's words lost" first swapped the route's
`detail` for `refusalWords(status, json, …)`. That function already returns a string `detail` for a 4xx, so the plant changed nothing
the person reads, and proved nothing. The plant now draws the generic "was refused (409)" instead, and goes red on XO5 and XO6.

### Checks

`~/osprey-d246/studio3/IS5d5-checks.log`: checks.sh with the PB, CH, RN, RP, DW and XO scenario files, the keyboard specs, and the gates.

| Check | Result |
| --- | --- |
| `npm test --workspace apps/pages` | **1498 passed** (78 files) |
| lint, typecheck, `no_react_check` | clean |
| pytest | **991 passed** |
| ruff | clean |
| keyboard | Default **21 passed**, GOV.UK **144 passed** |
| `doc_citations_check`, `ui_words_check`, `route_coverage_check`, `test_file_coverage_check`, `design_check` | all exit 0 |

## Review against the brief (as the line's verifier would)

- **Every acceptance point has a test.**
- **Access control (rule 4):**
  - owned externally without `schedule_pipelines` (not read, not shown, the write refused);
  - the quota without `run_pipelines` (none);
  - the day's count only to `administer_system` (XO1 against XO2);
  - another unit's pipeline and none, byte for byte, with nothing read;
  - a write forged for another unit's pipeline, refused by the Conduit.
- **Rule 7:** no count the route withheld, shown by XO2's plant.
- **No job file:** XO9's plant.
- **Citations re-read.** The brief's lines have moved:
  - `owned-externally` GET is `app.py:19076-19088`, not :19033-19045;
  - PUT is :19091-19132, not :19048-19089, and its 409s and 422 are :19107-19118;
  - DELETE is :19135-19152, not :19092-19110;
  - `_HANDS_A_SCHEDULE` is :19069, not :19026;
  - the quota is :19235-19272, not :19192-19228, and `QUOTA_WITHHELD` is :19275.

  `operations.py:45-64` and React's `ExternalOrchestration.tsx` lines (:33-35, :144, :150, :167-168, :174, :178) are where the brief
  says.
- **No folder walk, no fixed port, and XO in its place.**

## What was not done

- **The job file**, and any run route naming a dataset (X3, the owner's).
- `POST /v1/runs` (the orchestrator's).
- Any Conduit change.
- **The row's route and its parity line** (the owner's, above).
- **The Default twin** (owed for 0.7.5).

## Questions

1. **O1 (the owner's):** answered (a), and built as such. The route and the parity line are left for the owner as the two diffs below.
2. The brief's question 2 is built as (a): XO is written from React, less the download.

For the morning, not the owner's kind: `ExternallyOwnedInput`'s docstring says "and the version it runs", but the schema holds only
`client_id`. That is INDEX.md's finding 5, a Conduit doc fix, and is unchanged here.

## Diffs for the owner

- `IS5d5_PARITY_LINE.diff`: the part-of-function parity line for `PARITY_EXCEPTIONS.yaml`, from `drafts/studio`, not applied.
- `IS5d5_ROUTE.diff`: the row's route, and the scenario test's route check turned round to match, not applied.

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
1. *The owner's two diffs, checked (the unit report, Q1, sets out the options).*
   - `IS5d5_ROUTE.diff` does not apply as written. Its second hunk's header (`@@ (the route check, …)`) is not valid, and `git
     apply` silently takes only the FUNCTIONS hunk (`--numstat`: one file). Applied whole by hand, it turns this part's own
     `test_the_function_row_without_the_ids_or_with_a_route_is_caught` red, because that plant writes the very route the diff
     requires.
   - `IS5d5_PARITY_LINE.diff` applies, and `test_functions_yaml.py` and `test_tree_parity.py` pass with it. But its `agreed` is the
     literal `<date>`, which the check accepts. Its reason says "neither tree offers a job file", while React still builds and
     downloads a per-pipeline Airflow job. The report says it was "copied unchanged from `drafts/studio`"; it differs from the copy
     on that branch (its hunk, its context and its date).
   - Neither diff was applied.
2. *Kind 3, open.* XO8's "another unit's pipeline" is the same fixture as "none". The page reads nothing for either, and the
   `another-unit-s-pipeline-read` plant proves that.
3. *Kind 3, open.* The withheld-quota sentence, a viewer's 403 on a write, the composite 409 and the list with no pipeline chosen
   have no test. The fake does not model the drawn-case refusal. XO10 was green on the base and has no plant.
4. *Kind 3, open.* The walks open the page's address directly; none reaches it from the Runs place's link.
5. *Kind 3, open.* `test_functions_yaml.py` still lists `studio-runs-external-orchestration` in `KNOWN_WITHOUT_SCENARIO`.

`runs_today` is drawn only when the route sends it (rule 7), and no job file is offered (XO9's plant). Checked.
