# Slice IS5d3a · IS5 · Analyst promotions on the GOV.UK tree: the list, a promotion's details, and Approve and commit or Reject with a reason, by form (a draft)

**Status: a draft, not ruled.** Away drafting session, 28 November 2026 (D295, D297), branch `drafts/studio`, read at
`fa7861f67`. No row in `slices.tsv`. **Size M, one or two rounds.** It is `GOVUK_GAP.md` §3.2 `studio-runs-promotions`,
IS5d3. **Split in two**, because the same React file also holds a removed case's layer (`runs/promotions.tsx:276-467`),
which is IS5d3b. It is the GOV.UK page only, and **a Default twin is owed. The row has no scenario**, so this part writes
Scenario RP first (decision 12).

- **Build id:** IS5.
- **Dial setting:** balanced.
- **Rounds limit:** 2.
- **After:** IS5d2.

## What exists today (re-read at `fa7861f67`)

- **Routes** (`OspreyFlow_Core/services/api/app.py`). Each is behind `_REVIEWS`, `require_right(REVIEW_PROMOTIONS)`
  (:5464), and the dataset's gate.
  - `GET /v1/datasets/{d}/promotions` (`list_dataset_promotions`, :11422-11455):
    - every promotion into the dataset within the reader's clearance, applied in the store's query (:11435-11439);
    - counts only to an Author;
    - the case named to the dataset's Authors and to the proposer;
    - `may_review` false for one's own, with "You sent this promotion: a second person must review it." (:11444-11454);
    - `revert_command` for a holder of `revert_loads` (:11432).
  - `GET .../promotions/{pid}` (`promotion_details`, :11483-11499) and `POST .../decision` (`decide_promotion`,
    :11502-11521) both go through `_reviewable` (:11468-11480):
    - a promotion of another dataset, none at all, and one above the reader's clearance are one 404
      `promotion_not_found` (:5527-5533; `services/api/promotions.py:862-866`);
    - a non-Author gets 403 `not_an_author`, "Only one of the dataset's Authors who may review promotions can read or
      decide this.";
    - the decision body is `PromotionDecision` (`packages/schemas/promotions.py:153-166`, `extra="forbid"`): `approve`,
      and `reason`, required to reject, at most 2,000 characters.
  - **A scout's flag, checked and set aside.** The 403 tells a non-Author that a promotion exists, but the list already
    shows them every promotion within their clearance, so the 403 reveals nothing new (rule 3 holds).
- **The React screen.** `apps/workspace/src/ingest/runs/promotions.tsx`:
  - "Analyst promotions" (:120);
  - the columns Load, What it adds, Who, Case and Status (:132);
  - "Review" or "Details" per row (:158);
  - the revert command when `canRevert` and `revert_command` (:162-167);
  - "Approve and commit" (:226) and "Reject with a reason" (:229);
  - "Why it is rejected" (:243), with the blank-reason words "Say why it is rejected: the analyst sees the reason on their
    board." (:238);
  - "Reject" and "Keep it waiting" (:252-257).

  Its keyboard cases are `apps/workspace/keyboard/promotions.spec.ts:12`, :33, :71 and :119.

## What

1. **Scenario RP, first**, from the React screen.
2. **`/studio/runs/promotions?case=…[&promotion=<id>]`**: id `studio-runs-promotions`, `trees: ["govuk"]`, GET and POST,
   in GS0's frame with Runs open, and linked from IS5d1's page.
   - The list as a GOV.UK table with React's columns: the case only where the route sends it, counts only where it sends
     them, and the route's `why_not` beside a row the reader may not review.
   - **Review or Details** opens `?promotion=<id>`: the items the route sends, as a table, and then:
     - *Approve and commit*, a POST of `{"approve": true}`;
     - *Reject with a reason*, a form with "Why it is rejected" and *Reject* (`{"approve": false, "reason": …}`) or *Keep
       it waiting*, a link back that sends nothing.

     Each is followed by a `303` and a banner.
   - The revert command as text where the route sends one, as IS5d2 shows a load's.
