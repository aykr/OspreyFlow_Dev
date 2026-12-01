# GA1e away report: *Show all on graph* and *Save as a view* under an Ask & Chat answer on the GOV.UK pages (29 November 2026, away build session)

Branch `away/GA1e`, made from `away/GA1f` at `d5b8a19d7`, which already holds GA1a to GA1d, GA1f, GR1d, GG2b, GG2e, GG2f1 and
GG2f1a, GG4i2 and GG4i3, so no merge was made. Nothing was pushed or merged, and `main` is untouched. Every test ran through
`REPO=/home/ospreyflow_build/away-ask ~/osprey-d246/d246_ns.sh` from `OspreyFlow_Core`, at nice 19. All data is synthetic. Only
Chromium can run here, so every browser case was run in Chromium alone.

These files were not edited: `OspreyFlow_Core/Makefile`, `.github/workflows/ci.yml`, `spec/06_DECISIONS.md`,
`spec/ADR_RESERVATIONS.md`, `apps/pages/PARITY_EXCEPTIONS.yaml`, `osprey.yaml` and `data/`. There is no Conduit change and no decision
record, and no parity word is needed (the live page selects on arrival, as the workspace does: question 2 (a)), so there is no diff file.
`graphify` is not on this account's PATH, so `graphify update .` was not run.

**Merge order.** On the owner's word, this part was built whole, question 5 (a) included, but **it merges after GG2e, and so after
WS4b** (decision 9): *Show all on graph* lands on GG2e's live page, and the live page's module is the one module change. Scenario AC's
GA1e subsection says so.

## What was built

**Under each answer of the case's own conversation** (`/cases/ask?case=<id>`) whose markers stand for any item (its graph facts' nodes
and links, and the nodes of the records its search found), the page offers, in a group named "This answer's items":
- *Show all on graph*, to a reader holding `investigate` at the Editor's or the Author's level on the case;
- *Save as a view*, to any reader holding `investigate`, with a labelled "View name" field filled with `answerViewName`'s name.

