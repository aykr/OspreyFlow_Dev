# GR6b — away build report (28 November 2026)

Branch `away/GR6b`, cut from `away/GR3d`. Not pushed and not merged. The brief, with its proposed row, is at
`process/lanes/v062/slices/GR6b.md`.

GR6b's brief needs only GR3c and GR3b1. It sits on GR3d here only because the stream was built one branch on another.
**Its merge does not need RM1c**, but this branch carries GR3d's commits, so it merges after GR3d. For GR6b on its own,
the conductor cuts it from GR3c, and the routed-rows pins listed below then read `/help` and `/reports/data-feeds` under
O1 (a).

## What was built (GOV.UK page only, scripts off, by keyboard)

- **`/reports/data-feeds?case=<id>`**, the page module `server/dataFeeds.ts` (id `reports-data-feeds`, GET, GOV.UK
  only), with its words and strict reader in `server/views/dataFeedsWords.ts` and the template `tree-govuk/data-feeds.njk`.
  The page shows:
  - the Reports places (GR3c's partial), with Data feeds as the current place;
  - React's sentence;
  - a captioned table "Data feeds" with columns Pipeline, Runs, Next run, Last run and Finished, one row per feed in the
    route's order and in React's words ("Run by hand", "Paused", "Not run yet", the run in words with "counts withheld —
    …" where the route withheld them, and the stopped sentence under a flagged feed);
  - the empty sentence instead of a table when there is no feed.
- **Reads:** the feeds once, then the person's rights once (for the places). The case must be a plain name.
- **Refusals:** 403 and 404 give the one 404 page. A body that is not the route's list gives 502.
- **No identifier is drawn:** not `recipe_id`, `run_id`, `run_as`, `load_id` or `file`. `trigger`, `slot`, `started_at`,
  `edges_created` and `metering` are left out as React's tab leaves them; DF7 names every one.
- **Shared files:** one line in `server/pageList.ts`, one in `tree-govuk/routes.yaml`, and a new row
  `reports-data-feeds` in `FUNCTIONS.yaml` (slice GR4, DF1 to DF8, route `/reports/data-feeds`).
- **Goldens:** a new registered route `data-feeds` (`page_goldens/data_feeds_route.py`). It runs the real route, the
  real `_schedule_run_view` and `may_see_counts` **over the real handling scheme**, `describe` and `next_slot` from the
  fixed clock.
  - The recipe store and run ledger are stood in for with the route's own test's shapes.
  - There are five feeds: daily, by hand (never run), paused (last run failed), flagged, and one whose last run's source
    is SECRET.
  - The two editors gain the dataset `ds-case`, which the route reads from `principal.datasets`; that changed none of the
    other goldens.
  - The official viewer reads no dataset, which gives the empty case.
- **Tests:**
  - `test/govuk/data-feeds.test.ts`: 36 cases, DF1 to DF8. DF7 is a field census over the generated `DataFeed` and
    `ScheduleRunView`.
  - `keyboard/data-feeds.spec.ts`: DK1, the tab order; DK2, Enter on the Figures place. **This is the Reports places'
    keyboard step that GR3c left to the first place page.**
  - `scripts-off/data-feeds.spec.ts` (DO1, DO2), with their shared server `test/govuk/dataFeedsServer.ts`.
  - `tests/glass_trees/test_govuk_data_feeds_scenario.py`: 6 checks and 13 plants.
- **Scenario DF** sits directly after Scenario HP and before AP. It carries a paragraph for the owner (the finding below).
- **`scan_rows/GR6b.tsv`**: the new scenario file walks no folder.

## What adding a row and a routed page changed elsewhere

Each of these files pins the count of rows or which rows carry a route. Each was updated with a comment naming GR6b:
- `test_functions_yaml.py`: 51 rows, and the docstring names the new row, as GR4a's did;
- `test_tree_parity.py`: two count pins, and the routed rows;
- `test_govuk_help_scenario.py`;
- `test_govuk_alert_queue_scenario.py`, including its plant's expected words;
- `test_govuk_admin_people_scenario.py`, `test_govuk_boards_scenario.py`, `test_govuk_cases_scenario.py`,
  `test_govuk_document_scenario.py` and `test_govuk_pack_trends_scenario.py`;
- `apps/pages/test/server/foundation.test.ts`.

These pins break the INDEX's own rule that a test never checks the whole route list or a count of pages. **That is a
line fix for the conductor** (`test_route_pins.py` already exists for this kind of check): every later part that adds a
row will edit ten files.

The Figures page now draws the Data feeds place for holders of `read_data_feeds`. GR3c's AM17 cases, GR3a's AM4 link
filter and AM8 stops, and AK1's tab order were updated to match. A placeholder for Data feeds would now collide with the
real page.

## Red, then green (all through `~/osprey-d246/d246_ns.sh`, `REPO=~/away-reports`, from `OspreyFlow_Core`)

| Run | Command | Result |
| --- | --- | --- |
| Red | `npm exec --workspace apps/pages -- vitest run test/govuk/data-feeds.test.ts` | **32 of 36 failed** (commit `9d992f569`). The 4 that passed check the test's own expectations |
| Defects found on the way | | Nunjucks reads `words.none` as its keyword `none` (renamed `noFeeds`); the census's own comparison was broken (`sameFor(html, "")` defeated the nonce stripping), fixed to compare main landmarks |
| Plant: an id printed | `recipe_id` put beside each label, then the vitest run | DF7 `recipe_id` red, plus DF1, DF2 and DF4; restored |
| Green | the page test | 36 of 36 |
| Keyboard and scripts off | `npx playwright test --config apps/pages/test/govuk/playwright.config.ts keyboard/ scripts-off/` | 53 passed |
| All glass trees | `pytest … ../OspreyFlow_Build/tests/glass_trees/` | **1,790 passed**, 24 skipped |
| Full pages suite | `npm test --workspace apps/pages` | 1,282 of 1,284 passed. The 2 failures are the known traversal probes |
| Checks | lint, typecheck, `no_react_check.mjs`, `ruff check .`, `design-check`; `test_ui_words_check.py`, `test_copy_says_no_client.py`, `test_doc_citations_check.py`, `tests/harness/test_pages_setting.py` | clean; 548 passed |

## The brief's questions

Both are (a); neither is the owner's.
- **Q1:** the page lives at `/reports/data-feeds`, with a row of its own.
- **Q2:** identifiers are never drawn. They are named in DF7 and held by the census and the scenario test.

`tests/harness/test_pages_setting.py` reads the real route list rather than pinning paths, so it needed no edit.

## A finding for the backlog (the brief's, confirmed)

`data_feeds_route` lists the recipes feeding `principal.datasets`, not the case's datasets, which goes against its
docstring. Nothing leaks, since they are the reader's own datasets, but every case shows every feed the reader holds. The
goldens show it: the editors' feeds are the same for any case they hold. The page draws what the route sends.

## Departures from React

The page leaves out a run's `metering` ("took 1.2 s, …"), which React's `runInWords` adds when it is sent. What a run cost
is the Admin area's Operations; DF7 names it as left out. If the owner wants parity there, it is a one-function addition.

## What the Mac's verifier should look at first

1. `readFeeds`: every field the route sends is checked, and a withheld run is said from the route's own `withheld`.
2. The goldens over the real handling scheme: the SECRET source's run withheld for OFFICIAL, its counts for SECRET (DF4).
3. The ten files of count and route pins, and the line fix they call for.