3. **Refusals.** `not_an_author` is said in its words. `promotion_not_found` is "That promotion is no longer there to
   review." A blank reason is said in React's words, and nothing is sent.

## Round 1's steps

Write Scenario RP, `test_govuk_studio_promotions_scenario.py` and `test/govuk/studio-promotions.test.ts`, red on main.
Build the list, details and decision. Then the keyboard and scripts-off specs, and the checks.

## Acceptance test

- `OspreyFlow_Core/apps/pages/test/govuk/studio-promotions.test.ts`: new, red on main.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_studio_promotions_scenario.py`: new, red on main.
- `test/govuk/keyboard/studio-promotions.spec.ts` and `test/govuk/scripts-off/studio-promotions.spec.ts`: new.

The fake refuses as the routes do, in `_reviewable`'s order: the dataset's gate, then the record (another dataset's and
none alike), then clearance (as none), then the Author.

| # | Case | Expected | The planted fault that shows it red |
| --- | --- | --- | --- |
| RP1 | Two promotions (synthetic), one the reader's own | the table with React's columns; the own one with "You sent this promotion…" and no Review | Review offered on one's own |
| RP2 | Read by a non-Author | no counts and no case column values; Details refused in `not_an_author`'s words | the counts drawn from Details |
| RP3 | A promotion above the reader's clearance | not in the list; `?promotion=<its id>` gives the same page as an unknown id | the two told apart |
| RP4 | Approve and commit | `POST .../decision` with exactly `{"approve": true}`; 303; the banner | `reason: ""` sent |
| RP5 | Reject with a blank reason | React's words; nothing sent | the post made and refused by the Conduit instead |
| RP6 | Reject with a reason | `{"approve": false, "reason": …}`; 303 | — |
| RP7 | Keep it waiting | a link back; nothing sent | a POST |
| RP8 | The revert command | shown only when the route sent `revert_command` | built by the page for everyone |
| RP9 | **Access control, every read and write (rule 4):** without `review_promotions`; a dataset not theirs; forged decisions by a non-Author and for another dataset's promotion | one sentence; refused and said; another dataset's alike with none | — |
| RP10 | `_csrf` missing | refused; nothing sent | — |
| RP11 | Keyboard (rule 13): React's four cases | each by keyboard | — |
| RP12 | Scripts off | each by posting | — |

## Checks

GS0's list with `test_govuk_studio_promotions_scenario.py` and `test_govuk_studio_runs_scenario.py` added. The full command
is in the row.

## Out of scope

- A removed case's layer (IS5d3b).
- Drawn merge (IS5d4).
- Any Conduit change.

## Where a new scenario section goes

**Scenario RP goes directly after Scenario RN** (IS5d1's, merged before this part in stream S4).

## Proposed `slices.tsv` row

| Column | Value |
| --- | --- |
| id | `IS5d3a` |
| build | `IS5` |
| what | `Analyst promotions on the GOV.UK tree at /studio/runs/promotions, scripts off and by keyboard: the list (counts and case only where the route gives them), a promotion's details, Approve and commit or Reject with a reason by form, the revert command where sent, with Scenario RP written first (GOVUK_GAP.md §3.2 IS5d3, first half; D295, D297)` |
| after | `IS5d2` |
| track | `-` |
| branch | `lane/slice-IS5d3a` |
| env | `full` |
| acceptance_files | `OspreyFlow_Core/apps/pages/test/govuk/studio-promotions.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_studio_promotions_scenario.py` |
| acceptance | `cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/studio-promotions.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5d3a uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_promotions_scenario.py` |
| checks | `cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5d3a uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_promotions_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_runs_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5d3a uv run --frozen ruff check .` |

## Questions (answered (a); none is of the owner's kind)

1. **The scenario.** (a) **RP is written from the React screen** (decision 12), as every Studio page's has been. (b) Wait
   for the owner, who has ruled none for this row.
2. **Rule 5.** A promotion commits an analyst's drawn items, which is a person's work, not a model's. Approving is the human
   decision, so no `inferred` question arises here.
