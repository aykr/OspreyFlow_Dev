# Slice GS3 · IS5 · Releases on the GOV.UK tree, scripts off and by keyboard: export, download, and the folder checked then imported (a draft)

**Status: a draft, not ruled.** Away drafting session, 28 November 2026 (D295, D297), branch `drafts/studio`, read at
`fa7861f67`. No row in `slices.tsv`. **Size M, one or two rounds.** `GOVUK_GAP.md` §3.2 GS3 and §6. It is the GOV.UK page
only, and the Default page exists, so no twin is owed. **It closes the `studio-releases` row.**

- **Build id:** IS5.
- **Dial setting:** balanced.
- **Rounds limit:** 2.
- **After:** GS0, which supplies the GOV.UK frame these templates extend.

## What exists today (re-read at `fa7861f67`)

- **The page.** `OspreyFlow_Core/apps/pages/server/studio.ts:730-739` (`studioReleases`, GET and POST, `upload: true`, no
  `trees`).
  - **GET** (:419-477) exports through `GET /v1/datasets/{id}/release` (:404) and serves each file as an attachment
    (:452-463).
  - **POST** (:522-655) reads the folder by `readUploadForm` with the token as the first part (:544-560). The person's
    right is checked before a byte of the folder is read (:553-559). The folder is held by `staging.ts` (2 MB, 200 files,
    three at once, half an hour: `staging.ts:32-35`). The check and the import go through
    `POST /v1/datasets/{id}/release/import` (:497-520; the route at `services/api/app.py:12502`).
  - The rights are `edit_target_model` and `publish_pipelines` to export (:369), and `edit_target_model` and
    `edit_pipelines` to import (:370). The words are `RELEASE_WORDS` (`server/views/studioWords.ts:238-264`). The
    template is `tree-default/studio/releases.njk`.
- **The anti-forgery check per tree.** `server/app.ts:412` gives `csrfProtection` the upload paths of the pages served by
  the tree being started. Once `studioReleases` names `govuk`, its multipart body is left to its own reader on that tree
  too.
- **Its scenario.** SR1 to SR16, SK1 to SK4 and SO1 to SO3 (`spec/08_ACCEPTANCE_SCENARIOS.md:1109-1131`), all
  "Default". `test_studio_frame_scenarios.py` holds the `studio-releases` row's scenario ids and requires its route to be
  empty (:212-228, :285-293). The Default keyboard spec is `apps/pages/keyboard/studio-releases.spec.ts`.

## What

1. `studioReleases` names both trees. `tree-govuk/studio/releases.njk` extends GS0's GOV.UK frame:
   - Export is a GET form with labelled `govuk-input`s (name, version) and a button, and its files a table of download
     links.
   - The folder is a `govuk-file-upload` with `webkitdirectory` in a multipart form whose first part is `_csrf`, then
     Check, the replace-my-draft checkbox with its own button, and Import as drafts.
   - Every refusal is a GOV.UK error summary.

   `RELEASE_WORDS` is unchanged. The Default template is not touched.
2. `/studio/releases` goes at the end of `routes.yaml`. **The `studio-releases` row's route becomes `/studio/releases`**,
   and the scenario test then requires that route, not an empty one.
3. SR1 to SO3's Tree column becomes "Default, GOV.UK", with the GOV.UK tests added to each row's test cell.

## Round 1's steps

