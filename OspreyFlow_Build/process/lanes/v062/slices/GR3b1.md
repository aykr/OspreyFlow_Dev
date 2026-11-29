# Slice GR3b1 · GR3 · The page goldens: the report route's answers written by the real route, a drift check, and the alert monitoring page's first worlds served from them

**Status: a draft, not ruled.** Written 28 November 2026 by an away drafting session on the server's build account
(the owner's D295 and D297: every screen a GOV.UK page for 0.7.0), branch `drafts/reports-alerts`, read from main at
`fa7861f67`. No row in `slices.tsv`. It carries out the owner's (B) of 25 November ("GR3a's structural fix") and his
rulings on GR3b's three questions (`RULINGS.md`, 25 November 2026, about 12:40 UTC: one part per route, the report route
first; GR3a first, done; the drift check in `make test`, regenerating a separate step run on purpose). **Split from the
drafted GR3b** (`slices/GR3b.md`) because the report page's 30 cases do not move in one round: GR3b1 builds the machinery
and proves it on three worlds; GR3b2 moves the rest and removes the hand-written arithmetic.

- **Build id:** GR3. **Dial:** balanced. **Rounds limit:** 2.
- **After:** nothing (GR3a merged). **Every later part of the R and L streams waits for it**: each new page's fixture
  answers come from the real route through this machinery.

## What

One pure Python step that runs a real Conduit route in-process and writes what it answers as golden JSON; one pure
drift test that fails when a golden differs from what the route answers now; and a TypeScript fixture Conduit that
serves goldens to the page tests. Proved on the report route (`GET /v1/investigations/{id}/reports`) for three
worlds, with `alert-monitoring.test.ts`'s cases over those worlds moved onto it. No page changes. No product code
changes in `services/` or `packages/`.

