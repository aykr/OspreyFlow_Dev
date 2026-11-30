# GG2h2 · away report: the live graph's *Labels* menu and the value icons named in its legend

Built 29 November 2026 by an away build session on the server's build account, working alone, in `~/away-graph3`. The branch
is `away/GG2h2`, made from `away/I7a`, with `away/GG2g4` (the graph spine, built away and not on main) merged in as its first
commit (`df6755a6c`, the owner's exception). Brief: `drafts/graph-rest`, `…/drafts_2026-11-29/graph_rest/GG2h2.md`. Nothing
pushed, rebased or merged beyond that; main not touched; no container started. **It merges only after WS4b** (decision 9).

## The spine merge

There were three conflicts, each resolved by keeping both sides' additions:
- `apps/pages/server/types/glassShared.d.ts`: main's Ask declarations (GA1a), then the spine's Matrix declarations, each in its
  own comment block.
- `apps/pages/test/govuk/playwright.config.ts`: the one `globalSetup` line both sides add, with I7a's comment.
- `OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py`'s known-without-scenario list. Main took out `ask-chat` (GA1a); the
  spine took out `working-set` and `matrix-ownership`. All three are out.

After the merge: `tsc --noEmit` was clean, and `test_functions_yaml.py`, `test_page_lists_merge.py`, `test_route_pins.py` and
`test_govuk_live_graph_scenario.py` gave 92 passed.

## What was built

1. **`packages/glass-shared/src/canvas/labelChoice.ts`** (new, plain; I11). It holds `LABEL_CHOICES_KEY`, `LabelChoices`,
   `parseLabelChoices`, `withLabelChoice`, `chosenLabelFrom` and `labelPropertiesFor`, moved from the workspace's `labelChoices.ts`
   with their behaviour unchanged.
   - `apps/workspace/src/canvas/labelChoices.ts` keeps its browser store and imports and re-exports these. Its own tests pass
     (`labelChoices.test.ts`, `LabelsMenu.test.tsx` and `nodeLabel.test.ts`: 38 passed).
   - The saved view's `apps/pages/modules/matrix.ts` (GG2d) had its own copy of the parse. It now uses the shared parse and
     `chosenLabelFrom`, with its behaviour unchanged (GV26).
2. **`apps/pages/modules/graph/liveLabels.ts`** (new): the page's own store, under the workspace's key and form.
   - With storage refused, the choice lasts for the page.
   - It reads the reader's own icon types from the workspace's `ospreyflow.node-icons`, for GG2h1.
   - It builds the pickers over **the types now on this reader's canvas** and the legend's value-icon lines, and says a focused
     item's icon in words.
3. **The live page** (`modules/graph/live-graph.page.ts`, `tree-govuk/live-graph.njk`, `views/liveGraphWords.ts`):
   - a *Labels* button opens a panel ("Kept in this browser only: never sent, and not part of the case.") with one native picker
     per type: *Default*, then the identifiers, then the other properties;
   - a choice names every item of that type on the canvas (the drawn label), in the live Matrix and in the live region
     (`itemLabel` in `liveActions.ts`, which now asks the choice first). Folded groups' stand-ins are drawn again;
   - Escape closes the panel and gives focus back to the button;
   - the ontology is read once per load, as the person, through the forwarder (`GET /v1/ontology`);
   - the legend gains "Icons by value": one line per value now shown, each with its icon (a `data:` SVG, which `img-src` allows)
     and its meaning (`describeValueIcon`). The live region adds the focused item's icon ("Flag (status late)");
   - the reader's own icon for a type comes first, as the workspace orders it.
4. **The two keyboard ids** are moved out of `NOT_OFFERED_LIVE_ACTIONS` into `LABEL_LIVE_ACTIONS`, which is part of
   `OFFERED_LIVE_ACTIONS`. Each is proved in `keyboard/live-graph.spec.ts`: LL1 for `labels-menu-by-keyboard` and LL2 for
   `legend-says-which-value-icon-means-what-by-keyboard`.
5. **I7a's table** gets its first rows: `CANVAS_ACTIONS` and `MATRIX_ACTIONS`.
   - `CANVAS_ACTIONS`' not-offered ids are read from `NOT_OFFERED_LIVE_ACTIONS` as it is (I7a question 3 (a)).
   - `MATRIX_ACTIONS`' `expand-from-a-row-by-keyboard` is listed for GG2f1.
   - The two `later` owners (the toolbar's two ids) become `unowned`, because `later` is not a slice and I7a's check refuses it.
     `live-graph-actions.test.ts`'s GW16 owner pattern now accepts `unowned` in place of `later`.
6. **The scenario:**
   - Scenario GW gains rows GW99 to GW108, after GW98, and the paragraph "**Labels and value icons (slice GG2h2).**". Its heading
     now names GG2h2.
   - FUNCTIONS.yaml's `working-set` row carries the ten ids.
   - `test_govuk_live_graph_scenario.py` holds them (`LABELS_IDS`, `live-labels.spec.ts`, ten behaviours, the paragraph and the "no
     icon drawn" sentence).
7. **Tests:** `test/govuk/live-labels.spec.ts` (Playwright, GW99 to GW108), `test/govuk/live-labels.test.ts` (vitest),
   `packages/glass-shared/src/canvas/labelChoice.test.ts`, and the fixture's ontology (`expandConduit.ts`: `entityTypes`; none by
   default, so other specs are unchanged).

## Red, then green

All commands run from `OspreyFlow_Core` through `REPO=~/away-graph3 bash ~/osprey-d246/d246_ns.sh …`, at nice 19.

- **Red, scenario:** `pytest … test_govuk_live_graph_scenario.py` failed every case with `FileNotFoundError: …live-labels.spec.ts`
  before the spec existed.
- **Red, browser:** the new specs were run against the spine's own four page files, with an empty `LABEL_LIVE_ACTIONS` so each
  case failed on its own behaviour (`~/.cache/gg2h2_red.sh`). Result: `10 failed, 2 passed`.
  - GW99 passed. It guards default naming, which the spine already had.
  - GW108 passed vacuously over an empty list. **This was a fault in the test, and is fixed:** GW108 now names the two ids.
- **Green:** `playwright test --config test/govuk/playwright.config.ts live-labels.spec.ts keyboard/live-graph.spec.ts
  live-graph.spec.ts live-graph-select.spec.ts` gave **82 passed**. The keyboard folder's `assertAllCovered` (LK14) covers the two
  new ids.
- **Green, vitest:**
  - glass-shared `labelChoice.test.ts`: 5 passed;
  - pages `live-labels.test.ts`, `live-graph-actions.test.ts`, `live-graph.test.ts` and `keyboard/registryCoverage.test.ts`: 44
    passed. The real-folder case says "2 registries held";
  - the workspace's three label test files: 38 passed;
  - `npx tsc --noEmit`: clean.

**Planted faults, each at its real call site** (`~/.cache/gg2h2_plants.py`: applied, the named case run, the file restored). The
three marked † were first planted in a form that could not show the fault, and are corrected. Their second runs are in the
"Plants, second run" section below.

| # | Fault | Case red |
| --- | --- | --- |
| P1 | the default taken from `name` alone | GW99 |
| P2 | a blank where the chosen property is missing | GW100 |
| P3 | a sensitive property offered | GW101 |
| P4 | the choice sent in a request | GW102 |
| P5 † | an error thrown with storage refused | GW103: see the second run |
| P6 † | the legend naming every value the type maps | GW104: see the second run |
| P7 | the value icon drawn over the reader's own | GW105 |
| P8 | the pickers listed from the ontology whole | GW106 (rule 4) |
| P9 | an item's id as the last fallback label | GW107 |
| P10 † | an offered id with no case | LK14: see the second run |

†:
- **P5:** the page's storage getter and the store's read each catch a refusal, so removing one alone is no fault. The plant now
  removes both.
- **P6:** every mapped value was already on the canvas, so the plant could add nothing. The fixture now maps a third value,
  `cancelled`, that no item holds. That makes GW104 a stronger test.
- **P10:** at first only LL1 and LK14 ran, so every id was unproved. It now runs the whole keyboard spec.

**Plants, second run (the three corrected):** P5 made GW103 red (the page did not start with storage refused). P6 made GW104 red
(the legend named `cancelled` too). P10 made LK14 red with exactly `CANVAS_ACTIONS: keyboard action(s) registered with no proving
test case: labels-menu-by-keyboard`. Every file was restored afterwards (`git status` clean apart from the work). After the fixture
change, `live-labels.spec.ts` gave 10 passed.

**GG2d's copy, re-pointed:** after `modules/matrix.ts` was moved onto the shared parse, `view-matrix.test.ts` gave 12 passed (GV26
reads the key's text, now named in the module's comment). `saved-view.spec.ts` and `keyboard/view-matrix.spec.ts` gave 27 passed.

**A fault of mine, found in GG2f3 and fixed here:** this report first said the scenario test was green, but
`test_govuk_live_graph_scenario.py` had not been run again after `live-labels.spec.ts` was written. Run then, it failed:
- two cited phrases (GW100's from `spec/02`, GW101's from `labelChoice.ts`) break across a line in their sources;
- the section did not name the new spec's path.

The citations are changed to phrases on one line, and the section now names `live-labels.spec.ts` and LL1 and LL2. After that,
`test_govuk_live_graph_scenario.py` and `test_functions_yaml.py` gave 53 passed.

## Files touched

- New: `packages/glass-shared/src/canvas/labelChoice.ts` and its test; `apps/pages/modules/graph/liveLabels.ts`;
  `test/govuk/live-labels.spec.ts` and `live-labels.test.ts`.
- In place: `packages/glass-shared/src/index.ts`, `apps/workspace/src/canvas/labelChoices.ts`, `apps/pages/modules/matrix.ts`,
  `modules/graph/live-graph.page.ts`, `modules/graph/liveActions.ts`, `server/views/liveGraphWords.ts`,
  `tree-govuk/live-graph.njk`, `test/govuk/expandConduit.ts`, `test/govuk/keyboard/live-graph.spec.ts`,
  `test/govuk/keyboard/pageRegistries.ts`, `test/govuk/live-graph-actions.test.ts`, `FUNCTIONS.yaml`, `spec/08` (Scenario GW) and
  `tests/glass_trees/test_govuk_live_graph_scenario.py`.

## Shared lists added to

- Scenario GW's ids (GW99 to GW108).
- The `working-set` row's scenario.
- I7a's `pageRegistries.ts`: its first two registries.

## Built to (a), for the owner to confirm

1. One store per tree, with the same key and form (question 1 (a)).
2. No labels on a saved view's page in this part (question 2 (a)). That page's Matrix already follows the reader's choice (GV26).

## Of the owner's kind

1. **The canvas draws no icon inside a node.** The brief says "each node is drawn with its value's icon". The page's drawing module
   (`modules/graph/index.ts`) draws with Sigma's own circle program alone. It may import `sigma` and nothing of `@sigma/*`
   (`apps/pages/scripts/assets.mjs`'s allowance, I1). An icon inside a node needs an image program, which is a new library or a hand-written
   WebGL program. So the legend and the live region name each value's icon, the canvas counts them (`data-value-icons`), and
   spec/08's paragraph says plainly that the canvas draws none. **Drawing icons on the canvas needs your word on the module's
   library allowance.** GG2h1's *Icons* menu meets the same limit.
2. **A layout defect already in the spine:** `.matrix-view` is `position: absolute; inset: 0` (`packages/design/primitives.css:925`),
   so on the live page the Matrix section covers the graph region's controls. A pointer cannot click *Labels*, the legend or the
   other controls; Playwright reports "subtree intercepts pointer events". Every spine spec drives the page by keyboard, so none
   saw it. This part's specs open *Labels* by its key too, and say why. The fix is in a shared stylesheet the workspace also uses,
   so it is not made here.

## Review as a stranger: gaps and what was not checked

- **The canvas's drawn labels** are Sigma's attributes, which a browser case cannot read. They come from the same `itemLabel` as the
  Matrix and the live region, which the cases do read.
- **The ontology is now read twice per load:** once here, and once by the expansion's menu (`liveExpand.ts`). Both are made as the
  person. Sharing one read would be a change to GG2f1a's module.
- Firefox and WebKit were not run (Chromium only, as the config's default).
- The full `npm test --workspace apps/pages`, the pages lint and the brief's whole pytest list were not run. Only the part's own
  files were run, as the instructions say.
- **I7a's check (iii)** accepts only `slices.tsv` ids. Several owners in `NOT_OFFERED_LIVE_ACTIONS` are wrong by the INDEX:
  `GG2g2` for the manual link, `GG3d1` for set-picture, `GG2g4` for select-what-is-lit. The INDEX's owners (GG2h3, GG2h1, GG3h and
  others) are drafts with no row yet, so each part corrects its own entries when it lands, as the INDEX says.

## Catch-up, 29 November 2026

Reviewed in unit GRAPH2 (`catchup/graph2`), level with `origin/main` at `7a256e323` (nothing to merge from it), with the reviewed
spine `catchup/graph` (`4f9e3c677`) and every GRAPH2 tip merged in: `away/GG3i` (which carries GG2f3 and GG3h), `away/SE9l`,
`away/I7a` and `away/GG2h2`. Every command was run from `OspreyFlow_Core` through `d246_ns.sh` at nice 19.

- The whole page-service vitest run gave 7 failed and 1446 passed. Five of the seven were 5-second timeouts under load
  (AQ1, CS61, GV3, GV19 and AC9). Run with the machine quiet they pass: GV3 took 3.4 s and GV19 3.7 s. The other two are the asset
  traversal probes, which fail only in the d246 namespace: its TMPDIR is under `~/.cache`, and `sendFile` refuses a dot-folder, so
  the deliberately leaky route cannot leak there. This unit does not touch either file.
- Browser specs (Chromium): `live-labels`, `live-graph-over-cap`, `live-lit`, `live-playback`, `live-graph`,
  `keyboard/live-graph`, `keyboard/help` and `scripts-off/live-graph`: 97 passed.
- The whole of `tests/glass_trees`, with the SE9l files: 1985 passed, 6 failed. All six are the spine's known reds, listed in GRAPH1's
  report: the five glass-shared guards wait on Q-GRAPH1-4, and the Sigma window stays red until WS4b.
- `npm run typecheck` and `npm run build --workspace apps/pages` pass. glass-shared's own tests: 536 passed. The workspace's
  playback, crossfilter, canvas, timeline, analytics and reports tests, with the keyboard registry test: 766 passed.
- Fixed: two merge conflicts, each resolved by keeping both sides. In `live-graph.page.ts`, the spine's group refresh and GG3i's
  lit and playback refresh. In `glassShared.d.ts`, GG2f3's `viewBody` and GG3c's `eventsElsewhereParts`. In spec/08 the GG2h2
  conflict kept the merged side, whose paragraph already holds all of GG2h2's.
- After the first pass, two more fixes were made on the merged tree. In `7afe98ea5`, the GOV.UK tree's Matrix no longer covers the
  live page and takes every pointer event; it now uses the `.matrix-view--in-flow` modifier. In `5e5c5f77e`, seven spine browser
  cases ("nothing is written") now leave out the first-seen read that GG3h and GG3i make on the first draw. After both, the whole of
  `test:govuk` gives 254 passed. `test:csp` passes on Chromium; WebKit cannot launch here. `test:perf` was not measurable here
  (no lease, nice 19). See `GRAPH2_UNIT_REPORT.md`.
