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
2. **INS1, `catchup/inspect`**: pending.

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

## Skipped

(to be filled)

## For the backlog

(to be filled)

## Acceptance tests suggested for the conductor's row

(to be filled)
