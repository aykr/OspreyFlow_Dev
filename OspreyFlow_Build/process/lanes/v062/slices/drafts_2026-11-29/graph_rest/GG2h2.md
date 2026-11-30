# Slice GG2h2 · GG2 · The live graph's *Labels* menu and value icons named in its legend, kept in this browser only (a draft)

**Status: a draft, not ruled.** Written 29 November 2026 by an away drafting session (branch `drafts/graph-rest`, read
from `origin/main` at `cb78fbec1` and a snapshot of `away/GG2g4`, the graph spine built away). No row in `slices.tsv`.
**Size S.** It changes how GG2e's live page draws, so it **merges after WS4b** (decision 9). Scripts on only: with
scripts off there is no canvas to label (GG2e1's parity line), and the saved views' tables name nodes by GG2d's
`defaultLabel`.

## What it builds

1. **A *Labels* button on the live page's canvas toolbar** (beside GG2e2's legend), opening one picker per entity type
   now on the canvas: the type's own properties (its identifiers, then its other properties; **never a sensitive
   property, never a list**) and *Default*, as `spec/02` §3.1b says (`spec/02_GLASS_FRONTEND.md:1020-1030`). The choice
   names every node of that type on the canvas, in the live Matrix (GG2e2) and in the live region's sentences; a node
   without the chosen property keeps its default name. The panel says the choice is kept in this browser only.
2. **The value icons named in the legend** (ADR-128 decision 4, B7; the registry's comment,
   `packages/glass-shared/src/keyboard/actionRegistry.ts:161-163`): where a type's ontology entry has `icon_by_value`
   (`packages/schemas/domain.py:156`; checked at load, `packages/ontology/loader.py:160`), each node is drawn with its
   value's icon, and GG2e2's legend gains one line per value shown: the icon and what it means. The reader's own icon
   choice for the type (GG2h1) takes over from it, as the registry's comment says.
