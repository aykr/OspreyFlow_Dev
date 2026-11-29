# GG5c: away report (29 November 2026)

**State: stopped by the owner's own ruling. The first step, the conformance case for question 2, is red on DuckDB.** Nothing of the
page was built. This replaces the earlier stop report: GG5b2 is now built, and it is in through the owner's merge (`away/GG5b2`
merged into `away/GG5c` as this branch's first commit).

Brief: `slices/GG5c.md` on `origin/main`, with the owner's answer of 27 November (`RULINGS.md`, after 09:40 UTC, item 6): "**GG5c Q2
(a):** the conformance case comes first, on both adapters. **If it is red, stop:** the fix is a Vault security part, never a page
filter." The session ran from `OspreyFlow_Core` through `~/osprey-d246/d246_ns.sh` at nice 19, and started no container.

## What was done

The case `test_unauthorised_categorical_target_bucket_matches_a_corpus_without_the_hidden_end` was written into the analytics
conformance suite (`OspreyFlow_Build/tests/conformance/analytics_port/test_suite.py`, beside the other existence-leak cases). It
plants a visible event whose end the reader may not read. Two OFFICIAL deliveries go to an OFFICIAL depot, then one OFFICIAL delivery
goes to `depot-secret`, a depot whose node is SECRET in the graph store. It uses the hotspot cells' shape: a categorical histogram on
`target_id`, read by an OFFICIAL reader. The reader's buckets and total must be those of a corpus without the SECRET end.

```
cd OspreyFlow_Core && REPO=~/away-map bash ~/osprey-d246/d246_ns.sh env ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 \
  .venv/bin/python -m pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/conformance/analytics_port/test_suite.py -k hidden_end
```

| Adapter | Result |
| --- | --- |
| **DuckDB** | **red**: `assert {'depot-official', 'depot-secret'} == {'depot-official'}`. The OFFICIAL reader is given a bucket named with the SECRET node's id, with its count. |
| ClickHouse | **not run**: `httpx.ConnectError`. It needs a live ClickHouse (`CLICKHOUSE_HTTP_PORT`), and this session may start no container. |

The record is `GG5c_records/red-hidden-end.txt`.

**Why it is red, read from the code and not guessed.** `AccessFilter.predicate` (`packages/adapters/analytics_duckdb/access_filter.py`)
reads only the event's own `handling_*` columns. `EventRecord` (`packages/schemas/analytics.py`) carries no handling for its source or
target. The ingest writes an event with its link's handling (`services/ingest/engine.py`, the `EventRecord(...)` beside `EdgeWrite`).
So nothing in the analytics store can know that an end is SECRET, and a categorical bucket on `target_id` names any end an event
reaches. The ClickHouse adapter takes the same `EventRecord` and the same handling model, so I expect it to be red there too. That is
expected, not measured.

## The case, as a diff beside this report (not applied)

The ruling stops the slice, and a red test committed to the suite would turn the line's CI red. So the case is not left in the tree.
It is kept as a diff:

- `GG5c_HIDDEN_END_CASE.diff` (test only, one case), sha256 `2808e0fa69d9bb905115f08304de06d231124ea95b5ee3ec7b1fdabbd9f9e238`.
  `git apply --check` passes on this branch.

## For the owner (security, rule 3)

A Vault security part is needed before GG5c, as the ruling says: never a page filter. For example, it could carry each end's handling
on the event, or join the graph store's handling into the analytics predicate. Its first test is this diff, which should go red on
both adapters, then green. Until then, the workspace's own hotspot panel (`HotspotHistogram.tsx`) reads the same buckets, so the
finding is not only the page's. I did not change the workspace.

## What cannot be checked here

The ClickHouse half of the case, because there is no live ClickHouse in this session.

## Files touched

None in the tree. Only this report, the diff and the record.

## Effect on the parts after it

GG5d needs GG5b built, and GG5c only for the heat read after a boundary ("It can be built beside GG5c"), so GG5d goes on. GG5e1 and
GG5e2 do not need GG5c.
