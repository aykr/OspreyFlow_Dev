# RM1d1: away build report (28 November 2026)

**This branch holds GR3b1's unmerged work** (merged into `away/RM1b` on the owner's word, once), and RM1b's and RM1c's. It was cut from
`away/RM1c`. Read the diff from `away/RM1c`'s tip. Not pushed and not merged. The brief, with its proposed `slices.tsv` row, is
`process/lanes/v062/slices/RM1d1.md`.

**The merge also waits on INDEX O5**, through RM1c.

## What was built

GOV.UK page only, with scripts off and by keyboard.

### The work forms

On `/alerts?alert=<id>`:

- **Claim** is drawn while the alert is open.
- **Release** is drawn while it is claimed by the reader, judged by `assignee` against `/v1/me`'s `id`.
- **Give to (a member of the case)** is drawn for a case alert. Its radios come by name from `GET …/alert-assignees`, and each
  person's identifier is the radio's value, never drawn as words.
- **Give to (a member of the team)** is drawn only when the explanation says `lead` for a routed alert. Its radios come from
  `GET …/alert-teams`.

Each form is drawn only for a holder of `triage_alerts` (`/v1/me/rights`). That is presentation; the route is the gate. Each posts to
`/alerts` with `_csrf`, `alert`, `action` and `assignee`.

### The POST

The page reads the alert's address as the person first, and the case written to is the one that address names. A refusal is the
page's one 404, and nothing is written. Then the page makes the route's POST: `claim` and `release` with no body, and `assign` with
exactly `{"assignee"}`. It answers with a `303` back to the alert:

- `done=claim`, `done=release` or `done=given`, shown as a GOV.UK notification banner in React's words ("You have claimed this
  alert.", "Released for someone else.", "Given to {name}.");
- or `problem=…`, shown as an error summary in the page's own matched words:
  - 409: "Someone else has acted on this alert. Here it is now.";
  - 422: the four `assignment_refused` sentences, copied and matched exactly, and any other sentence as "This alert cannot be given
    to that person.";
  - a 403 with a string `detail` (the level): "Only an editor of this case can work on its alerts.";
  - any other 4xx: the 404 page.

  A form the page did not draw is the 404 page too, with no call made.

### "Claimed by you" and "proposed by you"

These are now drawn when the holder or proposer is the reader.

### The goldens machinery

1. **The golden Conduit answers a write only with the body the route was sent.** The body is part of the key, compared as a
   canonical JSON value. It also answers a request asked more than once **in the order it was asked**, the last answer then standing.
   `Seen` records `json`.
2. **`alert_queue_route.answer` keeps one store for a golden's asks**, so a read after a write sees the write.
   - **Finding:** I first wrote `lambda held=store: held`. FastAPI reads that default as a query parameter and pydantic copies it, so
     each request got a fresh store. It is fixed with `_the()`, a dependency that takes no parameter.
