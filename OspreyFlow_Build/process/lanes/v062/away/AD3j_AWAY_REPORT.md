# AD3j · Admin › Datasets: linked cases, the dry run, the layer's delete (an away build report)

**Branch:** `away/AD3j`, cut from `away/AD3i`. **Brief:** `drafts/admin-frame:OspreyFlow_Build/process/lanes/v062/slices/drafts_2026-11-28/admin_frame/AD3j.md`.
**Built on 29 November 2026** by an away build session on the build account, working alone on the owner's word of that day. The GOV.UK
tree only, with no Default-tree twin. **A delete cannot be undone.** Every access rule here is the Conduit's. The page adds none
(A-O-A4 (a)).

## What was built

- **Linked cases** on the dataset's page. After its Authors, the page reads `GET /v1/admin/datasets/{id}/cases` and draws a table:
  - columns Case, State, Items, Links, Size, Actions;
  - the state as Open or Removed;
  - "Home case" and "Through {composite}" said in words;
  - the size in bytes, kB or MB (`sizeWords`);
  - no case id in the text;
  - React's sentences above and below the table.
- **What each case offers** (React's offer, as `Datasets.tsx` draws it):
  - a removed case read directly gets *Merge {case} into the dataset (dry run)* (not for a composite) and *Delete {case}'s layer
    (dry run)*, each a plain form;
  - a removed case read through a composite says "Read through {x}: deleted there, never merged";
  - a composite's removed case says React's sentence beside its delete dry run.
- **A dry run** sends one `POST …/cases/{case}/{merge|delete}/dry-run` with no body. **Its answer is its own result page (a 200)**,
  question 1 (a). The page shows:
  - the route's `would`, then React's `doneWhere`;
  - for a delete, **the one *Delete {case}'s layer now*** and "It cannot be undone." (question 2 (a): the dry run's page is the
    confirmation);
  - for a merge, no action: the merge is the promotion's.
- **The delete** sends one `POST …/cases/{case}/delete` with no body, then a `303` and "{case}: {the route's words}" once.
- **The case comes from the Conduit's own case list, never from the form.** Each dry run or delete first reads the list, then the
  dataset's cases, as the person. A case the Conduit does not list is the 404 page, and nothing is sent. The case's name on the
  result page is the Conduit's, so a hand-made post cannot put its own words on the page (plant 8).
- **Refusals:**
  - another unit's dataset (the cases read answers "no such dataset", SE4c) is AD3h's refusal in words, and nothing is sent. The
    brief's case 2 asked for the 404 page; **the owner's answer replaces that**;
  - 409 `case_open` and `composite_read_only`, and 403 `not_an_author`, are the Conduit's `detail` in the error summary;
  - 404 `case_not_linked`, `no_layer` and `no_such_action`, and the right's 403, are the 404 page.
- **React's "A dry run writes nothing"** becomes "A dry run changes nothing in the dataset or the case". The route writes one audit
  entry; this is the drafting session's finding.
