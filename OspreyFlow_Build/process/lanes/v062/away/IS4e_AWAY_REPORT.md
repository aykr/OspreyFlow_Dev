# IS4e away report: Test, Load now and Deploy from the editor; and the Conduit's refusal of a pipeline that writes nothing (29 November 2026)

Branch `away/IS4e`, made from `away/IS4h` at `76286c7e9`. The brief is `drafts/studio-editor:…/studio_editor/IS4e.md`.
- IS5e1 and IS5g1 are in this branch's base (merged into IS4b's on your exception).
- **Round 2 was built**, because you answered O3 (a) and ADR-140 Amendment 23 (applied 29 November) carries its row X10
  in `spec/06`.

There was nothing to merge.

## Of the owner's kind: a Conduit change, made under O3 (a)

**`POST …/verify` and `POST …/publish` now refuse a pipeline that writes nothing**:
- the status: 422 `pipeline_writes_nothing`;
- the words: "This pipeline writes nothing: it must finish in at least one item or link of the domain model.";
- the cases: a row template with no entity and no edge. Test refuses before its dry run, so such a draft is never marked
  verified.

**The red run showed this was a real gap.** Today's Test runs on an empty template, answers 200 and marks the draft
verified.

**A missing template keeps its existing refusals** (`row_template_missing` at Test, `recipe_not_mapped` at Deploy). The
brief said the new refusal is also given "for a missing template, beside today's `recipe_not_mapped`, whose words stay".
I read that as keeping the existing refusals for a missing template, and I list it below for you to confirm.

The change is about twenty lines in `services/api/app.py` (`writes_nothing`, `writes_nothing_refusal`,
`WRITES_NOTHING_WORDS`, and a check in each route). `spec/03_CONDUIT_MIDDLEWARE.md` (the recipe routes' refusals) and
`spec/09` say so.

## What was built (round 1, the page)

1. **Scenario PE's rows PE57 to PE67**, in place. They are one higher than the brief's PE56 to PE65, because IS4h holds
   PE56. PE67 is round 2's (the brief's R2-1).
2. **The Test and Deploy pages' own actions, exported.** No action logic is written twice:
   - `verify.ts`: `testPipeline(conduit, caseId, pipeline)`;
   - `publish.ts`: `deployPipeline(conduit, caseId, pipeline, andRun)`. It reads the draft for its schedule, deploys,
     then, for Deploy and run now and only once the deploy is answered, runs.

   Each page's own POST now calls its function, and the pages' own tests are unchanged and green (33 of 33 across
   publish, verify, schedule and reopen).
3. **The editor's actions** (`server/pipelineActions.ts`; a block at the top of the editor): **Test**, **Deploy as
   v{n}** and **Deploy and run now** (the scenario's Load now, Amendment 22 item 7).
   - **Each is offered by its right alone**, read from `GET /v1/me/rights`: `verify_pipelines`; `publish_pipelines`;
     both of those and `run_pipelines`. A sentence names the right where it isn't held.
   - **Each is a POST form of the pipeline page** (`_csrf`, `case`, `pipeline`, `action`). The handler calls the
     page's own action and shows the outcome on the pipeline's page: Test's report as the Test page's tables, or the
     deploy's and run's lines and refusal. A forged post is sent, and the Conduit's refusal said.
   - **None is offered while the editor holds unsaved changes.** "Save the pipeline first: Test and Deploy use what is
     saved." Nothing is saved for the person.
   - **None is offered while the pipeline writes nothing.** IS4c3's finish warning stands in their place.
4. **The editor fake** answers `…/verify`, `…/publish` and `…/run` in the real routes' order, for the editor's own
   pipelines.
   - The order: the right, a composite case, the case and its level, the pipeline. Then Test's 422
     `recipe_not_mapped` (no template), Deploy's draft-only and not-verified 409s, and Run's `recipe_not_runnable`.
   - Test marks the draft verified, Deploy deploys it, and a run answers a report.
   - A run's refusal can be planted (`refuseAction`).
5. **`FUNCTIONS.yaml` `studio-pipelines-place`.** It takes its route, `/studio/pipelines`: the GOV.UK tree is complete
   for the function (drawer, preview, definition, editing, Test and Deploy). It names PD and PE.
   - **It stays `planned`, not `built`.** In that file, "built" means the Default tree's page with its scenario passing
     (`test_functions_yaml.py`). The Default tree has none of the editor; its twin is owed for 0.7.5. My first change
     marked it `built`, and `test_functions_yaml.py` refused it.
   - The three scenario tests that pinned the row as "no route yet" now pin the route and `planned`.

## Red, then green

| What | Red | Green |
| --- | --- | --- |
| `vitest run test/govuk/pipeline-actions.test.ts` | Committed first (`fa1ccbbd3`, with the actions exported and no editor buttons): 8 of 8 failed | 8 of 8 |
| Planted in the real code, each restored after | a run sent after a refused deploy (in `deployPipeline`, which both pages call): PE59 red; the actions offered over unsaved changes: PE60 red; an action offered without its right: PE62 red | 8 of 8 |
| `pytest … tests/services/api/test_pipeline_writes_nothing.py` | Committed first (`a93ab8d09`): 3 of 4 failed (Test 200 on an empty template; Deploy past it). The control (a template with an item is tested) passed | 4 of 4 |
| Planted in the Conduit: the check at Test removed | `…refused_at_test` and `…never_marked_verified` red | 4 of 4 |
| The Studio's route tests that call Test or Deploy (`test_studio_verify_routes`, `_publish_routes`, `_preview_routes`, `_recipe_routes`, `_expert_routes`, `_staging_routes`, `test_composite_schedules`, `test_deployment_ceiling_verify`, `test_investigation_levels`, `test_load_checks`, `test_no_corpus_counts_on_the_wire`, `test_subscribed_lookup_call_sites`, `test_verify_and_run_read_one_file`, IS4f's) | — | 1834 passed. 1 failed and 4 errors, each a connection to Postgres (port 59992), which this wrapper has none of (IS4f's report has the same) |
| `playwright … keyboard/pipeline scripts-off/pipeline` (PE65, PE66 added) | — | 18 of 18 |
| `mypy services/api/app.py` | — | no issues |

**The brief's checks:**
- `npm run lint`, `npm run typecheck`, `no_react_check`, glass-shared (488 of 488), the GOV.UK browser folders (166 of
  166), and the Python list with the Conduit route tests (975 passed): all green.
- `npm test --workspace apps/pages`: 1638 of 1639. The one failure is `case-views.test.ts` CS61, the timeout under load
  seen in every full run since IS4b, which passes alone.
- **`ruff check .` was red on my Conduit lines** (E501, over 100 characters). I rewrapped them, and it is now clean.
- Ruff run on the Build tests under the Core's settings also flags my three Build test files (the regex flag aliases
  and the import order), as it does IS4a's and others'. CI does not lint them, but I fixed mine anyway.

