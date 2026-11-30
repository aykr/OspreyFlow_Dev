# Slice IS5e3 · IS5 · *Reopen for editing* on the GOV.UK tree: a deployed pipeline opened as a new draft version, by form (a draft)

**Status: a draft, not ruled.** Away drafting session, 28 November 2026 (D295, D297), branch `drafts/studio`, read at
`fa7861f67`. No row in `slices.tsv`. **Size S, one round.** `GOVUK_GAP.md` §3.2 names IS5e3 "the load rules, M (route not
checked)". **Read against the code, the load rules are the Checks screen**
(`apps/workspace/src/ingest/checks/ChecksScreen.tsx`), which is CK1's. What Publish still lacks after IS5e1 and IS5e2 is
*Reopen for editing*, so IS5e3 is that (question 1). It is the GOV.UK page only, and **a Default twin is owed. It closes
the `studio-publish` row.**

- **Build id:** IS5.
- **Dial setting:** balanced.
- **Rounds limit:** 1.
- **After:** IS5e2.

## What exists today (re-read at `fa7861f67`)

- **The route.** `POST /v1/investigations/{id}/ingest/recipes/{rid}/versions` (`create_studio_recipe_version`,
  `OspreyFlow_Core/services/api/app.py:14445-14471`), 201 `StudioRecipeDraft`.
  - It sits behind `EDIT_PIPELINES`, `NoLoadingInACompositeCase`, the case's **Editor** gate, the recipe's gate and the
    Source author role.
  - It takes no body. It reopens a published or flagged recipe as a fresh draft one version ahead, and is audited
    `create_studio_recipe_version`.
- **The React screen.** `apps/workspace/src/ingest/publish/PublishScreen.tsx:500-504`: "Reopen for editing", a
  `RightButton` on `edit_pipelines`, with "Reopening…". **No React keyboard case** presses it (the scout's grep of
  `apps/workspace/keyboard/`), so this part's case is the first (rule 13).

## What

1. **On IS5e1's page, for a deployed or flagged pipeline:** *Reopen for editing* as a POST button (`action=reopen`,
   `_csrf`), sending no body. Then a `303` to the same page for the new draft, with a banner: "v{n} is open for editing.
   The deployed version keeps running until a new one is deployed." The wording is a question below.
2. **Refusals** are in words: a draft cannot be reopened (the route's), a composite's refusal, and for 403 and 404 the
   frame's one sentence.
3. **The row.** `studio-publish`'s route becomes `/studio/publish`, and PB's ids join its B13.

## Round 1's steps

Add PB's reopen rows and the tests, red on IS5e2's tip. Build the button. Run the checks.

## Acceptance test

- `OspreyFlow_Core/apps/pages/test/govuk/studio-reopen.test.ts`: new, red.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_studio_publish_scenario.py`: changed, which also requires the route.
- The keyboard and scripts-off specs gain the case.

| # | Case | Expected | The planted fault that shows it red |
| --- | --- | --- | --- |
| PB23 | A deployed v3 | *Reopen for editing* offered; pressed, one `POST .../versions` with no body; 303 to v4's draft; the banner | a body sent |
| PB24 | A draft | not offered | offered on a draft |
| PB25 | **Access control (rule 4):** without `edit_pipelines` (disabled, with the reason); a case at Viewer level; a recipe of another unit; an unknown one; a forged post | refused and said; unknown and forbidden alike | the button offered at Viewer level |
| PB26 | A composite case | its refusal in words | — |
| PB27 | `_csrf` missing | refused; nothing sent | — |
| PB28 | Keyboard (rule 13): the first case for this action | Tab to the button, Enter, the banner read | — |
| PB29 | Scripts off | by posting | — |
| PB30 | The row | `studio-publish` route `/studio/publish`, listed once | — |

## Checks

IS5e1's list. The full command is in the row.

## Out of scope

- The load rules (CK1).
- "Use it only" (X4).
- Any Conduit change.

## Where a new scenario section goes

None. Rows are added to Scenario PB.

## Proposed `slices.tsv` row

| Column | Value |
| --- | --- |
| id | `IS5e3` |
| build | `IS5` |
| what | `Reopen for editing on the GOV.UK tree, scripts off and by keyboard: a deployed pipeline opened as a new draft version by form, the first keyboard case for it; closes the studio-publish row (GOVUK_GAP.md §3.2 IS5e3, read against the code: the load rules are CK1's; D295, D297)` |
| after | `IS5e2` |
| track | `-` |
| branch | `lane/slice-IS5e3` |
| env | `full` |
| acceptance_files | `OspreyFlow_Core/apps/pages/test/govuk/studio-reopen.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_studio_publish_scenario.py` |
| acceptance | `cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/studio-reopen.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5e3 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_publish_scenario.py` |
| checks | `cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5e3 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_publish_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_load_rules_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5e3 uv run --frozen ruff check .` |

## Questions (answered (a); none is of the owner's kind)

1. **What IS5e3 is.** (a) **Reopen for editing**, because the paper's load rules are CK1's screen. (b) Merge it into IS5e1,
   making IS5e1 larger.
2. **The banner's words.** React has none beyond "Reopening…". (a) **The sentence above.** It states what spec 09 says:
   Publish commits a version, and a draft is not deployed until it is. (b) "Reopened."
