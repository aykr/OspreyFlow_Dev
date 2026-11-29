# AD3l: away report (28 November 2026, overnight away session)

Branch `away/AD3l`, cut from `away/AD3c`. Built to `drafts/admin-frame:…/admin_frame/AD3l.md`. Nothing pushed, merged into
main or rebased.

## What was built

- **Scenario OP, written first** in `spec/08`, directly after Scenario AX (OP1 to OP12). The `admin` row's `scenario` adds
  OP1 to OP12 after AX's ids. The AX scenario test now reads AP's and AX's ids as the row's prefix, so later sections can
  append theirs.
- **The section `operations`** (`server/admin/operations.ts`): label "Operations", group Running, order 1, right
  `operate_schedules`, one line in `sections.ts`. It lives at `/admin?section=operations[&days=1|7|30]` and
  `&schedule=<id>`. It is read-only and follows the React section's order and headings:
  - what ages and when, and the promotions waiting for review (Load, Into, Sent, Waiting, with an Overdue tag);
  - runs and what they cost, with the window as a GOV.UK `GET` form of three radios and *Show*;
  - the scheduler's health, external triggers, budget alerts and run quotas;
  - schedules (Pipeline, Case, Schedule, Next run, Last run), each linking to its runs.
- **How it reads.** It reads the ageing, then the runs, then the schedules. A schedule's page reads the schedules (for
  its name, and to know it is one), then its runs. Any refusal is the 404 page, and nothing more is asked. A 401 is the
  session's. A failure or an unreadable body is a 502 with no part of the section drawn. A window or schedule the page
  did not offer is the 404 page, with nothing asked.
- **O-A5 (a), as the owner answered.** When a schedule's runs number 50 (the route's cap), the page says "The latest runs
  are shown, up to 50; older runs are not listed here." The page cuts nothing itself. The Conduit part (a `more` flag) is
  not mine; the conductor adds its backlog row.
- **Q2 (a).** Who sent a promotion and a schedule's owner are left out, as "who made it" is. **Q3 (a).** Three windows; any
  other `days` is the 404 page.
- **F2's macro, at its second real call site.** The runs page says once that some counts are withheld, with no number.
  Each withheld run reads "counts withheld — <reason>", in the shared words.
- **Convention 5, the run ledger's words kept once.**
  - `OPERATIONS_WORDS`, `TRIGGER_WORDS`, the outcome words, `COUNTS_WITHHELD_REASON`, `meteringInWords`, `runInWords` and
    `triggerInWords` moved byte for byte (two consts made exportable) to
    `packages/glass-shared/src/admin/operationsWords.ts`.
  - React's `Schedules.tsx` and `OperationsFigures.tsx` import them back and re-export them for their existing importers
    (the Studio, Reports, the alerts panel and the tests), which are unchanged.
  - The workspace's unit run is green: 413 files, 4005 tests.
- **The fixture** `test/govuk/adminOperationsConduit.ts`:
  - the four reads and `GET /v1/me/rights`;
  - 401, and 403 `right_required` for `operate_schedules`;
  - `days` outside 1 to 90 or not an integer is a 422;
  - an unscheduled recipe's runs are 404 `schedule_not_found`;
  - the write paths are served but their success is not modelled (500), for AD3m.
- **Tests**:
  - `admin-operations.test.ts` (OP1 to OP12, with plants), holding the stub's declarations to the package's types;
  - `test_govuk_admin_operations_scenario.py` (9 plants), which walks no folder;
  - `keyboard/admin-operations.spec.ts`: the window by arrow keys and Enter, and a schedule's runs link and back.

## Red, then green

- Red (`~/osprey-d246/admin/AD3l-red.log`): `Cannot find module '../../server/views/adminOperationsWords.js'`.
- Green (`AD3l-green1.log`): the operations, index and people tests, 45 of 45. The first green run had OP1 red because its
  own plant anchor was wrong (`</td>`, where the load is a `<th>`); the plant was fixed and now changes the page and is
  caught.
- Typecheck was red once (`ScheduleRunView` is not exported by the real package, and the stub lacked the generated type's
  index signature). It was fixed and is green, and the page service's build is clean.

## The checks

`AD3l-checks.log`, `AD3l-workspace.log`, and the reruns:
- pages: 1230 passed, 3 failed.
  - Two are the known traversal probes (the wrapper's `TMPDIR`).
  - `cases.test.ts` CS9 failed under load; it passed alone, 36 of 36.
- Workspace unit: 4005 passed.
- Keyboard (`keyboard/admin-`): 7 passed.
- pytest of the row's files plus the shared-leaves tests: 868 passed and 2 failed. The two were my own merge test, which
  added a section named `operations` that now exists for real. It now adds sections no part adds, and it passes, 29 of 29.
- lint, typecheck, `no_react_check` and ruff: clean.

## Not done

No `slices.tsv` row, and no backlog row for O-A5's Conduit part (the conductor's).

## Questions