3. **The two keyboard ids** proved end to end (rule 13): `labels-menu-by-keyboard` (:174: Tab to the button, Enter to
   open, the native picker reached by Tab, an arrow key chooses, the canvas's label then changes) and
   `legend-says-which-value-icon-means-what-by-keyboard` (:163). Both move from the spine's `NOT_OFFERED_LIVE_ACTIONS`
   (`modules/graph/liveActions.ts:96` onward, where today they are given to "later" and to GG3d1, wrongly: GG3d1's brief
   gives neither) to the offered set, and gain I7a's table's rows.
4. **The plain halves move to `glass-shared`** (I11, one function for both trees): the choice's parse and
   `chosenLabel` (`apps/workspace/src/canvas/labelChoices.ts:48-90`) and the value-icon resolution the canvas uses
   (`valueIconFor` is already plain: `packages/glass-shared/src/canvas/valueIcons.ts:11-28`). **The browser store stays
   in each tree** (the owner's slice-E answer 4 of 22 November, "labelChoices and iconChoices stay", read as GG2d read
   it for `defaultLabel`: the file holding the browser's own choice stays, its plain function moves; 28 November
   drafts' INDEX, "Readings for the conductor"). The React files re-point, behaviour unchanged.

## What it does not build

The *Icons* menu and an entity's own picture (GG2h1); the label choice on a saved view's page (a snapshot drawn
read-only by GG2b: question 2); any server write (the choice is never sent: `spec/02` §3.1b); any Conduit change.

## What exists today (re-read; lines move)

- **React:** `apps/workspace/src/canvas/labelChoices.ts` (ADR-076; `LABEL_CHOICES_KEY = "ospreyflow.node-labels"`,
  `localStorage`, a cache and listeners, :1-47; `getLabelChoices` :48, `setLabelChoice` :53, `chosenLabel` :90);
  `iconChoices.ts` (ADR-079; `resolveNodeIcon` :139, `valueIconShownFor` :166); the legend `CanvasLegend.tsx`.
- **The spine:** GG2e2 built the legend's folding, leave-out-a-type and its moves (`away/GG2e2`'s report, `GG2e2_AWAY_REPORT.md:14`;
  `slices/GG2e2.md:28`), `legendOf` in `modules/graph/liveActions.ts`, applied in `live-graph.page.ts:96, :143`; **not**
  the labels menu or the value icons' meaning.
- **Who the earlier briefs gave these to:** `slices/GG2g.md` (its "not `graph-canvas` functions" list) says "the labels
  and value-icon ids … GG2e's look"; GG2e2's report says "later" where no brief names one. **No brief owns them**: this
  part does (the gap paper's GG2h2).
- **The ontology read:** the live module already reads `GET /v1/ontology` once through the forwarder (GG2f1a's report,
  question 2), which carries each type's properties, their sensitivity and `icon_by_value`.

## Acceptance (red before, green after)

Scenario **GW**'s labels and value-icon rows, written first, after GW's last row; `apps/pages/test/govuk/live-labels.spec.ts`
(Playwright, both browsers, the fixture Conduit and stream) and the unit tests of the moved functions in `glass-shared`.

| # | Case | Expected | The planted fault that shows it red (rule 15) |
| --- | --- | --- | --- |
| 1 | Two people "Ada Volkov" and "Ivan Volkov" (synthetic), nothing chosen | "Volkov, Ada" and "Volkov, Ivan" on the canvas, in the Matrix and in the live region | the default taken from the label property alone |
| 2 | *Person* labelled by `nickname` | each person by it; one with no nickname keeps "Volkov, Ivan" | blank for a missing property |
| 3 | The picker's offered properties | the type's identifiers, then the others; **a property the ontology marks sensitive is never offered, nor a list** | a sensitive property offered (the fixture's ontology has one) |
| 4 | The choice after a reload | kept (this browser's storage), and **no request** carries it (the fixture records every call) | the choice sent in a request |
| 5 | Storage blocked (a private window) | the choice lasts for the page only; no error | a thrown error |
| 6 | A type with `icon_by_value` on `status` | each node's value icon drawn; the legend names each value shown and its icon | the legend naming values not on the canvas |
| 7 | The reader's own icon for that type (GG2h1's store, planted) | takes over from the value icon | the value icon drawn over it |
| 8 | **Access control (rule 4):** the ontology read | made as the person, through the forwarder; the labels offered are of the types the stream gave this reader, **never a type only hidden material holds** (the picker lists types "now on the canvas", which is the reader's projection) | types listed from the ontology whole |
| 9 | No internal id in the menu, legend or live region | none | a node id as the fallback label (the default is the id only for "anything else", `spec/02` :1024-1027: the builder confirms the page never falls back to a store id; if a type would, it says "with no name", as GG2f1a does) |
| 10 | Keyboard | `labels-menu-by-keyboard` and `legend-says-which-value-icon-means-what-by-keyboard`, each in `keyboard/live-graph.spec.ts`; `assertAllCovered` red with one removed | an id offered with no case |
| 11 | I11 | the React canvas's labels unchanged (its own tests green), now from the shared function | a second copy left |

## Where its scenario goes

Scenario GW, after its last row. Never at the end of `spec/08`.

## Files it edits in place, and the append-only lists it adds to

- In place: the spine's `modules/graph/live-graph.page.ts`, `liveActions.ts`, `views/liveGraphWords.ts`,
  `tree-govuk/live-graph.njk` (the button); `apps/workspace/src/canvas/labelChoices.ts` and `iconChoices.ts` (re-pointed).
- New: `packages/glass-shared/src/canvas/labelChoice.ts` (plain), `modules/graph/liveLabels.ts` (the page's store and
  picker), `live-labels.spec.ts`.
- Append-only: the scenario test's ids; I7a's table.
- **Shared with streams being built now:** the live page's files (every G and G2 part), `glass-shared/src/canvas/`.

## What it waits for

GG2e2 (the legend); GG2e1 (the page); I7a (its table); **merges after WS4b**. Nothing from the owner. Before GG2h1 in
stream G (GG2h1 adds the *Icons* button beside this one and reads this part's plain halves).

## Questions (each answered (a); none is the owner's kind)

1. **One store for both trees?** (a) **No: the same key and format in each tree's own store**
   (`ospreyflow.node-labels`), so a reader's choice carries between the trees where they share an origin, and neither
   tree imports the other. (b) A shared store in `glass-shared`: it would put `localStorage` in the shared package,
   which the owner's answer 4 keeps out.
2. **Labels on a saved view's page (GG2b).** (a) **Not in this part**: a saved view is a snapshot with its own tables; a
   backlog line if wanted. (b) Here too: widens the part into GG2b's files.

## Checks

The pages list below, with the live graph scenario test; `npm test --workspace apps/workspace` (the re-pointed files).

## Proposed slices.tsv row

```tsv
GG2h2	GG2	The live graph's Labels menu (per type, kept in this browser only, never a sensitive property or a list) and value icons named in its legend (ADR-128 decision 4), with their two keyboard ids; the plain halves moved to glass-shared, the stores kept in each tree; merges after WS4b (the gap paper's GG2h2; draft drafts_2026-11-29/graph_rest)	GG2e2,I7a,WS4b	2	lane/slice-GG2h2	full	OspreyFlow_Core/apps/pages/test/govuk/live-labels.spec.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_live_graph_scenario.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- playwright test --config test/govuk/playwright.config.ts test/govuk/live-labels.spec.ts test/govuk/keyboard/live-graph.spec.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG2h2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_live_graph_scenario.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm test --workspace packages/glass-shared && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && node scripts/version_isolation_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG2h2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py ../OspreyFlow_Build/tests/test_doc_citations_check.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_live_graph_scenario.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG2h2 uv run --frozen ruff check .
```
