# GG2e2 away report: the live graph page's read-only actions and the live Matrix (29 November 2026, D246 away build)

Branch `away/GG2e2` in `~/away-spine`, cut from `away/GG2e1`. Nothing pushed or merged; `main` untouched. Every test ran through
`REPO=~/away-spine ~/osprey-d246/d246_ns.sh` from `OspreyFlow_Core`, at nice 19. Synthetic data only. Worked from `slices/GG2e2.md`,
`RULINGS.md` (O2 (a): the strength and rarity sort offered on this live Matrix), `CLAUDE.md`.

Not edited: `OspreyFlow_Core/Makefile`, `ci.yml`, `spec/06_DECISIONS.md`, `spec/ADR_RESERVATIONS.md`, `osprey.yaml`, `data/`,
`PARITY_EXCEPTIONS.yaml`. No decision record changes; no diff for the owner. **No owner's question stops it.** It merges after WS4b,
with GG2e1 (and GG2e1's parity line).

## What was built

- **The read-only canvas actions**, the brief's thirteen `CANVAS_ACTIONS` ids (`OFFERED_LIVE_ACTIONS` in `modules/graph/liveActions.ts`):
  zoom (+/−, the Zoom buttons), fit (F, Fit to view), the legend folding (its heading's button, `aria-expanded`), leaving out a link type
  (each type's button, `aria-pressed`; the drawing hides that type's links) and moving round the corners, the focus ring starting at the
  first item, Tab out, Ctrl+arrow within the selection, Ctrl+Shift+arrow over every item, the arrow walk both ways, the focused item said
  in a polite live region (label, type, links; never an id) and shown in the panel, and **L** stepping through the focused item's links
  ("Owns, from Hale, Rowan to Morning Star"). Every other canvas id is in `NOT_OFFERED_LIVE_ACTIONS` with the slice that will offer it (or
  `later` where no brief names one yet); a test holds the two lists to the whole registry.
- **The live Matrix** (`modules/graph/liveMatrix.ts`): GG2d's shared rows over the store's own graph, drawn into GG2d's grid markup by the
  module and redrawn on every change, with no read of its own; GG2d's grid keys moved to `modules/matrix/grid.ts` (no module entry of its
  own) and shared by both Matrices, with options for the live one's own page turn and selection. The selection is carried by the item's
  id, both ways (`selection-carried-to-the-canvas`, `canvas-selection-carried-to-the-matrix`), and each entity row has a **Show** button
  that puts the canvas's focus on its item (`show-a-row-on-the-graph-by-keyboard`).
- **The strength and rarity sort** (`modules/graph/sortClient.ts`, `sort-links-by-strength-and-rarity-by-keyboard`): two buttons; one call
  each time a sort is asked (never on a delta), through the shared client the workspace uses, on the page's own origin with the page's
  `X-CSRF-Token` and no credential. A link with no figure sorts last and says "No figure". A 403 says the sort is not offered to the
  reader, a 404 that the case is gone, rarity's `limit_exceeded` says the route's own words; each takes the sort away and keeps the Matrix.
  **The shared client** (`packages/glass-shared/src/strength/api.ts`) gained an optional header set and a `null` bearer for a page whose
  forwarder holds the token; the workspace's calls are unchanged (its 3,991 tests pass).
- **The registry's comment** now says the pointer's pan, zoom and lasso are the exempt gestures and that zoom by keyboard is registered.
- **Scenario GW**: GW15 to GW26 after GG2e1's rows, a paragraph for this slice; the `working-set` row carries GW1 to GW26.

## Commits

| Commit | What |
| --- | --- |
| `72077dc81` | **Written first and red**: GW15 to GW26, the scenario test extended, `live-graph-actions.test.ts`. |
| `15057e5ba` | The actions, live Matrix and sort as plain logic; the shared strength client's headers; the registry comment. |
| `0c01272c3` | The live page wired (template, module), the shared grid keys, the keyboard spec. |
| this commit | This report and its records. |

## The red run and the green runs

**Red** (`GG2e2_records/red-1.txt`): `vitest run test/govuk/live-graph-actions.test.ts` failed to import (`liveActions.js` did not
exist); the scenario test red (its keyboard spec did not exist).

**Green** (`GG2e2_records/checks.txt`):

| Command (through `d246_ns.sh`) | Result |
| --- | --- |
| `vitest run test/govuk/live-graph-actions.test.ts` (and GG2e1's and GG2d's) | 12 of 12 (38 of 38 with the other two) |
| `npm run test:govuk -- saved-view.spec.ts view-matrix.spec.ts live-graph.spec.ts` | 53 of 53, Chromium (`keyboard/live-graph.spec.ts`: 18, with both `assertAllCovered`) |
| `npm run test:csp -- live-graph.spec.ts saved-view.spec.ts --project chromium` | 2 of 2 (WebKit cannot launch here) |
| `TMPDIR=/tmp/plain npm test --workspace apps/pages` | 1,290 of 1,291; the one, a boards write's "no answer" case (BD26), a load stall, green alone on its one rerun |
| `npm test --workspace packages/glass-shared`, `apps/workspace` | 492 of 492; 3,991 of 3,991 |
| lint, typecheck, `no_react_check.mjs`, `version_isolation_check.mjs`, `ruff check .` | clean / PASS |
| the brief's pytest list, with I20's | 1,024 passed; 1 failed, I20's real-tree case (by design until WS4b) |

## The planted faults: all 13 red (`GG2e2_records/plants.txt`)

GW15 L's handler removed; the legend never hiding a type (both browser) · GW16 `legend-moves`' proof removed (`assertAllCovered` red) ·
GW17 an item's id announced · GW18 the Matrix making a read of its own · GW19 the rows read from the first reader's store · GW20 the
selection carried by place · GW21 Show focusing the first item whatever the row (browser) · GW22 no figure sorted as a value · GW23 a
refusal kept as an empty column · GW24 rarity asked for the first pair alone · GW25 two calls for one sort · GW26 the comment left as it
was.

## Questions, and what I chose (none is the owner's kind)

1. **The thirteen ids.** The brief's list is thirteen; my first test said fifteen (a counting slip in the test, caught before any build).
2. **The shared strength client** takes the page's own headers rather than the page writing its own copy of the two calls (the brief: "the
   client the workspace uses"). Its `bearerToken` may be `null`: the forwarder sends the person's token itself.
3. **Where the not-offered ids go.** Each is named with the slice whose brief offers it; where none does yet (layouts, labels, the
   toolbar, previous positions, the grid), `later`. A builder of those slices should check the names.
4. **GG2e1's GW5 check** refused the word "token" in the module, which the sort's anti-forgery token now carries; it now refuses a ticket,
   a bearer or access token, a host written in, or the Conduit by name. (GG2e1's own GW11 plant used a loopback address with a port; it is
   a string in a static check, never connected to.)
5. **Rarity's scope** is `dataset`, as the workspace's Matrix asks it.

## What the Mac's verifier should look at first

1. `packages/glass-shared/src/strength/api.ts`'s change, against the workspace's calls.
2. The live Matrix's redraw on every delta at 50,000 items (it rebuilds both tables' first pages): the perf spec measures the first frame,
   not a delta's redraw; this is the place a later speed fix would go.
