# GG4f3: away report (*Promote…* from a board, and *Promotions from this board*, GOV.UK tree)

Away round (D246; the owner's word D295, 28 November 2026). Branch `away/GG4f3`, cut from `away/GG4f2`. Not pushed, not
merged. Built from `slices/GG4f3.md`: the owner's standing (a) (D274), and his ruling on question 8b, that the page never
names the deployment's highest marking. No question was the owner's kind.

## What was built

- ***Promotions from this board*, for every reader of the board.** The board reads `GET .../boards/{id}/promotions` once and
  shows a table in the route's order, one row per promotion:
  - what it added (the shared `addsInWords`);
  - its status (the shared `STATUS_WORDS`);
  - the dataset;
  - when it was proposed.

  Who proposed or reviewed it, its reason, its revert command and every id are never drawn. With none, the board says
  "Nothing has been promoted from this board yet.". A promotion above the reader's clearance is not listed (the route's own
  query; the fixture models it).
- ***Promote…*, where the board says `may_promote`, opens the sheet at `&promote=1`.** It reads the board and
  `GET .../promotion-sheet` once each, and shows:
  - each item as a GOV.UK checkbox, labelled "Item: Tall man (Person, OFFICIAL)" (the React sheet's words). Items are ticked
    at the start by the shared `startingTicks`; an item with a problem is unticked and disabled, with "Cannot go: …" beside
    it;
  - the links, pictures and match decisions that follow their items, under "Goes with its items" with no box;
  - the checks as a summary list ("Passed" / "Not passed" and their words);
  - the warnings in a GOV.UK warning text;
  - how it will be recorded;
  - when a match decision goes, "A Same that goes into the dataset is read by every case that reads it.";
  - the button "Promote" or "Send for review".
- **The post** sends exactly `{"item_ids": [<ticked>]}`. More than 500 ticked, or none, is said before anything is sent.
  Then `303` to the board, whose banner reads from the answer's `status` ("Promoted into Port records." or "Sent for review
  into Port records."), adds "What went: 1 item and 2 links.", and lists **every** item left out with its reason.
- **Refusals.** `refused`, `nothing_to_promote_into`, `check_failed` and `nothing_goes` are the route's own words, with the
  ticks kept on the redrawn sheet. A 403 for the right, the Author level or the board's creator, and a 404, get the board's
  404 page.
- **The deployment's highest marking is never named.** `unnamed()` rewrites "above this deployment's highest marking, X" and
  "above this deployment's highest, X" to "above the highest marking this deployment holds" in every route word the page
  shows. The write-side refusal is the page's own sentence. BD88 plants the name to show the check red.

Files:

- `server/boardsPromote.ts` (new), `server/boards.ts`, and `server/views/boardsWords.ts`, which imports `STATUS_WORDS`,
  `addsInWords` and `startingTicks` from the shared package and writes none of them again.
- `server/types/glassShared.d.ts`: the build's declaration of the three, held to the package's own types by
  `PROMOTION_STUB_CONFORMS_TO_THE_PACKAGE` in the test.
- `server/boardsDraw.ts`: the session banner gains `more` and `list`.
- `tree-govuk/boards.njk`, `FUNCTIONS.yaml` (BD1 to BD93), and `spec/08` (BD78 to BD93, plus a paragraph and the census
  sentences).
- Tests: `test/govuk/boards-promote.test.ts` (new), and `boardsConduit.ts`, which gains the three routes in the routes'
  order. That order is `_PROMOTES`, then the Author level (`editorCases`), the body, the board and its creator, then
  `promote`'s order. A loaded end counts as already in the dataset, and `may_promote` is now the routes' own check rather
  than a constant `false`. Also `keyboard/boards.spec.ts` BK13 and `scripts-off/boards.spec.ts` BO7.

## Red, then green (through `~/osprey-d246/d246_ns.sh`)

- **Scenario test, red** (`fd33e5784`). The first reasons: "BD78 names boards-promote.test.ts but no case of it is titled
  BD78", and "the page's census has no line for PromotionSheet".
- **Acceptance test, red on GG4f2's page** (`a14a4c0bc`): 15 of 17 fail. BD92 (the fixture's own order) and one BD93
  helper case pass by construction.
