# WS4b round 4: report (29 November 2026, the owner's Mac)

Branch `lane/slice-WS4b`. The three rows of `slices/WS4b_ROUND4_TABLE.md` are done. All data is synthetic, and
nothing used the shared dev stack. GitHub has not run this tip, because a builder does not push.

**Main is merged into the lane** (`fd9c44d8`, no conflicts). GG2a's `sigma` window entry and its licence pin exist
only on main. GitHub's `pull_request` run had tested the branch merged into main.

## Row 1: the version window

The `sigma` entry is out, and `apps/pages/VERSION_WINDOW.yaml` reads `windows: []`. Nothing else in it differs from main.
`test_the_real_tree_passes` was red after the merge, with GitHub's words. It is green now (32 of 32), and the check
passes with and without `--release`.

## Row 2: the licence pin

**After `npm ci` there are two installed copies of Sigma, not one.** `node_modules/sigma` and
`apps/pages/node_modules/sigma` are both 4.0.6, from the same tarball. The pages load the second one. GitHub had both
too: its last case read the nested folder and passed. `test_no_react_check.py:145`, a frozen check, pins the nested
lockfile entry, so the lockfile is unchanged.

**The gate reads only one of the two.** `license-checker` keys its report on name@version. With `GPL-3.0` declared in
the pages' copy, `licence_check.mjs` printed "446 packages, all allowed" and exited 0.

`drawing_libraries.test.mjs` now proves two things. The gate reads the shared root copy, which the workspace loads, and
no other Sigma version is installed. Every other copy, including what each front end loads, has the same tarball,
installed version and declared licence. The last case now reads the manifest of the copy the gate read.

`node --test ../OspreyFlow_Build/tests/licence_check/*.test.mjs` (from `OspreyFlow_Core`): 18 of 18 pass. Each plant
below was made in the installed tree. Both manifests were restored to their hashes, and the six pin cases then passed.

| Plant | Pin | The line that failed | The gate itself |
| --- | --- | --- | --- |
| Wrong path: the root copy moved away | red | `'apps/pages/node_modules/sigma'` where `'node_modules/sigma'` is expected | passes |
| Version 4.0.5 in the root copy | red | `node_modules/sigma holds another version` | passes |
| Version 4.0.5 in the pages' copy | red | `apps/pages/node_modules/sigma holds another version` | passes |
| `GPL-3.0` in the pages' copy | red | `declares another licence than the gate read` | **passes** |
| `GPL-3.0` in the root copy | red | the allowlist case and the copies case | fails |

## Row 3: `community-links.spec.ts` at line 51

**Which case: link `e1` is drawn, but the page cannot say so within 30 s. This is a speed fault in our own code. The
check is not at fault, and the spec is unchanged.**

- **Drawn:** a watch inside the page saw `linkDrawn("e1")` true at the first frame callback after `zoomTo(0.3)`,
  2.3 to 2.5 s after the call began, which includes the call's own 1.8 to 2.4 s. The test's `evaluate` got its answer
  much later. This reads the renderer's display data, as the spec does, not pixels.
- **Cause:** Q5 refreshed a finished icon texture's nodes 2,000 a frame, which is 25 frames for 50,000 nodes. On
  Sigma 4 each share is followed by a render of the whole scene, and every render works through all 250,000 links.
  In one timed run the 25 shares ran from 12.0 s to 85.3 s of page time. The zoom came while they were still running.
- **GitHub's log** (run 46249925075): the spec ran in one of two workers beside the sweep, and failed at line 51.
  Main's whole perf suite, on Sigma 3, took 1.4 minutes there (run 46238759019).
- **Plant:** with one share in place of 25, and nothing else changed, the same timed steps took 58.7 s, against 98.3 s.
- **Red here:** on the unchanged tree the spec alone, and CI's own command, were green on this Mac (12 cores).
  `npm run test:perf --workspace apps/workspace -- community-links --repeat-each=3 --workers=3` failed one copy with
  GitHub's error at line 51.

**The fix** (`d6557d8f` red, `000dca54`): a spread takes at most four frames (`MAX_SPREAD_FRAMES`). Past 8,000 nodes
each share grows; at 8,000 or fewer nothing changes. It is still chunked, refreshes nodes only and does not re-index.
The unit cases ask the way `glassPrimitivesFor` does. Before the fix, 8,001 and 50,000 nodes were red.

