# GG4i1 away report: the query builder as a GOV.UK page, scripts off (29 November 2026, away build session)

Branch `away/GG4i1`, base `f2c4f5566` (the coordinator's merge of `away/GG2g4`, the spine carrying GG2f1a, at `1d727101b`, and the GW57
fix after it). I made no merge. Nothing was pushed, and `main` is untouched. Every test ran through
`REPO=/home/ospreyflow_build/away-ask ~/osprey-d246/d246_ns.sh` from `OspreyFlow_Core`, at nice 19. All data is synthetic (depots, supplies
desks, orders; every name made up).

These files were not edited: `OspreyFlow_Core/Makefile`, `.github/workflows/ci.yml`, `spec/06_DECISIONS.md`, `spec/ADR_RESERVATIONS.md`,
`osprey.yaml` and `data/`. No decision record is needed, so there is no diff file. No Conduit file changed. `FUNCTIONS.yaml` is unchanged
(54 rows; the `query-builder` row keeps its empty route and its scenarios: question 1 (a)).

**Its merge waits for WS4b.** The add to the case's graph (question 7 (a)) is in this part, in GG2f1/GG2f1a's words and refusals, as the
coordinator settled; GG2f1 merges after WS4b, so this part does too. Scenario PQ says so, and its scenario test fails if it stops saying so.

## What was built

One page, `/cases/patterns`, GOV.UK tree only, GET and POST, no script, in GR1a's query form (`apps/pages/server/patterns.ts`, its words
and strict readers in `server/views/patternsWords.ts`, its template `tree-govuk/patterns.njk`):

- **`?case=<id>`, the builder.** It reads, once each, in this order: `GET /v1/me/rights` (without `investigate`, the routes' own right:
  GR1a's 404 page), the case's read (its gate), `GET /v1/investigations` (the reader's level), `GET /v1/ontology` (the choices) and
  `GET .../patterns` (the reader's own saved patterns). The heading is "Query builder: ‹case›".
- **The pattern is a summary list of numbered parts** ("a: a Person", "b: the Endpoint “Harbour supplies desk”, pinned", conditions as
  ", where status is “open”") **and a list of its links** ("a is linked to c by Communicated with"), each part with its own *Remove*
  buttons (the part, and each condition). Below it a plain POST form for each step: *Add the part* (every entity type the ontology holds),
  *Find* then *Pin in the pattern*, *Add the condition* (one form a part, offering only the shared `conditionableProperties` of its type),
  *Link them*, *Count the matches*, *Run the pattern*, *Add these to the case's graph* and *Save the pattern*. **Every form carries the
  anti-forgery token, the step and the whole pattern in one hidden field, read back strictly; a step answers `200` with the next state
  and writes nothing** (question 2 (a)). A pattern or a post the page cannot read is GR1a's 404 page, nothing sent.
- **Pinning (question 3 (a))** is a find on the same page: one `POST /v1/investigations/{id}/search` of `{query}` alone (GG3a's page is not
  on this branch and is not needed); each item by its label and type, its id in the pin form's hidden field alone; "Nothing found by those
  words in this case."; `more` said ("More match than are listed here. Use more words to find fewer."); no words, or more than 200
  characters, refused on the page and nothing asked.
- **Count first, run only below the limit (questions 4 (a) and 11 (a)).** *Count the matches* sends one preview: "About 4 items", or
  "10,000 or more items" for a floor. At or above the pattern's limit (the model's default, 1,000): "…: too many to show here. Add a
  condition or pin a part.", and *Run the pattern* is not offered. A run, however posted, counts again first and never sends a run at or
  above the limit; a run the route still hands to a job is "This pattern found too many items to show here. …", never an empty result.
- **The second root (question 5 (a))** is the shared `unpinnedSecondaryRoots`, run before a count or a run: "Part b is not linked to the
  first part. Pin it to a known item, or link it to a part already in the pattern.", a 422, no route called (the route's 500 is never
  reached). A part of more than three conditions is refused the same way, in words, nothing sent; a fourth by the step itself; a condition
  the route refuses (`pattern_condition_refused`) is said by its `reason`, naming the part and the property, the value kept in the
  pattern, its `detail` never printed (question 10 (a)).
- **What a run shows (question 6 (a)):** one table, whole, in the route's order: Name (the canvas's default label, `namedLabel`), Type,
  Marking; the pinned one tagged "pinned"; the caption "4 items: 3 found and the pinned Endpoint"; "None found." when only the pinned
  item came back. No links table: the route sends none.