- **BK13 and BO7, red on GG4f2's page.** Run in the throwaway worktree at `away/GG4f2`, both failed.
- **Green** (`6c1c71d21`), with the brief's whole check list (`~/boards-tmp/checks.sh` through d246):
  - pytest: 893 passed;
  - lint, typecheck, `no_react_check` and ruff: clean;
  - keyboard and scripts-off: 20 passed;
  - vitest: 1227 passed, and the same two environment probes red (`assetsTraversal`, `foundation`). Both are red on the
    untouched base too (GG4d's report).

## The questions, and what was chosen (standing (a))

1. **Scope:** the sheet, the promotion, and the list. Review and revert are the Studio's.
2. **Where:** `&promote=1` on the board's page; the list is a part of the board.
3. **Ticks:** GOV.UK checkboxes from `startingTicks`. An item with a problem is disabled, and is no stop (BD91). What
   follows has no box.
4. **Warnings and a Same:** the warnings as sent, and the fixed sentence when a match decision without a problem is on the
   sheet. The page shows it before the post, so it cannot know exactly what goes; it uses the sheet's own items.
5. **After promoting:** the banner from the answer's `status`, what went, and every item left out.
6. **Who proposed and reviewed:** not shown.
7. **The revert command and ids:** never shown.
8. **Refusals:** the route's words, which are written for the person.
   **8b (ruled):** never the deployment's highest marking (above).
9. **More than 500:** said before sending, with the count ("(501 ticked)").

**Found while building, decided on the brief's word:**

- **`may_promote` is now drawn.** It offers *Promote…*, so it moves from GG4a's "left out" to drawn, in the census and in
  the scenario's sentence. GG4a's BD12 shows it changes the page.
- **The dataset's highest marking is left out.** The sheet's `highest_marking` is not drawn. The checks already say it in
  words, and the GG4j ruling keeps a refusal to the capped ceiling.

**The earlier parts' tests, moved where GG4f3 changes the board itself:**

- the board's sixth read (`/promotions`) in GG4a BD9, GG4c BD22, GG4d BD32 and GG4f1 BD58;
- GG4a BD14's one more second-level heading;
- two scenario-test plants moved to their anchors' new places.

## What the Mac's verifier should look at first

1. `unnamed()` in `boardsWords.ts`. It is a pattern over the route's two phrasings (`promotions.py:211`,
   `services/ingest/ceiling.py`). If the Conduit ever words the deployment's ceiling differently, the page would say it.
   A Conduit-side guarantee (the route never naming it to a reader) would be sturdier; that is a backlog question for the
   owner, and nothing here depends on it.
2. `promotePost`: the body is the ticked ids alone (BD80, with its BD93 plant), and the 500 limit comes before any call
   (BD86).
3. `promotedSaid`: the banner comes from the answer's `status`, never the policy (BD81).
4. The build's declaration file (`glassShared.d.ts`) and its conformance tuple in `boards-promote.test.ts`.

## Catch-up, 29 November 2026

Unit BRD1's review, done on 30 November 2026 on branch `catchup/boards`. The branch is **level with origin/main `dfd946fe4`**. It holds `away/GG4f3` and so this part.

- **Renumbered.** GG4e1 (on main) had taken BD48–BD55, so this stream's rows moved up by 8, to BD56–BD101. This part's rows are now BD86–BD101 (`boards-promote.test.ts`). The numbers in this report above are the old ones: add 8 to any number of BD48 or above.
- **Tests run**, through `d246_ns.sh` at nice 19:
  - the pages vitest suite: every boards file green (two flaky cases outside the unit, green alone);
  - all of `tests/glass_trees`: 2,068 passed;
  - lint, typecheck and the build checks: green;
  - the GOV.UK Playwright suite: 230 passed;
  - the CSP Playwright suite: Chromium all green; WebKit cannot launch on this host.
- **Fixed** (for the whole unit):
  - the merge's eight conflicts (`cbe7005ca`);
  - `conduit.ts`'s deadline call typed for the raw body (`947db2225`);
  - two scenario plants at moved anchors (`947db2225`);
  - GG4e1's picture test, now expecting the board's six reads (`ce1b4a2cd`).

  `may_promote` is drawn in the census beside GG4e1's `layout`, and the plant that used `may_promote` as a left-out field now uses `ceiling`.
- `BRD1_UNIT_REPORT.md` has the rest.
