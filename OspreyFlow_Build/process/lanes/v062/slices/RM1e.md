# Slice RM1e · RM1 · Suppress until…: the team's lead quiets one of the team's alerts until a day at most 90 days ahead, with a reason

**Status: a draft, not ruled.** Written 28 November 2026 by an away drafting session (D295, D297), branch
`drafts/reports-alerts`, read from main at `fa7861f67`. No row in `slices.tsv`. The gap paper's RM1e (stream L-a).

- **Build id:** RM1. **Dial:** balanced. **Rounds limit:** 1 (S).
- **After:** RM1d2.

## What

GOV.UK page only, scripts off, by keyboard. On `/alerts?alert=<id>`, drawn only when the explanation says `lead`
(`AlertExplanation.lead`, `packages/schemas/domain.py:1746`) and the alert is not closed: **"Suppress until…"**
(`apps/workspace/src/alerts/AlertQueue.tsx:691`), a GOV.UK date input (day, month, year) labelled "Suppress until (at
most 90 days ahead)" (:676) and "Why, in words: the reason for suppressing it" (:680; 1 to 2,000 characters:
`AlertSuppressInput`, :1812-1818). `POST …/alert-queue/{id}/suppress` (`services/api/app.py`, path at :15723;
`triage_alerts`, the place, Editor; audits `alert_suppressed`) with exactly `{"until": "YYYY-MM-DD", "reason"}`, then
`303` with "Suppressed until {day}. It stays open." (the route does not change its status). The alert's page and the
queue already say "suppressed" (`AlertExplanation.suppressed`; the queue's row, `alertQueueWords.ts`).

Refusals, matched words (`services/api/alert_queue.py:772-786`, 422 `suppress_refused`): "Only the team's lead, or its
cover, suppresses one of its alerts.", "A suppression ends today or later.", "A suppression ends at most 90 days
ahead."; a closed alert, 409, as RM1d1's moved-on sentence.

## Questions (answered (a))

1. **The date checked where.** (a) **The page checks the date is a real date** (GOV.UK's date pattern: each part a
   number, the date exists) **and leaves "today or later" and "at most 90 days" to the route**, whose clock decides;
   the route's sentence is shown. (b) The page checks the window too: not proposed, two clocks.
2. **Unsuppress.** (a) **Not built**: no route and no React control (the gap scout's finding).

## Acceptance test

`OspreyFlow_Core/apps/pages/test/govuk/alert-suppress.test.ts` (new, red on main) and `test_govuk_alert_scenario.py`
(AL's rows), over goldens of the suppress route.

| # | Case | Expected | The planted fault |
| --- | --- | --- | --- |
| 1 | The lead suppresses | one `POST …/suppress` with exactly `{"until", "reason"}`, the date as ISO; `303`; the banner | the date sent as three fields |
| 2 | A member who is not the lead | no form | the form drawn by the case's level |
| 3 | 31 February, or letters | the error summary, no call | the call made |
| 4 | Yesterday; 91 days ahead (the route's 422) | the route's matched sentence; nothing written | the 422 as the 404 page |
| 5 | **Access control (rule 4), the read before the form:** the lead of another team | no form (`lead` false from the route) | `lead` worked out by the page |
| 6 | **Access control, the write:** posted by hand by a non-lead | the route's sentence; nothing written | — |
| 7 | A closed alert | no form; posted by hand, the moved-on sentence | — |
| 8 | No `_csrf` | refused (I17) | — |
| 9 | Keyboard, scripts off | the date input and the button (`keyboard/alert.spec.ts`: rule 13); by its form | — |

## Checks

RM1c's list.

## Where its scenario goes

**Scenario AL's rows, after RM1d2's**, inside AL.

## Out of scope

Unsuppress (no route); the inventory's list of suppressions (RM2a1); `apps/workspace`.

## Proposed slices.tsv row

```tsv
RM1e	RM1	Suppress until… on an alert's GOV.UK page: the team's lead, a GOV.UK date input and a reason, the window judged by the route and its refusals in matched words (gap paper L-a; draft drafts_2026-11-28/reports_alerts)	RM1d2	2	lane/slice-RM1e	full	OspreyFlow_Core/apps/pages/test/govuk/alert-suppress.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_alert_scenario.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/alert-suppress.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/RM1e uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_alert_scenario.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/RM1e uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_alert_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_alert_queue_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_page_goldens.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/test_doc_citations_check.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/RM1e uv run --frozen ruff check . && make -C ../OspreyFlow_Build design-check
```
