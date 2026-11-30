# IS2c2 away report: reference lists created without a Make live, given rows from the dataset's own files

Away build session, 29 November 2026, working alone. The branch is `away/IS2c2`, made from `away/IS2c1` at `076d9c2c3`. I
merged nothing. The brief is `drafts/studio-editor`'s `slices/drafts_2026-11-29/studio_editor/IS2c2.md`.

It works under decisions already accepted:
- ADR-152 decision 11, row X6: "a reference list created without a Make live (S20)";
- ADR-140 Amendment 22, item 4.

Two of the owner's answers settle its questions:
- **O9 (a):** the rows come from one of the dataset's own files in the ingest folder, with no upload;
- **O1:** reference lists are in 0.7.0.

This part builds the GOV.UK page only. **A Default twin is owed for 0.7.5.**

> **For the owner before merge: this part adds a table** (`dataset_own_lists`, created by the list store's own bootstrap
> DDL). By rule D225 point 6, as `slices/IS6a.md` "Checks" says, the merge waits for your word.

## What was built

### Round 1, the Conduit

- **`POST /v1/datasets/{dataset_id}/reference-lists`** (`create_dataset_reference_list`).
  - It sits behind `edit_target_model`, `StudioDatasetDep` and the composite refusal (`refuse_changing_a_composites_model`),
    so the same dependencies as `_CHANGES_THE_MODEL`. They are written out in full because that list is defined further
    down the file.
  - Its body is `DatasetOwnListInput`: `name` and `key_column`, nothing else.
  - It answers 201 with `DatasetOwnList`, and makes **no new model version**.
  - A name the dataset already has, whether created or among its kept lists (case aside), is refused in words
    (422 `list_refused`, "this dataset already has a list named “…”: choose another name").
  - It is audited as `create_reference_list`.
- **`GET /v1/datasets/{dataset_id}/reference-lists`** (`read_dataset_reference_lists`), behind the same right and gate.
  - It answers the dataset's own lists, those its live model names and those it created, each with its key column and the
    highest version kept (`None` before its first rows).
  - It is audited as `read_reference_lists`.
  - **This read is not in the brief.** The page needs it: a list created with no rows yet is in no other read, because
    `…/offered` lists only lists with rows. See "Of the owner's kind".
- **The dataset's own lists are one set,** `list_connector.own_list_ids`: the ids the live model names, plus the lists the
  dataset created. All four readers take it from there:
  - the import's `named` check (`import_dataset_own_list`);
  - the rules' lists (`rule_editor.own_lists`, its three callers, and the offered route);
  - a Lookup's lists (`studio_staging.dataset_reference_lists`).
