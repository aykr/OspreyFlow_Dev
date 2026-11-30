# GG4e2 away report: moving items on a board by keyboard and by pointer, and the link handle (29 November 2026, away build on the owner's word)

Branch `away/GG4e2`, made from `away/GG4g2` at `00f4b2663` (which holds base-GG4e1, GG4d being on main). No merge was made. Nothing was
pushed, rebased or merged into `main`. Tests ran through `REPO=/home/ospreyflow_build/away-extras2 bash ~/osprey-d246/d246_ns.sh`
(`nice -n 19`) from `OspreyFlow_Core`. Synthetic data only.

Not edited: `Makefile`, `ci.yml`, `spec/06_DECISIONS.md`, `ADR_RESERVATIONS.md`, `osprey.yaml`, `data/`. No decision record is needed: **no
diff for the owner**. No container was started or stopped. The board module imports no drawing library, so decision 9 holds nothing here.

**State: built and green.** The brief's "stop and ask" conditions did not arise: a move needs no style (every place is an SVG attribute),
and GG4d's form takes its ends as its own `source` and `target` fields, which now take a value from the address (below).

## What was built

- **`modules/board.ts`** (the DOM) and **`modules/board/move.ts`** (its parts with no DOM). For the board's creator, on a board drawn as a
  picture, each item becomes a button named by its label: the arrow keys move it 8 units, 40 with Shift; dragging moves it by pointer.
  Each move is **one `PUT …/boards/{board}/layout` with that item alone**, its place a fraction of the surface as the board keeps it,
  through the `/v1` forwarder with `X-CSRF-Token`; after the keys stop for 400 ms, or at once on a drop; one in flight, the last place of
  each item sent; a refused move (404, 403, a failure, no answer) puts the item back where the board last kept it and says so in
  `#board-moves` (a live region). **The link handle** (a small circle by each item), dropped on another item, or **Enter on one item and
  Enter on another**, opens GG4d's *Draw a link* form with both ends chosen; Escape stops; nothing is sent until the form is.
- **The server:** the board view carries the module's data (`module`: the items' ids and centres in the picture's order, the links, the
  surface, GG4d's link form) **only when `may_draw` and the board is a picture**; the template writes it as the data block and loads the
  module, with the live region. The picture itself still holds no id (BD50 unchanged). GG4d's link form takes `&source=…&target=…` with
  `add=link` alone, each once and plain; an end the board does not hold is left to choose.
- **I7 on the board page:** `BOARD_ACTIONS` joins `PAGE_REGISTRIES`; its 19 ids not offered are tabled with their parts (GG4d ×7, GG4f1
  ×2, GG4f2 ×2, GG4f3 ×2, `unowned` ×6, as the brief lists them). `OFFERED_BOARD_ACTIONS` holds the six offered: the four GG4a/GG4c ids
  now named in their existing cases (BK2, BK4, BK5) and this part's two (BM1, BM3). `BK11` asserts them all.
