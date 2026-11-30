State: RUNNING (catchup/editor merged and fixed; full gate running). STU1 not yet on main.

# STUDIO bundle report (30 November 2026)

Bundling session on the server, working alone, on the owner's word of 30 November 2026. Branch `bundle/studio`, cut from
origin/main `dfd946fe4`. Nothing pushed; no catchup or away branch changed; no container started. Tests through
`~/osprey-d246/d246_ns.sh` at nice 19, from `OspreyFlow_Core`, with `REPO` set to this worktree.

The owner's change of plan (30 November): begin without waiting for STU1. STU1 lands on main from the Mac later, carrying
fixes (the Pipelines tab to `/studio/pipelines`, `places.test.ts` P1, P2, P3 and P7, the PP13 sentence in spec/08). When it
lands, origin/main is merged in, main's side taken wherever the same lines differ, and the gate run again.

IS2b1 moved to 0.7.1: `away/IS2b1` is an ancestor of none of the merged branches (checked with `git merge-base --is-ancestor`).

## Units and parts, in order

1. `catchup/editor` (`884e29adf`): EDIT1, the pipeline editor, holding the Studio pages STU1, STU2 and STU3. Merged clean.
   - Acceptance (EDIT1 report §3): the parts' 15 vitest files 189 of 189; glass-shared `src/ingest/` 24 of 24; the parts'
     keyboard and scripts-off specs 43 of 43.
   - origin/main moved to `06ed4e316` (GRAPH2) during the run and was merged in (`455299559`). Three conflicts (spec/08
     TL17 to TL21 and a blank line, `glassShared.d.ts` `ViewToSave`, the GOV.UK `playwright.config.ts` comment), each taken
     from main's side. GRAPH2 brought main's own fixes for two first-run reds (`test_core_stands_alone`:
     `registryCoverage.test.ts` read the build record's slice list; `test_maintainer_manifest`: `apps/registryScan.ts` in no area).
2. `catchup/model` (MOD1): pending.
3. `catchup/load` (LOAD1): pending.
4. `IS5d5_ROUTE.diff`: pending.

## Reds and fixes

1. EDIT1 `a4923e2cc`: `product-tree-link-check` (and its pytest) red: three new citations of private-tree files in the spec,
   from EDIT1's parts (spec/08 DW's status line cited `process/lanes/v062/RULINGS.md`, IS5d4; spec/09 §1.5 cited `CLAUDE.md`
   rules 13 and 8, IS4b and IS4h). Each now states the rule in words. 3 violations, then 0.
2. EDIT1 `66f4f8ad4`: both sides carried GG3c's timeline page, so the union merge listed `timelinePage` twice in
   `pageList.ts` (TS2300: **the page service would not build**) and `/cases/timeline` twice in `routes.yaml` (16 `glass_trees`
   route-list cases red). Listed once; the build clean; the 16 files' cases 345 passed.
3. `test-file-coverage-check` red after EDIT1 alone (`test_use_it_only_held_rows_routes.py` in no CI job): not fixed here,
   since MOD1's `7bd7ef654` moves X4's live case into `tests/ingest/`, which CI's live-service job runs. Checked after MOD1.

## Skipped

What this server cannot run, with the reason each gave:
- Containers (the D246 wrapper refuses `docker run`): `trivy-image-*` (nine), `opentofu-check`, `chart-check`, `cp-policy-check`
  (`helm template` in a container), `tests/harness/test_page_addresses_caddy.py` (40 errors, the real Caddy),
  `test_gateway_token_reader_role.py::test_the_verifier_command_runs_in_the_pinned_image`.
- `test_stack_lease.py::test_a_local_stack_never_reaches_the_server`: reads the wrapper's own `DOCKER_HOST`.
- `harness-a11y` (in `core-check`): a linked worktree needs `OSPREY_PORTS_SLOT`, and taking a lane's slot here could meet
  another session's run.
- Store-backed cases (no Postgres or ArcadeDB in the wrapper): `test_use_it_only_held_rows_routes.py::test_a_held_row_shows_nothing_its_reader_may_not_read`,
  `test_run_counts_withheld.py::test_the_run_route_and_the_release_route_hand_the_reader_to_the_view` (a connection refused on the store port).
- `client-name-check`: not run here, as the owner's rules say.
- Timing under this server's load: the workspace's `App.chrome`, `App.search` and `App.test` hook timeouts (10 s `beforeAll` import).

## For the backlog

## Suggested acceptance tests for the conductor's row
