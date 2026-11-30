State: RUNNING at 16:54Z: origin/main 93bc1dd2f merged (62bec2aa3); make -k ci red only in the skips; make test running

# DOCS bundle report (30 November 2026)

Bundling session on the server, working alone, on the owner's word of 30 November 2026. Branch `bundle/docs`, cut from
origin/main `196be4600`. Nothing pushed; no catchup or away branch changed; no container started. Tests through
`~/osprey-d246/d246_ns.sh` at nice 19, from `OspreyFlow_Core`, with `REPO` set to this worktree, one heavy run at a time.

Order: `catchup/docs` (DOC1: AE1, AE2, GR1g1, GR1g2, GG3f1, GG3f2, GR1e2, IS5g2; GG3j a stop report only, moved to 0.7.1),
`catchup/docs-f` (DOC2: GR1f1, GR1f3), `catchup/assess3` (ASM1: AE3).

## Units and parts, in order

1. **`catchup/docs`** (`4f9dcfae1`): DOC1 (AE1, AE2, GR1g1, GR1g2, GG3f1, GG3f2, GR1e2, IS5g2; GG3j only as its stop report, nothing
   built, moved to 0.7.1: nothing of it to leave out). Merged at `9c7f56d13`; sixteen files in conflict:
   - spec/08: Scenario AS appended before BD (BD's heading main's, with GG4e1); CS's heading DOC1's (it names GR1f1 and GR1f3, in this
     bundle); Scenario TL kept once, at main's place, with main's words (no private-tree citation).
   - The `FUNCTIONS.yaml` count pins (`test_functions_yaml`, the admin people, alert queue, help and pack trends scenarios,
     `test_tree_parity`, `foundation.test.ts`): main's 61 plus GR1e2's `case-history`, 62; main's checks otherwise.
   - `glassShared.d.ts`: main's search words, then AE2's export declarations; the timeline's declared once (main's place).
   - `verify.ts`: main's `testPipeline` (IS4e) now hands back the answer's body with the report, and IS5g2 reads its sample graph
     from it, as it did from the same reply.
   - `liveGraph.ts`: both view fields (main's window and over-cap, GR1e2's history link).
   - `bundleRules.test.ts`: the five graph page entries (main's four and IS5g2's Verify). `pageRegistries.ts`: both lists.
   - `add-by-list.test.ts`: main's (it already had DOC1's GW57 fix, and a second case). The GOV.UK `playwright.config.ts` comment
     and `test_route_pins.py`: main's.
   - **`pageList.ts` and `routes.yaml`** merged without a conflict but listed five pages twice (timeline, saved view, live graph,
     batch, add-by-list): rebuilt as main's, then `assessmentPage` and `caseHistoryPage`, `/cases/assessment` and `/cases/history`.
   - Tests: typecheck (fix 1), lint clean; glass_trees 2,839 passed, 24 skipped; the pages suite 2,649 passed, 2 failed (the two
     asset-traversal probes, red on bare main in this namespace, DOC1's backlog); the parts' walks 44 of 44; workspace
     `src/export` 34 of 34.

2. **`catchup/docs-f`** (`0f894f04f`): DOC2 (GR1f1, GR1f3; GR1f2 a stop report). Merged at `20efe8e95`. Its code was already in
   through DOC1's `away/GG3f2`; it brought the three catch-up sections and DOC2's report. One conflict, spec/08: DOC2's side predates
   Scenario DL, so main's kept. Tests (the tree unchanged in code since DOC1's run): `case-settings` and `case-datasets-change`
   vitest green; the two asset probes pass with a `TMPDIR` that has no dot in its path (`$HOME/bdocstmp`), so they are the wrapper's
   `.cache` folder, not a fault.
