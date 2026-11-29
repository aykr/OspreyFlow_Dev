# Slice AE1 · R7 · A case's assessment as a GOV.UK page: its judgements, gaps and assumptions read, then recorded by form with evidence chosen from a saved view (a draft)

**Status: a draft, not ruled.** Written on 29 November 2026 by an away drafting session on the server's build account
(worktree `~/away-dthemes`, branch `drafts/themes-assess`, cut at `cb78fbec1`), under the owner's rulings D295 and D297
(every screen a GOV.UK page for 0.7.0). No row in `slices.tsv`. **Re-read every citation before cutting.** **Size M** (one
or two rounds); **if it needs a second round for the forms alone, it splits as AE1a (the reads, cases AS1 to AS9)
and AE1b (the forms, AS10 on)**, as the gap paper allowed ("AE1 may split into reads and writes"). The gap paper's AE1
(§3.3, the `assessment-export` row; stream E in §7). **GOV.UK page only.**

- **Build id:** R7, the row's own slice (`apps/pages/FUNCTIONS.yaml:284-290`, `slice: "R7"`; the comment above it at :275
  says the plan names no build for it: the conductor confirms against the plan page, which is not on this machine).
- **Dial setting:** balanced. **Rounds limit:** 2.
- **After:** nothing unmerged. GR1a's case pages (`/cases?case=…`) are on main. **No Conduit change**: every route exists.
  **No canvas**: it never draws with Sigma, so it does not wait for WS4b.

## What

A reader of a case opens **`/cases/assessment?case=<id>`** (the query form the owner ruled for case pages: GR1a question 1
(a); `apps/pages/server/cases.ts:12-14`). A new page module `server/assessment.ts` (id `assessment-export`, path
`/cases/assessment`, methods `GET` and `POST`, `trees: ["govuk"]`), its template `tree-govuk/assessment.njk`, its words
`server/views/assessmentWords.ts`, and a link to it from the case's page (GR1a's, one line in its links list).

