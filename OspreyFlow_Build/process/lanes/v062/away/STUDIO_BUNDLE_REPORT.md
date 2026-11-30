State: READY at `6dfd9e245`, level with origin/main `ad38789ec`

# STUDIO bundle report (30 November 2026)

Bundling session on the server, working alone, on the owner's word of 30 November 2026. Branch `bundle/studio`, cut from
origin/main `dfd946fe4`. Nothing pushed; no catchup or away branch changed; no container started. Tests through
`~/osprey-d246/d246_ns.sh` at nice 19, from `OspreyFlow_Core`, with `REPO` set to this worktree.

**The owner's changes of plan (30 November).** First: begin without waiting for STU1. Second: STU1 does not land on main by
itself; this bundle carries it, as `origin/base-STU1` (`115433e1a`, the first Studio unit as fitted on the Mac, with the Pipelines
tab of the GOV.UK Studio frame opening `/studio/pipelines`). READY when STU1, the Studio pages, the editor, the model and the dataset
load are in, the gate is green, and the branch is level with origin/main.

IS2b1 moved to 0.7.1: `away/IS2b1` is an ancestor of none of the merged branches (checked with `git merge-base --is-ancestor`).

## Units and parts, in order

1. **`catchup/editor`** (`884e29adf`): EDIT1, the pipeline editor (IS4b to PV2, with IS4f), holding the Studio pages STU2 and STU3
   (`catchup/studio3`). Merged clean (`fa1496e09`'s parent).
   - Acceptance (EDIT1 report §3): the parts' 15 vitest files 189 of 189; glass-shared `src/ingest/` 24 of 24; the parts'
     keyboard and scripts-off specs 43 of 43.
   - origin/main moved to `06ed4e316` (GRAPH2) during the run and was merged in (`455299559`). Three conflicts (spec/08
     TL17 to TL21 and a blank line, `glassShared.d.ts` `ViewToSave`, the GOV.UK `playwright.config.ts` comment), each taken
     from main's side. GRAPH2 brought main's own fixes for two first-run reds (`test_core_stands_alone`:
     `registryCoverage.test.ts` read the build record's slice list; `test_maintainer_manifest`: `apps/registryScan.ts` in no area).
   - Full gate on `23013768c`: `make -k ci` red only in the server's skips (below) and `test-file-coverage-check` (MOD1 fixes it);
     `make -k test` 21,472 passed, 4 failed (three skips below and the same coverage check), 40 errors (the real Caddy); the JS
     suites 419, 7 and 18 files passed.
2. **`catchup/model`** (`8b0570712`): MOD1 (IS4f, IS2b, IS2c1, IS2c2). Merged at `35aa6ed7f`; two conflicts: `IS4f_AWAY_REPORT.md`
   (both catch-up sections kept) and `fakeConduit.ts` (both import lists kept; MOD1's `answerLists` imported as `answerModelLists`,
   since the screening fake's has the same name).
   - Acceptance (MOD1 report): the pytest files plus `test_place_routes`, `test_route_rights`, `test_run_counts_withheld` and
     `test_test_file_coverage_check`: 204 passed, 1 xfailed (R1, strict), 4 failed, all store connections (below). The Model page's
     vitest files 37 of 40 then, after fix 5, 91 of 92 with the Studio lists files (1 expected fail, IS2b's ML6); the Make live walks
     8 of 8. `test-file-coverage-check`: 1,364 files, no drift.
   - origin/main moved to `f09cbc07e` (docs only) and was merged in.
3. **`origin/base-STU1`** (`115433e1a`): STU1 as fitted on the Mac. Merged at `e79925094`; eleven conflicts. base-STU1 is an earlier
   cut of the same Studio stream (to IS5e1), so where its side was empty or shorter only because the later reviewed parts are not in
   it, the bundle's side was kept; where the same lines say different things, base-STU1's was taken:
   - taken from base-STU1: spec/08 PP13 (the corrected sentence, with IS4d's PD28 clause kept), the alert queue test's row-count
     words, the help scenario's section-scoped plant (`_replace_in_section`), `help.test.ts`'s twin rule (two hunks), the
     `places.test.ts` comment for P3 (its five rows and the Pipelines row were already alike);
   - kept from the bundle (base-STU1's side lacked later parts): `fakeConduit.ts` (four hunks: IS5g1, IS5e2, IS5e3, Connect, the
     screening and register fakes), `pipelines.ts` (IS4b to IS4g2c's GOV.UK editor, the POST and form limit), `publishConduit.ts`
     (IS5e3's `versions` route), `studioWorld.ts` (IS4g2a's `assets`), `test_route_pins.py` (a superset of base-STU1's), the
     `places.test.ts` Runs row (`/studio/runs`, IS5d1), the `test_tree_parity.py` docstring, and `help.test.ts`'s orphaned-twin case.
   - The fix itself: the bundle's `studioPipelinesGovuk` already named its place (F1's merge in EDIT1), so the tab already opened
     `/studio/pipelines`. **SF6 and SN14 already expected `/studio/pipelines`** (EDIT1's catch-up had changed them); no change was
     needed to either.
   - Tests: places, studio-frame, studio-source(s), help and both pipelines vitest files 111 of 111; the GOV.UK Studio and pipeline
     walks 143 passed, 4 failed (fixes 6 and 7), then the four files 33 of 33.
4. **`catchup/load`** (`3e1e6fd3f`): LOAD1 (IS6b1, IS6b2, IS6b3). Merged at `00c35d2c6`; seven conflicts, every one an append or
   two additions to one page, each kept whole:
   - spec/08: the bundle's scenarios, then Scenario DL; `FUNCTIONS.yaml`'s dataset-map row: DM1 to DM49, then DL35 to DL50;
   - `app.ts`: the bundle's lines kept (they already set `app.locals["tree"]`, which IS6b3's line set again);
   - `datasetMap.ts`: both view fields (DM1 and DM2's drawing and panel, IS6b3's `load`) and both sets of words in the context;
   - `fakeConduit.ts`: IS6b1 and IS6b2's load fakes beside the bundle's (header, state, seed, handlers);
   - `studioDatasetMapWalk.ts`: IS6b3's two stops, then DM1's boxes (the template draws the load section before the map);
   - `dataset-map.test.ts` DM10 and DM12: each side said its own link was the place's only one; the page has both (DM10's to the
     Model page, IS6b3's to the loads), so both cases now hold the two, and two forms.
   - Acceptance (LOAD1 report): the pytest files and the briefs' checks 229 passed; `dataset-load.test.ts` with the three dataset-map
     files 68 of 68 after fixes 8 and 9; the load and map walks 13 of 13.
5. **`IS5d5_ROUTE.diff`** (from origin/main's `process/lanes/v062/recut_2026-11-30/`), its own commit `e82fd5318`. `git apply` took
   the FUNCTIONS hunk (offset 6 lines); the test hunk has no line numbers, so it was applied as the exact text it names. Then fix 10.
   `test_govuk_studio_external_scenario.py` 14 of 14.
6. **Full gate on `87d479529`** (every unit in): the pages suite 129 files, 2,130 passed (1 expected fail); every GOV.UK keyboard
   and scripts-off walk, 350 of 350; the workspace, glass-shared and pages JS suites in `make test` 419, 7 and 18 files passed.
   `make -k ci` red in `typecheck` (fix 13) and the skips; `make -k test` 21,583 passed, 15 failed, 40 errors (the real Caddy):
   two of the 15 skips, fixes 11 and 12, and eleven timeouts under load (green on rerun, below fix 13).
   origin/main moved to `ad38789ec` (docs only: RULINGS, RULES1's records) and was merged in.
7. **Full gate on `6dfd9e245`** (fixes 11 to 13 and main `ad38789ec` in): `make -k ci` red only in the skips (nine
   `trivy-image-*`, `harness-a11y`, `opentofu-check`, `chart-check`, `cp-policy-check`); `make -k test` 21,596 passed, 624
   skipped, 2 xfailed, 2 failed (both skips: the pinned-image verifier and the stack lease), 40 errors (all the real Caddy); the
   workspace, glass-shared and pages JS suites 419, 7 and 18 files passed. The pages suite and the walks were not rerun: no
   JavaScript or template changed after `87d479529`, where they were green. The three commands below, run on `6dfd9e245`:
   48 of 48 vitest files, 3 of 3 glass-shared files, 189 of 189 walks. Later commits on the branch touch this report only.

## Reds and fixes

1. EDIT1 `a4923e2cc`: `product-tree-link-check` (and its pytest) red: three new citations of private-tree files in the spec,
   from EDIT1's parts (spec/08 DW's status line cited `process/lanes/v062/RULINGS.md`, IS5d4; spec/09 §1.5 cited `CLAUDE.md`
   rules 13 and 8, IS4b and IS4h). Each now states the rule in words. 3 violations, then 0.
2. EDIT1 `66f4f8ad4`: both sides carried GG3c's timeline page, so the union merge listed `timelinePage` twice in
   `pageList.ts` (TS2300: **the page service would not build**) and `/cases/timeline` twice in `routes.yaml` (16 `glass_trees`
   route-list cases red). Listed once; the build clean; the 16 files' cases 345 passed.
3. EDIT1 (IS4f) `23013768c`: `test_run_counts_withheld.py::test_the_run_route_and_the_release_route_hand_the_reader_to_the_view`
   counted two `report_view` calls; IS4f's use-it-only release is a third, with the reader and the scheme as the others. The count
   is three; each call's three arguments are still checked.
4. `test-file-coverage-check` red after EDIT1 alone (`test_use_it_only_held_rows_routes.py` in no CI job): not fixed here; MOD1's
   `7bd7ef654` moves X4's live case into `tests/ingest/`, which CI's live-service job runs. Green after MOD1.
5. MOD1 (IS2c2) `8acd8f2fc`: the Model page's lists fake (`modelLiveConduit.ts`) and the Studio's screening and register fakes
   (IS5c2, IS5b4) answer the same three real routes (`…/reference-lists/offered`, `…/reference-lists/{id}/import`,
   `…/source-files`), the Studio's first, so ML22, ML24 and the two Make live walks read an empty world. A dataset seeded in the
   Model page's fake is now answered by it; every other by the Studio's (their refusals are the same rights in the same order).
6. STU1 `28e9fcdc8`: SN21 and SN22's walk (`studioSourcesWalk.ts`) expected *Open in a pipeline* to open the workspace; it opens
   `/studio/pipelines` (the owner's ruling). **Listed under the owner's word:** the one other test, beyond SF6 and SN14, that
   expected the Pipelines tab or place to open the workspace; changed the same way.
7. EDIT1 (IS5b1) `6b980ce9c`: GF4 and GO3 (the frame's keyboard and scripts-off walks) followed the **Sources** tab to the
   workspace; Sources is a GOV.UK page since IS5b1 (SF6 holds `/studio/sources`). Red on `catchup/editor` already: EDIT1's run did
   not include these walks. Not the Pipelines tab; fixed as an ordinary red.
8. STU1 `5358d2cb2`: `studioWorld.ts` lost its `PagesTree` import in base-STU1's merge (TS2304 in the root typecheck). Restored.
9. LOAD1 (IS6b3) `e8607af98`: LOAD1's test pipelines named `owning_unit: "north"`; main's fake registry reads only the person's own
   unit's pipelines, as the real `StudioRecipeStore` does (it reached main after LOAD1 was built), so the map drew "No pipeline
   loads this dataset yet" and DL35 to DL45 were red (8 cases). The fixture's unit is the person's (`unit-1`).
10. IS5d5 `87d479529`: the diff changed the route check but not its planted fault, which still planted the page's path as the bad
    route, now the right one (`test_the_function_row_without_the_ids_or_with_a_route_is_caught` red). It plants the old empty route.
11. MOD1 (IS2c1, IS2c2) `f83fd82e6`: `test_audit_kinds` red: `create_reference_list`, `read_model_versions` and
    `read_reference_lists` were written by the Conduit and classified nowhere. The first sits with `import_dataset_own_list`, the
    two reads with `offered_reference_lists`. Red on `catchup/model` already.
12. MOD1 (IS2c2) `7617f9cad`: `test_rule_list_refresh.py::test_a_datasets_own_list_import_starts_the_rules_reading_that_datasets_list`
    called `import_dataset_own_list` without the list store IS2c2 added to it (TypeError). The test passes `None`; an import reads
    no list store. Red on `catchup/model` already.
13. LOAD1 (IS6b2) `382723d9f`: `make typecheck` (mypy) red in `dataset_loads.py`: the report step's `type: ignore[arg-type]` sat on
    the words line, not the outcome line mypy names (an unused ignore and an arg-type error). Moved one line up. Red on
    `catchup/load` already.

Rerun once without a change of code, as the owner's word of 30 November about 11:20 says, and green alone (126 passed, 1
skipped): `test_model_admin_lock_cannot_hang` (two, 120 s timeouts), `test_model_keys_commands` (four, 60 s timeouts) and
`test_sign_in_events` (five, 503 with the identity provider out of reach), all from the full run's load.

## Skipped

What this server cannot run, with the reason each gave:
- Containers (the D246 wrapper refuses `docker run`): `trivy-image-*` (nine), `opentofu-check`, `chart-check`, `cp-policy-check`
  (`helm template` in a container), `tests/harness/test_page_addresses_caddy.py` (40 errors, the real Caddy),
  `test_gateway_token_reader_role.py::test_the_verifier_command_runs_in_the_pinned_image`.
- `test_stack_lease.py::test_a_local_stack_never_reaches_the_server`: reads the wrapper's own `DOCKER_HOST`.
- `harness-a11y` (in `core-check`): a linked worktree needs `OSPREY_PORTS_SLOT`, and taking a lane's slot here could meet
  another session's run.
- Store-backed cases (no Postgres or ArcadeDB in the wrapper; CI's live-service job runs them):
  `test_use_it_only.py::test_a_held_row_shows_nothing_its_reader_may_not_read` (X4's live access case, never yet run against a
  store), and three of `test_route_rights.py` (`…refused_without_it_and_needs_the_case_level_too`,
  `…no_role_reads_nothing_on_any_route`, `…signed_in_for_real`).
- `client-name-check`: not run here, as the owner's rules say.
- Timing under this server's load: the workspace's `App.chrome`, `App.search` and `App.test` hook timeouts (10 s `beforeAll`
  import) on the first run; all 419 files passed on the second.

## For the backlog

- Three fakes now answer the same Conduit routes (IS2c2's `modelLiveConduit.ts`, IS5c2's `screeningManageConduit.ts`, IS5b4's
  `sourceRegisterConduit.ts`), routed by what a test seeded; one fake per route would stop a merge choosing between them.
- The union merge of `pageList.ts` and `routes.yaml` let a page be listed twice again (fix 2, as in EDIT1's own fix 1);
  `test_page_lists_merge.py` catches the route list, only the type check catches the page list.
- `make test` does not run the GOV.UK keyboard and scripts-off walks, so GF4 and GO3 stayed red through EDIT1's review (fix 7);
  the walks' CI job is the owner's `ci-wiring.patch`.
- SF6's title still says "the others to the workspace's Studio"; every one of its tabs is now a GOV.UK page.
- `app.ts` sets `app.locals["tree"]` twice (DM1's and IS2b's lines, both from merges); harmless, one would do.
- `IS5d5_ROUTE.diff`'s second hunk has no line numbers, so `git apply` skips it without a word; a diff for the merge line should be
  made by `git diff`. Its planted fault was not changed with the check (fix 10).
- MOD1 and LOAD1 reached their catch-up tips with a red each in `make ci` or `make test` (fixes 11 to 13): their acceptance runs
  named their own files, not the whole gate.
- `_step_outcome` in `dataset_loads.py` returns `tuple[str, str]`; typed as `StepState` it would need no ignore at all.
- Test fixtures written before main's unit scoping of the fake registry (fix 9) may still name another unit; a fixture that names
  one is now read as "no pipelines", silently.

## Suggested acceptance tests for the conductor's row

The bundle's new and changed Core test files (89 added, 5 changed against origin/main), as three commands run from
`OspreyFlow_Core`; none names the Build folder. Each filter is a path fragment, so a file the units add later in the same family is
taken too.

```
npm exec --workspace apps/pages -- vitest run test/govuk/dataset- test/govuk/map- test/govuk/model- test/govuk/pipeline- \
  test/govuk/screening-lists test/govuk/studio- test/govuk/help.test.ts test/server/places.test.ts \
  test/default/pipelines.test.ts test/server/bundleRules.test.ts
npm exec --workspace packages/glass-shared -- vitest run src/ingest/
npx playwright test --config apps/pages/test/govuk/playwright.config.ts \
  'keyboard/(map-step|model-|pipeline|screening-lists|studio-)' 'scripts-off/(map-step|model-|pipeline|screening-lists|studio-)'
```

The scenarios their cases name (read from the files): the pipeline editor PD, PC, PE, MS and MF; the Studio pages SF, SR, SN, VF,
PB, RP, RN, XO, DW, CH, CN and SL; the dataset map DM and its load DL (DL35 to DL50, IS6b3); the Model page ML and MP; the places
P (P1 to P7, STU1) and the Pipelines page PP (PP13, STU1); Help HP. The Python side (the Conduit's routes for IS4f, IS2c1, IS2c2,
IS6b1 and IS6b2, and IS5d5's route check) is under the Build folder and runs in `make test`.
