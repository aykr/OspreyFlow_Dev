State: RUNNING at 15:47Z: all three units in; waiting on the account memory (22.6 GB, over 20) before AE3's walks and the full gate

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

(walks and the full gate to follow)

## Reds and fixes

1. GR1e2 `72d03cc48`: typecheck red (TS2339): the restore refusal read `SAVED_VIEW_WORDS.noPageYet`, which main's GG2f3 removed (the
   saved view now offers a form). The restore still has no page for the three options, so the sentence is the history page's own.
