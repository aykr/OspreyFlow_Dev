# IS5e1, away build report (28 November 2026)

An away build session on the server's build account, branch `away/IS5e1`, cut from `away/CK1` at its report (`CK1_AWAY_REPORT.md`'s
commit). Built to `drafts/studio:…/drafts_2026-11-28/studio/IS5e1.md`. Nothing pushed, nothing merged into main. **No row is closed:
`studio-publish` closes with IS5e3, which writes the route. A Default twin is owed for 0.7.5.** It is the last part of tonight's four.

## What was built

### The page

`server/publish.ts` (new) is the module `publishPage`: id `studio-publish`, path `/studio/publish`, GET and POST,
`trees: ["govuk"]`. Its import and its module are each on a line of their own in `pageList.ts`, last. The template is
`tree-govuk/studio/publish.njk` (new). It sits in GS0's frame with **Pipelines as the open place** and names no place, as CK1 does.

- **No pipeline chosen:** the dataset's pipelines from the frame's registry, through `mapRows` (DM7), as CK1's chooser does. Each
  link reads "{name} — {status} (v{n})", as React's picker does.
- **`?pipeline=<id>`:** one read of `GET …/recipes/{id}`, as the person. It draws "Back to the pipelines", "Deploy" with the
  pipeline's label, and React's status tag.
  - **A draft:** *Deploy as v{n}* and *Deploy and run now*.
  - **A deployed pipeline:** React's "Deploying commits a version; it does not run it or schedule it. …", React's "Runs on the file
    Test checked. …", and *Run now*.
  - **One that needs attention:** React's notice, and no action here. *Reopen* is IS5e3's.
  - **A missing right:** each button is GS0's `gated` control, real and disabled with `whyNot`'s reason. *Deploy and run now* needs
    both rights.
- **`POST /studio/publish`** (`_csrf`, `case`, `pipeline`, `action`). An action is always posted, never skipped on the page's guess
  of the person's rights.
  - ***Deploy*** reads the draft again, then posts `…/publish` carrying **the schedule the draft already holds** (React's body;
    see Questions 1). A draft with no schedule sends three nulls. On a 200 the banner says "Deployed as v{n}.".
  - ***Deploy and run now*** posts the publish. **Only once the publish is answered 200** does it post the run. One banner names
    both: "Deployed as v{n}, then run." and the run's outcome.
    - A refused publish runs nothing: "Deploying stopped, so nothing was run. {React's or the Conduit's words}".
    - A refused run after a good publish keeps the "Deployed as v{n}." banner beside the run's problem.
  - ***Run now*** posts `…/run` with `{"source_location": null}` (React's body; Questions 2). The banner gives the outcome in React's
    load-result words:
    - "Ran: load {id}.";
    - rows read, nodes created and referenced, edges created, rows rejected;
    - "Rows held for review: N — a reviewer releases or rejects them …" when any were held;
    - each of the case's rule notes.

    Withheld counts are said to be, in React's words. A report the page cannot read whole says so, never zeros (rule 2: a held
    load never reads as one that made nothing).
  - **Outcomes:** in the session (`deploySaid`, for that case and pipeline), then a 303, said once. Never in the address.
  - **Refusals:**
    - 401, 404, or a 403 that is not `source_above_clearance`: one sentence ("Deploying this pipeline…", "Running this
      pipeline…"), and nothing of the pipeline;
    - `source_above_clearance`: React's sentence, naming no marking, with the pipeline's page still drawn;
    - the other codes: React's words where React names the code (`studio_recipe_not_verified`, `studio_recipe_not_a_draft`,
      `recipe_not_runnable`). Otherwise the Conduit's: `problems` joined (`pipeline_invalid`, `pipeline_not_runnable`), `detail`
      (`recipe_not_mapped`, `source_changed_since_verify`, a composite's case), the `detail` inside a coded one (a refresh needing a
      key), or `message` (`pack_not_composed`). Never "try again";
    - a deploy the Conduit did not answer: "Deploying could not be carried out just now. Nothing was changed. Try again in a few
      minutes.";
    - **a run the Conduit did not answer** (unreached, timed out, or a 5xx): "The run could not be confirmed: it may still be
      running, or it may have stopped part of the way. The Runs place shows its outcome; do not run it again until it does." That
      is the brief's question 1 (a). See the fix below.

The words are in `server/views/publishWords.ts` (new). They are React's, except the chooser's and the unreadable sentences, the
refusal subjects, "Deployed as v{n}.", "…, then run.", "Deploying stopped, so nothing was run." and the unconfirmed run.

### The fake Conduit

`test/govuk/publishConduit.ts` (new) answers the draft read, the deploy and the run, hooked into `fakeConduit.ts` with one call.
`seedPublish` holds the person's drafts, and any handler-level refusal, report or above-clearance source. It refuses in the real
order, which FastAPI fixes:
1. the right (`edit_pipelines`, `publish_pipelines` or `run_pipelines`);
2. the case's gate (viewer for the read, editor for a write: 404 `investigation_not_found`, or 403 with
   `InsufficientAccessError`'s real words). For the writes, `NoLoadingInACompositeCase` then refuses a composite's or a drawn
   dataset's case;
