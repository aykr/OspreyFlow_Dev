# Slice IS5d5 · IS5 · External orchestration on the GOV.UK tree: owned externally and the quota, by form; the job file stops for the owner (a draft)

**Status: a draft, not ruled.** Away drafting session, 28 November 2026 (D295, D297), branch `drafts/studio`, read at
`fa7861f67`. No row in `slices.tsv`. **Size S to M, one round.** It is `GOVUK_GAP.md` §3.2
`studio-runs-external-orchestration`, IS5d5. It is the GOV.UK page only, and **a Default twin is owed. The row has no
scenario**, so this part writes Scenario XO first.

**The job file is the owner's (question 1, INDEX.md "For the owner").** The ruling of 20 November, "the Runs screen's
Airflow download becomes the one neutral job file" (`process/lanes/v062/RULINGS.md:885-886`), is written in ADR-141
Amendment 2 point 3 (`spec/06_DECISIONS.md:41429-41436`):
- "one neutral file for the dataset: a small YAML document with a published schema, naming the deployment's address, the
  dataset and the run route";
- "**No generated Airflow job**";
- "Outside tools are given only the whole-dataset job" (:41421-41423);
- its test, `tests/ingest/test_job_file_schema.py`, is red on a file that names a pipeline.

The run route that names a dataset is X3's, the whole-dataset load, accepted and unbuilt (`GOVUK_GAP.md` §3.2). **So
the neutral file cannot be built at parity, and React's per-pipeline Airflow download is the thing the decision removes.**
This part builds the rest of the row and leaves the download out. Until the owner answers, the row cannot close.

