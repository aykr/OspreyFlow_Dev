# PL8c away report: the panel frame on the live graph's side column (29 November 2026, away build on the owner's word)

Branch `away/PL8c`, made from `away/GG2f1b` at `723525cca`, which holds base-PL8b (the frame) and the graph spine with GG2e1's live page
and I7a's table. No other merge was made. Nothing was pushed, rebased or merged into `main`. Tests ran through
`REPO=/home/ospreyflow_build/away-extras2 bash ~/osprey-d246/d246_ns.sh` (`nice -n 19`) from `OspreyFlow_Core`. Synthetic data only.

Not edited: `Makefile`, `ci.yml` (PL8b's CI patch stays a diff), `spec/06_DECISIONS.md`, `ADR_RESERVATIONS.md`, `osprey.yaml`, `data/`.
**No diff for the owner.** No container was started or stopped.

**The owner's answers built:** **F1 (a)**, this is the third PL8 slice: the frame on the first product page with panels; **F2 (a)**,
the `panel-frames` row closes on the live graph: its route is `/cases/graph`. **It mounts on GG2e1's Sigma page, so it merges only
after WS4b.**

**State: built and green**, with one point built otherwise than the brief's (a) said, below ("frame-scroll").

## What was built

- **PL8b's frame on `/cases/graph?case=…`** (`tree-govuk/live-graph.njk`, `server/liveGraph.ts`): the live region (canvas, controls,
  the playback bar, the Matrix) in the frame's main area, and a side column of the four side panels in `SIDE_PANEL_IDS`' order
  (Inspector, Metrics, Query builder, Find connections), each a named slot saying "Nothing to show here yet." `modules/panel-frame.ts`
  is loaded beside the graph's module. Scripts off: the four panels open, at their default size and order, with no control.
- **One list for the slots' fillers** (`server/views/livePanels.ts`, `PANEL_FILLERS`, empty): one line a filler (the panel, the part,
  what the slot says with scripts off). `slotsOf` refuses two fillers for one panel, or a panel not one of the four, in words. The
  template writes `{{ slots[part] or panelWords.empty }}` and is never edited by a filler.
- **The panel actions on this page** (`keyboard/live-frame.spec.ts`, LW1 to LW5): hide and show, full width and back, move up and down,
  Alt with the arrows, fold, resize the column, resize a stacked panel — seven of `PANEL_FRAME_ACTIONS`, each by keys alone, and LW7's
  `assertAllCovered` over them. The live page has no timeline region and no Details, so those three ids are not offered here; I7a's
  table gains `PANEL_FRAME_ACTIONS` with the three listed `unowned`.
- **`panel-frames--flow`** (`packages/design/panelFrame.css`; one class on PL8b's partial, `frame.flow`): on this page the frame is as
  tall as what the page draws in it, the page keeps its own scroll, and the side column is held at the top of the window (`sticky`),
  scrolling on its own when taller. Without it, PL8b's viewport-tall frame put the whole live region in an inner scroller, and seven of
  the live page's own browser cases (drags, clicks below the fold) failed.
- **`FUNCTIONS.yaml`:** `panel-frames` gains GW137 to GW145 and the route `/cases/graph`. Every test that pinned the rows with a route
  (`["/help", "/reports"]`, in seven files) or `panel-frames`' empty route (`test_functions_yaml.py`, the 20 November ruling's case) now
  names it, and `panel-frames` left `KNOWN_WITHOUT_SCENARIO`.
- **The build's declarations** of `SIDE_PANEL_IDS` and `SidePanelId`, held to the package's types both ways.

## Red, then green

| What | Red | Green |
| --- | --- | --- |
| `test_govuk_live_graph_scenario.py` (GW137 to GW145) | `9ecb1c0ce`: `17 failed, 63 passed` (with the row-count and parity files) | `80 passed` |
| `test/govuk/live-frame.test.ts` (new) | `280fe1e5e`: `Cannot find module '../../server/views/livePanels.js'` | `9 passed` |
| `keyboard/live-frame.spec.ts` (new) | `280fe1e5e`: the same module missing | `7 passed` |

