# Slice AE3 · R7 · Exporting the chart, a marked picture of the drawn graph, from the case's live graph page with scripts on; the `assessment-export` row closed (a draft)

**Status: a draft, not ruled.** Written on 29 November 2026 by an away drafting session on the server's build account
(worktree `~/away-dthemes`, branch `drafts/themes-assess`, cut at `cb78fbec1`), under D295 and D297. No row in
`slices.tsv`. **Re-read every citation before cutting.** **Size S.** The gap paper's AE3 (§3.3: "chart export (a picture
of the drawn graph), S; after GG2e1 and WS4b; Canvas yes. **AE3 closes the row**"). **GOV.UK page only.**

- **Build id:** R7. **Dial setting:** balanced. **Rounds limit:** 2.
- **After:** AE2 (the export's words and the blocked and override forms, which this part reuses), **GG2e1** (the live graph
  page `/cases/graph?case=…`, its module and its store: `slices/GG2e1.md`) and **WS4b**. **It draws with Sigma, so by
  ADR-152 decision 9 it may be written early and merges only after WS4b** (`spec/06_DECISIONS.md` about :41091-41116).
  It adds to GG2e's live page, so the conductor places it in stream G2's turn, after GG2f1 (the gap paper §7: "runs
  after G's GG2f1, not beside it").
- **No Conduit change.** **Canvas: yes.**

## What

On the live graph page, with scripts on:

1. ***Export the chart***, a button in the page's own toolbar region (GG2e's), opening AE2's export words in a GOV.UK
   panel of the page: no new page and no new row.
2. **The gate first**, as React does (`apps/workspace/src/export/ExportPanel.tsx:130-171`, :185-213): the module sends one
   `POST /v1/investigations/{id}/export` through the page service's forwarder (`X-CSRF-Token`, `server/forward.ts`; the
   bearer added on the server), `artefact_kind: "chart"`, **the items built from the module's own store exactly as the
   stream sent them** (GG2c's store, `packages/glass-shared/src/workingset/store.ts`; React's `selectionItems`,
   `ExportPanel.tsx:81-93`): every node and link with its handling unaltered (AE2's AS22, for the same reason:
   `services/api/export.py:20-34`).
3. **Only once the gate has cleared it**, the picture: `toBlob` from `@sigma/export-image` over the page's live Sigma
   renderer, the visible watermark composited on, then the machine-readable mark embedded as PNG text chunks, as React's
   `captureChartImage` does (`chartExport.ts`, header :1-25), downloaded as `osprey-chart-<case>-<stamp>.png`
   (`artefactFilename`, `ExportPanel.tsx:105-111`).
   - **The pure half moves to `packages/glass-shared`**: `chartMarkFields`, `embedChartMark`, `chartWatermarkText`
     (`chartExport.ts`) and `embedPngTextChunks` (`export/pngMark.ts`), with their tests; React imports them back,
     behaviour unchanged (the Admin drafts' convention 5).
   - **The capture stays with the drawing:** a `captureChartImage` in `apps/pages/modules/graph` (glass-shared imports no
     `sigma` or `@sigma/*`: I13), with `@sigma/export-image` added to `apps/pages` at the version the workspace resolves
     after WS4b (I20: `scripts/same_drawing_versions_check.mjs`; the workspace pins `^3.0.0` today,
     `apps/workspace/package.json:25`, and WS4b moves it with Sigma 4).
4. **Blocked** (`export_blocked`, `override_required`): AE2's list and words, and the override's two fields for a holder of
   `export_override` only; the module re-sends with them.
5. **Scripts off** the page already says, in GG2e1's words, that the live graph needs scripts (its parity line,
   `GG2e1_PARITY_LINE.diff`, class `scripts-off-live-working-set`): the chart is a picture of that drawing, so it has no
   scripts-off form (question 1).
6. **The row closes**: `assessment-export`' `route: "/cases/assessment"` (AE1's page, where the judgements and the
   subgraph and report export live, and which links to the live page for the chart).

## What exists today (read at `cb78fbec1`)

- React captures the chart from its live Sigma renderer (`App.tsx:3099-3106` → `canvas/GlassCanvas.tsx:2242` →
  `export/chartExport.ts:69-73`, a dynamic import of `@sigma/export-image` and `toBlob(sigma, { format: "png" })`), only
  after the gate's call has cleared the selection.
- **The real capture cannot run in vitest** ("`captureChartImage` cannot be exercised in this project's own vitest
  environment", `chartExport.ts:11-19`): it needs a browser with WebGL. Only the pure half is unit-tested
  (`chartExport.test.ts`, `pngMark.test.ts`).
- `apps/pages` has no `@sigma/export-image` (its `package.json`), and the live graph page does not exist on main (GG2e1, cut,
  merges after WS4b).

## Questions (the proposal first)

1. **(owner) The chart with scripts off.** (a) **Covered by GG2e1's parity line** if its words, which the owner wrote, cover
   a picture of the live drawing; the conductor checks the applied words. If they do not, (b) **one more line in the same
   class for "the chart, a picture of the drawn graph"**, as a diff for the owner with its sha256 (the owner's rule of 28
   November, about 18:45), not written here.
2. **The capture's home.** (a) **`apps/pages/modules/graph`**, beside the renderer it reads (I13 keeps `sigma` out of
   glass-shared); the pure mark code shared. (b) A copy of React's whole file in the pages: not proposed (two marks that
   could drift).
