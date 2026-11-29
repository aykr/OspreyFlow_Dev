# IS5g1, away build report (29 November 2026)

An away build session on the server's build account, on the owner's word of 29 November 2026, in `~/away-studio3`, branch
`away/IS5g1`, cut from `away/IS5d5` at its report (`1a9fbb785`). Built to `drafts/studio:…/drafts_2026-11-28/studio/IS5g1.md`. Nothing
pushed, nothing merged into main. **No row is closed:** `studio-verify` closes with IS5g2 (the graph, after WS4b), which is not built
here, as instructed. **A Default twin is owed for 0.7.5.** It is the last part of the Publish, Runs and Verify chain.

**This run was a restart.** The earlier session stopped before IS5e2 was built, so this part was not begun before the restart. It was
built in full in this session.

## What was built

### Scenario VF, first

Scenario VF is **directly after Scenario XO**, as INDEX.md places it. It has eleven rows, written from React's `verify/VerifyScreen.tsx`
and `WouldRaisePanel.tsx`, less the graph (IS5g2's). VF9 and VF11 are the page's own duties.

The FUNCTIONS row `studio-verify` names B13 and VF1 to VF11. Its route stays `""` until IS5g2.
`test_govuk_studio_verify_scenario.py` (new) is XO's re-pointed, and is in `test_route_pins.py`'s `SCENARIO_TESTS`.

### The page: `/studio/verify?case=…[&pipeline=<id>]`

`server/verify.ts`, `server/views/verifyWords.ts` and `tree-govuk/studio/verify.njk` are new.
- Module `studioVerify`: id `studio-verify`, GET and POST, `trees: ["govuk"]`. Pipelines is the open place, and it names no place.
- **Reached by CK1's way of choosing, not a node drawer** (the brief's question 1 (a)). With no pipeline it lists the dataset's
  pipelines, and it is linked from:
  - **Deploy's draft** ("Test this pipeline", on IS5e1's page, which until now said "not verified" in words only);
  - **the load rules' saved banner** ("Run Test to see the alerts …"), with the link beside the banner, not inside it, so CK1's own
    banner text is unchanged.

**The Test:**
- **GET** draws React's "Test" with the pipeline's name, React's intro, and **Run the test**. That is GS0's `gated` control, disabled
  with `whyNot`'s reason without Verify pipelines. A sentence says that running it again, or reloading after it, runs it once more,
  which is harmless.
- **The Test is a POST, never a GET.** The route marks the pipeline verified (`mark_verified`), which Deploy gates on, whatever its
  docstring says. So nothing but the button's own post runs it: not a render, a reload, or a link carrying `action=test` (VF5).
