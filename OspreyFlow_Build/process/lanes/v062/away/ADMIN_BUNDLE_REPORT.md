State: RUNNING (16:48 UTC: merging origin/main 93bc1dd2f (bc7dba0bd, ADR-141 Amendment 4 recut, docs only))

# ADMIN bundle report (bundling session on the server, 30 November 2026)

A bundling session, working alone, on the owner's word of 30 November 2026. Not a review: no unit report. Branch `bundle/admin`,
made from `origin/main` at `dfd946fe4`. Nothing pushed; no container started but the test wrapper's.

**The owner's plan as it came:**
1. First: wait for FRM1b and GRAPH2 on main, then merge `catchup/inspect`.
2. Then (30 November): do not wait; merge `catchup/frame` (FRM1), then `catchup/inspect`, and take main in as FRM1b and GRAPH2 land.
3. Then (30 November): FRM1b will not land on main by itself. This bundle carries the frame: merge `origin/base-FRM1b` (the frame as
   fitted on the Mac, `57381f72`, level with main), taking its side where the same lines differ from what came from `catchup/frame`;
   merge `catchup/themes2` (its report is in). READY when the frame, Admin, Inspect and Themes are in, the gate is green, and the
   branch is level with `origin/main`.
4. Then (30 November, restart after the memory kill at about 11:45): commit the killed session's fix if sound; merge
   `origin/main` (RULES1, and the one-worker page-test setting for macOS, kept); merge `catchup/welcome`; run the gate. Do not wait
   for FRM1b on main.
5. Then (30 November, later): after each unit only its tests and the quick static checks; the full gate once, at the end; before
   READY, `ruff format --check .` and `ruff check .` from OspreyFlow_Core, fixing what they name; no scan-row file.

## The units and parts, in order

1. **FRM1, `catchup/frame`** (`f4c4df753`): FRM1a (GF1, GF2, HM2, SB2, SB1, SI1, SI2, SA1, HM1, NY1), then FRM1b (AD3e3, AD3f1,
   AD3f2), on `catchup/admin`. Merged at `99052255e`.
2. **`origin/main` with GRAPH2** (`06ed4e316`, merge: slice GRAPH2: I7a, SE9l, GG2h2, GG2f3, GG3h, GG3i). Merged at `871b87b22`.
3. **INS1, `catchup/inspect`** (`ef999f521`): GG3d1, GG3d2, GG3d3, AD4a1, AD4a2, AD4b, AD3b, on `catchup/admin2` (ADM2: AD3p1, AD3p2,
   AD3q, AD3r, AD3s, AD3t, AD3u, AD3v, AD3w; ADM3: AD3h, AD3i, AD3j, AD3k1, AD3k2, AD3g) and `catchup/graph2`. Merged at `51e910257`.
   - **Not in it: AE3.** INS1's report left it out: it is built on AE2 (`catchup/docs`, not on main).
   - **Not in it: GG2h1 and IS2b1.**
4. **FRM1b as fitted on the Mac, `origin/base-FRM1b`** (`57381f720`). Merged at `507ddf793`.
5. **THM2, `catchup/themes2`** (`THM2_UNIT_REPORT.md` was there when looked at once): AD4c, AD4e. Merged at `c67474130`.
   - **Not in it: AD4c2.** It was never built (THM2's report); until it is, the sign-in page does not follow Admin › Themes.
6. **`origin/main`** (`f09cbc07e`, process records only). Merged at `2b42d3fdd`.
7. **`origin/main` with RULES1** (`8c645190e`: merge: slice RULES1 (RM1), the RULES bundle; `f46be4739`, one page test file at a
   time on macOS, kept). Merged at `ddbd7158d`.
8. **WEL1, `catchup/welcome`** (`b25438076`): WL1, the Welcome section of Help, on base-FRM1b. Merged at `b48cd6be8`.
9. **`origin/main` with STUDIO1** (`196be4600`: merge: slice STUDIO1 (IS2), the Studio bundle). Merged at `09960764a`.
10. **`origin/main`** (`93bc1dd2f`: `bc7dba0bd`, ADR-141 Amendment 4 recut 2 in the decision log and its reservation, and two
    process notes). Merged after READY at `1d3458765`, no conflict. Documentation only, so its own checks were run, not the whole
    gate again: `make citation-check`, `make product-tree-link-check` and the decision log's, reservations' and spec paths' tests
    (105 passed).

## Reds and their fixes

### The killed session's uncommitted work (restart, 30 November)

Read and found sound, committed in two:
- `dd1bcb4c4` (THM2: AD4b): Admin › Themes' three audit actions (`appearance_changed`, `appearance_logo_changed`,
  `appearance_reset`) classified in `audit_section.py`, and `AppearanceAdmin._audited` named `_audit_row`. The audit scan
  (`test_audit_kinds.py`) knows a helper by its name; ModelAdmin's `_audited` takes its action second, Themes' third, so the scan read
  the wrong argument.
