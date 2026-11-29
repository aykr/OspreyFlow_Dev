# GG2d away report: the Matrix on GG2b's saved view page (29 November 2026, D246 away build)

Branch `away/GG2d` in `~/away-spine`, cut from `away/GG2b` (its report commit). Nothing was pushed or merged; `main` is untouched.
Every test ran through `REPO=~/away-spine ~/osprey-d246/d246_ns.sh` from `OspreyFlow_Core`, at nice 19. All data is synthetic.
Worked from `slices/GG2d.md`, `RULINGS.md` (O2 (a), 28 November: the strength and rarity sort left off a saved view, said in words,
offered on GG2e2's live Matrix), `CLAUDE.md` and GG2b's page.

Not edited: `OspreyFlow_Core/Makefile`, `.github/workflows/ci.yml`, `spec/06_DECISIONS.md`, `spec/ADR_RESERVATIONS.md`,
`osprey.yaml`, `data/`. No decision record changes; no diff for the owner from this part. **No owner's question stops it** (O2 is
answered (a) and built so). It merges after WS4b with GG2b (decision 9).

## What was built

- **The move (I11), its own commit `e368e9079`.** `matrixRows.ts` and its test moved from `apps/workspace/src/matrix/` to
  `packages/glass-shared/src/matrix/`; `entityRows` and `linkRows` take the label as a parameter. `defaultLabel` moved to
  `packages/glass-shared/src/canvas/defaultLabel.ts` with its text reader (`asLabelText`) and `IDENTIFYING`, split into `namedLabel`
  (no id) and `defaultLabel` (`namedLabel ?? id`, the workspace's rule unchanged). `labelChoices.ts` keeps the browser's own choice and
  re-exports `defaultLabel`; `MatrixView.tsx` passes its canvas's `nodeLabel`. The workspace's 412 test files (3,991 tests), the shared
  package's 492 tests and the moved test pass.
- **One row shape, two sources** (`9ef4ec433`): `entityRowsOf` and `linkRowsOf` build the same rows from lists, through the same
  `entityRow`/`linkRow` functions the graph versions use; a shared test holds the lists' rows equal to the graph's, row for row. The
  page service builds its rows from the view's lists, so its server bundles no graph library (bundling graphology brought a bare
  `events` import into the compiled service, which `buildLayout.test.ts` refuses).
- **The Matrix** (`server/views/matrixWords.ts`, `tree-govuk/saved-view.njk`) takes the place of GG2b's "The graph as tables": *Entities*
  (Name as row header, Type, Marking, Provenance in words, Links in view) and *Links* (the type's label as row header, From, To, Marking,
  Provenance), the workspace Matrix's caption word for word ("Entities in this view, 4,213. Sorted by name, A to Z. Rows 1 to 100 of
  4,213."), every column's header a sort link (`?sort=&order=` for Entities, `?linksort=&linkorder=` for Links; whole set sorted, then
  paged by `?entities=`/`?links=`), `aria-sort` on the sorted column, default by the first column A to Z as the workspace's Matrix. A
  row's `data-id` is its place in the route's answer (`e<n>`, `l<n>`, and a link's `data-from`/`data-to`), never an id. A "Skip to the
  Matrix" link reaches its heading. "Sorting links by connection strength is offered on the live graph." is said; no strength or
  rarity column and no request to either route (O2 (a)).
- **An item with no name or identifier** is "A Person with no name" / "An Organisation with no name", never its id (GG2b's "Unnamed
  <type>" became this).
- **The strict reader** now reads an element's `handling.classification` and `provenance.state` (one of `ProvenanceState`'s three) and
  keeps its properties for the label choice; the census moves `handling` and `provenance` from left out to drawn.
- **`modules/matrix.ts`**, a plain page module (no drawing library, no React): each table an ARIA grid with the workspace's keys (one Tab
  stop; arrows; Home/End and Ctrl corners; Page Down/Up follow the table's page links and come back to the grid; Enter on a heading
  follows its sort link; Enter selects a row; Space toggles it). It redraws names by the reader's own label choice (the workspace's
  `localStorage` key) from the graph module's read, handed over as a `saved-view:read` event: no request of its own.
- **`spec/02` corrected** (rule 11, item 6): the Matrix's "no request of its own" now names `POST …/connection-strength` and `POST
  …/rarity`, why, and that the saved view's Matrix asks nothing beyond the page's read.
- **The row**: `matrix-ownership` carries slice `GG2d` and GV17 to GV28 (route empty); `KNOWN_WITHOUT_SCENARIO` no longer lists it.
- **Scenario GV**: rows GV17 to GV28 directly after GG2b's, and a paragraph for the Matrix; the left-out sentence updated.

## Commits

| Commit | What |
| --- | --- |
| `e77509f1a` | **Written first and red**: GV17 to GV28, the scenario test extended, `view-matrix.test.ts`. |
| `e368e9079` | **The move**, behaviour unchanged. |
| `d3a48d666` | The Matrix, server half and module (work in progress). |
| `c6ca97893` | The row, `spec/02`, the page turn's focus, GG2b's cases read through the Matrix, the keyboard spec. |
| `9ef4ec433` | Rows from lists through one row shape; the build check's bare-import reader reads the keyword only. |
| this commit | This report and its records. |

## The red run and the green runs

**Red** (`GG2d_records/red-1.txt`), before any Matrix code:

```
REPO=~/away-spine bash ~/osprey-d246/d246_ns.sh npm exec --workspace apps/pages -- vitest run test/govuk/view-matrix.test.ts
  -> FAIL: Cannot find module '../../server/views/matrixWords.js' (no tests ran)
