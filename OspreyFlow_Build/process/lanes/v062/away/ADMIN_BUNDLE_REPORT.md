State: RUNNING (14:02 UTC: main and welcome merged, the reds found so far fixed; running the full gate, make -k ci)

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

## Reds and their fixes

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

## Results so far

(To be completed after the full gate.)

## Skipped

(To be filled after the full gate.)

## For the backlog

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

(To be filled after the full gate.)
