# GG2a away round: report (25 November 2026, the server's build account, D246)

Branch `away/GG2a` in `~/away-gg2a`, from `6d821f405` (main after PL7f merged). Nothing pushed or merged. Every test was run
through `REPO=~/away-gg2a ~/osprey-d246/d246_ns.sh`, from `OspreyFlow_Core`. Worked from `slices/GG2a.md` (with the
conductor's correction to item 4 and case 9), `RULINGS.md` of 25 November, `CLAUDE.md`, `spec/02` §1.1 and §5, and ADR-152
I12/I13 as the brief quotes them.

**Every figure below was taken on this server, `gpu-1` (AMD Ryzen 7 3700X, 16 CPUs), headless Chromium with software
WebGL, inside `d246_ns.sh` (nice 19). None of them is a measurement of the owner's Mac, and none is CI.** No stack lease
applies: the perf specs touch no dev stack. The load average is recorded with each run, because for much of the afternoon
another account on this machine was running a heavy test load (five Python processes at ~75% CPU each, plus Node), which
this round neither started nor could stop.

## Read before any figure (added at home, round 3, 25 November 2026)

**No figure in this report is a figure for the budget page as it now stands.** All were taken with link events and link
labels off; both are now on, as on the workspace canvas, and nothing has been timed since, here, in CI or on the Mac. **And
the Sigma 3 figures beside them are not a comparison on the same work**, although the module's comment said the two draw
the same work, and "What was built" said much the same of the labels. Read "2.3 times Sigma 3's" and "sweeps as fast as
the workspace's Sigma 3 or faster" as two different drawings timed on one machine. See "Added at home (round 3)" and
question 5.

## The outcome in one paragraph

**On a quiet machine Sigma 4 meets the workspace's CI gate in all three runs, but without much room. First frame:
24,536 / 24,819 / 24,675 ms against 30,000 (about 82% of the gate). Sweep: 2,487 / 2,516 / 2,498 ms a frame against
3,000 (about 83%).** The workspace's Sigma 3 on the same machine in the same minutes: first frame 10,625 to 10,802 ms, sweep
1,696 to 2,005 ms.

**Under another account's load (19 to 27 on 16 CPUs) the first frame missed the gate in two runs of three** (28,961 /
33,989 / 36,488 ms); the sweep passed all three. The figures went no further than that: the gate was not loosened, the
readiness signal was not weakened, and Sigma 4 was not tuned to pass. Whether a Sigma 4 first frame at 2.3 times Sigma 3's,
with an 18% margin that load erases, is good enough is the owner's question (below). Every case of the table is built,
each shown red by a planted fault, and green on the quiet record.

## Added at home (round 1, 25 November 2026): before measuring §5 on the Mac

**`npm run test:perf --workspace apps/pages`, as it stands, does not measure §5 on the owner's Mac.** There, Playwright's
default headless Chromium renders WebGL in software: `WEBGL_debug_renderer_info` on a blank page reads `ANGLE (Google,
Vulkan 1.3.0 (SwiftShader Device ...), SwiftShader driver)`. That was a query of the renderer only; neither perf spec
was run. §5 is defined on integrated graphics, and the spec has no switch for a browser that uses the GPU. So "What is
left" below is wrong where it names that command for §5: its figures there would be software figures, like CI's gate.

**Question 4 for the owner: how is §5 measured on the Mac?** (a), recommended: one more builder step adds an opt-in
switch to the spec that opens a GPU-backed Chromium, records the WebGL renderer's name with every figure and refuses a
software renderer under that switch (shown red first), with the CI gate unchanged; (b) the owner measures by hand in his
own browser, which also needs a way to serve the harness page; (c) software figures are accepted for now, and §5 stays
unmeasured.

## Added at home (round 2, 25 November 2026): two gaps in the tests

The verifier found no fault in the module, and two things no test held. Both are held now; the module's behaviour is unchanged.

- **When the ready signal is given** (where every first-frame figure ends): after a frame drawn after mount and the animation
  frame that follows it. **This holds today's answer to question 2.** If the owner chooses an earlier event, the two tests
  below change with the module, in the open. When `expand` resolves is held the same way.
- **The expansion's 500 links:** the module leaves out, without a word, a link whose end is missing, and only the 500 nodes
  were counted. The links are now counted too, and `generateExpansion` has a test of its own.

