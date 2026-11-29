# Slice GS0 · IS5 · The Studio's frame on the GOV.UK tree, scripts off and by keyboard: the first page both trees serve (a draft)

**Status: a draft, not ruled.** Written by an away drafting session on 28 November 2026 (the owner's D295 and D297),
branch `drafts/studio`, read at `fa7861f67`. No row in `slices.tsv`. **Size M, one or two rounds.** It is `GOVUK_GAP.md`
§3.2's GS0 and §6's first twin. Under the 12:10 ruling, item 6, it builds the GOV.UK page only. The Default page exists
already, so no Default twin is owed.

- **Build id:** IS5.
- **Dial setting:** balanced.
- **Rounds limit:** 2.
- **After:** F1. A tab must take its path from the pages its own tree serves, or the GOV.UK frame would link to
  `/studio/model`, which that tree does not serve yet.

## What exists today (re-read at `fa7861f67`; lines move)

- **The Default frame.** `OspreyFlow_Core/apps/pages/server/studio.ts:331-346` (`studioFrame`, no `trees`, so Default only:
  `pages.ts:76-78`). It renders `studio/index` with `context` (:312-327) from `loadFrame` (:154-272). That covers the
  dataset switch (:233-245), the readiness strip (:274-307), the Needs-you reminder (:260-270, linking to the workspace's
  Model, `workspaceStudioHref`) and the five tabs (:252-259). Its templates are `tree-default/studio/frame.njk` (the
  switch, help `details`, strip, reminder and places) and `index.njk`. The one enhancement is
  `modules/studio-frame.ts`: the select submits itself, and a Model link writes the workspace's opening request to
  `sessionStorage` (:31-54).
- **Its scenario.** Scenario S, SF1 to SF11 (`OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md:1098-1108`),
  every row "Default". `tests/glass_trees/test_studio_frame_scenarios.py` holds them to that. It is red on a row whose tree
  is not "Default" (:167, planted at :376) and on a `studio-frame` row with a route (:224-228, :285-293).
- **The GOV.UK tree.** `tree-govuk/layout.njk` (a skip link, a bare header, one `main`; no `govuk-frontend` dependency,
  :4-7). Its pages use GOV.UK class names by hand (for example `tree-govuk/cases.njk:19-22`, the notification banner).
  No GOV.UK page names both trees.
- **What pins one tree per page.** `apps/pages/test/govuk/help.test.ts:466-472` (HP7) expects every listed page to be
  `["govuk"]` alone and every other page `["default"]` alone. A page naming both trees fails it. HP9 (:527-549) holds
  `routes.yaml` to the pages that name `govuk`.
- **The front door.** On the GOV.UK brand, `harness/pages_service.py:86-103` (`route_paths`) sends each path of `tree-govuk/routes.yaml` to
  `pages`, with everything under it (`caddy_matcher`, :106 onward). So listing `/studio` sends every `/studio/…` path to
  `pages` on a GOV.UK deployment. Today the GOV.UK tree serves none of them, and the React Studio is not at `/studio/…`:
  it is `/?…&view=ingest` (`studioWords.ts:90-92`).

## What

1. **`studioFrame` names both trees.** A GOV.UK `tree-govuk/studio/frame.njk` and `index.njk` draw the same view model
   with GOV.UK markup and the words of `studioWords.ts`, unchanged:
   - the places as a navigation list of links, with `aria-current="page"` on the open one;
   - the dataset switch as a GET form, with a labelled `govuk-select` and a submit button;
   - the readiness strip as a summary list with its caption;
   - the help as a `govuk-details`;
   - the reminder as inset text holding its link;
   - a right's reason as hint text beside a real `disabled` control.

   The Default templates are not touched.
2. **The tabs follow F1.** On the GOV.UK tree every place still goes to the workspace until its own GOV.UK page lands. No
   GOV.UK page links to a `/studio/…` path its tree does not serve.
3. **The enhancement.** The GOV.UK frame loads `modules/studio-frame.ts` for the select alone. Every behaviour works with
   it never loaded.
4. **The lists.** `/studio` is added at the end of `tree-govuk/routes.yaml`. The `studio-frame` row's route stays empty:
   the row closes only when its places are pages (the gap paper: IS5d1 or IS4c).
5. **The pins.**
   - HP7 (`help.test.ts:466-472`) becomes: a page whose path is listed names `govuk` (alone, or with `default`), and every
     other page names `default` alone. Its planted fault is a listed page named `["default"]`.
   - `test_studio_frame_scenarios.py` accepts "Default, GOV.UK" in SF's Tree column and requires it of SF1 to SF11. It
     still requires the row's route to be empty.

## Round 1's steps

1. Change SF1 to SF11's Tree column to "Default, GOV.UK", and add `test/govuk/studio-frame.test.ts` to each row's test
   cell. Write the new GOV.UK tests (below), and run them red on main.
2. Write the GOV.UK templates and add `trees` to `studioFrame`. Add the route, update HP7 and the scenario test.
3. Run the keyboard and scripts-off specs. Run the checks, then the cheap checks by hand.

## Acceptance test

- `OspreyFlow_Core/apps/pages/test/govuk/studio-frame.test.ts`: new, red on main, where the GOV.UK app answers `/studio` as
  a path nothing serves.
- `OspreyFlow_Core/apps/pages/test/govuk/keyboard/studio-frame.spec.ts` and `test/govuk/scripts-off/studio-frame.spec.ts`:
  new.
- `OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py`: changed, and red on main against the edited table.

The fake Conduit is the Default tests' (`test/default/studio-frame.test.ts`). It refuses as the real one does: 404
`not_found` for an unknown dataset and for one not the person's (`app.py:10612-10618`), and 403 `right_required` for a
missing right (`app.py:2768-2773`).

| # | Case | Expected on the GOV.UK app | The planted fault that shows it red |
| --- | --- | --- | --- |
| 1 | SF1: no case | "Open a case to use the Ingest Studio…", no dataset offered, no read of the Conduit | the dataset select drawn empty |
| 2 | SF2: the switch | a labelled select (open case's dataset first) and a submit button; a switch goes to the serving case by 303; a dataset no case loads into gives `switchRefused` in an error message | the select with no `label`, or the 303 lost |
| 3 | SF3 and SF4: the working line and the strip | the strip's four items as a summary list with "Where this dataset stands"; "sources could not be read" said, never drawn as none | the strip as a bare paragraph, or an unreadable list drawn as "0 sources" |
| 4 | SF5: the reminder | while proposals wait and the place is not Model, inset text with the link and the count from `needs-you` for this dataset only; a count that cannot be read is said | another dataset's count summed in |
| 5 | SF6: the places | five links in order, the open one `aria-current="page"`; on the GOV.UK tree each goes to the workspace's Studio until its own GOV.UK page exists | a tab to `/studio/model` (a path this tree does not serve) |
| 6 | SF7: a right's reason | a real `disabled` button with the reason as hint text tied by `aria-describedby`; with rights unknown it is offered | an `aria-disabled` link that still works |
| 7 | SF8: help | a `govuk-details` that opens with no navigation and keeps typed text | help as a link to another page |
| 8 | SF9: a Needs-you jump | `?opening=model&dataset=…` read and shown; for another dataset, the serving case; for none, words | the jump dropped |
| 9 | SF10: the case list unreadable | an error message, never an empty Studio | `[]` drawn |
| 10 | **Access control, every read (SF11; rule 4):** `investigations`, `me/rights`, `me`, `me/needs-you`, `recipe-registry`, `datasets/{id}/sources`, each run's `runs` | each read as the person (their bearer, nothing of the browser's). A dataset not the person's and one that does not exist give the same page byte for byte, but for the nonce. A refused `recipe-registry` is said as a refusal, not "try again". No pipeline, source or count they may not see appears | the unknown and forbidden pages differing in a word, or a 403 detail shown |
| 11 | Signed out | 302 to `/session/sign-in`, nothing asked | — |
| 12 | Methods | GET only; POST is not answered | — |
| 13 | No script needed | no event handler, no tab stop above 0, no inline script or style, every control labelled | an `onchange` on the select |
| 14 | Keyboard (rule 13; `keyboard/studio-frame.spec.ts`) | Tab reaches the switch, help, reminder and each place in order; Enter on Switch dataset switches; Enter on a place follows it | a place out of the tab order |
| 15 | Scripts off (`scripts-off/studio-frame.spec.ts`) | the same walk and the same results with JavaScript disabled | — |
| 16 | The Default tree | `test/default/studio-frame.test.ts` unchanged and green; the Default page byte for byte as on main | a GOV.UK class reaching a Default template |
| 17 | HP7 and HP9 | green with `studioFrame` naming both trees; HP7 is red for a listed page named `["default"]` alone | — |

## Checks

GG4f1's list, with the Studio scenario tests (`test_studio_frame_scenarios.py`, `test_dataset_map_scenario.py`,
`test_model_step_scenario.py`) in place of boards and cases, plus `test_route_pins.py` and `test_page_lists_merge.py`.
The full command is in the row below.

