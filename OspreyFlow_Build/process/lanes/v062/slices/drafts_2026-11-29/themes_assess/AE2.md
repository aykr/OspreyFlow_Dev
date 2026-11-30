# Slice AE2 · R7 · Exporting a subgraph or the assessment's report from a case's GOV.UK assessment page, through the handling gate, with the override for its holder and the artefact as the form's answer (a draft)

**Status: a draft, not ruled.** Written on 29 November 2026 by an away drafting session on the server's build account
(worktree `~/away-dthemes`, branch `drafts/themes-assess`, cut at `cb78fbec1`), under D295 and D297. No row in
`slices.tsv`. **Re-read every citation before cutting.** **Size M.** The gap paper's AE2 (§3.3, the `assessment-export`
row). **GOV.UK page only.**

- **Build id:** R7. **Dial setting:** balanced. **Rounds limit:** 2.
- **After:** AE1 (the page `/cases/assessment` and its saved-view chooser). **SE4b is merged** (`960b9ea31`: "every export
  route asks `export_override` for an override"), so the override this page offers is checked by the route.
- **No Conduit change; no canvas.** The chart (a picture of the drawn graph) is AE3's.

## What

On AE1's page, a section **Export** (the same page module and row: a tree holds one page per row, `server/pages.ts:133-136`):

1. **The form**: *What to export* (GOV.UK radios: "A subgraph (JSON)", "The assessment as a report (HTML)", React's two
   non-chart kinds, `apps/workspace/src/export/ExportPanel.tsx:248-250`, their files `:105-111`), **the selection being the
   saved view chosen on the page** (AE1's What 3, question 1), and *Export*. Drawn only for a reader whose rights hold
   `export`; **an offer, not the control**: the route's `require_right(Right.EXPORT)` and the case's editor gate decide
   (`services/api/app.py:9024-9030`).
2. **The call**: one `POST /v1/investigations/{id}/export` (`ExportRequest`, `services/api/export.py:566-582`) with:
   - `artefact_kind` the choice;
   - `items`: **every node and link of the chosen view exactly as `open_case_view` sent them** (`app.py:4960`): `id`,
     `kind`, `handling` and `label`, as React's `selectionItems` builds them from the working set (`ExportPanel.tsx:81-93`).
     **The page never alters a handling it was sent**: the Conduit re-reads a node's handling but takes a link's as
     submitted (`export.py:20-34`, :134-190, "the disclosed `get_edge` limitation"), so a page that rewrote one would be
     the weak point the module's own docstring names;
   - `judgement_ids`: for the report, every judgement the page was sent (as React sends every listed one, :194-197); else
     none;
   - `resolution_threshold`: from `GET …/resolution/threshold` (`app.py:6008-6010`), as React reads it (:188-192);
   - `justification` and `originator_reference` only on the override's form (point 4).
3. **The answer is the artefact itself**, the `POST`'s own 200 with `Content-Disposition: attachment` and React's file name
   (`osprey-<kind>-<case>-<stamp>.<json|html>`, `artefactFilename`, `ExportPanel.tsx:105-111`), never a `303` (the export
   is a ledgered event, and a `GET` that re-exported on reload would write the ledger twice: GR6a2's question 1). The
   artefact is built on the server **by React's own builders, moved to `packages/glass-shared`** (the Admin drafts'
   convention 5; behaviour unchanged for React, which imports them back, its unit tests run in the checks):
   - the subgraph: `buildSubgraphArtefact` and `serialiseSubgraphArtefact` (`apps/workspace/src/export/subgraphExport.ts:20-43`),
     taking plain node and link lists instead of a graphology graph (React passes its graph's lists), with the `mark` and
     `manifest` the route answered;
   - the report: `buildReportArtefact` (`reportExport.ts:120`), a self-contained HTML document with its own inline style
     (:114-119, :134), fed the judgements, gaps, assumptions and yardstick the page reads afresh, the case's name, and
     citation labels from the chosen view's nodes (an id not in the view falls back as React's does: `citationLabel`,
     :124).
   The file is never kept by the page service, never in the session, never logged.
4. **A blocked export** (422, `app.py:3707-3738`):
   - `export_blocked`: the page lists each blocked item by its label and reason in React's words ("access denied",
     "evidence not verifiable", "consult originator", `ExportPanel.tsx:95-103`), and nothing is exported;
   - `override_required`: the same list, then, **for a holder of `export_override` only** (`/v1/me/rights`), the two fields
     *Justification* and *Originator reference* and *Export with override*; for anyone else "Someone who may override
     must export this." (GR6a2's words, so the two pages agree). The route asks `export_override` itself (SE4b,
     `refuse_override_without_the_right`, `app.py:9048`).
