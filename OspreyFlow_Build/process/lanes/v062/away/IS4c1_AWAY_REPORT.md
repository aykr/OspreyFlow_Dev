# IS4c1 away report: editing a pipeline by form on the GOV.UK tree (29 November 2026)

Branch `away/IS4c1`, made from `away/IS4d` at `b8f05cd3b`. The brief is `drafts/studio-editor:…/studio_editor/IS4c1.md`.
O7 is answered (a). There was nothing to merge.

## What was built

1. **Scenario PE** in `spec/08`, directly after PD and before MS: PE1 to PE18. PE18 is O7 (a)'s check before save,
   which the brief's list doesn't number. **IS4c2's rows will therefore start at PE19.** `spec/09` §1.5 gained
   "Editing by form", as built.
2. **`packages/glass-shared/src/ingest/pipelineEdit.ts`.** React's `pipelineGraphEdit.ts` and `stagingSteps.ts`, ported
   word for word with local types. The React files are unchanged.
   - Its tests (`pipelineEdit.test.ts`) are React's two test files, word for word but for their imports: 9 of 9.
   - The scenario test (PE14) fails if any case title of React's is missing from the port.
   - It is exported from the package's root as one namespace, `pipelineEdit`, so none of its names meets another of
     the package's.
   - It is declared in `apps/pages/server/types/glassShared.d.ts`. A type-level check in `pipeline-editing.test.ts`
     holds each declaration to the package's own type; shown red with a planted wrong declaration (1 error), then
     green.
3. **The editor** (`server/pipelineEditing.ts` for the edits, reads and save; `server/pipelineEditor.ts` for the view;
   `tree-govuk/studio/pipeline-editor.njk`).
   - **How it is reached:** **Edit the pipeline** on a pipeline's page, for a person at the editor's level or above on a
     draft. A viewer, or a deployed pipeline, is told why there is none.
   - **The working copy.** One hidden field, `working`, plus `base` (the stored graph the editing began from) and
     `changes`. It is carried in every form, and every action is its own POST form. Nothing is kept on the server.
     - Every form re-reads the copy: a 200,000-character cap, its JSON, only `nodes` and `edges`, every node a kind
       this build knows with a unique id, every line between two of its nodes.
     - A copy that fails gives 400 "The changes this page was holding could not be read …", and nothing is sent.
   - **Add to the pipeline:**
     - **Sources** (the dataset's registered sources, from `GET /v1/datasets/{id}/sources`, read only for a holder of
       `add_ingest_files`) add React's whole branch, with the node's `connector_profile`, `source_location` and
       `source_id` set.
     - **Transformations** (Lookup, Filter, Derive, Dedupe) add a step reading the box chosen in **Reads**, with Map
       then reading the new last step. The new step's drawer opens.
     - Without `add_ingest_files` there is no Sources group, and a sentence says why. A failed sources read is said.
   - **A step's settings** come from the catalogues alone (rule 8: no expression; text inputs only for a name or a
     column):
     - a Lookup's list from `GET /v1/datasets/{id}/reference-lists/offered`;
     - a key's normalising from the seven text adapters;
     - a Derive's operation from Derive's catalogue, with only that operation's typed settings;
     - a Filter condition's test from its four, giving exactly one of `is`, `equals` or `in` (`in` split on `|`).

     A value outside the catalogue, forged, is refused in words with the copy unchanged. Each repeating group shows one
     blank row more. A blank row is ignored, so no "Add a condition" button is needed.
   - **Remove selected** removes a step and redraws the lines. It refuses, in words, the domain root and a source a step
     reads. A source no step reads goes with its own profile, map and load.
   - **The save gate's words, live.** After each edit the page asks `POST …/staging-preview` for the copy's last step,
     and lists the gate's `problems` above the steps.
   - **Save the pipeline:**
     - First the stored pipeline is read again and compared with `base`, canonically (O7 (a)). If it moved: "Someone
       changed this pipeline since you began editing it …", the copy kept, nothing sent.
     - Then one `PUT …/pipeline` of the copy: on success a 303 and a banner on the pipeline's page; on refusal the
       Conduit's words, the copy kept.
     - **Discard changes** is a link back to the stored pipeline.
   - The page never refuses a save on a guess of a right. A viewer's or a composite case's forged save, and an SQL step
     added without `write_sql_transforms`, are each sent and the refusal said.
