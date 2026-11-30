# GG5d: away report (29 November 2026)

**State: GG5d1 is built, with its checks green and every planted fault red. GG5d2, the boundary, is not built.** The brief allows the
split: "if the builder's count passes 15 cases, split as GG5d1 the gazetteers and the place search, GG5d2 the boundary". It has 18
cases, so it was split. GG5d2 waits for its own session (see the end of this report).

Branch `away/GG5d`. Its first commit is the owner's merge of `away/GG5c` (`7398a353a`), which brings in GG5b2's case map and GG5c's
stop report. GG5d needs GG5b built, and GG5c only for the heat read after a boundary, so GG5c's stop does not hold it. Brief:
`slices/GG5d.md` on `origin/main`, read whole; every question is the owner's standing (a). Every test ran through
`~/osprey-d246/d246_ns.sh` at nice 19, from `OspreyFlow_Core`, with `REPO` set to this worktree. No container was started.
Synthetic data only: depots, deliveries and regions.

## What was built (GG5d1)

| Item | What | Where |
| --- | --- | --- |
| Rows | Scenario MP's place-search and gazetteer paragraph, and MP35 to MP48, after GG5b2's rows. | `spec/08` |
| Place search (Q1 (a)) | A GET form on the map page (`&find=`). `searchOf` reads the query as `PlaceSearchRequest` does (stripped, 2 to 100 characters), so a query outside that is said in the page's words and not sent. Otherwise one `POST .../map/places` with `{"query": …}`, read strictly. Each place is shown by its name and its position in words, with "More places match: say more of the name." when `more` is set. Choosing a place is a link carrying its position and name (never its id) that opens the map centred on it at `PLACE_ZOOM`. A bad `at` is said and ignored. | `server/caseMap.ts` (`placesPart`), `server/views/mapPlacesWords.ts`, `tree-govuk/case-map.njk`, `modules/map/caseMapLogic.ts` (`cameraOf`), `modules/map/case-map.page.ts` |
| `PLACE_ZOOM` (I11) | Moved from the workspace's `MapView.tsx` into `glass-shared`. `MapView.tsx` now imports it. | `packages/glass-shared/src/map/geometries.ts`, `apps/workspace/src/map/MapView.tsx` |
| Gazetteers (Q2 to Q4 (a)) | Three more reads: `GET /v1/me/rights`, `.../map/gazetteers` and `.../datasets`. The list shows names, each added or not, and never a count. Add and Remove are POST forms with the anti-forgery token, offered only when the rights hold `run_pipelines`. Each is one `PUT` or `DELETE` to `/v1/datasets/{dataset}/gazetteers/{gazetteer}`, using the dataset id from the hidden field, then a `303` to the map page. That page says the route's `said` word for word, once (a session flash). A 403, 404 or 409 is said in the workspace's sentence; a 5xx or no answer is the 502 "could not be changed" page. The four empty states use the workspace's own words (`EMPTY_WORDS`, held to `MapControls.tsx` by MP44). | the same files; the page now answers `GET` and `POST` |
| The fixture Conduit | It models the five routes and their refusals in the real order: `investigate` before the case gate on the search, the 2-to-100 query as a 422, `run_pipelines` first on the change routes, a dataset not of the reader's unit as 404 `not_found`, a composite or drawing as 409, and another unit's gazetteer as the same 404 as none. | `test/govuk/caseMapConduit.ts` |
| Keyboard (rule 13) | `find-a-place-by-keyboard`, `add-a-gazetteer-by-keyboard` and `remove-a-gazetteer-by-keyboard` (`MAP_VIEW_ACTIONS`) each have a case that reaches the control with Tab and works it, plus `assertAllCovered`. No id was added to `MAP_VIEW_ACTIONS`. | `test/govuk/keyboard/case-map.spec.ts` |

