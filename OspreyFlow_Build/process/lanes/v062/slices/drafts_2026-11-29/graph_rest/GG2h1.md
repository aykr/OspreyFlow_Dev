# Slice GG2h1 · GG2 · An entity's own picture on the live graph (*Set picture…* from a file, with its marking and legal basis) and the *Icons* menu kept in this browser (a draft)

**Status: a draft, not ruled.** Written 29 November 2026 by an away drafting session (branch `drafts/graph-rest`, read
from `origin/main` at `cb78fbec1` and a snapshot of `away/GG2g4`, the graph spine built away). No row in `slices.tsv`.
**Size M.** On GG2e's live page, so it **merges after WS4b** (decision 9).

## What it builds

Two different things the registry names side by side, kept apart because one writes evidence and the other does not:

1. **An entity's own picture** (ADR-105: "an image Document that `DEPICTS` it, added as any file is (a marking the
   person could read and a legal basis), replacing the picture they could see before, which is kept",
   `services/api/app.py:8080-8083`).
   - **`menu-item-set-picture`** (`packages/glass-shared/src/keyboard/actionRegistry.ts:104-106`: "*Set picture…* on an
     entity a picture may depict, handing over to the Inspector's Picture part") on the node's menu (GG2f1a's menu),
     opening **a Picture part in GG3d1's inspector panel**: a file input (the types `PICTURE_EXTENSIONS` allows,
     `app.py:8057`), the marking (the deployment's scheme, `GET /v1/handling-scheme`, in its order, as
     `apps/workspace/src/inspector/EntityPicture.tsx:36-45` reads it), a legal basis (required), *Set picture* and
     *Remove picture*.
   - **Sent by the module through the page service's forwarder as a multipart form**, which the forwarder already
     translates into the route's raw `PUT` (`apps/pages/server/forward.ts:48-52`, "A browser's form upload": fields to
     the query, the file part's name to `?name=`, the bytes raw; the route is on its allow-list, :110). **No new upload
     code in the page service**, so this part does **not** wait for GG3e or GG4f2 (question 1).
   - **Drawn**: each node's picture inside it on the canvas, read by the batch `POST …/pictures` (:8151, **Viewer**) and
     each file `GET …/nodes/{node}/picture` (:8174, Viewer), through the plain `glass-shared/src/canvas/entityPictures.ts`
     (its thumbnail step handed in, as the workspace binds it), only a raster data address passing the strict check
     ever drawn. `img-src` already admits `data:` (`apps/pages/server/headers.ts:39`): no `headers.ts` change.
2. **The *Icons* menu** (ADR-079, `spec/02_GLASS_FRONTEND.md:1208-1222`): beside GG2h2's *Labels*, one picker per type
   on the canvas: the twenty built-in drawings, none, or **a picture of the reader's own from a file** (png, jpeg, webp
   or gif up to 5 MB, SVG refused, cut to its middle square, a 64-unit thumbnail). **Kept in this browser only, never
   sent, not part of the case**; the panel says so. Ids `icons-menu-by-keyboard` (:159) and `icon-picture-from-file`
   (:160). The store stays in each tree (the owner's slice-E answer 4, as GG2h2 reads it); its plain halves
   (`resolveNodeIcon`, `valueIconShownFor`: `apps/workspace/src/canvas/iconChoices.ts:139, :166`) move to `glass-shared`
   with the React file re-pointed.

The three ids leave the spine's `NOT_OFFERED_LIVE_ACTIONS` (`modules/graph/liveActions.ts:101, :110-111`, where they are
given to GG3d1, whose brief gives the picture away: `slices/GG3d1.md:101-102`) and join I7a's table.

## What it does not build

A board's drawn-item picture (GG4f2, built away); setting a picture from an existing Document (the gap paper's words;
**no such route or React control exists**: the workspace's Picture part takes a file only,
`EntityPicture.tsx:62`, so nothing is built for it); any Conduit change; the label menu (GG2h2).

## What exists today (re-read; lines move)

- **The routes** (`services/api/app.py`): `PUT …/nodes/{node_id}/picture` (:8064-8121): `require_right(EDIT_GRAPH)`,
  **Editor** (:8069); query `name`, `classification`, `legal_basis` (each required), `handling_code` (default `P`);
  refusals in order: **413** for a declared length over the limit before anything is read (:8085-8087), the name's
  extension (`validate_upload_name`, `_UPLOAD_REFUSAL_STATUS`, :8088-8093), **the deployment's ceiling before the body
  is read** (`refuse_above_the_deployment_ceiling`, ADR-148 decision 10, :8095), 413 for a stream past the limit
  (:8097-8102). The service audits `set_entity_picture` itself and publishes the deltas (:8110-8120). `DELETE` (:8125),
  Editor, audited. The batch read (:8151) and the file (:8174), `INVESTIGATE` and **Viewer**.
- **The forwarder** (PL10, merged): the four raw-body routes and their form translation (`forward.ts:44-52, :103-112`),
  `_csrf` checked as a multipart form's first part before a byte of the file is read (:35-40).
- **The spine** draws no entity picture (no `entityPictures` or `/pictures` call under `modules/` or `server/`).

## Acceptance (red before, green after)

