# WS4a away round: report (26 November 2026, the server's build account, D246)

Branch `away/WS4a` in `~/away-ws4a`, from `origin/main` at `41ed4f195`. Nothing pushed, merged or rebased; `main` not
touched. Started beside GG2a by the owner's exception (D268); every proposal of the draft taken as (a) (D268). Worked from
the draft (`drafts/2026-11-25:…/WS4a.md`), the 26 November corrections (`drafts/2026-11-26:…/INDEX.md`), CHAIN_PLAN.md's
WS4a row, `spec/06_DECISIONS.md` ADR-152 decisions 6 and 9 and invariant I20, ADR-002 Amendment 1, and `CLAUDE.md`.
**No Sigma 4 change** (that is WS4b): `apps/workspace` still resolves Sigma 3.0.3 and the lockfile is unchanged.

Every test ran through `REPO=~/away-ws4a ~/osprey-d246/d246_ns.sh` (nice 19), from `OspreyFlow_Core`, with
`OSPREY_PORTS_SLOT=21` for the Playwright runs (each run has its own network namespace, so the slot only satisfies
`lanePorts.ts`'s refusal in a linked worktree). **Every figure was taken on this server (AMD Ryzen 7 3700X, 16 CPUs,
headless Chromium, WebGL by SwiftShader), not on the owner's Mac and not on CI**, while six other agent sessions ran on
the machine (load average up to 35); the load is recorded with each run. Synthetic data only; the client is not named.

## The outcome in one paragraph

The three gates WS4 is held to exist on Sigma 3 and each has been shown red at its real call site. (1) **I20**:
`scripts/same_drawing_versions_check.mjs` with `apps/pages/VERSION_WINDOW.yaml` (empty). Green on main, red on seven
planted faults in its own code and on every planted lockfile shape, and **red on GG2a's real lockfile** until a window
entry is written. (2) **The readiness marks**: the canvas marks its own state and layers (`src/canvas/canvasMarks.ts`),
the budget gate and three specs read those marks, and no `sigma-` class name is left in the workspace (a check fails on
one). The budget gate was shown red first (never ready, a 60 s timeout, as Sigma 4 would give the old selector), then
green, with its figures within the run-to-run spread. (3) **The canvas-look comparison**: `keyboard/canvas-compare.spec.ts`
compares nine (ten with the map, see below) whole-canvas scenes against references made by a named command, within one
tolerance under a hard ceiling. Sigma 3 against its own references differed in **0 pixels** in every scene of six runs;
each planted look fault is red. **Planting found a real defect in the comparison itself**: it read colour and not
opacity, so it could not see the exported PNG's watermark at all (fixed, with its own red case).

## What to read first (for the owner)

1. **GG2a as built fails I20.** On `away/GG2a`'s lockfile (`759a45233`), `apps/pages` resolves `sigma` 4.0.6 and the
   workspace 3.0.3, and nothing lists it: `FAIL … sigma: apps/workspace resolves 3.0.3 and apps/pages resolves 4.0.6, and
   apps/pages/VERSION_WINDOW.yaml does not list it`. With the entry (below) it passes, and `--release` refuses. **Whichever
   of GG2a and WS4a merges second must write the entry** in `apps/pages/VERSION_WINDOW.yaml` (question 1):
   ```yaml
   windows:
     - package: sigma
       apps/workspace: 3.0.3
       apps/pages: 4.0.6
       opened: <the day GG2a merges>
   ```
2. **The comparison is not yet in CI, on purpose.** Its references belong to one WebGL renderer and were made here.
   It runs by `npm run test:canvas-compare --workspace apps/workspace`, kept out of `test:keyboard` (question 2). The
   I20 check and the comparison join `make ci` / `ci.yml` only by the owner's diffs in `WS4a_diffs/`.
