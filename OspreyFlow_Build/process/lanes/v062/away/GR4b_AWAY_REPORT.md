# GR4b away report: arranging the trends shown together (Move up and Move down)

Away build session, 28 November 2026 (night), on the server's build account, branch `away/GR4b` (cut from `origin/main` at
`f9d29fb81`, then `git merge --no-edit away/GR3c` at the owner's exception: `a6c04fd0a`). Brief:
`drafts/reports-alerts:…/drafts_2026-11-28/reports_alerts/GR4b.md`, read with its 25 November draft
(`slices/drafts_2026-11-25/GR4b.md`); every question built as (a), the owner's ruling of 26 November. GOV.UK page only. Nothing
pushed, nothing merged into main. Tests were run only through `~/osprey-d246/d246_ns.sh` (nice 19), in this worktree's own
environment (`REPO=~/away-reports2 bash d246_env.sh`).

## What was built

- **The page** (`apps/pages/server/packTrends.ts`, `views/packTrendsWords.ts`, `tree-govuk/pack-trends.njk`): `/packs/trends`
  answers `GET` and `POST` (Q7 (a)). On the working pack (Q3 (a)) each trend's section ends with a form: "Move 'title' up" and
  "Move 'title' down" (Q1 (a)), the first trend with no move up and the last with no move down. A post reads the working pack
  again as the person; if the trends' order is not the order the form carries, nothing is sent and the page comes back with "This
  pack's order was changed while you had it open. Here it is now." (Q4 (a)); otherwise the trend is swapped with the next trend and
  **every item the reader was sent, of every kind**, goes to `PUT …/packs/{pack_id}/order` in that order (Q2 (a)), then `303` to
  the page at `#pack-trend-N`. The route's 422 (its own set check or the store's) is the same sentence (Q6 (a)); its 403 is "Only
  an editor of this case can change the order." with a link back (Q5 (a)); a 404, a refused re-read, an item that is not one of the
  pack's trends, or a move with nothing to swap with is the unknown path's page and sends nothing; a failed write is a 502, a 401
  the ended-session words.
- **The row closes**: `reports-trends-shown-together` carries TS1 to TS32 and `route: "/packs/trends"` (slice `GR4a, GR4b`).
- **Scenario TS16 to TS32** in `spec/08_ACCEPTANCE_SCENARIOS.md`, directly after TS15 and before "What each is read from", plus an
  "Arranging" paragraph; TS11 (the moves are the one form in the main landmark), TS14 and the section's closing sentence (the row
  and its route) read again for the moves. Rows TS16 to TS32 are the brief's cases 1 to 17 (see the table in
  `test_govuk_pack_trends_scenario.py`'s `CASES`).
