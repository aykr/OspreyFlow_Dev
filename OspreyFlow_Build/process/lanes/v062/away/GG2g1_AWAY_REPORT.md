# GG2g1 away report: the live graph's selection, its menu, links hidden and shown, and the selection saved as a view (29 November 2026, D246 away build)

Branch `away/GG2g1` in `~/away-spine2`, cut from `away/GG2f2`. Nothing pushed or merged; `main` untouched. Every test ran through
`REPO=~/away-spine2 bash ~/osprey-d246/d246_ns.sh` from `OspreyFlow_Core`, at nice 19. Synthetic data only. Worked from `slices/GG2g.md`'s
shared sections and its part "GG2g1", `slices/GG2g1.md`, `RULINGS.md` (27 November: GG2g Q8 (a), GG2g4's), `CLAUDE.md`.

**No owner's question stops it.** No decision record, `Makefile`, `ci.yml`, `osprey.yaml` or `data/` touched. It merges after WS4b
(decision 9). It sits on `away/GG2f2`, so it carries GG2f2's open owner's question (the add-by-list form limit) until that merges.

## What was built

- **Space** (`space-toggle-ring-membership`) adds the focused item to the selection or takes it out; Ctrl and an arrow key cycle the
  selection (GG2e2's id, kept).
- **The selection bar** (`#live-graph-selection`, a region): "‹n› selected" in a polite status, and the selection's actions as buttons in
  the workspace's own words and order (`apps/workspace/src/canvas/selectionActions.ts`): *Expand* (one item, Editor: GG2f1a's previewed,
  gated expansion), *Show links* (two or more, Editor: one `POST …/links-among` with the selection's ids), *Save as a view*, *Clear* (the
  selection). The words and conditions are `modules/graph/liveSelection.ts`'s `SELECTION_WORDS` and `selectionActionsOf`, which the bar and
  the menu both read.
- **The menu** opens by the backslash, the ContextMenu key and Shift+F10 alike, focused on its first entry; Home, End and the arrows move
  (GG2f1a's keys). With two or more selected it is headed "‹n› selected" and offers the bar's actions alone; with one, the bar's actions
  first and then the item's link types, those with none folded into one line opened in place (§3.1d).
- **Links hidden and shown**: Delete on the link L reached hides it for this reader alone (with the legend's hidden types); *Show hidden
  links* (shown only while one is hidden) brings them all back. Nothing is sent.
- **Save as a view** (question 9 (a)): from the bar or the menu, a small form, *Name of the view*, offered "Selection of ‹n› nodes" (the
  workspace's `defaultViewName`); Enter or *Save the view* sends one `POST …/views` through the `/v1` forwarder with the page's
  anti-forgery token, `{name, node_ids, layout}` (each selected item's place on this reader's canvas), then "Saved as a view: ‹name›" and
  *Open the view* (GG2b's page). More than 10,000 is refused on the page with the figure, never sent in part; a 403, 404, 422 or failure is
  said in words. A Viewer may save (the views route is Viewer).
- **The ten ids** (`SELECTION_LIVE_ACTIONS`) offered and proved by keys alone in `keyboard/live-graph.spec.ts` (LS1 to LS8); taken out of
  `NOT_OFFERED_LIVE_ACTIONS`.
- **Scenario GW**: GW63 to GW73 after GW62, a paragraph; the `working-set` row carries them; the scenario test holds the group (one new
  plant).

## Commits

| Commit | What |
| --- | --- |
| `9da4c321a` | The spec and keyboard cases with the build. **Red first**: `GG2g1_records/red-1.txt`, the spec run before the page was wired: 10 of 11 red; GW70 green because `liveSelection.ts` had been written before that run (shown red by its plant). |
| `e4e46fb37` | spec/08's rows and paragraph, the scenario test's group. |
| the plants commit | `GG2g1_records/plants.txt`: all eleven red at first try. |
| this commit | This report and its records. |

## The planted faults (rule 15): all red

GW63 Space replacing the selection · GW64 Ctrl and an arrow over every item · GW65 Shift+F10 not wired · GW66 a word of the menu's own ·
GW67 every empty type listed · GW68 a `DELETE` sent for a link (the fixture records it) · GW69 the ids of every item in view sent · GW70
the first 10,000 sent · GW71 the items' ids in the bar · GW72 *Show links* without the level · GW73 LS7's proof removed (`assertAllCovered`).

## Review against the brief

| Point | Finding | Done |
| --- | --- | --- |
| Acceptance with no test | Cases 1 to 10 each a row and a case. Case 7's "12 selected" is twelve items selected by keys. | — |
| A stand-in | The save goes through the real forwarder to the cases fixture's views route, which refuses as GR1d's does (`refusalOfInput`). Case 8 is proved on `saveRequestOf`, the function the page calls, since selecting 10,001 items by keys is not practical: a plant in it is red. | noted |
| A read with no access-control case | No new read; the save's route is the Conduit's to authorise, and the Viewer's offer is GW72. | — |
| Citations | Re-read: the registry ids (`actionRegistry.ts` :92, :131 to :137, :140, :141, :153, :154), `CaseViewInput` `case_views.py` :53 to :70, the views route `app.py` :4889 (the brief: :4803). | noted |
| Folder-walking test, fixed port | None. | — |
| spec/08 | Inside Scenario GW, after GW62. | — |
| **Found and fixed** | GG2e2's LK2 (Tab leaves the canvas) named the Matrix's sort button as the next stop; since focusing the canvas selects its first item, the selection bar's first button is now the next stop, and LK2 says so. | fixed |

## What was not done

- *Remove from view* and *Clear the graph*, moving, the layouts: GG2g2. *Expand* on the bar expands one item; for two or more the
  workspace's bar expands them all (one `/expand` with every id); the page offers *Expand* for one alone (a later part may widen it).
- WebKit (cannot launch here).

## Checks

`GG2g1_records/checks.txt`, the fuller run through `d246_ns.sh`:

| Command | Result |
| --- | --- |
| `TMPDIR=/tmp/plain npm test --workspace apps/pages` | 1,313 of 1,314: GG2e2's GW16 (below, mine, fixed); after the fix `live-graph-actions.test.ts` 12 of 12 |
| `npm test --workspace packages/glass-shared`, `apps/workspace` | 496 of 496; 3,991 of 3,991 and the budget file's 3 of 3 |
| lint, typecheck, `no_react_check.mjs`, `version_isolation_check.mjs`, `ruff check .` | clean / PASS |
| `playwright … live-graph-select, live-graph-expand, batch-expansion, live-graph, keyboard/live-graph, scripts-off/live-graph` | 78 of 78, Chromium (the keyboard file with the fix below) |
| `test:csp -- live-graph.spec.ts` | 1 of 1 |
| the pytest list with the live graph's scenario | 980 passed |

**Found by the fuller run and fixed:** GG2e2's GW16 holds every offered id to exactly one literal `registerCovered("CANVAS_ACTIONS",
"<id>")` in the keyboard spec. My LS2 proved the ContextMenu key and Shift+F10 in a loop over a variable, so the two ids were proved at run
time but not findable by that check. LS2 is now two cases, each with its literal proof.

## What the Mac's verifier should look at first

1. The menu with a selection against `spec/02` §3.1d, and the bar's words against `selectionActions.ts`.
2. The layout sent with a saved view: this reader's places, as the workspace sends its own.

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

1. *Behaviour.* None found in GG2g1's own code. (The prose that said "nothing about a place is ever sent", beside GG2g1's save that sends
   the selection's `layout`, was GG2g2's; fixed in `spec/08` and `liveArrange.ts`, `57d10d35e`.)
2. *Security and access.* None found. The save sends `X-CSRF-Token` through the `/v1` forwarder, which checks every method but GET,
   HEAD and OPTIONS; the real `POST …/views` needs Viewer (`test_investigation_levels.py`); names are set as `textContent` and the view id
   is URL-encoded. No GG2g1 test posts as a reader of another case (the fixture's 404 for it, `casesConduit.ts`, matches the real route,
   which the Conduit's own tests prove).
3. *Test gaps (backlog).*
   - Rule 15: case 8 ("refused on the page… nothing sent") is tested on `saveRequestOf` only (GW70). The views fixture accepts more than
     10,000 `node_ids` and any `layout` shape (`casesConduit.ts`), which the real `CaseViewInput` refuses (`case_views.py`), so a page
     that skipped its guard would pass against the fake.
   - GW71 reads `innerText` only (the brief: "no id in the HTML"); GW72's title says a Viewer may save, but no save is posted as a Viewer;
     GW73 was never shown red (absent from `red-1.txt`).
   - `SELECTION_WORDS` is a second copy of the workspace's (`selectionActions.ts`), with no test for drift.
   - GW63 to GW73 are on the `working-set` row of `FUNCTIONS.yaml`; the `graph-canvas` row the brief names is unchanged.
   - `checks.txt` records the full page run red (1,313 of 1,314) with only a one-file green re-run; this review's whole run is the record.
4. *Owner's questions.* None of GG2g1's own; it carries Q-GRAPH1-1 (GG2f2's form limit) as the train does.

**Event ends, cross-filter, histogram, first-seen:** none. Not held.

**Once WS4b is on main:** nothing in GG2g1 changes.
