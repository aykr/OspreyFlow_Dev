# GRAPH2 · unit report: I7a, SE9l, GG2h2, GG2f3, GG3h, GG3i

Reviewed 29 November 2026 by an away review session on the server, working alone, on the owner's word of 29 November, in
`~/away-rv-play` on branch `catchup/graph2`. Nothing was pushed, merged to main or rebased, and no container was started. Briefs:
`drafts/graph-rest`, folder `…/slices/drafts_2026-11-29/graph_rest/`.

**Level with:** `origin/main` at `7a256e323`. The branch was made from it, and `git fetch` found nothing newer. **Base:** the
reviewed spine `catchup/graph` (`4f9e3c677`, GRAPH1), then `away/GG3i`, then `away/SE9l`, then `away/GG2h2`, the one tip that was
not yet in. Each tip was then confirmed in with `git merge-base --is-ancestor`.

## The parts, in order

| # | Part | Tip | What it is | Needs the graph engine |
| --- | --- | --- | --- | --- |
| 1 | I7a | `ae7f12fbd` | The page service's keyboard registry coverage test, and its append-only table | no |
| 2 | SE9l | `75a7b89ed` | The pathfinder's audit row names the case it was asked under | no |
| 3 | GG2h2 | `82d957008` | Labels and value icons on the live graph | yes (the spine) |
| 4 | GG2f3 | `bfdf7dfbe` | *Save a smaller view* when the case is past the cap (live page and saved view) | yes |
| 5 | GG3h | `6986b5dfd` | What is lit: the timeline's window on the live graph | yes |
| 6 | GG3i | `24d5dc867` | Playback on the live graph, and the *First seen* table on a saved view | yes |

Six parts, so no split by size. **Proposed split by dependency: GRAPH2a = I7a + SE9l, to merge at once.** Neither needs the spine
or WS4b. Their files are disjoint. Each merges cleanly onto `origin/main` alone (`git merge-tree`). On `origin/main` with only the
two merged in, their own tests pass: pages `registryCoverage.test.ts` 12/12, workspace `registryCoverage.test.ts` 74/74, and
`test_paths_audit_names_the_case.py`, `test_paths_route.py` and `test_case_access_reads_audited.py` 39 passed.
**GRAPH2b = GG2h2, GG2f3, GG3h and GG3i**, on top of GRAPH1.

## Acceptance commands (the union)

All are run from `OspreyFlow_Core`, with `REPO=<worktree> nice -n 19 bash ~/osprey-d246/d246_ns.sh …`:

- `npm test --workspace apps/pages`. This covers vitest, including `test/govuk/keyboard/registryCoverage.test.ts`,
  `live-labels.test.ts`, `view-over-cap.test.ts`, `saved-view.test.ts`, `view-matrix.test.ts` and `timeline.test.ts`.
- `npm exec --workspace apps/workspace -- vitest run keyboard/registryCoverage.test.ts src/playback src/crossfilter src/canvas src/timeline src/analytics src/reports`
- `npm test --workspace packages/glass-shared`
- `npm run test:govuk --workspace apps/pages`. This is the whole GOV.UK browser suite, including `live-labels`,
  `live-graph-over-cap`, `live-lit`, `live-playback` and `keyboard/live-graph.spec.ts` (LL1–2, LT1–3, LP1–3). Then `npm run test:csp`
  and `npm run test:perf` (workspace `apps/pages`), and `playwright test --config keyboard/playwright.config.ts`.
- `npm run typecheck`, and `npm run build --workspace apps/pages`
- `.venv/bin/python -m pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees ../OspreyFlow_Build/tests/services/api/test_paths_audit_names_the_case.py ../OspreyFlow_Build/tests/services/api/test_paths_route.py ../OspreyFlow_Build/tests/services/api/test_case_access_reads_audited.py`

## Results on the merged tree

- **Page-service vitest:** 1446 passed, 7 failed, all environmental and none this unit's. Five are 5 s timeouts under load (AQ1, CS61,
  GV3, GV19, and AC9 once); each passes alone or on a quiet machine. Two are the asset traversal probes, which are red only inside d246
  (see the backlog). After the fixes, `saved-view`, `view-matrix`, `view-over-cap` and `live-labels` give 43 passed.