3. **A correction to the 26 November correction.** INDEX.md says "15 import lines in 13 files; `@sigma/export-image`
   declared but imported nowhere". Both halves are wrong: **`src/export/chartExport.ts:69` imports `@sigma/export-image`
   dynamically** (`await import("@sigma/export-image")`), which a search for `from "…"` misses, and **15 files** import
   `sigma` or `@sigma/*` (21 import statements, the dynamic one and `sigma/utils` included), as the draft said. The list:
   `GlassCanvas.tsx`, `dottedEdgePrograms.ts`, `labelStyle.ts`, `communityLinkLayer.ts`, `BubbleOverlay.tsx`,
   `CommunityBoxOverlay.tsx`, `CommunityHullOverlay.tsx`, `JudgementBadgeOverlay.tsx`, `PreviousPositionsOverlay.tsx`,
   `chartExport.ts`, `MapView.tsx`, `sigmaMaplibreLayer.ts`, `ingest/map/MapCanvas.tsx`, `reports/alertBadges.tsx`,
   `keyboard/map-canvas-harness.tsx`. WS4a adds a sixteenth, `src/canvas/canvasMarks.ts` (type import only), which is
   version-bound by design: it alone knows Sigma's layer names.

## The table of cases (the draft's, each red first; planted faults at the real call site, rule 15)

Records: `WS4a_records/` beside this report (the plant scripts, their logs, the run logs). "Share" is the share of the
scene's 540,000 pixels unlike the reference by more than the channel step (16).

| # | Case | State | Evidence |
| --- | --- | --- | --- |
| 1 | Each scene against its reference, on Sigma 3 | **built, red then green** | green: 0 pixels differ at all, every scene, six runs (`compare-sigma3-self.log`, and three earlier runs before the communities scene). Red: the dotted program swapped for `EdgeLineProgram` at `GlassCanvas.tsx`'s program table: links 0.31%, links-zoomed-out 0.09%, and the four scenes on the chain (it has a dotted link) 0.05%; nodes, labels and communities stay green. Also the dashed program swapped (an inferred link drawn solid): links 0.13%, zoomed out 0.012%, the rest green. The draft expected "red on the dotted scene only": the scenes are grouped differently (one scene holds every link kind), so it is red wherever a dotted link is drawn and nowhere else |
| 2 | A label style change | **red** | `labelStyle.ts`'s `fontFor` one pixel larger: labels 0.39%, and every scene with labels |
| 2b | The export's watermark (added) | **red, after a fix** | first planted with the comparison as written: **green, 0 pixels**, because the exported PNG is drawn on a transparent ground and its black-at-75% watermark changes opacity alone. The comparison now reads opacity (`44b096baa`); the arithmetic's own case is red without it (`plant_alpha.log`); the plant is red with the words replaced (export 894 pixels, 0.17%). **With only the separator changed (` · ` to ` - `) it is green: 5 pixels, under the tolerance's 54.** That is a true limit of the tolerance as set (question 6); the watermark's words are better held by a unit test of `chartWatermarkText` than by pixels |
| 3 | Community links zoomed out (ADR-119) | **red** | scene `communities`: 8 × 60 nodes, 14,196 links, the canvas's own seeded Louvain. `drawsCommunityLinks` (glass-shared, the real switch) planted `false`: communities 16,084 pixels (2.98%), red **in the comparison itself**, every other scene 0 (`plant3-rerun.log`). The first plant was red too, but in the scene's precondition (it waited for community-layer ink), which proved nothing about the comparison; the scene now waits for its eight bubble labels (`b8f13a9f6`), and is green with 0 pixels differing at all in three runs after that change (`compare-after-bubble-wait.log`) |
| 4 | The map layer | **red** | scene `map`: the Map view on GG6's synthetic PMTiles archive (`map-tiles-harness.tsx`, served ranged and with its bearer token as `map-tiles.spec.ts` serves it), the Sigma layer bound over it by `sigmaMaplibreLayer.ts`. The camera sync offset one pixel at `syncMapWithSigma` (`fitBounds(…, { duration: 0, offset: [1, 0] })`): map 399 of 700,000 pixels (0.057%), red; every other scene green. **Limit:** that harness loads no product face, so the map's node labels are in the system's fallback face: stable on one machine, not covered by the renderer check |
| 5 | The tolerance | **red** | set from three runs (0 pixels differ at all in any scene: `TOLERANCE.json` records the set-from); share 0.0001 (54 pixels) at channel 16, below the smallest planted signal (63 pixels). The ceiling, `CEILING` in `canvasCompare.ts`, is share 0.0005, channel 32: below every plant's own scene. A tolerance of 100% planted in `TOLERANCE.json`: the ceiling case and every scene red; `canvasCompare.test.ts` has its own reds without a browser |
| 6 | The reference-making command | **red** | `npm run canvas-compare:references -- --reason "…"` (`keyboard/canvas-compare/make-references.mjs`): refused with no reason, in CI, or with the canvas's own files uncommitted; records who, why, the commit, the machine and the WebGL renderer in `REFERENCES.json`. A reference replaced by hand (links.png overwritten): "every reference is the one the command recorded" red, and the scene red. The spec never writes a missing reference (unlike `toHaveScreenshot`), and on another WebGL renderer it fails in words rather than comparing |
| 7 | I20, the same versions | **red then green** | green on main and with `--release`. Red: `apps/pages` pinning `maplibre-gl` 6.5.0 (I20's own red in ADR-152's table) and GG2a's Sigma 4.0.6, each naming the package and both versions; and on GG2a's real lockfile |
| 8 | I20, a listed window | **red** | listed with its day: green. No day, a day that is not one (`2026-11-31`, `26 November 2026`, `2026-1-5`, `soon`), versions other than the tree's, an entry whose difference has closed, an entry for a library I20 does not hold, a file of any other shape: each refused |
| 9 | I20, at release | **red** | `--release` refuses while the file lists anything; the release paths' wiring is the owner's diff (`I20_RELEASE_LOCAL.diff`, `I20_PUBLISH.diff`) |
| 10 | I20, a nested duplicate | **red** | `node_modules/@sigma/node-border/node_modules/sigma` at another version (the workspace reaches two); a second graphology under the linked shared package; `pages` on Sigma 4 with a Sigma plugin hoisted to the root (its peer resolves to Sigma 3): **not excusable by the window** |
| 11 | The budget gate's readiness | **red then green** | the harness switched to the canvas's mark before the canvas set it: `TimeoutError: page.waitForFunction: Timeout 60000ms exceeded` (`perf-red-unmarked.log`). Then green; figures below |
| 12 | No `.sigma-*` name in any spec | **red then green** | `test_no_sigma_class_names_in_the_workspace.py`, over the whole workspace, red on the tree as it was (all six places found, `sigma_class_red.log`), and on its own comments once (they named the old class; reworded) |
| 13 | Nothing visible changed | **green on the branch; the base had four reds, none from WS4a** | the workspace's whole suite, base (`41ed4f195`, its own worktree `~/away-ws4a-base`) then branch (`ef8d31e13`), one after the other (`suite-base/`, `suite-branch/`). Branch: vitest 410 files and the 3 budget files, keyboard 1,515 passed and 5 skipped, a11y 1,226, perf 4; all pass. Base: vitest 409 files and 1 budget failure (`MatrixView.budget.test.tsx`, its 5 s timeout, at load 19), keyboard 1,511 and 3 failures (`refresh-sign-in.spec.ts`, "Sign in" not visible in 5 s), a11y 1,222, perf 3 and 1 failure (the sweep, 7,624 ms a frame against 3,000). The counts differ by WS4a's new tests. See "The base's reds" below |

