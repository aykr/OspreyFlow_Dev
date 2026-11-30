# RM2a2 — one rule's page and *Changes* as GOV.UK pages: away report

An away build session on the server's build account, 29 November 2026, on the owner's word of that morning. **Resumed after a restart**: the
first session ran out part-way through this part. It had cut `away/RM2a2` from `away/RM2a1` (whose report is committed) and left one
uncommitted, half-written goldens module (`page_goldens/rule_routes.py`), with no commit of its own. That module was kept and finished:
its world, readers and goldens were sound; its `run` was not (it called the queue's `answer` with a `store` argument that did not exist,
and held two lines that did nothing), and its sentence rule used an operator the schema refuses (`gt`). Both were fixed, and everything
else was built from there. Brief: `drafts/reports-alerts:…/drafts_2026-11-28/reports_alerts/RM2a2.md`, both questions (a).

## What was built

On RM2a1's page, `/rules` (one row, `alert-rules`, one page module, `GET` alone; no new route, no new row, no edit to the route or page
lists):

1. **One rule**, `/rules?case=…&rule=<id>[&from=<alert id>]` (`server/rule.ts`, `server/views/ruleWords.ts`, `tree-govuk/rule.njk`),
   picked from the reader's own `GET …/rules` (Q1 (a)): an id not in the list, or not a plain name, is the unknown path's page, with
   nothing more asked. It draws the name; what it looks for (a sentence rule's sentence; a template's parameters) and when it runs, in
   React's words, carried over from `sentence.ts` and `RulesPanel.tsx`; whether it is a draft or live; its dataset; when it was made; any
   change waiting for a second person, with the proposer's name; its versions, by name (`RuleChanges.tsx`'s lines); and, for a
   scheduled rule only, its schedule, next run and runs, or "It has not run yet.". The runs route is never asked for a rule that runs as
   data loads.
2. **"Download as BPMN" / "Download as DMN"** (Q2 (a)): links to `&export=bpmn|dmn`. Each sends the route's own file as an attachment,
   under the route's own file name (`_file_name`, carried over). Beside them is the sentence that each download goes into the export
   ledger. They are offered only for a rule the route keeps files for: one written as a sentence, for one dataset. Any other rule says in
   words that it has none, and a hand-made address for it is the unknown path's page, with no file asked.
3. **Opened from an alert** (ADR-146 decision 6): the alert's explanation in the case is read. Only if this rule raised it does the page
   say "Opened from alert “…”, which this rule raised." with "← Back to the alert", beside "Show its alerts". For an alert another rule
   raised, one the reader cannot see, or one that is not there, the page is the same as without it, byte for byte.
4. **Changes**, `/rules?case=…&changes=1[&offset=n]`: the case's rule audit, 100 at a time in React's words, with the total said
   ("Showing 1 to 100 of 340 entries.") and "Show more" as a link to the next page (rule 2). Who acted is named, "someone" otherwise.
   *Changes* is offered on a rule's page only where React's place offers it: to an Author of the case, or the administrator, who holds
   `read_rule_audit` (`RulesPlace.tsx`, `readsAudit`). That check reads `/v1/me/rights` and the case list's level; it decides nothing.
   The route still decides, and every refusal is the unknown path's page.
5. On the inventory, **a rule's name now links to its page**, as RM2a1 left for this part.

Goldens: `page_goldens/rule_routes.py` (route id `rule-routes`). Every read above runs in process: the rules list, rights, case list,
versions, runs, both files, four explanations and the audit at three offsets, for six readers. These include an OFFICIAL and a SECRET
Author, a Viewer, a Rule author (no `read_rule_audit`), and a data engineer (no place). Two small hooks were added to shared machinery:
`alert_queue_route.answer` takes a `store` (a subclass of the queue store), and records a non-JSON body's `media_type`, as
`report_route._answer` does. No other route's golden changed (`--check`: every other route "as the route answers now").

Scenario RU14 to RU26: rows after RU13, inside Scenario RU, still directly after Scenario A. There are two new paragraphs: *One rule, and
Changes* and the rule page's own census sentence.

## Red, then green

