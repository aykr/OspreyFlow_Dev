# The v0.6.2 slice line, closed: notes for whoever builds the next release

Written by the conductor on 2 December 2026, after v0.7.0's release. **The line has stopped** (the owner's ruling of 30
November: "the line stops after 0.7.0"). Nothing in it is running: no seat, no merge, no train, no tick.

## Where things stand

- **v0.7.0 is released** (https://github.com/aykr/OspreyFlow/releases/tag/v0.7.0), from main's `16f8c63`. The report,
  item by item, is `release070/REPORT_v0.7.0.md`; `slices/RL2.md` has the story of the day.
- **Main moves to `v0.7.1-dev`** by `NEXT_DEV_V071.diff` (VERSION, the poc manifest's version, three version tests, and
  DL22's test fix), a diff for the owner's hand. Until it lands, main's `VERSION` says the bare `v0.7.0`, so a checkout of
  main reports itself as the released 0.7.0.
- **Fixes are promised "in the next release", with no date** (the owner's ruling of 30 November). The notes' "Known
  security issues" and "Known gaps" sections are that promise, item by item.
- **The backlog is `BACKLOG.md`**, rows 1 to 98; rows 73 onwards were written for 0.7.1. Rows 93 to 98 are the release's
  own findings. The owner's rulings are `RULINGS.md`, newest first.

## What to read first

1. `RULINGS.md`, the top three sections (1 and 2 December).
2. `slices/RL2.md`, "Released" and "How 0.7.0 closes".
3. `BACKLOG.md` rows 85 to 98, and the notes' known issues in `OspreyFlow_Core/CHANGELOG.md` under `## v0.7.0`.
4. `release070/REPORT_v0.7.0.md`, for what was shown and what was not (the GPU golden set; the upgrade test).

## What the release taught (each is a backlog row or a ruling)

- **A commit green in CI the night before can fail the release's scan in the morning** (rows 93, 94): scan with the
  release's own Trivy and the day's database immediately before tagging.
- **Run CI's own command on the exact commit**, never a sample of files: a ruff line-length error passed a
  before-and-after count on chosen files and failed CI's `ruff check .` (`LINT_STAND_IN`).
- **A watcher that reruns "anything with no failed test" reruns scan findings and lint errors.** Rerun only on a crash
  signature in the job's log, or when every failed test is a known flake, and test the rule on real logs, red and
  green, before trusting it (the conductor's `watch_release_ci.py`, 2 December).
- **A local `node_modules` drifts from the lockfile** (the owner's Mac had `@sigma/node-image` 3.0.0 where the lock says
  4.0.2): check a Node gate on a clean `npm ci` checkout before calling it red or green.
- **`.trivyignore` has 43 lines that expire on 14 December 2026** (row 95): the first thing the next release meets.

## Left uncommitted, and why

- `REPORTS_TO_OWNER.md`: the conductor's running log to the owner, never committed by this line.
- `resume.tsv`, `standing.tsv`, `dial.yaml`, `accounts.yaml`, `live_released.tsv` and `OspreyFlow_Core/osprey.yaml`: the
  owner's own files.
- The older `*.diff` files in this folder that were never committed: each was applied, refused or superseded at the
  time; the ones the release used are committed here.
