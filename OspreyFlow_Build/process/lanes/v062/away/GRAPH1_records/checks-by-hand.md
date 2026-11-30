# GRAPH1 review: checks made by hand (29 November 2026)

Each through `REPO=~/away-rv-graph bash ~/osprey-d246/d246_ns.sh` from `OspreyFlow_Core`, at nice 19.

## Red first, for each fix

| Fix | The case | Red (before the fix) | Green (after) |
| --- | --- | --- | --- |
| `3d8489fbd` GG2f2 | `add-by-list.test.ts` GW58 "a refusal page's heading is a whole title" | `expected 'Add many to the graph:' to be 'Add many to the graph'` (shown again with the fix taken out: red, then put back) | 24 of 24 (`add-by-list`, `batch-expansion`) |
| `b2d899def` GG2g4 | `live-graph-suppression.spec.ts` GW92 "while the marks cannot be read, the menu offers no mark" | `toHaveCount(0)`: received 1 | 60 passed (suppression and keyboard specs) |
| `67101468e` GG2g3 | `live-graph-groups.spec.ts` GW83 "a folded group whose stand-in the stream takes away" | `data-hidden-items` expected "1", received "2" | 90 passed (groups, suppression, arrange, select, keyboard) |
| `1d66b96a1` GG2e2 | `live-graph-actions.test.ts` GW23 "the page service's own refusals" | refused was `sortRefused`, expected `CSRF_REFUSED` | 13 of 13; glass-shared 525; workspace strength and matrix 45 |
| `ccd567d56` Conduit | `test_explore_routes.py::test_a_suppression_mark_is_kept_and_audited_under_the_case_the_route_gated` | `assert ['case-not-gated'] == ['case-e']` | 2 suppression cases; 1,666 in the three route files (5 errors: `test_suppression.py` needs Postgres) |
| `848030827` level with main | the 22 glass-trees failures of run 1 it names (`run1-pytest-failures.txt`) | 28 failed in all | 5 failed of 606 in those files, the five Q-GRAPH1-4 guards |

`89f1171c9` (GG2g4, GW95 "a drawn item that arrives in a later frame") was green before any change: the reviewer's finding it was
written for is not a fault.

## Anti-forgery, GG2f2 (the report said "proven by their plants"; no plant was on record)

Planted at the real call site, the first line of `csrfProtection`'s handler (`server/csrf.ts`): every `/cases/graph/…` request passed
on unchecked. `batch-expansion.test.ts` and `add-by-list.test.ts`: **2 failed, 22 passed**: GW53 "a start with no anti-forgery token, or
another's, is refused and nothing is sent" and GW59 "no anti-forgery token: refused, nothing sent". The plant was taken out
(`git checkout`), the tree clean.

## The parity line, applied in the tree and taken out again

`git apply slices/drafts_2026-11-28/GG2e1_PARITY_LINE.diff` (applies cleanly), then: `test_govuk_live_graph_scenario.py`,
`test_functions_yaml.py`, `test_functions_yaml_accepts_live_working_set.py`, `test_tree_parity.py`, `test_pages_foundation.py`: **125
passed**; `live-graph.test.ts` (GW13 among them): **14 passed**. Then `git checkout -- apps/pages/PARITY_EXCEPTIONS.yaml`; nothing of
it committed.

## Load

Run 2's three page-test failures (`case-views.test.ts` CS61, `saved-view.test.ts` GV3, `view-matrix.test.ts` GV19) were 5-second
timeouts under load; the three files alone afterwards: 51 of 51. `MatrixView.budget.test.tsx` (2,500 ms): 4,964 ms in run 1 and 7,105 ms
in run 2, both at a load of 7 to 16 on this server, without a lease (rule 14: not a measurement of the code).