3. **`catchup/assess3`** (`29bbd0892`): ASM1 (AE3, the chart exported from the live graph page). Merged at `2d5ddea66`. ASM1 had
   already merged DOC1 and origin/main `8c645190e` with its own resolutions, so its 23 conflicted files were its older resolution
   against the bundle's (main's STUDIO1 and this bundle's DOC1). Each conflict hunk was taken from the bundle; every non-conflicting
   change of AE3's kept (spec/08 AS33 to AS42, the `assessment-export` row's route, the chart module, `@sigma/export-image` and its
   allowance in `apps/pages/scripts/assets.mjs`, the glass-shared marks). Left out, as ASM1's merge fixes for a main that STUDIO1 has since
   answered its own way: `routes.yaml` (the union listed thirteen routes twice; AE3 adds none), `pipelines.ts`'s place (main's
   already names it), `publishConduit.ts`'s `holdsDraft` (its only caller was ASM1's fake hunk, not taken).
   - Tests: `d246_env.sh` rerun for the new dependency; typecheck and lint clean; `chart-export`, `bundleRules`, the live graph and
     assessment vitest files 90 of 90; glass-shared `src/export` 9 of 9.

   - AE3's walks (`chart-export.spec.ts`, `keyboard/live-graph.spec.ts`, `live-graph.spec.ts`, `live-graph-suppression.spec.ts`,
     `keyboard/assessment.spec.ts`): 89 of 89.
4. **Full gate, once, with every unit in** (the owner's word: per unit only its own tests, the full gate at the end), with fixes 2
   to 4 in:
   - `make -k ci`: red only in the server's skips (below); mypy no issues in 507 source files; `route-coverage-check` 441 routes,
     no drift; `test-file-coverage-check` 1,377 files, no drift; `product-tree-link-check` 0 new; `citation-check` every cited path
     exists (the last four rerun after the fixes).
   - `make -k test` (`TEST_WORKERS=3`): 22,021 passed, 624 skipped, 2 xfailed, 2 failed, 40 errors; the 2 and the 40 are the
     skips below. The JS suites 419, 7 and 20 files passed.
   - From `OspreyFlow_Core`: `ruff check .` all passed. `ruff format --check .` names 64 files, **none of them a file this bundle
     changes** (the bundle changes no Python file under `OspreyFlow_Core`); they are unformatted on origin/main itself with the
     locked ruff 0.17.1 (`uv.lock`). Not touched here: see the backlog.
   - The suggested acceptance tests below, on the final code: 11 pages vitest files 142 of 142, glass-shared 9 of 9, walks 14 of 14.
5. origin/main fetched just before READY: still `196be4600` (`bc7dba0bd`, named by the conductor, was not on origin then).

## Reds and fixes

1. GR1e2 `72d03cc48`: typecheck red (TS2339): the restore refusal read `SAVED_VIEW_WORDS.noPageYet`, which main's GG2f3 removed (the
   saved view now offers a form). The restore still has no page for the three options, so the sentence is the history page's own.
2. AE1 (AS8): `product-tree-link-check` red: the row's read-from cited the build record's rulings file. It now gives the owner's
   ruling in words ("none: … left out for 0.7.0 by the owner's ruling").
3. AE3 (AS41): the same check: the row cited the process rules file; it now states rule 13 in words. AE3's away report's citations
   of the asset script by a short path corrected to `apps/pages/scripts/assets.mjs` (`citation-check`).
4. IS5g2 and GR1e2: `citation-check` red: `modules/graph/studio-verify.page.ts`'s comment and GR1e2's away report named
   the asset script by a short path, which is not one; the comment names `apps/pages/scripts/assets.mjs`, and the report's sentence (which
   says the file was not there) names it in words. This report's own citation corrected too.

Merge faults, fixed in the merges themselves (above): `pageList.ts` and `routes.yaml` listed five pages twice after DOC1's union
and thirteen routes twice after ASM1's; `verify.ts` (IS5g2's graph against main's `testPipeline`).

## Skipped

What this server cannot run, as the STUDIO bundle found:
- Containers (the D246 wrapper refuses `docker run`): `trivy-image-*` (nine), `opentofu-check`, `chart-check`, `cp-policy-check`,
  `tests/harness/test_page_addresses_caddy.py` (40 errors, the real Caddy),
  `test_gateway_token_reader_role.py::test_the_verifier_command_runs_in_the_pinned_image`.
