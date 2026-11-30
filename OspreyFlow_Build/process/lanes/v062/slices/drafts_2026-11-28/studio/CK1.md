# Slice CK1 · IS5 · Load rules (the Checks step) on the GOV.UK tree: which rules judge a pipeline's loads and what a hit does, read and saved by form (a draft)

**Status: a draft, not ruled.** Away drafting session, 28 November 2026 (D295, D297), branch `drafts/studio`, read at
`fa7861f67`. No row in `slices.tsv`. **Size S, one round.** It is `GOVUK_GAP.md` §3.2 `studio-checks`, CK1, and the first
part of stream S4. It is the GOV.UK page only, and **a Default twin is owed. It closes the `studio-checks` row.**

Read against the code, `studio-checks`' screen (`apps/workspace/src/ingest/checks/ChecksScreen.tsx`) **is** the
"load rules" the paper also gives to IS5e3. React's Publish has no load-rules screen of its own. So CK1 takes the load
rules, and IS5e3 takes Publish's remaining action (see IS5e3).

- **Build id:** IS5. FUNCTIONS names "R3 (H)", which has no build of its own; IS5 is the Studio's (question 2).
- **Dial setting:** balanced.
- **Rounds limit:** 1.
- **After:** GS0 and F1.

## What exists today (re-read at `fa7861f67`)

- **The routes** (`OspreyFlow_Core/services/api/app.py`):
  - `GET /v1/investigations/{id}/ingest/recipes/{rid}/checks` (:14109-14130) sits behind `EDIT_PIPELINES` and the recipe's
    gate (unknown and another unit's alike, :3104-3127). It answers `LoadChecksView`
    (`packages/schemas/monitoring.py:179-188`): `chosen`, `checks`, `available`, `set_by` and `set_at`. Each available rule
    is a `LoadCheckRule` (:159-177): `name`, `words`, `scope`, `trigger`, `severity`, `status`, `can_hold` and
    `always_applies`.
  - `PUT .../checks` (:14133-14163) adds `NoLoadingInACompositeCase`. The body is `LoadChecksInput` (:151-156,
    `extra="forbid"`): `checks`, a list of `LoadCheck` (`rule_id`, and `on_hit` of `alert` or `hold`, :141-148), replaced
    whole, at most 100. It refuses with 422 `checks_refused` (:14152-14156). Both are audited.
  - The pipelines of the case: the registry the frame reads (`apps/pages/server/studio.ts:277`, `frame.registry`).
- **The React screen.** `ChecksScreen.tsx`:
  - "Load rules" (:95);
  - "… Rules are written by analysts in Monitoring; here you attach them", with "Nothing has been chosen yet, so every rule
    of the case judges these loads." (:98-101);
  - "No rule of this case or the deployment judges loads yet." (:113);
  - the columns Apply, Rule, Runs and A hit here (:118-121);
  - "loads with an alert" and "holds the rows for review" for a rule that `can_hold`, else "loads with an alert (it runs
    after commit)" (:151-162). A whole-deployment rule that always applies cannot be left off;
  - *Save the load rules*, as a `RightButton` on `edit_pipelines` (:172-174);
  - "Saved: {n} rule(s) attached to this pipeline. Run Test to see the alerts its sample would raise." (:84).

  It is mounted in the drawer's Checks pane (`ingest/dag/NodeDrawer.tsx:162-164`). Its keyboard cases are
  `apps/workspace/keyboard/checks-on-load.spec.ts:104-105` and :125.
- **The spec.** `spec/09_INGEST_STUDIO.md:1024-1026`: "Checks on load … Each pipeline has a 'Checks on load' step."
- **No scenario.** FUNCTIONS' row has none. Scenario C's C1 and C3 (`spec/08_ACCEPTANCE_SCENARIOS.md:679`, :681) are
  PROPOSED rows of an AML journey, not this screen (question 1).

## What

1. **Scenario CH, first**, from the React screen.
2. **`/studio/load-rules?case=…[&pipeline=<id>]`**: id `studio-checks`, `trees: ["govuk"]`, GET and POST, in GS0's frame
   with Pipelines open.
   - With no pipeline: the dataset's pipelines from `frame.registry` as a list of links, the same filter as the dataset
     map (DM7). With IS4a's page it is linked from each pipeline.
   - With one: React's intro and the not-chosen sentence, then a GOV.UK table with React's four columns. Each rule is a
     labelled checkbox (Apply), with its name and words, when it runs, and the hit as radios when `can_hold`, else React's
     fixed words. A rule that always applies is a checked, disabled box with React's reason.
   - *Save the load rules* posts exactly `{"checks": [...]}` for the ticked rules. Then a `303` with React's saved
     sentence in a banner.
