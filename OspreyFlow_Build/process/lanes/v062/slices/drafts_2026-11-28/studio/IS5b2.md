# Slice IS5b2 · IS5 · One source's page on the GOV.UK tree: its governance read, profile, lineage, Re-profile, and the connector refresh by form (a draft)

**Status: a draft, not ruled.** Away drafting session, 28 November 2026 (D295, D297), branch `drafts/studio`, read at
`fa7861f67`. No row in `slices.tsv`. **Size M, one or two rounds.** It is `GOVUK_GAP.md` §3.2, IS5b2. It is the GOV.UK page
only, and **a Default twin is owed**.

- **Build id:** IS5.
- **Dial setting:** balanced.
- **Rounds limit:** 2.
- **After:** IS5b1.

## What exists today (re-read at `fa7861f67`)

- **The routes** (`OspreyFlow_Core/services/api/app.py`). Every one sits behind `require_right(ADD_INGEST_FILES)` and
  `StudioDatasetDep`, the 404 `not_found` alike for unknown and not-yours (:10612-10618).
  - `GET /v1/datasets/{d}/sources/{s}` (`get_dataset_source`, :12882-12889) answers a `SourceTable`. An unknown source and
    another dataset's source are one `SourceNotFoundError` (`services/api/sources.py:593-601`), answered 404 `not_found`.
  - `GET .../sources/{s}/profile` (:12912-12935) answers a `SourceProfile` (`packages/schemas/profile.py:99`). It is
    computed for the reader and never stored, with values above the reader's clearance masked (`values_masked`).
  - `GET .../sources/{s}/lineage` (:12938-12956) answers `list[SourceLineage]` (`packages/schemas/sources.py:674`).
  - `POST .../sources/{s}/read`, *Refresh now* (:12824-12879), also needs `NoLoadingAComposite`. It answers
    `ConnectorRead` (`sources.py:554`), and refuses a file source with 422 `read_refused` (:12851-12855).
  - `POST .../refresh/pause` (:13143-13162), with an optional `PauseRefreshInput` (`reason`, at most 500 characters,
    `sources.py:668-671`), and `POST .../refresh/resume` (:13165-13179). Both sit behind `SCHEDULE_PIPELINES`.
- **The React screen.** `apps/workspace/src/ingest/sources/SourcePage.tsx`:
  - "← Sources" (:167), *Re-profile* (:171) and *Open in a pipeline* (:172), which opens the Pipelines place
    (`SourcesTab.tsx:71`);
  - the sections Governance (:177), Default marking (:246), Profile (:280) and Lineage (:313);
  - the profile's line "{n} rows sampled …; values above your clearance are masked" (:287);
  - "No pipeline reads this source yet." (:318);
  - *Pause the refresh* and *Resume the refresh* (:216-228, on `schedule_pipelines`) and *Refresh now* (:233-235, on
    `add_ingest_files`, shown only for a source with `read`, :232).

  Its keyboard cases are `apps/workspace/keyboard/ingest-studio.spec.ts:217` (re-profile and open in a pipeline), :201
  (pause and resume) and :181 (a watermark refresh), and `sources-connectors.spec.ts:393` (*Refresh now*).

## What

