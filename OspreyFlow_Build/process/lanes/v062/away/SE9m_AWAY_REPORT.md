# SE9m: away report (29 November 2026)

## Decision record

**SE9m stops here, on a decision record for the owner.** It is `process/lanes/v062/SE9m_ADR.diff`:
- sha256 `f0219d3652725d3a43bcb957b27c9e574b146cdd0f68a06dae3488758c708c77`, 149 lines;
- **not applied** to this branch's spec files.

**What it is.** It is **ADR-010, Amendment 3**, not a new ADR:
- ADR-010 Amendment 2 says "this record owns handling markings";
- no other ADR owns the event row's per-row handling (searched: ADR-008, the AnalyticsPort records, `carried per row`, `AccessFilter`).

**The three files it changes:**
- `06_DECISIONS.md`: the amendment;
- `01_DOMAIN_MODEL.md` §9: `EventRecord` gains `source_handling` and `target_handling`, plus a paragraph on who reads an event;
- `ADR_RESERVATIONS.md`: one row, `written`.

**The number must be reserved on `main` first** (ADR-142 decision 5). I did not do that: I may not touch either file.

**The tests that read spec/06 and `ADR_RESERVATIONS.md`, run with the diff applied to a scratch worktree:** 217 passed.
- **Which tests:** every Build test file that opens either file by name, 14 files, all listed in `SE9m_records/adr-diff-tests.txt`.
- **The checkers, run directly:** `tools.adr_reservations_check` passes, and so do its `--against main` and `tools.decision_log_publication_check`.
- **Shown red:** with the diff's reservation row taken out, the reservations check reports `ADR-010 Amendment 3 has a heading but no reservation row`. So the check does read the scratch copy.

**What the record decides.** All of it waits for the owner's approval line.
1. The event carries each end's handling. `None` means not known.
2. Both adapters ask the event's own handling and both ends' handlings in their own `WHERE`. This covers every event read, not only the five routes.
3. Fail closed: an end whose handling is not known, or not in the scheme, is read by no one, the most cleared reader included.
4. A filter naming a hidden end answers as a missing node does. Timing is not claimed.
5. Where each writer gets an end's handling from.
6. **(a) Events already stored:** they are backfilled at upgrade, not read from the graph at query time. Why: a query-time read puts a graph join inside every analytics `WHERE`, which §9 forbids. Until the backfill runs, decision 3 keeps an upgraded store dark, never leaking.
7. **(b) A node's marking changes:** a new `AnalyticsPort.set_end_handling`, in the same request. The events' copy is set to not known first, then the graph is written, then the new handling. A failure at any step leaves the events read by no one.
8. **(e) The routes:** `source_id` and `target_id` stay allowed as keys. This is the conductor's recommendation, for the owner's word.
9. The alert invariants of rows 9 and 10.

## What was built: the red cases

**Branch and commits.** Branch `away/SE9m`, from `origin/main` at `7a256e323`. Commits:
- `3de725b0b`: the decision record;
- `5446dd9fb`: rows 1, 2, 5 and 6;
- `9189f8912`: rows 7 and 8;
- `559c344c6`: rows 9 and 10;
- then this report.

**Nothing in the product changed.** No adapter, no `EventRecord`, no route, no page.

**One seam (`tests/conformance/registry.py`).** It is how a case says that an end is hidden:
- `AnalyticsAdapterFactory.context(events, ends=...)` passes through `with_ends(events, ends)`;
- the Conduit's cases use it too.
- **It carries nothing yet, deliberately.** `EventRecord` has no field for an end's handling until the record is approved. Its docstring says so, and says what the builder of rows 3 and 4 changes there. That is why the cases are red: the store is told nothing of the ends, which is the leak.
- An end a case does not name takes the event's own handling. So every older case reads exactly as before: on DuckDB, 147 of the suite's other cases passed with the seam in place.

### Red, by adapter