On every run of the tests: `apps/pages/test/server/budgetPageModule.test.ts` (the real module and graphology, a stand-in for
Sigma, frames stepped by hand) and `packages/glass-shared/src/perf/fixture.test.ts` (the second by that package's own
tests). Seven faults planted one at a time in the module and the fixture each turned them red.

The perf spec's readiness and expansion cases assert the same. **The perf spec was not run at home.** Its harness page was run
by a scratch script against the real Sigma 4.0.6 with 200 nodes (no figure taken): as built, 1 render and 1 later frame at both
halves of the signal; four planted early signals each left an entry the new assertion refuses. By accident, the same script
first expanded that small graph with links aimed at 50,000 nodes: `added` read 500 and `linked` read 1, which the old case
would have passed. The perf spec's harness now counts animation frames until the ready signal, a callback of one addition per
frame; the figures above were taken without it.

## Added at home (round 3, 25 November 2026): what the budget page draws, and what it does not

**The fault the verifier found.** The module's comment, and "What was built" below, said it drew as the workspace canvas
does. It had three of the canvas's five settings that change the drawing work. It lacked `enableEdgeEvents` (which
inspecting a link needs) and `renderEdgeLabels`.

**What changed.** Both are on. All five are held on every run of the pages' tests (`budgetPageModule.test.ts`: the whole
object handed to Sigma, in `options.settings`), and the perf spec's readiness case reads all five back from the live
renderer, where it read two. The new test was red before the module changed, and red again with
`labelRenderedSizeThreshold` dropped, and with the settings passed at the top level, each planted alone. A scratch script
ran the module on the real Sigma 4.0.6 with 200 nodes and 400 links, then an expansion (no figure taken): all five read
back, no page error; Sigma looked for a link label to write and wrote none. **The perf spec was not run.**

**What link events add**, from Sigma 4.0.6's code: wherever it draws the links, it draws them a second time, into the
smaller buffer it picks from. The first frame is drawn with the camera still, so this is part of that figure. I expect the
first frame and the expansion to be slower than recorded below; **by how much has not been measured**, and with the quiet
record at about 82% of the gate I cannot say the first frame still passes. While the camera moves, `hideEdgesOnMove` leaves
the links out of both drawings; the sweep with the new settings is not measured either. To see what the two settings cost
on one machine, run the spec twice, the second time with
`PAGES_PERF_SIGMA_SETTINGS='{"enableEdgeEvents":false,"renderEdgeLabels":false}'`. Each figure from that run records the
override, and its readiness case fails, as intended: it is a diagnosis, not a gate run. (Question 4 still applies on the
Mac.)

