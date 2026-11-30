# AE3 away report: exporting the chart from the case's live graph page, scripts on

**Branch** `away/AE3` in `~/away-misc`, made from `origin/main` (`9e7f1cfc2`), with `away/AE2` and then `away/GG2g4` merged in first (the
owner's exception; `71c2f9a36`, two conflicts resolved by keeping both sides: `server/types/glassShared.d.ts`, both sides' declarations;
`test_functions_yaml.py`'s `KNOWN_WITHOUT_SCENARIO`, both sides' removals). Built by the away build session of 29 November 2026 on the
server's build account, alone. Brief: `drafts/themes-assess:…/drafts_2026-11-29/themes_assess/AE3.md`. One round. No Conduit change.
Nothing pushed or merged; `main` untouched. Every test ran through `REPO=~/away-misc bash ~/osprey-d246/d246_ns.sh` at nice 19.
**It draws with Sigma, so it merges only after WS4b** (decision 9), as the brief says.

## For the owner first: E-3 (a), the chart with scripts off

The owner's answer was (a): covered by GG2e1's parity line *if its words cover a picture of the live drawing*. The line's words
(`slices/drafts_2026-11-28/GG2e1_PARITY_LINE.diff`, class `scripts-off-live-working-set`):

> "The live working set reaches a page only through the delta stream, which needs a script. With scripts off the live graph page says
> so in words and links to each of the case's saved views, each of which is drawn as tables; every task of reading the graph can still
> be done there."

**In my reading they do not cover it.** The line's promise is that "every task of *reading* the graph can still be done" at the saved
views' pages. Exporting a chart is not a task of reading the graph, and no saved view page exports a chart (the brief's own out of
scope: "a chart of a saved view (GG2b's page; not React's function)"). So, as (a) itself provides, I took (b): **one more sentence in the
same line, as a diff for the owner, not written to his file**: `AE3_PARITY_LINE.diff` beside this report,
sha256 `6c9cfc7d1f561767318ad31c7f850676f01287ccd0cbe885d8b3483b5bd4c071`. It applies on top of GG2e1's line (checked with
`git apply --check` against the file as `e60d5f9` left it); its day is left for the owner. **Note: GG2e1's line itself is not on main**
(applied as `e60d5f9`, reverted as `df53237`, RULINGS 28 November about 22:10), so neither line is in the file today.

## What was built

