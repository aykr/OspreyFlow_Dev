# GR5a1 away report: Packs as a GOV.UK page (the list, Create pack, a working pack read by kind)

Away build session, night of 28 November 2026, branch `away/GR5a1`, cut from `away/GR4b` (which carries the owner's `away/GR3c`
merge). Brief: `drafts/reports-alerts:…/reports_alerts/GR5a1.md`; every question built as (a). GOV.UK page only; nothing pushed or
merged into main; tests only through `~/osprey-d246/d246_ns.sh` at nice 19.

## What was built

- **The page** `apps/pages/server/packs.ts` (`reports-packs`, `/packs`, GET and POST, GOV.UK tree), `tree-govuk/packs.njk`,
  `server/views/packsWords.ts`:
  - `/packs?case=…`: the case's packs as a table in the order sent (title as a row header and link, last changed, versions), or
    React's "No packs have been made in this case yet."; "Make a pack" with "Title" and "Create pack" for a holder of
    `record_assessment` (`/v1/me/rights`, presentation only, Q3 (a)). The make sends `{"title"}` alone and lands (`303`) on the new
    pack; a title of nothing, spaces alone or over 120 characters gets the GOV.UK error summary before any call (and the route's 422
    the same); a 403 is "Only an editor of this case can make a pack."
  - `/packs?case=…&pack=…` (Q1 (a)): the pack's title, "Marking of this pack: X" from `PackDraft.marking` as sent (Q2 (a)), the
    shared withheld sentence once, each item in the order sent by its kind with its own marking, and a link to Trends shown together.
  - Every refusal of a read is the unknown path's page; 401 the Studio's sign-in words; a failure or an unreadable body "could not be
    read" (502). The Reports places' navigation (GR3c) is drawn above, and now shows "Packs" to a holder of the right.
- **One item reader** `server/views/packItemWords.ts` (as the brief asks), built **on** `packTrendsWords.ts`: a trend is read with
  its `isItem` and drawn with its `trendView` (now exported, unchanged), so pack-trends' tests stayed green without a line changed
  for this part. The other kinds are read strictly against the generated types. An alert says what the shared package says
  (`alertLine`, `alertStatusSentence`, `alertMatchSentence`, `alertEntityWords`, `alertEvidence`; declared for the pages build in
  `server/types/glassShared.d.ts`). No id is drawn (Q4 (a)).
- **The row** `reports-packs` in `FUNCTIONS.yaml` (scenario PK1 to PK17, route empty, GR5a1); `/packs` in `routes.yaml` and the page
  in `pageList.ts`, each on a line of its own at the end (the union-merge rules of hand-back 66).
- **Scenario PK** in `spec/08`, directly after Scenario C and before DM, and `tests/glass_trees/test_govuk_packs_scenario.py` (new;
  29 cases, 18 of them plants).
- **Goldens**: the `pack-routes` module gained the Packs worlds (`list`, `empty`, `create`, `kinds`, `other-case`, and `me`, each
  reader's rights). The store stand-in lists, makes (the real `new_id` numbered per world, so a golden is the same bytes alone or in
  a run) and reports versions; the graph stand-in holds nodes visible by handling as the reader; the alert store stand-in holds the
  kinds world's one alert. A pack of six items: a note, an inferred alert, a SECRET note, a trend, an entity, an assessment.
- **Tests**: `test/govuk/packs.test.ts` (PK1 to PK17, with a field census over nine generated types and a strict-reader case per
  required field); `keyboard/packs.spec.ts` (PKK1 to PKK3: the tab order, a pack opened, a pack made, by keyboard alone) and
  `scripts-off/packs.spec.ts` (PKO1).

## Red, then green

Red (`b9a213936`, the page test before the page):

```
Tests  14 failed | 3 passed (17)      (PK8, PK11, PK14 green: /packs answered 404 and 403 and the trends module was untouched,
                                       which is what those guards ask; their plants are in PK17)
```

Green (final run on `ee9b7c613`, then the plant fix `8c2172691`):

```
vitest packs.test.ts                                   17 passed
npm test --workspace apps/pages                        1267 passed, 2 failed (the two traversal probes: GR4b report, finding 6)
npm run lint / npm run typecheck                       clean / clean
node scripts/no_react_check.mjs                        PASS (315 resolved packages, 286 source files, 111 modules reached, 0 bundle files)
playwright keyboard/ scripts-off/ (whole GOV.UK set)   54 passed
pytest tests/glass_trees + the four named gate files   2351 passed, 24 skipped; then the 4 plant cases below fixed: 55 passed
ruff check . (Core)                                    All checks passed!
make design-check                                      pass 31, fail 0
```

One vitest file (`test/server/sign-in-events.test.ts`, "down: the sign-in is a sign-in…") failed once in a full run and passed 30
of 30 alone: a timing case under load, not this part's.

## Changes outside the page, each forced by a pin (each says so in its file)

- `FUNCTIONS.yaml` now has 51 rows: the count pins in `test_functions_yaml.py`, `test_tree_parity.py`,
  `test_govuk_{pack_trends,help,admin_people,alert_queue}_scenario.py` and `test/server/foundation.test.ts` say 51.
