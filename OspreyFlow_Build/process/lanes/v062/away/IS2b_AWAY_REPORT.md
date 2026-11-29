# IS2b away report: Make live on the GOV.UK Model page, with the impact read first

Away build session, 29 November 2026, working alone. The branch is `away/IS2b`, made from `away/IS4f` at `1dc518bd6`.
Its first commit (`a76a6d79d`) merges `away/IS5e1`, which carries GS0, GS1, GS2 and IS2d (built, not yet on main): the
owner's exception, and the only merge made. The brief is `drafts/studio-editor`'s
`slices/drafts_2026-11-29/studio_editor/IS2b.md`.

- **O8 (a), settled by the owner:** any holder of `edit_target_model` may make a draft live, against the version they
  read.
- This part builds the GOV.UK page only. **A Default twin is owed for 0.7.5.**

## What was built

### The page

The page is the GOV.UK Model page's own view. It is not a module of its own, for two reasons:
- a page's id must be its `FUNCTIONS.yaml` row (`server/pages.ts`), and Make live has no row, because the React screen has
  no such function;
- the brief's own address is `?view=make-live`.

**`server/model.ts`** (`studio-model-text`, both trees), the GOV.UK tree's alone. On the Default tree the view is ignored
and the action is refused as not understood (400).

**`GET /studio/model?case=…&view=make-live`** reads `GET …/model/impact`, then `GET …/model` for the draft's maker and
whether this is the first Make live. It draws, in words:
- the versions: "Version 4 becomes live; version 3 becomes a previous version", or the first live model;
- whose draft it is, with who may make it live;
- what changes, as a GOV.UK summary list: packs added, removed and repinned; types added, retired and in force again;
  types whose definition changes;
- the pipelines that will need attention, as a GOV.UK table with a caption, column headers and a row header per pipeline.
  Each row gives its reason in the Conduit's words, `flag_reason` for the version going live. The pipelines come from the
  impact, never the registry;
- the cases;
- the composites, by name, never counted;
- "Loaded data is never rewritten".

**`POST /studio/model` with `action=make-live`** carries `_csrf`, the case, and the version read, hidden. It sends exactly
`{"version": N}`.
- At a first Make live it sends `{"version": N, "owners": {"people": [me], "team": …}}`, from the fieldset *Who answers
  for this dataset*. The person is proposed first and ticked, and may untick. A team is given by its name in a text field.
- A first Make live that names no one is refused on the page, and nothing is sent.
- On a 200, the banner "Version 4 is live; 1 pipeline needs attention." is held in the session. The page sends a 303 to
  the Model page, which says the banner once. It never goes in the address.
- **Refusals:**
  - 401, 403 and 404 give one sentence and nothing of the impact;
  - 409 `composite_read_only` gives its words and no form after;
  - 409 `owner_needed` gives its words, and the owners fieldset is offered with what was entered;
  - 409 `model_refused` and `no_model_yet` give their words, with the impact read again and what was entered kept;
  - any other 4xx is "refused (N)";
  - a failure is "could not be made live just now".
- An impact the page cannot read is an alert, never "nothing changes" (rule 2), and no form is offered.

### Shared files

- `tree-govuk/studio/model-make-live.njk` (new).
- `tree-govuk/studio/model.njk`: the link "Make this draft live" under the draft, and the success banner.
- `server/views/modelLiveWords.ts` (new): the words.
- `server/views/modelImpact.ts` (new): the impact read whole, or not at all.
- `server/app.ts`: one line, `app.locals["tree"] = tree`, so a module both trees share can tell which tree draws a view.
- **Scenario ML** in `spec/08`, directly after MP, rows ML1 to ML13. Each cites the Conduit source's words, since no React
  screen exists. ML9, ML10, ML12 and ML13 are the page's alone and say why.
- `tests/glass_trees/test_govuk_model_live_scenario.py` (new) holds the table, the tests, the cited words, the route listed
  once, the module's GOV.UK-only guard, the forbidden words and the walks in step. It has eight plants of its own.
- It is added to `test_route_pins.py`'s `SCENARIO_TESTS`.

