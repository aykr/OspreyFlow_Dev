# RM1c: away build report (28 November 2026)

**This branch holds GR3b1's unmerged work** (merged into `away/RM1b` at `c6e794589` on the owner's word, once), and RM1b's. It was cut
from `away/RM1b`. Read the diff from `away/RM1b`'s tip. Not pushed and not merged. The brief, with its proposed `slices.tsv` row, is
`process/lanes/v062/slices/RM1c.md`.

**INDEX O5 stops RM1c's merge.** O5 is the owner's question of when the address `/alerts/<id>` moves to the page service. RM1c was built
to the recommended option (a): accept the move. Once this merges, the front proxy sends `/alerts` and everything under it to the page
service. The harness pin (`tests/harness/test_pages_setting.py`) now asserts `/alerts` is listed once, where it used to assert it was
not. Under (b), the page moves to a holding path. Under (c), the merge is held.

## What was built

GOV.UK page only, with scripts off and by keyboard. No default-tree page; the Default twin is noted below for the 0.7.5 list.

- **The page: `/alerts?alert=<id>`.** It is a new FUNCTIONS row, `alert-detail`, whose route stays empty until RM1g.
  - `server/alert.ts`, `server/views/alertWords.ts` and `tree-govuk/alert.njk`.
  - It adds one line to `pageList.ts` (`alertPage,`) and one to `routes.yaml` (`/alerts`).
- **The page reads two routes, both as the person.** This is a departure from the brief, which said one read; see question 1 below.
  - `GET /v1/alerts/{id}` gives the case, and gives a missing alert and one the reader may not see the same refusal.
  - `GET /v1/investigations/{case}/alert-queue/{id}` gives the explanation.
