State: RUNNING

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
- **Held for MAP1 on main, not fixed here:** after EXT1, `packages/glass-shared/src/layout/setFrameSize.test.ts`
  ("the CSSOM writes the pattern note lists") is red. `apps/pages/modules/map/case-map.page.ts` and `site-plan.page.ts`
  write `style.height` (and `style.position`), and the test excuses only the two graph modules' `setCanvasHeight`.
  The maps still draw; this is the pattern note's rule. MAP1 is landing from the Mac with its own fixes, and I take
  main's answer when it does.

## Skipped (this server cannot run them)

- The container targets in `make ci`: the trivy image scans, `opentofu-check`, `chart-check` and `cp-policy-check`
  (helm in a container). D246 refuses every container.
- `client-name-check`.
- `tests/test_stack_lease.py::test_a_local_stack_never_reaches_the_server`: D246 sets `DOCKER_HOST` to its refusing
  socket, so the "host=local" assertion cannot hold here.
- The timing budgets and the darwin-only snapshots.

## For the backlog

(none yet)

## Suggested acceptance tests for the conductor's row

(to follow)