5. **Scripts off and by keyboard**: radios, fields and buttons only.

## What exists today (read at `cb78fbec1`)

- React's panel (`ExportPanel.tsx`): three kinds (:248-250); the selection is the whole working set (`selectionItems`,
  :81-93); the gate's call first (`submitExport`, `packages/glass-shared/src/export/api.ts:109`), then the artefact built
  in the browser only once the gate has cleared it (:130-171). **The route answers only `{mark, manifest,
  ledger_entry_id}`** (`ExportResult`, `export.py:555-563`), never the artefact; it writes the ledger before it answers
  (`export.py:675-690`) and the general audit after (`app.py:9060-9067`).
- **The manifest is the working set's.** The route takes `withheld` from the working set itself, "never from the client"
  (the route's docstring, `app.py:9044-9045`), so the manifest describes what the reader's working set withholds, whatever the
  selection: with a saved view as the selection, it may name withheld items that are not in the view. Recorded here, not
  changed (question 3).
- The access and ledger tests that hold the route: `tests/services/api/test_export.py:401` (citations against the
  exporter's own access), `:688` (refused when an item becomes inaccessible between selection and export),
  `test_export_routes.py`, `test_export_ledger_completeness.py`, `test_export_override_right.py:266` (SE4b).
- No GOV.UK page exports anything but a published pack (GR6a2, drafted on `drafts/reports-alerts`, not cut).

## Questions (the proposal first)

1. **(owner) The selection, with scripts off.** The same question as AE1's 1: (a) **the saved view chosen on the page is
   the selection**; (b) a new Conduit read of the working set, so that the selection is React's. Under (a) a person
   exports what they have saved into a view, and the ledger records exactly that selection.
2. **The artefact's form.** (a) **The `POST`'s answer is the file**, as React downloads it, built by React's own builders
   moved to `glass-shared`, so the two trees export the same bytes for the same selection. (b) The report drawn as a print
   page, as GR6a2 draws a pack: not proposed (a second form of the same artefact, and React's report is a file).
3. **(owner) The manifest and a view selection.** (a) **Recorded, not changed in 0.7.0**: the manifest is the stricter of
   the two (it may name more withheld items than the view held, never fewer), and the export's own `mark` is unchanged.
   (b) A Conduit part computing the manifest from the selection: a change to the export gate, a security part.
4. **Who sees the override's fields.** (a) **A holder of `export_override` only**, as GR6a2 proposes for packs; the route
   decides either way (SE4b).

## Round 1's steps

1. AS's export rows in place after AE1's.
2. The tests red on AE1's tip.
3. The builders' move to `glass-shared` (React importing them back; its export unit tests unchanged and run); the
   section, the call, the answer, the blocked and override forms.
4. The fixture (AE1's, extended), **refusing as the real route does** (rule 15): 403 `right_required` without `export`; the
   editor gate's refusal below Editor; 422 `export_blocked` with `access_denied` and `citation_unverifiable` items; 422
   `override_required` for a `consult_originator` item; 403 for an override sent without `export_override` (SE4b's
   refusal); one ledger entry per accepted call, counted.
5. Run the checks; report the file names and every refusal's words.

## Acceptance test

New cases in `OspreyFlow_Core/apps/pages/test/govuk/assessment.test.ts`, `test/govuk/assessment-export.test.ts` (new),
`keyboard/assessment.spec.ts` (extended), and `test_govuk_assessment_scenario.py` (AS's new rows).

| # | Case | Expected | The planted fault that shows it red |
| --- | --- | --- | --- |
| AS20 | **Access control, the export read, two exporters** of different clearance over the leak test's world, each choosing the same view | each file holds only the items the view route sent that exporter, and that exporter's `mark` and `manifest` | the artefact built once per view and served to both |
| AS21 | **Access control, no right:** a reader without `export`; a viewer below the editor gate | no form drawn; a forged `POST` asks the route, which refuses: the 404 page, and for the level "Only an editor of this case can export." | the page refusing by its own list and never asking |
| AS22 | **Access control, handling as sent:** the view's link with a handling block | the `POST`'s `items` carry that block byte for byte | the page lowering, defaulting or dropping a link's handling |
| AS23 | Export a subgraph | one `POST …/export`; the answer a JSON attachment whose bytes equal React's `serialiseSubgraphArtefact` for the same lists, mark and manifest (the shared builder, one fixture, both trees) | the file built from the page's own shape |
| AS24 | Export the report | one `POST` with every listed judgement's id; an HTML attachment equal to React's builder's output for the same input; citation labels from the view | the judgement ids left out |
| AS25 | The ledger | one ledger entry per accepted export (the fixture counts); none for a blocked one; reload shows the browser's resubmit warning, and the page adds no `GET` that exports | a `303` to a `GET` that calls the route |
| AS26 | `export_blocked` with an `access_denied` item | the item's label and "access denied"; no file; no override fields | the 422's body drawn raw |
| AS27 | `override_required`, a holder of `export_override` | the items, the two fields; *Export with override* sends exactly `{justification, originator_reference}` with the rest | either field left out |
| AS28 | `override_required`, a reader without `export_override` | the items and "Someone who may override must export this."; no fields | the fields drawn for every reader |
| AS29 | Justification empty or over 2,000 characters, or a reference over 200 | the error summary; nothing sent | the call made |
| AS30 | The file kept nowhere | its bytes in no session record, log line or later answer | the file cached for a second download |
| AS31 | No `_csrf` | refused; nothing sent (I17) | — |
| AS32 | Keyboard, scripts off (rule 13): each kind exported, and the override, by keyboard alone | each ends in its download or its words | a control needing a script |

## Checks

AE1's list, with `assessment-export.test.ts`, the workspace's export unit tests (`apps/workspace/src/export/*.test.ts`) and
the glass-shared tests for the moved builders, and the Conduit's existing `test_export.py`, `test_export_routes.py`,
`test_export_ledger_completeness.py` and `test_export_override_right.py`, unchanged.

## Where its scenario goes

**Scenario AS's rows, in place after AE1's** (AS20 to AS32).

## Files it edits in place

AE1's page module, template and words; `apps/workspace/src/export/subgraphExport.ts`, `reportExport.ts` and
`ExportPanel.tsx` (imports only: the builders move, behaviour unchanged); `packages/glass-shared`'s export index.

## Out of scope

The chart (AE3); a pack's export (GR6a2); the export ledger's reading (Admin › Audit, AD3v); any change to the gate or the
manifest (question 3 (b)).

## Proposed slices.tsv row

```tsv
AE2	R7	Exporting a subgraph or the assessment's report from /cases/assessment?case=…: the chosen saved view as the selection, its items' handling sent exactly as read, one gated and ledgered POST, the artefact built by React's own builders moved to glass-shared and answered as the file; blocked items named, the override for a holder of export_override (D295, D297; draft drafts_2026-11-29/themes_assess)	AE1	2	lane/slice-AE2	full	OspreyFlow_Core/apps/pages/test/govuk/assessment-export.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_assessment_scenario.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/assessment-export.test.ts test/govuk/assessment.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/AE2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_assessment_scenario.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm test --workspace packages/glass-shared && npm exec --workspace apps/workspace -- vitest run src/export && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && node scripts/version_isolation_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 VALKEY_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/AE2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_assessment_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/services/api/test_export.py ../OspreyFlow_Build/tests/services/api/test_export_routes.py ../OspreyFlow_Build/tests/services/api/test_export_ledger_completeness.py ../OspreyFlow_Build/tests/services/api/test_export_override_right.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/AE2 uv run --frozen ruff check .
```
