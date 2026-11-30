State: READY at 806b879b2, level with origin/main 93bc1dd2f (16:45 UTC)

# GRAPH bundle (bundle/graph), 30 November 2026

Assembled on the server on the owner's word of 30 November 2026. The plan changed the same day: begin at once, without
waiting for GRAPH2 and MAP1 on main. Merge each into the bundle from origin/main when it lands, taking main's side
wherever the same lines differ.

## Units and parts, in order

1. **GRAPH2**, `catchup/graph2` at 407ecbca2 (GG3c, GG3e, I7a, the GG2g4 spine, GG2h2, GG2f3, GG3h, GG3i, SE9l).
   Merged as 6af1b0f62. One conflict, in `apps/pages/FUNCTIONS.yaml`, the GG2e1 row's scenario list: main had
   retired GW13 (GRAPH1b) and the branch still carried it. I kept main's line and appended GW99 to GW125.
   - **GRAPH2 landed on main** as 06ed4e316 ("merge: slice GRAPH2 (GG2)"), carrying the Mac's fixes. I merged
     origin/main in as a clean merge, and the bundle's tree was then main's exactly, with this report the only difference.
2. **EXT1**, `catchup/extras` at 71ae08509 (the reviewed map MAP1: GG5b1, GG5b2, GG5d, GG5e1, GG5e2; then GG4g,
   GG4g2, GG4e2, GG2f1b, PL8c, GG5f). Merged as eea2a9dc3. Six conflicts:
   - `apps/pages/FUNCTIONS.yaml`, the GG2e1 row: main's ids, then the branch's GW126 to GW136. No id is in
     main alone.
   - `apps/pages/server/types/glassShared.d.ts`: main's side was empty and the branch added the GG4g and PL8c
     declarations. I kept both; no name is declared twice.
   - `live-graph-{arrange,expand,groups,select}.spec.ts`: both sides had the same fix for GG3i's first-seen read,
     worded differently. I took main's side.
   - After EXT1: GOV.UK browser suite 329 passed; page service 95 files passed; workspace 419 files passed;
     harness a11y 34 passed; `tests/glass_trees` and the two link-check tests 2,225 passed (after the fix below).
3. **ASK2**, `catchup/ask` at 1a52d9b7e (GG4h, GG4i1, GG4i2, GG4i3, GA1f, GA1e). Merged as cf00525e1. There were 22
   conflicts. The append lists (spec/08, `glassShared.d.ts`, glass-shared `index.ts`, the citation allowlist) took
   main's entries, then the branch's. The ones that needed a decision:
   - **FUNCTIONS.yaml's row count**: main had 56 rows and ASK2 added `ownership`, so 57. That count is pinned in
     `test_functions_yaml.py`, `test_tree_parity.py` (twice), the admin-people, alert-queue, help and pack-trends
     scenario tests and `foundation.test.ts`; each is now 57. The merged file holds 57.
   - **`modules/graph/liveActions.ts`**: the live page now offers main's label, lit and path actions and GG4i3's
     `RESOLUTION_LIVE_ACTIONS`. `match-strictness-by-keyboard` and `overlay-dismiss-cluster-explain` left main's
     not-offered table, because GG4i3 now offers them.
   - **`modules/graph/live-graph.page.ts`**: an item's menu now runs pathfinder (GG4g2), then the suppression
     mark, then the group's explanation (GG4i3). Main's Labels, lit and playback block and GA1e's answer block are
     both kept. `liveLogic.ts`'s handle keeps both `tryAgain` (GG2f3) and `resync` (GG4i3); both are the same resync.
   - **`server/liveGraph.ts`**: I took GG4i3's shape (`conduitAs`, `drawPage`, the strictness POST) and carried main's
     parts into it: the GG3h window, which the GET checks before anything is opened and passes on as `drawn.window`;
     `caseId` in the view; the over-cap words (GG2f3); and the PL8c panel frame.
   - **`server/cases.ts`**: one rights read (main's), from which both *Add a file* (GG3e) and the Ownership link
     (GG4h) are worked out. ASK2's second read of `/v1/me/rights` was dropped.
   - **Templates**: in `live-graph.njk`, ASK2's explanation and Ranking sections come before main's in-flow Matrix
     (`matrix-view--in-flow`, the GRAPH2 fix). In `cases.njk`, the case page's links (timeline, explore,
     connections, *Add a file*), then the Ownership link.
   - **Tests**: `keyboard/live-graph.spec.ts` keeps main's LL, LT and LF cases, then RS16. `liveGraphServer.ts`
     carries the pathfinder fixture (GG4g2) beside the metrics, resolution and ask fixtures, with the options of both.
   - Before the gate: `npm run typecheck`, `npm run lint` and the page service's build are clean.
   - The ASK2 gate was stopped part-way by the owner's change of plan (see 4); `make ci` had run, red only for a bare
     citation in GA1e's report, fixed as d09463250 (ASK2).
