# GG3f2 away report: a document's extraction and its findings, by form on the GOV.UK reader

**Branch** `away/GG3f2`, made from `away/GG3f1` (its report at `e06c28a54`) with `away/GA1b` merged in first (`b70f2a347`, its report
committed), the owner's exception. Built by the away build session of 29 November 2026, alone, on the owner's word. Brief:
`drafts/graph-rest:…/drafts_2026-11-29/graph_rest/GG3f2.md`. No Conduit change.

## The merge of `away/GA1b`

Two conflicts, both additions side by side: GA1b's subsection of Scenario AC ("Asking a question, scripts off"), placed before Scenario
CS, whose heading stays the cases stream's; and both sets of declarations in `server/types/glassShared.d.ts`. Checked before the merge
was committed: `npm ci`, typecheck 0, the ask, document, assessment and cases page tests (114) and their scenario tests (231).

**GA1b's front-proxy stop** (the owner's ruling: a front-proxy timeout under 16 minutes is a stop) was measured by GA1b as **not met**,
and its fix for the page service's own 300-second `fetch` limit is `Call.deadline` in `server/conduit.ts`. This part's *Deep read* uses
it, so the stop does not apply here either.

## What was built

- **A findings page in the reader's own address, `/cases/document?case=…&document=…&findings=1`** (`server/documentFindings.ts`,
  `server/views/documentFindingsWords.ts`, `tree-govuk/document-findings.njk`), dispatched from `document.ts` like GG3f1's mark page; the
  reader's page links to it, *Findings from this document*, for every document, and keeps its one read (DR10).
- It reads the document, the rights and the level, then for a holder of `extract_files` the findings (`GET …/ingest/candidates?document_id=…`),
  a table of each by `candidateLabel` ("Person · Ada Volkov") and its state in words ("Not yet reviewed", "Accepted, inferred",
  "Rejected"); without the right, "You need the right to extract from files to see this document's findings." and no list asked.
- For a holder at Editor or above: ***Quick scan*** (`{"using": "recogniser"}`) and ***Deep read*** (`{"using": "model"}`, **with GA1b's
  own sixteen-minute bound**, `MODEL_DEADLINE_MS` through `Call.deadline`, never the upstream bound; its passing is a 504 in
  `MODEL_DEADLINE_WORDS`); per pending finding ***Accept as inferred*** and ***Reject***; with more than one pending, ***Accept all ‹n›
  pending***, whose hidden fields carry **exactly the ids the page drew as pending** (ADR-108 ruling Q1), never re-read at post time.
- **Rule 5**: "An accepted finding is added as inferred, linked to the document, and stays inferred until someone confirms it."; no
  button confirms. A finding already reviewed (409) is "That finding has already been accepted or rejected." with the list read again; a
  bulk accept's refusals are said per item in the route's words; a 403 "You need the right to extract from files, at the Editor level, to
  do this."; the case's or document's refusal the 404 page. No maker or reviewer is drawn.
- **The fixture** (`documentConduit.ts`, extended): list (`extract_files`, any level, per-reader marking), extract (Editor, the document,
  `using` one of two, the scan added as pending), accept and reject one (404 `extraction_candidate_not_found`, 409 `candidate_not_pending`),
  bulk accept (per-item refusals in the route's three sentences); findings kept per fixture; `extract_silent` holds the model's call.
- **Keyboard (rule 13; I7a)**: DK9 and DO9 now also scan, read deeply, accept one, reject one and accept the rest by keys alone;
  `READER_ACTIONS`' `extract-and-accept-…`, `ask-the-model-to-extract-…`, `reject-a-finding-…` and `accept-all-pending-…` are proved and
  their `NOT_YET_OFFERED` lines removed; two remain unowned (opening and closing the reader from a canvas, the spine's).

## Red, then green (from `OspreyFlow_Core`, `REPO=$HOME/away-assess`, through `~/osprey-d246/d246_ns.sh`)

- **Scenario first** (`7ccb957bc`): DR50 to DR62 and the document scenario test extended → 40 failed (the new test absent).
- **Red on GG3f1's reader** (`/tmp/gg3f2_red.sh`, restoring after): `vitest run test/govuk/document-findings.test.ts` → **13 failed (13)**.
  **Keyboard red**: with *Accept all* removed, DK9 and DO9 **failed**.
- **Green**: `document-findings.test.ts` 13 passed; the document tests together 68 passed; the GOV.UK `keyboard/` and `scripts-off/`
  folders **82 passed**; `keyboard/registryCoverage.test.ts` passed; glass-shared 483 passed.
- **The whole pages suite** → 1477 passed, 3 failed: the two traversal-probe tests reported in GG3f1's report (untouched since main,
  failing alone) and `case-views.test.ts` CS61 timing out at 5,030 ms under the full run's load (passes alone, as AE2's report found).
- `npm run typecheck` 0, `npm run lint` 0, `npm run build --workspace apps/pages` 0, `no_react_check` and `version_isolation_check` PASS,
  `ruff check .` passed; fifteen Python files (the document, ask, cases and assessment scenario tests and the shared-list, words and
  citation checks) → **955 passed**.

## Files touched

New: `apps/pages/server/documentFindings.ts`, `server/views/documentFindingsWords.ts`, `tree-govuk/document-findings.njk`,
`test/govuk/document-findings.test.ts`. Edited: `server/document.ts` (the dispatch, the link), `tree-govuk/document.njk` (one line),
`test/govuk/documentConduit.ts`, `test/govuk/documentServer.ts` (a document's scans, the tab orders, the front's routing, the walk),
`test/govuk/document.test.ts` (DR16's stops), `test/govuk/keyboard/document.spec.ts`, `test/govuk/scripts-off/document.spec.ts`,
`test/govuk/keyboard/pageRegistries.ts` (four lines removed), `spec/08_ACCEPTANCE_SCENARIOS.md` (DR50 to DR62 and their paragraph),
`tests/glass_trees/test_govuk_document_scenario.py`, `apps/pages/FUNCTIONS.yaml` (`documents`' ids). The `documents` row's route stays
empty: a node's Messages (GG3j) is still to come.

## Shared lists added to

`FUNCTIONS.yaml`'s `documents` ids (DR50 to DR62); `pageRegistries.ts` (four `READER_ACTIONS` lines taken out, as I7a's table asks).

## Built to (a), for the owner to confirm

- Question 1 (the long call): (a), GA1b's `Call.deadline`, reused.
- **Question 2 (an email's reader through the email routes): not built.** It is keyed on GG3d1's link, and GG3d1 is not on any branch
  here; the draft says case 13 waits for it. DR's paragraph says so.
- **The findings are a page of their own in the reader's address (`&findings=1`)**, as GG3f1's mark page is, so the reader's page keeps
  its one read; the brief drew them as a part of the reader's page.
- **Not built: the scripts-on "Reading the document…" module** (the brief's What 3). With scripts off and on the press waits for the
  answer; the hint beside *Deep read* says it can take a few minutes and to press once.
- A bulk accept's refusals are said by the route's words alone, not by each finding's name (the route names only the id).

## Of the owner's kind

None found beyond GA1b's own (every other page call still bounded by `fetch` at 300 s, recorded in GA1b's report).

## What I could not check

- The extraction routes against a stack, and a real model's sixteen minutes (the bound was fired early by a test clock, as GA1b's was).
- Chromium only; the two pre-existing probe failures on a clean main.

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
