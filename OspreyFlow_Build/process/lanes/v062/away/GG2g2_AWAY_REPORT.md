# GG2g2 away report: dragging, the layouts, removing and clearing on the live graph (29 November 2026, D246 away build)

Branch `away/GG2g2` in `~/away-spine2`, cut from `away/GG2g1`. Nothing pushed or merged; `main` untouched. Every test ran through
`REPO=~/away-spine2 bash ~/osprey-d246/d246_ns.sh` from `OspreyFlow_Core`, at nice 19. Synthetic data only. Worked from `slices/GG2g.md`
(shared sections and part "GG2g2"), `slices/GG2g2.md`, `RULINGS.md`, `CLAUDE.md`. Questions 3 (a) and 4 (a) built as (a).

**No owner's question stops it.** Nothing the owner holds was touched. It merges after WS4b, and carries GG2f2's open question until that
merges.

## Questions (none is the owner's kind)

1. **Clustered bubbles and what they group by.** The workspace groups bubbles by entity type or by community; communities are GG2g3's
   (the moved `communities.ts`). This part offers *Clustered bubbles* in the Layout menu (by entity type) and leaves the id
   `layout-menu-chooses-clustered-bubbles-and-what-they-group-by` to GG2g3, which can prove the second grouping; it is named "GG2g3" in
   `NOT_OFFERED_LIVE_ACTIONS`.
2. **Show previous positions** says where each moved item was in a list ("Where ‹name› was", the workspace's words) rather than drawing a
   mark on the canvas: a mark would be an extra node in the drawing, which every count, the Matrix and the keys would then have to leave
   out. The list is what a screen reader hears from the workspace's marks too. A drawn mark is a later step.
3. **Clear the graph and drawn items.** The brief's Clear "sends every node on the reader's canvas once"; GG2g4's rule (no editing action
   on a drawn item, ADR-143 C15, the owner's Q8 (a)) applies here first, so Clear sends every item but those drawn on a board and says
   "Clear all ‹n›" with that number.
4. **The grid** uses the design package's own canvas classes (`network-canvas`, `network-canvas--no-grid`, `packages/design/primitives.css`
   :521 and :718): no new style.

## What was built

