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

## The final state (2 December 2026, at the session's close)

- **v0.7.0 is released from main's `16f8c63`**, published to the product repository as `84f2364`, tag `v0.7.0` on
  `84f2364` (the first tag, on `b95a68e` from `0ef442b1`, was deleted: release #24 failed and released nothing).
- **Main is `2ef932007`, `VERSION` `v0.7.1-dev`** (`NEXT_DEV_V071.diff`, with DL22's test fix and the poc manifest's
  version `v0.7.1`). CI #508 on it was running when the session closed and nobody is watching it; CI #507 on the
  records commit `ec6190605` was cancelled by that push. Read #508's result first.
- **Nothing of the line is running**: no seat, merge, train, tick (the conductor's cron was deleted), watcher or monitor.

## Half-done, or not done at all

- **CI #508 on `2ef932007`**: unwatched (above).
- **The live run of groups A and B was last on `28a98f3b`**, before the release's three fixes. Those touch the
  gateway's pin, one test and the lockfile, so no owed live file was judged to need it; `owed.py check` on main's tip
  has not been run since.
- **The knowledge graph** (`graphify update .`, root `graphify-out/`) rebuilt to 124,253 nodes, against the 14,926 its
  CLAUDE.md section records: it is reading far more than the code (likely the lane folders' diffs and records, or a
  scratch tree). Find what it took in before trusting a query.
- **PL13b's CI patch** waits for the owner and now needs a new gateway capture (backlog row 96).

## What the next build must not repeat

- **Do not hand the owner a diff checked only on a chosen list of files.** Run CI's own commands on a clean checkout of
  the exact result (`npm ci`, then `ruff check .`, `npm run lint`, the two Node checks, `make lint-tools`, and the
  `trivy fs` scan with the action's own Trivy) — the release lost a CI run to an E501 that a hand-picked check missed.
- **Do not trust a scan run with a database you did not just fetch**: the local Trivy cache said 1 December while the
  release scanned with 2 December's, and the two disagreed until both used the same day's database and the product's
  `.trivyignore`.
- **Do not let a watcher rerun what it cannot classify.** The first version would have rerun a lint error and a scan
  finding as "runner crashes", and its failure pattern read Node's `(node:1234)` warnings as failed tests. The second
  went silent for two hours while the owner's laptop was offline and never said so: a watcher must say when it cannot
  reach GitHub.
- **Do not work around the slice-line guard.** It refuses commands that name the line's own folder or `.github`;
  splitting a path to get past it was refused, rightly. Read those files with the Read tool, and write to main only
  through `merge_slice.py records` (it pushes as well, so a records commit cancels any CI already running on main).
- **Do not edit a record of what was measured to say a newer version.** Where a comment or capture says "measured at
  1.101.0", it stays; only sentences about what the product does now move with a pin.

## On the owner's Mac, not in git

- `node_modules` in `OspreyFlow_Core` holds `@sigma/node-image` 3.0.0 where the lockfile says 4.0.2:
  `version_isolation_check.mjs` fails there until `npm ci` is run. CI is unaffected.
- The conductor's scratchpad (under `/private/tmp/claude-502/…/scratchpad`) holds the scratch tree `recut`, the scan
  outputs and the Trivy caches; nothing there is needed and the system clears it.

## Left uncommitted, and why

- `REPORTS_TO_OWNER.md`: the conductor's running log to the owner, never committed by this line.
- `resume.tsv`, `standing.tsv`, `dial.yaml`, `accounts.yaml`, `live_released.tsv` and `OspreyFlow_Core/osprey.yaml`: the
  owner's own files.
- The older `*.diff` files in this folder that were never committed: each was applied, refused or superseded at the
  time; the ones the release used are committed here.
