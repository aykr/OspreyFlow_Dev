# Slice GA1f · GA1 · Ask to search on the GOV.UK pattern page: a question turned into a proposed pattern, drawn into the query builder's forms for the person to check and run (a draft)

**Status: a draft, not ruled.** Written 29 November 2026 by an away drafting session (branch `drafts/graph-rest`, read
from `origin/main` at `cb78fbec1`). No row in `slices.tsv`. **Size S to M.** The gap paper's GA1f ("Ask to search: a
question turned into a pattern … GG4i1 names it 'GG4i1b, later', and no part has it"). This is that part; GG4i1's
question 8 (a) names it GG4i1b (`slices/GG4i1.md:118-119`), so **the id is the conductor's to choose at cutting: GA1f
(the gap paper's, stream A) or GG4i1b (GG4i1's)**, and the other is retired. No Sigma. It waits for GG4i1, which itself
merges after WS4b in practice (GG4i1's own header), so **in practice GA1f merges after WS4b**.

## What it builds

1. **On GG4i1's pattern page** (`/cases/patterns?case=…`, cut, not built), above the drawn pattern, a form ***Ask in
   words***: a question (1 to 1,000 characters, `AskToSearchRequest.question`, `services/api/pattern_ask.py:122-139`,
   never blank) and *Propose a pattern*. Offered to a reader holding **`ask_model`** (read from `GET /v1/me/rights`, as
   `apps/pages/server/boards.ts:187-189` reads a right).
2. **Its server half** sends one `POST …/patterns/ask` with `{question}` only (no selection: question 2; no engine: the
   role's default, as GA1b's question 4 (a)), waiting up to the Conduit's model bounds with **GA1b's per-call signal**
   (`server/conduit.ts`, GA1b's), and **the same stop** if a front proxy cuts the call short (GA1b's question 3, the
   owner's).
3. **The answer** (`PatternProposal`: `pattern`, `explanation`, `estimated_count`, `is_floor`, `engine`, `model`,
   :142-152) is drawn **into GG4i1's own forms**, as if the person had drawn it, with above it:
   - "Proposed by ‹engine›, ‹model›, from your question. Check it before you run it." (rule 5: "A proposed pattern is not
     a fact, and nothing here writes", :39-41);
   - the explanation, as the model's words, marked as such;
   - the count, "about ‹n›" or "at least ‹n›" when `is_floor` (rule 2).
   **Nothing runs.** The person changes the forms if they wish and presses GG4i1's own *Count* and *Run*; the run is the
   existing run route, counted first (`app.py:7303-7305`).
4. **The refusal `could_not_express`** (`CouldNotExpressBody`, `pattern_ask.py:155-158`) is said in its own words in the
   error summary, the question kept in the box; a model-side refusal (an engine down, a bound reached) as GA1b says one.

## What it does not build

The query builder (GG4i1); asking the case (GA1b); the live page's selection as `$selected_1` (question 2); choosing an
engine (a later part, as GA1b's question 4); any Conduit change.

## What exists today (re-read; lines move)

- **The route** (`services/api/app.py:7290-7330`): `require_right(ASK_MODEL)` (:7292), **Viewer** (:7295), body
  `AskToSearchRequest` (`extra="forbid"`: **an unknown key is refused as 422**), answers `PatternProposal`; the model's
  calls attributed and audited (`model_calls.attributed`, :7307-7310); a `CouldNotExpress` refusal audited as
  `patterns_ask` with the case (:7311-7318).
- **Rule 3 in the route:** the selection's ids are numbered "over the analyst's selection *as they may see it*", a
  hidden id and a made-up one dropped alike before the prompt (`pattern_ask.py:20-24`); "the model never receives them"
  (:123-124). The datasets given are the whole case's (:36-37).
- **The workspace:** `apps/workspace/src/patterns/QueryBuilderPanel.tsx:37`, :205; `patterns/api.test.ts:165`.
- **GA1a** (merged) is the read-only Ask page; its draft said `patterns/ask` is "a separate pattern proposal, not this
  row's" (`slices/drafts_2026-11-25/GA1a.md:37`). The Ask page is not this part's host (question 1).

## Acceptance (red before, green after)

Scenario **PQ**'s ask rows (GG4i1's new scenario, `slices/GG4i1.md:74`), written first, after its last row; and one row
in Scenario **AC** pointing at them (the Ask scenario, `spec/08_ACCEPTANCE_SCENARIOS.md:887-922`, last AC18), so a reader
of AC finds Ask to search. `apps/pages/test/govuk/patterns-ask.test.ts` (vitest, the real page service, a fixture
Conduit).

| # | Case | Expected | The planted fault that shows it red (rule 15) |
| --- | --- | --- | --- |
| 1 | "Who called both pier phones in March?" (synthetic) | one `POST …/patterns/ask` whose recorded body **equals** `{question}`; the proposal drawn into GG4i1's forms; the three sentences above | `_csrf` in the body (refused 422 by `extra="forbid"`; the fixture too) |
| 2 | Nothing runs | no `…/patterns/run` and no `…/patterns/preview` call until the person presses GG4i1's buttons | the page running the proposal |
| 3 | `is_floor: true`, 10,000 | "at least 10,000" | "10,000" |
| 4 | `could_not_express` | its words; the question kept | a generic failure |
| 5 | A blank question, or 1,001 characters | said by the page; nothing sent | sent |
| 6 | **Access control (rule 4), by right:** a reader without `ask_model` | no form; a hand post gets the 403, said "You need the right to ask the model to do this." | the form offered without reading the rights |
| 7 | **Access control, the case:** another unit's case, no level, a missing case | the one 404 page | a 403 passed through |
| 8 | **Access control, the proposal:** a proposed pattern that pins a node the reader may not see | the route's own validation answers it; the page draws only what the answer holds and shows no node id (a pin is shown by GG4i1's own rule for a pinned node) | a pinned id printed |
| 9 | The model's call is long | waited for under GA1b's signal; the page says nothing else while it waits | the default timeout |
| 10 | No internal id, no engine's key, nothing of the prompt in the HTML | none but the engine's and model's names | the prompt echoed |
| 11 | Keyboard | the form reached and sent by keys alone; focus to the drawn pattern's heading after | — |
| 12 | The fixture | refuses as the route does: 403 `right_required` naming `ask_model`, 404 the case, 422 for a blank question and an unknown key, `could_not_express` as a typed 422 (the builder reads its status first) | a fixture that accepts a question of 1,001 characters |

## Where its scenario goes

Scenario PQ (GG4i1's) after its last row; one AC row after AC18.

## Files it edits in place, and the append-only lists it adds to

- In place: GG4i1's `server/patterns.ts`, its words and template (stream X's files): it runs after GG4i1, never beside
  GG4i2 to GG4i4b's edits to the same page.
- New: `server/patternsAsk.ts`, the test, a fixture.
- Append-only: `pageList.ts` (the post path), PQ's and AC's ids.

## What it waits for

**GG4i1** (the page; cut, not built); **GA1b** (the long call's signal and its stop); in practice **WS4b** (through
GG4i1). Nothing new from the owner; GA1b's front-proxy stop is already his.

## Questions (each answered (a); none is the owner's kind)

1. **Where the form sits.** (a) **On the pattern page**, where the proposal is drawn and run, as the workspace puts it
   in the query builder. (b) On the Ask page, with a link to the pattern page carrying the proposal: two pages for one
   act.
2. **The live graph's selection** ("the selected person"). (a) **Not sent in this part**: a scripts-off page has no
   selection; a backlog line proposes a link from the live page's selection carrying its ids. (b) Here: needs the live
   page's module, after WS4b anyway.

## Checks

The pages list below, with the pattern scenario test (GG4i1's) and the Ask scenario test.

## Proposed slices.tsv row

```tsv
GA1f	GA1	Ask to search on the GOV.UK pattern page: a question sent to POST .../patterns/ask (waited for as GA1b waits), the proposed pattern drawn into GG4i1's forms with the model's name, its explanation and its count, nothing run until the person runs it (rule 5); offered to a holder of ask_model (the gap paper's GA1f, also GG4i1's GG4i1b: one id to be kept; draft drafts_2026-11-29/graph_rest)	GG4i1,GA1b	2	lane/slice-GA1f	full	OspreyFlow_Core/apps/pages/test/govuk/patterns-ask.test.ts	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/patterns-ask.test.ts	cd OspreyFlow_Core && npm test --workspace apps/pages && npm test --workspace packages/glass-shared && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && node scripts/version_isolation_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GA1f uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py ../OspreyFlow_Build/tests/test_doc_citations_check.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_patterns_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_ask_scenario.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GA1f uv run --frozen ruff check .
```
