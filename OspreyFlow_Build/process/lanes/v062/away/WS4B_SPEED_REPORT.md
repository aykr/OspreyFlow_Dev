# WS4b-speed away round: report (27 November 2026, the server's build account, D246)

Branch `away/WS4b-speed` in `~/away-ws4b-speed`, from `away/WS4b-perf` at `0a1c38a0d` (built, not merged). Nothing
pushed, merged or rebased; `main` not touched; no protected file edited (`OspreyFlow_Core/Makefile`, `ci.yml`,
`spec/06_DECISIONS.md`, `spec/ADR_RESERVATIONS.md`); `osprey.yaml` and `data/` not staged. No gate, threshold or
readiness mark changed: nothing in `apps/workspace/perf/` is touched (every probe was copied in for its run and removed,
restored by md5). Worked from the owner's brief of 27 November (the owner's rulings on WS4b-perf's questions, cited in
the code as D282: the brief's own name for them; no D282 record is checked in), WS4b-perf's report and `CLAUDE.md`.
Synthetic data only; the client is not named. Records: `WS4B_SPEED_records/` beside this report (`runs/` every run's
full log, each headed with its commit, its changed files, the load and the other test processes, and the load every 30
s; `probes/` the probes; `tools/` the scripts). The upstream report for the owner to send: `UPSTREAM_SIGMA_REPORT.md`.

**How it was measured.** Every test through `~/osprey-d246/d246_ns.sh` (nice 19, its own namespace), one worker, one
run at a time. **The machine was not quiet**: another account's early-runner jobs (pytest, `osprey-early`) ran through
the morning at up to about 14 CPUs' worth (load 10 to 22 in the first hour, 2 to 12 later); each log's head and its
30-second lines record it. The ws4blook session (`~/away-ws4b-look`) was alive throughout; its test processes were
counted in every run (Playwright, Vite, Chrome by folder): see each log. No lease: nothing reached the shared dev stack.
Timings below are this server's (SwiftShader), and those taken under different load are not compared as if alike;
counts (reducer calls, refreshes, events) do not depend on load and carry the claims.

## The outcome in one paragraph

Q5, Q2 and Q4 are built, each red first, each its own commit series, each followed by the canvas-look comparison giving
WS4b's pixel counts exactly (nothing drawn changed). **Q5**: a finished icon texture's refresh is spread a share per
frame again (5,908 ms task → 49 ms). **Q2**: the canvas declares its reducers as reading item state, through Sigma's
private fields, and refreshes every node and link once when the camera stops: the budget's sweep re-ran the link reducer
750,000 times in two frames before, 250,000 (the one band change the canvas asks for) after; a pan costs two passes of
each reducer where it cost three. **Q4**: Sigma picks links on a large view only from the neighbourhood band in, or
while a link is drawn by itself there; a small view picks at every band as before. **Q3** is measured and not changed:
the owner's choice, with the figures below. **Q6**: three interleaved runs each: the first frame passed in every run of
this branch (19.1–24.2 s) and failed in every run of the tree before (34.1–35.3 s); the sweep is about three times as
fast (3.5–3.8 s a frame against 8.4–10.6 s) and still red against its 3 s; community links red in both, as before. An adversarial review found five defects in the
first build (Q4 changed a pointer on a link drawn zoomed out; the stop refresh left the link reducer's inputs stale; an
endpoint refresh that was untested at its call site and costly; no committed large-view test), each fixed with a test
red first or a plant.

## Q5: the finished texture's refresh, a share per frame

