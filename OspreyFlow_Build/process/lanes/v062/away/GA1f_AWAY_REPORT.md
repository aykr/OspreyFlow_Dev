# GA1f away report: Ask to search on the GOV.UK query builder page, scripts off (29 November 2026, away build session)

Branch `away/GA1f`, made from `away/GG4i3` at `08d1c7547` (the log base). I made no merge. Nothing was pushed, and `main` is
untouched. Every test ran through `REPO=/home/ospreyflow_build/away-ask ~/osprey-d246/d246_ns.sh` from `OspreyFlow_Core`, at nice 19.
All data is synthetic (depot desks, supply lines, orders; every name made up).

These files were not edited: `OspreyFlow_Core/Makefile`, `.github/workflows/ci.yml`, `spec/06_DECISIONS.md`,
`spec/ADR_RESERVATIONS.md`, `osprey.yaml` and `data/`. No Conduit file changed. No decision record is needed, so there is no diff file.

**One id: GA1f.** GG4i1's brief called this part GG4i1b; on the owner's word it is built once, as GA1f, and **the id GG4i1b is
retired**. Scenario PQ's ask part says so, and its scenario test fails if it stops saying so. GG4i1's three ask keyboard ids, which
GG4i1 listed as GA1f's, are now settled: two are offered and proved here, and the third (choosing the engine) is a later part's.

**Its merge waits for WS4b, through GG4i1** (the owner's word): it is a form of GG4i1's page. PQ's ask part and its first row say so,
and the scenario test holds that sentence.

## GA1b's front-proxy stop, for this route: not met

The coordinator's ruling: reuse GA1b's per-call signal exactly, and stop if the pattern-ask route's model bound is longer than GA1b's
16-minute deadline or than any front proxy's. **It is not longer.** Read at its source:

- The route (`services/api/app.py`, `ask_to_search_route`) calls `PatternAskService.ask`, which makes one `ModelPort.extract` call
  (`pattern_ask.py`, `PatternProposer.propose`), with the default model `models.extraction`.
- That is the same call, through the same routing (`RoutedModel.extract`) and the same LiteLLM client, as GA1b's questions route
  (`questions.py`, also `self._model.extract`).
- Its bound is the client's: `timeout_seconds` 900 for the deployment's own model and `hosted_timeout_seconds` 120 for a hosted engine
  (`packages/adapters/model_litellm/client.py`). Both are inside the 16 minutes and inside every front proxy's bound in GA1b's table
  (Caddy measured at 17 minutes; nginx, the cloud ingress and Helm at 1 hour).
- After the model the route counts with `preview_pattern`, the preview route's own count, a graph read and not a model call.

So the page reuses GA1b's signal unchanged: `Call.deadline` from `deadline(ASK_DEADLINE_MS)` through the same `app.locals["askDeadline"]`
seam, sent with `node:http` by `conduit.ts`'s `waiting()`.

**Something of the owner's kind, found on the way, that applies to GA1b's Ask page equally** (nothing here changes it):
`LiteLLMClient.extract_json` tries up to three times (`_MAX_ATTEMPTS = 3`). It does not try again after a read timeout. It does try
again after an answer that is not JSON or that fails the schema, and after a 5xx. Each try has its own 900-second read bound. So a
model that answers malformed output twice, each just under 900 seconds, keeps the route working past 16 minutes. The worst case is
about 45 minutes, which is still inside nginx's, the ingress's and Helm's hour. GA1b's report says the Conduit's bounds are "inside"
16 minutes; that holds for each try, not across the retries. If it happens, the page says the deadline's own words after 16 minutes
("The server may still finish…"), which stays true. For this route nothing is written, so a late finish only adds an audit row. I did
not treat this as the stop: it is not a bound of this route that is longer than GA1b's, since GA1b's route has the same one. It is
for the owner to rule whether the retry loop should sit under one overall bound.

## What was built

On GG4i1's page (`/cases/patterns?case=<id>`), GOV.UK tree only, no script:

- **The form, *Ask in words*,** sits above the pattern's heading. It has a field, "Your question", a hint ("Ask about the case in a
  sentence, and the model proposes a pattern for it. Nothing runs until you count or run it. At most 1,000 characters. The model may
  take up to 15 minutes to answer. Keep this page open, and press Propose a pattern once.") and *Propose a pattern*.
- **It is offered when the rights the builder already reads hold `ask_model`.** That is the builder's first read, so there is no new
  call. The form posts the whole pattern back, as every step does (`step=ask`, `question`), to the page's own address with
  `#pattern-heading` at the end.
- **The server half** is `server/patternsAsk.ts`. It sends one `POST /v1/investigations/{case}/patterns/ask` whose body is exactly
  `{"question": …}`, the question trimmed as the panel trims it. It sends no selection (question 2 (a)) and no engine (the role's
  default). The builder reads its frame first and checks the question first: empty, spaces alone, or more than 1,000 characters counted
  by code point is said against the field (422) and nothing is sent.
- **The proposal is drawn into GG4i1's own forms** as if the person had drawn it: its summary rows, its links, and every form carrying
  it. Under the pattern's heading (`<h2 id="pattern-heading">`), inside one inset, three sentences:
  - "Proposed by this deployment's own model, local-model, from your question. Check it before you run it."
  - "In the model's words: “Finds the lines that both desks called.”"
  - "Counted before anything runs: about 5 items." For a floor it says "at least 10,000 items".
- **Nothing runs** (rule 5). No count and no run is sent, and *Run the pattern* is not offered, until the person presses *Count the
  matches*. From then on the count and the run are GG4i1's own. PQ25 shows the person's count of the proposed pattern is the preview's
  own "About 5 items", the same figure the route gave.
- **A new pattern.** The proposal takes no saved pattern's id, as the panel does, so a save makes a new pattern. When there was a
  pattern before, *Restore the previous pattern* (step `restore`, which draws what it posts and asks nothing) brings it back once,
  with its saved id.
- **The refusals:**
  - a 403 is "You need the right to ask the model to do this." (403);
  - the route's 404, and the frame's, is GR1a's one 404 page;
  - `could_not_express` is "Could not express the question as a pattern." followed by the page's words for its reason, which are the
    route's own fixed `_DETAIL` words (and the page's own for `condition_refused`). It is a 422, with the question kept in its field
    and the pattern as it was;
  - a refusal from the model's side keeps the Conduit's own words at its status, as the Ask page says one;
  - any other 4xx is "Your question could not be sent as it is. Nothing was run." (422);
  - GA1b's deadline is said in `MODEL_DEADLINE_WORDS` (504);
  - no answer, or a fault with no words, is "No proposal came back from the server…" (502);
  - a proposal the page cannot draw (one the strict reader refuses, or a type the ontology does not hold) is "The model's proposal
    could not be drawn here…" (502).

