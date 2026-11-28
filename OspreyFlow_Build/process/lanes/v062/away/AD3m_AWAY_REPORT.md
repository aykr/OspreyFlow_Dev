# AD3m: away report (28 November 2026, overnight away session)

Branch `away/AD3m`, cut from `away/AD3l`. Built to `drafts/admin-frame:…/admin_frame/AD3m.md`. Nothing pushed, merged into
main or rebased.

## What was built

- **Scenario OP's action rows, written first** (OP13 to OP24, in place after AD3l's rows). OP11 was amended to cover the
  write forms. The `admin` row lists OP1 to OP24. The OP scenario test reads both page tests.
- **The actions on `/admin?section=operations`**: plain POST forms to the section's own address, with the anti-forgery
  token first. Each makes one call built in `server/admin/operations.ts`, so the form is never passed on, then answers
  `303` back to the section. The next view says what was done, once (`req.session.operationsSaid`, words only).
  - *Pause* (`POST …/pause` with `{}`, as React sends it), *Resume* and *Run now*, on each schedule's row.
  - *Change*, a link to `&schedule=<id>&change=1`. That form reads the schedules first, so the Conduit decides who may see
    it and which schedule is one. It offers the cron line and the time zone (left empty: none sent), sent as `PUT …/{id}`.
  - **A run quota**, on each quota row, offered only to a holder of both `administer_system` and `operate_schedules`. The
    rights come from the frame's one read: `page.ts` now passes `rights` to a section's template. A holder of one right
    sees the React words "Setting a quota needs Administer system…".
  - **The promotion alert's days**: 1 to 90, checked on the page before anything is sent.
- **Q1 (a), the alert share kept.** A quota save sends exactly `{"runs_per_day", "alert_at_share"}`, with the row's own
  share. React's save sends no share, so it resets the share to 0.8: **a React finding for 0.7.5's twin list.**
  **Q2 (a)**: no pause reason is asked. **Q3 (a)**: no confirmation on *Run now*.
- **Refusals**:
  - 403 and 404 are the 404 page;
  - 409 `run_refused` is "Not run: <words>", and `composite_read_only` is shown in its own words;
  - 422 `schedule_refused` returns the change form with a GOV.UK error summary, the words on the cron field, and the
    answers kept;
  - 503 says "Run quotas are not available just now…";
  - no answer or anything else says "That could not be done just now. Nothing has changed.";
  - a missing anti-forgery token is the service's 403, and nothing is sent.
- **A finding, fixed here (OP24): a pause's reason holds a principal's id.** The real pause route writes `paused_reason`
  as `paused by {principal.id}` plus `: <reason>` (`services/api/app.py`, `pause_schedule_route`). AD3l drew that reason
  as it came, and so does the React section, so an account's id would show on the page. The page now says "Paused" and
  the reason given, if any (`pauseWords` and `pauseReason` in `adminOperationsWords.ts`), for both a schedule's row and
  the scheduler's paused list. **For the conductor:** React shows the id today (a twin item), and the Conduit could word
  the reason without the id. That would be a Conduit part, not mine.
- **The fixture now models the writes' answers and refusals in the route's order**:
  - 404 `schedule_not_found`;
  - 409 composite and 409 `run_refused`;
  - 422 `schedule_refused` (fewer than five fields, more often than every 15 minutes, or an unknown zone);
  - a quota checks `administer_system` before `operate_schedules`, `extra="forbid"`, a bad scope is 422, and no store is
    503;
  - the alert days check `extra="forbid"` and 1 to 90;
  - a pause's reason in the real route's words, with a synthetic principal id.
- **Tests**:
  - `admin-operations-actions.test.ts`, OP13 to OP24;
  - `admin-operations.test.ts`'s OP11 control check widened to the write forms (POST to the section, token first, no
    control outside a form), with two plants;
  - `keyboard/admin-operations.spec.ts`, three new cases: Pause by Enter; the change form by keyboard; the alert days and
    a quota typed and saved.

## Red, then green

- Red (`~/osprey-d246/admin/AD3m-red.log`): 10 failed and 2 passed of 12. The two that passed were OP21 and OP22, the
  refusal cases: before the build every POST was already the 404 page, because the section had no write. After the
  build they hold because the page maps the route's 403 to the 404 page and the anti-forgery check runs first.
  **Neither has a plant of its own.** That is a gap the verifier should weigh: by rule 15, these two cases passing does
  not show the checks can fail.
- Green (`AD3m-green1.log`): the actions, operations and index tests, 39 of 39, on the first run after the build.
- Keyboard: all ten Admin specs passed.

## The checks

`AD3m-checks.log` and the reruns:
- pages: 1243 passed, 2 failed (the known traversal probes, the wrapper's `TMPDIR`).
- typecheck was red once: the test's own field arrays were typed too narrowly. Fixed; typecheck is green.
- lint, `no_react_check` and ruff: clean.
- All of `OspreyFlow_Build/tests/glass_trees/`: 1771 passed, 24 skipped.

## Not done

- **A new quota for a dataset or unit not yet listed is not offered.** The brief names the quota's own row. React has one
  general form (scope, key, runs), and offering it here without the existing share would bring back the reset of
  question 1. If wanted, it is a small follow-up: it needs a read of every quota, since the rollup lists only the quotas
  used in its window.
- No `slices.tsv` row.

## Questions

None of the owner's kind. Two items for the conductor: the pause-reason id (React twin, and possibly a Conduit part), and
the new-quota form.