1. **The reads, scripts off** (React's lists, `apps/workspace/src/assessment/JudgementsPanel.tsx:155-164`, its columns
   :286-304):
   - **Judgements** (`GET /v1/investigations/{id}/judgements`, `services/api/app.py:7561-7563`, `INVESTIGATE`, the case's
     viewer gate; ADR-046's hide-in-full rule applied by the route, `list_visible_judgements`): a GOV.UK table of the
     statement, the probability band, the evidence as React counts it (the number of supporting items the route sent, and
     no other count), and "Flagged for review: <reason>" when `flagged_for_review` (the flag's own words, not React's
     chip). A citation resolved to its successor (`resolved_citations`) is said as "rests on evidence that has since been
     replaced", in words.
   - **Gaps** (`GET …/gaps`, :8949-8951): the question, its status in words ("Open", "Tasked", "Answered", "Closed"), and
     the number of linked entities **the route sent** (the route already leaves out an entity the reader may not see, "with
     no count and no placeholder", :8960; SE7c, merged).
   - **Assumptions** (`GET …/assumptions`, :9004-9006): the statement, what follows if it is false, and each linked
     judgement by its statement, from the judgements this page was sent (the route already keeps only judgements this
     reader may see, `services/api/assessments.py:617-633`).
   - **Who recorded it is left out** (the owner, `RULINGS.md` about :610: "Who made it … left out for 0.7.0"), though the
     routes send `author_name` and `raised_by_name`.
   - Each list empty says so in words ("No judgements are recorded for this case."); a refusal is the 404 page, byte for
     byte the page of a path nothing serves (AD3a's rule).
2. **The forms** (each `POST /cases/assessment?case=…` with an `action` field; anti-forgery first; `303` back with a
   GOV.UK notification banner), for a holder of `record_assessment` and the case's editor gate (the routes'
   `RECORD_ASSESSMENT` and `InvestigationEditorDep`, `app.py:7524-7528`, :8916-8919, :8968-8971):
   - **Record a judgement** (`SaveJudgementRequest`, `assessments.py:755-767`): *Statement* (text area), *Probability*
     (GOV.UK radios from `GET /v1/yardstick`, `app.py:13243`, "generated from the loaded yardstick file, not hardcoded"),
     *Supporting evidence* (at least one) and *Contradicting evidence* (checkboxes, question 1). The Conduit's 422
     `no_supporting_reference` and `unverifiable_citation` (handlers about `app.py:3655-3690`) said in words on their field.
   - **Record a gap** (`SaveGapRequest`, :770-776): *Question*, *Linked entities* (checkboxes, question 1). Its status is
     always "open", as React sends it (`JudgementsPanel.tsx:240`); 422 `unverifiable_link` in words.
   - **Record an assumption** (`SaveAssumptionRequest`, :779-785): *Statement*, *If it is false*, *Linked judgements*
     (checkboxes of the judgements the page was sent).
   - The forms are drawn only for a reader whose rights (`GET /v1/me/rights`) hold `record_assessment`; **this is an offer,
     not the control**: a write the Conduit refuses (403, or the editor gate's refusal) is the 404 page and nothing is
     drawn as saved.
   - There is no edit and no delete: none exists in React or in the Conduit (no `PUT`, `PATCH` or `DELETE` on these paths).
3. **Evidence chosen from a saved view** (question 1, the owner's). The forms' evidence and entity checkboxes list the
   nodes of **one saved view of the case**, chosen on the page: *Choose evidence from* (a select of the case's saved
   views, `GET …/views`, `list_case_views`, then `GET …/views/{view_id}`, `open_case_view`, `app.py:4960`, read once, in
   the query as `&view=<id>`), each node by its type and label as the route sends it. A view past the cap is said with the
   route's three options in words (rule 2), and no checkbox is drawn.
4. **The row:** `assessment-export` gains Scenario AS's ids beside A13 to A15; its route stays empty (AE3 closes it).
   `/cases/assessment` joins `tree-govuk/routes.yaml` (union-merged).
5. **Scripts off and by keyboard**: tables, radios, checkboxes, buttons; `keyboard/assessment.spec.ts` (rule 13).

## What exists today (read at `cb78fbec1`)

- **No GOV.UK page** for any of it (`tree-govuk/routes.yaml:10-19`); the row `assessment-export` (`FUNCTIONS.yaml:284-290`,
  scenario "A13, A14, A15", route empty, status planned).
- **React** reads and records all three in the node inspector's *Judgements* section (`apps/workspace/src/inspector/
  Inspector.tsx:665-678`), through `packages/glass-shared/src/assessment/api.ts` (`POST` and `GET` of each, :61-178;
  `GET /v1/yardstick`, :189). It **picks evidence from the live working set's nodes** (`JudgementsPanel.tsx:61-65`,
  :375-386), which no HTTP read can give the page service: "every working-set route is a `POST`" (GG2e1's finding,
  `slices/GG2e1.md:35-36`).
- **There is no read of one node** (GG3d1, `slices/GG3d1.md:39`), so the page cannot label a citation it was not sent with
  its node.
- The access tests that already hold the routes: `tests/services/api/test_assessment_links_access.py` (:214, :224, :243,
  and the save refusals :273-290), `test_assessment_routes.py` (:239 another unit, :256 a judgement hidden for an
  unreadable reference), `test_assessments.py:229`.
- Scenario A's A13 and A14 (`spec/08_ACCEPTANCE_SCENARIOS.md:394-395`) and the retraction assertion (:473-516) are the
  React and over-the-wire proofs; no GOV.UK scenario exists.

## Questions (the proposal first)

1. **(owner) Where the evidence is chosen from, with scripts off.** React picks from the live working set, which the page
   service cannot read. (a) **From one saved view of the case, chosen on the page** (What 3): every route exists, nothing
   changes below the Glass, and a person can cite anything they can save into a view. A later part may add the live
   picker on the live graph page with scripts on (after WS4b). (b) A new Conduit read of the working set, a decision 11
   exception (the gap paper's GG2e1 finding), which would also serve AE2. (c) A field for typed node ids: not proposed
   (no person knows an id).
2. **The citations' names.** (a) **Counted as React counts them, with no names**, since there is no read of one node; a
   citation in the chosen view is named there. (b) Wait for GG3j's possible node read: not proposed.
3. **Who recorded it.** (a) **Left out, as ruled for 0.7.0.** (b) Shown, as the route sends it: against the ruling.
4. **One page or three.** (a) **One page, three sections** (one row; a tree holds one page per row, `server/pages.ts:133-136`).

## Round 1's steps

1. **The scenario first (decision 12):** write Scenario AS's rows in `spec/08` (where, below), its ids into the row.
2. The tests red on main.
3. The fixture `test/govuk/assessmentConduit.ts` (new), **refusing what the real routes refuse** (rule 15): no bearer or
   an unknown one 401; without `investigate` 403 `right_required`; a case the reader cannot see 404; a write without
   `record_assessment` 403, below the editor gate its refusal; a judgement with no supporting item 422
   `no_supporting_reference`; a citation the reader cannot verify 422 `unverifiable_citation`; a gap's hidden link 422
   `unverifiable_link`; a judgement with an unreadable reference **left out of the list in full** (ADR-046), and a gap's
   hidden entity left out with no count; the views list and one view, with a view past the cap answering the real
   route's `limit_exceeded`.
4. The page, the template, the words, the case page's link; then the forms.
5. Run the checks; report every refusal's words.

## Acceptance test

`OspreyFlow_Core/apps/pages/test/govuk/assessment.test.ts` (new, vitest, the real service for the GOV.UK tree),
`keyboard/assessment.spec.ts` (new) and `OspreyFlow_Build/tests/glass_trees/test_govuk_assessment_scenario.py` (new, pure:
AS's rows, the test's case titles, the row and the route list in step, each check with a planted twin).

| # | Case | Expected | The planted fault that shows it red |
| --- | --- | --- | --- |
| AS1 | **Access control, the reads, two readers** of different clearance over the leak test's world (the fixture answers each as the real routes would) | each page holds only what the routes sent that reader: the lower reader's page holds no judgement resting on an item above them, and nothing says one is missing | the page's render keyed by the case, not the session (the second reader served the first's answer) |
| AS2 | **Access control, a gap's hidden entity** | the gap with its visible entities only; its count the number sent; no "and 1 more" | a count taken from a total the route did not send |
| AS3 | **Access control, an assumption's hidden judgement** | the assumption without it; no placeholder | the judgement's id drawn as text |
| AS4 | **Access control, no right or no case:** without `investigate`; a case the reader cannot see; unsigned | the 404 page twice (byte for byte a path nothing serves); the sign-in redirect | the 403 drawn in words, telling a reader the case exists |
| AS5 | `case` empty, repeated, or not a plain identifier | the 404 page; nothing asked | the first of two values taken |
| AS6 | A judgement flagged for review, and one resting on replaced evidence | the flag's reason in words; "rests on evidence that has since been replaced" | the flag dropped |
| AS7 | Three empty lists | the three sentences | an empty table drawn |
| AS8 | No author or raiser drawn anywhere | no `author_name`, `raised_by_name` or principal id in the page | the name drawn |
| AS9 | The yardstick's bands drawn as the route sends them, in order | radios in the route's order and words | bands hard-coded |
| AS10 | **Access control, every write by a reader without `record_assessment`** | no form drawn; a forged `POST` (with a valid token) asks the Conduit, which refuses, and the 404 page is drawn | the page refusing by its own list and never asking (the fixture counts the call) |
| AS11 | **Access control, the editor gate:** a viewer holding `record_assessment` | the Conduit's refusal; the 404 page; nothing said saved | a `303` and the banner on a refused write |
| AS12 | Record a judgement with one supporting node from a chosen view | one `POST …/judgements` with exactly `{investigation_id, statement, probability_band, supporting, contradicting}`, the path's case id also in the body as the route takes it; `303`; the banner | `_csrf` or `view` in the body |
| AS13 | Record a judgement with no supporting node | the error summary, "Choose at least one item of supporting evidence."; nothing sent | the call made and the 422 drawn raw |
| AS14 | The Conduit refuses a citation (`unverifiable_citation`) | the words on the evidence field; the entry kept | a generic failure |
| AS15 | Record a gap, and an assumption linking two judgements | one `POST` each with exactly their fields; the gap's status `open` | a status field offered |
| AS16 | A view past the cap chosen as the evidence source | the three options in words; no checkbox | the first nodes drawn (rule 2) |
| AS17 | No `_csrf` on each form | refused before the handler; nothing sent (I17) | a form outside the check |
| AS18 | Every statement escaped (`<b>x</b>` drawn as text); no script, no handler, no inline style | as AP8 | `| safe` on a statement |
| AS19 | Keyboard, scripts off (`keyboard/assessment.spec.ts`; rule 13): each form completed by keyboard alone, the view chosen by its button | each ends at its banner | the view chosen only on change of the select (a script) |

## Checks

The page parts' list (GG3b's row, `$HOME` for the environment path), with `test_govuk_assessment_scenario.py`, the
vitest file and the keyboard spec (by hand until `test/govuk/ci-wiring.patch` is applied), and the Conduit's existing
`tests/services/api/test_assessment_routes.py` and `test_assessment_links_access.py` run unchanged (the fixture is held
to them).

## Where its scenario goes

`spec/08_ACCEPTANCE_SCENARIOS.md`: a new **Scenario AS — A case's assessment and its export on the GOV.UK tree (slices
AE1, AE2 and AE3)**, **directly after Scenario CS** (`## Scenario CS` at :928, before `## Scenario BD` at :1024). No part
on main or on the other drafting branches inserts a section directly after CS (they anchor after TS, BD, DR, DM, MS, HP,
AP, A, B, C and their own). **For the conductor:** the Cases stream (GR1f1 to GR1f3, GR1g, GR1e2) adds rows inside CS's
table: check the hunks with `git merge-tree` when both are cut.

## Files it edits in place

GR1a's case page's link list (one line); `tree-govuk/routes.yaml` and `server/pageList.ts` (union-merged);
`FUNCTIONS.yaml`'s `assessment-export` row (its scenario only). No Conduit file.

## Out of scope

Export (AE2, AE3); editing or removing a judgement, gap or assumption (no route); the live evidence picker (a later part,
after WS4b); the export ledger (`GET /v1/exports`, `READ_EXPORT_LEDGER`: Admin › Audit's, AD3v); `apps/workspace`.

## Proposed slices.tsv row

```tsv
AE1	R7	A case's assessment as a GOV.UK page at /cases/assessment?case=…: its judgements, gaps and assumptions as the routes send them (no author, counts only of what was sent), then recorded by form with evidence chosen from one of the case's saved views, scripts off (D295, D297; draft drafts_2026-11-29/themes_assess)	-	2	lane/slice-AE1	full	OspreyFlow_Core/apps/pages/test/govuk/assessment.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_assessment_scenario.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/assessment.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/AE1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_assessment_scenario.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/AE1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_assessment_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_cases_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py ../OspreyFlow_Build/tests/services/api/test_assessment_routes.py ../OspreyFlow_Build/tests/services/api/test_assessment_links_access.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/AE1 uv run --frozen ruff check .
```
