# ASM1 unit report: AE3 (the chart exported from the case's live graph page)

State: DONE at 30 November 2026, about 14:30 UTC: branch `catchup/assess3`, level with origin/main `8c645190e`; every test below green.

Review of 30 November 2026 by the ASM1 review session (restarted on the owner's word after the first session was killed by the
memory limit at about 11:50; its last commit `a035d6ac3`, nothing left uncommitted). I did not build AE3. Fast review under the
owner's rule of 29 November. Nothing pushed; `main` untouched.

## Parts, in order

1. **AE3** (`away/AE3`): *Export the chart* on the case's live graph page (GOV.UK tree), gate first, picture captured only on a 200,
   the mark embedded; scenario AS33 to AS42; the `assessment-export` row gets its route `/cases/assessment`. Report:
   `AE3_AWAY_REPORT.md` (with its "Catch-up, 29 November 2026" section).

Base merged in for AE3 to stand on: `catchup/docs` (DOC1: AE1 and AE2, the assessment page and its subgraph and report export, with
GR1g1/2, GG3f1/2 and the Studio parts it carries). One part: no split.

## Branch

`catchup/assess3` = origin/main `8c645190e` + `catchup/docs` + `away/AE3` + the fixes below. Checked: `git merge-base
--is-ancestor` true for `origin/main`, `catchup/docs` and `away/AE3`.

## Acceptance commands (from `OspreyFlow_Core`, through `REPO=<worktree> bash ~/osprey-d246/d246_ns.sh`, nice 19)

| Command | Result |
| --- | --- |
| `.venv/bin/python -m pytest ../OspreyFlow_Build/tests/glass_trees -n 3 --dist loadgroup -q` | 2,682 passed, 24 skipped |
| `env TMPDIR=<a folder not under a dot folder> npm test --workspace apps/pages -- --maxWorkers=4` | 138 files, 2,335 passed |
| `npm test --workspace packages/glass-shared` | 571 passed |
| `cd apps/workspace && npx vitest run src/export` | 34 passed |
| `npm run typecheck`, `npm run lint`, `.venv/bin/ruff check .` | clean |
| `node scripts/no_react_check.mjs`, `version_isolation_check.mjs`, `same_drawing_versions_check.mjs` | PASS ×3 |
| `pytest ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/test_core_stands_alone.py` | 19 passed |
| `cd apps/pages && npx playwright test --config test/govuk/playwright.config.ts chart-export.spec.ts keyboard/live-graph.spec.ts live-graph.spec.ts live-graph-suppression.spec.ts` | 83 passed (Chromium) |
| `cd apps/pages && npx playwright test --config test/csp/playwright.config.ts live-graph.spec.ts` | Chromium passed; WebKit cannot launch on this server |

AE3's own new tests, none naming the Build folder, for the conductor's row: `apps/pages/test/govuk/chart-export.test.ts`,
`chart-export.spec.ts`, the AS41 cases of `keyboard/live-graph.spec.ts`, `packages/glass-shared/src/export/chartMark.test.ts`,
`pngMark.test.ts`. (Its scenario test, `test_govuk_assessment_scenario.py`, is under the Build folder.)

## Fixed

All merge faults; none in AE3's own code.

- `d51abacc5`, `53f7feb5a` (the earlier session): the two merges, shared lists kept whole.
- `73433e9e0` (earlier session): `/cases/timeline` listed once, `timelinePage` imported once, the Studio world's tree option once,
  the restore's own "no page yet" words, Verify's graph page in the canvas-height note.
- `a035d6ac3` (earlier session): test faults: the Pipelines page in both trees in F1's places, HP8's path, the fake's recipe read,
  AS40's planted red fitted to the closed version window (WS4b).
- `ed11c46cb` (this session): merge of origin/main `8c645190e` (RULES1). spec/08 with main's sections first (PK, the Published packs'
  PB) and the branch's after, as bundle/studio's `01d185580` arranged them, and that commit's test changes applied (the two PB and two
  CN sections found by name); every FUNCTIONS count 62 (main's 61 and GR1e2's `case-history`); `app.ts` imports both sides.