3. **What the picture shows.** (a) **The canvas as drawn at the moment of export**, as React's does: what the person's
   projection holds and nothing else.

## Round 1's steps

1. AS's chart rows in place after AE2's; the `assessment-export` row's route (the last step).
2. The tests red on GG2e1's and AE2's tips.
3. The pure mark code's move (React's tests unchanged and run); the module's button, gate call, capture, download and
   blocked words; `@sigma/export-image` added at the workspace's resolved version.
4. `keyboard/live-graph.spec.ts` (GG2e1's) gains the export's steps (rule 13).
5. Run the checks; report the browser spec's record (machine, browser, three runs), as GG2a's budget records are made.

## Acceptance test

`OspreyFlow_Core/apps/pages/test/govuk/chart-export.test.ts` (new, the module's logic against a fake renderer and the
fixture's gate), `apps/pages/test/govuk/chart-export.spec.ts` (new, Playwright, run by `npm run test:govuk --workspace apps/pages`, as GG2b's `saved-view.spec.ts` is: the real page, real Sigma, real
`@sigma/export-image`, a synthetic stream fixture), and `test_govuk_assessment_scenario.py` (AS's rows, the row's route).

| # | Case | Expected | The planted fault that shows it red |
| --- | --- | --- | --- |
| AS33 | **Access control, two readers** of different clearance on the same case, each with their own stream (the leak test's world) | each `POST`'s `items` are exactly that reader's store; each picture is drawn from that reader's canvas | the items built once for the case and reused |
| AS34 | **Access control, handling as received** | each item's handling byte for byte as the stream sent it | a link's handling defaulted |
| AS35 | **Access control, no right:** a reader without `export`, or below the editor gate | the button not drawn; a forged call refused by the route and said in AE2's words; no picture captured | the picture captured before the gate's answer |
| AS36 | The gate refuses (`export_blocked`) | the items named in AE2's words; **no capture is made** (the fake renderer counts `toBlob` calls: zero) | the capture made first and discarded |
| AS37 | `override_required`, a holder of `export_override`, then without | AE2's AS27 and AS28 | — |
| AS38 | The mark | the watermark's text is `chartWatermarkText(mark)` and the PNG's text chunks are `chartMarkFields(mark)` (read back from the downloaded bytes) | the mark embedded from the page's own fields, not the route's |
| AS39 | **The real capture** (the browser spec, rule 15: the real dependency, not a fake): the page at a small synthetic stream | a PNG of non-zero size whose chunks carry the mark, downloaded once per accepted export | a fake `toBlob` in the browser spec |
| AS40 | Versions (I20) | `@sigma/export-image` resolves to the same version in both workspaces | the pages pinning another version with nothing in `VERSION_WINDOW.yaml` |
| AS41 | Keyboard (rule 13): the button reached and the export completed by keyboard, scripts on | as listed in the spec | the button outside the tab order |
| AS42 | The row | `assessment-export` with route `/cases/assessment`, listed in `routes.yaml`; the tree's parity test reads the row as having its page | the route written by an earlier part |

## Checks

GG2e1's list (with `node scripts/same_drawing_versions_check.mjs` and `node scripts/version_isolation_check.mjs`), AE2's
list, and the browser spec run by hand with its record until `test/govuk/ci-wiring.patch` is applied.

## Where its scenario goes

**Scenario AS's rows, in place after AE2's** (AS33 to AS42).

## Files it edits in place

GG2e1's live page module and template (the button and the panel: stream G2's file, one part at a time);
`apps/pages/package.json` and the lock file (one dependency); `apps/workspace/src/export/chartExport.ts` and `pngMark.ts`
(the pure half moved); `FUNCTIONS.yaml`'s `assessment-export` row (its route).

## Out of scope

A chart with scripts off (question 1); a chart of a saved view (GG2b's page; not React's function); any Conduit change.

## Proposed slices.tsv row

```tsv
AE3	R7	Exporting the chart from the live graph page with scripts on: the gate first with the store's items as received, then the marked PNG captured from the live Sigma renderer by @sigma/export-image (the mark's pure code moved to glass-shared); the assessment-export row closed at /cases/assessment; merges after WS4b (decision 9) (D295, D297; draft drafts_2026-11-29/themes_assess)	AE2,GG2e1	2	lane/slice-AE3	full	OspreyFlow_Core/apps/pages/test/govuk/chart-export.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_assessment_scenario.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/chart-export.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/AE3 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_assessment_scenario.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm test --workspace packages/glass-shared && npm exec --workspace apps/workspace -- vitest run src/export && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && node scripts/version_isolation_check.mjs && node scripts/same_drawing_versions_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/AE3 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_assessment_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_same_drawing_versions.py ../OspreyFlow_Build/tests/glass_trees/test_version_isolation_check.py ../OspreyFlow_Build/tests/glass_trees/test_no_sigma_page_merges_in_the_window.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/AE3 uv run --frozen ruff check .
```