### The fake

`test/support/modelLiveConduit.ts` (new) refuses in the real routes' order:
1. the right;
2. the dataset's gate (404 `not_found`);
3. the composite;
4. the body (`MakeLiveInput`, extra forbidden, owners naming someone);
5. no draft;
6. the owners: first without them, given again, or an unknown team;
7. the version.

It is hooked into `fakeConduit.ts` with one call and one field (`makeLive`), as IS2d's proposals were.

### A test changed beyond the brief's acceptance files

- GS1's `test/govuk/model-step.test.ts` MS17 says the place adds no link. It now allows exactly the one "Make this draft
  live" link, which it asserts is there, and still refuses any other link, select or textarea.
- GS1's `test/govuk/studioModelWalk.ts`: the tab order gains `"a: Make this draft live"`, and the Tab counts from
  "5 Releases" gain one.

## Red and green

The commands are run from `OspreyFlow_Core` through `REPO=/home/ospreyflow_build/away-model bash ~/osprey-d246/d246_ns.sh`:

```
npm exec --workspace apps/pages -- vitest run test/govuk/model-make-live.test.ts
.venv/bin/python -m pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_model_live_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py
sh -c 'cd apps/pages && npx playwright test --config test/govuk/playwright.config.ts keyboard/model-make-live.spec.ts scripts-off/model-make-live.spec.ts'
```

- **Red,** committed as `72f2ecf29`, before any page code:
  - vitest: 10 failed and 2 passed. ML9 passes on main because the anti-forgery check refuses every POST before a route is
    matched. The Default-tree guard passes because the action is unknown there;
  - pytest: 2 failed (the real inputs, and the forbidden-word plant), because there was no template or words file yet.
- **Green:**
  - `model-make-live.test.ts`: 12 passed;
  - the keyboard and scripts-off walks: 4 passed;
  - the scenario, route-pin and MS scenario tests: 92 passed.
- **Planted faults, each alone, restored after each** (`/tmp/is2b/plant.py`):

| Plant | Red |
| --- | --- |
| the pipelines drawn from the registry, not the impact | ML1 (and ML11) |
| `owners` sent when not the first | ML2 |
| the maker sent with no box to untick | ML3 |
| no owner named, and sent anyway | ML4 |
| the draft's new version taken silently | ML5 |
| a form offered after a composite's refusal | ML6 |
| a count of composites | ML7 |
| the refusal saying the Conduit's reason | ML8 |
| a failed impact read drawn as no draft or no change | ML10 |
| the link left off the Model page | ML12 and ML13, all four walks |

- **The wider runs:**
  - The whole GOV.UK keyboard and scripts-off suite (`keyboard/ scripts-off/`): 108 passed.
    - Its first run found 6 failures in GS1's Model walks (GM1 to GM3, GMO1 to GMO3). They pin the tab order, and the new
      link adds a stop. `studioModelWalk.ts` now has `"a: Make this draft live"` after the tabs, and one more Tab in each
      walk that counts from "5 Releases". After that, all 108 pass.
  - `npm exec --workspace apps/pages -- vitest run` (all of `apps/pages`): 1435 passed and 4 failed.
    - Two failures are the asset traversal probes: the wrapper's dot-named `TMPDIR`, known since GR1a.
    - The other two are CS61 and BD26, which ran out of time under the full parallel run at nice 19 (5020 ms and 1584 ms).
      Both pass alone (`-t "BD26|CS61"`: 24 passed).
  - `tests/glass_trees`: 1915 passed, 24 skipped. The one failure was this part's own forbidden-word check, caught on
    `recipe_id` in the words file, and fixed by moving the impact reader into `modelImpact.ts`. The scenario and route-pin
    tests now pass.
  - `npx tsc -p apps/pages/tsconfig.json --noEmit`: no error in any file this part touches. Its errors in
    `packages/glass-shared/src/index.ts` and `apps/pages/modules/*` are in files this part does not touch, and come from
    the pages tsconfig over browser modules.

## Files touched

