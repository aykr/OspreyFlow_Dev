# GR3b1 — away build report (28 November 2026)

Branch `away/GR3b1`, cut from `origin/main` at `fa7861f67`. Built by an away session on the server's build account (the
owner's D246, D295 and D297). Not pushed and not merged. The brief, with its proposed `slices.tsv` row at the end, is at
`process/lanes/v062/slices/GR3b1.md` (first commit, `9061042bf`).

## What was built

- **The machinery**, in `OspreyFlow_Build/tests/glass_trees/page_goldens/`:
  - `__init__.py` holds the registry (`ROUTES`), `compute`/`documents` (the route run now), `on_disk`, `drift`, `write`
    and `render` (sorted keys, two-space indent, final newline).
  - The fixed clock (`FIXED_NOW`, 2026-11-23 09:00 UTC) is given to every module the route module names in
    `CLOCK_MODULES`.
  - Every connection is refused while a route runs. A refused connection raises `NoConnectionError` even when the route
    turned it into its own 500, and a 500 is never written as a golden.
  - `app.dependency_overrides` is put back afterwards.
  - `shapes.py` holds `Ask` and `Golden`.
- **`report_route.py`**, the first route module (`GET /v1/investigations/{id}/reports`):
  - Five readers: `official-editor`, `secret-editor`, `official-viewer`, `no-right` and `outsider`.
  - Four worlds: `main` (`case-wing`, the page test's `alertsOf()` world), `empty` (`case-quiet`), `past-the-bound`
    (`case-busy`: 9,995 alerts the OFFICIAL reader may see plus 10 SECRET-only ones, so the SECRET reader is past
    `ALERT_BOUND` and the OFFICIAL reader is under it) and `missing`.
  - That gives 12 golden files, including the refusals: 403 `right_required` for no right, on `main` and on `missing`;
    404 `investigation_not_found` for no level and for a missing case; and 422 for `weeks=0`.
- **`OspreyFlow_Core/scripts/page_goldens.py`**: `python -m scripts.page_goldens --write [<route-id>]`, plus `--check`,
  which writes nothing and exits 1 on drift. It is run from `OspreyFlow_Core`.
- **The goldens**, at `OspreyFlow_Core/apps/pages/test/goldens/report-route/*.json`. Each file holds its route, world,
  reader, clearance, levels and `written_by`, then every answer with its method, path, query, status and body. No file
  holds a token: the test gives each reader a bearer of its own.
- **`OspreyFlow_Core/apps/pages/test/support/goldenConduit.ts`**: a real HTTP server.
  - It answers a request only when method, path, exact query and reader all match a golden.
  - No bearer, or an unknown one, gets 401 `Not authenticated`.
  - Anything else gets 404 `{"detail": "Not Found"}` and is recorded in `misses`.
  - `POST /v1/session-events` gets 204 and is not recorded, as the hand-written fixtures do.
  - `goldenOf()` reads one answer directly.
  - It refuses to start if a golden names a reader it was given no bearer for.
- **`alert-monitoring.test.ts`**: 17 cases over the three worlds and the refusals moved onto the golden Conduit, and 5 new
  cases for the golden Conduit itself (case 8). An `afterEach` fails any case that leaves a miss it did not expect.
  - **Moved:**
    - AM1: the main tables, the period, the headline;
    - AM2;
    - AM3: the leak case, the held rows, the open alerts;
    - AM4: past the bound, now on `case-busy`;
    - AM5: empty as a Viewer, empty as an Editor;
    - AM6: the one-page refusals, unsigned;
    - `test_the_dashboard_page_answers_a_reader_without_read_reports_as_a_missing_report`;
    - AM8 ×2 and AM9 ×2.
  - **Still on `fakeReportConduit.ts` until GR3b2:**
    - AM4's shortest period and customers' bound (the customers' bound needs a `fibo` world);
    - the AM5 and AM1 cases that set their own worlds (`world.set` at about :548, :596, :627, :639, :677, :701 and :711);
    - AM7 (it plants answers);
    - the strict-reader and field-census block;
    - AM11's plants.
- **Scenario AM** gains its one sentence at the end of the status paragraph (`spec/08_ACCEPTANCE_SCENARIOS.md:823`).
  This is inside AM, at no section boundary.
- **For the conductor and the owner:**
  - `process/lanes/v062/scan_rows/GR3b1.tsv`: the scan-map row for `tests/glass_trees/test_page_goldens.py`.
  - `process/lanes/v062/away/GR3b1_MAKEFILE.diff`: a `page-goldens` target in `OspreyFlow_Build/Makefile` (O6), checked
    with `git apply --check`.

No change was made under `services/`, `packages/`, `apps/workspace` or any page.

## Red, then green (every run through `~/osprey-d246/d246_ns.sh`, which runs at nice 19; `REPO=~/away-reports`)

| Run | Command (from `OspreyFlow_Core`) | Result |
| --- | --- | --- |
| Red, Python | `bash d246_ns.sh env ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 .venv/bin/python -m pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_page_goldens.py` | ImportError: no `page_goldens` (commit `035c9a069`) |
| Red, page | `bash d246_ns.sh npm exec --workspace apps/pages -- vitest run test/govuk/alert-monitoring.test.ts` | the file fails: `../support/goldenConduit.js` does not resolve (commit `135b6d119`) |
| First green, Python | the same pytest | 18 passed, after two real defects the cases caught: `pole.counted_at` read the wall clock through `services.api.explore` (added to `CLOCK_MODULES`), and a refused connection came back as the route's 500 |
| Plant, page | `main.official-editor.json` edited by hand (one raised count, one open count), then the vitest run | **5 moved cases red** (AM1, AM2, AM3 ×2, AM1 headline). Restored with `git checkout`; green again |
| Green | the row's acceptance command, then `pytest` on `test_page_goldens.py`, `test_govuk_alert_monitoring_scenario.py`, `test_functions_yaml.py` and `test_doc_citations_check.py`; `ruff check .`; `npm run lint`; `npm run typecheck`; `node scripts/no_react_check.mjs` | vitest 126/126; pytest 81 passed; ruff clean; lint, typecheck and no-React clean |
| Full pages suite | `bash d246_ns.sh npm test --workspace apps/pages` | 1,188 of 1,191 passed. The 3 failures are not this part's (see below) |
| Script | `bash d246_ns.sh .venv/bin/python -m scripts.page_goldens --check` | `report-route: as the route answers now`, exit 0 |

**The 3 reds in the full pages suite:**
- `assetsTraversal.test.ts:102` and `foundation.test.ts:203` are the two traversal probes against deliberately naive
  routes. GG5a's away report (finding 7) measured them on `origin/main` in this same namespace, identical.
- `boards-write.test.ts` BD26 failed once and passed when its file was run alone, so it is flaky.

None of the three files imports anything this part touched.

**Every case of the brief's table, and its plant (all in `test_page_goldens.py` unless said):**
1. A hand-edited count is named with its field.
2. A field renamed at FastAPI's own `serialize_response`, on both its paths (bytes and dict), is named with its route,
   world and field. A status-only comparator is shown to miss it.
3. An orphan is found both from the answers and from the registry itself (`goldens()` monkeypatched). A route folder no
   module registers is also an orphan.
4. A missing golden names `python -m scripts.page_goldens --write report-route`.
5. Every clock module's `datetime` was made a day later and the bytes did not change. With `services.api.reports` left
   out, `generated_at` drifts.
6. I15 is checked on both the computed and the on-disk goldens: the official reader's figures are 7, 8, 5 and the held
   rows 2/5/1, and `circular_flow` appears nowhere. Two plants show it red: `seen_by` reading one identity for every
   reader, and `held_seen_by` doing the same. The SECRET reader's held count is 3, because one held row on `main` needs
   SECRET.
7. The refusals are checked on both sides. A golden hand-written as 403 for no level is caught by both the refusal check
   and the drift check.
8. Covered in vitest: unknown path, `weeks=26` (the nearest-golden plant), an extra parameter, POST, and another reader's
   world, each answered 404 and recorded as a miss; no bearer or an unknown bearer, 401.
9. Covered by the page plant above.
10. A stand-in that opens a socket raises `NoConnectionError`.
11. With no change, the writer changes no bytes and leaves another route's folder alone. A changed answer rewrites only
    its own file, and the writer removes only its own route's orphan. A writer that reorders keys is caught.

## Questions, and what was chosen

- **The brief's five questions:** all (a), as the brief recommends. None is of the owner's kind.
- **INDEX O6 (the Makefile wrapper)** stops only the merge. Built to the recommendation: the command is
  `python -m scripts.page_goldens --write`, and `GR3b1_MAKEFILE.diff` is for the owner to apply when GR3b1 merges.
- **O1 to O5** do not touch GR3b1.
- **Where I differed from the brief's letter, and why:**
  1. **Case 6's "totals 5 and 7".** Those are the numbers of the scenario file's own `_world`. The brief also makes
     `main` the page test's `alertsOf()` world, whose OFFICIAL figures are 7 typology alerts and 8 raised. Both cannot
     hold, and the moved cases must assert what they asserted before. So `main` is `alertsOf()`, and the leak check runs
     the same three tests (the total, the raised sum, no secret typology) on this world's figures (`OFFICIAL_MAIN` in
     `report_route.py`).
  2. **Five readers, not two per world.** The held rows depend on the case level as well as clearance, and AM3 and AM5
     read a Viewer. So each world has OFFICIAL and SECRET Editors, plus an OFFICIAL Viewer where a page case needs one.
  3. **The case store stand-in sits at the store, not the SQL pool.** `Cases` answers `get_authorized` and
     `effective_level` as `InvestigationStore` does, the same seam as the journey harness. The scenario file's
     non-viewer case already pins the real store's SQL path.
  4. **AM4's numbers** are now the golden's: "10,005 alerts, past its limit of 10,000", and the official reader's 9,995
     raised. They are read from the golden, not written in the test. What the case asserts is unchanged.
- **Security:** no access rule was added or loosened. The stand-ins filter as the reader inside their own read, never
  after it, and each has a plant showing what reading one identity would leak.

## Findings

- **The hand-written fixture had drifted from the route in two ways the goldens show.**
  - It sends `as_of` as a timestamp (`"2026-11-23T09:00:00Z"`); the route sends a date (`"2026-11-23"`).
  - It sends `pole: null`; the route sends POLE figures for a case whose packs are not exactly `[fibo]`.
  - Neither changes the page today: the page leaves `pole` out, and no moved case reads `as_of`. Both go away with the
    fixture in GR3b2.
- **Ruff does not hold `OspreyFlow_Build/tests`** to its 100 columns (the existing scenario file has 147 findings). The
  new Build files follow that file's style. The Core script is ruff-clean.

## What the Mac's verifier should look at first

1. **`report_route.py`'s `queue_as_the_reader`, `seen_by`, `HeldRows` and `Cases`.** These are where every figure's
   reader comes from. Check that each asks for the reader it is handed, and that the two leak plants
   (`test_the_leak_check_fails_for_one_identity_read_for_every_reader`, `test_the_held_rows_stand_in_asks_for_the_reader`)
   hit the real call site.
2. **`goldenConduit.ts`'s matching**: exact query, per reader, 404 recorded as a miss. Also the `afterEach` in
   `alert-monitoring.test.ts` that fails on an unexpected miss, and AM9's single expected miss (the encoded path).
3. **`page_goldens.compute`'s guards**: the clock modules, the socket refusal surviving the route's 500, and the refusal
   to write a 500.
4. **The scan-map row** (`scan_rows/GR3b1.tsv`) must land with the row, or `slice-line-check`'s walker test refuses the
   merge.

## Catch-up, 29 November 2026

A catch-up and self-review session on the server's build account (the owner's word of 29 November 2026).

