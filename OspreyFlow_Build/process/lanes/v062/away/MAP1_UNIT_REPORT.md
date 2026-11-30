# MAP1 — unit report (catch-up review, 29 November 2026)

An away REVIEW session on the server, working alone, on the owner's word of 29 November 2026. Branch `catchup/map`, made from
`origin/main` at `7a256e323` (still level at the last fetch). Merged in: the tip `away/GG5e2` (`30ac24ddf`, carrying the graph spine
GG2b to GG2g4) as `82bef6591`, then the finished GRAPH1 review `catchup/graph` (`4f9e3c677`) as `e66b2c66f`. GRAPH1's review fixes the
same spine against main's later guards, and MAP1 sits on top of it, so MAP1 merges cleanly after GRAPH1 (one conflict,
`glassShared.d.ts`, with both sides kept). Nothing pushed; `main` untouched. Every test ran through `~/osprey-d246/d246_ns.sh` at
nice 19 from `OspreyFlow_Core`, with no container and no lease.

## The parts, in order

1. GG5b1: the map module on the page service, ranged reads through the forwarder, the glyph route, the worker (`1d58e38d4`).
2. GG5b2: a case's map on the page service (`aab88ffb4`).
3. GG5d: the place search and the gazetteers. GG5d1 is built; GG5d2, the boundary, is not (`56a1df520`).
4. GG5e1: the site plans page, with the upload, four points, the grid and the plan over the map (`8a1643764`).
5. GG5e2: the site plan turned and tilted (`30ac24ddf`).

Five parts, so no split is needed. Each part's away report has its own "Catch-up, 29 November 2026" section.

**GG5c is not in this unit** (it moves to the next release). It sits in the chain between GG5b2 and GG5d, so its commits come in with
the tip, but they are docs only: `GG5c_AWAY_REPORT.md`, `GG5c_HIDDEN_END_CASE.diff` and `GG5c_records/`. No GG5c code ships, and its
diff is not applied.

## The acceptance commands (the union of the parts' rows in `slices.tsv`), and what was run

| Command | Result |
| --- | --- |
| `npm exec --workspace apps/pages -- vitest run test/server/forward-range.test.ts test/server/glyphs.test.ts` (GG5b1) | green, in the full run |
| `npm run test:csp --workspace apps/pages -- map-module.spec.ts` (GG5b1) | passed (Chromium) |
| `pytest … tests/glass_trees/test_fonts_list.py` (GG5b1) | passed, in the tree run |
| `vitest run test/govuk/case-map.test.ts` and `test:govuk -- case-map.spec.ts` (GG5b2) | green, and 42 of 42 in the `test:govuk` run below |
| `pytest … tests/glass_trees/test_govuk_case_map_scenario.py` (GG5b2) | passed, in the tree run |
| `vitest run test/govuk/map-places.test.ts test/govuk/map-boundary.test.ts` (GG5d) | 13 of 13. `map-boundary.test.ts` does not exist (GG5d2 is not built), and vitest skips the missing filter |
| `vitest run test/govuk/site-plans.test.ts` (GG5e1) | 20 of 20, after the fix below |
| `vitest run test/govuk/site-plans-bearing.test.ts` (GG5e2) | **exits 1: "No test files found".** GG5e2's cases are in `site-plans.test.ts` (MP66 to MP76) and pass. See "For the owner" |

The wider run:

| Check | Result |
| --- | --- |
| `npm test --workspace apps/pages` | 1,429 of 1,434. The 5 reds are not MAP1's. Two are the traversal probes (`foundation.test.ts`, `assetsTraversal.test.ts`), which fail the same way on a bare main in the namespace. Three are the 5 s timeouts under load in GV3, GV19 and CS61, at a load of about 12 on 16 cores. GV3 and GV19 took 5,020 ms and 5,031 ms, and passed with a 30 s timeout (28 of 28) |
| `npm test --workspace packages/glass-shared` | 525 passed |
| `npm test --workspace apps/workspace` | 3,962 of 3,962 unit tests, 411 files. Of the 3 budget cases, 1 is red: `MatrixView.budget.test.tsx` (the 2,500 ms first frame), the load red GRAPH1 recorded and the conductor ruled load, not the part (`RULINGS.md`, 29 November about 17:15). No measurement: no lease (rule 14) |
| `test:govuk`: `case-map.spec.ts`, `saved-view.spec.ts`, `keyboard/case-map.spec.ts`, `keyboard/sites.spec.ts`, `site-plans.spec.ts` | 42 passed (Chromium; the config has no named projects) |
| `test:csp map-module.spec.ts` | passed |
| `OspreyFlow_Build/tests/glass_trees` (all), with `tests/services/api/test_sites_routes.py` and `tests/harness/test_pages_setting.py` | 2,521 passed, 24 skipped, 6 failed. The 6 are GRAPH1's own, carried in with the spine: the five glass-shared manifest guards that wait on Q-GRAPH1-4, and `test_no_sigma_page_merges_in_the_window.py`, which waits on WS4b. None is MAP1's own; after this review's fixes the other 22 of the first run's 28 are green |
| typecheck, lint, `ruff check .` | clean, clean, "All checks passed!" |

