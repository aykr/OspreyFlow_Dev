# RM1b: away build report (28 November 2026)

**This branch holds GR3b1's unmerged work.** On the owner's word of 28 November 2026 (an exception for this stream, once),
`away/RM1b` merged `away/GR3b1` at `f938b1dd8` (merge commit `c6e794589`) before RM1b was built. RM1b must not merge before
GR3b1 does. Read the diff from `c6e794589`, not from `origin/main`.

- **Branch:** `away/RM1b`, cut from `origin/main` at `fa7861f67`. Not pushed and not merged.
- **Brief:** `process/lanes/v062/slices/RM1b.md`, with its proposed `slices.tsv` row at the end (commit `3cc5177b9`).
- **Rule:** RULINGS.md was read newest first. No ruling since the brief changes it.

## What was built

The brief asked for no page change, and none was made: `server/` is untouched.

### Two route modules for the goldens machinery

Both are in `OspreyFlow_Build/tests/glass_trees/page_goldens/` and are registered in `ROUTES` beside GR3b1's `report-route`.

**`alert_queue_route.py`** (`alert-queue-route`) runs `GET /v1/investigations/{id}/alert-queue` in process.

- **What runs for real:**
  - the right;
  - `require_queue_rows`;
  - the viewer gate;
  - FastAPI's query checks;
  - **the whole of `alert_queue.monitoring_queue`**: the evidence is read once per kind as the reader, the raiser's reads are
    checked, a whole alert is left out when any of its evidence is hidden, and each entity in the summary is named;
  - the assignee's name;
  - serialisation.
- **What stands in, at the narrowest seam:**
  - the store's queue query (`QueueStore.list_queue`), which works out kind, severity and audience as the real SQL's `CASE`
    expressions do, and applies the status filter;
  - the graph and the analytics (`ClearedGraph`, `ClearedAnalytics`). **Each answers a batched read as the reader it is
    handed**, through `readable(element_id, reader)`, so the rule is asked inside the read (rule 3);
  - the case store, as GR3b1's does.
- **The worlds:**

  | World | What it holds |
  | --- | --- |
  | `wing` | 3 alerts the OFFICIAL reader may see, and 1 citing an entity that needs SECRET |
  | `harbour` | a second analyst's case |
  | `quiet` | no alert |
  | `words` | every kind and state the page names in words, plus `status=all` for the closed one |
  | `many` | 150 alerts |
  | `refused` | every refusal the route makes, and one 422 per checked parameter (`status`, `kind`, `severity`, `show`, `older_than_days`) |

**`case_list_route.py`** (`case-list-route`) runs `GET /v1/investigations` over the same readers and cases.

### The goldens

- 10 files under `apps/pages/test/goldens/alert-queue-route/`.
- 6 files under `apps/pages/test/goldens/case-list-route/`.

### Changes to `goldenConduit.ts`, all additive

The alert monitoring page's 126 cases are unchanged and green.

- It serves several routes' goldens at once (`goldenConduit([...], tokens)`).
- **A `fault` switch.** This is the brief's question 1 (a): a Conduit that is not the route. It is never a golden, and each case
  that sets it says so in those words.
- `Seen` now records `url`, `headers` and `rawHeaders`, which AQ6 needs to prove that nothing the browser sent goes on.
- `goldenOf(…, path)` picks out one answer by path, for a golden that asks more than one.

### The queue page's own tests

- **`alert-queue.test.ts`**: all 17 cases moved onto the goldens.
  - Rows, cases and refusals are read from the goldens (`queueOf`, `casesOf`), never written.
  - A fault row is a golden row with one field changed by its path (`changed(row, "alert.status", "archived")`).
- **`alertQueueConduit.ts` is deleted.**
- **`keyboard/alert-queue.spec.ts`** and `alertQueueServer.ts` are on the goldens too.

### New Python cases

In `test_govuk_alert_queue_scenario.py`:
- `test_the_queue_page_reads_no_hand_written_rows`, with 4 plants.

In `test_page_goldens.py`, a new section at the end:
- drift, for both routes;
- a hand-edited row named by its field;
- **access control (rule 4):**
  - `test_the_official_readers_queue_holds_only_what_they_may_see`: the OFFICIAL golden holds no row, id, word or entity of the
    SECRET-only alert, and is byte for byte the answer of a world where that alert never existed;
  - its plant, `test_the_queue_leak_check_fails_for_one_identity_read_for_every_reader`, makes `readable` answer true for
    everyone, at its real call site;
