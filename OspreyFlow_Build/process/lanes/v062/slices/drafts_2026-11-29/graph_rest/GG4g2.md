# Slice GG4g2 · GG4 · The pathfinder on the GOV.UK pages: from and to by name, the shortest routes as a table with each route's steps, and on the live graph a route lit and cycled (a draft)

**Status: a draft, not ruled.** Written 29 November 2026 by an away drafting session (branch `drafts/graph-rest`, read
from `origin/main` at `cb78fbec1` and a snapshot of `away/GG2g4`). No row in `slices.tsv`. **Size M.** Two halves: a
server-rendered page (no script, no Sigma) and the live page's lit half (Sigma). **The row merges after WS4b** for the
lit half; it splits cleanly at cutting (GG4g2a the page, GG4g2b the lit half) if the conductor wants the page earlier.
**It waits for the security part SE-PF (proposed SE9l)**, brief beside this one, the gap paper's order. **It closes the
`graph-extras` row** (the gap paper: "Closes the row: GG4g2").

## What it builds

1. **A page, `/cases/paths?case=…`** (stream X, beside GG4g's `/cases/explore` and `/cases/connections`), scripts off:
   - ***From*** and ***To*** chosen by name, by the case's own suggest (`POST …/suggest`), as GG4g's Find connections
     page chooses its ends (`slices/GG4g.md:36-37`, its question on names), in two steps: type a name, choose from what
     the suggest answers;
   - ***At most ‹n› links*** (1 to 8, default 6: `PathRequest.max_hops`, `packages/schemas/domain.py:705-706`) and
     ***How many routes*** (1 to 10, default 1: `k`, :711), and optionally the link types to follow (`edge_types`, the
     case's link types, as GG3d2 reads them);
   - one `POST /v1/investigations/{case}/paths` as the person; the answer **as a table, one row per route** (its length,
     its first and last items), and under each its steps in order (each item's name and type, each link's type). No
     route found: "No route of at most ‹n› links between them." **No count of anything not answered** (rule 3: the
     adapter finds no route through a hidden hop, so a reader cannot learn of one).
   - The page says the search is over the case's data as the reader may see it, and that `k` routes is the most asked
     for, never "all" ("The 3 shortest routes you asked for.": the route's result is bounded by `k` by construction,
     ADR-033's "THIRD", `domain.py:707-710`; no preview is needed).
2. **On the live page, scripts on** (the lit half): the node menu's ***Find paths…*** (`menu-item-find-paths`,
   `packages/glass-shared/src/keyboard/actionRegistry.ts:111-117`) with the focused node as *From* and a *To* chosen
   from the graph or by name; the module sends the same route through the forwarder and lights the first route's items
   that the store holds, dims the rest; ***Next route*** and ***Previous route*** (`path-selector-cycles-highlighted-path`);
   Escape closes the result (`overlay-dismiss-pathfinder-result`) or the error (`overlay-dismiss-pathfinder-error`). A
   route's item the graph does not hold is said, not drawn: "2 of this route's items are not on the graph. See the
   route as a table." with a link to the page above for the same ends.
3. **The four ids** leave the spine's `NOT_OFFERED_LIVE_ACTIONS` (given there to GG2f1, `modules/graph/liveActions.ts`,
   whose brief does not take them) and join I7a's table.
4. **`FUNCTIONS.yaml`'s `graph-extras` row**: its scenario list gains B21 (the pathfinder, `spec/08_ACCEPTANCE_SCENARIOS.md:572`)
   where GG4g's correction left it conditional (`slices/GG4g.md:142-143`), and its route is written (`/cases/explore`,
   as GG4g names it) since this is the row's last part.

## What it does not build

Find connections (GG4g); the Explore figures (GG4g); the audit row's case (SE-PF, the Conduit's); putting a route's
items on the graph (a backlog line: an add would be GG2f1b's pattern, `add-by-ids`); any Conduit change.

## What exists today (re-read; lines move)

- **The route** (`services/api/app.py:9268-9286`, `paths_route`): `require_right(INVESTIGATE)`, **Viewer**, `PathRequest`
  (`domain.py:698-712`; FastAPI refuses `max_hops` over 8 or `k` over 10 as 422, `tests/services/api/test_paths_route.py`'s
  ceiling case), answers `list[GraphPath]` (each with `nodes` and `edges`, as `test_paths_route.py:124-127` reads them).
  Scoped to the case's datasets by `get_principal` → `scope_to_case` (`app.py:2343-2350`). **Its audit row names no
  case**: SE-PF fixes that first.
- **Rule 3 in the adapter:** `PathBuilder` injects `has_access` on the source, every candidate edge and every
  intermediate vertex (`graph_arcadedb/builders.py:568-604`); the conformance case
  `test_unauthorised_path_length_matches_a_graph_without_the_hidden_hop` (`tests/conformance/graph_port/test_suite.py:3865`).
- **The workspace:** `apps/workspace/src/canvas/GlassCanvas.tsx:2806-2825`, `PathfinderOverlay.tsx`,
  `PathfinderErrorOverlay.tsx`.
- **B21** (`spec/08:572`, in Scenario B): "returns k-shortest paths through the Glass end to end".

## Acceptance (red before, green after)

Scenario **EX**'s pathfinder rows (GG4g's new scenario), written first, after its last, with B21 run on the GOV.UK tree
as its last row; `apps/pages/test/govuk/paths.test.ts` (vitest, the page) and `apps/pages/test/govuk/live-paths.spec.ts`
(Playwright, the lit half).

