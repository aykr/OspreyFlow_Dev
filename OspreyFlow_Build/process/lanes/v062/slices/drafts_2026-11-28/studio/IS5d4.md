# Slice IS5d4 · IS5 · Merge a drawn dataset on the GOV.UK tree: target, map the models, match, dry run, then merge or send for review, with the rights check, by form (a draft)

**Status: a draft, not ruled.** Away drafting session, 28 November 2026 (D295, D297), branch `drafts/studio`, read at
`fa7861f67`. No row in `slices.tsv`. **Size M, two rounds**: round 1 is the target, the sheet and the dry run; round 2 the
merge. It is `GOVUK_GAP.md` §3.2 `studio-runs-drawn-merge`, IS5d4. "The pages carry … the rights check on drawn merge"
is settled (`process/lanes/v062/RULINGS.md:886-887`). It is the GOV.UK page only, and **a Default twin is owed. The row has
no scenario**, so this part writes Scenario DW first. **It closes the `studio-runs-drawn-merge` row.**

- **Build id:** IS5.
- **Dial setting:** balanced.
- **Rounds limit:** 2.
- **After:** IS5d3a.

## What exists today (re-read at `fa7861f67`)

- **Routes** (`OspreyFlow_Core/services/api/app.py`). Each is behind `_MERGES`, `require_right(MERGE_DATASETS)`, and "an
  Author of the target asked by the service; an administrator does not merge one by being an administrator" (:11524-11528),
  plus the dataset's gate.
  - `GET /v1/datasets/{d}/merge-targets` (:11540-11547) answers the datasets this reader may merge into ("those they are
    an Author of, of the drawing's unit"), or why none.
  - `GET .../merge-sheet?target=&mapping=` (:11564-11587) answers `DrawnMergeSheet` (`packages/schemas/promotions.py`,
    `class DrawnMergeSheet`):
    - `mapping`, `target_types`, `matches` (each with `score` and `why`), `more_matches` ("said, never cut silently");
    - `items`;
    - **`checks`, every check each item fails**;
    - `policy` (`author_promotes` or `second_person_reviews`) and `recorded_as`.

    It refuses with 422 `not_a_mapping` (:11559-11560).
  - `POST .../merges/dry-run` (:11590-11607) answers `DrawnMergeDryRun`: counts of what the reader may see, `retyped`,
    `not_carried`, `left_out` and `recorded_as`. Nothing is written.
  - `POST .../merges` (:11610-11637), 201. The body is `DrawnMergeInput` (`extra="forbid"`): `target_dataset_id`,
    `item_ids` (1 to 5,000), `matches` (`drawn`, `loaded`) and `mapping`. Every check runs again at the route.
- **Rule 5.** A chosen match is written as an `inferred` `SAME_AS`, and a person confirms later
  (`services/api/drawn_merge.py:777-778`, "Rule 5: proposed, never confirmed by the merge").
- **The React screen.** `apps/workspace/src/ingest/runs/drawnMerge.tsx`:
  - "Merge into a dataset…" (:246);
  - "There is no dataset you may merge it into…" (:253);
  - the target and "Map and match" (:256-277);
  - the steps "1. Map the models" (:307), "2. Match" (:386), "3. Dry run" (:414) and "4. Merge" or "4. Send for review"
    (:450);
  - "Dry run" (:444) and "Merge waits for the dry run." (:453).

  Its keyboard cases are `apps/workspace/keyboard/drawn-merge.spec.ts:12`, :52, :64 and :102, and
  `drawn-merge-focus.spec.ts:11` and :93.

## What

1. **Scenario DW, first**, from the React screen.
2. **`/studio/runs/drawn-merge?case=…`**: id `studio-runs-drawn-merge`, `trees: ["govuk"]`, GET and POST, in GS0's frame
   with Runs open, and linked from IS5d1's page for a drawn dataset. The steps are forms, the choices carried in hidden
   fields:
   1. **The target**: radios of `merge-targets`' datasets, or its why-none words. Then *Map and match*.
   2. **Map the models**: a select per drawn type, of the target's types. Then the sheet is read again with the mapping.
   3. **Match**: a checkbox per match, unticked, saying "{drawn} looks like {loaded} ({why}, {score}%)" with the tag
      "Suggested, not confirmed" (rule 5). "More looked alike than are shown here." when `more_matches`.
   4. **The items**: a checkbox each, with **every failing check beside it, in its words. That is the rights check**: an
      item that fails one is a disabled checkbox with the reason.
   5. **Dry run**: the counts, the retyped, the not carried and the left out, in words, and `recorded_as`.
   6. **Merge** (or **Send for review** under `second_person_reviews`): offered only after a dry run of the same choices,
      held by the page and never claimed by the form, as GS3 holds a clean check. It posts exactly `DrawnMergeInput`.
      Then a `303` with a banner in `recorded_as`' words, saying that matches are kept as suggestions to confirm.
3. **Refusals.** `not_a_mapping` and each route refusal are said on their step, with the choices kept. A 403 or 404 gives
   the frame's one sentence.

## Round 1's steps

Write Scenario DW, `test_govuk_studio_drawn_merge_scenario.py` and `test/govuk/studio-drawn-merge.test.ts`, red on main.
Build steps 1 to 5. **Round 2:** step 6 and its held dry run, then the keyboard and scripts-off specs and the checks.

## Acceptance test

- `OspreyFlow_Core/apps/pages/test/govuk/studio-drawn-merge.test.ts`: new, red on main.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_studio_drawn_merge_scenario.py`: new, red on main.
- `test/govuk/keyboard/studio-drawn-merge.spec.ts` and `test/govuk/scripts-off/studio-drawn-merge.spec.ts`: new.

The fake is `extra="forbid"` as each body is. It answers only targets the reader is an Author of, re-runs every check at
the merge, and cuts matches at its limit with `more_matches`.

| # | Case | Expected | The planted fault that shows it red |
| --- | --- | --- | --- |
| DW1 | A drawn dataset with two targets (synthetic) | radios of both; *Map and match* | a target the reader is not an Author of shown (the fake's list is the route's) |
| DW2 | No target | `merge-targets`' words; no further step | an empty radio list |
| DW3 | Mapping a drawn type to a target type | the sheet read again with `mapping`; `not_a_mapping` said on step 2 | — |
| DW4 | Matches | unticked, each with "Suggested, not confirmed"; `more_matches` said | a match ticked by default (rule 5) |
| DW5 | **The rights check:** an item failing a check (above the target's ceiling, say) | a disabled checkbox with every failing check in words; never in the body | the item sent and refused by the route |
| DW6 | Dry run | `POST .../merges/dry-run` with the choices; counts and lists in words; nothing written | — |
| DW7 | Merge after the dry run | one `POST .../merges` with exactly `DrawnMergeInput`; 201; the banner says matches are suggestions to confirm | Merge offered before a dry run, or after the choices changed |
| DW8 | `second_person_reviews` | "4. Send for review" and the matching banner | — |
| DW9 | **Access control, every read and write (rule 4):** without `merge_datasets`; a dataset not theirs; a forged target the reader is not an Author of; an administrator who is not an Author | one sentence, or the route's refusal said; nothing written; the administrator refused like anyone else | the page offering a target from its own guess |
| DW10 | A hidden field changed between the dry run and the merge | Merge refused by the page with "Run the dry run again"; nothing sent | the held dry run not compared |
| DW11 | `_csrf` missing | refused; nothing sent | — |
| DW12 | Keyboard (rule 13): React's six cases | each step by keyboard, focus on each step's heading after it | — |
| DW13 | Scripts off | every step by posting | — |
| DW14 | The row | route `/studio/runs/drawn-merge`, listed once | — |

## Checks

GS0's list with `test_govuk_studio_drawn_merge_scenario.py` and `test_govuk_studio_runs_scenario.py` added. The full
command is in the row.

## Out of scope

- A removed case's layer (IS5d3b, which reuses this sheet).
- Confirming a merged match (the inspector's: GG3d2).
- Any Conduit change.

## Where a new scenario section goes

**Scenario DW goes directly after Scenario RP** (IS5d3a's, merged before this part).

## Proposed `slices.tsv` row

| Column | Value |
| --- | --- |
| id | `IS5d4` |
| build | `IS5` |
| what | `Merge a drawn dataset on the GOV.UK tree at /studio/runs/drawn-merge, scripts off and by keyboard: target, map the models, matches as unticked suggestions, items with every failing check said (the rights check), dry run, then merge or send for review only after it, with Scenario DW written first; closes the studio-runs-drawn-merge row (GOVUK_GAP.md §3.2 IS5d4; D295, D297)` |
| after | `IS5d3a` |
| track | `-` |
| branch | `lane/slice-IS5d4` |
| env | `full` |
| acceptance_files | `OspreyFlow_Core/apps/pages/test/govuk/studio-drawn-merge.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_studio_drawn_merge_scenario.py` |
| acceptance | `cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/studio-drawn-merge.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5d4 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_drawn_merge_scenario.py` |
| checks | `cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5d4 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_drawn_merge_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_runs_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5d4 uv run --frozen ruff check .` |

## Questions (answered (a); none is of the owner's kind)

1. **What "the rights check" is on the page.** (a) **The sheet's own `checks`, each said beside its item, and the item not
   offered**, together with `merge-targets` listing only datasets the reader is an Author of. The check is the Conduit's,
   and the page says it. (b) A rights check of the page's own: not proposed (rule 3: the adapter decides).
2. **Where the dry run is held.** (a) **In `staging.ts`, under the session**, as GS3 holds a check: the choices can run to
   5,000 ids, too many for hidden fields alone. (b) Hidden fields only.
