# Slice GG3f1 · GG3 · Marking words in a document as an entity, by form on the GOV.UK reader: the words, which place in the text, and the type (a draft)

**Status: a draft, not ruled.** Written 29 November 2026 by an away drafting session (branch `drafts/graph-rest`, read
from `origin/main` at `cb78fbec1`). No row in `slices.tsv`. **Size M.** The gap paper's GG3f ("designation, extraction
and candidates as Editor forms, M"), **split in two** because each half is a round's work and they share only the page:
GG3f1 (this) designation, GG3f2 extraction and its findings. No Sigma: **it does not wait for WS4b**. **It carries the
owner's question D1** (the gap paper: "React selects words by pointer, so the scripts-off form needs word offsets").

## What it builds

1. **On GG3b's reader page** (`/cases/document?case=…&document=…`, merged: `apps/pages/server/document.ts:1-27`), for a
   reader who may (below), a form ***Mark words as an entity***:
   - **the words**, typed or pasted (1 to 500 characters, `Designation.text`, `services/api/document_reader.py:86-92`);
   - **the type**, one of the four the route allows by hand (`DESIGNATABLE_TYPES`: Person, Organisation, Location,
     Endpoint, :83), as radios;
   - **which place in the text**: by D1's (a), the server half finds every place the words occur in the text **it read
     itself** from the reader route, and if there is more than one it shows each with a few words either side as a
     radio, the reader choosing; one place goes straight through.
