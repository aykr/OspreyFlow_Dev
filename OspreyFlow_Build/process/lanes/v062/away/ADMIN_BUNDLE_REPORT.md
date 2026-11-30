State: RUNNING

# ADMIN bundle report (bundling session on the server, 30 November 2026)

A bundling session, working alone, on the owner's word of 30 November 2026. Not a review: no unit report. Branch `bundle/admin`,
made from `origin/main` at `dfd946fe4`. Nothing pushed; no container started but the test wrapper's.

**The owner's change of plan (30 November):** do not wait for FRM1b and GRAPH2 on main; merge `catchup/frame` (FRM1) first, then
`catchup/inspect` (INS1, holding ADM2, ADM3 and GRAPH2), and merge `origin/main` in when FRM1b and GRAPH2 land from the Mac,
taking main's side wherever the same lines differ. READY waits until both are on main and this branch is level with it.

## The units and parts, in order

1. **FRM1, `catchup/frame`** (`f4c4df753`): GF1, GF2, HM2, SB2, SB1, SI1, SI2, SA1, HM1, NY1 (FRM1a), then AD3e3, AD3f1, AD3f2
   (FRM1b), on `catchup/admin`. Merged at `99052255e`.
2. **GRAPH2, on `origin/main`** (`06ed4e316`, merge: slice GRAPH2): main merged in at `871b87b22`.
3. **INS1, `catchup/inspect`** (`f4c4df753`… tip as merged): GG3d1, GG3d2, GG3d3, AD4a1, AD4a2, AD4b, AD3b, on
   `catchup/admin2` (ADM2: AD3p1, AD3p2, AD3q, AD3r, AD3s, AD3t, AD3u, AD3v, AD3w; ADM3: AD3h, AD3i, AD3j, AD3k1, AD3k2, AD3g)
   and `catchup/graph2` (GRAPH2, now on main). Merged at `51e910257`. **AE3 is not in it**: INS1's own report left it out (it is
   built on AE2, `catchup/docs`, not on main). GG2h1 and IS2b1 are not in it.
4. **FRM1b**: not yet on main; waiting.
5. **THM2 (`catchup/themes2`)**: looked at once before READY (not yet).

## Reds and their fixes

### The FRM1 merge (`99052255e`): 13 conflicts

- `spec/08`, `test_pages_setting.py`, `config.ts`, `app.ts`, `glassShared.d.ts`: both sides kept, main's first (main's GV and GW
  scenarios then the frame's SG and HO; GG5b1's glyph mounts then GF1's frame settings; the glyph folder and the frame).
- The function counts take main's 53 rows (the frame adds no row) with the frame's routed rows (`test_govuk_admin_people_scenario.py`,
  `test_govuk_alert_queue_scenario.py`, `test_tree_parity.py`).
- `test_govuk_help_scenario.py`: main's `_replace_in_section`, which already confines the plant to the section.
- `studioWords.ts`: F1's `PLACES` (ids and labels only); `server/pipelines.ts` names its Studio place, the same change INS1 made in
  `bbfb7916c`, brought forward so the Pipelines tab is not lost between the two merges.
- `ask.test.ts` and `askServer.ts`: main's reads and stops (GA1b, GA1c) with the frame's reads, places, account link and footer
  after them. `studioWorld.ts`: the frame's `pages` and `viewDirs` options.

### After the FRM1 merge (each its own commit)

- `fc8ccf7af`: `studioWorld.ts` imported `PagesTree` and declared `tree` twice (the typecheck and every vitest file were red).
- `b0418b900`: two header comments in `frame.test.ts` and `marking-strip.test.ts` named the Build folder
  (`test_core_stands_alone.py`). The Mac's FRM1b carries the same fix; main's lines are taken when it lands.
- `5da39f884`: Scenario SG's placement check wanted it directly after DR; under the append order main's GV and GW sit between,
  so it now follows GW.
- `a98889369`: FR20 (`test_default_build_holds_no_gds_transport.py`) was red because GG5b1's build copies `packages/design/fonts.json`,
  which names GDS Transport, into `dist`. That one finding in that one file is let through; the face itself is still refused.
- `cde3941a0`: the Ask page's pins (GA1b to GA1d: `ask`, `ask-post`, `ask-view`, `ask-review`, `askServer`, `keyboard/ask.spec.ts`)
  take the frame's two reads, its place, account link and footer, and the Tab counts that follow from them.

### The GRAPH2 merge (`871b87b22`): 4 conflicts

GRAPH2's lines met the frame's in the same pins, so main's side alone would have dropped the frame's stops: `glassShared.d.ts`
keeps main's declarations then the frame's; `cases.test.ts`, `case-views.test.ts` and `casesServer.ts` take main's timeline link
and Add-a-file rights read with the frame's reads and stops after them.

### The INS1 merge (`51e910257`): 12 conflicts

The route pins in seven glass_trees tests take the union of the frame's routed rows and Admin's `/admin` (AD3g); the plants that
gave `admin` or `needs-you` a route now give one to `panel-frames`, still unrouted. `glassShared.d.ts` keeps both sides.
`keyboard/admin-index.spec.ts` takes INS1's sections inside the frame's stops. `alert-monitoring.test.ts` AM6 and AM8 take INS1's
golden visit with the frame's clearing of the sign-in's calls.

## Skipped

(to be filled)

## For the backlog

(to be filled)

## Acceptance tests suggested for the conductor's row

(to be filled)