Scenario **GW**'s picture and icon rows, written first, after GW's last row; `apps/pages/test/govuk/live-pictures.spec.ts`
(Playwright, both browsers, the fixture Conduit and stream), the moved functions' unit tests.

| # | Case | Expected | The planted fault that shows it red (rule 15) |
| --- | --- | --- | --- |
| 1 | An Editor sets "pier-office.png" (synthetic) on *Pier office*, OFFICIAL, legal basis "Synthetic test" | one multipart post through the forwarder; the fixture Conduit receives **one raw `PUT`** whose query is exactly `name`, `classification`, `legal_basis` and whose body is the file's bytes; the picture drawn from the stream's delta | `_csrf` copied into the query |
| 2 | No legal basis | said on the form; nothing sent | sent, and the 422 shown raw |
| 3 | An SVG, or an extension the route refuses | the route's own words (the forwarder passes the status and body) | the page checking the extension itself and saying something else |
| 4 | A marking above the deployment's ceiling | the route's refusal in its words, before any byte (the fixture refuses before reading, as the route does) | a fixture that reads the body first |
| 5 | Over the upload limit | the 413's words | — |
| 6 | **Access control (rule 4), the write:** a Viewer | no *Set picture…* in the menu, no Picture part's controls; a hand-made post gets the route's 403 said "You need the Editor level on this case to change its pictures." | offered without the level |
| 7 | **Access control, the read:** a node whose picture is marked above the reader | no picture drawn and **nothing says one exists** (the batch read answers only what the reader may see; the node is drawn as its type) | a placeholder drawn for "a picture you cannot see" |
| 8 | *Remove picture* | one `DELETE`; the type's icon drawn again from the delta | — |
| 9 | Icons: a type given the drawing "building" | drawn; kept after a reload; **no request carries it** | the choice sent |
| 10 | Icons: a picture from a file | thumbnail drawn (the canvas's pixels checked, as `spec/02` :1220-1222 asks of the workspace); an SVG refused in the panel's words | an SVG accepted |
| 11 | An entity's own picture and a type's icon choice on one node | the entity's picture wins | — |
| 12 | No internal id in the menu, panel or live region | none | the node id in the panel |
| 13 | Keyboard | `menu-item-set-picture`, `icons-menu-by-keyboard`, `icon-picture-from-file` each end to end in `keyboard/live-graph.spec.ts`; `assertAllCovered` red with one removed | an id with no case |
| 14 | The fixture | refuses as the route does: 401, 403 `right_required` without `edit_graph`, 403 below Editor, 404 another case, the ceiling before the body, 413 before and during | a fixture that accepts a Viewer's `PUT` |

## Where its scenario goes

Scenario GW, after its last row. Never at the end of `spec/08`.

## Files it edits in place, and the append-only lists it adds to

- In place: the spine's live page module and words; GG3d1's inspector panel (one part added); GG2h2's toolbar (one
  button beside *Labels*); `apps/workspace/src/canvas/iconChoices.ts` (re-pointed).
- New: `modules/graph/livePictures.ts`, `liveIcons.ts`, `packages/glass-shared/src/canvas/iconChoice.ts`, the spec.
- Append-only: the scenario ids; I7a's table.
- **Not touched:** `server/upload.ts`, `staging.ts`, `conduit.ts`, `headers.ts` (the forwarder carries the upload).

## What it waits for

GG2h2 (the toolbar, and the plain icon halves' neighbour); **GG3d1** (the inspector panel the menu item hands over to);
GG2f1a (the node's menu); I7a; **merges after WS4b**. Nothing from the owner.

## Questions (each answered (a); none is the owner's kind)

1. **Which upload path.** (a) **The forwarder's form translation**, already on main and on its allow-list for this
   route. The gap paper's "after whichever of GG3e or GG4f2 lands the raw-body upload" assumed a server-side upload was
   needed; it is not for a scripts-on module. (b) A page-service handler with `upload.ts`, as GG4f2 does for a board:
   needed only for a scripts-off form, and the live page has no scripts-off canvas.
2. **Where the Picture part sits.** (a) **In GG3d1's inspector**, as the registry's comment says. (b) A panel of its own:
   a second place to look.

## Checks

The pages list below, with the live graph scenario test; `npm test --workspace apps/workspace`.

## Proposed slices.tsv row

```tsv
GG2h1	GG2	An entity's own picture on the live graph (Set picture… from a file with its marking and legal basis, through the forwarder's form translation; drawn from the batch pictures read; removed) and the Icons menu kept in this browser, with their three keyboard ids; merges after WS4b (the gap paper's GG2h1; draft drafts_2026-11-29/graph_rest)	GG2h2,GG3d1,GG2f1a,I7a,WS4b	2	lane/slice-GG2h1	full	OspreyFlow_Core/apps/pages/test/govuk/live-pictures.spec.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_live_graph_scenario.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- playwright test --config test/govuk/playwright.config.ts test/govuk/live-pictures.spec.ts test/govuk/keyboard/live-graph.spec.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG2h1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_live_graph_scenario.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm test --workspace packages/glass-shared && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && node scripts/version_isolation_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG2h1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py ../OspreyFlow_Build/tests/test_doc_citations_check.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_live_graph_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_inspector_scenario.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG2h1 uv run --frozen ruff check .
```
