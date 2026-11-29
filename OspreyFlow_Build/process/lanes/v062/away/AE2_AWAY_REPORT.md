# AE2 away report: subgraph and report export from a case's GOV.UK assessment page

**Branch** `away/AE2`, from `away/AE1` (its report at `98d491f31`). Built by the away build session of 29 November 2026 on the server's
build account, alone, on the owner's word. Brief: `drafts/themes-assess:…/drafts_2026-11-29/themes_assess/AE2.md`. One round. No Conduit
change.

## What was built

- **An *Export* section on AE1's page** (`/cases/assessment?case=<id>&view=<id>`, the same module, row and template), for a holder of
  `export` (an offer: the route's `require_right(Right.EXPORT)`, the case's Editor gate, the handling gate and SE4b's override right
  decide). *What to export*: GOV.UK radios "A subgraph (JSON)" and "The assessment as a report (HTML)"; *Export*. The selection is **the
  saved view chosen on the page** (E-1 (a)); with no view, an empty one or one past the cap, the section says so and draws no form.
- **The call**: the chosen view read afresh (`GET …/views/{view}`), then `GET …/resolution/threshold`, and for the report the three lists,
  the yardstick and the reader's cases (for the title), then one `POST /v1/investigations/{id}/export` with exactly `artefact_kind`,
  `items` (every node then every link of the view, each `{id, kind, handling, label}` as React's `selectionItems` builds it: "Type: label"
  for a node, "TYPE edge" for a link; **each `handling` is the very object the view route sent**, never parsed into another shape),
  `judgement_ids` (for the report every judgement the page was sent, for the subgraph none) and `resolution_threshold`; `justification`
  and `originator_reference` only from the override's form.