| Row | Cases | DuckDB | ClickHouse |
| --- | --- | --- | --- |
| 1 | `test_hidden_end_is_not_a_categorical_bucket_on_target_id` (GG5c's case, its end now declared), `…_on_source_id`, `…_bucket_of_a_cross_filter_dimension`, `…_not_in_first_seen`, `test_an_event_with_a_hidden_end_moves_no_geo_bin`, `…_is_no_sighting`, `…_moves_nothing_in_any_event_read`. Each is run with the hidden end as target and as source, where both make sense. | **red**, 12 of 12 | not run |
| 2 | `test_node_ids_naming_a_hidden_end_answer_as_for_a_node_that_does_not_exist`, `test_value_filters_naming_…` | **red**, 4 of 4 | not run |
| 5 | `test_an_end_whose_handling_is_not_known_hides_the_event_from_every_reader` (not known, and not in the scheme), `test_an_end_whose_marking_the_scheme_does_not_define_…` | **red**, 4 of 4 | not run |
| 6 | `test_the_empty_answer_for_a_hidden_end_is_the_answer_for_a_missing_one`, `test_a_refusal_is_the_same_for_a_hidden_end_as_for_a_missing_one` (a trend past its series bound; a total past the amount limit) | **red**, 2 of 2 | not run |
| 7 | `tests/services/api/test_analytics_hidden_end_routes.py::test_the_histogram_route_names_no_hidden_end_as_a_bucket` (`source_id` and `target_id`) | **red**, 2 of 2 | n/a (the Conduit's cases use DuckDB) |
| 8 | `::test_the_hotspot_panels_request_draws_no_bar_for_a_hidden_location`, plus `::test_the_hotspot_panels_dimension_is_the_one_this_case_sends`, which ties the case's body to `HotspotHistogram.tsx`'s own `TARGET_ID_DIMENSION` | **red**; the source check is green, and was shown red with a planted change to the panel's field | n/a |
| 2 and 6, at the routes | `::test_a_hidden_end_named_in_the_filter_answers_each_route_as_a_missing_one`: the 5 routes × `node_ids` and `value_filters`, the same status and body | **red**, 10 of 10 | n/a |
| 9 | `tests/services/api/test_alert_transaction_ends.py::test_a_finding_whose_events_have_an_end_outside_its_nodes_is_refused` (built directly, and narrowed by `replace`) | **red**: `DID NOT RAISE` | n/a |
| 10 | `::test_a_corrected_end_is_never_named_by_its_superseded_id` | **red**: the transaction's `target_id` is the superseded `n-b` | n/a |

**Every DuckDB failure is an assertion on the reader's answer, never an error in a test.**

**The leak is wider than the brief's five routes.** At the port, every one of the 16 event reads differs for the OFFICIAL reader:
- `histogram` (on `source_id`, on `target_id` and by hour), `cross_filter` (each end), `trend` (by each end, and its sum);
- `baseline`, `list_events`, `first_seen`, `geo_bins`, `list_sightings`;
- `event_frequency`, `account_activity` and `geocode_events`.

The full list of differing reads is in `SE9m_records/red-conformance-duckdb.txt`.

**Commands.** From `OspreyFlow_Core`:

```
REPO=~/away-leak bash ~/osprey-d246/d246_ns.sh .venv/bin/python -m pytest -c ../OspreyFlow_Build/pytest.ini -q -p no:cacheprovider \
  ../OspreyFlow_Build/tests/conformance/analytics_port/test_suite.py \
  -k "analytics_duckdb and (hidden_end or test_an_end_whose or empty_answer_for_a_hidden or refusal_is_the_same)"      # 22 failed
REPO=~/away-leak bash ~/osprey-d246/d246_ns.sh .venv/bin/python -m pytest -c ../OspreyFlow_Build/pytest.ini -q -p no:cacheprovider \
  ../OspreyFlow_Build/tests/services/api/test_analytics_hidden_end_routes.py                                           # 13 failed, 1 passed
REPO=~/away-leak bash ~/osprey-d246/d246_ns.sh .venv/bin/python -m pytest -c ../OspreyFlow_Build/pytest.ini -q -p no:cacheprovider \
  ../OspreyFlow_Build/tests/services/api/test_alert_transaction_ends.py                                                # 3 failed, 1 passed
```

The records are in `SE9m_records/`: `red-conformance-duckdb.txt`, `not-run-conformance-clickhouse.txt`, `red-conduit-routes.txt`, `red-alert-transaction-ends.txt` and `oracle-green.txt`.

### Can the cases go green, and for the right reason? (rule 15)

**The oracle.** In a scratch worktree (removed afterwards, never committed), I replaced the factories with an oracle of the fixed Vault. For each read, it builds a fresh DuckDB holding only the events that reader may read by the event and both ends, and asks the real adapter.
- **Against it:** the 22 conformance cases and the 14 Conduit cases all pass. That includes each case's own check that the cleared reader *is* told, so no case can pass by a store that answers nothing to anyone.
- **Row 9:** it passed against a one-line check in `Finding.__post_init__`, made in scratch.
- **Row 10:** its green is not checked.

## ClickHouse: what was tried, and what is unproven

**What was tried.** The test wrapper sets `CLICKHOUSE_HTTP_PORT=59994` inside its own network namespace, and nothing listens there. All 22 ClickHouse legs fail before any assertion with `httpx.ConnectError: All connection attempts failed`. There is no ClickHouse binary on this account (`which clickhouse clickhouse-server clickhouse-local`: none). As told, I started no container.

**What is unproven.** The ClickHouse half of rows 1, 2, 5 and 6. The adapter takes the same `EventRecord` and builds the same kind of predicate, so I expect it to be red there too. That is expected, not measured. GitHub's `conformance (stores)` job is where it is proved.

## Waiting for the owner's approval of the decision record

- **Rows 3 and 4.** Not built: (a) the backfill at upgrade, with its case on events in 0.6.x's shape; (b) a node raised to SECRET, on both adapters.
- **The fix itself:** `EventRecord`'s two fields, both adapters' predicate, the writers' end handling, and `with_ends` filled in.
- **The fixes for rows 9 and 10** are not built either. You asked for red only.

## Built to (a), for the owner to confirm

1. **Row 7.** The route case is built to the conductor's recommendation: keys allowed, the answer safe. If the owner rules for a refusal, that case becomes the refusal's, in words.
2. **The seam's default.** An end a case does not name takes the event's own handling.
3. **Row 10.** Either outcome passes: naming the current revision, or refusing the alert as missing. This follows the brief's "or refuses".
4. **Row 8 is proved at the Conduit**, with the panel's exact dimension checked against its source, not in a workspace test. A vitest with a mocked fetch could not fail for this defect.

## For the owner (of his kind)

- **The decision record**: above.
- **The red cases are committed in the suite**, as told. Merged as they are, they would turn `make test` and `conformance (stores)` red. This branch should not merge until rows 3 and 4 make them green.
- **GG5c's diff (`away/GG5c`, `GG5c_HIDDEN_END_CASE.diff`, sha `2808e0fa…`) should not be applied.** It declares nothing about its end, so it would stay red under any fix. It is replaced by `test_hidden_end_is_not_a_categorical_bucket_on_target_id`, which keeps GG5c's shape.
- **Not decided by the record: the datasets axis.** The record says that axis is not changed. Today an event is held in its case's partition, and the graph's datasets filter applies to nodes. Whether an end outside the case's datasets could be named by an event was not traced.
- **A consequence of the fix:** rule evaluation reads events as its deployer. An event whose end the deployer may not read will stop adding to a finding. The record says so, so that it is not later taken for a defect.

## Review as a stranger: gaps, and what I could not check

- **The ClickHouse leg**: see above.
- **Timing**: no test measures timing, and the record claims none.
- **A refusal at a route**: row 6's refused case is proved at the port only (trend bound, amount limit). The five routes refuse nothing that depends on data, so at the routes the case is status and body equal.
- **The panel's link types**: row 8's filter uses a synthetic `DELIVERED_TO` link, not the ontology's real Location link types (`locationEdgeTypeNames`).
- **The test's own imports**: `test_alert_transaction_ends.py` and `test_analytics_hidden_end_routes.py` import doubles from neighbouring test modules. Those doubles are the ones whose refusals were already shown to match the real stores.
- **Fixed during the review:**
  - two vacuous value-filter combinations (a filter on the end that is not hidden) were removed;
  - the refusal case now asserts both its halves together;
  - an assertion on the explanation's raw events was dropped, because a pack names ends from the transactions;
  - failures now name every read that differs.
- **graphify**: not run. There is no `graphify` on this account and no `graphify-out/` in this worktree. Only tests changed.

## Files touched

- `OspreyFlow_Build/tests/conformance/registry.py`: the `ends=` seam and `with_ends`.
- `OspreyFlow_Build/tests/conformance/analytics_port/test_suite.py`: the hidden-ends section.
- `OspreyFlow_Build/tests/services/api/test_analytics_hidden_end_routes.py`: new.
- `OspreyFlow_Build/tests/services/api/test_alert_transaction_ends.py`: new.
- `OspreyFlow_Build/process/lanes/v062/SE9m_ADR.diff`, `away/SE9m_records/*` and this report.

**Shared lists added to:** none. The reservation row is inside the diff only.