… pytest … tests/glass_trees/test_govuk_saved_view_scenario.py
  -> 44 failed
```

**Green** (`GG2d_records/checks-green.txt`):

| Command (through `d246_ns.sh`) | Result |
| --- | --- |
| `vitest run test/govuk/view-matrix.test.ts test/govuk/saved-view.test.ts` | 12 and 16 of 16 |
| `TMPDIR=/tmp/plain npm test --workspace apps/pages` | 1,264 of 1,265; the one, `pack-trends.test.ts` TS6, a load stall, green alone on its one rerun (20 of 20). It also flaked once in an earlier full run with `cases-new.test.ts` CS38, also green alone. |
| `npm test --workspace packages/glass-shared` | 492 of 492 |
| `npm test --workspace apps/workspace` | 3,991 of 3,991 (412 files) |
| `npm run test:govuk --workspace apps/pages -- saved-view.spec.ts view-matrix.spec.ts` | 27 of 27 (Chromium) |
| `npm run test:csp … saved-view.spec.ts --project chromium` | 1 of 1 (WebKit cannot launch on this server, as in GG2b) |
| lint, typecheck, `no_react_check.mjs`, `version_isolation_check.mjs`, `ruff check .` | clean / PASS |
| the brief's pytest list (with `test_glass_shared_plain_logic.py`), plus boards and document | 1,085 passed |

`test_no_sigma_page_merges_in_the_window.py` is as in GG2b: its real-tree case red while the window is open (decision 9).

## The planted faults (rule 15): all 14 red (`GG2d_records/plants.txt`, `plants_gg2d.json`)

GV17 a relative import of `./matrixRows` left in the workspace · GV18 an inferred item said "Asserted" · GV19 the caption removed ·
GV20 the page's own 100 rows sorted alone · GV21 a count the rows did not give (the caption's total plus one) · GV22 every cell left
in the tab order (browser) · GV23 `turn-the-page`'s proof removed (`assertAllCovered` red); a canvas-bound id offered · GV24 a request
to `connection-strength` from the module · GV25 an id-like fallback reaching the page · GV26 the server reacting to a label-choice
cookie; the module not redrawing (browser) · GV27 an item's id as a row's `data-id` · GV28 `import "sigma"` in the moved file.

## Questions, and what I chose (none is the owner's kind)

1. **The default order.** GG2b drew the route's order; the workspace's Matrix opens sorted by its first column, A to Z. **Chosen:** the
   workspace's (one Matrix), so GG2b's cases now read the Matrix sorted by name.
2. **Two sorts on one page.** The brief names one `?sort=`. **Chosen:** `sort`/`order` for Entities and `linksort`/`linkorder` for
   Links, each table's page kept when the other is sorted; a sort or order no column has is the 404 page.
3. **The label choice needs the items' properties**, which the markup must not carry (rule 7). **Chosen:** the graph module hands its
   own read to the Matrix module (`saved-view:read`), so the choice works with no further request; without the graph's read (its read
   failed) the server's default names stay.
4. **No graph library on the server** (above): list builders sharing the graph builders' row functions, held equal by a test.
5. **`buildLayout.test.ts`'s bare-import reader** read the string `"from"` followed by another string as an import. **Chosen:** it reads
   the keyword only (a quote, word character, dot or `$` before it is not the keyword), with a case that real imports, requires and
   dynamic imports are still found and one that a column key is not. Its own planted builds stay red.
6. **GG2b's plant record** was taken on `away/GG2b`; several of its anchors (the plain tables) are gone here. The Matrix's plants above
   cover the replaced behaviour (paging GV19, ids GV27, order GV20).

## What the Mac's verifier should look at first

1. The move: `packages/glass-shared/src/matrix/matrixRows.ts`, `canvas/defaultLabel.ts`, and the workspace's three edited files (import
   lines, the label passed in). The workspace keyboard spec `apps/workspace/keyboard/matrix.spec.ts` was **not run here** (it needs the
   workspace's own harness): run it on the Mac.
2. `buildLayout.test.ts`'s reader change (question 5).
3. WebKit for `test/csp/saved-view.spec.ts`.
4. `keyboard/view-matrix.spec.ts` against the workspace Matrix's own keys.
