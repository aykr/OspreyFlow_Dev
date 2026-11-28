# Slice RM1d2 · RM1 · Closing an alert on its page: a closing reason and why, the second person's Approve or Send back, and the proposer's Withdraw

**Status: a draft, not ruled.** Written 28 November 2026 by an away drafting session (D295, D297), branch
`drafts/reports-alerts`, read from main at `fa7861f67`. No row in `slices.tsv`. The second half of the gap paper's RM1d
(stream L-a).

- **Build id:** RM1. **Dial:** balanced. **Rounds limit:** 2.
- **After:** RM1d1.

## What

GOV.UK page only, scripts off, by keyboard. On `/alerts?alert=<id>`, in React's words (`apps/workspace/src/alerts/AlertQueue.tsx`,
about :505-585), each a form to the page and then the case's route as the person (`triage_alerts`,
`require_rules_place`, Editor):

1. **"Close this alert"** (a GOV.UK fieldset), drawn while the alert is `open` or `claimed`: the closing reasons as
   radios, in the order offered and in the Conduit's own words (`CLOSING_REASONS`, `packages/schemas/domain.py:1142-1148`:
   True match, False positive, Duplicate, No further action, Referred), **none chosen in advance**, and "Why, in words:
   the reason for closing" (1 to 2,000 characters, stripped: `AlertDispositionInput`, :1770). The button says "Propose
   the close" when a second person decides (`needs_second_person`: high severity and an audience other than the owner,
   `services/api/alert_queue.py:476-481`) and "Close the alert" otherwise. `POST …/alert-queue/{id}/disposition`
   (`services/api/app.py`, path at :15545; audits `alert_close_proposed` or `alert_disposed`). Banners as React's:
   "Closed as True match; what it found is now confirmed." for a true match (rule 5: **only `true_positive` is the
   human confirmation**, :1135-1137; the page says what a true match does **before** the press, beside that radio:
   "What it found will be confirmed.").
2. **The second person**, drawn while the alert is `closing` and the reader is not its proposer
   (`close_proposed_by` against `/v1/me`'s `id`): "A second person decides this close", **"Approve"**
   (`POST …/approve-close`, path at :15587; "Approved: the alert is closed.") and **"Send back"** with "Why send it
   back" (1 to 1,000 characters; `RuleChangeRejection`, `extra="forbid"`: `packages/schemas/monitoring.py:66-71`;
   `POST …/send-back`, path at :15624; "Sent back to the member who proposed it.").
3. **The proposer**, while `closing`: "You proposed this close; another member with the right approves it. You may
   withdraw it.", "Why withdraw it" and **"Withdraw the close"**, the same send-back route ("Withdrawn: the alert is
   yours again.").
4. Refusals in matched words: 403 `own_change` (approving one's own proposal: :15394-15405) "You proposed this close,
   so someone else must approve it."; 403 for a dataset alert closed by someone who is not the home case's Author
   (`NotTheHomeCasesAuthor`, :15400) "Only an Author of the case this alert's dataset belongs to can close it."; 409
   `alert_moved_on` as RM1d1; the level's 403 as RM1d1.
5. **Closing opens the next alert** (ADR-146 decision 6: "Closing opens the next alert in the person's queue"): after a
   close or a proposal, the `303` goes to the next open alert of the case's queue (one queue read, as the person) and
   to the queue when there is none.

## Questions (answered (a))

1. **The true-match warning.** (a) **Said beside the radio, before the press** (rule 5: a human confirms, knowingly).
   React says it after. Not an access rule: words.
2. **The proposer known how.** (a) **`close_proposed_by` against `/v1/me`'s `id`**, as GG4f1's watch owner (its Q7);
   the name drawn is `close_proposed_by_name`, never the id.

## Acceptance test

`OspreyFlow_Core/apps/pages/test/govuk/alert-close.test.ts` (new, red on main) and `test_govuk_alert_scenario.py`
(AL's rows), over goldens of the disposition, approve and send-back routes.

| # | Case | Expected | The planted fault |
| --- | --- | --- | --- |
| 1 | A medium alert, True match with a reason | "Close the alert"; one `POST …/disposition` with exactly `{"disposition": "true_positive", "reason"}`; React's banner | a reason chosen for the person |
| 2 | A high alert shared with the case | "Propose the close"; the route answers `closing`; the page says it waits for a second person | "Close the alert" on a high alert |
| 3 | A high alert its owner alone may read | "Close the alert" (no second reader) | the severity alone deciding |
| 4 | No reason, or no closing reason | the error summary, no call | the call made |
| 5 | Closing, read by another member | Approve and Send back; one `POST …/approve-close`, no body | Approve drawn for the proposer |
| 6 | Closing, read by the proposer | Withdraw the close; the send-back route with `{"reason"}` | — |
| 7 | Approving one's own by hand (403 `own_change`) | the sentence; nothing written | the 403 as the 404 page |
| 8 | A dataset alert closed by a non-Author of the home case | the sentence | — |
| 9 | **Access control (rule 4), the read before each form:** an alert whose evidence the reader may no longer see | the 404 page, no form (from the address route's golden) | a form drawn from an earlier read |
| 10 | **Access control, each write:** an alert of another case posted by hand | the 404 page; nothing written | — |
| 11 | No `_csrf` on any | refused (I17) | — |
| 12 | The true-match words | beside its radio before the press | said only after |
| 13 | Keyboard | Close, Approve, Send back and Withdraw, one case each (`keyboard/alert.spec.ts`: rule 13) | — |
| 14 | Scripts off | each by its form | — |
| 15 | After a close | `303` to the next open alert the queue sent; to the queue when none | the same alert drawn again |

## Checks

RM1c's list.

## Where its scenario goes

**Scenario AL's rows, after RM1d1's**, inside AL.

## Out of scope

Suppressing (RM1e); *Open the evidence* (RM1g); `apps/workspace`.

## Proposed slices.tsv row

```tsv
RM1d2	RM1	Closing an alert on its GOV.UK page: a closing reason and why (a true match's confirmation said before the press), Propose the close for a second person, Approve and Send back, the proposer's Withdraw, then the next alert in the queue (gap paper L-a; draft drafts_2026-11-28/reports_alerts)	RM1d1	2	lane/slice-RM1d2	full	OspreyFlow_Core/apps/pages/test/govuk/alert-close.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_alert_scenario.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/alert-close.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/RM1d2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_alert_scenario.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/RM1d2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_alert_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_alert_queue_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_page_goldens.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/test_doc_citations_check.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/RM1d2 uv run --frozen ruff check . && make -C ../OspreyFlow_Build design-check
```
