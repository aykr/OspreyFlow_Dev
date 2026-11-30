# AD3i · Admin › Datasets: a dataset's owners, by account id (an away build report)

**Branch:** `away/AD3i`, cut from `away/AD3h`. **Brief:** `drafts/admin-frame:OspreyFlow_Build/process/lanes/v062/slices/drafts_2026-11-28/admin_frame/AD3i.md`.
**Built on 29 November 2026** by an away build session on the build account, working alone on the owner's word of that day. The GOV.UK
tree only, with no Default-tree twin. No merge was needed: AD3h is this branch's parent.

## What was built

- **Who answers for a dataset, on its own page.** The page has an *Authors* heading with React's sentence
  (`TEAM_WORDS.authors`, glass-shared). Then:
  - the Authors by name, each who may approve marked "· can approve promotions";
  - "an account without a name" for an account with no directory name, never its id (question 2 (a));
  - the team, when one owns it;
  - *Change owner of {name}*.
  A dataset that is not live says React's "Not live yet: who answers for it is asked at its first Make live." and offers no link.
- ***Change owner…*** at `&dataset=<id>&owners=1`. It is React's one field: "New owners of {name}: people's account ids, separated by
  commas".
  - It sits in a fieldset whose legend is "Who answers for {name}?", with React's note, *Save owners* and *Cancel*.
  - The field is filled with the present Authors' accounts, as React fills it.
  - Drawing it asks the list and the Authors only, **never a list of people or roles**, so no read is widened (question 1 (a)).
- **The save.** The field is read as React reads it: split at commas, each trimmed, the blanks dropped.
  - Nothing left is refused on the page, and nothing is sent.
  - Otherwise one `PUT /v1/admin/datasets/{id}/owners` with exactly `{"people": […]}`, then a `303` and React's "{name}'s Authors
    are now {names}." once, by name.
- **Refusals:**
  - each `owner_needed` is the Conduit's `detail` as a sentence in the error summary, with the answer kept;
  - a not-live dataset's form is the 404 page; a post for one by hand is the Conduit's words;
  - another unit's dataset's form and write are AD3h's refusal in words, and nothing is changed;
  - 403 is the 404 page.
- **The fixture** gains `PUT …/owners`, refusing in `change_dataset_owners_route`'s order:
  1. `DatasetOwners` (`extra="forbid"`; naming nobody is 422);
  2. the unit (404);
  3. no home case (409);
  4. `_owners_allowed`: a team under `people_only`, `teams_only` with people, no directory, then accounts the directory does not
     know as people.
  It then sets the home case's Authors to exactly the people named.
- **Small changes to AD3h's code:**
  - `noName` is now the brief's "an account without a name", in the approvers' line too;
  - a 409's `detail` is drawn through `sentence()` (capitalised, with a full stop). The composite's words already had one.

## Red, then green (through `~/osprey-d246/d246_ns.sh`, from `OspreyFlow_Core`, `REPO=~/away-admin3`)

- **Page test** `test/govuk/admin-dataset-owners.test.ts` (DS12 to DS21):
  - **red** against AD3h's section, with the fixture's route: `9 failed | 12 passed (21)` (with AD3h's 11). DS20 passed, since the
    anti-forgery check runs first;
  - **green**: `21 passed`. With the index test: `36 passed`.
- **Planted faults** (`~/osprey-d246/admin3/AD3i_plants.json`, each restored from git):

  | Plant | Red |
  | --- | --- |
  | a people list read to draw the form | DS13 |
  | the blanks kept | DS14, DS16 |
  | `_csrf` in the body | DS14, DS15, DS17, DS18, DS19 (the fixture refuses it as `extra="forbid"` does) |
  | the form for a dataset not live | DS18 |
  | another unit's write as the 404 page | DS19 |
  | the refusal drawn as its code | DS17, DS18 |
  | an Author drawn by id | DS12, DS15 |

- **Keyboard and scripts off:**
  - green `6 passed`, the new DS21 case in each spec;
  - red with *Save owners* planted as `type="button"`: both DS21 cases failed.
- **Scenario test:**
  - **red** with `spec/08` and `FUNCTIONS.yaml` at AD3h's rows: `10 failed, 11 passed`;
  - **green** `21 passed`, two plants added.
- **Checks:**
  - lint, typecheck, `no_react_check` (`PASS`) and ruff: pass;
  - the admin scenario, functions, merge, parity, words and no-client tests: `181 passed`;
  - the whole pages suite was not run (the part's own files only, as instructed).

## Files touched

- New: `apps/pages/test/govuk/admin-dataset-owners.test.ts`.
- Changed:
  - `server/admin/datasets.ts`;
  - `server/views/adminDatasetsWords.ts`;
  - `tree-govuk/admin/datasets.njk`;
  - `test/govuk/adminDatasetsConduit.ts`;
  - `test/govuk/{keyboard,scripts-off}/admin-datasets.spec.ts`;
  - `spec/08`: DS12 to DS21, and the status line;
  - `FUNCTIONS.yaml`;
  - `test_govuk_admin_datasets_scenario.py`.

## Shared lists added to

The `admin` row's ids, DS12 to DS21. No new section.

## Built to (a), for the owner to confirm

1. **The field:** (a), React's comma-separated account ids, people only. No list of people is read (DS13 proves it).
2. **Names:** (a), "an account without a name".
3. **The field's starting value holds the present Authors' account ids** (React's `begin`). An account id is never in the page's
   text, but it is in the input's `value`, because the field is a field of account ids. This is React's design and the brief's (a).
4. **A refusal's words name the account ids the administrator typed**: the Conduit's "…: svc-loader is not one". They are the
   administrator's own input, kept in the field anyway, and drawn in the Conduit's words as React draws them.

## Gaps in a test, listed

- A team that owns a dataset ("Team: {name}.") has no case. The Conduit's route sends a team only once teams own datasets.
- A 422 from the Conduit that the page did not foresee is "could not be done just now", with no case.
- The `people_only` refusal of a team cannot be reached from this form, which sends people only. The fixture models it, but no case
  posts a team.
- No access rule is left unproven: the Authors' read (DS12), no widened read (DS13), the write (DS19), and the unit for both the form
  and the write (DS19).

## What could not be checked

- The real Conduit was not run. The refusal order is read from `app.py` `change_dataset_owners_route` (`:21793`) and
  `_owners_allowed` (`:12397`) as they stand on main.
- React's "{name}'s" is kept literally ("Suppliers's").

## Citations as they stand today

- `services/api/app.py`:
  - `change_dataset_owners_route` `:21793` (brief `:21639-21676`);
  - `_owners_allowed` `:12397`;
  - the `OwnerNeeded` handler `:12374` (brief `:12239-12303`).
- `packages/schemas/dataset_model.py`: `DatasetOwners` `:205-220` (unchanged).
- `apps/workspace/src/admin/sections/Datasets.tsx`: *Change owner…* `:323`, the legend `:332`, the label `:334`, the note `:341-343`,
  *Save owners* `:345`, "Not live yet" `:310`.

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
