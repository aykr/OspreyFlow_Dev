# GR3b2 — away build report (28 November 2026)

Branch `away/GR3b2`, cut from `away/GR3b1` (its last commit is `f938b1dd8`). Not pushed and not merged. The brief, with
its proposed row, is at `process/lanes/v062/slices/GR3b2.md`.

## What was built

- **Nine more worlds of the report route**, registered in `tests/glass_trees/page_goldens/report_route.py`. Each world has
  its own case id, because one golden server answers every case by path. Each is a page case's inline world, now written
  by the route:
  - `closed-not-raised` (AM5);
  - `open-by-age` (AM1, at 52 weeks);
  - `none-open` (AM1);
  - `open-not-raised` (AM5);
  - `team` (AM1's team view, with a new `colleague` reader, so each reader's "Mine" is their own);
  - `nothing-closed` (AM5);
  - `other-kinds` (AM5);
  - `customers-past-the-bound` (AM4);
  - `keyboard` (AK1 and AK2).

  That makes 26 goldens in all. Alerts that someone is on are `claimed`, with their `assignee`, as in the real model.
- **The customers' bound** is the route's own 409:
  - `would_be` is 2,100 and `cap` is 2,000 (`CUSTOMER_BOUND`), at both 12 and 4 weeks.
  - A `CustomersGraph` stand-in answers `list_nodes` and `expand` as the reader, from 2,100 OFFICIAL documents, one person
    each.
  - The stand-in is the deployment's graph, not one case's. The real `_customers` counts every verifying document the
    reader can see, with no case and no date, so only a case reading `fibo` asks.
  - No constant is patched (question 1 (a)).
- **The golden Conduit gains two labelled plants.**
  - `failing` answers a path fragment with 500.
  - `next` replaces the next golden-answered request with a planted status and raw body.
  - These are the only answers it gives that are not the route's. AM7 uses them for a failing Conduit and for bodies that
    are not figures. The field census uses `next` with a golden body that has one field removed or changed.
  - Neither plant is a figure the route could have sent, and a request no golden answers is still a miss.
- **Every case of `alert-monitoring.test.ts`** reads goldens: all 126, the census and AM11 included.
- **The keyboard spec** (`test/govuk/keyboard/alert-monitoring.spec.ts`) was not named in the brief, but it was the third
  importer of the fixture. It now reads the `keyboard` world and fails on a miss.
- **`test/support/fakeReportConduit.ts` is deleted.** Nothing kept it.
- **`test_page_goldens.py`** gains:
  - `test_the_report_page_reads_no_hand_written_figures`, with its plant: one import put back, and the file put back;
  - a hand-edit plant for every one of the 26 goldens (case 7);
  - `test_a_bound_patched_smaller_is_drift` (case 5).
- **The field census's `another()`** (in the page test) can now change a list (one more row) or an object (another of the
  type). See the findings: without this it could not test the left-out fields at all once the bodies were real.
- **Scenario AM's sentence** says both parts and "no page test reads a hand-written figure". This is an edit inside AM.
- **`scan_rows/GR3b2.tsv`**: the new walk (every `.ts` under `apps/pages/test/`). It replaces GR3b1's row for the same
  file.

## Red, then green (all through `~/osprey-d246/d246_ns.sh`, `REPO=~/away-reports`, from `OspreyFlow_Core`)

| Run | Command | Result |
| --- | --- | --- |
| Red | `env ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 .venv/bin/python -m pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_page_goldens.py -k hand_written` | `test_the_report_page_reads_no_hand_written_figures` fails, naming the fixture and its 3 importers (commit `a612250a0`) |
| First move | `npm exec --workspace apps/pages -- vitest run test/govuk/alert-monitoring.test.ts` | 4 census cases red (see the findings); fixed in the census, not the page |
| Plant: one golden for both readers | `main.secret-editor.json`'s answers replaced by the official reader's, then the vitest run | **AM3 ×2 red**; restored, then green |
| Plant: a bound patched to 10 | `test_a_bound_patched_smaller_is_drift` | the drift check names `cap` |
| Plant: each golden edited | `test_each_golden_edited_by_hand_is_drift[*]` | 26 of 26 named |
| Green | vitest on the page test | 126/126 |
| Green | `npx playwright test --config apps/pages/test/govuk/playwright.config.ts keyboard/alert-monitoring` | 2/2 |
| Green | pytest on `test_page_goldens.py`, `test_govuk_alert_monitoring_scenario.py`, `test_functions_yaml.py` and `test_doc_citations_check.py`; then `ruff check .`, `npm run lint`, `npm run typecheck`, `no_react_check.mjs` | 108 passed; ruff, lint, typecheck and no-React all clean |
| Full pages suite | `npm test --workspace apps/pages` | 1,189 of 1,191 passed. The 2 failures are the traversal probes that fail on `origin/main` in this namespace (GR3b1's report; GG5a's finding 7) |