- **What the page draws:**
  - a heading of the kind's words;
  - "{kind} · {severity} severity · {who may see it}";
  - a state sentence that names people only by the name the Conduit sends, and says "a member" otherwise;
  - the suppressed mark;
  - when the alert was raised;
  - the team, by `team_name` alone;
  - *What fired it*: the hotlist entry, which the route sends to its owner alone, and the files;
  - the entities, the links (type and both ends' names) and the transactions table (when, from, to, amount);
  - *See the trend*, for a typology alert;
  - *Back to the queue*.
- **No id appears on the page** except the alert's own, inside its own links.
- **The address `/alerts/<id>`** is answered with a `303`. This is a route of the service's own in `server/app.ts`, mounted only where
  the tree serves `alert-detail`. The id is checked as a plain name, and anything else falls through to the service's 404 without a
  Conduit call.
- **Every refusal is the same 404 page**, in React's sentence "There is no alert at this address that you can see.", with *Back to the
  queue*. This covers the right, the place, the case, the evidence and a missing alert.
- **The queue's rows link to their alerts.** `QueueRow.href` is `/alerts?alert=<id>`, and the row header in `alert-queue.njk` is the link.
  AQ1, AQ9 and AQ11 were edited in place to allow the id inside its own link and nowhere else. The queue's keyboard spec gained QK4, and
  QK1 and QK3 now walk the row links (rule 13).
- **Goldens.** There are two new route modules, `alert_address_route.py` and `alert_explain_route.py`. The queue's stand-ins now also
  answer the following, each as the reader:
  - `case_of` and `get_queue_alert`, with `queue_scope` including team-shared hotlist alerts;
  - links and transactions, as real `Edge` and `EventRecord` objects;
  - the hotlist store, which answers the owner alone, as its SQL does.

  The refusal wait (`rules_place.sleep`) is not slept while goldens are computed.
- **Scenario AL** goes directly after Scenario B (the owner's 10:45 ruling), with rows AL1 to AL15. Its own file,
  `test_govuk_alert_scenario.py`, has 11 plants. The scan row is `scan_rows/RM1c.tsv` (named files only).
- **Count pins moved from 50 to 51** because there is one more FUNCTIONS row, in:
  - `test_functions_yaml.py`, twice;
  - `test_govuk_{admin_people,help,pack_trends,alert_queue}_scenario.py`;
  - `test_tree_parity.py`, twice;
  - `apps/pages/test/server/foundation.test.ts`.

  **Help's plant "a row run on the other tree"** changed the first "| GOV.UK |" in the whole of spec/08. That cell is now in AL, which
  comes earlier in the file, so the plant now changes the first one inside HP's own section.

## Red, then green

Every run went through `~/osprey-d246/d246_ns.sh` (nice 19) with `REPO=~/away-alerts`, from `OspreyFlow_Core`.

| Run | Command | Result |
| --- | --- | --- |
| Red (commit "RM1c's acceptance, red") | `bash d246_ns.sh sh -c "npm exec --workspace apps/pages -- vitest run test/govuk/alert.test.ts; env ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 .venv/bin/python -m pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_alert_scenario.py"` | vitest **14 of 15 failed**: AL6 passed, since every path was a 404 with no page. pytest **9 failed, 8 passed** |
| Page tests | `vitest run test/govuk/alert.test.ts test/govuk/alert-queue.test.ts` | 32/32 |
| Keyboard | `playwright test --config test/govuk/playwright.config.ts keyboard/alert.spec.ts keyboard/alert-queue.spec.ts` | 7/7 |
| The row's pytest list, and help, admin people and pack trends (their pins moved) | `bash d246_ns.sh env SKIP_PAGES_SUITE=1 sh ~/osprey-d246/alerts/checks.sh <17 files>`, then the three that were fixed | lint, typecheck, no-React and ruff clean; pytest 908 passed and 3 failed, the 3 then fixed and 61/61 green |
| Design | `make -C ../OspreyFlow_Build design-check` | exit 0 |
| Pages suite | `npm test --workspace apps/pages` | 1,203 of 1,206. The 3 reds were the two traversal probes (pre-existing; GR3b1's and RM1b's reports) and the foundation count pin, which was then moved to 51 |
| Goldens | `python -m scripts.page_goldens --check` | every route "as the route answers now" |

## Questions, and what was chosen

1. **The address's redirect (the brief's question 1): (a), as recommended.** It is a `303` from the service's own `/alerts/:id` route.
2. **O5: (a), as recommended.** The merge waits on the owner.
3. **A gap in the brief, found and decided: two reads, not one.**
   - **The finding.** `GET /v1/alerts/{id}`'s docstring says the explanation is "read as `explain_alert` reads it". It is not: it skips
     `_with_lead_tools` and `with_what_fired_it`. Its answer therefore always says `suppressed: false`, `lead: false`, no `hotlist` and
     no `fired_on`. A page drawn from it alone would tell a reader that a suppressed alert was not suppressed.
   - **What I chose.** React reads the address for the case, then the case route's explanation. The page does the same.
   - **What it costs.** The second read writes React's own `explain_alert` audit row.
   - **Not chosen.** Changing the Conduit route. That is a services change outside this part; it goes to the conductor as a backlog
     candidate: the address route's explanation differs from its own docstring.
4. **`See the trend`'s `rule=`.** It carries the typology's group label, `typology:<typology>`, which GR3d's brief reads. It never carries
   a rule's id (rule 7). Only a typology alert has the link.
5. **"Claimed by you".** React says "you" for the reader's own claim. This page names the holder by name, or says "a member". RM1d1 reads
   `/v1/me` for Release and may add "you" then.

No security rule was added or loosened. Every refusal is one page, and the explanation is never asked for after a refusal (AL7 proves
it).

## For the conductor

- **DEFAULT_TWINS_0.7.5.md:** add "RM1c | An alert's own page at `/alerts?alert=…` | the same in the Default tree". I did not edit the
  file, because the line keeps it.
- **Every new FUNCTIONS row edits 9 count pins in 7 files.** The Reports stream's GR6b adds rows the same way, so whichever merges second
  resolves the pins to the sum.
- **spec/08 line numbers after :641 move by 26 lines.** The briefs' anchors (Scenario C :668 and so on) are now 26 lines later.
  `test_doc_citations_check.py` is green.

## What the Mac's verifier should look at first

1. **`server/alert.ts`:**
   - every 4xx from either read is `noAlert`;
   - a refusal never makes the second read;
   - `caseOfAddress` checks the address's case as a plain name before it builds the second path.
2. **`alertWords.ts`'s `alertView`:**
   - no id reaches the view;
   - `team_name` alone names a team, because the route's `team` is a unit id;
   - the hotlist entry is drawn only from what the route sent.
3. **The `/alerts/:id` route in `app.ts`.** Express decodes `%2F` into the parameter, and `identifier` then refuses it (AL6).
4. **The queue's stand-in `_in_scope`** against the real `queue_scope`, now that it includes team-shared hotlist alerts.

## Catch-up, 29 November 2026

A catch-up and self-review session on the server's build account (the owner's word of 29 November 2026).

