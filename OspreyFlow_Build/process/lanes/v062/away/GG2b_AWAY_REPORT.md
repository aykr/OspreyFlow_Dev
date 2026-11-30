# GG2b away report: a case's saved view on the GOV.UK tree, drawn read-only by the Sigma 4 graph module, with its graph as paged tables (29 November 2026, D246 away build)

Branch `away/GG2b` in `~/away-spine`, cut from `origin/main` at `876d08116` (GG2a merged). Nothing was pushed or merged, and `main`
is untouched. Every test ran through `REPO=~/away-spine ~/osprey-d246/d246_ns.sh` from `OspreyFlow_Core`, at nice 19. All data is
synthetic. Worked from `slices/GG2b.md`, `RULINGS.md` (newest first; O1 (a) of 28 November, 17:10), `CLAUDE.md`, and the owner's
answers in the session's brief (O1 (a), O2 (a), O3 (a)).

These files were not edited: `OspreyFlow_Core/Makefile`, `.github/workflows/ci.yml`, `spec/06_DECISIONS.md`,
`spec/ADR_RESERVATIONS.md`, `osprey.yaml` and `data/`. No decision record changes; no diff for the owner from this part.

**State: built, its checks green, every case shown red by a planted fault. It merges only after WS4b (decision 9): until then
`tests/glass_trees/test_no_sigma_page_merges_in_the_window.py::test_the_real_trees_hold_the_window` is red against this page, by
design (see "I20" below). No owner's question stops this part.** No speed was judged here: the perf spec was written and not run.

## What was built

- **The page** `GET /cases/views?case=<id>&view=<id>[&nodes=<n>][&links=<n>]` (`server/savedView.ts`, `tree-govuk/saved-view.njk`,
  `server/views/savedViewWords.ts`), GOV.UK tree only, GET only, id `saved-view`. One Conduit read per render
  (`GET /v1/investigations/{id}/views/{view_id}`, as the person). The answer is read strictly against `CaseViewOpened`, `CaseView`,
  `NodePosition`, `Node`, `Edge` and `LimitExceeded`; anything else is the 502 "could not be read" page, never an empty graph.
- **Two paged tables** (items: label, type; links: from, link, to), 100 rows a page, "Nodes 1 to 100 of 4,213", GOV.UK pagination
  links (Previous page, Next page), page numbers only. A page past the last, zero, a leading zero, repeated or not a number is the 404
  page. The tables sit in an open `details` element, "The graph as tables"; with scripts on the module closes it once the graph is drawn.
