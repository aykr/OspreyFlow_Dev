# GS2, away build report (28 November 2026)

An away build session on the server's build account, branch `away/GS2`, cut from `away/GS3`. Built to
`process/lanes/v062/slices/GS2.md`, copied from `drafts/studio` with its proposed row at its end (`slices.tsv` not edited).
Nothing pushed, nothing merged. **It closes the `studio-dataset-map` row.**

## What was built

- **`studioDatasetMap` names `trees: ["default", "govuk"]`.** It has one handler: the registry from the frame, the order's
  read, and the order's PUT with the number read.
- **`tree-govuk/studio/dataset-map.njk`** (new) extends GS0's frame:
  - the pipelines are a `govuk-table` with caption, `scope="col"` headers and `scope="row"` row headers. The "Runs after" cell
    is behind `dm.drawsOrder`, as on Default;
  - the order form has a `govuk-fieldset` per pipeline (legend "<name> runs after") with labelled `govuk-checkboxes`, the
    hidden `_csrf`, case, dataset and `expected_version`, and a `govuk-button`;
  - the page's problem, the order's problem and an unreadable registry are each a `govuk-error-summary`. The refusal is a
    `role="note"` sentence, as on Default;
  - a save's notice is `govuk-inset-text` with `role="status"`.

  The Default template is untouched.
- **DM10:** the GOV.UK template draws the model as a link only when Model is a page of the app's tree. It asks
  `placeOnPage("model")`, a new helper in `context()` that reads F1's places for the tree. Until GS1 it is words, as on
  Default; with a GOV.UK Model page in the tree (a fixture page in the test), "1 Model" links to it on the same case. Two
  words were added to `datasetMapWords.ts` (`introBeforeModel`, `modelPlace`), the existing `intro` split at the link. The
  Default page still says it in words: it uses neither word and its template is unchanged.
- **The lists:**
  - `/studio/dataset-map` goes at the end of `routes.yaml`;
  - the row's route is `/studio/dataset-map`, and its status stays "built" (the owner's 24 November word, which its scenario
    test holds);
  - the comment on "built" in `FUNCTIONS.yaml` and in `test_functions_yaml.py` now says the route stays empty until the GOV.UK
    page is built.
- **Scenario DM, in place, not at the end:**
  - DM1 to DM24 say "Default, GOV.UK" and name `govuk/dataset-map.test.ts` beside the Default test;
  - one paragraph is added inside DM's section, before its table, so nothing after DM's last paragraph moves (IS4a's section
    goes after DM).

### Tests changed beyond the brief's acceptance files

- **`test_dataset_map_scenario.py`:**
  - both trees' tests are read and both are required;
  - the Tree column must be "Default, GOV.UK";
  - the GOV.UK template is held to the same no-suggestion and guarded-cell rules (`GUARDED_CELL` takes a class on the `td`);
  - the row's route must be `/studio/dataset-map`, listed once (`inputs` and `route_problems`);
  - the GOV.UK walks must press every step;
  - new plants: a row naming only the Default test, a GOV.UK case removed, and the GOV.UK cell unguarded.
- **`test_route_pins.py`:** `test_dataset_map_scenario` added to `SCENARIO_TESTS` (one line).
- **`test_functions_yaml.py`:** two lines that pinned the dataset map row's route to `""` now take `""` or
  `/studio/dataset-map`. The owner's 20 November point, that it is a function and not an exception, is still asserted.
- **GS0's SF6 and HP8:** `/studio/dataset-map` is dropped from each list of paths the GOV.UK tree does not serve. Only
  `/studio/model` is left in both.

## Acceptance tests

- `OspreyFlow_Core/apps/pages/test/govuk/dataset-map.test.ts` (new). It holds the Default file's 24 cases, run on the GOV.UK
  app with its plants re-anchored on the GOV.UK markup (rule 15: the shape this page emits), and two GOV.UK cases: DM10 with a
  GOV.UK Model page, and DM1 on the GOV.UK markup.
- `test/govuk/keyboard/studio-dataset-map.spec.ts` (GD1 to GD3) and `test/govuk/scripts-off/studio-dataset-map.spec.ts` (GDO1
  to GDO3), both new, with `test/govuk/studioDatasetMapWalk.ts`.
- `OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py`, changed.

### Red

Committed as the commit before `24ac35fdd`. The template was written but served by nothing: the page was still Default-only,
`/studio/dataset-map` unlisted, and the route empty.

```
cd ~ && REPO=$HOME/away-studio nice -n 19 bash ~/osprey-d246/d246_ns.sh sh -c 'npm exec --workspace apps/pages -- vitest run test/govuk/dataset-map.test.ts; uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py'
```

- vitest: **26 failed** of 26.
- pytest: **6 failed**:
  - the real inputs;
  - the row's route;
  - the other-tree plant;
  - the route listed once;
  - the two route-pin cases.

### Green