- Page test, red (`d246_ns.sh npx vitest run --root apps/pages test/govuk/rule.test.ts`, before the page): **13 failed, 1 passed** (the
  one that passed checks the unknown path's page that the refusals are compared with).
- Scenario test, red with the rows written and the row's ids not yet moved: **5 failed, 29 passed** (`the alert-rules row's scenario is
  'RU1, …, RU13', not the section's ids`); green after.
- The rule goldens' checks: the ledger check was **red against the real route**, which did record. The stand-in's override,
  `lambda kept=kept: Ledger(kept)`, had a parameter, which FastAPI reads as a query parameter, so the route recorded into a copy of the
  default list. It was fixed by a function of no parameters. Each leak check is red at its own call site: the evidence read as one
  identity (`alert_queue_route.readable`, which `readable_rule_audit` reaches) gives the OFFICIAL Author 341, and the rule store
  ignoring the reach (`rule_routes._in_reach`) lists the moorland rule. A level's refusal written by hand as a bare 404 is also found.
- Green: page tests `rule.test.ts` and `rules.test.ts` **27/27**; keyboard and scripts off (`playwright test --config
  test/govuk/playwright.config.ts keyboard/rules.spec.ts scripts-off/rules.spec.ts`) **7/7**; the rule goldens' checks **8/8**.
- The fuller run, the proposed row's checks plus the two alert scenario files:
  - pages suite **1,442 of 1,444**. The two left are the traversal probes that every away report names, which were failing before this
    part.
  - lint, typecheck, the build's own typecheck and no-React: clean.
  - pytest **915 passed**.
  - ruff clean.
  - `design-check` exit 0.

## Review against the brief (as the line's verifier would)

| Point | Finding |
| --- | --- |
| Each acceptance case has a test | Cases 1–13 → RU14–RU26 (case 1's "params raw" → RU14; 2 → RU15; 3 → RU16; 4 → RU17; 5 → RU18; 6 → RU19; 7 → RU20; 8 → RU21; 9 → RU22; 10 → RU23; 11 → RU24; 12 → RU25; 13 → RU26 with RUK4, RUK5, RUO2). |
| A test proves the real call site | The page runs over the routes' own goldens. The audit's withholding is the real `readable_rule_audit`. The reach is planted at the store's `list_for_case`/`get_listed`. The ledger entry is the real route's, counted at the stand-in it calls. |
| Every read has an access-control case | Rules list: RU23 (reach), RU24 (place). Versions/runs: RU23, RU24 (asked only after the list admits the rule). Export: RU24 and the goldens' refusal check. Audit: RU21 (two readers), RU22 (right, level), RU24 (place). Explanation: RU19 (hidden vs missing vs another rule's). |
| A refused read is the 404 page byte for byte | RU17, RU18, RU22, RU23 and RU24 each compare with `/nothing-is-served-here` (session token and nonce masked). |
| A hidden item and a missing item answer alike | A rule out of reach vs an id not there: both the unknown path's page, nothing more asked (RU18, RU23). A hidden alert vs a missing one: the same page as without `from` (RU19); in the goldens, the same 404 body (`rule_leaks`). |
| Citations moved | `app.py` paths: list :16234 → **:16279**, sentence read :16645 → **:16690**, versions :16489 → **:16534**, runs :16524 → **:16569**, export :16554 → **:16599**, audit :17217 → **:17262**. `domain.py:1636-1641` is unchanged. `RulesPlace.tsx:35-38` is now :34-39, with the Changes tab at **:38**. The rows cite words, not lines. |
| New folder-walking test | None walks a folder. The scan-map row is proposed anyway: `process/lanes/v062/scan_rows/RM2a2.tsv` (the scenario file's row, now naming `rule.test.ts` and nine generated types). |
| Fixed port | None: the golden Conduit and the service listen on port 0. |
| Scenario section placement | RU's rows stay inside RU, which stays directly after Scenario A (the placement check passes; it was shown red in RM2a1). |

**Findings and fixes made during review:**

1. **The brief's "its sentence from `POST …/rules/sentence/read`" cannot hold.** That route reads a drawn pattern back as a sentence
   (`read_rule_sentence`: "A drawn pattern read back as the sentence"). It takes a pattern, not a rule, and returns no words. React draws
   a rule's sentence from the rule itself (`sentenceSummary`). So does the page: the rule the list sent, in React's words. RU14 proves
   no sentence route is asked.
2. **Downloads exist only for a rule written as a sentence, for one dataset.** The route refuses any other in words (422
   `rule_not_in_the_form`, `rule_names_no_dataset`). The brief's case 4 does not say which rule. So links are drawn only where the route
   would answer, the reason is said otherwise, and a hand-made address is the unknown path's page, with no file asked (RU17).
3. **"Owner by name" cannot be drawn.** `TypologyRule` carries `owner_id` and no name, and the list route resolves only the proposer's
   name. The owner is named as left out and the scenario says why. The versions name who proposed each.
4. **The Changes link by right alone was wrong.** An analyst holds `read_rule_audit` at any level, but the route asks an Author's level.
   React offers the tab to an Author or the administrator, so the page reads the case list's level as React does (RU22: the Viewer,
   who holds the right, is not offered it).
5. RM2a1's census named `AlertSource.id` as left out. A rule's name now links to its page, so the id is drawn in that link's address
   alone. It was moved from left out to drawn, in the test and the scenario sentence.
6. **The build could not compile the words module.** `money` is not exported from `glass-shared`'s published entry, which the service's
   build reads. `vitest` resolved the source and passed; the full suite's two build tests failed. The format is carried locally.
7. *Changes* asked past its last entry said "Showing 301 to 300". It now says "There are no entries after the first 300 of 340."

## Gaps in a test (listed, not built)

- The alert explanation read for `from` has no census or strictness case. Only `alert.rule_id` and `summary` are read, and any other
  answer draws no inset. RU19 proves the inset appears and disappears, not every field.
- *Changes* is reached from a rule's page only, not from the inventory at `/rules` itself, where React's tab sits. Offering it there
  would add the rights and case-list reads to RM2a1's inventory and its goldens. A small follow-up for the line, if wanted.
- The "past the last entry" sentence (finding 7) has no golden: the route's own answer for an offset past the total was not recorded.
- The administrator's path to *Changes* (`administer_system` without an Author's level) is not proven by a golden reader. No reader in
  the world is the administrator.
