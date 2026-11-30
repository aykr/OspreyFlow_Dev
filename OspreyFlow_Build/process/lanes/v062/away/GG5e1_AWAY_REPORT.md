# GG5e1: away report (29 November 2026)

**State: built, with the owner's sites route amendment left as a diff beside this report, not applied.** It covers the page, the
upload through the page's own route, the four points, the grid and the plan over the map. Until the owner applies the diff, the case's
list of site plans cannot work against a real Conduit (see "What cannot be proved until the diff is applied").

Branch `away/GG5e1`. Its first commit is the owner's merge of `away/GG5d` (`430a63a36`), which brings in GG5b2's case map and GG5d1.
Brief: `slices/GG5e1.md` on `origin/main`, with the owner's answers of 27 November (`RULINGS.md` item 7: Q1 (a), Q2 (a) and Q3 (a)).
Every other question is the owner's standing (a). Every test ran through `~/osprey-d246/d246_ns.sh` at nice 19, from
`OspreyFlow_Core`, with `REPO` set to this worktree. No container was started. Synthetic data only: a depot yard's plan.

## For the owner first: the sites route amendment (Q2 (a); not applied)

- **The diff:** `GG5E1_SITES_ROUTE.diff`, beside this report.
  **sha256 `368a917e5f15aa35118e995443045e4cea75ddf5a4cdbb2f921a91a1e2e44454`**. `git apply --check` passes on this branch.