- `5d0f983ad`: `/cases/timeline` listed twice again (route list and page list) after the RULES1 merge: 61 glass_trees cases red.
- `6260d1cdb`: **a real fault, the Studio broken:** IS2d (in `catchup/docs`) writes `app.locals.pagePaths` as a map of page id to
  path; RULES1's GR3c writes the same key as a set of served paths, later in `createApp`. The set won, and every Studio frame page
  threw `pagePaths.get is not a function` (500; SF5, SF9, SF11, MP14, ON1 red). The map now has its own key, `pagePathsById`.

## For the backlog

- The live Matrix (`.matrix-view`, `position: absolute; inset: 0` in `primitives.css`) lies over the live graph page's toolbar, so a
  mouse click on *Export the chart* or *Zoom in* lands on a Matrix cell; keyboard use works (AE3's own finding; a GG2e2 layout fault).
- The routed-rows pin sat in six other pages' scenario tests, so closing one row edits six files; some files still pin the exact
  list (each merge since has had to touch them). A later part could make each check only its own row.
- spec/08 uses three scenario letters twice: PB (Studio Publish, IS5e1; Published packs, GR6a1), CN (Studio Connect; Connection
  strength) and MP (proposed link types; the case's map). Tests now find those sections by name; the letters want renaming.
- `apps/pages` alone does not pass `tsc --noEmit -p apps/pages` (extensionless imports in `glass-shared/src/index.ts`); the root
  typecheck, which is the gate, is clean.
- The two asset-traversal probes fail when `TMPDIR` is under a dot folder (the d246 wrapper's own); known from DOC1 and others.
- Firefox and WebKit not run for AE3 (WebKit cannot launch here).

## Access

- None found in AE3: the button is drawn hidden and shown to a holder of `export` at Editor, but the Conduit's export route decides
  (its 403/404 says "You cannot export from this case."); the picture is captured only after the route's 200. The AE1 access items
  stand as DOC1's report lists them.

## For the owner

1. **The parity sentence** (`AE3_PARITY_LINE_ON_MAIN.diff`, the earlier session's refresh of `AE3_PARITY_LINE.diff`; it applies on
   this branch and on main, whose `PARITY_EXCEPTIONS.yaml` is identical). Options: (a) apply it with your day in `agreed`, before or
   after AE3 merges; (b) leave it out.
   **Can AE3 merge without it? Yes.** No test or check reads the sentence: the `scripts-off-live-working-set` line is allowed, not
   required, and its words are not checked; the tree's completeness counts the routed row, not the scripts-off lines. Without it, the
   only gap is in the record: the line's present words ("every task of reading the graph can still be done there") do not say that
   with scripts off there is no chart, so the scripts-off promise is silent on the one thing the chart export cannot do.
2. **What 0.7.0 lacks without AE3:** on the GOV.UK tree, no chart: nobody can export a picture of the case's live graph with its
   handling mark and watermark through the export gate; they must use the React workspace. Subgraph and report export stay (AE2, from
   the assessment page). The `assessment-export` row keeps an empty route, so the GOV.UK tree is not complete for that function, and
   scenario AS33 to AS42 is unbuilt. Nothing installs, starts or upgrades differently.
3. **bundle/studio has the same `pagePaths` fault**: its `app.ts` writes the map (line 218) and then the set (line 230), and its
   `studio.ts` reads the map. Unless it is fixed there another way, its Studio frame pages answer 500. Options: (a) the Studio bundle
   takes `6260d1cdb` (two lines: `app.ts`, `studio.ts`); (b) leave it to whichever of the two bundles reaches main second.

## What the unit waits for

`catchup/docs` (DOC1: AE1 and AE2, the assessment page AE3's row route and chart stand on), in the documents bundle, per RULINGS B2.
WS4b is on main (the version window is closed), so AE3's Sigma condition is met. Nothing else.
