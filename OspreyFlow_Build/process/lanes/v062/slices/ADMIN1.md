# Slice ADMIN1 · AD3 · Admin as one server-assembled unit, ADMIN1 on bundle/admin (the GOV.UK frame as base-FRM1b, Admin ADM2 and ADM3, Inspect, Themes and AD3b as INS1, the last Themes parts, and the Welcome page WL1 from catchup/welcome) (the owner's word, 30 November 2026)

A server session assembled `bundle/admin` on origin/main and tested it whole. Its report, `process/lanes/v062/away/ADMIN_BUNDLE_REPORT.md` on that
branch, reads READY. **Read it whole.**

## Round 1 is the minimum (the owner, 30 November 2026)

**Merge `server-backup/bundle/admin` into your branch, then main, and run the row's checks. Fix only what stops them. Nothing else.**
Where main has moved, keep both sides (list and table rows, main's first).

- **Run the formatter first, before any finish check** (the owner, 30 November 2026): from `OspreyFlow_Core`, `ruff format .` and
  `ruff check --fix .` through the row's own environment, and commit what they change as its own commit. Then the checks.
- **The page tests run one file at a time on macOS** (`maxWorkers: 1` in `apps/pages/vitest.config.ts`, RULES1's `f46be473`, on
  main since 12:25): main brings it; keep it.
- **`process/lanes/v062/scan_rows/` is a protected path.** Your branch must hold no file there that main does not hold byte for
  byte: remove any the bundle brought (`git rm`). A pure walker the bundle adds needs a row; say which, and the conductor writes it
  on main as `scan_rows/ADMIN1.tsv`.
- **`tests/test_core_stands_alone.py`** refuses a committed Core file that names the Build folder.

Every open finding and question goes to the 0.7.1 backlog, under the owner's rule of 29 November 19:20. Security and access findings
are also named in 0.7.0's release notes as known issues. **Stop only for** something that stops 0.7.0 installing, starting or
upgrading, or a page not doing its job.

## The light verifier seat (the owner, 29 November 2026)

**One question: does this unit break anything?** Report what would stop a merge, and list the rest for the backlog in one block.

## Round 2 (the owner, 30 November 2026, about 19:45): the appearance backup, and DOCS1 taken in now

ADMIN1's proof was red in two tests. One holds, the other is not yours:

1. **Fix: `tests/harness/test_appearance_settings_backup.py::test_the_appearance_file_and_the_logo_come_back_byte_for_byte_from_a_backup`.**
   The appearance file came back from a backup **empty** (`b''` where the file's bytes were). A backup that returns an empty file is
   a part not doing its job, so it holds (the owner). Find whether the harness's backup or restore of the appearance volume, or the
   test, is wrong, show the red first, and fix the cause.
2. **Not yours, do not fix:** `tests/services/api/test_dataset_load_report.py::test_dl22_…` failed because the step's random run id
   held "12". It is main's flaky test (backlog row 88; the owner's `DL22_ID_FREE.diff`).

**Then take DOCS1 in now, without waiting for it to land:** merge `lane/slice-DOCS1` (its verified tip) into your branch, then main.
Resolve each clash as the rehearsal did: the "Clashes" section of `process/lanes/v062/away/REHEARSAL_REPORT.md` on
`server-backup/rehearse/070`, "bundle/admin, then bundle/docs" (file, side taken, why). Run the formatter first, then the checks.
