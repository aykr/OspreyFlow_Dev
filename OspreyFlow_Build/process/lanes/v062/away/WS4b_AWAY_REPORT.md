# WS4b away round: report (26 November 2026, the server's build account, D246)

Branch `away/WS4b` in `~/away-ws4b`, from `away/WS4a` at `1b78c0adc` (built, not merged). Nothing pushed, merged or
rebased; `main` not touched; no protected file edited (`OspreyFlow_Core/Makefile`, `ci.yml`, `spec/06_DECISIONS.md`,
`spec/ADR_RESERVATIONS.md`); `osprey.yaml` and `data/` not staged. Worked from the draft
(`drafts/2026-11-26:…/WS4b.md`), the owner's rulings (D268, D272, D274: every proposal (a); one merge in rounds;
question 2 stops on a missing 4.x; the budget's "ready" stays "mounted"; WS4a's three gates judge), ADR-152 decision 9,
ADR-002 Amendment 1, WS4a's report and `CLAUDE.md`. Synthetic data only; the client is not named.

Every test ran through `REPO=~/away-ws4b ~/osprey-d246/d246_ns.sh` at nice 19, from `OspreyFlow_Core`, with
`OSPREY_PORTS_SLOT=22`. **Every figure was taken on this server** (AMD Ryzen 7 3700X, 16 CPUs, headless Chromium, WebGL by
SwiftShader), not on CI or the owner's Mac, with other agent sessions running (the load is in each log). **CI's own
comparison references are not in: the comparison here is against WS4a's references (made on this server, Sigma
3.0.3).**

## The outcome in one paragraph: stopped twice, at the look and at the budget, by the draft's own rules

