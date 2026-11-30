# Slice GR3b2 · GR3 · The alert monitoring page's remaining worlds on the report route's goldens, and the hand-written figure arithmetic removed

**Status: a draft, not ruled.** Written 28 November 2026 by an away drafting session (D295, D297), branch
`drafts/reports-alerts`, read from main at `fa7861f67`. No row in `slices.tsv`. The second half of the drafted GR3b
(`slices/GR3b.md`; the owner's (B) of 25 November and his rulings on GR3b's questions). "**None is left
half-hand-written**" (`slices/GR3b.md`, What, item 4): this part finishes the report route.

- **Build id:** GR3. **Dial:** balanced. **Rounds limit:** 2.
- **After:** GR3b1.

## What

Every case of `OspreyFlow_Core/apps/pages/test/govuk/alert-monitoring.test.ts` reads the report route's goldens. Each
world it builds inline today becomes a registered world of `report_route` in `scripts/page_goldens.py` (GR3b1).
`OspreyFlow_Core/apps/pages/test/support/fakeReportConduit.ts` is deleted, or kept only for what no golden can be (say
which, and why, in the report: none is expected). No page change.

## What exists today (read at `fa7861f67`; re-read)

- The inline worlds: `alert-monitoring.test.ts` :389 (the leak test's worlds in miniature), :508-509 (old alerts),
  :556, :587 (a closure with its band), :599-600 (closures decided in another week). Each rests on a rule the
  fixture's header copies by hand from `services/api/reports.py` (`fakeReportConduit.ts:13-28`).
- The bound: the fixture's `bound` is small "so a test can pass it" (`fakeReportConduit.ts`, the `bound` field). The
  route's is `ALERT_BOUND = 10_000` (`services/api/reports.py:63`): the world that passes it must stand in for the
  count beneath the route (the seam GR3b1 chose), not shrink the route's constant.
- The customers' bound (`CUSTOMER_BOUND`, `reports.py:64`, raised :315-317), which the fixture models as "the same for
  every period".

## Questions (answered (a))

1. **The bound.** (a) **The world stands in for the visible count at the seam**, so the route raises its own 409 with
   its own `would_be`; the constant is never patched. (b) Patch `ALERT_BOUND`: not proposed, it tests a route that is
   not the real one.
2. **A world that only the hand-written fixture could make** (none is expected). (a) **Stop and report it** with the
   case and the reason: it is a case the real route cannot produce, so either the case is wrong or the route has a
   path the page has not met.

## Round 1's steps

1. Register each inline world (named after the case it serves) with both readers where the case is per reader.
2. Move each remaining case onto `goldenConduit.ts`; delete `fakeReportConduit.ts` and its imports.
3. Run `python -m scripts.page_goldens --write report_route`, commit the goldens, and show the drift test green.

## Acceptance test

`OspreyFlow_Core/apps/pages/test/govuk/alert-monitoring.test.ts` and `OspreyFlow_Build/tests/glass_trees/test_page_goldens.py`.
Red on main: a new case in the Python file, `test_the_report_page_reads_no_hand_written_figures`, fails while
`fakeReportConduit.ts` exists or any page test imports it.

| # | Case | Expected | The planted fault |
| --- | --- | --- | --- |
| 1 | Each of the 30 cases | green on goldens, asserting what it asserted before | a case left on the old fixture |
| 2 | `test_the_report_page_reads_no_hand_written_figures` | no import of `fakeReportConduit` under `apps/pages/test/` | one import kept |
| 3 | **Access control (rule 4), the read:** AM3's pair over the moved leak world | the OFFICIAL reader's page shows none of the SECRET reader's figures, from goldens the route wrote for each | one golden used for both readers |
| 4 | A reader without `read_reports`, a reader with no level | the page's one 404 (AM6), from refusal goldens | a refusal served by hand |
| 5 | Past the bound | the route's own 409 and `would_be`, the page's AM4 words | `ALERT_BOUND` patched |
| 6 | The period bounds what was raised, not what was closed (AM5) | the route's own figures for the closure world | the closure counted in the week raised |
| 7 | Drift | the drift test red when any of the new goldens is edited by hand | — |

## Checks

GR3b1's list.

## Where its scenario goes

No new section. AM's status sentence from GR3b1 drops "the first worlds" if GR3b1 wrote it so. An edit inside AM.

## Out of scope

Any new behaviour on the page; other routes' goldens; any change under `services/` or `packages/`; `apps/workspace`.

## Proposed slices.tsv row

```tsv
GR3b2	GR3	The alert monitoring page's remaining worlds on the report route's goldens; fakeReportConduit.ts removed, so no page test reads a hand-written figure (the owner's (B), 25 November; draft drafts_2026-11-28/reports_alerts)	GR3b1	2	lane/slice-GR3b2	full	OspreyFlow_Core/apps/pages/test/govuk/alert-monitoring.test.ts,OspreyFlow_Build/tests/glass_trees/test_page_goldens.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/alert-monitoring.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GR3b2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_page_goldens.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GR3b2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_page_goldens.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_alert_monitoring_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/test_doc_citations_check.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GR3b2 uv run --frozen ruff check .
```
