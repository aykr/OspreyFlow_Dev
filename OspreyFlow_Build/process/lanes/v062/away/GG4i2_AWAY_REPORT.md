# GG4i2 away report: metrics on the case's live graph page (29 November 2026, away build session)

Branch `away/GG4i2`, made from `away/GG4i1` at `f7ee6ab80` (the log base). I made no merge. Nothing was pushed, and `main` is
untouched. Every test ran through `REPO=/home/ospreyflow_build/away-ask ~/osprey-d246/d246_ns.sh` from `OspreyFlow_Core`, at nice 19.
All data is synthetic: a depot's principal subject, a second subject, a relay group of six, their crew and the delivery notes that
mention them.

These files were not edited: `OspreyFlow_Core/Makefile`, `.github/workflows/ci.yml`, `spec/06_DECISIONS.md`, `spec/ADR_RESERVATIONS.md`,
`osprey.yaml`, `data/` and **`apps/pages/PARITY_EXCEPTIONS.yaml`**, which is the owner's file (see "Scripts off"). No Conduit file
changed. `FUNCTIONS.yaml` is unchanged: GG4i1's scenario test holds the `query-builder` row's scenarios exactly as they are.

**Its merge waits for WS4b** (decision 9; the owner's word of 29 November 2026). This part is a panel of GG2e's live graph page, and it
focuses the Sigma canvas. Scenario MT says so, and its scenario test fails if it stops saying so.

## What was built

A **Ranking** section on `/cases/graph?case=<id>`, on the GOV.UK tree only.

**How the page draws it.**
- The server draws it folded, inside the canvas region that only the graph module shows (`tree-govuk/live-graph.njk`; the words are in
  `server/views/liveGraphWords.ts`).
- The module fills it: `modules/graph/liveMetricsUi.ts` does the DOM work. `modules/graph/liveMetrics.ts` holds the calls, the
  reading of each answer, the legend's lines and the keyboard ids.
- The pure part is `packages/glass-shared/src/metrics/ranking.ts`, with its own tests.

**What it does.**
- **Opening and ranking.** The *Ranking* button (`aria-expanded`) opens the section and ranks at once by the first measure offered,
  with one call. *Rank by* offers the React panel's seven measures plus connection strength, shared-attribute rarity and Mentions,
  each with a description. *Compare with* adds a second measure in its own column; the rows keep the first measure's order. *Rank*
  asks again. Folding keeps the ranking.
- **The table.** One table with the columns Rank, Item, Type, Member of, the measure and the compared measure.
  - Every item in view is ranked, in pages of 20, with *Show the next 20* and *Show the previous 20*. The caption reads "Ranked 1 to
    20 of 1,204 in view".
  - Each item is named as the store holds it. A value for an id the store does not hold is dropped, never shown with its id.
  - Items with no figure are said as a count: "11 items in view have no figure for this measure."
- **Selecting a row.** The item's name is a button. It focuses the item on the canvas (the selected-item panel and the live region
  name it) and centres it with Sigma's `getNodeDisplayData`, as the workspace's `focusOnNode` does.
- **The calls.** Each goes through the `/v1` forwarder with `X-CSRF-Token` and no credential:
  - `POST …/compute/{metric}`, with an empty body, so the Clique Metric's bounds are the route's 4 and 30, said in its description;
  - `POST …/connection-strength` `{edge_ids: null}`; each item takes its strongest link (the shared `strengthValues`);
  - `POST …/rarity` `{scope: "dataset", pairs: []}`.
  - Mentions is counted on the page from the store's `MENTIONED_IN` links, with no call. It says "Expand an item along Mentioned in
    to count every mention of it."
