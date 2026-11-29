# Slice IS5e2 · IS5 · A deployed pipeline's schedule on the GOV.UK tree: set it in words with its preview, watch for a file, pause and resume, by form (a draft)

**Status: a draft, not ruled.** Away drafting session, 28 November 2026 (D295, D297), branch `drafts/studio`, read at
`fa7861f67`. No row in `slices.tsv`. **Size S to M, one round.** It is `GOVUK_GAP.md` §3.2, IS5e2. It is the GOV.UK page
only, and **a Default twin is owed**.

- **Build id:** IS5.
- **Dial setting:** balanced.
- **Rounds limit:** 1.
- **After:** IS5e1, and GG4d (the `PATCH` in `apps/pages/server/conduit.ts`, as IS5b3).

## What exists today (re-read at `fa7861f67`)

- **Routes** (`OspreyFlow_Core/services/api/app.py`):
  - `PATCH .../ingest/recipes/{rid}/schedule` (`update_studio_recipe_schedule`, :14310-14360) sits behind
    `SCHEDULE_PIPELINES` and the Source approver role. The body is `ScheduleUpdateInput`
    (`packages/schemas/ingest.py:836-843`): `schedule_cron`, `schedule_watch` and `schedule_timezone`.
    - It refuses with 409 when the pipeline is owned externally: "the pipeline is owned externally: its orchestrator runs
      it; nobody sets both" (:14337-14340).
    - It also refuses a schedule it could not keep, in words (`validate_schedule` and `validate_watch`, :14341-14344;
      ADR-110 decision 7).
  - `POST /v1/ingest/schedule-preview` (:14363-14376, `SCHEDULE_PIPELINES`). The body is `SchedulePreviewInput`
    (`ingest.py:847-853`); it answers `SchedulePreview` (:856-860), the words and the next five runs in UTC.
  - `POST .../schedule/pause` (:14397-14409) and `.../schedule/resume` (:14412-14423) have the same gates and no body.
  - The schedule is a `PATCH`, which `apps/pages/server/conduit.ts:28` does not send until GG4d.
- **The React screen.**
  - `apps/workspace/src/ingest/publish/ScheduleEditor.tsx`: the choices "Not scheduled — run by hand", "Every hour",
    "Every day", "Every weekday", "Every week" and "Advanced (cron expression)" (:17-24); the zone, Europe/London by default
    (:14-15); "Runs {words}." and "Next five runs:" (:133-145).
  - `scheduleChoice.ts`: `cronOf` (:24-40) and `choiceOf` (:43-61).
  - `PublishScreen.tsx`: "Update schedule" (:490-494, on `schedule_pipelines` and `publish_pipelines`), "Pause schedule" and
    "Resume schedule" (:495-499), and "Run when a file arrives — filename pattern" (:428-441).

  Its keyboard cases are `apps/workspace/keyboard/publish.spec.ts:58`, :68, :70 and :86, and `ingest-studio.spec.ts:111`.
- **The spec.** `spec/09_INGEST_STUDIO.md:1269-1273`: the editor "offers every hour, every day, every weekday or every week
  at a time … a schedule it could not keep — not five fields, an unknown zone, more often than every 15 minutes — is refused
  in words". :1287-1291: the folder watch.

## What

On IS5e1's page, for a deployed pipeline:
1. **The schedule form.**
   - The choice as radios with React's labels, the time and weekday fields each choice needs, and the zone as a select
     (React's six, Europe/London first).
   - The cron field, shown for Advanced. With scripts off, Continue redraws the form for the chosen radio, as IS5c2 does.
   - The file pattern field.
   - **Preview** is a submit button that calls the preview route and redraws the form with "Runs {words}." and the next
     five runs, in UTC and the zone. Nothing is saved.
   - **Update schedule** sends exactly `ScheduleUpdateInput`, with the cron made by a server-side copy of `cronOf`. The
     copy is held to the shared one by a test on the same inputs, as `test/server/studioShared.test.ts` holds
     `studioWords.ts`'s copies. "Not scheduled" sends nulls.
2. **Pause schedule** and **Resume schedule** as POST buttons.
3. **Refusals** are their words in an error summary, with the fields kept. The externally owned 409 is in its words.

## Round 1's steps

Add PB's schedule rows and the tests, red on IS5e1's tip. Build the form, the preview and the two buttons. Run the checks.

## Acceptance test

- `OspreyFlow_Core/apps/pages/test/govuk/studio-schedule.test.ts`: new, red.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_studio_publish_scenario.py`: changed.
- The keyboard and scripts-off specs gain the schedule.

| # | Case | Expected | The planted fault that shows it red |
| --- | --- | --- | --- |
| PB12 | Every weekday at 06:30, Europe/London | the `PATCH` body's cron is `cronOf`'s for the same choice (`30 6 * * 1-5`); 303; the banner says it in the preview's words | the page's copy of `cronOf` drifting from the shared one |
| PB13 | Preview | one `POST /v1/ingest/schedule-preview`; "Runs …" and five times; nothing saved | a `PATCH` sent by Preview |
| PB14 | "Not scheduled — run by hand" | `schedule_cron: null`, as React's | the field left out, keeping the old schedule |
| PB15 | A schedule more often than every 15 minutes (Advanced, `*/5 * * * *`) | the route's words; fields kept | — |
| PB16 | A file pattern | `schedule_watch` sent; the banner says it | — |
| PB17 | Owned externally (409) | its words; no form after it | — |
| PB18 | Pause, then resume | each one POST with no body; each banner | — |
| PB19 | **Access control, every read and write (rule 4):** without `schedule_pipelines` (the form and buttons disabled, with the reason), for a recipe of another unit and an unknown one; forged posts | refused and said; unknown and forbidden alike | the preview offered to a person without the right |
| PB20 | `_csrf` missing | refused; nothing sent | — |
| PB21 | Keyboard (rule 13): React's five cases | each by keyboard | — |
| PB22 | Scripts off | each by posting, the choice's fields after Continue | — |

## Checks

IS5e1's list. The full command is in the row.

## Out of scope

- Owning a pipeline externally (IS5d5).
- Running (IS5e1).
- Any Conduit change.

## Where a new scenario section goes

None. Rows are added to Scenario PB.

## Proposed `slices.tsv` row

| Column | Value |
| --- | --- |
| id | `IS5e2` |
| build | `IS5` |
| what | `A deployed pipeline's schedule on the GOV.UK tree, scripts off and by keyboard: the choice in words with its preview and next five runs, the file pattern, Update, Pause and Resume by form, refusals in words (GOVUK_GAP.md §3.2 IS5e2; D295, D297)` |
| after | `IS5e1,GG4d` |
| track | `-` |
| branch | `lane/slice-IS5e2` |
| env | `full` |
| acceptance_files | `OspreyFlow_Core/apps/pages/test/govuk/studio-schedule.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_studio_publish_scenario.py` |
| acceptance | `cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/studio-schedule.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5e2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_publish_scenario.py` |
| checks | `cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5e2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_publish_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_load_rules_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5e2 uv run --frozen ruff check .` |

## Questions (answered (a))

1. **Advanced (cron).** Rule 8 bars an expression language in guided mode. (a) **Keep it, as React does.** A cron
   expression is a schedule's notation, which the route validates, not a scripting language over data. (b) Leave it out:
   that would narrow what a person can do, against parity.
