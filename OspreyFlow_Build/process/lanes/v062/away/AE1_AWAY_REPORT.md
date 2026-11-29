# AE1 away report: a case's assessment as a GOV.UK page, read and recorded by form

**Branch** `away/AE1`, from `origin/main` at `cb78fbec1`. Built by the away build session of 29 November 2026 on the server's build
account, alone, on the owner's word. Brief: `drafts/themes-assess:…/drafts_2026-11-29/themes_assess/AE1.md`. One round; no split was
needed (reads and forms together).

## What was built

- **`/cases/assessment?case=<id>[&view=<id>]`**, a new page module `apps/pages/server/assessment.ts` (id `assessment-export`, `GET` and
  `POST`, `trees: ["govuk"]`), its template `tree-govuk/assessment.njk` and its words and strict reader `server/views/assessmentWords.ts`.
  - **The reads**, each once, in order: `GET …/judgements`, `…/gaps`, `…/assumptions` (any refusal is the 404 page of a path nothing
    serves), then `GET /v1/me/rights`. Three GOV.UK tables: a judgement's statement, its band, its evidence as React counts it
    ("2 supporting items": the length of `supporting` as sent, no other count), "Rests on evidence that has since been replaced" when
    `resolved_citations` is not empty, and "Flagged for review: <the flag's own reason>" or "Not flagged"; a gap's question, its status
    in words (Open, Tasked, Answered, Closed) and "N linked entities" of those sent; an assumption's statement, what follows if false,
    and each linked judgement by its statement (from the judgements this page was sent). No author, no raiser, no id is drawn.
  - **The forms**, for a holder of `record_assessment` only (an offer: the Conduit decides): *Choose evidence from* (a GET form, a select
    of the case's saved views and its button *Use this view*; `&view=` in the address; the view opened once); *Record a judgement*
    (statement, probability as radios in the yardstick route's order and words, supporting evidence and contradicting evidence as
    checkboxes of the chosen view's nodes, each "Type: label"); *Record an intelligence gap* (question, linked entities; status always
    `open`, none offered); *Record an assumption* (statement, if it is false, linked judgements as checkboxes of the judgements sent).
    Each posts to the page's own address (the view in the query, never in the body), anti-forgery first, one call built field by
    field, then `303` back with the view and a GOV.UK notification banner said once (from the session, never the address).
  - Problems in what was typed: the GOV.UK error summary linked to the field, the field's own error message, what was typed kept,
    nothing sent. The Conduit's `no_supporting_reference`, `unverifiable_citation` and `unverifiable_link` are said on their field in the
    page's words (never the Conduit's words or the ids it names). Any other 422: "The entry was not accepted. Nothing was saved." A 5xx
    or no answer: "Nothing was saved" (502). Any other refusal of a write (403 right, 403 editor gate, 404): the 404 page, no banner.
  - A view past the cap: "This view is too large to list: 4 items against a limit of 2. No evidence is listed from it." and the three
    options in the boards page's words; no checkbox (rule 2). A view the reader may not see: the 404 page.
- **The case page links to it**: one line in `tree-govuk/cases.njk` ("The case's assessment", after the drawing boards link), its word
  and address in `casesWords.ts`.
- **Scenario AS** in `spec/08_ACCEPTANCE_SCENARIOS.md`, directly after Scenario CS (AS1 to AS19), and its pure test
  `OspreyFlow_Build/tests/glass_trees/test_govuk_assessment_scenario.py` (the rows, the page test's case titles, the row, the route
  list, the page module and the field census in step, every check with a planted twin: 37 cases).
- **The fixture** `test/govuk/assessmentConduit.ts`, refusing what the real routes refuse (rule 15): the router on the decoded path
  (405 for another method, 500 for an unmodelled case route, 404 otherwise); no bearer 401 "Not authenticated", an unknown one 401 with
  the resolver's words; `investigate` for the lists and `record_assessment` for the saves, 403 `right_required`, before the case's
  gate; no case, another unit and no level one 404 `investigation_not_found`; a Viewer's save the gate's 403 with the real
  `InsufficientAccessError` words; FastAPI's 422 `detail` list for a missing or mistyped field and a gap status outside the four;
  `no_supporting_reference`; `unverifiable_citation` naming the ids; `unverifiable_link` for a gap's hidden entity and an assumption's
  unshown judgement; ADR-046's hide-in-full, the superseded citation resolved forward (`resolved_citations`), the lazy contradicting
  flag (a write at read, as the real read does); a gap's and an assumption's hidden links left out; views listed as `visible_in`
  lists them, a private view of another's 404 `view_not_found`, a view past the cap the real 409 `limit_exceeded` with three options.
  Saves are kept, so the next read shows them.
- **Keyboard**: `test/govuk/keyboard/assessment.spec.ts` with `test/govuk/assessmentServer.ts` (rule 13): AK1 (scripts on) and AK3
  (scripts off) choose the view by its button and send all three forms by Tab, Space, typing and Enter, each ending at its banner and its
  new row; AK2 follows the error summary's link to the field.

## Red, then green (commands from the worktree's `OspreyFlow_Core`, `REPO=$HOME/away-assess`, through `~/osprey-d246/d246_ns.sh`)

- **Scenario first**, committed red (`dfc44742d`): `.venv/bin/python -m pytest -c ../OspreyFlow_Build/pytest.ini -q
  ../OspreyFlow_Build/tests/glass_trees/test_govuk_assessment_scenario.py` failed (`FileNotFoundError: …/assessment.test.ts`).
- **The page test red**: with `assessmentPage` taken out of `server/pageList.ts`,
  `npm exec --workspace apps/pages -- vitest run test/govuk/assessment.test.ts` → **21 failed | 2 passed (23)**. The two that passed are
  AS5 (a malformed address is the 404 page, which an unserved path already is) and the Default-tree case: both are vacuous without the
  page and are meaningful only with it.
