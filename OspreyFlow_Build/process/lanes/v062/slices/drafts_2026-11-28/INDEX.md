# Away drafting session of 28 November 2026 (D246, D295): ten briefs for GG2, GG5, GA1 and GG4

**Status: done. All ten parts are briefed, in twelve files**, because three parts are split: GG2e into GG2e1 and GG2e2,
GG5b into GG5b1 and GG5b2, and GG4e into GG4e1 and GG4e2. Written on the server's build account in `~/away-drafts-28`, branch `drafts/2026-11-28`, cut
from `origin/main` at `b79164850`. Every citation was re-read on that tree, and on the away branches where a part
builds on one (`away/GG2a`, `away/GG2c`, `away/GG5a`'s report, `away/GR1d`). Nothing is pushed or merged, and no row
is added to `slices.tsv`: each brief ends with its proposed row. No test was run and no container was started. All data
named is synthetic, and the client is not named. Every brief builds the GOV.UK page only, uses the query-form address,
adds one import line, one `PAGES` line and one route line where it makes a page, and has its scenario test check its
own path only.

## The briefs

| Brief | What | Waits for |
| --- | --- | --- |
| [GG2b.md](GG2b.md) | A case's saved view at `/cases/views?case=…&view=…`, drawn read-only by GG2a's Sigma 4 module, with its graph as paged tables | GG2a merged; its merge waits for WS4b (decision 9) and for **O1** |
| [GG2d.md](GG2d.md) | The Matrix on GG2b's page: two server-rendered tables, paged and sorted by link, an ARIA grid when scripts run; `matrixRows` and `defaultLabel` moved to `glass-shared` | GG2b; its merge waits for WS4b and for **O2** |
| [GG2e1.md](GG2e1.md) | The live working set at `/cases/graph?case=…`: the module fed by the stream through CO3's proxy, the cap frame, a socket's end said truly; scripts off a sentence and the case's saved views (the parity line in [GG2e1_PARITY_LINE.diff](GG2e1_PARITY_LINE.diff)) | GG2b, GG2c; its merge waits for WS4b and for **O3** |
| [GG2e2.md](GG2e2.md) | The live page's read-only actions, each with its keyboard case, and the live Matrix over the store (selection both ways, the strength and rarity sort) | GG2e1, GG2d; its merge waits for WS4b |
| [GG5b1.md](GG5b1.md) | **GG5b, split (size L): part 1.** The map's way through the page service: `Range` carried by the forwarder, the glyphs served from a read-only mount, the MapLibre module and its same-origin worker, on GG5a's fixture page. No page | GG2a, WS4a; not held by decision 9; its merge waits for **O4** |
| [GG5b2.md](GG5b2.md) | **GG5b, part 2.** A saved view's places on a case map at `/cases/map?case=…&view=…` (placed through `POST /v1/analytics/geometries`, as the workspace places them), with a table | GG5b1, GG2b, GG2d; merges after WS4b through GG2b |
| [GA1b.md](GA1b.md) | Asking on GA1a's Ask page, scripts off: *Check what will be read*, then one `POST` over the whole case, waiting up to the Conduit's bounds (a 16-minute per-call signal in `conduit.ts`); Editor with `ask_model` | GA1a; **a stop** if any front proxy cuts a request under 16 minutes (ruled: a harness change is yours) |
| [GA1c.md](GA1c.md) | Accepting or rejecting a model's pending proposal, one at a time by form; *Accept as inferred*, never confirmed; 409 said as reviewed already | GA1b (same files: one after the other) |
| [GA1d.md](GA1d.md) | A saved view's own conversation at `/cases/ask?case=…&view=…`, reached from GR1d's list; `view_id` on every call; never mixed with the case's | GA1c; **GR1d, which has no row** (built on `away/GR1d`; its own six questions wait for you) |
| [GG4e1.md](GG4e1.md) | **GG4e, split (size L): part 1.** A board drawn as server-rendered SVG from `layout` on its page, drawn items dashed by class, `role="img"` with the tables kept; no script | nothing unmerged (GG4c, GG4b, GG4j merged): **can start now** |
| [GG4e2.md](GG4e2.md) | **GG4e, part 2.** The board module: moving by pointer and arrow keys (one `PUT .../layout` after a pause, one in flight), the link handle opening GG4d's *Draw a link* form, and the first I7 coverage test in the page service | GG4e1; **GG4d, which has no row** (drafted only, `drafts_2026-11-26/GG4d.md`) |

**The four needed first:**
- GG2b can start as soon as GG2a merges.
- GG2d follows GG2b.
- GG2e1 follows GG2b and GG2c.
- GG2e2 follows GG2e1 and GG2d.

All four merge only after WS4b (decision 9). **Ready to start on today's main:** GG4e1 alone. GG5b1 needs GG2a and WS4a,
and GA1b needs GA1a.

**The decision files beside the briefs** (never edits to `spec/06_DECISIONS.md` or `ADR_RESERVATIONS.md`):
- `GG2e1_PARITY_LINE.diff` (O3);
- `GG5b1_ADR152_AMENDMENT2_NOTO.diff` (O4).

Both pass `git apply --check` on `b79164850`, and neither is applied.

## For the owner

Each item below is one of your kinds. None stops its part starting; each stops its part's merge until you answer.

**O1 · GG2b: GG2a's "never served" test, narrowed to the budget page.** Your ruling of 25 November (GG2a 1(a)) put the
budget page's module "in neither tree's route list and never in a production render". GG2a's
`test/server/budgetPageNotServed.test.ts` (`away/GG2a`) enforces that with two broad checks. It refuses any page or
route-list path matching `/graph|budget|perf/i`, and any Sigma in any file the production build writes. GG2b's view
page needs the graph module in the production build. GG2e's live page is `/cases/graph`. Both break the test's
wording, though neither serves the budget page.
- **(a) Recommended.** GG2b narrows the test to the ruling's object: the budget page and the perf harness stay unserved
  (no page module, route or built file names `test/perf` or the budget page). Sigma may appear only in the graph
  module's own bundle, loaded only by the pages that draw a graph. It is shown red first with the budget page planted
  in `PAGES`.
- (b) Keep the test as it is. The graph pages then need a module folder and a path that do not say "graph", and a
  second build route for Sigma.

It does not stop GG2b starting. It must be answered before GG2b merges.

**O2 · GG2d: sorting a saved view's links by connection strength and rarity** (a decision record's requirement
deferred). ADR-139 decision 6 says "The Matrix view can sort by both" (`spec/06_DECISIONS.md:22653`). Both routes
compute over the case's working set (`services/api/connection_strength.py:82-84`, :115-122), not over a saved view.
- **(a) Recommended.** Left out on a saved view and said in words ("Sorting links by connection strength is offered on
  the live graph"). Offered on GG2e2's live Matrix, where the routes answer for the links shown. A saved view's
  figures would otherwise change with whatever the case's working set holds that minute.
- (b) Offered on a view too, with links outside the working set said as "no figure". One more round in GG2d.

GG2d builds without the sort until you answer. Its merge waits for the answer.

**O3 · GG2e1: the words of the parity line you ruled** (GG2e question 2 (a), 26 November). `PARITY_EXCEPTIONS.yaml`
is your file, so the line is a diff for you to approve and apply: `GG2e1_PARITY_LINE.diff`, a new class
`scripts-off-live-working-set`. The existing `scripts-off-drawn-canvas` line's condition, "a table takes the place of
the graph", cannot hold on the live page, because no HTTP read of the working set exists.
- **(a) Recommended.** Apply the diff as written: with scripts off, the page says so and links to each of the case's
  saved views, which GG2b and GG2d draw as tables.
- (b) Your own words for the same line.

GG2e1 starts without it. Its merge waits for the line.

**O4 · GG5b1: the ADR-152 Amendment 2 diff you ruled** (GG5b question 4b, 26 November: "an ADR-152 Amendment 2 diff
adding Noto Sans for map glyphs only"). It is written: `GG5b1_ADR152_AMENDMENT2_NOTO.diff`, and it passes `git apply
--check` on `b79164850`. It adds item 6 to Amendment 2: Noto Sans Regular, role `map-glyphs`, weight 400, OFL-1.1
(licence register F4), for map styles' `text-font` alone and never as a CSS face. It also adds one test sentence.
- **(a) Recommended.** Approve and apply it as written.
- (b) Your words for item 6.

GG5b1 builds the test's planted cases without it. `fonts.json`'s entry and the merge wait for it.

## Readings for the conductor (not the owner's kind; each answered (a), said here so it can be checked)

- **GA1a's brief names `services/api/rights.py` for `ASK_MODEL`'s comment.** No such file exists. The comment is at
  `OspreyFlow_Core/packages/schemas/rights.py:38`, still `# I7, Viewer`. GA1b makes the correction if GA1a merges
  without it.

- **GG5b is split into GG5b1 and GG5b2** (the brief's instruction: a part larger than two rounds is split). The rows of
  GG5c (`after: GG5b,GG2b`) and GG5f (`after: GG5b,GG2b,WS4a,WS4b,GG2d`) name "GG5b". Both mean GG5b2, the case map,
  which needs GG5b1. Correct them at cutting; this session did not edit `slices.tsv`.
- **A node's map position is not in a view's answer** (GG5b's 26 November draft read it so). The workspace places a
  node by its type's `geometry_ref`, resolved by `POST /v1/analytics/geometries` (`services/api/app.py:10123`), and
  GG5b2 does the same. GG5c and GG5f, which count on "the nodes with a position", read positions the same way.

- **GG2d moves `defaultLabel` alone out of `labelChoices.ts`.** The owner's slice-E answers of 22 November (file 013)
  were 1, "the other plain files move when a slice needs them", and 4, "labelChoices and iconChoices stay". The file
  that holds the browser's own choice stays. Only its plain default-label function moves, so the page and the workspace
  name a node the same way.
- **Where WS4b sits in the proposed rows.** GG2f1's and GG2g1's rows put WS4b in `after`, which also holds their
  start. Decision 9 lets an R4 part "be written meanwhile", so the rows for GG2b, GG2d, GG2e1, GG2e2 and GG5b2 leave WS4b
  out of `after` and say "merges after WS4b" in `what`, as GG2a's row says its merge waits. If the line cannot hold a
  merge from the `what` column, add WS4b to `after` at cutting.
- **Page ids.**
  - GG2b's view page needs a `FUNCTIONS.yaml` row of its own (`saved-view`), since `cases-and-views` is the case
    page's (`apps/pages/server/cases.ts:239`) and one page is one row in a tree. It sets `EXPECTED_FUNCTIONS` (`tests/
    glass_trees/test_functions_yaml.py:70`) to 51.
  - GG2f2 and GG4h also add rows. Two parts that both change 50 to 51 merge cleanly to a wrong count, so whichever
    merges second recounts (rule 5's shared list).
  - GG2e1 takes the existing `working-set` row, and GG5b2 takes `map-and-site-plans`.
- **The route-pins list.** Each new page's scenario test (`test_govuk_saved_view_scenario`,
  `test_govuk_live_graph_scenario` and `test_govuk_case_map_scenario`) joins `tests/glass_trees/test_route_pins.py`'s
  `SCENARIO_TESTS` (:26-34) as one line. That test is not under union, so a second page taking it in is rule 5's.
- **Where the scenarios go**, each after a named existing section, never at the end:
  - GV (GG2b, GG2d) after Scenario AQ;
  - GW (GG2e1, GG2e2) after GV;
  - MP (GG5b1, GG5b2) after Scenario TS;
  - AC's rows (GA1b to GA1d) after GA1a's, in GA1a's new section AC;
  - BD's rows (GG4e1, GG4e2) after BD31, renumbered by whichever of GG4e1 and GG4f1 merges second.
- **GG2e is split.** The rows of GG2f1 (`after: GG2e,…`), GG3d1 and GA1e name "GG2e". They need the live page,
  GG2e1. GG4i2 and GG4i3 name both `GG2e` and `GG2e2`. Correct the names at cutting.
- **GR1d and GG4d have no rows.** GA1d waits for GR1d (on `away/GR1d`, with its own six questions for the owner), and
  GG4e2 waits for GG4d. GG4f1's row already lists GG4d too. **GG4d's draft has a gap:** its change form needs `PATCH`,
  and `apps/pages/server/conduit.ts:28` sends GET, POST, PUT and DELETE only. It should be fixed when GG4d is cut.
- **`BOARD_ACTIONS` ids no brief owns**, which GG4e2's coverage test lists as `unowned`. They are proposed as backlog
  rows:
  - `make-a-board-from-a-view-by-keyboard` and `make-a-board-from-the-selection-by-keyboard`;
  - `start-a-drawing-with-no-case-by-keyboard`;
  - `choose-an-items-icon-by-keyboard`, `inspect-an-item-by-keyboard` and `inspect-an-item-from-its-menu-by-keyboard`.
- **Two facts the earlier drafts had wrong:**
  - The X2 tests of decision 11 are vitest `describe` blocks in `apps/pages/test/server/stream.test.ts` (:509, :753,
    :788), not Python tests.
  - `actionRegistry.ts:80-82` says "Pan, zoom and lasso are deliberately absent" while `zoom-in-and-out-by-keyboard`
    is registered at :88. GG2e2 corrects the comment's words.
- **"Who made it" is left out** in every brief: the view's author (GG2b), the asker (GA1b to GA1d) and the reviewer
  (GA1c).

## How these briefs were checked, and what was not done

- Five read-only scouts re-read every citation of the old drafts against `b79164850` and the away branches: GG2b and
  GG2d; GG2e; GG5b; GA1b to GA1d; GG4e. Each correction they found was re-read here before it went into a brief.
- At least one scout could not read the away branches. Those facts (GG2a's module and tests, GR1d's tests) were read here with
  `git show`.
- **No independent review of the twelve finished briefs was run**, and no test was run. The briefs' new line numbers
  were read once and should be re-read at cutting, as every earlier session's were.
- `make client-name-check` was not run. The briefs name the client nowhere, and they say "a UK government department"
  nowhere either, since none needed it.
- Not done: nothing of the ten parts is unwritten. `slices.tsv`, `spec/`, the Makefiles, CI, `osprey.yaml` and
  `data/` were not touched. Nothing was pushed or merged.
