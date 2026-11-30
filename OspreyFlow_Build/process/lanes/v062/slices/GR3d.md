# Slice GR3d · GR3 · The Figures' rule filter, the note when opened from an alert, and the newest open alerts on `/reports`; the `reports-figures` row closes

**Status: a draft, not ruled.** Written 28 November 2026 by an away drafting session (D295, D297), branch
`drafts/reports-alerts`, read from main at `fa7861f67`. No row in `slices.tsv`. The gap paper's GR3d (stream R-a),
with the *Alerts* panel's newest alerts added (spec/08 AM's own paragraph "What the page does that the owner may want
to rule on" names both the panel's newest alerts and the rule filter as left out by GR3a).

- **Build id:** GR3. **Dial:** balanced. **Rounds limit:** 2.
- **After:** GR3c; RM1c (the alert's own page, which the newest alerts and the way back link to).

## What

GOV.UK page only, scripts off, by keyboard. On `/reports?case=…`:

1. **The rule filter**: a GET form, a select "Rule" with "Every rule" and each rule group the route sent
   (`raised_by_rule`, `open_by_source`, `team`, as React's `groupsOf`, `AlertMonitoringBoard.tsx:38-46`) and a submit;
   `rule=<label>:<typology>` in the address. The drawn rows of raised by rule, raised each week and the team view are
   those of the group; the sections that cannot be filtered say " (every rule)" after their heading, as React does
   (`AlertMonitoringBoard.tsx:90`, :151, :157). An unknown group is "Every rule". The route is asked exactly as
   before: **the filter chooses among the rows the reader was sent, and decides nothing about access** (rule 3).
2. **Opened from an alert**: with `from=<alert id>` in the address (as RM1c's *See the trend* will send it, with the
   alert's rule and period), a GOV.UK inset "Opened from an alert" and a link "← Back to the alert" to
   `/alerts?alert=<id>`, the id encoded as one piece and checked as a plain name (`server/plainName.ts`). React says
   "← Back to your alerts" (`AlertMonitoringBoard.tsx:99`); the GOV.UK page returns to the alert itself, as ADR-146
   decision 6 asks of every way back (`spec/06_DECISIONS.md`, ADR-146 decision 6, "*← Back to the alert*").
3. **The newest open alerts**: from `GET /v1/investigations/{id}/alert-queue` (the queue's own rows, as React's
   `fetchNewestAlerts`, `packages/glass-shared/src/reports/api.ts:52-63`), the five newest open, claimed or closing
   alerts of the chosen group (`NEWEST_FEW = 5`, `apps/workspace/src/reports/AlertsPanel.tsx:24`), each "{rule}:
   {summary}" and its age, each a link to the alert's page, and **after them, always, a link "See every alert in the
   queue" to `/alert-queue?case=…`** so the five are never the whole list said silently (rule 2). A 403 from the
   queue (the rows are not offered to this reader: `require_queue_rows`, `app.py:15195-15202`) draws no list and no
   words (React's `null`, `api.ts:56`); a failed read says "The newest alerts could not be read just now." (React,
   `AlertsPanel.tsx:122`) and the figures stand.
4. **Writes the row's route**: `reports-figures`' `route: "/reports"` in `apps/pages/FUNCTIONS.yaml`, and its name
   narrowed to the Figures (the other places have rows of their own: GR4d1, GR5a1, GR6a1, GR6b). Under INDEX O1 (b)
   the route is already there and this step is the name alone.

## What exists today (read at `fa7861f67`; re-read)

- The report route takes `weeks` alone (`services/api/app.py`, path at :15095; `weeks` at :15111): there is no
  rule parameter, so the filter is the page's, over rows sent.
- `QueuedAlert` (`packages/schemas/domain.py:1644`): `alert` (with `id`, `status`, `created_at`, `typology`,
  `rule_id`), `summary`, `kind`. The queue page's row reader (`server/views/alertQueueWords.ts`, `rowOf`, :130-155)
  reads the same shape; reuse its checks, never a second reader that is laxer.
- An alert id in an address: the page service already puts case ids in links (`alertQueueWords.ts:188-189`).

## Questions (answered (a))

1. **The five.** (a) **Five, then the link to the whole queue**, as above. (b) Every open alert: not proposed, the
   queue page is that list.
2. **Who gets the links to an alert.** React gives the row a button only to a reader the place is offered to
   (`AlertsPanel.tsx:110-114`). (a) **The link for every reader the rows are sent to**; the alert page answers a reader
   it is not offered to as its own 404 (RM1c), the same as a missing alert, so nothing is learnt. (b) A second read
   to decide: not proposed.

## Acceptance test

`OspreyFlow_Core/apps/pages/test/govuk/reports-figures-filter.test.ts` (new, red on main) and the AM scenario file.

| # | Case | Expected | The planted fault |
| --- | --- | --- | --- |
| 1 | `rule=typology:structuring` | the raised, weekly and team rows of that group alone; " (every rule)" on closed by outcome and time to close | the closed rows filtered too (they carry no group in React's board) |
| 2 | An unknown group | "Every rule", every row | a 404 |
| 3 | The filter and the route | the route asked with `weeks` alone, exactly once | `rule` sent to the Conduit |
| 4 | **Access control (rule 4), the report read under a filter:** two readers of different clearance, one group that only the SECRET reader's figures hold | the OFFICIAL reader's select does not offer it; asked by hand, the page shows "Every rule" | the select built from a list of every rule in the deployment |
| 5 | `from=a-14` | the inset and a link to `/alerts?alert=a-14` | the id echoed unencoded |
| 6 | `from=../x` | no inset, no link (not a plain name) | the value put in the link |
| 7 | Seven open alerts | the five newest, newest first, each a link to its page, then "See every alert in the queue" | the five with no link to the rest |
| 8 | **Access control, the queue read:** a reader the rows are not offered to (403) | no list, no words, the figures whole | the 403 said as "could not be read" (it tells the reader something is there) |
| 9 | **Access control, the queue read:** an alert the reader may not see (the route leaves it out) | not named, not counted | — the golden comes from the real route's world |
| 10 | The queue read fails (5xx) | React's sentence; the figures whole | the page's 502 for the whole page |
| 11 | The row | `reports-figures`' route `/reports`; `tree_parity.py` counts the row | the route written but the name left as the five places' |
| 12 | Keyboard | the filter's select and button, the way back and each alert link (`keyboard/alert-monitoring.spec.ts`, a case per action) | the submit out of the tab order |
| 13 | Scripts off | the filter works by its GET form | — |

## Checks

GR3c's list.

## Where its scenario goes

**Scenario AM's rows after GR3c's** (AM12 onward, after AM11 at `spec/08_ACCEPTANCE_SCENARIOS.md:841`), inside AM. The
AM paragraph that names the rule filter and the newest alerts as left out is changed in place to say they are drawn.

## Out of scope

*See the trend* on the alert page (RM1c's); any Conduit change; the dashboards row (INDEX O3); `apps/workspace`.

## Proposed slices.tsv row

```tsv
GR3d	GR3	The Figures' rule filter as a GET form over the rows the reader was sent, the inset when opened from an alert with the way back to it, and the five newest open alerts with a link to the whole queue; reports-figures closes (gap paper R-a; draft drafts_2026-11-28/reports_alerts)	GR3c,RM1c	2	lane/slice-GR3d	full	OspreyFlow_Core/apps/pages/test/govuk/reports-figures-filter.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_alert_monitoring_scenario.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/reports-figures-filter.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GR3d uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_alert_monitoring_scenario.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GR3d uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_alert_monitoring_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_alert_queue_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_page_goldens.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/test_doc_citations_check.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GR3d uv run --frozen ruff check . && make -C ../OspreyFlow_Build design-check
```
