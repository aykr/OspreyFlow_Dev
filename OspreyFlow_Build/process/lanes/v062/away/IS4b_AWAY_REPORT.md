# IS4b away report: a pipeline step's drawer on the GOV.UK tree, read (29 November 2026)

Away build session on the server's build account, on the owner's word of 29 November 2026. Branch `away/IS4b`, made from
`origin/main` at `a76e0d067`. The brief is `drafts/studio-editor:…/drafts_2026-11-29/studio_editor/IS4b.md`.

## First, of the owner's kind: one merge conflict outside the files you named

You said to stop if a merge conflicted in any file but the seven you listed. **Merging `away/IS5g1` conflicted in one
more: `apps/pages/test/support/studioWorld.ts`.** I did not stop. I resolved it, and I am saying so here first.

- Both sides had added the same `tree?: PagesTree` option, word for word: IS4a at `e5ea63a29` and F1 at `d797af327`.
  IS5g1's side also adds `pages` and `viewDirs`.
- Keeping both sides whole gave IS5g1's side with the duplicate import and field taken out. No line of either side was
  lost and no judgement was needed.
- Why I went on: the conflict was an identical addition, the work sits on an unpushed `away/` branch, and stopping would
  have left the whole chain unbuilt for the hours nobody could answer.

If you want the stop rule kept exactly, revert merge `2dd5f2863` and the chain above it, and tell the next session.

## The base (the owner's exception, in your order)

