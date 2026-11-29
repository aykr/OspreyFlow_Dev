# IS5d3a, away build report (29 November 2026)

An away build session on the server's build account, on the owner's word of 29 November 2026, in `~/away-studio3`, branch
`away/IS5d3a`, cut from `away/IS5d2` at its report (`c816fbc8e`). Built to `drafts/studio:…/drafts_2026-11-28/studio/IS5d3a.md`.
Nothing pushed, nothing merged into main. **No row is closed:** `studio-runs-promotions` closes with IS5d3b. **A Default twin is owed
for 0.7.5.**

**This run was a restart.** The earlier session stopped before IS5e2 was built, so this part was not begun before the restart. It was
built in full in this session.

## What was built

### Scenario RP, first

Scenario RP is **directly after Scenario RN**, before DM, as INDEX.md places it. It has twelve rows, written from React's
`runs/promotions.tsx` (the row had no scenario; the brief's question 1 (a)). RP10 (anti-forgery) and RP12 (scripts off) are the page's
own duties.

The FUNCTIONS row `studio-runs-promotions` names RP1 to RP12. Its route stays `""` until IS5d3b.

`tests/glass_trees/test_govuk_studio_promotions_scenario.py` (new) is RN's, re-pointed. It holds:
- the rows, the page tests and the cited words;
- the section's place;
- the row's ids, and no route yet;
- the module's id, path, methods and tree, and **no place** (Runs is IS5d1's);
- the page list;
- the route once;
- the shown words;
- the walks.

Each has a planted fault. Its own section-move plant caught a message left from RN's test during the build (fixed). It is in
`test_route_pins.py`'s `SCENARIO_TESTS`.

### The page: `/studio/runs/promotions?case=…[&promotion=<id>[&reject=yes]]`

`server/promotions.ts` (new) is the module `studioPromotions`:
- id `studio-runs-promotions`, GET and POST, `trees: ["govuk"]`;
- it opens with **Runs** as the open place and names no place;
- the Runs place links to it ("Analyst promotions", under Read the runs again, and on its no-pipeline page);
- page list and routes, one line each.

The words are in `server/views/promotionsWords.ts` (new) and the template is `tree-govuk/studio/promotions.njk` (new).

- **The list** (`GET /v1/datasets/{d}/promotions`, as the person) is a GOV.UK table with React's columns:
  - **Load** (a `code`, with " · a removed case's layer" for a layer merge);
  - **What it adds** (the shared `addsInWords`);
  - **Who** ("{name}, 27 Nov");
  - **Case**;
  - **Status**: a tag in the shared `STATUS_WORDS` and React's colour, with " by {reviewer}" and " — {reason}";
  - and a visually hidden **Actions** column. That holds a **Review** link where the route says `may_review`, else **Details**, each
    named " load {id}" for a screen reader, and the route's `why_not` for one still waiting.

  **The page draws what the route sends this reader and nothing more.** The route names the case and proposer, or "a case reading
  this dataset", and it gives the counts. No promotion's items are read for the list (RP2).
- **A promotion** (`GET …/promotions/{id}`) shows:
  - "Load {id}: {adds} from {case}";
  - React's withheld sentence;
  - each item in a summary list: type, "goes in as a new …", marking, grading and note, as React's;
  - "Proposed as the same, for a person to confirm later" with each match ("{drawn} and {loaded} ({type}), 87%");
  - "Left out, and why".

  Then, where the reader may review it:
  - **Approve and commit**, a POST of exactly `{"approve": true}`. It is disabled, pointing at the withheld sentence, when items are
    withheld, as React disables it.
  - **Reject with a reason**, a link styled as a warning button to `&reject=yes`. That draws "Why it is rejected", **Reject** (a POST
    of `{"approve": false, "reason": <trimmed>}`), and **Keep it waiting**, a link back that sends nothing.

  "Back to the analyst promotions" is React's Close.
