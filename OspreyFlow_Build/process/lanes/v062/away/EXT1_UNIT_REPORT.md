# EXT1 unit report: Explore, the pathfinder, board moves, Add from search, the live page's panel frame, and the graph over the map (30 November 2026)

This was an away review session on the server's build account. It worked alone, on the owner's word of 30 November 2026, under his fast rule of
29 November: only what stops an install, a start, an upgrade or a part doing its job holds a part.

- **Branch:** `catchup/extras`, made from `origin/main` and **level with `origin/main` at `d0027a2a4`** (merge of slice GRAPH1b).
- **Nothing pushed, and `main` untouched.**
- **How the tests ran:** through `~/osprey-d246/d246_ns.sh` at nice 19 from this worktree's `OspreyFlow_Core`, with `REPO` set. The
  environment was reinstalled (`npm ci`) from the merged lockfile.
- **Nothing else:** no container, no lease. Synthetic data only.
- **Files not edited:** `OspreyFlow_Core/Makefile`, `ci.yml`, `spec/06_DECISIONS.md`, `ADR_RESERVATIONS.md`, `osprey.yaml` and `data/`.

**In one line:** all six parts are in and every test of the unit is green, except four page-service reds that are not any part's: the
two traversal probes, and two 5 s timeouts under load. No access defect was found. One question holds a part mechanically: GG5f's frozen
acceptance row names a file that does not exist.

## 1. The parts, in order

| # | Part | Tip | Built on | What it is |
| --- | --- | --- | --- | --- |
| 0 | (base) `catchup/map` | `ebc8ffd7a` | MAP1's reviewed map (GG5b1 to GG5e2) | The map pages, which GG5f needs |
| 1 | GG4g | `5be313b6e` | `origin/main` `28979a5de` + base-GG3a, base-GG4e1, base-PL8b, `away/GG3i`, `away/SE9l` (the owner's exception) | `/cases/explore` and `/cases/connections`, read-only GOV.UK pages; a new `find-connections` row |
| 2 | GG4g2 | `7def3477c` | `away/GG4g` | `/cases/paths` (B21, its own `pathfinder` row), and *Find paths…* lit on the live graph (LF1 to LF4) |
| 3 | GG4e2 | `6d747d4e7` | `away/GG4g2` at `00f4b2663` | Moving a board's items by keys and by pointer (one `PUT …/layout` an item), and the link handle into GG4d's form |
| 4 | GG2f1b | `723525cca` | `away/GG4e2` | *Add to the case's graph* on a search hit: one `add-by-ids`, then `303` to the live page; the cap's page |
| 5 | PL8c | `34fc19a34` | `away/GG2f1b` | PL8b's panel frame on `/cases/graph`, with four empty side slots; `panel-frames` gets the route `/cases/graph` |
| 6 | GG5f | `7717b4332` | `away/GG5e2` + `away/GG2g4` | The graph drawn over the case map, with Sigma 4 through `@sigma/layer-maplibre` 4.0.1 |

That is six parts, so no split for size is needed. Each tip is an ancestor of this branch (`git merge-base --is-ancestor`).

**A smaller unit, if the map must wait.** Parts 1 to 5 need neither the map nor GG5f. Today they are merged here after the map, so a unit
of just those five would need a new branch: `origin/main`, then GG4g, GG4g2, GG4e2, GG2f1b and PL8c, with this branch's resolutions (§4
items 2 to 4, 7 and 8). I recommend against it. MAP1's remaining waits are two paperwork items (§7), not a code hold, so EXT1 can merge
whole as soon as the owner gives those.

## 2. How the branch was made

`git fetch origin`; already level with `origin/main`. Then each tip was merged in its own merge commit, in this order:

