# WS4b-look away round: report (27 November 2026, the server's build account, D246)

Branch `away/WS4b-look` in `~/away-ws4b-look`, from `away/WS4b-perf` at `0a1c38a0d` (built, not merged). Nothing
pushed, merged or rebased; `main` not touched; no protected file edited (`OspreyFlow_Core/Makefile`, `ci.yml`,
`spec/06_DECISIONS.md`, `spec/ADR_RESERVATIONS.md`); `osprey.yaml` and `data/` not staged. **No reference remade**:
`apps/workspace/keyboard/canvas-compare/` is unchanged on this branch, and so are `TOLERANCE.json`, `REFERENCES.json`
and every gate and threshold. Worked from the owner's ruling D281, WS4b's report (question 1), WS4b-perf's report and
`CLAUDE.md`. Synthetic data only; the client is not named. Nothing done for speed.

Every test ran through `~/osprey-d246/d246_ns.sh` at nice 19, from `OspreyFlow_Core`, `OSPREY_PORTS_SLOT=23`, one
worker, one run at a time. Every figure is this server's (AMD Ryzen 7 3700X, headless Chromium, WebGL by SwiftShader),
the machine WS4a's references were made on. Records: `WS4b_LOOK_records/` beside this report (each run's log is headed
with its commit, its tree, the load and the count of other test processes).

**The page the owner asked for:** `WS4b_LOOK_records/three_scenes.html` (standalone, every picture inlined): for each
of the three scenes, WS4a's Sigma 3 reference beside this branch's picture, and for the two label scenes an enlargement
of the labels (reference, this branch, the differing pixels).

## The outcome in one paragraph

