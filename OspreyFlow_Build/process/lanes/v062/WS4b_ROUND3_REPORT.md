# WS4b round 3: report (28 November 2026, the owner's Mac)

Branch `lane/slice-WS4b`. Round 2's one verifier finding (a test gap) is fixed. **No product code changed.** This round
changes two files: `apps/workspace/keyboard/canvas-link-picking.spec.ts` and `keyboard/harness.tsx` (commit `f040460`).
No lease: nothing reached the shared dev stack. Synthetic data only.

## The finding

On a large view zoomed out, a found path's links keep link picking on. The unit case (`linkPicking.test.ts`) proved the
answer given that fact. No test proved that the canvas passes it. It does so in three places in `GlassCanvas.tsx`, and
each now has a browser case on `?fixture=large`:

1. **A path found while zoomed out** (the sync call in the path effect, and the sync function). Two people are chosen and
   Find paths is run from the radial list, by the keyboard alone. The search is answered by the spec from links the view
   holds. Picking turns on with the camera still, stays on after zooming in and out again, and turns off on Escape.
2. **A renderer remade while the path is up** (the setting the renderer is made with). The finding named this call too.
   It matters only when the mounted canvas is given another `graph`, as the Studio's *Preview again* does. A new harness
   hook, `anotherWorkingSet`, does that. The case checks that the first renderer's layers are gone, that the path is
   still up, and that picking is on. A dry run's sample is probably never past 10,000 links, so I know of no way a user
   reaches this at that size today. The case holds the rule at that call all the same.

## Red first (rule 15)

The code was right already, so each case was shown red by a plant at the real call site. `GlassCanvas.tsx` was restored
after each, and `git status` then showed it unchanged.

| Plant in `GlassCanvas.tsx` | Result |
| --- | --- |
| the sync function without `\|\| pathHasLinksRef.current` | case 1 red (picking stayed off) |
| the path effect without `syncPickingRef.current()` | case 1 red |
| the renderer's own setting without `\|\| pathHasLinksRef.current` | case 2 red, 3 of 3 |

On the real code the spec passed 30 of 30 (five repeats), with the 1-minute load at 38 when it ended.

## Checks

| Check | Result |
| --- | --- |
| Frozen acceptance | passed |
| Workspace unit tests, and the budget files | 4,048 and 3 passed |
| Lint, typecheck, `no_react_check`, ruff; the three frozen glass-trees files | passed (74 tests) |
| Every keyboard spec that loads the changed harness | 277 passed |
| The a11y cases that load it (`every-harness`'s `harness.html` states, `canvas-focus`, the canvas screen) | 15 passed |

A first a11y run took in every harness page. I stopped it unfinished and ran only the 15 above, so it has no result.

Not run this round: the rest of the keyboard and a11y suites, the canvas-look comparison, the perf suite, `make ci`,
`make test`.

## Perf and the two speed items

Not run again: `git diff 3e4b371 f040460 -- OspreyFlow_Core` shows only the two files above, and the perf suite imports
neither. Round 2's figures stand (`WS4b_ROUND2_REPORT.md`, the owner's Mac, headless, software WebGL, not CI):

- **No perf spec was red in round 2's last three runs at its tip** (pairs 7 to 9). The sweep took 1,343.0, 1,334.7 and
  1,296.9 ms a frame against 3,000. The first frame took 16,155, 15,850 and 10,414 ms against 30,000.
- Earlier padded runs were red under heavy or rising load (pairs 2 to 4). Round 2's table has them.
- **Both speed items stay open.** The sweep is judged on CI's runner (or the server in its shape) and by the owner's one
  Mac run. No server figure showing community links red has reached this round. No budget or gate is changed.

## Noticed, not changed

The comment on `reducerCalls` in `GlassCanvas.tsx` says the count runs "since the renderer was made". The count belongs
to the component, so a remade renderer does not reset it.

## The two diffs

Unchanged this round, and no decision record changed. Item 3 of the ADR-152 diff names `canvas-link-picking.spec.ts` as
the test for the link-picking rule. That spec now covers a found path's links as well as a chosen link.

## Questions for the owner (recommendation first)

Round 2's are still open: the small nodes' `nodePickingPadding: 6` (recommended: keep it, as built), and round 1's
questions 2 and 3.

**WAITS: the owner's approval of WS4B_ADR152_DECISION9.diff and WS4B_WEBGL2.diff**
