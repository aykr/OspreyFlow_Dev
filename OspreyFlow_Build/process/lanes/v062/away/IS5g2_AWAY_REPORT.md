# IS5g2 · away report: Verify's graph on the GOV.UK tree, which closes the `studio-verify` row

**Away build session, 29 November 2026, branch `away/IS5g2`.** Made from `origin/main` (`a76e0d067`), with `away/IS5g1` (the Studio
pages, `8478303bb`) and then `away/GG2g4` (the graph spine, `46c22a7b8`) merged first, as the owner's exception. Brief:
`drafts/studio:…/drafts_2026-11-28/studio/IS5g2.md`. The owner's ruling: Verify keeps its graph. It **merges after WS4b**; see I20
below.

## The merges

`away/IS5g1` merged cleanly. `away/GG2g4` had four conflicts, each resolved by keeping both sides:
- `test_functions_yaml.py`: both sides' removals from `KNOWN_WITHOUT_SCENARIO` are kept.
- `test_route_pins.py`: the Studio scenario tests and the spine's saved view and live graph ones are all listed.
- `test_tree_parity.py`: main's general routed-row check, with the merged file's 53 rows.
- `glassShared.d.ts`: both sides' declarations kept, **each block with its own `/*` opener**. The same keep-both merge on GR1e2's branch
  lost one; see its report. I checked that no line of either side was lost.

The baseline before any IS5g2 change passed:
- typecheck: clean;
- vitest (`studio-verify`, `saved-view` and `help` tests): 53 of 53;
- pytest (`test_govuk_studio_verify_scenario.py`, `test_functions_yaml.py`, `test_tree_parity.py`, `test_route_pins.py` and
  `test_govuk_saved_view_scenario.py`): 147 of 147.

## What was built

- **The data block** (`server/views/verifyWords.ts`, `graphOf`; `server/verify.ts`). Written only into the response of a Test that
  answered:
  - it holds only what the tables count: a node of a type `entities_by_type` names, and a link of a type `edges_by_type` names whose two
    ends are such nodes;
  - each node and link gets a local id (`n1`, `e1`, …), so **no node or link id is in the page**;
  - each node carries its type and the canvas's default label (the shared package's `namedLabel`, as the saved view's), or "A ‹type›
    with no name";
  - values the Conduit shape-masked stay masked; the page unmasks nothing.

  A refused Test, a GET and every other render carry no block and no module.
- **The region** "The graph this sample would make" (`tree-govuk/studio/verify.njk`), above the Entities table:
  - with scripts off, it is the one sentence "The graph needs scripts; the tables below show the same sample.";
  - the drawn part (the zoom buttons, the canvas, the live region) stays `hidden` until the module shows it;
  - a report with nothing to draw has no region;
  - past the size limit (below), the region says the graph is not drawn.
- **The module** `modules/graph/studio-verify.page.ts`, a page entry of the graph module built under its `sigma` allowance. It reads the
  data block strictly and draws with `mountGraph`, read-only. It asks the Conduit nothing, as React's Verify canvas asks nothing. It
  offers `VERIFY_OFFERED_ACTIONS`, which is the saved view's read-only set less the selection walk (Verify has no selection):
  - zoom in and out, and fit, by keys and by buttons;
  - focus starts at the first item;
  - Tab leaves the canvas;
  - Ctrl, Shift and an arrow key walk every item;
  - an arrow key walks along a link, forward and back;
  - the focused item's label, type and links are said in a polite live region.

  Nothing else is offered: no selection, expansion, drag or write.
- **The size (VF18, rule 10):** `GRAPH_LIMIT` is GG2a's measured gate, 50,000 nodes and 250,000 links (held to
  `packages/glass-shared/src/perf/fixture.ts`). A sample's graph past either figure is not drawn, in part or whole (rule 2). A
  10,000-row sample is not assumed small, since one row can make several nodes.
- **The row:** `studio-verify`'s route is `/studio/verify`, and its scenario names VF1 to VF19.

## Scenario VF

Rows **VF12 to VF19** are added after VF11, with a paragraph "**Verify's graph (slice IS5g2).**". **VF8 is restated.** It said the dry
run's nodes and links never reach the page; they now reach it, but only in the data block, re-keyed, and nothing of a node is in the
page's words. Its test in `studio-verify.test.ts` changed with it. The scenario test (`test_govuk_studio_verify_scenario.py`) now:
- knows the new page test;
- has a brief line for each new row;
- **requires the row's route to be `/studio/verify`**; its planted fault is now an empty route.