4. **MAP1, from `origin/base-MAP1` at 21fa69c13** (the owner's change of 30 November: MAP1 will not land on main by
   itself, and the bundle carries the map as fitted on the Mac). Merged as 8d1986ac8. On lines where it differs from
   what `catchup/extras` gave, base-MAP1's side was taken:
   - `server/conduit.ts`: the Mac's multipart call with a deadline goes by `fetch` (EXT1's threw).
   - spec/08: the sites diff named in the Mac's words.
   - The Mac's MP64 `ControlOrMeta+A`, its pattern note and `setFrameSize.test.ts`, and its citations, all as committed
     there.
   - Two choices kept EXT1's side:
     - `case-map.page.ts`'s header names GG5f's graph over the map, and already has the Mac's citation fix.
     - **MP92/MP93:** the Mac's spec/08 keeps MAP1's round-two rows as duplicate ids MP20/MP21 "until a later release
       renumbers one pair". EXT1 had already renumbered them MP92/MP93, with its tests renamed to match. Taking the
       Mac's sentence would leave spec/08 describing ids its own table does not use. This is EXT1's Q-EXT1-2;
       see "For the owner".
   - The type file holds the same declarations on both sides, in a different order; I kept the bundle's.
   - **The owner's three Mac-review findings on the map**, each shown red first, nothing else changed for them:
     - **One** (598e46572): `server/sitePlans.ts`. The route's 422 `above_the_deployments_highest_marking` is now said
       as a marking refusal (`SITE_WORDS.markingAboveDeployment`), not "Only a PNG or JPEG picture can be a site
       plan". The fixture now refuses as `refuse_site_marking` does (after the clearance, before the case's ceiling).
       MP49's new case was red on the picture's words, then green.
     - **Two** (38155c7b8): `test/govuk/sitesConduit.ts`. Reading one site, and reading its image, refuses a site
       marked above the reader's clearance with the same 404 as a missing site (`SiteNotFoundError`, ADR-010
       Amendment 2). MP61's new case (a reader below the marking is not shown the site's page or its picture; one
       cleared for it is) was red, 200, then green.
     - **Three** (38155c7b8): the fixture models the case's ceiling (`cases[].ceiling`, 409 `above_the_ceiling`).
       MP49's new case (the page says it in words, never the route's detail) was red, 303, before the fixture
       modelled it. With the page's 409 branch planted out it was red, 502.
5. **BRD1**, `catchup/boards` at 6352db9c2 (its `BRD1_UNIT_REPORT.md` is there). Merged as bb494881f.
   - **Id collision:** EXT1's GG4e2 took BD56 to BD69 for the board module's rows, and BRD1 took BD56 to BD101 for
     matches, pictures and promotion. BRD1's run unbroken, so **GG4e2's fourteen rows are now BD102 to BD115**,
     everywhere GG4e2 names them: spec/08's rows, `board-module.test.ts`, `board-drag.spec.ts`,
     `keyboard/board-module.spec.ts`, one comment in `keyboard/boards.spec.ts`, the two module headers, the
     `drawing-boards` row of FUNCTIONS.yaml and `test_govuk_boards_scenario.py` (ids to BD115, `board-module.test.ts`
     for 102 and up, GG4e2's table after BRD1's).
   - `server/boards.ts`: BRD1's reads (matches, watches, me, pictures, promotions), then GG4e2's module data, given to
     the render beside BRD1's parts.
   - `server/conduit.ts`: the Mac's multipart body and BRD1's raw body (GG4f2) side by side; a raw body with a
     deadline is sent as bytes.
   - `boardsWords.ts`: BRD1's view fields, then GG4e2's module field and `BoardModuleData`.
   - The append lists (`glassShared.d.ts`, `boardsServer.ts`): both sides.