- **The pure half moved to `packages/glass-shared`** (the Admin drafts' convention 5): `src/export/chartMark.ts` (`chartMarkFields`,
  `embedChartMark`, `chartWatermarkText`, unchanged) and `src/export/pngMark.ts` (`embedPngTextChunks`, `readPngTextChunks`, moved by
  `git mv`, unchanged), both exported from `index.ts`, with their tests (`chartMark.test.ts` adds one case for the watermark's line). React
  imports them back: `apps/workspace/src/export/pngMark.ts` is now a re-export, and `chartExport.ts` keeps `captureChartImage` and
  re-exports the three. React's own tests ran unchanged: `vitest run src/export` 34 passed, the same count as AE2's.
- **The capture stays with the drawing**: `apps/pages/modules/graph/liveChartCapture.ts`, `captureChartImage(renderer, mark, look)`,
  React's steps (`toBlob` over the page's live Sigma renderer, the watermark composited on an `OffscreenCanvas`, the mark embedded), with
  `@sigma/export-image` imported when a chart is captured (as React does: `sigma`'s module needs WebGL). Its ink and ground are the
  design's tokens read from the page (`--text-primary`, `--surface-sunken`), not React's `rgba(0, 0, 0, 0.75)` and transparent: no colour
  outside the tokens. The browser's parts can be given (`CaptureParts`) so the compositing runs in vitest with a fake renderer.
- **The logic**: `modules/graph/liveChart.ts`. `chartItemsOf(store)` builds React's `selectionItems` from this reader's own store, every
  node then every link, each `handling` the very object the stream sent, labelled "Type: label" / "TYPE edge" by the page's own label.
  `exportChart` is **the gate first**: the threshold (`GET …/resolution/threshold`), then one `POST …/export` through the forwarder
  (`X-CSRF-Token`; the bearer added on the server) with `artefact_kind: "chart"`, the items, `judgement_ids: []` and the threshold, and
  the override's two fields only from the override; **only on a `200`** is the picture captured, from the route's own `mark`, and
  downloaded as `artefactFilename("chart", mark)`. `export_blocked` / `override_required` are AE2's `blockedOf` and words; the override's
  fields are AE2's limits and words, checked before anything is sent; the Editor gate's 403 says AE2's "Only an editor of this case can
  export."; no right, no level or another unit (403/404, of the export or of the threshold) says "You cannot export from this case.".
- **The page**: *Export the chart* in the live page's toolbar (after the zoom group), drawn `hidden` on the server and shown only to a
  holder of `export` (from `GET /v1/me/rights`) at Editor (the level GG2f1a's expansion reads); a dialog panel of the page
  (`#live-graph-export`, no new page): the lede, *Export*, *Cancel*, the blocked list, the override's *Justification*, *Originator
  reference* and *Export with override* for a holder of `export_override` alone, a status line; Escape gives the focus back.
  `data-charts-exported` counts accepted exports on the canvas. The words are `liveGraphWords.ts`'s (`LIVE_WORDS`, `CHART_WORDS`).
- **`@sigma/export-image` 4.0.0** added to `apps/pages` (exact, a dev dependency as `sigma` is: bundled), the version the workspace
  resolves after WS4b (`away/WS4b`'s lock: 4.0.0, peer `sigma ^4.0.0`); the workspace resolves 3.0.0 today, so
  `VERSION_WINDOW.yaml` gains one entry (`@sigma/export-image`, 3.0.0 / 4.0.0, opened 2026-11-29), which WS4b closes. `apps/pages/scripts/assets.mjs`'s
  graph allowance names `@sigma/export-image` by its package name (a scoped name may now be allowed alone, without its whole scope), and
  `bundleRules.test.ts` holds it; `@sigma/node-border` is still refused in the graph bundle (its case unchanged, green).
- **The row closes**: `assessment-export`'s `route: "/cases/assessment"` and its scenario AS33 to AS42; Scenario AS gains *The chart*
  paragraph and the ten rows.
- **The fixture** `test/govuk/chartConduit.ts` (rule 15): the export and threshold routes refusing in the real order (bearer; `export` /
  `investigate` 403; the case's gate 404; the Editor gate 403; FastAPI's body check 422; the override's right 403; no items 500; the gate:
  a node judged by its marking read afresh, a link by its handling as submitted, consult items `override_required`), a ledger, and an
  `exported_at` of its own so a page writing its own mark is seen. Wired into `liveGraphServer.ts` for the browser specs.

## Red, then green (from `OspreyFlow_Core`)

- Scenario and the mark's tests first (`16c7923cf`), then the page test and its gate (`927cdfe11`); the build `60ff676b2`; the keyboard cases and records `72d087c6a`; the routed-rows pins `fd210e975`.
- **Red** (`AE3_records/red.sh`, which set the build aside and put it back; `AE3_records/red-1.txt`):
  `vitest run test/govuk/chart-export.test.ts` → failed suite (`Cannot find module '../../modules/graph/liveChart.js'`); glass-shared's
  `chartMark.test.ts` and `pngMark.test.ts` → 2 failed suites (no `./pngMark`).
- **The first green run found a fault**: AS35 was red against my first build: a reader with no level on the case was told "could not be
  made just now", because the threshold's 404 came first and was read as a failure. Fixed: a 403/404 of the threshold says "You cannot
  export from this case." and nothing more is asked.
- **Green**: `vitest run test/govuk/chart-export.test.ts` 10 passed; the browser spec `chart-export.spec.ts` 4 passed; the keyboard
  cases `keyboard/live-graph.spec.ts -g AS41` 2 passed; `test_govuk_assessment_scenario.py` 48 passed.
- **Planted faults, each at the real call site** (`AE3_records/plants.py`, `plants.txt`): all ten red — AS33 the items cached for the
  case; AS34 a link's handling defaulted; AS35/AS36 the picture captured before the gate's answer (red at AS33, AS35, AS36, AS37, AS38);
  AS38 the mark's `exported_at` the page's own; AS39 an init script in the browser spec; AS40 the window's entry removed; AS41 the button
  given `tabindex="-1"` (red in the page test and in the keyboard walk); AS42 the row's route emptied; and in the browser, the capture
  with no mark embedded (red at AS39's chunk check). AS40's test also plants its own red (the check run on a copy of the tree without the
  window's entry: FAIL naming the library).
- **The browser spec's record** (`AE3_records/browser-record.txt`): this server (Linux 6.8.0 x86_64, 16 cores, 64 GB), Chromium through
  Playwright 1.64.1 in the D246 namespace, `chart-export.spec.ts --repeat-each=3`: 12 passed, three runs of each of the four cases. The
  downloaded PNG is read back from disk: its signature, a size over 1,000 bytes, and its text chunks equal to `chartMarkFields` of the
  route's mark.

## Checks (`AE3_records/checks.sh`, `checks.txt`)

| Check | Result |
| --- | --- |
| `npm test --workspace apps/pages` (TMPDIR outside a dot folder, as GG2g4's run) | 1,410 passed, 3 failed: CS61, GV3, GV19, each vitest's 5 s timeout under the full parallel run; run alone, those three files 51 passed. Not AE3's files (AE2 saw CS61 do the same). |
| `npm test --workspace packages/glass-shared` | 534 passed |
| `vitest run src/export` (workspace) | 34 passed |
| `npm run lint`, `npm run typecheck` | clean (after one fix: a spec's readers typed) |
| `no_react_check`, `version_isolation_check`, `same_drawing_versions_check` | PASS ×3 |
| Playwright: `chart-export.spec.ts`, `keyboard/live-graph.spec.ts`, `live-graph.spec.ts`, `live-graph-suppression.spec.ts` | 73 passed |
| `npm run test:csp -- live-graph.spec.ts` | 1 passed |
| The brief's pytest list (+ `test_govuk_live_graph_scenario.py`) | 316 passed, 1 failed: `test_no_sigma_page_merges_in_the_window` (below) |
| The six scenario tests whose routed-rows pin AE3 edited | 296 passed, 11 failed, all `test_govuk_boards_scenario.py`'s BD8 citation (below) |
| `ruff check .` | clean |

**Two failures that are not AE3's, both on the merged base before AE3's first commit:**
1. `test_no_sigma_page_merges_in_the_window::test_the_real_trees_hold_the_window`: the window is open (`sigma`), and the saved view and
   live graph templates already mount the Sigma module (GG2b, GG2e1). It is the decision 9 gate that says these pages merge after WS4b;
   AE3 adds no mount. It goes green when WS4b closes the window.
2. `test_govuk_boards_scenario.py` (BD8): it cites `ViewOverCapDialog.tsx` for "against a limit of", which `away/GG2g4` removed from that
   file and main still has (`git show away/GG2g4:…/ViewOverCapDialog.tsx | grep -c` → 0; origin/main → 1). A conflict between GG2g4 and
   main's boards scenario, for whoever merges GG2g4.

## Files touched

New: `packages/glass-shared/src/export/chartMark.ts`, `chartMark.test.ts`, `pngMark.test.ts`; `apps/pages/modules/graph/liveChart.ts`,
`liveChartCapture.ts`; `apps/pages/test/govuk/chart-export.test.ts`, `chart-export.spec.ts`, `chartConduit.ts`.
Moved: `apps/workspace/src/export/pngMark.ts` → `packages/glass-shared/src/export/pngMark.ts` (the workspace file now re-exports).
Edited: `packages/glass-shared/src/index.ts` (two `export *`), `apps/workspace/src/export/chartExport.ts` (the pure half imported back),
`apps/pages/modules/graph/live-graph.page.ts`, `tree-govuk/live-graph.njk`, `server/views/liveGraphWords.ts`, `apps/pages/scripts/assets.mjs`,
`package.json` and `package-lock.json` (one dependency), `VERSION_WINDOW.yaml`, `FUNCTIONS.yaml`, `test/govuk/liveGraphServer.ts`,
`test/govuk/keyboard/live-graph.spec.ts`, `test/server/bundleRules.test.ts`; `spec/08_ACCEPTANCE_SCENARIOS.md` (Scenario AS);
`OspreyFlow_Build/tests/glass_trees/test_govuk_assessment_scenario.py`, `test_tree_parity.py`, and the routed-rows pin in
`test_govuk_{cases,pack_trends,document,boards,help,admin_people}_scenario.py`.

## Shared lists added to

`FUNCTIONS.yaml`'s `assessment-export` row (its route and AS33 to AS42); `VERSION_WINDOW.yaml` (one entry, for WS4b to close);
`apps/pages/scripts/assets.mjs`'s `DRAWING_MODULES.graph` (`@sigma/export-image`); `packages/glass-shared/src/index.ts` (two exports); the
routed-rows pin in six other pages' scenario tests (now `/cases/assessment`, `/help`, `/reports`) and `test_tree_parity.py`'s.
No route or page-list line (the same page).

## Built to (a), for the owner to confirm

- Q2 (the capture's home): `apps/pages/modules/graph`, beside the renderer; the pure mark code shared. Built to (a).
- Q3 (what the picture shows): the canvas as drawn at the moment of export, as React's does. Built to (a). (Legend folds, a hidden link
  type and folded groups are drawn as the canvas draws them; Sigma's own `toBlob` renders a temporary renderer with the live one's
  settings and camera.)
- Not in the brief, built to the nearest proposal: the picture's ground and the watermark's ink are the design's tokens (React's file has
  a colour of its own); a reader with no level gets "You cannot export from this case." (one sentence for every refusal that is not the
  Editor gate's, since the panel cannot show the 404 page).

## Anything of the owner's kind

- The parity sentence (`AE3_PARITY_LINE.diff`, above), and GG2e1's line, which is not on main.
- **The live Matrix covers the toolbar for a pointer.** `.matrix-view` in `packages/design/primitives.css` is `position: absolute; inset:
  0`, so on the live graph page the Matrix's section lies over the region and a mouse click on *Export the chart* (or on *Zoom in*)
  lands on a Matrix cell; Playwright says so ("`<th scope="row">` … intercepts pointer events"). Keyboard use is unaffected and every
  spec here presses by keys. A layout fault of GG2e2's page, found here and not restyled here (a stranger's file and a look question).
- The routed-rows pin was in six other pages' scenario tests, so closing one row edited six files: the very thing `test_route_pins.py`
  exists to prevent. A later part could make each check only its own row.

## What I could not check

- Firefox and WebKit (Chromium only). The Conduit's own export tests need the live stores, as AE2 found; no Conduit file was changed.
- The picture's pixels are not compared with anything: the spec proves a real PNG of real size with the mark, not what it shows.
- The page after WS4b: the workspace still resolves `@sigma/export-image` 3.0.0 and `sigma` 3 here, so the window lists the difference.

## Catch-up, 29 November 2026

Run on 30 November 2026 by the ASM1 review (restarted after the earlier session was killed by the memory limit), on
`catchup/assess3`, with `catchup/docs` (DOC1: AE1, AE2 and the rest) and `away/AE3` merged in. **Level with origin/main `8c645190e`**
(merged at `ed11c46cb`). Every run through `d246_ns.sh` at nice 19; pytest at three workers.

- **Tests:** all of `OspreyFlow_Build/tests/glass_trees` 2,682 passed, 24 skipped; `npm test --workspace apps/pages` 2,335 passed
  (138 files; the two asset-traversal probes need a `TMPDIR` outside a dot folder, as before); `packages/glass-shared` 571 passed;
  the workspace's `src/export` 34 passed; root `typecheck` and `lint` clean; `ruff check .` clean; `no_react_check`,
  `version_isolation_check`, `same_drawing_versions_check` PASS; `test_ui_words_check.py`, `test_copy_says_no_client.py`,
  `test_core_stands_alone.py` green; Playwright (Chromium) `chart-export.spec.ts`, `keyboard/live-graph.spec.ts`, `live-graph.spec.ts`,
  `live-graph-suppression.spec.ts` 83 passed; the CSP live-graph case passed on Chromium (WebKit cannot launch on this server).
- **Fixed** (merge faults, none in AE3's own code): the earlier session's `73433e9e0` and `a035d6ac3`; then `ed11c46cb` (the merge:
  spec/08 with main's PK and Published-packs PB first and the branch's sections after, bundle/studio `01d185580`'s test changes for
  the two PB and CN sections, every FUNCTIONS count 62), `5d0f983ad` (`/cases/timeline` listed twice again), `6260d1cdb` (IS2d's
  id-to-path map and GR3c's set of served paths both wrote `app.locals.pagePaths`; every Studio frame page answered 500).
- `VERSION_WINDOW.yaml` is closed (`windows: []`, WS4b on main): the window entry this part opened is gone, and
  `test_no_sigma_page_merges_in_the_window` is green. The BD8 citation failure this report named is green too.