2. **Its server half** reads the document once (the same read GG3b's page makes), computes `start` and `end` from that
   text, and sends one `POST …/documents/{document}/designations` with `{entity_type, text, start, end}`; `303` back to
   the reader page, where the words now show as marked (GG3b's marks). **Offsets are never taken from the browser**: a
   hand-made post's offsets are ignored and recomputed (question 2).
3. **With scripts on**, a small module lets the reader select words in the text by pointer or by keyboard (the
   workspace's `selectionIn`, `apps/workspace/src/reader/designation.ts:12-25`, moved to `glass-shared` as plain code)
   and fills the form's words field, choosing the place the selection was in. The form is the one write path either way.
4. **The keyboard id** `mark-an-entity-in-the-reader-by-keyboard` (`packages/glass-shared/src/keyboard/actionRegistry.ts:811`)
   proved end to end; I7a's table gains the reader's registry row.

## What it does not build

Extraction and its findings (GG3f2); a node's Messages (GG3j); adding a file (GG3e, built away); any Conduit change.

## What exists today (re-read; lines move)

- **The route** (`services/api/app.py:7924-7951`): `require_right(EXTRACT_FILES)`, **`InvestigationEditorDep`**; "Only on a
  Document they can read here; words not at that place in its text are refused. Editor, since it writes" (:7938-7940);
  it publishes the new node's delta (the node goes onto the case's graph) and audits `designate_in_document` with the
  case, the document and the type. The node is **asserted**, the analyst's own (ADR-098 decision 5): rule 5 is not in
  play, since nothing is model-derived.
- **Its refusal:** `DesignationRefusedError` ("The words are not at that place in the text, or the type cannot be
  marked by hand", `document_reader.py:100-101`), handler at `app.py:3961-3966` (422).
- **GG3b's page** (merged) reads the reader route once, GET only, "no form, control or script" (`document.ts:24-26`);
  its words and the strict reader are `views/documentWords.ts`; its scenario is **DR** (`spec/08_ACCEPTANCE_SCENARIOS.md:1130`,
  rows DR1 to DR20, the last at :1165).
- **The workspace** posts the selection's offsets (`DocumentReader.tsx:247-260`, taken on mouse-up, :367-373; `designation.ts`'s
  `selectionIn` and its `indexOf` fallback `placeOf`, :30-41); the plain client is
  `packages/glass-shared/src/reader/readerApi.ts:143` (`designateInDocument`).

## Acceptance (red before, green after)

Scenario **DR**'s designation rows, written first, after DR20; `apps/pages/test/govuk/document-designate.test.ts`
(vitest, the real page service, a fixture Conduit), `keyboard/document.spec.ts` and `scripts-off/document.spec.ts`
(GG3b's specs, new cases).

| # | Case | Expected | The planted fault that shows it red (rule 15) |
| --- | --- | --- | --- |
| 1 | An Editor marks "Ada Volkov" (synthetic, once in the text) as a Person | one `POST …/designations` whose recorded body **equals** `{entity_type: "Person", text: "Ada Volkov", start, end}` with the offsets of the words in the text the page read; `303`; the words shown marked | offsets counted in UTF-16 units where the route counts code points, on a text with a character outside the basic plane before the words (the builder confirms the route's unit first and plants the other) |
| 2 | Words that occur three times | three places offered with context; the chosen one's offsets sent | the first place always sent |
| 3 | Words not in the text | "Those words are not in this document." ; nothing sent | sent, and the route's refusal shown raw |
| 4 | A hand-made post with offsets of its own | ignored; the server's own sent | the browser's offsets trusted |
| 5 | 501 characters | said; nothing sent | cut to 500 (rule 2) |
| 6 | **Access control (rule 4), the write:** a Viewer, and an Editor without `extract_files` | no form; a hand post gets the 403, said "You need the right to mark words in files, at the Editor level, to do this." | the form offered without the right |
| 7 | **Access control, the read:** a document the reader may not see, another case's, a missing one | the one 404 page, as GG3b's page answers, on the page and on the post | — |
| 8 | **Access control, per reader:** the text the offsets are taken from | the person's own read of the document (a reader cleared below part of a document reads the text the route gives them, and the offsets are in that text) | offsets from a read made once and shared |
| 9 | The route's `designation_refused` | its own sentence, the form kept | — |
| 10 | No internal id in visible text | none | the new node's id said |
| 11 | Scripts on | a selection by keyboard fills the words and the place; the same one post | the module posting on its own |
| 12 | Keyboard | `mark-an-entity-in-the-reader-by-keyboard` end to end | — |
| 13 | The fixture | refuses as the route does: 403 `right_required` naming `extract_files`, 403 below Editor, 404 the document, and **the designation refused when the words are not at those offsets in its text** | a fixture that accepts any offsets |

## Where its scenario goes

Scenario DR, after DR20.

## Files it edits in place, and the append-only lists it adds to

- In place: GG3b's `server/document.ts`, `views/documentWords.ts`, `tree-govuk/document.njk` (the form); its specs.
- New: `apps/pages/server/documentDesignate.ts`, the place-choosing template, `modules/reader/selection.ts` (the
  scripts-on half), `packages/glass-shared/src/reader/selection.ts` (moved, the workspace re-pointed).
- Append-only: `pageList.ts` (the post path), the DR scenario test's ids, I7a's table, `build.mjs`'s module list (the
  reader module).
- **Shared:** GG3b's files with GG3e (built away; it adds the upload form) and GG3j: stream D runs them one after
  another.

## What it waits for

GG3b (merged); GG3e (stream D's order: the same document files); I7a. Not WS4b.

## Questions for the owner

**D1 · How a reader with scripts off says which words they mean** (the gap paper: "the scripts-off form needs word
offsets").
- **(a) Recommended: the words typed, the place chosen by the server.** The server half finds each place the words occur
  in its own read of the text and, where there is more than one, shows each with its context as a choice. Offsets are
  never taken from the browser. Works by keyboard and screen reader with no script.
- (b) A start and end number typed by the reader: correct, but no person can use it.
- (c) Scripts on only, under a parity line for designation: a new line in your `PARITY_EXCEPTIONS.yaml`.

## Questions (answered (a); not the owner's kind)

1. **Selection with scripts on** moved to `glass-shared` (a), or the page's own copy (b): (a), I11.
2. **A hand-made post's offsets.** (a) **Recomputed**, as above. (b) Passed through: the route would refuse a wrong
   place, but the page would then rely on the route for a check it can make itself.

## Checks

The pages list below, with the document scenario test.

## Proposed slices.tsv row

```tsv
GG3f1	GG3	Marking words in a document as an entity by form on the GOV.UK reader: the words typed, the place in the text chosen from the server's own read (the owner's D1), the type of the four the route allows; one POST .../designations with the server's offsets; a scripts-on selection that fills the form (the gap paper's GG3f, split; draft drafts_2026-11-29/graph_rest)	GG3e,I7a	2	lane/slice-GG3f1	full	OspreyFlow_Core/apps/pages/test/govuk/document-designate.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_document_scenario.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/document-designate.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG3f1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_document_scenario.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm test --workspace packages/glass-shared && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && node scripts/version_isolation_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG3f1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py ../OspreyFlow_Build/tests/test_doc_citations_check.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_document_scenario.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG3f1 uv run --frozen ruff check .
```