- **Refusals**: a 404 or a 403 from the route (another's private view, another case's, none, no level, another unit's) and a malformed
  address are the one 404 page of a path nothing serves. Any other 4xx (a 429, a 422), a 5xx, no answer, a closed address, or a body
  that is not the route's: 502. A 401: the Studio's words, sign in again.
- **The cap**: the route's typed 409 `limit_exceeded`, read strictly, is the canvas's figure ("Too many for the canvas: 40 nodes
  against a limit of 10. Nothing of this view is shown.") and the three options in words; no canvas, no module, no table.
- **`missing`** is said only when the route sends more than zero ("3 items in this view have been deleted since it was saved").
- **Labels**: the canvas's default label (family, given; name; title; value) and never the id: an unnamed item is "Unnamed <type>"
  (rule 7). GG2d moves the workspace's `defaultLabel` to the shared package; this one goes with it then.
- **The module**: `modules/graph/saved-view.page.ts`, a page entry of the graph module. It reads `case`, `view` and its words from the
  data block (nothing else is inlined), reads the view through the `/v1` forwarder with a latest-answer-wins guard
  (`modules/graph/savedViewLogic.ts`), reads it with the server's own strict reader, and draws with `mountGraph` at the saved places
  (two options added to `mountGraph`: `place` and `labelOf`; the perf harness's defaults are unchanged). On a failed read it keeps the
  tables and says why (the graph could not be drawn / the session has ended), never a blank canvas.
- **Read-only actions**, the brief's nine `CANVAS_ACTIONS` ids (`OFFERED_ACTIONS`): zoom in and out (+/−, the Zoom buttons), fit (F,
  Fit to view), focus starts at the first item and selects it, Tab leaves the canvas, Ctrl+arrow within the selection, Ctrl+Shift+arrow
  over every item, the arrow walk forward and back, and the focused item said in a polite live region and shown in a plain panel.
  Sigma 4's camera has no zoom helpers, so zoom is `camera.animate` with Sigma 3's step of 1.5.
- **The build**: `buildAssets` now builds each drawing module's page entries (`modules/<folder>/*.page.ts`) through
  `buildDrawingModule`, under that folder's allowance, keyed `modules/graph/saved-view.page.ts`. The module's own `index.ts` bundle (the
  perf harness's) is still never in the production build. A page module importing Sigma, and a page entry importing past the folder's
  allowance, are still refused (`bundleRules.test.ts`, one case added and one rewritten).
- **The lists**: one import and one `PAGES` line in `pageList.ts`; `/cases/views` at the end of `routes.yaml`; the `saved-view` row in
  `FUNCTIONS.yaml` (route empty until I8); `test_govuk_saved_view_scenario` in `test_route_pins.py`'s `SCENARIO_TESTS`.
- **Scenario GV** (`spec/08`), GV1 to GV16, after Scenario DR and directly before Scenario S (the brief said "after AQ and before S";
  DR has since landed between them).

## Commits, in order

| Commit | What |
| --- | --- |
| `9b5c82807` | **Written first and red:** Scenario GV, the scenario test, the page test and its fixture Conduit, the narrowed never-served helper. |
| `d5b8ad8b7` | The page, its words, its template, the module entry, the build's page entries, the row and the lists, the browser cases (work in progress). |
| `4906c485a` | **O1 (a), after its red**: GG2a's never-served test narrowed; `bundleRules.test.ts`'s production case rewritten; foundation's row count. |
| `69951e723` | The browser cases read only the case routes' calls. |
| `d2298e0b1` | The other row counts at 51; I20's window check taught page entries and plant-relative findings. |
| this commit | This report and its records. |

## The red runs and the green runs (all on this server, through `d246_ns.sh`)

**Red 1, before any of the page existed** (the words module and the logic moved aside; records in `GG2b_records/red-1-*.txt`):

```
REPO=~/away-spine bash ~/osprey-d246/d246_ns.sh npm exec --workspace apps/pages -- vitest run test/govuk/saved-view.test.ts
  -> Test Files 1 failed: the page's modules do not exist (no tests ran)
REPO=~/away-spine bash ~/osprey-d246/d246_ns.sh env ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 .venv/bin/python -m pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_saved_view_scenario.py
  -> 38 failed (no page module, no words module, no row)
```

**Red 2, O1** (`GG2b_records/red-2-o1-never-served.txt`): with the page built and before the narrowing, GG2a's
`budgetPageNotServed.test.ts` ("writes no entry for it, no file of it and no Sigma in any file") and `bundleRules.test.ts`'s production
case both failed on `modules/graph/saved-view.page.ts`. Then narrowed as O1 (a) words it.

**Green** (`GG2b_records/checks-green` and the files beside it):

| Command (through `d246_ns.sh`) | Result |
| --- | --- |
| `npm exec --workspace apps/pages -- vitest run test/govuk/saved-view.test.ts` | 16 of 16 |
| `TMPDIR=/tmp/plain npm test --workspace apps/pages` | 59 files, 1,253 of 1,253 (without the plain `TMPDIR`, the two known traversal probes fail as in every earlier away report: the wrapper's dot-named `TMPDIR`) |
| `npm run test:govuk --workspace apps/pages -- saved-view.spec.ts` | 18 of 18 (the page spec, `keyboard/saved-view.spec.ts` with `assertAllCovered`, `scripts-off/saved-view.spec.ts`), Chromium |
| `npm run test:csp --workspace apps/pages -- saved-view.spec.ts --project chromium` | 1 of 1. **WebKit was not run: it cannot launch on this server** (missing system libraries `libgtk-4`, `libgraphene-1.0`, `libx264`; no root to install them). |
| `npm run lint`, `npm run typecheck`, `node scripts/no_react_check.mjs`, `node scripts/version_isolation_check.mjs`, `ruff check .` | clean / PASS |
| the brief's pytest list, plus the boards and document scenario tests | 1,044 passed |
| `test_no_sigma_page_merges_in_the_window.py` | **1 failed, 17 passed** with the window open (the real tree mounts the page: by design until WS4b); **18 passed** with `VERSION_WINDOW.yaml` emptied as WS4b will empty it (scratch edit, restored) |

The perf spec (`test/perf/saved-view.spec.ts`, GV10, 50,000 / 250,000 through the real page and the forwarder, GG2a's CI gate) was
**written and not run**: speed is measured on the owner's Mac, never here.

## The planted faults (rule 15)

Each planted at its real call site, its case run, the file restored from git (`GG2b_records/plants.txt`; the runner and the plant list
are `GG2b_records/plant.py` and `plants_gg2b.json`). **All 18 red.**

| Case | Fault | Red? |
| --- | --- | --- |
| GV1 (browser) | the module never sets the ready value (and, in the spec itself, a selector for a value never set is never matched) | red |
| GV2 | a link's end not checked against the route's items | red |
| GV3 | the first 100 rows with no sentence | red |
| GV4 | the render keyed by the view, not the session (a cache by view id) | red |
| GV5 | a row drawn on the cap's page | red |
| GV6 | the sentence drawn from a page-side count | red |
| GV7 | the route's 404 body shown | red |
| GV8 | a 5xx read as an empty view; (browser) the module's failed read leaving a blank canvas | red, red |
| GV9 | `CaseView.shared` not asked | red |
| GV11 | the graph module loaded by the boards page | red |
| GV12 | an inline style in the page; (browser, Chromium) a style attribute written by the module | red, red |
| GV13 | `arrow-walk-backward`'s proof removed (`assertAllCovered` red); (browser) the arrow walk back going forward | red, red |
| GV14 | an item's id printed in a cell | red |
| GV15 | the page served by the Default tree too | red |
| GV16 | the budget page planted in `PAGES` (`budgetPageNotServed.test.ts`) | red |

Beside these, the scenario test has 29 planted cases of its own, and GV9 and GV16 plant every required field and every never-served
check inside their own cases.

## Questions, and what I chose (none is the owner's kind)

1. **Where the page's module lives.** The brief says `buildAssets` calls `buildDrawingModule` for each drawing module. Building the
   graph folder's `index.ts` into production would ship the perf harness's own bundle, which O1 (a) keeps unserved. **Chosen:** page
   entries, `modules/graph/<page>.page.ts`, built by `buildAssets` through `buildDrawingModule` (new `entries` and `clean` options);
   `index.ts` alone stays the harness's. GG2e1's live page adds its own `*.page.ts` and edits no shared file.
2. **Which 4xx is a refusal.** Boards treat every 4xx but 401 as the 404 page; the document page treats a 429 as 502. **Chosen:** the
   route's own refusals (404, and a 403 should one be added) are the 404 page; any other 4xx is "could not be read" (502), so a rate
   limit is never told as "this view does not exist".
3. **The keyboard proofs need a run folder** (`apps/provedActions.ts`): the GOV.UK Playwright config had no `globalSetup`. **Chosen:** one
   line added to `test/govuk/playwright.config.ts`; it only names a new empty folder per run. This is the first `assertAllCovered` under
   `apps/pages/test`.
4. **I20's check could not read a page entry**, and its planted cases assumed the real tree mounts no Sigma page, so they would have
   stayed red after WS4b shut the window. **Chosen:** `modules_of` reads `modules/*/*.page.ts`, and each planted case asks what its
   plant adds to its copy (`planted()`); the real-tree case is untouched and red now. Shown: red with the window open, the whole file
   green with it shut. **The Mac verifier should read this first** (below).
5. **The row counts.** Five tests pinned 50 rows (`test_functions_yaml.py`, `test_tree_parity.py`, the help and admin scenario tests,
   `foundation.test.ts`). All are 51 now. GG2f2 and GG4h also add rows: whichever merges second recounts (the drafts' INDEX says so).
6. **Saved places with no item, items with no place.** A layout key for an item not sent makes the body unreadable; an item with no
   saved place is drawn at the module's deterministic scatter (the route sends places "of those items alone").
7. **The canvas's height** is the one CSSOM write (`setCanvasHeight`, the named helper decision 3 asks for); the pattern note that should
   list it does not exist yet.

## What the Mac's verifier should look at first

1. **I20** (`tests/glass_trees/test_no_sigma_page_merges_in_the_window.py`): the two changes of question 4, and that the real-tree case
   is red now and only WS4b's shutting of the window turns it green. Nothing else should be read as permission to merge before WS4b.
2. **The production build now carries Sigma** in `saved-view.page-*.js` only: `budgetPageNotServed.test.ts` and `bundleRules.test.ts`
   as narrowed (O1 (a)), and `test/support/budgetPage.ts`.
3. **WebKit** for `test/csp/saved-view.spec.ts`, which this server cannot launch.
4. **The perf spec** on the Mac with `PAGES_PERF_GPU=1`, three runs: `npm run test:perf --workspace apps/pages -- saved-view.spec.ts`.
   It times navigation to ready through the real page, the forwarder and the strict reader at 50,000 / 250,000, so it measures more
   than GG2a's budget page did.
5. The keyboard semantics against the workspace canvas (`keyboard/saved-view.spec.ts` GK1 to GK11).

## Catch-up, 29 November 2026

GRAPH1 review (away review session, branch `catchup/graph`). Reviewed as one unit with GG2d to GG2g4; the unit report is
`GRAPH1_UNIT_REPORT.md` beside this file.

**Level with:** origin/main `7a256e323` (all ten parts merged in from `away/GG2g4`, which holds them all; conflicts and their resolution in
the unit report).

**Tests run** (all through `d246_ns.sh` at nice 19 from the worktree's `OspreyFlow_Core`; the unit's whole run, not only this part's):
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

1. *Behaviour.* None found in GG2b's own code beyond the words below.
   - **Open (nit):** `savedViewWords.ts:65`, `unnamed`, picks "An" by a vowel letter, so a type such as "User" reads "An User with no name".
2. *Security and access.* None found. The page makes one read as the person (`savedView.ts:104,112`) and trims nothing after it. GV4
   (two readers of different clearance; a planted cache keyed by view id is red) and GV7 (another's private view, another case's view, no
   level, another unit; the fixture refuses in the real route's order, `_authorized_at`, `app.py`) hold the read. `pageData | safe`
   (`saved-view.njk`) is safe because `savedView.ts` escapes `<`. No token or secret is printed, logged or drawn.
3. *Test gaps (backlog).*
   - The module's own `/v1` read of the view (the drawing) has one reader in the browser fixture (`savedViewServer.ts`); brief case 4's
     "each reader's canvas" is proved for the server's rows (GV4), not for the drawing's read. (Not kind 2: the Conduit gates the read and
     GV4/GV7 prove the gate; the page adds no filter of its own.)
   - "Drawn at the saved places" (case 1) is checked by counts only (`saved-view.spec.ts`); dropping `place` stays green.
   - GK9 and GK10 reach the zoom buttons with `.focus()`, not Tab.
   - Not run: the perf spec (no figure, no lease), WebKit for the CSP spec, an axe scan of `/cases/views`.
4. *Owner's questions.* GG2b's O1 is ruled (a) (`RULINGS.md`) and built so. GG2b also changed the I20 window check's planted cases
   (`planted()`), which its brief does not name; the check's docstring still says no tree mounts Sigma. **Q-GRAPH1-6** in the unit report
   (resolution: a resolved cluster shows as separate items with their same-as links in the saved view's canvas and Matrix).

**Event ends, cross-filter, histogram, first-seen:** it counts a view's links by their ends ("Links in view", From and To, over the
route's own filtered links); it reads no event record, no cross-filter, histogram or first-seen. Not held on the analytics leak.

**Once WS4b is on main:** `test_the_real_trees_hold_the_window` goes green (WS4b empties `VERSION_WINDOW.yaml`); nothing in GG2b's code
changes. The page keeps Sigma 4's own link labels and default picking, so its look will differ from WS4b's accepted workspace look.
