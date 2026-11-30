# GG4g away report: a case's Explore figures and Find connections as GOV.UK pages, read-only (29 November 2026, away build on the owner's word)

Branch `away/GG4g`, made from `origin/main` at `28979a5de`. Nothing was pushed, rebased or merged into `main`, and `main` is untouched.
Every test ran through `REPO=/home/ospreyflow_build/away-extras2 bash ~/osprey-d246/d246_ns.sh` (which runs at `nice -n 19`) from
`OspreyFlow_Core`. All data is synthetic: suppliers, depots, orders and deliveries.

These files were not edited: `OspreyFlow_Core/Makefile`, `.github/workflows/ci.yml`, `spec/06_DECISIONS.md`, `ADR_RESERVATIONS.md`,
`OspreyFlow_Core/osprey.yaml` and `OspreyFlow_Core/data/`. No decision record changed, so **there is no diff for the owner**. No
container was started or stopped.

**State: built and green.** Scenario EX was written first and shown red; both page tests were written first and shown red; each
check is shown red by a planted fault at the real call site. **Nothing of the owner's kind arose in the build**, but the merged base
holds two faults that are not this part's (below, "Found in the merged base").

## The base: the owner's exception

`git fetch origin`, then, in this order, each a merge commit of its own:

| Merged | Commit | Conflict |
| --- | --- | --- |
| `origin/base-GG3a` (search) | `d6efd26a2` | none |
| `origin/base-GG4e1` (boards) | `bd9973b53` | none |
| `origin/base-PL8b` (the panel frame) | `9e8e9b792` | none |
| `away/GG3i` (the graph spine and I7a) | `24d5dc867` | `apps/pages/server/types/glassShared.d.ts`: both sides' declarations kept whole, GG3a's first |
| `away/SE9l` (the pathfinder's audit fix) | `75a7b89ed` | none |

The three base hashes are the ones the owner named. The baseline after the merges was green for the files this part touches
(`timeline.test.ts`, `cases.test.ts`, `case-views.test.ts`: `87 passed`).

## What was built

- **`/cases/explore?case=…`** (`server/explore.ts`, `server/views/exploreWords.ts`, `tree-govuk/explore.njk`). Each figure is read once
  per render, in order: `GET …/explore/counts`, `…/most-connected` (10), `…/most-connected?entity_type=…` (5, for an opened type),
  `…/busiest-links` (10), `…/busiest-days` (10), `…/groups`, `…/whats-new`. One block is paged at a time by the route's own `offset`
  (`&more=top|type|links|days&offset=…`); the others keep their first page. Blocks: what the case holds (two tables, types with none
  left out, no total, "Counted at 09:05 UTC, and again after any change."), most connected, by entity type (each type a link), busiest
  links ("R. Halloran → Clearwater Freight · Communicated with · 50 emails", from the ranking's own `source` and `target`), busiest
  days, groups and bridges (or, on the route's 409, "Too large to group here: 300,000 links, more than 250,000." and no option), and
  what's new (loads, confirmed, marked; nobody's id, no load or Pipeline id).
- **`/cases/connections?case=…`** (`server/connections.ts`, `tree-govuk/connections.njk`; words in `exploreWords.ts`). One `GET` form in
  steps: a name for From and To; the case's suggest once a name (`contains`, ignoring case, 10); the matches as radios in a fieldset
  each; *Find connections* sends exactly `{"source", "target"}`; *Show routes at n degrees* re-asks each degree to `n` (at most 8),
  one `POST` a degree. Routes in words, "More routes at this degree than are shown (10 shown).", "No route was found up to 6 degrees."
  from `searched_to`, and the same node twice in the route's own words.
- **The case page** links to both ("Explore the case's data", "Find connections").
- **`FUNCTIONS.yaml`:** the `graph-extras` row keeps the Explore panel (`where` now `apps/workspace/src/explore/`), its scenario gains
  EX's ids; **a new row `find-connections`** (question 2 (a)) takes `apps/workspace/src/connections/`. Both routes stay empty and both
  rows `planned`: neither function is whole on the GOV.UK tree (starter questions, putting things on the graph, the pathfinder).
  GG4g2's brief writes `graph-extras`' route as that row's last part.
- **The row count is now 54**, in the six places that hold it (GG2f2's report named them).
- **The build's declarations** of `linkTypeName`, `linkCaption` and `eventsNoun` in `server/types/glassShared.d.ts`, held to the
  package's own types both ways (`EXPLORE_STUB_CONFORMS_TO_THE_PACKAGE` in `explore.test.ts`).

## Red, then green

| What | Red | Green |
| --- | --- | --- |
| `tests/glass_trees/test_govuk_explore_scenario.py` (new) | `138710299`: `39 failed, 2 passed` (no page test, module, row or route) | `41 passed` |
| `test/govuk/explore.test.ts`, `connections.test.ts` (new) | `30f29a831`: both files fail, `Cannot find module '../../server/views/exploreWords.js'` | `Tests 34 passed (34)` |
| `test/govuk/keyboard/explore.spec.ts`, `scripts-off/explore.spec.ts` (new) | EK1 and EO1 red at first run: two links both named "Show the next 10" stopped the walk (a real fault: fixed by naming each paging link by its block) | `7 passed` |
| `keyboard/cases.spec.ts` (two new stops and the two links by Enter) | — | `9 passed` with the walks above |
| The stub's declarations | `EventsNoun` given a fifth value: `tsc` red at `explore.test.ts(77,18)`, "Type 'true' is not assignable to type 'never'" | `npm run typecheck` clean |

Commands (from `OspreyFlow_Core`, each through the wrapper):
- `npx vitest run --root apps/pages test/govuk/explore.test.ts test/govuk/connections.test.ts`
- `sh -c 'cd apps/pages && npx playwright test --config test/govuk/playwright.config.ts keyboard/explore.spec.ts scripts-off/explore.spec.ts keyboard/cases.spec.ts'`
- `.venv/bin/python -m pytest -c ../OspreyFlow_Build/pytest.ini -q -p no:cacheprovider ../OspreyFlow_Build/tests/glass_trees/test_govuk_explore_scenario.py`

### The brief's table, and the test that holds each

| Brief # | Test | The plant that shows it red (EX21 unless named) |
| --- | --- | --- |
| 1 | EX1 | a total paragraph added; a type with none drawn; the time of counting removed |
| 2 | EX2 | `total` said as rows shown ("All 10 shown."); the next link removed |
| 3 | EX3 | a next link drawn past the total |
| 4 | EX4 | the type's figure counted on the page ("of 5") |
| 5 | EX5 | one more read inserted in the call list (the reads' check is the exact list) |
| 6 | EX7 | a group drawn past the cap; an option link offered |
| 7 | EX8 | `acct-person-9` or `recipe-orders` printed |
| 8 | EX9 | a node's id in a `data-` attribute |
| 9 | EX10 | `_csrf` or `from_name` in the connections body |
| 10 | EX11 | the 2-degree group removed |
| 11 | EX12 | the `more` sentence removed |
| 12 | EX13 | `searched_to` replaced by 8 |
| 13 | EX14 | the 422's "Value error, …" shown |
| 14 | EX15 | the 403 passed through; other words |
| 15 | EX16 | each required field removed in turn (from the page's own `REQUIRED`), and wrong shapes |
| 16 | EX17 | a failed read drawn as an empty figure; the alert's role removed |
| 17 | EX18, EK1–EK5, EO1–EO2 | a skipped heading, a table with no caption, an inline style, a stop out of the tab order, a radio outside a fieldset |

The fixture (`exploreConduit.ts`) refuses as the routes do, in FastAPI's order: router (404, 405), bearer (401), `require_right`
(403), the case's gate as an endpoint dependency (404, before any query or body error), then the query or body (422), then the
answer counted as the reader (a node or link above their clearance in no count, ranking, suggestion or route).

**Access control (rule 4), every read:** EX15 (both pages: no level, another unit, no case, no right, and a refusal at a later read);
EX20 (Explore: a reader cleared higher is ranked their own figures by the route, and the lower reader's page names nothing hidden;
Find connections: the route through a yard above the reader's clearance is shown only to a reader cleared for it, a hidden end answers
exactly as an unknown one, and suggest never offers a hidden node).

## Files touched

- New: `apps/pages/server/explore.ts`, `server/connections.ts`, `server/views/exploreWords.ts`, `tree-govuk/explore.njk`,
  `tree-govuk/connections.njk`; tests `test/govuk/explore.test.ts`, `connections.test.ts`, `exploreConduit.ts`, `exploreWorld.ts`,
  `exploreServer.ts`, `pageChecks.ts`, `keyboard/explore.spec.ts`, `scripts-off/explore.spec.ts`;
  `OspreyFlow_Build/tests/glass_trees/test_govuk_explore_scenario.py`.
- Edited: `server/views/casesWords.ts`, `tree-govuk/cases.njk` (the two links); `server/types/glassShared.d.ts`; the case page's
  pinned stops (`cases.test.ts`, `casesServer.ts`, `case-views.test.ts`, `keyboard/cases.spec.ts`); the six row counts
  (`test_functions_yaml.py`, `test_govuk_admin_people_scenario.py`, `test_govuk_help_scenario.py`, `test_tree_parity.py` ×3,
  `test/server/foundation.test.ts`).

**Shared lists added to:** `spec/08` (Scenario EX, after TL and before S); `server/pageList.ts` (two lines, last);
`tree-govuk/routes.yaml` (two lines, last); `FUNCTIONS.yaml` (one new row, one row's scenario and `where`).

## Built to (a), for the owner to confirm

Every question of the brief is built as its (a). These are worth a look:
1. **Q0b (merge before WS4b):** neither page draws with Sigma; the owner's instruction says only the parts drawing on the live graph
   wait, so this one is built to merge when ready. The reading of decision 9 stays the owner's.
2. **Q2, a new row `find-connections`.** It moves the row count to 54, which conflicts at merge with any other part that adds a row
   (the numbers add).
3. **Q3, paging:** "All N shown." is said only when every row is on the page. The brief's case 3 says the last page says "All 3,204
   shown."; with the route's offset paging (Q3 (a)) the last page holds only the last few, so it says "Most connected 3,201 to 3,204 of
   3,204: the last of them." instead. Saying "All 3,204 shown." over four rows would be the cut rule 2 forbids.
4. **Each paging link names its block** ("Show the next 10 most connected", "Show the next 2 busiest days", "Show the next 5 most
   connected of Order"), where the React panel says "Show n more". Two links of one page had the same words, which the keyboard walk
   caught.
5. **Find connections' first render asks `GET /v1/investigations/{case}`**, for the case's gate alone, so a case the reader may not
   open is the 404 page before anything is typed. That route needs no right, so **a reader without the right to investigate sees the
   empty form**, and the 404 page at the first name matched. No figure or name is shown to them. A gate needing the right would have
   to be one of the investigate routes, audited as something it is not.
6. **A link type by its name in sentence case** (`linkTypeName(type, [])`, ADR-091), with no ontology read, as the saved view's Matrix
   does; a type with a declared label different from its name would show the name.
7. **"Too large to group here: 61,234 entities, more than 50,000."** for a node cap: the React panel says "nodes"; the page says
   "entities", its own word for nodes everywhere else.
8. **Files beyond the brief's list:** `pageChecks.ts`, `exploreWorld.ts`, `exploreServer.ts` (shared test helpers), the build's
   declarations, and the case page's four pinned-stop files.

## Found in the merged base (not this part's)

1. **base-PL8b against main's `493828004`:** `apps/pages/keyboard/panel-frames.spec.ts` imported `registerCovered` and
   `assertAllCovered` from `@ospreyflow/glass-shared`, which main moved to `apps/provedActions.ts` on 27 November; and the Default pages
   keyboard runner had no `globalSetup` for the proof folder. With both in one tree, `npm run typecheck` failed. **Fixed in
   `18b664910`** (the import line, and one config line naming `../../provedActions.ts`); the walk then ran `58 passed`. PL8b will meet
   the same when it takes main in.
2. **away/GG3i's citations:** `tests/test_doc_citations_check.py::test_the_repository_itself_is_clean` fails with 7 broken citations,
   all from the spine (`apps/pages/scripts/assets.mjs` and `apps/workspace/src/canvas/communities.ts`, in `spec/08` :1334 and :1427, two page
   modules, `glass-shared/src/canvas/communities.ts` and the GG2g3 and GG2h2 reports). They are in `away/GG3i` itself and not on main.
   Not fixed here: they are the spine's to correct.

## The fuller run

| Run | Result |
| --- | --- |
| `apps/pages` vitest, the whole suite | `1513 passed`, 6 failed (below) |
| The checks GG4g2's brief lists, and the help, admin, timeline and cases scenario tests (`-n 4 --dist loadgroup`) | `932 passed`, 1 failed (the citations, above) |
| `npm run typecheck` | clean |
| The GOV.UK walks named above, and `keyboard/panel-frames.spec.ts` | all passed |

**The six whole-suite failures:** two are the sandbox's own and fail on `main` too, as GG3c's report recorded
(`assetsTraversal.test.ts` and `foundation.test.ts`'s traversal probes). The other four are vitest's 5 s limit under load
(`case-views.test.ts` CS61, `live-graph.test.ts` GW9, `saved-view.test.ts` GV3, `view-matrix.test.ts` GV19); each passes alone, and
the set changes between runs (a first run timed out AQ1 and SP17 instead, and this part's EX16). This part's own census tests were the
heaviest in the suite at first (EX22 4.0 s); the fixture now counts a case once (`863ad7e37`), EX22 takes 0.9 s, and EX16 and the
connections census tests have an explicit 30 s limit. **The same suite with this part's two files excluded** (`--exclude
test/govuk/explore.test.ts --exclude test/govuk/connections.test.ts`) failed 7: the same two probes, CS61, GV3, GV19, and two more
(`pack-trends.test.ts` TS6, `sign-in-events.test.ts` "down"), each a 5 s timeout. So the timeouts are the shared machine's load, not
this part's.

## What I could not check

- No real Conduit: every answer is the fixture's, built from the routes' code and models. The order of FastAPI's 404 and 422 (the
  case's gate before the body) is read from how FastAPI solves dependencies, not measured against the running service.
- Firefox and WebKit: the walks ran in Chromium only.
- The React workspace was not run (it is untouched).

## Catch-up, 29 November 2026

Done on 30 November 2026 by EXT1's away review, on branch `catchup/extras`, **level with `origin/main` at `d0027a2a4`** (merge of slice
GRAPH1b), with `catchup/map` (`ebc8ffd7a`) and every EXT1 tip merged in: `away/GG4g` `5be313b6e`, `away/GG4g2` `7def3477c`,
`away/GG4e2` `6d747d4e7`, `away/GG2f1b` `723525cca`, `away/PL8c` `34fc19a34`, `away/GG5f` `7717b4332`. Every test ran through
`~/osprey-d246/d246_ns.sh` at nice 19, with no container and no lease, after `npm ci` from the merged lockfile. The unit's report is
`EXT1_UNIT_REPORT.md`.

- `npm run typecheck` and `eslint apps/pages packages/glass-shared`: clean.
- `npm test --workspace apps/pages`: 1,725 of 1,729. The 4 reds are not any part's: the two traversal probes (`foundation.test.ts`,
  `assetsTraversal.test.ts`, red on a bare main in the namespace) and the 5 s timeouts under load in CS61 and GV19 (each green before).
- The parts' GOV.UK browser specs (`keyboard/explore`, `scripts-off/explore`, `keyboard/cases`, `keyboard/live-graph`, `keyboard/board-module`,
  `keyboard/boards`, `scripts-off/boards`, `keyboard/live-frame`, `keyboard/search`, `live-graph-expand`, `case-map-graph`, `case-map`,
  `keyboard/case-map`, `site-plans`): 156 passed. The Default keyboard runner (`panel-frames.spec.ts`): 81 passed. `test/csp`
  `map-module.spec.ts` and `map-module-empty-glyphs.spec.ts`, Chromium: 6 passed.
- `OspreyFlow_Build/tests/glass_trees` (`-n 4 --dist loadgroup`): 2,168 passed, 24 skipped, 0 failed. The Sigma window gate is green
  now that WS4b is on main.
- Fixed for this part: `FUNCTIONS.yaml` now holds 56 rows (main's `site-plans`, this part's `find-connections`, GG4g2's `pathfinder`), and every pin of the count moved with it. The live working-set row keeps GW13 retired (GRAPH1b) and takes GW99 to GW125. `keyboard/panel-frames.spec.ts` imports `provedActions` once, and `keyboard/playwright.config.ts` sets `globalSetup` once. The merge had written the key twice, which strict TypeScript refuses.
