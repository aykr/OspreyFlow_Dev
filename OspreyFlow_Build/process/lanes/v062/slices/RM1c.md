# Slice RM1c · RM1 · An alert's own page, read-only: what raised it, what fired it, who has it; its address; and the queue's rows linked to it

**Status: a draft, not ruled. Its merge waits for the owner's answer to INDEX O5** (the address `/alerts/<id>` moves to
the page service while the page is still read-only). Written 28 November 2026 by an away drafting session (D295, D297),
branch `drafts/reports-alerts`, read from main at `fa7861f67`. No row in `slices.tsv`. The gap paper's RM1c (stream L-a).

- **Build id:** RM1. **Dial:** balanced. **Rounds limit:** 2.
- **After:** RM1b.

## What

GOV.UK page only, scripts off, by keyboard.

1. **The page**: `/alerts?alert=<id>`, a new FUNCTIONS row `alert-detail` ("Alerts: one alert's page, worked,
   suppressed and opened as evidence"), route empty until RM1g. One read as the person, `GET /v1/alerts/{alert_id}`
   (`OspreyFlow_Core/services/api/app.py`, path at :9139, `open_alert_at_address`; `read_alert_queue` and
   `require_rules_place`): `AlertAtAddress` (`packages/schemas/domain.py:1749-1756`), the case it is worked in and its
   explanation (`AlertExplanation`, :1716-1746). It draws, in React's words where React has them
   (`apps/workspace/src/alerts/AlertQueue.tsx`):
   - the heading, what raised it (the queue page's own kind words, `server/views/alertQueueWords.ts`, `kindWords`),
     then "{title} · {severity} severity · {audience}" (:367-370);
   - its state in a sentence (`statusSentence`, :135-150), **naming people only by the names the route sends**
     (`assignee_name`, `close_proposed_by_name`), "a member" otherwise: React falls back to the id (:145, :148), the
     GOV.UK page never does (rule 7), and the scenario says so;
   - when it was raised, whether it is suppressed, and its team (`team_name`);
   - **"What fired it"** (:592-597): its entities by type and name, the links it cites by type and both ends' names, each
     transaction (when, how much, between whom), the hotlist entry to its owner (React's sentence, "Your hotlist entry
     …", from `hotlist`), and `fired_on` as React's `WhatFiredIt` draws it. **No id of a node, link, event, rule, run
     or alert is printed** (rule 7), only the alert's own in its address.
   - links: "← Back to the queue" (`/alert-queue?case=<its case>`), and *See the trend* to
     `/reports?case=…&rule=…&weeks=…&from=<id>` (ADR-146 decision 6; GR3d gives it its inset). *Open the rule* and
     *Open the watch* are drawn only once their pages are in the page list (RM2a2, RM3a), so no later part edits this
     one to add them.
2. **The address `/alerts/<id>`** (ADR-146 decision 6: "Each alert has a route, `/alerts/<id>`, that Home, the canvas, a
   board, an email and the queue all open"; `spec/02_GLASS_FRONTEND.md:638-646`): once `/alerts` is in
   `tree-govuk/routes.yaml`, the front proxy sends `/alerts` and everything under it to the page service
   (`harness/pages_service.py:106-112`), so **the page service answers `/alerts/<id>` with a `303` to
   `/alerts?alert=<id>`**, the id checked as a plain name first (`server/plainName.ts`), a route of the service's own in
   `server/app.ts` beside `/` (a page's path must be plain: `server/pages.ts:116-118`). Anything else under `/alerts/`
   is the service's 404.
3. **The queue's rows link here**: each row's alert words on `/alert-queue` become a link to its page
   (`alertQueueWords.ts`, `QueueRow` gains `href` from `QueuedAlert.alert.id`). AQ's rows change accordingly.
4. **The refusal**: `404 alert_not_found`, alike for a missing alert and one the reader may not see (`app.py:3731-3732`;
   the address's docstring, about :9156-9166), the place refused (403 `place_required`), the right refused (403): one
   page, 404, spec/02's sentence "There is no alert at this address that you can see." with "← Back to the queue" to
   `/alert-queue`.

## Questions

1. **The address's redirect** (answered (a)). (a) **A `303` from the service's own `/alerts/<id>` route** (no new page
   convention, and ADR-146 decision 6 keeps its address). (b) A page convention for "a path and one id": not proposed,
   it changes every page's check for one page. The plain-path rule is code (`pages.ts`), not a decision record, so this
   is not the owner's.
2. **O5, the owner's: when the address moves.** See INDEX O5.

## Acceptance test

`OspreyFlow_Core/apps/pages/test/govuk/alert.test.ts` (new, red on main) and
`OspreyFlow_Build/tests/glass_trees/test_govuk_alert_scenario.py` (new, red on main), over goldens of `GET /v1/alerts/{id}`
(a registered route `alert_at_address`) and the queue.

| # | Case | Expected | The planted fault |
| --- | --- | --- | --- |
| 1 | A claimed typology alert | the heading, the line, "Claimed by {name}", what fired it | the assignee's id when no name is sent |
| 2 | A closing alert | React's closing sentence with the proposer's name | — |
| 3 | A hotlist alert read by the hotlist's owner, and by another reader | "Your hotlist entry …" for the owner alone (the route sends `hotlist` to its owner alone) | the entry drawn from another reader's golden |
| 4 | Entities, links, transactions | by name, type and amount; no id anywhere in the page or its attributes but the alert's own in links | a node id in a `data-` attribute |
| 5 | `/alerts/a-14` | `303` to `/alerts?alert=a-14` | a 404 |
| 6 | `/alerts/../x`, `/alerts/a%2F1`, `/alerts/a/b` | the service's 404, the Conduit never asked | the redirect built from the raw path |
| 7 | **Access control (rule 4), the read:** an alert whose evidence the reader may not see, and one that does not exist | the same 404 page, the same words and status (rule 3), from the route's own goldens | the two said differently |
| 8 | **Access control:** a reader the place is not offered to (403 `place_required`), a reader without `read_alert_queue` (403) | the same 404 page | the 403 said in words |
| 9 | **Access control, the queue:** each row a link to its alert, and none for an alert the queue left out | — | a link built from a count |
| 10 | See the trend | `/reports?case=…&rule=…&weeks=…&from=<id>` | — |
| 11 | Open the rule and Open the watch before their pages exist | not drawn | a link to a 404 |
| 12 | A body missing a required field of `AlertAtAddress`, `AlertExplanation` or `Alert` | "could not be read" (502) | each removed in turn |
| 13 | The census | every field of the three types drawn or named as left out | `referent_node_ids` printed |
| 14 | Read-only | GET alone; no form but the layout's | — |
| 15 | Keyboard, scripts off | every link by keyboard (`keyboard/alert.spec.ts`); the queue's new links in `keyboard/alert-queue.spec.ts` (rule 13); whole with scripts off | — |

## Checks

GR3c's list, with `test_govuk_alert_scenario.py` and `test_govuk_alert_queue_scenario.py`. Scan-map row for the new
scenario file. The harness pin (`tests/harness/test_pages_setting.py`) gains `/alerts`.

## Where its scenario goes

**A new section, Scenario AL, directly after Scenario B** (`spec/08_ACCEPTANCE_SCENARIOS.md:536`; its last row is B20's
neighbourhood, and the section ends before "Cross-cutting assertions" at :642). AQ's rows that change (the links) are
edited in place, inside AQ. RM1d1 onward add AL's rows.

## Out of scope

Claiming, assigning, closing (RM1d1, RM1d2); suppressing (RM1e); *Open the evidence* (RM1g); Home's *Needs your
attention* (`needs-you`, NY1); `apps/workspace`.

## Proposed slices.tsv row

```tsv
RM1c	RM1	An alert's own GOV.UK page, read-only, at /alerts?alert=<id> (a new FUNCTIONS row alert-detail), from GET /v1/alerts/{id}; the address /alerts/<id> answered with a 303; the queue's rows linked to it; one 404 for missing and hidden alike; merges on O5 (gap paper L-a; draft drafts_2026-11-28/reports_alerts)	RM1b	2	lane/slice-RM1c	full	OspreyFlow_Core/apps/pages/test/govuk/alert.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_alert_scenario.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/alert.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/RM1c uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_alert_scenario.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/RM1c uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_alert_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_alert_queue_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_page_goldens.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/test_doc_citations_check.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/RM1c uv run --frozen ruff check . && make -C ../OspreyFlow_Build design-check
```
