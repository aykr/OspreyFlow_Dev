# Slice GG2h3 · GG2 · Manual link and manual split from the node menu, and *Confirm as the same* or *Mark as not the same* from a same-as link's menu, each with its reason; a form for scripts off on a saved view (a draft)

**Status: a draft, not ruled.** Written 29 November 2026 by an away drafting session (branch `drafts/graph-rest`, read
from `origin/main` at `cb78fbec1` and a snapshot of `away/GG2g4`, the graph spine built away). No row in `slices.tsv`.
**Size M.** The menu half is on GG2e's live page, so it **merges after WS4b** (decision 9). **It closes the
`graph-canvas` row** if it merges after GG2g4 (the gap paper: "GG2g4 or GG2h3, whichever merges last").

## Why it is a part of its own: the four briefs that each give it away

- `slices/GG2g.md` (its list of ids "not `graph-canvas` functions", read in its "What exists today") gives manual link
  and split to GG4i.
- `slices/GG4i3.md:77` says "Not here: the inspector's link change (GG3d2)", and :120 puts manual same-as and split
  out of scope.
- `slices/GG3d2.md:147` puts "same-as confirmation (the link menu)" out of scope.
- The spine's `NOT_OFFERED_LIVE_ACTIONS` gives `menu-item-manual-link` and `-split` to GG2g2
  (`modules/graph/liveActions.ts:97-98`), and GG2g2, built, did not offer them (they are still in the list at
  `away/GG2g4`'s tip).

No part owns them. This one does.

## What it builds

1. **Manual link and manual split** (`packages/glass-shared/src/keyboard/actionRegistry.ts:95-96`,
   `menu-item-manual-link`, `menu-item-manual-split`) on the node menu (GG2f1a's), offered when exactly two nodes are
   selected (GG2g1's selection), each asking **why** in a reason box before it sends (ADR-080: "every write from the link
   menu says why", `services/api/resolution.py:41-43`): one `POST …/resolution/link` or `…/split` with `{node_a, node_b,
   reason}` through the forwarder. The result arrives on the stream.
2. **The same-as link's menu** (`LINK_MENU_ACTIONS`, `actionRegistry.ts:380` onward), the ids that are this function's:
   `backslash-opens-the-menu-of-a-selected-same-as-link`, `context-menu-key-and-shift-f10-open-a-selected-links-menu`,
   `confirm-asks-why-and-sends-the-reason`, `mark-not-same-asks-why-and-sends-the-reason`,
   `reason-is-required-before-confirming`, `escape-cancels-the-reason-box-and-sends-nothing`. *Confirm as the same* is a
   manual link of the pair and *Mark as not the same* a manual split, as the workspace sends them
   (`apps/workspace/src/canvas/linkMenu.ts:61-62`; `GlassCanvas.tsx:2720-2745`, `manualAssertion`).
3. **The rest of `LINK_MENU_ACTIONS`** is listed in I7a's table with the part each brief gives it to: explaining the
   cluster and the slider to GG4i3; the note, events, change and history hand-overs to GG3d1 and GG3d2; hiding to GG2g1;
   collapsing and a group's expand to GG2g3; the two emails ids `unowned` (to the backlog).
4. **Scripts off: a form on GG2b's saved view page** (question 2): *Link two items as the same* and *Mark two items as
   not the same*, each with two choices of the view's own items (by the names GG2b's tables already show) and a reason,
   posting to the page service with `_csrf`; the server half sends the same route and answers 303 back to the view.
   Offered only to a reader who may (below).

## What it does not build

Explaining a cluster and the resolution threshold (GG4i3); the inspector's link change (GG3d2); confirming an
**inferred node** (`POST …/nodes/{node}/confirm`, `CONFIRM_INFERRED`, :6375: the inspector's, not the link menu's); any
Conduit change.

## What exists today (re-read; lines move)

- **The routes** (`services/api/app.py`): `POST …/resolution/link` (:6061-6110) and `…/split` (:6119-6141), each
  `require_right(RESOLVE_ENTITIES)` and **Editor**, body `ManualAssertionRequest` (`services/api/resolution.py:37-44`:
  `node_a`, `node_b`, `reason` optional, at most 1,000 characters; a plain model, so **an unknown key is dropped**). A
  link is `SAME_AS` with score 1.0 and `provenance.state = asserted`; a split is `NOT_SAME_AS`, "that the projection
  always honours and no future resolution run may override" (`services/api/working_set/service.py:749-797`). Each
  publishes its delta and audits `manual_link` or `manual_split` with the case, the pair and the reason as the
  justification. A link also runs the reader's own watches (:6089-6106).
- **Rule 6 holds by construction**: nothing is merged in storage; the edge is written and collapsed at query time.
- **Rule 5:** a manual link is a person's assertion, not model-derived; it promotes nothing that was inferred.

## Acceptance (red before, green after)

Scenario **GW**'s resolution rows and one **GV** row (the form), written first, each after its section's last row;
`apps/pages/test/govuk/live-resolution.spec.ts` (Playwright) and `apps/pages/test/govuk/view-resolution.test.ts` (vitest,
the form).

| # | Case | Expected | The planted fault that shows it red (rule 15) |
| --- | --- | --- | --- |
| 1 | Two people selected, *Link as the same*, reason "Same passport number (synthetic)" | one `POST …/resolution/link` whose recorded body **equals** `{node_a, node_b, reason}`; the fold from the stream | the reason left out (the route takes none, so the body is asserted) |
| 2 | No reason | "Say why before linking."; nothing sent | sent with `reason: ""` |
| 3 | A reason of 1,001 characters | said on the box; nothing sent | the route's 422 shown raw |
| 4 | A same-as link's menu: *Confirm as the same* | one `…/link` of its two ends, with the reason | `…/nodes/{id}/confirm` sent instead |
| 5 | *Mark as not the same* | one `…/split`; the fold opens from the stream | — |
| 6 | Escape in the reason box | nothing sent; focus back to the link | sent |
| 7 | **Access control (rule 4), the write:** a Viewer, and an Editor without `resolve_entities` | no entries offered; a hand-made post gets 403 said "You need the right to resolve entities, at the Editor level, to do this." | offered without the right |
| 8 | **Access control, the hidden end** | the builder reads `_manual_assertion` (`working_set/service.py` after :797) for how a node the reader may not see is refused, and the fixture refuses the same way, said as "It could not be done." with no detail. **If the route writes an edge to a node the reader cannot see, the builder stops and reports it as a security finding** (rule 3), and builds nothing around it | a page that checks visibility itself |
| 9 | The form on a saved view (scripts off) | two choices of the view's items by name; one post; `303` to the view | the form offering items not in the view |
| 10 | No internal id in visible text | none (ids only in the choices' values and hidden fields) | an id in a label |
| 11 | Keyboard | the eight ids above end to end in `keyboard/live-graph.spec.ts`; the form in `keyboard/saved-view.spec.ts`; `assertAllCovered` red with one removed | an id with no case |
| 12 | The fixture | refuses as the routes do: 403 without the right, 403 below Editor, 404 another case, 422 over 1,000 characters; an unknown key dropped; bodies recorded | a fixture that accepts a Viewer's link |

## Where its scenario goes

Scenario GW and Scenario GV, each after its last row.

## Files it edits in place, and the append-only lists it adds to

- In place: the spine's live module (node menu, link menu, words); GG2b's `server/savedView.ts`, its words and template
  (the form).
- New: `modules/graph/liveResolution.ts`, `server/viewResolution.ts`, the two tests.
- Append-only: `pageList.ts` (the form's post path), the scenario ids, I7a's table (`LINK_MENU_ACTIONS`' row, with every
  id's owner).
- **Shared:** the live page (G and G2); GG4i3's link-menu entries (explain, slider), which land in the same menu: GG2h3
  goes after GG4i3 in stream G2's order (the gap paper: "GG4i2 → GG4i3 → GG2h3's form half").

## What it waits for

GG2g1 (the selection), GG2f1a (the node menu), GG4i3 (the link menu's other entries; cut, not built), GG2b (the
form's page), I7a; **merges after WS4b**. Nothing from the owner.

## Questions (each answered (a); none is the owner's kind)

1. **Where *Confirm as the same* goes.** (a) **To `…/resolution/link`**, as the workspace sends it. (b) The node confirm
   route: that confirms an inferred node, a different thing.
2. **Scripts off.** (a) **A form on a saved view's page**, where both items are listed by name already. (b) Scripts on
   only, under GG2e1's parity line: that line is about reading the graph, not writing it.

## Checks

The pages list below, with the live graph and saved view scenario tests.

## Proposed slices.tsv row

```tsv
GG2h3	GG2	Manual link and manual split from the node menu, and Confirm as the same or Mark as not the same from a same-as link's menu, each with its reason (ADR-080), through the resolution routes; a form for scripts off on a saved view; LINK_MENU_ACTIONS' other ids listed with their owners; merges after WS4b (the gap paper's GG2h3; draft drafts_2026-11-29/graph_rest)	GG2g1,GG2f1a,GG4i3,GG2b,I7a,WS4b	2	lane/slice-GG2h3	full	OspreyFlow_Core/apps/pages/test/govuk/live-resolution.spec.ts,OspreyFlow_Core/apps/pages/test/govuk/view-resolution.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_live_graph_scenario.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/view-resolution.test.ts && npm exec --workspace apps/pages -- playwright test --config test/govuk/playwright.config.ts test/govuk/live-resolution.spec.ts test/govuk/keyboard/live-graph.spec.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG2h3 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_live_graph_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_saved_view_scenario.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm test --workspace packages/glass-shared && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && node scripts/version_isolation_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG2h3 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py ../OspreyFlow_Build/tests/test_doc_citations_check.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_live_graph_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_saved_view_scenario.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG2h3 uv run --frozen ruff check .
```
