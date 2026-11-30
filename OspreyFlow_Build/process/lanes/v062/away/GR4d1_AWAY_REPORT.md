# GR4d1 — Trends as a GOV.UK page: read, delete, add to a pack: away report

An away build session on the server's build account, 29 November 2026, on the owner's word of that morning. This session resumed after a
restart at RM2a2. Branch `away/GR4d1`, cut from `away/RM2a1`. Brief:
`drafts/reports-alerts:…/drafts_2026-11-28/reports_alerts/GR4d1.md`, its questions (a).

## What was built

`/reports/trends` (`apps/pages/server/trends.ts`, `tree-govuk/trends.njk`, `server/views/trendsWords.ts`) has a new FUNCTIONS row,
`reports-trends` ("Reports: trends, built, previewed, saved, read and deleted", slice GR4). Its route stays empty until GR4d2. The path is
in the route list and the page is in `pageList.ts`. The Reports places' "Trends" link (GR3c's `reportsNav.ts`) now resolves, because the
page is served.

1. **"Saved trends":** `GET …/trends`, each trend's title a link to `&trend=<id>`, in the order sent. React's tag "Uses link types outside
   this case's domain models" sits beside one so flagged. With none, React's "No trends are saved in this case yet."
2. **One trend:** the list (for its title and its `outside_case_domains`), then `GET …/trends/{id}/figures`, drawn by trends shown
   together's own `trendView`. That is the sentence, the period, the day counted, "Marking: …", the plain SVG chart and the table of the
   same figures. `packTrendsWords.ts`'s `isFigures` is now exported for it.
   - A trend outside the case's domain models gets the brief's sentence.
   - A 409 `limit_exceeded` is words naming the limit ("Calls by caller would draw 13 series, more than the 12 a trend can show, so
     nothing is drawn."), with no chart and no table (rule 2).
3. **Delete** (drawn for `run_analysis`): a link to `&delete=1`, a confirmation page ("Delete the trend Ferry crossings? Packs that hold it
   keep the figures they were given.", Q1 (a)), then a POST that sends one `DELETE`, and a 303 to the list with "The trend is deleted."
4. **Add to pack** (drawn for `record_assessment`): the case's packs (`GET …/packs`) as radios and the button. It sends exactly
   `{"kind": "trend", "trend_id"}`, then a 303 to `/packs?case=…&pack=…`. With no pack: "Create a pack in the Packs place to add this trend
   to it." and a link to `/packs?case=…`. React says "Packs tab"; this tree's word is "place".
5. **Refusals:**
   - any refusal of the list or the figures is the unknown path's page;
   - the route's 403 **for the level** is the page's own sentence (Q2 (a)): "Only an editor of this case can delete a trend." / "…add a
     trend to a pack.";
   - a 403 for a right (`right_required`) is the unknown path's page.

**Goldens:** `trend_routes.py` (new, registered). It runs the real list, figures, delete, packs and add-item routes, with the whole of
`_trend_figures` and `mark_outside_case_domains`. Its stand-ins:
- the trend store's storage;
- **the analytics port's `trend`**, which counts synthetic events as the reader, checks the port's own bounds before counting, and never
  cuts;
- the pack routes' pack store, cases, names and audit.

Eight readers, each world that writes having its own (finding 2).

**Scenario TB** (new) sits directly after Scenario AP and before AM. It has the census sentences ("Drawn, by field name" and "Left out, by
field name") and TB1 to TB16. `test_govuk_trends_scenario.py` is new.

**Row-count pins:** every check that pinned 54 rows now pins 55 (RM4a's own set of files, moved the same way), and
`test_pages_setting.py` counts `/reports/trends` in the route list.

## Red, then green

- Page test, red (`d246_ns.sh npx vitest run --root apps/pages test/govuk/trends.test.ts`): **12 failed, 4 passed**. TB10, TB12, TB14
  and TB16 passed vacuously while the path was not served (a 404, a 403 token refusal, no page to draw a field on).
- Green:
  - `trends.test.ts` **16/16**;
  - keyboard `trends.spec.ts` **3/3**;
  - `test_govuk_trends_scenario.py` **27/27**, each plant red.
- **The fuller run found the page's own effect on three earlier tests** (finding 6), fixed and rerun green:
  - `packs.test.ts` **PK15** and `keyboard/packs.spec.ts`: the places now hold "Trends";
  - `reports-figures-more.test.ts` **AM17**: the place drawn once its page is listed;
  - `server/foundation.test.ts`'s pin of 54 rows, now 55.
  `packs.test.ts`, `reports-figures-more.test.ts`, `foundation.test.ts` and `case-views.test.ts` rerun: **89 of 90**, the one the
  pre-existing traversal probe. `keyboard/packs.spec.ts` **13/13**.
- The fuller run otherwise:
  - pages suite 1,440 of 1,446 before those fixes. The other failures were the two pre-existing traversal probes and
    `case-views.test.ts` CS61, which timed out under load and passes alone.
  - lint, typecheck, no-React and ruff clean;
  - pytest (all of `tests/glass_trees` and the brief's list) **2,554 passed, 24 skipped**;
  - `design-check` exit 0.

## Review against the brief (as the line's verifier would)

| Point | Finding |
| --- | --- |
| Each acceptance case has a test | 1 → TB1; 2 → TB2; 3 → TB3 (each bar against its table figure); 4 → TB4; 5 → TB5 (and its absence on a trend inside); 6 → TB6; 7 → TB7; 8 → TB8; 9 → TB9 (4 against 5 events, OFFICIAL against SECRET); 10 → TB10 (eight refusals, byte for byte); 11 → TB11; 12 → TB12; 13 → TB13 (each of `definition`, `result`, `as_of`, `window_start`, and the list's `id` and `title`, removed in turn); 14 → TB14 and the census check; 15 → TB15, TK1 to TK3; 16 → TB16. |
| A test proves the real call site | The figures are the real `_trend_figures`; only the analytics port's storage stands in, as the reader. The 409 is the real handler over the port's real `TrendLimitExceeded`. The level's 403 is the real `InvestigationEditorDep` over the case stand-in. |
| Every read has an access-control case | List and figures: TB9 and TB10. Packs: drawn only for `record_assessment`; the add route's own 403 is TB11. Delete: TB11. Token: TB12. |
| A refused read is the 404 page byte for byte | TB10 compares each refusal with `/nothing-is-served-here`, the token and nonce masked. |
| A hidden item and a missing item answer alike | A trend not in the case and another case's trend give the same page (TB10). A SECRET event is simply absent from the OFFICIAL count (TB9). |
| Citations moved | `app.py`: the list :19738 → **:19783**; the figures :19753 → **:19798**; delete :19782 → **:19827**; the limit handler about :19823-19826 → **:19869**; the packs list :19927 holds; add item :20002 holds. `trends.py`: `outside_case_domains` :60-63 → **:63**; `TrendFigures` :92-100 holds; `TrendLimitExceededBody` :107-112 holds. `TrendsTab.tsx` :259, :260, :429, :432 and :433 hold. |
| New folder-walking test | None. A scan row is proposed for the new check (`scan_rows/GR4d1.tsv`). |
| Fixed port | None. |
| Scenario placement | TB is a new section directly after AP and before AM (the check's placement case, and its plant, red). |

**Findings and fixes**
1. **Nunjucks reserves `none`** (as in RM3a). The words key is `noTrends`.
2. **One golden reader per writing world.** The golden Conduit answers a reader's request from any of their files, so the PACKS read of
   `trends-nopack` and `trends-add` would clash under one reader. They are `trend-adder`, `trend-nopack` and `trend-deleter`.
3. **Two plants did not bite at first:**
   - the quoted empty sentence appeared in TB2's behaviour cell before its citation;
   - "a 404 with the very same page…" appeared in TB10 as well as the prose.
   The plant now anchors on the citation itself, and TB10 is reworded. Both are red now.
4. **TK3 lands on the pack's own page.** That page reads the pack routes, which this golden set does not answer, so TK3 lets misses under
   `/packs/pack-trends-target` through and asserts the add's POST and the landing address. A gap: the landing page itself is the Packs
   page's to test.
6. **The Reports places now draw "Trends"** for a holder of `run_analysis`, because GR3c's navigation draws a place once its page is in
   the page list. PK15's and the packs keyboard spec's tab orders gain "a: Trends". AM17's page-list-decided case gains the Trends place
   (conditional, as its Packs and Published are). `foundation.test.ts` pins 55 rows.
7. The new scenario check was written with the scenario, after the page test was shown red (12 failed, 4 passed). Its plants are each
   red.

## Gaps in a test (listed, not built)

- A 409 for periods (rather than series) has no golden. The port's period bound of 104 weeks is out of reach of a 104-week definition.
- An alert trend (`source: "alerts"`) is not in the world.
- With more than one pack, the radio order is not pinned against the route's order.
- TB16 checks the three GET pages, not the 4xx pages.

## What was not done

Building, previewing and saving a trend (GR4d2).

## Questions

None of the owner's kind.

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

**Its own checks, after this part's fixes:** `trends.test.ts` 16/16, and the trends goldens' checks.

**Reads by an event's end (the analytics store's leak, fixed in the next release):** none.
- A saved trend reads `GET …/trends/{id}/figures`, which goes to the analytics port's `trend` (or `alert_trend`).
- Its series are by event type or by a declared categorical property (`trends.py:283-284`), never by an end.
- It reads none of cross-filter, histogram or first-seen. **Not held.** RUL-Q15 has the one way in.

**Findings.** Each is sorted into one of four kinds:
1. a fault in behaviour;
2. a security or access finding;
3. a gap in a test;
4. a question for the owner.

Each fix was shown red at its real call site first.

- **Kind 1: none.**
- **Kind 2: none.** Delete and Add to pack are drawn by rights, and refused by the route in the page's words.
- **Kind 3:**
  - There is no browser walk with scripts off: TB16 checks the page's markup alone.
  - TK1 to TK3 move by `.focus()`.
  - The trends stand-in (`trend_routes.py`, `Events.trend`) ignores value filters, the measure and the interval, and
    models clearance alone.
- **Kind 4:** **RUL-Q15:** the adapter's `_field_expression` maps a property named `source_id` or `target_id` to the
  event's end column (`analytics_duckdb/adapter.py:82-97`). If an ontology declared such a property, a trend would group
  by an end. The options:
  - (a) the Conduit refuses those names in a trend;
  - (b) leave it.

  I recommend (a).