- RU25's audit-entry `detail` mutation replaces the whole detail. The words each kind of detail draws are proven only for the three
  kinds in the world (ran, deployed, rows held).

## What was not done

- Nothing in `apps/workspace`. No Default-tree page. No edit to the Makefile, `ci.yml`, `06_DECISIONS.md` or `ADR_RESERVATIONS.md`.
- Editing, approving, testing, making live, import and *Show as BPMN* are later parts (RM2b1 to RM2b4).

## Questions

None of the owner's kind. Judgments recorded: findings 1 to 4 above, each built to what the routes and React actually do, said in the
scenario.

## Diffs for the owner

None.

## Catch-up, 29 November 2026

A review session on the server's build account, on the owner's word of 29 November 2026. It worked alone, in the worktree
`~/away-rv-rules`, branch `catchup/rules`. It did not build this part, and read it as a stranger would, against its brief.
It made no push, no rebase and no change to main.

**Level with origin/main at `28979a5de`.** The session merged main, then `catchup/reports`, then the six tips (`away/RM2b4`,
`away/RM3b`, `away/RM4b2`, `away/RM1f`, `away/GR4d2`, `away/GR6a2`). Every one of the sixteen parts is in the branch. Main
moved during the session to `7a256e323` (CO3m: model administration, ten files, none of this unit's); that was not merged, so
every test below ran on one tree. The merge conflicts and how each was resolved are in `RUL_UNIT_REPORT.md`.

**Tests.** All of them ran on the unit's final tree, through `~/osprey-d246/d246_ns.sh` at nice 19, from the worktree's
`OspreyFlow_Core` with `REPO=~/away-rv-rules`:

| Run | Result |
| --- | --- |
| The page service's whole suite (`npx vitest run --root apps/pages`) | 1,662/1,665. The three reds are main's own: the traversal probe in `foundation.test.ts`, `assetsTraversal`, and `case-views` CS61. |
| Every `keyboard/` and `scripts-off/` spec (`npm run test:keyboard:govuk`) | 130/130 |
| `pytest` on all of `tests/glass_trees` and `tests/harness/test_pages_setting.py` | 2,708 passed, 24 skipped. Before the fixes, one red: RM2a2's old path. |
| `npm run typecheck`, `npx eslint apps/pages` | both exit 0 |
| The six checks (citations, UI words, design, colour drift, route coverage, test-file coverage) | each exit 0 |
| `scripts.page_goldens --check` | every route as it answers now, after RM1f's `me-route` fix |

The unit's commands, its shared files and every question are in `RUL_UNIT_REPORT.md`.

**Its own checks, after this part's fixes:** `rule.test.ts`, the rule goldens' checks and `test_glass_shared_report_clients.py` (70/70 after the fix).

**Reads by an event's end (the analytics store's leak, fixed in the next release):** none. It reads the rules list, versions, runs, standard files, the rule audit, rights, and the alert it was opened from. **Not held.**

**Findings.** Each is sorted into one of four kinds:
1. a fault in behaviour;
2. a security or access finding;
3. a gap in a test;
4. a question for the owner.

Each fix was shown red at its real call site first.

- **Kind 1, fixed:** `views/ruleWords.ts:16` named `alerts/names.ts`, an old path. The whole `glass_trees` run caught it
  (`test_no_tracked_file_names_an_old_path`, red). It now names `packages/glass-shared/src/alerts/names.ts`, and the check
  is green.
- **Kind 1, open:**
  - Changes is reached only from a rule's page, not from the place itself as React's tab is. The builder lists this.
  - The download's file name and type are the page's own copy of `rule_standards_routes.py` `_file_name`, not the route's
    headers. If the two drift apart, no test fails.
  - `hasFiles` copies the route's 422 checks, so a hand-made address for another rule gets the 404 page without the route
    being asked.
- **Kind 2: none.** A rule's id comes only from the reader's own list. The `from` alert is drawn only once the Conduit's
  explanation confirms this rule raised it.
- **Kind 3:**
  - The audit stand-ins let every entry about an alert or a list through (`Alerts.routed_readable`, `Lists.markings`), and
    the world has no such entry. So the real `readable_rule_audit`'s alert and list branches are not exercised here; RU21
    covers the node branch alone.
  - Download, Show its alerts and "Back to the alert" are never followed by keyboard (rule 13).
