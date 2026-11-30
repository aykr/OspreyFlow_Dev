# Slice GG3h · GG3 · The timeline's window as a `GET` form on the GOV.UK timeline page, carried to the live graph, where *Select what is lit* replaces the selection with it (a draft)

**Status: a draft, not ruled.** Written 29 November 2026 by an away drafting session (branch `drafts/graph-rest`, read
from `origin/main` at `cb78fbec1` and snapshots of `away/GG3c`, the timeline page built away, and `away/GG2g4`). No row
in `slices.tsv`. **Size S to M.** Two halves, as the gap paper names them: the window form on GG3c's page (no script,
no Sigma) and the lit half on GG2e's live page (scripts on, Sigma). **The row merges after WS4b** for the lit half; if
the conductor wants the form half earlier, it splits cleanly as GG3h1 (form) and GG3h2 (lit) at cutting.

## What it builds

1. **The window on the timeline page** (`/cases/timeline?case=…`, GG3c's): a `GET` form, *Show a window of dates*, two
   GOV.UK date inputs (from, to) and *Show*, with *Show the whole case* to clear it. The address gains `&from=…&to=…`
   (ISO dates), and **both** of GG3c's reads (`view=time` and `view=week`) send it as the filter's `window`
   (`EventFilter.window: Interval {valid_from, valid_to}`, `packages/schemas/analytics.py:194`,
   `packages/schemas/domain.py:548-550`), so the counts are of that window alone, said in words above the chart ("From
   3 March 2026 to 9 March 2026"). This is the workspace's brush (`apps/workspace/src/timeline/Timeline.tsx:422-429`,
   `brushEnd` :481-499) as a form, and *Set exact dates* (`set-exact-dates-reveals-the-date-boxes`,
   `packages/glass-shared/src/keyboard/actionRegistry.ts:324`).
2. **A link from the window to the live graph**: *Light these dates on the graph*, `/cases/graph?case=…&from=…&to=…`.
3. **The lit half, on the live page with scripts on**: given a window in its address, the module asks `POST
   /v1/analytics/first-seen` with the case and the window (`app.py:10125-10149`, the case's Viewer gate,
   `FirstSeenRequest {filter}`, `analytics.py:377-382`) through the forwarder, as the workspace's `readLit` does
   (`apps/workspace/src/crossfilter/selectLit.ts:19`, moved to `glass-shared` as plain code: I11), and dims what is not
   lit. The page says "Lit: first seen from ‹from› to ‹to›." and offers:
   - ***Select what is lit*** (`select-what-is-lit-then-save-as-a-view-by-keyboard`, :146): replaces the selection with
     the lit nodes (GG2g1's selection), from which GG2g1's *Save as a view* keeps only that slice;
   - ***Undo*** (`undo-select-what-is-lit-by-keyboard`, :147, and `undo-select-what-is-lit-from-the-selections-menu`,
     :142): gives the earlier selection back, once;
   - an answer that arrives after the reader changed the selection is dropped and said, as the workspace does
     (`GlassCanvas.tsx:3428-3433`, `LIT_ANSWER_LATE`).
4. **The three ids** leave the spine's `NOT_OFFERED_LIVE_ACTIONS`, where they are given to GG2g4
   (`modules/graph/liveActions.ts`), which built without them, and GG3c declined them (`slices/GG3c.md:67-69`). I7a's
   table gains them.

## What it does not build

Playback and the graph's emergence (GG3i); a second case's track (`overlay-another-case-reveals-its-box`: listed
`unowned` in I7a's table, to the backlog); the weekday map's own window (ADR-130's entries, :330-333, GG3c's); any
Conduit change.

## What exists today (re-read; lines move)

- **The histogram** (`POST /v1/analytics/histogram`, `app.py:10071-10094`): `INVESTIGATE`; the case gate
  `_case_event_filter` (:10050-10064, Viewer, which drops `inherited`); audited. `HistogramRequest` (`analytics.py:261-273`).
- **GG3c's page** (`away/GG3c`, not merged): `server/timeline.ts:1-36`; it sends `{filter: {investigation_scope},
  bucketing, interval_seconds}` (:93); "The brush, playback, the second case and the graph's dimming are the timeline
  module's, later" (:33-34); its scenario **TL** (TL1 to TL16 on its branch, `spec/08` :1110-1141 there).
- **First-seen** (:10125-10149): the same gate and audit; `FirstSeenResult {nodes, edges}`, maps keyed by graph id
  (`analytics.py:385-387`). The page draws no id: the module dims by the ids it already holds in its store.

## Acceptance (red before, green after)

Scenario **TL**'s window rows and **GW**'s lit rows, written first, each after its last; `apps/pages/test/govuk/timeline-window.test.ts`
(vitest, GG3c's page) and `apps/pages/test/govuk/live-lit.spec.ts` (Playwright).

| # | Case | Expected | The planted fault that shows it red (rule 15) |
| --- | --- | --- | --- |
| 1 | From 3 to 9 March 2026 (synthetic) on the time view | each histogram read's recorded filter **equals** `{investigation_scope, window: {valid_from: "2026-03-03T00:00:00Z", valid_to: "2026-03-10T00:00:00Z"}}` (the end day whole) and the words say the window | `valid_to` sent as the start of the last day (the 9th's events lost) |
| 2 | The week view with the same window | the same window in its one read | the window dropped on the week view |
| 3 | A window that ends before it starts, a date that is not a date, a repeated `from` | the page's own error summary, nothing asked; never the route's raw 422 | sent |
| 4 | *Show the whole case* | no `window` key at all | `window: null` sent where the model refuses it (the builder confirms, and the fixture refuses as the route does) |
| 5 | **Access control (rule 4), the reads:** a reader with no level on the case, another unit's, a missing one | the one 404 page, nothing asked beyond the gate | — |
| 6 | **Access control, per reader:** two readers, one cleared to see an event the other may not | each count the reader's own; the fixture answers per bearer as the adapter filters | one answer for both |
| 7 | The live page with a window | one first-seen read with the window; unlit items dimmed; the sentence | a read without the window |
| 8 | *Select what is lit* | the selection equals the lit nodes the store holds; *Save as a view* then sends exactly those ids (GG2g1's form) | lit ids taken from the answer for nodes the store does not hold |
| 9 | *Undo* | the earlier selection back; a second Undo does nothing | — |
| 10 | The selection changed while the read was in flight | the answer dropped; `LIT_ANSWER_LATE`'s words | applied late |
| 11 | Nothing lit | said in the workspace's words; the selection unchanged | an empty selection |
| 12 | No internal id in the HTML or the live region | none | — |
| 13 | Keyboard | the date form; the three ids end to end | — |
| 14 | The fixture | refuses as the routes do: 403 without `investigate`, 404 the case, 422 for a bad window, `inherited` dropped | a fixture that accepts a reversed window |

## Where its scenario goes

Scenario TL after its last row; Scenario GW after its last row.

## Files it edits in place, and the append-only lists it adds to

- In place: GG3c's `server/timeline.ts`, `views/timelineWords.ts`, its template; the spine's live page server (its
  address's `from` and `to`), module and words; `apps/workspace/src/crossfilter/selectLit.ts` (re-pointed).
- New: `packages/glass-shared/src/crossfilter/selectLit.ts` (plain), `modules/graph/liveLit.ts`, the two tests.
- Append-only: TL's and GW's ids, I7a's table.

## What it waits for

**GG3c** (the timeline page; on `away/GG3c`, not merged); GG2g1 (the selection and *Save as a view*); GG2e1; I7a;
**merges after WS4b**. Nothing from the owner.

## Questions (each answered (a); none is the owner's kind)

1. **The window's end.** (a) **The whole of the last day** (the end is the next day's start), as a reader means "to 9
   March". (b) The instant typed: no reader types an instant.
2. **The live page's address gains `from` and `to`.** (a) **Yes**, read strictly (both or neither, plain dates), as
   GG2e1 reads `case`. (b) A window the live page keeps in the browser: lost on a reload.

## Checks

The pages list below, with the timeline and live graph scenario tests.

## Proposed slices.tsv row

```tsv
GG3h	GG3	The timeline's window as a GET form on the GOV.UK timeline page (both views counted for the window alone, said in words), carried to the live graph, where the first-seen read lights it and Select what is lit and Undo work by keyboard; readLit moved to glass-shared; merges after WS4b (the gap paper's GG3h; draft drafts_2026-11-29/graph_rest)	GG3c,GG2g1,I7a,WS4b	2	lane/slice-GG3h	full	OspreyFlow_Core/apps/pages/test/govuk/timeline-window.test.ts,OspreyFlow_Core/apps/pages/test/govuk/live-lit.spec.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_timeline_scenario.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/timeline-window.test.ts && npm exec --workspace apps/pages -- playwright test --config test/govuk/playwright.config.ts test/govuk/live-lit.spec.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG3h uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_timeline_scenario.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm test --workspace packages/glass-shared && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && node scripts/version_isolation_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG3h uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py ../OspreyFlow_Build/tests/test_doc_citations_check.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_timeline_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_live_graph_scenario.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG3h uv run --frozen ruff check .
```