**Owner's questions:** none new. **O5 is now ruled: R-O5 (a)** (`RULINGS.md`, "Scope and closing rows"). So the hold on
this part's merge named at the top of this report is lifted, and the harness pin stays as built.

**Level with main at `ac0fb1d5e`.** I merged `away/RM1b`, which holds main, GR3b1 and RM1b with their catch-ups.
- **One conflict, in `test_page_goldens.py`.** Both sides had added tests at the end: this part's alert routes, and
  RM1b's catch-up case that refuses a filter. I kept both, the queue's case first.

**Tests and checks.** All run through `~/osprey-d246/d246_ns.sh` at nice 19, with `REPO=~/away-cu-reports`.

| Run | Result |
| --- | --- |
| `pytest tests/glass_trees/` (whole folder, where the count pins at 51 live), `tests/harness/test_pages_setting.py` and `test_doc_citations_check.py` | 2,363 passed, 24 skipped |
| vitest `alert.test.ts`, `alert-queue.test.ts`, `alert-monitoring.test.ts` and `server/foundation.test.ts` | 186 of 187 passed |
| Playwright `keyboard/alert.spec.ts`, `alert-queue` and `alert-monitoring` | 9/9 |
| `scripts.page_goldens --check` | all five routes as they answer now |
| citation-check | every cited path exists |
| ui-words-check | 8 passed |
| design-check | 31 passed |
| route-coverage-check | no new drift |
| test-file-coverage-check | 1,325 files, no new drift |

The one vitest red is `foundation.test.ts`'s traversal probe, which is red on main itself at `ac0fb1d5e`. The count pin
in that same file is green at 51.

**Review against the brief.**
- **Placement.** AL sits directly after Scenario B (:642) and before "Cross-cutting assertions" (:668), as the brief and
  the owner's 10:45 ruling say.
- **Refusals.** AL6 (the paths), AL7 (hidden, missing, another case's) and AL8 (the place, the right) are each compared
  byte for byte, except for the token and the nonce.
- **The scan row.** `scan_rows/RM1c.tsv` records that the scenario file reads named files only.
- **The two reads, not one.** This part chose them over the brief's one read; see question 3 above. It is a
  correctness choice, not a widening: the address route answers `suppressed: false` always. The Conduit's docstring gap
  stays a backlog candidate for the conductor.

**Findings.** None needing a change on this branch.

**Still open:**
- The `DEFAULT_TWINS_0.7.5.md` line is for the conductor.
- The address route's explanation still differs from its own docstring: a backlog candidate.
- **The count pins.** GR6b adds a FUNCTIONS row too, so whichever merges second resolves the pins to the sum.

### The unit review (REP1), 30 November 2026

- **Level with `origin/main` at `d0027a2a4`**, in `catchup/reports-rv`, with all 16 parts of the unit (tips `away/GR6b`,
  `away/RM1e` and `away/GR6a1`) merged together for the first time.
- **Tests**, through `~/osprey-d246/d246_ns.sh` at nice 19: all of `tests/glass_trees` 2,230 passed, 24 skipped; the page service's vitest 1,729 of 1,734 (the 5 are not this unit's: CS61, GV3 and GV19 time out under load in files the unit does not touch and pass alone, 125/125 with the unit's own reports files; the two traversal probes, `foundation.test.ts` and `assetsTraversal.test.ts`, are red on main too); Playwright `keyboard/` and `scripts-off/` 187/187; `test_pages_setting.py` 555 passed; lint, typecheck and `scripts.page_goldens --check` exit 0; design, UI words, route coverage, citation and test-file coverage checks exit 0.
- **Fixed here:** nothing of this part's own; the unit's merge fixes are in `REP1_UNIT_REPORT.md`.