**What changed** (`5796716c0` red, `c47c95159` green; `packages/glass-shared/src/canvas/chunkedTextureRefresh.ts`,
`apps/workspace/src/canvas/sigmaPrimitives.ts`, `GlassCanvas.tsx`). `@sigma/node-image` 4 asks for its refresh through
its layer's lifecycle context (`requestRefresh`, which Sigma 4 wires to `renderer.refresh()`, a full refresh of every
node and link in one task). `withChunkedLayerRefresh` wraps the layer's `lifecycle` (a public part of Sigma 4's layer
type) and hands it a context whose `requestRefresh` is Sigma 3's `chunkedRefresher` spread over the renderer: node-only
refreshes, 2,000 a frame, without re-indexing; one stand-in per renderer, so a second texture supersedes the first's
spread; before the renderer exists (Sigma's own constructor), Sigma's request. `glassPrimitivesFor(() => sigma)` wraps
the node pictures' layer only, which stays one object so its texture atlas is shared as before. Sigma 3's program
subclass (`withChunkedTextureRefresh`), unused since WS4b, is removed.

**Red first.** The probe at the real call site (`probes/ws4bspeed-texture.spec.ts`: the budget's harness, its long-frame
record kept until well after settling, every `texImage2D` timed): on the tree before, a long frame of 5,909 ms holding a
5,908 ms `TimerHandler:setTimeout @sigma_node-image.js` script, the frame that holds the texture's upload
(`q5-texture-red-1.log`); after, the node-image script 49 ms, the spread's frames 113 and 80 ms (`q5-texture-green-1.log`).
**On review** the probe was red only by the script's file name; it now also fails on any long frame of 500 ms or more
holding the upload or starting in the second after it (the red log's frame at 31,702 ms holds the upload at 31,743 ms;
the green log's frame holding its upload is 113 ms). Its run at the final commit: `f-texture.log`. Unit cases: 3 of 11
red on the stub (`q5-unit-red.log`), 11 of 11 green.

**Not established:** whether the first frame's slow mode (WS4b-perf's question 6) is gone. That is Q6's to say; a single
probe pair under very different load (red at load 12, green at 22) shows nothing about it.

## Q2: the reducers declared as reading item state; a refresh when the camera stops

**What changed** (`ca004c677` red, `939ece6a2` green, review fix `49664e3e5`; `apps/workspace/src/canvas/reducerDependency.ts`,
`packages/glass-shared/src/canvas/cameraMoves.ts`, `GlassCanvas.tsx`).

- `declareReducersItemState(sigma)` sets Sigma 4.0.6's private `internals.nodeStyleAnalysis.dependency` and
  `edgeStyleAnalysis.dependency` from `"graph-state"` to `"item-state"`, right after construction; only where both hold
  `"graph-state"` (a Sigma whose fields have moved is left as it is, and the function says so). Sigma writes them only
  in its constructor (`sigma.esm.js` 4321–4325), so nothing resets them. Item-state refreshes (Sigma's own hover depth)
  still run item by item.
- `refreshNodesWhenCameraStops(sigma)` refreshes every node and link, without re-indexing, once the camera has had no
  update for 150 ms with no animation running and Sigma's graph state idle (no pan, zoom gesture or drag); if Sigma
  refuses (an item not yet indexed), its own full refresh. That is Sigma's own graph-state pass, once a move at its end,
  where Sigma ran it at each move's start and end. It keeps a label's side right (it reads where its node is drawn),
  and picks up what the reducers read with no event of its own (below).
- What the reducers read, and what refreshes each now (from both reducers in `GlassCanvas.tsx`, checked on review): the
  canvas's selection, hover, dims, hidden links and types, folds and paths (the canvas's own effects, full refreshes,
  unchanged); the zoom band (`redrawOnBandChange`); a label's side from the camera (the stop refresh) and from the
  canvas's width (the resize observer); the theme, label choices, `linksOnly` (their own refreshes); the view's size
  (a node's size and a link's width through `crowdingScale`), a link type's declared look, a source node's caption, the
  ontology's identifiers and a font finishing loading (no event of their own: Sigma's passes picked them up at the next
  move; the stop refresh does now); a node's degree (whether a large view labels it at the structure band): every link
  change arrives in a working-set delta, and those refresh the whole canvas on their own paths (`r-removewho.log`: four
  full refreshes for one removed leaf).
- The canvas handle gains `reducerCalls`, `reducerDependencies` and `labelSideOf` for the browser tests (two counter
  increments in the reducers; recorded, not removed).

