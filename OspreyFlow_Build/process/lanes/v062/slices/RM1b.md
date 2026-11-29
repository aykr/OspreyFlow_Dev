# Slice RM1b · RM1 · The alert queue page's fixture answers from the real queue route: goldens, and the hand-written queue fixture removed

**Status: a draft, not ruled.** Written 28 November 2026 by an away drafting session (D295, D297), branch
`drafts/reports-alerts`, read from main at `fa7861f67`. No row in `slices.tsv`. **Ruled, not cut**: the owner's ruling
on GR3b's question (a), 25 November 2026, "the report route first (GR3b), then AD3b and RM1b as each page's next part"
(`RULINGS.md`, "GR3b's three questions"). The gap paper's RM1b (stream L-a, first).

- **Build id:** RM1 ("RM1 is alerts, rules and watches": the owner, 24 November 2026). **Dial:** balanced.
  **Rounds limit:** 2.
- **After:** GR3b1 (the machinery). It does not wait for GR3b2.

## What

Every case of `OspreyFlow_Core/apps/pages/test/govuk/alert-queue.test.ts` (17) reads goldens that the real queue route
wrote in-process (`scripts/page_goldens.py`, a registered route `alert_queue`, and `investigations` for the case list
the page also reads). `test/govuk/alertQueueConduit.ts`'s hand-written answers go; its `reach: false` and `fault`
switches, which model a Conduit that misbehaves, stay as switches of `goldenConduit.ts` (a fault is not a route's
answer, so no golden can be it). No page change.

## What exists today (read at `fa7861f67`; re-read)

- The route: `services/api/app.py`, path at :15236, `read_alert_queue`; `read_alert_queue` right, then
  `require_queue_rows` (:15195-15202, 403 `queue_rows_not_offered`), then the case (Viewer), then the query's checks
  (`status`, `kind`, `severity`, `show`, `older_than_days`). The fixture's header (`alertQueueConduit.ts:1-24`) lists
  each in the order it runs, by hand.
- The rows are read as the reader by `alert_queue.monitoring_queue` (the fixture's header, item 6): an alert any of
  whose evidence the reader is not cleared for is left out and not counted. The seam stands in for that graph read with
  a function of the reader it is handed, as GR3b1's report worlds do.
- `GET /v1/investigations` (the case list) is read beside the queue (`server/alertQueue.ts:97`, :105).

## Questions (answered (a))

1. **The page's misbehaving-Conduit cases** (`reach: false`, `fault`). (a) **Kept as switches of the golden server**,
   named in the test as "a Conduit that is not the route", and never a golden: they test the page against a faulty
   dependency, which no real route produces.
2. **The query's 422s.** (a) **Goldens too**, one per checked parameter, made by the route, since RM1f's filters will
   send them.

## Acceptance test

`OspreyFlow_Core/apps/pages/test/govuk/alert-queue.test.ts` and `OspreyFlow_Build/tests/glass_trees/test_page_goldens.py`;
red on main: a new case in `test_govuk_alert_queue_scenario.py`, `test_the_queue_page_reads_no_hand_written_rows`, fails
while `alertQueueConduit.ts` answers a row of its own.

| # | Case | Expected | The planted fault |
| --- | --- | --- | --- |
| 1 | Each of the 17 cases | green on goldens, asserting what it asserted | a case left on the old answers |
| 2 | `test_the_queue_page_reads_no_hand_written_rows` | no row literal under `apps/pages/test/govuk/` but the goldens | one kept |
| 3 | **Access control (rule 4), the queue read:** AQ7's two readers, one alert whose evidence only the SECRET reader may see | the OFFICIAL reader's golden holds no such row and no count of it; the page draws none | one golden for both |
| 4 | **Access control:** no `read_alert_queue` (403), the rows not offered (403 `queue_rows_not_offered`), no level (404), below Viewer (403), a missing case | each a golden from the route, each the page's one 404 (AQ5) | a refusal hand-written |
| 5 | The query's 422s | a golden per parameter | — |
| 6 | Drift | the drift test red when a queue golden is edited by hand | — |
| 7 | The faulty-Conduit switches | still drive AQ4's and AQ7's "the page keeps no filter of its own" cases | the switch made a golden |

## Checks

GR3b1's list, with `test_govuk_alert_queue_scenario.py`.

## Where its scenario goes

No new section. AQ's status paragraph (`spec/08_ACCEPTANCE_SCENARIOS.md:1018`) gains GR3b1's sentence for the queue
route. An edit inside AQ.

## Out of scope

Any page change (RM1c onward); the admin route's goldens (AD3b); `apps/workspace`.

## Proposed slices.tsv row

```tsv
RM1b	RM1	The alert queue page's fixture answers from the real queue route: goldens for the queue and the case list, refusals and 422s included; alertQueueConduit.ts's hand-written rows removed, its fault switches kept (the owner's GR3b ruling (a), 25 November; draft drafts_2026-11-28/reports_alerts)	GR3b1	2	lane/slice-RM1b	full	OspreyFlow_Core/apps/pages/test/govuk/alert-queue.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_alert_queue_scenario.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/alert-queue.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/RM1b uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_alert_queue_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_page_goldens.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/RM1b uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_alert_queue_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_page_goldens.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/test_doc_citations_check.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/RM1b uv run --frozen ruff check .
```
