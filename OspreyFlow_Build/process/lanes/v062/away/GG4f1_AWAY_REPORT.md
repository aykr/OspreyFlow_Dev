# GG4f1: away report (a board's drawn watches and *Looks like a loaded item*, GOV.UK tree)

Away round (D246; the owner's word D295, 28 November 2026). Branch `away/GG4f1`, cut from `away/GG4d` at `96de65dbb`. Not
pushed, not merged. Built from `slices/GG4f1.md` on the owner's standing (a) (D274). No question was the owner's kind.

## What was built

On GG4a's board page:

- **One render reads** the board, its matches (`GET .../boards/{id}/matches`), the case's drawn watches
  (`GET .../drawn-watches`) and the person's own id (`GET /v1/me`), once each.
- **The drawn items table gains a "Watched" column.** It says "Yes: you are alerted when a load looks like it" when the
  watch's `owner` is the id from `/v1/me`, "Yes" to anyone else, and nothing for an item with no watch. No owner, dataset or
  id is printed.
- ***Looks like a loaded item*** lists each suggestion as the React panel says it ("R. Halloran looks like Rory Halloran (the
  same passport_number, 100%)"), with a grey GOV.UK tag. The panel also carries "More looked alike than are shown here.",
  "Nothing drawn here looks like a loaded item." and the sentence "A suggestion does nothing by itself…".
- **Deciding.** Where the board says `may_draw`, "Same: …" and "Not the same: …" lead to a page that asks first. Its post
  sends one `POST .../matches` with exactly `{"drawn", "loaded", "same"}`, `same` a JSON boolean. Then `303` and a banner
  ("Kept: … Nothing is merged." or "Kept apart: … are not the same.").
- **A part that cannot be read says so**, and the rest of the board is drawn.

New and changed files:

- `server/boardsMatches.ts` (new).
- `server/boards.ts`: the reads and the wiring.
- `server/views/boardsWords.ts`: the words, `MATCH_CENSUS`, `matchesView`, `watchesOf`, `meIdOf` and `withWatches`.
- `tree-govuk/boards.njk`, `FUNCTIONS.yaml` (ids BD1 to BD62), and `spec/08` (BD48 to BD62, plus a paragraph, inside BD).
- Tests: `test/govuk/boards-matches.test.ts` (new); `boardsConduit.ts`, which gains the three routes and their refusals in
  order, Pydantic's lax booleans included; `keyboard/boards.spec.ts` BK11; `scripts-off/boards.spec.ts` BO5; and
  `boardsServer.ts`, which gains one match.

## Red, then green (through `~/osprey-d246/d246_ns.sh`)

- **Scenario test, red** (`49f99cf73`). The first reasons were "BD48 names boards-matches.test.ts but no case of it is
  titled BD48" and "the page's census has no line for MatchSuggestions".
- **Acceptance test, red on GG4d's page** (`93e77caea`):
  `REPO=~/away-boards bash ~/osprey-d246/d246_ns.sh npm exec --workspace apps/pages -- vitest run test/govuk/boards-matches.test.ts`.
  14 of 16 failed. BD56 (the anti-forgery check) and BD61 (the fixture's own order) pass before the build.
- **BK11 and BO5, red on GG4d's page.** Run in the throwaway worktree at `96de65dbb`, both failed.
- **Green** (`301c1068a`), with the brief's whole check list (`~/boards-tmp/checks.sh` through d246):
  - pytest: 888 passed;
  - lint, typecheck, `no_react_check` and ruff: clean;
  - keyboard and scripts-off: 16 passed;
  - vitest: 1194 passed, and **the same two environment probes** red (`assetsTraversal`, `foundation`). Both are red on the
    untouched base too (see GG4d's report).

## The questions, and what was chosen (standing (a))

1. **Scope:** watches and matches. Pictures are GG4f2's and promotion GG4f3's.
2. **Where:** parts of GG4a's board page. There is no new path or row; the decision page is `&decide=same|different&drawn=…&loaded=…`.
3. **Who sees the suggestions:** every reader of the board. The buttons appear only on `may_draw`.
4. **What a suggestion says:** the React sentence and a grey tag. The tag reads **"Suggested, not yet decided"**, not the
   draft's "Suggested, not confirmed", because the repository's copy rule (`tests/test_copy_says_no_client.py`) bans "not
   confirmed" as a marker of unsettled settings. Rule 5 still holds: the suggestion is said to be undecided. The loaded item
   is named by GG4a's rule alone. Its id travels only in the decision link's query and the decision form's hidden fields,
   as with GG4d's ids.
5. **More:** the React sentence alone.
6. **Deciding:** a confirmation page, then one `POST`, then a banner.
7. **Watches:** the "Watched" column, "you" decided by the watch's `owner` against `/v1/me`. An item with no live watch
   gets an empty cell (the draft's "nothing on the other").
8. **The alert queue's *Open the board*:** not in this slice.
9. **A creator below the Editor level:** the buttons follow `may_draw`. The route's refusal (a level 403) is the page's "You
   cannot draw on this board". The draft said "the board's 404 page", but for the right or the level GG4d's sentence is
   used instead, which tells the reader nothing they do not already know (they are the creator). The words for the backlog
   row (for the conductor to add): ***"`may_draw` on an opened board asks the case's Editor level the drawing routes ask
   (`InvestigationEditorDep`), so a creator lowered to Viewer is not offered drawing, matches or pictures they would be
   refused: a Conduit change to `open_board`, an amendment under ADR-152 decision 11, with its access case first."***
10. **Refusals in words:** `above_the_ceiling`, `above_your_clearance` and the deployment's highest marking each have a
    sentence that names no marking. `item_not_found` and `not_the_boards_creator` get the 404 page. Found while building:
    `above_your_clearance` cannot be reached for a decision, because the stricter of two markings the reader can see is
    within their clearance. Its sentence is tested through a refusal the fixture is told to give.

**The earlier parts' tests, moved where GG4f1 changes the board itself.** Their rows' behaviours are unchanged; the pins
follow the page:

- `boards.test.ts`:
  - BD3: five columns, and each row's want gains its Watched cell;
  - BD9: four reads;
  - BD14: one more second-level heading;
  - BD17: the unmodelled-route probe moves to `/views` and `/brief`.
- `boards-write.test.ts` BD22 and `boards-draw.test.ts` BD32: the board's four reads.
- `keyboard/boards.spec.ts` BK3: five column headers.
- The scenario test's source-column pins: five columns, still with no source.
- I also changed spec BD3's and BD9's own sentences, to say the column and the reads.

**The census.** GG4a's BD12 census mechanism draws only the board's own bodies. The four new models go in a census of their
own (`MATCH_CENSUS`), held by the scenario test and by BD59's own field-by-field case. `MatchDecided` is not in either
census: the page reads only its `201`, and says so.

## What the Mac's verifier should look at first

1. `boards.ts`'s three added reads. Does a failure in any of them leave the board drawn and said (rule 2)? Does a 401 from
   any end the page?
2. `boardsMatches.ts` `decidePost`: the body is three named fields, `same` a boolean.
3. `withWatches`: "you" is the watch's `owner` against `/v1/me`, never the board's creator (BD57 and its BD62 plant).
4. The Q9 backlog row above, and the tag's wording (question 4).

## Catch-up, 29 November 2026

Unit BRD1's review, done on 30 November 2026 on branch `catchup/boards`. The branch is **level with origin/main `dfd946fe4`**. It holds `away/GG4f3` and so this part.

- **Renumbered.** GG4e1 (on main) had taken BD48–BD55, so this stream's rows moved up by 8, to BD56–BD101. This part's rows are now BD56–BD70 (`boards-matches.test.ts`). The numbers in this report above are the old ones: add 8 to any number of BD48 or above.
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

  Nothing of this part's own was broken.
- `BRD1_UNIT_REPORT.md` has the rest.