| # | Case | Expected | The planted fault that shows it red (rule 15) |
| --- | --- | --- | --- |
| 1 | From "Ada Volkov" to "Pier office" (synthetic), 6 links, 3 routes | one `POST …/paths` whose recorded body **equals** `{source, target, max_hops: 6, k: 3}`; three rows, shortest first, each with its steps | the names sent in the body |
| 2 | No route | the sentence; no table | an empty table |
| 3 | 9 links, or 11 routes, typed by hand | the page's own error summary; nothing sent | the route's 422 shown raw |
| 4 | From and To the same item | said; nothing sent | sent |
| 5 | **Access control (rule 4), the read, the hidden hop:** the fixture's graph has a shorter route through an item the reader may not see | the reader's page shows only the longer route, **its length the same as in a graph without the hidden item**, and nothing says a shorter one exists | a fixture that finds the hidden route and a page that filters it (the access control must be the route's, as rule 3 says, and the fixture models the adapter's refusal, rule 15) |
| 6 | **Access control, the ends:** an end the reader may not see, chosen by a hand-made id | the same answer as an id that does not exist (the route's own) | "hidden" said |
| 7 | **Access control, the case:** another unit's case, no level, a missing case | the one 404 page | — |
| 8 | **Access control, by right:** no `investigate` | the 403 in words; no form offered when the rights say so | — |
| 9 | The live page: *Find paths…* from a focused node | the same route through the forwarder; the first route lit; *Next route* lights the second | a second call for *Next route* |
| 10 | A route's item not on the graph | said in the sentence, with the link to the page; nothing drawn for it | a new item drawn from the answer |
| 11 | Escape on the result, on the error | each closes; focus back to the node | — |
| 12 | No internal id in the HTML or the live region | names only | an id as a step's fallback |
| 13 | Keyboard | the four ids end to end; the page's forms by keys alone | — |
| 14 | The fixture | refuses as the route does: 422 over the ceilings, 403 without `investigate`, 404 the case, **no route through an item the bearer may not see** | a fixture with one graph for every bearer |

## Where its scenario goes

Scenario EX (GG4g's) after its last row. B21 stays in Scenario B; EX's last row names it run on the GOV.UK tree.

## Files it edits in place, and the append-only lists it adds to

- In place: GG4g's explore and connections templates (one link each to the new page); the spine's live module (the
  menu item, the overlay) and `liveActions.ts`; `apps/pages/FUNCTIONS.yaml` (`graph-extras`: B21 and the route).
- New: `apps/pages/server/paths.ts`, `views/pathsWords.ts`, `tree-govuk/paths.njk`, `modules/graph/livePaths.ts`, the two
  tests, a fixture.
- Append-only: `pageList.ts`, `routes.yaml` (`/cases/paths`), EX's ids, I7a's table.

## What it waits for

**SE-PF (SE9l)** (the audit row names the case before a page makes path searches easy to run); **GG4g** (its pages and
scenario EX; cut, not built); GG2e1 and GG2f1a for the lit half; I7a; **merges after WS4b**.

## Questions (each answered (a); none is the owner's kind; SE-PF's are)

1. **Its own page or a part of Find connections.** (a) **Its own page**: the two routes answer different questions
   (ADR-116's connections by degree, ADR-033's k shortest paths) and B21 names the pathfinder alone. (b) One page with
   a choice: two answers' words on one page.
2. **Putting a route on the graph.** (a) **Not in this part**: said and linked, as above; a backlog line for an *Add
   this route to the graph* through `add-by-ids`. (b) Here: a write in a read part.

## Checks

The pages list below, with the explore and live graph scenario tests.

## Proposed slices.tsv row

```tsv
GG4g2	GG4	The pathfinder (B21) on the GOV.UK pages: /cases/paths?case=… with From and To by name, at most n links and k routes, each route's steps as a table, nothing said of what the reader may not see; on the live graph Find paths… lights a route and cycles them by keyboard; closes graph-extras; merges after WS4b and after SE-PF (the gap paper's GG4g2; draft drafts_2026-11-29/graph_rest)	SE9l,GG4g,GG2f1a,I7a,WS4b	2	lane/slice-GG4g2	full	OspreyFlow_Core/apps/pages/test/govuk/paths.test.ts,OspreyFlow_Core/apps/pages/test/govuk/live-paths.spec.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_explore_scenario.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/paths.test.ts && npm exec --workspace apps/pages -- playwright test --config test/govuk/playwright.config.ts test/govuk/live-paths.spec.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG4g2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_explore_scenario.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm test --workspace packages/glass-shared && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && node scripts/version_isolation_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG4g2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py ../OspreyFlow_Build/tests/test_doc_citations_check.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_explore_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_live_graph_scenario.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG4g2 uv run --frozen ruff check .
```