6. **PIC1**, `catchup/pics` at 8f04142c6 (its `PIC1_UNIT_REPORT.md` is there; it already carries ASK2 and GRAPH2,
   merged and reviewed there). Merged as a36d33a75.
   - **Id collision:** EXT1 holds GW126 to GW145 (GG2f1b's seeding, PL8c's frame), and PIC1 took GW126 to GW149
     for GG2h1's pictures and GG2h3's same-as decisions. **PIC1's twenty-four rows are now GW146 to GW169**,
     everywhere PIC1 names them: spec/08's rows, the `working-set` row of FUNCTIONS.yaml,
     `test_govuk_live_graph_scenario.py` (its picture ids 146 to 159, resolution ids 160 to 169, its table and three
     plants), `live-pictures.spec.ts`, `live-pictures.test.ts`, `live-resolution.spec.ts`, the two fixtures, four
     module headers and `keyboard/live-graph.spec.ts`. No other scenario's ids collide (checked row by row against
     main).
   - `modules/graph/liveActions.ts`: the live page offers the paths (GG4g2), pictures (GG2h1), resolution (GG4i3) and
     manual link and split (GG2h3) ids. The not-offered table lost the ids each side now offers.
   - `server/cases.ts`: PIC1's reviewed order. The rights are read last, once, for both *Add a file* and Ownership;
     the auto-merge had already moved the read there.
   - `server/liveGraph.ts`: PIC1 carries the window as I did (`drawn.window`); one copy kept, plus PL8c's frame.
   - `apps/pages/scripts/assets.mjs`: EXT1's allowance by package name (`drawingAllowed`, `bundledBy`) kept, and `graph` also
     takes `@sigma/node-image` (GG2h1). `DRAWING_MODULES` is `{ graph: ["sigma", "@sigma/node-image"], map:
     ["maplibre-gl", "sigma", "@sigma/layer-maplibre"] }`, and `bundleRules.test.ts` holds that. PIC1's second, identical
     `packageOf` was removed (a duplicate declaration broke the build).
   - `pageList.ts` and `tree-govuk/routes.yaml` each gained `timeline` twice, from the two sides' positions. The second
     was removed (a duplicate identifier broke the typecheck). No other append list holds a double.
   - `spec/06_DECISIONS.md` is unchanged from main. PIC1 kept it as main has it; ADR-152 decision 9's amendment for
     `@sigma/node-image` is the owner's to apply on main by hand, as PIC1's report says.

7. **origin/main at 8c645190e** (RULES1, the one-worker page-test setting for macOS, STUDIO1's record), merged after the
   restart of 30 November as 8b1353754. ASK2 (`catchup/ask` 1a52d9b7e) and PIC1 (`catchup/pics` 8f04142c6) were already in,
   tips unchanged. Main's macOS one-worker setting is kept as main has it. Conflicts:
   - **FUNCTIONS.yaml's row count**: main 61, the bundle 57; the merged file holds 65 (main's eight since its base, and
     GG5e1, GG4g, GG4g2, GG4h). Each pin is now 65: `test_functions_yaml.py`, `test_tree_parity.py` (twice), the
     admin-people, alert-queue, help, pack-trends and patterns scenario tests, `foundation.test.ts`.
   - **The routed-rows pins**: main stopped pinning the whole list of routed rows in each scenario test (each page's own
     test says its row). I took main's side in admin-people, alert-queue, boards, cases, document, help and pack-trends;
     `test_tree_parity.py`'s one full list is main's ten and then `panel-frames` (PL8c).
   - `glassShared.d.ts` and `primitives.css`: both sides, main's first.

