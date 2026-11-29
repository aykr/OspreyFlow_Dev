# GG3h · away report: the timeline's window as a form, and *Select what is lit* on the live graph

Built 29 November 2026 by an away build session on the server's build account, working alone, in `~/away-graph3`, branch
`away/GG3h`. It was made from `away/GG2f3`, with `away/GG3e` (carrying GG3c, not on main) merged in as its first commit
(`60b9332d8`, the owner's exception). Brief: `drafts/graph-rest`, `…/drafts_2026-11-29/graph_rest/GG3h.md`. Nothing pushed, rebased
or merged beyond that; main not touched; no container started. **It merges only after WS4b**, for the lit half.

## The GG3e merge

There were two conflicts, both additions on each side, and both sides are kept:
- `spec/08`: GG2's GV and GW sections, then GG3c's TL section, with a blank line restored before TL's heading;
- `glassShared.d.ts`: the declaration blocks.

After the merge: `tsc` was clean, and the glass_trees checks for timeline, document, saved view, live graph, FUNCTIONS, routes,
page lists and parity gave 262 passed.

## What was built

**The window form, on GG3c's timeline page** (`server/timeline.ts`, `views/timelineWords.ts`, `tree-govuk/timeline.njk`):
- *Show a window of dates* is a GET form: two plain text boxes (`from`, `to`, each `YYYY-MM-DD`, with a hint) and *Show*.
- The address is read strictly by `windowOf`. Both ends or neither; each given once; each a real day; not reversed.
- **Both views send the window in every read's filter.** The end is the start of the day after the last, so the last day is
  whole (question 1 (a)). Without a window no `window` key is sent.
- The page says the window ("From 3 March 2026 to 9 March 2026"), and each view's link keeps it.
- *Show the whole case* goes back to no window. *Light these dates on the graph* links to `/cases/graph?case=…&from=…&to=…`.
- A wrong window is a 400 with the error summary, which has the focus, and **nothing is asked of the Conduit**.
- The fixture (`timelineConduit.ts`) now reads the window as `Interval` does and counts within it.

**The lit half, on the live page**:
- `server/liveGraph.ts` reads `from` and `to` by the same `windowOf` (question 2 (a)). Anything else is the one 404, and no stream
  is opened.
- `modules/graph/liveLit.ts` (new) makes one `POST /v1/analytics/first-seen` for the case and the window, through the forwarder,
  as the person. Its answer is read against the store's own links by the shared `litSet`, so an id the answer alone names is never
  lit. Items no lit link touches are drawn in the `--border` token's colour, and the canvas counts both (`data-lit-items`,
  `data-dimmed-items`). The page says "Lit: first seen from … to …."
- *Select what is lit* reads again at the press and replaces the selection with the lit items the store holds.
  - An answer that arrives after the selection moved is dropped and said in `LIT_ANSWER_LATE`'s words.
  - When nothing is lit, the workspace's words are said ("… undated links are not included …") and the selection is left alone.
  - *Undo select what is lit* is offered in the selection bar and in the selection's menu while the selection is what was chosen.
    It works once.
- **The three ids** move out of `NOT_OFFERED_LIVE_ACTIONS`, where GG2g4 had held them, into `LIT_LIVE_ACTIONS`. They are proved
  by LT1 to LT3 in `keyboard/live-graph.spec.ts`. I7a's table reads that list, so it follows on its own.

**I11:** `litSet`, its types, `UNDATED_NOT_INCLUDED`, `LIT_ANSWER_LATE`, `selectionChangedSince` and a filter-taking `readLitWith`
moved to `packages/glass-shared/src/crossfilter/selectLit.ts`. The workspace's `lit.ts` and `selectLit.ts` import and re-export
them, and `readLit` keeps its cross-filter filter. The workspace's `src/crossfilter` tests gave 41 passed.

**The scenario:**
- TL17 to TL21 and their paragraph "**A window of dates (slice GG3h).**";
- GW112 to GW118 and "**What is lit (slice GG3h).**";
- the `timeline-playback` and `working-set` rows; both scenario tests extended.

## Red, then green

All commands run from `OspreyFlow_Core` through `REPO=~/away-graph3 bash ~/osprey-d246/d246_ns.sh …`, at nice 19.

