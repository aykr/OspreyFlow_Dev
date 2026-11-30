# GG5b2: away report (29 November 2026)

**A saved view's places on a case map at `/cases/map?case=…&view=…`, GOV.UK tree only.** MapLibre draws the places as its own circles
over the page service's basemap, coloured by the ontology's channel tokens and named as the Matrix names them. A table of the same
places sits below the map and is whole with scripts off. The plain geometry steps move to `glass-shared`. Built on `away/GG5b2`, from
`away/GG5b1`, by an away session on the server's build account, working alone on the owner's word of 29 November 2026. Brief:
`slices/GG5b2.md` on `origin/main`. Every test ran through `~/osprey-d246/d246_ns.sh` at nice 19, with `REPO` set to this worktree
(`~/osprey-d246/gg5/t.sh`). No container was started. Synthetic data only: depots, suppliers, orders and deliveries.

**State: built. No stop, and no question of the owner's kind.** It merges after GG2b, so after WS4b. It draws nothing with Sigma.

This branch replaces the earlier stop report. That report said GG2b and GG2d were missing. Both are now in, through the owner's merge.

## The owner's merge (first commit)

`fb4cd0beb`: `away/GG2g4` was merged into `away/GG5b2`. GG2b and GG2d are both ancestors of `away/GG2g4` (checked with
`git merge-base --is-ancestor`). There was one conflict, in `buildDrawingModule`'s manifest in `apps/pages/scripts/assets.mjs`.
GG2g4 builds a manifest of every entry, and GG5b1 writes MapLibre's worker. Both were kept: the worker is written after the entries,
resolved from the module's first entry. So the production build, which builds each drawing module's `*.page.ts`, writes the map's
worker beside the case map's entry.

## What was built