3. the recipe's gate (404 `studio_recipe_not_found`). The Source approver and Loader roles come next; each role is the route's own
   right (`_STUDIO_ROLE_RIGHT`), so it refuses nothing the right has not. A run then refuses `source_above_clearance`;
4. the body;
5. the handler. A deploy's 422s come before the store's 409s, and the store checks `not_a_draft` before `not_verified`
   (`studio_publish.py:765-768`). A run of a pipeline that is not deployed is `recipe_not_runnable`, in its real words.

**The brief's order is "the right, then the role, then the case, then the composite, then the recipe, then
`studio_recipe_not_verified`, then each 422". The real one is the list above.** The roles change nothing, and the 409s come after the
422s. The page's words do not depend on the order.

### Scenario PB

Scenario PB is **directly after Scenario CH, before DM**, as INDEX.md places it. It has eleven rows. PB9 (anti-forgery) and PB11
(scripts off) are the page's own duties.

The FUNCTIONS row `studio-publish` names B13 and PB1 to PB11. Its route stays `""` until IS5e3.

`tests/glass_trees/test_govuk_studio_publish_scenario.py` (new) holds it, on CH's pattern. It checks:
- the rows, the page tests and the cited words;
- the row's ids, and the route still empty;
- the module's id, path, methods and tree, and that it names no place;
- the page on its own line, and the route once;
- **the words a person reads** (the `DEPLOY_WORDS` block, and the template without its comments and expressions) for "recipe",
  "publish" and "target model".

  Codes and stored statuses keep their names, under ADR-140 decision 2 ("routes, YAML keys and stored statuses keep their names"),
  so `recipe_not_runnable` and `published` as keys are not shown words. This was found when the first run flagged them. The plant
  test now puts a forbidden word in both the template and `DEPLOY_WORDS`.

It is in `test_route_pins.py`'s `SCENARIO_TESTS` (one line).

## Acceptance tests