**How long line 51 waited** (a temporary timing copy of the spec, not committed, before the merge of main):

| Run | Before | After |
| --- | --- | --- |
| One copy | 13.4 s | 6.1 s |
| Three copies in parallel | 27.9, 28.1, 28.2 s | 10.5, 22.4, 22.6 s |

- **Not proof for GitHub:** with the real 30 s limit, a three-copy run after the fix also failed one copy at line 51.
  It started at load 20, against 14 for the run before the fix. So three copies with the real limit gave one failure
  both before and after, and only the timed waits show the difference. GitHub's runner has to judge it.
- **What is left:** the zoom's own frame, with every link drawn and picked, and then often Q2's camera-stop refresh
  and its frame. The two slower copies after the fix waited through both. I did not change Q2.
- **Q5's probe** (`ws4bspeed-texture.spec.ts`, copied in and then removed) passed. The frames where the texture
  arrived were 148 and 150 ms, against its 500 ms limit. Each share's script took 120 to 134 ms (about 22 ms before).
- **The table's command at the tip** passed (1.2 minutes, load 12 to 15).

## Perf at the tip (`a4f53ce8`, CI's command, two workers)

This round does not judge the speed budget. No budget or gate is changed.

| Run | Load, start to end | First frame (30,000 ms) | Sweep, a frame (3,000 ms) | Community links |
| --- | --- | --- | --- | --- |
| 1 | 15 to 19 | 12,811 ms, passed | 1,826.5 ms, passed | passed |
| 2 | 19 to 33 | 13,151 ms, passed | **9,390.0 ms, red** | **red, line 51** |
| 3 | 33 to 47 | **red: not ready in 60 s** | **red: not ready in 60 s, no figure** | **red, line 32** |

**Runs 2 and 3 are not measurements of this tree.** A slice-train proof (`slice-train-0c8367f2`: about ten pytest
workers and Vite builds) started on this Mac at about 12:09, during run 2. I stopped running perf when I found it.
**For the conductor:** my runs from about 12:09 to 12:12 overlapped that proof. If it shows a timing red from then,
my load is a likely cause.

## Checks, on the merged tree

| Check | Result |
| --- | --- |
| Frozen acceptance | 11 of 11 |
| Workspace unit tests, and the budget files | 4,052 and 3 passed |
| Lint, typecheck, `no_react_check`, ruff; the three frozen glass-trees files | passed (76 tests) |
| All of `tests/glass_trees` and `tests/licence_check` (pytest, store ports 9) | 2,209 passed, 24 skipped |
| Pages unit tests | 1,291 passed |

Not run this round: the keyboard and a11y suites, the canvas-look comparison, `make ci` and `make test`.

## The two held diffs

Neither is changed. By the 29 November 11:20 ruling, the owner applies them after WS4b merges.
`WS4B_WEBGL2.diff` applies on this tip. **`WS4B_ADR152_DECISION9.diff` no longer applies:** `git apply --check` refuses
its hunks in `spec/06`, `spec/02` and `ADR_RESERVATIONS.md` since the merge, because main's lines have moved.
Amendment 5 is still unused on main. Its line on the texture ("a share per frame") is still true.

## Questions (recommendation first)

1. **The ADR diff:** (a) have it re-cut against main with the same text, before the owner applies it; (b) the owner
   applies its text by hand.
2. **Q5's shares:** (a) keep at most four frames, as built; (b) use one share, for fewer frames but about 0.5 s of
   script in one task; (c) go back to 2,000 a frame, which brings back 25 whole-scene frames.
3. **Two Sigma copies:** (a) keep both, with the pin holding them alike, as built; (b) later, remove the nested
   lockfile entry and move `test_no_react_check.py:145` to the root entry.
4. **The licence gate reads one copy of any repeated name@version, not only Sigma's:** (a) give it a backlog row;
   (b) leave it.

**WAITS: the owner's approval of WS4B_ADR152_DECISION9.diff and WS4B_WEBGL2.diff** (applied after the merge, by the
29 November ruling; see "The two held diffs").