- **The add (question 7 (a)),** offered only when the rights hold `investigate` **and** the case is the reader's at Editor or Author: one
  `POST .../working-set/add-by-ids` of exactly the ids shown (hidden fields) and no link, then a `303` back: "The 4 items are on the
  case's graph." or "3 of the 4 items are on the case's graph. 1 could not be added: you may not see it, or it is no longer held.", with
  *Open the live graph* and the pattern drawn again once. Past the cap: "Too many for the graph", the canvas's `capSentence` ("Too many
  for the canvas: 4 nodes against a limit of 3."), "Nothing has been added.", *Save a smaller view…*, "Or add a condition or pin a part,
  and run the pattern again.", a 409, the pattern kept. A Viewer's hand post: the route's 403, said as the add-by-list page says it.
- **Saved patterns (question 9 (a)):** save (Editor), then a `303` to the pattern's own address, `&pattern=<id>`, which loads it and says
  "Saved as version 1."; saving a loaded pattern saves its next version. The list is the reader's own (name, version, saved date, *Load*).
  **A load names each pinned part by a one-part run of it**, as the reader may see it now; one they can no longer see is "an Endpoint you
  cannot see now, pinned", never its id. Another's pattern id, loaded or saved over, is GR1a's 404 page. A save reads the ontology first,
  so a hand-posted pattern of a type the ontology does not hold is not saved (it could never be loaded here).
- **The move (question 5 (a)):** `apps/workspace/src/patterns/store.ts` and `store.test.ts` moved (`git mv`) to
  `packages/glass-shared/src/patterns/`, exported by the index; the React panel imports the same names from the package. In the moved file
  only the generated-types import path is written shorter (to the same file) and the header says where it went. No behaviour changed.
