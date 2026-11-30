# EDIT1 unit report: the pipeline editor (IS4b to PV2), for the conductor (30 November 2026)

Away review session on the server's build account, working alone, on the owner's word of 30 November 2026. Branch `catchup/editor`,
cut from origin/main and **level with origin/main `d0027a2a4`** (`merge: slice GRAPH1b (GG2) lane/slice-GRAPH1b`); nothing pushed,
`main` untouched, no history rewritten, no container started. Every test ran through `~/osprey-d246/d246_ns.sh` at nice 19 from this
worktree's `OspreyFlow_Core`, with `REPO` set to the worktree. Synthetic data only. Reviewed fast, under the owner's rule of
29 November: only what stops an install, a start, an upgrade or a part doing its job holds a part.

**In one line:** all nineteen parts (and IS4f, which the chain carries) are in, every merge fault found is fixed, and every test of
the unit is green except what needs a store or is timing under this server's load (each shown green with a quieter run or a longer
timeout). **Nothing holds a part.** WS4b is on main (`b14c46f2c`), so the Sigma window no longer holds IS4m2a, IS4m2b or PV2.

## 1. The parts, in order

The chain is linear: each `away/<ID>` is an ancestor of `away/PV2` (`git merge-base --is-ancestor`, all twenty checked), so one merge
brought them all in. The base, `catchup/studio3` (`5ef783e1b`, the reviewed Studio pages), was **not** an ancestor of PV2 and was merged
in first. `away/IS2b1` was stopped, is not part of this unit and is not an ancestor.

| # | Part | Tip | What it is |
| --- | --- | --- | --- |
| 1 | IS4b | `2bace0f10` | A step's drawer on the GOV.UK Pipelines page, read only |
| 2 | PV1 | `e76dfe002` | The drawer's Preview: up to ten rows at a step; what the targets would make, as tables |
| 3 | IS4d | `b8f05cd3b` | The definition read and edited by form (PUT `…/pipeline/yaml`; a per-page form limit up to 1 MiB) |
| 4 | IS4c1 | `9f53b6938` | Editing by form: the working copy, Save, a source, the one-input steps (`glass-shared/ingest/pipelineEdit.ts`) |
| 5 | IS4c2 | `7790daef6` | Join, Union and the line form |
| — | IS4f | `1dc518bd6` | "Use it only" in the engine (X4): the hold, release as the held run's principal (Conduit only, no page) |
| 6 | IS4c3 | `fc1a67fe4` | Target items and links, the three choices, the two-part save |
| 7 | IS4h | `76286c7e9` | Edit as SQL and the fuzzy match, for `write_sql_transforms` holders |
| 8 | IS4e | `f49f5acde` | Test, Deploy and Deploy-and-run from the editor; the Conduit's finish refusal (O3 (a)) |
| 9 | IS4g1 | `62c791c90` | The canvas drawn by the server as plain SVG (`pipelineLayout.ts`) |
| 10 | IS4g2a | `b53105895` | The palette; boxes added, chosen and removed (`modules/pipeline-canvas.ts`) |
| 11 | IS4g2b | `0a8c110f2` | The dots: joined by pointer or by keyboard; L and Delete |
| 12 | IS4g2c | `5897c46e9` | Items dropped and links drawn; the canvas's own address `/studio/pipelines/canvas` |
| 13 | IS4m1a | `2c5b4d13b` | The Map step's bindings by form (`server/mapStep.ts`) |
| 14 | IS4m1b | `6d875dc90` | The suggested mapping (`glass-shared/ingest/suggestMapping.ts`) and Preview handling |
| 15 | DM1 | `fe1fee80c` | The dataset map drawn (`views/datasetMapDrawing.ts`) |
| 16 | DM2 | `55314d428` | The map's detail panel and its actions |
| 17 | IS4m2a | `8f38ecc17` | The row template drawn with GG2b's graph module (`modules/graph/map-template.page.ts`) |
| 18 | IS4m2b | `55cb5befd` | A column bound by drag or keyboard; the Map step's address `/studio/pipelines/map` |
| 19 | PV2 | `d338ffb41` | The graph preview drawn (`modules/graph/preview-graph.page.ts`, `/studio/pipelines/preview`) |