## Figures

**The budget gate, before and after the readiness marks** (`perf-before.log`, `perf-after.log`; three runs each, one
after the other, on this server, the load at each run's start). "Before" is the base harness at `cf1b6fbde`, which has
no change the perf suite uses. "After" is the marked harness, run on the working tree before it was committed in
`34d8dd95b`, with the same code as committed. The branch's suite run at `ef8d31e13` is a fourth "after".

| Run | First frame (ms) | `readyAt` (ms) | Sweep (ms a frame) | Load at start |
| --- | --- | --- | --- | --- |
| before 1 | 12,024 | 4,058 | 1,944 | 4.3 |
| before 2 | 12,247 | 4,369 | 1,959 | 11.3 |
| before 3 | 12,276 | 4,285 | 2,368 | 13.2 |
| after 1 | 12,344 | 4,415 | 1,875 | 5.7 |
| after 2 | 12,380 | 4,496 | 2,128 | 11.8 |
| after 3 | 13,758 | 5,594 | 2,119 | 14.3 |
| after, branch suite | 10,888 | 4,511 | 2,247 | 4.4 |

After 3's DOMContentLoaded was 2,166 ms, against about 1,550 in the others, before any canvas code ran. That run was
slowed by the machine. The marks move `readyAt` by less than the spread between runs. They were set in the same task as
the nodes canvas the old selector waited for, so the figure means what it meant.

**The comparison on Sigma 3 against its own references**: 0 pixels differ at all, in every scene. That held in twelve
runs. Three recorded in `compare-sigma3-self.log`, and three earlier ones before the communities scene existed, whose
log is not kept. Three with the map scene (`compare-with-map.log`), and three after the communities scene's new wait
(`compare-after-bubble-wait.log`). The nine recorded runs started at loads from 4.9 to 31.1. All ten
references were remade once by the command, and the nine already made came out byte-identical. About 43 s a run, one
worker.

**The base's reds** (case 13). Each was rerun alone on the base and on the branch, at loads 3 to 20:

- `MatrixView.budget.test.tsx` passed alone on the base. It is a timing failure under load.
- `refresh-sign-in.spec.ts` run alone fails 10 of its cases **on the base and on the branch alike**. In both full
  runs it passed on the branch, and failed in 3 cases on the base. It depends on something the full run gives it, and
  the difference is not WS4a's. Not investigated further; it is outside WS4a's files.
- The perf sweep is **8,319 ms a frame on the base worktree again when rerun alone, and 1,952 on the branch right
  after it**. To rule out WS4a's change to the sweep's selector, the branch was run with `perf.spec.ts` put back to
  the base's text: 2,284 ms, a pass. The first frame is alike in both worktrees (11,321 and 10,888 ms). So the slow
  sweep belongs to the base worktree (`npm ci` fresh at 11:14, its own Vite cache), not to the code, and is not
  explained. **Unexplained, and worth the owner knowing**: a fresh worktree of `main` failed the sweep twice here.

## Questions that are the owner's (not guessed)

1. **The version window entry when GG2a merges.** GG2a's lockfile fails I20 with the window empty. Proposal: (a) the
   entry is written in GG2a's merge (it opens the window; ADR-002 Amendment 1 item 3, "written ... with the day it
   opened"), and WS4b removes it in the merge that ports the workspace (the check refuses an entry whose difference has
   closed, so WS4b cannot forget). (b) WS4a, if it merges second, writes it. Either way the release is frozen from that
   day until WS4b, which decision 9 already says.