**With the five settings alike, the work still differs, in both directions** (read in `GlassCanvas.tsx` and the shared
package; the module's comment now says this):

| At the opening zoom, 50,000 / 250,000 | The workspace canvas (its CI gate and the Sigma 3 figures) | The budget page |
| --- | --- | --- |
| Links | **none of the 250,000 drawn by itself** (selected links and links on a found path excepted; the harness has neither): above 10,000 links, one line for each pair of communities, on a canvas of its own, once a worker has found them (ADR-119) | all 250,000 drawn by Sigma at rest |
| Nodes | plain dots (ADR-119); once the communities are found, the nodes move into them | Sigma 4's own nodes, never moved |
| Per node and link | a reducer for each, its own programs, per-type widths and colours | no reducer, Sigma 4's own programs, one link size and colour |
| Link captions | only close in, beside the node under the pointer, or on the selected link | no link has a label |

So the budget page draws far more links than the workspace does, and does less work for each node and link. The figures do
not say which of Sigma 3 and Sigma 4 is faster. This also bears on §5: `spec/02` §1.1 and ADR-119 have a view of more than
10,000 links draw one link per pair of communities in its two zoomed-out bands, and §5 lists level-of-detail for links as
required. A later graph module that follows them would not draw what this page draws.

## Added at home (round 4, 26 November 2026): the GPU switch for the Mac's measurement

The owner answered question 4 with (a). **`PAGES_PERF_GPU=1` now opens a Chromium that draws with the GPU.** Every run,
with the switch or without, reads the WebGL renderer once and writes it into each figure: `webglRenderer`, and
`webglRendererFrom`, which says which name was read (`UNMASKED_RENDERER_WEBGL` from `WEBGL_debug_renderer_info`, or
`RENDERER` where a browser has no such extension; every run here read the unmasked one). Under the switch the run fails
before any figure, naming the renderer, for SwiftShader, llvmpipe, a name containing "Software", no WebGL context, or
**only the `RENDERER` name**: Chromium's is the mask `WebKit WebGL`, which cannot show that a GPU draws. The row did not
name that last case; I refused it rather than let it pass. The check goes by name, so a software renderer whose name has
none of those words would pass; its name would still be in every figure. CI's gate, its thresholds and the default launch
are unchanged.

**The launch options under the switch, and why** (each seen on macOS, Playwright 1.64.1, Chromium 156, by reading the
renderer of a blank page):

- `channel: "chromium"`: the full Chromium in its headless mode. This is what reaches the GPU. Playwright's default
  headless browser is a separate build (`chromium-headless-shell`), which read SwiftShader even without the flag below.
- without `--enable-unsafe-swiftshader`, which Playwright adds to every Chromium launch and which lets WebGL fall back to
  software. With the GPU forced off and the flag removed there was no WebGL context at all, which the run refuses.
- no `--use-angle` or other GPU flag: Chromium chose Metal by itself.

**Red first.** `apps/pages/test/server/budgetPageRenderer.test.ts` (14 cases, in every run of the pages' tests) was
committed alone and red: 11 failed. It feeds the reader the string this Chromium really reported for the default launch,
`ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) (0x0000C0DE)), SwiftShader driver)` (the llvmpipe and
"Software" strings were not seen here). Seven faults planted one at a time each turned it red: the refusal removed (5
failed); SwiftShader dropped from the pattern; the refusal applied without the switch; the no-context branch removed; the
masked-name branch removed; the channel dropped from the GPU launch; the GPU launch made the default. In the real spec,
under the switch: with the channel dropped it was refused with the SwiftShader string, and with the GPU forced off with
`no WebGL context`. Each time 1 test failed, 4 did not run and no figure was recorded.

**The two lines, on the Mac's hardware from a builder's session. Neither is a measurement of the Mac:** no stack lease,
other work running (load average 23 on 12 CPUs when the first run started, 30 when the second did), one run of each.

Without the switch (first frame **33,346 ms, over the 30,000 gate**: 1 failed, 4 passed):

```
{"figure":"first-frame-ms","value":33346,"at":"2026-11-26T10:35:30.145Z","machine":"SoliriusD9RH4V399Y (Apple M3 Pro, 12 CPUs)","webglRenderer":"ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) (0x0000C0DE)), SwiftShader driver)","webglRendererFrom":"UNMASKED_RENDERER_WEBGL","readyMarkMs":33332,"gateMs":30000}
{"figure":"sweep-ms-per-frame","value":1548.1,"at":"2026-11-26T10:36:27.455Z","machine":"SoliriusD9RH4V399Y (Apple M3 Pro, 12 CPUs)","webglRenderer":"ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) (0x0000C0DE)), SwiftShader driver)","webglRendererFrom":"UNMASKED_RENDERER_WEBGL","frames":8,"elapsedMs":12384,"target":"sigma-mouse","gateMs":3000}
{"figure":"expansion-500-ms","value":13903.6,"at":"2026-11-26T10:37:26.823Z","machine":"SoliriusD9RH4V399Y (Apple M3 Pro, 12 CPUs)","webglRenderer":"ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) (0x0000C0DE)), SwiftShader driver)","webglRendererFrom":"UNMASKED_RENDERER_WEBGL","added":500,"linked":500}
```

With `PAGES_PERF_GPU=1` (this session could see the GPU; 5 passed):

```
{"figure":"first-frame-ms","value":2639,"at":"2026-11-26T10:37:46.994Z","machine":"SoliriusD9RH4V399Y (Apple M3 Pro, 12 CPUs)","webglRenderer":"ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Pro, Unspecified Version)","webglRendererFrom":"UNMASKED_RENDERER_WEBGL","readyMarkMs":2625,"gateMs":30000}
{"figure":"sweep-ms-per-frame","value":16.6,"at":"2026-11-26T10:37:54.879Z","machine":"SoliriusD9RH4V399Y (Apple M3 Pro, 12 CPUs)","webglRenderer":"ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Pro, Unspecified Version)","webglRendererFrom":"UNMASKED_RENDERER_WEBGL","frames":121,"elapsedMs":2003,"target":"sigma-mouse","gateMs":3000}
{"figure":"expansion-500-ms","value":566.5,"at":"2026-11-26T10:38:01.361Z","machine":"SoliriusD9RH4V399Y (Apple M3 Pro, 12 CPUs)","webglRenderer":"ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Pro, Unspecified Version)","webglRendererFrom":"UNMASKED_RENDERER_WEBGL","added":500,"linked":500}
```

These are the first timings with link events and link labels on (round 3). The software first frame over the gate was
taken under heavy load and is not CI; the gate is as it was. It does bear on question 1.

**What a GPU figure here does and does not cover.** The window is Playwright's default, 1280 × 720 at a device scale of 1
(the graph's box is 1280 × 800), not a Retina screen at its own scale, and the browser is headless. The first frame still
ends on the module's ready signal (question 2); I have not checked that the GPU had finished drawing by then. The CI
gates still apply under the switch; §5's 2.5 s, 60 fps and 800 ms are read from the record, not asserted.

**What the owner runs on the Mac**, plugged in, with nothing else running and no merge in its gate. **Say "quiet window"
first and "done" afterwards** (the 12:15 UTC ruling, quoted at the end of the next section):

```
cd ~/dev/osprey-wt/slice-GG2a/OspreyFlow_Core
npx playwright install chromium
../OspreyFlow_Build/scripts/stack_lease.sh acquire gg2a-mac "GG2a budget figures on the Mac" && {
  for run in 1 2 3; do PAGES_PERF_GPU=1 PAGES_PERF_RECORD="$HOME/gg2a-mac-gpu.jsonl" npm run test:perf --workspace apps/pages; done
  ../OspreyFlow_Build/scripts/stack_lease.sh release gg2a-mac
}
```

Three runs append nine lines to `~/gg2a-mac-gpu.jsonl`, three figures a run (use a new file name to start again). A run
that misses a CI gate does not stop the others. If `acquire` refuses, nothing is timed.

**What that lease is on this Mac today.** The perf spec starts no stack; the lease is the one the brief's checks ask a
figure to be taken under (rule 14). While `~/.ospreyflow/no-local-stacks` is there, stack a (the Mac's own) is not
offered, so `acquire` books the first free server stack: **b**, when all are free (seen on 26 November with a scratch
lease folder holding that switch; the real lease book was not touched). The switch stays as it is. A lease on b is an
entry in the lease book only: **it keeps nothing else off the Mac**, so "nothing else running and no merge in its gate"
has to be checked by hand. `release` asks the test server's Docker whether b is down, over SSH; if the server cannot be
reached it says "Not released", and the same `release` line is run again later. The figure lines do not name the lease:
note the one `acquire` prints beside the file.

## Added at home (round 4): the owner's answers of 26 November (about 10:35 UTC)

From `RULINGS.md` on main, in its words: "**GG2a:** carry on with Sigma 4; the owner's Mac measurement decides (the
conductor gives the one command today). Q2 (a), the stricter first-frame end. Q3: the Mac's 800 ms alone for 0.7.0; a CI
expansion gate goes to the backlog."

- **Question 2:** the stricter end is what the module and its tests already hold, so nothing changes.
- **Question 3:** no expansion gate is added here. The backlog row is the conductor's.
- **Question 4:** answered (a); built, above.
- **Questions 1 and 5:** the ruling's words are the first sentence quoted. The Mac figures are still to be taken.

**Later the same day (12:15 UTC), the answer to question 2 above was replaced.** From `RULINGS.md` on main, under
"WS4a": "Q3 (a), the same "ready" moment for both front ends in 0.7.0, **which replaces the 10:35 GG2a Q2 (a): GG2a needs
no extra round**". So this slice changes neither the module nor its tests for it: the Mac command below times the first
frame to the budget page's ready signal as it is today (round 2). And on the run itself: "**GG2a's Mac run:** the owner
runs the command once at a quiet moment, and first says "quiet window". From then until "done", the conductor holds merges
and the early warning's Mac-side steps."

The questions at the end of this report stand as they were put.

## A correction the owner should read first

**The first Sigma 4 figures of this round were wrong, and the round nearly stopped on them.** Sigma 4 takes its settings in
`options.settings`; Sigma 3 took them at the top level, and Sigma 4 ignores them there without a word. The module's first
version passed `hideEdgesOnMove` (which `spec/02` §1.1 requires) at the top level, so the first five runs measured Sigma's
defaults: links drawn while the camera moves, at **~10,065 ms a frame** (gate 3,000). Two diagnostic settings runs changed
nothing for the same reason. `npm run typecheck` found it. With the settings where Sigma 4 reads them the sweep is
**1,184 to 1,616 ms a frame**. The readiness case now reads `hideEdgesOnMove` and `renderLabels` back from the live
renderer, so the same slip fails a test (rule 12). The invalid runs are listed below as invalid, not as figures.

## The table

| # | Case | State | Evidence |
| --- | --- | --- | --- |
| 1 | The readiness signal | **green; shown red** | The module sets `data-graph-state="ready"` (and a `graph-ready` mark) only after a frame drawn after mount *and* the next animation frame. The case waits on a never-matching selector first and expects a timeout, on every run. Red end to end: `PAGES_PERF_READY_SELECTOR` set to a never-matching selector → the first-frame case times out at 60 s. The case also checks 50,000 nodes and 250,000 links are in the drawn graph, the stage canvas has a size, and the settings read back |
| 2 | First frame at 50k/250k | **green 3 of 3 quiet (about 82% of the gate); red 2 of 3 under load**; shown red | Gate 30,000 ms, the workspace's, unchanged. Both three-run records are below. Planted red: a 10,000 ms wait before `mountGraph` → 43,187 ms, red |
| 3 | Pan and zoom sweep | **green 3 of 3 quiet and 3 of 3 under load**; shown red | Gate 3,000 ms a frame, the workspace's sweep unchanged. Planted red: a 3,000 ms busy-wait in each `afterRender` → 7,800 ms a frame, red |
| 4 | Expansion of 500 nodes | **timed and recorded; no gate** | 11,052 to 11,150 ms quiet; 10,749 to 16,290 ms under load. The workspace's CI gate has no expansion figure, so question 2(a) gives none; §5's 800 ms is for the owner's Mac |
| 5 | The shared package | **green; shown red** | `version_isolation_check.mjs` PASS: `apps/pages sigma@4.0.6`, `packages/glass-shared (no drawing library)`. Four new cases in `tests/glass_trees/test_version_isolation_check.py`, including a planted `import Sigma from "sigma"` in the shared package beside the budget page → red. Removing the check's shared-package rule makes that test fail |
| 6 | The page service's bundles | **green; shown red** | `DRAWING_MODULES = { graph: ["sigma"] }` in `apps/pages/scripts/assets.mjs`; `ALLOWED_DRAWING` (the page bundles') stays `[]`. Seven new cases in `bundleRules.test.ts`. Three plants at the build's own code, each red: the page rules inheriting `sigma`; the allowance widened past what the module imports; the production build picking up the module's folder |
| 7 | No React | **green; shown red** | `no_react_check.mjs` PASS with the module and Sigma 4's installed packages in. A planted `react` import in the real `modules/graph/index.ts` → red |
| 8 | Not served in production | **green; shown red** | `apps/pages/test/server/budgetPageNotServed.test.ts`: in neither route list (`server/pageList.ts`, `tree-govuk/routes.yaml`). The real `build.mjs` writes no file of it and no Sigma. The app on that build answers 404 for the module's real hashed file. Red: the module copied into the build by `build.mjs` → the app served it (200), and the manifest test failed; a `/perf/budget` route in `routes.yaml` → red. In `test_pages_setting.py`: no render (every shape × brand, off and on) has a route or a file naming it; a route planted where the renderer writes routes → red |
| 9 | The licence | **green; shown red** | `make licence-check`'s three commands pass (Node half: 446 packages, all allowed). New `tests/licence_check/drawing_libraries.test.mjs` (`make licence-check` already runs every `*.test.mjs` there): `sigma@4.0.6` (the nested copy) and `graphology@0.26.0` are in `license-checker`'s report and allowed, with what Sigma 4 brings (`events`, `graphology-utils`, MIT). Red: the installed `sigma@4.0.6` set to declare `GPL-3.0` → the gate failed naming it, and so did the test. `spec/02`'s library table names Sigma 4.0.6 and graphology 0.26.0 and their licences. No licence-register row (the correction) |

**On "red first".** For cases 5 to 9 I wrote the code first and the tests after it. Each test was then shown red by a planted
fault at the real call site (rule 15) and restored. None was seen red before the code existed. Cases 1 to 3 were shown red
the same way.

## The figures

### The three-run record (13:39 to 13:51 UTC; load 21 to 27 on 16 CPUs; the other account's load running throughout)

| Run | Load at start | First frame (ms, gate 30,000) | Sweep (ms a frame, gate 3,000) | Expansion 500 (ms) |
| --- | --- | --- | --- | --- |
| Sigma 4, budget page, 1 | 20.9 | 28,961 | 1,228.1 (8 frames) | 12,494.9 |
| Sigma 4, budget page, 2 | 26.8 | **33,989** ✘ | 1,184.5 (9 frames) | 16,289.8 |
| Sigma 4, budget page, 3 | 26.3 | **36,488** ✘ | 1,538.4 (9 frames) | 10,749.3 |
| Sigma 3, workspace `perf.spec.ts`, 1 | 25.1 | 10,744 | 1,319.7 (8 frames) | none |
| Sigma 3, workspace `perf.spec.ts`, 2 | 23.3 | 13,184 | 1,414.3 (8 frames) | none |
| Sigma 3, workspace `perf.spec.ts`, 3 | 19.5 | 13,299 | 1,459.8 (8 frames) | none |

Single runs before it: 13:33 (load about 4 to 20, rising), Sigma 4: first frame 25,756, sweep 1,616.4 (8 frames), expansion
14,891.9. about 13:18, Sigma 3 workspace (load not recorded; 3.96 at 13:11): first frame 10,965, sweep 1,909.8 (9 frames).

### The quiet three-run record (14:05 to 14:16 UTC; started once load fell below 4, after the other account's run ended)

| Run | Load at start | First frame (ms, gate 30,000) | Sweep (ms a frame, gate 3,000) | Expansion 500 (ms) |
| --- | --- | --- | --- | --- |
| Sigma 4, budget page, 1 | 2.3 | 24,536 | 2,487.3 (8 frames) | 11,149.9 |
| Sigma 4, budget page, 2 | 12.2 | 24,819 | 2,515.9 (8 frames) | 11,052.0 |
| Sigma 4, budget page, 3 | 4.0 | 24,675 | 2,497.6 (8 frames) | 11,076.9 |
| Sigma 3, workspace `perf.spec.ts`, 1 | 0.6 | 10,802 | 2,004.5 (8 frames) | none |
| Sigma 3, workspace `perf.spec.ts`, 2 | 4.7 | 10,774 | 1,971.9 (8 frames) | none |
| Sigma 3, workspace `perf.spec.ts`, 3 | 9.3 | 10,625 | 1,696.4 (8 frames) | none |

The load figure is the machine's, not this round's alone: each run's own Chromium raises it. **One thing
here is unexplained:** both libraries swept *slower* on the quiet machine than under load (Sigma 4: about 2,500 against
1,184 to 1,538; Sigma 3: about 1,700 to 2,000 against 1,320 to 1,460). The likely cause is how software WebGL schedules its
threads, but I have not checked. It is one more reason why no figure here stands for CI or for the Mac.

### What the two first-frame figures mean, and do not

- **The two signals are not the same event.** The workspace's `readyAt` is set when `canvas.sigma-nodes` *exists*
  (`apps/workspace/perf/harness.tsx`). The budget page's is set after a frame has been *drawn* after mount, plus one
  scheduled render more, plus the next animation frame (the module's header says why: Sigma 4.0.6 draws its first frame
  synchronously inside its constructor, so the module waits for the next one). The budget page's figure therefore includes
  drawing that the workspace's does not. I left it that way: the brief asks for a readiness signal shown red, not for one
  matched to the workspace's, and making it earlier would be a choice that moves a figure towards its gate. **Owner's question 2.**
- **The machine was loaded.** All six record runs ran at load 19 to 27 on 16 CPUs. The single Sigma 4 run started at a
  lower load read 25,756 ms; the record's first run 28,961.
- The sweep is the risk the 20 October attempt found (9,357 ms a frame in CI, React workspace on Sigma 4). It does not
  recur here: the budget page sweeps as fast as the workspace's Sigma 3 or faster, on the same machine and in the same minutes.
  (Round 3: not the same drawing, and taken without link events and link labels.)

### Invalid runs (Sigma 4's settings ignored; kept for the record, not figures)

13:09 to 13:22 UTC: sweep 10,120.5, 10,065.4, 10,174.2, 10,179.1, 10,128.5, 10,060.6, 10,086.9 ms a frame (2 or 3 frames
in 20 s); first frame 24,395 and 24,221 ms; expansion 10,969.3 and 10,769.8 ms. The CPU profile of one of them showed 40 s
of 40 sampled in native code, not JavaScript; Chromium logged "GPU stall due to ReadPixels".

## What was built

- `packages/glass-shared/src/perf/fixture.ts`: the workspace's generator, moved (`git mv`; ruling 3(a)), plus
  `generateExpansion(count)` for case 4. The workspace's `perf/harness.tsx`, `perf/perf.spec.ts` and
  `MatrixView.budget.test.tsx` import it from there.
- `apps/pages/modules/graph/index.ts`: `mountGraph(container, { nodes, edges }, { channels, settings })`. Sigma 4.0.6 and
  graphology, no React. Colours read from the `--ch-*` and `--border` tokens; no colour literal. The workspace canvas's own
  first scatter, and its values for five Sigma settings (`hideEdgesOnMove`, node labels, link labels, link events, the label
  size threshold: round 3). Not the canvas's drawing otherwise (round 3's table). The ready signal.
- `apps/pages/scripts/assets.mjs`: `DRAWING_MODULES` and `buildDrawingModule({ name, outDir, modulesDir, minify })`.
  `buildAssets` is unchanged in what it builds (it never reads a folder of `modules/`).
- `apps/pages/test/perf/{graph.spec.ts,playwright.config.ts}` and `npm run test:perf --workspace apps/pages`. The spec builds
  the module, the real stylesheet and the fixture to a scratch folder and serves them by request interception (no port).
  Planted faults and diagnosis knobs are environment variables, unset in a gate run: `PAGES_PERF_READY_SELECTOR`,
  `PAGES_PERF_PLANT_FIRST_FRAME_MS`, `PAGES_PERF_PLANT_STALL_MS`, `PAGES_PERF_RECORD`, `PAGES_PERF_PROFILE`,
  `PAGES_PERF_CONSOLE`, `PAGES_PERF_SIGMA_SETTINGS`.
- `apps/pages/package.json`: `sigma` `4.0.6` and `graphology` `0.26.0`, exact, as **development** dependencies. The image's
  run-time stage installs without them; the module is bundled only for the perf harness. The newest Sigma 4.x at least 14
  days old on 25 November was 4.0.6 (published 10 November; 4.0.x after it: none). npm installs it nested at
  `apps/pages/node_modules/sigma`, beside the workspace's Sigma 3.
- Tests: `bundleRules.test.ts` (7 new), `budgetPageNotServed.test.ts` (new, 4), `test_version_isolation_check.py` (4 new),
  `test_no_react_check.py` (2 new), `test_pages_setting.py` (3 new, 18 cases), `drawing_libraries.test.mjs` (new, 5).
- `spec/02`'s library table: Sigma 4.0.6 and graphology 0.26.0, MIT.

**Files this round may not edit, written as diffs here (each checked with `git apply --check`):**
`GG2a_CORE_MAKEFILE.diff` (a `pages-perf` target, "run by its own target"; also add it to `.PHONY`), `GG2a_CI_YML.diff`
(the spec in the CI job that already installs Chromium), `GG2a_06_DECISIONS.diff` (ADR-152's R4 bullet: the fixture's new
place). Rule 15: the spec has been shown red, but **its first CI run is itself the figure ruling 5(a) is about**, so whether
to wire it before or after the owner's answer to question 1 is his choice.

## The checks (frozen in the brief), last run

| Check | State |
| --- | --- |
| The pages workspace tests | 890 of 890 pass with `TMPDIR` outside a dot-named folder (see finding 1); 2 fail inside the wrapper's own `TMPDIR` |
| `glass-shared` tests | pass (6) |
| lint (`eslint .`) | pass |
| typecheck (`tsc --noEmit`) | pass |
| `no_react_check.mjs` | PASS (293 packages, 223 source files) |
| `version_isolation_check.mjs` | PASS |
| `test_no_react_check.py` | 32 pass |
| `test_version_isolation_check.py` | 61 pass |
| `test_pages_foundation.py` | 35 pass |
| `test_pages_setting.py` | 542 pass |
| `licence-check` (Python half, Node half, proofs) | all three pass |
| `design_check`, `colour_drift_check` | pass |
| `doc_citations_check`, `test_file_coverage_check` (not in the brief's list, run because files moved) | pass |
| The new perf spec (`npm run test:perf --workspace apps/pages`) | green 3 of 3 quiet; under load, first frame red 2 of 3 |
| The workspace's `MatrixView.budget.test.tsx` (it imports the moved fixture), by `npm run test:budget --workspace apps/workspace` | 3 of 3 pass at load 7 to 9; failed once at load ~20 (3,540 ms against its 2,500, a jsdom timing). Only its import line changed |
| `graphify update .` | not run: `graphify` is not installed on this account |

## Findings outside the slice

1. **`d246_ns.sh`'s `TMPDIR` is under a dot-named folder** (`~/.cache/osprey-d246-run.*/tmp`), and two of the pages' own
   rule-15 probes go red there: `assetsTraversal.test.ts` "the probe is red against a route that filters by type and hash
   and nothing else", and `foundation.test.ts` "the traversal probe is red against a route that joins the decoded path".
   Their deliberately weak routes refuse a dot-named path anyway, so the probe finds no leak. With `TMPDIR` outside it,
   both pass (32 of 32 in those files, 890 of 890 in all). The fault is in the environment, not in the code or the tests.
   Whoever owns the wrapper may want to move its run folder.
2. The workspace's perf spec refuses to start in a linked worktree without `OSPREY_PORTS_SLOT`. Inside the wrapper's own
   network namespace slot 0 cannot meet another run, so I set it to 0.
3. `spec/06` line 1541 cites `apps/workspace/perf/fixture.ts:10`, a dated audit record of the file as it was. I left it.

## What is left

- **Every figure again**, with link events and link labels on (round 3).
- **The owner's Mac:** §5's own numbers (first frame under 2.5 s, 60 fps pan and zoom, a 500-node expansion under 800 ms),
  measured with the command under "Added at home (round 4)", GPU switch on (each line carries the machine and the renderer).
- Wiring the spec into `make ci` and CI (the two diffs), when the owner says.
- If the owner rules the first frame a miss: ruling 5(a)'s fall-back to Sigma 3. The module's API and every case but the
  pin are version-agnostic; `DRAWING_MODULES`, the pin and `spec/02`'s row would change.
- Round 1 at home merges `away/GG2a` (the owner's one exception).

## Questions for the owner

1. **Is the first frame's margin enough to carry on?** Quiet: 3 of 3 green at about 24,700 ms (82% of the 30,000 gate;
   2.3 times Sigma 3's on the same machine). Under another account's load: 2 of 3 over it (33,989 and 36,488). Real CI was
   not run, because the round may not push. Its first run (`GG2a_CI_YML.diff`) is what ruling 5(a) speaks of. The answer
   decides between carrying on (the Mac's measurement, then WS4) and the fall-back to Sigma 3. (Round 3: these figures
   were taken with link events and link labels off. They cannot settle this for the page as it now stands.)
2. **Which event should the budget page's first frame end on?** Today, after a drawn frame plus one more render and the
   next animation frame: stricter than the workspace's `readyAt` (the canvas element existing). Matching the workspace's
   moment would move the figure towards the gate, so I did not choose it for you.
3. **Case 4 has no gate in CI** (question 2(a) takes the workspace's CI gate, which has no expansion figure). Recorded only.
   Should CI have one, or does the Mac's 800 ms stand alone?
4. **How is §5 measured on the Mac?** Asked above, under "Added at home (round 1)", with its options.
5. **What must the budget page draw before its figures decide between Sigma 4 and Sigma 3 (ruling 5(a))?** (a),
   recommended: measure it as it is now, every link drawn; if it meets the gate and your §5 reading, carry on; if it misses,
   do not fall back on that figure alone, but first add one builder step that draws links between communities as `spec/02`
   §1.1 and ADR-119 require, and measure again; (b) the figures of the page as it is now decide, and a miss means Sigma 3;
   (c) add ADR-119's drawing to the page before any figure is used.