- **Not built:** *Ask to search* (GA1f's, the brief's GG4i1b; its three keyboard ids are listed as GA1f's); a job's result (question 4 (b),
  the owner's); a link to this page from the case's page (see the gaps).

## The fixture is the real routes' (the part's own proof)

`apps/pages/test/govuk/patternsWorld.json` is a synthetic graph: two depot desks, three contacts common to both, a fourth common contact
marked SECRET (above the analyst's clearance), a contact of one desk alone, a person and 10,000 orders (1,200 open), with six readers
(an Editor analyst, a cleared Editor, a Viewer, a Reports Viewer with no `investigate`, a reader with no level, another unit's).
`tests/glass_trees/test_govuk_patterns_scenario.py` runs the **real** preview, run, save, list, load, search, add-by-ids, case read, case
list and ontology routes in process over it: the real app, rights, case gate, exception handlers and serialisation, the real
`patterns.py`, `pattern_where.py`, the search service's fallback and `WorkingSetService.add_by_ids` (over the working set's in-memory
store; the cap set to 3 for the cap case). Only the graph (`_Graph`, judged by `handling_readable`) and the saved patterns' store
(Postgres in production) are stand-ins. The world's `answers` and `refusals` were written by those runs (a save's fresh id and time
aside) and are held to them. It also shows the hidden contact is really filtered (the cleared reader is sent it: "About 5 items"), and
that B19's shape counts `a` and the common contacts, never `b` (`n-desk-a`, `n-dock`, `n-haulage`, `n-pallet`).

The real order was found, not assumed: the right (403 `right_required`) before the case's gate (404), both before the body's own 422 (a
fourth condition); a Viewer's save and add are the gate's 403 `{"detail": "editor needed"}`; another's pattern and a missing one are one
404 `pattern_not_found`; an open second root (two unlinked parts) is the adapter's bare `ValueError`, a 500 with the text "Internal Server
Error". **Note:** the shape I first planted as an "unpinned second root" (two open roots both linked into one part) is not one: ADR-100
Amendment 7's walk reaches it from the first part, as `unpinnedSecondaryRoots` agrees; the world uses two unlinked parts.

## Built to (a), for the owner to confirm

Every question was built to (a), as the coordinator settled (Q4 (a) only, Q8 not here, Q7 (a) with the add in). Beyond the brief, the
narrower or the only way open:

1. **A loaded pattern's pinned parts are named by a one-part run each** (`POST .../patterns/run` of the part alone, audited as a run):
   a saved pattern holds no name, and no route reads one item by id. The alternative, the panel's `fromPatternQuery` label, prints the id.
2. **The add's banner and the pattern it came from are held in the person's session** for the one page that says them (as the boards'
   delete banner is), never in the address; nothing of a pattern is kept between steps.
3. **A run whose ids would not fit one form** (the page's 32 kB form reader; budget 30,000 bytes) is not offered the add, and says so:
   never a part of the set (rule 2). With ids of about 40 characters that is near 700 items, under the limit of 1,000.
4. **A pattern's name is at most 200 characters** (the model has no bound; the boards' and views' names use 200).
5. **The limit is the model's default, 1,000**, as the panel's `toPatternQuery` sends.
6. **The find's words are trimmed** before they are sent; the controls come from the rights and the listing's level together.

## Raised for the orchestrator, and the owner's kind

- **Question 4 (b), the owner's (a security part):** a job's result has no read route. `spec/03` §3.3 lists
  `GET /v1/jobs/{id}/events` ("SSE progress stream") and `PatternRunAccepted`'s docstring tells a caller to poll it; no route serves it, so
  a run at or above the limit is accepted and its answer is unreachable by any Glass (rule 11: `spec/03` names a route the Conduit does not
  serve). The page never sends such a run. Nothing was built for it.
- **A Conduit finding:** `match()` answers `Subgraph(nodes=…, edges=[])` always, so a pattern's matched links are never sent.
- **A React finding:** the panel never shows what a run found (only "N node(s) matched"), though B19 says the set is returned.
- **A gap found in the moved tests (rule 12):** neither the workspace's patterns suite nor the moved `store.test.ts` held `removeElement`'s
  link removal: a `removeElement` that kept every link passed both. One case was added to the moved test file (red 1 of 23 with the plant,
  green 23 of 23 without).

## Red, then green

Red first (commit `bd92a3a6a`, before any page code):

- `vitest run test/govuk/patterns.test.ts`: the file could not load (no page, no words module, no moved exports): 1 file failed, no tests.
- `pytest …/test_govuk_patterns_scenario.py`: **47 failed, 12 passed** (the 12 are the real-route and fixture checks, which hold already).

Green after the build:

- `vitest run test/govuk/patterns.test.ts`: **33 passed (33)**.
- `pytest …/test_govuk_patterns_scenario.py`: **59 passed**.
- `playwright test -c test/govuk/playwright.config.ts keyboard/patterns.spec.ts scripts-off/patterns.spec.ts`: **10 passed** (PK1 to PK8,
  PO1, PO2). PK8 (`assertAllCovered`) was seen red twice: once when PK7 failed on a selector ("registered with no proving test case:
  load-saved-pattern"), once with `run-preview`'s proof removed.
- The move: the workspace's `vitest run src/patterns/` was **3 files, 64 tests** before; after, **2 files, 42 tests** in the workspace
  and **1 file, 22 tests** in the package (64), then 23 with the added case. The workspace's `keyboard/query-builder.spec.ts` ran under the
  wrapper (with `OSPREY_PORTS_SLOT=5`, inside the wrapper's own network namespace): **13 passed** after the move.
- The move's planted behaviour change: `unpinnedSecondaryRoots` returning nothing for any pattern with parts: the package's tests
  **2 failed, 20 passed**; the panel's suite stayed 42 green (its tests do not exercise it; the moved file's do).
- `npm run typecheck` clean; the service's own build check (`tsc -p tsconfig.build.json --noEmit`, against the stub) clean; the build to
  a scratch folder bundles `patternsWords.js` with the package's source and no import of the package.
- The row's checks (`checks.sh`): see the section after this one.

Planted at the real call site (rule 15), each seen red with its anchor present, then restored from a saved copy (the page test unless
named; "red" lists the scenario rows whose cases failed, and a row may hold two cases):

| # | Fault | File | Result |
| --- | --- | --- | --- |
| 1 | the run sent before the count | `server/patterns.ts` | 2 failed: PQ5, PQ6 |
| 2 | `removeElement`'s link removal left out | `glass-shared/src/patterns/store.ts` | 2 failed: PQ2, PQ18 (and the new store case) |
| 3 | the second-root check skipped | `views/patternsWords.ts` | 1 failed: PQ4 |
| 4 | a job shown as an empty result | `server/patterns.ts` | 1 failed: PQ6 |
| 5 | a floor said as exact | `views/patternsWords.ts` | 1 failed: PQ7 |
| 6 | the count cached by case and pattern, not by session | `server/patterns.ts` | 6 failed: PQ5, PQ6, PQ8, PQ19, PQ20, PQ23 |
| 7 | the refusal's `detail` printed | `views/patternsWords.ts` | 1 failed: PQ9 |
| 8 | a fourth condition sent | `views/patternsWords.ts` | 1 failed: PQ9 |
| 9 | the ids re-read from a second run | `server/patterns.ts` | 3 failed: PQ10, PQ11, PQ23 |
| 10 | the cap's 409 shown raw | `server/patterns.ts` | 1 failed: PQ11 |
| 11 | the controls offered from the level alone | `server/patterns.ts` | 2 failed: PQ12 |
| 12 | a load that loses a pinned part's name | `server/patterns.ts` | 2 failed: PQ13 |
| 13 | another's pattern said as someone else's | `server/patterns.ts` | 2 failed: PQ14, PQ22 |
| 14 | a node id printed in the summary row | `views/patternsWords.ts` | 6 failed: PQ3, PQ13, PQ15, PQ22, PQ23 |
| 15 | the builder's steps posted outside the check | `server/csrf.ts` | 1 failed: PQ16 |
| 16 | an offered id with no keyboard case | `keyboard/patterns.spec.ts` | PK8 failed (keyboard run); PQ17 failed (page test) |
| 17 | a step that needs a script (*Find* made `type="button"`) | `tree-govuk/patterns.njk` | first **not** caught (see below); after the fix, PO2 failed |
| 18 | a save of a type the ontology does not hold | `server/patterns.ts` (the check removed) | 1 failed: PQ14 |

Plant 17 at first passed: Enter in a form of one text field sends it even with no working button, so the scripts-off journey, which
pressed Enter in the field, never pressed *Find*. The journey now tabs to *Find* and presses it (commit `602e1dda2`), and the plant is red.
The scenario test's own 37 input plants and 6 world plants (each check red for its fault) are `test_the_check_fails_for_each_planted_fault`
and `test_the_fixture_check_fails_for_each_planted_fault`, with two named cases beside them (a role given another's rights; the stand-in
refusing an open second root), all in the 59.

Commands (from `OspreyFlow_Core`, each prefixed `REPO=/home/ospreyflow_build/away-ask bash ~/osprey-d246/d246_ns.sh nice -n 19`):
`npm exec --workspace apps/pages -- vitest run test/govuk/patterns.test.ts`;
`env ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PROJECT_ENVIRONMENT=$PWD/.venv uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q -p no:cacheprovider ../OspreyFlow_Build/tests/glass_trees/test_govuk_patterns_scenario.py`;
`npm exec --workspace apps/pages -- playwright test -c test/govuk/playwright.config.ts keyboard/patterns.spec.ts scripts-off/patterns.spec.ts`;
`npm exec --workspace apps/workspace -- vitest run src/patterns/`; `npm exec --workspace packages/glass-shared -- vitest run src/patterns/`;
`env OSPREY_PORTS_SLOT=5 npm exec --workspace apps/workspace -- playwright test -c keyboard/playwright.config.ts query-builder.spec.ts`.

## The row's checks

`REPO=/home/ospreyflow_build/away-ask bash ~/osprey-d246/d246_ns.sh bash /home/ospreyflow_build/.cache/ga1b-probe/checks.sh`, once, at
`5a00ee3b2` (the last fix after it, `40e712c99`, a condition value's own words, was rerun with the page test, 33 of 33, and the build type
check, clean):

- `npm test --workspace apps/pages`: exit 1, **6 failed, 1,459 passed (1,465)**, every one known or load: the two traversal probes
  (`assetsTraversal.test.ts`, `foundation.test.ts`); CS61, GV3 and GV19 timed out at 5 s (alone: `case-views`, `saved-view` and
  `view-matrix` **51 of 51**); and **BD10**, its "closed address" case answered 404 instead of 502: under the parallel run the freed port
  was taken by another test's server. Alone, `boards.test.ts` is **26 of 26**. Not this part's code, but this part adds fixture servers
  to the run, so it may make that race a little likelier; the fault is the closed-address helper's (a port freed, then re-used).
- `npm run lint`: exit 0. `npm run typecheck`: exit 0. `node scripts/no_react_check.mjs`: exit 0.
- The GOV.UK Python gates (`test_route_pins`, `test_page_lists_merge`, `test_govuk_*_scenario` of ask, cases, help and admin people,
  `test_functions_yaml`, `test_tree_parity`, `test_no_react_check`, `test_pages_foundation`, `test_design_gates_reach`,
  `test_ui_words_check`, `test_copy_says_no_client`, `harness/test_pages_setting`): exit 0, **910 passed**.
- `uv run --frozen ruff check .`: exit 0, all checks passed.
- This part's own new scenario test, beside them: **59 passed**.

After the move, `tests/glass_trees` filtered to the glass_shared, boards, no-Sigma, page-list, parity and FUNCTIONS tests: first **12
failed, 688 passed**: the known 11 and one of mine, `test_glass_shared_leaves.py::test_no_tracked_file_names_an_old_path`, which read my
scenario test's `SHARED / "keyboard" / "actionRegistry.ts"` (and a docstring's brace list) as the registry's old workspace path. Both are
now written in the package's own form (`"glass-shared" / "src" / "keyboard" / …`); that case and the scenario test: **60 passed**. So the
part adds no failure to the baseline's 11 (before any change: 11 failed, 1,977 passed, 24 skipped).

## Files touched

- `OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md`: Scenario PQ (23 rows, B19 last), before Scenario S.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_patterns_scenario.py` (new).
- `OspreyFlow_Core/apps/pages/server/patterns.ts`, `server/views/patternsWords.ts`, `tree-govuk/patterns.njk` (new).
- `OspreyFlow_Core/apps/pages/server/types/glassShared.d.ts`: the moved logic's declarations, held by `PATTERNS_STUB_CONFORMS_TO_THE_PACKAGE`.
- `OspreyFlow_Core/apps/pages/test/govuk/patterns.test.ts`, `patternsConduit.ts`, `patternsServer.ts`, `patternsWorld.json`,
  `keyboard/patterns.spec.ts`, `scripts-off/patterns.spec.ts` (new).
- `OspreyFlow_Core/packages/glass-shared/src/patterns/store.ts` and `store.test.ts` (moved from `apps/workspace/src/patterns/`; one case
  added to the test), `packages/glass-shared/src/index.ts` (one export).
- `OspreyFlow_Core/apps/workspace/src/patterns/QueryBuilderPanel.tsx`: its import re-pointed to the package (and a comment).

## Shared lists added to

- `apps/pages/server/pageList.ts`: `patternsPage` (its import and its module, each on a line of its own).
- `apps/pages/tree-govuk/routes.yaml`: `/cases/patterns`, at the end.
- `tests/harness/test_pages_setting.py`'s route list: nothing to add; it reads `routes.yaml`.
- No glass_shared test lists the moved file (no moved-file list or old-path check names `patterns/store.ts`), so none was changed;
  my own scenario test was written to satisfy the leaves' old-path check (above).

## Review as a stranger: gaps, and what could not be checked

- **Nothing links to the page yet.** The case's page and the live graph's do not offer it (the brief's files touched name neither); it is
  reached by its address. A link from the case's page, offered on `investigate`, is a small follow-up.
- **The stand-in graph is not ArcadeDB.** It counts and returns as the brief reads the compiler (the primary chain's distinct union), and
  refuses an open second root; that ArcadeDB agrees is the graph port's conformance suite's and B19's over the wire, not this part's. In
  particular a one-part pinned pattern (the load's naming run) was not run against ArcadeDB here.
- **The saved patterns' store is a stand-in** (owner filter, latest version, one 404); the Postgres store's dataset reach (ADR-099
  Amendment 3) is not modelled: a pattern saved in another case's dataset would not be listed there, and the page draws what it is sent.
- **The fixture answers only the patterns the world names** (by their whole body); any other is a 500 "not modelled", so a page test that
  drew another pattern would fail loudly rather than be answered.
- **The search's `limited_reason`** (the fallback's "Search is limited to exact identifiers: …") is left out, named in the census; only
  `more` is said.
- **graphify** is not on this account's PATH, so `graphify update .` was not run.
- Known failures, not this part's: the two traversal probes; AQ1, CS35, CS61, GV3 and GV19 under load; and the 11 `tests/glass_trees`
  failures that came in with `away/GG2g4` (baseline run before any change: 11 failed, 1977 passed, 24 skipped).

## Catch-up, 29 November 2026

Reviewed by the ASK2 away review session (30 November 2026), which did not build this part, on branch `catchup/ask`. The branch is
level with origin/main `d0027a2a4`, with `away/GA1e` merged in (`7433bf383`). This part's tip `f7ee6ab80` is an ancestor of the branch.
Every test ran through `d246_ns.sh` at nice 19. The unit's results are in `ASK2_UNIT_REPORT.md`.

- **Tests:** pages Vitest 1620 of 1621 passed (GW9, a port race, passed on the re-run). glass-shared 599 of 599, workspace 4028 of 4028.
  lint, typecheck, `no_react_check`, `version_isolation_check` and ruff were clean. `tests/glass_trees` with the words and no-client
  checks: 2242 passed, 24 skipped. GOV.UK Playwright (keyboard and scripts-off included): 288 passed. CSP `live-graph.spec.ts` passed.
  CS61, GV3, GV19 and SP17 timed out under load (load average about 16) and pass file by file.
- **Fixed:** the old path of `patterns/store.ts` joined the citation allowlist as history. `add-by-list.test.ts`'s GW57 conflict was resolved to main's cases. `spec/08` PQ23 loses the private tree's prefix.
