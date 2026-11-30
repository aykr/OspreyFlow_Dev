# GG5f away report: the graph drawn over the map on the GOV.UK case map (29 November 2026, away build on the owner's word)

Branch `away/GG5f`. It held only the skipped note of 29 November (`GG5f_AWAY_SKIPPED.md`, removed by this report). Its first commit merges
`away/GG5e2` (the map pages, now built), as the owner's exception (`1f74405d4`). `away/GG2g4` (the spine) was already contained
("Already up to date"). No other merge was made. Nothing was pushed, rebased or merged into `main`. Tests ran through
`REPO=/home/ospreyflow_build/away-extras2 bash ~/osprey-d246/d246_ns.sh` (`nice -n 19`) from `OspreyFlow_Core`. Synthetic data only:
depots, drivers, orders and the links between them.

Not edited: `Makefile`, `ci.yml`, `spec/06_DECISIONS.md`, `ADR_RESERVATIONS.md`, `osprey.yaml`, `data/`. **No diff for the owner.** No
container was started or stopped.

**State: built and green.** Two points were built otherwise than the brief's (a) says (below). **This part draws Sigma on a page, so it
merges only after WS4b.** The check that says so is red on this branch, as it should be: see "The window gate".

## What was built

- **The graph layer replaces GG5b's circles** (`modules/map/case-map.page.ts`; Q1 (a)).
  - Sigma 4 draws the view's located places as nodes, and the links between two places as edges.
  - `@sigma/layer-maplibre` 4.0.1 binds MapLibre beneath it in the same projection. The layer makes the map itself, non-interactive,
    from the module's own style (the basemap alone). So the package's default style address (`demotiles.maplibre.org`) is never asked
    for.
  - The camera is placed at the map's `load` from MapLibre's own `cameraForBounds`. This keeps GG5b2's and GG5d1's meanings: a chosen
    place at its zoom, otherwise the places' box with GG5b2's padding, otherwise the archive's own centre.
  - Each node takes its type's `--ch-*` token and each link `--border-strong`. Each token is read once from the page's own stylesheet.
- **`MAP_SIGMA_SETTINGS` in `packages/glass-shared/src/map/mapSigmaSettings.ts`** (Q2 (a)).
  - WS4b's three values, as plain data: screen-sized nodes, `zoomToSizeRatioFunction: () => 1`, labels from five pixels.
  - Given to Sigma in `options.settings`, where Sigma 4 reads them. It imports nothing from Sigma.
- **Readiness of both** (`data-graph-state="ready"`). It is given only after:
  1. Sigma has drawn a frame after the map's `load` (WS4b's fix: the layer follows Sigma only from then);
  2. the map has gone idle after that frame;
  3. Sigma has drawn again.

  GG5b1's `data-map-state` stays as it was. `mountMap`'s worker and readiness are split out as `prepareMap` and `watchReady`
  (`modules/map/index.ts`), so the layer's map shares them. `mountMap` itself behaves as before.
- **What the module reports on `#map`**, read by the tests, never a timer:
  - `data-graph-nodes`, `data-graph-links` and `data-drawn-places`;
  - `data-graph-offset`: the largest distance between a node where Sigma's camera puts it and MapLibre's projection of its place,
    read from the two cameras as they stand;
  - `data-node-size`;
  - `data-sigma-settings`, read back from the live renderer;
  - `data-node-colour` and `data-link-colour`;
  - `data-place-colours`: the pixel Sigma painted at the first place, read inside its frame;
  - `data-bearing`, `data-pitch`, `data-map-idle` and `data-sigma-drawn`.
- **WebGL 2 in words.** "This map needs a browser with WebGL 2." in the map's place, and the tables are whole.
- **North up and flat** (Q6 (a)). No turn or tilt is offered, and the page says "This map stays north up and flat…". The layer locks
  pitch and Sigma's rotation, and the module disables MapLibre's turning handlers too. Shift with an arrow does nothing.
