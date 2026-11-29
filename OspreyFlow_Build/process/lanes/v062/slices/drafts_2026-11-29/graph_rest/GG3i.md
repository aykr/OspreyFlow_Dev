# Slice GG3i · GG3 · Playback of the graph's emergence on the GOV.UK live graph, and a first-seen table on a saved view for scripts off (a draft)

**Status: a draft, not ruled.** Written 29 November 2026 by an away drafting session (branch `drafts/graph-rest`, read
from `origin/main` at `cb78fbec1` and snapshots of `away/GG3c` and `away/GG2g4`). No row in `slices.tsv`. **Size M.**
**Canvas: yes** (Sigma), so it **merges after WS4b**. **It closes the `timeline-playback` row** (the gap paper: "GG3i
closes the row"). **It carries the owner's question P1** (the gap paper: "playback is motion, so the scripts-off half may
need a 'scripts off only' line").

## What it builds

1. **A playback bar on the live page** (scripts on), under the canvas: *Play* and *Pause* (one toggle,
   `aria-pressed`), the speed (0.5, 1, 2, 4 and 8 times: `PLAYBACK_SPEEDS`, `apps/workspace/src/playback/usePlayback.ts:20`),
   *Back to the start*, and the clock's date said in words in a polite live region at most once a second.
   - **The clock runs across the window** GG3h gave the page (`&from=…&to=…`), or with none across the case's dated
     events (the range of GG3c's by-the-day histogram, one read).
   - **What is drawn**: one `POST /v1/analytics/first-seen` for the case and the window (as GG3h's), then each node and
     link is shown when the clock passes its first-seen time and dimmed before it, from the store's own items (no item
     the store does not hold is drawn: the answer is keyed by graph id, `FirstSeenResult`,
     `packages/schemas/analytics.py:385-387`).
   - **Reduced motion** (`prefers-reduced-motion`, `usePlayback.ts:35-38`): the clock steps a day at a time on each
     press instead of running, and nothing moves on its own.
   - **Pause on leave**: the clock stops when the page is hidden.
   - **No dated events**: "This case has no dated events, so there is nothing to play." and no bar
     (`no-dated-events-says-so-and-offers-no-brush-or-playback`).
2. **The clock's plain half moves to `glass-shared`** (the advance, the speed, the fraction: `usePlayback.ts` is a React
   hook; its arithmetic becomes a plain module both call: I11).
3. **Scripts off, by P1's (a): a *First seen* table on a saved view's page** (GG2b's `/cases/views`): one first-seen read
   with the view's own node ids in the filter (`EventFilter.node_ids`, `analytics.py:195`), and the view's items in the
   order they were first seen, each with its date, by the names GG2b's tables already use. It is the table "that takes
   the place of the graph" in the existing `scripts-off-drawn-canvas` line (`apps/pages/PARITY_EXCEPTIONS.yaml`, its
   last line), so **no new line is needed** under (a).
4. **The keyboard ids** of `TIMELINE_PLAYBACK_ACTIONS` that are playback's (`packages/glass-shared/src/keyboard/actionRegistry.ts:321-327`):
   `toggle-playback-advances-the-clock`, `no-dated-events-says-so-and-offers-no-brush-or-playback`,
   `timeline-mode-switch-by-keyboard` (the bar's speed choice, read by the builder against the registry's comment and
   said in the report); `set-exact-dates-reveals-the-date-boxes` is GG3h's; the two second-case ids are listed
   `unowned`; the weekly map's three are GG3c's. I7a's table.

## What it does not build

The window (GG3h); a second case's track (`unowned`); the timeline page's chart (GG3c); any Conduit change.

## What exists today (re-read; lines move)

- **First-seen** (`app.py:10125-10149`): `INVESTIGATE`, the case's Viewer gate (`_case_event_filter`, :10050-10064),
  audited; `FirstSeenRequest {filter}` (`analytics.py:377-382`).
- **The workspace:** `usePlayback.ts:40` (a clock: `isPlaying`, `speed`, `fraction`, `reducedMotion`, :24-33; no
  fetch); `Timeline.tsx:211-214` (`usePlayback(activeWindow)`); the canvas lights with `readLit` and
  `fetchFirstSeen` (`GlassCanvas.tsx:3418-3425`; the client `packages/glass-shared/src/analytics/api.ts:82-87`).
- **GG2b's saved view** (spine) reads the view's node bodies once (`server/savedView.ts`).

## Acceptance (red before, green after)

Scenario **GW**'s playback rows and one **GV** row (the table), written first, each after its last;
`apps/pages/test/govuk/live-playback.spec.ts` (Playwright, both browsers; the clock driven by a fake timer) and
`apps/pages/test/govuk/view-first-seen.test.ts` (vitest).

| # | Case | Expected | The planted fault that shows it red (rule 15) |
| --- | --- | --- | --- |
| 1 | *Play* over 1 to 31 March 2026 (synthetic), "Pier office" first seen on the 10th | dimmed before the clock passes the 10th, drawn after; one first-seen read | a read per tick |
| 2 | Speed 8 | the clock eight times as fast (the fake timer measured) | the speed ignored |
| 3 | *Pause*, then *Back to the start* | the clock stops; then every item dimmed and the clock at the 1st | — |
| 4 | Reduced motion | nothing runs on its own; each press a day | the clock run anyway |
| 5 | The live region | at most one sentence a second | a sentence per frame |
| 6 | No dated events | the sentence; no bar | a bar over an empty range |
| 7 | **Access control (rule 4), the read:** first-seen for a reader cleared below an item's events | that item's first-seen time is the reader's own; an item the store does not hold is never drawn | an id from the answer drawn as a new item |
| 8 | **Access control, the case:** no level, another unit's case | the live page's one 404 (GG2e1's), nothing read | — |
| 9 | The saved view's *First seen* table | one first-seen read whose filter's `node_ids` **equals** the view's node ids; the items in first-seen order with dates; items with no dated event listed last, "No dated events" | the case's whole first-seen read (items outside the view listed) |
| 10 | **Access control, the table:** a view item the reader can no longer see | not in the table (GG2b's own answer leaves it out) | — |
| 11 | No internal id in the HTML or the live region | none | — |
| 12 | Keyboard | the ids above end to end; the bar's controls by Tab, Space and Enter | — |
| 13 | The fixture | refuses as the route does: 403 without `investigate`, 404 the case, `inherited` dropped; answers per bearer | a fixture that answers every reader alike |

## Where its scenario goes

Scenario GW after its last row; Scenario GV after its last row.

## Files it edits in place, and the append-only lists it adds to

- In place: the spine's live page module and words; GG2b's saved view server, words and template (the table);
  `apps/workspace/src/playback/usePlayback.ts` (re-pointed to the plain clock).
- New: `packages/glass-shared/src/playback/clock.ts`, `modules/graph/livePlayback.ts`, the two tests.
- Append-only: GW's and GV's ids, I7a's table.

## What it waits for

GG3h (the window and `selectLit`'s move); GG2e1, GG2b; I7a; **merges after WS4b**.

## Questions for the owner

**P1 · Playback with scripts off.**
- **(a) Recommended: no new parity line.** With scripts off a saved view's *First seen* table, the items in the order they
  appeared with their dates, is the table that takes the place of the graph under your existing
  `scripts-off-drawn-canvas` line (20 November 2026). Every task playback serves (when did this appear, in what order)
  can be done from it.
- (b) A new "scripts off only" line, `scripts-off-playback`, in your `PARITY_EXCEPTIONS.yaml`, and no table: the line's
  words would be yours; this session writes no diff to that file unless you choose (b).

## Questions (answered (a); not the owner's kind)

1. **One first-seen read per play.** (a) **Yes**, held for the page's life and re-read only when the window changes or a
   delta adds an item. (b) A read per tick: hundreds of audited reads.

## Checks

The pages list below, with the live graph and saved view scenario tests; `npm test --workspace apps/workspace`.

## Proposed slices.tsv row

```tsv
GG3i	GG3	Playback of the graph's emergence on the GOV.UK live graph (one first-seen read, the clock at five speeds, reduced motion stepped, the date said once a second), the clock's arithmetic moved to glass-shared, and a First seen table on a saved view for scripts off (the owner's P1); closes timeline-playback; merges after WS4b (the gap paper's GG3i; draft drafts_2026-11-29/graph_rest)	GG3h,GG2e1,GG2b,I7a,WS4b	2	lane/slice-GG3i	full	OspreyFlow_Core/apps/pages/test/govuk/live-playback.spec.ts,OspreyFlow_Core/apps/pages/test/govuk/view-first-seen.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_live_graph_scenario.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/view-first-seen.test.ts && npm exec --workspace apps/pages -- playwright test --config test/govuk/playwright.config.ts test/govuk/live-playback.spec.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG3i uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_live_graph_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_saved_view_scenario.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm test --workspace packages/glass-shared && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && node scripts/version_isolation_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG3i uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py ../OspreyFlow_Build/tests/test_doc_citations_check.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_live_graph_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_saved_view_scenario.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG3i uv run --frozen ruff check .
```
