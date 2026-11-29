# GG3i · away report: playback on the live graph, and the First seen table on a saved view

Built 29 November 2026 by an away build session on the server's build account, working alone, in `~/away-graph3`, branch
`away/GG3i`, made from `away/GG3h`. Brief: `drafts/graph-rest`, `…/drafts_2026-11-29/graph_rest/GG3i.md`. Nothing pushed, merged
or rebased; main not touched; no container started. **It merges only after WS4b.** The owner's P1 is answered (a): no new parity
line. A saved view's *First seen* table is the table that takes the place of the graph.

## What was built

1. **The clock's arithmetic in `glass-shared`** (I11): `packages/glass-shared/src/playback/clock.ts`. It is the workspace's
   `playback/math.ts` moved whole, plus `PLAYBACK_SPEEDS` and a plain `ClockWindow`. The workspace's `math.ts` and `usePlayback.ts`
   import and re-export it. The workspace's `src/playback`, `src/timeline` and `src/map` tests gave 147 passed.
2. **`modules/graph/livePlayback.ts`** (new):
   - each store item's first-seen time: its own, or its earliest link's. An id the answer alone names is never an item;
   - the range: the timeline's window, or with none the case's own first and last first-seen times;
   - the clock: Play, Pause, Back to the start and the speed. With reduced motion each press steps a day;
   - a once-a-second guard for the live region, and the one read.
3. **The live page:**
   - a *Playback* group under the canvas: one Play and Pause button (`aria-pressed`), the speed (0.5 to 8 times, a native select)
     and *Back to the start*;
   - each item is drawn quiet until the clock passes its first-seen time. The canvas reports `data-playback-shown` and
     `data-playback-at`, and the live region says "The clock is at 10 March 2026." at most once a second;
   - the clock pauses when the page is hidden;
   - with no dated events: "This case has no dated events, so there is nothing to play." and no group;
   - **one first-seen read at load, shared with GG3h's dimming**, since both ask the same filter: the case and the window. GW112 caught
     the two reads I first made, and they are one now. *Select what is lit* still reads again at its press, by design.
4. **A saved view's First seen table** (`server/savedView.ts`, `views/firstSeenWords.ts`, `tree-govuk/saved-view.njk`):
   - one `POST /v1/analytics/first-seen` per render, as the person, with `node_ids` exactly the view's items the reader was answered;
   - the items earliest first, each with its day, then the undated as "No dated events";
   - a 403 or a failure is said under the heading, and the rest of the page stands;
   - the saved view fixture (`savedViewConduit.ts`) models the route: the bearer, the body, the case's gate, then only the named
     items the reader may see.
