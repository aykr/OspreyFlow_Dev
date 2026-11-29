# GG3f1 away report: marking words in a document as an entity, by form on the GOV.UK reader

**Branch** `away/GG3f1`, made from `away/GR1g2` (its report at `8f680b149`) with `away/GG3e` merged in first (`e3af55f04`, its report
committed) and then `away/I7a` (`ae7f12fbd`, its report committed), the owner's exception. Built by the away build session of
29 November 2026, alone, on the owner's word. Brief: `drafts/graph-rest:…/drafts_2026-11-29/graph_rest/GG3f1.md`. **D1 is the owner's
answer (a)**: the reader types the words, the server finds each place in its own read of the text, offsets never taken from the
browser. No Conduit change.

## The two merges

- **`away/GG3e`** conflicted in seven files, all where the cases stream, AE1 and GR1g1 add case-page links after the boards link and GG3e
  adds the timeline (GG3c) and *Add a file*: resolved keeping every link, in the order boards, timeline, *Add a file*, settings,
  assessment, and the same order in every pinned stop list; `glassShared.d.ts` keeps both sets of declarations. The merged tree was
  checked before the merge was committed (typecheck 0; 160 page tests). Two GR1f1 pins only the merged tree could show were fixed
  later, in this part's own commit: `case-settings.test.ts`'s CS69 (the case page now reads seven routes, GG3e's offer reading the
  rights) and its `linkProblems` (the settings link follows the timeline's now), and `keyboard/cases.spec.ts`'s CK10 likewise.
- **`away/I7a`** merged cleanly. Its coverage table now has its first row (below).

## What was built

- **A mark page in the reader's own address, `/cases/document?case=…&document=…&mark=1`** (`server/documentDesignate.ts`,
  `server/views/documentMarkWords.ts`, `tree-govuk/document-mark.njk`), dispatched from `document.ts` (its `mark` query, and every
  url-encoded post: a file's post stays multipart). The reader's page links to it, *Mark words as an entity*, for a document with text,
  and says once "The words are marked as a Person."; **the reader's page still reads the document once and nothing else (DR10)**.
- The mark page reads the document as the person, then `GET /v1/me/rights` and `GET /v1/investigations`; for a holder of
  `extract_files` at Editor or above, a form: *Words* (1 to 500 characters, counted as Python counts them) and *What the words are*
  (radios of `DESIGNATABLE_TYPES`); for anyone else "You need the right to mark words in files, at the Editor level, to do this."
- **The post** reads the document again, as the person, and finds every place of the words **in that text, in code points** (the
  route's `view.text[start:end]` is Python's slice): none, "Those words are not in this document." and nothing sent; one, sent at once;
  several, a page offering each place with the words either side, as radios (*Mark the words here*), whose post reads the text again and
  takes the place by its number. One `POST …/designations` with exactly `{entity_type, text, start, end}`; a `303` to the reader. A
  post's own `start` and `end` are never read. The route's 403 is that sentence; its 404 the 404 page; `designation_refused` its own
  sentence, the words and type kept; a failure "Nothing was marked" (502).
- **The fixture** (`documentConduit.ts`, extended): the right first (403 naming `extract_files`), the Editor gate (404, 403 below), FastAPI's
  body check (text 1 to 500 code points, `start` ≥ 0, `end` > 0), a type outside the four `designation_refused`, the document as the
  reader route reads it (404), and **the words checked at those places in the text that reader is sent, in code points**; a document
  may hold another text for a reader cleared below a level. Its marking's span is kept per fixture, never on a shared document (found
  when the keyboard specs, sharing one document list, saw a span from another spec).
- **Keyboard (rule 13; I7a)**: `keyboard/document.spec.ts` DK9 and `scripts-off/document.spec.ts` DO9 mark words once and then choose a
  place among two, by Tab, typing, Space, the arrow keys and Enter. DK9 proves `READER_ACTIONS`' `mark-an-entity-in-the-reader-by-keyboard`
  (`registerCovered`) and asserts the registry; `test/govuk/keyboard/pageRegistries.ts` gains `READER_ACTIONS` in `PAGE_REGISTRIES` and its
  seven other ids in `NOT_YET_OFFERED`, each `by: "unowned"` (GG3f2 and the spine are drafts, not rows of `slices.tsv`, which the coverage
  test requires; when they become rows, their lines should name them).

## Red, then green (from `OspreyFlow_Core`, `REPO=$HOME/away-assess`, through `~/osprey-d246/d246_ns.sh`)

- **Scenario first** (`98606bcdd`): DR37 to DR49 and the document scenario test extended → 40 failed (the new test absent).
- **Red on GG3e's reader**: with the scenario commit's `document.ts` and `document.njk` put back (`/tmp/gg3f1_red.sh`, restoring after),
  `vitest run test/govuk/document-designate.test.ts` → **10 failed | 3 passed (13)**: DR47 and DR48 pass on the 404 page vacuously, DR49
  checks the fixture. **Keyboard red**: with *Mark the words here* removed, DK9 and DO9 **failed**.