## Out of scope

- Any other Studio page on the GOV.UK tree: Releases is GS3, the dataset map GS2, Model GS1.
- The reminder going to a GOV.UK proposals page, which is IS2d's.
- `govuk-frontend` as a dependency. The markup is written by hand, as every GOV.UK page so far.
- The header's places and the footer, which are GF1 and HM2 (stream Q, the only stream that edits `layout.njk`).
- `apps/workspace`; any Conduit change; the harness's own lists (the route enters by `routes.yaml`).

## Where a new scenario section goes

None. GS0 edits Scenario S's SF rows in place (their Tree and Page-test columns). Only S1 parts touch Scenario S, and they
run one after another.

## Proposed `slices.tsv` row (one column to a line)

| Column | Value |
| --- | --- |
| id | `GS0` |
| build | `IS5` |
| what | `The Studio's frame on the GOV.UK tree, scripts off and by keyboard: the dataset switch, readiness strip, Needs-you reminder, help and the five places, the first page both trees serve (GOVUK_GAP.md §3.2 GS0; D295, D297)` |
| after | `F1` |
| track | `-` |
| branch | `lane/slice-GS0` |
| env | `full` |
| acceptance_files | `OspreyFlow_Core/apps/pages/test/govuk/studio-frame.test.ts,OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py` |
| acceptance | `cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/studio-frame.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/GS0 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py` |
| checks | `cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/GS0 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/GS0 uv run --frozen ruff check .` |

