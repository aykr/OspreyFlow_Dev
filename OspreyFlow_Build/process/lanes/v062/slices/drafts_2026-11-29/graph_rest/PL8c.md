# Slice PL8c · PL8 · The panel frame on the first product page: the GOV.UK live graph's side column with its four named panel slots, and `frame-scroll` on that page (a draft)

**Status: a draft, not ruled.** Written 29 November 2026 by an away drafting session (branch `drafts/graph-rest`, read
from `origin/main` at `cb78fbec1` and a snapshot of `away/GG2g4`). No row in `slices.tsv`. **Size S.** **The third PL8
slice**: the owner's 20 November ruling says "PL8 in three slices" and "`frame-scroll.spec.ts` is in scope"
(`process/lanes/v062/RULINGS.md:1059`); PL8a (merged) is the store and PL8b (cut, not built) the frame on a fixture page;
**no record describes the third** (the scout read PL8a, PL8b, `PL8_DRAFT.md` and RULINGS.md). This brief proposes it as
the gap paper reads it: "mounting the frame on GG3's pages and `frame-scroll` on the pages". GOV.UK page only, as this
session's brief asks; the Default tree's mount is not drafted here. **It mounts on GG2e's Sigma page, so it merges after
WS4b.** **It closes the `panel-frames` row only if the owner's P7 gives that row a route** (the gap paper §5: the row has
no page path of its own).

## Why the live page, and why now

PL8b's first host is a test-only page, and "the first product page to mount the frame is GG3a's … or GG3c's"
(`slices/PL8b.md:53-54`). But **GG3a is cut to mount no frame** (`slices/GG3a.md:17-18`), GG3b's reader has none
(`apps/pages/server/document.ts:94-98`), and the parts that need a side column all sit on the live graph page:
GG3d1's `inspector` panel (`slices/GG3d1.md:69-70`), GG4i2's `metrics` (`slices/GG4i2.md:60`), GG4i3's and GG4i1's
neighbours. The gap paper's stream G2 "runs after G's GG2f1, not beside it, **unless PL8b gives the live page a panel
slot that each panel fills without editing the page**" (`GOVUK_GAP.md` §7). PL8c is that slot: once it lands, GG3d1,
GG4i2, GG4i3 and GG3d3 each fill their own panel module and stop editing the live page's template.

## What it builds

1. **PL8b's frame partial mounted on `/cases/graph?case=…`** (GG2e1's page): a side column holding the four side panels
   in their default order, `inspector`, `metrics`, `query-builder`, `connections` (`SIDE_PANEL_IDS`,
   `packages/glass-shared/src/layout/panelOrder.ts:14`), each **an empty, named slot** that says "Nothing to show here
   yet." until a part fills it, and the canvas and the playback bar (GG3i) in the main area.
2. **One registration point for a panel's contents**: a part fills a slot by adding one line to an append-only list
   (`modules/graph/panels.ts`: the panel id and the module that fills it), joined to `test_page_lists_merge.py`'s union
   lists, so two G2 parts landing the same week do not conflict.
3. **Scripts off**: every panel open at its default size and order with no control (PL8b's rule, the owner's ruling 3 of
   24 November); the live page's parity sentence and saved views unchanged.
4. **`frame-scroll` on this page**: the pages' `frame-scroll` case (PL8b proposes one on the fixture page, `PL8b.md:51`)
   run here too, on a product page with a real canvas: the side column scrolls on its own, the canvas does not move,
   and the page does not scroll behind a focused panel (the workspace's `apps/workspace/keyboard/frame-scroll.spec.ts`
   as the model, untouched).
5. **The ten `PANEL_FRAME_ACTIONS` cases** (PL8b's) re-run on this page, with `assertAllCovered`; I7a's table's row for
   that registry names the live page too.

## What it does not build

The frame itself (PL8b); any panel's contents (GG3d1, GG4i2, GG4i3, GG3d3 and the rest); the Default tree's mount; the
pages keyboard runner's CI job (`apps/pages/keyboard/ci-wiring.patch` is a diff to `ci.yml`, the owner's, untouched);
any Conduit change.

## What exists today (re-read; lines move)

- **PL8a** (merged): `createPanelFrameStore(options)` (`packages/glass-shared/src/layout/panelFrameStore.ts:328`), the
  store (`getState`, `subscribe`, `actions`, `destroy`, :233-239), the ten actions and `toggleDetails`, `fitToWindow`
  (:209-231).
- **PL8b** (cut, row 151 of `slices.tsv`, not built): one partial per tree, `modules/panel-frame.ts`, `setFrameSize` as
  the only CSSOM write, the ten cases on a fixture page (`slices/PL8b.md:42-63`).