- **Green**: `document-designate.test.ts`, `document.test.ts`, `document-add.test.ts`, `keyboard/registryCoverage.test.ts` → **67 passed**;
  the whole GOV.UK `keyboard/` and `scripts-off/` folders → **80 passed**; the workspace's `keyboard/registryCoverage.test.ts` and
  `src/export` → 108 passed.
- **The whole pages suite**, `npm test --workspace apps/pages` → 1448 passed, 4 failed; after the CS69/CS72 fix, the remaining failures are
  `test/server/assetsTraversal.test.ts` ("the probe is red against a route that filters by type and hash and nothing else") and
  `test/server/foundation.test.ts` ("the traversal probe is red against a route that joins the decoded path"), each failing alone too, and
  one `case-views.test.ts` CS61 timing-out under load (passes alone). The two probe tests, the asset route and `app.ts` are unchanged
  since `cb78fbec1`, and the lock file too: their planted naive routes do not leak in this wrapper. **Not mine, not fixed; worth the
  line's look on a clean main checkout.**
- `npm run typecheck` 0, `npm run lint` 0, `npm run build --workspace apps/pages` 0, `no_react_check` and `version_isolation_check` PASS,
  `ruff check .` passed; fourteen Python files (the document, cases and assessment scenario tests and the shared-list, words and citation
  checks) → **899 passed**.

## Files touched

New: `apps/pages/server/documentDesignate.ts`, `server/views/documentMarkWords.ts`, `tree-govuk/document-mark.njk`,
`test/govuk/document-designate.test.ts`. Edited: `server/document.ts` (the dispatch, the link, the banner), `tree-govuk/document.njk` (one
line), `test/govuk/documentConduit.ts`, `test/govuk/documentServer.ts` (a document with the words twice, the tab orders, the walk),
`test/govuk/document.test.ts` (DR16's stops, DR19's unmodelled route), `test/govuk/keyboard/document.spec.ts`,
`test/govuk/scripts-off/document.spec.ts`, `test/govuk/keyboard/pageRegistries.ts`, `test/govuk/case-settings.test.ts` and
`test/govuk/keyboard/cases.spec.ts` (the merge's pins), `spec/08_ACCEPTANCE_SCENARIOS.md` (DR37 to DR49 and their paragraph),
`tests/glass_trees/test_govuk_document_scenario.py`, `apps/pages/FUNCTIONS.yaml` (`documents`' ids).

## Shared lists added to

`FUNCTIONS.yaml`'s `documents` ids (DR37 to DR49); **`pageRegistries.ts`'s two append-only arrays** (one registry, seven waiting ids).

## Built to (a), for the owner to confirm

- **The mark form is a page of its own in the reader's address (`&mark=1`), not a form on the reader's page**: the reader's page keeps
  its one read (DR10), and the form needs two more (the rights and the level). The link on the reader's page is drawn for every reader
  of a document with text; the mark page says who may mark. The brief's `pageList.ts` line "the post path" is not needed: the post is
  the reader page's own address.
- Question 2 (a hand post's offsets): (a), never read.
- **Not built: the scripts-on selection module** (the brief's What 3: the workspace's `selectionIn` moved to `glass-shared` and a
  module filling the form from a selection), and so its question 1. The form is the one write path either way, works with scripts on
  and off and by keyboard, and DR's paragraph says the module is not built. It is a part of its own, small.
- `by: "unowned"` for the reader registry's seven waiting ids (above).

## Of the owner's kind

None found. (The route's own refusal sentence is lower-case and technical, "the words are not at that place in the text"; the brief
asks for it as given, and it is.)

## What I could not check

- The designations route against a stack; Chromium only; the two pre-existing probe failures above on a clean main.

## Catch-up, 29 November 2026

Away review session (unit DOC1, `DOC1_UNIT_REPORT.md`). Level with `origin/main` at `7a256e323`.
Tested on `catchup/docs-a` (`origin/main` + the three drafts branches + `away/GG3f2`, which holds this part), and again on
`catchup/docs` (all nine parts, with `catchup/graph`). Through `~/osprey-d246/d246_ns.sh` at nice 19:

- `OspreyFlow_Build/tests/glass_trees` on `catchup/docs-a`: 1,943 passed, 24 skipped, none failed.
- `npm test --workspace apps/pages` on `catchup/docs-a`: 1,477 of 1,480. The three: the two asset-traversal probes
  (`assetsTraversal.test.ts`, `foundation.test.ts`), which fail on bare `origin/main` in this namespace too, and CS61, a 5-second
  timeout at a load average of 17 that passes alone (23 of 23).
- The GOV.UK Playwright config, the keyboard and scripts-off specs for assessment, cases, case brief and document: 30 of 30.
- `apps/workspace` `vitest run src/export`: 34 of 34. `npm run typecheck`, `npm run lint` and the pages build: clean.

Fixed: nothing in this part. It does not need WS4b: no page of it mounts a Sigma module.
