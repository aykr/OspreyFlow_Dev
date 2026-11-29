# Slice IS2d · IS2 · The proposed link types on the GOV.UK tree: each proposal read, and added to the draft model or declined by form, scripts off (a draft)

**Status: a draft, not ruled.** Away drafting session, 28 November 2026 (D295, D297), branch `drafts/studio`, read at
`fa7861f67`. No row in `slices.tsv`. **Size M, one or two rounds.** `GOVUK_GAP.md` §3.2, the `studio-model-proposals`
row. It is the GOV.UK page only, and **a Default twin is owed for 0.7.5** (listed in INDEX.md for
`DEFAULT_TWINS_0.7.5.md`). **It closes the `studio-model-proposals` row.**

- **Build id:** IS2.
- **Dial setting:** balanced.
- **Rounds limit:** 2.
- **After:** GS1. The GOV.UK Model page must exist, because the proposals page links back to it and the reminder lands
  here.

## What exists today (re-read at `fa7861f67`)

- **The routes** (`OspreyFlow_Core/services/api/app.py`):
  - `GET /v1/datasets/{dataset_id}/model/proposals` (`list_model_proposals`, :12135-12148). It sits behind
    `_DECIDES_TYPES` (`require_right(ACCEPT_TYPES)`, :12122) and the dataset's gate, `StudioDatasetDep`: 404 `not_found`
    alike for an unknown dataset and one the person is not for (:10612-10618). It answers `ModelProposalList`, newest
    first, without their cases. To a reader not cleared for the dataset's highest marking, a proposal comes back without
    its words (`withheld: true`, `services/api/link_types.py:917-926`).
  - `POST .../model/proposals/{proposal_id}/accept` (:12174-12200), with `refuse_changing_a_composites_model` (:10642-10648,
    409 `composite_read_only`). The body is `AcceptLinkTypeRequest` (`link_types.py:877-883`): `basis` (`direct` or
    `probabilistic`, no default) and `reason`. It adds the proposal to the draft model and audits `link_type_accept`.
  - `POST .../decline` (:12203-12221). The body is `LinkTypeDecisionRequest` (`link_types.py:860-861`): `reason`.
  - Refusals:
    - 404 `proposal_not_found`, the same for no such proposal and one of another unit (:3530-3533);
    - 422 `proposal_refused` with `detail` in words (:3536-3537): its own proposer, one already decided, or a deployment
      keeping no model (`link_types.py:643-659`, :733);
    - 403 `right_required` (:2768-2773).
  - `ModelProposalView` (`link_types.py:889-930`): `id`, `name`, `label`, `from_types`, `to_types`, `directed`,
    `proposed_by`, `proposed_at`, `reason`, `status`, `decided_by`, `decided_at`, `decision_reason`, `basis`, `in_model`,
    `withheld`.
- **The React screen.** `apps/workspace/src/linktypes/ModelProposals.tsx`:
  - the status words "In the live model", "In the draft model" and "Accepted, not in the model" (:38-40);
  - the refusal words "That proposal is no longer there to decide.", "Deciding proposed types needs the right to accept
    types." and "Nothing was decided; try again." (:64-68);
  - "Say what stands behind its links: Direct or Probabilistic." (:139) and "Say why: a reason is required." (:143);
  - "A proposed link type above your clearance" (:201);
  - "Add to the draft model" and "Decline" (:269);
  - the legend "What stands behind its links? (required)" (:319), with the two basis options (:336-337).

  It is mounted in the Model tab (`ingest/IngestStudio.tsx:20,219`). Its keyboard spec,
  `apps/workspace/keyboard/model-proposals.spec.ts`, has seven cases (:30, :61, :74, :87, :102, :115, :132).
- **Where it is linked from today.** The frame's Needs-you reminder (`apps/pages/server/studio.ts:260-270`) and
  `modelWords.ts:141` (`proposalsHref`) both go to the workspace.
- **The row.** `studio-model-proposals` (`apps/pages/FUNCTIONS.yaml:34-40`) borrows MS1 to MS19 and has no route. Two
  rows may not share a route (`scripts/tree_parity.py`, `_check_unique_routes`), so this page needs a path of its own.