1. Edit the SR, SK and SO rows. Write `test/govuk/studio-releases.test.ts` and the two Playwright specs. Run them red on
   main (and on GS0's tip).
2. Write the template, then add `trees` and the route. Update the scenario test's route and tree checks, each with its
   planted fault.
3. Run the checks and the cheap checks.

## Acceptance test

- `OspreyFlow_Core/apps/pages/test/govuk/studio-releases.test.ts`: new, red on main.
- `test/govuk/keyboard/studio-releases.spec.ts` and `test/govuk/scripts-off/studio-releases.spec.ts`: new.
- `OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py`: changed, red against the edited table.

The fake Conduit is the Default suite's (`test/default/studio-releases.test.ts`). It refuses as the route does: 403
`right_required`, 404 `not_found` for an unknown dataset and one not the person's alike, and 422 with `refused` for a
plan it refuses.

| # | Case | Expected on the GOV.UK app | The planted fault that shows it red |
| --- | --- | --- | --- |
| 1 | SR1 and SR2: export | the intro, and name and version prefilled; Export gives the file count, what was left out and the command line | `left_out` read and dropped (rule 2) |
| 2 | SR5: a download | an attachment named with `__` for each slash; a name not in the release is 404 with words | the file taken from the form, not asked again |
| 3 | SR4 and SR11: no rights | real `disabled` controls with the reason; the Conduit is never asked; the folder is not read (its first byte untouched, as `studio.ts:553-559`) | the right checked after the folder is read |
| 4 | SR6 and SR13 to SR15: the folder | paths kept without the folder's own name; a climbing name refused; held by session only, under 2 MB and 200 files; the folder in no log, address, cookie or page | the folder's text in a hidden field |
| 5 | SR7 to SR10: check, then import | the plan in words; Import offered only after a clean check; drafts said, never "live"; a refusal at the write shown as a refused check | Import offered before a check |
| 6 | SR9: replace own draft | confirmed by its button with scripts off, using the version the check named, never one the form sent | the version read from the form |
| 7 | SR12: the token | a multipart post without `_csrf` as its first part is refused before any file is read, on the GOV.UK app | the GOV.UK tree's upload paths left out of `csrfProtection` |
| 8 | **Access control, every read and write (SR3, SF11):** the export read, the import (dry run and write), the frame's reads | asked as the person; a dataset not theirs and one that does not exist read alike, byte for byte but for the nonce; the 403's detail never shown | the 404's detail shown |
| 9 | SR16: words | "domain model", never "target model"; nothing said to have gone live | — |
| 10 | Keyboard, SK1 to SK4 (`test/govuk/keyboard/studio-releases.spec.ts`; rule 13) | export, download, check, import, replace and help, each reached and working by keyboard | a step left out of the walk |
| 11 | Scripts off, SO1 to SO3 | the same flows with JavaScript disabled, the folder sent as a form | — |
| 12 | The Default tree | its tests unchanged and green, its page byte for byte | — |
| 13 | The row | `studio-releases` route `/studio/releases`, listed once in `routes.yaml`; HP9 green | the route written and not listed |

## Checks

GS0's list, unchanged.

## Out of scope

- A Default change of any kind.
- The release's contents (the Conduit's).
- `govuk-frontend` as a dependency.
- The dataset map (GS2) and Model (GS1).

## Where a new scenario section goes

None. GS3 edits Scenario S's SR, SK and SO rows in place, after GS0 has merged.

## Proposed `slices.tsv` row

| Column | Value |
| --- | --- |
| id | `GS3` |
| build | `IS5` |
| what | `The Studio's Releases on the GOV.UK tree, scripts off and by keyboard: export and each file's download, the folder checked then imported as drafts, replace-my-draft confirmed; closes the studio-releases row (GOVUK_GAP.md §3.2 GS3; D295, D297)` |
| after | `GS0` |
| track | `-` |
| branch | `lane/slice-GS3` |
| env | `full` |
| acceptance_files | `OspreyFlow_Core/apps/pages/test/govuk/studio-releases.test.ts,OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py` |
| acceptance | `cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/studio-releases.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/GS3 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py` |
| checks | `cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/GS3 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/GS3 uv run --frozen ruff check .` |

## Questions (answered (a); none is of the owner's kind)

1. **Choosing a folder with scripts off.** `webkitdirectory` is not a standard attribute. (a) **Keep it**, as the Default
   page does: SO2 already proves it in Chromium, and a browser that ignores it lets the person choose the files. (b)
   Several plain files.

## The proposed row as `slices.tsv` takes it (one tab-separated line; copied by the away build session, slices.tsv not edited)

```
GS3	IS5	The Studio's Releases on the GOV.UK tree, scripts off and by keyboard: export and each file's download, the folder checked then imported as drafts, replace-my-draft confirmed; closes the studio-releases row (GOVUK_GAP.md §3.2 GS3; D295, D297)	GS0	-	lane/slice-GS3	full	OspreyFlow_Core/apps/pages/test/govuk/studio-releases.test.ts,OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/studio-releases.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/GS3 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/GS3 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/GS3 uv run --frozen ruff check .
```
