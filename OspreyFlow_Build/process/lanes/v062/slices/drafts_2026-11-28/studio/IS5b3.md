# Slice IS5b3 · IS5 · A source's governance and default marking edited by form on the GOV.UK tree, under SE2's marking rule (a draft)

**Status: a draft, not ruled.** Away drafting session, 28 November 2026 (D295, D297), branch `drafts/studio`, read at
`fa7861f67`. No row in `slices.tsv`. **Size M, one or two rounds.** It is `GOVUK_GAP.md` §3.2, IS5b3. It is the GOV.UK page
only, and **a Default twin is owed**.

- **Build id:** IS5.
- **Dial setting:** balanced.
- **Rounds limit:** 2.
- **After:** IS5b2, and **GG4d**: `apps/pages/server/conduit.ts:28` allows only `GET | POST | PUT | DELETE`, and GG4d's
  row adds `PATCH` (`GOVUK_GAP.md` §3.1, GG4d). If GG4d has not merged when this part starts, the part adds `PATCH` itself
  in the same one-line shape, and the second to merge takes the other in.

## What exists today (re-read at `fa7861f67`)

- **The governance edit.** `PATCH /v1/datasets/{d}/sources/{s}/governance` (`OspreyFlow_Core/services/api/app.py`
  :12962-13050).
  - It sits behind `EDIT_PIPELINES`, `ADD_INGEST_FILES`, `NoLoadingAComposite` and the dataset's gate.
  - The body is `SourceGovernanceInput` (`packages/schemas/sources.py:655-665`): `handling` (checked by
    `check_source_declarations`), `legal_basis` and `refresh`. It answers `GovernanceEdited` (:683-686): the new
    `source`, and `needs_attention`, the deployed pipelines now needing attention, by label.
  - **SE2's rule** (`spec/06_DECISIONS.md:32015` onward, ADR-140 Amendment 19 §4a): the edit's classification is judged
    before any write. A marking not in the scheme, above the editor's clearance or the deployment's ceiling, or below the
    source's current marking is refused with 422 `governance_marking_refused` and its `problems`. Only a changed marking
    is judged (`services/api/sources.py:166`; the call at `app.py:12994-13001`). Three races give 409 `source_changed`
    (:13020-13027).
- **The default marking.** `PUT .../sources/{s}/default-marking` (:13053-13120).
  - It sits behind `PUBLISH_PIPELINES`, `ADD_INGEST_FILES`, the Source author role and the Source approver role. The roles
    are rights: Source author is `edit_pipelines` and Source approver is `publish_pipelines` (`_STUDIO_ROLE_RIGHT`,
    :2795-2799).
  - The body is `SourceDefaultMarkingInput` (`sources.py:627-634`, `extra="forbid"`): `default_marking`, a
    classification or `null` to clear it. It refuses with 422 `default_marking_refused`.
- **The React screen.**
  - `apps/workspace/src/ingest/sources/SourcePage.tsx`: *Edit governance* (:237-239, gated only on `edit_pipelines`),
    *Save the governance* (:191), and the note that deployed pipelines then need attention (:183-185). The default
    marking's control (:270-276) is gated only on `publish_pipelines`.
  - The shared fields are `sources/GovernanceFields.tsx` (Classification :96, Handling code :107, Originator :118, Owning
    unit :122, and the rest of its 198 lines).
  - Its keyboard cases are `apps/workspace/keyboard/ingest-studio.spec.ts:151` (the governance edit and its attention)
    and :165 (the default marking).
- **An open item.** `process/lanes/v062/BACKLOG.md:252-254`: SE2's Postgres two-edit guard is run by no test. That is
  the Conduit's, not this part's. This part's race case is case 6, against the fake.

## What

1. **`/studio/sources?case=…&source=<id>&edit=governance`** shows the governance as a GOV.UK form, prefilled:
   - a fieldset per declaration, with the classification as radios in the scheme's order, from `GET /v1/handling-scheme`;
   - the handling code, originator and owning unit;
   - the legal basis as a textarea;
   - the refresh fields.

   **The fields are one Nunjucks macro** (`tree-govuk/studio/governance-fields.njk`), which IS5b4's registration uses
   too. Nothing is posted that the form did not show. The POST (`action=governance`, `_csrf`) sends exactly
   `SourceGovernanceInput`. Then a `303` to the source's page, with a banner naming the new version and each pipeline in
   `needs_attention`, or "No deployed pipeline needed attention."