- **Outcomes:** a 303 to the list and React's banner, "Approved and committed: load …." or "Rejected: load …", held in the session.
- **On the page, nothing sent:**
  - a blank reason gets React's "Say why it is rejected: the analyst sees the reason on their board.", with the field in error;
  - a reason over 2,000 characters (`PromotionDecision`'s `max_length`) gets "Say why in at most 2,000 characters.".
- **Refusals:**
  - without `review_promotions`: React's "You need Review promotions to see the analyst promotions into this dataset: …";
  - a dataset's gate, or a decision forged without the right: one sentence;
  - `promotion_not_found` (another dataset's, none, and above clearance alike): "That promotion is no longer there to review.";
  - `not_an_author`: its words, with nothing of the promotion;
  - `own_promotion`, `already_decided` and a recheck's refusal: their words on the promotion's page;
  - a failing Conduit: "Deciding could not be carried out just now. Nothing was changed. …".
- **The revert command** is shown where the route sent one (it sends it only to holders of `revert_loads`, for a committed
  promotion), to a reader whose rights hold `revert_loads`, under React's label. The page builds none.

### The fake Conduit (`test/govuk/promotionsConduit.ts`, new)

It answers the three routes, hooked into `fakeConduit.ts`. It refuses in the real order:
1. `_REVIEWS`;
2. the dataset's gate;
3. the body (`extra="forbid"`, `approve` a boolean, the reason a string of at most 2,000 characters, required to reject);
4. `_reviewable`: this dataset's and cleared, else 404; then an Author, else 403 `not_an_author`;
5. `decide`: `already_decided`, then `own_promotion`, then a seeded recheck refusal.

The list is the route's view for this reader, seeded. Above-clearance promotions are held apart and never listed.

`addsInWords` and `STATUS_WORDS` are copies held to the shared package's by RP1 (loaded as `studioShared.test.ts` loads it).

## Acceptance tests

- `apps/pages/test/govuk/studio-promotions.test.ts` (new): RP1 to RP10.
- `test/govuk/keyboard/studio-promotions.spec.ts` (RP11) and `scripts-off/studio-promotions.spec.ts` (RP12), through
  `test/govuk/studioPromotionsWalk.ts`. These are React's four cases:
  1. reviewed and approved;
  2. rejected with a reason, after a blank reason is refused;
  3. its details closed, with nothing sent;
  4. one who may not decide is told why and offered no decision.
- `tests/glass_trees/test_govuk_studio_promotions_scenario.py` (new).

### Red

Commit `d7d64f042` (`~/osprey-d246/studio3/IS5d3a-red.log`):
- vitest: the file fails to load (no `promotionsWords.ts`);
- pytest: **7 failed, 41 passed**. That is the real inputs, the route once, the section-move plant (the message fixed above), the
  module plant, the forbidden-word plant, and the two route pins.

### Green

Commits `ab3dc7bf9` (the page) and `e774459e8`.
- `studio-promotions.test.ts` and `studio-runs.test.ts`: **19 passed**.
- The scenario, route-pin and runs scenario tests: **62 passed**.
- Walks: **8 passed**.
- Found on the way:
  - `pw.none` is a Nunjucks keyword; the key is `noneYet`;
  - the walk tabbed before the reason's page had loaded;
  - **F1's `places.test.ts` P4 fixture took the id `studio-runs-promotions`**, which is now a real page. `PAGES_BUT_RUNS` leaves that
    page out too (`e774459e8`).

### Planted faults (rule 15)

`PLANT_WT=away-studio3 python3 ~/osprey-d246/studio_tools/plants_wt.py plants_is5d3a`, logged at
`~/osprey-d246/studio3/IS5d3a-plants.log`. **All 10 went red**, and the tree was clean after:

| Plant | Red |
| --- | --- |
| Review offered on one's own | RP1 |
| the status words drifting from the shared package | RP1 |
| each promotion's details read for the list | RP2 |
| above clearance told apart from none | RP3 |
| `reason: ""` sent with Approve | RP4 |
| a blank reason sent for the Conduit to refuse | RP5 |
| Keep it waiting as a POST | RP7 |
| the revert command built by the page for everyone | RP1, RP8 |
| a 403 drawn with what it refused | RP9 |
| Approve not drawn | the walks (RP11, RP12) |

### Checks

`~/osprey-d246/studio3/IS5d3a-checks.log`: checks.sh with the PB, CH, RN and RP scenario files, the keyboard specs, and the gates.

| Check | Result |
| --- | --- |
| `npm test --workspace apps/pages` | **1464 passed, 3 failed**. P4 is fixed above. CS61 (`case-views.test.ts`) and TS6 (`pack-trends.test.ts`) are main's own and fail under load. With the fix, `places`, `case-views`, `pack-trends` and `studio-frame` run alone are **71 passed**. |
| lint, typecheck, `no_react_check` | clean |
| pytest | **959 passed** |
| ruff | clean |
| keyboard | Default **21 passed**, GOV.UK **124 passed** |
| `doc_citations_check`, `ui_words_check`, `route_coverage_check`, `test_file_coverage_check`, `design_check` | all exit 0 |

## Review against the brief (as the line's verifier would)

- **Every acceptance point has a test:** RP1 to RP10 in vitest, and RP11 and RP12 in the walks.
- **Real call sites:** bodies read from the fake's received requests; the shared words loaded from the shared package itself.
- **Access control (rule 4):**
  - the list without `review_promotions`;
  - a dataset not theirs;
  - Details as a non-Author;
  - above-clearance, another dataset's and an unknown id, byte for byte;
  - decisions forged without the right, by a non-Author, on one's own, on one decided, and for another dataset's promotion, each
    posted and refused by the Conduit.
- **Rights check on a promotion:** the decision is the Conduit's. Every one is posted and refused there, and the page decides nothing.
- **Rule 5:** approving is a person's decision on a person's drawn work; no model-derived data is promoted (the brief's question 2).
- **Citations re-read.** The brief's lines have moved:
  - `list_dataset_promotions` is `app.py:11467-11500`, not :11422-11455;
  - `_reviewable` is :11513-11525, not :11468-11480;
  - `promotion_details` is :11528-11544, not :11483-11499;
  - `decide_promotion` is :11547-11566, not :11502-11521;
  - `_REVIEWS` is :5496, not :5464;
  - the not-found handler is :5560-5565, not :5527-5533;
  - `PromotionDecision` is `promotions.py:154-166`.

  React's lines (`promotions.tsx:120`, :132, :158, :162, :226, :229, :238, :243, :256) are where the brief says, within a line or two.
- **A difference from the brief, from the code: RP2's "no counts and no case column values".** The route sends every reader the
  recorded counts (`promotions.view`, `counts=None` falls back to `recorded_counts`). To a non-Author it names the case as "a case
  reading this dataset" and the proposer as "An analyst of a case reading this dataset". The page draws exactly that, and RP2 holds
  it. The brief's plant ("the counts drawn from Details") is held as "no item is read for the list".
- **No folder walk, no fixed port, and the section in its place.**

## What was not done

- A removed case's layer (IS5d3b).
- The drawn merge (IS5d4).
- Any Conduit change.
- React's *Escape* closes the details. On the page that is the "Back to the analyst promotions" link.
- **The Default twin** (owed for 0.7.5).

## Questions

None of the owner's kind. Both of the brief's are built as (a): RP is written from React, and rule 5 does not arise.

## Diffs for the owner

None.

## Catch-up, 29 November 2026

A review session on the server's build account, on the owner's word of 29 November 2026, in `~/away-rv-studio`, branch
`catchup/studio3`. It did not build this part. Nothing was pushed, and nothing was merged into main. The unit's report is
`STU2_UNIT_REPORT.md`, beside this one.

- **Level with `origin/main` at `7a256e323`.** The branch is `origin/main`, then `catchup/studio`, `away/IS5g1` and `away/IS5f3`
  merged in that order, then `origin/main` again. The merge of `away/IS5f3` had three conflicts in shared lists; the merge commit
  `e0f7b58d7` records each one.
- **Tests,** through `d246_ns.sh` at nice 19 from the worktree's `OspreyFlow_Core`, with `REPO` set to the worktree, on the final tree
  (the unit report has each command): on `666194a0d`, the whole page service `npm test --workspace apps/pages`: **1642 passed, 3 failed**. None of the three is this unit's. CS61 (`case-views.test.ts`) failed under load from other sessions' runs and passes alone. The two asset traversal probes (`assetsTraversal.test.ts`, `foundation.test.ts`'s "the traversal probe is red…") fail the same way on a bare checkout of `origin/main` `7a256e323`, run in the same wrapper. `tests/glass_trees`: **2073 passed, 24 skipped**. The GOV.UK walks by keyboard and with scripts off: **206 passed**. lint, typecheck, `no_react_check` and ruff: clean. `ui_words_check` and its test (8 passed), `design_check`, `colour_drift_check`, `route_coverage_check`, `doc_citations_check` and `test_file_coverage_check`: all exit 0. Each fix's own test files were also run red and then green, alone (the commit says which).
- **How it was read.** The brief, this report and the part's own commits were read against the real routes (`app.py`) and the React
  screen, with a second, independent read by a read-only reviewer. Every finding marked *checked* below was confirmed in the code by
  this session. Each fix was shown red first.
- **Event ends and the analytics routes:** this part draws, counts and groups nothing by an event's end (source or target). It reads
  none of `POST /v1/analytics/cross-filter`, histogram or first-seen. **It is not held for the analytics store's leak.**

**Findings**
1. *Kind 2 (rule 4), fixed (`a127b3f5c`), checked.* RP9 tested access on the list only. Nothing tested a promotion's Details read
   without `review_promotions` or on a dataset not theirs, nor a decision forged on a dataset not theirs. RP9 now asks each and holds
   one sentence, with nothing of the promotion. With `showDetails`' gate planted out, RP9 is red.
2. *Kind 4 (owner).* The brief says a non-Author gets "no counts". The route gives every reader the recorded counts, and the page draws
   them. The report notes this but raises no owner question. See the unit report, Q8.
3. *Kind 3, open.* RP3's plant (the id's length appended) proves only that the page does not vary with an id's length. The fake cannot
   tell "above clearance" from "unknown".
4. *Kind 3, open.* The fake's right refusal is `{detail: "Missing right: …"}`, where the real one is
   `{detail: {error: "right_required", right}}`. Its `trigger: "promotion"` is not a `PromotionTrigger`.
5. *Kind 3, open.* RP10 (the anti-forgery check) has no plant of its own.
6. *Noted.* This part edits F1's `test/server/places.test.ts`; the report says why.