- **The function row:** `apps/pages/FUNCTIONS.yaml` `panel-frames` (`route: ""`, planned).

## Acceptance (red before, green after)

Scenario **GW**'s side-column rows, written first, after its last; `apps/pages/test/govuk/live-frame.spec.ts`
(Playwright, both browsers) and PL8b's `apps/pages/keyboard/panel-frames.spec.ts` gaining the live page as a host.

| # | Case | Expected | The planted fault that shows it red (rule 15) |
| --- | --- | --- | --- |
| 1 | The live page with scripts on | four slots in `SIDE_PANEL_IDS`' order, each named, each "Nothing to show here yet." | a slot missing from the partial's call |
| 2 | Scripts off | the four panels open, default size and order, **no control in the markup** | a control written by the server |
| 3 | A slot filled through `panels.ts` (a test-only filler) | its content in the slot; the live page's template unchanged | a filler that edits the template |
| 4 | Two fillers for one slot | refused at build (the list's test) | the second silently winning |
| 5 | `frame-scroll` | the side column scrolls alone; the canvas does not move; a focused panel is not hidden behind the page's scroll | the page's own scroll taking over |
| 6 | The ten panel actions on this page | each by keys alone; `assertAllCovered("PANEL_FRAME_ACTIONS", …)` | one action's case removed |
| 7 | A stored order from another tree or an old build | read as the store reads it (an unknown id dropped, a missing one appended) | a stored order trusted whole |
| 8 | **Access control:** none of its own | the frame makes no request and reads only this browser's storage; the live page's own rule-4 cases (GG2e1's) stay green and unchanged | a request made by the frame |
| 9 | No `style` attribute | `findInlineStyle` green | a size written as a `style` |

## Where its scenario goes

Scenario GW after its last row.

## Files it edits in place, and the append-only lists it adds to

- In place: GG2e1's `tree-govuk/live-graph.njk` and `server/liveGraph.ts` (the partial's call, once); PL8b's
  `keyboard/panel-frames.spec.ts` (the host list).
- New: `modules/graph/panels.ts` (the append-only list), `live-frame.spec.ts`.
- Append-only: GW's ids; I7a's table; `test_page_lists_merge.py`'s lists gain `panels.ts` (one line, the conductor's
  word, rule 5).

## What it waits for

**PL8b** (the frame); GG2e1 (the page); I7a; **merges after WS4b**. **Every G2 part that fills a side panel (GG3d1,
GG4i2, GG4i3, GG3d3) is proposed to wait for it** (a conductor's edit to their `after` at cutting).

## Questions for the owner

**F1 · Is this the third PL8 slice you meant?** Your ruling names three and no record describes the third.
- **(a) Recommended: yes**, the frame on the first product page (the live graph) with `frame-scroll` there, as above.
- (b) Something else you had in mind: say what, and this brief is redrawn.

**F2 · How the `panel-frames` row closes** (the gap paper's P7, §5; it has no page path).
- **(a) Recommended: the row's route is the live graph's** (`/cases/graph`), written by this part: the frame's function
  is whole once it is on the page that has panels.
- (b) A "wiring" line in `PARITY_EXCEPTIONS.yaml` (your file): this session writes no diff to it.

## Checks

The pages list below, with the live graph scenario test; PL8b's keyboard runner (`npm exec --workspace apps/pages --
playwright test --config keyboard/playwright.config.ts panel-frames.spec.ts`).

## Proposed slices.tsv row

```tsv
PL8c	PL8	The panel frame on the first product page: the GOV.UK live graph's side column with its four named slots (inspector, metrics, query-builder, connections) filled through one append-only list, frame-scroll and the ten panel actions on that page; merges after WS4b; the owner's F1 and F2 (the third PL8 slice of the 20 November ruling; draft drafts_2026-11-29/graph_rest)	PL8b,GG2e1,I7a,WS4b	2	lane/slice-PL8c	full	OspreyFlow_Core/apps/pages/test/govuk/live-frame.spec.ts,OspreyFlow_Core/apps/pages/keyboard/panel-frames.spec.ts	cd OspreyFlow_Core && npm exec --workspace apps/pages -- playwright test --config test/govuk/playwright.config.ts test/govuk/live-frame.spec.ts && npm exec --workspace apps/pages -- playwright test --config keyboard/playwright.config.ts panel-frames.spec.ts	cd OspreyFlow_Core && npm test --workspace apps/pages && npm test --workspace packages/glass-shared && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && node scripts/version_isolation_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/PL8c uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py ../OspreyFlow_Build/tests/test_doc_citations_check.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_live_graph_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_panel_frame_spec_table.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/PL8c uv run --frozen ruff check .
```