**Red first.** The probe at the call site (`probes/ws4bspeed-sweep.spec.ts`, WS4b-perf's E1 counter as a measurement-only
edit): the budget's own sweep, the band read at every frame. Before: link reducer 750,000 calls in the sweep with one
band change, against the probe's ceiling of 500,000 (`q2-sweep-red-1.log`, at `c47c95159`); after: 250,000, the band
change's one pass (`q2-sweep-green-1.log`). Committed: `keyboard/canvas-reducer-passes.spec.ts`, against the live renderer:

1. the renderer holds `"item-state"` in Sigma's own fields: **the test that fails if Sigma's private field changes**
   (a plant renaming the field it reads, `field-moved`, red on this case and the next);
2. a pan re-runs each reducer twice (Sigma's own refresh on letting go, its `hideEdgesOnMove` restore, and the stop
   refresh), not three times (`isPanning`'s start and end besides): red on the stubs, 12 link and 18 node calls on the
   4-link, 6-node view against 8 and 12 (`q2-keyboard-red-final.log`);
3. a pan let go while moving glides on (Sigma's inertia) after Sigma's own refresh on letting go: the label of a node the
   glide carries to the right-hand edge goes on the left. **Red on the tree before this round too**: with Sigma's passes
   the side stayed where the node was let go (a glide changes no zoom, so no graph-state change follows it). A defect of
   WS4b's port that the stop refresh fixes.

Plants (`plants-q2.log`, `plants-review.log`; each restored by md5): no declaration; the field moved; no stop refresh
(cases 2 and 3 red); no idle check; the detach keeping its timer; the stop refresh nodes only (case 2 and its unit case
red). The diagnostic probe that found Sigma's refresh on letting go a drag: `q2-panwho-2.log`.

**On review** (the first build): the stop refresh was nodes only, leaving the link reducer's inputs above stale where
they were not before; and an endpoint refresh (`refreshEndpoints`, standing in for Sigma's `markNodesDirty`) ran two
reducer calls a link in the delta's own task, was tested only on a fake, and could not be shown to matter at its call
site (with its wiring removed the hub's label still followed its degree: every delta already refreshes everything).
Both fixed: the stop refresh covers links, and `refreshEndpoints` is gone, its outcome held by
`canvas-link-picking.spec.ts`'s last case.

**Known and not changed:** the stop refresh can follow `redrawWhenCameraStops`' full refresh after a programmatic move
(a fit, a centring) by 150 ms, a second pass; a pan whose `mouseup` never arrives leaves Sigma's `isPanning` set, and
the stop refresh waits (re-arming each 150 ms, cheap) until the next pan ends. The declaration cannot tell the reducers'
forcing from the theme's function-valued label colours, which Sigma also classes as graph state; a later style that does
read Sigma's graph state would be declared item state silently (said in `reducerDependency.ts`).

**The upstream report** (`UPSTREAM_SIGMA_REPORT.md`, for the owner to send): "v4: a reducer forces `"graph-state"`
dependency; let the caller declare it", with the call counts, the timings marked as single runs under stated
conditions, and the topology detail (`markNodesDirty`) as a separate dependency worth declaring apart.

## Q4: link picking only where links are drawn by themselves

**What changed** (`c29a25df5` red, `1bd00ef39` green, review fix `49664e3e5`; `apps/workspace/src/canvas/linkPicking.ts`,
`GlassCanvas.tsx`, `keyboard/harness.tsx`). `picksLinks(band, links, drawnAlone)` is ADR-119's rule turned round, plus
one case: on unless a view of more than 10,000 links is at the overview or structure band, where its links are drawn as
links between communities; and on there too while a link is drawn by itself (the chosen link, a found path's).
`syncLinkPicking` sets Sigma's `enableEdgeEvents` (public `setSetting`) when it changes, at a band change (Sigma's setting
change redraws, so the band's own refresh is not run twice), when the view's size crosses ADR-119's, when a link is
chosen or let go, and when a found path changes. The first frame's setting is the rule's, so a large view opening zoomed
out draws its links into no picking buffer. `GLASS_SIGMA_SETTINGS.enableEdgeEvents` stays `true` (the value where links
are drawn one by one; the settings spec reads it back on the small harness).

**My reading of the ruling, for the owner to confirm:** "switched on only from the neighbourhood band in (links are
hidden zoomed out, ADR-119)". ADR-119 hides links zoomed out only on a view of more than 10,000 links; a smaller view
draws them at every band. I applied the band rule where ADR-119 applies and left a small view as it was, since there its
links are drawn zoomed out and switching picking off would stop a pointer finding them. If the owner meant the band rule
for every view, it is `picksLinks`' one line.

**Keyboard link selection unchanged:** choosing a link by keyboard never used picking; a link so chosen zoomed out is
drawn (the probe and the committed case both check), and picking is on while it is.

**Red first.** The probe on the budget fixture (`probes/ws4bspeed-picking.spec.ts`, Sigma read through a
measurement-only edit): picking on at load on the stub (`q4-picking-red-1.log`); after, off at load and once grouped and
fitted, on at 0.3, off again at 1, a link chosen as the keyboard chooses one drawn zoomed out (`q4-picking-green-2.log`;
its first run zoomed before the fit that follows grouping, which undoes a zoom: `q4-pickwho-1.log`). Unit cases 3 of 6 red
on the stub. **On review**, two defects: (a) with picking off, a click on a link drawn by itself zoomed out reached the
canvas as a stage click, whose 24-by-24 node reach is tested before links, so a click by the link's end chose the end's
node, and a double-click folded a community; (b) no committed test failed if the wiring was removed. Fixed:
picking stays on while a link is drawn by itself, and `keyboard/canvas-link-picking.spec.ts` gains a large view
(`?fixture=large`: 2,100 people in a ring, each linked to the next five, and a hub with eleven leaves; 10,511 links):
picking by band; picking on while a chosen link is drawn and off when let go (red on the first build,
`r-keyboard-picking-red.log`); a hub's degree label after a removal, the camera still. Plants at the call site
(`plants-review.log`): the first frame's setting left as the constant's; never synced; a link drawn by itself not
counted; each red.

**Not tested by a committed case:** a click itself on a chosen link zoomed out on the large view. The fixture's ring puts
a node under every point of its links at that zoom, so a click lands on a node whether picking is on or off: shown by a
probe on the branch and on a control with picking on everywhere, the same events both ways (`r-linkclick.log`,
`r-linkclick-control.log`). The case holds the property that makes the pointer's behaviour Sigma's own as before (picking
on while such a link is drawn). A found path's links turning picking on has no browser case (it needs the pathfinder's
network); its unit case and the shared code path stand for it.

## Q3: hover and click on the smallest drawn node at pickingDownSizingRatio 2, 4 and 8 (measured; not changed)

`probes/ws4bspeed-smallnode.spec.ts` on the keyboard harness (six nodes, all drawn the same size): the pointer moved onto
points at distances from the node's centre in eight directions, held, then clicked; hover is Sigma's own `enterNode`
(Sigma's picking alone); a click is counted as chosen if the canvas selected the node, and by which path (Sigma's
`clickNode`, or the canvas's own 24-by-24 reach on a click Sigma gave to the stage, DESIGN.md §5a). At the fitted view
(radius 7 px) and at the overview band (`zoomTo(3)`, radius 1.73 px, the smallest any node is drawn here); one run each,
the ratio set by a measurement-only edit. Of eight directions:

| Distance from centre | ratio 2: hovered / chosen | ratio 4 | ratio 8 |
| --- | --- | --- | --- |
| **Radius 7 px (fitted view)** | | | |
| 0 to 5.25 px | 8 / 8 | 8 / 8 | 8 / 8, then 7 / 7 at 5.25 |
| 6 px | 6 / 8 | 8 / 8 | 7 / 7 |
| 7 px (the edge) | 4 / 7 | 8 / 8 | 5 / 6 |
| 8 px | 2 / 7 | 6 / 8 | 4 / 6 |
| 9 px | 0 / 7 | 4 / 7 | 3 / 6 |
| 11 px | 0 / 7 | 2 / 7 | 3 / 6 |
| **Radius 1.73 px (overview band)** | | | |
| 0 and 0.43 px | 8 / 8 | 8 / 8 | **0 / 0** |
| 0.73 to 1.3 px | 3–6 / 6–7 | 8 / 8 | 0 / 0 |
| 1.73 px (the edge) | 1 / 4 | 6 / 7 | 0 / 0 |
| 2.73 to 5.73 px | 0 / 4–7 | 0–1 / 5–7 | 0 / 2–6 (reach only) |

(Full rows: `q3-smallnode-zoom{1,3}-pick{2,4,8}.log`.) **Reading it:** a coarser picking buffer does not shrink what the
pointer finds, it blurs it: each picking pixel covers 4 or 8 screen pixels a side, so a node is found further out in
some directions and not in others. At 4, the 7 px node was found to its edge and beyond in every direction, and the
1.73 px dot to its edge in six of eight. **At 8, the 1.73 px dot was never hovered and never picked, not even at its
centre**: smaller than a picking pixel, it is lost to Sigma (a click near it was chosen only by the canvas's reach, from
2.73 px out, and at the centre not at all: at ratio 8 a click there went to another node, the harness's nodes being
close together at that zoom). Neither `hit-targets.spec.ts` nor any other keyboard spec tells the ratios apart:
the whole keyboard suite (its pointer specs and `hit-targets.spec.ts` with it) passed at 2, 4 and 8, 1,522 passed and 5
skipped each time (`q3-keyboard-pick{2,4,8}.log`); `hit-targets.spec.ts` measures the controls' boxes, not the canvas's
picking. WS4b-perf's E5 measured 8 at about 0.6 s a frame off the sweep; 4 was not measured for speed this round.
**The owner's choice; not changed.**

## Q6: the perf suite again

`process/lanes/v062/away/WS4B_SPEED_records/tools/q6_chain.sh`, 08:43 to 09:25 UTC, the product as at `49664e3e5` (the commits after it touch only `process/`):
the perf suite unchanged (`perf/perf.spec.ts`, `perf/community-links.spec.ts`), three runs of this branch interleaved with
three of the tree before this round (WS4b-perf's tip `0a1c38a0d`: the four product files this round changed in the perf
harness's path checked out for the run, HEAD's restored after, `git diff` clean each time: `q6-waits.log`), a warm-up of
each first and discarded. One run at a time. **Alone as far as test runs go, not as far as load goes**: before each run
the chain waited for no other Playwright, Vite, Chrome or vitest process on the machine (165 s before branch run 1, none
before the others); ws4blook's session was alive throughout (one process naming `away-ws4b-look`) and ran **no** test
process during any of the six runs (none at the start or in any 30-second line). The load came from another account's
early-runner jobs (`osprey-early`, pytest), which no wait could clear:

| Run | First frame (ms), gate < 30,000 | Sweep (ms a frame), gate < 3,000 | Frames in the sweep | Longest frame (ms) | Community links | Load during (min–max); `osprey-early` CPU, highest |
| --- | --- | --- | --- | --- | --- | --- |
| before, 1 | 34,648 ✗ | 10,016 ✗ | 2 | 15,476 | ✗ (line 51) | 11.8–15.7; 1,137% |
| **this branch, 1** | **24,229 ✓** | 3,767 ✗ | 6 | 9,540 | ✗ (line 51) | 5.7–12.2; 798% |
| before, 2 | 34,118 ✗ | 8,420 ✗ | 3 | 13,916 | ✗ (line 51) | 4.3–9.0; 453% |
| **this branch, 2** | **19,101 ✓** | 3,456 ✗ | 6 | 9,337 | ✗ (line 51) | 7.7–13.6; 737% |
| before, 3 | 35,340 ✗ | 10,646 ✗ | 2 | 12,782 | ✗ (line 51) | 3.1–13.6; 418% |
| **this branch, 3** | **23,734 ✓** | 3,636 ✗ | 6 | 9,066 | ✗ (line 51) | 5.6–11.4; 452% |
| (warm-ups, discarded) | before 32,944 ✗; branch 25,360 ✓ | before 10,295; branch failed | 2; – | 14,450; 10,682 | ✗; ✗ | load 21.6 and 12.6 at start |

(`q6-base-run{1,2,3}.log`, `q6-run{1,2,3}.log`, `q6-base-warmup.log`, `q6-warmup.log`; each log's head has its commit,
its changed files and the load, and a line every 30 s.)

**Reading it.**

- **The first frame passes in every run of this branch (19.1 to 25.4 s, four of four counting the warm-up) and fails in
  every run of the tree before (32.9 to 35.3 s, four of four).** The before tree's run 2 had the lowest load of the six
  and still took 34.1 s; the branch's run 2 had one of the highest and took 19.1 s, so load does not explain the gap.
  WS4b-perf saw two modes on the same tree before (about 24.5 s and about 36 s); here the tree before was in its slow
  mode four times out of four and this branch in neither: **eight runs say the slow mode did not appear on this branch;
  they do not prove it is gone**, and they cannot say which change removed it. The likely shares, from WS4b-perf's
  traces, not measured here: Q4 (no picking draw of every link at load: about 4.7 s of GPU in its E7) and Q5 (no 3.5 s
  image task, which WS4b-perf's slow-mode traces held). Pulling them apart would need runs with each alone.
- **The sweep is still red**: about 3.5 to 3.8 s a frame on this branch (6 frames), against 8.4 to 10.6 s before (2 or 3
  frames), so roughly three times as fast, and still above the gate's 3,000 ms. The branch's three figures lie within 9%
  of each other under loads from 5.6 to 13.6. WS4b-perf's E9 found the sweep green (2,500 ms, 8 frames) only with
  E2 (the item-state declaration, which is Q2) **and** picking at an eighth (E5), so the remaining lever measured is
  Q3's ratio: the owner's, not changed.
- **Community links is red in every run, both trees**, at the same step as in WS4b-perf (`community-links.spec.ts:51`:
  after `zoomTo(0.3)`, `e1` not drawn within 30 s). WS4b-perf found that slowness, not a fault (drawn at 41.9 s). This
  round does not change it: on this branch the band change at 0.3 also turns picking on (Q4), and Sigma redraws for the
  setting change in place of the band's own refresh, so one pass as before; whether that pass is now slower by its
  picking draw was not measured apart.
- The longest frame after `readyAt` falls from 12.8 to 15.5 s to 9.1 to 9.5 s.

## The suites at the final commit

All at `9c13f3d7f` (the product as at `49664e3e5`), one at a time, through `d246_ns.sh` (`runs/f-*.log`, each with its load):

| Check | Result | Log |
| --- | --- | --- |
| The canvas-look comparison against WS4b | 10 scenes, **IDENTICAL** pixel counts | `f-canvas-compare.log`, `.counts.log` |
| `npm run test` (vitest, and the budget files) | 413 files, 4,006 tests passed; the budget's 3 passed | `f-test.log` |
| `npm run test:keyboard` | **1,525 passed**, 5 skipped (1,522 at Q3, before review's large-view cases) | `f-test-keyboard.log` |
| `npm run test:a11y` | 1,226 passed | `f-test-a11y.log` |
| Q5's texture probe | passed: the upload's frames 100 and 75 ms, the node-image script 42 ms; no long frame of 500 ms or more at the texture's arrival | `f-texture.log` |
| Q2's sweep probe | link reducer 500,000 calls in the sweep (9 frames, one band change, two passes), node 116,000; none after it until still; 1,250,000 from load to settled | `f-sweep.log` |
| Q4's picking probe | off at load and once grouped and fitted; on at 0.3; off at 1; a chosen link drawn zoomed out | `f-picking.log` |

**On the sweep probe's count.** At Q2's green it counted 250,000 link calls in the sweep over 2 frames; here 500,000 over
9 frames (2,220 ms a frame, one probe run, its load in the log): a second full pass inside the sweep, which passed the
probe's ceiling (`250,000 × (band changes + 1)`, here 500,000, `≤`) only at its limit. **Where that second pass comes
from is not established.** The likeliest source, not shown: the stop refresh firing mid-sweep. The sweep sends a wheel
event every 16 ms on `setTimeout`, and a 2-second frame holds those back, so the 150 ms stop timer can come due between
two of them while no zoom animation runs. If so, a long sweep costs a pass each time a frame stalls it, fewer than
Sigma's two a wheel notch but more than none. A probe logging the stop refresh's firings in the sweep would settle it;
not run this round. The tree before spent three passes in 2 frames.

**The texture probe's other long frames** (`f-texture.log`): a 13.6 s `handleMessage comlink.js` task (the
arrangement's worker returning, before the upload) and a 5.9 s `FrameRequestCallback cameraMoves.ts` (the fit's
`redrawWhenCameraStops` full refresh, owner's question 4). Neither is the texture's.

## Questions that are the owner's (not guessed)

1. **Q3's ratio**: the table above. At 8 a dot drawn smaller than about 2 px is lost to the pointer (never hovered or
   picked); at 4 the smallest drawn here was found to its edge in six of eight directions and the fitted node in all. No
   committed test distinguishes the ratios; if one is chosen, a case measuring the smallest drawn node (the probe's
   shape) would hold it.
2. **Q4's reading** (above): the band rule only where ADR-119 hides links (views of more than 10,000), or for every view.
3. **Q5's probe as a gate?** The texture probe is the only check that fails if the spread is lost at the real call site;
   it is in `WS4B_SPEED_records/probes/`, not in `perf/` (the brief: no change to any gate). Whether it joins the perf
   suite is a gate's change and so the owner's.
4. **The first frame's other refreshes** (found, not acted on): from load to settled the canvas runs the link reducer
   1,250,000 times on the budget fixture, five full passes, before and after this round (`q2-sweep-*.log`), from its own
   refreshes (the constructor's, the arrangement's `finish()` twice, the fit's `redrawWhenCameraStops`, the refold). At
   about 3.6 s of script each under SwiftShader (WS4b-perf), they are much of the first frame. Not in the brief.
5. **Test counters in product code**: `reducerCalls` counts every reducer call in production (two increments); keep, or
   move behind a test-only switch.
6. **The sweep is still red** (Q6: about 3.6 s a frame against 3 s). The one lever measured to close it is Q3's ratio
   (WS4b-perf's E9: green with picking at an eighth), which is question 1. Separately, the second pass inside the final
   sweep probe (above) may be the stop refresh firing when a long frame stalls the gesture; whether the stop refresh
   should also wait for the wheel to be still (say, no wheel event for 150 ms) is a design change I have not made.

## Commits on `away/WS4b-speed` (oldest first)

| Commit | What |
| --- | --- |
| `5796716c0` | Q5 red: the layer wrapper a stub, wired; its cases and the probe red |
| `c47c95159` | Q5: a finished texture refreshes the nodes a share per frame; the upstream report's draft |
| `ca004c677` | Q2 red: the declaration and the stop refresh stubs; the handle's counters; the sweep probe and the spec red |
| `939ece6a2` | Q2: the reducers declared item state; the nodes refreshed when the camera stops |
| `6d53c742d` | Q2's records: the final spec red on the stubs, the sweep, the look |
| `c29a25df5` | Q4 red: the rule a stub, wired; its cases and the probe red |
| `1bd00ef39` | Q4: link picking only where links are drawn one by one |
| `7aefb4416` | Q3's probe and chain, its first runs |
| `994c82d7b` | Q3's measurements; the texture probe red by its long frame; the upstream report's figures by count |
| `49664e3e5` | On review: picking kept while a link is drawn by itself; the stop refresh covers links; `refreshEndpoints` dropped; the large-view cases |
| `9c13f3d7f` | The final chain script |
| `b844e0b71` | This report, draft |
| `d981ab883` | The friction fragment |
| the commit after `d981ab883` | This report, final: Q6 and the suites; the final runs' logs |
