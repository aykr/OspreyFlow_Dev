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
3. **ASK2**, `catchup/ask`: pending.

Moved to 0.7.1 and in neither branch, as the head text says: GG4i4a, GG4i4b, GG5c, GG5d2.

## Reds and fixes

- After GRAPH2, citation-check was red: `scripts/assets.mjs` cited in spec/08 and two reports.
  Fixed as 990373269 (GRAPH2). Main's 94c45f7c6 made the same fix, so it merged away with origin/main.
- After GRAPH2, the tree walk in `test_maintainer_manifest.py` (three cases) was red. Main fixed it in 778adc250.
- After GRAPH2, the two 4,213-row page cases (GV3, GV19) and five workspace test files were red under load.
  This is being re-checked on the EXT1 run.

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