- **By keyboard** (rule 13). The map's canvas is a stop. On it:
  - `]` and `[` step to the next and the previous place, centre the map on it and say its name in a live line (`#case-map-place`);
  - the arrows pan, and `+` and `-` zoom;
  - the zoom buttons drive Sigma's camera (the layer's map takes no input of its own).

  The page's own registry is `OFFERED_MAP_GRAPH_ACTIONS` (`server/views/caseMapWords.ts`), with two ids, each proved end to end, and an
  `assertAllCovered` case. They are not `MAP_VIEW_ACTIONS` ids, because the React Map view has no step between places and its walk
  holds that registry whole.
- **The links table, drawn on the server** (`tree-govuk/case-map.njk`, `caseMapWords.ts`'s `linksOf`, which uses the Matrix's own
  `linkRowsOf`; Q8 (a)).
  - It lists every link of the view, captioned "Links between places", with From / To / Link / On the map.
  - A link with an unlocated end says "One end has no map position." (rule 2: listed, never dropped).
  - It carries a link to the view's Matrix (`/cases/views?…#matrix-heading`).
  - The data block gains `links`: the places' indices only, never an id.
- **The scoped allow-list** (`apps/pages/scripts/assets.mjs`; Q4 (a)).
  - `packageOf` and `drawingAllowed` read a scoped import by its first two segments.
  - `DRAWING_MODULES.map` is exactly `["maplibre-gl", "sigma", "@sigma/layer-maplibre"]`.
  - `@sigma/node-image` is refused in words.
- **The pin and I20** (Q5 (a)).
  - `@sigma/layer-maplibre` is pinned exactly at `4.0.1` in `apps/pages`, installed offline from the npm cache with `@sigma/utils`
    4.0.0.
  - I20's check gains `BOUND`: a plugin bound to the renderer must reach the front end's **own copy** of `sigma` and `maplibre-gl`,
    not only the same version. The bundle would otherwise hold two renderers, which no version comparison can see.
- **`spec/02` §3.5** gains the page service's graph-layer paragraph. **`spec/08`** gains MP77 to MP91. MP20 and MP30 are reworded from
  circles to places, and MP20's citation follows.

## Built otherwise than (a), for the owner to confirm

1. **The allow-list lets in a named package's own declared dependency** (`bundledBy`, `apps/pages/scripts/assets.mjs`).
   - The cause: the scoped rule of Q4 (a), built exactly, refused the real build. `@sigma/layer-maplibre` itself imports
     `@sigma/utils`.
   - I did not add `@sigma/utils` to the named list. The brief says the list is exactly the three.
   - The rule instead: an import made from inside an allowed package's own folder, of a package that one declares in its
     `dependencies`, is that package's.
   - The same import from a page entry, or from any other file, is still refused. Both sides are tested (MP83, and a planted page entry
     importing `@sigma/utils`).
   - This widens what may be *bundled*, not who can see or change anything.
2. **`MAP_SIGMA_SETTINGS` "moved" without its workspace import** (Q2). WS4b is not merged, so `apps/workspace` on this base has no
   `MAP_SIGMA_SETTINGS` and still draws with the Sigma 3 port. The glass-shared file says WS4b's workspace file takes its import from
   here when it merges. Until then this is the only copy.

## Built to (a), for the owner to confirm

- **Q1 (a):** the graph replaces the circles. GG5b2's `placeLayers` and its three layer ids were then held only by their own test, so
  they are removed.
- **Q2 (a):** one set of settings in glass-shared (see point 2 above).
- **Q3 (a): not run.** The comparison's map scene waits on the owner's ruling on WS4b's question 1 (the look). MP86 checks each node's
  and link's token, read from the paint.
- **Q4 (a), Q5 (a), Q6 (a), Q8 (a):** as above.
- **Q7 (a): no gate. Figures, recorded.** The probe is `GG5f_records/measure_probe.spec.ts.txt`: Chromium, three runs each, in the
  wrapper's namespace on a shared machine with no dev stack and so no lease. It times from navigation to `data-graph-state="ready"`,
  and from an arrow key to the map's first move.

  | View | Ready from navigation | Arrow to first move |
  | --- | --- | --- |
  | 12 places, 9 links | 955–1,040 ms | 5–38 ms |
  | 500 places, 1,000 links | 1,949 ms (one run) | 30 ms |
  | 2,000 places, 4,000 links | 5,673–5,844 ms | 27–35 ms |

  - **A defect of my own, found by measuring:** the first build measured every node on every Sigma frame, and an arrow then took
    1,284 ms to move the map. It now measures once a move has stopped.
  - The readiness figure grows faster than the view does. I did not profile where that time goes (Sigma's labels, the server's render
    of a 2,000-row table, or the tiles), so it is a figure, not a diagnosis.