**Both faults are fixed, and every check that holds them is red on a plant at its real call site.** Item 1 was shown
red before its fix; item 2's tests were written after its code, so their red is shown by plants that put back the tree
before it (said plainly in (2)). (1) The export had no link lines because `@sigma/export-image` 4.0.0 draws the picture with a renderer of its own, made from the canvas's
primitives, styles and settings but **not its reducers**, and the reducers are where each link's layers, colour and
pattern are chosen; the same omission drew every node as Sigma's default disc, unlabelled. The canvas now gives that
renderer its reducers, and the export holds every link (a new keyboard-suite case, red 0 of 3 links, then green). The
review found one kind of link still missing: on a large working set zoomed out, the links between communities
(ADR-119), which the canvas draws on a layer of its own; the export now draws that layer too (red first: 1,132 of the
layer's 1,376 pixels missing from the export, then 0).
(2) A link's label is now written by the canvas's own 2D layer over Sigma 4's stage, a line-for-line port of Sigma
3.0.3's edge-label renderer, and Sigma 4's own link labels are off. **Against WS4a's Sigma 3 references, where a link
label is, the hover scene differs in 0 pixels at all and the selected-link scene in 22 by more than 16** (share of the
scene 0.00004, tolerance 0.0001, unchanged), and those 22 are Sigma 4's arrowhead edge, not the label (below). Before
this change the same measure read 924 and 474 pixels. **The whole-scene comparison is still red on these three scenes**
(1,632, 1,678 and 1,995 pixels, against WS4b's 3,088, 2,354 and 2,463), because the rest of each scene is Sigma 4's
own drawing, which the owner accepted elsewhere; the other seven scenes give WS4b's figures exactly.

## (1) The export: the fault, red first, fixed

**The fault.** `captureChartImage` (`src/export/chartExport.ts`) called `@sigma/export-image`'s `toBlob(sigma)`. In
4.0.0 that makes a new renderer, `new Sigma(graph, tmpRoot, { primitives, styles, settings })` from the canvas's own
(`sigma-export-image.esm.js` 254–258), copies the node, link and graph states and the camera, and draws its stage. It
does not pass `nodeReducer` or `edgeReducer`, and Sigma 4 has no public way to read or set them (its types call them
private; it reads them only from the constructor's options, `sigma.esm.js` 4296–4318). Under Sigma 3 the reducers were
settings, so 3.0.0's `new Sigma(graph, root, {...sigma.getSettings()})` carried them. Without them, every link's layers
get no colour or pattern from `displayForEdgeProgram` and draw nothing, and every node is Sigma's default disc with no
label: WS4b's `shots/export-actual.png` shows exactly that, and so did this branch's first run.

**Red first** (`c07f39221`; `export-links-red.log`): `keyboard/export-links.spec.ts`, in the keyboard suite (it needs
no reference: it reads the exported PNG itself). The comparison's chain scene is exported, and along the middle three
fifths of each link's line the share of points with an inked pixel beside them (within 2 px across and 3 along, so a
dotted link's gaps count) must be 1 for every link. Red: 0, 0 and 0 for the plain link, the arrow and the dotted link.

**The fix** (`b46df516f`): `captureChartImage` now takes the canvas's drawing (`CanvasDrawing`: the reducers, and a
`drawOver` for the canvas's own layers) and uses `drawOnCanvas` with `withTempRenderer`, export-image's own hook, called
after the renderer is made and before its stage is taken: the reducers are put on that renderer and it is drawn again
(`refresh()` draws at once). Still export-image's own output (spec/02 §10, "Chart — PNG, `@sigma/export-image`'s own
native output"): the picture is its stage, with the canvas's link labels drawn over it (item 2). `GlassCanvas.tsx` keeps
the reducers as it gives them to Sigma (an assignment inside each option, so their types are unchanged) and passes them
to `captureChartImage`. Green (`export-links-green.log`). Typecheck 0 errors; ESLint clean on every changed file.

**Plants** (`plant.py export`, `plant_export.log`), each at the call site, each red on this case (0 for every link),
each file restored by md5:

| Plant | Where | Red |
| --- | --- | --- |
| the canvas passes no drawing (the call as it was) | `GlassCanvas.tsx`, `exportImage` | 0, 0, 0 |
| the link reducer not given to the export's renderer | `chartExport.ts`, `adoptReducers` | 0, 0, 0 |
| the reducers given, but the renderer not drawn again | `chartExport.ts`, `adoptReducers` | 0, 0, 0 |

**After review: the links between communities** (`7c87b3a5c` red, `5419a8561` fixed). Zoomed out on a working set of
more than 10,000 links, a link a community link stands for is hidden by the edge reducer and the canvas draws the link
between the two communities on its own 2D layer (`communityLinkLayer.ts`, ADR-119); Sigma's stage holds none of it, so
the export had none of it (as under Sigma 3, whose export also took only Sigma's own canvases). A new case,
`export-links.spec.ts`'s third, on the comparison's communities scene: every pixel the community-links layer inks on
the canvas must be inked in the export. Red: 1,132 of 1,376 missing (`export-links-review-red.log`; the 244 others are
where Sigma's stage draws too). The layer now offers `drawFor(context, renderer)` as the link-label layer does, and the
export draws both over the stage in the order the page stacks them (community links, then link labels). Green
(`export-links-review-green.log`).

**After review: the nodes.** The fix gives the export both reducers, but the first case read only the links: a plant
leaving the node reducer out passed it. A second case now reads each node of the export: its label beside it (from 12
px right of its centre) and no ink 8 to 9 px below its centre (outside the canvas's tile, inside Sigma's default disc:
`probe-export-no-node-reducer.png`, the export with that plant). **Its first form passed the plant too** (its label
window started at 8 px, inside the disc: `plant_review.log`, the first `node-reducer-not-adopted`); tightened, it is
red on it (the second).

| Plant (`plant.py review`) | Where | Red case |
| --- | --- | --- |
| the community links not drawn over the export | `GlassCanvas.tsx`, `drawOver` | the export holds the links between communities |
| the node reducer not given to the export's renderer | `chartExport.ts`, `adoptReducers` | the export draws each node as the canvas does |

**What the export now holds**, besides the links: the nodes as the canvas draws them (tiles, not discs) with their
labels, and the link labels the canvas writes at that moment (item 2; `link-labels.spec.ts`'s third case: the selected
link's label in the export, pixel for pixel where the canvas writes it). Where the reducers read the live canvas (its
camera ratio, a node's place, the canvas's width for a label's side), the export's renderer is the same size with the
same camera, so they answer alike. One consequence is new and is question 3: Sigma 4's export copies the node states,
the hover included, so a node under the pointer when the analyst exports is drawn hovered, and its links labelled.

## (2) A link's label beside its line, as Sigma 3 wrote it

**What is built** (`0798b4688`): `src/canvas/linkLabelLayer.ts`, a 2D canvas the canvas adds over Sigma 4's stage
(`createCanvas`, as `communityLinkLayer.ts` does), redrawn after each of Sigma's renders, marked `link-labels`
(`canvasMarks.ts`). It ports Sigma 3.0.3's edge-label renderer:

- **which links:** `edgeLabelsToDisplayFromNodes` (the links touching the node under the pointer, and those both of
  whose nodes have their labels written: Sigma 4's `getNodeDisplayedLabels()`), and `renderEdgeLabels`'s skips (a
  hidden link or node, no label). The node under the pointer is kept from Sigma's `enterNode`/`leaveNode`, as Sigma 3
  kept `hoveredNode`. Two of Sigma 3's routes are not ported because the canvas never took either, in Sigma 3 or 4: a
  forced link label and a highlighted node (searched: neither is set anywhere in the workspace). Said in the file.
- **how:** `drawStraightEdgeLabel`, line for line: beside the middle of the stretch between the nodes' edges, rotated
  with the link and never upside down, `size / 2 + 14` from the line, cut with "…" when longer than the stretch and not
  written under four characters; Sigma 3's defaults for the face (`normal 14px Arial`), which the canvas never changed;
  the theme's primary text, as Sigma 3's `edgeLabelColor` was. Sizes through Sigma 4's `scaleSize` and places through
  `framedGraphToViewport`, as Sigma 3 passed them.
- **the link's size:** Sigma 3 placed the label by the link's size as the reducer gave it; Sigma 4's programs are given
  twice it (`displayForEdgeProgram`, WS4b), and the plain program 1. So the edge reducer also gives `lineSize`, the
  size Sigma 3 was given (the selected link's `max(2 × size, 4)`, a faint one's `min(size, 0.5)`, else its own).
- Sigma 4's own link labels are off (`renderEdgeLabels: false`, `sigmaSettings.ts`), so none is written twice; the
  settings read-back (`sigma-settings.spec.ts`) holds the live renderer to it.

**Shown against WS4a's Sigma 3 references** (`ws4blook-labels.spec.ts`, run by `measure.sh`: a measurement, copied into
`keyboard/` for each run and taken out after, as WS4b-perf's probes were). Each scene is drawn exactly as
`canvas-compare.spec.ts` draws it, then again with the link-label layer hidden. It compares with the reference only
where a link label is, with the comparison's own channel (16) and share (0.0001 of the scene's 540,000 pixels: 54):
where a label is means every pixel the layer changes (this branch's labels), and every pixel of the reference unlike the
hidden-layer picture by more than 16 in the band where Sigma 3 wrote its labels (the middle 70% of each link, 6 to 30 px
off its line on either side: Sigma 3's labels), widened by a pixel. So a label in the wrong place, face, size or colour
differs on the first, and one missing or cut short on the second. Everything else (lines, nodes, their labels, the hover
box) is Sigma 4's own drawing and is not counted.

| Scene | Tree | Label area (px) | Differing by more than 16 | Differing at all | Share of the scene | Within 0.0001 |
| --- | --- | --- | --- | --- | --- | --- |
| hover | before (`b46df516f`'s labels: Sigma 4's own, no layer; the plant `sigma-4-labels-no-layer`) | 1,880 | 924 | 1,029 | 0.00171 | no |
| hover | **this branch** (`labels-final/`, at `ca793fda4`; the same as `labels-after1b/`) | 1,949 | **0** | **0** | 0 | **yes** |
| selected-link | before (the same plant) | 1,036 | 474 | 531 | 0.00088 | no |
| selected-link | **this branch** | 1,059 | **22** | 27 | 0.00004 | **yes** |

**The 22 are not the label.** Their places are logged (`labels-after1b/selected-link-labels.json`, `where`): x 514 to
532, y 257 to 285, the base of the selected link's brass arrowhead, which is wider than 6 px and reaches into the band
at 85% of the way; it is Sigma 4's arrowhead edge against Sigma 3's. The band was not narrowed after seeing this: a
measure that counts more is the safer one, and it is within the tolerance as it stands. The enlargement on the page shows
the labels with no red at all. The hover scene's labels match the reference in every pixel.

**Plants** (`plant.py labels`, `plant_labels.log`), each through the same measurement, each file restored by md5:

| Plant | Where | hover (px > 16) | selected-link (px > 16) |
| --- | --- | --- | --- |
| Sigma 4's labels and no layer (the tree before) | `sigmaSettings.ts`, `GlassCanvas.tsx` | 924 ✗ | 474 ✗ |
| no layer | `GlassCanvas.tsx` | 911 ✗ | 469 ✗ |
| written on the line (`size / 3` below its centre) | `linkLabelLayer.ts` | 1,957 ✗ | 998 ✗ |
| `lineSize` not given by the reducer | `GlassCanvas.tsx` | 998 ✗ | 667 ✗ |
| 12 px, not Sigma 3's 14 | `linkLabelLayer.ts` | 1,249 ✗ | 620 ✗ |
| the theme's secondary text, not its primary | `GlassCanvas.tsx` | 714 ✗ | 360 ✗ |
| **Sigma 4's own labels on as well as the layer** | `sigmaSettings.ts` | 13 ✓ | 27 ✓ |
| **the node under the pointer not kept** | `linkLabelLayer.ts` | 0 ✓ | 22 ✓ |

**Two plants the measurement cannot see, and what does.** Sigma 4's own label is written on the line, where the
measurement does not look (the lines there are Sigma 4's own, unlike Sigma 3's in every scene); and in these small
scenes every node's label is written, so a link touching the node under the pointer is labelled by the other rule too.
Each is caught elsewhere, red on its plant (`plant.py units`, `plant_units.log`): a unit case holds
`renderEdgeLabels` false (and `sigma-settings.spec.ts` holds the live renderer to the constant), and a unit case drives
the layer with Sigma's `enterNode`/`leaveNode` on a renderer where no node's label is written. (In the browser the hover
rule is reached only on a view large enough that some node's label is not written; the keyboard cases cannot reach it,
since the edge reducer gives a caption only to links touching the hovered node anyway: the unit case is its guard.)

**After review: what only the measurement saw.** Two plants were red only through the measurement, which no suite runs:
the theme's secondary text, and `lineSize` not given. Both now have keyboard cases (in `link-labels.spec.ts`): the
glyphs' inside is the dark theme's `textPrimary` exactly; and the selected link's label sits further from its line than
the same link's label when hovered, by half the difference in size (measured 10.786 px hovered and 12.254 px selected:
1.47 px, against Sigma 3's 1.5 for a link of size 1; the case asks for more than 0.9). And the zoom: every browser case
runs at 100%, where `scaleSize` returns its input, so a unit case now drives the layer with a renderer whose scale
doubles every size (Sigma's own at the closest zoom is 1/√ratio), with nodes of two sizes; each of the two `scaleSize`
calls left out is red on it.

| Plant (`plant.py review`) | Where | Red case |
| --- | --- | --- |
| the theme's secondary text | `GlassCanvas.tsx` | a link's label is written in the theme's primary text |
| `lineSize` not given | `GlassCanvas.tsx` | the selected link's label sits further from its thicker line |
| the link's size not scaled | `linkLabelLayer.ts` | takes every size through the renderer's scale |
| the nodes' sizes not scaled | `linkLabelLayer.ts` | the same |

**Red first, honestly.** Item 2's code (`0798b4688`) was committed before its tests (`e4afe7f76`); the measurement's
first run was at the code, and `link-labels.spec.ts`'s first run was green (`link-labels-first.log`). The red is shown
by plants that put back the tree before item 2 (Sigma 4's own labels on, no layer), at the real call sites
(`plant.py review`, `before-item-2-*`): `link-labels.spec.ts` red in all five of its cases, the unit file red on
"Sigma 4 writes no link label of its own", and the measurement's 924 and 474 pixels above. The "before" rows of the
table are that plant, not a run at `b46df516f` (whose labels it reproduces: the same two lines).

**The tests that stay** (in the suites, needing no reference): `src/canvas/linkLabelLayer.test.ts` (14 cases: the port's
geometry worked by hand from Sigma 3's code, its ellipsis and its refusals, the choice of links, the hover kept and
dropped, the listeners and canvas taken away, Sigma 4's labels off, and after review every size through the renderer's
scale) and `keyboard/link-labels.spec.ts` (5 cases, read from the layer's own pixels: the hovered node's two links
labelled below their lines, nothing above any line and nothing by the third link, nothing once the pointer leaves; the
selected link alone labelled; the export holding the selected link's label where the canvas writes it; and after review
the label's colour and the selected link's offset). Plants before review, each red on the case named
(`plant-units-*.log`; the keyboard file then had its first three cases):

| Plant | Red case |
| --- | --- |
| the node under the pointer not kept | keeps the node under the pointer from Sigma's events |
| Sigma 4's own labels on | Sigma 4 writes no link label of its own |
| `Math.atan2` for Sigma 3's angle on a right-to-left link | never writes a label upside down |
| no ellipsis | cuts a label longer than the stretch; writes nothing when under four characters would be left |
| a listener left on when the canvas is taken down | takes its listeners and its canvas away |
| written above the line | all three of `link-labels.spec.ts` |
| the labels not given to the export (`drawOver` left out) | the exported picture holds the selected link's label |
| the layer not redrawn after a render | all three of `link-labels.spec.ts` |

## (3) Every other scene: unchanged

The comparison's ten scenes at `ca793fda4`, the final code (`shots-final/log.txt`, every picture kept beside it; the
same counts as the first run after item 2, `shots-all1/`, at `d24cf4e6e`), against WS4b's
figures (`WS4b_records/compare-final.log`, the same as WS4b-perf's at its fix):

| Scene | WS4b (px > 16) | This branch | |
| --- | --- | --- | --- |
| links | 11,997 | 11,997 | the same |
| links-zoomed-out | 4,276 | 4,276 | the same |
| nodes | 3,946 | 3,946 | the same |
| labels | 3,328 | 3,328 | the same |
| hover | 3,088 | 1,632 | item 2 |
| selected-node | 1,765 | 1,765 | the same |
| selected-link | 2,354 | 1,678 | item 2 |
| export | 2,463 | 1,995 | item 1 (and item 2's layer, which writes no label there) |
| communities | 7,158 | 7,158 | the same |
| map | 5,874 | 5,874 | the same |

Every scene is still red against its Sigma 3 reference, as it was for WS4b: no reference was remade, so the comparison
judges Sigma 4's own drawing against Sigma 3's everywhere outside the link labels. That is the owner's to rule on after
the review (question 1).

## Questions that are the owner's (not guessed)

1. **How item 2 is judged.** The brief asks that the labels "match within the comparison's own tolerance, unchanged".
   The comparison itself cannot say that: it compares whole scenes, and these two are red (1,632 and 1,678 pixels) for
   Sigma 4's lines, nodes and node labels, which the owner accepted elsewhere. What says it is this round's own measure,
   the comparison's channel and share applied where a label is (section 2); it is a substitution, and the owner's to
   accept, and it cannot see two faults (Sigma 4's labels on the line as well, and the hover rule in a small scene),
   which the suites' cases catch instead. Proposal: (a) accept the measure for this round, and once the owner has
   reviewed the three scenes, decide the references (WS4b's question 1): if the hover and selected-link references are
   remade on this branch, the whole-scene comparison guards the labels from then on and the measure retires; (b) make
   the measure a case of the comparison (`canvas-compare.spec.ts`), a change to a gate and so the owner's, not made here.
2. **Where the link labels sit.** Sigma 3 drew them over the links and under the nodes and node labels; Sigma 4 has one
   stage, so the layer is over everything (as the community links' already were), and a link label crossing a node is
   drawn over it. In the three scenes nothing crosses. Proposal: (a) accept over; (b) a slice to draw them under the
   stage, which puts them under the links too (a label crossed by another link). Not proposed: a Sigma 4 custom layer
   program between nodes and labels (WS4b's question 4's (a)), larger, and the same question for the community links.
3. **The export now carries the hover.** Sigma 4's export copies every node's state, so a node under the pointer when
   the analyst exports is drawn hovered (Sigma 4's hover box), and its links labelled (this round's layer follows the
   same node). Sigma 3's export copied no state: no hover. Proposal: (a) export as the canvas shows (as built); (b) clear
   the hover for the export (`withTempRenderer`, a line), a slice of its own with a case.
4. **An upstream report.** `@sigma/export-image` 4.0.0 drops the reducers (its renderer is made from primitives, styles
   and settings only), and Sigma 4 keeps reducers in fields its types call private, so the fix sets them there
   (`chartExport.ts`, `adoptReducers`; a Sigma upgrade that renames them is caught by `export-links.spec.ts`).
   Proposal: (a) the owner sends it (export-image should pass the source's reducers, or Sigma expose them); (b) not.
5. **A difference seen, outside the ruling.** In the hover scene's Sigma 3 reference the hovered node has a light ring
   inside its tile that Sigma 4 does not draw (the page's enlargement shows it, red in the difference strip). It is not
   a link label, so it is "Sigma 4's own drawing" under item 3, and was not touched; the owner may want to look at it in
   the review.
6. **Glass-trees is red on this branch, from WS4b.** Nine cases fail on one import, `keyboard/map-tiles.spec.ts`'s
   `../../../packages/glass-shared/src/color/tokens` (the package's folder, not its name), added by WS4b's `8ab8537ee`
   and unchanged here. Proposal: (a) import it by the package's name, with the merge of WS4b (one line); (b) a slice of
   its own. Not changed here: not this round's.

## After review

One adversarial read-only review (`lane-reviewer`, given the code and the records, not my conclusions), during the
first suite. What it found and what was done:

| Finding | Done |
| --- | --- |
| the suite unfinished; glass-trees red | finished twice (below); glass-trees' nine are WS4b's import (question 6) |
| the export still left out the community links | fixed, red first (section 1) |
| no test away from 100% zoom (`scaleSize`) | a unit case, red on either call left out (section 2) |
| colour and `lineSize` held only by the measurement | two keyboard cases, each red on its plant (section 2) |
| the export's node reducer unguarded | a case, which first passed the plant and was tightened until red (section 1) |
| the labels judged on a measure of the lane's own | question 1 |
| "red first" untrue for item 2 | said plainly, with the plants that show it red (section 2) |
| the budget not run on the branch | two perf runs, for the record (below) |
| the report unfinished; no friction fragment | finished; `process/friction/2026-11-27-ws4b-look-export-and-link-labels.md` |
| Sigma 3's code copied without its notice | `NOTICE` names the port, with the MIT notice (`13e9b7141`), as it once named the map layer's |
| the export right only for its own size and camera; the skipped dependency marking | said in `adoptReducers`' comment |
| `lineSize ?? 1` against Sigma 3's 0.5 | 0.5 |
| the browser cases do not reach the hover rule | said (section 2); the unit case is its guard |
| the measurement run before it was committed, and changed between runs | the final run (`labels-final/`) is at a commit holding it, and gives the same figures |

No reference, gate, tolerance or threshold was touched (`git diff --name-only 0a1c38a0d HEAD` names none of the
protected files and nothing under `canvas-compare/`).

## The whole suite

Twice: after item 2 (`suite/`, the code at `3ad5cb929`, before review) and after review on the final code (`suite2/`;
its first three steps' logs name `b121e61fc`, whose code is the final code: every commit since touches the records
and the report only). One step after another, nothing else of mine running, no source edited during either.

| Step | `suite/` (before review) | `suite2/` (final) |
| --- | --- | --- |
| `npm run typecheck` | 0 errors | 0 errors |
| `npm run lint` (the whole repository) | clean | clean |
| `npm run test` (vitest, and the 3 budget files) | 411 files, 3,998 tests passed; 3 passed | 3,999 passed; 3 passed |
| glass-trees (`pytest OspreyFlow_Build/tests/glass_trees`) | **9 failed**, 1,407 passed, 24 skipped: all nine one import from WS4b (question 6) | not run again (no file it reads changed) |
| canvas-look comparison | 10 red, as for WS4b (section 3) | 10 red, the same counts (`shots-final/`) |
| `test:keyboard` | **1,522 passed, 5 skipped, 0 failed** (WS4b's 1,518 and this round's 4) | **1,526 passed, 5 skipped, 0 failed** (and the review's 4) |
| `test:a11y` | **1,226 passed** | **1,226 passed** |
| the label measurement | hover 0, selected-link 22 (`labels-after1b/`) | the same (`labels-final/`) |

**The perf suite, for the record only** (nothing in this round is for speed; the owner rules on it separately). Two
runs on the final code, alone (`suite2/test-perf-*.log`), beside WS4b-perf's three on its branch (Sigma 4 after its
fix, the same machine):

| Run | First frame (ms), gate < 30,000 | Sweep (ms a frame), gate < 3,000 | Frames | `readyAt` (ms) | Community links |
| --- | --- | --- | --- | --- | --- |
| this branch, 1 | 35,484 ✗ | 8,339 ✗ | 3 | 5,974 | ✗ (`community-links.spec.ts:51`) |
| this branch, 2 | 32,252 ✗ | 10,145 ✗ | 2 | 6,418 | ✗ (the same) |
| WS4b-perf, Sigma 4 after its fix, 1 to 3 | 24,901 ✓; 35,493 ✗; 35,871 ✗ | 22,762; 10,918; 10,699 ✗ | 2 each | 5,879 to 5,977 | ✗ each |

Within WS4b-perf's spread: the sweep is no slower (the layer walks every link at each render, as Sigma 3's renderer
did and as Sigma 4's own link-label pass did, which is now off), and the first frame landed in its slow mode once and
between the modes once (WS4b-perf's two modes, about 24.5 and 36 s; 32.3 s, one run). Two runs, under some load (each
log's head), and run 2's head counts one changed file outside the records: this report, which no test reads. The budget
is red on Sigma 4 as before; nothing here is a claim about it either way.

## Not done

- **No reference remade**, as the brief says: every scene is still red in the comparison, and will be until the owner
  rules on the references after the review (question 1).
- **The label measurement is not in any suite.** It belongs to the machine the references were made on, as the
  comparison does; the suites' own cases hold what it found (section 2). Question 1 (b) would make it a case.
- **The hover rule in a browser.** Reached only on a view large enough that some node's label is not written; held by
  a unit case, not a browser one.
- **Sigma 3's forced link label and highlighted node** are not ported, since the canvas never used either (section 2).
- **Device scales other than 1.** Every browser case and the measurement run at a device scale of 1; the layer and the
  export follow `devicePixelRatio` as the community links' layer did, untested at 2.
- **Glass-trees' nine failures** (question 6) and **WS4b's other open questions** (the budget, WebGL 2, the marker's
  size, the colour check's blind spot) are untouched.

## Commits on `away/WS4b-look` (oldest first)

| Commit | What |
| --- | --- |
| `c07f39221` | test(workspace): the export holds every link the canvas draws; red on Sigma 4 |
| `b46df516f` | fix(workspace): the export draws with the canvas's reducers, so its links are drawn |
| `54d68323c` | docs(process): WS4b-look's export plants, each red |
| `0798b4688` | feat(workspace): a link's label written beside its line as Sigma 3 wrote it, on a layer of the canvas's own |
| `e4afe7f76` | test(workspace): link labels beside their lines, on the layer and in the export; the port's unit cases; the label plants and measurement |
| `d24cf4e6e` | docs(process): WS4b-look's unit and keyboard plants, each red on its own case |
| `3ad5cb929` | docs(process): WS4b-look's comparison of every scene, the side-by-side page (first), the suite script |
| `e6410d4e5` | docs(process): WS4b-look's report, draft: items 1 and 2, the measurement, the plants, the other scenes |
| `13e9b7141` | docs(core): NOTICE names the local port of sigma 3.0.3's edge-label renderer, under the MIT licence |
| `7c87b3a5c` | test(workspace): the export holds the community links the canvas draws (red: 1,132 of 1,376 pixels missing) and each node's label |
| `5419a8561` | fix(workspace): the export holds the links between communities the canvas draws; link labels' colour, offset and zoom held by tests |
| `d1051d2ae` | test(workspace): the export's nodes are tiles with labels, red with the node reducer left out; the review's plants |
| `b121e61fc` | docs(process): WS4b-look's second suite script |
| `ca793fda4` | docs(process): WS4b-look's report after review: the community links, the nodes, red first stated plainly, the owner's questions; a friction fragment |
| this commit | This report, finished: the final suite, the perf runs, the page from the final pictures |