8. **origin/main at 196be4600** (STUDIO1), merged as 5317c4717. Conflicts:
   - spec/08: the bundle's end of Scenario AC (AC58 to AC72) and Scenario MP against main's new Scenario DL, at the same
     place. The bundle's side comes first, then DL. With main's first, DL would split Scenario AC again (as 68cb730fb
     fixed once).
   - `test_tree_parity.py`: main stopped pinning the routed rows; its check taken, the count 65.
   - `test_functions_yaml.py`: panel frames keep the live graph's route (PL8c); the dataset map's route is main's (empty or
     `/studio/dataset-map`).
   - `bundleRules.test.ts`: the bundle's map-module case (GG5b2 and GG5e1's page entries and worker). Main's empty
     expectation predates the map pages, and its Map step template is under `modules/graph/`, which the case does not read.
   - `primitives.css`: both sides, main's first.

9. **origin/main at 93bc1dd2f**, which holds bc7dba0bd (ADR-141 Amendment 4, the owner's of 30 November), merged clean just
   before READY. It is docs only: `spec/06_DECISIONS.md`, `ADR_RESERVATIONS.md` and two process notes. After it:
   - The checks that read the decision log and citations: `product-tree-link-check`, `decision-log-publication-check` and
     `citation-check`. The last was red on this report's own bare citation of the page service's
     `apps/pages/scripts/build.mjs`, fixed as a53c3aec9.
   - `tests/glass_trees` with the link-check and core-stands-alone tests: 3,055 passed. The one red is main's fonts-list case,
     which passes (75 of 75) once the ignored `apps/pages/dist` is removed.
   - `ruff check .` passes; the protected files are untouched.

Moved to 0.7.1 and in neither branch, as the head text says: GG4i4a, GG4i4b, GG5c, GG5d2.

## Reds and fixes

- After GRAPH2, citation-check was red: `assets.mjs`, cited bare in spec/08 and two reports.
  Fixed as 990373269 (GRAPH2). Main's 94c45f7c6 made the same fix, so it merged away with origin/main.
- After GRAPH2, the tree walk in `test_maintainer_manifest.py` (three cases) was red. Main fixed it in 778adc250.
- After GRAPH2, the two 4,213-row page cases (GV3, GV19) and five workspace test files were red. That was load:
  on the EXT1 run all of them passed.
- After EXT1, `product-tree-link-check` (16) and `citation-check` (11) were red. Main's widened gates (5b0fce2fb)
  postdate EXT1's base. Fixed as 8a611f22f (EXT1):
  - spec/08 cites spec and test files from the Build folder's root, as the rest of spec/08 does (14 cells).
  - Two rows no longer name a `process/` file.
  - The page service's `assets.mjs` and `build.mjs` are cited by their full path.
  - The access test held in the owner's unapplied GG5e1 diff is allowlisted, with its reason.
- After EXT1, `packages/glass-shared/src/layout/setFrameSize.test.ts` was red: the map modules wrote CSSOM the
  pattern note did not list. base-MAP1 brought the Mac's answer (the map pages' `setMapHeight`, height only). GG5f's
  `style.position = "relative"` inside it stayed red against that. Fixed as 6713ee13e (EXT1): the position is
  `.case-map__map { position: relative; }` in `packages/design/primitives.css`. MP77 was red by 120 px with the rule
  planted out, and green with it; all 11 graph-over-map cases pass.
