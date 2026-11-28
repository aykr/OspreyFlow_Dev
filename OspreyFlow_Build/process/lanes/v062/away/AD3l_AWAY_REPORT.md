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
