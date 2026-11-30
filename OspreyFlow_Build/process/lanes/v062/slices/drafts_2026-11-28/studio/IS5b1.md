# Slice IS5b1 · IS5 · The Studio's Sources on the GOV.UK tree: the dataset's registered sources as a table, scripts off (a draft)

**Status: a draft, not ruled.** Away drafting session, 28 November 2026 (D295, D297), branch `drafts/studio`, read at
`fa7861f67`. No row in `slices.tsv`. **Size S, one round.** It is `GOVUK_GAP.md` §3.2 `studio-sources`, IS5b1, and the
first part of stream S3. It is the GOV.UK page only, and **a Default twin is owed** (INDEX.md).

- **Build id:** IS5.
- **Dial setting:** balanced.
- **Rounds limit:** 1.
- **After:** GS0 (the GOV.UK frame) and F1 (the page names its place, so the Sources tab opens it on this tree).

## What exists today (re-read at `fa7861f67`)

- **The route.** `GET /v1/datasets/{dataset_id}/sources` (`list_dataset_sources`, `OspreyFlow_Core/services/api/app.py`
  :12603-12617).
  - It sits behind `require_right(ADD_INGEST_FILES)`, `SourceAuthorDep` (the Studio role, 403 `studio_role_refusal`
    otherwise, :2843-2848) and `StudioDatasetDep`. That last gate answers 404 `not_found` alike for an unknown dataset and
    one the person is not for (:10612-10618).
  - It answers `list[SourceTable]` (`packages/schemas/sources.py:600`), read with `WHERE dataset_id = $1`
    (`services/api/sources.py:585-590`).
  - The frame already reads it for the strip (`apps/pages/server/studio.ts:278`).
- **The React screen.** `apps/workspace/src/ingest/studio/SourcesTab.tsx`:
  - the heading "Source tables" (:90);
  - "No source is registered for this dataset yet." (:103);
  - "This case loads into no dataset, so it has no sources." (:53);
  - the columns Source, File, Marking, Legal basis and Version (:108-112);
  - each row opened by "Open source {name}" (:119);
  - *Register a source* as a `RightButton` on `add_ingest_files` (:91-93).

  Its keyboard case is `apps/workspace/keyboard/ingest-studio.spec.ts:47` ("each of the four places opens by keyboard").
- **The spec.** `spec/09_INGEST_STUDIO.md:114-123` ("2 Sources"). FUNCTIONS row `studio-sources`
  (`apps/pages/FUNCTIONS.yaml:64-71`) names B1, B2, B3 and B13. Those are Scenario B's ingest rows
  (`spec/08_ACCEPTANCE_SCENARIOS.md:552-554`, :564), and none speaks of this screen, so a scenario is written first
  (decision 12).

## What

1. **Scenario SN, first**, from the React screen. Its first rows are this list. Later parts add rows: IS5b2 the source's
   page, IS5b3 governance, IS5b4 registration.
2. **The page `/studio/sources?case=…`**: id `studio-sources`, `trees: ["govuk"]`, GET,
   `place: { area: "studio", id: "sources" }`. It is a new module, `server/studioSources.ts`, with
   `server/views/studioSourcesWords.ts` and `tree-govuk/studio/sources.njk` in GS0's frame.
   - A GOV.UK table, caption "Source tables", with React's five columns. Each source's name is its row header, and it
     links to `?case=…&source=<id>` once IS5b2 lands. Here it is plain text.
   - The marking is in the scheme's words, and the version is its number.
   - React's empty and no-dataset words.
   - *Register a source* as a link drawn as a button, or a real disabled button with the frame's reason (`whyNot`). Its
     form is IS5b4's, so the link is not drawn until then.
3. **The lists.** `/studio/sources` at the end of `routes.yaml`, and the module on its own line in `pageList.ts`. The
   row's route stays empty until IS5b4.

## Round 1's steps

Write Scenario SN's list rows, `test_govuk_studio_sources_scenario.py` and `test/govuk/studio-sources.test.ts`, red on main.
Then build the page and its keyboard and scripts-off specs. Then run the checks.

