# SE9l (SE-PF) · away report: the pathfinder's audit row names the case it was asked under

Built 29 November 2026 by an away build session on the server's build account, working alone, in `~/away-graph3`, branch
`away/SE9l` from `origin/main` at `cb78fbec1`. Brief: `drafts/graph-rest`, `…/drafts_2026-11-29/graph_rest/SE-PF.md`. The owner's
S1 (a): a security part of its own, before GG4g2. Nothing pushed, merged or rebased; main not touched; no container started.
It may merge before WS4b.

## What was built

- **`services/api/app.py`, `paths_route`:** its `audit.record` now carries `investigation_id=investigation.id`. **The sibling
  copied is `connections_route`.** The row now has the sibling's fields: `principal`, `action` (`paths`, unchanged: S2 (a)),
  `investigation_id`, `resolved_query` and `result_cardinality`. It has nothing more.
- **The comment block above the route** no longer says "Not investigation-scoped". It now says the route is under the case
  (ADR-099), with the case's datasets bounding the walk and the store filtering each hop (rule 3). It still says the walk is not
  bounded by the working set (ADR-033's "FIRST"), and that the row names the case as `connections_route`'s does.
- **`OspreyFlow_Build/tests/services/api/test_paths_audit_names_the_case.py`** (new, pure, no store). It runs the real app,
  `require_right`, the case gate and both routes. Every expected row is read from the sibling, run over the same stand-ins.
  The stand-ins refuse as the real ones do (rule 15):
  - The audit writer binds each call against the real `AuditWriter.record`'s own signature (`inspect.signature`). A keyword the
    real writer has no column for is a `TypeError` here too. When down, it raises the real `AuditWriteError`.
  - The case store reads another unit, no level and no such case all as missing.
  - The graph answers each reader only the routes they may see.

| # | Case | Result |
| --- | --- | --- |
| ref | the sibling's own row | `connections`, `investigation_id`, query, cardinality |
| 1 | a granted search under `inv-1` | one row, `paths`, `investigation_id == "inv-1"` |
| 2 | the row's field set | the sibling's, no more |
| 3 | the gate refuses (no level, another unit, no such case) | the sibling's one `access_denied` row and the same 404 body; the graph never asked |
| 4 | no `INVESTIGATE` | 403 `right_required`; no `paths` row; neither the case store nor the graph asked |
| 5 | **access control, the read (rule 4)** | a reader cleared below the depot is answered only the route through the order, the depot is in neither the answer nor the row, and the row counts 1 (not 3); the route passes on the reader it was given |
| 6 | the audit stream down | 503 `audit_unavailable`, with nothing of the answer |
| fake | the stand-in writer refuses an unknown keyword | `TypeError` |

## Red, then green

All commands run from `OspreyFlow_Core` through `REPO=~/away-graph3 bash ~/osprey-d246/d246_ns.sh .venv/bin/python -m pytest -c
../OspreyFlow_Build/pytest.ini -q …`, at nice 19.

- **Red, committed first (`4563c5d50`):** `2 failed, 8 passed`. Case 1 failed with `KeyError: 'investigation_id'`. Case 2 failed
  because the row lacked `'investigation_id': 'inv-1'`.
- **Green:** the new file, `test_paths_route.py`, `test_case_access_reads_audited.py` and `test_doc_citations_check.py` gave
  `49 passed`. `ruff check` and `ruff format --check` passed on both files.
- **`test_route_rights.py`** (in the brief's check list) gave `3 failed, 2 passed`, **the same on main's `app.py`**: it was
  swapped in from `origin/main` and run, then put back. Its three failures connect to Postgres (port 59992), which the test wrapper
  closes. It needs the live stack, so it was not run here.

**Planted faults at `paths_route` itself (rule 15).** Each was applied with `perl` to `app.py` and run, and the file was restored
from a copy (`cmp` confirmed it):

| Fault | Went red |
| --- | --- |
| `investigation_id=` removed | 1, 2 |
| answer node ids added to `resolved_query` | 2, 5 |
| a `node_ids=` keyword added | 1, 2, 5, 6 (the writer's real-signature refusal) |
| the case gate removed (`investigation_id: str` in place of the dependency) | 3, for all three refusals |
| cardinality from the request's `k`, not from what was answered | 5 |
| the audit failure swallowed (`except AuditWriteError: pass`) | 6 |

## Files touched

`OspreyFlow_Core/services/api/app.py` (one argument and the comment block), and the new test. No `spec/` change:
`spec/03_CONDUIT_MIDDLEWARE.md` names the route once (:531, "within the case's datasets (ADR-099)") and does not list its audit
fields. `test_route_rights.py` is unchanged; the route's right is the same.

## Shared lists added to

None.

## Built to (a), for the owner to confirm

- S2 (a): the action name stays `paths`.

## Review as a stranger: gaps and what was not checked

- **The read's access control is the adapter's and is not proved by this pure test.** Case 5 proves the route's part: it passes
  the reader on and counts only what it answered. The adapter's `has_access` on every hop is held on the real store by the
  conformance suite's `test_unauthorised_path_length_matches_a_graph_without_the_hidden_hop`, which needs ArcadeDB and was not run
  here.
- `get_principal` is overridden, so the case's dataset scoping (`scope_to_case`) is not exercised. It is unchanged.
- **The refusal for want of `INVESTIGATE` writes no row, for paths and for connections alike** (plain `require_right`, not
  `require_right_recording_refusal`). That is as the sibling does, and not widened here. **For the backlog:** the sweep of case
  routes the brief proposes could cover it too.
- `test_paths_route.py`'s module docstring still calls the route "non-investigation-scoped". It is a test file outside this part's
  scope, and is left for the same backlog sweep.
- Nothing of the owner's kind beyond S1, which is answered.

## Catch-up, 29 November 2026

Reviewed in unit GRAPH2 (`catchup/graph2`), level with `origin/main` at `7a256e323` (nothing to merge from it), with the reviewed
spine `catchup/graph` (`4f9e3c677`) and every GRAPH2 tip merged in: `away/GG3i` (which carries GG2f3 and GG3h), `away/SE9l`,
`away/I7a` and `away/GG2h2`. Every command was run from `OspreyFlow_Core` through `d246_ns.sh` at nice 19.

- Its own tests: `test_paths_audit_names_the_case.py`, `test_paths_route.py` and `test_case_access_reads_audited.py` all pass, on
  this tree and on `origin/main` with only I7a and SE9l merged in (39 passed), so it can merge on its own.
- Fixed: nothing in this part.