**Where to split it (nineteen is over ten).** The chain is linear, so a split can only be at a prefix:
- **EDIT1a = IS4b to IS4e, with IS4f** (parts 1 to 8: the editor by form, and its Test and Deploy; no canvas, no Sigma);
- **EDIT1b = IS4g1 to DM2** (parts 9 to 16: the server-drawn canvas, the Map step by form, and the dataset map);
- **EDIT1c = IS4m2a, IS4m2b, PV2** (parts 17 to 19: the three Sigma pages, which WS4b no longer holds).
IS4f must go with EDIT1a: IS4c3 is cut from it.

## 2. How the branch was made

- `git fetch origin`; the branch was level with origin/main `d0027a2a4`, and stayed so.
- `git merge catchup/studio3` (`bd83057f9`). Ten conflicts, all in shared lists or in tests that pin them:
  spec/08, `glassShared.d.ts`, `fakeConduit.ts`, `help.test.ts`, `studioWorld.ts` (both sides kept); `studioWords.ts` (F1's
  places-without-paths, studio3's); `test_route_pins.py` (both lists); `test_govuk_alert_queue_scenario.py`, `test_govuk_help_scenario.py`
  and `test_tree_parity.py` (studio3's generic checks, with main's 53 rows). `fakeConduit.ts`: the old `/sources` handler, which studio3
  had replaced with `answerSources`, was dropped; IS4a's one-pipeline read was kept.
- `git merge away/PV2` (`9b9003c8d`). Eleven conflicts: `primitives.css`, `glassShared.d.ts` (both kept);
  `app.ts` (main's 32 kB form limit with IS4d's per-page larger limits); `studio-frame.test.ts` and `places.test.ts` (Sources **and**
  Pipelines are GOV.UK pages now); `help.test.ts` (PV2's twin case); `test_functions_yaml.py` (main's removals from
  `KNOWN_WITHOUT_SCENARIO` kept: the list only shrinks); `test_route_pins.py`, `test_tree_parity.py`, `studioWorld.ts`, `fakeConduit.ts`.
- Then the fixes in §4.

## 3. The acceptance commands (the union of the parts'), and what was run

From `OspreyFlow_Core`, through `d246_ns.sh`:
```
npm exec --workspace apps/pages -- vitest run test/govuk/pipeline-drawer.test.ts test/govuk/pipeline-preview.test.ts \
  test/govuk/pipeline-definition.test.ts test/govuk/pipeline-editing.test.ts test/govuk/pipeline-joining.test.ts \
  test/govuk/pipeline-targets.test.ts test/govuk/pipeline-expert.test.ts test/govuk/pipeline-actions.test.ts \
  test/govuk/pipeline-canvas.test.ts test/govuk/pipeline-canvas-edit.test.ts test/govuk/map-step.test.ts \
  test/govuk/dataset-map-drawn.test.ts test/govuk/dataset-map-panel.test.ts test/govuk/map-template.test.ts \
  test/govuk/pipeline-preview-graph.test.ts
npm exec --workspace packages/glass-shared -- vitest run src/ingest/pipelineEdit.test.ts src/ingest/suggestMapping.test.ts
npx playwright test --config apps/pages/test/govuk/playwright.config.ts keyboard/pipeline scripts-off/pipeline \
  keyboard/map-step scripts-off/map-step keyboard/studio-dataset-map scripts-off/studio-dataset-map
.venv/bin/python -m pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees
ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 .venv/bin/python -m pytest -c ../OspreyFlow_Build/pytest.ini -q -p no:randomly \
  ../OspreyFlow_Build/tests/ingest/test_use_it_only.py ../OspreyFlow_Build/tests/services/api/test_use_it_only_held_rows_routes.py \
  ../OspreyFlow_Build/tests/services/api/test_pipeline_writes_nothing.py
.venv/bin/python -m mypy packages services harness
npm run typecheck
```

| Run | Result |
| --- | --- |
| `npm run typecheck` (root, as CI) | **0 errors** after §4's fixes (50 before: `WorldOptions.tree` lost in the merge) |
| `tsc -p apps/pages/tsconfig.build.json` (the service's build) | **clean** after §4 (the page list's union duplicates were TS2300) |
| `mypy packages services harness` | **no issues in 505 files** |
| `npm test --workspace apps/pages` (the page service, all of it; `TMPDIR=/tmp/plain-edit1`) | **2,060 of 2,061**; the one (CS38, `cases-new.test.ts`) passes alone (21 of 21): load |
| — the same, first runs, before §4's fixes | 28 failed, then 21: the merge faults in §4, plus the timing and wrapper reds below |
| GV3, GV19, CS61 (4,213-row views) and the two traversal probes | red under load and the namespace's dot-folder TMPDIR, as GRAPH1 recorded; **83 of 83** with `--testTimeout=60000` and a plain TMPDIR |
| `tests/glass_trees` (all of it) | **2,376 passed, 2 failed** (MF25's citation, fixed in §4, then 16 of 16); 24 skipped |
| IS4f's and IS4e's Conduit tests | **26 passed, 1 failed**: `test_a_held_row_shows_nothing_its_reader_may_not_read`, a Postgres connection refused (port 9: no store in the wrapper, as IS4f recorded) |
| The parts' browser specs (above) | **43 of 43** (`TMPDIR=/tmp/plain-edit1`) |

## 4. Fixed on this branch by this review

Each was red in the run named, and green after.

1. **`apps/pages/server/pageList.ts`**: the union merge kept nine pages and their imports twice (`studioPipelines`, `askPage`,
   `savedViewPage` …): TS2300 in the service's build, so **the service would not build**. Deduplicated, first kept (`be33a06ca`).
2. **`apps/pages/test/support/studioWorld.ts`**: `WorldOptions.tree` lost when both sides held one: 50 type errors (`be33a06ca`).
3. **`OspreyFlow_Build/tools/no_branches_check.py`**: IS4g1's `glass-shared/src/ingest/pipelineLayout.test.ts` names a pipeline's
   parallel branches; named in `PIPELINE_FILES` as `pipelineEdit.test.ts` is. The gate's own plant test was red (`be33a06ca`).
4. **`apps/pages/tree-govuk/routes.yaml`**: seven paths listed twice by the union merge; 74 `glass_trees` tests red, and
   `createApp`'s route check (`6ea8ae679`).
5. **`apps/pages/test/support/fakeConduit.ts`**: IS4a's one-pipeline read answered Connect's draft read with a 404, so Connect
   (IS5f1) said it was not available: CN1, CN2, CN5, CN15, CN23 to CN29 red. It now passes on a draft Connect's fake holds (`ed2c2c4f7`).
6. **`apps/pages/test/govuk/studio-source.test.ts` SN14**: Open in a pipeline now goes to `/studio/pipelines` (a GOV.UK page since
   IS4a, read through F1's `place`); the test still expected the workspace (`ed2c2c4f7`).
7. **`apps/pages/test/server/bundleRules.test.ts`**: main's MapLibre check filtered the manifest by `/map/`, which IS4m2a's
   `modules/graph/map-template.page.ts` matched; it filters by `modules/map/` (`ed2c2c4f7`).
8. **`spec/08` MF25**: cited `DRAWING_MODULES = { graph: ["sigma"] };`, which main's map module changed; cites the name, as PD44 and
   GV11 do (`5d650699e`).

## 5. The four lists

### Fixed
The eight in §4. Of them, 1 (the page list) and 4 (the route list) would have stopped the service building or starting.

### For the backlog
- The page list's and route list's union merges (`.gitattributes`) let a page be listed twice; `test_page_lists_merge.py` caught the route
  list but only the type check caught the page list. A union-merge dedupe check run before a merge commits would catch both.
- `fakeConduit.ts` now has three fakes answering `GET …/ingest/recipes/{id}` (IS4a's, `publishConduit`'s, `connectConduit`'s), each
  passing on to the next by what it was seeded with; one dispatcher would be clearer.
- IS4d: the definition save's freshness check is not atomic (no expected version), so a save can land between two reads.
- IS4c1: a Nunjucks error inside an include drops part of a page silently (the conductor's finding).
- IS4g1: React keeps its own layout copy; the 60-box cap is the part's own figure.
- IS4g2a, IS4g2b, IS4g2c, IS4m2b: a real pointer drag is not driven in Chromium; no screen reader; not looked at by eye; 4.5:1 contrast
  not measured (IS4m2b).
- IS4m1a: link properties not offered; the one table reads only the source's profile. IS4m1b: a handling override cannot be set by form;
  its seventh golden case passes against the empty rule.
- IS4c3: the handling override's refusal is not modelled in the fake. IS4h: the fake models part of the sandbox gate only.
- IS4f: `run_as_of_load`'s SQL and the live X4 test have not been run against a store (read here: it names only existing columns,
  `run_as`, `load_id`, `started_at`; no migration); a staged pipeline's held row cannot be released; React's inspector still offers two choices.
- IS4e round 2 and IS4f's route tests need a Conduit and a store; not run in the wrapper.
- DM2: DM41 "Open the source" waits on IS5b2's link.
- Every part: the Default tree's twin is owed (0.7.5); the browser specs' CI job is the owner's `ci-wiring.patch`.
- The 4,213-row cases (CS61, GV3, GV19) and CS38 time out at 5 s under this server's load.

### Access
- None found that lets someone see or change what they must not today. (Each part leaves the decision to the Conduit; a refused read
  is one sentence; PV1 and PV2 never ask the dry run without `verify_pipelines`; IS4h's expert steps are for holders only; IS4f's release
  never runs as the releaser.)
- IS4c2 (not a leak): a Join whose side's columns are withheld from the reader can be read but not keyed; IS4c2 asks for the owner's word.

### For the owner
- **Q-EDIT1-1, IS4f is in the unit but not on your list.** It is an ancestor of every part from IS4c3 on (IS4c3 is cut from it), so it
  cannot be left out without re-cutting the chain. (a) Merge it with EDIT1a (recommended); (b) hold EDIT1 from IS4c3 on until IS4f is reviewed alone.
- **Q-EDIT1-2, IS4f's O4 (a):** release runs as the held run's own principal, resolved afresh, refused when it cannot be resolved.
  (a) Confirm (recommended); (b) run as the releaser.
- **Q-EDIT1-3, IS4e's O3 (a) in the Conduit:** `verify` and `publish` refuse a template with no item or link; a missing template keeps
  its existing refusals. (a) Confirm (recommended); (b) refuse a missing template too.
- **Q-EDIT1-4, spec text written by parts:** IS4m1b wrote the suggestion rule into `spec/09` §1.5 and IS4m2b the "what fits" rule into
  `spec/09`; IS4c3 applied ADR-140 Amendment 23 (the diff is on `drafts/studio-editor`). (a) Accept as written (recommended); (b) review the text first.
- **Q-EDIT1-5, IS4c2's withheld Join columns:** (a) leave as built, read but not keyed, saying why (recommended); (b) offer keying by
  name without showing the column.
- **Q-EDIT1-6, the parts' own (a) choices, for confirmation:** IS4b Q1 to Q3 (items addressed by template position); IS4g1's 60-box
  cap; IS4g2b's dots as SVG `g role="button"`; IS4d's "definition" for "YAML" in refusals; DM1's O1 (a), which reverses the
  20 November ruling (recorded in `process/lanes/v062/RULINGS.md`). (a) Confirm all (recommended); (b) name the one to change.
- **Q-EDIT1-7, the split:** (a) one train (recommended: nothing holds a part); (b) EDIT1a, EDIT1b, EDIT1c as in §1.

## 6. What the unit waits for

Nothing on the Glass side: WS4b is on main, and every merge fault is fixed. It waits only for the owner's accept line (and Q-EDIT1-1 for
IS4f). The browser specs' CI job and the store-backed Conduit tests remain the owner's `ci-wiring.patch` and a run against a real stack.