- `test/govuk/dataset-map.test.ts`: **26 passed**.
- All vitest in `test/govuk`, `test/default` and places: **224 passed**.
- The five pytest files: **131 passed**.
- The GOV.UK Studio walks: **21 passed**.

### Planted faults (rule 15)

I ran them with `python3 ~/osprey-d246/studio_tools/plants.py plants_gs2`, which plants, runs and restores.

| Plant | Red |
| --- | --- |
| the fifth cell drawn with no order stored | DM1, DM2, DM14, DM16 |
| ticks dropped on a refusal | DM17, DM19, DM20, DM23 |
| the Model link drawn from the places list alone | DM10, DM12 |
| the refusal drawn as a failure | DM8, DM13, DM21 |
| a tick box with `tabindex="-1"` | the walks (6 failed) |
| the number's hidden field dropped | DM12, DM14, DM16, DM17, DM18, DM20 |
| the route written and not listed | the scenario test's route check |
| the GOV.UK cell unguarded | three scenario cases |

### Checks

Run with:
```
REPO=$HOME/away-studio nice -n 19 bash ~/osprey-d246/d246_ns.sh sh -c 'sh ~/osprey-d246/studio_tools/checks.sh ../OspreyFlow_Build/tests/glass_trees/; npm run test:keyboard --workspace apps/pages'
```

| Check | Result |
| --- | --- |
| `npm test --workspace apps/pages` | **1267 passed** |
| lint, typecheck, `no_react_check` | clean |
| pytest, the brief's 15 files plus all of `tests/glass_trees/` | **2279 passed, 24 skipped** |
| ruff | clean |
| keyboard | Default **21 passed**, GOV.UK **66 passed** |

## Questions

The brief has none, and INDEX.md names none for GS2. Two choices of my own:
1. **The row's status stays "built" with a route.** The brief says it "closes the row (status built, route empty)". The
   other closed rows (`help`, `reports-figures`, and GS3's `studio-releases`) are "planned" with a route. Here "built" is kept
   because the scenario test holds it to the owner's 24 November ruling. **The conductor may want one convention for a closed
   row.**
2. **DM10's link is the GOV.UK template's alone.** The Default Model is already a Default page, but the Default page has
   always said it in words (DM10's row), and "any Default change" is out of scope.

## What the Mac's verifier should look at first

1. **`placeOnPage` in `context()` (`server/studio.ts`)** and the GOV.UK template's `intro()` macro: DM10's link appears only
   where Model is a page of this tree. That proof is the fixture case and the "links from places alone" plant.
2. **`test_functions_yaml.py`'s two loosened lines**, and the "built" comment in `FUNCTIONS.yaml`.
3. **The DM section's new paragraph.** It sits before the table, inside DM, so IS4a's "after DM" section does not meet it.
   Check with `git merge-tree` if IS4a is in flight.

## Catch-up, 29 November 2026

A catch-up and self-review session on the server's build account (the owner's word of 29 November). Nothing pushed, nothing
merged into main.

- **Level with main at `ac0fb1d5e`**, through `away/GS3` (level, with its catch-up): `git merge --no-edit away/GS3`,
  merge commit `07e71a9d2`. **No conflicts.** `routes.yaml` keeps main's lines, then `/studio`, `/studio/releases`,
  `/studio/dataset-map`.
- **Tests and checks**, through `d246_ns.sh` at nice 19 from `~/away-cu-studio`:
  - GOV.UK and Default dataset map, GOV.UK frame and Releases, HP, F1's places: **133 passed**.
  - GOV.UK walks `keyboard/` and `scripts-off/` for the dataset map, the frame and Releases: **21 passed**.
  - `npm test --workspace apps/pages` (plain `TMPDIR`): **1320 passed, 0 failed**.
  - lint, typecheck, `no_react_check`, ruff: clean. The brief's 15 pytest files: **885 passed**.
  - `citation-check` (3435 files), `ui-words-check` and its test (8 passed), `design-check` and `colour_drift_check`,
    `route-coverage-check` (435, no drift), `test-file-coverage-check` (1323, no drift): all exit 0.
- **Review against the brief.** Cases 1 to 12 each have a test (DM1 to DM24 and the two GOV.UK-only cases). DM8 holds the four
  refusals (no right, a case no longer opened, another person's dataset, one that does not exist) to one page byte for byte
  but for the nonce; DM21 holds the save to the same; DM24 holds a hidden pipeline unnamed and uncounted. DM10's link reads
  F1's places, with a test-only Model page standing in until GS1 (GS1's catch-up checks the real one). No "recipe" on
  screen (`recipe_id` is read in code only); no folder walk; no fixed port; DM rows edited in place.
- **Findings:** none needing a change.
- **Still open (the conductor's, not the owner's):** the report's question 1, whether a closed row is "built" or "planned"
  with a route. The line's other closed rows differ; one convention is the conductor's to pick.
