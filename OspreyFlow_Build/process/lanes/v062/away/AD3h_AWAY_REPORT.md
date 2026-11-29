# AD3h · Admin › Datasets: the table, egress, promotion policy (an away build report)

**Branch:** `away/AD3h`, cut from `origin/main` at `a76e0d067`. Its first commit merges `away/AD3f2` (the Admin pages built so far, not on
main: the owner's exception). **Brief:** `drafts/admin-frame:OspreyFlow_Build/process/lanes/v062/slices/drafts_2026-11-28/admin_frame/AD3h.md`.
**Built on 29 November 2026** by an away build session on the build account, working alone on the owner's word of that day. The GOV.UK
tree only, with no Default-tree twin.

## What was built

- **A new section `datasets`** ("Datasets", group Data, place 1, right `administer_system`, as `sections.json:15`). It has:
  - its module, `server/admin/datasets.ts`;
  - its template, `tree-govuk/admin/datasets.njk`;
  - its words and strict readers, `server/views/adminDatasetsWords.ts`;
  - one line each in `server/admin/sections.ts` (union-merged).
- **The table** at `/admin?section=datasets`, from `GET /v1/admin/datasets`:
  - every dataset in the order the Conduit sends it, in six columns: Dataset, Kind, Unit, Highest marking it may hold, Egress,
    Promotion of drawn items;
  - "The deployment's highest" when no marking is set (React's words), and "Each member's own" for a composite's policy;
  - each name links to the dataset's own page. No id is shown.
- **The dataset's page** at `&dataset=<id>`. It reads the list first (an id not in it is the 404 page), then `GET …/{id}/authors`. It
  shows:
  - **Egress:** three GOV.UK radios in React's sentences and *Save egress*. This sends one `PUT …/egress` with exactly
    `{"egress"}`, then a `303` and "{name}: egress is now {egress}." once.
  - **Promotion of drawn items** (not for a composite, which gets React's sentence instead): two radios and *Save promotion
    policy*. This sends one `PUT …/promotion-policy` with exactly `{"promotion_policy"}`, then "{name}: {label}.".
  - **Who can approve:** "Can approve: {names}." or React's "No one can approve…". An Author with no name is "an Author without a
    name", never their id.
  - **The warning:** React's "Fewer than two people can approve…", under the rule React draws it by (see question 4 below).
- **Another unit's dataset, the owner's answer to A-O-A4.** Since SE4c, every route on one dataset answers another unit's dataset
  (or any dataset, to an administrator with no unit) exactly as it answers no dataset: 404 `dataset_not_found`. The list still holds
  every dataset. So for a dataset the list holds:
  - its page draws that refusal in words: "{name} is not one you can open here: only an administrator of {unit}, the unit that holds
    it, may read its Authors or change its egress or promotion policy.";
  - it is a 403, with no form and no Author;
  - a write to it is said in the same words with "Nothing was changed.".
  - The name and unit come from the list the administrator already reads, so the words tell nothing the list did not.
- **Other refusals:**
  - 403 from the list or a write, and an id not in the list, are the 404 page;
  - a composite's 409 `composite_read_only` is the Conduit's `detail` in the error summary;
  - a value that is none of the model's is refused on the page and nothing is sent;
  - Authors that cannot be read are said in words, and the forms stay.
- **The fixture** `test/govuk/adminDatasetsConduit.ts` refuses in the real routes' order:
  1. the router (404 or 405);
  2. a missing or unknown bearer (401);
  3. `require_right(administer_system)` (403);
  4. the body (422; `extra="forbid"` on the policy);
  5. `_admin_dataset_of_own_unit` (404, the same body for a missing dataset, another unit's dataset, and any dataset for a reader
     with no unit);
  6. the composite's 409, after the unit, as `app.py` orders it.
  The list is every dataset, whatever the reader's unit, as `admin_datasets_route` is.
- **Scenario DS** in `spec/08`, directly after AR and before AX: DS1 to DS11, and the prose. Its scenario test is
  `tests/glass_trees/test_govuk_admin_datasets_scenario.py`. The `admin` row's ids now run AP, AX, AR, then DS1 to DS11.
- **Keyboard and scripts off** (rule 13): `keyboard/admin-datasets.spec.ts` and `scripts-off/admin-datasets.spec.ts`. Each has one
  case per form: egress, and the promotion policy, each opened from the table and saved by the arrow keys and Enter.

## Red, then green (all through `~/osprey-d246/d246_ns.sh`, from the worktree's `OspreyFlow_Core`, `REPO=~/away-admin3`)

- **Page test** (`npm exec --workspace apps/pages -- vitest run test/govuk/admin-datasets.test.ts`):
  - **red** with the words file alone and no section: `9 failed | 2 passed (11)`. DS9 and DS10 passed because an unknown section is
    already the 404 page and the anti-forgery check already runs first. They guard properties that already held;
  - **green**: `11 passed`. With the index, roles and teams tests: `48 passed`.
- **Planted faults at the call site**, each in `server/admin/datasets.ts`, each restored from git (`~/osprey-d246/admin3/plant.py`):

  | Plant | Red |
  | --- | --- |
  | the Authors asked before the list decides | DS3, DS4, DS8 |
  | the unit's refusal drawn as the dataset's page | DS8 |
  | `_csrf` in the egress body | DS5 |
  | the warning left out | DS6 |
  | the policy form for a composite | DS7 |
  | a write's unit refusal made the 404 page | DS8 |

- **Keyboard and scripts off** (`npm exec --workspace apps/pages -- playwright test --config test/govuk/playwright.config.ts
  keyboard/admin-datasets.spec.ts scripts-off/admin-datasets.spec.ts`):
  - green `4 passed`;
  - red with *Save egress* planted as `type="button"`: both egress cases failed, `2 failed, 2 passed`.
- **Scenario test:**
  - **red** against `spec/08` and `FUNCTIONS.yaml` without DS: `14 failed, 5 passed`;
  - **green** `19 passed`, its 12 plants included.
- **Checks:**
  - lint and typecheck: pass (a typecheck error in the test's form lists, found by this run, was fixed);
  - `no_react_check`: `PASS`;
  - ruff: pass;
  - the row's pytest list: `843 passed, 2 failed` at first. The two failures were `test_page_lists_merge.py`'s side-by-side section
    merge, whose synthetic second section was named `datasets`, now a real one. It now uses two synthetic names (`samplea` and
    `sampleb`; `operations` is the other chain's), and gives `29 passed`.
- **Not run:** the whole `npm test --workspace apps/pages` suite. The brief's instructions say to run the part's own files while
  building. The admin page tests are green (above).

## Files touched

- New:
  - `apps/pages/server/admin/datasets.ts`;
  - `apps/pages/server/views/adminDatasetsWords.ts`;
  - `apps/pages/tree-govuk/admin/datasets.njk`;
  - `apps/pages/test/govuk/adminDatasetsConduit.ts`;
  - `apps/pages/test/govuk/admin-datasets.test.ts`;
  - `apps/pages/test/govuk/{keyboard,scripts-off}/admin-datasets.spec.ts`;
  - `OspreyFlow_Build/tests/glass_trees/test_govuk_admin_datasets_scenario.py`.
- Changed:
  - `apps/pages/server/admin/sections.ts`: one import and one list line;
  - `apps/pages/FUNCTIONS.yaml`: the `admin` row's ids;
  - `OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md`: Scenario DS;
  - `apps/pages/test/govuk/admin-index.test.ts`: AX12's groups are now People, Data, Policies;
  - `OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py`: synthetic section names.
- The merge commit's one conflict was `server/types/glassShared.d.ts`. Both sides were additive and both were kept.

## Shared lists added to

- `server/admin/sections.ts`: `datasets`;
- the `admin` row's `scenario`: DS1 to DS11;
- `spec/08`: Scenario DS.

## Built to (a), for the owner to confirm

1. **O-A4, the unit:** settled by RULINGS.md and the owner's answer. The page adds no rule, and the Conduit's refusal is drawn in words
   (DS8). **The brief's DS8 ("`dataset_not_found` from a write: the 404 page") is replaced by that answer.** A `dataset_not_found`
   for a dataset the list holds is the words; for an id the list does not hold, it stays the 404 page.
2. **Where the controls sit:** (a), on the dataset's own page; the table is read-only.
3. **The approvers:** (a), shown as React shows them, by name ("Can approve: …"), not only as a count.
4. **When the warning shows** (the brief says "with one approver"): **as React draws it**, only while the dataset *holds* *Second
   person reviews* and fewer than two can approve (`Datasets.tsx`, `held === "second_person_reviews" && approvers.length < 2`). A
   dataset under *Author promotes* with one approver gets no warning, as in React.
5. **The refusal's status:** another unit's dataset's page and refused write answer **403** with the words. The Conduit says 404.
   A 403 is the honest status for "you may not", and it tells nothing the list does not.

## For the owner

- **The list itself is not filtered by unit.** `GET /v1/admin/datasets` (`app.py` `admin_datasets_route`) still returns every
  dataset's name, unit, egress and policy to every holder of `administer_system`. SE4c guarded the routes on one dataset, not the
  list. This page shows what the list sends, as React does. Whether the list should be cut to the administrator's own unit is an
  access rule, and so yours. It is not changed here.

## Gaps in a test, listed

- A Conduit answer of 401 on the list or a write, or an unreachable Conduit, has no case of its own. It takes the shared path the
  Roles section's tests cover.
- An empty list ("There is no dataset yet.") has no case.
- A 422 from the Conduit on a write the page did not foresee is "could not be done just now", with no case.
- No access rule is left unproven: the list (DS2), the Authors (DS3, DS8) and each write (DS8, DS9) have their cases.

## What could not be checked

- The real Conduit was not run. The fixture's refusal order is read from `app.py` at `admin_datasets_route`,
  `set_dataset_egress_route`, `set_dataset_promotion_policy_route`, `_admin_dataset_of_own_unit` and
  `admin_dataset_authors_route` as they stand on main today.
- **FastAPI's order of the 403 and the 422 is taken from how it resolves a route's dependencies, not measured.** The decorator's
  `require_right` dependency runs before the body is validated.

## Citations as they stand today (the brief's have moved)

`services/api/app.py`:
- `admin_datasets_route` `:21585` (brief `:21448`);
- `set_dataset_egress_route` `:21604` (brief `:21466`);
- `set_dataset_promotion_policy_route` `:21629` (brief `:21490`);
- `_admin_dataset_of_own_unit` `:21665`;
- `admin_dataset_authors_route` `:21756` (brief `:21603`);
- the `dataset_not_found` handler `:22030`.

`packages/schemas/admin.py` is unchanged: `AdminDataset` `:280`, `DatasetPromotionPolicyInput` `:303`, `AdminDatasetAuthors` `:323`,
`DatasetEgressInput` `:382`.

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
