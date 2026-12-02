# OspreyFlow v0.7.0 — the release report (RL2 item 9)

**Released 2 December 2026, 10:58:57 UTC**: https://github.com/aykr/OspreyFlow/releases/tag/v0.7.0, from the product
repository's commit `84f2364`, published from main's `16f8c632334c11a0e728ce02708e748b5cc8226d`. Release workflow
run #25 (46864644835): `notes`, the eight images (built for two platforms, scanned, pushed, signed keyless by the
workflow's identity) and `release` all green, 10:47 to 10:59. The release carries the install page, the chart
`ospreyflow-0.7.0.tgz` and `versions.lock`, each with its Sigstore bundle. Tagging, publishing and pushing were the
owner's.

## How the release commit came to be `16f8c63`

| Commit | What | Why |
| --- | --- | --- |
| `c2dd59f2` | `RELEASE_V070`: VERSION v0.7.0, the CHANGELOG's section dated 2026-12-01, the four guides and their PDFs | the cut |
| `0ef442b1` | `SITES_V070`: the marketing sites' claims rechecked against v0.7.0 | the first published commit (release #24, 05:10) |
| `b0c2dbf` | `CVE_LITELLM_V070`: LiteLLM 1.101.0 -> 1.101.3, and the licence register as the owner ruled | release #24 failed: its litellm image scan found CVE-2026-114612 (HIGH), new in Trivy's database overnight; nothing was released under that tag |
| `da322b9` | `LINT_STAND_IN`: one comment line within ruff's 100 | CI #504's `lint` (E501 in a line `CVE_LITELLM_V070` wrote) |
| `16f8c63` | `WS_8230`: `ws` 8.22.0 -> 8.23.0 in `package-lock.json` | CI #505's `trivy` file scan: CVE-2026-140009 (HIGH), new that morning, through `apps/pages` |

The tag `v0.7.0` was deleted from the product repository and pushed again at `84f2364` (the owner, 2 December: nothing
had been released under the first).

| RL2 item | Result | Evidence |
| --- | --- | --- |
| 1 Release blockers | Cleared | BLOCKER 1: PL7f merged `6d821f40`; `pages.enabled` off; the guide and schema say "not for use yet". BLOCKER 2: AD1c merged `e4a69547`. |
| 1b A fresh install starts and answers | Shown | The owner's laptop: a fresh local-lite install from `28a98f3b` under the GOV.UK theme installed, started, and `ospreyflow demo add fixture-corp` loaded the sample data into a case (1 December). Exit-tests #5 on `e5d5be1a`: the bundle install green. |
| 2, 2b Every owed live test paid | `owed.py check` exits 0 | Live run `84b844f112588947` on `28a98f3b` (groups A and B): 304 files paid, none red. The 27 others are on the owner's released list (`live_released.tsv`), each with its reason. |
| 3 GitHub green on the release commit | CI #506 green | Run 46824064521 on `16f8c63`, attempt 2: `test` (DL22's check matched "12" inside a random run id: a test defect, `DL22_RUN_ID.diff`, going in with the next `-dev`) and `slice-line-check` (a seat's tmux timing on a slow runner, known) were rerun once on the owner's word and passed. |
| 3b `make ci-release` on the Mac | Not run | Reported, does not hold (the closing ruling). Its parts ran on `28a98f3b`: `slice-line-check` 1,084 passed; `lanes-check` 303 passed, 14 skipped. |
| 3c Timed budget tests on a quiet Mac | Green | On `28a98f3b`: MatrixView 50,000 nodes and 250,000 links 1,998 ms; `settledAnchor` 67 ms; `communityLinks` 41 ms. |
| 4b `VERSION` | `v0.7.0` | Main moves to `v0.7.1-dev` by `NEXT_DEV_V071.diff` (the owner's hand). |
| 5 Release notes | `## v0.7.0 — 2026-12-01` | The release's own `notes` job green. One line added under "Security fixed in 0.7.0" for CVE-2026-114612; the `ws` fix has none (the owner: it reaches only the pages, which are off). |
| 6 Images built, scanned, signed, listed | Release #25 green | The full dry run was not run (the owner, 2 December). Instead, on `16f8c63`: CI's own image jobs, the litellm image built as the release builds it and scanned with Trivy 0.53.0, today's database and the product's `.trivyignore` (0 HIGH, 0 CRITICAL), and `release_local`'s lock step (PASS: refuses only our six unpushed images; every third-party image pinned). Before that, on the scratch tree with `CVE_LITELLM_V070` applied, all eight images built and scanned clean under Trivy 0.53.0 and 0.76.1 alike. |
| 7 Maintainer's manifest | Generated | `scripts.maintainer_manifest --ref 16f8c632…`: `maintainer-manifest.md` and `.csv` beside this report. |
| 8 The guides | Say v0.7.0 | The four headers name v0.7.0 with their PDFs regenerated (`RELEASE_V070`). |
| The licence register | Settled | M7 (OS Open Zoomstack) and M10 (lake centre lines) `conditional` and M8 (USGS) `confirmed`, on the owner's rulings of 2 December 2026, committed in `b0c2dbf`; `tools.licence_register release-check` prints "the licence register is settled". |

**Exit tests (gate (b)'s whole-stack files), exit-tests #6 on `a0534bdd`:** green: `test_workspace_bundle`,
`test_bundle_exit_test`, `test_apply_env`. Released under the freeze, each named in the notes: `test_restore_exit_test`,
`test_phase8_exit_over_the_wire`, `test_sustained_load` (backlog row 91), and `test_phase8_exit_criterion_end_to_end`.

**Not done, and why:** the GPU golden-set measurement (the owner's word and key; does not hold); the upgrade test from
0.6.1 (dropped: 0.7.0 is a fresh install); the full `release_local --dry-run` (replaced by the checks in item 6, the
owner's word of 2 December).
