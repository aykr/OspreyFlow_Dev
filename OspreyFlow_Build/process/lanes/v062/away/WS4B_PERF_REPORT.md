# WS4b-perf away round: report (26 November 2026, overnight, the server's build account, D246)

Branch `away/WS4b-perf` in `~/away-ws4b-perf`, from `away/WS4b` at `004dc7bd6` (built, not merged). Nothing pushed,
merged or rebased; `main` not touched; no protected file edited (`OspreyFlow_Core/Makefile`, `ci.yml`,
`spec/06_DECISIONS.md`, `spec/ADR_RESERVATIONS.md`); `osprey.yaml` and `data/` not staged. Worked from the owner's
brief of 26 November, WS4b's report (questions 6 and 8), `spec/02` §5 and `CLAUDE.md`. Synthetic data only (the
budget's own seeded fixture); the client is not named. Records: `WS4B_PERF_records/` beside this report: `runs/`
holds every run's full log, each headed with its tree, commit, Sigma version, load and the other test processes.

**How it was measured.** Every test through `~/osprey-d246/d246_ns.sh` (nice 19, its own network namespace), from
`OspreyFlow_Core`, `OSPREY_PORTS_SLOT=22`, **one worker** (`--workers=1`), one run at a time and never two at once
(`perf_run.sh`, `table_chain.sh`). On this server: AMD Ryzen 7 3700X, 16 CPUs, headless Chromium, WebGL by
SwiftShader; not CI's runner and not the owner's Mac. **The machine was quiet in the brief's sense:** no other test
process was running before any run (each log's head counts Playwright, Vite and Chrome processes: 0 every time). One other
Claude session was alive throughout, a drafts session in `~/away-drafts-27`, with no child processes and about 4% of one
CPU; another account's idle containers stayed under 1% each. The load average at each run's start is mostly the tail of
the run before it (a Sigma 4 run raises it to 5 to 9 by itself). CI's own setting differs in one way: `npm run test:perf`
on a 4-CPU runner gets two workers, so the two spec files run side by side there; here they ran alone, which is the
brief's "alone".

**No lease, and none needed:** no figure here was taken against the shared dev stack (`make dev-up`). Every run was
the perf harness's own Vite server inside D246's namespace, which refuses Docker and has no local stack (its
`no-local-stacks` lease file); the containers left running on the machine belong to another account and no test
reached them.

## The outcome in one paragraph

**The port's own cost is fixed, but on a quiet machine it was not a third: it is within the noise.** WS4b's "about a
third" came from comparing a 36.8 s first frame with a 25.0 s one, and **Sigma 4's first frame has two modes, about
24.5 s and about 36 s, with or without the fix**, depending on whether `@sigma/node-image`'s texture refresh lands
before the readiness poll answers. The fix stays (a label's text is no longer measured at every refresh: 0 measurements
in a sweep, against 41,722 on the tree before it), and it changes nothing drawn (the canvas-look comparison's ten
scenes give WS4b's pixel counts exactly), but the budget is not nearer. **Where the rest goes, located by experiment:** (a) **the sweep**: Sigma 4 treats any renderer with a reducer as
depending on graph state, so every graph-state change (each wheel zoom animation's start and end, the hover flag)
re-runs both reducers over all 50,000 nodes and 250,000 links (counted: four full passes in E1's two-frame sweep; with
that dependency removed, two in E2's eight-frame sweep, both from the canvas's own band-change refresh). Turning that off
(measurement only) takes the sweep from 10.7 s a frame to 3.1 s; picking at an eighth of the resolution as well takes it
to 2.5 s, green. (b) **The first frame**: the GPU (SwiftShader) does about 15 s of work against Sigma 3's 5 s, of which
drawing every link a second time into the picking buffer is about 4.7 s; Sigma 4's refreshes cost about 3.6 s of
script each (three full passes counted from load to settled, E1; the first frame's trace holds 8.7 s of script in all,
E6, so not all three come before it). (c) **`community-links.spec.ts`** is red on Sigma 4 from slowness, not a
fault: after the spec's own steps, link `e1` is drawn 41.9 s after the zoom into the neighbourhood band, against
the spec's 30 s. Every fix for (a) and (b) changes how the canvas
behaves or depends on Sigma's private state, so none is built: each is a question below.

## (1) The port's own cost: a label's side, measured once

**What it was.** WS4b's port decides which side of its node each label goes (`labelPlacement`: on the left when the
right would run past the canvas's edge) inside the node reducer, because Sigma 4 draws labels itself and has no
label-drawing function to decide it in. For every labelled node, at every refresh, it set a 2D context's font and
called `measureText` on the label's text. WS4b measured that as about a third of the budget's time (its question 8).

**What changed** (`b6b6e488d`; `src/canvas/labelStyle.ts`, `labelSides`; the reducer's call in `GlassCanvas.tsx`):

- a text's width is kept per face, so a label is measured once, not at every refresh;
- the kept widths are forgotten when a face finishes loading (`document.fonts`' `loadingdone`), so a width measured
  in a fallback face before the real one arrived is measured again; and the listener is removed when the canvas is
  taken down;
- the store is bounded (200,000 texts, an argument so a test can reach it), and starts again past the bound;
- a label that would not fit on the right even with no width (it would start past the edge) goes on the left without
  being measured, which is `labelStartX`'s own rule (a width is never negative), asked with a width of 0 so the gap
  is not written twice.

The answer is `labelPlacement`'s, unchanged: the same function decides, from the same width. Nothing about what is
drawn, or when the side is decided (each time the reducers run, WS4b's question 5), is changed. No gate, threshold or
readiness mark is touched.

**Red first** (rule 15): the refactor that moved the rule into `labelSides` unchanged (`96c88e2ed`), with the five new
cases written against it: three red for the reasons they name (`labelsides-red.log`: the text measured three times
for three refreshes; measured past the edge; a disposed instance still measuring again), and two that could not be red
there, since nothing was kept: those two were then shown red by plants in the cached code.
Then green (`labelsides-green.log`, 13 of 13).

**On review** (an adversarial read-only review of the branch): the bound had no test and its reset no plant, a reset
left out would have recursed without end, and the edge shortcut's plant was caught only through an empty text the
canvas never sends. So: the bound is an argument (default unchanged), starting again no longer recurses, the empty text
is out of the seeded walk, and two cases are added: the edge to the pixel with a one-letter text, and the bound
(`64eb27daf`; `labelsides-green-2.log`, 15 of 15). **Plants**, each in `labelSides` itself, each red on the case
meant to catch it, the file restored by md5 (`plant_labelsides.py`, `plant_labelsides.log`; the first four's first
run, `plant_labelsides-first.log`):

| Plant | Red case |
| --- | --- |
| the `loadingdone` listener left out | measures again once a face has finished loading |
| the kept widths keyed by the text alone, not its face | gives `labelPlacement`'s answer … the same text in two faces apart |
| the edge test given a width it does not have (20 px) | decides a label by the right-hand edge from its width, to the pixel (and the walk) |
| the listener never removed | stops listening for faces when the canvas is taken down |
| the count of kept widths never reset when it starts again | keeps no more widths than its bound, and starts again past it |
| the bound never applied | the same |

**Not covered by any plant:** the face chosen at the call site (`GlassCanvas.tsx`, plain against literal, from
precomputed strings that equal the old inline template): swapping them would measure a literal in the wrong face and no
unit test sees the canvas. The canvas-look comparison would, only for a literal label near the right-hand edge, which
none of its scenes has. Recorded, not closed.

Typecheck (`npm run typecheck`, the whole tree) 0 errors and ESLint over the three files clean, at `64eb27daf`
(`typecheck-lint.log`).

**One narrow window, recorded rather than guessed away:** a refresh that runs after a face has finished loading but
before its `loadingdone` event is dispatched uses the width measured in the fallback face. Before the change, that
refresh would have measured the loaded face. The event then clears the kept widths, and the next refresh decides from
the loaded face; until a refresh comes, a label near the right-hand edge can be on the side the fallback width gave. The
window is one event dispatch long.

**Where it is used, shown at the real call site, with its control** (E1; `runs/e1-count-s4after.log`,
`runs/e1-count-s4before.log`): the probe counts every 2D context's `measureText` in the page. **In the sweep: 41,722 on
the tree before the fix, 0 after**, the reducers running 200,000 times for nodes in both; from load to settled,
41,733 before and 20,872 after. The before tree's sweep read 10,723 ms a frame, the after tree's 10,635: those
measurements were not what made it slow.

**Nothing drawn changed** (`compare-after-fix.log`, the canvas-look comparison at the fix): every one of its ten scenes
gives exactly WS4b's counts at `ff41c0b49` (`WS4b_records/compare-final.log`), both the pixels past its threshold and
the pixels that differ at all. It is red, as it was for WS4b (Sigma 4's look, WS4b's question 1); what it shows here is
that the fix moved no pixel. **The suites** at the fix (`suite/`): vitest 410 files, 3,983 tests and the 3 budget files
passed; keyboard 1,518 passed and 5 skipped, a11y 1,226 passed, the same as WS4b's. After review's change, again at
`64eb27daf` (`suite2/`): see "After review" at the end.

**What it bought: nothing measurable.** See the table below: the first frame and the sweep before and after are the
same within their spread. The fix is kept because it is correct and does no harm, and because the cost it removes grows
with every refresh; whether to keep it is question 1.

## (2) Where the rest goes: the experiments

Each one bounded, run alone, with its edits applied for the run and restored by md5 afterwards (`experiment.py`, which
records the restore in the run's log; every one says `restored by md5: True`, and the probes are removed). None is
committed to the product. **Each experiment is one run** (E9 apart, which repeats E2 and E5 in the gate itself), and
the first frame's two modes and the sweep's frame count (6 or 8) move a single figure by as much as some effects
claimed here: E4's and E5's smaller differences (labels, layers, under about 0.5 s a frame) and E7's "the vertices,
not the pixels" rest on one run each. The probes are `ws4bperf-probe.spec.ts` (the budget's own settling and sweep, with a CPU
profile and the reducers' and `measureText`'s calls counted) and `ws4bperf-trace.spec.ts` (a Chrome trace of the sweep,
or with `WS4B_TRACE_PHASE=load` of the first frame), and `ws4bperf-zoom.spec.ts`. Sigma 4 runs below are this branch
unless marked.

| # | Experiment (measurement only) | First frame | Sweep (ms a frame, frames) | What it shows |
| --- | --- | --- | --- | --- |
| E1 | the reducers' calls counted | 25,438 | 10,635 (2) | to settled: node 150,000, link 750,000 (three full passes); **in the sweep: node 200,000, link 1,000,000, two full passes a frame**; `measureText` 0 in the sweep |
| E2 | E1, and the reducers treated as reading item state, not graph state (`internals.nodeStyleAnalysis.dependency`, `edgeStyleAnalysis.dependency` set to `"item-state"`) | 25,650 | **3,164 (8)** | in the sweep: node 100,000, link 500,000 (two full passes: the canvas's own `redrawOnBandChange`, 3.3 s inclusive in the profile, is the only `refresh` caller there); the graph-state passes were most of the sweep |
| E3 | a trace of the sweep, Sigma 4 and Sigma 3 | – | 10,682 (2) / 2,006 (9) | the CPU profile's `(program)` is `GLES2::ReadPixels` in the compositor's commit, waiting on the GPU thread's WebGL: Sigma 4 12.5 s over 2 frames, **about 6.3 s of GPU a frame; Sigma 3 15.8 s over 9, about 1.75 s** |
| E4 | E2 with link events off; labels off; link labels off; all three off | – | 3,154 (8); 3,714 (6); 3,124 (8); 3,677 (6) | GPU a frame 2.6 to 3.1 s whichever is off: not the labels, link labels or link picking (links are hidden while moving) |
| E5 | E2 with the node program fill only; with picking at an eighth (`pickingDownSizingRatio: 8`, Sigma's default 2) | – | 3,532 (6); **2,486 (8)** | the node layers cost nothing measurable; **the picking pass's resolution about 0.6 s a frame** |
| E6 | a trace of the first frame, Sigma 4 and Sigma 3 | 25,180 / 10,765 | – | Sigma 4: GPU wait 15.1 s, script 8.7 s; Sigma 3: 4.8 s and 4.6 s. The gap, about 14.5 s: **about 10 s of GPU, 4 s of script** |
| E7 | a trace of the first frame with link events off; with picking at an eighth | **20,455**; 25,055 | – | **drawing every link a second time into the picking buffer: about 4.7 s of the first frame's GPU**; its resolution nothing (it is the vertices, 250,000 links twice) |
| E8 | a trace of the first frame with the link program one plain layer; that and link events off | 35,254; 29,150 | – | **inconclusive**: both landed in the slow mode (script 12.2 s, the 3.5 s image task present); one run cannot tell the change from the mode |
| E9 | the perf suite itself with E2; with E2 and E5's picking | 25,472 ✓; 24,689 ✓ | 3,137 (8) ✗; **2,500 (8) ✓** | the gate: the sweep green only with both; the first frame unchanged (it is not graph-state work); community links red in both |
| E10 | some of community links' steps, then the canvas asked once a second after `zoomTo(0.3)` | – | – | the first answer came 21.3 s after the zoom, `e1` drawn. **On review: this skipped four of the spec's steps**, so it did not reproduce the spec's state |
| E10b | **every one of community links' steps, in its order, each timed** (`ws4bperf-zoomfull.spec.ts`), the zoom watched for 60 s | – | – | the steps pass (ready +34.6 s, grouped +63.5 s, `n0` full when highlighted +74.3 s, `e0` drawn when selected +88.0 s); **`e1` first reported drawn 41.9 s after `zoomTo(0.3)`**, against the spec's 30 s: drawn, late. Slowness, not a fault |

**The sweep, in one line:** of Sigma 4's 10.7 s a frame, about 7 s is Sigma re-running both reducers over every item
at each graph-state change (counted, E1; removed, E2), about 0.6 s is the picking buffer's resolution (E5), and the
rest is GPU work close to Sigma 3's. In code: `sigma.esm.js` 4321–4325 ("Reducers are opaque functions that receive
state, so force \"graph-state\""), `refreshState` at 6879–6886 (a full pass when `graphStateChanged` and the dependency
is `"graph-state"`), and the camera's `animationStart`/`animationEnd` setting `isZooming` (4635–4645). The theme's
label colours, being functions, are classified "graph-state" too (`classifyValue`: `isValueFunction`), which is why
WS4b's "styles constant" experiment changed nothing: the reducers force it anyway. GG2a's Sigma 4 page, with no
reducers, sweeps fast for this reason.

**The first frame, in one line:** about 10 s more GPU work than Sigma 3 (4.7 s of it the second, picking draw of every
link), and about 4 s more script (full refreshes at about 3.6 s each, three counted from load to settled (E1), most of it Sigma's per-link object spreads,
`_objectSpread2`/`_defineProperty` in `edge-data-texture`, 4.6 s inclusive); and in the slow mode about 11 s more again,
when `@sigma/node-image`'s finished texture calls `requestRefresh()` (`sigma-node-image.esm.js` 1146–1157), a full
refresh and redraw in one task, before the poll answers. Sigma 3's canvas spread that refresh out
(`withChunkedTextureRefresh`, which WS4b recorded as no longer used, "the budget gate's to judge on Sigma 4": this is
that judgement).

**Not located:** why Sigma 4's GPU work when still is about three times Sigma 3's beyond the link picking draw (E8 was
inconclusive, and the node layers were not it: E5). A Chrome trace does not see inside SwiftShader; finding it means
switching Sigma 4's programs on and off one at a time with several runs each, to get past the first frame's two modes.

## (3) The table: Sigma 3 and Sigma 4, three runs each, alone

The whole perf suite (`perf/perf.spec.ts`, `perf/community-links.spec.ts`), unchanged and the same in both trees
(`diff -r` of `apps/workspace/perf`: identical). Interleaved, Sigma 3, Sigma 4 before, Sigma 4 after, three rounds, so a
drift over the hour falls on all three alike. Each Sigma 4 tree was first run once and that run discarded (a fresh
tree's first run is slow: WS4a's report); Sigma 3's discarded run is `s3-warmup`.

- **Sigma 3**: `~/away-ws4a` at `1b78c0adc` (`away/WS4a`), `sigma` 3.0.3.
- **Sigma 4, before**: `~/away-ws4b` at `004dc7bd6` (`away/WS4b`), `sigma` 4.0.6.
- **Sigma 4, after**: this branch at `911e6fc6d` (the fix, `b6b6e488d`, and a report commit), `sigma` 4.0.6.

| Run | First frame (ms), gate < 30,000 | Sweep (ms a frame), gate < 3,000 | Frames in the sweep | `readyAt` (ms) | Community links (ADR-119), each step within its 30 s |
| --- | --- | --- | --- | --- | --- |
| Sigma 3, 1 | 10,511 ✓ | 1,687 ✓ | 8 | 3,401 | ✓ |
| Sigma 3, 2 | 10,263 ✓ | 1,967 ✓ | 8 | 3,363 | ✓ |
| Sigma 3, 3 | 10,317 ✓ | 1,965 ✓ | 8 | 3,367 | ✓ |
| Sigma 4 before, 1 | 24,721 ✓ | 10,584 ✗ | 2 | 5,945 | ✗ |
| Sigma 4 before, 2 | 36,464 ✗ | 11,080 ✗ | 2 | 5,996 | ✗ |
| Sigma 4 before, 3 | 24,754 ✓ | 10,690 ✗ | 2 | 5,943 | ✗ |
| Sigma 4 after, 1 | 24,901 ✓ | 22,762 ✗ | 2 | 5,879 | ✗ |
| Sigma 4 after, 2 | 35,493 ✗ | 10,918 ✗ | 2 | 5,945 | ✗ |
| Sigma 4 after, 3 | 35,871 ✗ | 10,699 ✗ | 2 | 5,977 | ✗ |

The discarded first runs: Sigma 4 before 24,269 / 10,660; Sigma 4 after 24,705 / 8,961 (3 frames); Sigma 3 10,402 /
2,284. `perf.spec.ts`'s third case (the fixture's shape) passed in every run.

**Reading it.**

- **The first frame has two modes on Sigma 4**, about 24.5 s (passing) and about 36 s (failing), in both Sigma 4
  trees: two of three before were fast, one of three after. The slow runs, and only they, have a 3.5 s long task from
  `@sigma/node-image` among the long frames before the poll answered (each log's `perf long frames`). The mode decides
  the gate, not the code (question 6).
- **The sweep finishes 2 frames on Sigma 4** in its 20 s cap, so its figure is the elapsed time over 2 (after-run 1
  took 45.5 s for its 2 frames; its log does not say why, and I did not find out). Sigma 3 finished 8 each time.
- **Community links** is red in every Sigma 4 run at the same step: after `zoomTo(0.3)`, link `e1` not drawn within
  30 s (`community-links.spec.ts:51`). E10b above: drawn at 41.9 s after the zoom; slowness, not a fault.
- **"Expansion": the workspace's perf suite has no expansion case.** §5's "Expansion of ≤ 500 nodes < 800 ms end to
  end" is measured against the store by `scripts/bench_reader_view_previews.py` (the Conduit's `/expand`; ADR-124
  Amendment 4 recorded 46 ms at 50,000/250,000), not by anything in `apps/workspace/perf/`, and nothing in that bench
  touches Sigma. The column above is the suite's fourth case, the nearest thing it has that redraws after a change of
  what is shown. **What "expansion" meant in the brief is the owner's to say** (question 7); I did not invent a case.

## Questions that are the owner's (not guessed)

1. **The label-side fix bought nothing measurable on a quiet machine.** Proposal: (a) keep it (built: correct, tested
   red first, drawing unchanged, and it removes a cost that grows with each refresh); (b) take it out, as not worth its
   lines. WS4b's question 8 says "about a third". Its first frames (36.8 s against 25.0 s) fit the two modes found
   here; its sweeps (15.5 s against 10.7 s) the modes do not explain, and they were single runs at loads of 0.87 and
   8.2 with other sessions running. Its variant also returned "right" without `graphToViewport`, which this fix
   keeps. Here, three quiet runs each, before and after read alike.
2. **Sigma 4 re-runs the reducers over every item at each graph-state change** (most of the sweep). Every remedy
   changes something: (a) **a slice of its own** to stop it, by setting Sigma's private `dependency` fields after
   construction (E2, measured) or by an option asked of Sigma upstream, **with a refresh when the camera stops**,
   since a label's side (WS4b's question 5) and the reducers' other camera reads are now refreshed by those passes;
   red first on a count of reducer calls in a sweep, as E1 counts them; (b) the same, but upstream first (a report:
   "a reducer forces graph-state dependency; let the caller declare it"), the owner's to send, and nothing until it
   lands; (c) move what the reducers do into Sigma 4's styles (large: the reducers hold ADR-119, ADR-097, ADR-115's
   rules). Not proposed: lowering the gate.
3. **The picking buffer's resolution** (`pickingDownSizingRatio`, Sigma's default 2). At 8 the sweep is green with
   2(a) (E9). It changes hit-testing: a node or link a few pixels across may be missed by the pointer at an eighth.
   Proposal: (a) measure hover and click on the smallest drawn node at 4 and 8 before choosing (the keyboard suite's
   pointer specs and `hit-targets.spec.ts`), a slice of its own; (b) keep 2.
4. **Link picking at load** (`enableEdgeEvents: true`, about 4.7 s of the first frame: every link drawn twice). The
   Inspector's link hover and click need it. Proposal: (a) a slice to ask whether picking can be switched on only from
   the neighbourhood band in, where links are drawn one by one (ADR-119 hides them zoomed out), with link selection by
   keyboard unchanged; (b) accept the cost. This is a change of behaviour (a link cannot be hovered zoomed out) and is
   not built.
5. **The finished-texture refresh** (`@sigma/node-image` 4: a full refresh in one task). Proposal: (a) a slice to
   bring Sigma 3's chunking back for Sigma 4 (`withChunkedTextureRefresh` or its successor, red first on the long task
   the budget's own long-frame summary shows), which also removes the first frame's slow mode; (b) an upstream report
   asking for a partial refresh of the nodes that use the image layer.
6. **The first-frame gate passes or fails on a race on Sigma 4**: the same code read 24.7 s and 36.5 s here. A gate that
   decides on which side of a race a texture lands is not measuring the code (rule 15's spirit: its green proves
   little). Proposal: (a) answer 5 first: with the texture refresh spread out the race should go, and the gate is then
   measured again, three runs, before anything is said of it; (b) record it and change nothing. Not proposed here: any
   change to the gate or its readiness mark (the brief forbids it this round, and D274 holds "mounted").
7. **"Expansion" in the brief.** The workspace's perf suite has no expansion case; §5's expansion budget is measured
   on the Conduit (`bench_reader_view_previews.py`), with no Sigma in it. Proposal: (a) if a Glass-side expansion
   figure is wanted (≤ 500 nodes into the 50,000 working set, delta to drawn), a case of its own in `perf/`, a gate's
   change and so the owner's; (b) the Conduit's figure stands for §5's line.
8. **Community links on Sigma 4** (E10b: after the spec's own steps, link `e1` is drawn 41.9 s after the zoom into the neighbourhood band). It is a symptom of
   2 and 4 (a full refresh and the first draw of 250,000 links with their picking pass), not a fault of its own.
   Proposal: (a) judge it again once 2 and 4 are answered; (b) nothing now.

The budget's own figures here are this server's (SwiftShader), not CI's and not the Mac's.

## After review

An adversarial read-only review of the branch (one reviewer, given the code and logs, not my conclusions) found no
defect in `labelSides`' logic (its answer equals `labelPlacement`'s for every input the call site can produce) and
found the following, each acted on above: claims stronger than their logs (three refreshes "before the first frame";
"twice a frame"; a reason for a 45 s sweep; WS4b's third read as the modes alone), a probe that skipped the spec's
steps (E10, measured again as E10b), a call-site count with no control (measured on the tree before the fix), no
lease named (none was used: stated), single-run experiments not marked as such, the bound untested and the edge
shortcut's plant caught only through an empty text (two cases and two plants added, `64eb27daf`), unrecorded typecheck
and lint (now logged), and no friction fragment (`process/friction/2026-11-26-ws4b-perf-budget-on-sigma-4.md`).
One finding stays open: the face chosen at the call site has no plant (section 1).

**At `64eb27daf`'s code** (`suite2/`; run at `e57ca80f7`, which adds only the report): vitest 410 files and 3,985
tests (the 2 new cases) and the 3 budget files passed; the canvas-look comparison's ten scenes again exactly WS4b's
counts; keyboard 1,518 passed and 5 skipped. a11y was not run again after `64eb27daf` (its 1,226 passed are at
`b6b6e488d`'s code, `suite/test-a11y.log`); the change since is inside `labelSides` and its tests.

**Not run again after review:** the perf comparison itself. `64eb27daf` changes how the bound starts again, a path
the 50,000-node fixture never reaches (the bound is 200,000), so the table stands for it; that is reasoned, not measured.

## Not done

- **Every remedy for the budget** (questions 2 to 5): each changes behaviour or leans on Sigma's private state.
- **The budget on CI's runner or the owner's Mac**: this round cannot push, and these figures are SwiftShader on this
  server.
- **Why Sigma 4's still-canvas GPU work is about three times Sigma 3's**, beyond the link picking draw (section 2,
  "Not located").
- **The look** (WS4b's question 1) was not touched, as the brief says.

## Commits on `away/WS4b-perf` (oldest first)

| Commit | What |
| --- | --- |
| `96c88e2ed` | The label side moved into `labelSides`, unchanged, and its tests written before the cache (red there) |
| `b6b6e488d` | A label's text measured once in its face, and not at all past the right-hand edge |
| `911e6fc6d` | This report, part 1; the measurement and experiment scripts |
| `d339a46bd` | The comparison runs and E1 to E3 recorded |
| `a98c5822c` | E4 to E8 recorded |
| `e21f93387` | This report: the table, E1 to E10, the owner's questions (draft) |
| `8b30e47c6` | This report corrected on review (first part) |
| `64eb27daf` | `labelSides`' bound and its edge to the pixel, each red on a plant; no recursion at the bound |
| `e57ca80f7` | This report on review: the control, E10b, the suites, the look unchanged; the friction fragment |
| this commit | This report, finished: after review, the second suite pass, the commits |
