# WS4b round 1: report (28 November 2026, the owner's Mac)

Branch `lane/slice-WS4b`. Every figure here was taken on the owner's Mac (Apple M3 Pro) in headless Chromium 156,
which draws WebGL in software (SwiftShader, LLVM 10). **None is CI's, the server's or a GPU figure.** The machine was
busy with other seats' gates throughout (load 12 to 24). No lease: nothing reached the shared dev stack. Synthetic data only.

## The merges (D247)

| Commit | What | Conflicts |
| --- | --- | --- |
| `c9da769` | `away/WS4b` | `test_same_drawing_versions.py`: WS4a's later rounds (every plant on a levelled lockfile, a checkout held with its window shut or open) kept, and the port's `OTHER_SIGMA` (3.0.3) used for each planted difference, since the workspace now resolves 4.0.6. 32 of 32 pass |
| `87d1948` | `away/WS4b-perf` | none |
| `9967fd1` | `away/WS4b-look` | none |
| `d446304` | `away/WS4b-speed` | `GlassCanvas.tsx`, five places: both sides kept (the look's drawing for the export and its two layers; the speed work's counters, declaration, stop refresh and picking) |

What the merged tree needed:

- `canvasMarks.test.ts` (added on main by WS4a after the port branched) faked Sigma 3's `getCanvases`: 4 of 4 red.
  The fake now has Sigma 4's `getStageCanvas` and `getMouseLayer`. Planted: the `link-labels` name left out, red.
- `keyboard/map-tiles.spec.ts` imported into the shared package's folder: 9 glass-trees cases red (the look
  round's question 6, its proposal (a)). It imports by the package's name.
- `link-labels.spec.ts`, the exported label: red on this Mac (204 pixels on the canvas, 309 in the export), green
  on Linux. The same 14px Arial words ink 228 pixels on a canvas in the page and 347 on a detached one here. **The
  case now compares where the label is, not how many pixels it inks:** each pixel the canvas inks is inked in the
  export, and no export ink is more than a pixel from it. Planted in `GlassCanvas.tsx`'s `drawOver`, each red: the
  label left out (204 missing), shifted 3 px (150 missing), drawn twice 8 px apart (187 astray).
- `citation-check` was red: two decision-log entries name the removed local map binding (now on the citation
  allowlist, with its reason), and the speed report cited a script without its folder (now its full path).