- each refusal checked against the route's own body, plus a plant hand-writing the rows' 403 as the right's;
- the case list holding each reader's own cases and nothing else.

### Scenario AQ

One sentence was added at the end of AQ's status paragraph, inside AQ (`spec/08_ACCEPTANCE_SCENARIOS.md`, about :1018).

## Red, then green

Every run went through `~/osprey-d246/d246_ns.sh` (nice 19) with `REPO=~/away-alerts`, from `OspreyFlow_Core`.

| Run | Command | Result |
| --- | --- | --- |
| Red (commit `5e11c4821`) | `bash d246_ns.sh env ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 .venv/bin/python -m pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_alert_queue_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_page_goldens.py` | **13 failed, 56 passed** (below) |
| Goldens written | `bash d246_ns.sh .venv/bin/python -m scripts.page_goldens --write alert-queue-route case-list-route` | 10 + 6 written |
| Page test | `bash d246_ns.sh npm exec --workspace apps/pages -- vitest run test/govuk/alert-queue.test.ts` | 17/17 |
| Keyboard | `bash d246_ns.sh npm exec --workspace apps/pages -- playwright test --config test/govuk/playwright.config.ts keyboard/alert-queue.spec.ts` | 3/3 |
| Full checks | `bash d246_ns.sh sh ~/osprey-d246/alerts/checks.sh <the row's four pytest files>`: pages suite, lint, typecheck, no-React, pytest, ruff | pytest 97 passed; lint, typecheck, no-React and ruff clean |
| Pages suite | `npm test --workspace apps/pages` | 1,188 of 1,191 (below) |

**The red run's 13 failures:**
- `test_the_queue_page_reads_no_hand_written_rows` and `test_the_real_inputs_have_no_problem` (`alertQueueConduit.ts` was still
  there, and the page test wrote rows);
- the 4 new plants (the real inputs were not clean);
- the 7 new queue cases in `test_page_goldens.py` (there were no goldens on disk).

**The pages suite's 3 reds** are the ones GR3b1's report names, and none is this part's:
- `assetsTraversal.test.ts:102` and `foundation.test.ts:203` are the traversal probes, measured identical on `origin/main` in
  this namespace (GG5a, finding 7);
- `boards-write.test.ts` BD26 is flaky: it passed when its file was run alone (34/34 with `alert-queue.test.ts`).

## Questions, and what was chosen

- **Q1 (the faulty-Conduit cases): (a), as recommended.** They are kept as the golden Conduit's `fault` switch, named in each
  case as "a Conduit that is not the route", and never a golden.
- **Q2 (the query's 422s): (a), as recommended.** There is one golden per checked parameter, made by the route.
- **No owner's question** in INDEX.md touches RM1b.
- **No security rule** was added or loosened.

## Findings

1. **RM1a's fixture made up a refusal the route cannot give.**
   - The fixture answered "a level in the case that is not enough" with a 403. The queue read needs Viewer, and there is no
     level below Viewer (`AccessLevel`: viewer, editor, author), so the real route never refuses on level here.
   - AQ5's case for it is gone, with a comment saying why. The brief's case 4 ("below Viewer (403)") cannot be a golden.
   - **Scenario AQ5's row still lists "a level not enough"** among the refusals. It is harmless, since the page answers every
     4xx alike, but it is not a refusal this route makes. It was left for the conductor, as it is not this part's scope.
2. **A typology alert with no typology cannot come from the route.** The route's kind is `typology` exactly when `typology` is
   set (`_KIND_SQL`). AQ2's old row for it is gone; AQ2's second case still holds `typologyWords(null)`.
3. **The address route lacks what the case route adds** (found while reading for RM1c). `GET /v1/alerts/{id}` does not add
   `_with_lead_tools` or `with_what_fired_it`, though its docstring says the explanation is "read as `explain_alert` reads it".
   RM1c's report deals with it.

## For the conductor

- **Merge order:** RM1b lands after GR3b1. GR3b2 (the Reports stream) also edits `test_page_goldens.py` and may edit
  `goldenConduit.ts`. Both of this part's changes there are additive: a new section at the end of `test_page_goldens.py`, and
  new optional fields and parameters in `goldenConduit.ts`.
- **No scan-map change is needed.** `test_page_goldens.py`'s row (GR3b1's `scan_rows/GR3b1.tsv`) already covers
  `apps/pages/test/goldens/`. The scenario file still reads named files only.

## What the Mac's verifier should look at first

