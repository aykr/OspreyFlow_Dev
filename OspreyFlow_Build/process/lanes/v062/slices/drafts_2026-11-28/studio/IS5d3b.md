# Slice IS5d3b · IS5 · A removed case's layer on the GOV.UK tree: merged into the dataset (a grant opened by a button) or deleted after its dry run, by an Author, by form (a draft)

**Status: a draft, not ruled.** Away drafting session, 28 November 2026 (D295, D297), branch `drafts/studio`, read at
`fa7861f67`. No row in `slices.tsv`. **Size M, one or two rounds.** It is the second half of `GOVUK_GAP.md` §3.2's IS5d3. It
is the GOV.UK page only, and **a Default twin is owed. It closes the `studio-runs-promotions` row.**

- **Build id:** IS5.
- **Dial setting:** balanced.
- **Rounds limit:** 2.
- **After:** IS5d4, whose step-by-step sheet (map, match, items with their checks) this part reuses for a layer's merge.

## What exists today (re-read at `fa7861f67`)

- **Routes** (`OspreyFlow_Core/services/api/app.py`). Every one asks `_an_author` (:11674-11679): 403 `not_an_author`,
  "Only one of the dataset's Authors may merge or delete a removed case's layer." Writes also sit behind `_LAYER_WRITES`
  (`INVESTIGATE`, :5469).
  - `GET /v1/datasets/{d}/removed-cases` (:11688) answers the removed cases reading this dataset, "counts only, never
    contents", and is audited.
  - `POST .../removed-cases/{case_id}/merge-sheet` (:11729): ***Merge into the dataset*: opening it grants this Author read
    access to that one layer, for this merge alone, recorded in the audit before anything of it is read.** A case with no
    layer is 404 `no_layer`.
  - `POST .../layer-merges/{grant_id}` (:11791) merges the ticked items as one promotion (trigger `layer_merge`).
    `DELETE .../layer-merges/{grant_id}` (:11863) cancels: "the grant closes and nothing is merged".
  - `POST .../removed-cases/{case_id}/delete/dry-run` (:11830) is the dry run, writing nothing but its audit entry.
    `DELETE .../removed-cases/{case_id}/layer` (:11906) deletes: every item wholly the layer's is withdrawn, and promoted
    items are never touched.
- **The React screen.** `apps/workspace/src/ingest/runs/promotions.tsx:276-467`, below *Analyst promotions*:
  - "What analysts drew in a case that has been removed, kept read-only. As one of this dataset's Authors you may merge it
    into the …" (:383);
  - "Merge into the dataset" (:392), "Delete…" (:411) and "Delete the layer" (:403);
  - the dry run first (:349).

  Its keyboard cases are `apps/workspace/keyboard/promotions.spec.ts:76`, :102 and :112.

## What

On IS5d3a's page, a section "A removed case's layer", for an Author (the list route answered 200):
1. **The removed cases** as a table: name, and the counts the route sends.
2. ***Merge into the dataset*** is a **POST button**, never a link, because pressing it opens an audited read grant. A
   render, a prefetch or a back button must never open one. It shows IS5d4's map, match and item steps, carried by the
   grant's id. *Merge* posts the ticked items. *Cancel* sends the `DELETE` that closes the grant.
3. ***Delete…*** posts the dry run and shows its counts. *Delete the layer* then sends the `DELETE`, offered only after
   that dry run, as IS5d4 holds its dry run. Then a banner: "promoted items are never touched".
4. **Refusals.** `not_an_author` and `no_layer` are their words. Anything else uses the frame's sentence.

## Round 1's steps

Add RP's layer rows and the tests, red on IS5d4's tip. Build the list, delete with its dry run, and the grant with its
cancel. **Round 2 if needed:** the merge through IS5d4's steps.

## Acceptance test

- `OspreyFlow_Core/apps/pages/test/govuk/studio-removed-layers.test.ts`: new, red.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_studio_promotions_scenario.py`: changed, which also requires the route.
- The keyboard and scripts-off specs gain the three flows.

| # | Case | Expected | The planted fault that shows it red |
| --- | --- | --- | --- |
| RP13 | Two removed cases (synthetic), read by an Author | a table with counts only, nothing of their contents | an item's label drawn |
| RP14 | **No grant without a press:** the page rendered, reloaded and prefetched | no `POST .../merge-sheet` sent; only the button's own POST sends one | the grant opened on GET |
| RP15 | Merge into the dataset, then Cancel | one `POST .../merge-sheet`, then one `DELETE .../layer-merges/<grant>`; nothing merged | Cancel as a link that leaves the grant open |
| RP16 | Merge the ticked items | `POST .../layer-merges/<grant>` with the items; the banner | — |
| RP17 | Delete…, then Delete the layer | the dry run's counts, then one `DELETE .../layer`; the banner says promoted items are untouched | Delete offered before the dry run |
| RP18 | `no_layer` | its words | — |
| RP19 | **Access control, every read and write (rule 4):** a non-Author | no section drawn (the list refused); forged posts refused in `not_an_author`'s words; nothing granted | the section drawn from the person's rights |
| RP20 | `_csrf` missing on each | refused; nothing sent | — |
| RP21 | Keyboard (rule 13): React's three cases | each by keyboard | — |
| RP22 | Scripts off | each by posting | — |
| RP23 | The row | `studio-runs-promotions` route `/studio/runs/promotions`, listed once | — |

## Checks

IS5d3a's list with `test_govuk_studio_drawn_merge_scenario.py` added. The full command is in the row.

## Out of scope

- Admin's own case-delete dry run (AD3j).
- Any Conduit change.

## Where a new scenario section goes

None. Rows are added to Scenario RP.

## Proposed `slices.tsv` row

| Column | Value |
| --- | --- |
| id | `IS5d3b` |
| build | `IS5` |
| what | `A removed case's layer on the GOV.UK tree, scripts off and by keyboard, for the dataset's Authors: counts only; Merge into the dataset opening its audited read grant by a button press alone, through IS5d4's steps, or Cancel; Delete only after its dry run; closes the studio-runs-promotions row (GOVUK_GAP.md §3.2 IS5d3, second half; D295, D297)` |
| after | `IS5d4` |
| track | `-` |
| branch | `lane/slice-IS5d3b` |
| env | `full` |
| acceptance_files | `OspreyFlow_Core/apps/pages/test/govuk/studio-removed-layers.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_studio_promotions_scenario.py` |
| acceptance | `cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/studio-removed-layers.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5d3b uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_promotions_scenario.py` |
| checks | `cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5d3b uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_promotions_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_runs_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_drawn_merge_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5d3b uv run --frozen ruff check .` |

## Questions (answered (a); none is of the owner's kind)

1. **Why a second part.** (a) **The layer's merge reuses IS5d4's sheet, so it follows IS5d4**, and IS5d3a stays one
   round. (b) One part before IS5d4: it would build the sheet twice.
2. **A grant left open** (the person closes the tab). (a) **As React leaves it**: the grant is the Conduit's, and its
   lifetime is the Conduit's rule. The page offers Cancel on every step. (b) A page-side timer: not proposed.