- **The boards fixture** models the layout route as the real one refuses: 405, 401, `_DRAWS` (403), the case's gate and the Editor level
  (404, 403), the body (`extra="forbid"`, at most 10,000 pairs of numbers: 422), `own_board` (the board's 404, `NOT_CREATOR` 403), then
  only places of items the reader may see on the board, kept key by key; 204.
- Classes in `packages/design/primitives.css`, each a token's colour: `--movable`, `--from`, the handle, `--dragging`.

## Red, then green

| What | Red | Green |
| --- | --- | --- |
| `test_govuk_boards_scenario.py` (BD56 to BD69) | `fa4020ddc`: `13 failed, 94 passed` | `107 passed` |
| `test/govuk/board-module.test.ts` (new) | `e4971c33f`: `Cannot find module '../../modules/board/move.js'` | `14 passed` |
| `keyboard/board-module.spec.ts` (new) | `e4971c33f`: BM1 to BM4 red (no item a button) | with `keyboard/boards.spec.ts` and `scripts-off/boards.spec.ts`: `19 passed` |

The first green run of BM1 found a real fault: a place kept to four decimals came back 0.03 of a unit off; places are now kept to six.

| Brief # | Test | The plant that shows it red |
| --- | --- | --- |
| 1 | BD56, BM1 | five key presses in the pause give one send (a send per press would be five) |
| 2 | BD57 | — (a drop sends at once, a held key not before the pause) |
| 3 | BD58 | a `_csrf` field beside `positions`, and a body that is not a `BoardMove`: the fixture's 422 |
| 4, 11 | BD59, BD66, BM2 | the fixture's 404, 403 (rights, not the creator, a Viewer now) |
| 5 | BD60 | three drops while one is in flight: two sends, the last place second |
| 6 | BD61 | no header: the page service's 403 and no call reaches the Conduit; the token sent as a form field is not a move (422), the board unchanged |
| 7 | BD62, BM3 | both ends chosen in the form, and nothing but reads sent |
| 8 | BD63, BM4 | a reader who did not make the board: no data block, no module, no stop |
| 9 | BD64 | the served picture has no `tabindex`, `data-id` or handle |
| 10 | BD65 | the module's source holds no `.style`, `setProperty`, `cssText` or `innerHTML` |
| 12, 13 | BD67, BD68, BK11 and I7a's `registryCoverage.test.ts` | an offered id with no case fails `assertAllCovered` (it did, before BM1 passed: "registered with no proving test case: move-an-item-by-the-arrow-keys") |
| 14 | BD69 | no item id in the text or the module's words |

## Files touched

- New: `modules/board.ts`, `modules/board/move.ts`, `test/govuk/board-module.test.ts`, `test/govuk/keyboard/board-module.spec.ts`.
- Edited: `server/views/boardsWords.ts` (`module`), `server/views/boardPicture.ts` (`BOARD_SURFACE_HEIGHT`), `server/boards.ts`,
  `tree-govuk/boards.njk`, `server/boardsDraw.ts` (the link form's ends); `packages/design/primitives.css`; `test/govuk/boardsConduit.ts`,
  `boardsServer.ts`, `keyboard/boards.spec.ts` (the four ids named, BK11), `keyboard/pageRegistries.ts`; `test/govuk/boards.test.ts`
  (BD15's data-block pin takes the module's block).

**Shared lists added to:** `spec/08` (BD56 to BD69, after GG4e1's rows); `FUNCTIONS.yaml` (the `drawing-boards` row's ids);
`pageRegistries.ts` (one registry, 19 lines).

## Built to (a), for the owner to confirm

1. **Q5 (a), moving by keys**; **Q6 (a), the handle opens GG4d's form** — with both ends chosen in its own `source` and `target`
   selects (from the address), not hidden fields: the form's own fields, so it stays the one place a link is checked.
2. **Q7 (a), I7 in the page service** — the coverage test the brief asks for was built by I7a (on this base); this part tables
   `BOARD_ACTIONS` in it rather than writing a second one. The `assertAllCovered` is in `boards.spec.ts` (BK11), which runs after
   `board-module.spec.ts`, so both files' proofs count.
3. **Q8 (a), no CSSOM helper.**
4. **Enter on one item and Enter on another** is the keyboard route for `draw-a-link-from-the-selected-item-by-keyboard`; Escape stops.
5. **A creator without the right to draw** is offered the module (`may_draw` is the creator's), and the route's 403 puts each move back,
   as the brief's case 11 says for a creator who is now a Viewer.

## Found in the base (not this part's)

- **GG4e1's stylesheet check against PL8b:** `test_govuk_boards_scenario.py` looked for `join(DESIGN, "primitives.css")`, which PL8b's
  list of design files replaced; the check now reads either form, and its plant was moved to the list (`fa4020ddc`).
- **BD8's citation:** `ViewOverCapDialog.tsx` no longer holds "against a limit of" since GG2f1a moved the sentence to
  `glass-shared/src/canvas/capSentence.ts`; the row cites the new file.

## The fuller run

| Run | Result |
| --- | --- |
| `apps/pages` vitest, the whole suite | `1541 passed`, 6 failed: the sandbox's two traversal probes (as on `main`); CS61, GV3 and GV19 at the 5 s limit under load; AC9's closed-address case ("a failed read answered 404": the free port it found was taken again before the read, a race of the machine's, not this part's) |
| Every GOV.UK walk (`keyboard/` and `scripts-off/`) | `169 passed` |
| `test/csp/board-picture.spec.ts` | Chromium `5 passed`; WebKit could not launch (not installed) |
| `test/govuk/board-drag.spec.ts` (new, the pointer) | `2 passed`, after the fault below |
| `test_govuk_boards_scenario.py`, `test_functions_yaml.py` | `107 passed`, `18 passed` |
| `npm run typecheck` | clean |

**The pointer spec found a real fault:** a press on an item's label (the text drawn over its box) started no drag, so BP1 sent nothing.
The module now takes the press on the picture as a whole and drags the item under the point.

## What I could not check

- The pointer is proved by `test/govuk/board-drag.spec.ts` (BP1, BP2) in Chromium; a touch screen was not tried.
- WebKit and Firefox: Chromium only (WebKit is not installed for this account).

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
- Fixed for this part: the boards scenario's planted stylesheet fault ("the stylesheet not built") is now planted at `join(DESIGN, "primitives.css")`, as main's PL8b writes the build's line. The old anchor was no longer in `assets.mjs`, so the plant raised an error instead of going red.