- `OspreyFlow_Core/apps/pages/test/govuk/studio-publish.test.ts` (new): PB1 to PB9.
- `test/govuk/keyboard/studio-publish.spec.ts` (PB10) and `scripts-off/studio-publish.spec.ts` (PB11). These are three walks in
  `test/govuk/studioPublishWalk.ts`, using Tab and Enter only, no mouse:
  1. a draft opened from the list and deployed as v3, with nothing run;
  2. a draft deployed and run at once (the publish, then the run);
  3. a deployed pipeline run now.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_studio_publish_scenario.py` (new).

### Red

Committed as `2d4566108`, with no page, no route and the row on B13 alone. The log is `~/osprey-d246/studio/IS5e1-red.log`.
- vitest: **8 failed, 1 passed**. PB9 passes on the base, because the anti-forgery check refuses any POST before a route is matched.
- pytest: **6 failed, 38 passed**:
  - the real inputs;
  - the route once;
  - the module plant;
  - the forbidden-words plant;
  - the two route-pin cases.

### Green

Commits `015142776` (the page) and `bf5b45544` (the unconfirmed run).
- `studio-publish.test.ts`: **9 passed**.
- Walks: **6 passed**.
- The scenario tests with the route pins and `test_functions_yaml.py`: **76 passed**.

**The fix in `bf5b45544`.** At first a run the Conduit did not answer said "Nothing was changed. Try again". A synchronous run that
times out may still be running, so those words could be false and invite a second run. The brief's question 1 (a) says such a run
is "said as one that could not be confirmed". PB7 now covers a failing run, an unreachable Conduit, and a deploy that went through
with a run that failed. Its plant is in the table below.

### Planted faults (rule 15)

Run with `PLANT_WT=away-studio2 python3 ~/osprey-d246/studio_tools/plants_wt.py plants_is5e1`. The output is in
`~/osprey-d246/studio/IS5e1-plants.log`. All 14 went red:

| Plant | Red |
| --- | --- |
| Deploy said to schedule ("Deploy and schedule as v3") | PB1, PB8 |
| a schedule the draft does not hold sent | PB2 |
| the run sent before the deploy's answer | PB3, PB4 |
| a run sent after a refused deploy | PB4 |
| another file sent to the run | PB5 |
| the outcome put in the address | PB2, PB5 |
| a held load said as nothing | PB5 |
| a marking named beside `source_above_clearance` | PB6 |
| a refusal said as "try again" | PB4, PB6, PB7 |
| an unanswered run said as "nothing was changed" | PB7 |
| Deploy and run now offered with one right of two | PB8 |
| an action skipped on the page's guess of the rights | PB8 |
| another unit's pipeline worded apart from none | PB8 |
| Run now not drawn | the Run now walks (2 failed) |

### Checks

```
REPO=$HOME/away-studio2 nice -n 19 bash ~/osprey-d246/d246_ns.sh sh -c 'sh ~/osprey-d246/studio_tools/checks.sh ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_publish_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_load_rules_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_model_proposals_scenario.py; npm run test:keyboard --workspace apps/pages'
```

| Check | Result |
| --- | --- |
| `npm test --workspace apps/pages` | **1321 passed** (62 files); again after the fix, **1321 passed** |
| lint, typecheck, `no_react_check` | clean, before and after the fix |
| pytest (the Studio list and the three scenario tests) | **919 passed** |
| ruff | clean |
| keyboard | Default **21 passed**, GOV.UK **91 passed** |

## What was not done

- The schedule (IS5e2, after GG4d), *Reopen for editing* (IS5e3) and the runs grid (IS5d1), as the brief scopes.
- **The row's route** (IS5e3 writes it).
- **"Not verified" as a link to Verify**: plain words, until IS5g1 lands, as the brief says.
- React's "Committed at {git path} by … on …" line and the ontology version in the needs-attention notice are not drawn. The first
  is a repository path; neither is in the brief.
- **The Default twin** (owed for 0.7.5).

## Questions

INDEX.md names no owner's question for IS5e1. Both of the brief's were built as (a):
1. **A long run is waited for**, as React waits. One the Conduit does not answer is said as unconfirmed (above).
2. **No confirmation**, as React has none.

**For the morning (not the owner's kind; each a place where the brief and React differ, and the page follows React, as decision 12
asks):**
1. **The deploy's body.** The brief says *Deploy as vN* posts `{}`, with the plant "a schedule sent". React's `handlePublish`
   (`PublishScreen.tsx:246-262`) sends the schedule **the draft already holds**. Its comment says why: Deploy "sets no schedule of
   its own — it carries whatever the draft already holds, which the Runs tab set". `publish_studio_recipe` builds the committed recipe
   from the body (`app.py:14279-14293`), so `{}` would **drop a schedule set on the Runs tab** at every deploy. The page sends what
   React sends: three nulls for a draft with no schedule, the draft's own otherwise. The plant is "a schedule the draft does not
   hold sent". If `{}` is what is wanted, React's screen changes too.
2. **The run's body.** The brief says `{}`. React sends `{"source_location": null}` (`glass-shared` `runRecipe`). The two are the same
   to `RunRecipeInput`. The page sends React's, and the plant is a location sent.
3. **The fake's order** differs from the brief's (above). The real order is modelled.

## What the Mac's verifier should look at first

1. `deployPost` in `server/publish.ts`: the deploy-and-run order, nothing run after a refused deploy, and `refusedWrite`'s
   `source_above_clearance` exception to the one-sentence refusal.
2. `answerPublish` against `app.py:13625-13650`, `:14195-14307`, `:14474-14520`, `:3133-3147` and `:4030-4192`, and
   `studio_publish.py:765-768` and `:799-800`.
3. `deployBody` against `PublishScreen.tsx:252-256`.

## Catch-up, 29 November 2026

A catch-up and self-review session on the server's build account (the owner's word of 29 November). Nothing pushed, nothing
merged into main. The branch was checked out in `~/away-studio2`, clean and with no session in it; it was freed with
`git switch --detach` there.

- **Level with main at `ac0fb1d5e`**, through `away/CK1` (level, with its catch-up): `git merge --no-edit away/CK1`,
  merge commit `1f995d43a`. **No conflicts.** Scenario PB sits directly after CH, as the index says.
- **Tests and checks**, through `d246_ns.sh` at nice 19 from `~/away-cu-studio`:
  - GOV.UK publish and load rules, GOV.UK frame, F1's places: **45 passed**.
  - GOV.UK walks (publish keyboard and scripts off): **6 passed**.
  - `npm test --workspace apps/pages` (plain `TMPDIR`): **1373 passed, 1 failed**: CS61 in main's own
    `case-views.test.ts`, under load, as in four other runs of this session; it passes alone.
  - lint, typecheck, `no_react_check`, ruff: clean. The brief's 15 pytest files with the PB, CH and MP scenario files:
    **939 passed**.
  - `citation-check` (3465 files), `ui-words-check` and its test (8 passed), `design-check` and `colour_drift_check`,
    `route-coverage-check` (435, no drift), `test-file-coverage-check` (1326, no drift): all exit 0.
- **Review against the brief.** PB1 to PB11 each have a test. PB8 holds each right's control disabled with its reason, each
  forged post sent and refused by the Conduit (no publish right, no run right, a viewer), the draft unread without Edit
  pipelines, and another unit's pipeline and none byte for byte but for the nonce, token and id. PB4 sends no run after a
  refused deploy. PB10: the brief says "React's four cases", but React's `keyboard/publish.spec.ts` walks scheduling
  (IS5e2's scope) and its registry self-check; every action this page has (Deploy, Deploy and run now, Run now) is walked by
  keyboard and with scripts off. No "recipe" on screen; no folder walk; no fixed port.
- **Findings:** none needing a change.
- **Still open (for the morning, not the owner's kind; the report's own):** Deploy sends the schedule the draft already
  holds, as React does, not the brief's `{}` (which would drop a schedule set on the Runs tab); Run now sends React's
  `{"source_location": null}`. If the brief's bodies are wanted, React changes too (decision 12).