- **The answer is the file**: the `POST`'s own `200`, `Content-Disposition: attachment; filename="osprey-<kind>-<case>-<stamp>.<json|html>"`
  (React's `artefactFilename`, any other character a hyphen), `Cache-Control: no-store`, never a `303`. Built by **React's own builders,
  moved unchanged to `packages/glass-shared/src/export/`**: `subgraphArtefact.ts` (`buildSubgraphArtefact` now takes plain `{id, data}`
  lists, `serialiseSubgraphArtefact`, `artefactFilename`, `ArtefactKind`) and `reportArtefact.ts` (`buildReportArtefact`, verbatim but its
  import paths). React imports them back: `apps/workspace/src/export/subgraphExport.ts` reads its graph into the lists and calls the
  shared builder; `reportExport.ts` re-exports the shared one; `ExportPanel.tsx` imports `artefactFilename` (imports only). The page's
  file is `server/views/assessmentExport.ts`, the one server file importing the builders (bundled with the package, checked against
  `server/types/glassShared.d.ts`, whose new declarations are held to the package's own types by `EXPORT_STUB_CONFORMS_TO_THE_PACKAGE`).
  Citations in the report are named from the chosen view ("Order: Order 4471"), and by id otherwise, as React's fallback does.
- **A blocked export** (422): `export_blocked` names each item in React's words ("access denied", "evidence not verifiable", "consult
  originator", after "The following item cannot be included in this export:"), in the error summary too, and draws no override;
  `override_required` names the items after "The following item requires an originator's sign-off before this export can proceed:" and,
  for a holder of `export_override` only, *Justification*, *Originator reference* and *Export with override*; for anyone else "Someone
  who may override must export this." The override's fields are checked before anything is sent: each filled in, the justification at
  most 2,000 characters, the reference at most 200.
- **Refusals**: no `export`, no `export_override` for an override, no level, another unit: the 404 page; the Editor gate's 403: "Only an
  editor of this case can export." (a 403 page); any other 422: "The export was not accepted. Nothing was exported."; a failure or no
  answer, or a read before it failing: "Nothing was exported" (502).
- **The fixture** (`assessmentConduit.ts`, extended, rule 15): `export` 403 `right_required`; the Editor gate (404, the Viewer's 403);
  FastAPI's 422 for the body; SE4b's 403 `right_required` naming `export_override` for an override without it, before the gate; an
  export with no items the route's 500; the gate as `submit_export` runs it: a node judged by its handling read afresh (`gateHides`:
  `access_denied`; a superseded one by its successor), a link by its handling as submitted; `consult` items (handling code `H3`)
  `consult_originator`; a judgement the exporter may no longer see `citation_unverifiable`; `export_blocked` naming all, or
  `override_required` for consult items alone without both fields; one ledger entry per accepted export (counted); the mark with the
  exporter's highest classification and every field the route sends (`rests_on_retracted_evidence` among them); **the manifest from the
  reader's working set, never the selection** (E-2). `GET …/resolution/threshold` and `GET /v1/investigations` are modelled.

## The sentence for the release notes (E-2)

> **Known item in 0.7.0: an export's manifest describes the working set, not the selection.** When a subgraph or report is exported
> from a case's assessment page, the selection is the saved view chosen on the page, but the export's manifest (whether the case holds
> material the exporter may not see) is still worked out from the exporter's whole working set. It may therefore say that material is
> withheld when everything in the chosen view was exported; it never says less is withheld than is. The export's handling mark is
> unaffected. The release after 0.7.0 is to work the manifest out from the selection itself.

Nothing was changed in the Conduit.

## Red, then green (from the worktree's `OspreyFlow_Core`, `REPO=$HOME/away-assess`, through `~/osprey-d246/d246_ns.sh`)

- **Scenario first**, committed red (`c80d73055`): `test_govuk_assessment_scenario.py` → 43 failed
  (`FileNotFoundError: …/assessment-export.test.ts`).
- **The export test red on AE1's tip**: with AE1's `server/assessment.ts`, `server/views/assessmentWords.ts` and
  `tree-govuk/assessment.njk` put back (`/tmp/ae2_red.sh`, which restores AE2's afterwards),
  `npm exec --workspace apps/pages -- vitest run test/govuk/assessment-export.test.ts` → **12 failed | 1 passed (13)**; AS31 passes
  either way (the anti-forgery check refuses before any page's handler).
- **Green**: `vitest run test/govuk/assessment-export.test.ts test/govuk/assessment.test.ts` → **36 passed (36)**.
- **The builders' move**: `npm exec --workspace apps/workspace -- vitest run src/export` → **34 passed** (React's export tests,
  unchanged); `npm test --workspace packages/glass-shared` → **477 passed**.
- **Keyboard**: `sh -c 'cd apps/pages && npx playwright test --config test/govuk/playwright.config.ts keyboard/assessment.spec.ts'` →
  **6 passed** (AK4 and AK5 with scripts on, AK6 with scripts off: each kind exported by Tab, arrows, Space and Enter, ending in its
  download by file name, and the override typed and sent). **Red**: with the *Export* button removed from the template
  (`/tmp/ae2_kbred.sh`, which restores it and showed the template's diff empty), AK4, AK5 and AK6 **failed**.
- `npm run typecheck` 0 (after one fix: a test helper's `item` possibly undefined), `npm run lint` 0, `node scripts/no_react_check.mjs`
  PASS, `node scripts/version_isolation_check.mjs` PASS, `npm run build --workspace apps/pages -- --out /tmp/ae2-build` 0 (the compiled
  service checked against the stub and bundled with the package), `ruff check .` all passed.
- Pages neighbours: `vitest run test/govuk/assessment.test.ts test/govuk/assessment-export.test.ts test/govuk/cases.test.ts
  test/govuk/case-views.test.ts test/govuk/help.test.ts test/govuk/boards.test.ts test/govuk/boards-draw.test.ts` → **171 passed** on
  one run; on two others one case of `case-views.test.ts` (CS61, "the reader fails for a missing field…") ran past vitest's 5 s timeout
  (5,025 ms) under the parallel load. Run alone three times it passed in 1.5 to 3.5 s. It is AE1's neighbour, untouched by AE2, and its
  margin is thin on this machine: worth a longer timeout in the line.
- Python lists and words (the same thirteen files as AE1's report) → **912 passed**.

## Files touched

New: `packages/glass-shared/src/export/subgraphArtefact.ts`, `packages/glass-shared/src/export/reportArtefact.ts`,
`apps/pages/server/views/assessmentExport.ts`, `apps/pages/test/govuk/assessment-export.test.ts`.
Edited: `packages/glass-shared/src/index.ts` (two `export *` lines), `apps/workspace/src/export/subgraphExport.ts`, `reportExport.ts`
and `ExportPanel.tsx` (imports, and the builders now the package's), `apps/pages/server/assessment.ts`, `server/views/assessmentWords.ts`,
`tree-govuk/assessment.njk` (the export section; the chooser now its own section, "Choose a saved view", since it serves the export
too), `server/views/boardsWords.ts` (one more export: `readEdge`), `server/types/glassShared.d.ts` (the builders' declarations),
`test/govuk/assessmentConduit.ts`, `test/govuk/assessmentServer.ts`, `test/govuk/keyboard/assessment.spec.ts`,
`test/govuk/assessment.test.ts` (AS19 counts four post forms now), `spec/08_ACCEPTANCE_SCENARIOS.md` (AS20 to AS32, the export's
paragraph, the left-out sentence and E-2), `OspreyFlow_Build/tests/glass_trees/test_govuk_assessment_scenario.py`,
`apps/pages/FUNCTIONS.yaml` (the row's ids and comment).

## Shared lists added to

`FUNCTIONS.yaml`'s `assessment-export` row (AS20 to AS32; route still empty). `packages/glass-shared/src/index.ts` (two exports). No route
or page-list line (the same page).

## Questions built to (a), for the owner to confirm

- Q1 (the selection is the chosen saved view): **settled by E-1 (a)**, built so.
- Q2 (the answer is the file, by React's builders moved to glass-shared): built to (a).
- Q3 (the manifest stays the working set's): **settled by E-2**; the release-notes sentence is above.
- Q4 (the override's fields for a holder of `export_override` only): built to (a).
- Not in the brief, built to the nearest proposal: the export, like React's, reads the lists afresh for the report rather than reusing the
  page's; the reader's cases list failing names the report by the case's id (React's `catch(() => [])`); a view past the cap or an empty
  one draws no export form (the route refuses an empty export with a 500).

## Anything of the owner's kind

- **The report's file names who recorded each judgement and raised each gap**, and when: React's builder writes
  `author_name ?? author` and `raised_by_name ?? raised_by` and `created_at` into the file. The brief asks for React's bytes, and the
  ruling "who made it is left out for 0.7.0" was given for pages, so the file keeps them, as React's does. If the owner wants the file
  without them, that is a change to the shared builder, for both trees.
- **The file is an HTML document with its own inline style and a JSON data block**, served as an attachment under the page service's
  own content security policy and `nosniff`; opened from disk it is the recipient's browser's to render, as React's is.

## What I could not check

- The Conduit's `test_export.py`, `test_export_routes.py`, `test_export_ledger_completeness.py` and `test_export_override_right.py`
  need the live stores; run here, **88 passed, 8 failed, 15 errors**, every failure a refused connection to the closed store ports (`Connect call failed ('127.0.0.1', 59992)`, httpx `ConnectError`). No Conduit file was changed.
- The keyboard specs ran in Chromium only, and a download was checked by its suggested file name, not its bytes (the vitest cases check
  the bytes).

## Catch-up, 29 November 2026

Away review session (unit DOC1, `DOC1_UNIT_REPORT.md`). Level with `origin/main` at `7a256e323`.
Tested on `catchup/docs-a` (`origin/main` + the three drafts branches + `away/GG3f2`, which holds this part), and again on
`catchup/docs` (all nine parts, with `catchup/graph`). Through `~/osprey-d246/d246_ns.sh` at nice 19:

- `OspreyFlow_Build/tests/glass_trees` on `catchup/docs-a`: 1,943 passed, 24 skipped, none failed.
- `npm test --workspace apps/pages` on `catchup/docs-a`: 1,477 of 1,480. The three: the two asset-traversal probes
  (`assetsTraversal.test.ts`, `foundation.test.ts`), which fail on bare `origin/main` in this namespace too, and CS61, a 5-second
  timeout at a load average of 17 that passes alone (23 of 23).
- The GOV.UK Playwright config, the keyboard and scripts-off specs for assessment, cases, case brief and document: 30 of 30.
- `apps/workspace` `vitest run src/export`: 34 of 34. `npm run typecheck`, `npm run lint` and the pages build: clean.

Fixed: nothing in this part. It does not need WS4b: no page of it mounts a Sigma module.