1. **`alert_queue_route.readable` and its two callers (`ClearedGraph`, `ClearedAnalytics`).** This is where the reader's
   clearance decides what the real `monitoring_queue` is given. The plant should make the OFFICIAL golden leak.
2. **`QueueStore.list_queue` against `services/api/alerts.py`'s `_KIND_SQL`, `_SEVERITY_SQL`, `_AUDIENCE_SQL` and
   `queue_scope`.** If the stand-in is more permissive than the real query, the goldens are too (rule 15).
3. **`goldenConduit.ts`'s `fault` branch.** It answers only a known reader, and it is checked before the goldens.
4. **That no case of `alert-queue.test.ts` reads a fault where a golden exists for what it asserts.**

## Catch-up, 29 November 2026

A catch-up and self-review session on the server's build account (the owner's word of 29 November 2026).

**Owner's questions:** none.

**Level with main at `ac0fb1d5e`.** I merged `away/GR3b1`, which holds main and GR3b1's catch-up. The merge was clean:
no conflicts.

**Tests and checks.** All run through `~/osprey-d246/d246_ns.sh` at nice 19, with `REPO=~/away-cu-reports`.

| Run | Result |
| --- | --- |
| vitest `alert-queue.test.ts` and `alert-monitoring.test.ts` | 143/143 |
| Playwright `keyboard/alert-queue` and `keyboard/alert-monitoring` | 5/5 |
| `pytest` on `test_page_goldens.py`, `test_govuk_alert_queue_scenario.py`, `test_govuk_alert_monitoring_scenario.py`, `test_functions_yaml.py` and `test_doc_citations_check.py` | 132 passed |
| `scripts.page_goldens --check` | the three routes as they answer now |
| citation-check | every cited path exists |
| ui-words-check | 8 passed |
| design-check | 31 passed |
| route-coverage-check | no new drift |
| test-file-coverage-check | no new drift |

**Findings and fixes.**

1. **Scenario AQ5 listed a refusal no test can prove.** This is this report's finding 1, which was left for the
   conductor. AQ5 listed "a level not enough" among the Conduit's refusals. The queue read asks Viewer, the lowest level,
   and RM1b rightly removed the case.
   - **Fixed in the spec:** AQ5 now says why there is no such refusal.
   - `test_govuk_alert_queue_scenario.py` and the citation test are green.
2. **The queue's stand-in silently ignored two filters** (rule 15). `QueueStore.list_queue` took `show` and
   `older_than_days` and answered unfiltered, while the real `AlertStore.list_queue` applies both in its query (ADR-146
   decision 2).
   - **No golden asks either today**, through RM1e, so every golden is right.
   - **But RM1f's filters would have written wrong goldens in silence.**
   - **Fixed:** the stand-in now raises `NotImplementedError` for either.
   - **Red first:** `test_the_queue_stand_in_refuses_a_filter_it_does_not_model` gave 5 of 5 red, then green. Every
     golden still computes.
   - RM1f must model both filters as the real query does.

**Reviewed and found right:**
- **The leak plant** hits `readable` at its real call site.
- **The refusals.** AQ5's refusals are compared byte for byte, except for the token and the nonce.
- **No scan row is needed.** `test_the_queue_page_reads_no_hand_written_rows` reads named files only.
- **The queue scope.** The stand-in's scope models no routed or shared alert on this branch. No world here has one, and
  RM1d1 and RM1e add routing.

**Still open:**
- RM1f's brief should say that the stand-in refuses `show` and `older_than_days` until RM1f models them.

### The unit review (REP1), 30 November 2026

- **Level with `origin/main` at `d0027a2a4`**, in `catchup/reports-rv`, with all 16 parts of the unit (tips `away/GR6b`,
  `away/RM1e` and `away/GR6a1`) merged together for the first time.
- **Tests**, through `~/osprey-d246/d246_ns.sh` at nice 19: all of `tests/glass_trees` 2,230 passed, 24 skipped; the page service's vitest 1,729 of 1,734 (the 5 are not this unit's: CS61, GV3 and GV19 time out under load in files the unit does not touch and pass alone, 125/125 with the unit's own reports files; the two traversal probes, `foundation.test.ts` and `assetsTraversal.test.ts`, are red on main too); Playwright `keyboard/` and `scripts-off/` 187/187; `test_pages_setting.py` 555 passed; lint, typecheck and `scripts.page_goldens --check` exit 0; design, UI words, route coverage, citation and test-file coverage checks exit 0.
- **Fixed here:** nothing of this part's own; the unit's merge fixes are in `REP1_UNIT_REPORT.md`.