**Changes to GG5b2's own tests** (each commented in place): the data block gains `centre`; the page answers GET and POST; MP25's read
list is the places' four, then GG5d1's three; MP31's Tab order gains the search field and Find.

## Red, then green

- **Red** (`61049cf93`): vitest `test/govuk/map-places.test.ts` failed with "Cannot find module '../../server/views/mapPlacesWords.js'".
  The scenario test gave "8 failed, 23 passed". Logs are in `~/osprey-d246/gg5/d/red-*.log`.
- **Green**, the full run (`~/osprey-d246/gg5/d/full.log`):

| Check | Result |
| --- | --- |
| `npm test --workspace apps/pages` | 68 files, 1,359 passed (this run had none of GG5b2's load timeouts) |
| `npm test --workspace packages/glass-shared` | 525 passed |
| `npm test --workspace apps/workspace` | exit 0 |
| lint, typecheck, I1, I13, I20 | clean / PASS |
| `test:govuk` `case-map.spec.ts`, `saved-view.spec.ts` and `keyboard/case-map.spec.ts` | 29 passed, Chromium |
| `test:csp` `map-module.spec.ts` | 5 passed |
| the brief's pytest list, with `test_fonts_list.py` | 1,104 passed |
| `ruff check .` | clean |

## Planted faults (rule 15): 16 of 16 red

Runner: `~/osprey-d246/gg5/b2/plants.py` with `~/osprey-d246/gg5/d/plants.json`.

The search posted twice (MP35); `find` sent in place of `query` (MP35); `more` dropped (MP36); a one-letter query sent (MP37); the
camera fitted to the view's places over the chosen one (MP38); a count of places in the list (MP39); the forms offered without
`run_pipelines` (MP40); the case's id sent as the dataset's (MP41); `said` dropped (MP42); the Conduit's detail shown for a refusal
(MP43); `drawn` read as not one source (MP44); `/cases/map` taken outside the anti-forgery check in `csrf.ts` (MP45); the search kept
by case and query rather than by session (MP46); a place's id printed (MP47); Add out of the tab order, and an offered id with no case
(MP48).

## Built to (a), for the owner to confirm

1. **The add's sentence.** The route sends `said` only for a removal. For an add, the page says "<name> is added: the place search
   offers its places." in its own words.
2. **A failed list or search is said in its own section.** The map and the table of places stay. A 403 on the list says "You may not
   see this case's gazetteers."
3. **The keyboard cases run with scripts off**, because the forms are plain HTML. With scripts on the same forms follow the map's
   stops, and MP31 proves that order.

## Review: gaps in the tests

- WebKit was not run (it cannot launch on this server).
- The place search's `limit` is never sent; the route's default of 10 is used. Nothing tests `limit`.
- No browser case proves that the map, opened from a found place's link, is drawn centred at zoom 13. The data block (MP38) and
  `cameraOf` are tested, and the module's `jumpTo` is not. I listed this gap rather than closing it.
- No live Conduit was used, and none could be.

## Shared lists added to

`FUNCTIONS.yaml` (the row's slice gains `GG5d1`, and its scenario gains MP35 to MP48), `glass-shared`'s exports (`PLACE_ZOOM`), and
`server/types/glassShared.d.ts`.

## GG5d2, the boundary: not built

Cases 12 to 15 and the boundary's part of case 18 were not built: drawing a boundary by pointer, by keyboard and by a form of points,
with the inside test (`pointInPolygon`) moved to `glass-shared`. Nothing is missing for it; it was split off by the brief's own rule
and not reached in this session. It needs, in its own round, the new registry id `draw-a-boundary-by-keyboard` in a page-service map
registry (Q5 (a)), which is not in `MAP_VIEW_ACTIONS`.

## Of the owner's kind

None.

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
- Fixed in this part: nothing. Its row's command (`map-places.test.ts map-boundary.test.ts`) passes 13 of 13, but only because
  vitest skips the missing `map-boundary.test.ts` (GG5d2, not built).
