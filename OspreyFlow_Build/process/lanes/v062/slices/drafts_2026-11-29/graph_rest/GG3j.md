# Slice GG3j · GG3 · A node's Messages on the GOV.UK pages: the documents it came from, each with its marked words, from the live graph's menu and from a saved view (a draft)

**Status: a draft, not ruled.** Written 29 November 2026 by an away drafting session (branch `drafts/graph-rest`, read
from `origin/main` at `cb78fbec1` and a snapshot of `away/GG2g4`). No row in `slices.tsv`. **Size M.** Its menu entry is
on GG2e's live page, so it **merges after WS4b**. **It closes the `documents` row** if it merges after GG3f2 (the gap
paper: "GG3f or GG3j").

## The gap paper's "Below: possibly", and which way it falls

The gap paper says GG3j may need "a read of one node (decision 11)" if it needs GG3d1's question 4 (b). **It does not.**
The workspace learns a node's documents from the node it already holds: "`Node.provenance.sources` is already synced to
this session via the working set — no new call needed" (`apps/workspace/src/dossier/Dossier.tsx:43-44`). The page
service's two holders of a node body hold the same field: the live page's module (the stream's frames carry whole
nodes) and a saved view's answer (`CaseViewOpened`'s nodes, which GG2b's server half reads). So **no Conduit change**.

## What it builds

1. **A page, `/cases/messages?case=…&document=…[&document=…]&name=…`**, server-rendered: for each document id, one
   `GET /v1/investigations/{case}/dossier/documents/{document}` as the person (`services/api/app.py:6340-6362`), drawn
   as GG3b's reader draws a text with its marked words (the same macro), each document with a link *Open in the reader*
   to GG3b's `/cases/document?case=…&document=…`. The heading says "Messages about ‹name›" (the name the linking page
   showed, never trusted beyond the heading, as GG3d3's question 3).
2. **Linked from:**
   - **the live page's node menu**, `menu-item-view-messages` (`packages/glass-shared/src/keyboard/actionRegistry.ts:98`):
     the module builds the address from the node's `provenance.sources` (each `document_id`, deduplicated, as
     `Dossier.tsx:54` does) and opens it;
   - **each node row of a saved view's tables** (GG2b): the server half builds the same address from the view's own
     node body. So the read works with scripts off.
3. **A node whose sources are withheld** (`provenance.sources_withheld`, ADR-130 Amendment 2,
   `packages/schemas/domain.py:417`): the linking page offers no link and says "Its sources are in data this case does
   not read." (the workspace's case, `Dossier.tsx:47-53`), and asks nothing.
4. **A node with no sources**: no link.

## What it does not build

Designation and extraction (GG3f1, GG3f2); a list of the case's documents (the gap paper's conditional GG3g, which
needs a new route: the owner's, not drafted here); any Conduit change.

## What exists today (re-read; lines move)

- **The route** (`app.py:6340-6362`): `require_right(INVESTIGATE)`, **Viewer**, keyed by a **document** id; reads the
  text and the document's **accepted** findings for the reader, narrowed to what the reader may see
  (`narrow_to_visible`, `services/api/dossier.py:60-80`), each as a `MessageSpan` (`start`, `end`, `node_id`,
  `entity_type`, `provenance_state`, :37-44); audited `get_dossier_document` with the case.
- **The client:** `packages/glass-shared/src/dossier/api.ts:10-17` (`fetchDocumentView`).
- **Who gave it to whom:** `slices/GG2g.md` gives the menu item to GG3b's reader; GG3b left it ("a node's Messages and
  adding files are later slices'", `apps/pages/server/document.ts:25-26`); the spine's `NOT_OFFERED_LIVE_ACTIONS` gives
  it to GG3d1 (`modules/graph/liveActions.ts:99`), whose brief does not take it. No part owns it.

## Acceptance (red before, green after)

Scenario **DR**'s messages rows, written first, after its last; `apps/pages/test/govuk/messages.test.ts` (vitest), one
case in `live-graph.spec.ts` and one in `saved-view.test.ts` for the links.

| # | Case | Expected | The planted fault that shows it red (rule 15) |
| --- | --- | --- | --- |
| 1 | "Ada Volkov" (synthetic) from two emails | one dossier read per document, as the person; both texts with their marks; each *Open in the reader* | one read for both |
| 2 | The same document named twice in the address | read once | read twice (two audit rows) |
| 3 | **Access control (rule 4), the read:** a document the reader may not see, named by hand in the address | that document is left out and the page says "Some of these could not be shown." **without saying which or how many** (rule 3); the others shown | the refused document said by name, or a count |
| 4 | **Access control, the case:** a document of another case, named under this case | left out as in case 3. **The builder first checks whether the route refuses a document outside the case's datasets** (it takes the case for its gate but reads the text by document id: `dossier.py:66`); **if it answers, the builder stops and reports a security finding**, and builds nothing around it | — |
| 5 | **Access control, the marks:** a mark naming a node the reader may not see | not drawn (the route narrows; the page draws only what it answers) | the page drawing a span from another read |
| 6 | Every document refused | the one 404 page | an empty page |
| 7 | Withheld sources | no link; the sentence; no read | a read made and its refusal shown |
| 8 | The menu item on the live page | offered for a node with sources; opens the page with the node's documents | offered for a node with none |
| 9 | A saved view's row | the same link, built from the view's node body | — |
| 10 | No internal id in visible text | document ids only in the address and links | a span's `node_id` in the HTML |
| 11 | Keyboard | `menu-item-view-messages` end to end | — |
| 12 | The fixture | refuses as the route does: 403 without `investigate`, 404 another case or no level, 404 a document the reader may not read; spans narrowed per bearer | a fixture that answers every document |

## Where its scenario goes

Scenario DR, after its last row.

## Files it edits in place, and the append-only lists it adds to

- In place: GG3b's reader template (its marks macro shared, not copied); the spine's live module (the menu item) and
  `liveActions.ts`; GG2b's `savedView.ts` and template (one link per row).
- New: `apps/pages/server/messages.ts`, its words and template, the test.
- Append-only: `pageList.ts`, `routes.yaml` (`/cases/messages`), DR's ids, I7a's table.

## What it waits for

GG3b (merged); GG3f2 (stream D's order); GG2b, GG2e1 and GG2f1a (the node menu); I7a; **merges after WS4b**. Nothing
from the owner.

## Questions (answered (a); none is the owner's kind)

1. **Document ids in the address.** (a) **Yes**: they are what the linking page already holds, the Conduit authorises
   each read, and a link to the reader already carries one (`/cases/document?…&document=…`). (b) The node id, and a
   read of the node: none exists.

## Checks

The pages list below, with the document and saved view scenario tests.

## Proposed slices.tsv row

```tsv
GG3j	GG3	A node's Messages on the GOV.UK pages: /cases/messages?case=…&document=… (each of the node's documents read through the dossier route as the person, drawn with its marks, linked to the reader), linked from the live graph's node menu and a saved view's rows from the node's own provenance.sources, withheld sources said; no Conduit change; merges after WS4b (the gap paper's GG3j; draft drafts_2026-11-29/graph_rest)	GG3f2,GG2b,GG2f1a,I7a,WS4b	2	lane/slice-GG3j	full	OspreyFlow_Core/apps/pages/test/govuk/messages.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_document_scenario.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/messages.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG3j uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_document_scenario.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm test --workspace packages/glass-shared && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && node scripts/version_isolation_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG3j uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py ../OspreyFlow_Build/tests/test_doc_citations_check.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_document_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_saved_view_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_live_graph_scenario.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG3j uv run --frozen ruff check .
```
