# GS1, away build report (28 November 2026)

An away build session on the server's build account, branch `away/GS1`, cut from `away/GS2`. Built to
`process/lanes/v062/slices/GS1.md`, copied from `drafts/studio` with its proposed row at its end (`slices.tsv` not edited).
Nothing pushed, nothing merged. **It closes the `studio-model-text` row.**

## What was built

- **`studioModel` names `trees: ["default", "govuk"]`.** It has one handler: the model read, then open, save and discard with
  the expected version and revision. The forms are offered to the draft's creator alone.
- **`tree-govuk/studio/model.njk`** (new) extends GS0's frame:
  - the draft's types and the live model's are each a `govuk-table` with a caption, column headers and row headers;
  - the save form is a `govuk-fieldset` of labelled `govuk-input` pins, prefilled, with the hidden `_csrf`, case, action,
    `expected_version` and `expected_revision`;
  - the discard form has the same hidden fields;
  - the open form is shown when there is no draft;
  - a problem, or an unreadable model, is a `govuk-error-summary`, and a refusal is a `role="note"` sentence;
  - the kept lines are a `govuk-list`.

  `MODEL_WORDS` is unchanged, and the Default template is untouched.
- **The lists:**
  - `/studio/model` goes at the end of `routes.yaml`;
  - the `studio-model-text` row's route is `/studio/model`;
  - `studio-model-proposals` keeps an empty route until IS2d.
- **Through F1, every Studio place built so far is now a GOV.UK page.** The GOV.UK Model tab opens `/studio/model`, with no
  `data-opens-model`. GS2's DM10 words are now a link to this page on the GOV.UK tree.
- **Scenario MS, in place:**
  - MS1 to MS19 say "Default, GOV.UK";
  - the page rows (MS1, MS9 to MS19) name `govuk/model-step.test.ts` beside the Default test;
  - the Conduit rows (MS2 to MS8) keep their Conduit test, which serves either tree;
  - one paragraph is added inside MS's section, before its table (MP goes after MS, so nothing after MS moves).

### Tests changed beyond the brief's acceptance files

Every one of these assumed Model was not a GOV.UK page:
- **`test_model_step_scenario.py`:**
  - both trees' page tests are read;
  - each page row must name both;
  - a Conduit row names the Conduit's test alone;
  - Tree must be "Default, GOV.UK";
  - `ROUTE_OF` (the text row `/studio/model`, the proposals row empty);
  - the route is listed once;
  - the GOV.UK template's words are checked;
  - the walks must press every step;
  - new plants: a page row with only the Default test, a GOV.UK case removed, and "recipe" in the GOV.UK template.
- **`test_route_pins.py`:** `test_model_step_scenario` added to `SCENARIO_TESTS` (one line).
- **GS0's `govuk/studio-frame.test.ts` SF6:** Model's tab is `/studio/model` with no `data-opens-model`. No Studio path is
  left unserved on GOV.UK to probe.
- **GS0's GF4 walk:** Enter on Model's tab now opens `/studio/model` and writes no workspace request.
- **GS2's `govuk/dataset-map.test.ts`:**
  - DM10 expects the link to the real page, and words when the list lacks a Model page;
  - its fixture case now replaces the real Model page instead of colliding with it;
  - DM12 allows exactly that one link;
  - DM1's Model tab expects `/studio/model`;
  - GS2's walk gains the intro link as a stop. Its tab walk ends when focus comes back round to the first stop, since two stops
    may share a name.
- **F1's `places.test.ts` P3:** the real Model page is made Default-only inside the case so the GOV.UK fixture can stand in
  for it. Its assertions are unchanged.
- **HP7 and HP8 (`help.test.ts`):** after GS1 every real page names the GOV.UK tree.
  - HP7's "unlisted page" plant is now a throw-away page.
  - HP8's GOV.UK half reads the Default-only pages from the list, which is now empty. **That half is carried by HP7's last
    case** (a page left to the Default tree is 404 on a GOV.UK app), and the next Default-only page is tested in HP8 with no
    edit. **The verifier should judge whether that is enough.**

## Acceptance tests

- `OspreyFlow_Core/apps/pages/test/govuk/model-step.test.ts` (new). It holds the Default file's 20 page cases, run on the
  GOV.UK app with plants re-anchored on the GOV.UK markup, and two GOV.UK cases: MS16 (the tab, aria-current, and DM10's link)
  and MS1 on the GOV.UK markup.
- `test/govuk/keyboard/studio-model.spec.ts` (GM1 to GM4, the help among them) and `test/govuk/scripts-off/studio-model.spec.ts`
  (GMO1 to GMO3, with Open a draft), both new, with `test/govuk/studioModelWalk.ts`.
- `OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py`, changed.

### Red

Committed as `2b5da85a0`. The template was written but served by nothing.

```
cd ~ && REPO=$HOME/away-studio nice -n 19 bash ~/osprey-d246/d246_ns.sh sh -c 'npm exec --workspace apps/pages -- vitest run test/govuk/model-step.test.ts; uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py'
```

- vitest: **21 failed, 1 passed** of 22. The one that passed is the signed-out redirect case, which redirects whatever tree.
- pytest: **5 failed**:
  - the real inputs;
  - the rows' routes;
  - the route listed once;
  - its two route-pin cases.

### Green

- vitest in `test/govuk`, `test/default` and places: **552 passed**.
- The scenario, route-pin and functions pytest files: **90 passed**.
- The GOV.UK Studio walks: **28 passed**.

### Planted faults (rule 15)

I ran them with `python3 ~/osprey-d246/studio_tools/plants.py plants_gs1`, which plants, runs and restores.

| Plant | Red |
| --- | --- |
| a table with no caption | MS1, MS19 |
| the version dropped from the save form | MS9 (two), MS10, MS14 |
| the forms by the draft's presence, not its creator | MS9, MS11 |
| a failure drawn as a model | MS13, MS19 |
| the page's `place` taken off (the tab back to the workspace) | MS16 (both) |
| a pin unlabelled | MS14, MS17, MS19, MS1 |
| Discard given `tabindex="-1"` | the walks (4 failed) |
| the route not listed | the scenario route check |

### Checks

Run with:
```
REPO=$HOME/away-studio nice -n 19 bash ~/osprey-d246/d246_ns.sh sh -c 'sh ~/osprey-d246/studio_tools/checks.sh ../OspreyFlow_Build/tests/glass_trees/; npm run test:keyboard --workspace apps/pages'
```

| Check | Result |
| --- | --- |
| `npm test --workspace apps/pages` | **1289 passed** |
| lint, typecheck, `no_react_check` | clean |
| pytest, the brief's 15 files plus all of `tests/glass_trees/` | **2286 passed, 24 skipped** |
| ruff | clean |
| keyboard | Default **21 passed**, GOV.UK **73 passed** |

## Questions

The brief has none, and INDEX.md names none for GS1. **X6** (make-live, versions, revert and reference lists) is plan scope
beyond parity and is not built, as instructed. The page shows the live model and no make-live action, as the Default page does.

## What the Mac's verifier should look at first

1. **HP8's GOV.UK half** (see above): now carried by HP7's last case.
2. **`studio-model-proposals`** keeps an empty route while `studio-model-text` has `/studio/model`. Both rows still borrow the
   MS ids until IS2d.
3. **`tree-govuk/studio/model.njk`** against the Default template: the creator-only forms, and the version and revision
   hidden fields on both save and discard.