The fuller runs found three faults of this part, each fixed: the server build (`tsconfig.build.json`) refused `livePanels.ts` until the
panel ids were declared for it (`budgetPageNotServed.test.ts`, `buildLayout.test.ts`); the frame's inner scroller broke the live page's
drags and clicks (above); and a literal colour from GG4g2 (below).

| Brief # | Test | The plant that shows it red |
| --- | --- | --- |
| 1 | GW137, LW1 | a slot removed from the markup |
| 2 | GW138 | a button written into a slot |
| 3 | GW139 | — (a filler's words in its slot, through `slotsOf`) |
| 4 | GW140 | two fillers for one slot; a fifth panel |
| 5 | GW141, LW6 | see "frame-scroll" below |
| 6 | GW142, LW1 to LW5, LW7 | an id's case removed: `assertAllCovered` names it (it did, before LW4 and LW5 passed) |
| 7 | GW143 | an unknown id dropped, a missing one appended (the shared reader) |
| 8 | GW144 | the page's calls are GG2e1's two, and the data block names no panel |
| 9 | GW145 | a `style` attribute planted |

## Built otherwise than (a): frame-scroll

The brief's case 5 says the canvas does not move and the page does not scroll behind a focused panel. **The live page is a flowing
GOV.UK page** (a heading and a lede above the frame, the Matrix below the canvas), so reaching the side column's last panel by Tab
scrolls the page, and the canvas moves up with it (LW6's first form measured 440 px). Making the canvas stay put would need the frame to
be the window's height with the whole live region in an inner scroller, which broke seven of the live page's own browser cases. So the
frame flows, and LW6 proves what holds: the focused panel is in view, never behind the page's scroll; the canvas keeps its size and its
column; the side column is its own box beside it; and a panel's body scrolls inside its slot. **For the owner to confirm**, or to ask
for the inner-scroller form with the live page's cases reworked.

## Built to (a), for the owner to confirm

1. **The list is `server/views/livePanels.ts`**, not `modules/graph/panels.ts`: the server writes the slots, and a server file does not
   import the browser's modules. It is not yet in `.gitattributes`' union lists or `test_page_lists_merge.py` (rule 5: the conductor's
   word).
2. **PL8b's `keyboard/panel-frames.spec.ts` is not given the live page as a second host**: the live page needs GG2e1's fixtures (a
   stream, the working-set routes), which that runner does not start; its seven side-column actions are proved on the live page by
   `test/govuk/keyboard/live-frame.spec.ts` instead.
3. **Seven of the ten actions** are offered here; the timeline's two and Details are tabled `unowned`.

## Found in the base, and fixed here

- **GG3i's first-seen read against the spine's specs:** `live-graph-arrange.spec.ts` (GW74, GW78, GW80), `live-graph-groups.spec.ts`
  (GW88) and `live-graph-select.spec.ts` (GW68) counted every POST as a write; GG3i's one first-seen read at load (a POST that reads) made
  them fail on the merged spine, before this part (shown on `away/GG2f1b`'s tip in a detached copy: the same five failed). Each list
  now leaves that read out, as GG2f1b did for the expand spec.
- **GG4g2's literal colour** (`#b1b4b6` in `live-graph.page.ts`): the design's drift check and the pages' word rule found it; the quiet
  colour is the token's alone. Fixed on `away/GG4g2` too (`7def3477c`); `away/GG4e2` and `away/GG2f1b`, cut before it, carry it.

## Found in the base, not fixed (for the owner)

`tests/glass_trees/` on the merged base (`away/GG4g`'s five merges, before any part's work) fails 57 tests; the parts' fixes leave the
spine's own, which this stream did not touch: `test_govuk_alert_queue_scenario.py` (9), `test_govuk_pack_trends_scenario.py` (8), the
`test_glass_shared_*` dependency and file checks (6, the spine's moved files and its Louvain dependency) and
`test_no_sigma_page_merges_in_the_window.py` (1). GG4g's report has the spine's citations (`test_doc_citations_check.py`).

## Files touched

- New: `server/views/livePanels.ts`, `test/govuk/live-frame.test.ts`, `test/govuk/keyboard/live-frame.spec.ts`.
- Edited: `tree-govuk/live-graph.njk`, `server/liveGraph.ts`, `tree-govuk/panel-frame.njk` (the `flow` class), `server/types/glassShared.d.ts`,
  `packages/design/panelFrame.css`, `modules/graph/live-graph.page.ts` (the colour), `test/govuk/keyboard/pageRegistries.ts`, the three
  live specs above, and the routed-rows pins in `test_functions_yaml.py`, `test_tree_parity.py`, `test_govuk_help_scenario.py`,
  `test_govuk_admin_people_scenario.py`, `test_govuk_boards_scenario.py`, `test_govuk_cases_scenario.py`,
  `test_govuk_document_scenario.py` and `test_govuk_pack_trends_scenario.py`.

**Shared lists added to:** `spec/08` (GW137 to GW145, after GW136); `FUNCTIONS.yaml` (`panel-frames`); I7a's table (one registry, three
lines).

## The fuller run

| Run | Result |
| --- | --- |
| `apps/pages` vitest, the whole suite | `1565 passed`, 3 failed: the sandbox's two traversal probes (as on `main`) and CS61 at the 5 s limit under load |
| **Every** GOV.UK spec (`test/govuk/playwright.config.ts`, the whole folder: every live-graph spec, the walks, the pointer specs) | `282 passed` |
| PL8b's Default runner (`keyboard/panel-frames.spec.ts`) | `58 passed` |
| The policy specs (`test/csp`, Chromium) | `41 passed` |
| `tests/glass_trees/` | the base's own failures alone (above) |
| `npm run typecheck`, and the server build (`tsc -p tsconfig.build.json`) | clean |

## What I could not check

- WebKit and Firefox (the brief asks for both browsers): Chromium only; WebKit is not installed for this account.
- The Default tree's mount (not drafted).

## Catch-up, 29 November 2026

Done on 30 November 2026 by EXT1's away review, on branch `catchup/extras`, **level with `origin/main` at `d0027a2a4`** (merge of slice
GRAPH1b), with `catchup/map` (`ebc8ffd7a`) and every EXT1 tip merged in: `away/GG4g` `5be313b6e`, `away/GG4g2` `7def3477c`,
`away/GG4e2` `6d747d4e7`, `away/GG2f1b` `723525cca`, `away/PL8c` `34fc19a34`, `away/GG5f` `7717b4332`. Every test ran through
`~/osprey-d246/d246_ns.sh` at nice 19, with no container and no lease, after `npm ci` from the merged lockfile. The unit's report is
`EXT1_UNIT_REPORT.md`.

- `npm run typecheck` and `eslint apps/pages packages/glass-shared`: clean.
- `npm test --workspace apps/pages`: 1,725 of 1,729. The 4 reds are not any part's: the two traversal probes (`foundation.test.ts`,
  `assetsTraversal.test.ts`, red on a bare main in the namespace) and the 5 s timeouts under load in CS61 and GV19 (each green before).
- The parts' GOV.UK browser specs (`keyboard/explore`, `scripts-off/explore`, `keyboard/cases`, `keyboard/live-graph`, `keyboard/board-module`,
  `keyboard/boards`, `scripts-off/boards`, `keyboard/live-frame`, `keyboard/search`, `live-graph-expand`, `case-map-graph`, `case-map`,
  `keyboard/case-map`, `site-plans`): 156 passed. The Default keyboard runner (`panel-frames.spec.ts`): 81 passed. `test/csp`
  `map-module.spec.ts` and `map-module-empty-glyphs.spec.ts`, Chromium: 6 passed.
- `OspreyFlow_Build/tests/glass_trees` (`-n 4 --dist loadgroup`): 2,168 passed, 24 skipped, 0 failed. The Sigma window gate is green
  now that WS4b is on main.
- Fixed for this part: `test_govuk_alert_queue_scenario.py` now expects `panel-frames` to carry `/cases/graph` beside Help's and `/reports`. It was among the base's reds on this part's branch, and on the merged tree it was this part's route that it refused.
