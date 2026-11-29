# GA1d away report: a saved view's own conversation on the GOV.UK Ask page, scripts off (29 November 2026, away build session)

Branch `away/GA1d`, made from `away/GA1c` at `1eb952e77`, which already holds GR1d through `origin/main` (`ee0ab51af`), so no merge
was made. Nothing was pushed or merged, and `main` is untouched. Every test ran through `REPO=~/away-ask ~/osprey-d246/d246_ns.sh`
from `OspreyFlow_Core`, at nice 19. All data is synthetic.

These files were not edited: `OspreyFlow_Core/Makefile`, `.github/workflows/ci.yml`, `spec/06_DECISIONS.md`,
`spec/ADR_RESERVATIONS.md`, `osprey.yaml` and `data/`. There is no Conduit change and no decision record, so no diff file.
`graphify` is not on this account's PATH, so `graphify update .` was not run.

## What was built

**The page.** `/cases/ask?case=<id>&view=<id>` is the Ask page for one saved view (ADR-144 decision 4).
- It reads, in this order and once each: `GET .../questions?view_id=<id>` (the case's gate and the view's), then `GET .../views`
  (the list the case's page reads; never `GET .../views/{view_id}`), then `GET /v1/me/rights` and `GET /v1/investigations`.
- Its heading (and title) is the view's name. Under it: "Asked in the view “<name>”: the model reads only this view's documents.",
  then the view's own conversation, under "The view's own conversation: …". The case's conversation is never on it, and the view's
  never on the case's page.
- A view of the reader's own that is not shared says "This view is private to you until you share it." above the form. It is read
  from `CaseView.shared` alone: a view the reader may see that is not shared is their own, so no id is compared.
- GA1b's form and GA1c's review forms work the same in a view. They still post to the page's own address, which now carries the view.
  - An ask and a check send exactly `question`, `read_from: "case"` and `view_id`.
  - An accept or a reject sends `?view_id=<id>`.
  - Each `303`s back to the view's page (a review to `#answer-<n>`).
  - The review's banner is kept in the session with the view, so it is said on that view's page and not on the case's.
- In a view, the page's own sentences say the view: the form's "About: what this view holds, searched with your question's words",
  its hint, "Nobody has asked a question in this view yet.", the could-not-be-read words, and the not-asked and not-reviewed pages,
  whose link goes back to the view's conversation ("Go to the view's conversation").
- **One 404 page.** Each of these is the page of a path nothing serves, with none of the Conduit's words:
  - a view the reader may not see (another's private view, another case's, none at all), on the read and on every post;
  - a view deleted between the conversation's read and the list's (it is not in the list), never a page drawn from the earlier read;
  - a `view` that is not a plain value named once, or longer than the routes take (64 characters). For these the page asks nothing.
- A list that cannot be read (no answer, a 5xx, a body that is not the route's) is the could-not-be-read page (502).
- The view's id is in no words: only in the page's own address and the error pages' link back to it.

**GR1d's list.** Each row of the case's saved views now has *Ask about this view*, first in its "What you can do" cell: a link to
`/cases/ask?case=<id>&view=<id>`, by the view's id, with the view's name in a visually hidden part (the GOV.UK form, no colon).
`caseViewsWords.ts` gains `askAboutHref`, the row's `askAbout` and `shared`, and `viewNamed`. `viewNamed` reads the list with GR1d's own
strict reader (`rowOf`, which now takes no reader where whose view it is is not asked) and returns the named view's name and
`shared`, `null` when it is not in the list, or `undefined` when the body is not the route's.

**The fixture Conduit** (`askConduit.ts` over `askWorld.json`) now models every route that takes a view's id, in the real order:
- the router, the bearer, the right, the case's gate and level;
- then the id's length (FastAPI's 422: the query's for a read or a review, the body's for a post, a post's body checked whole first);
- then the view store's gate: one `404 {"error": "view_not_found"}` for a hidden view and for none.

And it keeps the conversations apart:
- a view's conversation is served from `sent_in_view`, never from `sent`;
- a question asked in a view is kept there, its proposals marked with the view;
- a proposal kept with a view is found only with that view named. Without it, or through another view, it is the same
  `404 extraction_candidate_not_found` as a missing one.
- `GET .../views` (the Viewer's level alone, no right) is `views_sent`.

The world gains three saved views (the senior's own private one, the junior's shared one, the junior's own private one), four
view-kept entries, a view-kept proposal, and the real routes' answers for all of the above.

## Held to the real routes, in-process

`test_govuk_ask_scenario.py` now runs, in its own process over the same world, with the real in-memory view store
(`InMemoryCaseViewStore`, seeded from `saved_views`):
- the real `list_case_views` (its graph replaced by a fake that fails if touched, since the world's views are filtered ones);
- `list_questions_route` with `view_id`, through the real `QuestionsService.history` and the candidates fake that honours
  `readable_view()`;
- both asking routes with `view_id`, up to and through the view's gate;
- both review routes with `?view_id=`, through the real service.

`real_view_answers` collects every answer and refusal. `test_the_fixtures_view_answers_are_the_real_routes` fails unless the world
holds exactly what they answer. Three more tests read the routes themselves:
- `test_the_view_routes_refuse_in_the_fixtures_order`: the right and the case before the view, the level before the body, the body
  before the view. A hidden view is the same 404 as none, on every route. A view's proposal is not found without its view, nor
  through another. A reject in a view is `200 {"status": "rejected"}`. The list needs the level alone.
- `test_the_conversations_are_kept_apart`: no entry is in both. An entry moved to the case's conversation (its `view_id` taken off)
  is then sent there, so the route's filter is what keeps them apart.
- `test_the_view_fixture_check_fails_for_each_planted_fault`: five plants, plus the junior's private view shared, after which the
  senior is sent its conversation (the store is what refuses).

**What could not be run in-process:**
- **A passing ask or will-read in a view.** It needs the working set's `filtered_view` and the case search, and then a model: the
  fake stores fail there (a 500), so only the refusals are held. The fixture answers an ask in a view with GA1b's answer, and a
  will-read with GA1b's will-read, held to the models but not to a real view-scoped read. That only what the view holds is read
  under *Whole case* is the Conduit's `_gather_case` (`view_node_ids`), which is read, not run.
- **A real accept in a view.** As in GA1c, the fake graph cannot write a node, so the accept's answer is held to `QuestionAccepted`
  alone. The view's gate before it is held.

## Built to (a), for the owner to confirm

The brief's four answers, each (a), as written:
1. Reached from GR1d's list by *Ask about this view*, with the heading and the sentence from one `GET .../views`.
2. Asking and reviewing as GA1b and GA1c, with `view_id` on every call.
3. The private sentence. It is "This view is private to you until you share it.": the workspace's words, "private to you until you
   share it", in a sentence of the page's own, because the workspace's own sentence ("Asking in the view <name>, private to you until
   you share it.") would repeat the line under the heading. The scenario test holds the words to both files.
4. One 404 page.

**Not in the brief, built the conservative way:**
- **The will-read in a view sends `view_id` too.** The brief names the ask, the read and the reviews. "One page has one way of
  asking", and a check that read the whole case would say what the ask will not read.
- **A `view` longer than 64 characters** is the 404 page and asks nothing, as a slash does. The routes would refuse it with a 422,
  which a review would otherwise have said as "may or may not have been made".
- **The view's sentences on the page's own pages:** the about line, the hint, no question, could not be read, and the not-asked and
  not-reviewed pages say "the view's conversation" and link to it. These are the page's own words, and none is the workspace's.
- **The private sentence is said to a Viewer too** (their own private view, with no form), in the same place.
- **The heading is the view's name and the page's title is the same.** "Ask & Chat" is not in a view's heading. The way back is still
  "Back to the case".

## Red, then green

Red, at `2c68d5713` (rows, tests, fixture and world; no product code):
- `vitest run test/govuk/ask-view.test.ts …`: **11 failed, 1 passed** (AC57, the fixture's own case, passes, as GA1c's AC45 did).
  GA1a's, GA1b's and GA1c's 54 still passed.
- The scenario test: **13 failed, 54 passed** (the cited words "Ask about this view", the sent census, the workspace's words, and
  the plants that need the real inputs green). The view fixture's own four tests passed, as the world was filled from the routes.

Green, at `552fc61ff` and `85119e7c3`, with the same commands:
- `ask-view.test.ts`, `ask.test.ts`, `ask-post.test.ts`, `ask-review.test.ts` and GR1d's `case-views.test.ts`: **89 passed**.
- `test_govuk_ask_scenario.py`: **67 passed**. With `test_govuk_cases_scenario.py` alongside: **137 passed**.
- The browser cases (`playwright test -c test/govuk/playwright.config.ts keyboard/ask.spec.ts scripts-off/ask.spec.ts
  keyboard/cases.spec.ts scripts-off/cases.spec.ts`): **26 passed** (AK1-AK6, AO1-AO6, CK1-CK9, CO1-CO5).

Each case's planted fault is in the test, at its call site, and each was seen red with its anchor present. Four more plants, in the
real code, each seen red and then restored:
- **The new link out of the tab order** (`tabindex="-1"` on it in `case-views.njk`): AK5, `expect(stops).toContain("a: Ask about
  this view Berth four watch")` failed.
- **A review sent without the view's id** (`...inView(at)` taken off `reviewPost`'s call in `ask.ts`): AK6 failed
  (`#answer-1` expected; the fixture's 404 left the page), and so did AC49.
- **An ask and a check sent without the view's id** (`askBody(question)`): AC48 and AC50 failed.
- **A deleted view drawn from the earlier read** (the `null` from `viewNamed` drawn as a page): AC51 failed.

The row's checks (`checks.sh`), at `d921965de`, then the one fault fixed in `2efbb916d`:
- `npm run lint`, `node scripts/no_react_check.mjs` and `ruff check .`: all pass.
- The row's Python list (route pins, page lists merge, the four GOV.UK scenarios, functions, tree parity, no-React, foundation,
  design gates, UI words, copy, pages setting): **906 passed**.
- `npm run typecheck` **failed on a fault of this slice's**: AC50's list of forms was typed as a union, not `Record<string, string>`
  (TS2345). Fixed in `2efbb916d`; the typecheck and lint then pass, and `ask-view.test.ts` with `case-views.test.ts` is 35 passed.
- `npm test --workspace apps/pages`: **1,327 passed, 3 failed, none of them this slice's**:
  - `test/server/assetsTraversal.test.ts` and `test/server/foundation.test.ts` (the traversal probes), which fail the same way on a
    clean `origin/main` (GA1b's report has the check);
  - `case-views.test.ts` CS61 ("the reader fails for a missing field …") timed out at 5 s under the full run's load. Run alone after
    the fix it passes (with the rest of that file and `ask-view.test.ts`: 35 passed).

## Files touched

- `apps/pages/server/ask.ts`: `At` (the case and the view), `atOf`, `inView`, the views' read in `drawPage`, `view_id` on every
  call, the view's banner, and the view's words in `render`.
- `apps/pages/server/views/askWords.ts`: `VIEW_WORDS`, `MAX_VIEW_ID`, `askBody`'s view, and `SENT` (`view_id` moved from left out
  to sent).
- `apps/pages/server/views/caseViewsWords.ts`: `askAbout`, `askAboutHref`, the row's `shared` and `askAbout`, `rowOf`'s optional
  reader, and `viewNamed`.
- `apps/pages/tree-govuk/ask.njk`: the view's line and the private sentence.
- `apps/pages/tree-govuk/case-views.njk`: *Ask about this view* on each row.
- Tests:
  - `test/govuk/ask-view.test.ts` (new): AC46 to AC57;
  - `askConduit.ts` and `askWorld.json`: the saved views, as above;
  - `askServer.ts`: the specs' server sends `GET .../views` to the ask fixture, and the cases fixture's reader is the senior's account;
  - `keyboard/ask.spec.ts` and `scripts-off/ask.spec.ts`: AK5, AK6, AO5 and AO6.
  - **GR1d's checks changed only where the new link makes them untrue:** `case-views.test.ts`'s CS60 stop list (both copies) and
    `casesServer.ts`'s `VIEWS_TAB_ORDER` each gain the row's *Ask about this view* stop. Nothing else of GR1d's tests changed, and
    `test_govuk_cases_scenario.py` is untouched and green.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_ask_scenario.py`:
  - ids AC1 to AC57, with the view rows (from `FIRST_VIEW_ROW = 46`) naming `ask-view.test.ts`;
  - the view prose;
  - the private sentence in `WORKSPACE_WORDS`;
  - the view store in `route_answer`, `post_answer` and `review_answer`;
  - `views_answer`, `real_view_answers` and `view_fixture_problems`, and the four tests above;
  - four new plants.
  - **GA1b's frozen census changed where the view makes it untrue:** `SENT_FIELDS` gains `view_id` and `LEFT_OUT_OF_A_POST` loses it.
    The "sends the engine" plant's anchor follows the new `SENT` line. "The left-out view dropped from the sent sentence" became "the
    view's id dropped from the sent sentence", held by a new check that the sentence names what is sent.
- `OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md`:
  - Scenario AC's subsection "A saved view's own conversation, scripts off (slice GA1d)", with rows AC46 to AC57;
  - GA1a's "case's own conversation only" parenthesis and GA1b's "Sent and read" sentence, changed only where they became untrue;
  - GR1d's CS60, whose list of the case page's stops now names the new link.
- `apps/pages/FUNCTIONS.yaml`: the `ask-chat` row's scenario is AC1 to AC57. Its route stays empty, and it stays `planned`.

## Shared lists added to

`FUNCTIONS.yaml`'s `ask-chat` scenario ids. `routes.yaml` is unchanged (the same path). No other list was added to.

## Review as a stranger: gaps, and what could not be checked

Faults found in review and fixed:
- AC54's plant first landed on the row's other link (GG2b's view address comes first in the row).
- The prose check for the one 404 page was matched by a row's words as well as the paragraph's, so its plant could not fail it. It
  now needs the paragraph's bold sentence.
- A review in a view with an id the routes refuse would have been said as "may or may not have been made" (the route's 422). The
  page now refuses such an id itself.
- GR1d's CS60 row text no longer listed the case page's stops truly.

Not checked:
- **A real stack, a real model and a real view-scoped read** (above). The successful ask and will-read in a view, and a real accept,
  are held to the models, not to real answers.
- **A view of chosen nodes.** The world's views are filtered ones, so the real list route reads no graph. The chosen count and the
  first item are GR1d's, held by its own tests, and this page reads neither.
- **Two readers at once:** someone deleting a view while another asks in it, past the list's read. The route refuses the post with
  the 404, which the page says as the 404 page (AC50 shows it for a hidden view), but the race itself was not run.
