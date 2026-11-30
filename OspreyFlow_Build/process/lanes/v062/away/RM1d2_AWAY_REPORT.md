# RM1d2: away build report (28 November 2026)

**This branch holds GR3b1's unmerged work** (merged into `away/RM1b` on the owner's word, once), and RM1b's, RM1c's and RM1d1's. It was
cut from `away/RM1d1`. Read the diff from `away/RM1d1`'s tip. Not pushed and not merged. The brief, with its proposed `slices.tsv` row,
is `process/lanes/v062/slices/RM1d2.md`.

**The merge also waits on INDEX O5**, through RM1c.

## What was built

GOV.UK page only, with scripts off and by keyboard. Every form is drawn for a holder of `triage_alerts`; the route is the gate.

### The forms

On `/alerts?alert=<id>`:

- **"Close this alert"**, while the alert is open or claimed. It is a GOV.UK fieldset of the closing reasons as radios, in the route's
  order and React's words, with **none chosen**. Beside *True match*, tied by `aria-describedby`, before the press, it says "What it
  found will be confirmed." (rule 5). Then "Why, in words: the reason for closing".
  - The button says **"Propose the close"** where `needs_second_person` holds (high severity, and an audience other than the owner).
  - Otherwise it says **"Close the alert"**.
- **While the alert is closing**, under "A second person decides this close":
  - **the proposer**, judged by `close_proposed_by` against `/v1/me`'s `id`, reads React's sentence and has **Withdraw the close**
    with "Why withdraw it";
  - **anyone else** has **Approve** (no body) and **Send back** with "Why send it back".

### The POST

The actions are `close`, `approve`, `send-back` and `withdraw`, and the last two both go to the send-back route.

- **Fields are checked before any call**, to the route's own bounds:
  - a closing reason the route has, and 1 to 2,000 characters of why, stripped;
  - 1 to 1,000 characters for a send-back.

  What is missing is shown as an error summary, and nothing is sent.
- The case is the one the person's read of the address names.
- **After a close, a proposal or an approval**, the page reads the case's queue as the person. It then answers with a `303` to **the
  first open alert the queue sent** (ADR-146 decision 6), with React's banner:
  - "Closed as True match; what it found is now confirmed.";
  - "Closed as {reason}; what it found stays a suggestion.";
  - "Close proposed as {reason}; it waits for a second person to approve it.";
  - "Approved: the alert is closed.".

  Where no open alert is left, it goes to the queue.
- **The refusals, matched:**
  - 403 `own_change`: "You proposed this close, so someone else must approve it.";
  - 403 `not_the_home_cases_author`: "Only an Author of the case this alert's dataset belongs to can close it.";
  - the 409 and the level's 403 as in RM1d1.

### The goldens

- **Two new readers** (`closer`, `approver`, Editors of the words case), and **three new alerts**:
  - a high KYC alert the case shares;
  - a high hotlist alert its owner alone may read;
  - a close Sam proposed.
- **Two new flows** (`close.closer`, `close.approver`), run through the real disposition, approve-close and send-back routes over one
  store. They cover: a true match; a proposal; the proposer's own approve refused; a withdrawal; an owner-only close; a dataset alert
  refused for a non-Author; an approval; and a send-back.
- **`NoWorkingSet`** stands in for the working set a close is handed.
- A true match's node confirmation is not reached in these worlds, because none of the alerts closed has an `Alert` node. See the
  findings below.

### Tests and scenario

- **`alert-close.test.ts`** (new): AL26 to AL33.
- **`keyboard/alert.spec.ts`**: a new AK6 (close by keyboard, the next alert's proposal, and the withdrawal) and AK7 (Approve, Send
  back). AK1 and AK5 were edited in place for the new fields.
- **Scenario AL:** rows AL26 to AL33 sit inside AL. FUNCTIONS `alert-detail` names them, and the scenario file holds a third page test
  and each new keyboard action. There are two new plants.
- **`goldenReaders(routeIds)`** is a new export of `goldenConduit.ts`. The four alert test files now give a bearer to every reader the
  goldens they load name, so a new world's reader edits no test's list.
