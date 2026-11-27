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

**Both faults are fixed, each shown red first and each red again on plants at its real call site.** (1) The export had
no link lines because `@sigma/export-image` 4.0.0 draws the picture with a renderer of its own, made from the canvas's
primitives, styles and settings but **not its reducers**, and the reducers are where each link's layers, colour and
pattern are chosen; the same omission drew every node as Sigma's default disc, unlabelled. The canvas now gives that
renderer its reducers, and the export holds every link (a new keyboard-suite case, red 0 of 3 links, then green).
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
| hover | **this branch** (`labels-after1b/`) | 1,949 | **0** | **0** | 0 | **yes** |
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
the layer with Sigma's `enterNode`/`leaveNode` on a renderer where no node's label is written.

**The tests that stay** (in the suites, needing no reference): `src/canvas/linkLabelLayer.test.ts` (13 cases: the port's
geometry worked by hand from Sigma 3's code, its ellipsis and its refusals, the choice of links, the hover kept and
dropped, the listeners and canvas taken away, Sigma 4's labels off) and `keyboard/link-labels.spec.ts` (3 cases, read
from the layer's own pixels: the hovered node's two links labelled below their lines, nothing above any line and nothing
by the third link, nothing once the pointer leaves; the selected link alone labelled; the export holding the selected
link's label where the canvas writes it). Plants, each red on the case named (`plant-units-*.log`):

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

The comparison's ten scenes at `d24cf4e6e` (`shots-all1/log.txt`; every picture kept beside it), against WS4b's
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

DRAFT

## The whole suite

DRAFT

## Not done

DRAFT

## Commits on `away/WS4b-look` (oldest first)

DRAFT