- `test_core_stands_alone.py` was red (found by the Stop hook's scans): a comment in `reducerDependency.ts`, from
  the speed branch, named the Build folder in a path. The comment now names the upstream report without it.

## Q3: the picking ratio is 4

`GLASS_SIGMA_SETTINGS.pickingDownSizingRatio: 4` (`766c8da`); `sigma-settings.spec.ts` reads it back from the live
renderer. **The edge test is `apps/workspace/keyboard/smallest-node-picking.spec.ts`** (red first alone, `100cc30`),
with two read-only methods on the canvas's handle (`pointedNode`, `drawnRadiusOf`). It measures the speed round's
node, `n0`, at eight points on its edge. Planted at the call site:

| Ratio in `GLASS_SIGMA_SETTINGS` | 1.73 px (overview band): hovered of 8 | 7 px (fitted): hovered of 8 |
| --- | --- | --- |
| 2 (Sigma's default) | 1, red | 4, red |
| 4 | 6, and a click chose it in 7: green (three runs of three) | 8, and chosen in 8: green |
| 8 | 0, red | 5, red |

At 4, `n0`'s smallest edge is found in 6 of 8 directions, not all 8, as the speed round's table already said.

### What the speed round's one node did not show (the owner's question 1)

At the overview band, **some nodes of the same smallest size are not found at their centres at ratio 4.** A click on
the centre of `n1` selects link `e1`, and on `n3`'s, link `e3`; neither is hovered. `n4` is not hovered at its
centre; a click chooses it, by the canvas's 24 by 24 reach. At ratio 2 all three are hovered at their centres.

The cause, from Sigma 4.0.6's defaults and these runs: Sigma pads no node in the picking buffer
(`nodePickingPadding` 0) and pads links by 4 px. A picking pixel at 4 is 4 screen pixels wide, so a disc of radius
1.73 px may hold no sample (up to 2.83 px away) and is never drawn into the buffer, while the link through it is.
`n0` happens to hold one. (`n2` lies under `n3` and is found at no ratio.)

Measured only, nothing committed. Hovered and chosen, of eight points at half the radius:

| Node | ratio 2 | ratio 4 (as built) | ratio 4 with `nodePickingPadding: 2` |
| --- | --- | --- | --- |
| `n0` | 4 and 7 | 8 and 8 | 8 and 8 |
| `n1` | 4 and 4 | 0 and 0 | 4 and 4 |
| `n3` | 7 and 7 | 0 and 0 | 7 and 7 |
| `n4` | 7 and 8 | 0 and 8 | 7 and 8 |
| `n5` | 4 and 8 | 8 and 8 | 8 and 8 |
| Centres hovered | 5 of 5 | 2 of 5 | 5 of 5 |

## The references

Remade by WS4a's command at `da50647`, reason "Sigma 4's look, accepted by the owner on 27 November 2026"
(`e90bce3`; `REFERENCES.json` is the command's record; the logs are in `WS4b_ROUND1_records/`). Three comparisons
against them: all ten scenes differ in 0 pixels at all. Planted (link labels at 12 px): `hover` 1,183 and
`selected-link` 561 pixels, red. `TOLERANCE.json` is unchanged; its measured basis is the server's. **They belong to
this Mac's renderer: the spec refuses them on any other, the server's Linux SwiftShader included.**

## The perf suite, with the ratio at 4

`npm run test:perf --workspace apps/workspace -- --workers=1`, three runs one after another at `e90bce3` (since then
only a comment in `reducerDependency.ts` has changed in the product). Budgets unchanged; nothing under `perf/` touched.
4 or 5 other test processes ran beside each.

| Run | Load, start to end | First frame (gate 30,000 ms) | Sweep, a frame (gate 3,000 ms) | Community links |
| --- | --- | --- | --- | --- |
| 1 | 12.0 to 17.9 | 12,453 ms | 1,436.5 ms (9 frames) | passed |
| 2 | 17.9 to 24.0 | 12,283 ms | 1,511.1 ms (9 frames) | passed |
| 3 | 24.0 to 18.9 | 12,549 ms | 1,341.4 ms (8 frames) | passed |

**No perf spec is red at this tip on this Mac.** That does not settle either speed item. The last runs where they
were judged red were the server's, at ratio 2 (sweep 3.5 to 3.8 s; community links red): this Mac was not measured
then, so the two machines are not a before and after. The sweep is still CI's (or the server in CI's runner shape,
three runs) and the owner's to judge, and community links at ratio 4 has not been run there. Whether round 2 takes
community links waits for that run.

## The suites on this Mac

| Check | Result |
| --- | --- |
| Frozen acceptance (`reducerDependency.test.ts`, `linkPicking.test.ts`) | passed |
| Keyboard suite, the whole of it (at `4589155`) | 1,536 passed, 5 skipped |
| a11y suite (at `454b183`) | 1,226 passed |
| Shared package's unit tests | 475 passed |
| Glass-trees, the whole folder | 1,721 passed, 24 skipped |
| `make` targets `citation-check`, `design-check`, `ui-words-check`, the five record and coverage checks, `client-name-check`, `lanes-check`, `cp-policy-check`, the three confinement checks | passed (`citation-check` after the fix above) |
| Both licence checks, I20 with `--release`, I13 | passed |

Not run: the whole of `make ci` and `make test` (the merge's gate). Node here is 24; CI's is 22.

## The two diffs (not applied; no decision record changed)

- `process/lanes/v062/WS4B_ADR152_DECISION9.diff`: ADR-152 Amendment 5 (what moved, the look accepted, how the canvas
  uses Sigma 4, Q6's figures with the sweep and community links said to be red there), `spec/02` §1's renderer row,
  and the reservation row.
- `process/lanes/v062/WS4B_WEBGL2.diff`: WebGL 2 as the Glass's requirement (`spec/02` §1; ADR-014 Amendment 2 item 4
  widened). The spec states no other browser floor. It says plainly that the network canvas and the Studio's preview
  show no message where WebGL 2 is missing.

Both apply to this branch, in either order. The reservation check passes on the amendment with its row, and reports
it without. **If question 1 is answered (a) or (b), item 3 of the amendment changes with it.**

## For the conductor

- **GG2a and the version window.** The window is empty here. With the workspace on 4.0.6, GG2a's planned `sigma`
  entry would be a difference that is not there, which I20 refuses. If GG2a merges first, WS4b must take main in and
  remove the entry; if WS4b merges first, GG2a's round must write none.
- **Choosing the machine for the comparison.** The references now run on this Mac only.

## Questions for the owner (recommendation first)

1. **Small nodes at ratio 4:** (a) keep 4 and add `nodePickingPadding: 2`, red first with a test on every smallest
   node's centre, and measure the sweep again (its effect on speed is not measured); (b) go back to 2 and lose the
   ratio's gain; (c) keep 4 as built and accept that such a click can take the link.
2. **Where WebGL 2 is missing:** (a) a small part gives the network canvas and the Studio's preview the Map view's
   message; (b) the spec states the requirement only. (The text of D280 question 2 is not in any file I could read.)
3. **The owner's own sweep measurement (D280 Q6):** the workspace's perf config has no GPU switch, so
   `npm run test:perf` on the Mac draws in software, as above. (a) a test-only switch like GG2a's `PAGES_PERF_GPU`,
   which records the renderer, before he measures; (b) the software figure is the one meant.

**WAITS: the owner's approval of WS4B_ADR152_DECISION9.diff and WS4B_WEBGL2.diff**