None new. O-A5 is answered (a) and built as (a).

## Catch-up, 29 November 2026

A catch-up and self-review session on the server's build account (worktree `~/away-cu-admin`), on the owner's word of 29
November. Nothing pushed, merged into main or rebased.

**For the owner (not decided here).** The scheduler's refusal reasons may name a schedule's owner. The Conduit puts the
run's owner's name in place of their account id in a refusal's words (`services/api/operations_rollup.py`, `_named`), and
the page draws those words as sent ("Refused N times: …"). The ruling leaves "who made it" out for 0.7.0 on every page
but Audit, and convention 3 applies it. Whether it reaches free text the Conduit writes is the owner's to say. The options
are: the page draws no refusal reason (only the count); or a Conduit part words the reason without the name; or it is
left as it is. Nothing was changed. The Ran as column (finding 1) was a whole field, named as an owner, so it was taken
out.

**Level with main at `ac0fb1d5e`**, through `away/AD3c` (merged twice: once at the start and once for its report's
citation fix). `origin/main` was already contained. No conflicts. Scenario OP is still directly after AX.

**Tests and checks**, through `d246_ns.sh` (nice 19); logs in `~/osprey-d246/cu-admin/AD3l-*.log`:
- acceptance: `admin-operations.test.ts` with `admin-index.test.ts`, 27 passed;
- `npm test --workspace apps/pages`: 1282 passed, 3 failed. Two are the known traversal probes. The third is CS61 (a 5 s
  timeout under the full suite at nice 19; it passed alone twice, and it is not an Admin file);
- lint, typecheck, `no_react_check`, ruff: clean;
- workspace unit run: 413 files, 4005 tests passed. The part changed React files (`Schedules.tsx`,
  `OperationsFigures.tsx`), so convention 5 wants this run in the row's checks; the proposed row lacks it;
- pytest, the row's files plus `test_govuk_admin_operations_scenario.py` and the two `glass-shared` tests: 893 passed;
- keyboard and scripts off, `playwright … keyboard/admin- scripts-off/admin-`: 9 passed;
- the five checks:
  - `ui-words-check`, `design-check`, `route-coverage-check` and `test-file-coverage-check` passed;
  - `citation-check` was red once, on this session's own AD3c section (a path missing its `tests/` prefix). That was fixed
    on `away/AD3c` and merged here, and the check now passes.

**Findings and fixes**

1. **The External triggers table named a run's owner ("Ran as"), on a page that is not Audit.** The test's own list of
   people the page must never name described "who a run ran as". But the list left out the fixture's `ran_as_name`
   ("Runner Synthetic"), so the check passed on a page that printed the name. The Conduit says of that field "A run's
   owner is named". Convention 3 leaves a schedule's owner out.
   - Red, `8fd14969b`: OP1 and OP11 named "Runner Synthetic".
   - Green, `a3fa1e560`: the column was removed. The scenario's prose now names it among what is left out.
2. **A part of the runs body that was not a list threw instead of being "could not be read" (rule 2).**
   `scheduler.refused` was looped over before it was checked, and `external`, `alerts` and `quotas` were not checked at
   all, so `external: {}` was a 500.
   - Red, `8fd14969b`: OP12 with five such bodies.
   - Green, `a3fa1e560`: every looped part is checked to be a list first, and such a body is the 502 page.
3. **OP12's "scripts off" had no browser case.** There is now `scripts-off/admin-operations.spec.ts`, the keyboard walk
   with `javaScriptEnabled: false`, named in OP12's row (`2657306d9`). It was shown red by a Show button made script-only.
4. **The brief's planted faults had never been shown red (rule 15).** The harness (`~/osprey-d246/cu-admin/plant.py`,
   `plants-AD3l.json`) plants each fault in the real module, runs its case and restores the file. **10 of 10 went red, each
   for its stated reason** (`AD3l-plants.log`):
   - OP2: the runs asked after the ageing's refusal;
   - OP3: the schedules asked after the runs' refusal;
   - OP4: a refused schedules read drawn as unreadable;
   - OP5: the window not passed on;
   - OP6: any window taken;
   - OP7: the sentence left out at 50;
   - OP8: the sentence shown at any count;
   - OP9: a withheld count printed;
   - OP10: the rights asked first;
   - OP12: the scripts-off plant from finding 3.

**Still open (the conductor's)**
- OP3's fixture answer is labelled "another unit". The real runs route never refuses another unit; it filters to the
  reader's unit. Nothing tests another unit's reader against the same data. A fixture that filters by the reader's unit
  would close this.
- OP10 runs with one schedule, so "a read per schedule" is only weakly shown.
- Some React words were copied into `adminOperationsWords.ts` rather than moved: "Units read", the lede, and the column
  headings.
- The proposed row's checks should add `npm exec --workspace apps/workspace -- vitest run` (convention 5), and the
  scripts-off spec.
- The browser specs are still not in CI (`ci-wiring.patch`).