## Access control (rule 4; the brief's cases 6 to 8 and 12)

**The real route runs in process.** `tests/glass_trees/test_govuk_patterns_scenario.py` (`real_ask_call`) runs the real
`POST .../patterns/ask` over `patternsWorld.json`, as GA1b's `post_answer` does for its routes. It runs the real app with:
- the right (`require_right(ASK_MODEL)`);
- the case's gate at Viewer;
- `AskToSearchRequest`'s validation (`extra="forbid"`);
- the real `PatternAskService` (the reader's own `visible_membership`, the real `parse_proposal` and `resolve_references`, and
  `preview_pattern` over the world's graph, judged by `handling_readable`);
- the `CouldNotExpress` handler.

**The model** is the route's own tests' stand-in, `RecordingModel` (`tests/services/api/test_pattern_ask.py`), imported, not
rewritten. It answers the world's fixed model answer for each question (`asks`), behind the real `RoutedModel` with the deployment's
own model alone, so the proposal's engine and model are the ones the routing chose (`local`, `local-model`). A refused post reaches
`_NoModel`, which fails the test.

**Measured, not assumed, and held by `test_the_ask_route_refuses_in_the_fixture_s_order`:**
- the right comes before the case: no right and no such case gives the right's 403 naming `ask_model`;
- the right comes before the body: the engineer's blank question gives the 403;
- the case comes before the body: no such case with a blank question gives the 404;
- a Viewer may ask;
- a blank question, spaces alone, 1,001 characters and an unknown key (`_csrf`) are each a 422;
- the model's answers that the world's checks refuse are each a typed `could_not_express`: `model_declined`, `unresolved_reference`
  (a reference to a selected item, with no selection sent) and `condition_refused` (a sensitive property).

`test_a_proposal_of_this_page_pins_nothing` holds rule 3: no proposal made for this page pins a node, and the cleared reader's count is
one higher than the analyst's (the hidden contact), so the filter is exercised. The fixture Conduit (`patternsConduit.ts`) models the
route in that order, and its answers and refusals are the real ones, written by the runs (`make_ask_world.py`), never by hand.

On the page, PQ30 to PQ32 and PQ36:
- the engineer (Editor, data engineer, no `ask_model`) is offered no form, and their hand post gets the route's 403, said in words;
- a reader without `investigate` gets the 404 page and nothing is asked;
- another unit, no level and no such case are the 404 page, never passed through;
- a pinned answer is drawn "an Endpoint you cannot see now, pinned", with its id in the hidden pattern alone.

## Built to (a), for the owner to confirm

Both of the brief's questions were built to (a): Q1, the form on the pattern page; Q2, no selection sent. Beyond the brief, built the
conservative way or the only way open:

1. **The question is trimmed** before it is sent, as the panel trims it. The 1,000 characters are counted after the trim, by code
   point.
2. ***Restore the previous pattern* is offered** (keyboard id `restore-the-previous-pattern-after-ask`), as the panel offers it. It is
   carried in the page's own forms, not in a store. The brief did not name it, but without it a proposal would silently replace the
   person's work.
3. **A proposal carries no saved pattern's id**, as the panel does, so saving it cannot overwrite a loaded pattern with the model's.
4. **A proposal that pins a node** cannot happen from this page, since it sends no selection and the route refuses
   `$selected_n` (`unresolved_reference`). If one arrived it would be drawn by GG4i1's rule for a part it has not named, never by its
   id. The shared `fromPatternQuery` labels a pinned part with its id, and the page clears that label (PQ32, and plant 10 below).
5. **A proposal the builder could not carry is not drawn**, and is said as such (502). That covers more than 26 parts, a condition
   value over GG4i1's 200 characters, and a type the ontology does not hold. The route itself does not bound a value's length.
6. **The frame is read before the ask**, as GG4i1's other steps read it. A reader the builder is not drawn for is never sent to the
   model.
7. **`could_not_express` is said in the page's words for each reason**, which are the route's own `_DETAIL` words; the scenario test
   fails if any differs. `condition_refused` has the page's own sentence, since the route's words for it are the condition check's.
   The words begin with the workspace's "Could not express the question as a pattern.".
8. **The engine's choice** (`choose-the-ask-to-search-engine-by-keyboard`) is listed as a later part's, as GA1b's question 4.

## Red, then green

Red first (commit `dcd3c4fa7`, before any page code):
- `vitest run test/govuk/patterns-ask.test.ts test/govuk/patterns.test.ts`: **20 failed, 1 passed** of the new file (the one pass is the
  fixture refusing 1,001 characters, which holds already). GG4i1's 33 passed.
- `pytest …/test_govuk_patterns_scenario.py …/test_govuk_ask_scenario.py`: **31 failed, 118 passed**. The ones that pass are the
  real-route and fixture checks, the route's order, and AC.

Green after the build:
- The two page tests: **54 passed** (21 new, GG4i1's 33).
- The two scenario tests: **149 passed**.
- `playwright test … keyboard/patterns.spec.ts scripts-off/patterns.spec.ts`: **13 passed** (PK1 to PK10, PO1 to PO3).
- `npm run typecheck`, `npm run lint` and `tsc -p tsconfig.build.json --noEmit` (the service's build against the stub): all clean.

**The browser cases were first red for two reasons of the test's own, both fixed:**
- *The tab walk.* GG4i1's shared `tabOrder` stops at the first repeated *name*. The ask's empty field and the find's empty field both
  read "input: ", so the walk stopped halfway. `patternsServer.ts` now has `patternTabOrder`, which stops at a repeated *element*.
  The shared helper is unchanged.
- *A race in PK9.* Tab was pressed before the page had loaded, which is when the browser moves its starting point to
  `#pattern-heading`. A probe showed the Tab then lands on the pattern's first control. The case now waits for the load.

PO3's first red was real: the world held no preview of the proposed pattern. It now holds the real route's ("About 5 items").

### Planted at the real call site (rule 15)

Each plant was made in the real file with its anchor asserted present, run, then restored from a saved copy
(`/home/ospreyflow_build/.cache/ga1f/plants.py`; `git status` was clean after). The test is `patterns-ask.test.ts` (21 cases)
unless named.

| # | Fault | File | Red |
| --- | --- | --- | --- |
| 1 | the form sent on as the body (its `_csrf` with it) | `server/patternsAsk.ts` | 13 failed: PQ24 to PQ29, PQ31 to PQ34, PQ37 (the fixture's 422) |
| 2 | the question sent as typed, not trimmed | `server/patterns.ts` | 1: PQ24 |
| 3 | the proposal run on arrival | `server/patterns.ts` | 10: PQ24 to PQ27, PQ31 to PQ34, PQ37 |
| 4 | a floor said as exact | `views/patternsWords.ts` | 1: PQ27 |
| 5 | `could_not_express` said as a generic failure | `server/patternsAsk.ts` | 2: PQ28, PQ32 |
| 6 | a blank question sent | `server/patterns.ts` | 1: PQ29 |
| 7 | the form offered without reading the rights | `server/patterns.ts` | 1: PQ30 |
| 8 | the case's 404 passed through | `server/patternsAsk.ts` | 1: PQ31 |
| 9 | the 403 said in the Conduit's words | `server/patternsAsk.ts` | 1: PQ30 |
| 10 | a pinned part named by the shared reader's label (its id) | `views/patternsWords.ts` | 1: PQ32 |
| 11 | the ask sent without its own signal | `server/patternsAsk.ts` | 2: both PQ33 cases |
| 12 | the proposal's body echoed as its words (the prompt's shape) | `views/patternsWords.ts` | 3: PQ24, PQ32, PQ34 |
| 13 | a reason worded otherwise than the route | `views/patternsWords.ts` | 1: PQ28 (and the scenario test's own plant) |
| 14 | the restore without the saved id | `tree-govuk/patterns.njk` | 1: PQ26 |
| 15 | the form not opening at the pattern's heading | `server/patterns.ts` | 3: PQ24, PQ37, AC58 |
| 16 | the proposal keeping the loaded pattern's saved id | `server/patterns.ts` | 1: PQ26 |
| 17 | the fixture taking a question of 1,001 characters (the brief's case 12) | `test/govuk/patternsConduit.ts` | 2: PQ36 |
| 18 | the fixture's case before its right | `test/govuk/patternsConduit.ts` | 2: PQ30, PQ36 |
| 19 | the ask's propose with no keyboard case | `keyboard/patterns.spec.ts` | PK8 failed (keyboard run) |
| 20 | the restore not reachable by Tab (`tabindex="-1"`) | `tree-govuk/patterns.njk` | PK10 and PK8 failed (keyboard run) |

The scenario test's own plants (each check red for its fault) are `test_the_check_fails_for_each_planted_fault` and
`test_the_fixture_check_fails_for_each_planted_fault`, all in the 149. Twenty are new for the ask: the engine's choice offered or
given to this part, the propose or the restore with no keyboard case, an ask row naming the builder's page test or put before B19,
the merge's sentence or GG4i1b's retirement left out, the selection sent, a field added to the request or the proposal, a reason
worded otherwise or added by the route, the ask sent from the builder's module, without its own signal, or with a count; and in the
world, 1,001 characters taken, the case before the right, `could_not_express` as a fault, a hidden contact counted, and a proposal
pinning a hidden node.

**One plant of my own was wrong, and was caught on the way.** In `patterns-ask.test.ts`, PQ37's "the proposer's sentence removed"
replaced the sentence's text in the raw HTML. The page escapes its apostrophe (`deployment&#39;s`), so the replace did nothing and the
check passed: rule 15's trap. Every in-test plant now goes through `planted()`, which throws if the anchor is not in the page. I also
dropped one scenario-test plant before it ran: it changed `AskToSearchRequest`'s line under the `PatternProposal` key, so it proved
nothing.

Commands (from `OspreyFlow_Core`, each prefixed `REPO=/home/ospreyflow_build/away-ask bash ~/osprey-d246/d246_ns.sh nice -n 19`):
- `npm exec --workspace apps/pages -- vitest run test/govuk/patterns-ask.test.ts test/govuk/patterns.test.ts`
- `env ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PROJECT_ENVIRONMENT=$PWD/.venv uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q -p no:cacheprovider ../OspreyFlow_Build/tests/glass_trees/test_govuk_patterns_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_ask_scenario.py`
- `npm exec --workspace apps/pages -- playwright test -c test/govuk/playwright.config.ts keyboard/patterns.spec.ts scripts-off/patterns.spec.ts`

## The row's checks

`checks.sh` was run once, at `918b91733` (the code is unchanged since):

- `npm test --workspace apps/pages`: exit 1, **5 failed, 1,503 passed (1,508)**, every one known:
  - the two traversal probes (`assetsTraversal.test.ts`, `foundation.test.ts`);
  - CS61, GV3 and GV19, timed out under the full run's load. Alone, `case-views`, `saved-view` and `view-matrix` are **51 of 51**.
- `npm run lint`, `npm run typecheck` and `node scripts/no_react_check.mjs`: exit 0.
- The GOV.UK Python gates in `checks.sh`: **910 passed**.
- `ruff check .`: exit 0.

The rest of the brief's row, run beside it:
- `npm test --workspace packages/glass-shared`: **570 passed**.
- `node scripts/version_isolation_check.mjs`: PASS.
- `test_govuk_patterns_scenario.py` with `test_doc_citations_check.py`: 91 passed and 1 failed, the citation check's
  `test_the_repository_itself_is_clean`. **It is not this part's.** Its nine broken citations are in lines and files this part did
  not touch:
  - `07_BUILD_PLAN.md`;
  - the GG2g3, GG4i1, GG4i2 and GG4i3 reports;
  - `spec/08` line 1466 (GG2g's; `git blame` shows it predates `08d1c7547`);
  - `live-graph.page.ts` and `saved-view.page.ts`;
  - `packages/glass-shared/src/canvas/communities.ts`.

  They are files that moved to the shared package and are still cited at their old paths. It is not on my known-failure list, so I
  name it here.

The whole `tests/glass_trees` folder: **11 failed, 2,092 passed, 24 skipped**. Those are the 11 that came in with `away/GG2g4`:
`admin_clients`, `canvas_logic` (2), `case_clients`, `leaves`' manifest, `link_clients`' and `plain_clients`' old-path checks (on
`batchExpansion.ts` and `glassShared.d.ts`, neither touched here), `boards_scenario` (3) and `no_sigma_page_merges_in_the_window`. This
part adds none. No file was moved, so no old-path check could trip.

## Files touched

- `OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md`:
  - Scenario PQ: a new part "Ask to search, scripts off (slice GA1f)", rows PQ24 to PQ37, after B19's PQ23;
  - PQ's prose: *Ask to search* is now GA1f's part; `CouldNotExpressBody`'s left-out and checked fields; PQ17's words for the ask ids;
  - Scenario AC: a part "Ask to search is on the query builder's page (slice GA1f)", with row AC58, after AC57.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_patterns_scenario.py`: the real ask route in process, `ask_problems` (what is sent,
  the reasons' words), the module, census, keyboard and row checks, and the new plants.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_ask_scenario.py`: AC58, read from `patterns-ask.test.ts`.
- `OspreyFlow_Core/apps/pages/server/patternsAsk.ts` (new).
- `OspreyFlow_Core/apps/pages/server/patterns.ts`: the frame's `asks`, the steps `ask` and `restore`, and the draw.
- `OspreyFlow_Core/apps/pages/server/views/patternsWords.ts`:
  - new: `ASK_WORDS`, `ASK_SENT`, `COULD_NOT_EXPRESS`, `questionProblem`, `asksModel`, `couldNotSaid` and `proposalOf`;
  - changed: the census's two models, and the offered and not-offered ids.
- `OspreyFlow_Core/apps/pages/tree-govuk/patterns.njk`: the form, the heading's id, the proposal's inset and the restore.
- Tests:
  - `test/govuk/patterns-ask.test.ts` (new);
  - `patternsConduit.ts`: the ask route, `slow` and `silent`, `ROLE_RIGHTS` with `ask_model` and `data_engineer`;
  - `patternsWorld.json`: the reader `engineer`, `asks`, the real answers and refusals, and `ask-lines`' real preview;
  - `patternsServer.ts`: `ASKED`, `patternTabOrder`, and the empty tab order;
  - `keyboard/patterns.spec.ts`: PK9 and PK10;
  - `scripts-off/patterns.spec.ts`: PO3.
- **GG4i1's own checks, changed only where this part made them untrue**, each with a comment:
  - `patterns.test.ts` PQ17: the ask ids are now offered, and the engine's is a later part's;
  - PQ20: the census holds two more models;
  - PQ22: the plant's anchor is now `<h2 id="pattern-heading">`;
  - `patternsServer.ts`'s `EMPTY_TAB_ORDER`: the ask's two stops after the sign-out.
- `OspreyFlow_Core/apps/pages/FUNCTIONS.yaml`: AC58 in the `ask-chat` row's scenario ids. The `query-builder` row is unchanged.

## Shared lists added to

- `FUNCTIONS.yaml`'s `ask-chat` scenario ids (AC58).
- PQ's and AC's ids.
- `pageList.ts`: nothing to add. The ask posts to the builder's own path, so the module is the builder's.
- `routes.yaml`: unchanged, since the path is the same.

## Review as a stranger: gaps, and what could not be checked

- **No real model and no real stack.** What a model proposes for a question is the golden set's
  (`tests/golden/cases/pid_ask_to_search.py`). Here the model's answers are fixed, and only the route's handling of them is real.
- **The 16 minutes on a real clock** were not waited out. PQ33 fires the signal by hand, and shows an answer slower than the 1-second
  upstream setting is waited for on the page's own clock. The `https:` branch of `waiting()` is not exercised, as in GA1b.
- **The stand-in graph is not ArcadeDB** (GG4i1's note). The proposal's count is `preview_pattern` over it.
- **The fixture answers only the questions the world asks.** Any other question is a 500, "not modelled", so it fails loudly.
- **A double press** while the model works is the browser's own second post, as on the Ask page. The words say to press once.
- **The focus after *Propose a pattern*** relies on the browser moving its starting point to `#pattern-heading`. That holds in Chromium
  (PK9 and PK10). Other browsers were not tested.
- **Nothing links to the page yet** (GG4i1's gap). The AC58 row tells a reader of AC where *Ask to search* is.
- **graphify** is not on this account's PATH, so `graphify update .` was not run.
- **Known failures, not this part's:** the two traversal probes; CS61, GV3 and GV19 under load; the 11 `tests/glass_trees` failures from
  `away/GG2g4`; and the doc citations check's nine old-path citations, above.

## Catch-up, 29 November 2026

Reviewed by the ASK2 away review session (30 November 2026), which did not build this part, on branch `catchup/ask`. The branch is
level with origin/main `d0027a2a4`, with `away/GA1e` merged in (`7433bf383`). This part's tip `d5b8a19d7` is an ancestor of the branch.
Every test ran through `d246_ns.sh` at nice 19. The unit's results are in `ASK2_UNIT_REPORT.md`.

- **Tests:** pages Vitest 1620 of 1621 passed (GW9, a port race, passed on the re-run). glass-shared 599 of 599, workspace 4028 of 4028.
  lint, typecheck, `no_react_check`, `version_isolation_check` and ruff were clean. `tests/glass_trees` with the words and no-client
  checks: 2242 passed, 24 skipped. GOV.UK Playwright (keyboard and scripts-off included): 288 passed. CSP `live-graph.spec.ts` passed.
  CS61, GV3, GV19 and SP17 timed out under load (load average about 16) and pass file by file.
- **Fixed:** nothing of this part's own.
