# WS4b round 2: report (28 November 2026, the owner's Mac)

Branch `lane/slice-WS4b`. Both of round 1's verifier findings are fixed. Figures are from the owner's Mac (headless
Chromium, WebGL in software) while other seats' gates ran. None is CI's, the server's or a GPU figure. No lease: nothing
reached the shared dev stack. Synthetic data only.

## One decision taken, for the owner to confirm

Round 1 asked the owner about the small nodes (question 1). I saw no answer in the rulings, and the findings came to this
round to be fixed. I took its option (a), keep ratio 4 and pad nodes in Sigma's picking buffer, **with 6 where round 1
proposed 2**. It is one line to undo, and it is in item 3 of the ADR-152 diff the owner has to approve before the merge.

**Why 2 is not enough.** Round 1 measured each node at one place on the picking grid. Centres hovered over 12 places, of
60 at each zoom, with the nodes drawn about 1.7, 1.2 and 0.8 px in radius:

| `nodePickingPadding` | zoom 3 | zoom 6 | zoom 12 |
| --- | --- | --- | --- |
| 0 (round 1's tip) | 21 | 5 | 2 |
| 2 | 60 | not all | not all |
| 4 | 60 | 60 | 60 |

At the edge (8 points a node, 6 places, zooms 1, 3 and 6, 720 points in all), 4 missed 66 and **6 missed none**. The
cause: at ratio 4 the sample a pointer reads can lie 2.83 px from it, and Sigma 4.0.6 widens a node by **half** of the
setting (its node shader, confirmed by these figures). 6 is 3 px.

**What it changes for a user.** Nothing drawn. Within 3 px of a node's edge the pointer now takes the node rather than a
link or empty canvas. So a link whose whole visible length lies within 3 px of its two ends cannot be picked by pointer
(the keyboard is unchanged). Where nodes stand closer than that, the one drawn later takes the shared pixels. Neither
was measured on a dense view.

## A second fault the padding caused, found and fixed

The first whole keyboard run failed one case, `keyboard.spec.ts:2643` (3 of 3 with the padding, 0 of 3 without). A
folded group's other members sit at its centre at size 0.1, because hiding them would hide their links. Padded, each
took the pointer there, so a double-click on the Group Node did not open it. **The Group Node is now drawn over them**
(`zIndex: 1` in the node reducer). Its own case, red first: on both groups, at the centre and 2 px around, the pointer
was on a hidden member (`a4`, `b4`) at 16 of 18 points before, with the other two on nothing or the same.

## The test (`apps/workspace/keyboard/smallest-node-picking.spec.ts`)

Round 1's case held `n0` alone, at 6 of 8 hovered and 7 of 8 chosen. It now asks for every point:

- every smallest node (`n0`, `n1`, `n3`, `n4`, `n5`), hover **and** click at the centre and 8 edge points, at the overview
  band and at the fitted view;
- hover at all those points at zooms 3.07, 6, 6.2 and 12 (down to under 1 px in radius);
- `n2` is drawn at `n3`'s very point, under it; a case holds that this is the only such pair;
- the folded group's case, above;
- the ruled ratio 4, read from the live renderer. **With the padding, ratio 2 also finds every node**, so behaviour no
  longer tells 2 from 4 and this case is what refuses 2.

Red first, alone: `3034875` (9 of 13 cases red at round 1's tip: a click on `n1`'s centre chose link `e1`, and on
`n3`'s, `e3`; edges were missed even at 7 px) and `1b137ff` (the folded group). Planted in `GLASS_SIGMA_SETTINGS`:

| Plant | Red, of the 13 cases there were then |
| --- | --- |
| no padding (round 1's tip) | 9 |
| padding 2 | 9 |
| padding 4 | 6 |
| ratio 8 (padding 6) | 8 |
| ratio 2 (padding 6) | 1 (the ruled-ratio case) |

After those plants the last picking case was made stricter: it had skipped edge points at zoom 12, and they pass.

## Commits

`3034875` test (red) · `aa4cdf7` fix: the padding · `1b137ff` test (red) · `3e4b371` fix: the Group Node ·
`361ecc6` the ADR diff · this report.

## Checks

| Check | Result |
| --- | --- |
| Frozen acceptance | 11 of 11 |
| Workspace unit tests, and the budget files | 4,048 and 3 passed |
| Lint, typecheck, `no_react_check`, ruff; the three frozen glass-trees files | passed (74 tests) |
| Glass-trees, the whole folder | 1,721 passed, 24 skipped |
| `lanes-check`, `client-name-check`, `design-check`, `ui-words-check`, `citation-check` | passed |
| Keyboard suite, the whole of it (product as at the tip) | 1,548 passed, 5 skipped |
| Canvas-look comparison | 10 scenes, 0 pixels differ at all; the references are not remade |

**One red at the first Stop check:** `src/matrix/MatrixView.budget.test.tsx` opened the Matrix in 3,142 ms against its
2,500. The Matrix imports no canvas code or Sigma setting, and this round's product changes are `sigmaSettings.ts` and
`GlassCanvas.tsx` alone. Run again unchanged, the budget files passed three times, and so did the whole unit command
once more. The budget is unchanged. The ruling of 22 November already puts that first frame at its limit (about 2,480 to
2,550 ms), so a loaded Mac can turn it red.

Not run this round: the a11y suite, `make ci`, `make test`. The guard refused two extra commands that named the
acceptance environment outside the worktree; they ran on the worktree's own.

## The perf suite, with and without the padding

18 runs, budgets unchanged, nothing under `perf/` touched (`WS4b_ROUND2_records/perf-runs.txt`). "Without" removes the
one setting. Sweep in ms a frame (gate 3,000), first frame in ms (gate 30,000), CL is community links.

| Pair | With: first frame, sweep, red specs | Without: first frame, sweep, red specs | Load |
| --- | --- | --- | --- |
| 1 | 11,466, 1,373.4, none | 12,172, 1,382.4, none | 8 to 15 |
| 2 | 11,335, **timed out**, CL and sweep | 18,250, 1,282.3, none | the padded run's rose from 14 to 42 |
| 3 | **all three red** | **all three red** | 42 to 75: says nothing |
| 4 | **33,079**, 1,630.8, CL and first frame | 12,494, 1,281.2, none | the padded run's rose to 33; the other's to 23 |
| 5 | 16,825, 1,314.5, none | 11,627, 1,427.4, none | 1-minute 10 to 30 |
| 6 | 16,979, 1,446.4, none | 16,891, 1,358.2, none | 13 to 46 |
| 7 | 16,155, 1,343.0, none | 11,209, 1,370.1, none | 8 to 19 |
| 8 | 15,850, 1,334.7, none | 11,423, 1,222.0, none | 13 to 16 |
| 9 | 10,414, 1,296.9, none | 11,126, 1,391.3, none | 13 to 15 |

- **The sweep shows no cost.** Over pairs 1 and 5 to 9, where both sides passed, the median is 1,339 with and 1,376
  without.
- **No perf spec was red at the tip in its last three runs** (pairs 7 to 9, each pair without first).
- **To weigh:** outside pair 3, the padded side was red twice (pairs 2 and 4) and the other never. In pair 2 the load
  rose during the padded run; in pair 4 it was higher during it than during its partner. Pairs 5 to 9 did not repeat it.
  I read it as load, but these runs do not prove it. The first frame also falls in two groups on both sides
  (about 11 and 17 s). The server's runs in CI's shape should judge it.
- **The two speed items stay open as before.** The sweep's budget is CI's (or the server in its shape) and the owner's
  Mac run to judge. Round 2 did not take community links as its own work: it passes here at settled load, and no
  finding or server figure showing it red reached this round.

## The two diffs (not applied; no decision record changed)

`WS4B_ADR152_DECISION9.diff` is updated: item 3 now records the padding and the Group Node's draw order, and item 4 says
its figures were taken without the padding. `WS4B_WEBGL2.diff` is unchanged. Both pass `git apply --check` here.

## Questions for the owner (recommendation first)

1. **Small nodes:** (a) keep ratio 4 with `nodePickingPadding: 6`, as built; (b) no padding, and accept that a click on
   a small node can take a link (the fault); (c) go back to ratio 2, which still needs padding to guarantee a centre.
2. Round 1's questions 2 (the message where WebGL 2 is missing) and 3 (a GPU switch for the owner's sweep run) are open.

**WAITS: the owner's approval of WS4B_ADR152_DECISION9.diff and WS4B_WEBGL2.diff**