- **POST** (`action=test`, no body, as React's `verifyRecipe` sends none) draws the report **in its own response**, since nothing of it
  is kept (question 2 (a)):
  - React's counts: "{n} row(s) read — the whole source." (or "— the source has more rows than were verified."), "· {n} deduplicated";
  - the rows already loaded;
  - React's masked-values notice;
  - **Entities** and **Edges** as GOV.UK tables with captions, column headers (counts numeric) and a row header for each type;
  - **Rejected rows, by cause**: a table of cause, count and samples ("row 9: …");
  - **Alerts this sample would raise**: React's judged sentence (or "No rule checks this pipeline's loads. …"), each would-be alert as
    React's line, with an alert and a hold each as itself, or "The sample would raise no alert.", then "Checks a dry run cannot judge",
    each with why.
- **The dry run's `nodes` and `edges` are never read into the page** (`readReport` leaves them out): the graph is IS5g2's (VF8).
- **Refusals:**
  - each code React names is its `ERROR_MESSAGES` sentence;
  - another coded refusal is in the route's `detail`;
  - a 401, 403 or 404 with no code (the right, the case, the recipe) is one sentence ("Testing this pipeline is not available to you:
    …");
  - a failing Conduit: "The test could not be carried out just now. Nothing was changed. …";
  - a pipeline not of the dataset (another unit's, none) is one sentence on GET, with nothing run. One posted all the same is sent, and
    refused by the Conduit.

### The fake Conduit (`test/govuk/verifyConduit.ts`, new)

It answers `POST …/verify` in the real order:
1. the right;
2. the case at the editor's level;
3. the recipe;
4. the handler's coded refusals.

**A Test that runs sets the draft's `verified_at`**, as `mark_verified` does, so VF5 shows only the POST runs it.

### Other files changed

- `server/publish.ts`, `views/publishWords.ts` and `publish.njk`: the draft's Test link (IS5e1's page, this line's own).
- `tree-govuk/studio/load-rules.njk` and `views/loadRulesWords.ts`: the link beside the saved banner (CK1's page; not a shared Studio
  file).

## Acceptance tests

- `apps/pages/test/govuk/studio-verify.test.ts` (new): VF1 to VF9. VF5 also saves load rules and follows the banner's link.
- `test/govuk/keyboard/studio-verify.spec.ts` (VF10) and `scripts-off/studio-verify.spec.ts` (VF11), through
  `test/govuk/studioVerifyWalk.ts`:
  1. `runTheTest`: from Deploy's draft, Test this pipeline, Run the test, and the tables read;
  2. `readTheWouldBeAlerts`.
- `tests/glass_trees/test_govuk_studio_verify_scenario.py` (new).

### Red

Commit `24ae41ebb` (`~/osprey-d246/studio3/IS5g1-red.log`):
- vitest: **7 failed, 2 passed**. VF8 and VF9 pass on the base: there is no page to draw a node, and the anti-forgery check comes
  first;
- pytest: **6 failed, 48 passed**.

### Green

Commit `6ec240cec`.
- `studio-verify`, `studio-publish` and `studio-load-rules` tests: **26 passed**.
- The VF, CH, PB scenario and route-pin tests: **83 passed**.
- Walks, with the load-rules and publish walks: **12 passed**.
- Found on the way:
  - the load rules' banner test (CH2) reads the banner's text whole, so the link sits beside the banner, not in it;
  - a route's uncoded 403 ("Missing right: …") was first read as a coded refusal. `refusalOfTest` now takes a `detail` only with a
    code.

### Planted faults (rule 15)

`PLANT_WT=away-studio3 python3 ~/osprey-d246/studio_tools/plants_wt.py plants_is5g1`, logged at `~/osprey-d246/studio3/IS5g1-plants.log`.
**All 10 went red**, and the tree was clean after:

| Plant | Red |
| --- | --- |
| a table with no caption (Entities) | VF1 |
| the rejections not a table (no caption) | VF2 |
| a hold said as an alert | VF3 |
| none raised not said | VF4 |
| a GET that runs the Test (it marks verified) | VF5, VF7 |
| a code not in React's words | VF6 |
| the Test offered without the right | VF7 |
| a refusal drawn with what it refused | VF7 |
| the dry run's nodes printed | VF3, VF4, VF8 |
| Run the test not drawn | the walks (VF10, VF11) |

### Checks

`~/osprey-d246/studio3/IS5g1-checks.log`: checks.sh with the PB, CH, RN, RP, DW, XO and VF scenario files, the keyboard specs, and the
gates.

| Check | Result |
| --- | --- |
| `npm test --workspace apps/pages` | **1506 passed, 1 failed**: CS61 in main's own `case-views.test.ts`, under load, as the IS5e1 catch-up found. It passes alone (23 passed). |
| lint, typecheck, `no_react_check` | clean |
| pytest | **1007 passed** |
| ruff | clean |
| keyboard | Default **21 passed**, GOV.UK **148 passed** |
| `doc_citations_check`, `ui_words_check`, `route_coverage_check`, `test_file_coverage_check`, `design_check` | all exit 0 |

## Review against the brief (as the line's verifier would)

- **Every acceptance point has a test.**
- **Real call site:** the Test's request is read from the fake, and so is the draft's `verified_at`.
- **Access control (rule 4):**
  - the Test without `verify_pipelines` (disabled with the reason, and refused when posted);
  - a viewer's;
  - another unit's pipeline and none, byte for byte, with nothing run;
  - a forged POST for another unit's, refused by the Conduit.
- **The write the Test makes** (`mark_verified`) is reached only by POST (VF5's plant).
- **Citations re-read.** The brief's lines have moved:
  - `verify_studio_recipe` is `app.py:14036-14063`, not :13993-14000;
  - its docstring's "No persistent write of any kind happens here" is :14064, not :14021;
  - `mark_verified` is :14085-14087, not :14042-14044;
  - `spec/09_INGEST_STUDIO.md`'s "Stage 4 — Verify" is :959, not :957-959, and "Verify must pass before publish" is :1006, not :1004.

  React's `VerifyScreen.tsx` lines (:52, :163, :192, :237, :266, :273) and `PipelineStudio.tsx:307` are where the brief says, within a
  line or two.
- **No folder walk, no fixed port, and VF in its place.**

## What was not done

- **The graph** (IS5g2, after GG2b and WS4b; not to be built, as instructed).
- React's expert-steps disclosure on the report.
- The docstring's contradiction (INDEX.md's finding 3, a Conduit doc fix).
- **The Default twin** (owed for 0.7.5).

## Questions

None of the owner's kind. Both of the brief's are built as (a):
1. reached by the pipeline list, not after IS4b;
2. the report drawn in the POST's response.

## Diffs for the owner

None.