2. **The default marking**: radios of the scheme's classifications, plus "No default marking". The POST
   (`action=default-marking`) sends exactly `{"default_marking": <value or null>}`.
3. **The rights, said before the post.** The words say what the route needs, not only what React checks:
   - governance: `edit_pipelines` and `add_ingest_files`;
   - default marking: `publish_pipelines`, `add_ingest_files` and `edit_pipelines`.

   A missing one is a disabled button with `whyNot`'s sentence. The Conduit still decides.
4. **Refusals in words.**
   - `governance_marking_refused` and `default_marking_refused`: their `problems` in an error summary, with the form kept.
   - `source_changed`: "This source was changed since you opened it. Its governance is shown as it is now; make your
     change again." The form is shown read again, and the person's own values are listed beside it, not re-applied.
   - Every other 4xx: `refusalWords`.

## Round 1's steps

Add SN's rows for both edits, and the tests, red on IS5b2's tip. Build the macro, the two forms and the posts. Run the
checks.

## Acceptance test

- `OspreyFlow_Core/apps/pages/test/govuk/studio-source-governance.test.ts`: new, red.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_studio_sources_scenario.py`: changed.
- The keyboard and scripts-off specs gain the two edits.

The fake refuses as the routes do, in order: the rights, then the dataset's gate, then the source, then SE2's three
checks, then `source_changed`. `SourceDefaultMarkingInput` is `extra="forbid"`, so the fake refuses an extra field too.

| # | Case | Expected | The planted fault that shows it red |
| --- | --- | --- | --- |
| SN23 | Edit governance: the legal basis changed, the marking unchanged | one `PATCH` with exactly the form's `SourceGovernanceInput`; 303; the banner names the pipelines needing attention | `_csrf` or `case` in the body |
| SN24 | The marking lowered below the current one | the route's `problems` in an error summary; the form kept; nothing written | the problems replaced by "try again" |
| SN25 | A marking above the editor's clearance, sent by hand | refused by the Conduit and said; the page never offers it (only the scheme's classifications at or below the reader's `/v1/me` clearance) | every classification offered |
| SN26 | The default marking cleared | `PUT` with `{"default_marking": null}` | the empty string sent |
| SN27 | Without `publish_pipelines` | the default marking's button disabled with the reason; a forged post refused by the Conduit and said | the button gated on React's single right |
| SN28 | 409 `source_changed` | the race sentence; the form read again; nothing re-sent by itself | the person's values posted again |
| SN29 | **Access control, every read and write (rule 4):** the source and scheme reads, and both writes, for a dataset not theirs, an unknown source and a composite | one sentence each, the unknown and forbidden byte for byte alike; a composite's refusal in its words | the composite told as "not available" |
| SN30 | `_csrf` missing | refused; nothing sent | — |
| SN31 | Keyboard (rule 13): React's two cases | edit and save governance; set the default marking | — |
| SN32 | Scripts off | both forms by posting | — |

## Checks

IS5b1's list. The full command is in the row.

## Out of scope

- Registering a source (IS5b4).
- The Conduit's two-edit guard test (the backlog row).
- Any Conduit change, and the React screen's rights mismatch (a React backlog item: INDEX.md).

## Where a new scenario section goes

None. Rows are added to Scenario SN.

## Proposed `slices.tsv` row

| Column | Value |
| --- | --- |
| id | `IS5b3` |
| build | `IS5` |
| what | `A source's governance and default marking edited by form on the GOV.UK tree, scripts off and by keyboard, under SE2's marking rule: its problems said, a race said, the pipelines needing attention named (GOVUK_GAP.md §3.2 IS5b3; D295, D297)` |
| after | `IS5b2,GG4d` |
| track | `-` |
| branch | `lane/slice-IS5b3` |
| env | `full` |
| acceptance_files | `OspreyFlow_Core/apps/pages/test/govuk/studio-source-governance.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_studio_sources_scenario.py` |
| acceptance | `cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/studio-source-governance.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5b3 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_sources_scenario.py` |
| checks | `cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5b3 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_sources_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS5b3 uv run --frozen ruff check .` |

## Questions (answered (a); none is of the owner's kind)

1. **Which markings are offered.** (a) **The scheme's classifications at or below the reader's own clearance**, as GG3e's
   question 4 (a) does; the route still judges. (b) Every classification, refused after. This narrows what is offered,
   never what is allowed, so it widens no permission.
2. **The rights words.** (a) **The route's rights, all of them**, because the page is the better screen. (b) React's single
   right. The React mismatch goes to the backlog.
