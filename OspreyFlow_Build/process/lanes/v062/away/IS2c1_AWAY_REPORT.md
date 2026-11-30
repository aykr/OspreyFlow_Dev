# IS2c1 away report: the versions route, and the version history on the GOV.UK Model page

Away build session, 29 November 2026, working alone. The branch is `away/IS2c1`, made from `away/IS2b` at `4e558e3d7`. I
merged nothing. The brief is `drafts/studio-editor`'s `slices/drafts_2026-11-29/studio_editor/IS2c1.md`. It works under a
decision already accepted: ADR-152 decision 11, row X6, "a list of the model's versions". This part builds the GOV.UK page
only. **A Default twin is owed for 0.7.5.**

## What was built

### Round 1, the Conduit

**`GET /v1/datasets/{dataset_id}/model/versions`** (`services/api/app.py`, `read_dataset_model_versions`) sits behind
`_EDITS_THE_MODEL` (`edit_target_model`) and `StudioDatasetDep`, as `GET …/model` does. It answers `ModelVersions`:
- the versions made live, newest first, live then previous;
- for each one, its packs, its extensions' names (those in force at it), who made it live and when, and the version a
  revert copied.

A draft is never listed. The open draft is `GET …/model`'s, and a discarded one leaves no trace. The route filters by state
whatever the store holds. The read is audited as `read_model_versions`.

- **The schemas:** `ModelVersionSummary` and `ModelVersions` (`packages/schemas/dataset_model.py`), added to `ALL_MODELS`,
  with the TypeScript regenerated. `schemas-check` reads "636 generated types match".
- **`spec/03_CONDUIT_MIDDLEWARE.md`:** the route's line, beside the other model routes.
- **`test_route_rights.py`'s `ROUTE_RIGHTS`:** `read_dataset_model_versions: edit_target_model`.
- **The live store case:** `test_a_discarded_draft_leaves_no_version_on_postgres`, in the existing live file
  `tests/services/api/test_target_models_store.py`, so no new live-service file needs wiring.

### Round 2, the page

The version history is the GOV.UK Model page's own view, as Make live is (IS2b): `GET /studio/model?case=…&view=versions`.
It is linked as "See the version history" under the live model. It reads `GET …/model/versions`, then `GET …/model` to see
whether a draft is open.
- **The table** is a GOV.UK table. Its caption is "Versions of the domain model, newest first", its columns Version, State,
  Made live by, When and What it holds, with a row header per version. The state is in words ("Live", "Previous
  version").
- **Each previous version's row** has the form *Open a draft from version N*. It is `POST /studio/model` with
  `action=revert`, carrying `_csrf`, the case and that row's version. It sends exactly `{"version": N}` to
  `POST …/model/revert`.
  - On a 201, the Model page's banner reads "A draft was opened from version 2. It goes live as version 4 when made live."
    It is held in the session and said once.
  - With a draft open, no form is offered, and the sentence reads "A draft is open (version 4): make it live or discard it
    before opening a draft from an earlier version."
- **Refusals:**
  - 401, 403 and 404 give one sentence, with no version, count or id;
  - a 409 gives the Conduit's words (a draft opened meanwhile, a version that is not previous, no model yet), and a
    composite's takes the forms away;
  - anything else is "No draft could be opened just now".
- **A versions read that failed** is an alert and never "no versions" (rule 2).
- **The session key.** IS2b's `modelMadeLive` session key is now `modelBanner`, holding any banner of the Model page.
- **New files:**
  - `tree-govuk/studio/model-versions.njk`;
  - the words in `server/views/modelLiveWords.ts`;
  - the reader `readVersions` in `server/views/modelImpact.ts`.
- **The fake:** `modelLiveConduit.ts` answers `GET …/versions` and `POST …/revert` in the real routes' order:
  1. the right;
  2. the gate;
  3. the composite;
  4. the body;
  5. no live model;
  6. a second draft;
  7. a version that is not previous.

  A Make live there now keeps the version it replaced as previous.
- **Scenario ML gains rows ML14 to ML21**, in place, and the section's opening says what IS2c1 adds.
  `test_govuk_model_live_scenario.py` takes the new rows, `model-versions.test.ts`, the template, and a third walk step.

### Tests changed beyond the acceptance files

- GS1's MS17 (`test/govuk/model-step.test.ts`) allows the one "See the version history" link beside IS2b's.
- GS1's `studioModelWalk.ts` tab order ends with `"a: See the version history"`.
- The make-live walks gain `openADraftFromAVersion`, as ML20 (keyboard) and ML21 (scripts off).

## Red and green

The commands run from `OspreyFlow_Core` through `REPO=/home/ospreyflow_build/away-model bash ~/osprey-d246/d246_ns.sh`:
- **Round 1, red** (`3b4137867`). `pytest … test_model_versions_route.py test_route_rights.py::test_every_route_names_the_right_the_table_gives_it`
  gave 6 failed, since there was no route.
- **Round 1, green.** 6 passed. The brief's round-1 checks, run together (`test_model_versions_route`,
  `test_dataset_model_routes`, `test_target_models`, `test_target_model_draft_owner`, `test_model_draft_expected_version`,
  `test_route_rights`, `test_target_models_store`, `tests/schemas`), gave 354 passed. The 23 errors and the other
  failures are store connections refused (Postgres on 59992). The drift gate failed once, because the TypeScript had been
  generated before I rewrapped two docstrings. After regenerating, `schemas-check` matches.