- **The GOV.UK browser suite, the whole of `test:govuk`:** 254 passed, after fix 4 (seven were red before it).
  `keyboard/playwright.config.ts`: 21 passed.
- **`test:csp`:** Chromium 36 passed. WebKit 36 failed at `browserType.launch` (1 ms each), because WebKit cannot start on this
  server; GRAPH1's report keeps the same for the Mac.
- **`test:perf`:** 4 passed, 3 failed. The failures are `graph.spec.ts` first frame (48 s against a 30 s gate, on the Default
  tree, which this unit does not touch), GW12 and GV10. They ran at nice 19 on SwiftShader, under no lease. This is **not a
  measurement** (rule 14). As on GRAPH1, the perf specs are for the Mac under a lease.
- **`tests/glass_trees` and SE9l's three API files:** 1985 passed, 6 failed. All six are GRAPH1's known reds: the five glass-shared
  guards (Q-GRAPH1-4), and the Sigma window, which stays red until WS4b. The design gates after fix 3 give 288 passed.
- **The rest:** `npm run typecheck` passes, and so does `npm run build --workspace apps/pages`. glass-shared: 536 passed. The
  workspace's touched folders and its keyboard registry test: 766 passed.

## Fixed

1. **Two merge conflicts with `away/GG3i`, each resolved by keeping both sides.** In `apps/pages/modules/graph/live-graph.page.ts`,
   the spine's group refresh and GG3i's lit and playback refresh both run after a stream change. In
   `apps/pages/server/types/glassShared.d.ts`, GG2f3's `viewBody` and GG3c's `eventsElsewhereParts` are both declared.
2. **The spec/08 conflict with `away/GG2h2`.** The merged side's paragraph was already a superset of GG2h2's (it also names GG2f3's
   specs), so it was kept.
3. **`7afe98ea5`: on the GOV.UK tree the Matrix covered the whole live page.** `.matrix-view` is the workspace's overlay
   (`position: absolute; inset: 0`). On the live page its box was the whole 1280×720 viewport and took every pointer event, so a
   pointer could not reach the canvas, *Labels*, *Play* or any other control. GG2h2 found this and left it to the owner, and every
   spine spec drives the page by keyboard. A throwaway spec showed it red ("subtree intercepts pointer events"), then green once
   fixed, and was then deleted. The fix is a component modifier, `.matrix-view--in-flow` in `packages/design/primitives.css`, used
   only by `tree-govuk/live-graph.njk` and `saved-view.njk`. The workspace is unchanged. `saved-view.test.ts`'s pin of the
   section's class follows it. A first attempt scoped the rule by `html[data-tree="govuk"]`; `test_theme_rules.py` refused it,
   because a theme rule belongs in `packages/themes/<name>/`. The modifier is not a theme rule, and the design gates pass (288).
4. **`5e5c5f77e`: seven spine browser cases went red on the merged tree.** They were GW27, GW36, GW68, GW74, GW78, GW80 and GW88.
   GG3h and GG3i make one `POST /v1/analytics/first-seen` read on the first draw, and the live fixture records every POST as a write,
   so the spine's "nothing is written" assertions now caught that read. The four specs (`live-graph-arrange`, `-expand`, `-groups`
   and `-select`) now leave out that one read path. Their other assertions are unchanged. All 46 cases pass.

## For the backlog

- **A saved view render makes one more audited read whose body names every item in the view, on every page turn (GG3i).** GV3 and
  GV19 walk 43 pages of a 4,213-item view in 3.4–3.7 s on a quiet machine, against a 5 s limit, and time out under load. The same
  two time out on the spine under load. Cache the read per view.
- **The live fixture records analytics reads among the writes** (`liveGraphServer.ts`). Split the reads from the writes so the next
  read-on-draw does not trip the "nothing written" cases again.
- **There is no kept regression case for the Matrix covering the page** (fix 3). Add a pointer case to a live-graph spec: click
  *Labels* and the canvas by pointer.
