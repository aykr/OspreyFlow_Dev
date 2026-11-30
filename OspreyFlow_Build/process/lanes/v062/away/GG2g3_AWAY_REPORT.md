# GG2g3 away report: finding and folding groups on the live graph (29 November 2026, D246 away build)

Branch `away/GG2g3` in `~/away-spine2`, cut from `away/GG2g2`. Nothing pushed or merged; `main` untouched. Every test ran through
`REPO=~/away-spine2 bash ~/osprey-d246/d246_ns.sh` from `OspreyFlow_Core`, at nice 19. Synthetic data only. Worked from `slices/GG2g.md`
(shared sections and part "GG2g3"), `slices/GG2g3.md`, `RULINGS.md`, `CLAUDE.md`. Question 5 (a) built.

**No owner's question stops it.** It merges after WS4b and carries GG2f2's open question until that merges.

## Questions (none is the owner's kind)

1. **The worker.** Question 5 (a) moves `communities.ts` "and its worker". The workspace's worker (`communityWorker.ts`) is a Comlink
   endpoint and Comlink is the workspace's own dependency; moving it would bring Comlink into `glass-shared` for nothing the page needs. So
   `communities.ts` (the whole of the groups' logic) moved unchanged, the workspace's Comlink worker stays and imports it from
   `glass-shared`, and the page has its own plain worker (`apps/pages/modules/communities-worker.ts`, 20 lines of message handling around
   the shared `findCommunities`). One copy of the logic, as I11 asks; two thin transports.
2. **Group boxes.** The workspace draws a box round each group on an overlay. The page lists the groups instead ("Group of 3 nodes:
   Person 3", each with *Fold*/*Open*): a box on the canvas is a second drawing layer the page module does not have. A drawn box is a
   later step; every action the boxes offer is reachable from the list.
3. **Clustered bubbles by community** (GG2g2's question 1) is built and proved here (LG5, GW87).
4. **The licence check.** `make licence-check`'s Node half (`OspreyFlow_Build/tools/licence_check.mjs`), run here: "446 packages, all
   allowed" (`GG2g3_records/licence-check-node.txt`). Its Python half and the full `make` target were not run (the Makefile's tool set is
   the Mac's); `graphology-communities-louvain` is MIT and was already in the tree, only its owner moved.

## What was built

- **The move (I11):** `apps/workspace/src/canvas/communities.ts` and its test moved by `git mv` to `packages/glass-shared/src/canvas/`,
  unchanged but for a header line; exported from the package's index; the workspace's six importers re-pointed to
  `@ospreyflow/glass-shared`. `graphology-communities-louvain` moved from `apps/workspace/package.json` to
  `packages/glass-shared/package.json`; `package-lock.json`'s change is those two lines (`npm install`, nothing new fetched). Red first:
  the moved test failing to find its module (`red-1-communities.txt`), then 29 of 29 in `glass-shared` and the workspace's community
  tests 17 of 17 (`green-1-communities.txt`).
- **Communities** (`aria-pressed`): the reader's own store graph (items and links) posted to the worker; the answer kept only while it is
  the latest (`liveGroups.ts`'s `latestAnswers`); the groups listed with *Fold*/*Open*; `data-groups` says how many.
- **`g`** folds and opens the focused item's group; **Collapse all** and **Expand all**. Folding is the shared `collapseView` on the
  drawing alone: the most connected member is relabelled with its group's name, the others hidden (`data-folded`, `data-hidden-items`).
- **Clustered bubbles** with **Bubbles by** (Entity type, Community), and the bubbles listed ("Person (3)", "Community 1 (3)").
- The worker's address comes from the page's own asset list (`data-groups-worker`), so it is the built file on the page's origin under
  `worker-src 'self'`; it counts the questions it answers (`self.answered`), which the browser test reads to prove the work was done there.
- Five ids (`GROUP_LIVE_ACTIONS`) proved by keys alone (LG1 to LG5); GW82 to GW89 and a paragraph; the scenario test.

## Commits and runs

| Commit | What |
| --- | --- |
| `161b605e0` | The move, red first then green. |
| the tests commit | GW82 to GW89, LG1 to LG5, written first. Red: `red-2-groups.txt` (the spec could not load: nothing offered). |
| `febe171f1` | The build: 57 of 57 at once (the groups spec and the keyboard spec). |
| the rows and plants commits | Rows; `plants.txt`. |

**Planted faults: two not caught on the first pass, both the test's fault**, fixed and re-planted red:
- **GW82** (Louvain on the main thread): the case only checked a worker existed, and the plant left the worker started. The worker now
  counts what it answered and the case reads that count from inside the worker (Playwright's `worker.evaluate`): red.
- **GW83** (another group folded): both groups have three items, so the counts could not tell which folded. The case now checks the
  focused item's own group says *Open* and the other *Fold*: red.
Red at once: GW84 Collapse all folding one · GW85 a `blob:` worker (refused by the policy) · GW86 the worker fed more than this reader's
graph · GW87 Bubbles by ignored · GW89 LG3's proof removed.

## Review against the brief

| Point | Finding | Done |
| --- | --- | --- |
| Acceptance with no test | Case 1's "main thread not held" is proved by the work being done in the worker (GW82), not by a frame clock: at test sizes Louvain is too quick to hold a frame either way. Case 6 (I11): the workspace's whole suite and its budget file in the fuller run. | noted |
| A stand-in | The worker is the production build's own file, run by the browser. | — |
| Access control | No read; GW86 is rule 3's case (each reader's groups over their own stream). | — |
| Citations | Re-read: the registry's ids :176 to :179 and :152 (the brief: :187 to :190); `headers.ts`'s `worker-src` unchanged; `apps/workspace/package.json`'s louvain line was :34 (the brief: :32). | noted |
| Folder-walking test, fixed port | None. | — |
| spec/08 | Inside Scenario GW, after GW81. | — |

## Checks

`GG2g3_records/checks.txt`, the fuller run through `d246_ns.sh`:

| Command | Result |
| --- | --- |
| `TMPDIR=/tmp/plain npm test --workspace apps/pages` | 1,313 of 1,314: GG2e1's GW1 held the live region's exact opening tag, which now carries the worker's address (mine; fixed: the case allows `data-groups-worker`, and still requires `hidden`); `live-graph.test.ts` 14 of 14 after |
| `npm test --workspace packages/glass-shared` | 525 of 525 (496 + the 29 moved) |
| `npm test --workspace apps/workspace` | 3,962 of 3,962 (3,991 less the 29 moved) and the budget file 3 of 3: **I11, the workspace's behaviour unchanged** |
| lint, typecheck, `no_react_check.mjs`, `version_isolation_check.mjs`, `ruff check .` | clean / PASS |
| the licence check's Node half (`OspreyFlow_Build/tools/licence_check.mjs`) | 446 packages, all allowed (run alone; the "exit 1" step in `checks.txt` is my runner naming a wrong path, not a check) |
| Playwright: groups, arrange, select, expand, batch, live graph, keyboard, scripts-off | 106 of 106, Chromium |
| `test:csp -- live-graph.spec.ts` | 1 of 1 |
| the pytest list | 982 passed |

## What the Mac's verifier should look at first

1. Question 1 (the worker's two thin transports) against I11's "one copy".
2. `package-lock.json` after a clean `npm ci` on the Mac.
3. The groups on a 50,000-item case: the worker is off the main thread, but folding relabels and hides on the drawing in one pass.

## Catch-up, 29 November 2026

GRAPH1 review (away review session, branch `catchup/graph`), with GG2b to GG2g4 as one unit; the unit report is `GRAPH1_UNIT_REPORT.md`.

**Level with:** origin/main `7a256e323`.

**Tests run** (the unit's whole run, through `d246_ns.sh` at nice 19):
- Run 2, on this review's fixes (`GRAPH1_records/full.sh`, record `GRAPH1_records/run2-summary.txt`): page service vitest 1,366 of 1,369
  (the 3 were 5-second timeouts under load; those files alone: 51 of 51); glass-shared 525 of 525; workspace 3,962 of 3,962, and its
  budget file 2 of 3 (`MatrixView.budget.test.tsx`, a load red: below); lint, typecheck, `no_react_check`, `version_isolation_check`:
  pass; the GOV.UK Playwright config 210 of 210; `test:keyboard` 21 and 132, all passed; the CSP live-graph spec 1 of 1 (Chromium);
  the whole of `OspreyFlow_Build/tests/glass_trees` with the words, client-name and pages-setting tests: 2,460 passed, 24 skipped,
  **6 failed**: the five glass-shared guards of Q-GRAPH1-4 and `test_the_real_trees_hold_the_window` (red until WS4b); ruff: pass;
  `make licence-check`: 94 packages, all allowed.
- Run 1, on the merge alone (`run1-summary.txt`): the same, but 28 glass-trees failures: 22 fixed by `848030827` (its message says 23; it is 17, 3 and 2), and the 6 of run 2 left.
- After main's next merge (`7a256e323`): `test_explore_routes.py`, `test_model_admin_lock_cannot_hang.py`, `test_investigation_levels.py`, `test_functions_yaml.py` and
  `test_govuk_live_graph_scenario.py` 341 passed; ruff: pass; the workspace's budget files 3 of 3 (`MatrixView.budget.test.tsx`
  green at a load of about 6); the workspace's keyboard suite (`OSPREY_PORTS_SLOT=1`, inside the namespace) 1,507 passed, 5 skipped,
  10 failed, all in `case-brief.spec.ts`, `refresh-sign-in.spec.ts` and `ingest-studio.spec.ts`, which no GRAPH1 file reaches, at a
  load of 18 to 21; those three specs alone afterwards: 74 of 74.
- By hand: `GRAPH1_records/checks-by-hand.md` (each fix red then green; the anti-forgery plant; the parity line applied and taken out).

**Five guards on main are red because of this part, and they are the owner's (Q-GRAPH1-4).** Run whole, main's glass-trees suite holds
glass-shared's manifest to `graphology` and `zustand` and says "a `package.json` change is the owner's"
(`test_glass_shared_admin_clients.py`, `test_glass_shared_case_clients.py`, `test_glass_shared_canvas_logic.py`
`test_no_new_dependency_and_no_new_entry_was_added_to_the_package`, `test_glass_shared_leaves.py`
`test_the_manifest_lists_graphology_and_zustand_and_nothing_from_react`), and holds `canvas/communities.ts` in the workspace by the
owner's ruling of 22 November (file 013, item 3: "the community files stay"; `test_the_files_that_stay_stay`). GG2g3 added
`graphology-communities-louvain` to glass-shared's manifest and moved `communities.ts`, on GG2g question 5 (a), which was ruled by the
standing word for non-owner questions (D274). The parts' own check lists did not include these files, so they were never run. Not
changed here: whether 5 (a) under the standing word may override file 013 item 3 and a manifest change "the owner's" is his to say.

**Findings, by kind.**

1. *Behaviour.*
   - **Fixed on `catchup/graph` (`67101468e`), red first:** a folded group did not follow the stream. `draw()` never applied the folds
     again, so when the stream took away a folded group's stand-in, the other members stayed hidden with nothing standing in for them (they
     vanished), and the group's label kept counting the item that had gone. Each frame now drops gone members from the found groups and
     applies the folds again. A GW83 case (fold Hale, Rowan's group; the stream removes its stand-in, North quay) was red (hidden items 2,
     expected 1), then green with the groups, suppression, arrange, select and keyboard specs.
   - **Open:** `apps/workspace/compute-tier1/harness.mjs` imports `graphology-communities-louvain`, which `apps/workspace/package.json`
     no longer declares (it resolves through the hoisted copy). Declare it as a dev dependency there, or point the harness at the package.
   - **Open (minor):** folded (hidden) items can still take arrow focus.
2. *Security and access.* None found. The worker is same-origin under `worker-src 'self'` (no `blob:`, no eval; GW82 reads the worker's
   address), Louvain runs over this reader's own stream-fed graph, and nothing is sent. Louvain is MIT; `make licence-check` passes on the
   unit (94 packages, all allowed).
3. *Test gaps (backlog).*
   - `communities.ts` moved unchanged (checked against main's file); the worker did **not** move (two transports), groups are a list,
     not boxes, and "main thread not held" is proved by a worker counter, not a frame clock: departures from Q5 (a), Q-GRAPH1-11.
   - LG4's `not.toHaveAttribute("data-folded","0")` is weak; the GW86 plant uses hand-typed ids, not the other reader's frame.
   - The perf spec was not run, though `collapseView` and `groupLabel` now bring Louvain into `live-graph.page.js`. The pages image (which
     runs `npm ci --workspace apps/pages`) was not built here; it reaches Louvain through glass-shared as it already reaches `zustand`.
4. *Owner's questions.* **Q-GRAPH1-4** (the manifest and the community files) and **Q-GRAPH1-11** (the departures from Q5 (a)).

**Event ends, cross-filter, histogram, first-seen:** **groups by links' ends:** Louvain runs over `g.mapEdges`' source and target of
this reader's own store graph (working-set links, not event records). No cross-filter, histogram or first-seen read. Not held on the
analytics leak.

**Once WS4b is on main:** GG2g3 re-points the workspace's importers of `./communities` (`GlassCanvas.tsx`, `CommunityBoxOverlay.tsx`,
`communityAssigner.ts`, `communityWorker.ts`, `linkCollapse.ts`) and takes Louvain out of `apps/workspace/package.json`; WS4b edits
`GlassCanvas.tsx`, `package.json` and the lockfile. `git merge-tree` with `away/WS4b-look` and `away/WS4b-speed` merges them without a
textual conflict, and WS4b adds no new importer of `./communities` (its new `communityLinkLayer.ts` does not import it); the lockfile
must still be checked with a clean `npm ci` on the result.
