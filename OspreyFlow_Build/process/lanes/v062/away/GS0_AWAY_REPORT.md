# GS0, away build report (28 November 2026)

An away build session on the server's build account, branch `away/GS0`, cut from `away/F1`. Built to
`process/lanes/v062/slices/GS0.md`, copied from `drafts/studio` with its proposed row at its end (`slices.tsv` not edited).
Nothing pushed, nothing merged.

## What was built

The Studio's frame is the first page both trees serve. It is GOV.UK markup written by hand: there is no `govuk-frontend`
dependency, the same as every GOV.UK page so far.

- **`studioFrame` names `trees: ["default", "govuk"]`.** It has one handler, so one set of reads and refusals. It still renders
  `studio/index`, and each tree resolves that to its own template.
- **`tree-govuk/studio/frame.njk` and `index.njk`** (new) draw `loadFrame`'s view model with `studioWords.ts`' words:
  - an `h1`;
  - the dataset switch as a GET form, with a `govuk-label` for the `govuk-select` and a `govuk-button`. A refused switch is a
    `govuk-error-message` tied to the select by `aria-describedby`, inside a `govuk-form-group--error`;
  - the help as `govuk-details`;
  - the strip as a `govuk-summary-list` under the heading "Where this dataset stands";
  - the Needs-you reminder and the opening note as `govuk-inset-text`;
  - the places as a list of `govuk-link`s in a `nav`, with `aria-current="page"` on the open one;
  - the case list unreadable as a `govuk-error-summary` with `role="alert"`.

  The enhancement `modules/studio-frame.ts` is loaded, as on Default. The page needs it for nothing.
- **`tree-govuk/studio/rights.njk`** (new): the `gated(label, why, id)` macro. It draws a real `disabled` button with the
  reason as `govuk-hint` text, tied by `aria-describedby`. With rights unknown, it draws a live button.
- **`studioWords.ts`:** `STRIP_KEYS` and `stripRows(items)` turn the strip's four items into summary-list rows. The keys are
  Model, Sources, Pipelines and Last run. The values are `stripItems`' own words, except that the model's value leaves off its
  "Model: " prefix, since the key says it. `context()` passes `stripRows` to every Studio template; the Default templates do
  not use it.
- **`tree-govuk/routes.yaml`:** `/studio` added at the end.
  - The `studio-frame` FUNCTIONS row's route stays empty, as the brief says: it closes when its places are pages.
- **Tabs (F1):** on the GOV.UK tree every place goes to the workspace's Studio. No place has a GOV.UK page yet. Model carries
  `data-opens-model`. No GOV.UK link points at a `/studio/…` path the tree does not serve. `/studio/model`,
  `/studio/releases` and `/studio/dataset-map` answer 404 on the GOV.UK app.
- **The Default tree is unchanged.** No Default template was edited. `test/default/studio-frame.test.ts` passes unedited,
  and the Default keyboard walks pass (21 of 21).

### Tests and pins edited outside the brief's two acceptance files

- **`test/govuk/help.test.ts`:**
  - HP7 is the brief's new rule, through a `treeTableProblems` check: a listed page names `govuk`, alone or with `default`,
    and every other page names `default` alone. It has a new red case: a listed page planted as `["default"]`, and an
    unlisted page planted with both trees.
  - **HP8** (not named by the brief) took `/studio` as its example of a path the GOV.UK tree has no page for. `/studio` is
    now served, so it is dropped from that list. `/studio/model`, `/studio/releases` and `/studio/dataset-map` stay in it.