- **Build id:** IS5.
- **Dial setting:** balanced.
- **Rounds limit:** 1.
- **After:** IS5d4 (stream S4's order) and IS5e2 (its "disabled while scheduled" reads the schedule IS5e2 sets).

## What exists today (re-read at `fa7861f67`)

- **Routes** (`OspreyFlow_Core/services/api/app.py`):
  - `GET .../ingest/recipes/{rid}/owned-externally` (:19033-19045, `SCHEDULE_PIPELINES`).
  - `PUT` (:19048-19089) sits behind `_HANDS_A_SCHEDULE` (:19026) and the Source approver role. The body is
    `ExternallyOwnedInput` (`packages/schemas/operations.py:57-64`, `extra="forbid"`): `client_id`, with a pattern. It
    refuses with 409 when the pipeline is not deployed (:19064-19067) or is scheduled (:19068-19072), and with 422 for a
    deployment's own client (:19073-19075).
  - `DELETE` (:19092-19110), 204.
  - `GET .../quota` (:19192-19228, `RUN_PIPELINES`) answers `RunQuotaUse` (`operations.py:45-54`). `runs_today` is given
    only to a holder of `ADMINISTER_SYSTEM` (:19223-19227); to others it is withheld (`QUOTA_WITHHELD`, :19209).
- **The React screen.** `apps/workspace/src/ingest/runs/ExternalOrchestration.tsx`:
  - the meter "Runs today against the dataset's quota" (:144) and "{n} of {limit} runs a day" (:150);
  - otherwise "No quota of runs a day is set for this dataset." (:33), or the set and used sentences (:34-35);
  - "Owned externally: only {client} may trigger it." (:167) and "Take it back" (:168);
  - "The orchestrator's sign-in ID" (:174) and "Mark owned externally" (:177-179), disabled while scheduled;
  - the Airflow file built in the browser (`airflowDag`, :44-62) and downloaded client-side (:116-122).

  Its keyboard cases are `apps/workspace/keyboard/ingest-studio.spec.ts:1135` to :1166, the download at :1159-1161.

## What

1. **Scenario XO, first**, from the React screen, less the download (question 1).
2. **`/studio/runs/external?case=…&pipeline=<id>`**: id `studio-runs-external-orchestration`, `trees: ["govuk"]`, GET and
   POST, linked from IS5d1's row for a deployed pipeline.
   - **The quota**, in React's sentences. "{n} of {limit} runs a day" only when the route sent `runs_today`; otherwise the
     set or not-set sentence, and nothing counted (rule 7: no count the route withheld).
   - **Owned externally**: React's sentence and *Take it back* (a POST, then the `DELETE`). Or a labelled field for the
     sign-in ID and *Mark owned externally* (a POST, then `PUT {"client_id"}`), as a real disabled control with React's
     reason while the pipeline is scheduled or not deployed.
   - Each 409 and 422 is in its words.
3. **No job file.** The page offers no download, and says nothing of one until the owner answers.

## Round 1's steps

Write Scenario XO, `test_govuk_studio_external_scenario.py` and `test/govuk/studio-external.test.ts`, red on main. Build the
page. Then the keyboard and scripts-off specs, and the checks.

## Acceptance test

- `OspreyFlow_Core/apps/pages/test/govuk/studio-external.test.ts`: new, red on main.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_studio_external_scenario.py`: new, red on main.
- `test/govuk/keyboard/studio-external.spec.ts` and `test/govuk/scripts-off/studio-external.spec.ts`: new.

| # | Case | Expected | The planted fault that shows it red |
| --- | --- | --- | --- |
| XO1 | A quota of 4, `runs_today` 1, read by an administrator | "1 of 4 runs a day", in words | a meter with no words |
| XO2 | The same, read by a person without `administer_system` (`runs_today` withheld) | the set sentence, and no count anywhere | a count from the runs grid substituted |
| XO3 | No quota | React's sentence | — |
| XO4 | Mark owned externally with a client id (synthetic `orchestrator-test`) | `PUT` with exactly `{"client_id": …}`; 303; React's sentence | `_csrf` in the body |
| XO5 | A scheduled pipeline | the control disabled with the reason; a forged post's 409 said | — |
| XO6 | A deployment's own client (422) | its words | — |
| XO7 | Take it back | one `DELETE`; 303 | — |
| XO8 | **Access control, every read and write (rule 4):** without `schedule_pipelines` (owned externally not shown, and its write refused and said); without `run_pipelines` (no quota); a recipe of another unit; an unknown one | one sentence; unknown and forbidden alike | the client id of another unit's pipeline shown |
| XO9 | No job file | no download link and no generated file anywhere | an Airflow file built on the server |
| XO10 | `_csrf` missing | refused; nothing sent | — |
| XO11 | Keyboard (rule 13): React's cases less the download | mark, read, take back | — |
| XO12 | Scripts off | each by posting | — |

## Checks

GS0's list with `test_govuk_studio_external_scenario.py` and `test_govuk_studio_runs_scenario.py` added. The full command
is in the row.

## Out of scope

- The job file, and any run route naming a dataset (X3, the owner's).
- `POST /v1/runs` (the orchestrator's, not a person's).
- Any Conduit change.

## Where a new scenario section goes

**Scenario XO goes directly after Scenario DW** (IS5d4's, merged before this part).

## Proposed `slices.tsv` row

| Column | Value |
| --- | --- |
| id | `IS5d5` |
| build | `IS5` |
| what | `External orchestration on the GOV.UK tree at /studio/runs/external, scripts off and by keyboard: the dataset's quota in words (no count the route withholds) and owned externally marked or taken back by form, with Scenario XO written first; no job file until the owner rules on ADR-141 Amendment 2 point 3 against X3 (GOVUK_GAP.md §3.2 IS5d5; D295, D297)` |
| after | `IS5d4,IS5e2` |
| track | `-` |
| branch | `lane/slice-IS5d5` |
| env | `full` |
| acceptance_files | `OspreyFlow_Core/apps/pages/test/govuk/studio-external.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_studio_external_scenario.py` |
| acceptance | `cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/studio-external.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5d5 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_external_scenario.py` |
| checks | `cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5d5 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_external_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_runs_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5d5 uv run --frozen ruff check .` |

## Questions

1. **The job file (the owner's: a decision record's requirement deferred, and scope a user sees).** See INDEX.md, "For
   the owner", item O3. Recommended: (a), this part as written, and the neutral file built with X3.
2. **The scenario.** (a) **XO from the React screen, less the download.** It is not of the owner's kind.
