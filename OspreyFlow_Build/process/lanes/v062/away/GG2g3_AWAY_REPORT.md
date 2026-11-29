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