The workspace runs on Sigma 4.0.6 (round 1, and most of round 2): it builds, typechecks and draws every scene; its
unit, keyboard and a11y suites pass; its perf suite does not (question 8). **WS4a's canvas-look comparison is red on every scene, 0.33% to 2.2% of pixels against a
tolerance of 0.01%, and it cannot be made green by porting**, because what differs is Sigma 4's own drawing: its labels
come from a glyph atlas drawn in WebGL (Sigma 3 drew them with the browser's `fillText`), its node tiles are signed
distance fields with their own antialiasing, its dashes are antialiased at their ends, and the selection ring follows
the tile's square. The draft says for its question 3, "if Sigma 4's built-in look differs beyond it, the builder stops
(the comparison has no accepted-differences list)", and "Out of scope: any change to what the canvas does or looks
like". So the look work stopped there, **no reference was remade**, and the look is question 1 below, the owner's.
**The budget gate also misses, here, by a wide margin**: first frame 36.8 s and the sweep 15.5 s a frame (gate 3 s),
where WS4a measured about 12 s and 2 s on Sigma 3 on this machine. Draft question 6 says to stop on a miss and bring
the figures; three bounded experiments found one cost of the port's own (a third of it) and did not locate the rest
(question 8).
The rest of the slice went on, because every answer to question 1 needs it: the settings read-back (question 5), I20
with the window empty, the map on `@sigma/layer-maplibre` 4.0.1, and the functional defects the port brought, each
found by a test and shown red before green.

## What to read first (for the owner)

1. **The look (question 1).** `WS4b_records/shots/` holds every scene as Sigma 4 draws it, beside WS4a's references in
   `apps/workspace/keyboard/canvas-compare/`, and three enlargements (`crop-labels-ash.png`, `crop-links-*.png`,
   `crop-selected-r2b.png`: reference above, Sigma 4 in the middle, differing pixels below). The labels are the largest
   and least changeable part: every glyph pixel differs by more than 16.
2. **Sigma 4 changed a default silently, as GG2a found for settings.** `itemSizesReference` went from `"screen"` to
   `"positions"`: every node was drawn about five times larger, and on the map each marker covered the whole map. The
   canvas, the Map view and the Studio preview now set it; the settings read-back (case 4) holds them.
3. **Sigma 4 needs WebGL 2; Sigma 3 ran on WebGL 1** (question 2). The map already needed it (MapLibre 6); the network
   canvas now does too. The spec is silent on the WebGL version the workspace needs.
4. **The colour drift check cannot see an eight-digit hex colour** (`#rrggbbaa`): its pattern takes three or six
   digits, and its lookahead refuses a seventh. The port first wrote `#00000000` and the check passed; it is now
   `"transparent"`, but any `#rrggbbaa` in the Glass passes unseen (question 7).
5. **Two defects in Sigma 4's packages, worked around and recorded:** `@sigma/node-border` 4.0.0 turns its whole layer
   off when its first border's size is 0 (the selected node lost its ring: case 5); Sigma 4.0.6's dashed layer draws a
   length in "pixels" at half that many screen pixels (`DASH_PIXEL_SCALE`). Neither is ours to fix; both are worth an
   upstream report, the owner's to send.

## The table of cases (the draft's; planted faults at the real call site, rule 15)

Records: `WS4b_records/` beside this report (the plant scripts, their logs, the run logs, the pictures).

| # | Case | State | Evidence |
| --- | --- | --- | --- |
| 1 | The version bump alone | **red, recorded** | `727e01716`: `npm run typecheck` 55 errors in 7 files (`case1-typecheck.log`); the comparison's first five scenes never ready, the renderer cannot mount (`case1-compare-bump-only.log`; scenes 6 to 10 of that run overlapped the first source edit, 14:54, and are not the bump alone) |
| 2 | Each canvas-look scene | **red; stopped (question 1)** | after the port's own errors were fixed (below), every scene unlike: see "The comparison's figures". Planting a dashed link drawn solid is moot while every scene is red |
| 3 | Labels and hover | **red; stopped (question 1)** | labels 0.58%, hover 0.53%: glyph rasterisation (`shots/crop-labels-ash.png`). The label setting planted at the top level is case 4's plant |
| 4 | Settings read back (question 5) | **built, red then green** | `keyboard/sigma-settings.spec.ts` compares the live renderer's settings with the constant its call site passes (`src/canvas/sigmaSettings.ts`), so a setting added to the constant is checked unchanged. Red with `hideEdgesOnMove` moved out of `settings` at `GlassCanvas.tsx`'s call (read back `false`); **the typecheck passed that plant (0 errors, cast)**, which is question 5's point (`plant_settings.log`) |
| 5 | Node borders and images | **a defect found and fixed; the look red** | `selection-look.spec.ts` red in the suite: the selected node had no brass ring (0 pixels). Cause: `@sigma/node-border` 4.0.0's "early return … layer disabled" when its first border (the cluster ring, 0 on nearly every node) is 0. Fixed with a constant zero first border and a transparent fill border (`c51272ad8`). The ring now follows the square tile, where Sigma 3's was a circle inside it |
| 6 | Community links zoomed out (ADR-119) | **red in the comparison (1.33%); a placement change; its perf spec red** | the layer draws, but **over the labels**: Sigma 3 put it between its nodes canvas and its labels canvas, and Sigma 4 draws both on one stage (question 4). `perf/community-links.spec.ts` red: after a zoom-in, link `e1` not drawn within 30 s, consistent with the budget's slowness (a refresh of the large set takes that long) and not separated from it |
| 7 | The map layer | **built on 4.0.1; two defects found and fixed; red in the comparison (0.84%)** | `@sigma/layer-maplibre` 4.0.1 in place of the local port (question 4(a) of the draft). (a) Every marker covered the map: the package frames the graph in the world's Mercator box (a camera ratio near 1e-4), so Sigma's size-by-zoom inflated it a hundredfold; a marker is now its size at every zoom (question 3). (b) **Each marker was drawn up to 85 px from its place**: the Map view's ease outward was drawn before the map loaded, and 4.0.1 follows the camera only after. A new case, each marker's brass at MapLibre's projection of its place, red (yard-03 160 from brass) then green; `map-tiles.spec.ts`'s basemap samples, red for the same reason, green (`8ab8537ee`). The rotation-lock plant was not run: the package sets `enableCameraRotation: false` itself and the Map view passes no rotation setting, so the call-site plant the draft names has no call site left |
| 8 | The Studio's graph preview | **ported; red then green** | settings in `src/ingest/map/previewSettings.ts`, read back by the same spec; red with `itemSizesReference` moved out of `settings` (read back `positions`). A plant of `renderLabels` could not be red: its value is Sigma's own default, so a misplaced copy changes nothing and no read-back can see it |
| 9 | The budget gate | **red here; not run on CI** (this round cannot push) | `perf.spec.ts`: first frame 36,845 ms, sweep 15,455 ms a frame, `readyAt` 6,546 ms (the readiness mark unchanged, "mounted", WS4a Q3 (a)); load 0.87 at the start. Question 8 |
| 10 | I20 with the window empty | **green; red on its plant** | `node scripts/same_drawing_versions_check.mjs` and `--release`: pass, the window empty. Red with a nested Sigma 3 under `apps/workspace` (`plant_i20.log`). With GG2a's pages on 4.0.6 beside the ported workspace: green, window empty. **GG2a's window entry left in after the port: red** ("take the entry out"), so the merge must empty it (question 7(a)) |
| 11 | No Sigma 3 left | **green** | the lockfile resolves `sigma` 4.0.6 and each `@sigma/*` at 4.x (`export-image` 4.0.0, `node-border` 4.0.0, `node-image` 4.0.2, `layer-maplibre` 4.0.1, `utils` 4.0.0) |
| 12 | The keyboard walk and a11y | **green** | keyboard 1,518 passed (5 skipped, as on WS4a's branch), a11y 1,226 passed, at `ff41c0b49` |
| 13 | No `.sigma-*` selector in tests | **green** | `test_no_sigma_class_names_in_the_workspace.py` within the glass-trees run (1409 passed before the version-bound test edits below) |

## The comparison's figures (on this server, against WS4a's Sigma 3 references)

Share of each scene's pixels unlike the reference by more than 16 in any channel; the tolerance is 0.0001 (54 pixels).
`compare-final.log`, at `ff41c0b49` with nothing uncommitted, load 9.3; the pictures are `shots/*-actual.png`.

| Scene | Share | Pixels | What differs (the port's own errors fixed first) |
| --- | --- | --- | --- |
| links | 0.0222 | 11,997 | dots and dashes antialiased at their ends and phased differently along the link; line edges; labels |
| links-zoomed-out | 0.0079 | 4,276 | the same, smaller |
| nodes | 0.0073 | 3,946 | tile edges (SDF), labels |
| labels | 0.0062 | 3,328 | glyphs (atlas against `fillText`) |
| hover | 0.0057 | 3,088 | the hover box (Sigma 4's backdrop) and glyphs |
| selected-node | 0.0033 | 1,765 | the ring's square, glyphs |
| selected-link | 0.0044 | 2,354 | link edges, glyphs |
| export | 0.0046 | 2,463 | as the chain scene |
| communities | 0.0133 | 7,158 | the community links over the labels; bubbles' labels |
| map | 0.0084 | 5,874 | labels, marker edges |

**The port's own errors, fixed before these figures** (each found from the pictures or a test, not reasoned): nodes
five times too large (`itemSizesReference`); solid links not drawn (Sigma 4's dashed layer draws nothing with no gap:
a plain layer under it, its colour transparent for a patterned link); the label 2 px further out (Sigma 4's margin 5,
Sigma 3's 3) and snapped to whole pixels; dashes at half length; a dotted arrow's head drawn dotted
(`solidExtremities: "head"`); links drawn at their size where Sigma 3's programs drew twice it (below).

**A correction I made wrongly and then undid, recorded because the reason matters.** Doubling every link's width
raised the links scene's count (9,316 to 11,997), so I took the doubling out (`c51272ad8`). `link-style.spec.ts` then
went red: a declared thickness of 5 read as thin as a plain link. A logged reading (`link-width-probe.log`) gave 4 px at
the size and 7 at twice it, and Sigma 3's own rectangle program does draw twice the size. The doubling went back
(`ff41c0b49`). **A count of differing pixels is not a measure of width**, and while every scene is red for Sigma 4's
own reasons, the count cannot tell a port's error from Sigma 4's look: the functional specs are the judge of the
port, and the comparison of the look.

## Questions that are the owner's (not guessed)

1. **The look: the comparison cannot pass on Sigma 4's own drawing.** Proposal: (a) **accept Sigma 4's look**: the
   owner reviews `WS4b_records/shots/` against the references, and if content, the references are remade on Sigma 4
   by WS4a's command (`npm run canvas-compare:references -- --reason "Sigma 4's look, accepted by the owner on <day>"`),
   recorded as an amendment to ADR-152 decision 9 (written as a diff, since `spec/06` is not this round's to edit),
   after which the comparison guards Sigma 4's look as it guarded Sigma 3's. The port's own errors are already out
   of the figures, so what is reviewed is Sigma 4. (b) Reproduce Sigma 3's look inside Sigma 4: a 2D labels layer
   drawn by the workspace (a local port of Sigma 3's label renderer and its label grid, as for the map layer), and
   node and link layers in GLSL written to match Sigma 3's rasterisation. Large, and not shown possible within 54
   pixels: the tile edges and dash ends are a renderer's antialiasing. (c) Stay on Sigma 3 in both front ends
   (decision 9's own alternative, "Sigma 3 in both if it does not [meet the budget]", here for the look). **Not
   proposed:** widening the tolerance, which would make the comparison unable to see the faults it was built for.
2. **WebGL 2 for the network canvas.** Sigma 4 needs it; Sigma 3 ran on WebGL 1. The Map view now says so in words
   where it is missing (as for MapLibre). Proposal: (a) the spec states WebGL 2 as the Glass's requirement (`spec/02`
   §1 beside the library table, and ADR-014 Amendment 2's sentence widened from the map to the canvas, as a diff), and
   the network canvas gets the Map view's message where it is missing (not built: it changes what the canvas shows).
   (b) Keep a WebGL 1 path, which means Sigma 3: the same as 1(c).
3. **A map marker's size.** On 4.0.1's world frame, Sigma's size-by-zoom makes a marker a hundred times larger; the
   port makes a marker its size (6) at every zoom. The old port's markers were about 5.4 pixels at the fitted view and
   grew slowly when zoomed in. Proposal: (a) keep a fixed size (built), (b) restore a growth with zoom relative to the
   fitted view.
4. **Where ADR-119's community links are drawn.** Sigma 3: over the nodes and under the labels. Sigma 4 has no layer
   between, so they are now over the labels. Proposal: (a) draw them as a Sigma 4 custom layer program at a depth
   between the nodes and the labels (`addCustomLayerProgram`; WebGL, not the 2D canvas they are now), a slice of its
   own once question 1 is answered; (b) accept over the labels.
5. **A label's side** (left of its node near the right edge, `labelPlacement`) is now decided each time the reducers
   run, not each frame as Sigma 3's drawing function did: during a pan a label near the edge moves sides when the
   view is next refreshed. Proposal: (a) accept, the camera's stop refreshes (`redrawWhenCameraStops`); (b) a style
   function of the camera, at a cost per frame.
6. **The upstream reports** (node-border's first-border gate; the dashed layer's half pixels). Proposal: (a) the
   owner sends them, with the workarounds' lines (`sigmaPrimitives.ts`) cited; (b) not sent.
7. **The colour drift check's blind spot.** Proposal: (a) `tools/colour_drift_check.py`'s `_HEX` takes four and
   eight digits too, with a planted `#rrggbbaa` case shown red first (rule 15), a slice of its own; (b) leave it.
8. **The budget on Sigma 4** (draft question 6: a miss stops the slice and brings the figures). On this server, one run
   each, `perf.spec.ts` alone, nothing else of mine running (`perf-experiments/`):

   | Variant | First frame (ms) | Sweep (ms a frame) |
   | --- | --- | --- |
   | as committed (`ff41c0b49`, in the whole suite) | 36,845 | 15,455 |
   | the label side not measured (`labelSideOf` returns "right") | 25,038 | 10,745 |
   | both reducers return their input (measurement only) | 42,894 | 15,147 |
   | the label side off, every layer plain | 23,919 | 10,331 |
   | the label side off, the theme's styles constant | 25,421 | 9,025 |
   | Sigma 3 on this server (WS4a's report) | about 12,000 | about 2,000 |

   The label side (a `graphToViewport` and a `measureText` per labelled node at every refresh, added by this port to
   keep Sigma 3's left-of-the-edge labels) costs about a third, and is the port's own: it can be cached or decided only
   near the right edge. The rest is not the reducers' own work, the layers' shaders or the style functions. GG2a's
   Sigma 4 page, drawing the same fixture with Sigma's defaults, swept at 1.2 to 2.5 s, so the remainder is in how this
   canvas uses Sigma 4, not located. Proposal: (a) **a profiling slice of its own** (a Chrome performance trace of one
   sweep frame on this canvas and on GG2a's page, side by side), before any ADR for leaving links out of the program
   (WS4c); (b) WS4c now. The figures are this server's (SwiftShader), not CI's and not the Mac's.

## The whole suite (on this branch)

At `ff41c0b49`, one run after another, nothing of mine running and nothing edited during it (the two files the
summary counts as changed are this report's records, which no suite reads). `suite-final/`.

| Step | Result |
| --- | --- |
| `npm run test` (vitest) | 410 files passed; the budget config: `MatrixView.budget.test.tsx` over its 5 s (8.6 s), the timing failure WS4a also saw on the base; it draws no graph |
| `test:keyboard` | **1,518 passed, 5 skipped, 0 failed** |
| `test:a11y` | **1,226 passed, 0 failed** |
| `test:perf` | 1 passed, **3 failed**: the first frame, the sweep (question 8), `community-links.spec.ts` (case 6) |

**Two earlier runs were spoiled by me, and stopped.** Twice I edited the workspace's source while a Playwright suite was
running from it (at 15:34, three minutes into round 1's a11y step; and at 16:08, into round 2's a11y step), which can
reload the pages under test. Each was stopped when I saw it and its a11y and perf results discarded; only round 1's
keyboard step (14.2 minutes, finished before the edit) was used, to find the failures fixed since. The figures above
come from the run at `ff41c0b49`, with no edit during it. Round 1's keyboard failures, each fixed and shown red first
where a test was changed: `selection-look` (case 5), `map-tiles` ×2 (case 7), `canvas-look` ×3 and `link-selection`'s
label colour (the specs read Sigma 3's separate canvases: now the canvas's `linksOnly` and a screen reading, each red
on its plant), `link-style` (link widths); `alerts` ×2 and `refresh-sign-in` passed alone and in the final run;
`account-unread` ×2 failed once in round 2 and passed in the final run.

## Not done

- **The look** (question 1), and with it the draft's acceptance: the comparison within its tolerance on every scene.
- **The budget**: red here (question 8); not run on CI's runner (this round cannot push), nor on the owner's Mac.
- **`spec/02`'s library table** ("Sigma 4 in both"): not edited while question 1 is open, since it would say the port
  is done.
- **`withChunkedTextureRefresh`** (glass-shared) is no longer used by the canvas: it wrapped a Sigma 3 program class,
  and Sigma 4's image layer manages its own textures. The measured reason it existed (a whole-graph refresh in one
  task when a texture finished) is the budget gate's to judge on Sigma 4; the shim and its test are left in place.
- **The overlays, `alertBadges.tsx`, `chartExport.ts` and `map-canvas-harness.tsx`** import Sigma's type only and
  compile unchanged; `@sigma/export-image` 4.0.0's `toBlob` has 3.0.0's signature, and the export scene draws. They
  are covered by the suites, not by a case of their own.
- **The network canvas where WebGL 2 is missing** says nothing yet (question 2).

## Commits on `away/WS4b` (oldest first)

| Commit | What |
| --- | --- |
| `727e01716` | The bump alone, red (case 1) |
| `40793f34c` | Round 1: the canvas, the map and the Studio preview on Sigma 4 (work in progress) |
| `dbadcbdad` | Sizes in screen pixels; link widths, patterns, arrowheads, label gap |
| `3b899b6bf` | The Map view's and the preview's sizes; a marker its size at every zoom |
| `69a63de63` | The settings read back, red with one at the top level (cases 4, 8) |
| `75c5e0665` | I20 on the ported tree and its plants (cases 10, 11) |
| `c7a53f8eb` | I20's and I13's tests for the workspace on Sigma 4 |
| `c51272ad8` | The selection's rings drawn again (and a width change undone later) |
| `8ab8537ee` | Each map marker on its place; the WebGL 2 message |
| `ada5589bd` | A link measured alone on one stage (`canvas-look.spec`) |
| `43922fb7e` | Labels' light ink read from the screen (`link-selection.spec`) |
| `460d17e54` | This report, draft |
| `5c89478f0` | `NOTICE` no longer names the removed local port |
| `ff41c0b49` | Links twice their size, as Sigma 3 drew; `transparent`; an unused import |
| `9c421a020` | This report: the final figures |
| this commit | This report, finished: the suite, the budget, the records |