| Merged | Commit | Conflicts |
| --- | --- | --- |
| `catchup/map` | `3e8bdec23` | `spec/08` (Scenario MP and main's GA1b to GA1d), `assets.mjs`, `conduit.ts`, `GG5b1_AWAY_REPORT.md` |
| `away/GG4g` | `d2294dea8` | The function-count pins (×5), `FUNCTIONS.yaml`, `panel-frames.spec.ts`, `live-graph.page.ts`, `glassShared.d.ts` |
| `away/GG4g2` | `cdb017134` | The function-count pins (×5) |
| `away/GG4e2` | `b5f892c29` | None |
| `away/GG2f1b` | `9b2bfa47d` | `spec/08` SP1 and SP11, `test_govuk_search_scenario.py`, `FUNCTIONS.yaml` |
| `away/PL8c` | `200c845e3` | None |
| `away/GG5f` | `91a873251` | `spec/08` (MP rows, and GA1d's AC54 to AC57), `test_functions_yaml.py`, `glassShared.d.ts` |

Append-only lists kept both sides whole. Where the two sides were versions of the same change, main's was kept. In each case it is the
newer form: `namedLabel`, GW13 retired, and the `KNOWN_WITHOUT_SCENARIO` list as it has shrunk.

## 3. The acceptance commands (the union), and what was run

From `slices.tsv`. GG4g2, GG2f1b and PL8c have no row; their files come from their own reports. All commands run from the worktree's root.

```
# GG4g
cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/explore.test.ts test/govuk/connections.test.ts \
  && uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_explore_scenario.py
# GG4g2 (report)
cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/paths.test.ts test/govuk/live-paths.test.ts \
  && npm run test:govuk --workspace apps/pages -- keyboard/live-graph.spec.ts
# GG4e2
cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/board-module.test.ts test/govuk/keyboard/registryCoverage.test.ts \
  && npm run test:govuk --workspace apps/pages -- keyboard/board-module.spec.ts \
  && uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_boards_scenario.py
# GG2f1b (report)
cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/graph-seed.test.ts test/govuk/search.test.ts \
  && npm run test:govuk --workspace apps/pages -- live-graph-expand.spec.ts keyboard/search.spec.ts \
  && uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_live_graph_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_search_scenario.py
# PL8c (report)
cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/live-frame.test.ts \
  && npm run test:govuk --workspace apps/pages -- keyboard/live-frame.spec.ts \
  && uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_live_graph_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py
# GG5f (the row as frozen names test/govuk/map-graph-layer.spec.ts, which does not exist: §6 Q-EXT1-1; the spec built is this one)
cd OspreyFlow_Core && npm exec --workspace apps/pages -- playwright test --config test/govuk/playwright.config.ts case-map-graph.spec.ts
```

The `slices.tsv` rows set `ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/…`, the Mac's paths. Here
`.venv/bin/python -m pytest` stood in for `uv run`.

**Run on this branch** (every one in the namespace):

| What | Result |
| --- | --- |
| `npm run typecheck`; `eslint apps/pages packages/glass-shared` | clean |
| `npm test --workspace apps/pages` (every vitest file, the acceptance files among them) | 1,725 of 1,729: the traversal probes ×2 (red on bare main in the namespace), CS61 and GV19 (5 s timeouts under load; GV19, TL11, DR11 and EX17 each passed alone or in the earlier run) |
| The parts' GOV.UK specs: the 14 files named in each part's catch-up section, `case-map-graph.spec.ts` among them | 156 passed |
| `keyboard/playwright.config.ts` (the Default runner, `panel-frames.spec.ts`) | 81 passed |
| `test/csp` `map-module.spec.ts`, `map-module-empty-glyphs.spec.ts`, Chromium | 6 passed |
| `OspreyFlow_Build/tests/glass_trees`, all, `-n 4 --dist loadgroup` | **2,168 passed, 24 skipped, 0 failed** |

Not run: WebKit and Firefox (not installed for this account), the full `test:govuk` folder, and the page service's perf specs.

## 4. Fixed

1. **Scenario MP's numbers clashed three ways** (`3e8bdec23`, `91a873251`). Main's GG5b1 Mac rounds added MP20 and MP21 (the built glyph
   list, no glyph installed); the map's GG5b2 to GG5e2 hold MP20 to MP76, and GG5f holds MP77 to MP91. Main's two rows are now **MP92 and
   MP93**, with the status sentence saying so, and their tests are renamed (`buildLayout.test.ts`, `map-module-empty-glyphs.spec.ts`).
2. **`keyboard/playwright.config.ts` set `globalSetup` twice** after the GG4g merge (main's and base-PL8b's line). Strict TypeScript
   refuses a duplicate key, so the second copy was taken out (`d2294dea8`).
3. **`conduit.ts`:** main's GA1b `deadline` and the map's GG5e1 `multipart` are both kept. A call carrying both is refused in words, since
   the deadline path sends only a string (`3e8bdec23`).
4. **The function count is 56** (main's `site-plans`, GG4g's `find-connections`, GG4g2's `pathfinder`) in every pin: `test_functions_yaml`,
   `test_govuk_admin_people_scenario`, `test_govuk_help_scenario`, `test_tree_parity` (×3), `test_govuk_alert_queue_scenario`,
   `test_govuk_pack_trends_scenario`, and `foundation.test.ts` (×2).
5. **`test_govuk_case_map_scenario.py`** counted every row from MP77 up as GG5f's. MP92 and MP93 are now GG5b1's, with a check that holds
   them last. That check was shown red by moving MP93 up, and by taking it out (`ef872a39a`).
6. **`test_same_drawing_versions.py`: five fixture tests were red.** Its `level()` stripped `apps/pages`'s own pin of
   `@sigma/layer-maplibre` (GG5f's), so a planted Sigma or MapLibre difference reached the workspace's hoisted copy (WS4b's). GG5f's
   bound-plugin rule rightly refused that. `level()` now keeps the bound plugin, as the real tree has it. The real I20 check passes, and
   GG5f's own planted bound fault is still red (`ef872a39a`).
7. **`test_govuk_boards_scenario.py`'s "the stylesheet not built" plant** anchored on PL8b's base form of the line, which main does not
   have. It now plants at `join(DESIGN, "primitives.css")`, the build's real line (`ef872a39a`).
8. **`test_govuk_alert_queue_scenario.py`** pinned the routed rows to Help's and `/reports`. PL8c's `panel-frames` → `/cases/graph` (the
   owner's F2 (a)) is now among them (`ef872a39a`).

## 5. For the backlog

- `MAP_SIGMA_SETTINGS` exists twice: `apps/workspace/src/map/MapView.tsx` (WS4b) and `packages/glass-shared/src/map/mapSigmaSettings.ts`
  (GG5f). The workspace should import the shared one (GG5f's report expected this when WS4b merged).
- `package-lock.json` nests `sigma` 4.0.6 under `apps/pages` (from main) and now `@sigma/layer-maplibre` 4.0.1 and `@sigma/utils` too
  (GG5f), beside identical root copies. It installs and passes I20; `npm dedupe` would tidy it.
- I20's bound-plugin rule resolves a plugin from a front end that does not declare it. Today that is harmless; it may be worth limiting
  to declared plugins.
- `apps/registryScan.ts` (`withoutComments`) reads `/*` inside a string as a comment's start, so proofs can be hidden from I7a (GG4g2's report).
- Spine citations broken in `test_doc_citations_check.py` (GG4g's and GG5f's reports; not run here, outside glass_trees).
- The two traversal probes, red in the namespace on bare main; the 5 s vitest timeouts under load (CS61, GV3, GV19, TL11, DR11, EX17).
- GG5f's readiness time at 2,000 places (about 5.7 s) is unprofiled; its figures were taken without a lease.
- `server/views/livePanels.ts` is not in `.gitattributes`' union lists or `test_page_lists_merge.py` (PL8c's report).
- WebKit and Firefox were never run for any of the six parts.
- `test_upgrade_stamp.py` fails any run that crosses midnight UTC (GG5b1's report, carried in from main).

## 6. Access

Nothing found that lets someone see or change what they must not. Each part adds its reads and writes through the Conduit as the person,
and its fixtures model the routes' refusals.

Noted for the owner, and not defects:
- On GG4g's Find connections, a reader without the right to investigate sees the empty form; the route's 403 is said at the first match.
- On GG4e2, a creator without the right to draw is offered the move module, and the route's 403 puts each move back.

## 7. For the owner

- **Q-EXT1-1 (holds GG5f at the line's merge step):** GG5f's frozen acceptance row in `slices.tsv` names
  `OspreyFlow_Core/apps/pages/test/govuk/map-graph-layer.spec.ts`, which does not exist. The spec built is `test/govuk/case-map-graph.spec.ts`
  (MP77 to MP91), and it passes. **(a) Recommended:** change the row's files and command to `case-map-graph.spec.ts`. (b) Rename the spec
  to `map-graph-layer.spec.ts`; that also needs edits in `test_govuk_case_map_scenario.py`'s `GRAPH_TESTS` and spec/08's rows.
- **Q-EXT1-2:** confirm the MP renumbering. Main's GG5b1 rows MP20 and MP21 are now MP92 and MP93. (a) Recommended: keep it. (b)
  Renumber the map's rows instead, which means 72 rows and their tests.
- **Q-EXT1-3:** whether to merge EXT1 whole or split off parts 1 to 5 (§1). (a) Recommended: whole, after MAP1's two items below.
  (b) Cut EXT1a from `origin/main` now.
- **The parts' own "built to (a), for the owner to confirm" items stand, unanswered here:**
  - GG4g: paging words, "entities", the gate read.
  - GG4g2: `graph-extras`' route left empty; no by-name To on the live page; `edge_types` not offered.
  - GG4e2: Enter-Enter linking.
  - GG2f1b: the post is the search page's own; a level that cannot be read offers no form.
  - PL8c: **the frame flows with the page** (`panel-frames--flow`) rather than the brief's fixed canvas. Confirm, or ask for the
    inner-scroller form.
  - GG5f: `bundledBy` lets in a named package's declared dependency (`@sigma/utils`); Q3, the look, is not run until WS4b's question 1
    is ruled.
- **No diff is left for the owner** by any part or by this review.

## 8. What the unit waits for

1. **Q-EXT1-1**, the owner's word on GG5f's acceptance row. Until then the line's merge step runs a command that names a missing file.
2. **MAP1's two items** (`MAP1_UNIT_REPORT.md`): the owner's word on GG5e1's sites-route diff, which does not hold the code, and GG5e2's
   row in `slices.tsv`.
3. Nothing else. WS4b and GRAPH1 are on main, the Sigma window gate and the glass-shared guards are green on this branch, and no
   decision record is needed.