Each is a plain form posting to the page's own address with the anti-forgery token and **the answer's own id alone**, in a hidden field
(`answer_id`). Each button and the name's label carry the question for a screen reader, in the GOV.UK way ("Show all on graph<hidden>
for “Who is Vance linked to?”</hidden>"). An answer that stands for links and no node is offered *Show all on graph* alone. Who is offered
what is read from the two calls GA1b already makes (`GET /v1/me/rights` and the reader's cases), so there is no new read. A saved view's
own conversation (GA1d's `&view=`) offers neither, and a hand post naming a view is the 404 page.

**The server half** reads the conversation again on each post (`GET .../questions`, once), finds that answer with the strict reader
(`answerNamed`), and works out its items with the shared package's `answerIds`. No node's or link's id is ever on the page, so none can be
forged into a write (rule 7). An answer not in this reader's conversation (one the route leaves out for them included), an answer with no
item, an id that is not a plain value named once, a form with any other field, and a post naming a saved view are the page of a path
nothing serves, with nothing written.
- **Show all on graph:** one `POST .../working-set/add-by-ids` of exactly the answer's `node_ids` and `link_ids`, each once, then a `303`
  to `/cases/graph?case=<id>&answer=<id>`. The live page's banner, kept in the session so a link cannot forge it, says once "‹n› items put
  on the case's graph." and, when the route counts any it could not show, "‹k› could not be shown.", never which.
  - Past the cap (the route's `409 limit_exceeded`): the cap's sentence (`capSentence`, through GG2f2's `capOf`), "Nothing has been
    added.", and three choices: *Save as a view* first, its form filled ("Save as a view keeps them all…", rule 2), then *Save a smaller
    view…* (the case page's form, the cap's `filter`), then the way back to the conversation. One add, never a part of the ids again.
  - A Viewer's hand post: the route's 403 in the add-by-list page's words, "You need the Editor level on this case to change its graph.
    Nothing was added.". No answer or a 5xx: a 502 saying the items may or may not have been put on the graph, with links to the live
    graph and the conversation. A 401: to sign in again. The route's 404: the 404 page.
- **Save as a view:** the name's spaces at either end taken off (as the workspace's form does), then one `POST .../views` of exactly
  `name` and `node_ids`, no layout, window or filter, then a `303` to `#answer-<n>`, where "Saved as a view: ‹name›." is said once with an
  *Open the view* link to GG2b's `/cases/views?case=<id>&view=<id>`. The view is read back with GR1d's own strict reader (`savedViewOf`
  over `rowOf`).
  - A name empty, of spaces alone or over 200 characters (counted by code point): the error summary, its link to the field, the name
    kept, nothing sent. An answer of more than 10,000 nodes: refused on the page with the figure, nothing sent, never the first 10,000.
  - The route's 403: "You cannot save views in this case. Nothing was saved."; its 422: the page's own words; no answer: a 502 that says
    the view may or may not have been saved, with a link to the case's saved views.

**The live page** (`modules/graph/live-graph.page.ts`, the one module change, with its logic in `liveAnswer.ts`): when the address names
an answer (`answer=`, one plain value), the module reads the conversation once through the page service's forwarder as the page opens,
and once the graph is first drawn selects that answer's nodes on the canvas (in the answer's order) and brings the first into view, as the
workspace does. An answer not in the reader's conversation selects nothing. `liveGraph.ts` says the banner and reads nothing of the
answer.

**I11.** `answerIds` and `answerViewName` moved to `packages/glass-shared/src/questions/answerActions.ts` with no change of behaviour (the
parameter now names only the two fields read, so the route's `QuestionAnswer` and the page's strict reading both fit). The workspace's
`apps/workspace/src/questions/AnswerActions.tsx` imports them and gives them on, so its callers (`showAnswer.ts`, `App.tsx`, the tests)
are untouched. The compiled pages service's stub (`server/types/glassShared.d.ts`) declares them, held both ways to the package's types by
`ask-actions.test.ts`.

## Held to the real routes, in process

`test_govuk_ask_scenario.py` now runs the two real write routes in its own process over the same world (`write_answer`): the real app's
`add_by_ids_route` (its right, `InvestigationEditorDep`, the body's validation, the real `WorkingSetService.add_by_ids` over the world's
working set and graph through the fake graph's own access step, and the cap) and `save_case_view` (its right, `InvestigationViewerDep`, the
body, the real in-memory view store and `wired`'s count of what this reader may see). `real_action_answers` collects:
- each add the page makes and each save (the senior's two; both readers' saves, since a Viewer may save);
- the add of items the Vault no longer holds (`adding.gone`: `not_shown` 2) and past a cap of 4 (`adding.cap`, the 409 with the three
  options, `save_as_view` first);
- every refusal in order (the right before the case, the case's gate before the level, the level before the body; 50,001 ids to add,
  10,001 to save, an empty or 201-character name).

`test_the_fixtures_actions_are_the_real_routes` fails unless the world's `adding` and `saving` hold exactly that (`<made>` stands for the
store's own id and time, `<as sent>` for what a refusal echoes whole). `test_the_action_routes_refuse_in_the_fixtures_order` reads the
order from the routes themselves, and `test_the_action_fixture_check_fails_for_each_planted_fault` plants six faults in the world. The
fixture Conduit (`askConduit.ts`) refuses both routes in that order and answers only what the world holds for the reader and the ids
posted exactly; anything else is "not modelled" (500), never a grant of its own. `ask-actions.test.ts` AC72 holds the running fixture to
the same answers, a lax world (a Viewer let through) told apart.

**What could not be run in process:** the add's publish to the case's stream (the stream is GG2e's fixture in the browser case, whose
snapshot holds the answer's items as the add would leave them) and the history step (a stand-in that records nothing). The audit row is
the scenario's existing stand-in.

## Built to (a), for the owner to confirm

The brief's six answers, each (a), with the coordinator's settled points:
1. Only the answer's own id, in a hidden field; the server half reads the conversation once and works out the ids with `answerIds`, moved
   to `glass-shared` with `answerViewName`, the React file re-pointed.
2. One add, then a `303` to `/cases/graph?case=…&answer=<id>`; the module selects and brings into view. No parity line.
3. As the routes are: *Show all on graph* to an Editor and above, *Save as a view* to any reader holding `investigate`.
4. A small form, the name filled with `answerViewName`; one `POST .../views` of the name and the nodes alone; 10,001 refused on the page.
5. After GG2e (and WS4b).
6. Both forms work with scripts off; *Show all on graph* lands on the live page's sentence that the graph needs scripts, after the banner.

**Not in the brief, built the conservative way:**
- **The cap's third choice is the way back to the conversation, not a batch job.** The route names `save_as_view`, `filter` and
  `promote_to_batch`; a batch job runs an expansion, and the brief puts the cap's batch choice out of scope (GG2f2). *Save as a view* and
  *Save a smaller view…* are the first two.
- **The actions sit inline under each answer**, the name field always shown, rather than opened by a button: a page with no script has no
  toggle (the React's *Save as a view* opens its form).
- **"Open the view" is a link** where the workspace says "Open it from Saved views.": the page can link to the view itself.
- **The banner counts what is on the graph after the add** (the distinct ids asked for, less `not_shown`), items already on it included.
- **A view's name is trimmed before it is checked and sent**, as the workspace's form trims it.

## Red, then green

Red, at `09e3ed100` (the rows, the tests, the fixture, the world, the specs; no product code):
- `vitest run test/govuk/ask-actions.test.ts ask.test.ts ask-post.test.ts ask-review.test.ts ask-view.test.ts`: `ask-actions.test.ts`
  failed to load (the shared package exported neither function, and `modules/graph/liveAnswer.ts` did not exist); the three pins my
  change makes untrue were red (AC13, AC30, AC44); **3 failed, 63 passed**.
- `glass-shared`'s `vitest run src/questions/`: the new test failed to load (no `./answerActions`).
- `test_govuk_ask_scenario.py`: **21 failed, 55 passed** (the rows' ids in the `ask-chat` row, the cited file not yet there, the census,
  the workspace's words, the sent census, and the plants that need the real inputs green). The two write routes' own three tests passed,
  as the world was filled from the routes.
- The browser cases (`keyboard/ask.spec.ts scripts-off/ask.spec.ts live-graph-answer.spec.ts`): **10 failed, 8 passed** (AK1, AK3, AK7,
  AK8, AO1, AO3, AO7, AO8 and both AC71 cases).
- The React suite before the move (`apps/workspace` `vitest run src/questions/`): **64 passed**.

Green, at `911b26804` and `2d3798542`, with the same commands:
- `ask-actions.test.ts`, `ask.test.ts`, `ask-post.test.ts`, `ask-review.test.ts`, `ask-view.test.ts`, GR1d's `case-views.test.ts`, GG2e's
  `live-graph.test.ts` and GA1f's `patterns-ask.test.ts`: **138 passed**.
- `test_govuk_ask_scenario.py`: **76 passed**.
- `glass-shared` `src/questions/`: **3 passed**. The React suite after the move: **64 passed**, unchanged.
- The browser cases, with GG2e's live-graph specs and GR1d's cases specs alongside (`keyboard/ask.spec.ts scripts-off/ask.spec.ts
  live-graph-answer.spec.ts live-graph.spec.ts live-graph-select.spec.ts keyboard/live-graph.spec.ts scripts-off/live-graph.spec.ts
  keyboard/cases.spec.ts scripts-off/cases.spec.ts`): **105 passed**.
- `npm run typecheck`: clean.

**Planted faults at the real call site** (rule 15), each with its anchor asserted present, run through the wrapper and the file restored
byte for byte (`git status` clean after):

| # | Fault planted | Where | Seen red |
| --- | --- | --- | --- |
| 1 | the actions drawn under an answer with no item | `ask.njk` | AC59 |
| 2 | *Show all on graph* offered from the right alone (to a Viewer) | `askWords.ts` `offers` | AC59, AC70 |
| 3 | the add sent without the answer's links | `ask.ts` | AC60 |
| 4 | the items not shown left uncounted | `ask.ts` | AC61 |
| 5 | past the cap, *Save as a view* not offered | `ask.ts` | AC62 |
| 6 | a `layout` sent with the save | `ask.ts` | AC63 |
| 7 | the page's 10,000 check left out | `ask.ts` | AC64 |
| 8 | the add sent for an answer with no item | `ask.ts` | AC65 |
| 9 | an action posted in a saved view's conversation | `ask.ts` | AC65 |
| 10 | a *Save as a view* button out of the tab order | `ask.njk` | AC70 |
| 11 | the fixture letting a Viewer add | `askConduit.ts` | AC66, AC72 |
| 12 | a behaviour change in the move (the search's records dropped) | `glass-shared/.../answerActions.ts` | the React suite: 3 of `AnswerActions.test.tsx`'s 6 |
| 13 | the same | the same | `glass-shared`'s own test |
| 14 | the live page's module selecting nothing | `live-graph.page.ts` | `live-graph-answer.spec.ts` AC71 (`data-selected` 0) |
| 15 | the live page's banner not said | `liveGraph.ts` | AC60, AC70 |

Each case's own check also has its planted fault in the test, beside it.

**The row's checks** (`checks.sh`, once, at `2d3798542`):
- `npm run lint`, `npm run typecheck`, `node scripts/no_react_check.mjs` and `ruff check .`: all pass.
- The row's Python list (route pins, page lists merge, the four GOV.UK scenarios, functions, tree parity, no-React, foundation, design
  gates, UI words, copy, pages setting): **919 passed**.
- `npm test --workspace apps/pages`: **1,516 passed, 6 failed, none of them this part's**:
  - `test/server/assetsTraversal.test.ts` and `test/server/foundation.test.ts`, the two traversal probes (known, red on a clean main);
  - `case-views.test.ts` CS61, `saved-view.test.ts` GV3 and `view-matrix.test.ts` GV19: each timed out at 5 s under the full run's load
    (known);
  - `live-graph.test.ts` GW9: its last step asks a port it found free and closed again (`closedAddress()`), and under the full run's
    parallel load another test's server took that port, so the page was drawn (200, not 502). This part cannot turn a closed address
    into an answer. Run alone with the other three, all four files pass: **65 passed**. GW9 is not on the coordinator's known list, so it
    is named here as a new load failure of the same kind, not this part's.

## Files touched

- `packages/glass-shared/src/questions/answerActions.ts` (new: `answerIds`, `answerViewName`, `AnswerIds`, `AnswerMarkers`), its test
  `answerActions.test.ts` (new), and `src/index.ts` (the export and its line in the list).
- `apps/workspace/src/questions/AnswerActions.tsx`: the two functions imported from the package and given on; nothing else changed.
- `apps/pages/server/ask.ts`: `actionPost`, the two writes' pages, the actions offered and the saved banner in `drawPage`.
- `apps/pages/server/views/askWords.ts`: `ACTION_WORDS`, `ACTION_SENT`, `actionFields`, `answerNamed`, `viewNameProblem`, `notShownOf`,
  `answerName`, `INVESTIGATE`, the entry's `items`, `offers`' `show` and `save`; the census's `QuestionAnswer.id` now drawn (as a hidden
  value alone).
- `apps/pages/server/views/caseViewsWords.ts`: `savedViewOf`.
- `apps/pages/server/liveGraph.ts`: the answer's banner, said once.
- `apps/pages/server/types/glassShared.d.ts`: the two functions' declarations.
- `apps/pages/tree-govuk/ask.njk`: the answer's actions, the saved banner, the cap's page and the writes' pages.
- `apps/pages/modules/graph/liveAnswer.ts` (new) and `live-graph.page.ts`: selecting the answer's nodes on arrival.
- `apps/pages/FUNCTIONS.yaml`: the `ask-chat` row's scenario is AC1 to AC72. Its route stays empty and it stays `planned` (the actions
  inside a saved view's conversation are a later part).
- Tests:
  - `test/govuk/ask-actions.test.ts` (new): AC59 to AC72;
  - `live-graph-answer.spec.ts` (new): the two AC71 browser cases;
  - `askConduit.ts` and `askWorld.json`: the two writes, as above; `askServer.ts`: `askConduits` (the two fixtures behind one address,
    exported for the vitest cases), the two writes routed to the ask fixture, `askTabOrder`, and the tab-order pin;
  - `liveGraphServer.ts`: an `ask` option routing the conversation and the add to the ask fixture;
  - `keyboard/ask.spec.ts` (AK7, AK8) and `scripts-off/ask.spec.ts` (AO7, AO8).
  - **GA1a's, GA1b's and GA1c's checks changed only where the actions make them untrue**, each with a comment: `ask.test.ts` (AC12's id
    check takes the hidden `answer_id` as GA1c's took `candidate`; AC13's structure check sets the actions' forms aside and its stop pin is
    the Viewer's, *Save as a view* included); `ask-post.test.ts` (AC30's form check sets the actions aside and its stop pin gains them);
    `ask-review.test.ts` (AC44's stop pin and its plant's button count); `keyboard/ask.spec.ts` AK1 and AK3 and `scripts-off/ask.spec.ts`
    AO1 and AO3 walk the page with `askTabOrder` (two answers' names are both "input: ", which the shared walk would take for the walk
    coming round again, as GA1f found), and AK3 takes six more Tabs to the question.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_ask_scenario.py`: ids AC1 to AC72, the action rows (from `FIRST_ACTION_ROW = 59`) naming
  `ask-actions.test.ts`, the prose, the workspace's words for the two actions, the group and the saved sentence, `action_sent_problems`,
  the in-process writes and their three tests, and six more plants.
- `OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md`: Scenario AC's subsection "Show all on graph and Save as a view under an answer,
  scripts off (slice GA1e)", rows AC59 to AC72; GA1a's "What the page is" and "Left out, by field name" sentences and its AC13 row, and
  GA1b's AC30 row, changed only where they became untrue.

## Shared lists added to

The tab-order pins (shared, append-only, by rule 5's widening): `askServer.ts`'s `ASK_TAB_ORDER`, `ask.test.ts`'s Viewer stops,
`ask-post.test.ts`'s `EDITOR_STOPS` and `ask-review.test.ts`'s AC44 list, each added to with a comment. `FUNCTIONS.yaml`'s `ask-chat`
scenario ids. `routes.yaml` is unchanged (the same path), and so is `apps/pages/scripts/build.mjs` (no new words file).

## Review as a stranger: gaps, and what could not be checked

Faults found in review and fixed before the report:
- Three of the test file's own plants first proved nothing (a count compared with itself, a constant compared with a constant); each now
  runs the case's real check on a planted input, and the fixture's plant runs a lax world through the running fixture.
- AC71's plant first compared two lists that happen to be equal in this world; it now uses the answer whose items differ.
- The test's `answerIds` calls were typed through the fixture's looser `Answer`, which the typecheck would have refused.

Not checked:
- **A real stack.** The add's publish to the stream and the history step are not run (above); the browser case's stream snapshot stands
  for what the add leaves on the canvas.
- **A real cap.** The world's cap is 4, set in process, so the cap's sentence reads "5 nodes against a limit of 4."; the 50,000 cap itself
  is the route's own, unchanged.
- **Firefox and WebKit**: only Chromium can run here.
- **Two readers at once**: an answer's items changed between the page's read and the post are read again on the post, so the post acts on
  the conversation as it is then; that race itself was not run.

## Of the owner's kind

Nothing: no permission is widened (each action is offered as its route allows, and the routes refuse a hand post all the same), no key or
secret is touched, no decision record is needed, and `PARITY_EXCEPTIONS.yaml` is untouched.

## Catch-up, 29 November 2026

Reviewed by the ASK2 away review session (30 November 2026), which did not build this part, on branch `catchup/ask`. The branch is
level with origin/main `d0027a2a4`, with `away/GA1e` merged in (`7433bf383`). This part's tip `2834fa176` is an ancestor of the branch.
Every test ran through `d246_ns.sh` at nice 19. The unit's results are in `ASK2_UNIT_REPORT.md`.

- **Tests:** pages Vitest 1620 of 1621 passed (GW9, a port race, passed on the re-run). glass-shared 599 of 599, workspace 4028 of 4028.
  lint, typecheck, `no_react_check`, `version_isolation_check` and ruff were clean. `tests/glass_trees` with the words and no-client
  checks: 2242 passed, 24 skipped. GOV.UK Playwright (keyboard and scripts-off included): 288 passed. CSP `live-graph.spec.ts` passed.
  CS61, GV3, GV19 and SP17 timed out under load (load average about 16) and pass file by file.
- **Fixed:** this report's citation of the page service's build script, once written bare, now names its whole path, `apps/pages/scripts/build.mjs`, for the citation check.
