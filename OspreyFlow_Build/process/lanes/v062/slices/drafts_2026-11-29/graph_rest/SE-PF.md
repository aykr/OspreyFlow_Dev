# SE-PF (proposed row id SE9l): The pathfinder's audit row names the case it was asked under, as every other case read does

**Security part, Conduit.** Written 29 November 2026 by an away drafting session (branch `drafts/graph-rest`, read from
`origin/main` at `cb78fbec1`). No row in `slices.tsv`. **Size S. Red first.** The gap paper names it SE-PF and puts it
before GG4g2 (`GOVUK_GAP.md` §1 item 7 and §7, stream X: "GG4g → GG4g2 (after SE-PF)"). Proposed as **SE9l**, the next
free id of the SE9 series (no `SE9l` exists in `slices.tsv`, the lane's records or the four sibling draft branches); the
conductor may give it another. **Security findings are never accepted narrower** (RULINGS.md, 29 November 2026, about
07:35 UTC), so this part is the owner's kind, and the owner rules whether it is cut.

## The finding

`POST /v1/investigations/{investigation_id}/paths` (`OspreyFlow_Core/services/api/app.py:9268-9286`, `paths_route`) is a
case route: it depends on `InvestigationViewerDep` (:9273), and `get_principal` scopes the principal to the case's
datasets for any path carrying `investigation_id` (`app.py:2343-2350`, `scope_to_case`,
`services/api/dataset_scope.py:308-330`). **But its audit row names no case** (:9280-9285: `action="paths"`,
`resolved_query`, `result_cardinality`, and no `investigation_id`). Its comment block still says the route is "Not
investigation-scoped" (:9255-9259), which was true before the route moved under the case and is not now.

Its sibling, `connections_route` (:9302-9316, Find connections, "Under the case, as the pathfinder is", :9290-9292),
records `investigation_id=investigation.id` (:9311). So do the brief's routes (:8662) and the history restore (:6619).
**An auditor asking "what was read under this case" today misses every path search made in it.** The 27 November drafts'
index found it (`slices/drafts_2026-11-27/INDEX.md:143`, at lines since moved), and GG4g left it as a backlog note
(`slices/GG4g.md:144-145`).

**What is not wrong** (read, so the part stays narrow and does not widen into a rewrite):
- **Access control is in the adapter**, as rule 3 asks: `graph_arcadedb/adapter.py:1300-1305` builds the query with
  `PathBuilder` (`builders.py:568-604`), which injects `has_access` at the source, on every candidate edge and on every
  intermediate vertex (:599-600). The conformance case
  `test_unauthorised_path_length_matches_a_graph_without_the_hidden_hop`
  (`tests/conformance/graph_port/test_suite.py:3865`) holds it.
- The refusals go through the case gate's own audited denials (`_audit_denied`, `app.py` about :2950-2990).

## The rule

The pathfinder's audit row carries `investigation_id=investigation.id`, in the shape `connections_route` writes: the same
action name (`paths`, unchanged), the principal, the resolved query and the cardinality. The comment at :9255-9259 is
corrected to say the route is under the case and its walk bounded by the case's datasets (ADR-099), as the connections
comment says. **Name the sibling copied** (`connections_route`) in the report.

## Acceptance test

`OspreyFlow_Build/tests/services/api/test_paths_audit_names_the_case.py` (new, pure, ports 9), beside
`test_paths_route.py` (which asserts the action and the cardinality, :133-134, and not the case).

| # | Case | Expected | The planted fault that shows it red (at the real call site, rule 15) |
| --- | --- | --- | --- |
| 1 | A granted path search under `inv-1` | exactly one row, `action == "paths"`, `investigation_id == "inv-1"` | the `investigation_id=` argument removed from `paths_route`'s `audit.record` |
| 2 | The row's other fields | equal to `connections_route`'s row's field set for an equivalent request (the sibling's shape), no more | a field added that the sibling does not carry (a node id from the answer) |
| 3 | A search the case gate refuses (no level; another unit's case; no such case) | the gate's one refusal row, as for every case route; **no** `paths` row | the audit call moved above the gate (a row for a refused search) |
| 4 | `INVESTIGATE` missing | 403 `right_required`, no `paths` row | — |
| 5 | **Access control (rule 4), the read**: a reader cleared below a hop | the answer has no path through the hidden hop and the row's `result_cardinality` counts only what the reader was answered | the cardinality taken from an unfiltered count (a stand-in that counts before filtering) |
| 6 | With the audit stream down | the route does not answer (the read is refused, as `test_case_access_reads_audited.py:304` proves for its routes) | the audit failure swallowed |

The test's fake graph and audit writer are the ones `test_paths_route.py` uses; **the fake audit writer refuses a row
with an unknown keyword, as the real `AuditWriter.record` does** (rule 15: a fixture models the refusals). The builder
confirms the real writer's signature first and writes the fake's refusal to match.

## Files it edits in place, and the lists it adds to

`services/api/app.py` (`paths_route`'s one call and its comment block); the new test. `test_route_rights.py:241` is
unchanged (the route's right does not change). No `spec/` change unless `spec/03`'s audit section lists the pathfinder's
fields (the builder reads it; if it does, the sentence gains the case).

## What it waits for

Nothing. It is a Conduit change of one argument; it does not wait for WS4b. **GG4g2 waits for it** (the gap paper's
order).

## Questions for the owner

**S1 · Cut this part?** (a) **Recommended: yes, as written**, before GG4g2. (b) Fold it into GG4g2: not proposed, since
a page part should not carry a Conduit audit change, and security parts stay apart (the SE9 series' form).

**S2 · The audit's action name.** (a) **Unchanged, `paths`**, so every earlier row and every report that counts it still
reads. (b) A new name: no reason found.

## Out of scope

Any page; the pathfinder's request bounds (`PathRequest`, `packages/schemas/domain.py:698-712`); the adapter; every
other route's audit row (a sweep of all case routes for the same omission is proposed to the backlog, not done here).

## Proposed slices.tsv row

```tsv
SE9l	SE9	The pathfinder's audit row names the case it was asked under (POST .../paths, investigation_id as connections_route writes it), and its comment no longer says it is not investigation-scoped; red first (the gap paper's SE-PF; draft drafts_2026-11-29/graph_rest; the owner's S1)	-	1	lane/slice-SE9l	full	OspreyFlow_Build/tests/services/api/test_paths_audit_names_the_case.py	cd OspreyFlow_Core && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/SE9l uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/services/api/test_paths_audit_names_the_case.py	cd OspreyFlow_Core && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/SE9l uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/services/api/test_paths_audit_names_the_case.py ../OspreyFlow_Build/tests/services/api/test_paths_route.py ../OspreyFlow_Build/tests/services/api/test_case_access_reads_audited.py ../OspreyFlow_Build/tests/services/api/test_route_rights.py ../OspreyFlow_Build/tests/test_doc_citations_check.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/SE9l uv run --frozen ruff check .
```