3. **Refusals.** `checks_refused` is its words, with the ticks kept. A composite's refusal is in its words. A 403 or 404 on
   the recipe gives the frame's one sentence.

## Round 1's steps

Write Scenario CH, `test_govuk_studio_load_rules_scenario.py` and `test/govuk/studio-load-rules.test.ts`, red on main.
Build the page, then the keyboard and scripts-off specs. Run the checks.

## Acceptance test

- `OspreyFlow_Core/apps/pages/test/govuk/studio-load-rules.test.ts`: new, red on main.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_studio_load_rules_scenario.py`: new, red on main.
- `test/govuk/keyboard/studio-load-rules.spec.ts` and `test/govuk/scripts-off/studio-load-rules.spec.ts`: new.

| # | Case | Expected | The planted fault that shows it red |
| --- | --- | --- | --- |
| CH1 | A pipeline with three rules offered (synthetic: one of this case that can hold, one after commit, one deployment-wide that always applies), nothing chosen | the intro, the not-chosen sentence, and a table with four column headers and a row each | the not-chosen sentence dropped |
| CH2 | Tick the first with "holds the rows for review" and save | `PUT` with exactly `{"checks":[{"rule_id":…,"on_hit":"hold"}, <the always-applying one>]}`; 303; the saved sentence | `on_hit` sent for a rule that cannot hold |
| CH3 | The rule that always applies | checked and disabled, with React's reason; always in the body | left out of the body |
| CH4 | No rule offered | React's empty sentence; no table and no Save | — |
| CH5 | `checks_refused` | its words; the ticks kept; nothing written | — |
| CH6 | **Access control, every read and the write (rule 4):** without `edit_pipelines`; a case not theirs; a recipe of another unit; an unknown recipe; a forged save | one sentence each, the recipe's two byte for byte alike; a forged save refused by the Conduit and said | the rule list shown before the gate's answer |
| CH7 | No pipeline chosen | the dataset's pipelines as links, and none of another dataset | the registry shown unfiltered |
| CH8 | `_csrf` missing | refused; nothing sent | — |
| CH9 | Keyboard (rule 13): React's cases | Tab to a box, Space, a radio, Enter on Save | — |
| CH10 | Scripts off | the same by posting | — |

## Checks

GS0's list with `test_govuk_studio_load_rules_scenario.py` added. The full command is in the row.

## Out of scope

- Writing a rule (Monitoring's).
- The alerts a sample would raise (Verify, IS5g1).
- Publish (IS5e1 to IS5e3).
- Any Conduit change.

## Where a new scenario section goes

**Scenario CH goes directly after Scenario C** (`spec/08_ACCEPTANCE_SCENARIOS.md:668`), before Scenario DM. IS4a's section
goes after DM, so the two do not touch.

## Proposed `slices.tsv` row

| Column | Value |
| --- | --- |
| id | `CK1` |
| build | `IS5` |
| what | `Load rules (the Checks step) on the GOV.UK tree at /studio/load-rules, scripts off and by keyboard: which rules judge a pipeline's loads and whether a hit alerts or holds, read and saved by form, with Scenario CH written first; closes the studio-checks row (GOVUK_GAP.md §3.2 CK1; D295, D297)` |
| after | `GS0,F1` |
| track | `-` |
| branch | `lane/slice-CK1` |
| env | `full` |
| acceptance_files | `OspreyFlow_Core/apps/pages/test/govuk/studio-load-rules.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_studio_load_rules_scenario.py` |
| acceptance | `cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/studio-load-rules.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/CK1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_load_rules_scenario.py` |
| checks | `cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/CK1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_load_rules_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/CK1 uv run --frozen ruff check .` |

## Questions (answered (a); none is of the owner's kind)

1. **The scenario.** The paper lists C1 and C3 as "the owner's to rule before the page". (a) **CH is written from the React
   screen, as every Studio page's has been (decision 12).** C1 and C3 stay PROPOSED and Scenario C's. They describe an
   AML journey's alerts, not this screen's behaviour, so ruling them would not give this page its scenario. (b) Wait for
   the owner on C1 and C3.
2. **The build id.** (a) **IS5**, the Studio's, because "R3 (H)" names no build. (b) A new build id: the owner's plan.
