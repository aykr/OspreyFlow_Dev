# Slice GG2f3 · GG2 · The case past the cap, on the GOV.UK pages: *Save a smaller view* as a working form (entity types and a date window) and *Try again*, in place of "None of these has a page in this service yet" (a draft)

**Status: a draft, not ruled.** Written 29 November 2026 by an away drafting session (branch `drafts/graph-rest`, read
from `origin/main` at `cb78fbec1` and a snapshot of `away/GG2g4`, the graph spine built away). No row in `slices.tsv`.
**Size S to M.** **Merges after WS4b** (its live half is on GG2e1's Sigma page; decision 9).

## The gap paper's condition, and which way it falls

The gap paper proposes GG2f3 "**only if GG2b does not cover it**: a saved view over the cap, the three choices in
`spec/02`'s words" (`GOVUK_GAP.md` §3.1, the `working-set` row), and could not tell from GG2b's draft whether GG2b's
question 6 covers the workspace's *ViewOverCap*. **It falls on the side of "needed".** Read on the spine:

- **GG2b** (saved view, `away/GG2b` in the spine) says a view past the cap in words: `savedView.ts:121-126` renders a 409
  page from `limitView`; `savedViewWords.ts:58-63` gives the three options as sentences and then **"None of these has a
  page in this service yet."** (:63). No choice can be carried out.
- **GG2e1** (the live page) on the stream's `DeltaViewOverCap` frame stops live and says the same words
  (`modules/graph/liveLogic.ts:77-79`, `tooLarge`; `liveGraphWords.ts`'s `LIVE_MODULE_WORDS.options`). No choice can be
  carried out there either.
- **GG2f1a** wires the choices only on an **expansion's** refusal (`liveExpandUi.ts:153-162`: *Save a smaller view…* as a
  link to the case page's saved views, *Run as a batch job* to GG2f2's form). That is not the case's own view over the
  cap.
- **The workspace's ViewOverCap** (`apps/workspace/src/workingset/ViewOverCapGate.tsx`, `ViewOverCapDialog.tsx`) is the
  case's view grown past the cap (a colleague's work, or a restore: :40-47) and offers **two ways out that work**: *Save
  as a view* (a form of entity types and a date window, :200-226, saved by `saveView` with a filter, then opened by
  `openView`; "A view that is still past the cap, or matches nothing, is not kept", :45-46) and *Try again* (a resync
  with no last sequence, `ViewOverCapGate.tsx:11`).
- **GR1d's save form on the case page cannot stand in**: it "saves a date window. It cannot choose entity types"
  (`apps/pages/server/views/caseViewsWords.ts:51`), and with too many **nodes** a window alone cannot help
  (`ViewOverCapDialog.tsx:8-11`, `WINDOW_ALONE`).

So the row's function is not whole on GOV.UK until this part lands. **GG2f3 closes the `working-set` row** with GG2f2
(whichever merges last writes the row's route; the gap paper's "Closes the row: GG2f2 (or GG2f3)").

## What it builds