5. **The ids:**
   - `TIMELINE_PLAYBACK_ACTIONS` gets its first row in I7a's table (`pageRegistries.ts`);
   - the page offers `toggle-playback-advances-the-clock` (LP1) and `no-dated-events-says-so-and-offers-no-brush-or-playback` (LP2),
     and LP3 runs `assertAllCovered` for the registry;
   - `timeline-mode-switch-by-keyboard` is listed for GG3c (the timeline page's view links), as are the weekly three;
     `set-exact-dates-…` and the two second-case ids are listed `unowned`;
   - the speed select needs no case of its own: the registry's comment exempts a native select.
6. **The scenario:**
   - GV38 to GV41 on the `saved-view` row;
   - GW119 to GW125 and "**Playback (slice GG3i).**" on the `working-set` row;
   - both scenario tests extended.
   - GG2b's and GG2d's call pins (GV4's bearers, GV24's one read, GV1's call list) now see the table's one read. Each is narrowed
     to the view's own reads, and GV4 now also checks that each first-seen read is made as the same reader as its view's read.

## Red, then green

All commands run from `OspreyFlow_Core` through `REPO=~/away-graph3 bash ~/osprey-d246/d246_ns.sh …`, at nice 19.

- **Red** (`~/.cache/gg3i_plants.py`'s last step: GG3h's own six product files GG3i edits, as `6986b5dfd` had them):
  - `view-first-seen.test.ts`: GV38 to GV40, **3 failed**. GV41 passed: it reads the parity file, which this part leaves alone;
  - `live-playback.spec.ts`: **GW119 to GW124 failed**. GW125 is static.
- **Green:**
  - `live-playback.spec.ts`, `keyboard/live-graph.spec.ts`, `live-lit.spec.ts` and `live-graph.spec.ts`: **80 passed**. That
    includes LP1 to LP3 and LK14;
  - `view-first-seen.test.ts`: 4 passed;
  - `saved-view.test.ts` with `view-matrix.test.ts`: 28 passed;
  - the GOV.UK vitest folder whole: 558 of 560. GV3 and GV19 ran past their 5 s limits under the full run, and pass alone in
    about 3.5 s each (see the gaps);
  - the timeline, live graph and saved view scenario tests, FUNCTIONS, page lists, UI words and copy: **167 passed**;
  - `tsc`: clean.

**Planted faults** (each at its real call site, each file restored afterwards, `git status` clean):

| # | Fault | Red |
| --- | --- | --- |
| P1 | a first-seen read on every tick | GW119 |
| P2 | the speed ignored | GW120 |
| P3 | the clock run anyway with reduced motion | GW122 |
| P4 | a sentence on every frame | GW123 |
| P5 | a playback group over an empty range | GW124 |
| P6 | the table's read without the view's `node_ids` (the case's whole) | GV38 |
| P7 | an id the answer names that the view does not hold, listed | **not red**, see below |

**P7 is not red.** The fixture, like the route, answers only the ids it is asked for, so the plant never has an extra id to list.
The table is still built from the view's own items alone (`firstSeenRows`), but no case proves that against an answer that names
more.

## Files touched

- New: `packages/glass-shared/src/playback/clock.ts`, `apps/pages/modules/graph/livePlayback.ts`,
  `apps/pages/server/views/firstSeenWords.ts`, `test/govuk/live-playback.spec.ts` and `test/govuk/view-first-seen.test.ts`.
- In place:
  - pages: `server/savedView.ts`, `tree-govuk/saved-view.njk`, `modules/graph/live-graph.page.ts`, `tree-govuk/live-graph.njk`
    and `views/liveGraphWords.ts`;
  - pages tests: `test/govuk/savedViewConduit.ts`, `saved-view.test.ts`, `view-matrix.test.ts`, `keyboard/live-graph.spec.ts` and
    `keyboard/pageRegistries.ts`;
  - the workspace: `apps/workspace/src/playback/math.ts` and `usePlayback.ts`, re-pointed;
  - the shared package's index;
  - `FUNCTIONS.yaml`, `spec/08`, and the two scenario tests.

## Shared lists added to

- GV's and GW's ids.
- The `saved-view` and `working-set` rows.
- I7a's table: `TIMELINE_PLAYBACK_ACTIONS`, a new registry with seven ids listed.

## Built to (a), for the owner to confirm

- P1 (a), the owner's: no parity line. GV41 holds that none is written.
- Question 1 (a): one first-seen read, held for the page's life.
- **With no window, the clock runs across the case's own first-seen times**, from that one read. The brief's alternative was a
  second read of GG3c's by-the-day histogram.
- `timeline-mode-switch-by-keyboard` is listed for GG3c, not offered here. On the live page there is no timeline mode switch;
  the speed select needs no case.

## Review as a stranger: gaps and what was not checked

- **The `timeline-playback` row is not closed.** Its route is left empty: the row's scenario test pins it empty
  ("the function is not complete"), and the brief's closing needs the conductor's word on whether GG3c and GG3h are in first.
- **Each saved view render now makes one more audited read**, whose body names every item of the view, including each page turn
  of its tables. GV3 and GV19 walk 43 pages of a 4,213-item view and take about 3.5 s alone, against a 5 s limit they exceed
  under the full suite's load. Caching the read for a view, or reading it once on its own page, would end that; it is not done.
- **Brief case 7, the access control of the live read for a reader cleared below an item's events, is not proved with two
  readers.** The fixture answers per reader, but no case signs in two.
- Playback's quiet colour overwrites the colours GG2g4's drawn items and GG3h's dimming set. They do not compose.
- Firefox and WebKit were not run (the brief says both browsers), and the full suites were not run.
- Nothing of the owner's kind.

## Catch-up, 29 November 2026

Reviewed in unit GRAPH2 (`catchup/graph2`), level with `origin/main` at `7a256e323` (nothing to merge from it), with the reviewed
spine `catchup/graph` (`4f9e3c677`) and every GRAPH2 tip merged in: `away/GG3i` (which carries GG2f3 and GG3h), `away/SE9l`,
`away/I7a` and `away/GG2h2`. Every command was run from `OspreyFlow_Core` through `d246_ns.sh` at nice 19.

- The whole page-service vitest run gave 7 failed and 1446 passed. Five of the seven were 5-second timeouts under load
  (AQ1, CS61, GV3, GV19 and AC9). Run with the machine quiet they pass: GV3 took 3.4 s and GV19 3.7 s. The other two are the asset
  traversal probes, which fail only in the d246 namespace: its TMPDIR is under `~/.cache`, and `sendFile` refuses a dot-folder, so
  the deliberately leaky route cannot leak there. This unit does not touch either file.
- Browser specs (Chromium): `live-labels`, `live-graph-over-cap`, `live-lit`, `live-playback`, `live-graph`,
  `keyboard/live-graph`, `keyboard/help` and `scripts-off/live-graph`: 97 passed.
- The whole of `tests/glass_trees`, with the SE9l files: 1985 passed, 6 failed. All six are the spine's known reds, listed in GRAPH1's
  report: the five glass-shared guards wait on Q-GRAPH1-4, and the Sigma window stays red until WS4b.
- `npm run typecheck` and `npm run build --workspace apps/pages` pass. glass-shared's own tests: 536 passed. The workspace's
  playback, crossfilter, canvas, timeline, analytics and reports tests, with the keyboard registry test: 766 passed.
- Fixed: two merge conflicts, each resolved by keeping both sides. In `live-graph.page.ts`, the spine's group refresh and GG3i's
  lit and playback refresh. In `glassShared.d.ts`, GG2f3's `viewBody` and GG3c's `eventsElsewhereParts`. In spec/08 the GG2h2
  conflict kept the merged side, whose paragraph already holds all of GG2h2's.
- After the first pass, two more fixes were made on the merged tree. In `7afe98ea5`, the GOV.UK tree's Matrix no longer covers the
  live page and takes every pointer event; it now uses the `.matrix-view--in-flow` modifier. In `5e5c5f77e`, seven spine browser
  cases ("nothing is written") now leave out the first-seen read that GG3h and GG3i make on the first draw. After both, the whole of
  `test:govuk` gives 254 passed. `test:csp` passes on Chromium; WebKit cannot launch here. `test:perf` was not measurable here
  (no lease, nice 19). See `GRAPH2_UNIT_REPORT.md`.