2. **Where the comparison's references are made, and when it joins CI.** D268 answered draft question 4 with (a): made
   in CI's own browser image. This round could not run CI (no push), so the references are made here, with SwiftShader,
   and the spec refuses to compare on another WebGL renderer. Proposal: (a) the owner runs `npm run test:canvas-compare
   --workspace apps/workspace` once on a CI runner (a branch push or `workflow_dispatch`). If it is green, apply
   `COMPARE_CI.diff` and `COMPARE_CORE_MAKEFILE.diff` as they are. If it differs, remake the references on the runner
   with the command (`--reason "made on CI's runner"`) and commit them, then apply the diffs. (b) Make CI's set first,
   whatever the result. The Mac makes its own set only if the owner wants a local check.
3. **What the budget's readiness should mean on Sigma 4** (GG2a's question 2, the same question from this side). WS4a
   kept `readyAt` meaning what it measured on Sigma 3, the renderer mounted (`data-canvas-state="mounted"`), so the
   figure did not move. The canvas also marks `"drawn"` after its first finished frame, ready for a gate that wants the
   frame itself. Proposal: (a) keep "mounted" for WS4b, so Sigma 3 and Sigma 4 are compared like for like, and decide
   GG2a's question 2 for both front ends at once. (b) Move both to "drawn" now.
4. **`release_local.py` and `publish_user_repo_update.sh` as release gates.** Proposal: (a) apply `I20_RELEASE_LOCAL.diff`
   and `I20_PUBLISH.diff` (written as diffs because they are release gates, though `release_local.py` is not on the
   protected list). The release-local diff has no test of its own; `test_release_owed.py`'s pattern would take one case
   (a window entry planted, the release refused before anything is built). (b) The release workflow instead.
