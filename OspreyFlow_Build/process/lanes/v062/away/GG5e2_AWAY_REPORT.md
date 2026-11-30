# GG5e2: away report (29 November 2026)

**State: built, with its checks green and every planted fault red.** A site plan's map can be turned to the plan, set north up, turned
by 15°, and tilted at 30° and 60° or set flat. The turn is kept in the address and said in words with scripts off. No question here is
of the owner's kind.

Branch `away/GG5e2`. Its first commit is the owner's merge of `away/GG5e1` (`64e89f79e`), which brings in the site plans page. Brief:
`slices/GG5e2.md` on `origin/main`, with the owner's answer of 27 November (`RULINGS.md` item 8: Q1 (a), "written into `spec/02` §3.5
first"). Every other question is the owner's standing (a). Every test ran through `~/osprey-d246/d246_ns.sh` at nice 19, from
`OspreyFlow_Core`, with `REPO` set to this worktree. No container was started. Synthetic data only.

**It sits on GG5e1, whose sites route amendment is not applied.** Nothing in this part needs that route. A plan's page is reached by its
address, as GG5e1's report says.

## What was built

| Item | What | Where |
| --- | --- | --- |
| The spec first (Q1 (a); rule 11) | `spec/02` §3.5 gains "Rotation and pitch on a site plan's page", as its own commit (`e7e5a27cc`), before any test or code. | `spec/02_GLASS_FRONTEND.md` |
| Rows | Scenario MP's rotation and pitch paragraph and MP66 to MP76. | `spec/08` |
| `planBearing` (Q2 (a)) | A pure function in `glass-shared`. It takes the direction from the top-left to the top-right point on the ground (longitude scaled by the cosine of the latitude), turns it a quarter back, and gives whole degrees east of north, 0 to 359. A ring that runs anticlockwise, placed in mirror order, is answered `mirrored`. | `packages/glass-shared/src/site/planBearing.ts`, `index.ts` |
| The buttons (Q1, Q3 (a)) | Turn to the plan (not offered for a mirrored plan, which is said so), North up, Turn left 15°, Turn right 15°, Tilt 30°, Tilt 60° and Flat. Each is a `<button>` in the tab order and a keyboard action of the page's own `SITE_PLAN_ACTIONS` (`turn-to-the-plan-…`, `north-up-…`, `turn-left-and-right-…` and `tilt-by-keyboard`). MapLibre's own keys stay on. | `tree-govuk/site-plans.njk`, `server/views/sitePlansWords.ts` |
| The module | The buttons set MapLibre's bearing and pitch. The address keeps the page's own values (`&bearing=` 0 to 359, `&pitch=`), through `history.replaceState`. The container says the map's own values, read back from it (`data-bearing`, −180 to 180, and `data-pitch`), and the corners its image source holds after every turn. | `modules/map/site-plan.page.ts`, `modules/map/siteTurn.ts` |
| Scripts off (Q4 (a)) | "The top of this plan points 135° east of north." (or west; or "north", or "south"). | `server/views/sitePlansWords.ts` (`bearingSentence`), `server/sitePlans.ts` |
| The address (Q5 (a)) | `turnOf` reads `bearing` 0 to 359 and `pitch` 0 to 60, as whole numbers. Anything else is said ("That turn or tilt is not one the map can show…") and ignored; the map then opens north up and flat. | `server/views/sitePlansWords.ts`, `server/sitePlans.ts` |

## Red, then green

- The spec text was committed first (`e7e5a27cc`).
- **Red** (`5d65200ca`): vitest `site-plans.test.ts` showed 4 failed and 14 passed. MP71 to MP74 failed, because `planBearing` and
  the words did not exist; GG5e1's 14 cases passed. Log: `~/osprey-d246/gg5/e2/red-vitest.log`.
- **Green:**

| Check | Result |
| --- | --- |
| vitest `site-plans.test.ts` | 18 of 18 |
| `test:govuk` `site-plans.spec.ts`, `keyboard/sites.spec.ts` | 8 of 8; 5 of 5 |
| the full run (`~/osprey-d246/gg5/e2/full.log`): `test:govuk` over the case map, saved view, both keyboard specs and site plans | 42 passed |
| `test:csp` `map-module.spec.ts` | 5 passed |
| lint, typecheck, I1, I13, I20, `ruff` | clean / PASS |
| the pytest list | 1,115 passed |
| `npm test --workspace packages/glass-shared` | 525 passed |
| `npm test --workspace apps/pages` | 3 load timeouts in the full run. A rerun gave 1,376 of 1,377; the one failure was GV19's 5-second timeout, which passes alone (as in GG5b2's and GG5e1's reports). |
| `npm test --workspace apps/workspace` | failed in the full run, then 3,962 of 3,962 and the budget suite's 3 of 3 on a rerun. The failure was the timing budget under load, as in GG5b2's report. |

## Planted faults (rule 15): 11 of 11 red

Runner: `~/osprey-d246/gg5/b2/plants.py` with `~/osprey-d246/gg5/e2/plants.json`.

| Case | Fault |
| --- | --- |
| MP66 | the plan's bearing negated (225°, the plan upside down) |
| MP67 | North up leaving the bearing |
| MP68 | the bearing written −15 rather than wrapped to 345 |
| MP69 | a tilt the page does not offer (35°) |
| MP70 | the picture's corners recomputed after a turn |
| MP71 | east and west swapped in `planBearing` |
| MP72 | the winding not read |
| MP73 | no sentence with scripts off |
| MP74 | 400 passed to the map |
| MP75 | a turn button out of the tab order |
| MP76 | a style attribute set to turn a control |

**One gap found by planting:** the corners attribute was set once, at the first `idle`, so a turn that moved the picture's corners
afterwards would not have been seen. It is now recorded after every move (`fix(pages): … after every turn`), and MP70's plant is red.

## Built to (a), for the owner to confirm

1. **"Tilt at 0, 30, 60 and flat":** 0 and flat are the same pitch, so the page offers three tilt buttons: Tilt 30°, Tilt 60° and Flat.
2. **A plan pointing due south** is said as "The top of this plan points south." rather than "180° east of north".

## Review: gaps in the tests

- WebKit was not run (it cannot launch on this server).
- **Case 9** (the map page with the graph layer offers no turn or tilt) has no case, because GG5f does not exist yet. `spec/02` says it
  in words.
- MP70 reads the corners the image source holds after a turn and tilt. It does not project them to the screen and compare pixels.
- MapLibre's own Shift and arrow keys are left on but not tested (Q3 (a) makes the buttons the keyboard route).
- GG5d's boundary drawing, which the map's own arrow keys must not take while a boundary is drawn, is not built (GG5d2), so that
  interplay is not tested.

## Shared lists added to

`glass-shared`'s exports (`planBearing`), `server/types/glassShared.d.ts` (`planBearing`), the `site-plans` row of `FUNCTIONS.yaml`
(slice `GG5e1, GG5e2`; MP49 to MP76), the scenario test's site plan ids, and `SITE_PLAN_ACTIONS`.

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
- Fixed in this part: nothing. Its cases (MP66 to MP76) are in `site-plans.test.ts` and pass. **Its row's command names
  `test/govuk/site-plans-bearing.test.ts`, which does not exist: as written it exits 1, "No test files found".** This is left
  for the owner (the unit report).