- After BRD1, `keyboard/registryCoverage.test.ts` case 7 was red: nearly every live-graph id read as "neither offered
  nor listed". The spec's `page.route("**/v1/investigations/*/connection-strength", …)` string holds `/*`, which the
  shared scan (`apps/registryScan.ts`'s `withoutComments`) reads as a comment's start, and it ate the file to the next
  `*/`. Main's copy passed only because a `*/` came soon after; the ASK2 merge moved it further away. PIC1 had already
  fixed it (5a8c7c761, a regular expression), and the PIC1 merge brought that in.
- After BRD1, BD98 timed out once at 5,013 ms under load; alone it passes in 4.2 s.
- After PIC1: a duplicate `packageOf` in `assets.mjs` and a duplicate `timelinePage` in `pageList.ts` and
  `routes.yaml`, fixed in the merge itself (see 6).
- After the origin/main merge: `glassShared.d.ts` lost GG4g's comment opener in the merge (typecheck red). Fixed as
  f61587388. `test_govuk_ownership_scenario.py` (ASK2, GG4h) still pinned the routed rows (six reds); it now holds only
  that Help keeps its route, as main's tests do (ASK2 fix after f61587388).
- After the origin/main merge, `make test`: `test_guides_no_client_words.py` and `test_user_guide_ask_items.py` read
  `apps/workspace/src/strength/words.ts` and `questions/AnswerActions.tsx`, whose words ASK2 (GG4i2, GA1e) moved to
  `packages/glass-shared` (`strength/words.ts`, `questions/answerActions.ts`). Each now reads the shared file. Fixed as
  49e01370f (ASK2).
- **The GOV.UK browser suite, RS20 and RS5 (ASK2's GG4i3 on EXT1's PL8c frame), red on every run.** A mouse could not
  press Match strictness: the live graph ran out of PL8c's flow frame and over every section after it, and the canvas's
  `sigma-mouse` layer took the click. In a flow frame the work area and the canvas kept `flex: 1 1 0; min-height: 0`, so
  the frame stayed at its 480 px floor while the graph inside was 1,806 px tall (measured in the browser). Fixed as
  9a7f13b41 (EXT1) in `packages/design/panelFrame.css`: a flow frame's work area and canvas are `flex: none`, so they take
  their content's height (the frame is now 1,808 px, and Match strictness starts below it). RS20 went from red to green
  on the change alone. RS5 then passed alone and in its file, red once more only in a 238-case batch under load. The
  frame's own keyboard spec passes (58).
- **RS5 (ASK2) after the frame fix: `connect ECONNRESET 127.0.0.1:<port>`** in every full suite run and every
  `--repeat-each=3`, though green alone. RS5 opened two browser contexts and never closed them. Their pages kept
  reconnecting after the test, and the fixture's port (chosen free, then freed) could be a later server's. Fixed as
  5b9041176 (ASK2): RS5 closes both contexts. `live-explain.spec.ts` went from 3 failed to 33 of 33 under
  `--repeat-each=3`.
- Load flakes seen once and green alone: PK8 and PK9 (`keyboard/patterns.spec.ts`), AC9 (`ask.test.ts`), CS38
  (`cases-new.test.ts`).
- **After origin/main 196be4600 (STUDIO1), `make test`: `test_govuk_case_map_scenario.py` (MAP1), 19 reds.** STUDIO1 added
  a second `## Scenario MP` to spec/08 (IS2d, *The proposed link types*, with its own MP1 onward), ahead of the case
  map's. The case map's test found the first. Fixed as f8cee39d6 (MAP1): the test finds its own section by its full
  heading (`## Scenario MP — A case's map`). The proposals' own test (`test_govuk_model_proposals_scenario.py`) is
  unchanged and passes; 45 of 45 in the two.
- After STUDIO1, `test_fonts_list.py::test_pages_loads_no_font_the_list_does_not_name_and_no_gds_transport` was red on
  `apps/pages/dist/fonts.json`. It is main's: `apps/pages/scripts/build.mjs` (GG5b1, on main) copies `packages/design/fonts.json`,
  which names GDS Transport, into `dist/`, and the check reads `apps/pages/dist`. It is red on any tree where the page
  service has been built before `make test`. Here, the page vitest step of the earlier run had built it; the first
  `make test`, run before any build, passed it. Not changed; see the backlog.
- After STUDIO1, the page vitest: MF25 (`map-template.test.ts`) and PD44 (`pipeline-preview-graph.test.ts`), STUDIO1's
  walks that refuse a Sigma import outside `modules/graph`, were red on `modules/map/case-map.page.ts`. GG5f (EXT1) lets
  the map module import Sigma (`DRAWING_MODULES` in `apps/pages/scripts/assets.mjs`). Fixed as 6707dfe12 (EXT1): both walks
  leave `modules/map` out as well; an import anywhere else is still found. Both, with BD26 and TL11, then passed (4 files).