- **The import's first import** takes its name and key column from the created list's record when they are not sent.
- **The store.** `ListStore.create_own` and `ListStore.own` exist on `InMemoryListStore` and `PostgresListStore`.
  - The Postgres table is `dataset_own_lists`, with a unique index on `(dataset_id, lower(name))`.
  - The twin refuses what that index refuses (rule 15).
  - A stand-in `ListStore` without the methods is read as having created none (`created_lists`'s `hasattr`), so the
    existing route test fakes keep working.
- **The schemas:** `DatasetOwnListInput`, `DatasetOwnList` and `DatasetOwnListView` (`packages/schemas/list_connector.py`).
  The TypeScript is regenerated, and `schemas-check` reads "639 generated types match".
- **The spec (rule 11):**
  - `spec/09` §9's reference-lists paragraph gives the rule;
  - `spec/01` has a sentence beside `ReferenceList`;
  - `spec/03` has the two routes' lines and the import's note.
- **`ROUTE_RIGHTS`:** `create_dataset_reference_list` and `read_dataset_reference_lists`, both with `edit_target_model`.
- **The live store case:** `test_a_dataset_s_own_lists_are_kept_with_it_and_one_name_once` (twin and Postgres), in the
  existing `test_list_connector_store.py`.

### Round 2, the page

The lists are the GOV.UK Model page's own view, as Make live and the versions are: `GET /studio/model?case=…&view=lists`. It
is linked as "Reference lists" under the page's opening words.

**What it reads, as the person:**
- `GET …/reference-lists`: the table;
- `…/offered`: the deployment-wide subscriptions, named in a sentence and never put in the table with a version;
- `GET /v1/datasets/{id}/source-files`: the files.

Each read the Conduit refuses takes its part away, and one sentence says why:
- without `edit_pipelines`, the subscriptions are not named;
- without `add_ingest_files`, no *Give it rows* form is drawn, and the sentence names the right.

A read that failed is said, never drawn as none (rule 2).

**The table** is a GOV.UK table with the caption "The dataset's own lists", the columns Name, Key column and Version, and a
row header per list. A list with no rows reads "No rows yet".

**Add a list** (`action=add-list`) sends exactly `{name, key_column}`.
- On a 201, a banner, said once: "Depots was added. Give it rows from one of the dataset's own files."
- An empty field is said on the page, and nothing is sent.
- The Conduit's refusals are said in its words, with what was typed kept.

**Give it rows** (`action=list-rows`) is a form on each list.
- It holds a select of the dataset's own files **by name**. No path is ever drawn in the page: the location is found again
  on the server.
- It sends `{location}`, with the list's name and key column **on its first import only**.
- The banner is the Conduit's own `words` ("Depots is now version 1").
- A file the listing does not hold (forged) is sent as given, and the Conduit refuses it in its words
  (`source_not_offered`). Nothing is imported.
- A post by someone the Conduit refuses is still posted, and is refused there.

**The other changes:**
- The fake (`modelLiveConduit.ts`, `answerLists`) refuses in the real routes' order. Each read and write checks its own
  right (`edit_target_model`, `edit_pipelines`, `add_ingest_files`), then the gate, then the composite, the body, the file
  offered, and the list being the dataset's own. It is hooked into `fakeConduit.ts` with one field (`lists`).
- **Scenario ML gains rows ML22 to ML30**, in place, and the section's opening says what IS2c2 adds. The scenario test takes
  the rows, `model-reference-lists.test.ts`, the template and the walk step `addAListAndGiveItRows` (ML29 and ML30).
- GS1's MS17 allows the "Reference lists" link. GS1's tab order gains `"a: Reference lists"` after the tabs, and one more
  Tab where its walks count from "5 Releases".

## Red and green

The commands run from `OspreyFlow_Core` through `REPO=/home/ospreyflow_build/away-model bash ~/osprey-d246/d246_ns.sh`.

- **Round 1, red** (`c87d0d870`): `pytest … test_reference_list_create_route.py
  test_route_rights.py::test_every_route_names_the_right_the_table_gives_it` gave 6 failed, since there was no route.
- **Round 1, green:** 6 passed.
- **The brief's round-1 checks:** `test_list_connector`, `test_list_connector_routes`, `test_reference_list_rows`,
  `test_studio_staging_routes`, `test_route_rights`, `test_rule_editor`, `test_subscribed_lookup_call_sites` and
  `test_lookups_off_the_loop`, with this part's file, gave 109 passed and 3 failed. The 3 are `test_route_rights`'s live
  cases (Postgres).
- **`test_rule_editor_routes.py` is live too:** all 10 cases fail on the branch's base with this part's changes taken out.
  It is not this part's.
- **Round 1's plants** (`/tmp/is2b/c2plants.py`), each red:

| Plant | Red case |
| --- | --- |
| the import's `named` left as the live model's alone | `test_a_list_created_without_make_live_can_be_imported_into` |
| the right left off the create route | `test_a_reference_list_is_created_only_by_a_holder_of_edit_target_model` |
| a Lookup reading the live model's lists alone | `test_a_lookup_reads_a_list_created_without_make_live` |
| the gate left off the read | `test_another_datasets_list_is_never_readable` |
| the gate left off the write (with the composite refusal, which holds the gate too) | the same |
| the kept lists' names not checked | `test_a_name_the_dataset_already_has_is_refused_in_words` |

  The first gate plant on the write (`dataset_id: str` alone) stayed green. That is not a gap: the composite refusal
  depends on the gate as well, so the write is gated twice. The plant had to remove both to show red, and it does.
- **Round 2, red** (`eab79efcf`):
  - `vitest run test/govuk/model-reference-lists.test.ts`: 7 failed and 1 passed (the Default-tree guard);
  - ML29 and ML30: 2 failed;
  - the scenario test: 1 failed.
- **Round 2, green:**
  - the six Model page test files: 84 passed;
  - the scenario, route-pin and MS tests: 92 passed;
  - **the whole GOV.UK keyboard and scripts-off suite: 112 passed**;
  - all of `apps/pages` vitest: 1451 passed and 3 failed. The 3 are the two dot-named `TMPDIR` traversal probes (known
    since GR1a) and CS61's timeout under the full run, which passes alone;
  - `tsc`: no error in any file this part touches;
  - `ruff check .`: clean.
- **Round 2's plants** (`/tmp/is2b/c2page_plants.py`), each red:

| Plant | Red |
| --- | --- |
| a deployment-wide list in the table with a version | ML22 |
| an empty list sent | ML23 |
| the name sent again on a later import | ML24 |
| a file's path drawn in the page | ML24 |
| the Conduit's refusal said in the page's words | ML25 |
| a rows form drawn for a person with one right | ML26 |
| subscriptions named when their read was refused | ML27 |
| a failed read drawn as no lists | ML28 |
| no link to the lists on the Model page | ML29 and ML30 |

## Files touched

- **Conduit:**
  - `services/api/app.py` (two routes; the import's `named`; the offered route's own lists);
  - `services/api/list_connector.py` (store methods, DDL, `own_list_ids`, `created_lists`, `already_named`);
  - `services/api/rule_editor.py`, `services/api/studio_staging.py`;
  - `packages/schemas/list_connector.py`, and the generated TypeScript for the three models, with `index.ts`.
- **Spec:** `spec/01`, `spec/03`, `spec/09`, and `spec/08` (ML22 to ML30).
- **Page:** `apps/pages/server/model.ts`, `server/views/modelLiveWords.ts`, the new
  `tree-govuk/studio/model-reference-lists.njk`, and `tree-govuk/studio/model.njk`.
- **Tests:**
  - new: `tests/services/api/test_reference_list_create_route.py` and
    `apps/pages/test/govuk/model-reference-lists.test.ts`;
  - changed: `test_route_rights.py`, `test_list_connector_store.py`, `test_govuk_model_live_scenario.py`,
    `test/support/modelLiveConduit.ts`, `test/support/fakeConduit.ts`, `test/govuk/studioMakeLiveWalk.ts`, both
    `model-make-live.spec.ts` files, `test/govuk/model-step.test.ts` and `test/govuk/studioModelWalk.ts`.

**Shared lists added to:** `ROUTE_RIGHTS` (two rows). There is no new page, route-list entry or FUNCTIONS row.

## Built to (a), for the owner to confirm

1. **The list record is kept with the dataset** (brief Q2), in a table of its own keyed by the dataset, `dataset_own_lists`.
   **That is a migration**, so the merge waits for your word (rule D225 point 6).
2. **The lists are a view of the Model page (`?view=lists`), not a section of the Model page itself,** as the versions are,
   for the same reason: GS1's pinned tables, and one read per view.
3. **The table is drawn from the new own-lists read, not from the offered route** as the brief says. The offered route
   lists only lists with rows, so a list just created would be invisible and could never be given its first rows. The
   offered route is still read, for the subscriptions alone.
4. **The view needs `edit_target_model`, as the whole Model page does.** So a holder of `add_ingest_files` alone cannot
   give a list rows here. ML26's "one right only" is built for the case the Model page can reach: the right to add lists
   without the right to give them rows.
5. **A list's first import takes its name and key from its record** when the page or a caller sends none. The page sends
   them on the first import anyway, as the brief says.
6. **A forged file name is posted to the Conduit as given,** and refused there in its words. The page does not refuse it in
   copied words.

## Of the owner's kind

- **The new table** (above).
- **A new read, `GET /v1/datasets/{id}/reference-lists`, behind `edit_target_model`.** It shows the names, key columns and
  versions of the dataset's own lists to a holder of the right that creates them.
  - Today those names are read through `…/offered`, behind `edit_pipelines`.
  - The only built-in role holding `edit_target_model` (`data_engineer`) also holds `edit_pipelines`, so no built-in role
    sees more than before.
  - A custom role (Admin › Roles) given `edit_target_model` without `edit_pipelines` would now see the dataset's own list
    names and versions. I judged this within the right that creates the lists, so not a widening that should stop the part.
    **Please confirm, or say to put the read behind `edit_pipelines` as well.**
- **Nothing else.** O9 is built as (a): the dataset's own files only, no upload. No key, secret or decision record is
  touched.

## What I could not check, and the gaps a stranger would list

- **The live cases.** The Postgres half of `test_a_dataset_s_own_lists_are_kept_with_it_and_one_name_once`, and
  `test_list_connector_store.py` generally, were not run, since the wrapper has no stores. The twin half takes the same
  `postgres` fixture, so it does not run here either.
- **No composite case for the create route.** The composite refusal is the same dependency every model change uses, and its
  own tests are elsewhere, but this file has no case of its own for it. It is a small gap, left for review.
- **The page against a real Conduit.** It was tested only against the fake, which copies the routes' words and order. In
  particular, the real `source-files` listing gives absolute container paths, and the page keeps them server-side by file
  name.
- **Two files of one name in the listing** (one placed by an operator, one uploaded): the page takes the first.

## Catch-up, 29 November 2026

A review session, alone, on branch `catchup/model` (worktree `~/away-rv-model`), on the owner's word of 29 November 2026.
**Level with `origin/main` at `7a256e323`.** The branch merged `catchup/studio`, then `away/IS2c2`, which holds IS4f, IS2b,
IS2c1 and IS2c2 and the first Studio unit through `away/IS5e1`. It then merged `origin/main` again, when main moved during the
session. No merge had a conflict.

**Tests run for the unit.** All through `~/osprey-d246/d246_ns.sh` at nice 19, from `OspreyFlow_Core`, with
`REPO=~/away-rv-model`.
- **pytest** (`-n 6 --dist loadgroup`) over the unit's Conduit files (`test_model_versions_route`, `test_target_models_store`,
  `test_list_connector_store`, `test_reference_list_create_route`, `test_route_rights`, IS4f's files and checks) and all of
  `tests/glass_trees`.
  - 2012 passed, 32 failed, 28 errors.
  - Every failure but one is a store connection refused.
  - The one assertion is finding C1, below.
- **`npm test --workspace apps/pages`:** 1452 passed, 3 failed and 1 expected fail (the 1456 tests).
  - The three failures are `case-views.test.ts` CS61 (a 5 s timeout), `assetsTraversal.test.ts` and `foundation.test.ts`'s
    traversal probes.
  - They fail the same way on a clean checkout of `origin/main` with the same `node_modules`, so they are main's or this
    machine's, not this unit's.
- **`playwright test --config test/govuk/playwright.config.ts keyboard/model-make-live.spec.ts scripts-off/model-make-live.spec.ts`:**
  8 passed.
- **The page tests after the merge with `7a256e323`**: `model-make-live`, `model-versions`, `model-reference-lists` and
  `model-step` (the brief's acceptance files).
- **The five Makefile checks** (`citation-check`, `ui-words-check`, `design-check`, `route-coverage-check`,
  `test-file-coverage-check`): green after C1 and IS4f's wiring fix.
- `schemas_check`: 639 types match.
- `ruff check .`: clean.

**C1, kind 1, shared by IS2c1 and IS2c2: FIXED.** `packages/glass-shared/src/shell/placesByRole.json` was never regenerated
for the new Conduit routes:
- `read_dataset_model_versions` (IS2c1);
- `create_dataset_reference_list` and `read_dataset_reference_lists` (IS2c2).

`test_place_routes.py::test_the_record_of_places_by_role_is_the_routes` was red, and so was
`test_glass_shared_admin_clients.py`'s check on it. I regenerated it with the generator's own switch,
`OSPREY_WRITE_PLACES_BY_ROLE=1`. The diff is those three names under `right:edit_target_model`'s `answered_hidden` and nothing
else (`d855745e4`).

**Event ends and analytics:** none. Nothing in IS2b, IS2c1 or IS2c2 draws, counts or groups by an event's end, or reads
cross-filter, histogram or first-seen. The impact groups pipelines by the types they write.

**IS2c2's own findings.**
1. **Kind 1: FIXED.** C1 above: `create_dataset_reference_list` and `read_dataset_reference_lists` were missing from the
   places record.
2. **Kind 2: FIXED** (`de42a48f0`). *Give it rows* checked the list id with `/^[A-Za-z0-9._:-]{1,200}$/`, which lets `.` and
   `..` through.
   - `v1()` encodes each segment, but `encodeURIComponent("..")` is `..`, and `new URL()` in `conduit.ts` then collapses
     `reference-lists/../import` to `/v1/datasets/{id}/import`.
   - No such route exists today, so this was harm-free.
   - It is now refused with a 400 before any call. The new case is in `model-reference-lists.test.ts`: red first (the call
     reached the fake, 404), then green.
   - `v1()` itself still passes dot segments for every caller in the pages service. That is a backlog row for the page
     service, not this part's.
3. **Kind 1: OPEN.** A list that the live model names but that has no rows yet, and was not created through IS2c2, never
   appears. `read_dataset_reference_lists` (`app.py`, "if list_id in kept or list_id in created") has no name or key
   column for it, since the model holds list ids only. So it gets no *Give it rows* form, though the brief puts that form
   "on each list". No test seeds such a list.
4. **Kind 1: OPEN.** *Give it rows* names a file by its name alone, and the first match wins (`model.ts`, `listRowsPost`).
   - `GET …/source-files` also lists the ingest root's and `uploaded/`'s own files, which ADR-099 Amendment 3 offers to
     every case.
   - So a shared `depots.csv` shadows the dataset's own `uploaded/<ds>/depots.csv`.
   - The fake lists only the dataset's own files, so no test can show this (rule 15).
   - The fix depends on question M2 in `MOD1_UNIT_REPORT.md`.
5. **Kind 3, backlog:**
   - The create route has no composite case.
   - Brief case 3's "a Lookup … in a Test" is tested by calling `dataset_reference_lists` directly. All six real call sites
     do pass `lists=list_store`.
   - Plausible, not tested: a release now packs rows of lists created without a Make live (`studio_release.py` reads
     `dataset_reference_lists`), but the `dataset_own_lists` record does not travel with it.
   - `test_reference_list_create_route.py` reuses main's `estabs.csv`/"establishments" fixture, where the INDEX asks for
     suppliers, orders, deliveries and depots. These are test words, not on screen.
   - The live Postgres cases were not run (no stores here).
6. **Kind 4, the owner's** (in `MOD1_UNIT_REPORT.md`):
   - M1: the new table `dataset_own_lists` needs his word (D225 item 6). RULINGS.md records none.
   - M2: do the shared ingest files count as "the dataset's own" under O9 (a)?
   - M3: the new `GET /v1/datasets/{id}/reference-lists`, which is outside the brief.
