# GG3d3 · away report: a node's neighbourhood risk as a page

Built 29 November 2026 by an away build session on the server's build account, working alone, in `~/away-inspect2`, branch
`away/GG3d3`, made from `away/GG3d2` (its report at `7e2301afa`). Brief: `drafts/graph-rest`,
`…/drafts_2026-11-29/graph_rest/GG3d3.md`. **The owner's R1 is answered (a)**: who may see it is as the Conduit already decides; the
page only hides the link from a reader the route would refuse. Nothing pushed, rebased or merged; main not touched; no container
started but the test wrapper's. **It merges only after WS4b.**

## What was built

1. **One page, `/cases/risk?case=<id>&node=<id>[&name=…]`** (`server/risk.ts`, `server/views/riskWords.ts`, `tree-govuk/risk.njk`),
   server-rendered and complete with scripts off:
   - one `GET /v1/investigations/{case}/risk/{node}` as the person;
   - the score, and the rule in words from the answer's own `max_hops`, `decay`, `window_days` and `as_of` ("Alerts in this case
     within 2 links of it, each counted at 0.5 of its weight for every link away, raised in the last 90 days, as at 12 March 2026.");
   - "Worked out from what you can see in this case. Others may see a different figure.";
   - a table of contributions, each by name, links away, contribution and its alerts' summaries. **Never `node_id` or `alert_ids`**;
   - "Score again" is a reload of the same address (question 2 (a)).
2. **What it answers**, each its own case:
   - the route's 403 `right_required` naming `trace_ownership`: "You need the right to trace ownership to see a neighbourhood's
     risk." (a 403);
   - every other refusal (no level, another unit, a missing case, a node not visible, a missing node, another 403): the one 404 page;
   - the 409 `neighbourhood_too_large`: "Not scored: ‹the route's sentence›." and no figure;
   - a body the strict reader refuses: could not be read (a 502);
   - a malformed address: the 404 page, and nothing is asked.
3. **The name** (question 3 (a)): the link carries the name its page showed (`&name=`, at most 200 characters), and it is said only as
   "Of the item you chose: ‹name›.", escaped.
4. **The links to it, offered to a holder of `trace_ownership` alone** (`GET /v1/me/rights`, as the person):
   - in the live inspector's item view, a *Neighbourhood risk* part. The server reads the rights on `&node=`; the module, with the
     rights it already reads. A reader whose rights could not be read is told "Whether you may see its neighbourhood risk could not
     be read.";
   - in each item row of a saved view's Matrix, a *Neighbourhood risk* column, drawn for a holder alone. The saved view makes one
     more read a render (`GET /v1/me/rights`); a failed read offers nothing and the page stands.
5. **The page's row**: the risk page is the `inspector` row's page (`id: "inspector"`, path `/cases/risk`). It is added to
   `pageList.ts` and `tree-govuk/routes.yaml`, and the row's route stays empty (the function is not complete until GG2h1 and IS2b1).
6. **The keyboard**: `score-a-neighbourhoods-risk-by-keyboard` is now offered (it left the not-offered list, where GG3d1 gave it to
   GG4h), and proved end to end by IK12: Tab to the link in the inspector, Enter, the page, its table and its back link.

## Red, then green

All commands from `OspreyFlow_Core` through `REPO=~/away-inspect2 bash ~/osprey-d246/d246_ns.sh nice -n 19 …`.

- **Red first** (commit `58f65929f`, the tests alone): `npx vitest run test/govuk/risk.test.ts` cannot load ("no tests": no
  `server/views/riskWords.ts`), and IK12 has no link to reach.
- **Planted faults** (`~/.cache/gg3d1-scripts/plants3.py`, each alone at its real call site, the file restored after; `git status`
  clean). **All eleven red:**

| # | Fault (the brief's table) | Red |
| --- | --- | --- |
| R1 | the rule's figures written as constants | IN34 |
| R2 | an empty table for no contributions | IN35 |
| R3 | a neighbourhood too large drawn as a figure of 0 | IN36 |
| R4 | the inspector's link offered without reading the rights | IN37 (the inspector) |
| R5 | a case's refusal said in words, not the 404 page | IN38 and IN39 |
| R6 | a node the reader may not see said as such | IN38 and IN39 |
| R7 | one answer cached for both readers | IN40 |
| R8 | a contribution's `node_id` in the page | IN41 |
| R9 | a wrong field read anyway | IN42 |
| R10 | the saved view's link offered when the rights could not be read | IN37 (the saved view) |
| R12 | a fixture that answers a reader without `trace_ownership` | IN45 |

  Case 11 of the brief (the keyboard) has no planted fault in its table. IK12 is held by IK4's `assertAllCovered`, as GG3d1's P16
  showed.
- **Green**:
  - `risk.test.ts`: 13 passed;
  - `saved-view.test.ts`, `view-matrix.test.ts` and `risk.test.ts` together: 41 passed;
  - `inspector.test.ts` with `inspector-write.test.ts`: passed;
  - the scenario, FUNCTIONS, route pins, page lists, tree parity and saved view scenario tests: 148 passed;
  - `keyboard/inspector.spec.ts`, `live-inspector.spec.ts`, the saved view's browser and keyboard specs and `scripts-off`: 68 passed,
    1 failed (IK7, the note-removal case named in GG3d2's report as failing under a long run's load and passing alone);
  - the GOV.UK vitest folder: 603 passed, 5 failed before the pins below. After them, GV1, GV4 and GV24 pass; GV3 and GV19 are the
    base's timeouts under the folder's load and pass alone;
  - both `tsc` runs: clean.

