State: RUNNING at 15:25Z: all three units merged (2d5ddea66); AE3 acceptance running, then the full gate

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

(in progress)

## Reds and fixes

1. GR1e2 `72d03cc48`: typecheck red (TS2339): the restore refusal read `SAVED_VIEW_WORDS.noPageYet`, which main's GG2f3 removed (the
   saved view now offers a form). The restore still has no page for the three options, so the sentence is the history page's own.