- **Green**: the same command → **23 passed (23)**. Scenario test → **37 passed**.
- **Keyboard**: `sh -c 'cd apps/pages && npx playwright test --config test/govuk/playwright.config.ts keyboard/assessment.spec.ts
  keyboard/cases.spec.ts'` → **12 passed**. **Red**: with the *Use this view* button removed from the template (the select would then
  need a script), AK1 and AK3 **failed** ("Tab never reached the target"); the template was restored and the diff checked empty.
- Each check in `assessment.test.ts` is a function run on the real answer (finding nothing) and on the real answer with one thing
  changed (finding the fault): another reader's page served, a hidden-judgement sentence, a gap's count from a total, an id drawn,
  the 403 in words, the flag dropped, an empty table, a name drawn, bands reordered, the page never asking the Conduit, a `303` and
  banner on a refusal, `_csrf` or `view` in the body, a status sent, the first nodes past the cap, `<b>` unescaped and an inline style.
- **Neighbours**: `vitest run test/govuk/help.test.ts test/govuk/cases.test.ts test/govuk/case-views.test.ts test/govuk/cases-new.test.ts
  test/govuk/boards.test.ts test/govuk/boards-write.test.ts test/govuk/boards-draw.test.ts test/govuk/ask.test.ts` → first 3 failed
  (CS12, CS60, CS61: the case page's pinned stops lacked the new link, as they should), then fixed by adding the link to the pinned
  lists → **all pass** (cases and case-views: 59 passed).
- `npm run typecheck` 0, `npm run lint` 0, `node scripts/no_react_check.mjs` PASS, `ruff check .` all passed.
- Python lists and words: `test_govuk_assessment_scenario.py test_govuk_cases_scenario.py test_govuk_boards_scenario.py
  test_route_pins.py test_page_lists_merge.py test_functions_yaml.py test_tree_parity.py test_no_react_check.py test_pages_foundation.py
  test_design_gates_reach.py test_ui_words_check.py test_copy_says_no_client.py harness/test_pages_setting.py` → **906 passed**.

## Files touched

New: `apps/pages/server/assessment.ts`, `server/views/assessmentWords.ts`, `tree-govuk/assessment.njk`,
`test/govuk/assessment.test.ts`, `test/govuk/assessmentConduit.ts`, `test/govuk/assessmentServer.ts`,
`test/govuk/keyboard/assessment.spec.ts`, `OspreyFlow_Build/tests/glass_trees/test_govuk_assessment_scenario.py`.
Edited: `spec/08_ACCEPTANCE_SCENARIOS.md` (Scenario AS, inserted after CS), `apps/pages/FUNCTIONS.yaml` (the row's scenario ids and
its comment only), `server/views/boardsWords.ts` (exports only: `readNode`, `itemLabel` and three interfaces, so a view's node is read
and named as the boards page reads and names it), `server/views/casesWords.ts` and `tree-govuk/cases.njk` (the link),
`test/govuk/casesServer.ts`, `test/govuk/keyboard/cases.spec.ts`, `test/govuk/cases.test.ts`, `test/govuk/case-views.test.ts` (the case
page's pinned stops now hold the link). No Conduit file, no `apps/workspace` file.

## Shared lists added to

`tree-govuk/routes.yaml` (`/cases/assessment`, at the end), `server/pageList.ts` (one import, one entry), `FUNCTIONS.yaml`'s
`assessment-export` row (AS1 to AS19 after A13 to A15; route still empty, status planned).

## Questions built to (a), for the owner to confirm

- Q1 (evidence from one saved view chosen on the page): **settled by the owner's E-1 (a)**, built so.
- Q2 (citations counted, not named): built to (a).
- Q3 (who recorded it left out): settled by RULINGS (26 November, "Who made it … left out for 0.7.0"), built so.
- Q4 (one page, three sections): built to (a).
- Not in the brief, built to the nearest proposal: the judgement form is drawn even with no view chosen (its evidence fields say
  "Choose a saved view above to list its items."), so that a post with none is AS13's error summary; the gap and assumption forms need
  no view. A failed read of the yardstick, the views list or the chosen view offers no form and says so, the tables still drawn; a
  refused chosen view is the 404 page. A flagged judgement with no reason says "Flagged for review: no reason was recorded".

## Anything of the owner's kind

- **A flag's reason can name a node id.** The real Conduit writes `flag_reason = "cited node {node_id} was superseded"`
  (`services/api/assessments.py`, `flag_judgements_citing_superseded_node`). The brief asks for the flag's own words, so the page draws
  the reason as sent and that id appears as text. React does the same. If the owner wants no id on the GOV.UK page, the page would say
  "Flagged for review" with its own words instead; that is a one-line change, not made.
- **The Conduit takes any `probability_band`.** `SaveJudgementRequest.probability_band` is a free string and the store does not check
  it against the yardstick; the page checks the band against `GET /v1/yardstick` before sending, but a direct call is not held. A
  Conduit part, not made.
- **`contradicting` citations are not verified at save** (only `supporting` is), so a forged form may store a contradicting id the
  saver cannot see; the read then flags the judgement for every reader. Existing Conduit behaviour, recorded, not changed.

## What I could not check

- `tests/services/api/test_assessment_routes.py` and `test_assessment_links_access.py` need the live stores (Postgres and ArcadeDB),
  which the test wrapper does not start: 9 of 30 failed here on connection (`getaddrinfo() returned empty list`), 21 passed. No Conduit
  file was changed, so they are as on main; they were not run against a stack.
- The whole `npm test --workspace apps/pages` suite was not run (the part's own files and its neighbours were).
- The keyboard spec was run in Chromium only.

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
