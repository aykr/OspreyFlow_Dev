# RM1e: away build report (28 November 2026)

**This branch holds GR3b1's unmerged work** (merged into `away/RM1b` on the owner's word, once), and RM1b's, RM1c's, RM1d1's and
RM1d2's. It was cut from `away/RM1d2`. Read the diff from `away/RM1d2`'s tip. Not pushed and not merged. The brief, with its proposed
`slices.tsv` row, is `process/lanes/v062/slices/RM1e.md`.

**The merge also waits on INDEX O5**, through RM1c.

## What was built

GOV.UK page only, with scripts off and by keyboard.

### The form

On `/alerts?alert=<id>`, **"Suppress until (at most 90 days ahead)"** is a GOV.UK date input (day, month and year, each a numeric text
input with its own label), with "Why, in words: the reason for suppressing it" and the button **"Suppress until…"**.

It is drawn only where the explanation says `lead`, for a routed alert that is not closed. That is the route's own `lead`, which the
page never works out (the brief's access case 5).

### The POST (`action=suppress`)

- **Before any call**, the page checks that the three parts make a real date and that why is 1 to 2,000 characters.
  - The date check turns away 31 February, letters, a missing part and a two-figure year.
  - "Today or later" and "at most 90 days" are the route's: its clock decides (question 1 (a)).
  - A failed check is the error summary, and nothing is sent.
- Then the address is read as the person, and the page sends `POST …/suppress` with exactly `{"until": "YYYY-MM-DD", "reason"}`.
- **What comes back:**
  - 200: a `303` with "Suppressed until {day}. It stays open.", and the explanation then shows the mark "Suppressed until {day}:
    {why}", the alert still open;
  - 422 `suppress_refused`: its three sentences, copied and matched exactly, and an unknown one as "This alert cannot be suppressed
    until that day.";
  - 409: the moved-on sentence.

### The goldens

- **A new team, the desk team, in a case of its own** (`case-desk`), so no other world's lists change. Its lead is `suppressor`, and
  `desk-member` is a member who is not its lead.
- **Two routed alerts**: one open, and one closed.
- **Two flows**, run through the real suppress route over one store with the clock fixed at 23 November 2026:
  - **the lead:** yesterday (422), 91 days ahead (422), a fortnight ahead (200), and the closed one (409);
  - **the member:** a suppression posted by hand (422).
- **`QueueStore.set_suppression`**: the alert must be in the reader's queue scope, and its status is unchanged.
- **The team store answers both teams.** RM1d1's goldens changed only in the alert-teams list, which now has the desk team too, with
  `lead: false` for the wing lead.

### Tests and scenario

- **`alert-suppress.test.ts`** (new): AL34 to AL38.
- **`keyboard/alert.spec.ts`**: a new AK8, which types the date's three parts and why, Tabs between them, and presses Enter on the
  button.
- **Scenario AL:** rows AL34 to AL38. FUNCTIONS `alert-detail` names them, and the scenario file holds the fourth page test and the
  Suppress keyboard action, with two new plants.

## Red, then green

Every run went through `~/osprey-d246/d246_ns.sh` (nice 19) with `REPO=~/away-alerts`, from `OspreyFlow_Core`.

| Run | Command | Result |
| --- | --- | --- |
| Red (commit "RM1e's acceptance, red", before any page change) | `bash d246_ns.sh npm exec --workspace apps/pages -- vitest run test/govuk/alert-suppress.test.ts` | **4 failed, 1 passed** (AL38 passed, since the refusals already held) |
| Green | the same, with the four other alert page tests | 55/55 |
| Keyboard | `playwright test --config test/govuk/playwright.config.ts keyboard/alert.spec.ts keyboard/alert-queue.spec.ts` | 12/12 |
| The row's checks | `bash d246_ns.sh sh ~/osprey-d246/alerts/checks.sh <the row's 14 pytest files>` | pages suite 1,227 of 1,229 (the two pre-existing traversal probes); lint, typecheck and no-React clean; pytest 802 passed; ruff clean; `design-check` exit 0 |

## Questions, and what was chosen

1. **Where the date is checked: (a), as recommended.** The page checks only that it is a real date; the route checks the window.
2. **Unsuppress: (a), as recommended.** It was not built, because there is neither a route nor a React control for it.

No security rule was added or loosened. "The lead" is the route's answer, never the page's.

## What the Mac's verifier should look at first

1. **`dateOf` in `views/alertWorkWords.ts`.** It builds a UTC date and refuses one that rolls over (31 February), a part that is not
   whole digits, and a year that is not four figures.
2. **`formsFor`'s `suppress`.** It reads `w.lead` from the explanation and nothing else.
3. **`alertPost`'s `suppress` branch.** It sends exactly `{until, reason}`, and the 422 is matched by `suppressProblem` (no
   pass-through).

## Catch-up, 29 November 2026

A catch-up and self-review session on the server's build account (the owner's word of 29 November 2026).

**Owner's questions:** none for RM1e. **O5, which held this merge through RM1c, is ruled R-O5 (a).** RM1d2's catch-up
holds one question for the owner, about the banner after a close, which this branch carries.

**Level with main at `ac0fb1d5e`.**
- **The worktree.** `away/RM1e` was checked out in `~/away-alerts`. Its status was clean and no session was working
  there, so I freed it with `git switch --detach`.
- **The merges.** I merged `away/RM1d2`, which holds main, GR3b1, RM1b, RM1c, RM1d1 and RM1d2 with their catch-ups. I
  merged it again after the AL23 and AL32 fixes below.
- **Conflicts, in `page_goldens/alert_queue_route.py` and `alert_work_route.py`.** Both sides had added readers, names
  and alert ids: this part's `suppressor` and `desk-member`, and RM1d2's catch-up `harbour-closer`. I kept all of them.
  Every golden is as the routes answer now.

**Tests and checks.** All run through `~/osprey-d246/d246_ns.sh` at nice 19, with `REPO=~/away-cu-reports`.

| Run | Result |
| --- | --- |
| vitest `alert-suppress`, `alert-close`, `alert-work`, `alert`, `alert-queue` and `alert-monitoring` | 181/181 |
| Playwright `keyboard/alert.spec.ts` and `alert-queue` | 12/12 |
| `pytest` on `test_page_goldens.py`, the alert and alert-queue scenario files, `test_functions_yaml.py`, the two word tests, `test_doc_citations_check.py` and `test_pages_setting.py` | 687 passed |
| `scripts.page_goldens --check` | all seven routes as they answer now |
| citation-check | every cited path exists |
| ui-words-check | exit 0 |
| design-check | exit 0 |
| route-coverage-check | no new drift |
| test-file-coverage-check | no new drift |

**Findings and fixes.**

1. **The write refusals were held to their words or status, not to the page.** This affected RM1d1's AL23, RM1d2's
   AL32 and this part's AL38. RM1c's AL7 holds a refused *read* to the missing alert's page byte for byte, but a refused
   *write* (an alert hidden from the reader, another team's, another case's, a missing one) was checked only by its
   status and one sentence.
   - **Fixed where each case was born.** AL23 was fixed on RM1d1, AL32 on RM1d2, and AL38 here, each merged forward.
   - Each refused write is now compared with the page the same person is shown for that alert's address, except for
     the token and the nonce. AL7 holds that page to a missing alert's.
   - **Red first, at the real call site, on each branch:** `alertPost`'s address refusal was rendered under another
     title. That passed every earlier check and failed the new one. After restoring, all green.

**Reviewed and found right:**
- Brief case 5 ("`lead` from the route") is AL35: a member who reads the alert has no form. AL38 goes further, because a
  routed alert is unreadable to another team's lead.
- Case 7 is AL37.
- Case 8 is AL38's no-token write.
- The date is checked as a real date only, and the window is left to the route (question 1 (a)).
- `QueueStore.set_suppression` checks scope and leaves the status unchanged.

**Still open.** RM1d2's banner question, which is the owner's.

### The unit review (REP1), 30 November 2026

- **Level with `origin/main` at `d0027a2a4`**, in `catchup/reports-rv`, with all 16 parts of the unit (tips `away/GR6b`,
  `away/RM1e` and `away/GR6a1`) merged together for the first time.
- **Tests**, through `~/osprey-d246/d246_ns.sh` at nice 19: all of `tests/glass_trees` 2,230 passed, 24 skipped; the page service's vitest 1,729 of 1,734 (the 5 are not this unit's: CS61, GV3 and GV19 time out under load in files the unit does not touch and pass alone, 125/125 with the unit's own reports files; the two traversal probes, `foundation.test.ts` and `assetsTraversal.test.ts`, are red on main too); Playwright `keyboard/` and `scripts-off/` 187/187; `test_pages_setting.py` 555 passed; lint, typecheck and `scripts.page_goldens --check` exit 0; design, UI words, route coverage, citation and test-file coverage checks exit 0.
- **Fixed here:** nothing of this part's own; the unit's merge fixes are in `REP1_UNIT_REPORT.md`.
