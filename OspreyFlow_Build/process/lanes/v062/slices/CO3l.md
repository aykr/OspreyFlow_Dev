# Slice CO3l · CO3 · The PID seed's live test calls publish_reports_fallback as its signature is, with a guard that keeps it so

- **Build id:** CO3 (slice id CO3l).
- **Kind:** test-only, on the owner's standing (a). The owner's word of 29 November 2026, about 05:50 (RULINGS.md, item 6): a failed live test is a real red until shown otherwise; this one is shown to be a stale test.
- **After:** nothing.

## Why

In the owed live run `ab01b9cef8e064d2` (on `e60d5f9`), `tests/ingest/test_pid_seed_live.py::test_a_live_reports_run_with_resolution_on_enqueues_a_resolution_job` failed with `TypeError: publish_reports_fallback() missing 1 required keyword-only argument: 'source_location'` (`:416`).
- `scripts/seed_pid.py:2063`'s `publish_reports_fallback` has required `source_location` since `f304955` (3 November, "chapter 4's draft is a whole, mapped branch").
- The test's first call (`:330-334`) passes it as `source_location=seed_pid.source_of(INGEST, pid_files.REPORTS)`. The second (`:416`) does not. It is a live test, so no gate ran it since.

## What

1. **At `test_pid_seed_live.py:416`,** pass `source_location=seed_pid.source_of(INGEST, pid_files.REPORTS)`, as the first call does. Change nothing else in the test.
2. **A guard, red first (rule 15):** `OspreyFlow_Build/tests/ingest/test_pid_seed_live_calls_match.py`, a pure test (no store).
   - It reads `test_pid_seed_live.py` as syntax.
   - It finds every call to `seed_pid.publish_reports_fallback`, and to any other `seed_pid` coroutine the file calls with keywords.
   - It checks each against `inspect.signature` of the real function: every required keyword-only argument is given, and no unknown one.
   - It is red on main, naming `:416` and `source_location`, and green after the fix.
   - **Plant at the real shape:** remove the keyword from the first call and show the guard name it.
   - Say in your report which files it reads: the conductor writes its scan-map row if it walks a folder.
3. **Do not run the live test here.** It runs in the build account's owed run after the merge. Say so in your report.

Binding: process/CLAUDE.md rules 12 and 15; British English.

## Acceptance test

`OspreyFlow_Build/tests/ingest/test_pid_seed_live_calls_match.py` (new, red on main).

## Checks

- `test_test_file_coverage_check.py` (the new file is pure, so it must run in the plain `test` job).
- Ruff.
