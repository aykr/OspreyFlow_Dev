# Slice I7a · I7 · The page service's keyboard coverage test: every action registry a GOV.UK page offers has a proving `assertAllCovered`, and every id it does not offer yet is listed with the part that will (a draft)

**Status: a draft, not ruled.** Written 29 November 2026 by an away drafting session on the server's build account
(branch `drafts/graph-rest`, read from `origin/main` at `cb78fbec1`, and from a snapshot of `away/GG2g4`, which holds the
whole graph spine built away: GG2b to GG2g4). No row in `slices.tsv`. **Size S.** No Sigma, no page: it may merge before
WS4b.

**Is it already built, or merged under another name?** **No, on both counts.** Checked:
- No `registryCoverage.test.ts`, no `assertedNamesIn` and no `ALL_REGISTRIES` import exists under `apps/pages` on main or
  on any `away/*` branch (each branch's tree searched).
- No pages spec on main imports `apps/provedActions.ts`. Neither pages Playwright config names a `globalSetup`
  (`apps/pages/keyboard/playwright.config.ts:9-18`, `apps/pages/test/govuk/playwright.config.ts:15-24`), so a pages
  `assertAllCovered` would throw today (`apps/provedActions.ts:37-44`).
- **The nearest thing is inside a cut row:** GG4e2 (`slices.tsv` row 166, not merged, not built: no `away/GG4e2`) names
  `apps/pages/test/govuk/keyboard/registryCoverage.test.ts` among its acceptance files and builds it **for
  `BOARD_ACTIONS` alone** (`slices/GG4e2.md:38-56`). The away spine asserts two registries per spec
  (`CANVAS_ACTIONS` at `keyboard/live-graph.spec.ts:659` and `saved-view.spec.ts:197`, `MATRIX_ACTIONS` at
  `live-graph.spec.ts:660` and `view-matrix.spec.ts:165`) and keeps the live page's not-offered ids in
  `modules/graph/liveActions.ts:96` (`NOT_OFFERED_LIVE_ACTIONS`), checked by `live-graph-actions.test.ts:118-119`, but
  no test scans the folder.

So I7's second half, "`registryCoverage.test.ts` pointed at each folder" (`spec/06_DECISIONS.md:41231`, I7's row), has
no part that does it for the page service as a whole. This part is it, and GG4e2 then adds `BOARD_ACTIONS` to it rather
than making the file.

## What it builds

1. **`apps/pages/test/govuk/keyboard/registryCoverage.test.ts`** (vitest), built as the workspace's
   (`apps/workspace/keyboard/registryCoverage.test.ts:57-74`: a text scan of the folder's `*.spec.ts` for
   `assertAllCovered`, reading a literal or a once-declared string `const`). Its scan function is **imported from the
   workspace file's exported `assertedNamesIn`** if the workspaces allow it, or moved to a plain module both import
   (question 2), never copied.
2. **An append-only table, `apps/pages/test/govuk/keyboard/pageRegistries.ts`**: for each registry a GOV.UK page offers
   any id of, the registry's name and **the ids not yet offered, each with the part that will offer it** (or `unowned`,
   which goes to the backlog). A registry no GOV.UK page offers anything of is not in the table and not tested: the
   workspace's own test holds it (question 1).
3. **The test's cases:** (i) every registry in the table has an `assertAllCovered` call in the folder; (ii) every id of
   that registry is offered (its spec proves it) or listed as not yet offered, never both, never neither; (iii) every
   `unowned` or slice name is a real id in `slices.tsv` or the literal `unowned`; (iv) every first argument the scan
   cannot read is said, as the workspace's test says it.
4. **`globalSetup: "../../../provedActions.ts"`** in `apps/pages/test/govuk/playwright.config.ts` (the away spine has
   this line at `:18`; whichever of I7a and GG2b merges second takes the other's line).
5. **The first rows, from what is on main when it is built:** none of the GOV.UK keyboard specs on main names a registry
   id (`keyboard/admin-people.spec.ts`, `boards.spec.ts`, `cases.spec.ts` and the rest prove their pages by their own
   cases). So on main the table starts **empty and the test is green vacuously, which is red-proved, not trusted**
   (rule 15): its cases run against planted tables (below). Each part that offers a registry's first id adds the
   registry's row in the same change (rule 13).

## What it does not build

No keyboard case for any action; no page; no change to any registry in `glass-shared`; no change to the workspace's or
the harness's coverage tests; no CI wiring (the pages keyboard runner's CI job is the owner's diff,
`apps/pages/keyboard/ci-wiring.patch`, and is not touched).

## What exists today (re-read at `cb78fbec1`; lines move)

- **I7** (`spec/06_DECISIONS.md:41231`): "a registry per module in `glass-shared`'s action registry, with
  `assertAllCovered` per tree's keyboard folder; `registryCoverage.test.ts` pointed at each folder", failing on "an
  action registered with no step".
- **The workspace's test** (`apps/workspace/keyboard/registryCoverage.test.ts`): `assertedNamesIn` (:28-53), the folder
  scan (:57-74), one case per registry over `ALL_REGISTRIES` (:146-156), and "ALL_REGISTRIES is not itself empty".
- **The harness's test** (`apps/harness/keyboard/registryCoverage.test.ts:6-15, :38-41`) scans for
  `defineActionRegistry(` instead, because importing one registry fills them all.