3. **New stand-ins:**
   - `QueueStore.set_queue_triage`: one update, only in scope and in an expected state, else the 409;
   - `Cases.list_grants` (the readers' levels, and Sam on the words case);
   - `Names.people`;
   - the team store `Teams` on `app.state.custom_roles`;
   - the people directory `People` on `app.state.identity_admin`;
   - routed alerts read by the team's members alone.
4. **Two new route modules:**
   - `me_route.py` (`/v1/me` and `/v1/me/rights` for every reader);
   - `alert_work_route.py`. Each worker's whole flow is one golden, because a write's after-state lives in the one store. The workers
     are four new readers (`claimer`, `assigner`, `lead`, `member`), and `official-analyst` for the level's 403.

### Tests and scenario

- **`alert-work.test.ts`** (new): AL16 to AL25.
- **`alert.test.ts`** was edited in place for the new reads (`me`, `me/rights`, the assignees' 403 for a Viewer) and the new methods.
  AL13 now holds that a reader who may not work the alert is drawn no form.
- **`keyboard/alert.spec.ts`**: AK1's tab order now has Claim. There is a new AK4 (Claim, then Release, by Enter) and a new AK5 (a
  radio by Space and ArrowDown, then Give by Enter), for rule 13.
- **Scenario AL:** rows AL16 to AL25 sit inside AL, after AL15. FUNCTIONS `alert-detail` names them, and `test_govuk_alert_scenario.py`
  holds both page tests' titles and each keyboard action. There are two new plants.

## Red, then green

Every run went through `~/osprey-d246/d246_ns.sh` (nice 19) with `REPO=~/away-alerts`, from `OspreyFlow_Core`.

| Run | Command | Result |
| --- | --- | --- |
| Red | the new `alert-work.test.ts` (commit "RM1d1's acceptance") run against RM1c's `server/alert.ts`, `alert.njk` and `alertWords.ts`, put back from `away/RM1c` for the run and then restored with `git checkout HEAD --`: `bash d246_ns.sh npm exec --workspace apps/pages -- vitest run test/govuk/alert-work.test.ts` | **9 failed, 1 passed** (AL25 passed, since RM1c's page answered every POST as a 404 anyway) |
| Green | the same | 10/10 |
| Page tests | `vitest run test/govuk/alert.test.ts test/govuk/alert-queue.test.ts` | 32/32 |
| Keyboard | `playwright test --config test/govuk/playwright.config.ts keyboard/alert.spec.ts keyboard/alert-queue.spec.ts` | 9/9 |
| The row's checks | `bash d246_ns.sh sh ~/osprey-d246/alerts/checks.sh <the row's 14 pytest files>` | pages suite **1,214 of 1,216**: the two traversal probes, pre-existing as before |
| | | the first pytest run found a word-rule red: the key `unconfirmed` matched `test_copy_says_no_client`'s `\bunconfirmed\b`. It was renamed to `notKnown`, and both word tests then passed (41/41) |
| | | lint, typecheck, no-React, ruff and `design-check` clean |

## Questions, and what was chosen

1. **Who is shown the forms: (a), as recommended.** A holder of `triage_alerts`, by state and holder as the route will judge them.
2. **The Conduit's sentences: (a), as recommended.** They are copied and matched, never passed through (AL22 plants an unknown one).
3. **Decided here, not in the brief:**
   - **The banner and the error are carried in the `303`'s query** (`done=`, `problem=`, each a word the page knows), so a reload
     never writes again.
   - **A person's identifier is a radio's value.** It is an attribute, never words, because the route asks for it. Rule 7's "no id" is
     held for what the page says.

No security rule was added or loosened.

## Findings

- **Goldens replay per request.** A test that sends a body out of its golden's order still gets that body's own answer, but the reads
  after it follow the golden's order. AK5 asserts only what is order-free. A verifier writing a new flow case should follow the golden's
  order.
- **The words test rejects the word "unconfirmed" even as an object key.** That is intended; it is noted for the next builder.

## What the Mac's verifier should look at first

1. **`server/alert.ts`'s `alertPost`.** The address is read as the person before any write. Every non-2xx is mapped, and none passes
   the Conduit's words through.
2. **`goldenConduit.ts`:** the body in the key (`canonical`) and the per-key sequence. Existing cases are unchanged, because no earlier
   golden asks one request twice.
3. **`QueueStore.set_queue_triage` against the real `AlertStore.set_queue_triage`.** The scope and state are checked in the one update,
   with the conflict otherwise.
4. **`_in_scope`'s routed branch.** Members only; the real query also admits the home case's Authors, and no world here has one.

## Catch-up, 29 November 2026

A catch-up and self-review session on the server's build account (the owner's word of 29 November 2026).

**Owner's questions:** none. **O5, which held this merge through RM1c, is ruled R-O5 (a).**

**Level with main at `ac0fb1d5e`.** I merged `away/RM1c`, which holds main, GR3b1, RM1b and RM1c with their catch-ups.
The merge was clean: no conflicts.

**Tests and checks.** All run through `~/osprey-d246/d246_ns.sh` at nice 19, with `REPO=~/away-cu-reports`.

| Run | Result |
| --- | --- |
| vitest: every page test on the golden Conduit (whose matching this part changed): `alert-work`, `alert`, `alert-queue` and `alert-monitoring` | 168/168 |
| Playwright `keyboard/alert.spec.ts`, `alert-queue` and `alert-monitoring` | 11/11 |
| `pytest` on `test_page_goldens.py`, the three alert scenario files, `test_functions_yaml.py`, `test_tree_parity.py`, the two word tests, `test_doc_citations_check.py` and `test_pages_setting.py` | 745 passed |
| `scripts.page_goldens --check` | all seven routes as they answer now |
| citation-check | every cited path exists |
| ui-words-check | exit 0 |
| design-check | exit 0 |
| route-coverage-check | no new drift |
| test-file-coverage-check | no new drift |

**Review against the brief.** All 14 acceptance points have a case:
- **Cases 1 to 9:** AL16 to AL22.
- **Cases 10 and 11:** AL23 and AL24.
- **Case 12:** AL25. It covers both a form the page did not draw and a missing token, each with nothing sent.
- **Case 13:** AK4 and AK5.

**The stand-in.** `QueueStore.set_queue_triage` matches the real single `UPDATE … WHERE id AND status = ANY(…)` and
its scope. The only exception is the scope's home-case Authors, and no world here has one: the report's verifier point
4 says so.

**A person's identifier as a radio's value.** Rule 7 bears on this, so I checked it.
- It is a principal's id, not a source-system identifier.
- The route asks for it.
- `new-case.njk` already puts an internal id (`dataset_id`) in a radio's value.

So it is a recorded build choice, not the owner's question.

**Findings and fixes.**

1. **AL23's refused writes were held to the refusal's words, not to the page.** I found this while reviewing RM1e: the
   write refusals of RM1d1, RM1d2 and RM1e all had the same gap.
   - AL23 checked the status and one sentence.
   - RM1c's AL7 holds a refused read to the missing alert's page byte for byte.
   - **Fixed:** each refused write is now compared with the page the same person is shown for that alert's address,
     except for the token and the nonce. AL7 holds that page to a missing alert's.
   - **Red first, at the real call site:** `alertPost`'s address refusal was rendered with another title ("…: nothing
     was changed"). That passed the words check and failed this one. After restoring, 10/10.

**Still open.** Nothing on this branch.

### The unit review (REP1), 30 November 2026

- **Level with `origin/main` at `d0027a2a4`**, in `catchup/reports-rv`, with all 16 parts of the unit (tips `away/GR6b`,
  `away/RM1e` and `away/GR6a1`) merged together for the first time.
- **Tests**, through `~/osprey-d246/d246_ns.sh` at nice 19: all of `tests/glass_trees` 2,230 passed, 24 skipped; the page service's vitest 1,729 of 1,734 (the 5 are not this unit's: CS61, GV3 and GV19 time out under load in files the unit does not touch and pass alone, 125/125 with the unit's own reports files; the two traversal probes, `foundation.test.ts` and `assetsTraversal.test.ts`, are red on main too); Playwright `keyboard/` and `scripts-off/` 187/187; `test_pages_setting.py` 555 passed; lint, typecheck and `scripts.page_goldens --check` exit 0; design, UI words, route coverage, citation and test-file coverage checks exit 0.
- **Fixed here:** `goldenConduit.ts`: the two answer orders were joined as the rules unit's review joined them (RM1d1's request order for `alert-work-route`, GR4b's per-file write count for every other route).