- **Round 1's plants** (`/tmp/is2b/c1plants.py`), each red:

| Plant | Red case |
| --- | --- |
| the store's list returned unfiltered | `test_the_open_draft_is_not_a_version` |
| oldest first | `test_versions_are_listed_newest_first` |
| no right on the route | `test_versions_are_listed_only_to_a_reader_of_the_dataset` |
| no dataset gate | the same |
| not audited | `test_the_read_is_audited` |

- **Round 2, red** (`2bb31e298`):
  - `vitest run test/govuk/model-versions.test.ts`: 6 failed and 1 passed (the Default-tree guard);
  - the walks' ML20 and ML21: 2 failed;
  - the scenario test: 1 failed, since there was no template yet.
- **Round 2, green:**
  - `model-versions`, `model-make-live`, both `model-step` files and `model-proposals`: 76 passed;
  - the scenario, route-pin and MS tests: 92 passed;
  - **the whole GOV.UK keyboard and scripts-off suite: 110 passed**;
  - all of `apps/pages` vitest: 1443 passed and 3 failed. Two failures are the dot-named `TMPDIR` traversal probes, known
    since GR1a. The third is CS61's 5-second timeout under the full parallel run, and it passes alone.
  - `tsc`: no error in any file this part touches. The errors left are ones it does not touch: `studioModelWalk.ts`'s
    `document` in `page.evaluate`, glass-shared, and `modules/`.
- **Round 2's plants** (`/tmp/is2b/c1page_plants.py`), each red:

| Plant | Red |
| --- | --- |
| the table without its caption | ML14 |
| a version the page picks, not the row's | ML15 |
| the form drawn with a draft open | ML16 |
| the Conduit's refusal said in the page's words | ML17 |
| the refusal saying the Conduit's reason | ML18 |
| a failed read drawn as no versions | ML19 |
| no link to the history on the Model page | ML20 and ML21 |

## Files touched

- **Conduit:** `services/api/app.py` (the route), `packages/schemas/dataset_model.py`, the generated
  `ModelVersionSummary.ts`, `ModelVersions.ts` and `index.ts`, and `spec/03_CONDUIT_MIDDLEWARE.md`.
- **Page:** `apps/pages/server/model.ts`, `server/views/modelLiveWords.ts`, `server/views/modelImpact.ts`, the new
  `tree-govuk/studio/model-versions.njk`, and `tree-govuk/studio/model.njk`.
- **Tests:**
  - new: `tests/services/api/test_model_versions_route.py` and `apps/pages/test/govuk/model-versions.test.ts`;
  - changed: `test_route_rights.py`, `test_target_models_store.py`, `test_govuk_model_live_scenario.py`,
    `test/support/modelLiveConduit.ts`, `test/govuk/studioMakeLiveWalk.ts`, the two `model-make-live.spec.ts`,
    `test/govuk/model-step.test.ts` and `test/govuk/studioModelWalk.ts`;
  - `spec/08_ACCEPTANCE_SCENARIOS.md` (ML14 to ML21).

**Shared lists added to:** `ROUTE_RIGHTS` (one row). Nothing else: no new page, route list entry or FUNCTIONS row.

## Built to (a), for the owner to confirm

1. **The open draft is not a version** (brief Q1). `GET …/model` gives it.
2. **The live test is in `test_target_models_store.py`, already wired** (brief Q2). No `ci.yml` change is needed.
3. **The history is a view of the Model page (`?view=versions`), linked from the live model, not a table on the Model page
   itself.** GS1's page tests pin its two tables, and an extra read on every Model page view would be paid by every reader.
   The brief's "on the GOV.UK Model page" is read as the page's own view, as Make live's is.
4. **The read is audited** as `read_model_versions`. The brief says "audited as the model read is", but the model read
   (`GET …/model`) is not audited today. I took the brief's intent: a read of the record of what was made live, by whom,
   is worth a line.

## Of the owner's kind

None. The route is X6's, already accepted, and opens nothing to anyone the model read does not already reach.

## What I could not check, and the gaps a stranger would list

- **The live Postgres case** (`test_a_discarded_draft_leaves_no_version_on_postgres`) was not run: the wrapper has no
  stores.
- **The page against a real Conduit.** It was tested against the fake only, which copies the routes' order and words.
- **Packs are named by their ids** ("niem 2") in What it holds, not by their labels. The labels live in the Model page's
  pin fields. A small words step if wanted.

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

**IS2c1's own findings.**
- **Kind 1: FIXED.** C1 above: `read_dataset_model_versions` was missing from the places record.
- **Kind 2:** none found. The versions route answers byte for byte alike for another dataset, a composite-only reader and
  another unit (`test_model_versions_route.py`). ML18 does the same for the page.
- **Kind 3, backlog:** `test_model_versions_route.py`'s docstring says "a dataset with no live model yet has no versions".
  Its case reads `ds-a`, which has a live model, so that claim is never tested.