## Red, then green

Commands run from the worktree's `OspreyFlow_Core`, through `REPO=$PWD/.. bash ~/osprey-d246/d246_ns.sh …`.

- **Red** at `9698cd184`, the tests and rows committed without the code, run on a scratch worktree at that commit
  (`IS5g2_records/red.txt`):
  - vitest: **7 failed** (VF12, VF15, VF16, VF17, VF18, VF19 and the restated VF8), **8 passed** (IS5g1's other rows);
  - pytest: `test_govuk_studio_verify_scenario.py` failed (the row names no VF12 to VF19 and has no route), 13 passed.
- **Green** (`IS5g2_records/checks.txt` and `walks.txt`): see "Checks" below for the figures.
  - Playwright: `keyboard/studio-verify.spec.ts` and `scripts-off/studio-verify.spec.ts` (IS5g1's VF10 and VF11, the seven VF13 cases
    and VF14), with `keyboard/saved-view.spec.ts` and `scripts-off/saved-view.spec.ts` beside them: **25 of 25**.
- **Planted faults at the real call sites** (rule 15; `IS5g2_records/plants.py`, output `plants.txt`). Each changes one thing in the real
  words, page, template, module, build or row, runs that row's case (the Playwright one for VF13 and VF14), and restores the file from
  git. **All 11 red**, and a no-op control stays green:
  - VF12: an uncounted node let in; the node's own id kept; a link to a node not drawn kept.
  - VF8: a node's label said in the page's words.
  - VF15: the module asking the Conduit.
  - VF16: a block drawn whatever the Test answered.
  - VF17: Sigma allowed in every page bundle.
  - VF18: a graph past the gate drawn.
  - VF19: the row without its route.
  - VF13: a node out of the arrow walk's reach.
  - VF14: the drawn part not hidden with scripts off.

## Checks

The brief's list (`IS5g2_records/checks.txt`), run at `c2b90e137`. The one case added after it, VF12's "nothing to draw, no region",
then passed alone.

| Check | Result |
| --- | --- |
| vitest: `studio-verify-graph`, `studio-verify`, `bundleRules`, `saved-view`, `help`, `studio-publish`, `studio-load-rules` | **90 of 90** |
| `no_react_check` | PASS |
| `npm run typecheck` | 0 errors |
| `npm run lint` | 0 errors |
| pytest: the brief's list, with `test_govuk_saved_view_scenario.py` | **984 passed** |
| `ruff check .` | clean |

## Found on the way, and fixed

1. `namedLabel` reads `name` and `title`, not `reference`. The first synthetic orders had a `reference`, so they read as "An Order with
   no name". The sample now names them by `title`.
2. The canvas is the page's last stop, so Tab from it leaves the page rather than reaching another stop. The VF13 case for
   `tab-leaves-the-canvas` proves both halves: Tab takes focus off the canvas, and Shift and Tab come straight back to it and then to
   *Fit to view*.
3. `bundleRules.test.ts` pinned the production build's graph entries to the saved view's and the live graph's. It now holds Verify's as
   well.

## I20, as the brief asked

`test_no_sigma_page_merges_in_the_window.py` (I20's third test) names Verify's graph too. Its finder is generic: any template or server
file that mounts or names a Sigma module while `VERSION_WINDOW.yaml` lists anything. On this branch it lists eight findings
(`IS5g2_records/i20_window.txt`):
- three are this part's: `tree-govuk/studio/verify.njk`, `server/verify.ts` and `server/views/verifyWords.ts`, each naming
  `modules/graph/studio-verify.page.ts`;
- five are the spine's own: the live graph's and the saved view's templates and server files.

It is red until WS4b shuts the window, as the spine's pages are, which is why this part merges after WS4b.

## Files touched

New:
- `apps/pages/modules/graph/studio-verify.page.ts`;
- `apps/pages/test/govuk/studio-verify-graph.test.ts`, `test/govuk/studioVerifyGraphWalk.ts`;
- `process/lanes/v062/away/IS5g2_records/`.

In place:
- `server/verify.ts`, `server/views/verifyWords.ts`, `tree-govuk/studio/verify.njk`;
- `test/govuk/studio-verify.test.ts` (VF8);
- `test/govuk/keyboard/studio-verify.spec.ts` (VF13) and `test/govuk/scripts-off/studio-verify.spec.ts` (VF14);
- `test/server/bundleRules.test.ts` (the graph entries' pin);
- `apps/pages/FUNCTIONS.yaml` (`studio-verify`'s route and ids);
- `spec/08` Scenario VF;
- `tests/glass_trees/test_govuk_studio_verify_scenario.py`.

## Shared lists added to

- `FUNCTIONS.yaml`'s `studio-verify` row: its route and VF12 to VF19.
- `spec/08` Scenario VF.
- `bundleRules.test.ts`'s list of the build's graph entries.
- `pageList.ts` and `routes.yaml` are unchanged: IS5g1 listed the page.

## Built to (a), for the owner to confirm

1. **The brief's question 1 (a): read-only.**
2. **The heading** is the brief's "The graph this sample would make", not React's "The graph this pipeline would produce".
3. **Ids re-keyed in the block**, so no dry-run id reaches the page. The brief said only "the report's nodes and links, in the shape
   `mountGraph` takes".
4. **The selection walk (`ctrl-arrow-cycles-ring`) is not offered**, since Verify has no selection. `focus-establishes-ring` here means
   focus starts at the first item, a ring of one.
5. **Nothing is drawn past GG2a's gate**, in place of a perf run at a sample's size. No new perf spec was written.
6. **No Default twin.** The brief says one is owed; the owner's instruction for this build is the GOV.UK page only.

## Gaps in the tests, and what I could not check

- **The perf budget is not measured at a sample's size**: VF18 proves the bound, not a timing. `test/perf/` was not run.
- **The labels of a masked report** are passed through as the Conduit sends them. No case plants masked values and reads them on the
  canvas.
- **No real Conduit**: the fake's report shape is IS5g1's `verifyReport`. I did not check a real `VerifyReport`'s `nodes` and `edges`
  bodies against `graphOf` beyond `Node`'s and `Edge`'s fields as `packages/schemas/ingest.py` types them.
- **Not run while building**: the whole pages suite and `glass-shared`'s, as the instructions say.
- **Not run here**: `test_govuk_alert_queue_scenario.py`, which is not in the brief's list. It pins 50 FUNCTIONS rows, and the spine
  brings this branch to 53, so it likely fails here as it did on GR1e2's merged base. That would be the merge's, not this part's.

## Of the owner's kind

Nothing touches a key, a secret or who may see or change anything. The Test's right and gates are the Conduit's, unchanged. No decision
record was needed.

## Catch-up, 29 November 2026

Away review session (unit DOC1, `DOC1_UNIT_REPORT.md`). Level with `origin/main` at `7a256e323`.
Tested on `catchup/docs`: `origin/main` + the three drafts branches + `away/GR1e2`, `away/GG3j`, `away/IS5g2` + `catchup/graph`
(GRAPH1's reviewed GG2 stack). Through `~/osprey-d246/d246_ns.sh` at nice 19:

- `OspreyFlow_Build/tests/glass_trees`: 2,185 passed, 24 skipped, 6 failed. The six are the ones GRAPH1 left: the five
  glass-shared guards of Q-GRAPH1-4 (the owner's) and `test_the_real_trees_hold_the_window` (I20, red until WS4b shuts the window).
- `npm test --workspace apps/pages`: 1,787 of 1,792. The five: the two asset-traversal probes, which fail on bare `origin/main` here
  too, and CS61, GV3 and GV19, 5-second timeouts under load that pass alone (51 of 51).
- The GOV.UK Playwright config, every part's keyboard and scripts-off specs (assessment, cases, case brief, document, case history,
  Studio Verify): 44 of 44. `npm run typecheck`, `npm run lint` and the pages build: clean.

Fixed on `catchup/docs`: the merge of `away/IS5g2` (eight glass_trees tests took GS3's general route check, with the cases
history-row check and 54 rows kept; `glassShared.d.ts` kept both sides). The merge of `catchup/graph` (every row-count pin is 54,
`foundation.test.ts`'s included). GW57 now expects the 422 with the figure, since GA1b's 32 kB form reader lets 5,001 lines through
(`a3603639c`).

It waits for WS4b: Verify's graph mounts the Sigma module itself (`studio/verify.njk`, `modules/graph/studio-verify.page.ts`).