| Item | What | Where |
| --- | --- | --- |
| Rows (step 1) | Scenario MP's case-map paragraph and rows MP20 to MP34, after GG5b1's MP1 to MP19. | `spec/08_ACCEPTANCE_SCENARIOS.md` |
| The lists (step 2) | The `map-and-site-plans` row gains slice `GG5b2`, MP20 to MP34 and the page's file. Its route stays empty until I8. One import and one `PAGES` line; `/cases/map` at the end of `routes.yaml`; `test_govuk_case_map_scenario` in `SCENARIO_TESTS`. | `FUNCTIONS.yaml`, `server/pageList.ts`, `tree-govuk/routes.yaml`, `tests/glass_trees/test_route_pins.py` |
| The move (step 3, I11) | `placeableTypes`, `geometryRefOf`, `locationGeometryRefs` and `polygonCentroid` now live in `glass-shared`, with behaviour unchanged. `locationGeometryRefs` takes a node list beside the `WorkingSetGraph`. `coordinatesFrom` is the resolve step, lifted out of `resolveNodeCoordinates`, which stays in the workspace and calls it. The workspace changes only its imports: `geometries.test.ts`, `App.tsx`, and `geometries.ts`, which now holds only the step that calls the Conduit. | `packages/glass-shared/src/map/geometries.ts`, `index.ts`; `apps/workspace/src/map/geometries.ts`, `.test.ts`, `App.tsx` |
| Server half (step 4) | `caseMapPage`: id `map-and-site-plans`, `/cases/map`, GET, `trees: ["govuk"]`. Its reads, once per render and as the person: the view (GG2b's strict `readOpened`), `GET /v1/ontology`, `GET /v1/map/providers`, and one `POST /v1/analytics/geometries` with the unique references (no call when there are none). `GeometryRecord` is read strictly. The data block holds places with no ids and no references. The table is drawn on the server. One 404 page covers every refusal. The cap is GG2b's three options. | `server/caseMap.ts`, `server/views/caseMapWords.ts`, `tree-govuk/case-map.njk` |
| Module half (step 5) | `modules/map/case-map.page.ts` is a page entry of the map module. It makes a ranged preflight of the basemap: a 404 is said as the page's words, and the header gives the archive's centre. It then uses `mountMap` with a circle layer and a label layer. Each circle's colour is its token's value from the page's stylesheet. The camera is fitted to the places, or left at the archive's centre when there are none. Its own zoom buttons are wired. It marks `data-drawn-places`, `data-place-colours` (the colour MapLibre painted), `data-centre` and `data-zoom`. Its pure parts are `caseMapLogic.ts`. | `modules/map/case-map.page.ts`, `modules/map/caseMapLogic.ts` |
| The service build | `server/types/glassShared.d.ts` declares the three geometry steps, because the compiled service is checked against that file. | `server/types/glassShared.d.ts` |

## Red, then green (commands from `OspreyFlow_Core`, each through `~/osprey-d246/gg5/t.sh`)

**Red** (`3001de1d4`, the tests written first; logs in `~/osprey-d246/gg5/b2/red-*.log`):
- `env TMPDIR=/tmp/plain npm exec --workspace apps/pages -- vitest run test/govuk/case-map.test.ts` failed with "Test Files 1 failed".
  No page or words module existed.
- `.venv/bin/python -m pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_case_map_scenario.py`
  gave "27 failed", with no page, words or row.

**Green:**

| Command | Result |
| --- | --- |
| vitest `test/govuk/case-map.test.ts` | 14 of 14 |
| pytest `test_govuk_case_map_scenario.py` | 27 of 27: 8 checks and 19 planted faults in its inputs, each red |
| `npm run test:govuk --workspace apps/pages -- case-map.spec.ts` | 7 of 7, Chromium |
| `npm test --workspace packages/glass-shared` | 525 of 525 |
| `npm test --workspace apps/workspace` | 3,962 of 3,962 in the unit suite. In the budget suite, `MatrixView.budget.test.tsx` "opens inside §5's first-frame budget" failed. That is a timing budget measured on this loaded server, outside this part's files; speed is the owner's Mac's to judge. |
| `npm test --workspace apps/pages` | 63 of 67 files passed. The failures were 5-second timeouts under load (GV3, GV19, CS61, DR11), a different set on each run, and each passed when its file ran alone (`case-views`, `document`, `saved-view` and `view-matrix`: 90 of 90 with the case map's). All are pages outside this part's code. |
| `npm run lint`, `npm run typecheck` | 0 errors |
| I1 `no_react_check.mjs`, I13 `version_isolation_check.mjs`, I20 `same_drawing_versions_check.mjs` | PASS. I13 reads `apps/pages maplibre-gl@6.19.0 sigma@4.0.6` and `glass-shared (no drawing library)` |
| `test:govuk` `case-map.spec.ts saved-view.spec.ts`; `test:csp` `map-module.spec.ts --project chromium` | 25 of 25; 5 of 5 |
| the brief's pytest list, with `test_fonts_list.py` | 1,098 passed and 2 failed, then fixed (see below); a rerun of both files: 76 of 76 |
| `ruff check .` | clean |

**Faults that the full run found in this part, all fixed (`6a07eb243`):**
1. The service build (`apps/pages/scripts/build.mjs` running `tsc` against `glassShared.d.ts`) failed. The stub did not declare the three steps.
   This turned `buildLayout.test.ts`, `budgetPageNotServed.test.ts` and the foundation test red.
2. `test_fonts_list.py` refused the module's style. The `glyphs` template was a template literal and `text-font` was a constant, and
   the gate can read neither. Both are now written as literals the gate reads (`GLYPH_SOURCE`, `["Noto Sans Regular"]`).
3. GG5b1's bundle case "leaves the map module out of the pages' own build" asserted the opposite of this part, as GG2a's did for GG2b.
   It is narrowed in the same way: the production build carries `modules/map/case-map.page.ts` and `modules/map/worker.js` alone,
   never `index.ts` as an entry, and MapLibre in no other file.

## The planted faults (rule 15), each at its real call site, run, then restored from git

Runner: `~/osprey-d246/gg5/b2/plants.py` with `plants.json`. **All 18 were red.**

| Case | Fault | Red |
| --- | --- | --- |
| MP20 (browser) | readiness on `styleimagemissing` (an event that never fires) | red: ready never reached |
| MP21 | the table's rows drawn only by the module (none on the server) | red |
| MP22 | every type treated as placeable | red: "Hale, Rowan" placed |
| MP23 | an unresolved reference set at 0, 0 | red |
| MP24 | the render cached by case and view, not by session | red: Casey served 12 |
| MP25 | a geometries call per node | red: 15 calls |
| MP26 (browser) | the local source's detail shown by the module | red |
| MP27 | an empty set's box `[[0,0],[0,0]]`; in the browser, fitBounds to it | red, red |
| MP28 | a table drawn on the cap's page | red |
| MP29 | the route's 404 body sent; the 403 read as unreadable | red, red |
| MP30 | `#b34917` in the circle paint (vitest); `#123456` in the browser | red, red |
| MP31 (browser) | `tabindex="-1"` on Zoom out | red |
| MP32 | the reference written into each place | red |
| MP33 | the workspace test importing the moved steps from `./geometries` | red |
| MP34 | `/cases/map` listed twice | red |

**The plants caught one gap in my own work.** The first MP30 browser plant used `#b34917`, which is the light theme's `--ch-ochre`,
and it stayed green. The case was reading the token, not the paint. The module now records the colour MapLibre evaluated for the first
circle (`46dc9ca77`), and the plant `#123456` is red. The plants ran before `6a07eb243`, whose changes touch only the glyph template's
spelling and test files. The page's own tests were rerun green after it.

## Built to (a), for the owner to confirm

1. **A fourth read, `GET /v1/map/providers`.** The brief names three reads, but the page cannot know the basemap's local source
   without it. The workspace makes the same read, it is deployment metadata (not audited, no right), and its failure leaves the map
   without a basemap while the table stays whole. Case 6's "exactly one of each" holds for each of the four.
2. **The basemap's preflight is the module's** (a ranged `bytes=0-126` read, as the workspace's `basemapAvailability.ts`). This is how
   case 7's "not built" is known, without the server reading the archive. The server never reads the local source.
3. **A reader without `investigate`** gets a 403 page: "Your role does not let you look up where places are, so no map or table of
   places is shown". The brief does not say what this reader should see. The Conduit refuses the geometries read, and the page never
   shows an empty map.
4. **The zoom buttons are the page's own GOV.UK buttons** calling `zoomIn` and `zoomOut`, not MapLibre's `NavigationControl`. The
   module ships no MapLibre stylesheet (GG5b1's gap), so MapLibre's own controls would draw unstyled. The map canvas is in the tab order
   after them, named "A map of the places in this view".
5. **The geometries read goes through the page service's own door** (`conduit.ts`) in `fetchGeometries`'s request shape. It does not
   call `fetchGeometries` itself, which takes a base address and bearer the page server does not hold that way.

## Review, as a stranger would read it: gaps in the tests

- **WebKit was not run.** Playwright's WebKit cannot launch on this server, as in GG5b1. The brief asks for both browsers.
- **The label layer's glyphs are served, but no case asserts that a label is drawn.** GG5b1's MP15 proves a label is drawn by the same
  route.
- **I2 on this page is checked only through the console's policy messages (MP20).** There is no `securitypolicyviolation` recorder like
  GG5a's.
- **The fixture Conduit's geometry filter** models the adapter's `AccessFilter` by clearance alone. Handling codes and units are not
  modelled.
- **The service-build stub** for the geometry steps is not held to the package by a type equality, because the stub's types are looser.
  It is held by the service build and by runs of the real functions.
- **I could not check** a real Conduit, ontology or geometries route, because no stack is allowed in this session.

## Shared lists added to

`FUNCTIONS.yaml` (the `map-and-site-plans` row), `server/pageList.ts`, `tree-govuk/routes.yaml`, `test_route_pins.py`'s
`SCENARIO_TESTS`, `glass-shared`'s `index.ts`, and `server/types/glassShared.d.ts`.

## Of the owner's kind

None. No change to `Makefile`, `ci.yml`, `spec/06` or `ADR_RESERVATIONS.md`.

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
- Fixed in this part: `caseMap.ts`'s `v1("map", "providers")` route call was taken for the moved `map/providers` file by main's
  old-path walk (`test_glass_shared_plain_clients.py`). The walk now skips a segment pair after `v1(`, with a case that a path
  written apart is still found (`b58e995a0`). `case-map.test.ts`, `case-map.spec.ts` and `test_govuk_case_map_scenario.py` are green.