- `test_stack_lease.py::test_a_local_stack_never_reaches_the_server`: reads the wrapper's own `DOCKER_HOST`.
- `harness-a11y` (in `core-check`): a linked worktree needs `OSPREY_PORTS_SLOT`.
- `client-name-check`: ran inside `make ci` but checked nothing (`client_names.local.sha256` is absent here).
- The asset-traversal probes: red under the wrapper's `TMPDIR` (a path under `.cache`), green with a dot-free one; every run after
  that used `TMPDIR=$HOME/bdocstmp`.
- WebKit (it cannot launch here); the walks ran in Chromium.

## Protected paths and scan rows

`git diff --name-only origin/main HEAD`, checked before READY: the branch changes none of the paths the merge refuses (the Core
makefile, `.github/`, `osprey.yaml`, Core's `data/`, `.claude/`, the slice line's scripts, `dial.yaml`, `accounts.yaml`,
`live_step.yaml`, `resume.tsv`, `standing.tsv`, `scan_rows/`, `scan_map.tsv`). It holds no scan-row file main does not.

## New tests that walk a folder

- `apps/pages/test/govuk/studio-verify-graph.test.ts` (IS5g2): walks, recursively, only the build output it writes into its own
  temporary folder (`mkdtempSync(join(tmpdir(), "pages-verify-graph-"))`), for `.js` files. No folder of the repository.
- No other new test walks a folder: `test_govuk_assessment_scenario.py` reads named files only (its docstring's scan-map line says
  none); the rest read named files or drive a server.

## For the backlog

- `ruff format --check .` from `OspreyFlow_Core` names 64 files on origin/main itself (`cli/ospreyflow/doctor.py`, `maps.py`,
  `deploy/superset/brand/make_loader.py`, …) with the locked ruff; none is this bundle's. Format them as one change on main, or find
  why the Mac's run does not name them.
- The union merge of `pageList.ts` and `routes.yaml` listed pages twice again, twice in this bundle (as in STUDIO's).
- ASM1 merged DOC1 and main itself before this bundle took it, so its resolutions were against an older main and were set aside
  hunk by hunk; a unit built on another's catch-up branch would merge cleaner from its own tip.
- The asset probes and the wrapper's dotted `TMPDIR` (DOC1's and DOC2's backlog): the wrapper could set a plain one.
- `apps/pages/package.json` gains `@sigma/export-image` 4.0.0 (AE3): `npm ci` is needed on the Mac before the walks.
- DOC1's own backlog and owner questions stand (its unit report): CS61, GV3 and GV19 timeouts under load; AE1's free-string
  `probability_band`; GG3f1 and GG3f2's scripts-on modules; GR1e2's walks not asserting the POST; IS5g2's Default twin.

## Access

- Carried from DOC1 (on main, not this bundle's doing): the dossier document route (GG3j's finding) and AE1's unchecked
  `contradicting` citations, both in DOC1's unit report. GG3j is moved to 0.7.1; nothing of it is built.

## Suggested acceptance tests for the conductor's row

The bundle's test files new to main; none is under the Build folder or names it. From `OspreyFlow_Core`:

```
cd apps/pages && npx vitest run test/govuk/assessment-export.test.ts test/govuk/assessment.test.ts \
  test/govuk/case-brief-attach.test.ts test/govuk/case-brief.test.ts test/govuk/case-datasets-change.test.ts \
  test/govuk/case-history.test.ts test/govuk/case-settings.test.ts test/govuk/chart-export.test.ts \
  test/govuk/document-designate.test.ts test/govuk/document-findings.test.ts test/govuk/studio-verify-graph.test.ts
cd packages/glass-shared && npx vitest run src/export/chartMark.test.ts src/export/pngMark.test.ts
cd apps/pages && npx playwright test --config test/govuk/playwright.config.ts chart-export.spec.ts \
  keyboard/assessment.spec.ts keyboard/case-brief.spec.ts keyboard/case-history.spec.ts \
  scripts-off/case-brief.spec.ts scripts-off/case-history.spec.ts
```

On this branch: 142 of 142, 9 of 9, 14 of 14.