- Load flakes after STUDIO1, green alone: BD26 (`boards-write.test.ts`), TL11 (`timeline.test.ts`), TK6
  (`keyboard/pack-trends.spec.ts`, 6 of 6).

## The one full gate, after STUDIO1 (5317c4717 and the fixes above)

- `make -k ci`: green but for the container targets (below). In it: mypy, no issues in 507 source files;
  `route-coverage-check`, 441 routes, no new drift; `test-file-coverage-check`, 1,383 test files, no new drift; harness
  a11y 34 passed.
- `make -k test`: green but for the container tests, the fonts-list case (main's) and the case-map test, then fixed
  (f8cee39d6). The JS parts: workspace, harness and glass-shared all passed.
- The page service's vitest: 171 of 177 files, then fixed or flaky as above; the traversal probes are skipped.
- The GOV.UK browser suite: 696 passed. The page service's keyboard suites: 81 and 507 passed, TK6 once (flaky).
- `ruff check .` from `OspreyFlow_Core` passes; `ruff format --check .` names only main's 64 files (see For the owner).

## Skipped (this server cannot run them)

- The container targets in `make ci`: the trivy image scans, `opentofu-check`, `chart-check` and `cp-policy-check`
  (helm in a container). D246 refuses every container.
- `client-name-check`.
- `tests/test_stack_lease.py::test_a_local_stack_never_reaches_the_server`: D246 sets `DOCKER_HOST` to its refusing
  socket, so the "host=local" assertion cannot hold here.
- The timing budgets and the darwin-only snapshots.
- In `make test`, the tests that run a container: `test_page_addresses_caddy.py` (40 errors), `test_gateway_token_reader_role.py`'s
  pinned-image case, `test_stack_lease.py`'s local-stack case.
- The page service's two traversal probes (`assetsTraversal.test.ts`, `foundation.test.ts`'s *probe is red*): red in the test
  namespace on every branch and on main (the RULES and ADMIN bundles say the same).
- harness-a11y needs `OSPREY_PORTS_SLOT` in a worktree; run with slot 23 inside the namespace, 34 passed.

## For the backlog

- `apps/registryScan.ts`'s `withoutComments` reads `/*` inside a string as a comment's start. Any spec with a glob
  route (`"**/x/*/y"`) silently hides the proofs after it from the keyboard coverage test. PIC1 fixed the one case
  by using a regular expression; the scan itself still has the fault.
- The sites fixture's list route (`GET …/sites`) does not filter by a site's marking, as the real one does in its
  `WHERE` (`services/api/sites.py`). Finding two asked for the reads of one site and its image only, so the list was
  left alone.
- Two units each took the next free scenario ids on their own branches (BD56 and up, GW126 and up). Two bundles
  renumbered after the fact. A reservation of row ids per part, like the ADR reservations, would stop the collision
  where it starts.
- `test_fonts_list.py`'s GDS Transport rule reads the built `apps/pages/dist/fonts.json`, which `build.mjs` copies
  whole from `packages/design/fonts.json` (GOV.UK entries included). `make test` is red after any `npm run build` of the
  page service, on main as here. Either the copy keeps only the `map-glyphs` entries, or the rule exempts that file.

## For the owner

- **Two scenarios are lettered MP in spec/08** since STUDIO1: the proposed link types (IS2d) and the case map (GG5b1 on,
  MAP1). Each numbers its rows from MP1, so MP1 to MP-something name two rows each. (a), recommended: re-letter one; the
  case map's rows are the more numerous (MP1 to MP93), so re-letter the proposals' few. (b): leave both, each test finding
  its own by the full heading, as the bundle now does.

