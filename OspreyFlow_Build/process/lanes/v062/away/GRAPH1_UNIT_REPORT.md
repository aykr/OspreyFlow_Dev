# GRAPH1 unit report: the graph spine (GG2b to GG2g4), for the conductor (29 November 2026)

Away review session on the server's build account, working alone, on the owner's word of 29 November 2026. Branch `catchup/graph`, cut
from origin/main and **level with origin/main `7a256e323`**; nothing pushed, `main` untouched. This review is the one the line counts: the
unit merges on the owner's accept line with no second review. Every test ran through `~/osprey-d246/d246_ns.sh` at nice 19 from this
worktree's `OspreyFlow_Core`, with `REPO` set to the worktree. Synthetic data only.

**In one line:** the ten parts are built and, with this review's fixes, every test of the unit is green **except** six that are the
owner's or WS4b's to turn (five glass-shared guards, Q-GRAPH1-4; the Sigma window, WS4b); timing reds under this server's load passed
when it was quieter. Twelve questions are the owner's; four of them hold a part (Q-GRAPH1-1: GG2f2's add half; Q-GRAPH1-2 and -12:
GG2g4; Q-GRAPH1-4: GG2g3 and so GG2g4), and the parity line (Q-GRAPH1-3) is the owner's to apply before GG2e1 merges. One access
defect was found and fixed in the Conduit (`ccd567d56`); one access question stays open and holds GG2g4 (Q-GRAPH1-12).

## 1. The parts, in order

All ten are on `away/GG2g4` (each `away/<ID>` is its ancestor: `git merge-base --is-ancestor`), so one merge brought them in. GG2a and
GG2c, also ancestors, were already on main. `away/GG2f1` (an old stop report) is not part of this and is not an ancestor.

| # | Part | Tip | What it is |
| --- | --- | --- | --- |
| 1 | GG2b | `9dc4cd1c8` | A case's saved view at `/cases/views`, drawn read-only by GG2a's Sigma 4 module, its graph as paged tables (scripts off) |
| 2 | GG2d | `cfdaa46a5` | The Matrix on the saved view: two server tables, an ARIA grid with scripts; `matrixRows`, `defaultLabel` to glass-shared |
| 3 | GG2e1 | `d52eb9ea1` | The live working set at `/cases/graph`: the delta stream through CO3's proxy, the cap frame in words, scripts-off sentence |
| 4 | GG2e2 | `210a10f8d` | The live page's read-only actions with keyboard cases; the live Matrix, sorted by strength and rarity |
| 5 | GG2f1a | `a8c54b244` | Expansion: preview and the 500 gate, links among, the cap's refusal in spec/02's words (`capSentence` to glass-shared) |
| 6 | GG2f2 | `32155561d` | The batch expansion's page (`/cases/graph/batch`) and adding many from a pasted list (`/cases/graph/add`) |
| 7 | GG2g1 | `da784ab9b` | The selection, its menu, links hidden and shown, the selection saved as a view |
| 8 | GG2g2 | `df9e8afc9` | Dragging, the layouts, previous positions, Remove from view and Clear the graph |
| 9 | GG2g3 | `8819dde8e` | Finding and folding groups (Communities in a same-origin worker; `communities.ts` to glass-shared) |
| 10 | GG2g4 | `d923e5158` | The suppression mark, and drawn items read-only, *Edit on board* for the author alone |

**Where to split it.** Ten parts is at the limit, and the chain is linear (each part is cut from the one before), so a split can only be
at a prefix. If the owner wants two trains: **GRAPH1a = GG2b, GG2d** (the saved view and its Matrix: no stream, no write, and no owner's
question of its own beyond Q-GRAPH1-6 and -7) and **GRAPH1b = GG2e1 to GG2g4** (the live page). GG2f1a and GG2f2 must stay in one train
(GG2f1 question 11 (a)). A split after GG2g3 (holding GG2g4 for Q-GRAPH1-2 and -12) is also clean.

## 2. How the branch was made