## Red, then green

| What | Red | Green |
| --- | --- | --- |
| The scenario census, `tests/glass_trees/test_govuk_case_map_scenario.py` | `13 failed, 19 passed` when the rows were written (`b1c16f01a`) | `32 passed` |
| `test/govuk/case-map-graph.test.ts` (vitest) | 8 of 9 failed (`734492039`) | 9 passed |
| `test/govuk/case-map-graph.spec.ts` (Chromium) | not built (no layer) | 11 passed; with `case-map.spec.ts` and `keyboard/case-map.spec.ts`, 66 of 66 at `--repeat-each 3`; MP77 and MP78, 24 of 24 at `--repeat-each 12` |
| I20's bound-plugin case, `test_same_drawing_versions.py` | red with the new check disabled at its call site | 32 passed |

Commands, from `OspreyFlow_Core`, each prefixed by `REPO=/home/ospreyflow_build/away-extras2 nice -n 19 bash ~/osprey-d246/d246_ns.sh`:
- `sh -c 'cd apps/pages && npx playwright test --config test/govuk/playwright.config.ts case-map-graph.spec.ts case-map.spec.ts keyboard/case-map.spec.ts site-plans.spec.ts --repeat-each 2'`: 60 passed;
- `sh -c 'cd apps/pages && npx vitest run test/govuk/case-map-graph.test.ts test/govuk/case-map.test.ts test/govuk/map-places.test.ts test/server/bundleRules.test.ts test/server/budgetPageNotServed.test.ts test/govuk/saved-view.test.ts'`: 72 passed;
- `.venv/bin/python -m pytest -c ../OspreyFlow_Build/pytest.ini -q -p no:cacheprovider ../OspreyFlow_Build/tests/glass_trees/test_govuk_case_map_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_same_drawing_versions.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_fonts_list.py`: 157 passed;
- `npx tsc --noEmit -p tsconfig.json` (the root typecheck, which holds `apps/pages`): 0 errors;
- `npx vitest run test/server` (the whole folder): 2 failed, both the namespace's traversal probes (below); everything else passed;
- `npx playwright test --config test/csp/playwright.config.ts map.spec.ts map-module.spec.ts`: 39 passed in Chromium; all 39 failures are WebKit, which is not installed for this account;
- `PYTHONPATH=../OspreyFlow_Build .venv/bin/python -m tools.design_check`, `tools.colour_drift_check`, `tools.ui_words_check`: each clean;
  `node ../OspreyFlow_Build/tools/licence_check.mjs`: 448 packages, all allowed (the layer and `@sigma/utils` are MIT);
- `npx vitest run` in `packages/glass-shared`: 525 passed.

### The planted faults (rule 15)

Each fault was planted at its real call site, its case was run, and the file was restored (`GG5f_records/plants.py`). **All 20 are red against `fdb0cf830`**, each run against that commit itself, each for its own reason:

| Row | The fault | Red because |
| --- | --- | --- |
| MP77 | the camera placed before the map's `load`, and no Sigma frame after it (WS4b's defect, replanted) | the graph is never ready (the map never follows Sigma; readiness is never given for it) |
| MP77b | the map's box not positioned | offset 119.91 px |
| MP77c | the offset read at the map's `idle` alone, before Sigma's post-load frame | offset 59.97 px |
| MP78 | `zoomToSizeRatioFunction` left to Sigma's default | node size 733.95 then 1,100.92 |
| MP79 | the settings at the top level of the constructor's options (WS4b's case 4) | the settings read back are Sigma's defaults |
| MP80 | the link with an unlocated end dropped from both | 10 rows, not 11 |
| MP81 | readiness on the map's `idle` alone | the marks at readiness are not both set |
| MP82 | no WebGL 2 check | the status is not the WebGL sentence |
| MP83 | today's first-segment rule | `@sigma/layer-maplibre` refused / `@sigma/node-image` let in |
| MP84 | `4.0.0` pinned | the pin is not 4.0.1 |
| MP85 | the map made without the page's style | four requests to another origin |
| MP86 | a link colour from another token | `#4d5051`, not `--border-strong`'s `#66696a` |
| MP87 | GG5e2's turn control on the page | `data-action="turn-left"` found |
| MP87b | Shift and an arrow turning the map | bearing 30 |
| MP88 | the links table drawn only by the module | no "Links between places" caption |
| MP89 | the render keyed by case and view, not the session | the lower reader served the higher's 11 links |
| MP90 | a view past the cap given the links and the map | `links` in the 409's data block |
| MP91 | no `]` key | the live line stays empty |
| MP91c | `]` names the place but does not centre the map | the centre is 0.012° off |
| MP91r | the step's case registers no proof | `assertAllCovered` names the id |

