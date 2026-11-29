# Slice RM1d1 · RM1 · Working an alert on its page: Claim, Release, and Give to a member of the case or, by the team's lead, of the team

**Status: a draft, not ruled.** Written 28 November 2026 by an away drafting session (D295, D297), branch
`drafts/reports-alerts`, read from main at `fa7861f67`. No row in `slices.tsv`. The first half of the gap paper's RM1d
(stream L-a), split because closing has its own state machine and second person (RM1d2).

- **Build id:** RM1. **Dial:** balanced. **Rounds limit:** 2.
- **After:** RM1c.

## What

GOV.UK page only, scripts off, by keyboard. On `/alerts?alert=<id>`, each a form posting to the page with the action
and `_csrf`, the page then calling the case's route as the person (the case from `AlertAtAddress.investigation_id`),
then `303` back to the alert with a banner. Every route needs `triage_alerts`, `require_rules_place` and Editor
(`services/api/app.py`, the routes below; the gap scout's list):

1. **Claim** (`AlertQueue.tsx:483-484`): drawn while the alert is `open`; `POST …/alert-queue/{id}/claim` (path at
   :15499, no body, audits `alert_claimed`). The route allows it only from `open` (`services/api/alert_queue.py`, about
   :421-435), otherwise 409 `alert_moved_on`.
2. **Release** (:488, "Released for someone else."): drawn while it is `claimed` by the reader (`assignee` equal to
   `/v1/me`'s `id`); `POST …/release` (path at :15522, audits `alert_released`).
3. **Give to (a member of the case)** (:719): radios of `GET …/alert-assignees` (path at :15304, `triage_alerts`; the
   case's Editors and Authors who are people, by name: `AlertAssignee`, `packages/schemas/domain.py:1801`), drawn
   while the alert is `open` or `claimed` and its audience is the case; `POST …/assign` (path at :15659) with exactly
   `{"assignee"}` (`AlertAssignInput`, :1795).
4. **As the team's lead** (:650-670, "Give to (a member of the team)"): drawn only when the explanation says `lead`
   (`AlertExplanation.lead`, :1746) for a team-routed alert, radios of the team's members by name from
   `GET …/alert-teams` (path at :15770; React's `listAlertTeams`, `AlertQueue.tsx:642-647`), the same assign route.
5. The refusals, in the page's own words (`server/views/alertWords.ts`): 409 `alert_moved_on` "Someone else has acted on
   this alert. Here it is now."; 422 `assignment_refused`, its four sentences (`alert_queue.py:726-748`: "Only the
   team's lead, or its cover, gives one of the team's alerts to a member.", "That person is not a member of the team
   who can work on this case's alerts.", "That person is not a member of this case who can work on alerts.", and the
   audience one) **copied into the words file and matched**, an unknown one "This alert cannot be given to that person.";
   the level's 403 "Only an editor of this case can work on its alerts."; every other refusal the 404 page.

## Questions (answered (a))

1. **Who is shown the forms.** (a) **A holder of `triage_alerts` (`/v1/me/rights`), by the alert's state and
   assignee as the route will judge them**: presentation, the route the gate (rule 3; decision 5 adds no rule).
2. **The Conduit's sentences.** (a) **Copied and matched, never passed through**, so a changed route sentence is caught
   by a test, not shown raw.

## Acceptance test

`OspreyFlow_Core/apps/pages/test/govuk/alert-work.test.ts` (new, red on main) and `test_govuk_alert_scenario.py` (AL's
rows), over goldens of the claim, release, assign, assignees and teams routes.

| # | Case | Expected | The planted fault |
| --- | --- | --- | --- |
| 1 | An open alert, Claim | one `POST …/claim`, no body; `303`; "Claimed by you" | Claim drawn on a claimed alert |
| 2 | Claimed by the reader, Release | one `POST …/release`; the banner | Release drawn for another's claim |
| 3 | Give to a member of the case | radios by name from the assignees route; one `POST …/assign` with exactly `{"assignee"}` | the member's id shown as their name |
| 4 | A team alert read by its lead | the team's members by name; the same route | the lead's form drawn from the case's level |
| 5 | A team alert read by a member who is not its lead | no lead form | — |
| 6 | 409 `alert_moved_on` | the sentence and the alert as it is now | the 409 as the 404 page |
| 7 | Each 422 sentence | its matched words | the body passed through |
| 8 | **Access control (rule 4), the assignees read:** two readers; a member only one reader's case holds | each the list the route sent them (goldens) | one golden for both |
| 9 | **Access control, the teams read:** a reader who leads no team | no team members offered | — |
| 10 | **Access control, each write:** an alert of another case posted by hand; an alert the reader may not see | the 404 page; nothing written | the page's own check |
| 11 | A viewer-level holder of `triage_alerts` (403) | the level's sentence | — |
| 12 | No `_csrf` | refused, nothing sent (I17) | — |
| 13 | Keyboard | Claim, Release and each Give to, one case each (`keyboard/alert.spec.ts`: rule 13) | — |
| 14 | Scripts off | each by its form | — |

## Checks

RM1c's list.

## Where its scenario goes

**Scenario AL's rows, after RM1c's**, inside AL (after Scenario B).

## Out of scope

Closing, approving and sending back (RM1d2); suppressing (RM1e); *Open the evidence* (RM1g); *Open in canvas*
(`POST …/canvas`, the working set's: the graph rows); `apps/workspace`.

## Proposed slices.tsv row

```tsv
RM1d1	RM1	Working an alert on its GOV.UK page: Claim, Release, Give to a member of the case, and the team lead's Give to a member of the team, each a form to the case's route with its refusals in matched words (gap paper L-a; draft drafts_2026-11-28/reports_alerts)	RM1c	2	lane/slice-RM1d1	full	OspreyFlow_Core/apps/pages/test/govuk/alert-work.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_alert_scenario.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/alert-work.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/RM1d1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_alert_scenario.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/RM1d1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_alert_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_alert_queue_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_page_goldens.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/test_doc_citations_check.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/RM1d1 uv run --frozen ruff check . && make -C ../OspreyFlow_Build design-check
```