## What

1. **The page `/studio/model/proposals?case=…`** (id `studio-model-proposals`, `trees: ["govuk"]`, GET and POST) in GS0's
   frame, with Model as the open place.
   - It lists the dataset's proposals as GOV.UK summary cards: the name and label; from and to types; directed or not;
     who proposed it, when and why; and the status tag in React's words.
   - A withheld proposal is one line, "A proposed link type above your clearance", with no other field and no action.
2. **Deciding.** "Add to the draft model" and "Decline" are links to `?case=…&proposal=<id>&decide=accept|decline`. That
   shows a form:
   - for Accept, a radio fieldset (React's legend and two options, none chosen) and a required reason;
   - for Decline, a required reason.

   The POST carries `_csrf`, the case and the proposal. The page sends exactly `{basis, reason}` or `{reason}`. Then a
   `303` back to the list, with a notification banner naming what was decided. A missing basis or reason is said in
   React's words in an error summary, with what was typed kept. Nothing is sent in that case.
3. **Refusals in words.**
   - `proposal_refused`: its own `detail`, as React shows it.
   - `proposal_not_found`: "That proposal is no longer there to decide."
   - `composite_read_only`: its detail.
   - 403 and 404 on the dataset: the frame's one refusal sentence (`refusalWords`, `studioWords.ts:320-333`).
4. **The links in.** On the GOV.UK tree, the reminder and the Model page's `proposalsHref` go here when the tree serves
   this page. The page asks F1's `app.locals` for the path of id `studio-model-proposals` in this tree. On the Default
   tree they still go to the workspace.
5. **The lists.**
   - `/studio/model/proposals` at the end of `routes.yaml`, and the module on its own line in `pageList.ts`.
   - The row's route and its scenario ids become MP's.
   - `test_model_step_scenario.py` stops requiring MS ids on this row.
6. **Rule 5.** Accepting adds a type to the draft, which is made live with the next model version. The page never says
   it is live, and offers no basis by default, so nothing is decided on the person's behalf.

## Round 1's steps

1. Write Scenario MP (below) and `OspreyFlow_Build/tests/glass_trees/test_govuk_model_proposals_scenario.py`, which holds
   MP, the row and the React words in step, on `test_govuk_boards_scenario.py`'s pattern. Write
   `apps/pages/test/govuk/model-proposals.test.ts` and its fake (`modelProposalsConduit.ts`). Run them red on main.
2. Build the page, the words file (`server/views/modelProposalsWords.ts`) and the templates.
3. Write the keyboard and scripts-off specs. Run the checks.

## Acceptance test

- `OspreyFlow_Core/apps/pages/test/govuk/model-proposals.test.ts`: new, red on main.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_model_proposals_scenario.py`: new, red on main.
- `test/govuk/keyboard/model-proposals.spec.ts` and `test/govuk/scripts-off/model-proposals.spec.ts`: new.

The fake refuses as the routes do, in their order: the right, then the dataset's gate, then the composite, then the
proposal, then the proposer.

| # | Case | Expected | The planted fault that shows it red |
| --- | --- | --- | --- |
| MP1 | Two proposals, one in the draft, one waiting (synthetic names, e.g. "WORKS_WITH") | two summary cards in the route's order, each with its tag in React's words | a status drawn from `status` alone, ignoring `in_model` |
| MP2 | A withheld proposal | one line, "A proposed link type above your clearance", with no name, ends, date, proposer or action, and nothing of it in an attribute | the card drawn with empty fields and the action still offered |
| MP3 | Accept, Direct, with a reason | one `POST .../accept` with exactly `{"basis":"direct","reason":…}`; 303; a banner naming the type and "added to the draft model" | `_csrf` or `case` sent in the body |
| MP4 | Accept with no basis, or no reason | React's words in an error summary; the typed reason kept; nothing sent | a default basis ticked |
| MP5 | Decline with a reason | `POST .../decline` with `{"reason":…}`; 303; the banner says it was declined | — |
| MP6 | The proposer decides their own (422 `proposal_refused`) | the route's `detail` in an error summary; nothing written | the 422 shown as "try again" |
| MP7 | A proposal decided meanwhile, or of another unit (404 `proposal_not_found`) | "That proposal is no longer there to decide." for both | the two told apart |
| MP8 | A composite dataset (409 `composite_read_only`) | its detail, with no form offered after it | — |
| MP9 | **Access control, the list read (rule 4):** a person without `accept_types`; a dataset not theirs; one that does not exist | one sentence each and no card, no count and no name; the second and third byte for byte alike but for the nonce | a count from `needs-you` shown on a refused page |
| MP10 | **Access control, the decision writes:** a forged post by a person without the right, or for another dataset's proposal | the Conduit refuses; the page says so in the same words; nothing else shown | the page skipping the post because it guessed the right |
| MP11 | `_csrf` missing on a decision | refused; nothing sent (I17) | — |
| MP12 | One render | one read of the list and the frame's reads; no read per proposal | — |
| MP13 | A body missing a required field of `ModelProposalView` | "could not be read", never a partial card | each required field removed in turn |
| MP14 | The links in, on the GOV.UK tree | the reminder and the Model page's link go to `/studio/model/proposals?case=…`; on the Default tree they still go to the workspace | the Default link changed |
| MP15 | Keyboard (rule 13): the seven React cases | add with a reason; decline; Cancel (a link back) sends nothing and returns focus to the list; the proposer's own refused in words; an accepted type lost from the model added again | a case left out of the walk |
| MP16 | Scripts off | every decision by posting, with JavaScript disabled | — |
| MP17 | Words | "domain model", never "target model"; never "live" for an accepted proposal | — |

## Checks

GS0's list with `test_govuk_model_proposals_scenario.py` added. The full command is in the row.

## Out of scope

- Defining a new link type from the inspector (IS2b1, stream G2).
- Make-live (X6).
- The React screen.
- Any Conduit change.
- The Default twin (0.7.5).

## Where a new scenario section goes

**Scenario MP goes directly after Scenario MS** (`spec/08_ACCEPTANCE_SCENARIOS.md`, MS at :736-765), before Scenario HP.
IS4a's section goes after DM, not MS, so the two do not touch.

## Proposed `slices.tsv` row

| Column | Value |
| --- | --- |
| id | `IS2d` |
| build | `IS2` |
| what | `The proposed link types on the GOV.UK tree at /studio/model/proposals, scripts off and by keyboard: each proposal read (a withheld one as one line), added to the draft model with a basis and a reason or declined with a reason, by form; the reminder lands here; closes the studio-model-proposals row (GOVUK_GAP.md §3.2; D295, D297)` |
| after | `GS1` |
| track | `-` |
| branch | `lane/slice-IS2d` |
| env | `full` |
| acceptance_files | `OspreyFlow_Core/apps/pages/test/govuk/model-proposals.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_model_proposals_scenario.py` |
| acceptance | `cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/model-proposals.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS2d uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_model_proposals_scenario.py` |
| checks | `cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS2d uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_model_proposals_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS2d uv run --frozen ruff check .` |

## Questions (answered (a); none is of the owner's kind)

1. **The path.** (a) **`/studio/model/proposals`**, a page of its own under Model, because two rows may not share a route.
   (b) A query on `/studio/model`: not possible without sharing the route.
2. **Confirming.** (a) **The decision form is itself the confirmation** (a basis and a reason are required), as React's
   panel is. (b) A further "Are you sure" page.

## The proposed row as `slices.tsv` takes it (one tab-separated line; copied by the away build session, slices.tsv not edited)

```
IS2d	IS2	The proposed link types on the GOV.UK tree at /studio/model/proposals, scripts off and by keyboard: each proposal read (a withheld one as one line), added to the draft model with a basis and a reason or declined with a reason, by form; the reminder lands here; closes the studio-model-proposals row (GOVUK_GAP.md §3.2; D295, D297)	GS1	-	lane/slice-IS2d	full	OspreyFlow_Core/apps/pages/test/govuk/model-proposals.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_model_proposals_scenario.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/model-proposals.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS2d uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_model_proposals_scenario.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS2d uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py ../OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_model_step_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_model_proposals_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=/Users/ayankar/dev/osprey-acceptance/IS2d uv run --frozen ruff check .
```