- **Moving** (`nodeDrag.ts`'s `dragTargets` and `nudgeFor`): a drag moves the item, or the whole selection when the item is in it; Shift
  and an arrow key move the selection (Alt for a longer step). Places are this reader's alone: nothing is sent.
- **The Layout menu** (`#live-graph-layout`, a native select, the workspace's `LAYOUT_MODES` and labels): organic (`settleLayout`) and the
  six arranged layouts (`arrange`, centred on the focused item); a graph past a layout's size is said, never cut. A later expansion only
  adds items, so the settled ones stay (GW76). `data-layout-mode` says which.
- **Show previous positions** (shown once a layout has moved items; `aria-pressed`) and **Grid** (`aria-pressed`, on by default).
- **Remove from view** on the selection bar and the menu (the workspace's words and place), and **Delete** with items selected and no
  link reached: one `DELETE …/nodes` through the `/v1` forwarder with exactly the selected ids that were not drawn on a board; the stream's
  remove frame takes them off every reader's canvas. Editor only (the level read); a refusal is said in the page's words.
- **Clear the graph** (Editor): an `alertdialog`, "This takes them off the case's graph for everyone in the case. Nothing is deleted from
  the data.", *Clear all ‹n›* focused, *Cancel*; Escape sends nothing; Clear all sends every item but the drawn ones, once.
- An item taken out by any reader's change now leaves the selection, and the bar follows the store.
- The canvas's `data-layout` carries four decimals: Sigma fits the drawing to the canvas, so a screen step can be a small part of a graph
  unit (found while building: one decimal hid the move).
- **The fixture**: `DELETE …/nodes` (Editor, `RemoveNodesRequest`, 422 without a list `node_ids`, the remove frame sent first) in
  `expandConduit.ts`; `drawnNodeOf` (a node with `provenance.drawn`, its `board_id` as the reader is sent it) in `liveGraphServer.ts`.
- The seven ids (`ARRANGE_LIVE_ACTIONS`) proved by keys alone (LA1 to LA7); Scenario GW's GW74 to GW81 and a paragraph; the scenario test.

## Commits and runs

| Commit | What |
| --- | --- |
| `7aa0335fd` | **Written first**: the spec, LA1 to LA7, the fixture. Red: `GG2g2_records/red-1.txt` (the spec could not load: no `ARRANGE_LIVE_ACTIONS`, nothing built). |
| `d4ad1a0d4` | The build. GG2g1's GW66 now expects *Remove from view* in the bar for an Editor (a real change of the bar). |
| the rows commit | spec/08's rows and paragraph, the scenario test's group (33 of 33). |
| the plants commit | `GG2g2_records/plants.txt`: all eight red at first try. |

Planted faults: GW74 a write per drag · GW75 the grid's state not said · GW76 the layout rerun on every delta · GW77 every item removed,
not the selection · GW78 sent on the first Enter · GW79 offered without the level · GW80 a drawn item removed with the rest · GW81 LA6's
proof removed (`assertAllCovered`).

## Review against the brief

| Point | Finding | Done |
| --- | --- | --- |
| Acceptance with no test | Cases 1 to 8 each a row. Case 2's "by pointer" for Show previous positions and Grid is a click; case 1's drag is a real pointer drag. | — |
| A stand-in | The write goes through the real forwarder to the fixture, which refuses a Viewer's `DELETE` (GW79). | — |
| A read with no access-control case | No new read. | — |
| Citations | Re-read: `DELETE …/nodes` `app.py` :5974 (the brief: :5887); the registry's ids :73, :74, :77, :126, :127, :143, :144. | noted |
| Folder-walking test, fixed port | None. | — |
| spec/08 | Inside Scenario GW, after GW73. | — |
| Found while building | The six items of a test's world sit close together under the shared scatter, so a pointer can land on another item than the focused one; GW74 checks that the drawing's places change, not which item moved. | noted |

## Checks

`GG2g2_records/checks.txt`, the fuller run through `d246_ns.sh`, all green: `apps/pages` 1,314 of 1,314; `glass-shared` 496 of 496;
`apps/workspace` 3,991 of 3,991 and its budget file 3 of 3; lint, typecheck, `no_react_check.mjs`, `version_isolation_check.mjs`, `ruff
check .` clean; Playwright (arrange, select, expand, batch, live graph, its keyboard and scripts-off specs) 93 of 93, Chromium; the CSP spec
1 of 1; the pytest list 981 passed.

## What the Mac's verifier should look at first

1. Question 2 (previous positions as a list) against the workspace's marks.
2. The drag with a real mouse and the camera's panning switched off during it.

## Catch-up, 29 November 2026

GRAPH1 review (away review session, branch `catchup/graph`), with GG2b to GG2g4 as one unit; the unit report is `GRAPH1_UNIT_REPORT.md`.

**Level with:** origin/main `7a256e323`.

**Tests run** (the unit's whole run, through `d246_ns.sh` at nice 19):
- Run 2, on this review's fixes (`GRAPH1_records/full.sh`, record `GRAPH1_records/run2-summary.txt`): page service vitest 1,366 of 1,369
  (the 3 were 5-second timeouts under load; those files alone: 51 of 51); glass-shared 525 of 525; workspace 3,962 of 3,962, and its
  budget file 2 of 3 (`MatrixView.budget.test.tsx`, a load red: below); lint, typecheck, `no_react_check`, `version_isolation_check`:
  pass; the GOV.UK Playwright config 210 of 210; `test:keyboard` 21 and 132, all passed; the CSP live-graph spec 1 of 1 (Chromium);
  the whole of `OspreyFlow_Build/tests/glass_trees` with the words, client-name and pages-setting tests: 2,460 passed, 24 skipped,
  **6 failed**: the five glass-shared guards of Q-GRAPH1-4 and `test_the_real_trees_hold_the_window` (red until WS4b); ruff: pass;
  `make licence-check`: 94 packages, all allowed.
- Run 1, on the merge alone (`run1-summary.txt`): the same, but 28 glass-trees failures: 22 fixed by `848030827` (its message says 23; it is 17, 3 and 2), and the 6 of run 2 left.
- After main's next merge (`7a256e323`): `test_explore_routes.py`, `test_model_admin_lock_cannot_hang.py`, `test_investigation_levels.py`, `test_functions_yaml.py` and
  `test_govuk_live_graph_scenario.py` 341 passed; ruff: pass; the workspace's budget files 3 of 3 (`MatrixView.budget.test.tsx`
  green at a load of about 6); the workspace's keyboard suite (`OSPREY_PORTS_SLOT=1`, inside the namespace) 1,507 passed, 5 skipped,
  10 failed, all in `case-brief.spec.ts`, `refresh-sign-in.spec.ts` and `ingest-studio.spec.ts`, which no GRAPH1 file reaches, at a
  load of 18 to 21; those three specs alone afterwards: 74 of 74.
- By hand: `GRAPH1_records/checks-by-hand.md` (each fix red then green; the anti-forgery plant; the parity line applied and taken out).

**Findings, by kind.**

1. *Behaviour.*
   - **Fixed on `catchup/graph` (`57d10d35e`, spec, rule 11):** `spec/08`'s arranging paragraph and `liveArrange.ts`'s header said
     "nothing about a place is ever sent", which is false beside GG2g1's save (GW69 asserts the `layout` it sends). Now: a drag or a
     layout sends nothing; a selection saved as a view sends its places. Prose: no plant applies.
   - **Open (minor):** *Show previous positions* is a list of "Where ‹name› was" with no place in it (`live-graph.page.ts`); see
     Q-GRAPH1-5.
   - **Open (minor):** the *Clear the graph* dialog is `aria-modal="true"` but keeps no focus in it; Tab can leave it while it is open.
2. *Security and access.* None found. `DELETE …/nodes` needs Editor at the Conduit (`test_investigation_levels.py`); the fixture's 404
   for another case and 403 below the level match the real route. "A drawn item is never removed" is enforced **only in the page**
   (`liveArrange.ts` `isDrawn`): the Conduit's `DELETE …/nodes` takes any id, so a hand-made DELETE or the workspace can take a drawn item
   off the case's view (it is not deleted from the data). `spec/08` claims only "never taken off by the page", which is true; it is not
   a protection, and no test shows the real stream's nodes carry `provenance.drawn` (the Conduit's `test_boards.py` shows they carry it,
   with `board_id` emptied for a non-author). Recorded, not a defect of this part.
3. *Test gaps (backlog).*
   - Case 4's plant ("the response's `seq` applied without the frame") was never run; the fixture always pushes the frame before it
     answers (`expandConduit.ts`), so a page that removed on the 200 alone would pass.
   - Case 6 asks for "a hand post's 403 in words"; GW79 checks the raw status. `ARRANGE_WORDS.removeRefused` and every `SELECT_WORDS`
     refusal are shown by no test.
   - The red-first record (`red-1.txt`) is a module-load SyntaxError: no case was shown red for its own reason.
   - GW76 picks layouts with `selectOption`, not keys (LA2 and LA3 use keys); LA4 and LA5 check `aria-pressed` only.
4. *Owner's questions.* **Q-GRAPH1-5:** the report's questions 2 (previous positions as a list) and 3 (*Clear* leaves drawn items,
   against Q4 (a)'s "sends every node on the reader's canvas once") were labelled "not the owner's kind"; both depart from a ruled answer
   or from the workspace's behaviour.

**Event ends, cross-filter, histogram, first-seen:** the layouts read link ends only to place items; nothing is counted or grouped by an
event's end; no analytics read. Not held.

**Once WS4b is on main:** nothing in GG2g2 changes; GW74's pointer drag is worth re-running on the result in case picking changes.