5. **I20's third test, `tests/glass_trees/test_no_sigma_page_merges_in_the_window.py`** (ADR-152's table: no route in
   either tree mounts a Sigma module except R4's budget page while the window lists anything). It is part of I20 but was
   not in WS4a's table of cases, and it needs GG2a's page to have anything to check. Not built. Proposal: GG2a's merge or
   WS4b, whichever touches `apps/pages` routes next.

6. **The comparison's tolerance.** It is share 0.0001 (54 pixels) because three runs showed 0 noise and the smallest
   plant was 63 pixels. A five-pixel change (the watermark's separator) passes under it. Every self-run here differed
   in 0 pixels at all. Proposal: (a) once CI's runner is also shown to differ in 0 pixels, set the share to 0 (channel
   16 kept), so any visible change is red. The watermark's words also get a unit test of `chartWatermarkText`. (b)
   Keep 54 pixels as headroom against a renderer's own noise.

## Applying the diffs (the owner's)

`WS4a_diffs/` holds diffs to files this round may not edit. They are made by `make_i20_diffs.py` (a copy is in
`WS4a_records/`) from the files as they stand on `41ed4f195`. **Apply them in this order**, because the two
`COMPARE_` diffs are made on top of the `I20_` ones:

1. `I20_CORE_MAKEFILE.diff`: `same-drawing-versions-check` in `check`.
2. `I20_CI.diff`: the check in `ci.yml` after the version isolation check.
3. `I20_RELEASE_LOCAL.diff`: `window_refusal()`, asked before anything is built (question 4).
4. `I20_PUBLISH.diff`: the same refusal in `publish_user_repo_update.sh` (question 4).
5. `COMPARE_CORE_MAKEFILE.diff` and 6. `COMPARE_CI.diff`: only after question 2 is answered.

## Checks run at the end (on `ef8d31e13` and the tree as committed)

| Check | Result |
| --- | --- |
| `eslint` over `keyboard/`, `perf/`, `src/canvas/` and the I20 script | pass |
| `npm run typecheck` | pass |
| `vitest run keyboard/canvasCompare.test.ts` | 13 passed |
| `pytest` `test_same_drawing_versions.py` and `test_no_sigma_class_names_in_the_workspace.py` | 37 passed |
| `node scripts/same_drawing_versions_check.mjs`, and with `--release` | pass, pass (the window is empty) |
| `npm run test:canvas-compare` | 12 passed, three times |
| the whole workspace suite | case 13 |

## Not done

- **I20's third test**, `test_no_sigma_page_merges_in_the_window.py` (question 5).
- **Draft case 1's "red on the dotted scene only"**: the scenes are grouped differently, so the dotted plant is red
  wherever a dotted link is drawn (case 1).
- **The map scene's labels** are in the system's fallback face. Its harness loads no product face (case 4).
- **`I20_RELEASE_LOCAL.diff` has no test of its own** (question 4).
- **Not in CI**: the comparison, until question 2 is answered; I20, until its diffs are applied.
- **The base worktree `~/away-ws4a-base`** (detached at `41ed4f195`, used only for case 13) is left in place, for the
  sweep finding above. `git worktree remove ~/away-ws4a-base` removes it.

## Commits on `away/WS4a` (oldest first)

| Commit | What |
| --- | --- |
| `2b33d209f` | I20's check and the empty version window (cases 7 to 10) |
| `cf1b6fbde` | I20's planted-fault record and its wiring diffs |
| `34d8dd95b` | The canvas marks; every gate reads them; the comparison's harness |
| `985a1ef25` | A fit without focus; a settled picture; the arithmetic's red cases |
| `e3e57253e` | The first references (Sigma 3.0.3) |
| `92af17e35` | Pixels differing at all recorded |
| `44b096baa` | The comparison reads opacity (the defect case 2b found) |
| `e0d7d7ccf` | The communities scene; the tolerance and its ceiling |
| `440237bc9` | Nine references remade, with the renderer recorded |
| `a13c6d220` | canvas-look's style parses; lint fixes; comments reworded |
| `cba671014` | The comparison's own config; the map scene; the renderer check |
| `aba8907e7` | The map scene's reference |
| `c361d9b3e` | Run and plant records; the comparison's wiring diffs |
| `b8f13a9f6` | The communities scene waits for its bubbles (rule 15) |
| `ef8d31e13` | This report, draft |
| this commit | This report, finished; the suite and plant logs |