## Acceptance test

- `OspreyFlow_Core/apps/pages/test/govuk/studio-sources.test.ts`: new, red on main.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_studio_sources_scenario.py`: new, red on main. It holds SN, the row and
  React's words in step, on `test_govuk_boards_scenario.py`'s pattern.
- `test/govuk/keyboard/studio-sources.spec.ts` and `test/govuk/scripts-off/studio-sources.spec.ts`: new.

The fake (`test/govuk/studioSourcesConduit.ts`) refuses as the route does, in its order: the right, then the Studio role,
then the dataset's gate.

| # | Case | Expected | The planted fault that shows it red |
| --- | --- | --- | --- |
| SN1 | Two registered sources (synthetic: `calls_2026.csv`, `subscribers.csv`) | a table with caption "Source tables", five column headers, one row each, name as row header | a column dropped |
| SN2 | None registered | "No source is registered for this dataset yet." and no table | an empty table |
| SN3 | A case that loads into no dataset | React's words, and no read of sources | the read made with a null dataset |
| SN4 | **Access control (rule 4):** a person without `add_ingest_files`; without the Source author role; a dataset not theirs; one that does not exist | one refusal sentence (`refusalWords`), no row and no count; the last two byte for byte alike but for the nonce | the 403's `right` or the role named in the page |
| SN5 | The read fails (5xx, unreachable) | an alert, never "No source is registered" | the failure drawn as empty |
| SN6 | A body that is not a list of `SourceTable` | "could not be read"; nothing drawn | each required field removed in turn |
| SN7 | One render | one read of sources beyond the frame's own (the strip's read may be shared, not doubled) | a read per row |
| SN8 | The place | on the GOV.UK tree, the Sources tab is `/studio/sources?case=…` with `aria-current`; on the Default tree it is still the workspace | the Default tab changed |
| SN9 | Keyboard (rule 13) | Tab reaches the table's links and *Register a source* in order | — |
| SN10 | Scripts off | the same page with JavaScript disabled | — |

## Checks

GS0's list with `test_govuk_studio_sources_scenario.py` added. The full command is in the row.

## Out of scope

- A source's page (IS5b2), governance (IS5b3), registering and adding files (IS5b4), screening lists (IS5c1).
- The Default twin.
- Any Conduit change.

## Where a new scenario section goes

**Scenario SN goes directly after Scenario B** (`spec/08_ACCEPTANCE_SCENARIOS.md`: B at :536, before "Cross-cutting
assertions" at :642). No other part in flight is known to use that place. The conductor confirms it at the cut.

## Proposed `slices.tsv` row

| Column | Value |
| --- | --- |
| id | `IS5b1` |
| build | `IS5` |
| what | `The Studio's Sources on the GOV.UK tree at /studio/sources, scripts off and by keyboard: the dataset's registered sources as a table, with Scenario SN written first (GOVUK_GAP.md §3.2 IS5b1; D295, D297)` |
| after | `GS0,F1` |
| track | `-` |
| branch | `lane/slice-IS5b1` |
| env | `full` |
| acceptance_files | `OspreyFlow_Core/apps/pages/test/govuk/studio-sources.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_studio_sources_scenario.py` |
| acceptance | `cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/studio-sources.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5b1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_sources_scenario.py` |
| checks | `cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5b1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_sources_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5b1 uv run --frozen ruff check .` |

## Questions (answered (a); none is of the owner's kind)

1. **One module for the list and a source's page.** (a) **Yes, `/studio/sources` with `?source=`**, as `/cases` and
   `/cases/boards` do, because a tree may not give one id to two pages (`server/pages.ts:133-136`). (b) A second
   FUNCTIONS row for one source: not needed.
2. **The scenario.** (a) **SN is written from the React screen by this part**, as IS5a's scenarios were (decision 12),
   because `studio-sources`' B rows speak of ingest, not of this screen. (b) Wait for the owner.
