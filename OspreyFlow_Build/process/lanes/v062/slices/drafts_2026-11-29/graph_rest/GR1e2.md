# Slice GR1e2 · GR1 · Restoring a step of a case's history by form on the GOV.UK tree, then the live graph (a draft)

**Status: a draft, not ruled.** Written 29 November 2026 by an away drafting session (branch `drafts/graph-rest`, read
from `origin/main` at `cb78fbec1` and a snapshot of `away/GG2g4`). No row in `slices.tsv`. **Size S.** The gap paper's
GR1e2 ("restore a history step by form, then a 303 to the graph page, S, after GG2e1"). GR1e (merged) left restore out:
"restoring a step … GG2e" (`slices/GR1e.md:46`), and no GG2e part took it. **It draws nothing**, but it lands on
GG2e1's live page, so its row names GG2e1 and it **merges after WS4b**. **The last of stream C to merge, so it closes
the `cases-and-views` row** (it writes `/cases` as that row's route in FUNCTIONS.yaml, unless GR1g2 merges after it).

## What it builds

1. **A history page, `/cases/history?case=…`**, listing the case's steps as GR1e's part lists them (`GET …/history`,
   the same strict reader of `HistoryStepSummary`: `services/api/history.py:125-137`), each restorable step with a
   **Restore** button (a plain `POST` with `_csrf`), a step with `restorable: false` (a brief edit, ADR-128) listed with
   none.
2. **Restore** goes to a **confirmation page** first ("Restore the graph to how it was at ‹label›, ‹time›? Everyone
   working on this case will see the graph change."), then one `POST …/history/{step}` with no body, then **303 to
   `/cases/graph?case=…`**, where the stream brings the change (scripts on) or the parity sentence and the saved views
   are shown (scripts off).
3. **Reached from:** a link *History and restore* on GG2e1's live page (server-rendered, so it is there with scripts
   off too) and, for a reader at Editor or above, nowhere else (question 1). **The case page's History part is left as
   it is**, holding no control (CS25, `spec/08_ACCEPTANCE_SCENARIOS.md:980`).
4. **Offered only at Editor and above** (the route's gate), read from the case list's level as GR1a reads it.

## What it does not build

Any change to the case page's History part (GR1e's); the workspace's history panel; any Conduit change.

## What exists today (re-read; lines move)

- **The route** (`services/api/app.py:6593-6625`): `require_right(INVESTIGATE)`, **`InvestigationEditorDep`**, no body
  (the step is in the path); a step in `NOT_RESTORABLE` is **409 `step_not_restorable`** (:6607-6611); the stored
  bodies are "re-projected against `principal` fresh — never the visibility `step` was recorded with" (:6612-6614);
  the delta is published (:6617); audited `restore_history_step` with the case (:6618-6624). It answers a
  `DeltaSnapshot`.
- **The workspace** (`apps/workspace/src/history/HistoryPanel.tsx:42-51`): posts, applies the snapshot, closes. **It
  says nothing when the restore fails** (`if (!response.ok) return;`, :47): a silent failure in the React workspace,
  proposed to the backlog (not this part's to fix: the workspace is not touched).
- **GR1e's part** of the case page (`server/cases.ts`, the history read; Scenario CS's history rows, CS23 to CS26 at
  `spec/08` :977-981).

## Acceptance (red before, green after)

Scenario **CS**'s restore rows, written first, after its last row (and after GR1g2's); `apps/pages/test/govuk/case-history.test.ts`
(vitest, the real page service, a fixture Conduit), keyboard and scripts-off cases.

| # | Case | Expected | The planted fault that shows it red (rule 15) |
| --- | --- | --- | --- |
| 1 | An Editor restores "Seeded" at 10:42 (synthetic) | the confirmation names the step; *Restore* sends one `POST …/history/{step}` with **no body**; `303` to `/cases/graph?case=…` | `_csrf` sent as a body |
| 2 | *Cancel* on the confirmation | nothing sent; back to the history page | sent |
| 3 | A brief-edit step | listed, no Restore; a hand-made post gets the route's 409, said "That step changed the brief, not the graph, so there is nothing to restore." | a Restore offered for `restorable: false` |
| 4 | **Access control (rule 4), the write:** a Viewer | the steps listed (the read is a Viewer's), **no Restore**; a hand post gets the 403, said "You need the Editor level on this case to restore its history." | Restore offered without the level |
| 5 | **Access control, the case:** another unit's case, no level, a missing case | the one 404 page, on the history page and on each post | a 403 passed through |
| 6 | **Access control, the read:** the history read as the person | the steps the route answers, in its order; no count of a step's nodes from any other read (CS26's plant, kept) | a count added |
| 7 | A step id of another case | the route's own refusal, said as "That step is not in this case's history." | — |
| 8 | A history read that fails, or a malformed step | "could not be read" (a 502), never an empty history (CS23, CS24's rules) | an empty table |
| 9 | No internal id in visible text | step ids only in form actions | an id in the table |
| 10 | The live page's link | present on `/cases/graph` with scripts on and off, for every reader who may open the page | absent with scripts off |
| 11 | Keyboard | Restore and the confirmation's buttons by keys alone | — |
| 12 | The fixture | refuses as the route does: 403 without `investigate`, 403 below Editor, 404 the case, 409 for a brief step | a fixture that restores for a Viewer |

## Where its scenario goes

Scenario CS, after its last row. CS25 is unchanged (question 1).

## Files it edits in place, and the append-only lists it adds to

- In place: GG2e1's live page template and words (one link); `apps/pages/FUNCTIONS.yaml`'s `cases-and-views` row
  (`route: /cases`, if this is the row's last part to merge).
- New: `apps/pages/server/caseHistory.ts`, its words, two templates, the tests.
- Append-only: `pageList.ts`, `tree-govuk/routes.yaml` (`/cases/history`), the scenario ids.

## What it waits for

GG2e1 (the page the 303 lands on, and the link's home); GR1g2 (stream C's order); **merges after WS4b**. Nothing from
the owner.

## Questions (each answered (a); none is the owner's kind)

1. **Where Restore is reached from.** (a) **The live graph page**, where its result is seen, as the workspace opens its
   history from the canvas; CS25 ("the History part holds no control") stays true. (b) A link in the case page's
   History part: CS25 would have to change, which is a change to GR1e's merged acceptance, and so the conductor's
   word.
2. **A restore that takes the case past the cap** (the workspace's ViewOverCap names "a restore that kept what its
   restorer could not see", `ViewOverCapDialog.tsx:40-43`). (a) **The 303 lands on the live page, whose over-cap state
   GG2f3 makes workable**; this part adds nothing. (b) A warning on the confirmation: the route gives no figure before
   restoring.

## Checks

The pages list below, with the cases and live graph scenario tests.

## Proposed slices.tsv row

```tsv
GR1e2	GR1	Restoring a step of a case's history by form on the GOV.UK tree: /cases/history?case=… (the steps, Restore for an Editor, none for a brief step), a confirmation, one POST, then 303 to the live graph; linked from the live page; CS25 unchanged; closes cases-and-views; merges after WS4b (the gap paper's GR1e2; draft drafts_2026-11-29/graph_rest)	GG2e1,GR1g2,WS4b	2	lane/slice-GR1e2	full	OspreyFlow_Core/apps/pages/test/govuk/case-history.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_cases_scenario.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/case-history.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GR1e2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_cases_scenario.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm test --workspace packages/glass-shared && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && node scripts/version_isolation_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GR1e2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py ../OspreyFlow_Build/tests/test_doc_citations_check.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_cases_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_live_graph_scenario.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GR1e2 uv run --frozen ruff check .
```