**Three plants passed green at first, and the tests were wrong, not the code:**
- MP81 read the marks after readiness, a frame late. It now records them at the moment readiness is given.
- MP87's bearing was written only in Sigma's frames, so a map turned on its own was not seen. It now follows the map's own moves.
- MP85 was red only by never becoming ready. It now holds the requests first.

**MP77's measure first healed the fault it was measuring.** It forced a Sigma frame, and the layer synced the map inside that frame. It
now reads the offset from the two cameras without drawing a frame first. **MP78 was flaky** (3.35 px, one run in twelve): the map went
idle after Sigma's last animation step but before Sigma drew the camera's final state. Each move is now measured inside Sigma's next
frame, in which the layer makes the map follow first.

## Faults found while building, and fixed here

- **The map's box.** `#map` was `position: static`, so the layer's absolutely placed map filled the 1280×720 window while Sigma drew in
  the 480 px box: every node was 120 px off and half were outside. The box is now positioned inside `setMapHeight`, the module's one
  named CSSOM helper (decision 3). No stylesheet on this base styles the case map's classes.
- **Tests that pinned the state GG5f was asked to change**, each brought to the new state and keeping its boundary:
  - `bundleRules.test.ts`:
    - naming the scope `@sigma` alone now allows none of its packages;
    - the map folder's allowance is what its own files import;
    - an `@sigma` package it does not name is refused;
    - the site plan's bundle carries no Sigma.
  - `test/support/budgetPage.ts` and `saved-view.test.ts` GV11: Sigma is allowed in the page bundles of a drawing module whose allowance
    names it (read from `DRAWING_MODULES`).
  - `case-map.test.ts` MP20: the data block's keys.
  - `case-map.spec.ts`:
    - MP30 waits for the graph's readiness;
    - MP31's two tab walks gain the Matrix link.
  - `assets.d.mts` declares the three new functions. `test_same_drawing_versions.py` gains the bound-plugin case.

## The window gate: red here, as it should be until WS4b

`tests/glass_trees/test_no_sigma_page_merges_in_the_window.py::test_the_real_trees_hold_the_window` was already red on the base, with 5
findings (the live graph's and the saved view's Sigma pages). GG5f adds 2:
- `tree-govuk/case-map.njk mounts the Sigma module modules/map/case-map.page.ts`;
- `server/caseMap.ts names the Sigma module modules/map/case-map.page.ts`.

While `VERSION_WINDOW.yaml` lists `sigma` (3.0.3 in the workspace against 4.0.6 here), no Sigma page merges. That is the brief's
"merged after WS4b" as a gate, and it goes green when WS4b closes the window.

## Found in the base, not fixed (for the owner)

- **The two traversal probes** (`test/server/assetsTraversal.test.ts`, `test/server/foundation.test.ts`) fail in this namespace. GG4d's
  and GG5a's reports measured them red on `origin/main` too.
- **`test_doc_citations_check`'s list** is the base's: report citations of `apps/pages/scripts/assets.mjs` and `apps/pages/scripts/build.mjs`, `communities.ts`,
  and others. Each of the 10 was there before GG5f, `case-map.page.ts:2`'s included (read at `1f74405d4`).
- **WebKit is not installed for this account**, so every browser figure here is Chromium's.

## Shared lists added to

