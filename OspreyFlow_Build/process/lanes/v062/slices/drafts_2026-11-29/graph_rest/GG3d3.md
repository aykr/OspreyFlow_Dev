# Slice GG3d3 · GG3 · A node's neighbourhood risk on the GOV.UK pages: one server-rendered page, reached from the live inspector and from a saved view's rows (a draft)

**Status: a draft, not ruled.** Written 29 November 2026 by an away drafting session (branch `drafts/graph-rest`, read
from `origin/main` at `cb78fbec1` and a snapshot of `away/GG2g4`, the graph spine built away). No row in `slices.tsv`.
**Size S to M.** Stream G2 ("on the live page"). **Its inspector link sits in GG3d1's panel on GG2e's live page, so it
merges after WS4b** (decision 9). **It closes the `inspector` row** (the gap paper: "GG3d3 closes the row"), once GG3d1,
GG3d2, GG2h1 (the picture) and IS2b1 (define a link type) are in, whichever merges last writes the row's route.

## Why it is a part of its own

GG3d1 gives risk to GG4h (`slices/GG3d1.md:41-42`, "Left for later: neighbourhood risk … behind `TRACE_OWNERSHIP`, the
Ownership view's right: GG4h"; question 8 (a), :99-103). **GG4h gives it back**: "`GET .../risk/{node_id}`
(neighbourhood risk …): the inspector's, not this place's" (`slices/GG4h.md:33`, :65, :135). No part owns it.

## What it builds

1. **One page, `/cases/risk?case=…&node=…`** (the query form, as every case page is), server-rendered, scripts off:
   - one `GET /v1/investigations/{case}/risk/{node}` as the person;
   - the node's name as the heading (from the answer's contributions and the target's own name: question 3);
   - the score, and the rule it was counted by in words from the answer's own fields: "Alerts in this case within
     ‹max_hops› links of it, each halved for every link (‹decay›), raised in the last ‹window_days› days, as at
     ‹as_of›." (`NeighbourhoodRisk`, `packages/schemas/domain.py:1983-1995`);
   - **a table of contributions**: each entity's name, how many links away, its contribution, and each alert's summary.
     **Never `node_id` or `alert_ids`** (rule 7). Each alert's summary links to the alert's own page if and when RM1c's
     page exists (stream L; not before: plain text until then);
   - the page says the figure is the reader's own: "Worked out from what you can see in this case. Others may see a
     different figure." (rule 3, in words).
2. **Reached from:** (i) the live inspector's node view (GG3d1's panel): a link *Neighbourhood risk*, opening this page
   (a new tab is not forced); (ii) each node row of a saved view's tables (GG2b): the same link. So the read works with
   scripts off (GG2e1's parity line: "every task of reading the graph can be done there").
3. **Offered only to a reader holding `trace_ownership`**, read from `GET /v1/me/rights` as `apps/pages/server/boards.ts:187-189`
   reads `draw_on_boards`; a reader without it sees no link, and a hand-typed address gets the route's 403 said in words.
4. **The keyboard id** `score-a-neighbourhoods-risk-by-keyboard` (`INSPECTOR_ACTIONS`,
   `packages/glass-shared/src/keyboard/actionRegistry.ts:852`) proved end to end: Tab to the link in the inspector,
   Enter, the page's table reached. I7a's table's `INSPECTOR_ACTIONS` row gains it.

## What it does not build

Strength explained (RM4, stream L); ownership and due diligence (GG4h); judgements (AE1); any Conduit change; any
change to how risk is computed.

## What exists today (re-read; lines move)

- **The route** (`services/api/app.py:15003-15037`): `require_right(TRACE_OWNERSHIP)` (:15005), `InvestigationViewerDep`
  (**Viewer**, :15009); "the case's alerts within two hops, halved per hop, counted for ninety days — read as the reader,
  never stored" (:15017-15018); audited `neighbourhood_risk` with the case and the node (:15029-15034). **409
  `neighbourhood_too_large`** with a sentence (handler :15039-15045), raised when more than `MAX_NEIGHBOURHOOD` entities
  lie within reach "not scored in part" (`services/api/risk.py:65-69`, rule 2).
- **Access control is below the Conduit's routes** (rule 3): the target is read `graph.get_node(node_id, reader)`
  (`risk.py:55`), a node the reader cannot see raising `NodeNotVisibleError` (:56-57); the neighbourhood by
  `graph.expand(…, reader)` (:58-60), so a hidden node is "neither counted nor travelled through" (:6-7); the alerts by
  `alert_queue.queue(…, reader)` (:75). The too-large count is of the reader's own expansion.
- **React:** `apps/workspace/src/inspector/NeighbourhoodRisk.tsx` (asked on demand by a button, :56; its two refusal
  sentences); `Inspector.tsx:85, :629`.

## Acceptance (red before, green after)

Scenario **IN**'s risk rows (GG3d1's inspector scenario, `test_govuk_inspector_scenario.py`), written first, after its
last; `apps/pages/test/govuk/risk.test.ts` (vitest, the real page service, a fixture Conduit), and one case in
`apps/pages/test/govuk/live-inspector.spec.ts` (GG3d1's) for the link.

| # | Case | Expected | The planted fault that shows it red (rule 15) |
| --- | --- | --- | --- |
| 1 | "Pier office" (synthetic) with two alerted neighbours | one `GET …/risk/{node}`; the score; the rule in words from the answer's own `max_hops`, `decay`, `window_days`, `as_of`; a table of two rows | the rule's figures written as constants (the answer's changed, the page's did not) |
| 2 | No contributions | "No alerts in this case near it." and the score 0 | an empty table |
| 3 | 409 `neighbourhood_too_large` | "Not scored: ‹the route's sentence›." and no figure (rule 2) | a figure of 0 |
| 4 | **Access control (rule 4), the read, by right:** a reader without `trace_ownership` | no link in the inspector or the view's rows; the address typed by hand: the 403 said "You need the right to trace ownership to see a neighbourhood's risk." | the link offered without reading the rights |
| 5 | **Access control, the case:** another unit's case, no level, a missing case | the one 404 page, words and status, as a path nothing serves | a 403 passed through |
| 6 | **Access control, the node:** a node the reader may not see | **the same 404 page** as a missing node and as case 5 (never "hidden"), so the page cannot tell a reader that the node exists | a "you may not see this" sentence |
| 7 | **Access control, per reader:** two readers of one case, one cleared to see a third alerted neighbour | each page shows only its reader's figure and rows; the fixture answers per bearer as the route does | one answer cached for both |
| 8 | No internal id in the HTML | no `node_id`, no `alert_ids`, anywhere but the page's own address | a contribution's `node_id` in a `data-` attribute |
| 9 | A malformed body (a field missing, a wrong type) | the "could not be read" page (a 502), never a part | a missing field read as 0 |
| 10 | Rights unread (the `me/rights` read fails) | no link offered, and the page says the rights could not be read, as GG4c's boards page does | the link offered |
| 11 | Keyboard | `score-a-neighbourhoods-risk-by-keyboard` end to end; the table's rows by Tab | — |
| 12 | The fixture | refuses as the route does: 403 `right_required` naming `trace_ownership` first, 404 for a case or node not held or not visible, the 409 with its sentence | a fixture that answers a Viewer without the right |

## Where its scenario goes

The inspector's scenario (GG3d1 names it; IN on its branch when built), after its last row. If GG3d1 has not merged
when this is built, it waits.

## Files it edits in place, and the append-only lists it adds to

- In place: GG3d1's inspector module (one link); GG2b's `savedView.ts` and its template (one link per node row, only for
  a holder of the right).
- New: `apps/pages/server/risk.ts`, `views/riskWords.ts`, `tree-govuk/risk.njk`, `risk.test.ts`, a fixture.
- Append-only: `pageList.ts`, `tree-govuk/routes.yaml` (`/cases/risk`), the inspector scenario's ids, I7a's table,
  `build.mjs`'s page-word list if the page has words in the module (none expected).

## What it waits for

GG3d1 (the inspector; cut, not built); GG2b (the view's rows); I7a; **merges after WS4b**.

## Questions for the owner

**R1 · Who may see a neighbourhood's risk** (the gap paper: "who may see risk is an access rule, the owner's", rule 3).
- **(a) Recommended: as the Conduit already decides, no new rule**: `trace_ownership` and a Viewer's level on the case,
  each reader's figure from their own visible graph. The page adds nothing and filters nothing; it only hides the link
  from a reader the route would refuse.
- (b) Narrower, for example Editor and above: a Conduit change and a decision record, for the owner to write.

## Questions (answered (a); not the owner's kind)

1. **A page of its own or a part of the inspector.** (a) **A page**, linked from both: it works with scripts off, and a
   score that takes a while to compute does not hold the live page. (b) An inspector part only: scripts on only.
2. **"Score again".** (a) **A reload of the page** (the route computes at each read, never stored). (b) A button: the
   same thing with a script.
3. **The heading's name.** (a) **The target's name, read by the same route** if the answer carries it; it does not
   (`NeighbourhoodRisk` has `node_id` and no name), so **the link carries the name the linking page already showed, in
   the query (`&name=`), said as "the item you chose"** and never trusted beyond the heading. (b) A read of one node:
   none exists (`slices/GG3d1.md`, "No HTTP read of one node").

## Checks

The pages list below, with the inspector and saved view scenario tests.

## Proposed slices.tsv row

```tsv
GG3d3	GG3	A node's neighbourhood risk on the GOV.UK pages: one server-rendered page /cases/risk?case=…&node=… (the score, the rule in the answer's own words, the contributions as a table with no ids), linked from the live inspector and from a saved view's rows for a holder of trace_ownership; closes the inspector row; merges after WS4b; the owner's R1 (draft drafts_2026-11-29/graph_rest)	GG3d1,GG2b,I7a,WS4b	2	lane/slice-GG3d3	full	OspreyFlow_Core/apps/pages/test/govuk/risk.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_inspector_scenario.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/risk.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG3d3 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_inspector_scenario.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm test --workspace packages/glass-shared && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && node scripts/version_isolation_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG3d3 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py ../OspreyFlow_Build/tests/test_doc_citations_check.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_inspector_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_saved_view_scenario.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG3d3 uv run --frozen ruff check .
```