Binding: `process/CLAUDE.md` rules 4, 9, 12 and 15 (a fixture models the dependency's refusals); ADR-152 decision 12
and I15 (`spec/06_DECISIONS.md`, the invariants table, I15's row); the owner's rulings above.

## What exists today (read at `fa7861f67`; re-read, lines move)

- **The real route in-process already works in a pure test.**
  `OspreyFlow_Build/tests/glass_trees/test_govuk_alert_monitoring_scenario.py:548`
  (`test_the_alert_monitoring_page_shows_only_the_readers_own_counts`) builds the app with
  `tests/services/api/test_reports_viewer_journey.py::_journey_client`, overrides `get_principal`, and stands in for
  the queue's graph read at one seam (`reports.monitoring_queue_and_left_out`), never for the route. That is the
  pattern the goldens use.
- **The hand-written fixture.** `OspreyFlow_Core/apps/pages/test/support/fakeReportConduit.ts` computes the figures in
  TypeScript from a `WorldAlert[]` (its header, :1-28, lists every rule it copies from `reports.py` by hand). This is
  what drifted in five of GR3a's rounds (`slices/GR3b.md`, "Why").
- **The route** (`OspreyFlow_Core/services/api/app.py`, path at :15095, handler `read_case_report`): `read_reports`
  (403 `right_required` first), Viewer level (404 `investigation_not_found` for a case not held), `weeks` 1 to 52
  (FastAPI 422 otherwise), 409 `limit_exceeded` past `ALERT_BOUND` (`services/api/reports.py:63`, raised :96-98) with
  `ReportLimitExceeded` (`packages/schemas/domain.py:1625`). It audits `read_case_report` and writes an export-ledger
  row (`app.py` about :15122-15132): the golden run must use the audit and ledger fakes, never a live store.
- **The page test.** `OspreyFlow_Core/apps/pages/test/govuk/alert-monitoring.test.ts` (1,087 lines, 30 cases) sets
  worlds with `conduit.world.set(...)` (:108-109, and per case at :509, :556, :587, :600).
- **The pure suite runs every file under `OspreyFlow_Build/tests`** but a long ignore list (`OspreyFlow_Build/Makefile`
  `test:`, :190-196), so a new pure test file there is in `make test` with no Makefile change.

## Questions (each answered (a), the reason given; none is of the owner's kind)

1. **Where the worlds live.** (a) **Python, under `OspreyFlow_Build/tests/glass_trees/page_goldens/`, one module per
   route** (`report_route.py`), each world a named function returning the stand-ins it needs; the page tests name a
   world by id. Rule 9 (synthetic, in-repo) and one source of truth. (b) JSON worlds read by both: not proposed, the
   stand-ins are code.
2. **Where the goldens are written.** (a) **`OspreyFlow_Core/apps/pages/test/goldens/<route-id>/<world>.<reader>.json`**,
   each the status, the JSON body and the method, path and query it answers, so the fixture can refuse anything else
   (rule 15). Beside the page tests that read them.
3. **How they are made again.** (a) **`python -m scripts.page_goldens --write [<route-id>]`**, run from
   `OspreyFlow_Core` (the `scripts/` convention, `process/CLAUDE.md` Conventions), never by a test. The ruling's
   "separate target" is that command; a `make` wrapper is a diff for the owner (`GR3b1_MAKEFILE.diff`, beside this
   brief, written by the builder: the line never edits a Makefile). (b) A make target first: not proposed, the
   Makefile is the owner's to apply.
4. **The seam.** (a) **The narrowest one, as `:548` does**: the route, its dependencies and its schema run for real;
   only the store or graph read beneath is a stand-in, from the conformance fakes where they exist
   (`tests/services/api/report_store_fakes.py`) and a function of the reader otherwise. A stand-in that does not ask
   for the reader fails I15's leak check, which runs on the goldens too.
5. **Readers.** (a) **Two per world where a figure is per reader** (an OFFICIAL and a SECRET reader, the scenario's
   `OFFICIAL_READER` and `SECRET_READER`), and one reader per refusal (no right, no level).

## Round 1's steps (each red first: rule 15, the plant at the real call site)

1. `scripts/page_goldens.py` with a registry of routes; `report_route` registered with three worlds: `main` (the page
   test's `alertsOf()` world, :51), `empty` (the `EMPTY_CASE`), and `past-the-bound` (a bound the route meets). Each
   for both readers, plus refusal goldens: no `read_reports` (403), no level (404), a missing case (404), `weeks=0`
   (422).
2. `OspreyFlow_Build/tests/glass_trees/test_page_goldens.py`: for each registered route and world, runs the route
   in-process and compares with the file on disk, byte for byte after a fixed JSON form (sorted keys, the clock fixed:
   `as_of` and `generated_at` from a fixed `now` passed in, never the wall clock).
3. `OspreyFlow_Core/apps/pages/test/support/goldenConduit.ts`: a real HTTP server, like the fixture it replaces, that
   answers a request only with the golden whose method, path, query and bearer match, and answers anything else as the
   Conduit does (401 with no bearer or an unknown one, 404 `{"detail": "Not Found"}` for an unknown path, recorded so a
   page asking for another route is seen).
4. Move the cases of `alert-monitoring.test.ts` that use the three worlds onto `goldenConduit.ts`. The rest stay on
   `fakeReportConduit.ts` until GR3b2: say which in the report.

## Acceptance test

`OspreyFlow_Build/tests/glass_trees/test_page_goldens.py` (new, red on main: the file does not exist, and its first
case fails before the goldens are written) and `OspreyFlow_Core/apps/pages/test/govuk/alert-monitoring.test.ts` (the
moved cases red against the golden server until the goldens exist).

| # | Case | Expected | The planted fault that shows it red |
| --- | --- | --- | --- |
| 1 | Each registered world's golden against the route now | equal | a golden edited by hand (one count changed) |
| 2 | The route changes what it answers (a plant: a field renamed in the answer at the route, by monkeypatching the schema's dump) | the drift test names the route, world and field | a drift test that compares only status codes |
| 3 | A golden whose world was removed from the registry | red: an orphan golden | orphans ignored |
| 4 | A registered world with no golden | red, naming the command to write it | a missing file read as empty |
| 5 | The clock | two runs a day apart write the same bytes | `generated_at` taken from the wall clock |
| 6 | **Access control (rule 4), the read:** the OFFICIAL reader's `main` golden | none of the SECRET-only typology, totals 5 and 7 (the scenario's `hidden_counts_leak`, :526, run on the golden) | a stand-in that reads one identity for every reader (the scenario's `_as_one_identity`, :512) |
| 7 | Refusal goldens | 403 `right_required` naming `read_reports` before the case; 404 `investigation_not_found` alike for no level and a missing case; 422 for `weeks=0` | a refusal golden hand-written with 403 for no level |
| 8 | The golden server, asked a path, query or bearer it has no golden for | the Conduit's own 404 or 401, recorded | a server that answers the nearest golden |
| 9 | The moved page cases | green on goldens, unchanged in what they assert | — |
| 10 | No live store | the test runs with `ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9` | a world that opens a connection |
| 11 | The write command | `--write` rewrites only the named route's files; with no change, no file's bytes change | a writer that reorders keys |

## Checks

`npm test --workspace apps/pages`, lint, typecheck, `no_react_check.mjs`; `test_govuk_alert_monitoring_scenario.py`,
`test_page_goldens.py`, `test_functions_yaml.py`, `test_doc_citations_check.py`; `ruff check .`. Pure only (ports 9).
New test file for the conductor's scan-map row: `tests/glass_trees/test_page_goldens.py` (it walks
`apps/pages/test/goldens/` and `tests/glass_trees/page_goldens/`).

## Where its scenario goes

No new section. Scenario AM gains one sentence in its status paragraph (`spec/08_ACCEPTANCE_SCENARIOS.md:823`): "The
fixture's answers are the report route's own, written by `scripts/page_goldens.py` and held to the route by
`tests/glass_trees/test_page_goldens.py`." An edit inside AM, at no section boundary.

## Out of scope

Moving the remaining page cases (GR3b2); the admin and queue routes (AD3b, RM1b); any page change; any change under
`services/` or `packages/`; a Makefile edit (the wrapper is a diff for the owner); `apps/workspace`.

## Proposed slices.tsv row

```tsv
GR3b1	GR3	The page goldens: the report route's answers written by the real route in-process (scripts/page_goldens.py), a pure drift check in make test, a golden fixture Conduit, and three of the alert monitoring page's worlds moved onto it (the owner's (B), 25 November; GR3b's rulings (a), (b), (c); draft drafts_2026-11-28/reports_alerts)	-	2	lane/slice-GR3b1	full	OspreyFlow_Build/tests/glass_trees/test_page_goldens.py,OspreyFlow_Core/apps/pages/test/govuk/alert-monitoring.test.ts	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/alert-monitoring.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GR3b1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_page_goldens.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GR3b1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_page_goldens.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_alert_monitoring_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/test_doc_citations_check.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GR3b1 uv run --frozen ruff check .
```