- `spec/08_ACCEPTANCE_SCENARIOS.md`: MP77 to MP91, after MP76 (and MP20 and MP30 reworded).
- `apps/pages/FUNCTIONS.yaml`: `map-and-site-plans`' scenario gains MP77 to MP91.
- `apps/pages/scripts/assets.mjs`'s `DRAWING_MODULES.map`.
- `scripts/same_drawing_versions_check.mjs`'s new `BOUND`.
- `packages/glass-shared/src/index.ts`: one export, and one line in its header list.
- `spec/02` §3.5: one paragraph, after GG5e2's.

**Possible overlap:** WS4b's held `WS4B_WEBGL2.diff` also edits `spec/02`. I could not see whether it touches the same lines.

## Files touched

`apps/pages/`:
- `modules/map/case-map.page.ts`, `modules/map/index.ts`, `modules/map/caseMapLogic.ts`;
- `apps/pages/scripts/assets.mjs`, `scripts/assets.d.mts`;
- `server/caseMap.ts`, `server/views/caseMapWords.ts`, `tree-govuk/case-map.njk`;
- `package.json`, and the root `package-lock.json`;
- `test/govuk/`: `case-map-graph.test.ts`, `case-map-graph.spec.ts` and `caseMapGraphWorld.ts` (new), and `case-map.test.ts`,
  `case-map.spec.ts` and `saved-view.test.ts`;
- `test/server/bundleRules.test.ts` and `test/support/budgetPage.ts`.

`packages/glass-shared/src/map/mapSigmaSettings.ts` (new), `packages/glass-shared/src/index.ts`, and
`scripts/same_drawing_versions_check.mjs`.

`OspreyFlow_Build/`:
- `spec/02_GLASS_FRONTEND.md` and `spec/08_ACCEPTANCE_SCENARIOS.md`;
- `tests/glass_trees/test_govuk_case_map_scenario.py` and `test_same_drawing_versions.py`;
- `process/lanes/v062/away/GG5f_records/` (the plants and the measuring probe) and this report.

## Access control (rule 4)

GG5f adds no read and no write. The links come from the view's own read, which already sits behind the case's gate and the reader's
clearance. MP89 renders for two readers of different clearance and holds that each page's table and data block carry only that
reader's links. Its plant (a render shared by case and view) is red. The fixture that read refuses as GG2b's does. GG5f asks it for
nothing new, so there was no new refusal to model (rule 15's third example).

## Anything of the owner's kind

None touches a key, a secret or who can see or change anything. The two points above are built otherwise than (a). WS4b's two held
diffs (`spec/06`, `spec/02`, `ADR_RESERVATIONS.md`) are still the owner's to apply after WS4b merges. This part needs no decision record
of its own: decision 9's "a slice that draws allows it by name" is what Q4 (a) does.

## What I could not check

- **The look** (Q3), until the owner rules on WS4b's question 1.
- **WebKit and Firefox.**
- **A real Conduit and a real basemap.** Every read is the in-repo fixture's, and the basemap is the synthetic archive.
- **The workspace's import of `MAP_SIGMA_SETTINGS`**, until WS4b merges.
- **Where 2,000 places' readiness time goes.** Unprofiled.
- **The figures were not taken under a lease** (no dev stack was used). Other load on the machine at the time is unknown, so they are
  indications, not measurements of the thing alone.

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
- Fixed for this part: main's GG5b1 Mac rows (MP20 and MP21 there) became MP92 and MP93, after this part's MP77 to MP91, and their two tests were renamed. `test_govuk_case_map_scenario.py` counts MP77 to MP91 as this part's and MP92 and MP93 as GG5b1's, with a check that holds those two last (shown red twice). `test_same_drawing_versions.py`'s `level()` keeps `apps/pages`'s own `@sigma/layer-maplibre`, as the real tree has it, so the five fixture tests that plant a Sigma or MapLibre difference no longer reach the workspace's hoisted copy. The real I20 check passes. **This part's frozen acceptance row in `slices.tsv` names `test/govuk/map-graph-layer.spec.ts`, which does not exist**: the spec is `case-map-graph.spec.ts`. That row is the owner's (EXT1's report, For the owner).
