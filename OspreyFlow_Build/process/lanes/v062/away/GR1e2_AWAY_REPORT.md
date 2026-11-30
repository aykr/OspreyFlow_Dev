# GR1e2 · away report: restoring a step of a case's history by form, then the live graph

**Away build session, 29 November 2026, branch `away/GR1e2`, made from `away/GG3j`** (which holds the merges of `away/GG3f2` and
`away/GG2g4`, and GG3j's stop report; GG3j built nothing). Brief: `drafts/graph-rest`,
`drafts_2026-11-29/graph_rest/GR1e2.md`. Like the rest of stream C, it **merges after WS4b**.

## What was built

- **`/cases/history?case=<id>`** (`apps/pages/server/caseHistory.ts`, GOV.UK tree only, GET and POST). It reads the case (its gate,
  first), `GET …/history` and `GET /v1/investigations` (the reader's level), once each, as the person. It lists the steps in the route's
  order, each by its label (the row header) and its time.
  - A reader at Editor or Author gets a **Restore** link for each step the route sends as `restorable`, and "Cannot be restored" for the
    rest.
  - A Viewer sees the steps, no Restore column, and "You need the Editor level on this case to restore its history."
- **The asking page**, `/cases/history?case=<id>&step=<step>`, says "Restore the graph to how it was at ‹label›, ‹time›? Everyone
  working on this case will see the graph change." It has one form (a *Restore the graph* button) and a *Cancel* link back to the
  history.
  - It checks in the route's own order, from its own reads, before anything is sent: the level, then whether the step is in this case's
    history, then whether it can be restored. Each failure is said in its own sentence with no form (403, 404, 409).
- **The restore**: `POST /cases/history` (`case`, `step` and the anti-forgery token, nothing else). It sends **one
  `POST /v1/investigations/{id}/history/{step}` with no body**, then a **303 to `/cases/graph?case=<id>`**. What each refusal shows:
  - the route's 403 (level) and 409 `step_not_restorable`: said in the page's words;
  - 404 `history_step_not_found`: "That step is not in this case's history.";
  - the case's 404, or the 403 for want of the right to investigate: the 404 page of a path nothing serves;
  - **409 `limit_exceeded`** (see below): its figures and three options;
  - any other refusal, failure or no answer: "The graph could not be restored." (502).
- **The live page's link** *History and restore*, drawn on the server outside the canvas's region, so it is there with scripts off
  (`liveGraph.ts`, `live-graph.njk`, `liveGraphWords.ts`). The case page's History part is unchanged (CS25).
- **The fixture** (`casesConduit.ts`) is taught the restore past its gates, as the route answers:
  - the step is looked up in the case's own history: 404 `history_step_not_found`;
  - a brief step: 409 `{"detail": {"error": "step_not_restorable"}}`;
  - otherwise a `DeltaSnapshot`;
  - `restore_answer` and `restore_no_answer` replace the answer.

  Before this it answered 500 "not modelled" once the gates passed.

**Found while building, beyond the brief: a restore past the working-set cap is refused, not done.**
`WorkingSetService.restore` checks the cap before it writes and raises `LimitExceededError`, which the app answers as
`409 {"error": "limit_exceeded", …}` (`services/api/working_set/service.py`, "On a breach: the typed `limit_exceeded`, and nothing
written."). The brief's question 2 (a) assumed the restore lands on the live page over the cap. It does not reach the live page. The
page says the refusal (409) with the restorer's own figures and the three options, read by the saved view page's strict reader
(`limitView`). A body that reader refuses is "could not be restored". This is in CS118 and the scenario's prose.

## Scenario rows

Scenario CS, rows **CS111 to CS122**, after GR1g2's CS110, with a paragraph "**Restoring a step of the history (slice GR1e2).**" that
holds what the page is, who may restore, and the census. The page test is `apps/pages/test/govuk/case-history.test.ts`. CS121's walks
are `keyboard/case-history.spec.ts` and `scripts-off/case-history.spec.ts`, which share one walk, `test/govuk/caseHistoryServer.ts`:

- Tab to each stop and press Enter;
- each page's whole tab order is asserted;
- no `.click()` or `.focus()`.

## Red, then green

All commands run from the worktree's `OspreyFlow_Core` through `REPO=$PWD/.. bash ~/osprey-d246/d246_ns.sh …`, at nice 19.

- **Baseline before any GR1e2 change** (`away/GG3j` at `75a87dfbf`): `cases.test.ts`, `live-graph.test.ts` and `help.test.ts` passed
  77 of 77. `test_govuk_cases_scenario.py`, `test_functions_yaml.py` and `test_tree_parity.py` passed 137 of 137.
- **Red** (`GR1e2_records/red.txt`, at `89886f2b8`, tests written and the page not):
  - `case-history.test.ts` fails, since it cannot import `caseHistoryWords.js`;
  - `test_govuk_cases_scenario.py` fails all 101 cases, since `caseHistory.ts` is missing;
  - `cases.test.ts` passes 36, with the fixture's restore taught.
- **Green** (`GR1e2_records/green.txt`, `walks.txt`):
  - vitest: `case-history.test.ts`, `cases.test.ts`, `live-graph.test.ts`, `help.test.ts` and `keyboard/registryCoverage.test.ts` pass
    **101 of 101**;
  - Playwright: `keyboard/case-history.spec.ts` and `scripts-off/case-history.spec.ts` pass, and so do `keyboard/live-graph.spec.ts`,
    `scripts-off/live-graph.spec.ts` and `keyboard/cases.spec.ts`: **65 of 65**;
  - `no_react_check`, `version_isolation_check`, `npm run typecheck`, `npm run lint` and `ruff check .` are clean;
  - the brief's Python list, plus the help, admin people and document scenario tests: **958 passed, 1 failed**. The failure is
    `test_doc_citations_check.py::test_the_repository_itself_is_clean`, which **fails the same way on the baseline** (below).
- **Planted faults at the real call sites** (rule 15; `GR1e2_records/plants.py`, output `plants.txt`). The script changes one thing in
  the real page, words, template or fixture, runs that row's case, and restores the file from git. **17 plants, all red**, and a no-op
  control that stays green:
  - CS111: the form passed on as the body; the 303 to the history.
  - CS113: Restore offered whatever `restorable` says; the asking page offering a brief step.
  - CS114: Restore offered below Editor; a Viewer read as restoring.
  - CS115: the right's 403 said as the level's; the case's refusal as could not be read.
  - CS116: the list read before the history.
  - CS117: the step's 404 said as the case's.
  - CS118: the cap's 409 read as any other; a failed read drawn as empty; an unknown 409 hidden as the 404 page.
  - CS119: an id in the words.
  - CS120: the live link left out.
  - CS121: the button made a script's.
  - CS122: a fixture that restores a brief step.

  One plant first stayed **green**: "Restore offered below Editor", planted in `rowsOf`. The template also hid the column, so the fault
  was masked and no test could see it. Fixed in `10e26941f`: whether a step is offered is now `rowsOf`'s alone, and the plant is red.

## Faults found reviewing my own work, all fixed

1. **The GG2g4 merge broke `glassShared.d.ts`.** The keep-both resolution dropped a `/*` comment opener, because the conflict began after
   a shared `/*` line. `tsc` failed. Fixed in `4e6073050` here, and cherry-picked to `away/GG3j` as `37e7a506f`. GG3j's report says its
   merges were not run; this was the cost.
2. `{{ words.none }}` in a template: `none` is a Nunjucks keyword, so the page would not compile. It is now `noSteps`.
3. The cap's 409 drawn as the 404 page (above).
4. An unknown 409 drawn as the 404 page; it now says "could not be restored".
5. The scenario test's "history page not in the table" plant could not fail: the check only grepped the name, which the import still
   held. The check now looks inside the `PAGES` list.

## Files touched

New:
- `apps/pages/server/caseHistory.ts`, `server/views/caseHistoryWords.ts`;
- `tree-govuk/case-history.njk`, `tree-govuk/case-history-ask.njk`;
- `test/govuk/case-history.test.ts`, `test/govuk/caseHistoryServer.ts`, `test/govuk/keyboard/case-history.spec.ts`,
  `test/govuk/scripts-off/case-history.spec.ts`;
- `process/lanes/v062/away/GR1e2_records/` (the red, green, walk and plant records, and `plants.py`).

In place:
- `server/liveGraph.ts`, `server/views/liveGraphWords.ts` and `tree-govuk/live-graph.njk`: one link.
- `test/govuk/casesConduit.ts`: the restore taught.
- `test/govuk/cases.test.ts`: CS26's one line that pinned the old 500 now expects the snapshot.
- `server/types/glassShared.d.ts`: the merge fix.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_cases_scenario.py`: rows CS111 to CS122, the second module, `/cases` as the row's
  route, the `case-history` row, and plants for each.

## Shared lists added to

- `apps/pages/server/pageList.ts` (`caseHistoryPage`) and `tree-govuk/routes.yaml` (`/cases/history`).
- `apps/pages/FUNCTIONS.yaml`:
  - a **new row `case-history`** (slice GR1e2, CS111 to CS122, route `""` until I8);
  - `cases-and-views` takes CS111 to CS122 and **its route `/cases`**, as the brief says ("it writes `/cases` as that row's route").
- `spec/08` Scenario CS: rows CS111 to CS122 and one paragraph. The sentence that said the row's route "stays empty" now says `/cases`.
- **Pins that follow from the route and the new row.** One line each:
  - the routed-row pin in `test_govuk_help_scenario.py`, `test_govuk_admin_people_scenario.py`, `test_govuk_document_scenario.py`,
    `test_govuk_boards_scenario.py`, `test_govuk_pack_trends_scenario.py`, `test_govuk_alert_queue_scenario.py` and
    `test_tree_parity.py`;
  - the row count, 53 to 54, in `test_functions_yaml.py`, `test_tree_parity.py`, `test_govuk_help_scenario.py` and
    `test_govuk_admin_people_scenario.py`;
  - one plant's expected words in `test_govuk_help_scenario.py`.

  **For the orchestrator:** any part merged after this one that still carries the old pins (`["/help", "/reports"]`, or 53 rows) will
  fail until rebased on it.

## Built to (a), for the owner to confirm

1. **Question 1 (a):** the way in is the live graph page's link. CS25 is unchanged.
2. **Question 2 (a), as far as it goes:** the 303 lands on the live page. But the route *refuses* a restore past the cap (409
   `limit_exceeded`, nothing written), so the page says that refusal. The brief did not foresee it; nothing new was decided, and the
   words and options are the saved view page's.
3. **A row of its own, `case-history`**, for `/cases/history`. The brief names the path and the route list but not the page's id, and
   one id is one page in a tree (`pages.ts`). This follows GG2b's saved view. The other way was `/cases?case=…&history=1` inside
   `cases.ts`, as the brief and settings pages are, which needs no new row but is not the brief's address.
4. **Restore on the history page is a link to the asking page** (a GET that asks), not a POST button. This is the case page's own
   delete pattern: one write per POST, and *Cancel* sends nothing. The brief's words "a plain POST with `_csrf`" describe the asking
   page's form here.
5. **`/cases` written as `cases-and-views`' route now**, per the brief, while `case-history`'s stays empty until I8 as the other
   sub-rows' do. If the row should not be "complete" before WS4b and the rest of stream C merge, revert the route and the pin lines.
6. Any 403 from the restore other than `right_required` is said as the Editor sentence. The real route's only other 403 is the level
   gate's string `detail`.

## Gaps in the tests, and what I could not check

- **No real Conduit.** Everything runs against the fixture, which models the real route's refusals as I read them in `app.py`,
  `history.py` and `service.py`. Nothing here ran the restore against a real Postgres, Valkey or ArcadeDB.
- **The live page after the 303 with scripts on:** the fixture serves no stream, so I could not see the change arrive. The walk proves
  only that the 303 lands on the live page.
- **The walks do not assert the fixture received the POST**; `withCases` does not expose its calls. The vitest cases do assert it
  (CS111).
- **Not run while building:** the whole pages suite (`npm test --workspace apps/pages`) and `glass-shared`'s, as the instructions say.
- **Already failing on the merged base**, and not this part's: 28 glass_trees cases, run on the baseline worktree at `120e18fa8` with
  the same command. They are in:
  - `test_glass_shared_*` (graphology dependencies, `communities.ts`, old paths in `batchExpansion.ts`);
  - `test_govuk_alert_queue_scenario.py` (it pins 50 rows);
  - `test_govuk_pack_trends_scenario.py` (its row checks);
  - `test_govuk_boards_scenario.py` (BD8's citation of `ViewOverCapDialog.tsx`);
  - `test_no_sigma_page_merges_in_the_window.py`.

  `test_doc_citations_check.py` fails on the baseline too: GG2g3's report, scenario GW and the spine's modules cite
  `apps/workspace/src/canvas/communities.ts` and the pages' asset script by a short path, which are not there. All of these came in with the
  `away/GG3f2` and `away/GG2g4` merges.
- `graphify update .` was not run: `graphify` is not on this account's PATH.
- The workspace's silent restore failure (`HistoryPanel.tsx:47`) is untouched, as the brief says. It is the backlog's.

## Of the owner's kind

Nothing touches a key, a secret or who may see or change anything. The Conduit decides every read and the restore. No decision record
was needed.

## Catch-up, 29 November 2026

Away review session (unit DOC1, `DOC1_UNIT_REPORT.md`). Level with `origin/main` at `7a256e323`.
Tested on `catchup/docs`: `origin/main` + the three drafts branches + `away/GR1e2`, `away/GG3j`, `away/IS5g2` + `catchup/graph`
(GRAPH1's reviewed GG2 stack). Through `~/osprey-d246/d246_ns.sh` at nice 19:

- `OspreyFlow_Build/tests/glass_trees`: 2,185 passed, 24 skipped, 6 failed. The six are the ones GRAPH1 left: the five
  glass-shared guards of Q-GRAPH1-4 (the owner's) and `test_the_real_trees_hold_the_window` (I20, red until WS4b shuts the window).
- `npm test --workspace apps/pages`: 1,787 of 1,792. The five: the two asset-traversal probes, which fail on bare `origin/main` here
  too, and CS61, GV3 and GV19, 5-second timeouts under load that pass alone (51 of 51).
- The GOV.UK Playwright config, every part's keyboard and scripts-off specs (assessment, cases, case brief, document, case history,
  Studio Verify): 44 of 44. `npm run typecheck`, `npm run lint` and the pages build: clean.

Fixed on `catchup/docs`: the merge of `away/IS5g2` (eight glass_trees tests took GS3's general route check, with the cases
history-row check and 54 rows kept; `glassShared.d.ts` kept both sides). The merge of `catchup/graph` (every row-count pin is 54,
`foundation.test.ts`'s included). GW57 now expects the 422 with the figure, since GA1b's 32 kB form reader lets 5,001 lines through
(`a3603639c`).

It waits for WS4b: it is built on the GG2 stack, whose live graph page mounts Sigma.