- `reports-figures-more.test.ts` (GR3c, AM17) stood in a placeholder page at `/packs`; two pages at one path cannot start, so a
  placeholder now steps aside for a real page, and the expected places follow the page list.
- `test_govuk_help_scenario.py` and `test_govuk_admin_people_scenario.py` planted their prose faults on the first occurrence in the
  whole of spec/08; Scenario PK, above theirs, holds the same sentences, so the plants hit PK. Each `_replace` on spec/08 now
  changes its own section (as GR4a's `_in_section` already did).

## Questions and findings

1. **The brief's tag words are refused by a gate.** "Suggested, not confirmed" fails `test_copy_says_no_client.py` and the pages
   word rule ("not confirmed" is the unsettled-copy pattern). Built as a tag "Suggested" beside the shared sentence "Inferred: no one
   has confirmed this match." (PK6). If the owner wants the brief's words, the gate needs an exception (a gate change, so the
   owner's); otherwise none is needed.
2. **The census found `AlertSnapshot.typology` drawn**, through the shared `alertLine`'s typology label, so it is drawn, not left out.
3. The Versions column shows the number of versions ("0"); GR5b draws the versions themselves.
4. No owner's-kind question.

## Not done

- No scan-map row written (the conductor's): `test_govuk_packs_scenario.py` reads named files only.
- `graphify update .` not run.

## Catch-up, 29 November 2026

A catch-up and self-review session on the server's build account (the owner's word of 29 November 2026).

**For the owner (words a user sees and a gate's reach; not decided here).** This is the report's question 1.
- **The brief's words.** The rule-5 tag "Suggested, not confirmed" is refused by `test_copy_says_no_client.py` and the
  pages' word rule.
- **What the page does instead.** It says "Suggested" beside the shared sentence "Inferred: no one has confirmed this
  match." (PK6).
- **What the brief's words would need:** a gate exception. That is a change to a gate, so it is the owner's.
- **Recommendation:** keep the page's words. They say the same thing within the gate.

**Level with main at `ac0fb1d5e`.** I merged `away/GR4b`, which holds main, GR3b1 to GR3c and GR4b with their catch-ups.
The merge was clean: no conflicts.

**Tests and checks.** All run through `~/osprey-d246/d246_ns.sh` at nice 19, with `REPO=~/away-cu-reports`.

| Run | Result |
| --- | --- |
| vitest `packs`, `pack-trends-order`, `pack-trends`, `pack-trends-negative`, `reports-figures-more` and `alert-monitoring` | 229/229 |
| `pytest tests/glass_trees/` (whole folder), `test_pages_setting.py`, the citation test and the two word tests | 2,405 passed, 24 skipped |
| Playwright `keyboard/` and `scripts-off/` | 58/58 |
| `npm run lint`, `npm run typecheck` | both exit 0 |
| `scripts.page_goldens --check` | every route as it answers now |
| citation-check | every cited path exists |
| ui-words-check | exit 0 |
| design-check | exit 0 |
| route-coverage-check | no new drift |
| test-file-coverage-check | no new drift |

**Findings and fixes.**

1. **PK8's refused reads were held to the main landmark's words, not to the page.** PK8 covers another case's pack, a
   missing pack, no level, and no right.
   - **Fixed:** each is now compared with the unknown path's page, byte for byte except for the token and the nonce.
   - **Red first, at the real call site:** `packs.ts`'s `notFound` was rendered under another title, which sits outside
     `<main>`. That passed every earlier case and failed this one. After restoring, 17/17.

**Reviewed and found right:**
- PK sits directly after Scenario C (:668) and before DM (:737).
- The scenario file reads named files only, so no scan row is needed.
- The alert item's rule-5 tag is tested (PK6).
- No id is drawn: the census covers nine generated types.

**Still open:**
- The owner's question above.
- When this chain meets RM1c and GR6b, the FUNCTIONS count pins must take the sum: 50 plus `alert-detail`,
  `reports-data-feeds` and `reports-packs` makes 53, and later rows add to that.

### The unit review (REP1), 30 November 2026

- **Level with `origin/main` at `d0027a2a4`**, in `catchup/reports-rv`, with all 16 parts of the unit (tips `away/GR6b`,
  `away/RM1e` and `away/GR6a1`) merged together for the first time.
- **Tests**, through `~/osprey-d246/d246_ns.sh` at nice 19: all of `tests/glass_trees` 2,230 passed, 24 skipped; the page service's vitest 1,729 of 1,734 (the 5 are not this unit's: CS61, GV3 and GV19 time out under load in files the unit does not touch and pass alone, 125/125 with the unit's own reports files; the two traversal probes, `foundation.test.ts` and `assetsTraversal.test.ts`, are red on main too); Playwright `keyboard/` and `scripts-off/` 187/187; `test_pages_setting.py` 555 passed; lint, typecheck and `scripts.page_goldens --check` exit 0; design, UI words, route coverage, citation and test-file coverage checks exit 0.
- **Fixed here:** PK15 and PKK1 now hold GR6b's Data feeds place after Published.