- `3ee4523b9` (FRM1: SI1, AD3d): three Build checks read the refusal words and the administration rights where the frame moved them,
  in `packages/glass-shared` (`auth/refusals.ts`, `admin/roleOffer.ts`).

### The RULES1 merge (`ddbd7158d`): 23 conflicts

- **Append lists, main's first:** `spec/08` (WH, then the Admin scenarios AR to DI), the goldens registry (main's modules, then
  AD3b's three), `test_page_goldens.py` (main's sections, then section 12, Admin › People), `glassShared.d.ts` (GR5a1's alert
  snapshot, then the frame's, Admin's and the inspector's), `app.ts`'s imports.
- **`scripts/page_goldens.py`:** main's (the same Build-folder fix, made on both sides).
- **The routed-rows pins:** main's (RULES1 stopped pinning the whole list); its plants that gave `admin` or `top-bar-home` a route
  now give one to `panel-frames` (`/panels`), which is in no list, as `admin` and `/` are now routed. `test_tree_parity.py`: main's
  routed rows with Admin's and the frame's.
- **`goldenConduit.ts`:** main's request-order rewrite, with AD3b's readers and the frame's shell reads kept.
- **`packTrends.ts`, `packTrendsWords.ts`:** GR4b's order form and the frame's 401 words and markings, both.
- **The alert queue's and monitoring's pins and keyboard cases:** main's golden worlds with the frame's account link and footer.

### After the RULES1 merge, each its own commit

- `3b195c0b3`: `goldenConduit` takes a read-only list (typecheck red); the queue's no-session case signs in before counting calls.
- `7c5be208a`: alert monitoring's pins take the frame's place link and two reads beside RULES1's golden calls.
- `b5f8bb57c`: RULES1's fourteen page tests clear the sign-in's Home render (FRM1's HM1) before a case reads the calls.
- `eb0f092e8`: their call pins take the frame's two reads after each render's own (`frameRead.ts` gains `FRAME_PATHS`).
- `d9adbdaaf`: the alert page's stops take the frame's; M4 draws main's template with GR4b's move form. The page service went from
  49 red to 2445 green. Tests only; no product defect found.
- `750c29e39`: RULES1's I8 check (a row's route is in the route list) leaves out `/`, the service's own route, which `routes.yaml`
  says is never listed and which the frame's Home rows (HM1, NY1) carry.
- `5c380d46c`: spec/08's RU30 and DF7 cite the run ledger's words in `packages/glass-shared/src/admin/operationsWords.ts`, where AD3l
  moved them.
- `936c30aa5` (INS1: AD4a1, AD4b): the appearance read and the logo's routes weighed in the export ledger, the census's non-JSON
  routes and the Reports Viewer's open routes.
- `7e97d28db` (INS1: AD4a2, AD4b; THM2: AD4e): the administration guide (both copies) names `ospreyflow appearance show` and
  `reset`; Appendix A regenerated with the wider list (`tools/admin_guide_options.py` names the two link lists); the guide is version
  2.46; the navigation-words check reads the page service's Admin section labels too (Themes is only there).

### The WEL1 merge (`b48cd6be8`): 1 conflict

`glassShared.d.ts`: both kept, this branch's first.

### After the gate on WEL1, each its own commit

- `deff87b5d` (THM2: AD4b): the Themes audit actions' comment within ruff's length (`make ci`'s lint).
- `9f63ed8e1`, `969a3494c`: RULES1's GOV.UK keyboard and scripts-off stops take the frame's places, account link and footer; the
  cases that read the golden Conduit's misses leave out the sign-in's Home render (HM1 reads the case the golden world lists).

### The STUDIO1 merge (`09960764a`): 9 conflicts

- **Main's side:** `test_studio_frame_scenarios.py`, `test_tree_parity.py` (main de-pinned the routed rows), `app.ts`'s import,
  `pipelines.ts`, `studioWorld.ts`, `places.test.ts` (Sources, Runs and Releases are GOV.UK pages now) but P2's Admin, which keeps
  AD3c's (no page names an Admin place).
- **Both:** `spec/08` (main's SN, SL and CN, then the Admin scenarios), the pipelines keyboard and scripts-off cases (IS4d's
  Definition stop with the frame's account link and footer).

### After the STUDIO1 merge, each its own commit

STUDIO1 was built without the frame. It also puts `/studio` in the route list, so the frame now links the Ingest Studio place and
draws "You are in the Ingest Studio" on every Studio page. Tests only; no product defect found.
- `9ca1ed04a`: the page service's declaration of the run view takes STUDIO1's `dataset_load` trigger (typecheck red), and
  `studioWorld.ts` imports `PagesTree` again.
- `54cb6238c`: the Studio tests' banner checks read the page's own banner, inside `main`, not the frame's context banner.
- `03a679de2`: the Studio's test world clears the sign-in's Home render from the calls a case reads.
- `fc647f488`: the frame's place tests take the Ingest Studio as served (FR25; FR30's plant now takes `/studio` out of the list, and
  the Studio is not linked); FR28 compares with a world of no rights over the same Conduit (the marking strip reads the scheme
  STUDIO1's fake now answers); the Studio's call and current-page pins take the frame's reads and header.
- `d24f3fc2a`: the Studio's keyboard and scripts-off stops take the Ingest Studio place, the account link and the footer.

### Before READY, each its own commit

- `20297d925` (INS1: AD4a2, AD4b): `ruff format` on the two files of this bundle it named (layout only).
- `d4154790f`: the I8 check STUDIO1 spread to five scenario tests and the tree parity leaves out `/`, as `750c29e39` did for RULES1's.
- `8ec3ea477`: spec/08's RN3 and RN14 cite the run ledger's words in glass-shared, where AD3l moved them.

### The FRM1 merge (`99052255e`): 13 conflicts

- **Kept whole, main's first:** `spec/08` (main's GV and GW, then the frame's SG and HO), `test_pages_setting.py` (GG5b1's glyph
  mounts, then GF1's frame settings), `config.ts` and `app.ts` (the glyph folder and the frame), `glassShared.d.ts`.
- **The function counts:** main's 53 rows (the frame adds none) with the frame's routed rows.
- **`test_govuk_help_scenario.py`:** main's `_replace_in_section`.
- **`studioWords.ts`:** F1's `PLACES`; `server/pipelines.ts` names its Studio place (INS1's `bbfb7916c` change, brought forward).
- **`ask.test.ts`, `askServer.ts`, `studioWorld.ts`:** main's reads and stops with the frame's after them.

### After the FRM1 merge, each its own commit

- `fc8ccf7af`: `studioWorld.ts` imported `PagesTree` and declared `tree` twice (typecheck red; every page test red).
- `b0418b900`: two header comments named the Build folder (`test_core_stands_alone.py`); base-FRM1b's lines replaced these later.
- `5da39f884`: Scenario SG's placement check. Superseded: base-FRM1b's check is taken, and the order is fixed in `209f61cc9`.
- `a98889369`: FR20 let `fonts.json` name GDS Transport. **Taken out again** in `507ddf793`: base-FRM1b fixes it at the source (the
  build writes the map-glyph fonts alone).
- `cde3941a0`: the Ask pages' pins (GA1b to GA1d) take the frame's reads, place, account link, footer and Tab counts.

### The GRAPH2 merge (`871b87b22`): 4 conflicts

GRAPH2's lines met the frame's in the same pins: `glassShared.d.ts` keeps both; `cases.test.ts`, `case-views.test.ts` and
`casesServer.ts` take main's timeline link and Add-a-file rights read with the frame's reads and stops after them.

### The INS1 merge (`51e910257`): 12 conflicts

- **The route pins in seven glass_trees tests:** the union of the frame's routed rows and Admin's `/admin` (AD3g).
- **The plants:** those that gave `admin` or `needs-you` a route now give one to `panel-frames`, still unrouted.
- **Kept whole:** `glassShared.d.ts`.
- **`keyboard/admin-index.spec.ts`:** INS1's sections inside the frame's stops.
- **`alert-monitoring.test.ts` AM6 and AM8:** INS1's golden visit with the frame's clearing of the sign-in's calls.

### After the INS1 merge, each its own commit

- `c542c8d91`: FR6's citation moved to `packages/schemas/appearance.py`, where AD4a1 put the banner's words. The same commit holds
  the move of AD4b's logo fixtures (below) and spec/08's AD4b paragraph citing their new place.
- `6bcc8d7ef`: GRAPH2's registry owners' check could not read GG3d's four inspector spreads; it read them, an owner planted there
  red. THM2's own reading of the same lists replaced it in `c67474130`.
- `3eed41bcd`: nothing in Core names the Build folder (INS1: GR3b1, AD3b, AD4b).
  - `scripts/page_goldens.py` takes the goldens' registry from `PYTHONPATH`, as INS1's acceptance command already sets it.
  - AD4b's logo fixtures move to `apps/pages/test/fixtures/appearance_logos/`, and the Build test reads them there.
  - Two comments are reworded.
- `5fb1175b9`: alert monitoring's golden Conduit takes the sign-in's Home render and the frame's two reads as no route's misses.
- `fa7d84669`, `6f7f21805`, `855f9cd53`, `e513d0212`, `07cdbf480`: the pins of the pages built without the frame take its reads,
  place, account link and footer. Tests only; no product defect found. The pages: Admin's sections (ADM2, ADM3), the live graph,
  saved view and timeline (GRAPH2), cases, search, documents, boards and add-by-list (GG3, GG4), and Studio Pipelines (IS4a).

### The base-FRM1b merge (`507ddf793`): 20 conflicts

- **Where the same frame lines differed, base-FRM1b's side:** the Ask pages, search, timeline, board picture, Pipelines, the
  account scenario, `frame.test.ts`, `marking-strip.test.ts`, and FR20's test (this branch's allowance taken out).
- **INS1's lines kept where base-FRM1b cannot hold them:** Admin's `/admin` in the route pins, GG3d3's rights read on the saved
  view and the Matrix, and the inspector's declarations.

### The THM2 merge (`c67474130`): 26 conflicts

THM2 holds `catchup/frame`, `catchup/inspect` and main, settled on its own; it does not hold base-FRM1b or this branch's fixes.
- **This branch's side** (base-FRM1b's frame lines, INS1's golden visit) wherever the two settled the same meeting differently.
- **THM2's side:** the registry owners' check, and `test_tree_parity.py`'s docstring.
- **`glassShared.d.ts`:** THM2's 39 lines were all already in the file; none taken twice.

### After the THM2 merge, each its own commit

- `209f61cc9`: Scenarios SG and HO once, directly after GW, as base-FRM1b places them and its account check reads. The base-FRM1b
  merge had left a second copy after IN, and THM2 brought a third, after DR. The copies were checked to be identical first.
  - **Misfiled:** the same commit holds the move of AD4e's refusals table, staged before it.
- `5fa9bbde9`:
  - Each page test imports the frame's helpers once; both settlements had added the import.
  - `studioWorld.ts` imports `PagesTree` again.
  - `search.test.ts`, `searchServer.ts`, `timeline.test.ts` and `ask-post.test.ts` take base-FRM1b's file whole. Both settlements had
    appended the frame's reads, or one stripped what the other appended. THM2's own changes to these files were only its frame
    catch-up (`1e4996c78`, `c6ca91e3a`), and INS1 does not touch them.
  - The same commit holds the page tests' new path to AD4e's refusals table.
- `faee30fcf`: `test_appearance_wider_list.py` reads AD4e's refusals table from
  `apps/pages/test/fixtures/appearance_wider/`, where it moved so that Core names no Build folder.

## Results

**The full gate, once, with every unit in** (15:49 to 16:25 UTC, at `bec81c06b`, level with origin/main `196be4600`; three workers,
through `d246_ns.sh` at nice 19):
- `make -k ci`: green but what this server cannot run (below), and `citation-check`, which named this report's own short path to a
  Build test (fixed in the report).
- `make -k test`: 22496 passed, 626 skipped. Its reds: five glass_trees scenario tests and the tree parity, whose I8 check (STUDIO1's)
  rejected `/`, and STUDIO1's Scenario RN citing two run-ledger words AD3l moved (`d4154790f`, `8ec3ea477`); after them all of
  `tests/glass_trees` and the citation tests passed (3160). The rest are below.
- The page service, run on its own after the STUDIO1 fixes: vitest 2983 passed (196 files), the GOV.UK keyboard and scripts-off
  cases 535 passed, the live inspector's two specs 12 passed; the workspace's 4059, glass-shared's and the harness's in `make test`.
- `ruff check .`, `mypy packages services harness` (511 files), `make route-coverage-check` (446 routes) and
  `make test-file-coverage-check` (1406 files): clean. `npx tsc --noEmit`: clean.

**The one red the bundle carries:** `tests/test_docs_pdf.py::test_the_guides_and_their_pdfs_are_in_step`. The administration guide
changed (INS1's AD4a2 and AD4b, and the Themes rows above), and its PDF cannot be made on this server (For the owner).

**Memory:** two runs were started over the owner's 20 GB line, without the five-minute wait: the harness's a11y run (20.4 GB) and
the last glass_trees run (22.1 GB). Neither passed 25 GB; every other heavy run waited.

## Skipped (this server cannot run them)

- The container targets: `trivy-image-*` (nine images), `opentofu-check`, `chart-check`, `cp-policy-check` (each needs `docker run`,
  which D246 refuses).
- In `make test`: `tests/harness/test_page_addresses_caddy.py` (40 errors: the real Caddy runs in a container),
  `tests/harness/test_gateway_token_reader_role.py::test_the_verifier_command_runs_in_the_pinned_image` (a pinned image),
  `tests/test_stack_lease.py::test_a_local_stack_never_reaches_the_server` (reads the stopped stack's containers through D246's
  refusing docker).
- `tests/test_docs_pdf.py`: as above, the PDF is made on the Mac.
- The client-name check and the darwin-only snapshots and timing budgets: not run here.


## New tests that walk a folder (the owner's check THREE)

Of the 101 test files new to main, eight walk a folder:
- `apps/pages/test/govuk/signin-assets.test.ts` (SG17 to SG19): `node_modules/govuk-frontend/dist/govuk/assets/fonts` (each face's
  hash), and, recursively, the assets folder a test build writes for itself.
- `apps/pages/test/govuk/withheld.test.ts`: `apps/pages/tree-govuk` (the templates, not recursively), for every caller of the
  `withheld` macro.
- Six Build tests of Admin › Themes, each over a folder the test makes under `tmp_path`, never a real one: the appearance settings'
  folder (`test_appearance_admin.py`, `test_appearance_audit.py`, `test_appearance_commands.py`, `test_appearance_logo.py`,
  `test_appearance_routes.py`) and the backup's source and target (`tests/harness/test_appearance_settings_backup.py`).

## The static checks before READY (the owner's check TWO)

`make route-coverage-check` (446 routes, no drift), `make test-file-coverage-check` (1406 test files, no drift) and `mypy packages
services harness` (511 source files, no issues): all clean. Check ONE: the branch changes none of the paths the merge refuses
(`OspreyFlow_Core/Makefile`, `.github/`, `osprey.yaml`, `OspreyFlow_Core/data/`, `.claude/`, `OspreyFlow_Build/scripts/slice_line/`,
`dial.yaml`, `accounts.yaml`, `live_step.yaml`, `resume.tsv`, `standing.tsv`, `scan_rows/`, `scan_map.tsv`).

## Before READY (the owner's checks of 30 November)

- **Scan rows:** the branch holds no file under `process/lanes/v062/scan_rows/` that origin/main does not (`git diff --name-status
  origin/main HEAD` names none there). None taken out.
- **`ruff check .`** from OspreyFlow_Core: clean.
- **`ruff format --check .`** from OspreyFlow_Core named 66 files. Two are this bundle's, and are formatted in `20297d925`:
  `harness/restore.py` and `services/api/appearance_logo.py` (INS1: AD4a2, AD4b). The other 64 are unformatted on origin/main itself
  (`196be4600`, the same ruff, 0.17.1, as `uv.lock` pins); they are left as they are (below, For the owner).

## For the owner

- **64 files on main are not ruff-formatted.** `make ci`'s lint runs `ruff check`, not `ruff format --check`, so nothing has held
  them. Options: (a) one layout-only commit on main by the conductor, `ruff format .` from OspreyFlow_Core, before or after this
  bundle; (b) leave them, and have the merge line check only the files a bundle changes; (c) this bundle formats them too (it would
  touch 64 files of other units, and every open bundle would meet them).
- **The administration guide's PDF** must be made again on the Mac before the merge line's `test_docs_pdf.py` is green:
  `python -m tools.docs_pdf --write` from OspreyFlow_Build. This server's Chromium sets "fi" as a ligature, so the tool cannot find
  the printed list of figures, and a PDF printed here would carry this server's fonts.

## For the backlog

- **The inspector's keyboard notes (IK6, IK7) reset their connection now and then on this server** (`read ECONNRESET`, once in
  three runs); each passes on its own. Like the port race above, a fixture matter, not the page.
- **The page tests' "the banner" helpers** each read the first notification banner by hand; the frame's context banner now sits
  before it on every Studio page, so each reads inside `main`. One shared helper would be one place.
- **The logo's PUT and DELETE have no response model:** they answer `AppearanceTold` through a bare `JSONResponse`, so the census
  names them by hand. Giving them `response_model=AppearanceTold` would let the walk cover them.
- **Two ways a page test clears the sign-in's Home render:** each file splices its fixture's calls after `signIn`. One helper that
  signs in and clears would be one place.

- **The test port race:** `closedAddress()` in the boards and cases tests frees a port and assumes nobody takes it. Under a full
  parallel run another fixture can take it, and the test then sees 401 where it wants 502 (BD10, BD26, CS38). Each passes alone.
- **Census cases near 5 s under load:** search SP17 and boards BD11, as CS61, GV3, GV19, SP17 and BD26 were in INS1's and FRM1's
  runs. They pass alone; they want 30 s or a smaller world.
- **The traversal probes:** `assetsTraversal.test.ts` and `foundation.test.ts` stay red in the test namespace on every branch.
- **AD4c2 is not built:** the sign-in page does not follow Admin › Themes (names, phase, banner, logo, sign-in sentence) until it is
  (THM2's report).
- **AE3 is not in this bundle:** it waits for `catchup/docs` on main (INS1's report, For the owner 1).
- **Two fixtures now live in Core:** AD4b's and AD4e's tables (`apps/pages/test/fixtures/appearance_logos/` and
  `appearance_wider/`). The Build tests that hold them to the real checks read them from there. If the owner would rather keep
  them in Build, the page tests need another way to reach them.
- **`page_goldens.py` needs the build record on `PYTHONPATH`:** it says so when it is not. Moving it to the Build folder's tools
  would end that need, but would change every golden's `written_by` line.
- **The units' own backlogs** (FRM1, ADM2, ADM3, GRAPH2, INS1, THM2) stand as their reports list them.

## Acceptance tests suggested for the conductor's row

The 71 test files this bundle adds to main, none in the Build folder, run from `OspreyFlow_Core` (their paths are
`apps/pages`'s):

```
npm exec --workspace apps/pages -- vitest run test/govuk/account.test.ts test/govuk/admin-audit.test.ts test/govuk/admin-connections-new.test.ts test/govuk/admin-connections.test.ts test/govuk/admin-dashboards.test.ts test/govuk/admin-dataset-cases.test.ts test/govuk/admin-dataset-owners.test.ts test/govuk/admin-datasets.test.ts test/govuk/admin-demo-packs.test.ts test/govuk/admin-grading.test.ts test/govuk/admin-index.test.ts test/govuk/admin-maps-areas.test.ts test/govuk/admin-maps-providers.test.ts test/govuk/admin-maps.test.ts test/govuk/admin-models-engines.test.ts test/govuk/admin-models-keys.test.ts test/govuk/admin-models-settings.test.ts test/govuk/admin-models.test.ts test/govuk/admin-operations-actions.test.ts test/govuk/admin-operations.test.ts test/govuk/admin-people-invite.test.ts test/govuk/admin-person-lifecycle.test.ts test/govuk/admin-person-sign-in.test.ts test/govuk/admin-person.test.ts test/govuk/admin-roles.test.ts test/govuk/admin-system.test.ts test/govuk/admin-teams.test.ts test/govuk/admin-themes.test.ts test/govuk/frame-appearance.test.ts test/govuk/frame-places.test.ts test/govuk/frame.test.ts test/govuk/home-needs-you.test.ts test/govuk/home.test.ts test/govuk/inspector.test.ts test/govuk/inspector-write.test.ts test/govuk/macros.test.ts test/govuk/marking-strip.test.ts test/govuk/risk.test.ts test/govuk/session-words.test.ts test/govuk/signin-assets.test.ts test/govuk/withheld.test.ts
npm run test:keyboard:govuk --workspace apps/pages -- keyboard/admin-audit.spec.ts keyboard/admin-connections.spec.ts keyboard/admin-dashboards.spec.ts keyboard/admin-datasets.spec.ts keyboard/admin-demo-packs.spec.ts keyboard/admin-grading.spec.ts keyboard/admin-index.spec.ts keyboard/admin-maps.spec.ts keyboard/admin-models.spec.ts keyboard/admin-operations.spec.ts keyboard/admin-roles.spec.ts keyboard/admin-system.spec.ts keyboard/admin-themes.spec.ts keyboard/home.spec.ts keyboard/inspector.spec.ts scripts-off/admin-audit.spec.ts scripts-off/admin-connections.spec.ts scripts-off/admin-dashboards.spec.ts scripts-off/admin-datasets.spec.ts scripts-off/admin-demo-packs.spec.ts scripts-off/admin-grading.spec.ts scripts-off/admin-maps.spec.ts scripts-off/admin-models.spec.ts scripts-off/admin-operations.spec.ts scripts-off/admin-people.spec.ts scripts-off/admin-roles.spec.ts scripts-off/admin-system.spec.ts scripts-off/home.spec.ts
npm exec --workspace apps/pages -- playwright test --config test/govuk/playwright.config.ts live-inspector.spec.ts live-inspector-write.spec.ts
```