WebKit was not run, as in every part: it cannot launch on this server.

## Fixed

1. **GG5e1: the site plan upload never worked against today's Conduit** (`2b58c834c`). Main's SE9j (ADR-010 Amendment 2) makes
   `marking` a required field of `POST /v1/investigations/{id}/sites`, and leaving it out gets 422 `not_a_marking`. GG5e1 was built
   before SE9j reached its base and sent `label` and `image` only. It also said every 422 as "Only a PNG or JPEG picture can be a site
   plan." So every upload failed, and failed in the wrong words. The fixture Conduit modelled the old route, so nothing was red. The
   fix:
   - the upload now offers `GET /v1/handling-scheme`'s classifications as radios and sends the one chosen;
   - none chosen, or `not_a_marking`, is said as "Choose the site plan's marking.";
   - a `409` above the reader's clearance or the case's ceiling is said in the page's words;
   - if the markings cannot be read, the upload is not offered, and the page says so in words;
   - the fixture Conduit models both refusals (rule 15), and MP49 in `spec/08` now says this;
   - the keyboard case (`keyboard/sites.spec.ts`) chooses the marking by Tab and Space.

   Red with the marking not sent: 3 failed. Green: 20 of 20. Both logs are in `GG5e1_records/catchup-*.log`.
2. **Count drift against main's later guards** (`b58e995a0`). `test_govuk_alert_queue_scenario.py` and
   `test_govuk_pack_trends_scenario.py` held `FUNCTIONS.yaml` at GRAPH1's 53 rows. GG5e1's `site-plans` makes 54; the other five places
   already held 54.
3. **A false old path** (`b58e995a0`). Main's `test_glass_shared_plain_clients.py` took GG5b2's and GG5e1's
   `v1("map", "providers")` route calls (the Conduit's `/v1/map/providers`) for the moved file `map/providers.ts`. The walk now skips a
   segment pair after `v1(`. A new case shows a route call is passed while the same segments written as a path are still found.
   The two real lines were its red.
4. **The merge of `catchup/graph`**: `glassShared.d.ts` conflicted. Both sides were kept: GRAPH1's re-wrapped comment and MAP1's map
   and site declarations.

## For the backlog

- GG5e1: the upload's marking is a free choice of the scheme's classifications. The page does not narrow the list to the reader's
  clearance or the case's ceiling; the Conduit refuses above them, and the page says so in words.
- GG5e1: no browser case uploads with a marking above the clearance; vitest covers it.
- GG5e1 and GG5e2: the site plan page does not show the site's own marking. The route returns it since SE9j, and nothing draws it.
- GG5d: GG5d2, the boundary, is not built (cases 12 to 15). Its row still names `map-boundary.test.ts`.
- GG5d: the place search's `limit` is never sent or tested. No browser case proves the map opens centred at zoom 13.
- GG5b1 and GG5b2: no case asserts that a label is drawn on the case map, and no case proves a worker's violations from its first line.
- GG5e2: case 9 (the map page with the graph layer offers no turn or tilt) has no test until GG5f exists.
- Every part: WebKit not run on this server. The perf and policy specs are owed to the Mac.
- Main's load-sensitive 5 s cases (GV3, GV19, CS61) fail under this server's load. A longer timeout, or a lighter fixture, would stop
  them hiding a real red.

## Access

- None today. Nothing in MAP1 lets a reader see or change what they must not. The site reads go through `get_authorized`, which since
  SE9j asks the marking beside the unit. The glyph route is served without a session on purpose: the same font bytes for everyone, as
  `/assets/pages/*` and the workspace's `/fonts/` already are (GG5b1's note).