1. **One form, *Save a smaller view*, server-rendered**, shown in place of the "None of these…" sentence on (i) the saved
   view's 409 page (`/cases/views`) and (ii) the live page's over-cap state (`/cases/graph`, the form in the page's
   markup, shown when the module enters the over-cap state, and present with scripts off only if the page can know the
   case is past the cap without the stream: it cannot, so with scripts off the live page keeps GG2e1's parity sentence).
   - **Entity types as checkboxes, from `GET /v1/ontology`** (`services/api/app.py:9420`, every principal, the
     deployment's types, **never the case's contents**: the same source the workspace uses,
     `ViewOverCapDialog.tsx:15-17`). The page service reads it as the person, once per render of the over-cap page.
   - **A date window**: from and to, as GOV.UK date inputs.
   - **A name**, 1 to 200 characters (`CaseViewInput.name`, `packages/schemas/case_views.py:61`), prefilled "Smaller
     view of ‹case›".
   - The workspace's two checks said before anything is sent: nothing chosen ("Choose entity types, a date window, or
     both."), and a window alone against a **nodes** cap (`WINDOW_ALONE`, word for word).
2. **Its server half**: one `POST /v1/investigations/{case}/views` with `{name, filter: {entity_types?, valid_from?,
   valid_to?}}` (`ViewFilter`, `case_views.py:25-41`, `extra="forbid"`), then one `GET …/views/{view}` (GG2b's read). If
   the view opens with items, **303 to `/cases/views?case=…&view=…`**. If it is still past the cap or holds nothing, the
   server half **deletes it** (`DELETE …/views/{view}`, its creator's) and says so on the form, in the workspace's
   words (`ViewOverCapDialog.tsx:152-157`), so a view that cannot help is not kept.
3. ***Try again*** on the live page: the module asks GG2c's delta client for a resync with no last sequence (as
   `ViewOverCapGate.tsx:11`), once per press; on the saved view's 409 page, a link to the same address (the route counts
   again).
4. **The third option** (`promote_to_batch`, `working_set/models.py:44-48`) is said, not offered, on both pages: "A
   batch job runs an expansion, not a view: run one from the live graph when you expand." A batch job takes an
   `ExpandRequest` (GG2f2's `batchExpansion.ts:179`), so no form here can make one honestly.

## What it does not build

The expansion's refusal (GG2f1a); the batch form (GG2f2); GR1d's case-page save form (unchanged: question 2); any
Conduit change.

## What exists today (re-read; lines move)

Cited above. And: `POST …/views` is `INVESTIGATE` and the **Viewer** gate (`spec/03_CONDUIT_MIDDLEWARE.md:410`'s table;
ADR-144: saving "also needs `investigate`, and only a view's creator shares or deletes it"); `ViewFilter`'s validator
refuses an empty filter and a window that ends before it starts (`case_views.py:35-41`), as **422**.

## Acceptance (red before, green after)

Scenario **GV**'s and **GW**'s over-cap rows, written first (GV after its last, GV28 on the spine; GW after its last);
`apps/pages/test/govuk/view-over-cap.test.ts` (vitest, the real page service, a fixture Conduit) and
`apps/pages/test/govuk/live-graph-over-cap.spec.ts` (Playwright, the live page's state and *Try again*).

| # | Case | Expected | The planted fault that shows it red (rule 15) |
| --- | --- | --- | --- |
| 1 | A saved view past the cap (409 `limit_exceeded`, nodes 63,210 of 50,000) | the figure in `capSentence`'s words; the form with the ontology's types; *Try again*; the batch sentence; **not** "None of these has a page…" | the sentence left |
| 2 | Types "Person" and "Vehicle" (synthetic) and no window | one `POST …/views` whose recorded body **equals** `{name, filter: {entity_types: ["Person","Vehicle"]}}`; then one `GET` of it; `303` to it | the filter sent in the workspace client's camel case (`entityTypes`), which `ViewFilter`'s `extra="forbid"` refuses as 422 at the real route, and so must the fixture (case 12) |
| 3 | A window alone against a nodes cap | `WINDOW_ALONE`'s words; nothing sent | sent |
| 4 | Nothing chosen | "Choose entity types, a date window, or both."; nothing sent | sent, and the route's 422 shown raw |
| 5 | The new view is still past the cap | one `DELETE` of it; the form again with the workspace's words; nothing left saved | the view kept |
| 6 | The new view holds nothing | the same, in its own words | kept |
| 7 | *Try again* on the live page | one resync request with no last sequence on the stream; the over-cap state cleared only by a snapshot frame | a resync sent with the last sequence |
| 8 | **Access control (rule 4), the reads:** the ontology read and the view's open, each as the person | the fixture records the person's bearer on each; a view the reader may not see is the one 404 page | a read made with the page service's own credential |
| 9 | **Access control, the write:** a reader without `investigate`; another unit's case | the route's 403 said in the page's words; the 404 page; no `DELETE` sent for a view never made | the `DELETE` sent after a refused `POST` |
| 10 | The types offered | the ontology's, in its order, **never read from the case's contents** (rule 3: a list built from what is stored could name a type only hidden material holds) | types taken from the view's own nodes |
| 11 | No internal id in the HTML or the live region | none but the view's id in the link's path | the view id in text |
| 12 | The fixture | refuses as the routes do: 422 for an empty filter, a reversed window, an unknown key; 403 without `investigate`; 404 for another case; `DELETE` of another's view 403 | a fixture that accepts `entityTypes` |
| 13 | Keyboard | the form reached and sent by keys alone; focus to the error summary on a refusal; in `keyboard/saved-view.spec.ts` and `keyboard/live-graph.spec.ts` | — |

## Where its scenario goes

Rows in Scenario GV and Scenario GW, each after its section's last row (both after DR on the spine). Never at the end.

## Files it edits in place, and the append-only lists it adds to

- In place: `apps/pages/server/savedView.ts` and `views/savedViewWords.ts` (GG2b's), `server/liveGraph.ts`,
  `views/liveGraphWords.ts` and `modules/graph/liveLogic.ts` (GG2e1's), the two templates.
- New: `apps/pages/server/viewOverCap.ts` (the post handler and the ontology read), its words, the two tests.
- Append-only: `pageList.ts` (the post path), the scenario tests' ids, I7a's table if an id is offered.
- **Shared with the spine**: GG2e1's live page files, which GG2e2, GG2f1a, GG2f2 and GG2g1 to GG2g4 also edit. It runs
  after them in stream G, never beside one.

## What it waits for

GG2b and GG2e1 (the two pages); GG2c (the resync); GG2f1a (`capSentence`); **merges after WS4b**. Nothing from the
owner.

## Questions (each answered (a); none is the owner's kind)

1. **The batch option on a view.** (a) **Said, not offered**, as above. (b) A form that turns the view into an expansion
   of its nodes: invents a request the workspace does not make.
2. **GR1d's sentence** "It cannot choose entity types, because no part of the service this page may read lists this
   case's types" (`caseViewsWords.ts:51`). (a) **Left alone in this part**, and a backlog line proposed: the ontology
   read this part uses is a part of the service the page may read, so GR1d's form could offer types too. (b) Change
   GR1d's form here: widens the part into stream C's files.
3. **The live page with scripts off past the cap.** (a) **GG2e1's parity sentence, unchanged**: the page cannot know the
   case is past the cap without the stream, and the saved views it links to each show their own 409 with this form. (b)
   A server read to find out: no such read exists (GG3d1: "no HTTP read of one node, or of the working set").

## Checks

The pages list below, with the saved view and live graph scenario tests.

## Proposed slices.tsv row

```tsv
GG2f3	GG2	The case past the cap on the GOV.UK pages: Save a smaller view as a working form (the ontology's entity types and a date window, POST .../views then opened, deleted if still past the cap or empty) and Try again (a resync), on the saved view's 409 page and the live page's over-cap state, in place of None of these has a page in this service yet; the batch option said, not offered; merges after WS4b (the gap paper's condition holds; draft drafts_2026-11-29/graph_rest)	GG2b,GG2e1,GG2c,GG2f1a,WS4b	2	lane/slice-GG2f3	full	OspreyFlow_Core/apps/pages/test/govuk/view-over-cap.test.ts,OspreyFlow_Core/apps/pages/test/govuk/live-graph-over-cap.spec.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_saved_view_scenario.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/view-over-cap.test.ts && npm exec --workspace apps/pages -- playwright test --config test/govuk/playwright.config.ts test/govuk/live-graph-over-cap.spec.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG2f3 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_saved_view_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_live_graph_scenario.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm test --workspace packages/glass-shared && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && node scripts/version_isolation_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG2f3 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py ../OspreyFlow_Build/tests/test_doc_citations_check.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_saved_view_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_live_graph_scenario.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG2f3 uv run --frozen ruff check .
```
