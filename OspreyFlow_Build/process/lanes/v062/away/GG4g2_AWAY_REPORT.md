# GG4g2 away report: the pathfinder (B21) as a GOV.UK page, and lit on the live graph (29 November 2026, away build on the owner's word)

Branch `away/GG4g2`, made from `away/GG4g` at `5be313b6e` (which holds the owner's named bases, SE9l's audit fix among them: the
brief's "waits for SE-PF"). No other merge was made. Nothing was pushed, rebased or merged into `main`. Tests ran through
`REPO=/home/ospreyflow_build/away-extras2 bash ~/osprey-d246/d246_ns.sh` (`nice -n 19`) from `OspreyFlow_Core`. Synthetic data only.

Not edited: `OspreyFlow_Core/Makefile`, `.github/workflows/ci.yml`, `spec/06_DECISIONS.md`, `ADR_RESERVATIONS.md`, `osprey.yaml`, `data/`.
No decision record is needed, so **there is no diff for the owner**. No container was started or stopped.

**The lit half draws on the live graph (Sigma), so this part merges only after WS4b**, as the owner said. The page half draws nothing
with Sigma; the brief's split (GG4g2a page, GG4g2b lit) is available at the commit boundary below if the conductor wants the page sooner.

**State: built and green**, both halves. Scenario rows first and red, the tests first and red, each check red by a plant.

## What was built

- **`/cases/paths?case=…`** (`server/paths.ts`, `server/views/pathsWords.ts`, `tree-govuk/paths.njk`), its own row `pathfinder` (one
  page is one row, as GG2f2's pages; B21 moved to it from `graph-extras`, per GG4g's correction). A `GET` form in steps as Find
  connections': From and To by the case's suggest, *At most this many links* (1 to 8, 6 if empty) and *How many routes* (1 to 10, 1 if
  empty); one `POST …/paths` of exactly `{source, target, max_hops, k}`; the routes as a table (Route, Links, From, To), shortest first,
  and each route's steps under it (each item its name and type, each link its type). "The 3 shortest routes you asked for, over the
  case's data as you may see it: 2 found." / "No route of at most 4 links between them." Past the ceilings, or the same item twice: the
  page's own error summary and nothing sent. The route's 403: "Finding routes needs the right to investigate, which you do not hold."
  Explore and Find connections each link to it.
- **On the live graph** (`modules/graph/livePaths.ts`, wired in `live-graph.page.ts`; two dialogs and an alert dialog in
  `live-graph.njk`): *Find paths…* in the focused item's menu (every reader: it reads); To from a list of the graph's other items; one
  `POST /v1/investigations/{case}/paths` through the forwarder with the page's token (`max_hops` 6, `k` 3); the first route's items the
  graph holds are highlighted and every other item drawn quiet (`--border`, a token); *Next route* and *Previous route* move through that
  one answer with no second read; a route's item the graph does not hold is said ("1 of this route's items is not on the graph.") with
  *See the route as a table*, a link to the same route on the paths page, and is never drawn or added; Escape closes the routes (the
  drawing put back as it was) or the error, the focus back on the canvas.
- **The four ids** (`menu-item-find-paths`, `path-selector-cycles-highlighted-path`, `overlay-dismiss-pathfinder-result`,
  `overlay-dismiss-pathfinder-error`) left `NOT_OFFERED_LIVE_ACTIONS` and joined `OFFERED_LIVE_ACTIONS` as `PATH_LIVE_ACTIONS`; I7a's
  table reads the list as it is, so they left it there too. Each is proved end to end (LF1 to LF4) and `LK14`'s `assertAllCovered` holds
  them.
- **Scenario EX** gained EX23 to EX36 (EX36 is B21 run on the GOV.UK tree) and a paragraph; the scenario test holds the new page, its
  row and both new test files. **The row count is 55** in its six places.

## Red, then green

| What | Red | Green |
| --- | --- | --- |
| `test_govuk_explore_scenario.py` | `3ca001183`: `42 failed, 2 passed` | `44 passed` |
| `test/govuk/paths.test.ts`, `live-paths.test.ts` (new) | `110660970`: `Cannot find module '../../server/views/pathsWords.js'` and `'../../modules/graph/livePaths.js'` | `13 passed` (10 + 3) |
| `keyboard/live-graph.spec.ts` LF1 to LF4 (new) | `110660970`: all four red ("Find paths…" not in the menu) | the whole spec `62 passed` |

### The brief's table

| # | Test | The plant that shows it red |
| --- | --- | --- |
| 1 | EX23 | `from_name` in the body (`bodyProblems`); a step removed; the table emptied (EX32) |
| 2 | EX24 | a table added to a no-route answer (EX32) |
| 3 | EX25 | — (asserts nothing is sent and the summary's one line) |
| 4 | EX26 | — (asserts nothing is sent) |
| 5 | EX27 | the fixture finds no route through the hidden yard, as `PathBuilder`; the page is byte-identical to a graph without the yard; a cleared reader is shown it |
| 6 | EX28 | a hidden end and a missing one compared byte for byte, ids masked |
| 7 | EX29 | the 404 page compared byte for byte |
| 8 | EX30 | the 403 in words, with no table, match or name |
| 9 | EX33, LF1, LF2 | `live-paths.test.ts` asserts one read for Next and Previous; LF2 asserts the fixture saw one call |
| 10 | EX34, LF2 | the off-graph depot counted, never drawn (`data-drawn-items` stays 6) |
| 11 | EX35, LF3, LF4 | the drawing put back attribute for attribute after each route |
| 12 | EX31 | ids only in hidden fields and link queries; a short, misordered, over-long or broken answer is 502 |
| 13 | EX32, LF1 to LF4 | a caption removed, an inline style |
| 14 | the fixture | `exploreConduit.ts`'s `paths`: 401, 403 before the case, the case's 404, 422 past `max_hops` 8 or `k` 10, no route through what the reader may not see |

**Access control (rule 4):** EX27 (the hidden hop), EX28 (a hidden end), EX29 (the case), EX30 (the right); on the live page, LF1
asserts the yard above the reader's clearance is not in what is said.

## Files touched

- New: `server/paths.ts`, `server/views/pathsWords.ts`, `tree-govuk/paths.njk`, `modules/graph/livePaths.ts`,
  `test/govuk/paths.test.ts`, `test/govuk/live-paths.test.ts`.
- Edited: `modules/graph/live-graph.page.ts` (the hooks and the dialogs' wiring), `modules/graph/liveActions.ts` (the four ids),
  `tree-govuk/live-graph.njk`, `server/views/liveGraphWords.ts`; `explore.njk`, `connections.njk`, `server/connections.ts`,
  `server/views/exploreWords.ts` (the link to the new page; `Path.length` now drawn and held to the route's own count of links);
  `test/govuk/exploreConduit.ts` (the `paths` route), `exploreWorld.ts` (the hidden-hop case), `liveGraphServer.ts` (the paths
  fixture behind the live page), `keyboard/live-graph.spec.ts` (LF1 to LF4; LS5, below); the stop lists of `explore.test.ts`,
  `connections.test.ts` and `exploreServer.ts`; the six row counts.

**Shared lists added to:** `spec/08` (EX23 to EX36); `pageList.ts` and `routes.yaml` (one line each, last); `FUNCTIONS.yaml` (the
`pathfinder` row; B21 moved off `graph-extras`).

## Built to (a), for the owner to confirm

1. **Q1 (a), its own page;** and so its own row, `pathfinder` (the page registry refuses two pages with one id). The brief said
   `graph-extras` would gain B21: B21 is on the new row instead.
2. **`graph-extras`' route is left empty.** The brief says GG4g2 writes it as the row's last part; but starter questions and every
   *Add…* on Explore still wait for GG2f (GG4g's Q1 (a)), and `tree_parity.py` reads a route as the function whole. Writing it would claim
   more than is built. The owner may say otherwise.
3. **Q2 (a): a route is not put on the graph;** said and linked.
4. **To on the live page is chosen from the graph only.** "Or by name" is the paths page's (the link from an off-graph item, and the
   page itself); a by-name search inside the dialog was not built.
5. **"No form offered when the rights say so" (case 8) was not built:** the page checks no right of its own (decision 5), so the form
   shows and the route's 403 is said in words at the first match or find.
6. **Link types to follow** (`edge_types`, "optionally") are not offered: every type.
7. **The brief's `live-paths.spec.ts`** became `live-paths.test.ts` (the module's logic, vitest) and LF1 to LF4 in
   `keyboard/live-graph.spec.ts`: the four ids must be proved in the same run as `LK14`'s `assertAllCovered`, which a separate spec that
   runs after it alphabetically would not be.
8. **LS5 (GG2g1's) changed by one key:** the folded line is now one above End, since *Find paths…* is an entry every reader's item menu
   ends with.

## Found in the base (not this part's)

- **I7a's text scan (`apps/registryScan.ts`, `withoutComments`) reads `/*` inside a string as a comment's start.**
  `keyboard/live-graph.spec.ts:257` has `"**/v1/investigations/*/connection-strength"`; a later `*/` anywhere (here a regex `/.*/` this
  part first wrote in LF3) closed that "comment", and every `registerCovered` between went unread: the coverage test then reported 43
  ids "not proved". This part avoided the regex; the scan's fault stands, and a string can hide proofs from it (or, worse, a proof in a
  real comment could be read). For I7a's owner.
- GG4g's two (the PL8b import, fixed there; the spine's citations) stand.

## The fuller run

| Run | Result |
| --- | --- |
| `apps/pages` vitest, the whole suite | `1526 passed`, 7 failed: the sandbox's two traversal probes (as on `main`), and five 5 s timeouts under load (CS36, CS61, GV3, SP17, GV19), each a different set from run to run, as GG4g's report showed with this stream's files excluded |
| Every GOV.UK walk (`test/govuk` config, `keyboard/` and `scripts-off/`) | `164 passed` |
| `test/csp/live-graph.spec.ts` | Chromium passed; WebKit could not launch (not installed) |
| The scenario and list checks (`test_govuk_explore_scenario.py`, `test_govuk_live_graph_scenario.py`, `test_functions_yaml.py`, `test_tree_parity.py`, `test_route_pins.py`, `test_page_lists_merge.py`, the help and admin scenario tests, `test_pages_setting.py`, the words checks) | all passed but the explore scenario's page-name match, which this part then fixed (`paths.test.ts` is inside `live-paths.test.ts`); then `44 passed` |
| `npm run typecheck` | clean |

## Found after this report, and fixed here

- **A literal colour in the live pathfinder** (`live-graph.page.ts`: the quiet colour fell back to `#b1b4b6` when the token read
  empty). `test_design_css_location.py`'s and `test_design_tokens_location.py`'s drift check and `test_pages_foundation.py`'s word rule
  refused it, in a later part's fuller run of `tests/glass_trees/`. The quiet colour is now the token's alone, as GG3h's dimming takes
  it. The same fix is on the later branches' tip (`away/PL8c`); `away/GG4e2` and `away/GG2f1b`, cut before it, carry the literal.

## What I could not check

- WebKit: not installed for this account (the policy spec's WebKit case could not launch); Chromium only.
- A real Conduit and a real graph store: the hidden-hop rule is the fixture's model of `PathBuilder`, and the conformance case
  `test_unauthorised_path_length_matches_a_graph_without_the_hidden_hop` is the store's own proof.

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
- Fixed for this part: the row count is 56 in every place that pins it. Nothing else.
