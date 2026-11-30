# RM6 — *Held rows* on the GOV.UK rules page: away report

An away build session on the server's build account, 29 November 2026, on the owner's word of that morning, in the same session that
resumed RM2a2 after a restart (this part itself was started fresh). Branch `away/RM6`, cut from `away/RM2a2`. Brief:
`drafts/reports-alerts:…/drafts_2026-11-28/reports_alerts/RM6.md`, both questions (a).

## What was built

On RM2a1's page, `/rules` (one row, `alert-rules`, one page module). This part adds its first write: the module now answers
`GET` and `POST`, the `POST` reaching held rows alone.

1. **The list**, `/rules?case=…&held=1` (`server/heldRows.ts`, `server/views/heldRowsWords.ts`, `tree-govuk/held-rows.njk`). It is read
   as the person: `GET …/held-rows` (`read_held_rows`, an Editor's level, and only the rows whose marking the reader may read). Each load
   is drawn as a section in React's words: "2 rows of harbour-payments.csv, held 22 November 2026, 07:30 UTC", "Why: …", and
   "Row 12: amount 9500 · payer Jordan Reed". A file is named by its file name, never the server's path. "Nothing is held for review."
   when there are none. No load's, recipe's, rule's or row's id appears as text.
2. **The decisions**, drawn where React draws them. The page reads `/v1/me/rights` and the case list's level, and decides nothing by
   them:
   - An Author holding `decide_held_rows` gets a reason box ("Reason (required to reject)") and "Reject" for each load.
   - One who may also run pipelines (the release route's loader role) also gets "Release and load".
   - Each control also names its load to a screen reader alone, so no two stops in the keyboard walk share a name.
3. **Each decision is asked first** on a page that names the load and its rows. It carries that load's rows' ids in hidden fields, which
   is "one decision over exactly what was seen" (Q2 (a)). Confirmed, the page first checks the ids against the person's own read: every
   id still held for them, all of the one load, at most 1,000. It then sends exactly `{"ids", "reason"}` and answers with a 303 back
   saying what the route said:
   - "Released and loaded: 2 link(s) made."
   - The withheld sentence, with no count, where the release's counts are withheld from the releaser.
   - "Rejected 1 row(s); they will not be loaded."
4. **A rejection with no reason** is said in an error summary beside its load, and nothing is sent.
5. **Each write's refusal is the page's own sentence**, matched on the route's answer:
   - the level's or the loader role's 403 → "Only an Author of this case who may load data can release held rows." (or, for a
     rejection, "Only an Author of this case can reject held rows.");
   - a file above the releaser's clearance → its own sentence;
   - a row already decided → its own sentence;
   - ids no longer shown → "no longer held for you to review" (a hidden row and a missing row answer alike).
   Any other refusal is the unknown path's page. The anti-forgery token is the service's own.
6. **The way in**: a rule's page (RM2a2) now offers "Held rows" where React's place offers its tab: to an Editor or Author holding
   `read_held_rows`.

Goldens: `page_goldens/held_routes.py` (route id `held-routes`), for eight readers:
- **Run for real:** all three routes, the composite and drawn-case refusal, the recipe's loader role and source clearance, the release's
  own steps, and `report_view`'s withholding.
- **Stood in:** the held row store (filtered by marking, as its `WHERE` is), the recipe store, and the engine's load itself
  (`release_held_rows`). The rule gate, the recipe file and the drawn watches are not reached here, and are stood in too.
- **Every other dependency** the release asks for is answered by an object that fails on any use. So a golden cannot be computed over a
  stand-in it reaches without saying so; this caught one, `get_runnable_studio_recipe`, while the module was being written.
- The release's new load id is fixed, so the same world gives the same bytes.

## Red, then green

- Page test, red (`d246_ns.sh npx vitest run --root apps/pages test/govuk/held-rows.test.ts`): **11 failed, 1 passed**. RU36 (no
  anti-forgery token) passed already, because the service's own check refuses any POST without one. It is meaningful once the page
  writes.
- Scenario test, red on the row ids and the module's methods before they were moved; green after.
- The held goldens' checks: each leak check is red at its own call site. With the store ignoring the marking (`held_routes._may_read`),
  the OFFICIAL Author is sent the SECRET row. With `load_records.may_see_counts` answering yes, they are told a withheld load's counts. A
  loader role's refusal written by hand as the level's is also found.
- Green: page tests `held-rows.test.ts`, `rule.test.ts` and `rules.test.ts` **39/39**; keyboard and scripts off **9/9** (RUK6, RUO3
  new; RUK5 now also walks the rule page's "Held rows"); the held goldens' checks **9/9**.
- The fuller run:
  - pages suite **1,453 of 1,456**: the two pre-existing traversal probes, and CS61 of `case-views.test.ts`, which passes alone (23/23)
    and failed only under the whole suite's load. This part does not touch the case views.
  - lint, typecheck, the build's own typecheck and no-React: clean.
  - pytest **858 passed**.
  - ruff clean.
  - `design-check` exit 0.

## Review against the brief (as the line's verifier would)

| Point | Finding |
| --- | --- |
| Each acceptance case has a test | 1 → RU27; 2 → RU28; 3 → RU29 (with its plant: another load's ids, never sent); 4 → RU30; 5 → RU31; 6 → RU32; 7 → RU33; 8 → RU34; 9 → RU35; 10 → RU36; 11 → RU37; 12 → RU38 with RUK6 and RUO3. |
| A test proves the real call site | The routes' rights, level checks, loader role, source clearance, decision and withholding are the app's own. The marking filter is planted at the store's read. The withholding is planted at `may_see_counts` itself. |
| Every read and write has an access-control case | Read: RU33 (marking), RU34 (level, right). Writes: RU35 (Editor; Author without the loader role), RU30 (clearance), RU36 (forgery). The goldens' refusal check covers each route's own answer. |
| A refused read is the 404 page byte for byte | RU34 compares with `/nothing-is-served-here`. |
| A hidden item and a missing item answer alike | A row hidden from the person and a row not there, posted by hand: the same 303 (RU29). |
| Citations moved | `app.py` list :17263 → **:17308**, release :17286 → **:17331**, reject :17440 → **:17485**. `NoHeldRowsInACompositeCase` is defined at **:3086** and used at **:17334**. `domain.py:1389-1412` is unchanged. `HeldRowDecision` :1998-2004 is still there ("one decision over exactly what was seen" at **:2000**). `RulesPlace.tsx:35-38` is now :34-39, with the panel at **:144**. `HeldRowsPanel.tsx:45` and :60-61 are unchanged. |
| New folder-walking test | None. The scenario file's scan row is proposed again: `process/lanes/v062/scan_rows/RM6.tsv`. |
| Fixed port | None. |
| Scenario placement | RU27 to RU38 are inside RU, after RM2a2's rows; RU still sits directly after Scenario A. |

**Findings and fixes made during review:** each load's controls shared their names ("Release and load" twice), which the keyboard walk
stopped at as one stop and a screen reader would read as identical. Each now says its load after the visible words. One more case was
added to RU29: ids the question did not show are never sent, and a hidden row and a missing row answer alike.

## Gaps in a test (listed, not built)

- **A composite case** (`NoHeldRowsInACompositeCase`): the page has its sentence (`problem=composite`, matched on a 409 or a
  composite-named 422), but no golden reader is in a composite or drawn case. Its exact answer is not recorded, so the match is
  unproven.
- The release's `LoadReportView` has no census. Only `edges_created` and `withheld` are read, and `rule_notes` (React appends them) is
  not drawn.
- A row's fields are drawn in the order the route sends them, but the goldens' one JSON form sorts a row's keys. The page tests
  therefore see them sorted, and the order is not proven.
- A reason over 2,000 characters is refused as the unknown path's page (the route's bound). This is untested, and a person would be
  better served by an error summary.

## What was not done

- The Studio's runs page linking here (IS5d's). Nothing in `apps/workspace`. No Default-tree page.

## Questions

None of the owner's kind. Judgments recorded:
1. The page module now answers `POST` (for held rows alone; any other `POST` to `/rules` is the unknown path's page). The scenario's
   module check was moved with it, and its plant is now a `PUT`.
2. A source above the releaser's clearance is said in the page's own sentence (the brief listed only the level's and role's refusals).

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

**Its own checks, after this part's fixes:** `held-rows.test.ts` 12/12 after the fix, and the held goldens' checks.

**Reads by an event's end (the analytics store's leak, fixed in the next release):** none. **Not held.**

**Findings.** Each is sorted into one of four kinds:
1. a fault in behaviour;
2. a security or access finding;
3. a gap in a test;
4. a question for the owner.

Each fix was shown red at its real call site first.

- **Kind 1, fixed:**
  - `?problem=constructor` (and any other key an object has of its own) drew a function's source in the page's alert
    paragraph, at `heldRows.ts:124`.
  - Now only the page's own messages are looked up.
  - Red first in RU27, which now also checks `__proto__`, `toString` and `hasOwnProperty`.
- **Kind 1, open:**
  - Any 409 is drawn as the composite case's sentence (`heldRows.ts:183`). A drawn case answers 409 `drawn_not_loaded`
    (`app.py:10794-10800`), and would be told it is a case of several datasets. The fix is to match on `composite_read_only`
    and give the drawn case its own sentence; that sentence is the owner's to word.
  - The message after a decision is rebuilt from the address (`done=released&links=N`), so a link can show any count.
- **Kind 2: none.** The ids posted are checked against a fresh read before anything is sent (`problem=moved`).
- **Kind 3:**
  - `held_routes._may_read` compares the classification rank alone. The real store also filters on the full marking and the
    dataset reach (`held_rows.py:202-207`).
  - The decision stand-in skips rows it cannot read, where the real `decide_for_reader` refuses the whole decision
    (`held_rows.py:304-305`). So the 404 a person meets after a race is not tested.
  - The recipe stand-in ignores the principal.
  - RU36 was never shown red.
  - Cancel, the error summary's link and the Held rows link are not followed by keyboard.
- **Kind 4:** **RUL-Q5:** the raw source row is drawn (a payer's name, amounts), as React and the brief do. Under rule 7,
  should a column that may hold a source-system key be left out?