- Product:
  - `OspreyFlow_Core/apps/pages/server/model.ts`, `server/app.ts`;
  - new `server/views/modelLiveWords.ts` and `server/views/modelImpact.ts`;
  - new `tree-govuk/studio/model-make-live.njk`, and `tree-govuk/studio/model.njk`.
- Tests:
  - new `test/govuk/model-make-live.test.ts`, `test/govuk/keyboard/model-make-live.spec.ts`,
    `test/govuk/scripts-off/model-make-live.spec.ts`, `test/govuk/studioMakeLiveWalk.ts` and
    `test/support/modelLiveConduit.ts`;
  - changed `test/support/fakeConduit.ts` (one hook) and `test/govuk/model-step.test.ts` (MS17).
- Build:
  - `spec/08_ACCEPTANCE_SCENARIOS.md` (Scenario ML);
  - new `tests/glass_trees/test_govuk_model_live_scenario.py`, and `test_route_pins.py` (one line).

**Shared lists added to:** `test_route_pins.py`'s `SCENARIO_TESTS`, one line. There is no new route, so `routes.yaml` is
unchanged, since the view is `/studio/model`'s. `pageList.ts` and `FUNCTIONS.yaml` are unchanged. The Default twin is owed
for `DEFAULT_TWINS_0.7.5.md`, which is the conductor's to add.

## Built to (a), for the owner to confirm

1. **The address is the Model page's own view, `?view=make-live`**, as the brief says, and not a page of its own. A
   page's id must be a `FUNCTIONS.yaml` row, and Make live has none.
2. **The owners' team is a text field, not a select** (brief Q2). The only read of teams is
   `/v1/admin/teams…`, behind `manage_people`, which a data engineer does not hold. The Conduit checks the name either way.
3. **How the page knows a Make live is the first: no live version yet.** The Conduit's own test, whether the dataset has a
   home case, has no read a data engineer may make. Where the two differ, the Conduit's `owner_needed` is said in its words:
   - a dataset with a live model but no owners is asked for its owners, and the fieldset is then offered;
   - a dataset with owners but no live model is told so, and the page then posts without owners.
4. **The form is offered to anyone who can read the impact** (O8 (a)). The page says whose draft it is, and every post goes
   to the Conduit, which decides.

## Of the owner's kind

Nothing new. O8 is built as (a), which is today's Conduit. No Conduit file, key or decision record is touched.

## What I could not check, and the gaps a stranger would list

- **There is no live Conduit.** The page was tested against the fake only. The fake copies the routes' order and words
  from `app.py`, and `tests/services/api/test_dataset_model_routes.py` proves the routes themselves: 27 passed.
- **The traversal probes.** The wrapper's dot-named `TMPDIR` fails two asset-traversal probes in `apps/pages`. This is
  known since GR1a, and those files touch nothing of this part.
- **Team names** are free text, at most 200 characters. A team the Conduit does not know is refused in its words.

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

**IS2b's own findings.**
- **Kind 1: OPEN.** A composite's Make live view draws the form before any POST. Brief row ML6 says "its words; no form".
  - ML6 only shows that the form is gone after the Conduit refuses the POST.
  - The page cannot know the dataset is a composite before that refusal: the impact and model reads do not say.
  - The fix needs a read of the dataset's kind, which is not a clear change inside the part.
  - The test is written and kept as an expected failure (`it.fails`): `model-make-live.test.ts`, "ML6, the view".
  - Nothing can be made live by it: the Conduit refuses.
- **Kind 2:** none found.
  - O8 (a) holds: ML1 and ML2 make another person's draft live, and a forged POST without the right is refused by the
    Conduit.
  - "Not yours" and "does not exist" give the same page, byte for byte (ML8).
- **Kind 3, backlog:**
  - ML8's planted fault differs from the brief's ("the impact read before the right"). The page checks no right of its own,
    so that fault cannot be planted at the page.
  - The keyboard walk focuses each control with `.focus()` rather than Tab, and the new views' tab order is not pinned.
- **Shared files outside the INDEX's list:** `test/support/fakeConduit.ts` (the INDEX says no part edits it) and
  `server/app.ts`.