- **What it adds:**
  - `GET /v1/investigations/{id}/sites` (`list_sites`), behind `investigate` and the case's Viewer level;
  - `SiteStore.list_of_case`, which filters by `investigation_id` and the reader's `owning_unit` in its SQL (rule 3);
  - `SiteSummary` (`id`, `label`, `calibrated`, `grid_drawn`, never the image's key);
  - `list_sites` in `test_route_rights.py`'s table, and `list_sites` classified in `audit_section.py`'s kinds.
- **Its access case, written first:** tests/services/api/test_sites_list_access.py (in the diff, so not in the tree). It covers another unit's site,
  another case's site, a case the reader cannot see, no `investigate`, and a summary sent alone.
  - **Red** without the route: 4 failed and 1 passed. The four answered `405`; the one that passed was the "another case's site" case,
    which passed vacuously because a 405 names no site. Record: `GG5e1_records/red-route.log`.
  - **Green** with the diff applied in this tree, then taken out again: 21 passed (the access case, `test_sites_routes.py` and
    `test_audit_kinds.py`). Record: `GG5e1_records/green-route2.log`. `test_route_rights.py`'s table check passed. Its two live cases
    need a store and cannot run here.
- The tree on this branch does not carry the diff. `services/api` is unchanged.

## What was built

| Item | What | Where |
| --- | --- | --- |
| Rows | Scenario MP's site plan paragraph and MP49 to MP65. | `spec/08` |
| The page (Q4 (a)) | `/cases/sites?case=…` for the list and the upload; `/cases/sites?case=…&site=…` for one plan. It has its own row, `site-plans`, in `FUNCTIONS.yaml`, so the table now has 54 rows, updated in the six places that hold the count. The page answers GET and POST with `upload: true`, and is GOV.UK only. | `server/sitePlans.ts`, `server/views/sitePlansWords.ts`, `tree-govuk/site-plans.njk`, `pageList.ts`, `routes.yaml`, `FUNCTIONS.yaml` |
| The upload (Q1 (a)) | `readUploadForm` checks the token as the first part. In `beforeFiles` the page reads `GET /v1/me/rights`, so a reader without `edit_graph` is refused before any byte of the file is read. The file is held under the page service's own `uploadMaxBytes`, one file at most. Then one multipart `POST .../sites` with `label` and `image`, built by `conduit.ts`'s new `multipart` body (`FormData`), then a `303` to the plan. A 422 is "Only a PNG or JPEG picture can be a site plan." The forwarder is not changed. | `server/sitePlans.ts`, `server/conduit.ts` |
| The four points (Q5, Q7 (a)) | Four steps, one per corner in the stored order (top left, top right, bottom right, bottom left). Each step has an `<input type="image">` of the picture (out of the tab order) and two number fields; typed fields win over the image button's `pick.x`/`pick.y`, because a key press sends 0, 0. Each step also has a "latitude, longitude" field. Earlier steps are carried as hidden fields. After the fourth, `formsASimpleQuadrilateral` (`glass-shared`) must hold, or the page refuses in words and sends no `PATCH`; then one `PATCH` of the four. | the same |
| The grid (Q8 (a)) | Rows and columns, 1 to 50 each, checked by the page, then one `POST .../grid`. It is offered only once the points are set. The route's 422 is said in the page's words. | the same |
| Scripts off (Q9 (a)) | The picture as uploaded (`<img>`, read through the forwarder from the page's own origin). Once a grid is drawn, one SVG holds the same picture with the grid's lines over it (`stroke="currentColor"`; no stylesheet change). Then the table of the four points. | `tree-govuk/site-plans.njk` |
| Scripts on (Q9 (a)) | `modules/map/site-plan.page.ts`, a page entry of the map module. It uses MapLibre's `image` source at the four points over the basemap, with the picture's address on the page's own origin (never a `blob:`), and the grid's cells as lines from `computeGridCells` (`glass-shared`, I11). It reports the corners its source holds, read back from the map. | `modules/map/site-plan.page.ts` |
| Keyboard (rule 13) | The page's own `SITE_PLAN_ACTIONS`: `upload-a-site-plan-by-keyboard`, `place-a-control-point-by-keyboard` and `draw-the-grid-by-keyboard`. Each has a case, then `assertAllCovered`. | `test/govuk/keyboard/sites.spec.ts` |
| The fixture Conduit | `sitesConduit.ts` models the site routes and their refusals in order: the right first, then the case's or the site's gate, then the body. The picture is checked by its own bytes, a grid before points is a 422, and any shape of points is stored. A GET of `.../sites` answers 405 unless the amendment's route is modelled (`listRoute`). | `test/govuk/sitesConduit.ts`, `sitesServer.ts` |

## What cannot be proved until the diff is applied

1. **The list of a case's site plans against a real Conduit.** Today's Conduit has no `GET .../sites`: the path answers 405, because
   it has a POST. The page says "This service does not list a case's site plans yet." (MP65's first half, proved). The list itself
   (MP65's second half, MP63 on the list page, and the keyboard upload case, which starts from it) is proved only against the fixture's
   model of the amendment's route.
2. **That `list_of_case`'s SQL filters by unit.** The access case's fake answers as the SQL does and records that it was asked with
   the reader's principal. The SQL itself needs a live Postgres (`test_sites_store.py`'s place), which this session may not use.
3. **That the route is audited and right-gated in the running service.** This was shown only in the scratch tree while the diff was
   applied.

## Red, then green

- **Red** (`1381b22c2`): vitest `test/govuk/site-plans.test.ts` failed with "Test Files 1 failed" (no page module). Log:
  `~/osprey-d246/gg5/e1/red-vitest.log`.
- **Green:** `site-plans.test.ts` 14 of 14; `site-plans.spec.ts` 2 of 2 and `keyboard/sites.spec.ts` 4 of 4 (Chromium); the list gates
  (route pins, page lists, `FUNCTIONS.yaml`, tree parity, scenarios, pages setting, foundation, UI words, no client), 777 passed. The
  full run's results are below.

## Planted faults (rule 15): 18 of 18 red

Runner: `~/osprey-d246/gg5/b2/plants.py` with `~/osprey-d246/gg5/e1/plants.json`.

The file sent as JSON (MP49); the right not asked before the file (MP50); the 422's detail passed through, and the cap's bytes held
whole (MP51); this step's point sent first (MP53); the image button's 0, 0 over the typed pixel (MP54); the page's shape check left
out (MP55); the grid offered before the points, and the route's 422 shown raw (MP56); the bound left to the route (MP57); the grid
drawn only by the module (MP60); the route's 404 detail shown (MP61); a form offered without `edit_graph` (MP62); the site's id printed
(MP63); the list said as empty when the route is not there (MP65); the image source given the points mirrored (MP58); the picture read
from another origin (MP59); the grid's button out of the tab order (MP64).

**One plant first stayed green, and it found a fault:** the route's raw 422 for a grid on a plan with no points was not shown, but
neither was the page's own sentence for it, because the grid's problem was drawn only inside the grid's form, and that form is
hidden then. Fixed (`a refused grid's words are said on a plan with no points too`); the plant is now red.

## Built to (a), for the owner to confirm

1. **The page's keyboard ids are a list of the page service's own** (`SITE_PLAN_ACTIONS`), not a `glass-shared` registry. Every
   registry there must be proved by a workspace keyboard spec (`apps/workspace/keyboard/registryCoverage.test.ts`), and the workspace
   has no keyboard route for its wizard. GG5d's brief found the same for its boundary.
2. **A point on the map is placed by its "latitude, longitude" field alone, with scripts on as with scripts off.** GG5d's key route
   for placing a point on the map was not built (GG5d2 is not built), and pointer placing on the map was not built either. The field
   is keyboard-reachable, so rule 13 holds for the steps. This is Q6's (b), not its (a); the owner should say whether (a)'s pointer and
   key route is wanted in a later part.
3. **The points are not offered again once set.** Re-calibrating is out of the brief's scope.
4. **The upload's file name sent to the Conduit is fixed (`site-plan`)**, not the browser's, so nothing of the reader's machine goes on.

## Review: gaps in the tests

- WebKit was not run (it cannot launch on this server).
- MP58 checks that the picture is loaded into the image source and that the source holds the four corners in order. It does not read
  the drawn pixels.
- MP52 (no token as the first part) is the shared upload reader's rule (`upload.ts`, IS5a, with its own plants). No plant of it was
  made at this page.
- No case checks the 413 cap's words against a real browser upload; vitest does.
- **Q3 (a): a site carries no marking.** SE9j, the Conduit part that gives one, is on `origin/main` but not on this branch's base.
  When it is merged, this page's reads take its refusals; nothing here was built for it.

## Shared lists added to

`FUNCTIONS.yaml` (the new `site-plans` row, so 54 rows, in `test_functions_yaml.py`, `test_tree_parity.py` (twice),
`test_govuk_help_scenario.py` and `test_govuk_admin_people_scenario.py`), `pageList.ts`, `routes.yaml`, and the scenario test's rows.

## Of the owner's kind

- The sites route amendment diff above (Q2 (a)), not applied. It touches `services/api/app.py`, `services/api/sites.py`,
  `services/api/audit_section.py`, `tests/services/api/test_route_rights.py` and a new test file. No decision record is touched.

## The full run (`~/osprey-d246/gg5/e1/full.log`)

| Check | Result |
| --- | --- |
| `npm test --workspace apps/pages` | **first run: 4 files and 2 tests failed.** Three of the failures were this part's, all fixed (below). The others were the known 5-second timeouts under load (GV19, CS61). Each passed when run alone, with the machine's load average at about 12. After the fixes: the failing files plus this part's, 106 of 107; the one left was GV19's timeout, which was 12 of 12 when its file ran alone. |
| `npm test --workspace packages/glass-shared` | 525 passed |
| `npm test --workspace apps/workspace` | exit 0 |
| lint, typecheck, I1, I13, I20 | clean / PASS (typecheck again after the fixes: 0 errors) |
| `test:govuk`: the case map, the saved view, both keyboard specs, the site plans | 35 passed, Chromium |
| `test:csp` `map-module.spec.ts` | 5 passed |
| the pytest list, with `test_sites_routes.py`, the help and admin scenarios and `test_fonts_list.py` | 1,115 passed |
| `ruff check .` | clean |

**The three faults of this part that the full run found, all fixed:**
1. The service build's `glass-shared` stub did not declare `formsASimpleQuadrilateral`, so `buildLayout.test.ts` and
   `budgetPageNotServed.test.ts` could not build the service. It is now declared.
2. `bundleRules.test.ts`'s production case named the case map's entry and the worker alone. It now names the site plan's entry too.
3. `test/server/foundation.test.ts` held the row count at 53: a seventh place for it, which GG2f2's list of six did not name. It is
   now 54.

## Catch-up, 29 November 2026

Level with `origin/main` at `7a256e323` (merge of slice CO3m), on branch `catchup/map`, with the tip `away/GG5e2` (`30ac24ddf`) and the
finished GRAPH1 review `catchup/graph` (`4f9e3c677`, the graph spine this tip carries) merged in. Every test ran through
`~/osprey-d246/d246_ns.sh` at nice 19, with no container and no lease. The unit's report is `MAP1_UNIT_REPORT.md`.

- `npm test --workspace apps/pages`: 1,429 of 1,434. The 5 reds are not this part's: the two traversal probes (`foundation.test.ts`,
  `assetsTraversal.test.ts`), which fail the same way on a bare main in the namespace, and the 5 s timeouts under load in GV3, GV19
  and CS61. GV3 and GV19 passed with a 30 s timeout (28 of 28, `site-plans.test.ts` alongside).
- `npm test --workspace packages/glass-shared`: 525 passed. `test:govuk` (the case map, the saved view, both keyboard specs, the
  site plans): 42 passed. `test:csp map-module.spec.ts`: passed (Chromium). Typecheck and lint: clean.
- `OspreyFlow_Build/tests/glass_trees` with `test_sites_routes.py` and `test_pages_setting.py`: 2,521 passed, 24 skipped, 6 failed. The 6 are GRAPH1's own, carried in with the spine: the five glass-shared manifest guards that wait on Q-GRAPH1-4, and `test_no_sigma_page_merges_in_the_window.py`, which waits on WS4b. None is this part's.
- **Fixed in this part (`2b58c834c`): the upload never worked against today's Conduit.** Main's SE9j (ADR-010 Amendment 2) makes
  `marking` a required field of `POST .../sites` (422 `not_a_marking`). This page sent `label` and `image` only, and said every
  refusal as "Only a PNG or JPEG picture can be a site plan." The upload now offers `GET /v1/handling-scheme`'s classifications as
  radios and sends the one chosen. None chosen, or `not_a_marking`, is said as "Choose the site plan's marking.", and a `409` above the
  clearance or the ceiling is said in the page's words. The fixture Conduit models both refusals, and MP49 in `spec/08` says so.
  The keyboard case chooses the marking by Tab and Space. Red with the marking not sent: 3 failed
  (`GG5e1_records/catchup-red-no-marking.log`); green: 20 of 20 (`catchup-green-marking.log`).
- Fixed in this part (`b58e995a0`): `sitePlans.ts`'s `v1("map", "providers")` call, as in GG5b2; and the two main-side scenario
  tests now hold the functions file at 54 rows (GRAPH1 had moved them to 53).
- **The sites route diff (`GG5E1_SITES_ROUTE.diff`, sha256 `368a917e…4454`) still applies cleanly (`git apply --check`), but
  after SE9j it needs one change before it is applied:** `list_of_case` filters by unit alone, so it would list the labels of sites
  above the reader's clearance, which `get_authorized` now hides. See the unit report, "For the owner".