## Questions (answered (a); none is of the owner's kind)

1. **One module or two.** (a) **`studioFrame` names both trees, and each tree has its own templates.** (b) A separate
   GOV.UK module with the same id and path (`pages.ts:11-13` allows it). (a) is chosen because one handler means one set of
   reads and refusals. The ruling's "GOV.UK page only" is met, because no Default template changes.
2. **`/studio/*` on a GOV.UK deployment before the twins.** (a) **Accept that the front door sends them to `pages`**, which
   answers them as paths it does not serve (its 404 page), because no GOV.UK page links to them. Case 5 holds this. (b) List
   only exact paths in the harness: a harness change, not proposed.
3. **The enhancement module on GOV.UK.** (a) **Loaded for the select.** Its Model link handler finds no
   `data-opens-model` link to act on unless a tab goes to the workspace's Model, which is exactly when it should act. (b)
   No module on GOV.UK.

## The proposed row as `slices.tsv` takes it (one tab-separated line; copied by the away build session, slices.tsv not edited)

```
GS0	IS5	The Studio's frame on the GOV.UK tree, scripts off and by keyboard: the dataset switch, readiness strip, Needs-you reminder, help and the five places, the first page both trees serve (GOVUK_GAP.md §3.2 GS0; D295, D297)	F1	-	lane/slice-GS0	full	OspreyFlow_Core/apps/pages/test/govuk/studio-frame.test.ts,OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/studio-frame.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/GS0 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/GS0 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/GS0 uv run --frozen ruff check .
```
