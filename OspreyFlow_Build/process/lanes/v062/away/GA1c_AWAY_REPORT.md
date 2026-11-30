# GA1c away report: accepting or rejecting a model's proposal on the case's GOV.UK Ask page, scripts off (29 November 2026, away build session)

Branch `away/GA1c`, made from `away/GA1b` at `b70f2a347`. Nothing was pushed or merged, and `main` is untouched. Every test ran
through `REPO=~/away-ask ~/osprey-d246/d246_ns.sh` from `OspreyFlow_Core`, at nice 19. All data is synthetic.

These files were not edited: `OspreyFlow_Core/Makefile`, `.github/workflows/ci.yml`, `spec/06_DECISIONS.md`,
`spec/ADR_RESERVATIONS.md`, `osprey.yaml` and `data/`. There is no Conduit change and no decision record.

**A note on GA1b's branch.** Making this branch, I found that GA1b's keyboard and scripts-off changes (`askServer.ts`, AK3, AO3)
were never committed, though GA1b's report names them. `away/GA1c` had no commit of its own yet, so:
- I committed them on `away/GA1b` (`4d096435d`) and noted it in GA1b's report (`b70f2a347`);
- then I made `away/GA1c` again from `away/GA1b` (`git checkout -B`). No rebase, and no other branch was touched.

## What was built

On the case's own conversation (`/cases/ask?case=<id>`), each **pending** proposal carries two forms:
- *Accept as inferred* and *Reject*;
- each with the anti-forgery token, the proposal's id in a hidden field alone, and the answer's position (`answer`, 1 to 9,999).

They are offered when `GET /v1/me/rights` holds `extract_files` and the reader's level on the case is Editor or Author. Both are
read from the two calls GA1b already makes, so there is no new read. Above an answer's proposals, once, the page says "Accept as
inferred: it is added to the case marked as the model's, until a person confirms it." and "Reject: nothing is added.". Each
button carries the proposal's name for a screen reader, in the GOV.UK way: "Accept as inferred<hidden> Person · MERCER, Dana ·
82%</hidden>".

- **A review posts once:**
  - `POST /v1/investigations/{id}/questions/candidates/{candidate_id}/accept` or `/reject`, with no body, and then a `303` to
    `/cases/ask?case=<id>#answer-<n>`.
  - The answer's time carries `id="answer-<n>"`, its position, never an id.
  - The page it returns to says once, from the session: "Accepted, inferred: the proposal is in the case, marked as the model's,
    until a person confirms it." or "Rejected: nothing was added to the case.".
- **States:** an accepted proposal now reads "accepted, inferred". It read "accepted" under GA1a. The state now says what rule 5
  makes it.