## Files touched

- **New:**
  - `apps/pages/server/pipelineActions.ts`
  - `apps/pages/test/govuk/pipeline-actions.test.ts`
  - `OspreyFlow_Build/tests/services/api/test_pipeline_writes_nothing.py`
- **Changed:**
  - `services/api/app.py` (round 2)
  - `apps/pages/server/verify.ts`, `publish.ts` (the actions exported; their POSTs call them)
  - `server/pipelines.ts` (the actions' POST; the outcome), `server/pipelineEditor.ts` (the actions' view)
  - `tree-govuk/pipelines.njk`, `tree-govuk/studio/pipeline-editor.njk`
  - `test/support/pipelineEditorConduit.ts`
  - `test/govuk/pipelineEditingWalk.ts` and both `pipeline-editing.spec.ts` files
  - `FUNCTIONS.yaml`
  - `spec/03`, `spec/08`, `spec/09`
  - `tests/glass_trees/test_govuk_pipeline_editing_scenario.py`, `test_govuk_pipeline_drawer_scenario.py`, IS4a's
    `test_pipelines_page_scenarios.py`

## Shared lists added to

`FUNCTIONS.yaml` `studio-pipelines-place`: its route, PE57 to PE67, and its comment.

## Built to (a), for the owner to confirm

- **O3 (a), as you answered.**
- **A missing template keeps its existing refusals** at Test and Deploy, rather than also answering
  `pipeline_writes_nothing` (see above).
- **The button reads "Deploy and run now"**, and the scenario calls it Load now. The outcome is shown in the editor's
  page (the brief's (a)).
- **The actions are in the editor (`&view=edit`), not on the read-only page.** The read-only page keeps IS4a's own reads
  (cases, list, one pipeline; PP7 and PD9 hold it to them), and the rights read is the editor's.
- **The outcome is drawn in the POST's own answer**, not a redirect: a reload asks again. That is harmless: a second
  Test runs again, and a second Deploy is refused, as not a draft.

## Gaps, and what I could not check

- **The Postgres-backed route tests** could not run here (no store in the wrapper).
- **Round 2 against a real Conduit with a real store** is not run here. The route tests use the Conduit's own fakes for
  the store.
- **The Default tree** has none of this. Its twin is owed for 0.7.5.

## Catch-up, 29 November 2026

Reviewed on 30 November 2026 as part of unit EDIT1 (`process/lanes/v062/away/EDIT1_UNIT_REPORT.md`), on branch `catchup/editor`.

- **Level with** origin/main `d0027a2a4` (`merge: slice GRAPH1b (GG2)`), with `catchup/studio3` (`5ef783e1b`) and `away/PV2` (`d338ffb41`)
  merged in; this part's tip ``f49f5acde`` is an ancestor.
- **Tests run** (through `d246_ns.sh`, nice 19): root `npm run typecheck` 0 errors; `mypy packages services harness` clean; the page
  service's whole vitest suite 2,060 of 2,061 (CS38, load: green alone); all of `tests/glass_trees` 2,376 passed, 2 failed, the two
  fixed (MF25's citation) and then green; the unit's browser specs (keyboard and scripts-off: pipeline*, map-step, studio-dataset-map)
  43 of 43; IS4f's and IS4e's Conduit tests 26 of 27 (the one needs Postgres, not in the wrapper).
- **Fixed** (the unit's, none in this part's own code unless named): the page list's and route list's union duplicates, the test world's
  `tree` option, IS4a's fake recipe read shadowing Connect's, SN14's link, main's MapLibre manifest filter, the no-branches gate's
  `PIPELINE_FILES`, MF25's citation (`be33a06ca`, `6ea8ae679`, `ed2c2c4f7`, `5d650699e`).