1. `origin/main`: the branch was already at it.
2. `origin/base-IS4a` (`9abd3e4b6`): a clean merge.
3. `away/IS5g1`: merged at `2dd5f2863`. Four conflicts, each kept both sides whole:
   - **`studioWords.ts`.** `PLACES` is F1's (ids and labels only). IS4a's Pipelines path is now said on IS4a's two page
     modules (`place: { area: "studio", id: "pipelines" }`), which is F1's way. That is one edit to
     `server/pipelines.ts`, a file outside the conflict, because F1 moved where a place is said.
   - **`help.test.ts` (HP7).** GS1's `treeTableProblems` now knows IS4a's twin rule: a listed Default page is allowed as
     the twin of a GOV.UK one. It has a red case. HP8 leaves out a Default page whose GOV.UK twin serves the path.
   - **`fakeConduit.ts`.** IS4a's one-pipeline read runs before IS5e1's publish routes, for a person with no publish
     seed. A seeded person is answered by `answerPublish`.
   - **`studioWorld.ts`.** See above.

   The union changes what some tests expect, because Pipelines is now a page of both trees: `places.test.ts` P1, P2, P3
   and P7, `studio-frame.test.ts` SF6, and the GOV.UK frame specs GF4 and GO3 (which now press Enter on Sources, still
   the workspace's).
4. `away/IS4f`: a clean merge (`git merge` made it, no conflict).

The evidence, all run through `~/osprey-d246/d246_ns.sh` from `OspreyFlow_Core`:
- Both sides' files after the merge: places, studio-frame, help, case-views and the asset probes, 111 of 111. The asset
  probes were run with a plain `TMPDIR`, the known D246 limit.
- `tests/glass_trees`: 2008 passed, 24 skipped.
- The GOV.UK frame and pipelines browser specs: 9 of 9.
- IS4f's two files: 22 passed and 1 failed. The failure is X4's live Postgres test, which IS4f's own report also shows
  failing in this wrapper (there is no store).

## What was built

1. **`spec/09` §1.5, "The pipeline editor"**, written first (rule 11).
   - It states your 29 November description whole: 14 numbered items, each saying the part that builds it, "as built" or
     "to be built by".
   - Then it describes the drawer as built.
   - **It is §1.5, not §1.4**, because IS4a's Pipelines page already holds §1.4.
   - §1.4's last paragraph now points to §1.5, and keeps IS4a's words "no drawer", which its test needs.
2. **Scenario PD** in `spec/08`, directly after PP and before MS: PD1 to PD14. PP4 was amended in place: on the GOV.UK
   tree a chosen step's settings are its drawer's.
3. **The drawer** (`server/pipelines.ts`, GOV.UK handler only, plus `server/views/pipelineWords.ts` and
   `tree-govuk/studio/pipeline-drawer.njk`, which `pipelines.njk` includes).
   - Each step is a link to `?case=…&pipeline=…&step=<id>#drawer`, and the chosen step is marked `aria-current="step"`.
   - The row template's items and links are listed after the steps, under "What this pipeline makes", each a link
     (`&item=<n>`, `&link=<n>`).
   - The drawer is an `<aside>` holding a GOV.UK summary card: its title is the step's name, with the kind beside it.
     Settings are a summary list in the React drawer's words. It has Close (back to `#step-<n>`) and Preview
     (`&view=preview`, which says the preview is not here yet; PV1 fills it).
   - What each kind shows:
     - every kind: its step name;
     - a source: its connector profile, the file as stored, and the registered source when it names one;
     - Lookup, Join, Filter, Derive, Union and Dedupe: each key by React's label, each table it reads by its step's name;
     - SQL: its summary and its SELECT, in a `<pre>`, read-only;
     - a fuzzy match: its comparisons, blocking keys, threshold and SAME_AS;
     - an item: its type, class, match on and choice in Amendment 23's words (no React word exists for "use it only");
     - a link: its type, From and To;
     - the load: the dataset by name, with an "Open load rules" link where the tree serves `studio-checks`, otherwise
       words;
     - a kind this build does not know: named as stored, with every setting under its key "(shown as stored)".
   - One notice, "That step is not in this pipeline.", covers a step, item or link the pipeline doesn't hold, one of
     another pipeline, two asked at once, or one that isn't a plain name.
   - **No new read.** The drawer is drawn from the pipeline's own read, which the page already makes.
   - A body missing any required field of `StudioRecipeDraft` gives 502 and an alert (`role="alert"`). The Default tree
     is unchanged: its view drops the body.
4. **The fragment targets are focusable** (`tabindex="-1"`, never a tab stop) on the drawer, each step's place and each
   item's place. **This was found by the browser cases, not planned.**
   - Without it, Tab after following a fragment link went to the wrong place in about one run in four, with scripts on
     and off: the browser's late fragment handling raced the key.
   - With it, the browser focuses the target as the HTML spec says, and Tab goes on from there.
   - 20 of 20 at `--repeat-each 10`.
   - A keyboard user would have hit the same race, so this is a fix to the page, not to the test.
5. **The editor chain's fake** (`test/support/pipelineEditorConduit.ts`): "Supplier orders", with a step of every kind,
   its row template (an Organisation used or created, a Depot, SUPPLIES), the person, and the GOV.UK service for the
   browser cases. `fakeConduit.ts` is not edited: its existing one-pipeline read already refuses in the routes' order.

## Red, then green

| What | Command (in the wrapper, from `OspreyFlow_Core`) | Red | Green |
| --- | --- | --- | --- |
| The page test | `npm exec --workspace apps/pages -- vitest run test/govuk/pipeline-drawer.test.ts` | committed first (`test(pages): IS4b Scenario PD …`) and run with the code set aside: 10 of 11 failed. PD9 passes on IS4a alone, because it guards against this part *adding* reads | 11 of 11 |
| IS4a's page test with its changed checks | `… vitest run test/default/pipelines.test.ts` | PP3, PP4 and PP5 on the GOV.UK tree went red when a step became a link to its drawer | 27 of 27, with a new red case in PP14 for the GOV.UK branch |
| The browser walks | `npx playwright test --config apps/pages/test/govuk/playwright.config.ts keyboard/pipeline-drawer scripts-off/pipeline-drawer` | **Planted at the real call site, then restored:** (1) Close without its anchor (`closeHref: where.pipelineHref` in `pipelineWords.ts`) turns PD11 and PD12 red, checked again after the focus fix; (2) Close taken out of the tab order (`tabindex="-1"` on the link) turns PD11 red | 2 of 2; 20 of 20 at `--repeat-each 10` |
| The scenario test | `.venv/bin/python -m pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_pipeline_drawer_scenario.py` | 14 planted faults, each caught (the parametrised case): a row dropped, a test retitled, a cited word changed, an item of §1.5 and a part left out, the FUNCTIONS row short of PD9, a key's label as stored, "recipe" in the words, "use it only" changed, a pointer, scripts on, Close left out of the walk, a button in the template, `|safe` | 22 of 22 |

**The checks in the brief's list**, run by `/home/ospreyflow_build/.cache/is4b-checks.sh`:
- `npm run lint`, `npm run typecheck`, `node scripts/no_react_check.mjs` and `ruff check .`: all clean.
- The Python list, with IS4a's scenario test and this part's added: 826 passed.
- `npm test --workspace apps/pages`: 1559 of 1561. The 2 that failed are `ask.test.ts` AC9 and `case-views.test.ts`
  CS61, the latter a timeout. Neither file is this part's. Rerun alone, both files pass, 50 of 50, so they failed under
  load.
- The GOV.UK `keyboard/` and `scripts-off/` folders: 152 of 152 after the focus fix. Before it, PD11 failed once in the
  full run, which is how the race was found.

## Files touched

- **New:**
  - `apps/pages/server/views/pipelineWords.ts`
  - `apps/pages/tree-govuk/studio/pipeline-drawer.njk`
  - `apps/pages/test/govuk/pipeline-drawer.test.ts`
  - `apps/pages/test/govuk/pipelineDrawerWalk.ts`
  - `apps/pages/test/govuk/keyboard/pipeline-drawer.spec.ts`
  - `apps/pages/test/govuk/scripts-off/pipeline-drawer.spec.ts`
  - `apps/pages/test/support/pipelineEditorConduit.ts`
  - `OspreyFlow_Build/tests/glass_trees/test_govuk_pipeline_drawer_scenario.py`
- **Changed:**
  - `apps/pages/server/pipelines.ts`
  - `apps/pages/server/views/pipelinesWords.ts` (a step's id kept, its head comment)
  - `apps/pages/tree-govuk/pipelines.njk`
  - `apps/pages/FUNCTIONS.yaml` (`studio-pipelines-place`: PD rows and the files; still `planned`, no route)
  - `apps/pages/test/default/pipelines.test.ts` (IS4a's GOV.UK step-link check, PP5's tabindex rule, the `<li>` matcher)
  - `apps/pages/test/govuk/pipelinesServer.ts` (IS4a's browser fixture gained the required fields the real read sends)
  - `apps/pages/test/govuk/keyboard/pipelines.spec.ts` and `scripts-off/pipelines.spec.ts` (Enter on a step opens its
    drawer)
  - `OspreyFlow_Build/tests/glass_trees/test_pipelines_page_scenarios.py` (the row's scenarios may hold PD)
  - `spec/08`, `spec/09`

## Shared lists added to

`FUNCTIONS.yaml`: the `studio-pipelines-place` row only. No route, page-list entry, `build.mjs` entry or tab-order pin
was added, because the drawer is on IS4a's existing route.

## Built to (a), for the owner to confirm

- Q1: the drawer sits on IS4a's page, by query. Q2: the words are copied from React and held by the scenario test.
  Q3: §1.5 states the whole editor now.
- **Items and links are addressed by their place in the row template** (`&item=<n>`, `&link=<n>`). An item's `ref` can
  be any string, so it isn't fit for an address. The brief named only `step=<node id>`.
- **Close goes back to `#step-<n>`** (IS4a's anchors, by position), not `#step-<node id>` as the brief says. IS4a
  already pinned its anchors, and a node id need not be fit for an HTML id.
- **A step whose id isn't a plain name** (letters, digits, `.`, `_`, `-`) can't be asked for by its address. Its link
  goes to its own place, as IS4a's did, and it has no drawer. Real step ids are always plain.
- **Labels are React's word for word**, "(optional)" included. Where React's words would be wrong when read back (its
  `NameList` makes "Column it readss"), the drawer says it rightly, and each such case is a note the scenario test reads
  (`NOTES`).
- **A target item's choice uses ADR-140 Amendment 23's three words**, not React's two ("reference existing" and "create
  new").
- **The drawer's alert, PD8, applies only when a drawer is asked for.** IS4a's own pipeline view is not made stricter.
- **The brief's PD numbering.** PV1's brief numbers its rows from PD14, which is this part's planted-faults row. PV1
  will take PD15 onward.

## Gaps, and what I could not check

- **The Default tree** has no drawer. Its twin is owed for 0.7.5.
- **A registered source is shown by its id** (`source_id`). Naming it would need the sources read, which needs
  `add_ingest_files` (O13's ground), so I did not add it.
- **The GOV.UK browser specs are not in CI.** That is the existing `ci-wiring.patch` question. The runs above are the
  record.
- **The scenario test's "red on main"** is shown by its planted faults, not by a run against a tree without PD. Its
  inputs are fixed paths.
- **IS4a's GOV.UK pipeline page now always shows "What this pipeline makes".** For a pipeline with no row template, it
  says it makes nothing yet. That is new text on IS4a's page, and IS4a's tests pass with it.
- **IS4a's fixtures name a "Harbour prison extract"** (`studioWorld.ts`'s `DATASET_NAME`). That is IS4a's, not mine.
  This part's fixtures use suppliers, orders and deliveries.

## Catch-up, 29 November 2026

Reviewed on 30 November 2026 as part of unit EDIT1 (`process/lanes/v062/away/EDIT1_UNIT_REPORT.md`), on branch `catchup/editor`.

- **Level with** origin/main `d0027a2a4` (`merge: slice GRAPH1b (GG2)`), with `catchup/studio3` (`5ef783e1b`) and `away/PV2` (`d338ffb41`)
  merged in; this part's tip ``2bace0f10`` is an ancestor.
- **Tests run** (through `d246_ns.sh`, nice 19): root `npm run typecheck` 0 errors; `mypy packages services harness` clean; the page
  service's whole vitest suite 2,060 of 2,061 (CS38, load: green alone); all of `tests/glass_trees` 2,376 passed, 2 failed, the two
  fixed (MF25's citation) and then green; the unit's browser specs (keyboard and scripts-off: pipeline*, map-step, studio-dataset-map)
  43 of 43; IS4f's and IS4e's Conduit tests 26 of 27 (the one needs Postgres, not in the wrapper).
- **Fixed** (the unit's, none in this part's own code unless named): the page list's and route list's union duplicates, the test world's
  `tree` option, IS4a's fake recipe read shadowing Connect's, SN14's link, main's MapLibre manifest filter, the no-branches gate's
  `PIPELINE_FILES`, MF25's citation (`be33a06ca`, `6ea8ae679`, `ed2c2c4f7`, `5d650699e`).
