# Slice GR6b · GR4 · Data feeds as a GOV.UK page: each pipeline feeding the case's data, its schedule and its last run, read-only

**Status: a draft, not ruled.** Written 28 November 2026 by an away drafting session (D295, D297), branch
`drafts/reports-alerts`, read from main at `fa7861f67`. No row in `slices.tsv`. The gap paper's GR6b (stream R-a).
**Build id GR4**: ADR-152 decision 10's "'Build a report' on the GOV.UK theme is Trends and Packs as pages, and one new
page, the board" (`spec/06_DECISIONS.md`, decision 10), which GR4 already carries; the slice id keeps the gap paper's
name. INDEX, "Build ids", says why.

- **Build id:** GR4. **Dial:** balanced. **Rounds limit:** 1 (S).
- **After:** GR3c (the Reports places' navigation), GR3b1 (goldens).

## What

GOV.UK page only, scripts off, by keyboard. `/reports/data-feeds?case=<id>`, a new FUNCTIONS row
`reports-data-feeds` ("Reports: data feeds, each pipeline feeding the case's data, read-only"), its route written by
this part (the part is the whole function). One read, `GET /v1/investigations/{id}/data-feeds`, as the person:

- React's sentence first (`apps/workspace/src/reports/DataFeedsTab.tsx:33-35`), then a table, caption "Data feeds",
  columns Pipeline, Runs, Next run, Last run, Finished (:43-47), one row per feed in the order sent; "Run by hand"
  for no schedule (:56), "Paused" (:57), "Not run yet" (:58), "Stopped: the ontology changed since it was published"
  under a flagged pipeline (:53); the empty case "No pipeline loads into this case's data yet." (:38).
- A run's counts and failure words only where the route sent them (`ScheduleRunView.withheld`,
  `packages/schemas/admin.py:472-494`: "a count of what a load wrote is a read (rule 3)"); a withheld run says only its
  outcome and when.
- The Reports places' navigation (GR3c's partial) above.

## What exists today (read at `fa7861f67`; re-read)

- The route: `services/api/app.py` path at :18765, `data_feeds_route`; `read_data_feeds` (`packages/schemas/rights.py:92`),
  Viewer level; `list[DataFeed]` (`packages/schemas/admin.py:521-532`; required `recipe_id`, `label`); audits
  `list_data_feeds`; no bound and no paging.
- **Found while reading, for the conductor (not this part's to change):** the route lists recipes feeding
  `principal.datasets` (`app.py:18780`, `studio_recipes.feeding(principal.datasets or [])`), not the case's own
  datasets, though its docstring says "the pipelines feeding the case's datasets". It shows nothing the reader may not
  read (the recipes are of their own datasets), so it is not a rule-3 leak, but the page would list every feed the
  reader holds under each case. Written to INDEX as a finding for the backlog; the page draws what the route sends.

## Questions (answered (a))

1. **The path.** (a) **`/reports/data-feeds`**: under `/reports`, which the front proxy already sends to the page
   service with everything under it (`harness/pages_service.py:106-112`), and a row of its own, since one id is one
   page in a tree (`apps/pages/server/pages.ts:133-135`).
2. **What is never drawn.** (a) **`recipe_id`, `run_id`, `run_as`, `load_id` and `file`'s path beyond its name** (rule
   7: no identifier a person does not read), named in the scenario's left-out sentence and the census.

## Acceptance test

`OspreyFlow_Core/apps/pages/test/govuk/data-feeds.test.ts` (new, red on main) and
`OspreyFlow_Build/tests/glass_trees/test_govuk_data_feeds_scenario.py` (new, red on main), over goldens from the real
route (`scripts/page_goldens.py`, a registered route `data_feeds`).

| # | Case | Expected | The planted fault |
| --- | --- | --- | --- |
| 1 | Three feeds: scheduled, by hand, paused | the table in the order sent, React's words in each cell | rows sorted by name |
| 2 | A flagged feed | the stopped sentence under its name | the flag dropped |
| 3 | No feed | React's empty sentence, no table | an empty table |
| 4 | **Access control (rule 4), the read:** two readers of different clearance over one feed whose last run's source only the SECRET reader may view | the OFFICIAL reader's row: outcome and time only, no count and no failure words; the SECRET reader's: the counts | the counts drawn from the SECRET reader's golden for both |
| 5 | **Access control:** a reader without `read_data_feeds` (403), no level (404), a missing case (404) | one 404 page, the same words, nothing of the Conduit's | the 403 said in words |
| 6 | A body missing `recipe_id` or `label`, or a run with an unknown `outcome` | "could not be read" (502) | a missing label drawn as an empty cell |
| 7 | The census | every field of `DataFeed` and `ScheduleRunView` drawn or named as left out | `run_as` printed |
| 8 | One render | one feeds read and one rights read (the navigation) | a read per feed |
| 9 | The row | `reports-data-feeds` with route `/reports/data-feeds`; the path in `routes.yaml` and the harness pin (`tests/harness/test_pages_setting.py`, the GOV.UK route list test) | the path left out of the harness pin |
| 10 | Keyboard and scripts off | the tab order through the page (`test/govuk/keyboard/data-feeds.spec.ts`); whole with scripts off (`scripts-off/data-feeds.spec.ts`) | — |

## Checks

GR3c's list, with `test_govuk_data_feeds_scenario.py` in place of the AM file. New test files for the conductor's
scan-map rows: `test_govuk_data_feeds_scenario.py` (it walks `apps/pages/server/`, `apps/pages/tree-govuk/`,
`apps/pages/FUNCTIONS.yaml` and `spec/08`).

## Where its scenario goes

**A new section, Scenario DF, directly after Scenario HP** (`spec/08_ACCEPTANCE_SCENARIOS.md:766`) and before Scenario
AP (:791). No other part in flight writes at that boundary (INDEX, "Scenario anchors").

## Out of scope

Running or pausing a feed (the Studio's, IS5e); the route's dataset reach (the finding above); `apps/workspace`.

## Proposed slices.tsv row

```tsv
GR6b	GR4	Data feeds as a GOV.UK page, read-only: /reports/data-feeds, a new FUNCTIONS row reports-data-feeds that closes with it; counts only where the route sends them (gap paper R-a; draft drafts_2026-11-28/reports_alerts)	GR3c,GR3b1	2	lane/slice-GR6b	full	OspreyFlow_Core/apps/pages/test/govuk/data-feeds.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_data_feeds_scenario.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/data-feeds.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GR6b uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_data_feeds_scenario.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GR6b uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_data_feeds_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_page_goldens.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/test_doc_citations_check.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GR6b uv run --frozen ruff check . && make -C ../OspreyFlow_Build design-check
```