4. **The editor fake** (`pipelineEditorConduit.ts`) answers three more routes in the real order:
   - `PUT …/pipeline`: the bearer, Edit pipelines, composite (409), the case and its level, the pipeline, the body,
     the expert right (403), the gate (422) and draft-only (409);
   - `GET /v1/datasets/{id}/sources` (`add_ingest_files`, then the dataset);
   - `GET …/reference-lists/offered` (`edit_pipelines`, then the dataset).

   Its staging preview now answers the gate's refusals for the pipeline sent (no domain root or two, a cycle, a source no
   step reads, a step half set), and only "no step to preview" for a step it doesn't hold, as `preview_staging` does.

## Red, then green

| What | Red | Green |
| --- | --- | --- |
| `vitest run test/govuk/pipeline-editing.test.ts` | Committed first (`c23c2e83b`): 14 of 15 failed. PE12 (the anti-forgery check) passed already | 15 of 15 |
| Planted in the real code, each restored after | (1) a source added alone: PE1 and PE2 red; (2) an unknown kind accepted: PE8 red; (3) a source a step reads removed: PE9 red; (4) the save without the check against `base`: PE18 red | 15 of 15 |
| `vitest run src/ingest/pipelineEdit.test.ts` (glass-shared) | — (the port's cases are React's) | 9 of 9 |
| `playwright … keyboard/pipeline-editing scripts-off/pipeline-editing` | — | 2 of 2 |
| `pytest … test_govuk_pipeline_editing_scenario.py` | 11 planted faults, each caught (a row, a title, a React case dropped from the port, an adapter added or dropped, §1.5's words, a textarea, the `_csrf`, the walk, scripts on, the FUNCTIONS row) | 20 of 20 |

**The checks** (IS4b's list, plus `npm test --workspace packages/glass-shared`, `test_govuk_pipeline_editing_scenario.py`,
`test_glass_shared_plain_logic.py` and `test_no_branches_check.py`):
- Lint, typecheck, `no_react_check`, `ruff`, the Python list (893 passed), glass-shared (486 of 486) and the GOV.UK
  browser folders (158 of 158): all green.
- `npm test --workspace apps/pages`: 1597 of 1599. The two failures are `boards-write.test.ts` BD26 and
  `case-views.test.ts` CS61, neither this chain's. The machine's load average was 8 during the run (other sessions on
  the server). Alone, BD26 passed, and CS61 passed on a second run (23 of 23).

## Found while building

- **The no-branches gate** (`tools/no_branches_check.py`, ADR-144 Amendment 1) flagged the port's "a whole new branch"
  (a pipeline's branch). Its own rule is to name such a file in `PIPELINE_FILES`. I added the two ported files beside
  the two React files already named there.
- **A Nunjucks template error was silent.** `{{ ew.none }}`: `none` is a Nunjucks keyword. The page was sent without
  the include, then an unhandled "Cannot set headers after they are sent" was thrown, with no error page and no log.
  That is in the pages app's rendering, not this part's, and I did not fix it. **A finding for the conductor:** a
  template error inside an include can drop part of a page silently.
- **The gate can't be asked without a step.** The staging preview answers only "the pipeline has no step … to preview"
  for a pipeline with no staging step, dropping the gate's other refusals (`preview_staging`). For such a copy the page
  says the gate is asked at Save, rather than drawing "nothing to refuse". A gate check that takes no step would need a
  Conduit route.

## Files touched

- **New:**
  - `packages/glass-shared/src/ingest/pipelineEdit.ts` and `pipelineEdit.test.ts`
  - `apps/pages/server/pipelineEditing.ts`, `pipelineEditor.ts`
  - `apps/pages/tree-govuk/studio/pipeline-editor.njk`
  - `apps/pages/test/govuk/pipeline-editing.test.ts`, `pipelineEditingWalk.ts`
  - `test/govuk/{keyboard,scripts-off}/pipeline-editing.spec.ts`
  - `OspreyFlow_Build/tests/glass_trees/test_govuk_pipeline_editing_scenario.py`
- **Changed:**
  - `packages/glass-shared/src/index.ts` (the namespace)
  - `server/types/glassShared.d.ts`
  - `server/pipelines.ts` (the editor's GET and POST; the Edit link; the saved banner)
  - `server/views/pipelineWords.ts` (`SETTING_LABELS` exported)
  - `tree-govuk/pipelines.njk`
  - `test/support/pipelineEditorConduit.ts`
  - `FUNCTIONS.yaml`
  - `OspreyFlow_Build/tools/no_branches_check.py` (`PIPELINE_FILES`)
  - IS4a's `test_pipelines_page_scenarios.py` (the row may name PE)
  - `spec/08`, `spec/09`

## Shared lists added to

- `FUNCTIONS.yaml` `studio-pipelines-place`: PE1 to PE18, and the two server files in `where`.
- `no_branches_check.py` `PIPELINE_FILES`: two files.
- `glass-shared`'s `index.ts`: one namespace export.

## Built to (a), for the owner to confirm

- Q1: unsaved edits live in the form (one re-judged hidden field). Q2: the edit logic is ported into `glass-shared` with
  React's tests. **Q3, O7 (a), as you answered:** the stored pipeline is checked against `base` just before the save.
- **Each action is its own POST form**, each carrying the copy, so a keyboard's Enter in a field submits that form's own
  button and no other.
- **Opening a step in the editor is a POST** ("Step N Kind Name" buttons), because the copy must travel with it.
- **The working copy's cap is 200,000 characters**, a figure of mine, inside the page's 1 MiB form limit.
- **The text adapters are a list in the page** (no route lists them). The scenario test holds it to
  `knowledge_adapters.derive.text_adapters()`.
- **Filter conditions:** one blank row always offered, in place of an "Add a condition" button.

## Gaps, and what I could not check

- **The fake's gate is a model.** It refuses only what it names above. The real gate's other rules (a read table without
  its line, a Map feed, Amendment 19's markings, the staging catalogue) are said in the real Conduit's words by the same
  code path; tests show a seeded refusal is drawn.
- **A step's columns are typed, not chosen from a list**, in this part (a key, a column to bring across). IS4c2's Join
  asks for column selects from the staging preview, and that reading is built there.
- **The Default tree** has none of this. Its twin is owed for 0.7.5.
- **IS4c1 does not touch the drawn canvas**: the forms here are what IS4g2a's gestures will submit.

## Catch-up, 29 November 2026

Reviewed on 30 November 2026 as part of unit EDIT1 (`process/lanes/v062/away/EDIT1_UNIT_REPORT.md`), on branch `catchup/editor`.

- **Level with** origin/main `d0027a2a4` (`merge: slice GRAPH1b (GG2)`), with `catchup/studio3` (`5ef783e1b`) and `away/PV2` (`d338ffb41`)
  merged in; this part's tip ``9f53b6938`` is an ancestor.
- **Tests run** (through `d246_ns.sh`, nice 19): root `npm run typecheck` 0 errors; `mypy packages services harness` clean; the page
  service's whole vitest suite 2,060 of 2,061 (CS38, load: green alone); all of `tests/glass_trees` 2,376 passed, 2 failed, the two
  fixed (MF25's citation) and then green; the unit's browser specs (keyboard and scripts-off: pipeline*, map-step, studio-dataset-map)
  43 of 43; IS4f's and IS4e's Conduit tests 26 of 27 (the one needs Postgres, not in the wrapper).
- **Fixed** (the unit's, none in this part's own code unless named): the page list's and route list's union duplicates, the test world's
  `tree` option, IS4a's fake recipe read shadowing Connect's, SN14's link, main's MapLibre manifest filter, the no-branches gate's
  `PIPELINE_FILES`, MF25's citation (`be33a06ca`, `6ea8ae679`, `ed2c2c4f7`, `5d650699e`).
