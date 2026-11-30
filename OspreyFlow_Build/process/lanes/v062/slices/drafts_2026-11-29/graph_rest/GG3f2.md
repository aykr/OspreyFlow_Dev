# Slice GG3f2 · GG3 · A document's extraction and its findings on the GOV.UK reader: *Quick scan* and *Deep read*, each finding accepted as inferred or rejected, by form (a draft)

**Status: a draft, not ruled.** Written 29 November 2026 by an away drafting session (branch `drafts/graph-rest`, read
from `origin/main` at `cb78fbec1`). No row in `slices.tsv`. **Size M.** The second half of the gap paper's GG3f. No Sigma:
**it does not wait for WS4b**. **It closes the `documents` row** unless GG3j merges after it (the gap paper: "GG3f or
GG3j").

## What it builds

1. **On GG3b's reader page, for a reader who may** (below), a part ***Findings***:
   - the document's findings so far, from `GET …/ingest/candidates?document_id=…` (`services/api/app.py:6257-6276`), each
     with its words, its type and its state (pending, accepted, rejected);
   - two buttons, ***Quick scan*** (`using: "recogniser"`) and ***Deep read*** (`using: "model"`), each a plain `POST`
     with `_csrf`; the server half sends one `POST …/documents/{document}/extract` and answers `303` back to the page,
     where the new findings are listed (ADR-098: "the fast recogniser first (Quick scan), the language model on request
     (Deep read)", `apps/workspace/src/reader/DocumentReader.tsx:137-138`);
   - for each pending finding, ***Accept as inferred*** and ***Reject***, each one `POST`; and, where more than one is
     pending, ***Accept all ‹n› pending***, which sends **the enumerated ids of the pending findings the page shows**, as
     the workspace's *accept all pending* does (`accept-all-pending-in-the-reader-by-keyboard`, :809): an explicit list
     the person has in front of them, never a filter, a document-wide flag or a threshold (ADR-108 ruling Q1,
     `services/api/review.py:185-190`). A finding that arrived after the page was drawn is not in the list.
2. **Rule 5 said on the page:** an accepted finding becomes "an inferred node linked to it" (`app.py:8246`), and the
   page says "Accepted findings stay inferred until someone confirms them." No button says "confirm".
3. **A *Deep read* is a model call**, which can take minutes: the server half waits as GA1b's Ask waits (the per-call
   signal GA1b adds to `server/conduit.ts`), and **the same stop applies**: if any front proxy cuts a request under the
   Conduit's bound, the part stops and says so (GA1b's question 3, ruled the owner's: RULINGS.md, 26 November). While it
   waits the button is the only thing pressed; with scripts on, a module says "Reading the document. This can take a few
   minutes." and nothing more.
4. **An email's reader** (GG3d1's event "Read" link to this page): where the link carries the link and the event, the
   email routes are used instead (`…/links/{edge}/events/{event}/extract`, :7860; accept :8566, reject :8597), as the
   workspace switches on `view.edge_id && view.event_id` (`DocumentReader.tsx:143-151`). Question 2.
5. **The keyboard ids** for extraction and accepting (`packages/glass-shared/src/keyboard/actionRegistry.ts:803`, :807,
   :809, :813) proved end to end; I7a's table.

## What it does not build