- **`test/server/places.test.ts` (F1's) P3:** it built a GOV.UK twin of the frame by hand (`{ ...studioFrame, trees:
  ["govuk"] }`). That now collides with the real frame ("the id studio-frame is used by more than one page"), so P3 uses the
  real GOV.UK frame. Its assertions are unchanged.
- **`spec/08` Scenario S, edited in place, not at the end:**
  - SF1 to SF11's Tree cells now say "Default, GOV.UK";
  - their Page test cells name both trees' tests;
  - the section's intro says so in one sentence.
- **`test_studio_frame_scenarios.py`:**
  - a row may name several page tests;
  - SF rows must run on "Default, GOV.UK" and name a test of each tree, and the other rows stay "Default";
  - a GOV.UK test of an id must be named by its row;
  - `/studio` must be in the route list once (`inputs` and `route_problems`);
  - the GOV.UK walks must exist;
  - new planted cases: an SF row back on Default alone, an SF row naming no GOV.UK test, and a GOV.UK case removed.
- **`test_route_pins.py`:** `test_studio_frame_scenarios` added to `SCENARIO_TESTS`. That is one line, as every page part has
  added; its two pin cases run on the frame's route check.
- **Test support:**
  - `test/govuk/studioServer.ts` (new) starts the GOV.UK service against the Default tests' fake Conduit;
  - `test/fixtures/views-govuk/studio-gated.njk` (new) is a throw-away place for SF7.

## Acceptance tests

- `OspreyFlow_Core/apps/pages/test/govuk/studio-frame.test.ts` (new), 21 cases.
- `test/govuk/keyboard/studio-frame.spec.ts` (GF1 to GF4) and `test/govuk/scripts-off/studio-frame.spec.ts` (GO1 to GO3), both new.
- `OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py`, changed.

### Red

Committed as `cf3d03b8f`. The GOV.UK templates were written first in that commit but served by nothing: `studioFrame` still
named the Default tree alone, so the GOV.UK app answered `/studio` as a path nothing serves, exactly as main does.

```
cd ~ && REPO=$HOME/away-studio nice -n 19 bash ~/osprey-d246/d246_ns.sh npm exec --workspace apps/pages -- vitest run test/govuk/studio-frame.test.ts
cd ~ && REPO=$HOME/away-studio nice -n 19 bash ~/osprey-d246/d246_ns.sh uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py
```

- vitest: **18 failed, 2 passed** of 20. The two passed vacuously: "hidden reads as missing" and "POST not answered" both
  compared one 404 with another. Both were then made to require a served 200 page first, so neither passes vacuously.
- pytest: **3 failed** (`/studio` not listed once, and its two route-pin cases).

### Green

At `away/GS0`'s build commit and after:
- the four vitest files (the GOV.UK frame, HP, the Default frame and F1's places): 72 passed;
- the scenario and route-pin pytest files: 46 passed;
- the GOV.UK walks: `npx playwright test --config test/govuk/playwright.config.ts keyboard/studio-frame scripts-off/studio-frame`,
  7 passed.

### Planted faults (rule 15), each in the real file

I ran them with `python3 ~/osprey-d246/studio_tools/plants.py plants_gs0`, which plants, runs and restores.

| Plant | Red |
| --- | --- |
| the select's label with no `for` | SF2, SF11 (every control labelled) |
| the strip as a bare paragraph | SF4 |
| every dataset's proposals summed | SF5, SF9 |
| `placesOf` ignoring the tree (a tab to an unserved path) | SF6 |
| the gated macro as an `aria-disabled` link | SF7 |
| help as a link to `/help` | SF8 |
| a 403's detail shown ("Missing right: …") | SF11 (refused pipelines read) |
| `onchange` on the select | SF2, SF11 (no script) |
| a GOV.UK class in the Default frame | SF11 (Default tree unchanged) |
| a place given `tabindex="-1"` | GF1 and GO1 (2 failed) |
| HP7: a listed page named `["default"]` | the new HP7 case, in the test itself |

### Checks

Run with:
```
REPO=$HOME/away-studio nice -n 19 bash ~/osprey-d246/d246_ns.sh sh -c 'sh ~/osprey-d246/studio_tools/checks.sh; npm run test:keyboard --workspace apps/pages'
```

| Check | Result |
| --- | --- |
| `npm test --workspace apps/pages` | **1216 passed, 0 failed**, with a plain `TMPDIR`, as F1's report explains |
| lint, typecheck, `no_react_check` | clean |
| pytest, the brief's 15 files | **856 passed** |
| ruff | clean |
| `npm run test:keyboard --workspace apps/pages` | Default walks **21 passed**, GOV.UK walks **52 passed** |

## Questions

INDEX.md names no owner's question for GS0. All three were built as the brief's (a):
1. **One module: `studioFrame` names both trees**, and each tree has its own templates.
2. **`/studio/*` on a GOV.UK deployment:** the front door sends those paths to `pages`, which answers them as unserved.
   No GOV.UK link points there. SF6 checks the three Default Studio paths answer 404 on GOV.UK.
3. **The enhancement module is loaded on GOV.UK.** GF2 shows the select switching on change. GF4 shows the Model tab writing
   the workspace's opening request. GO1 to GO3 show none of it is needed.

**One choice of my own, for SF7.** The frame alone has no action that needs a right: on the Default tree SF7 is proved on
Releases' Export, which reaches GOV.UK only with GS3. So SF7's GOV.UK case draws the frame's own `gated` macro in a
throw-away place, `/_fixture/govuk-gated`, test only, with the rights `loadFrame` read. GS3's Export should use the macro,
and GS3's SF7 coverage can then move onto the real page.

## What the Mac's verifier should look at first

1. **`tree-govuk/studio/frame.njk`** against `tree-default/studio/frame.njk`: the same view model, conditions and words, in
   the same order.
2. **`stripRows`'** "Model: " prefix strip. It is the only place a strip word is changed for GOV.UK.
3. **HP7's new rule, and the HP8 edit.** HP8 is the one pin the brief did not name.
4. **The front-door point (Q2).** On a GOV.UK deployment `harness/pages_service.py` now sends all of `/studio/…` to `pages`.
   I did not run the harness. This is the brief's own accepted (a).

## Catch-up, 29 November 2026

A catch-up and self-review session on the server's build account (the owner's word of 29 November). Nothing pushed, nothing
merged into main.

- **Level with main at `ac0fb1d5e`**, through `away/F1` (itself level with `ac0fb1d5e`, with F1's catch-up): `git merge
  --no-edit away/F1`, merge commit `5ce06740f`. **No conflicts.** `tree-govuk/routes.yaml` keeps main's lines and `/studio`
  last.
- **Tests and checks**, all through `d246_ns.sh` at nice 19 from `~/away-cu-studio`:
  - `studio-frame.test.ts` (GOV.UK), `help.test.ts`, `places.test.ts`, `default/studio-frame.test.ts`: **73 passed**.
  - GOV.UK walks `keyboard/studio-frame` and `scripts-off/studio-frame`: **7 passed**.
  - `npm test --workspace apps/pages` (plain `TMPDIR`): **1267 passed, 1 failed**: CS61 in main's own
    `case-views.test.ts`, under load (14 s for the file). Alone, straight after: **23 of 23**. Not GS0's file.
  - lint, typecheck, `no_react_check`, ruff: clean. The brief's 15 pytest files: **876 passed**.
  - `citation-check` (3425 files), `ui-words-check` and its test (8 passed), `design-check` and `colour_drift_check`,
    `route-coverage-check` (435, no drift), `test-file-coverage-check` (1323, no drift): all exit 0.
- **Review against the brief.** Cases 1 to 17 each have a test. The access-control cases (SF11) check every read's bearer and
  that nothing of the browser's goes with it; a hidden case and a missing one, and a dataset not the person's and a missing
  one, are compared byte for byte but for the nonce. HP8 compares the GOV.UK app's answer at `/studio/model`,
  `/studio/releases` and `/studio/dataset-map` with the unknown-path 404 page byte for byte. Scenario S is edited in place
  (spec/08, SF1 to SF11), not appended. No new test walks a folder, no fixed port, no on-screen "Pipeline" added (the strip's
  key "Pipelines" is the Default frame's existing place label).
- **Findings:** none needing a change.
  - Noted, not changed: case 14 asks for Enter on *Switch dataset* in the keyboard walk. With scripts on, the select submits
    itself on change (GF2); Enter on the button is walked with scripts off (GO2). The behaviour is proved; the scripts-on walk
    proves the enhancement instead.
- **Still open (for GS3):** SF7's GOV.UK case draws the frame's `gated` macro in a test-only page, `/_fixture/govuk-gated`,
  because the frame has no gated action of its own. That is a stand-in for the real call site until Releases' Export reaches
  the GOV.UK tree in GS3; GS3's catch-up checks that it moved.