- **MP92/MP93 or MP20/MP21 (EXT1's Q-EXT1-2).** The bundle keeps EXT1's renumbering of MAP1's two round-two rows to
  MP92 and MP93, with the tests renamed. (a), recommended: keep it; it is the "later renumbering" the Mac's own
  sentence expects, and spec/08 then names each row once. (b): restore the Mac's duplicate ids, which would mean
  renaming EXT1's tests back and two ids naming two rows each.
- **The renumberings in this bundle:** GG4e2's BD56–BD69 are now BD102–BD115, and PIC1's GW126–GW149 are now
  GW146–GW169. (a), recommended: keep them. (b): renumber the other side in each pair instead.
- ADR-152 decision 9's amendment for `@sigma/node-image` (GG2h1) is in the code, but not in `spec/06_DECISIONS.md` on
  main. PIC1's report leaves it for the owner's own hand, as before.
- **The formatter check (the owner's change two of 30 November).** From `OspreyFlow_Core`: `ruff check .` passes.
  `ruff format --check .` names 64 files, and every one is byte-identical to origin/main 196be4600; the bundle changes no
  Python file under `OspreyFlow_Core`. They are main's and were left as main has them: reformatting them here would touch
  files other bundles also carry. (a), recommended: one `style:` commit on main, `ruff format .` from `OspreyFlow_Core`,
  layout only. (b): this bundle carries that commit.
- **Scan-row files (change three):** the branch holds none that main does not (`process/lanes/v062/scan_rows/` matches
  origin/main), so none was taken out.
- **Tests that walk a folder (the owner's check three).** No test new to main walks a folder. The `ast.walk` calls in
  `test_govuk_case_map_scenario.py`, `test_govuk_ownership_scenario.py` and `test_govuk_patterns_scenario.py` walk a parsed
  source file, not a folder. The map tests' `mkdirSync`/`rmSync(…, { recursive: true })` make and remove their own scratch
  folders. One changed test (not new) walks a folder: `apps/pages/test/server/bundleRules.test.ts` reads every `.js` file
  of its own scratch build output (`readdirSync(outDir, { recursive: true })`), as it does on main.
- **Protected files (check one):** the branch changes none of the files and folders the merge refuses (the Core
  Makefile, `.github/`, `osprey.yaml`, Core's `data/`, `.claude/`, the slice line's scripts, `dial.yaml`, `accounts.yaml`,
  `live_step.yaml`, `resume.tsv`, `standing.tsv`, `scan_rows/`, `scan_map.tsv`), by `git diff --name-only origin/main`.

## Suggested acceptance tests for the conductor's row

The bundle's new test files (47; none names the Build folder), from `OspreyFlow_Core`:

- Page service, vitest: `npx vitest run --root apps/pages test/govuk/ask-actions.test.ts test/govuk/board-module.test.ts
  test/govuk/boards-matches.test.ts test/govuk/boards-pictures.test.ts test/govuk/boards-promote.test.ts
  test/govuk/case-map-graph.test.ts test/govuk/case-map.test.ts test/govuk/connections.test.ts test/govuk/explore.test.ts
  test/govuk/graph-seed.test.ts test/govuk/live-frame.test.ts test/govuk/live-metrics.test.ts test/govuk/live-paths.test.ts
  test/govuk/live-pictures.test.ts test/govuk/map-places.test.ts test/govuk/match-strictness.test.ts
  test/govuk/ownership.test.ts test/govuk/paths.test.ts test/govuk/patterns-ask.test.ts test/govuk/patterns.test.ts
  test/govuk/site-plans.test.ts test/govuk/view-resolution.test.ts`
- Page service, the GOV.UK browser suite: `cd apps/pages && npx playwright test --config test/govuk/playwright.config.ts
  board-drag case-map-graph case-map.spec live-explain live-graph-answer live-metrics.spec live-pictures.spec
  live-resolution site-plans.spec keyboard/board-module keyboard/case-map keyboard/explore keyboard/live-frame
  keyboard/live-metrics keyboard/ownership keyboard/patterns keyboard/sites scripts-off/explore scripts-off/live-metrics
  scripts-off/match-strictness scripts-off/ownership scripts-off/patterns`
- The shared package: `npx vitest run --root packages/glass-shared src/canvas/iconChoice.test.ts
  src/metrics/ranking.test.ts src/questions/answerActions.test.ts`
- The frame fix (9a7f13b41) is held by RS20 and RS5 in `live-explain.spec.ts` above, and by
  `keyboard/panel-frames.spec.ts` (`apps/pages/keyboard/playwright.config.ts`).