3. `keyboard/live-graph.spec.ts` against the workspace canvas's own keys, and WebKit for the policy specs.
4. `NOT_OFFERED_LIVE_ACTIONS`' slice names.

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
   - **Fixed on `catchup/graph` (`1d66b96a1`), red first:** the live Matrix's sort said the page service's own refusals as a missing
     right. The forwarder answers an anti-forgery failure (403) and an ended session (401) as `{"detail": "<words>"}`; the shared client
     (`packages/glass-shared/src/strength/api.ts`) read only `detail.message`, so the page said "You cannot sort links … in this case" for
     a failed anti-forgery check and "The request was refused (401)." for an ended session. The client now keeps the status and a
     plain-string detail on the error (its message unchanged, so the workspace is as before) and `sortClient.ts` says them. A GW23 case with
     the forwarder's own `CSRF_REFUSED` and `SIGNED_OUT_WORDS` was red (got `sortRefused`), then green.
   - **Open (minor):** the links grid marks its selection by row position, and each delta's redraw drops it.
2. *Security and access.* None found. Strength and rarity are the Conduit's (`POST …/connection-strength`, `POST …/rarity`, both
   `require_right(INVESTIGATE)` and worked out under the reader's access, `app.py`); the page counts nothing itself. Gap below.
3. *Test gaps (backlog).*
   - The sort's two POSTs never go through the real forwarder (the vitest stubs `fetch`; LM4 answers with `page.route`), so the token and
     `X-CSRF-Token` on these calls rest on `forward.ts`'s own tests.
   - LM2 ("a new item does not move it") pushes no delta; LM4 presses only the strength button, so the rarity sort's keyboard route is
     not proved (rule 13; `sort-links-by-strength-and-rarity-by-keyboard` is registered as proved).
   - GW25's plant is in `sortController`, not in the page's `draw()`/`redraw()`; GW19's module-level cache is per page in a real browser.
   - Chromium only.
4. *Owner's questions.* None of GG2e2's own beyond the unit's. GG2e2 changed the shared `strength/api.ts` signature (caller headers now
   override `Authorization`); that file has no test of its own.

**Event ends, cross-filter, histogram, first-seen:** **yes, by a link's ends, over the reader's own filtered store:** `sortClient.ts`
groups link ids by the unordered pair of their ends to ask rarity, and each link takes its pair's score; the Matrix counts and shows each
item's links. These are working-set graph links, not event records; it reads no cross-filter, histogram or first-seen. The analytics leak
(SE9m, `EventRecord` carrying no handling for its ends) does not reach it. Not held on that leak.

**Once WS4b is on main:** no GG2e2 code changes. The Matrix is rebuilt on every delta and is in the first frame; that is unmeasured.