- **`ALL_REGISTRIES`** (`packages/glass-shared/src/keyboard/actionRegistry.ts:49`, filled at :55): 65 registries, from
  `CANVAS_ACTIONS` (:67) to `SAVED_VIEWS_PANEL_ACTIONS` (:1393), all written for the workspace. **A pages test over all
  65 would be red for 65 on main and 63 on the spine**, which is why the table names only what a page offers.
- **`apps/provedActions.ts`** (CO3e): the run's folder (:31-35), `registerCovered` (:53-59), `assertAllCovered`
  (:61-74), refusing in words with no folder (:37-44).

## Acceptance (red before, green after)

`apps/pages/test/govuk/keyboard/registryCoverage.test.ts` (new; red on main because it does not exist). Each case red
first against a planted table or planted spec text, **in the shape the real specs and table take** (rule 15's second
paragraph: a registry name passed through a `const`, as the spine's specs pass it).

| # | Case | Expected | The planted fault that shows it red |
| --- | --- | --- | --- |
| 1 | A table row for `CANVAS_ACTIONS` and no spec calling `assertAllCovered` for it | red, naming the registry | the scan reading comment text as a call |
| 2 | A spec calling it through `const REGISTRY = "CANVAS_ACTIONS"` | read as asserted | a scan that reads literals only |
| 3 | An id both offered (proved in a spec's `registerCovered`) and listed as not offered | red, naming it | a check of "listed" only |
| 4 | An id of a tabled registry neither offered nor listed | red | a check that walks the listed ids, not the registry's |
| 5 | A listed id naming a part that is not a row in `slices.tsv` and not `unowned` | red | the name not checked |
| 6 | A first argument the scan cannot read (a template literal) | said, with its file | read as unasserted |
| 7 | The table on main (empty) | green, and the test says how many registries it holds (0) | — |
| 8 | `globalSetup` | the govuk config names `apps/provedActions.ts`; a pages spec's `assertAllCovered` runs | the line absent (the helper throws) |

**Access control:** none of its own: it reads source files and makes no request. It changes no read path (rule 4 does
not apply), and says so.

## Where its scenario goes

No scenario section: it is a test of the tests. One sentence in `spec/02_GLASS_FRONTEND.md`'s keyboard section, where
I7 is restated for the page service if it is (the builder finds the paragraph; if none restates it, no spec edit).

## Files it edits in place, and the append-only lists it adds to

- New: `apps/pages/test/govuk/keyboard/registryCoverage.test.ts`, `pageRegistries.ts`.
- In place: `apps/pages/test/govuk/playwright.config.ts` (one line, which the spine's GG2b also adds).
- Possibly, by question 2: `apps/workspace/keyboard/registryCoverage.test.ts` (the scan moved out, behaviour unchanged).
- **`pageRegistries.ts` is itself a new append-only list.** Proposed to join `test_page_lists_merge.py`'s union-merged
  lists, so that GG2b, GG2e2, GG2f1a to GG2g4, GG4e2, GG2h1 to GG2h3 and GG3d1 onward each add their rows without a
  conflict (the conductor's word, rule 5).

## What it waits for

Nothing unmerged. **It should merge before GG2b, GG4e2 and every graph part**, which then add rows to its table instead
of each writing the file. GG4e2's row names this file in its acceptance files: at cutting, GG4e2's brief says "adds
`BOARD_ACTIONS`' row to I7a's table" (a conductor's edit to a cut row's words; its acceptance files unchanged).

## Questions (each answered (a); none is the owner's kind)

1. **Which registries the test holds.** (a) **Those a GOV.UK page offers at least one id of, listed in the table.** A
   registry is added by the part that offers its first id. (b) All 65, each with every id listed as not offered: a
   65-registry list of `unowned` the backlog cannot use.
2. **Where the scan function lives.** (a) **Moved to a plain module beside `apps/provedActions.ts`
   (`apps/registryScan.ts`), imported by both tests**, the workspace's behaviour unchanged and its own cases kept. (b)
   Imported across workspaces from the workspace's test file: a test importing a test.
3. **The away spine's own not-offered list** (`liveActions.ts:96`). (a) **Left where it is**: it is the live page's
   offer, which the module reads; the table names the same ids by reading that export, never a second copy. (b) Moved
   into the table.

## Checks

The pages list below. The workspace's `registryCoverage.test.ts` stays green (question 2).

## Proposed slices.tsv row

```tsv
I7a	I7	The page service's keyboard coverage test (I7's second half for the GOV.UK tree): every action registry a GOV.UK page offers has a proving assertAllCovered in test/govuk/keyboard, every id not yet offered is listed with the part that will offer it, the scan shared with the workspace's; the govuk config's globalSetup; merges before GG2b and GG4e2, which add their rows (draft drafts_2026-11-29/graph_rest)	-	2	lane/slice-I7a	full	OspreyFlow_Core/apps/pages/test/govuk/keyboard/registryCoverage.test.ts	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/keyboard/registryCoverage.test.ts && npm exec --workspace apps/workspace -- vitest run keyboard/registryCoverage.test.ts	cd OspreyFlow_Core && npm test --workspace apps/pages && npm test --workspace packages/glass-shared && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && node scripts/version_isolation_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/I7a uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py ../OspreyFlow_Build/tests/test_doc_citations_check.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/I7a uv run --frozen ruff check .
```