## The pins this part moved (each with its reason, in place)

GV1's call list now ends with `GET /v1/me/rights`; GV4's view reads are filtered to `/views/`, and each render's rights read is held
to that render's reader; GV24 counts the view's own read. GG3i moved the same three pins for its First seen read.

## Files touched

- New:
  - `apps/pages/`: `server/risk.ts`, `server/views/riskWords.ts`, `tree-govuk/risk.njk`, `test/govuk/risk.test.ts`.
- In place:
  - `packages/glass-shared/src/inspector/inspectorView.ts`: the risk part and `riskHref`, and the left-out sentence without risk;
  - `apps/pages/`: `server/liveGraph.ts` (the rights on `&node=`), `modules/graph/liveInspector.ts`, `server/savedView.ts`,
    `server/views/matrixWords.ts`, `tree-govuk/saved-view.njk`, `server/types/glassShared.d.ts`, `server/pageList.ts`,
    `tree-govuk/routes.yaml`, `FUNCTIONS.yaml`;
  - `apps/pages/test/govuk/`: `inspectorConduit.ts` (the risk route), `savedViewConduit.ts` (`GET /v1/me/rights`),
    `keyboard/inspector.spec.ts`, `saved-view.test.ts`, `view-matrix.test.ts`;
  - `OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md` and `tests/glass_trees/test_govuk_inspector_scenario.py`.

## Shared lists added to

- Scenario IN: IN34 to IN45 after IN33, and the risk paragraph. Its census adds `NeighbourhoodRisk` and `RiskContribution`.
- The `inspector` row: IN34 to IN45, and the risk page in its `where`.
- `pageList.ts` (`riskPage`) and `routes.yaml` (`/cases/risk`, at the end).
- I7a's table: `score-a-neighbourhoods-risk-by-keyboard` offered, out of the not-offered list.

## Built to (a), for the owner to confirm

- R1 (a), the owner's.
- Questions 1 to 3, (a): a page of its own, "Score again" a reload, and the name carried in the address.
- **The rule's words.** The brief's draft said "each halved for every link (‹decay›)". The page says "each counted at ‹decay› of its
  weight for every link away", so the sentence stays true for a `decay` other than one half.
- **The page is the `inspector` row's**, not a row of its own, so `FUNCTIONS.yaml` keeps its count. The brief did not say which.
- **The saved view's link is a column of its own**, drawn for a holder alone, so the table is unchanged for every other reader.

## Review as a stranger: gaps, and what was not checked

- **The risk link's name on a server-drawn `&node=` panel** is "the item you chose", since the server cannot read the item's name.
- **Each alert's summary is plain text**: RM1c's alert page does not exist yet (the brief: plain text until then).
- **With scripts on, the saved view's Matrix becomes an ARIA grid** (`modules/matrix.ts`). Its new column's link was not checked in
  that grid's own keys.
- **The page makes no rights read of its own**: a hand-typed address is answered by the route's 403, as the brief asks.
- **Not checked:** Firefox and WebKit, the whole suites, and a real Conduit.
- **Nothing of the owner's kind** but R1, answered.

## Catch-up, 29 November 2026

Reviewed on 30 November 2026 by an away review session on the server, in unit INS1 (`INS1_UNIT_REPORT.md`), branch
`catchup/inspect`. **Level with `origin/main` at `d0027a2a4`** (the merge of GRAPH1b), with `catchup/admin2` (`9e6ab43f0`) and
`catchup/graph2` (`407ecbca2`) merged first, then GG3d1, GG3d2, GG3d3, AD4a1, AD4a2, AD4b and AD3b in that order.

**Tests run** (from `OspreyFlow_Core`, through `d246_ns.sh` at nice 19):
- `npx tsc --noEmit`: clean (after the fixes below).
- `npx vitest run --root apps/pages`: 1958 passed, 7 failed. Five are load timeouts that pass alone with `--testTimeout 60000`
  (GV3, GV19, CS61, SP17, BD26: 94 passed). Two are the known traversal probes, red in the namespace on every branch.
- `pytest OspreyFlow_Build/tests/glass_trees -n 6 --dist loadgroup`: 2412 passed, 24 skipped.
- Playwright (GOV.UK config): `live-inspector`, `live-inspector-write`, `keyboard/inspector`, `keyboard/admin-themes`,
  `keyboard/admin-index`, `keyboard/admin-maps`, `keyboard/admin-system`, `keyboard/live-graph`: 92 passed.
- The Themes Conduit, CLI and harness tests (`test_appearance_*`, `test_compose_lockout`, `test_status_says_the_appearance_file_overrides`,
  `test_appearance_settings_{backup,render}`, `test_backup_fresh_deployment`, `test_cloud_platform_data_safety`, `test_reference_render`,
  `test_principal_free_routes`, `test_route_rights`): 483 passed, 3 failed. The three are `test_route_rights.py`'s stack cases,
  which refuse a connection with no stack running (none may be started here).
- `python -m tools.reference_render --check`: 0 differences. `python -m scripts.page_goldens --check`: every route "as the route answers now".
- **Fixed for this part:** nothing; it merged with no conflict.