## Questions

Both of the brief's questions are (a); neither is of the owner's kind.
- **Q1:** the world stands in for the count, and `ALERT_BOUND` is never patched. A plant shows a patched bound is drift.
- **Q2:** no world needed the hand-written fixture. AM7's failing and planted answers are faults by design, not worlds:
  they are the golden Conduit's two labelled plants, and none carries a figure.

## Findings

1. **The hand-written fixture had hidden a gap in the field census.**
   - The fixture sent `[]` or `null` for four of the page's left-out fields (`alerts_by_week`, `open_by_age`,
     `outcomes`, `pole`). So the census case "X is left out by the page" only ever planted into an empty value, through
     `made()`.
   - On the route's real body those fields are full, and `another()` could not change a list or an object: 4 cases went
     red with "nothing of X could be changed".
   - `another()` now adds a row to a list and replaces an object. The cases assert what they did before: the page draws
     none of the four.
2. **The route agrees with what each moved case asserted.** No assertion of a moved case changed, except where a number
   is now read from the golden (AM4's two bounds). The fixture's rules matched the route for every world the page tests
   used. Its drift was in `as_of`'s form and in `pole` (GR3b1's report), not in a figure.

## What the Mac's verifier should look at first

1. `goldenConduit.ts`'s `failing` and `next`: whether they are narrow enough. They are labelled plants that answer no
   request a golden would not; `next` applies only to a request a golden answers.
2. The `team` world's claimed alerts (`assignee` and status `claimed`), and the `colleague` reader's "Mine" of 3.
3. `CustomersGraph`: it asks for the reader, and its count is the deployment's, not the case's.
4. The keyboard spec's change, which goes beyond the brief's named files. Without it the fixture could not be deleted.

## Catch-up, 29 November 2026

A catch-up and self-review session on the server's build account (the owner's word of 29 November 2026).

**Owner's questions:** none.

**Level with main at `ac0fb1d5e`.** I merged `away/GR3b1`, which now holds main and GR3b1's catch-up. The merge was
clean: no conflicts.

**Tests and checks.** All run through `~/osprey-d246/d246_ns.sh` at nice 19, with `REPO=~/away-cu-reports`.

| Run | Result |
| --- | --- |
| vitest `test/govuk/alert-monitoring.test.ts` | 126/126 |
| Playwright `keyboard/alert-monitoring` | 2/2 |
| `pytest` on `test_page_goldens.py`, `test_govuk_alert_monitoring_scenario.py`, `test_functions_yaml.py` and `test_doc_citations_check.py` (ports 9) | 108 passed |
| `python -m scripts.page_goldens --check` | `report-route: as the route answers now` |
| citation-check | every cited path exists |
| ui-words-check | 8 passed |
| design-check | 31 passed |
| route-coverage-check | no new drift |
| test-file-coverage-check | no new drift |

**Review against the brief.**
- **Acceptance.** All seven acceptance points have a case. The leak pair (case 3) was planted with one golden for both
  readers.
- **The fixture.** `fakeReportConduit.ts` is gone. Nothing that came in from main imports it: the
  hand-written-figures case is green on the merged tree.
- **Citations.** No spec or doc cites the deleted file: citation-check is green.
- **The scan row.** `scan_rows/GR3b2.tsv` covers the widened walk (every `.ts` under `apps/pages/test/`) and says it
  replaces GR3b1's row.
- **The scenario sentence.** AM's sentence is still inside AM (:823).
- **Beyond the brief.** The keyboard spec change goes beyond the brief's named files. It is needed: that spec was the
  fixture's third importer.

**Findings.** None needing a change.

**Still open.** Only the row's scan row, which lands with the row.

### The unit review (REP1), 30 November 2026

- **Level with `origin/main` at `d0027a2a4`**, in `catchup/reports-rv`, with all 16 parts of the unit (tips `away/GR6b`,
  `away/RM1e` and `away/GR6a1`) merged together for the first time.
- **Tests**, through `~/osprey-d246/d246_ns.sh` at nice 19: all of `tests/glass_trees` 2,230 passed, 24 skipped; the page service's vitest 1,729 of 1,734 (the 5 are not this unit's: CS61, GV3 and GV19 time out under load in files the unit does not touch and pass alone, 125/125 with the unit's own reports files; the two traversal probes, `foundation.test.ts` and `assetsTraversal.test.ts`, are red on main too); Playwright `keyboard/` and `scripts-off/` 187/187; `test_pages_setting.py` 555 passed; lint, typecheck and `scripts.page_goldens --check` exit 0; design, UI words, route coverage, citation and test-file coverage checks exit 0.
- **Fixed here:** nothing of this part's own; the unit's merge fixes are in `REP1_UNIT_REPORT.md`.