- **Refusals:**
  - The route's 403 (no `extract_files`, or a Viewer): "You cannot review the model's proposals in this case" (a 403), with the
    way to the conversation.
  - Its 404 (no level, another unit or no such case; another unit's candidate, or none): the page of a path nothing serves, so
    nothing says the candidate exists.
  - Its 409 `candidate_not_pending`: "Someone has already reviewed this proposal" in the error summary, and the conversation read
    again with the state now (a 409). The 409's body is never shown.
  - No answer, or a fault with no words: a 502 that says "the review may or may not have been made", and to look at the
    conversation before trying again.
  - A 401: sign in again.
  - A post that is not a review's form or the question's (no candidate, a position that is not a number from 1, a field twice,
    an unknown action, an extra field, a candidate that is not a plain value): the 404 page, and nothing is asked.

## Built to (a), for the owner to confirm

- Q1: one at a time, in the case's own conversation.
- Q2: buttons only on a pending proposal, with `extract_files` at Editor or Author.
- Q3: accept says "inferred" and never "confirm" of what it does. Two small changes from the brief's words:
  - **The state's words are lower case, "accepted, inferred"**, as GA1a's states are ("proposed by the model, not yet
    reviewed", "rejected"). The brief wrote "Accepted, inferred". The banner after an accept begins "Accepted, inferred: …".
  - **The two sentences end with a full stop.**
- Q4: a 409 is said, and the conversation read again.
- Q5: a `303` to `#answer-<n>`, with the banner kept in the session.
- **Not in the brief:**
  - The proposal's `id` moves, in GA1a's field census, from "left out" to "drawn". It is drawn only as the value of a review
    form's hidden field, never as words. Scenario AC's "Left out, by field name" sentence and GA1a's id check (AC12) say so, and
    AC43 holds it.
  - Neither the route nor this page checks the answer's position against the conversation. It is only the way back.

## The routes' order, read from the real routes

`test_govuk_ask_scenario.py` now runs the real accept and reject routes (`review_answer`), with the real `QuestionsService` over
the world's candidates, for twelve refusals each. The routes refuse in this order:
1. the right (`right_required extract_files`, 403), before the case, so no such case gets the same answer as nothing without
   the right;
2. the case's gate (404) and level (a Viewer: 403, even for another unit's candidate);
3. the candidate: another unit's is the same `404 extraction_candidate_not_found` as a missing one;
4. not pending (`409 candidate_not_pending`), for an accepted proposal and for a rejected one.

Between the candidate and not pending, the real service also checks that the candidate's document is visible
(`DocumentNotFoundError`). **That step is not in the fixture**, because no candidate in the world is on a document a reader
cannot see. A real reject of the pending proposal answers `200 {"status": "rejected"}`, which the fixture serves.

A real accept passes every gate and then fails in the test fake (`FakeGraphPort` has no `upsert_nodes`). So the fixture's accept
answer is held to the route's model, `QuestionAccepted`, not to a real answer.

## Red, then green

Red, at `3223bb2f3` (tests, rows and fixture only):
- `vitest run test/govuk/ask-review.test.ts`: **9 failed, 3 passed.**
  - AC38 and AC43 passed before the build, because a page that has no review action answers any such post with the 404 page
    and draws no id.
  - AC45 is the fixture's own case.
- The scenario test: 7 failed, 52 passed (the census, the left-out sentence and its plants).

Green, at `928aef0dc` and `968e9f193`, with the same commands:
- `ask-review.test.ts`, `ask-post.test.ts` and `ask.test.ts`: **54 passed**;
- the scenario test: **59 passed**;
- the browser cases (`playwright test -c test/govuk/playwright.config.ts keyboard/ask.spec.ts scripts-off/ask.spec.ts`):
  **8 passed** (AK1-AK4, AO1-AO4).

Each case's planted fault is in the test, at its call site. Two more:
- **AK4, the real template.** *Accept* given `tabindex="-1"` in `ask.njk`: `expect(locator).toBeFocused() failed`. The
  template was then restored.
- **The browser's own name for the button.** The first build named the buttons "Accept as inferred: <hidden>…" and Chromium
  named them "Accept as inferred : Person · …", with a space before the colon, because the stylesheet's `visually-hidden` is a
  block. AK4 failed on it. The GOV.UK form (no colon) fixed it.

The row's checks, at `968e9f193`:
- `npm run lint`, `npm run typecheck`, `node scripts/no_react_check.mjs` and `ruff check .`: all pass.
- The row's Python list: **898 passed**.
- `npm test --workspace apps/pages`: **1,316 passed, 2 failed.** The two are the traversal probes (`assetsTraversal.test.ts`,
  `foundation.test.ts`), which fail the same way on a clean `origin/main` (GA1b's report has the check).

## Files touched

- `apps/pages/server/ask.ts`:
  - `reviewPost`;
  - `drawPage` now takes the request, says the banner, and has a page-wide problem (`alert`);
  - the error summary is drawn from `summary`.
- `apps/pages/server/views/askWords.ts`: `REVIEW_WORDS`, `reviewFields`, `offers` (`mayAsk` is kept, and wraps it),
  `EXTRACT_FILES`, the proposal's `id`, `pending` and the answer's `reviewable`, the accepted state's words, and the census.
- `apps/pages/tree-govuk/ask.njk`: the review forms, the anchor, the banner, and the two new states.
- Tests:
  - `test/govuk/ask-review.test.ts` (new);
  - `askConduit.ts`: the two review routes in the real order, a review changing the proposal's state everywhere it is sent,
    and `extract_files` for the analyst;
  - `askWorld.json`: `reviewing`;
  - `askServer.ts`, `keyboard/ask.spec.ts` and `scripts-off/ask.spec.ts`: AK4 and AO4, and AK3's Tab count;
  - `ask.test.ts` (GA1a) and `ask-post.test.ts` (GA1b), changed only where the forms change them: the accepted state's words; a
    proposal read without its forms; the id check without the hidden candidate field; the review forms read apart from the
    question's; the Editor's stops.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_ask_scenario.py`:
  - ids AC1 to AC45, with the review rows naming `ask-review.test.ts`;
  - the review prose;
  - `extract_files` among the fixture's asked rights;
  - `review_answer`, `real_review_refusals` and `review_fixture_problems`, with three tests and three plants.
- `OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md`:
  - Scenario AC's subsection "Accepting or rejecting a model's proposal, scripts off (slice GA1c)", with rows AC34 to AC45;
  - GA1a's state words and its left-out sentence (the proposal's `id`).
- `apps/pages/FUNCTIONS.yaml`: the `ask-chat` row's scenario is AC1 to AC45. Its route stays empty, and it stays `planned`.

## Shared lists added to

`FUNCTIONS.yaml`'s `ask-chat` scenario ids. Nothing else.

## Review as a stranger: gaps, and what could not be checked

Faults found in review and fixed:
- "says once" was tied to the first proposal being pending;
- the "confirmed" check read GA1a's own "not as confirmed";
- a plant landed on a review form instead of the question form;
- the specs' server sent a review to the wrong fixture;
- the colon in the buttons' accessible names.

Not checked:
- **A real accept that writes.** The fake graph cannot.
- **The document-visibility refusal.** It is between the candidate and not pending, and it is not modelled (above).
- **A real stack**, and the stream's delta after an accept.
- **A view's proposals.** They are GA1d's.
- **Two readers reviewing at the same moment** is AC37's 409, shown with one reader posting a stale form. Two browsers were not
  run.