- **The pack routes' goldens** (`tests/glass_trees/page_goldens/pack_routes.py`, registered as `pack-routes`; 9 goldens under
  `apps/pages/test/goldens/pack-routes/`): the real `read_pack`, `reorder_pack` and `read_published_pack` run in process over seven
  worlds (order, withheld, changed, race, viewer, published, missing), the store stood in for by `MemoryPacks`, which answers as the
  reader (`item_visible`) and orders with the real `packs.reorder_visible`. `shapes.Ask` gained `json` (a write's body) and
  `shapes.Happen` (another person's write between two asks).
- **The golden Conduit** (`test/support/goldenConduit.ts`) answers a write only with the body the route was sent, and treats each
  golden file as a sequence: a read after a write is answered with the route's own read after it. `next` can name a method.
  `Seen` records the body.
- **Tests**: `test/govuk/pack-trends-order.test.ts` (17 cases, TS16 to TS32); keyboard `TK4` to `TK6` and scripts-off `TO3` in the
  existing specs, a case per button (rule 13), over the goldens (`packTrendsServer.ts`'s `withOrderTrends`);
  `test_page_goldens.py` gained the pack routes' drift, leak (rule 4), store-order and clock checks, each shown red.
- **Existing cases read again**: `pack-trends.test.ts` TS8 (census: `PackItem.id` stays "left out" of what is drawn and is
  compared without the move form's hidden values, `SENT_NOT_DRAWN`), TS10 (methods), TS11 (the moves are stops), TS14 and TS15
  (the row's route; the plants follow the code).

## Red, then green

Red (the page test written first, before any page code; `bec3fda40`):

```
× TS16 … × TS21, ✓ TS22, × TS23, ✓ TS24, × TS25 … × TS32
Failed Tests 15   (TS19: expected 404 to be 303; TS27: expected [] to have a length of 3 but got +0;
                   TS31: expected '    name: "Reports: trends shown toge…' to match /route: "\/packs\/trends"/)
```

TS22 (no anti-forgery token) and TS24 (no form on a published version) were green before the page code, as guards should be: the
page service already refused the post, and the read-only page drew no form. Their planted faults are in TS32.

The scenario test was red on the merged base already (8 failed: `the reports-figures row is not slice GR3a's …`, see finding 1),
and with TS16 onward written its ids and both page tests are held in step.

Green (after the page; final runs at `c12b51e26`):

```
vitest test/govuk/pack-trends-order.test.ts pack-trends.test.ts pack-trends-negative.test.ts   41 passed (41)
playwright keyboard/pack-trends scripts-off/pack-trends                                         9 passed (11.8s)
npm test --workspace apps/pages                    1250 passed, 2 failed (finding 6: the two traversal probes, the server's own)
npm run lint                                       clean
npm run typecheck                                  clean
node scripts/no_react_check.mjs                    PASS (315 resolved packages, 280 source files, 111 modules reached, 0 bundle files)
pytest tests/glass_trees + test_ui_words_check + test_copy_says_no_client + test_doc_citations_check + harness/test_pages_setting
                                                   2328 passed, 24 skipped
ruff check .                                       All checks passed!
make -C OspreyFlow_Build design-check              passed (skipped 2, cancelled 0)
```

## Choices made inside the (a) answers (not questions)

1. **The form carries ids.** The draft's Q1 (a) names "the trend's item id" and case 8 "an item id from another pack", so the move
   form's hidden fields carry the trend's item id and the trends' ids in the order seen. No id is ever drawn (rule 7 on these pages
   is about what a person is shown); the census proves changing `PackItem.id` changes no word and nothing but those hidden values.
2. **A change seen, and the 422, are a `303` with a once-only notice** (as the boards page's deletion notice), so the page shows
   "Here it is now" from a fresh read without a second read inside the post (case 10: one read and one write per move).
3. **The failed write's words.** The draft said the 502 page says "the order was not changed". A timeout or a 5xx after the store
   wrote cannot tell, so the page says "The order could not be changed just now. Open the trends again to see the pack as it is,
   then try again." (TS26 says why). Change the sentence in `packTrendsWords.ts` if the owner prefers the draft's.

## What was not done

- The existing `pack-trends.test.ts` cases stay on the hand-written `packsConduit.ts` (the brief's out-of-scope: a later golden part,
  proposed GR4e).
- `graphify update .` was not run (no graph in this worktree).
- No scan-map row was written (the conductor's): `pack-trends-order.test.ts` is a new page test, and `test_page_goldens.py` now also
  walks `apps/pages/test/goldens/pack-routes/`.

## Findings

1. **GR3c left six scenario files red** (its report's addendum, `ba4bc1c40`, names five and plans to merge GR3c with GR3d as one train). GR3c emptied `reports-figures`' route (O1 (a)) but the route pins in
   `test_govuk_pack_trends_scenario.py`, `test_govuk_admin_people_scenario.py`, `test_govuk_alert_queue_scenario.py`,
   `test_govuk_boards_scenario.py`, `test_govuk_cases_scenario.py` and `test_govuk_document_scenario.py` still required
   `["/help", "/reports"]`. GR4b's own route breaks the same pins again, so each now checks what holds for every row (Help keeps its
   route; in the alert queue's and Help's files, every routed row's path is in the route list, I8) instead of pinning the whole list;
   each file's own plants still go red (`c12b51e26`). `test_tree_parity.py`'s pin now names both routed rows.
2. **A citation in the brief does not hold.** "`services/api/packs.py:699` refuses 'the draft changed while it was being
   reordered'" is `PackStore.set_order`, which the order route does not call. The store's refusal on the route's path is
   `PackStore.reorder_visible` → the pure `reorder_visible`'s `ValueError` ("the new order must name each item you can see exactly
   once"), raised when an item lands between the route's own read and the store's locked read. TS30 and the `race` world are built
   on that real path. (`set_order` looks unused by any route; not touched.)
3. **FastAPI copies a dependency override's default arguments per request.** `lambda s=store: s` gave each request a fresh copy of
   the world (the move was lost before the next read). `pack_routes.py` hands its stand-ins over with `_giving(value)`. The report
   route's goldens use the same lambda form for the principal, where a copy is harmless; noted for anyone adding a stateful world.
4. **Two lines of defence measured.** A leak planted only in the store stand-in's read is still withheld by the route's own second
   check (`packs.readable`); the leak check is therefore planted at `packs.item_visible`, which both ask.
5. The golden Conduit's sequence rule is per golden file; two worlds of one reader must use different pack ids (they do).
6. **Two vitest cases fail on this server regardless of this part**: `test/server/assetsTraversal.test.ts` and
   `test/server/foundation.test.ts`'s traversal probes (`expected [] to include '..%2f…'`), the same two as in
   `~/osprey-d246/gg5a-checks1.log`; nothing under `test/server` or `server/` other than the page and its words changed here.

## Questions

None of the owner's kind. No key, credential, permission or decision record was touched; no diff for the owner.

## Commits on `away/GR4b`

`a6c04fd0a` (merge of `away/GR3c`), `3265f5a24`, `bec3fda40`, `4897c0bdc`, the Playwright cases, `84c23a477`, the goldens
checks, `c12b51e26`, and this report.

## Catch-up, 29 November 2026

A catch-up and self-review session on the server's build account (the owner's word of 29 November 2026).

**For the owner (words a user sees; not decided here).** This report's choice 3 changed the brief's failed-write
sentence.
- **The draft's:** "the order was not changed".
- **The page's:** "The order could not be changed just now. Open the trends again to see the pack as it is, then try
  again." It says this because a timeout or a 5xx after the store wrote cannot tell whether the order changed.
- **Recommendation:** keep the page's sentence. It never claims what the page cannot know.

**Level with main at `ac0fb1d5e`.** This branch was cut later than the others, at `f9d29fb81`, and already held an
early GR3c. I merged `away/GR3c`, which holds main, GR3b1, GR3b2 and GR3c with their catch-ups.

**Conflicts, in six scenario files' route checks.** GR3c's catch-up had narrowed the whole-route-list pins, while this
part had already removed them: each page's own scenario says which rows carry a route, and Help keeps its. That is the
line's rule and the better fix, so **this part's form is kept** in all six.
- GR3c's catch-up "a second row given a route" plants tested the removed check, so I dropped them.
- The alert queue's own plant ("not in the route list", I8) stays.

**Tests and checks.** All run through `~/osprey-d246/d246_ns.sh` at nice 19, with `REPO=~/away-cu-reports`.

| Run | Result |
| --- | --- |
| vitest `pack-trends-order`, `pack-trends`, `pack-trends-negative`, `reports-figures-more` and `alert-monitoring` | 212/212 |
| `pytest tests/glass_trees/` (whole folder), `test_pages_setting.py`, the citation test and the two word tests | 2,378 passed, 24 skipped |
| Playwright `keyboard/` and `scripts-off/` | 54/54 |
| `npm run lint`, `npm run typecheck` | both exit 0 |
| `scripts.page_goldens --check` | `me-rights`, `pack-routes`, `report-feed` and `report-route` as they answer now |
| citation-check | every cited path exists |
| ui-words-check | exit 0 |
| design-check | exit 0 |
| route-coverage-check | no new drift |
| test-file-coverage-check | no new drift |

**Findings and fixes.**

1. **TS23's refused moves were held to a 404, not to the page.** TS23 says a refused move "gets the unknown path's page",
   but its cases checked only the status and that nothing was sent. The refusals are: no level, a pack not in the case,
   and another pack's item.
   - **Fixed:** each is now compared with the unknown path's page, byte for byte except for the token and the nonce.
   - **Red first, at the real call site:** `packTrends.ts`'s `notFound` was rendered under another title. That passed
     every earlier case and failed this one. After restoring, 17/17.

**Reviewed and found right:**
- TS16 to TS32 sit directly after TS15 and before "What each is read from".
- The leak plant sits at `packs.item_visible`, which both of the route's checks ask (this report's finding 4).
- **The scan row.** The report says none was written. `test_page_goldens.py`'s walk of `apps/pages/test/goldens/pack-routes/`
  is already covered by GR3b2's row, which walks every `.ts` under `apps/pages/test/` and `goldens/` beneath it. No new
  row is needed.

**Still open:**
- The owner's question above.
- **The line, when GR4b and RM1d1 meet:** both changed `goldenConduit.ts` the same way (a write's body in the key; a
  golden file read as a sequence). The two forms must be reconciled.
- The existing `pack-trends.test.ts` cases are still on `packsConduit.ts`: GR4e's, as the report says.

### The unit review (REP1), 30 November 2026

- **Level with `origin/main` at `d0027a2a4`**, in `catchup/reports-rv`, with all 16 parts of the unit (tips `away/GR6b`,
  `away/RM1e` and `away/GR6a1`) merged together for the first time.
- **Tests**, through `~/osprey-d246/d246_ns.sh` at nice 19: all of `tests/glass_trees` 2,230 passed, 24 skipped; the page service's vitest 1,729 of 1,734 (the 5 are not this unit's: CS61, GV3 and GV19 time out under load in files the unit does not touch and pass alone, 125/125 with the unit's own reports files; the two traversal probes, `foundation.test.ts` and `assetsTraversal.test.ts`, are red on main too); Playwright `keyboard/` and `scripts-off/` 187/187; `test_pages_setting.py` 555 passed; lint, typecheck and `scripts.page_goldens --check` exit 0; design, UI words, route coverage, citation and test-file coverage checks exit 0.
- **Fixed here:** `goldenConduit.ts`: joined with RM1d1's as the rules unit's review joined them (see RM1d1). The route checks keep GR4b's form: no whole-list pin, and Help keeps its route.