**Owner's questions:** none.

**Level with main at `ac0fb1d5e`.** I merged `origin/main` into this branch (`c4587a30a`). The merge was clean: no
conflicts.

**Tests and checks.** All run through `~/osprey-d246/d246_ns.sh` at nice 19, with `REPO=~/away-cu-reports`.

| Run | Result |
| --- | --- |
| `pytest` on `test_page_goldens.py`, `test_govuk_alert_monitoring_scenario.py`, `test_functions_yaml.py` and `test_doc_citations_check.py` (ports 9) | 81 passed |
| `python -m scripts.page_goldens --check` | `report-route: as the route answers now`, exit 0 |
| `npm test --workspace apps/pages` | 1,239 of 1,243 passed; 4 failed (below) |
| `npm run lint`, `npm run typecheck` | both exit 0 |
| `make citation-check` | every cited path exists |
| `make ui-words-check` | 8 passed |
| `make design-check` | 31 passed, 2 skipped |
| `make route-coverage-check` | 435 routes, no new drift |
| `make test-file-coverage-check` | 1,324 files, no new drift |

**The 4 reds in the pages suite.** None is in a file this part touches.
- Three are red on `main` itself at `ac0fb1d5e`. I ran the whole pages suite on main as a baseline (3 failed, 1,235
  passed):
  - `case-views.test.ts` CS61;
  - `assetsTraversal.test.ts`, the naive-route probe;
  - `foundation.test.ts`, the traversal probe.
