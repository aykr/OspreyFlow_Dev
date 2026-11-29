# GG2e1 away report: the case's live working set on a GOV.UK page (29 November 2026, D246 away build)

Branch `away/GG2e1` in `~/away-spine`, cut from `away/GG2d`. Nothing pushed or merged; `main` untouched. Every test ran through
`REPO=~/away-spine ~/osprey-d246/d246_ns.sh` from `OspreyFlow_Core`, at nice 19. Synthetic data only. Worked from `slices/GG2e1.md`,
`RULINGS.md` (newest first: 22:10's CO3j and the parity-line revert; O3 (a)), `CLAUDE.md`.

Not edited: `OspreyFlow_Core/Makefile`, `ci.yml`, `spec/06_DECISIONS.md`, `spec/ADR_RESERVATIONS.md`, `osprey.yaml`, `data/`, and
**`apps/pages/PARITY_EXCEPTIONS.yaml` (the owner's file: O3 (a), "leave it as the diff file")**. No new diff for the owner: his
`slices/drafts_2026-11-28/GG2e1_PARITY_LINE.diff` stands as it is.

**State: built, checks green, every case shown red by a planted fault. It merges after WS4b (decision 9) and after the owner has applied
his parity line (and CO3j, which makes `SCRIPTS_OFF_CLASS` accept it).** No owner's question stops this part.

## What was built

- **The page** `GET /cases/graph?case=<id>` (`server/liveGraph.ts`, `server/views/liveGraphWords.ts`, `tree-govuk/live-graph.njk`), the
  `working-set` row's (slice now `GG2e1`, GW1 to GW14, route empty; dropped from `KNOWN_WITHOUT_SCENARIO`). It reads the case (its own
  gate) and the case's saved views once each per render; draws the case's name, a sentence that the live graph needs scripts, and each
  saved view as a link to GG2b's page by name ("This case has no saved views." when none). A refused case (404/403), a malformed address:
  the one 404 page, the views not asked and no module loaded, so the stream is never opened for it. 401: sign in again. Anything else:
  502.
- **The module** `modules/graph/live-graph.page.ts` (a second page entry of the graph module, built by GG2b's page-entry rule) with its
  browser-free logic in `modules/graph/liveLogic.ts`: the browser's `WebSocket` on the page's own origin and the proxy's path (no credential
  in the browser), the shared delta client and store (GG2c's), the snapshot mounted with `mountGraph` and every later change brought into
  the drawing (what the store no longer holds is dropped, what it holds and is not drawn is added). Each item is named by its label,
  never its id. `view_over_cap` is said in the canvas's words with the three options, and nothing is cleared. On any close it asks the page
  service once whether the session stands (`fetch("/", { redirect: "manual" })`): only an ended session is told "Sign in again"; otherwise
  "could not be reached", one retry that resyncs from the last seq, never a loop.
- **Scenario GW**, GW1 to GW14, directly after GV and before S; its scenario test; the lists (one import, one `PAGES` line, one route,
  one `SCENARIO_TESTS` line).

## Commits

| Commit | What |
| --- | --- |
| `4eb57eb1f` | **Written first and red**: Scenario GW, its scenario test, `live-graph.test.ts`. |
| `b003ea5a4` | The page, its words and template, the module and its logic, the browser fixture and the four browser specs, the row and lists. |
| `6e45c5e1e` | GV11 and the bundle rules read every graph page entry; I20's planted module renamed (question 4). |
| this commit | This report and its records. |

## The red run and the green runs

**Red** (`GG2e1_records/red-1.txt`): `vitest run test/govuk/live-graph.test.ts` failed to import (`liveGraphWords.js` did not exist);
the scenario test, 22 failed.

**Green** (`GG2e1_records/checks.txt`), all through `d246_ns.sh`:

| Command | Result |
| --- | --- |
| `vitest run test/govuk/live-graph.test.ts` | 14 of 14 |
| `npm run test:govuk --workspace apps/pages -- live-graph.spec.ts` | 8 of 8 (the page spec and `scripts-off/live-graph.spec.ts`), Chromium, through the real proxy to a fixture stream |
| `npm run test:csp … live-graph.spec.ts --project chromium` | 1 of 1 (WebKit cannot launch here) |
| `TMPDIR=/tmp/plain npm test --workspace apps/pages` | green after the bundle cases were taught the second entry (32 of 32 in the three files touched; the full run before that change: 1,277 passed, the 2 now fixed) |
| `npm test --workspace packages/glass-shared` | 492 of 492 |
| lint, typecheck, `no_react_check.mjs`, `version_isolation_check.mjs`, `ruff check .` | clean / PASS |
| the brief's pytest list | 970 passed |
| `test_no_sigma_page_merges_in_the_window.py` | 1 failed (the real tree: by design until WS4b), 17 passed |

The perf spec (`test/perf/live-graph.spec.ts`, a 50,000 / 250,000 snapshot through the real proxy) was **written and not run here**.

## The planted faults: all 12 red (`GG2e1_records/plants.txt`, `plants_gg2e1.json`)

GW1 the ready value never set (browser) · GW2 the drawing never following a change after the first (browser) · GW3 the shared client's gap
check bypassed · GW4 one store shared by every page · GW5 the proxy's `Origin` check removed (CO3's own X2 test, which really ran) ·
GW6 "Sign in again" on every close · GW7 the cap frame applied as an empty snapshot · GW8 the saved views left out of the scripts-off page
· GW9 the page drawn for a refused case · GW10 an item named by its id · GW11 a socket to the Conduit's own address · GW14 the path listed
twice.

## Questions, and what I chose

1. **Step 5 (add the class to `SCRIPTS_OFF_CLASS`, red first) is CO3j's** by the owner's ruling of 28 November 22:10 ("CO3j adds
   `scripts-off-live-working-set` to `SCRIPTS_OFF_CLASS`" and makes the check a subset check). A ruling wins over a brief: **not done
   here**, so this part cannot conflict with CO3j. GW13 checks that the builder wrote no parity line and that the owner's diff names the
   class. When the owner applies his line, `test_govuk_live_graph_scenario.py`'s `exception_problems` holds it to his scope and words.
2. **One bundle, one entry per page.** The brief has `index.ts` switch on the data block's `page`. GG2b's convention (each graph page its
   own `*.page.ts`) keeps `index.ts` the perf harness's and adds no shared switch for each page to edit. **Chosen:** `live-graph.page.ts`.
3. **The session check** reads the home page with `redirect: "manual"`: an opaque redirect (to sign-in) means the session has ended; a
   network failure is treated as standing (so "could not be reached", never a false "Sign in again").
4. **I20's planted cases** wrote a page module named `matrix.ts`, which GG2d made a real module: the copy's `saved-view.njk` then mounted
   the planted Sigma module, and three planted cases failed. This was already so on `away/GG2d` (**I did not run the I20 file there; its
   report says it was as in GG2b, which was wrong for its planted cases**). Fixed here by naming the plant `planted-drawing.ts`; the real
   tree's case is unchanged.
5. **WebKit** for `test/csp/live-graph.spec.ts` cannot launch on this server.

## What the Mac's verifier should look at first

1. That the parity line is still the owner's: `PARITY_EXCEPTIONS.yaml` untouched; his diff, then CO3j, then this part's merge.
2. `liveLogic.ts`'s close handling against `stream.ts`'s codes (1008 for every refusal before accept, 1013 for an unreachable Conduit),
   and the one retry.
3. The drawing's sync in `live-graph.page.ts` at 50,000 items (the perf spec, on the Mac).
4. I20's plant rename (question 4), and that `away/GG2d` alone has those three planted cases red.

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

**The parity line** (`slices/drafts_2026-11-28/GG2e1_PARITY_LINE.diff`, the owner's to apply; **Q-GRAPH1-3**). It still applies cleanly
to this tree (`git apply --check`). Its waits have changed since this report was written: CO3j was replaced by **CO3k, which is on main**
(`test_functions_yaml_accepts_live_working_set.py`; `SCRIPTS_OFF_CLASS` already accepts the class), so the line waits on nothing but
the owner. Applied in a scratch copy and run (see the unit report): with the line applied, `test_govuk_live_graph_scenario.py`, `test_functions_yaml.py`, `test_functions_yaml_accepts_live_working_set.py`, `test_tree_parity.py` and `test_pages_foundation.py` passed (125), and `live-graph.test.ts` (GW13 among them) 14 of 14; it was then taken out. Nothing turns from red to green with it. **What cannot be proved until it is applied:** nothing
fails without it. GW13's check (`live-graph.test.ts`, `if (line !== undefined)`) and `exception_problems`
(`test_govuk_live_graph_scenario.py`) loop over a line that is not there, so they are vacuous until the owner's line exists; the
scripts-off live page has no recorded exception until then.

**Findings, by kind.**

1. *Behaviour.* **Open (the owner's: Q-GRAPH1-8):** the page has one retry for its whole life (`liveLogic.ts`, `retried` never reset).
   The proxy closes an idle socket 1008 after an hour (`stream.ts`), so on a quiet case the second idle close leaves "could not be
   reached" for good. This is the brief's "one retry, never a loop" read literally; resetting after a successful reconnect is still no
   loop.
2. *Security and access.* None found. The proxy carries each reader's own bearer (`stream.test.ts`), refuses a foreign origin before the
   upgrade, and leaves a cross-case connection to the Conduit (rule 3). No token in the page, the socket's address or a log line; the
   data block escapes `<`.
3. *Test gaps (backlog).*
   - GW4's plant is not the brief's (a shared upstream socket in the proxy); the one made is a module-level store. The browser GW4 would
     catch the brief's plant but was not shown red.
   - GW5, GW10, GW12 and GW13 check source text, not behaviour; GW12 and GW13 have no plant, against the report's "every case red".
   - The fixture's stream-refusal branches (`liveGraphServer.ts`: store down, unknown bearer, another case) are never driven by a spec.
   - `GG2e1_records/checks.txt` shows the page tests at 2 failed and the window test at 5 failed, where the report says green and
     "1 failed, 17 passed"; no full re-run is on record. (This review's whole run is the record now.)
   - Chromium only; the perf spec was not run (no figure, no lease).
4. *Owner's questions.* **Q-GRAPH1-3** (the parity line, and its words "every task of reading the graph can still be done there", which
   is not so for a case with no saved views, GW8, or for items no saved view holds); **Q-GRAPH1-8** (the retry).

**Event ends, cross-filter, histogram, first-seen:** none drawn, counted or grouped by an event's end; nothing read from analytics. Not
held on the analytics leak.

**Once WS4b is on main:** no GG2e1 code changes. `test_the_real_trees_hold_the_window` goes green. GG2e1 edited
`test_no_sigma_page_merges_in_the_window.py`; a `git merge-tree` with WS4b's tips shows no conflict in it.