- **RM1d1's cases were edited in place** where the close form now is: the `actionsOf` lists, and the case's members, who now include
  the closer and the approver.

## Red, then green

Every run went through `~/osprey-d246/d246_ns.sh` (nice 19) with `REPO=~/away-alerts`, from `OspreyFlow_Core`.

| Run | Command | Result |
| --- | --- | --- |
| Red | the new `alert-close.test.ts` (commit "RM1d2's acceptance") run against RM1d1's four page files, copied in from `away/RM1d1` and then restored from copies kept in `~/.cache`: `bash d246_ns.sh npm exec --workspace apps/pages -- vitest run test/govuk/alert-close.test.ts` | **7 failed, 1 passed** (AL32 passed, since RM1d1 already refused all of it) |
| First green | the same, with `alert.test.ts` and `alert-work.test.ts` | 32 of 33. AL30's approver followed the next-alert `303` to a page its flow had no golden for. The flow now opens it; green |
| Page tests | `vitest run test/govuk/alert-close.test.ts test/govuk/alert.test.ts test/govuk/alert-work.test.ts test/govuk/alert-queue.test.ts` | 50/50 |
| Keyboard | `playwright test --config test/govuk/playwright.config.ts keyboard/alert.spec.ts keyboard/alert-queue.spec.ts` | 11/11 |
| The row's checks | `bash d246_ns.sh sh ~/osprey-d246/alerts/checks.sh <the row's 14 pytest files>` | pages suite 1,222 of 1,224 (the two pre-existing traversal probes); lint, typecheck and no-React clean; pytest 800 passed; ruff clean; `design-check` exit 0 |

## Questions, and what was chosen

1. **The true-match warning: (a), as recommended.** It is said beside the radio, before the press. React says it after.
2. **How the proposer is known: (a), as recommended.** `close_proposed_by` against `/v1/me`'s `id`, and the name drawn is
   `close_proposed_by_name`. The proposer reads "proposed by you".
3. **Decided here:**
   - **The banner after a close is shown on the next alert's page**, which is where the `303` goes. With no next alert it goes to the
     queue, which shows no banner.
   - `as=<reason>` carries the reason's key, so the banner can say the reason's words.

No security rule was added or loosened.

## Findings

- **A true match on an alert with an `Alert` node** confirms that node through a graph transaction (`alert_queue._close`). No world
  here has one, because the graph stand-in has no transaction.
  - What is proven is the page's side: the words beside the radio, and exactly `{"disposition": "true_positive", "reason"}` sent.
  - The route's confirmation has its own tests in `services/api`.
  - A golden world for it needs a graph stand-in with transactions; it is proposed as a follow-up.
- **The banner says "Closed as True match"** on the *next* alert's page. A reader may take it to be about the alert they now see. A
  follow-up could name the closed alert by its words.

## What the Mac's verifier should look at first

1. **`server/alert.ts`'s `alertPost`:**
   - the field checks before `conduitOf`;
   - the next-alert pick: the first `open` row the queue sent that is not this alert, read as the person, never filtered for anything
     else;
   - the 403 mapping order: the level's string `detail` first, then `close_refusal`'s two codes, then the 404 page.
2. **`formsFor`'s `second`** against `needs_second_person`, and **`decide.proposer`** against `close_proposed_by`.
3. **`alert.njk`'s close fieldset:**
   - no radio `checked`;
   - the hint's `aria-describedby`;
   - the labels tied to the textareas.

## Catch-up, 29 November 2026

A catch-up and self-review session on the server's build account (the owner's word of 29 November 2026).

**For the owner (a decision a user would see; not decided here).** After a close, this page goes to the *next* alert
and shows React's banner there: "Closed as True match; what it found is now confirmed." The banner does not say which
alert was closed. Beside another alert, a reader may take "what it found is now confirmed" to be about the alert they
are now looking at. Rule 5 makes that confirmation the one a human gives knowingly.

The away build noted this as a follow-up (its second finding). Choosing the words changes what a user sees, so it is
the owner's. **Recommendation:** name the closed alert in the banner by its words (for example "Closed *{the closed
alert's words}* as True match; what it found is now confirmed."). Nothing is changed here.

**Level with main at `ac0fb1d5e`.** I merged `away/RM1d1`, which holds main, GR3b1, RM1b, RM1c and RM1d1 with their
catch-ups. The merge was clean: no conflicts. O5, which held this merge, is ruled R-O5 (a).

**Tests and checks.** All run through `~/osprey-d246/d246_ns.sh` at nice 19, with `REPO=~/away-cu-reports`.

| Run | Result |
| --- | --- |
| vitest `alert-close`, `alert-work`, `alert`, `alert-queue` and `alert-monitoring` | 176/176 |
| Playwright `keyboard/alert.spec.ts` and `alert-queue` | 11/11 |
| `pytest` on `test_page_goldens.py`, the alert and alert-queue scenario files, `test_functions_yaml.py`, the two word tests and `test_doc_citations_check.py` | 143 passed |
| `scripts.page_goldens --check` | all seven routes as they answer now |
| citation-check | every cited path exists |
| ui-words-check | exit 0 |
| design-check | exit 0 |
| route-coverage-check | no new drift |
| test-file-coverage-check | no new drift |

**Findings and fixes.**

1. **AL33 proved a stand-in, not the route.** "After a close with no open alert left, the `303` is to the queue" (the
   brief's case 15) used the golden Conduit's `fault` switch to answer the queue read with `[]`. RM1b's question 1 (a)
   keeps `fault` for a Conduit that is *not* the route, and an empty queue is an answer the route gives.
   - **Fixed in one commit.** A new reader, `harbour-closer` (an Editor of the harbour case), closes the case's one
     alert. The close goes through the real disposition route, which answers `closed`, and the queue read after it is
     the route's own `[]`. Both are written by `scripts.page_goldens` as `close.harbour-closer.json` and
     `me.harbour-closer.json`, and no other golden changed.
   - AL33 now also holds the one write that was sent and that the last read was the queue.
   - **Red first:** the rewritten case failed while there was no such reader or golden.

2. **AL32's refused closes were held to a status only.** This is the same gap as RM1d1's AL23, found while reviewing
   RM1e.
   - **Fixed after merging RM1d1's fix:** each refused close is compared with the page the same person is shown for that
     alert's address, except for the token and the nonce.
   - **Red first, at the real call site:** with `alertPost`'s address refusal rendered under another title, AL32 and the
     merged AL23 were both red. After restoring, 18/18.

**Reviewed and found right:**
- The brief's cases 9 to 11 are in AL32: a hidden alert with no form, a close posted by hand writing nothing, and no
  token meaning no write.
- No radio is checked in advance (AL26).
- The true-match words sit beside the radio before the press.

**Still open:**
- The banner question above (the owner's).
- The away build's first finding: a true match on an alert with an `Alert` node has no golden world, because the graph
  stand-in has no transaction. It is proposed as a follow-up and unchanged.

### The unit review (REP1), 30 November 2026

- **Level with `origin/main` at `d0027a2a4`**, in `catchup/reports-rv`, with all 16 parts of the unit (tips `away/GR6b`,
  `away/RM1e` and `away/GR6a1`) merged together for the first time.
- **Tests**, through `~/osprey-d246/d246_ns.sh` at nice 19: all of `tests/glass_trees` 2,230 passed, 24 skipped; the page service's vitest 1,729 of 1,734 (the 5 are not this unit's: CS61, GV3 and GV19 time out under load in files the unit does not touch and pass alone, 125/125 with the unit's own reports files; the two traversal probes, `foundation.test.ts` and `assetsTraversal.test.ts`, are red on main too); Playwright `keyboard/` and `scripts-off/` 187/187; `test_pages_setting.py` 555 passed; lint, typecheck and `scripts.page_goldens --check` exit 0; design, UI words, route coverage, citation and test-file coverage checks exit 0.
- **Fixed here:** nothing of this part's own; the unit's merge fixes are in `REP1_UNIT_REPORT.md`.