- **Moved to glass-shared** (convention 5): `sizeWords` and `doneWhere`, byte for byte (`doneWhere`'s type written out), as
  `packages/glass-shared/src/admin/layerWords.ts`.
  - React's `Datasets.tsx` imports them back and re-exports them for its own test.
  - The workspace's `Datasets.test.tsx` passes: `7 passed`.
  - The service's `glassShared.d.ts` declares both. The page test holds the declarations to the package's own types.
- **The fixture** gains the three routes, in their order:
  - the cases (right, then unit);
  - the dry run: right, then `no_such_action`, then unit, then `case_not_linked`, then `case_open`, then for a merge the composite
    and then `not_an_author`;
  - the delete: right, then unit, then `case_not_linked` (open or not direct), then `no_layer`, then `LayerDeleted`, after which the
    layer is gone.

## Red, then green (through `~/osprey-d246/d246_ns.sh`, from `OspreyFlow_Core`, `REPO=~/away-admin3`)

- **Page test** `test/govuk/admin-dataset-cases.test.ts` (DS22 to DS32):
  - **red** against AD3i's section: `10 failed | 22 passed (32)` (with AD3h's and AD3i's cases). That is 9 of the 11 new cases, plus
    DS3, whose expected calls now include the cases read. DS30 and DS31 passed, because an unknown action is already the 404 page and
    the anti-forgery check runs first;
  - **green**: `32 passed`. With every Admin page test: `87 passed`.
- **Planted faults** (`~/osprey-d246/admin3/AD3j_plants.json`, each restored from git):

  | Plant | Red |
  | --- | --- |
  | the cases asked before the Authors decide | DS22, DS23 |
  | another unit's dry run sent anyway | DS23 |
  | a dry run offered on an open case | DS24 |
  | a dry run answered by a `303` | DS25, DS26, DS32 |
  | a delete offered after a merge dry run | DS26 |
  | `not_an_author` made the 404 page | DS28 |
  | `no_layer` said in words | DS29 |
  | the case's name taken from the form | DS30 |
  | a case id in the table | DS24, DS26 |

- **Keyboard and scripts off:**
  - green `10 passed`, with two new DS32 cases in each spec: a merge dry run, and a delete dry run then *Delete … now*;
  - red with *Delete … now* planted as `type="button"`: both delete cases failed.
- **Scenario test:**
  - **red** with `spec/08` and `FUNCTIONS.yaml` at AD3i's rows: `11 failed, 12 passed`;
  - **green** `23 passed`.
- **Checks:**
  - lint, typecheck (0 errors), `no_react_check` (`PASS`) and ruff: pass;
  - the brief's whole pytest list: `849 passed`;
  - the whole pages suite was not run (the part's own files only, as instructed).

## Files touched

- New:
  - `packages/glass-shared/src/admin/layerWords.ts`;
  - `apps/pages/test/govuk/admin-dataset-cases.test.ts`.
- Changed:
  - `packages/glass-shared/src/index.ts`;
  - `apps/workspace/src/admin/sections/Datasets.tsx` (the move only);
  - `apps/pages/server/types/glassShared.d.ts`;
  - `server/admin/datasets.ts`;
  - `server/views/adminDatasetsWords.ts`;
  - `tree-govuk/admin/datasets.njk`;
  - `test/govuk/adminDatasetsConduit.ts`;
  - `test/govuk/admin-datasets.test.ts` (DS3's calls);
  - both keyboard specs;
  - `spec/08`;
  - `FUNCTIONS.yaml`;
  - the scenario test.

## Shared lists added to

- The `admin` row's ids: DS22 to DS32.
- glass-shared's index: `admin/layerWords`.

## Built to (a), for the owner to confirm

1. **The dry run's answer:** (a), its own result page (a 200). A reload asks again, and the route audits each dry run, as it already
   does.
2. **The delete's confirmation:** (a), the delete dry run's page, with one button, as React asks once.
3. **The counts:** (a), shown as React and the ADR say: counts of the layer, never its contents.
4. **Each dry run or delete reads the dataset's cases first**, so the case and its name are the Conduit's. That read is audited
   (`list_dataset_cases`), so each dry run or delete adds one such audit row. React's flow reads the cases once, on opening the
   dataset.
5. ***Delete … now* is offered only on a delete dry run's page, but the page does not require a dry run before a delete**. Nor does
   the Conduit's route. A hand-made post deletes, as a hand call to the route would. Adding the rule would be the page's own rule
   (A-O-A4 (a)).

## For the owner

- **This part offers a destructive write with no undo** on the GOV.UK tree. The Conduit's guards are unchanged: the right, the unit
  (SE4c), and a removed case read directly that holds a layer.

## Gaps in a test, listed

- A 409 from the delete route has no case. No real refusal of that route is a 409; the page says one in words if it comes.
- Composite refusals of a merge (`composite_read_only` from the dry run) cannot be reached from the page, which offers no merge on a
  composite. The fixture models it, but no case posts it by hand.
- The unreachable Conduit and the 401 paths have no case of their own. They take the shared code AD3h's tests exercise.
- No access rule is left unproven:
  - the cases' read (DS22);
  - the unit, for the page, the dry run and the delete (DS23);
  - the writes (DS30).

## What could not be checked

- The real Conduit was not run. The refusal order is read from `app.py` as it stands on main.
- Whether the real `LayerDryRun` for a composite's delete reads exactly as the fixture's: the words are copied from the route.

## Citations as they stand today (the brief's have moved)

`services/api/app.py`:
- `admin_dataset_cases_route` `:21888` (brief `:21726-21749`);
- `layer_action_dry_run_route` `:21940` (brief `:21780-21867`);
- `admin_delete_removed_case_layer` `:12065` (brief `:11924-11944`);
- `_removed_case` (before `_an_author`) and `_delete_layer` `:12022`.

The rest:
- `packages/schemas/admin.py`: `AdminLinkedCase` `:336`, `LayerDryRun` `:367` (unchanged);
- `packages/schemas/promotions.py`: `LayerDeleted` `:245` (unchanged);
- `services/api/promotions.py`: the deleted words `:1273-1277`.

## Catch-up, 29 November 2026

- **Level with** origin/main at `7a256e323`, on branch `catchup/admin2`. `catchup/admin` (`673720426`), `away/AD3w`,
  `away/AD3k2` and `away/AD3g` are merged in. Reviewed in `ADM3_UNIT_REPORT.md`.
- **Tests run** through `d246_ns.sh` at nice 19, from `OspreyFlow_Core`:
  - `npm test --workspace apps/pages`: 86 of 90 files passed. The four failures are the two known traversal probes and
    two 5-second timeouts under the full suite (AQ1, CS61). Both of those files pass alone (40 of 40);
  - `npm test --workspace packages/glass-shared`: 7 of 7 files;
  - `npm run typecheck`: green. `npm run build --workspace apps/pages`: green;
  - `pytest OspreyFlow_Build/tests/glass_trees`: 2081 passed, 24 skipped;
  - the admin keyboard and scripts-off specs (`test/govuk/playwright.config.ts`, `keyboard/admin-`,
    `scripts-off/admin-`): 95 passed after the fix in `2a09d70ee`, 4 failed before it.
- **Fixed:** nothing in this part.