Designation (GG3f1); confirming an inferred node (the inspector's); the Studio's review queue (stream S); any Conduit
change.

## What exists today (re-read; lines move)

- **Extract** (`app.py:8202-8229`): `require_right(EXTRACT_FILES)`, **Editor**; `ExtractDocumentRequest {using:
  "recogniser"|"model"}` (:8196-8199); "Findings are pending until a person accepts one" (:8215-8216); the model's calls
  attributed and audited (`model_calls.attributed`, :8217-8219); answers `DocumentExtractionResult {document_id, text,
  candidates}` (`services/api/document_content.py:85-90`).
- **List** (:6257-6276): `EXTRACT_FILES`, **Viewer**, `document_id` in the query, `list_for_document(document_id,
  principal)`, audited.
- **Accept one** (:8233), **accept the listed** (:8259, `BulkAcceptRequest {candidate_ids}`), **reject** (:8294, "nothing
  is written"): `EXTRACT_FILES`, Editor. `ExtractionCandidateRecord` (`review.py:201-217`) carries `created_by` and
  `reviewed_by` (principal ids): **neither is shown** (the drafts' standing "who made it is left out").
- **The plain client:** `packages/glass-shared/src/reader/readerApi.ts` (`rejectDocumentFinding` :128 and its neighbours).

## Acceptance (red before, green after)

Scenario **DR**'s findings rows, written first, after GG3f1's; `apps/pages/test/govuk/document-findings.test.ts`
(vitest), and GG3b's keyboard and scripts-off specs.

| # | Case | Expected | The planted fault that shows it red (rule 15) |
| --- | --- | --- | --- |
| 1 | *Quick scan* on "Pier office notes" (synthetic) | one `POST …/extract` whose body **equals** `{using: "recogniser"}`; `303`; three findings listed as pending | `using` left out (the route defaults it, so the body is asserted) |
| 2 | *Deep read* | `{using: "model"}`; the server waits under GA1b's per-call signal | a 30-second default timeout cutting it |
| 3 | Accept one | one `POST …/candidates/{id}/accept`; the finding says "Accepted, inferred" | the page saying "confirmed" |
| 4 | *Accept all 3 pending* | one `POST …/candidates/accept` whose body **equals** `{candidate_ids: [the three shown]}` | a fourth pending finding the fixture added after the page was drawn sent too (the list re-read at post time) |
| 5 | One pending finding | no *Accept all*; only *Accept as inferred* | — |
| 6 | Reject one | one `POST …/reject`; "Rejected"; nothing else changes | — |
| 7 | **Access control (rule 4), the read:** a reader without `extract_files` | no Findings part at all (the list is the right's); the page's text and marks unchanged | the list read and its 403 shown as an error |
| 8 | **Access control, the writes:** a Viewer with `extract_files` | the findings listed, **no buttons**; a hand post gets 403 in words | buttons offered by right alone |
| 9 | **Access control, per reader:** two readers of one document, one cleared to see a finding the other may not | each sees only their list; the fixture answers per bearer | one list cached |
| 10 | **Access control, the case:** another case's document, no level | the one 404 page | — |
| 11 | A finding already reviewed by someone else (409 or the route's refusal) | the route's sentence, and the list re-read | a stale list kept |
| 12 | No internal id in visible text, no reviewer, no maker | none | `created_by` shown |
| 13 | An email's reader (question 2) | the email routes used, with the link and event the page was opened with | the document routes used for an email |
| 14 | Keyboard | the four ids end to end | — |
| 15 | The fixture | refuses as the routes do: 403 `right_required` naming `extract_files`, 403 below Editor, 404 the document, **a bulk accept naming an id not in the document's list refused** (the builder reads the route's own refusal first and copies it), a review of a reviewed finding refused | a fixture that accepts any id |

## Where its scenario goes

Scenario DR, after GG3f1's rows.

## Files it edits in place, and the append-only lists it adds to

GG3b's document files and specs (after GG3f1, in stream D); `server/conduit.ts`'s per-call signal **only if GA1b has
not landed it** (it should have: question 1); new: `server/documentFindings.ts`, its words, the test. Append-only:
`pageList.ts`, the DR ids, I7a's table.

## What it waits for

GG3f1 (the same files); **GA1b** (the long call's per-call signal in `conduit.ts`, and its front-proxy stop); GG3d1 for
case 13 only (the event's Read link; if GG3d1 is not in, case 13 waits and the rest merge). Not WS4b.

## Questions (each answered (a); none is the owner's kind beyond GA1b's stop, already the owner's)

1. **The long call.** (a) **GA1b's per-call signal, reused**, so there is one way the page service waits for a model.
   (b) Its own: two ways.
2. **An email's reader.** (a) **In this part**, keyed on the query GG3d1's link sends. (b) A part of its own after GG3d1.

## Checks

The pages list below, with the document scenario test.

## Proposed slices.tsv row

```tsv
GG3f2	GG3	A document's extraction and its findings on the GOV.UK reader: Quick scan and Deep read by form (the model's call waited for as GA1b waits), each finding accepted as inferred (rule 5) or rejected, Accept all pending as the enumerated ids shown (ADR-108 Q1); an email's reader through the email routes; closes the documents row unless GG3j follows (the gap paper's GG3f, split; draft drafts_2026-11-29/graph_rest)	GG3f1,GA1b	2	lane/slice-GG3f2	full	OspreyFlow_Core/apps/pages/test/govuk/document-findings.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_document_scenario.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/document-findings.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG3f2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_document_scenario.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm test --workspace packages/glass-shared && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && node scripts/version_isolation_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG3f2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py ../OspreyFlow_Build/tests/test_doc_citations_check.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_document_scenario.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG3f2 uv run --frozen ruff check .
```