- **If GG5e1's sites route diff is applied as written, it would leak:** its `SiteStore.list_of_case` filters by `investigation_id`
  and `owning_unit` only. It would list the label of a site whose marking is above the reader's clearance, a site that every other
  site route hides (rule 3). It is listed under "For the owner".

## For the owner

1. **GG5e1's sites route diff**, `GG5E1_SITES_ROUTE.diff` (sha256 `368a917e5f15aa35118e995443045e4cea75ddf5a4cdbb2f921a91a1e2e44454`,
   unchanged; `git apply --check` passes on this branch). It adds `GET /v1/investigations/{id}/sites`, `SiteStore.list_of_case`,
   `SiteSummary`, the route-rights row, the audit kind and its access test. Until it is applied, the page says "This service does not
   list a case's site plans yet." **After SE9j it needs the marking in its `WHERE`:**
   - (a) **Recommended:** amend the diff before applying it. `list_of_case` also asks the site's marking against the reader's
     clearance (as `get_authorized` does, with a stored-before-marking site read as `unmarked_reads_as`). Add an access case
     "a site marked above the reader's clearance is not listed", shown red on the diff as it is.
   - (b) Apply it as written now and amend it later. This leaks the labels of sites above clearance in the meantime (not advised).
   - (c) Leave it unapplied for 0.7.0. The list stays "not available"; a plan is reached only from the address given at upload.
2. **GG5e2's row in `slices.tsv`** names `test/govuk/site-plans-bearing.test.ts`, which does not exist, so its acceptance command exits 1.
   - (a) **Recommended:** the row's test becomes `OspreyFlow_Core/apps/pages/test/govuk/site-plans.test.ts`, where MP66 to MP76 are.
   - (b) Move GG5e2's cases into their own `site-plans-bearing.test.ts` in a later round.
3. **GG5b1's `scan_map.tsv` change** (from its report, not applied; the line's guard keeps the file to the owner's hand). Append
   `,OspreyFlow_Core/scripts/fetch_basemap_glyphs.py` to `test_fonts_list.py`'s prefixes, and add its note.
   - (a) apply it; (b) leave it, so the scan map does not name the file that test reads.
4. **GG5e1's built-to-(a) items, for his confirmation:**
   - the page keeps its keyboard ids in a list of its own;
   - a point on the map is placed by the "latitude, longitude" field alone. That is Q6 (b): should the pointer and key route come in a
     later part?
   - the points are not offered again once set;
   - the file name sent to the Conduit is fixed.
   GG5e2's three tilt buttons and "points south", GG5d's two wordings and GG5b2's fourth read (`GET /v1/map/providers`) are the same
   kind of item. None holds a merge.
5. **The marking choice on the upload** (this review's fix, built to the plainest reading of ADR-010 Amendment 2):
   - (a) offer every classification and let the Conduit refuse above the clearance or ceiling, as built;
   - (b) narrow the radios to the reader's clearance and the case's ceiling. This needs a read the page does not have today.

## What the unit waits for

1. **GRAPH1 merged first.** MAP1 carries the graph spine, and GRAPH1's own waits are MAP1's too:
   - WS4b on main. `test_no_sigma_page_merges_in_the_window.py::test_the_real_trees_hold_the_window` is red by design until WS4b empties
     the window.
   - The owner's answer to Q-GRAPH1-4. The five glass-shared manifest guards are red until he confirms Louvain and `communities.ts` in
     glass-shared:
     - `test_glass_shared_admin_clients.py::test_no_new_dependency_was_added_to_the_package`;
     - `test_glass_shared_canvas_logic.py`'s two guards;
     - `test_glass_shared_case_clients.py::test_no_new_dependency_was_added_to_the_package`;
     - `test_glass_shared_leaves.py::test_the_manifest_lists_graphology_and_zustand_and_nothing_from_react`.
   - The other answers GRAPH1's report lists.
2. **The owner's word on GG5e1's sites route diff** (item 1 above). Without it, GG5e1 merges with its list "not available"; the
   upload, the points, the grid and the plan over the map all work.
3. **GG5e2's row in `slices.tsv`** (item 2 above), or the line's merge step runs a command that cannot pass.
4. GG5b1's ADR-152 Amendment 2 (Noto) is already on main, so it does not hold the merge.