- `git fetch origin`; the branch was level with origin/main `28979a5de`. `git merge --no-ff away/GG2g4` (`15a54c31c`). Two conflicts,
  resolved the smallest way and recorded in the merge commit:
  - `apps/pages/server/types/glassShared.d.ts` (an append-only declarations file): main's GA1a declarations (`EmailCandidate`,
    `candidateLabel`, `candidateSource`) and the spine's (Matrix rows, `capSentence`, `countSentence`) both appended after
    `datasetChoiceLabel`; both kept whole, main's first, each in its own comment block.
  - `OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py`, `KNOWN_WITHOUT_SCENARIO`: a removal list, not an append list. The base
    held `"working-set"` and `"ask-chat"`; main removed `"ask-chat"` (GA1a's scenario), the spine removed `"working-set"` (scenario GW)
    and `"matrix-ownership"` (GG2b). Both removals kept.
- origin/main then moved (CO3m and process records, `7a256e323`); merged in after the full run, no conflict: `0b498d7dd`.

## 3. The acceptance commands (the union of the parts' rows in `slices.tsv`), and what was run

The parts' acceptance commands, from `OspreyFlow_Core`:
```
npm exec --workspace apps/pages -- vitest run test/govuk/saved-view.test.ts test/govuk/view-matrix.test.ts test/govuk/live-graph.test.ts \
  test/govuk/live-graph-actions.test.ts test/govuk/graph-seed.test.ts test/govuk/batch-expansion.test.ts test/govuk/add-by-list.test.ts
npm exec --workspace packages/glass-shared -- vitest run src/canvas/communities.test.ts
npm run test:govuk --workspace apps/pages -- saved-view.spec.ts live-graph.spec.ts keyboard/live-graph.spec.ts
npm exec --workspace apps/pages -- playwright test --config test/govuk/playwright.config.ts test/govuk/live-graph-expand.spec.ts \
  test/govuk/live-graph-select.spec.ts test/govuk/live-graph-arrange.spec.ts test/govuk/live-graph-groups.spec.ts \
  test/govuk/live-graph-suppression.spec.ts
ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q \
  ../OspreyFlow_Build/tests/glass_trees/test_govuk_saved_view_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_live_graph_scenario.py
```
(GG2f1's row names `test/govuk/graph-seed.test.ts`, which is the second half's, not GG2f1a's: it is not in this tree.) The parts' check
commands add: `npm test` for `apps/pages`, `packages/glass-shared` and `apps/workspace`; `npm run lint`; `npm run typecheck`;
`node scripts/no_react_check.mjs`; `node scripts/version_isolation_check.mjs`; the glass-trees files each row names; `ruff check .`;
`make -C ../OspreyFlow_Build licence-check`.

**What this review ran, level with main: a superset** (`GRAPH1_records/full.sh`): every part's test files, the whole of
`OspreyFlow_Build/tests/glass_trees` (not only the files the rows name), the page service's whole vitest, its whole GOV.UK Playwright
config, `test:keyboard`, the CSP live-graph spec, glass-shared's and the workspace's vitest, lint, typecheck, the two scripts, the words
and client-name tests, ruff and the licence check.

**Results.**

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

## 4. Fixed on this branch by this review (each red first, for the reason it names)

| Commit | Part | Kind | What |
| --- | --- | --- | --- |
| `3d8489fbd` | GG2f2 | 1 | Every add-by-list refusal page was headed "Add many to the graph:" with nothing after the colon |
| `b2d899def` | GG2g4 | 1 | *Mark for suppression* was offered before the item's marks were read (or when the read failed), so a second mark could replace an earlier reason and author (§9.5's "never the mark again") |
| `67101468e` | GG2g3 | 1 | A folded group whose stand-in the stream took away left its other members hidden with no stand-in (they vanished), and kept counting the gone item |
| `1d66b96a1` | GG2e2 | 1 | The live Matrix's sort said a failed anti-forgery check as "You cannot sort links … in this case", and an ended session as "The request was refused (401)." |
| `57d10d35e` | GG2g2 | 1 (spec) | `spec/08` said "nothing about a place is ever sent", false beside GG2g1's save, which sends its layout |
| `ccd567d56` | GG2g4 (Conduit) | **2** | `POST …/suppression-mark` wrote the mark and its audit entry under the body's `investigation_id`, not the case the route gated |
| `848030827` | GG2b, GG2f1a, GG2f2 | 1 | Level with main's later guards: the functions file's 53 rows (two scenario tests held 50), BD8's cited cap sentence (moved by GG2f1a), two old paths |
| `83c46968f` | GG2g4 | 4 (diff) | The C15 diff re-cut against today's `spec/06`, with the right function name (Q-GRAPH1-2) |
| `89f1171c9` | GG2g4 | — | A reviewer's reading checked and found not a fault (a drawn item arriving later is drawn as drawn); the case kept as its proof |

## 5. Every open finding

**Kind 2 (security or access): one open, and it holds GG2g4.**
- **The suppression mark is the node's, not the case's** (Q-GRAPH1-12). `suppression_marks.node_id` is the primary key and
  `marked_among` has no case filter, so a mark made in case A (its reason and its author) is read back to a reader of case B who may see
  the node, and *Remove* in case B deletes case A's mark. The route predates GG2g4, but GG2g4's page is the first GOV.UK surface that reads
  and removes marks. The fix depends on a decision (a mark per record or per case), so it is not this review's to make.

**Kind 1 (behaviour), open** (the fix is in the part's report, each with its red-first test):
- GG2d: Matrix rows can take another item's name when the module's read differs from the server's (`modules/matrix.ts` `relabel`);
  scripts off, `#matrix-keys` describes keys that do nothing; a keyboard sort drops the focus; GV2 and spec/02 :2338 prose out of step.
- GG2b: "An User with no name" (a vowel letter, not a vowel sound).
- GG2e2: the links grid's selection is by row position and drops on each redraw.
- GG2f1a: a 403 for a missing right is said as "You need the Editor level…", and a refused preview offers *Add all of them* (left open
  because the right's sentence is new words); stale owners in `liveActions.ts`.
- GG2f2: the add-by-list cap refusal gives two choices, not three (brief case 15); the job page polls for ever on a 5xx.
- GG2g2: *Show previous positions* names no place; the Clear dialog keeps no focus.
- GG2g3: `apps/workspace/compute-tier1/harness.mjs` imports Louvain, which the workspace no longer declares; hidden folded items take
  arrow focus.

**Kind 3 (test gaps), for the backlog:** listed per part in each away report's "Catch-up, 29 November 2026". The ones that recur
across the unit: plants not at the brief's call site or red for a shared or wrong reason (GG2d GV28/GV26/GV21/GV25/GV5, GG2e1 GW4,
GG2f1a's 16-of-16, GG2g2's SyntaxError red); fixtures more permissive than the real Conduit (GG2g1's views fixture, GG2g4's mark fixture
and board id, GG2f2's one-case job fixture), rule 15; keyboard registries not walked by the pages specs (`CANVAS_CAP_ACTIONS`,
`BATCH_EXPANSION_ACTIONS`; the rarity sort; *Remove suppression mark* with no registry id), rule 13; Chromium only throughout; no perf
figure for any page (no lease). GG2f2's anti-forgery cases, which its report said were proven by plants that were not on record, were shown red by this review (`GRAPH1_records/checks-by-hand.md`).

## 6. Questions for the owner (recommendation first in each)

**Q-GRAPH1-1. GG2f2, the add-by-list form's size limit** (it holds GG2f2's add-by-list half; the batch half does not depend on it). The
page service reads every page form at 16 kB before the session and anti-forgery checks, so with scripts off a list of more than about
3,000 identifiers gets the generic 413 (nothing sent or kept; proved by GW57), not the brief's words with the figure. The pasted list is
kept between the two steps in the person's session, which is Valkey and saved to disk; the Conduit reads it as one string of at most
1,000,000 characters (`add_by_identifiers.py` `MAX_TEXT_CHARS`).
- (c) **Recommended:** raise the limit for `POST /cases/graph/add` alone to about 1 MB (the Conduit's own 1,000,000 characters plus
  encoding), only for a request that carries a signed-in session; add a page check that refuses a paste over 1,000,000 characters in
  words with its figure. A new diff, not yet written.
- (a) The builder's diff (`GG2f2_ADD_LIST_FORM_LIMIT.diff`, still applies): the path reads up to `OSPREY_PAGES_BODY_MAX_BYTES`
  (32 MB by default), before sign-in is checked. By reading: between 1 MB and 32 MB the Conduit's 422 becomes the 404 page, and up to
  32 MB per session sits in Valkey.
- (b) Keep 16 kB and say on the form "At most about 3,000 at once".
- *Cannot be proved until applied:* brief case 14's page refusal in words for any list over 16 kB, scripts off.

**Q-GRAPH1-2. GG2g4, the ADR-143 C15 amendment** (it holds GG2g4). Approve `GG2G4_ADR143_C15_after_main.diff` (the re-cut;
the builder's own `GG2G4_ADR143_C15.diff` no longer applies and names a function that does not exist):
- (a) **Recommended:** approve it as written, as Amendment 9 (8 is taken) with its reservation row: read-only for every reader, *Edit on
  board* only where `board_id` is not empty (the author, by `_board_as_known`), "Drawn on a board" for anyone else.
- (b) Approve, but strike "no expansion from the item's menu" (beyond Q8 (a)'s words) and/or require "dashed" back before 0.7.0 (WS4b's
  dotted edge programs make it nearer).
- (c) Reject: *Edit on board* for every reader needs the withheld board id, a Conduit change.
- *Cannot be proved until applied:* nothing mechanical; no test reads the ADR. The approval is the gate.

**Q-GRAPH1-3. GG2e1, the parity line** (`slices/drafts_2026-11-28/GG2e1_PARITY_LINE.diff`, the owner's file, re-applied by him).
- (a) **Recommended:** apply it as written. It waits on nothing else now: CO3j was replaced by CO3k, which is on main. Applied in the tree by this review and taken out again: with the line applied, `test_govuk_live_graph_scenario.py`, `test_functions_yaml.py`, `test_functions_yaml_accepts_live_working_set.py`, `test_tree_parity.py` and `test_pages_foundation.py` passed (125), and `live-graph.test.ts` (GW13 among them) 14 of 14; it was then taken out. Nothing turns from red to green with it.
- (b) Apply it with its reason narrowed: "every task of reading the graph can still be done there" is not so for a case with no saved
  views (GW8) or for items no saved view holds; e.g. "… links to each of the case's saved views, each drawn as tables."
- *Cannot be proved until applied:* GW13's check and `exception_problems` loop over a line that is not there (vacuous); nothing fails
  without it.

**Q-GRAPH1-4. GG2g3, glass-shared's manifest and the community files** (five red guards; it holds GG2g3 and every part after it in the
chain). GG2g question 5 (a), ruled by the standing word for non-owner questions (D274), moved `communities.ts` and
`graphology-communities-louvain` into glass-shared. Main's guards hold the manifest to `graphology` and `zustand` ("a `package.json`
change is the owner's") and `communities.ts` in the workspace (file 013, item 3, 22 November).
- (a) **Recommended:** confirm 5 (a) as his: the four manifest guards then list Louvain at the range glass-shared declares, and
  `STAYS` drops `canvas/communities.ts` (the worker and the assigner stay). A test-only change, after his word.
- (b) Keep file 013: `communities.ts` back in the workspace, and the page has its own copy (two copies, against I11), or no groups on the
  GOV.UK page in 0.7.0 (GG2g3 held).

**Q-GRAPH1-5. GG2g2's two departures, labelled "not the owner's kind".** *Clear the graph* leaves drawn items, against Q4 (a)'s "sends
every node on the reader's canvas once"; *Show previous positions* is a list naming no place.
- (a) **Recommended:** accept both for 0.7.0, the first as C15's read-only rule (Q-GRAPH1-2 says so), the second as a backlog row.
- (b) Clear sends every node, drawn ones too (Q4 (a) as written).

**Q-GRAPH1-6. Resolution on the saved view (GG2b, GG2d).** `Node.resolution` is left out, so a resolved cluster shows as separate items
with their same-as links, where the workspace draws a cluster's members together (rule 6 collapses at query time).
- (a) **Recommended:** accept for 0.7.0 with a backlog row (the page shows what the view holds; nothing is merged).
- (b) Hold GG2b and GG2d until the page collapses clusters.

**Q-GRAPH1-7. GG2d's default order.** The brief and GV2 say "the route's rows in the route's order"; GG2d made the default name, A to Z.
- (a) **Recommended:** accept name order (as the workspace's Matrix) and amend GV2 in `spec/08`.
- (b) Back to the route's order.

**Q-GRAPH1-8. GG2e1's one retry.** The page retries once in its whole life; after an idle close (an hour) it reconnects, and the next idle
close is final.
- (a) **Recommended:** reset the retry after a successful reconnect (still never a loop).
- (b) As built: one retry per page.

**Q-GRAPH1-9. GG2f1a's words for a missing right.** A 403 `right_required` is said as "You need the Editor level…".
- (a) **Recommended:** a sentence of its own, e.g. "You do not have the right to investigate in this case, so nothing was added.",
  and a refused preview not offering *Add all*.
- (b) As built.

**Q-GRAPH1-10. GG2f2, where `/cases/graph/add` is linked from.** Nothing links to it today.
- (a) **Recommended:** from the live graph page's scripts-off sentence and its toolbar ("Add many from a list").
- (b) Leave it reachable by address only in 0.7.0.

**Q-GRAPH1-11. GG2g3's departures from Q5 (a).** The worker did not move to glass-shared (two transports); groups are a list, not
boxes; "the main thread not held" is proved by a worker counter, not a frame clock.
- (a) **Recommended:** accept for 0.7.0; boxes as a backlog row.
- (b) Hold GG2g3 for boxes and the moved worker.

**Q-GRAPH1-12. A suppression mark: the record's or the case's?** (kind 2 above; it holds GG2g4).
- (a) **Recommended:** the case's. Key marks by `(node_id, investigation_id)`, filter `marked_among` and `unmark` by the gated case (a
  Conduit change with its own access tests, and a decision record line under R7 / ADR-046).
- (b) The record's (one mark for every case), but a reader of another case is told only that the record is marked, never its reason or
  its author, and cannot remove it.
- (c) As built.

## 7. Analytics: parts that draw, count or group by an end, or read cross-filter, histogram or first-seen

**None reads `POST /v1/analytics/cross-filter`, the histogram or first-seen, and none reads an event record**, so none is held on the
analytics end leak (SE9m, `EventRecord` carrying no handling for its ends, fixed in 0.7.1). Four count or group by a **link's** ends over
the reader's own filtered working set or view (graph links, not events): GG2b and GG2d ("Links in view", From and To), GG2e2 (rarity
asked by each pair of ends), GG2g3 (Louvain over the store graph's link ends). Recorded so the conductor can check this against the
0.7.1 rule if it means links as well as events.

## 8. Files shared with other streams

`spec/08_ACCEPTANCE_SCENARIOS.md` (scenarios GV and GW; BD8's citation), `spec/02_GLASS_FRONTEND.md`, `apps/pages/FUNCTIONS.yaml`
(53 rows), `apps/pages/server/pageList.ts`, `apps/pages/tree-govuk/routes.yaml`, `apps/pages/server/types/glassShared.d.ts`,
`apps/pages/server/app.ts` (only if Q-GRAPH1-1 is applied), `packages/glass-shared/src/index.ts`, `packages/glass-shared/package.json`,
`packages/glass-shared/src/keyboard/actionRegistry.ts`, `packages/glass-shared/src/strength/api.ts`, `apps/workspace/package.json` and
`package-lock.json` (WS4b), the workspace's `canvas/` importers of `./communities` (`GlassCanvas.tsx`, `CommunityBoxOverlay.tsx`,
`communityAssigner.ts`, `communityWorker.ts`, `linkCollapse.ts`; WS4b), `matrix/MatrixView.tsx` and `canvas/labelChoices.ts` (WS4b),
`workingset/ViewOverCapDialog.tsx`, `services/api/app.py` (this review's one-line fix), and in `OspreyFlow_Build/tests/glass_trees`:
`test_functions_yaml.py`, `test_no_sigma_page_merges_in_the_window.py`, `test_govuk_alert_queue_scenario.py`,
`test_govuk_pack_trends_scenario.py`, `test_govuk_boards_scenario.py`; `tests/services/api/test_explore_routes.py`.

## 9. What the unit waits for before it can merge

1. **WS4b on main** (ADR-152 decision 9). `test_no_sigma_page_merges_in_the_window.py::test_the_real_trees_hold_the_window` is red on
   this tree by design (five Sigma mounts while `VERSION_WINDOW.yaml` lists Sigma) and goes green when WS4b empties the window. **What
   changes once WS4b is on main:** no part's code. A `git merge-tree` of this branch with `away/WS4b-look` and with `away/WS4b-speed` has
   one conflict, `test_same_drawing_versions.py`, which is WS4b's own with main (it conflicts with origin/main alone the same way), and
   auto-merges `apps/workspace/package.json`, `GlassCanvas.tsx`, `canvasMarks.ts` and `package-lock.json`; WS4b adds no new importer of
   `./communities`. After WS4b: re-check the lockfile with a clean `npm ci`, re-run the workspace's keyboard suite and the unit's run,
   GW74's pointer drag, and the window test (green). The page keeps Sigma 4's own link labels and picking, so it will not look like
   WS4b's accepted workspace look, and WS4b's dotted edge programs bear on Q-GRAPH1-2's "dashed".
2. **The owner's answers** to Q-GRAPH1-1 (GG2f2's add half), Q-GRAPH1-2 and Q-GRAPH1-12 (GG2g4), Q-GRAPH1-4 (GG2g3 onwards: five red
   guards), and his own re-application of the parity line (Q-GRAPH1-3; GG2e1). The rest (Q-GRAPH1-5 to -11) do not hold a merge.
3. **The load red, cleared here:** `MatrixView.budget.test.tsx` (2,500 ms) took 4,964 ms (run 1) and 7,105 ms (run 2) at a load of 7 to 16 on this server, and
   passed (the workspace's budget files, 3 of 3) in run 3 on the merged tree at a load of about 6; as the conductor ruled for WS4b and CO3c
   (29 November about 17:15, `RULINGS.md`), it is load, not the part. None of these figures is a measurement (no lease, rule 14). The one
   GRAPH1 change in that test's path is GG2d's import of `matrixRows` from glass-shared in `MatrixView.tsx`.
4. Kept from the parts' reports, for the Mac: the perf specs under a lease (no part has a figure), WebKit for the policy specs.