- **Red** (`~/.cache/gg3h_plants.py`'s last step: the twelve files GG3h edits, as the merge commit `60b9332d8` had them):
  - `timeline.test.ts`: **TL17 to TL21, 5 failed**;
  - `live-lit.spec.ts`: **GW112 to GW118, 7 failed**.
- **Green:**
  - `timeline.test.ts`: 28 passed;
  - `keyboard/timeline.spec.ts` with the new TK5 (the window typed and sent by keys, and a refusal's focus), and
    `scripts-off/timeline.spec.ts`: 5 and 6 passed;
  - `live-lit.spec.ts` with `keyboard/live-graph.spec.ts`: 62 passed;
  - with `live-graph.spec.ts`, `live-graph-select.spec.ts` and `live-graph-over-cap.spec.ts`: 84 passed;
  - `registryCoverage`, `live-graph-actions`, `live-graph` and `timeline` vitest: 66 passed;
  - the timeline, live graph, saved view, FUNCTIONS and UI words checks: green after the one citation fix below;
  - `tsc`: clean.
- **GG3c's own checks changed for the form**, each narrowed to the window form alone:
  - the structure check allows one GET form to `/cases/timeline`, with controls only inside it. A POST form or a control
    elsewhere is still refused, and its TL16 planted fault is still red;
  - the id check allows the case id in the form's hidden `case` field, as it allows it in a link's query;
  - the tab-order pins (`timelineServer.ts`) gain the form's three stops.

**Planted faults** (`~/.cache/gg3h_plants.py`; each file restored afterwards and `git status` clean):

| # | Fault | Red |
| --- | --- | --- |
| T1 | `valid_to` the start of the last day, so the 9th's events are lost | TL17 |
| T2 | the window dropped on the weekday grid | TL18 |
| T3 | a reversed window sent | TL19 |
| T4 | `window: null` sent for the whole case | TL20 |
| L1 | the lit read made without the window | GW112 |
| L3 | a late answer applied | GW115 |
| L4 | nothing lit applied as an empty selection | GW116 |
| L5 | Undo's state not forgotten after use | **not red**, see below |
| L6 | a window that is not two plain dates opened | GW117 |

**L5 is not red, and GW114 does not prove what L5 plants.** `undoTo` compares the selection with what the lit select chose, and
after Undo they differ, so a second Undo is refused by that check alone. `forget()` only matters if the reader then re-selects
exactly the lit items by hand, which no case does.

## Files touched

- New: `packages/glass-shared/src/crossfilter/selectLit.ts`, `apps/pages/modules/graph/liveLit.ts` and
  `test/govuk/live-lit.spec.ts`.
- In place:
  - pages server and views: `server/timeline.ts`, `views/timelineWords.ts`, `tree-govuk/timeline.njk`, `server/liveGraph.ts`,
    `views/liveGraphWords.ts` and `tree-govuk/live-graph.njk`;
  - pages modules: `modules/graph/live-graph.page.ts`, `liveActions.ts` and `liveSelection.ts`;
  - pages tests: `test/govuk/timeline.test.ts`, `timelineConduit.ts`, `timelineServer.ts`, `keyboard/timeline.spec.ts`,
    `keyboard/live-graph.spec.ts`, `expandConduit.ts` (the first-seen route) and `liveGraphServer.ts`;
  - the workspace: `apps/workspace/src/crossfilter/lit.ts` and `selectLit.ts`, re-pointed;
  - the shared package's index;
  - `FUNCTIONS.yaml`, `spec/08`, and the timeline and live graph scenario tests.

## Shared lists added to

- TL's and GW's ids.
- The `timeline-playback` and `working-set` rows.
- I7a's table, through `NOT_OFFERED_LIVE_ACTIONS`.

## Built to (a), for the owner to confirm

- Question 1 (a): the window's end takes in the whole of its last day.
- Question 2 (a): the live page's address carries `from` and `to`, read strictly.
- **The form's two boxes are plain text boxes, not three GOV.UK date boxes each, nor the browser's `type="date"`.** The address
  keeps one ISO date each, as the brief says. Chromium's date box takes several Tab stops inside one element.
- **TL17 to TL21 are in `timeline.test.ts`, not a new `timeline-window.test.ts`.** GG3c's scenario test requires every TL row to be
  a titled case of that file.
- `set-exact-dates-reveals-the-date-boxes` (`TIMELINE_PLAYBACK_ACTIONS`) is not offered. Offering it would table that registry in
  I7a's table and prove it in a spec that asserts it; the brief names only the three canvas ids.

## Review as a stranger: gaps and what was not checked

- **Brief case 6, two readers' counts on the live lit read, is not proved.** The live fixture answers per reader, but no case signs
  in two readers. It is proved on the timeline (TL21).
- **Brief case 8's planted fault, "lit ids from the answer for nodes the store does not hold", has no plant.** GW113 puts a
  `ghost` link in the answer and asserts it is never selected. That is held by the shared `litSet`, which reads only the store's
  links.
- **Dimming overwrites the node colour** that GG2g4's drawn-items marking also sets, so an unlit drawn item takes the lit-out
  colour. They do not compose.
- The first-seen read happens once, at the first draw. Items added later are drawn quiet until the next press of *Select what is
  lit*.
- Only Chromium was run. The full pages and workspace suites and the brief's whole pytest list were not run.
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