- **Timing reds under the server's load:** AQ1, CS61, GV3 and GV19 hit the 5 s vitest limit in the full parallel run, and AC9 was
  flaky once. All pass alone or on a quiet machine.
- **The asset traversal probes are red only inside d246** (`assetsTraversal.test.ts`, `foundation.test.ts`'s traversal probe). The
  namespace's TMPDIR is under `~/.cache`, and `send` refuses a dot-folder, so the deliberately leaky route cannot leak there. This is
  the harness, not the unit. Point TMPDIR at a folder with no dot in its path.
- **The colours do not compose:** GG3h's dimming and GG3i's quiet colour overwrite GG2g4's drawn-item colour (both reports).
- GG3h reads first-seen once, at the first draw. Items added later stay quiet until *Select what is lit* is pressed again.
- GG2h2: the ontology is read twice per load, here and by `liveExpand.ts`.
- GG2f3: the live page's success path is not proved (the fixture models no view opening). The saved view's default name is generic.
  Brief case 8 has no plant.
- **Two-reader access cases are not proved for the live lit read (GG3h case 6) or the live playback read (GG3i case 7).** Both
  fixtures answer per reader, but no case signs in two readers. TL21 covers it on the timeline.
- I7a: several `NOT_OFFERED_LIVE_ACTIONS` owners are wrong by the INDEX (GG2h2's report), because the drafts have no `slices.tsv`
  row yet. The conductor should cut the draft rows. `pageRegistries.ts` should join `test_page_lists_merge.py`'s union-merged lists
  and `.gitattributes` (the conductor's word).
- SE9l: a refusal for want of `INVESTIGATE` writes no audit row, for paths and connections alike. `test_paths_route.py`'s docstring
  still says "non-investigation-scoped".
- GG3i: the `timeline-playback` row's route is left empty until the conductor says GG3c and GG3h are in.
- Firefox and WebKit were not run (Chromium only).

## Access

- None found. The new reads (ontology, first-seen) and the *Save a smaller view* POST go to the Conduit as the person, behind the
  page's CSRF token. `back` and `case` are checked before use (`viewOverCap.ts:133`). SE9l's change adds a field to an audit row and
  widens nothing.

## For the owner

1. **Fix 3 edits the shared design stylesheet** (`packages/design/primitives.css`, one new modifier rule; commit `7afe98ea5`). Options:
   (a) keep it. The GOV.UK pages' Matrix sits in the page's flow, after the graph. (b) Revert it. Pointer users then cannot use the
   live graph until a GOV.UK stylesheet of its own lands.
2. **Icons inside nodes (GG2h2).** The page's drawing module may import `sigma` and nothing of `@sigma/*` (`apps/pages/scripts/assets.mjs`).
   Options: (a) keep icons in the legend and the live region only, as built. (b) Allow `@sigma/node-image` in the module's
   allowance. (c) Write an image program by hand.
3. **Inherited from GRAPH1 and unchanged here:** Q-GRAPH1-4 (the five red glass-shared guards: `graphology-communities-louvain` in
   the manifest, and `communities.ts` out of the workspace), and the other GRAPH1 questions that hold a merge (Q-GRAPH1-1, -2, -3 and -12).
4. **Built to (a), for confirmation:** I7a questions 1–3; SE9l S2 (`paths` stays the action name); GG2h2 questions 1–2; GG2f3
   questions 1–3, with its POST on `/cases/views`; GG3h questions 1–2, with plain text date boxes; GG3i P1 (a) and question 1.

## What the unit waits for

- **GRAPH2a (I7a, SE9l):** nothing. It can merge now.
- **GRAPH2b (GG2h2, GG2f3, GG3h, GG3i):**
  - GRAPH1 (`catchup/graph`) merged first.
  - WS4b on main. `test_no_sigma_page_merges_in_the_window.py::test_the_real_trees_hold_the_window` is red by design until then.
  - The owner's answer to Q-GRAPH1-4. Until then the five glass-shared guards stay red, as on GRAPH1.
  - The owner's word on item 1 above.
