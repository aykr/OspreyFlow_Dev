# IS4d away report: a pipeline's definition on the GOV.UK tree, read and edited by form (29 November 2026)

Branch `away/IS4d`, made from `away/PV1` at `e76dfe002`. The brief is `drafts/studio-editor:…/studio_editor/IS4d.md`.
Who may edit is the owner's O6, answered (a) on 29 November 2026. There was nothing to merge.

## What was built

1. **Scenario PD's definition rows, PD27 to PD37**, in place after PV1's. The brief numbered them from PD26, which PV1
   holds. Row PP13 was amended in place: the GOV.UK page now takes POST as well as GET.
2. **The definition view.** The pipeline's page links to it, and **Definition** is the first link after its facts
   (`&view=definition#definition`). It reads `GET …/pipeline/yaml`.
   - It is a `<section>` headed "The definition of Supplier orders, version 2", with two sentences: what the definition
     is, and that it is a declaration, never run (rule 8).
   - For a **viewer** or a **deployed pipeline**, the text is in a `<pre>`, with the words for why it can't be changed.
   - A failed read, or an answer that isn't `{text}`, is an alert (`role="alert"`), never an empty block. A 401 says
     the sign-in has ended.
3. **The form, under O6 (a).** It is drawn for a draft whose case the person holds at the editor's level or above (as
   the cases list gives it).
   - It has a labelled `govuk-textarea` with a hint, hidden `_csrf`, `case` and `pipeline`, and **Save the definition**.
   - `POST /studio/pipelines` reads the case and pipeline from the form and goes through the same reads as a GET: the
     cases, the case's list, the pipeline's own read. Then it sends **one `PUT …/pipeline/yaml` of exactly
     `{"text": …}`**.
   - On success: a `303` to `…&view=definition&saved=1#definition`, which shows a success banner.
   - On refusal: status 422, the Conduit's words in a GOV.UK error summary, the typed text kept, nothing saved. The
     words for each refusal:

     | The Conduit's refusal | Said as |
     | --- | --- |
     | The gate's `problems` (a cycle; a text that isn't a pipeline) | its own words, "YAML" given as "definition" |
     | The expert right's 403 | its own words |
     | A composite case's 409 | its `detail` |
     | Draft-only (409 `studio_recipe_not_a_draft`) | the deployed words |
     | Any other 403 (a viewer's forged save) | the viewer's words |
     | A 404 | one sentence |

   - **The page never refuses a save itself, from its own guess of a right.** It always sends it.
   - The GOV.UK page module now answers `["GET", "POST"]`. The Default tree's stays GET alone.
4. **The editor fake's definition routes** (`pipelineEditorConduit.ts`).
   - The order, as the real routes' dependencies run: the bearer (401) and Edit pipelines (403). For `PUT`, then the
     composite case (409, the route's own dependency) before the case. Then the case (404; `PUT` needs the editor's
     level, 403 for a viewer) and the pipeline (404 alike for none, another unit's and another dataset's).
   - Then the save's own refusals:
     - a body that isn't exactly `{text}` (422);
     - a text that isn't a pipeline (422 `pipeline_invalid`, the real reader's words, "the YAML cannot be read …" and
       "the YAML is not a pipeline …");
     - the expert right (403, the real route's `EXPERT_RIGHT_WORDS`);
     - a cycle (Kahn's algorithm, the gate's words);
     - draft-only (409).
   - A save that passes replaces the stored pipeline, so the next read shows it.
5. **The owner's O7 (a), row PD38** (added after the first report was drafted, before it was committed).
   - The form carries `base`, the text as the Conduit wrote it when the person opened it.
   - Just before the PUT, the page reads `GET …/pipeline/yaml` again. If the stored text is no longer `base`, or no
     `base` was sent, the save is refused in words ("Someone changed this pipeline since you opened its definition, so
     nothing was saved …") before anything is sent, with the typed text kept.
   - **Found by the browser walk, not the unit test:** a browser submits a form's line breaks as CR LF, so the first
     build refused every real save as stale. The comparison now treats line breaks alike, and a unit case holds it (a
     CR LF `base` saves).
6. **A larger form for this page alone.**
   - Every page's url-encoded forms are capped at 16 kB (`app.ts`). A real pipeline's definition, url-encoded and sent
     twice (`text` and `base`), passes that: the first build answered 413.
   - A page module may now declare `formBytes`, up to `MAX_FORM_BYTES` (1 MiB), and only with POST. `pages.ts`
     `formLimitsOf` refuses anything else at start. `app.ts` mounts that page's own parser for its path.
   - The GOV.UK Pipelines page asks for 1 MiB. Every other page keeps 16 kB, and a case holds that (`/studio/model`
     still answers 413 past 16 kB).
   - **This edits the shared `app.ts` and `pages.ts`.** It's the smallest change that lets the editor's forms carry a
     pipeline, and IS4c1's working copy needs the same.
7. **`spec/09` §1.5**: item 10 is now "as built (IS4d)", and the definition is described, the O7 check with it.

## Red, then green

All run through `~/osprey-d246/d246_ns.sh` from `OspreyFlow_Core`.

| What | Red | Green |
| --- | --- | --- |
| `vitest run test/govuk/pipeline-definition.test.ts` | Committed first (`160442891`), on PV1's code: 8 of 10 failed. PD33 (the anti-forgery check, app-wide since ADR-152) and PD35 (no words yet) passed already | 10 of 10 |
| A planted fault in the real code: the save sends `{text, case}` | PD28, PD29 and PD30 red (the fake refuses a body that isn't `{text}`, as the schema does) | 10 of 10 after restoring |
| A planted fault in the real code: the form drawn for everyone (`editable = true`) | PD27 and PD31 red | 10 of 10 after restoring |
| PD38 written first | 7 of 11 red, PD38 among them. The other six were red with 413 (the form limit, item 6), which is how that was found | 12 of 12, after the per-page form limit and the CR LF fix |
| A planted fault in the real code: the stale check removed | PD38 red | 12 of 12 after restoring |
| `playwright … keyboard/pipeline scripts-off/pipeline --repeat-each 3` (PD36, PD37 added; IS4a's tab-order pins gain "Definition") | — | 24 of 24 |
| The scenario test | Its §1.5 plant had used IS4d's own "to be built" words, so it now plants on the part's name, which lasts | 25 of 25, with IS4a's |

**After items 5 and 6:** the pages' unit suite was 1583 of 1584. The one failure was `case-views.test.ts` CS61's known
timeout under load, which passes alone (35 of 35 with this part's file). The GOV.UK browser specs for the pipeline page
were 8 of 8 after the CR LF fix. The scenario, foundation and page-list tests were 79 passed.

**The brief's checks, all green (before items 5 and 6)**: `npm test --workspace apps/pages` 1582 of 1582, lint, typecheck, `no_react_check`, the
Python list 826 passed, `ruff check .`, and the GOV.UK browser folders 156 of 156.

## Files touched

- **New:**
  - `apps/pages/server/pipelineDefinition.ts`
  - `apps/pages/tree-govuk/studio/pipeline-definition.njk`
  - `apps/pages/test/govuk/pipeline-definition.test.ts`
- **Changed:**
  - `server/app.ts` and `server/pages.ts` (`formBytes`, `formLimitsOf`, `MAX_FORM_BYTES`)
  - `server/pipelines.ts` (POST, the definition's read and save)
  - `tree-govuk/pipelines.njk` (the link; the include)
  - `test/support/pipelineEditorConduit.ts`
  - `test/govuk/pipelineDrawerWalk.ts` and both `pipeline-drawer.spec.ts` files (PD36, PD37)
  - IS4a's `keyboard/pipelines.spec.ts` and `scripts-off/pipelines.spec.ts` (the Definition stop)
  - IS4a's `test/default/pipelines.test.ts` (a comment on PP13)
  - `FUNCTIONS.yaml`
  - `spec/08`, `spec/09`
  - `tests/glass_trees/test_govuk_pipeline_drawer_scenario.py`

## Shared lists added to

`FUNCTIONS.yaml`'s `studio-pipelines-place` row: PD27 to PD37, and `pipelineDefinition.ts` in `where`. No route list or
page list changed: the path is IS4a's.

## Built to (a), for the owner to confirm

- **O6 (a)**, as you answered: the form is for whoever the Conduit lets save it.
- **The view sits on the pipeline page** (Q2).
- **A composite case is offered the form**, and its refusal is said after the save. The brief wanted read-only words
  before. No read tells the page a case is composite: the Conduit says so only by refusing a write, as IS2d and IS5e1
  already found. To say it beforehand would need a Conduit read.
- **"YAML" becomes "definition".** Where the Conduit's own refusal says "YAML", the page shows "definition" in its
  place. Your vocabulary (the redesign brief's: never YAML in body text) and "the Conduit's words" conflict there, and
  this keeps both except for that one word.
- **A deployed pipeline** reads the text with "open a new version of it to change it". The Conduit saves drafts only
  (`update_pipeline`). The link to open a new version is IS5e3's page; this part adds no link to it.
- **The levels that may save are `editor` and `author`**, the cases list's `AccessLevel`s above viewer.
- **The form limit is 1 MiB**, a figure of mine. The Conduit's own body limit (`OSPREY_PAGES_BODY_MAX_BYTES`, 32 MiB by
  default) is far too large for a form.

## Gaps, and what I could not check

- **The fake writes the definition as JSON**, which is YAML, and reads it back with `JSON.parse`. A real YAML text
  (block style) is read only by the real route. A person typing block-style YAML gets the fake's "cannot be read" here.
  That's acceptable for these tests, which hold the page's handling of the answer, not the parse.
- **The O7 (a) check is not atomic.** Someone can save between the page's second read and its PUT. The PUT carries no
  expected version, which O7 (a) leaves as a backlog row after 0.7.0.
- **The Default tree** has none of this. Its twin is owed for 0.7.5.

## Catch-up, 29 November 2026

Reviewed on 30 November 2026 as part of unit EDIT1 (`process/lanes/v062/away/EDIT1_UNIT_REPORT.md`), on branch `catchup/editor`.

- **Level with** origin/main `d0027a2a4` (`merge: slice GRAPH1b (GG2)`), with `catchup/studio3` (`5ef783e1b`) and `away/PV2` (`d338ffb41`)
  merged in; this part's tip ``b8f05cd3b`` is an ancestor.
- **Tests run** (through `d246_ns.sh`, nice 19): root `npm run typecheck` 0 errors; `mypy packages services harness` clean; the page
  service's whole vitest suite 2,060 of 2,061 (CS38, load: green alone); all of `tests/glass_trees` 2,376 passed, 2 failed, the two
  fixed (MF25's citation) and then green; the unit's browser specs (keyboard and scripts-off: pipeline*, map-step, studio-dataset-map)
  43 of 43; IS4f's and IS4e's Conduit tests 26 of 27 (the one needs Postgres, not in the wrapper).
- **Fixed** (the unit's, none in this part's own code unless named): the page list's and route list's union duplicates, the test world's
  `tree` option, IS4a's fake recipe read shadowing Connect's, SN14's link, main's MapLibre manifest filter, the no-branches gate's
  `PIPELINE_FILES`, MF25's citation (`be33a06ca`, `6ea8ae679`, `ed2c2c4f7`, `5d650699e`).