- The fourth, `boards-write.test.ts` BD26, is the flaky case this report already names.

**Review against the brief.**
- **Acceptance.** Every one of the 11 acceptance points has a case.
- **The leak plants.** Both patch the stand-ins the route really calls, `report_route.seen_by` and `held_seen_by`, and
  the leak check runs on what `compute` answers.
- **Ports.** The golden Conduit listens on a free port, not a fixed one.
- **The scan row.** It is proposed in `scan_rows/GR3b1.tsv`, in `scan_map.tsv`'s columns.
- **The scenario sentence.** It is still inside AM, at `spec/08_ACCEPTANCE_SCENARIOS.md:823`, between AP (:791) and TS
  (:849).
- **The Makefile diff.** `GR3b1_MAKEFILE.diff` still passes `git apply --check` on the merged tree.

**Findings.** None needing a change.

**Still open:**
- The scan row and the Makefile diff land with the row (the conductor and the owner).
- The cases still on `fakeReportConduit.ts` are GR3b2's.

### The unit review (REP1), 30 November 2026

- **Level with `origin/main` at `d0027a2a4`**, in `catchup/reports-rv`, with all 16 parts of the unit (tips `away/GR6b`,
  `away/RM1e` and `away/GR6a1`) merged together for the first time.
- **Tests**, through `~/osprey-d246/d246_ns.sh` at nice 19: all of `tests/glass_trees` 2,230 passed, 24 skipped; the page service's vitest 1,729 of 1,734 (the 5 are not this unit's: CS61, GV3 and GV19 time out under load in files the unit does not touch and pass alone, 125/125 with the unit's own reports files; the two traversal probes, `foundation.test.ts` and `assetsTraversal.test.ts`, are red on main too); Playwright `keyboard/` and `scripts-off/` 187/187; `test_pages_setting.py` 555 passed; lint, typecheck and `scripts.page_goldens --check` exit 0; design, UI words, route coverage, citation and test-file coverage checks exit 0.
- **Fixed here:** `page_goldens/__init__.py` registers every route module of both streams (`pack_routes` beside the alerts stream's `me_route` and `alert_work_route`).