1. **`/studio/sources?case=…&source=<id>`**, on IS5b1's module, shows the source in the frame:
   - its governance and default marking as summary lists, read-only here (their edits are IS5b3's);
   - the profile as a table with React's columns and the masked line in words;
   - the lineage as a table, or React's empty sentence;
   - "Back to sources" as a link;
   - *Re-profile* as a GET form button, which renders the page again (the profile is never stored);
   - *Open in a pipeline* as a link to the Pipelines place, through F1. On this tree that is the workspace until IS4a
     names the place.

   IS5b1's names become links to this page.
2. **Refresh, by form** (POST to `/studio/sources`, `_csrf`, then a `303` back with a notification banner):
   - *Refresh now* (`action=read`), only for a source with `read`;
   - *Pause the refresh*, with an optional reason field limited to 500 characters as the schema is (`action=pause`);
   - *Resume the refresh* (`action=resume`).

   A missing right is a disabled button with the frame's reason. A refusal is said in words: `read_refused`'s detail, and
   for every other 4xx the frame's `refusalWords`.
3. **Scenario SN gains the source page's rows.**

## Round 1's steps

Add the SN rows and the tests, red on IS5b1's tip. Build the page and the three forms. Run the checks.

## Acceptance test

- `OspreyFlow_Core/apps/pages/test/govuk/studio-source.test.ts`: new, red.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_studio_sources_scenario.py`: changed, red against the new SN rows.
- The keyboard and scripts-off specs gain the page's walk.

The fake refuses as the routes do: the right, then the dataset's gate, then an unknown or other-dataset source as one
404, then `read_refused` for a file source.

| # | Case | Expected | The planted fault that shows it red |
| --- | --- | --- | --- |
| SN11 | A file source with a profile and two pipelines reading it | governance, default marking, a profile table and a lineage table | the lineage left out |
| SN12 | A profile with `values_masked` | the masked sentence said; no unmasked value anywhere in the page or its attributes | the masked line dropped |
| SN13 | **Access control, every read (rule 4):** the source, its profile, its lineage, as a person without the right; for a dataset not theirs; a source of another dataset; one that does not exist | one sentence, no field of the source, the last three byte for byte alike but for the nonce | the 404 for another dataset's source worded differently |
| SN14 | Re-profile | the page is read again with the same three reads; nothing is written | a POST |
| SN15 | *Refresh now* on a SQL source (synthetic) | one `POST .../read`; 303; the banner says the source was read again | offered on a file source |
| SN16 | *Refresh now* refused, `read_refused` | its detail in an error summary; nothing else changed | — |
| SN17 | Pause with a reason, then resume | `POST .../refresh/pause` with `{"reason":…}` (or no body when left empty), then `.../resume`; each 303 with a banner | `_csrf` sent in the body |
| SN18 | Without `schedule_pipelines` | Pause and Resume as disabled buttons with the reason; a forged post refused by the Conduit and said | the post skipped by the page on its guess |
| SN19 | `_csrf` missing | refused; nothing sent | — |
| SN20 | A failure of any read | an alert, never an empty profile or "no pipeline reads this source" | — |
| SN21 | Keyboard (rule 13): React's three cases | re-profile, open in a pipeline, pause, resume and refresh, each reached and working | — |
| SN22 | Scripts off | every action by GET or POST with JavaScript disabled | — |

## Checks

IS5b1's list. The full command is in the row.

## Out of scope

- Editing governance and the default marking (IS5b3); registering (IS5b4).
- The Pipelines page (S2).
- Any Conduit change.

## Where a new scenario section goes

None. IS5b2 adds rows to Scenario SN (IS5b1's), after it.

## Proposed `slices.tsv` row

| Column | Value |
| --- | --- |
| id | `IS5b2` |
| build | `IS5` |
| what | `One source's page on the GOV.UK tree at /studio/sources?source=…, scripts off and by keyboard: its governance read, profile (masked for the reader), lineage, Re-profile and Open in a pipeline, and Refresh now, pause and resume by form (GOVUK_GAP.md §3.2 IS5b2; D295, D297)` |
| after | `IS5b1` |
| track | `-` |
| branch | `lane/slice-IS5b2` |
| env | `full` |
| acceptance_files | `OspreyFlow_Core/apps/pages/test/govuk/studio-source.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_studio_sources_scenario.py` |
| acceptance | `cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/studio-source.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5b2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_sources_scenario.py` |
| checks | `cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5b2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_sources_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5b2 uv run --frozen ruff check .` |

## Questions (answered (a))

1. **Confirming a pause.** (a) **No confirmation**: pausing is undone by Resume, and React asks none. (b) A
   confirmation page.