- **A change to the graph after a ranking.** It says "Out of date: …" and sends nothing. The rows still held are drawn again.
- **20,000 items or more** (the route's `SYNC_NODE_LIMIT`). A network measure sends nothing and says "This graph is too large to rank
  here: …". A `mode: "job"` answer is said the same way, never as an empty ranking.
- **The strength legend** (Q7 (a)). When ranked by connection strength, it shows the React legend's words: "Case override", the
  composition, each influencer and its layer, the direct link types and the rarity note. Its own *Strength legend* button folds it.
- **Who sees what.**
  - The rights come from `GET /v1/me/rights`. `run_analysis` (with `investigate`) offers the seven; `investigate` alone offers
    strength, rarity and Mentions.
  - Without `run_analysis` the page says "You need the right to run analyses …".
  - A 403 is said in words. A 404 says the case is gone. A 5xx, no answer, or a body that is not the route's says "This could not be
    ranked just now. …".
  - Answers are held by the module for that page alone, never in browser storage.
- **The move.** `apps/workspace/src/strength/words.ts` and `words.test.ts` moved with `git mv` to `packages/glass-shared/src/strength/`.
  Only their import lines changed. The index exports them, and the six workspace importers now import from the package. This was
  needed because the page cannot import the workspace, and the legend is this part's.
- **Not built:** community hulls (GG2g); the four filters (GG4i4, whose ids are listed as GG4i4's); a job's result (Q5 (b), the
  owner's: no route reads one, as GG4i1 found).

## The fixture is the real routes'

`apps/pages/test/govuk/metricsWorld.json` holds the synthetic world and seven readers. Two of them matter most here: the investigator,
with `right:investigate` only, and the cleared reader, at SECRET with one SECRET delivery note.

`tests/glass_trees/test_govuk_metrics_scenario.py` runs these through the real app in process:
- the real compute, connection-strength, rarity and `me/rights` routes, with the real right, Viewer gate, path and body checks,
  exception handlers and serialisation;
- the real `ComputeRustworkxAdapter`, the real `narrow_to_visible`, and the real `WorkingSetService` over the in-memory store;
- the real shipped strength defaults, and the real `active_for_case`/`settings_for_case` over a stand-in of their two Postgres reads,
  with a case override for client parity.

The world's `answers` and `refusals` were written by those runs and are held equal to them. `metricsConduit.ts` sends them, refuses in
the routes' order, and `live-metrics.test.ts` (MT17) holds it to each refusal, asked exactly as it was asked of the real routes.

**The order found:**
- the route's right (403 `right_required`, naming `run_analysis` or `investigate`) comes before the case's gate;
- the gate (one 404 `investigation_not_found` for another unit, no level, or no such case) comes before the path's and the body's 422;
- the wrong method is 405.

**What the stand-in graph does and cannot prove.** It judges each element with `handling_readable`. Its strength is each link's world
weight, unchanged by the influencers. Its rarity is each readable item's world score. ArcadeDB's own strength and rarity arithmetic is
not proved here: that belongs to the graph port's conformance suite.

**What it does prove:**
- the SECRET note is in the unfiltered membership, yet in no answer to the analyst;
- the note's mention counts in the cleared reader's degree for Cal Moss (6 against 5);
- the job shape at 20,000 items is real (`{"mode": "job", "job_id": "job-1", …}`);
- on the bare seeded set, degree ranks a relay member first, which is why A12 needs the expansion.

## Built to (a), for the owner to confirm

Every question was built to (a): Q1 to Q9, with Q5 (a) only and Q9 as below. Beyond the brief:
1. **The section opens folded and ranks only when asked**, so loading the page sends no metric call. Opening it ranks by the first
   measure offered: Degree with `run_analysis`, Connection strength without it.
2. **The affiliation half of A8 is a *Member of* column**: each item's `Organisation`s by their `MEMBER_OF` links on the graph. The
   brief's "with a filter to `MEMBER_OF`" is read as that column.
3. **Strength and rarity rank every link and every item in view.** No `edge_ids` list and no pairs are sent.
4. **Ties are broken by the item's name** (en-GB), then by its id, which is never shown.
5. **A12's expansion reaches the browser case as the stream's frame** (MT20). The expand itself is GG2f1a's. The scenario test checks
   that the world's working set is the seeded set expanded to depth 1.
6. **Mentions counts both ends of a `MENTIONED_IN` link**, so a document is ranked too, as the over-the-wire test counts. Over A8's
   graph the principal still ranks first (10 against 2).

## Scripts off (Q9): the owner's word

GG2e1's parity line speaks of "every task of reading the graph", and it is not yet applied on this branch. Ranking the graph is not
reading it, so I did not stretch that line.

- **The proposed word is a diff beside this report: `GG4i2_PARITY_EXCEPTIONS.diff`.** It applies on top of GG2e1's line and adds one
  sentence naming the metrics panel. It does not claim that every task can be done with scripts off; that judgement is the owner's.
- **The scripts-off case runs anyway** (`scripts-off/live-metrics.spec.ts`, MT15f). The panel is drawn and hidden, no control of it
  is reached by Tab, and no call is made.
- Note for the owner's commit: `test_the_parity_line_is_left_to_the_owner` goes red once a line naming the metrics panel is in the
  file. It must change with that commit.

## Red, then green

**Red** (commit `0c0133cae`, before any panel code):
- `vitest run src/metrics/` (shared): the file could not load (no `ranking.ts`).
- `vitest run test/govuk/live-metrics.test.ts`: the file could not load.
- `pytest …/test_govuk_metrics_scenario.py`: **7 failed, 9 passed**. The 9 are the real-route and world checks, which already hold.
- `playwright … govuk/live-metrics.spec.ts scripts-off/live-metrics.spec.ts`: **18 failed, 1 passed**.
  - The passing case was the scripts-off one, because an absent panel is also hidden. I added the "drawn and attached" check before
    the red commit, and showed it red later by plant (below).
  - `keyboard/live-metrics.spec.ts` could not load (no `liveMetrics.ts`).

**Green:**

| Check | Result |
| --- | --- |
| shared `vitest run src/metrics/ src/strength/` | **14 passed** (8 ranking, 6 moved words) |
| `vitest run test/govuk/live-metrics.test.ts` | **8 passed** |
| `pytest …/test_govuk_metrics_scenario.py` | **16 passed** |
| `playwright … govuk/live-metrics.spec.ts` | **18 passed**, MT7 included: a 20,000-item snapshot drew in time |
| `keyboard/live-metrics.spec.ts` | **5 passed** (MT15a to MT15e, with `assertAllCovered`) |
| `scripts-off/live-metrics.spec.ts` | **1 passed** |
| the workspace's `vitest run src/metrics/ src/strength/ src/canvas/CanvasLegend src/inspector/` after the move | **28 files, 233 tests passed** |

**Browsers.** Chromium only. The brief asked for both browsers, but Firefox is not installed in this account's Playwright cache, and
WebKit cannot launch here (as GG2e2 found). Not run.

**Planted at the real call site (rule 15).** For each plant the anchor was asserted present once and the file was restored afterwards
(`/home/ospreyflow_build/.cache/gg4i2/plants.py`; `git status` was clean after the run):

| # | Fault | File | Red |
| --- | --- | --- | --- |
| 1 | the second column fetched with the first measure | `liveMetricsUi.ts` | MT6, MT20 |
| 2 | Mentions counting every link | `ranking.ts` | MT4 (shared and browser) |
| 3 | an answer kept in `localStorage` by case and measure | `liveMetricsUi.ts` | MT9, MT6, MT11 |
| 4 | a value for an id not held, drawn with its id | `liveMetricsUi.ts` | MT2 |
| 5 | a bare cut to 20 | `ranking.ts` | MT3 (shared); MT3, MT7, MT9 (browser) |
| 6 | a job answer drawn as an empty ranking | `liveMetrics.ts` | MT7 (vitest) |
| 7 | the network measures offered on `investigate` alone | `ranking.ts` | MT8 (shared and browser) |
| 8 | the focus sent to the first row | `liveMetricsUi.ts` | MT10, MT15b, MT15e |
| 9 | a call on every change | `liveMetricsUi.ts` | MT11 |
| 10 | a call without `X-CSRF-Token` | `liveMetrics.ts` | MT12 (vitest); 16 browser cases |
| 11 | an id in a row's accessible name | `liveMetricsUi.ts` | MT13, plus five cases whose locators read the name |
| 12 | an offered id with no keyboard case | `keyboard/live-metrics.spec.ts` | MT15e |
| 13 | a call to an address that is not the page's own | `liveMetrics.ts` | all 18 browser cases (MT16 among them) |
| 14 | "Case override" left out of the legend | `liveMetricsUi.ts` | MT14, MT15d, MT15e |
| 15 | the section not drawn by the server (its id renamed) | `live-graph.njk` | MT15f (scripts off) |

The scenario test's own plants are `test_mt19_each_check_is_red_for_its_planted_fault`: 11 input plants, each check shown clean first.
`test_mt19_the_world_check_is_red_for_a_planted_fault` adds 4 world plants: a hidden figure, a soft refusal, the right and gate order
swapped, and a job given as values.

## The row's checks

`checks.sh`, once, at `6ee5da0f7`:
- `npm test --workspace apps/pages`: exit 1, **4 failed, 1,469 passed (1,473)**. None of the four is this part's:
  - the two traversal probes (known);
  - **CS61** (a 5 s timeout, known under load);
  - **`sign-in-events.test.ts` "down: the sign-in is a sign-in …"**, a 4 s timing case not on the known list. Run alone with
    `case-views`: **53 of 53 passed**. It is a load timeout, not this part's code. This part does add fixture servers to the run.
- `npm run lint`: exit 0. `npm run typecheck`: exit 0. `no_react_check`: exit 0.
- The GOV.UK Python gates: exit 0, **910 passed**. `ruff`: exit 0.
- This part's own scenario test, beside them: **16 passed**.
- `tests/glass_trees` whole: first **12 failed**. Eleven were the known baseline. One was mine: the leaves' old-path check read
  `SHARED / "keyboard" / "actionRegistry.ts"` in my scenario test as the registry's old path. It is now written in the package's form
  (`6ee5da0f7`), and that file plus my test give 50 passed with only the known manifest case failing. So the part adds nothing to the
  baseline 11.

## Files touched

- `OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md`: Scenario MT (21 rows; A12 and A8 last), before Scenario S.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_metrics_scenario.py` (new).
- `OspreyFlow_Build/process/lanes/v062/away/GG4i2_PARITY_EXCEPTIONS.diff` (new, for the owner), and this report.
- `OspreyFlow_Core/apps/pages/modules/graph/liveMetrics.ts` and `liveMetricsUi.ts` (new); `live-graph.page.ts` (the section attached,
  `focusOn`, and `changed()` on each draw).
- `OspreyFlow_Core/apps/pages/tree-govuk/live-graph.njk` (the section) and `server/views/liveGraphWords.ts` (five words).
- `OspreyFlow_Core/apps/pages/test/govuk/`:
  - new: `live-metrics.test.ts`, `live-metrics.spec.ts`, `keyboard/live-metrics.spec.ts`, `scripts-off/live-metrics.spec.ts`,
    `metricsConduit.ts`, `metricsWorld.json`;
  - changed: `liveGraphServer.ts` (the `metrics` and `rightsByReader` options, and the metric routes in front of the cases fixture
    only when a case asks for them).
- `OspreyFlow_Core/packages/glass-shared/src/metrics/ranking.ts` and `ranking.test.ts` (new); `strength/words.ts` and `words.test.ts`
  (moved); `index.ts` (two exports and a comment entry).
- `OspreyFlow_Core/apps/workspace/src/`: `canvas/CanvasLegend.tsx`, `metrics/MetricsPanel.tsx`, `inspector/StrengthExplained.tsx`,
  `strength/StrengthPanel.tsx` and `strength/clientParity.test.tsx` (each import re-pointed to the package).

## Shared lists added to

- `liveGraphServer.ts`'s front router: the metric routes.
- `glass-shared/src/index.ts`: `strength/words` and `metrics/ranking`.
- No `pageList.ts` or `routes.yaml` change: the page already exists.

## Review as a stranger: gaps, and what could not be checked

- **Firefox and WebKit were not run.** Chromium only.
- **The stand-in graph is not ArcadeDB** for strength and rarity: the figures are the world's, not the adapter's arithmetic. Compute
  is the real rustworkx adapter.
- **401 is fixture-only.** The real call overrides `get_principal`, so the bearer refusal (401) was not run against the real route.
- **A12 in the browser** takes the expansion from the stream's frame. The real expand route was not run in process; the members check
  stands in for it.
- **The React panel's bare cut to 20 and its raw-id label** (`MetricsPanel.tsx`) are reported for the orchestrator, as the brief says,
  and not changed.
- **A finding (rule 2, React):** the React panel shows nothing over 20,000 items (job mode) and says nothing.
- **`graphify`** is not on this account's PATH, so `graphify update .` was not run.
- **Known failures seen:** the two traversal probes, CS61 under load, and one new load timeout in `sign-in-events.test.ts` (passes
  alone).

## The owner's kind

- **Q9:** the parity word in `GG4i2_PARITY_EXCEPTIONS.diff`, which applies after GG2e1's line.
- **Q5 (b):** a job's result read; not built (GG4i1's finding).
- **The merge waits for WS4b.**

## Catch-up, 29 November 2026

Reviewed by the ASK2 away review session (30 November 2026), which did not build this part, on branch `catchup/ask`. The branch is
level with origin/main `d0027a2a4`, with `away/GA1e` merged in (`7433bf383`). This part's tip `a029f4d1f` is an ancestor of the branch.
Every test ran through `d246_ns.sh` at nice 19. The unit's results are in `ASK2_UNIT_REPORT.md`.

- **Tests:** pages Vitest 1620 of 1621 passed (GW9, a port race, passed on the re-run). glass-shared 599 of 599, workspace 4028 of 4028.
  lint, typecheck, `no_react_check`, `version_isolation_check` and ruff were clean. `tests/glass_trees` with the words and no-client
  checks: 2242 passed, 24 skipped. GOV.UK Playwright (keyboard and scripts-off included): 288 passed. CSP `live-graph.spec.ts` passed.
  CS61, GV3, GV19 and SP17 timed out under load (load average about 16) and pass file by file.
- **Fixed:** the old path of `strength/words.ts` joined the citation allowlist. `spec/08` MT4, MT5, MT20 and MT21 lose the private tree's prefix.
