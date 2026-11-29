# Slice SE9m · SE9 · (0.7.1, the first patch) An analytics event is never counted, bucketed or named by an end the reader cannot see (the owner, 29 November 2026; a security part)

**Cut on the owner's word of 29 November 2026,** after GG5c's conformance case went red on DuckDB and a read-only trace found the leak live on main. **It is a security part:**
- red first on both adapters;
- an access case for every read that can bucket, group, count or name by an end;
- **no finding accepted narrower**;
- a finding that names a key, a secret, who can see or change something, or a decision record is stopped and reported to the owner.

**Where it is built and proved:**
- **Built on the server**, where a ClickHouse can run.
- **Proved on the Mac:** the DuckDB leg and every case that needs no live store.
- **Proved by GitHub's `conformance (stores)` job:** the ClickHouse leg, on each push.
- **For 0.7.1, the first patch** (the owner, 29 November 2026, about 17:05): not in 0.7.0. It is built now, on the server, so the patch is ready when 0.7.0 ships, and it merges straight after the release. 0.7.0's release notes name the leak as a known security issue (RL2 item 5b). GG5c and GG5d2 (the heat layer and hotspots) move to 0.7.1 with it.

## The leak, as it runs on main (read 29 November 2026)

- **The access filter misses the ends.** Every analytics read applies the event filter and `AccessFilter.predicate` (`packages/adapters/analytics_duckdb/access_filter.py`; `_predicate` at `adapter.py:260`), which reads only the event's own `handling_*` columns.
  - `EventRecord` (`packages/schemas/analytics.py:31-53`) carries no handling for its source or target.
  - Ingest gives the event its link's handling (`services/ingest/engine.py:1905-1921`).
  - ClickHouse takes the same `EventRecord`.
- **The ends can be bucket keys:** `_TOP_LEVEL_FIELDS` admits `source_id` and `target_id` (DuckDB `adapter.py:82`, ClickHouse `adapter.py:86`). The categorical SQL is `SELECT <field> AS label, COUNT(*) … GROUP BY label`.
- **The Conduit adds only the case gate** (`services/api/app.py:10065-10079`).
- **On screen:** the workspace map's `HotspotHistogram` (`apps/workspace/src/map/HotspotHistogram.tsx:62-66`, mounted at `App.tsx:2555`) calls `POST /v1/analytics/cross-filter` with a `target_id` dimension. It shows a hidden end's id and count as a bar label.
- **The other exposures:**
  - `POST /v1/analytics/histogram` (`app.py:10086`) takes any caller-chosen `field`.
  - `POST /v1/analytics/first-seen` (`app.py:10140`) returns entries keyed by every end, hidden ones included.
  - On every analytics route (`histogram`, `cross-filter`, `first-seen`, `geobins` :10169, `sightings` :10196), `filter.node_ids` and `filter.value_filters` let a caller name a hidden node and see whether the total is above zero.
- **Not leaking:** the graph store's aggregates, connection strength, a link's event list (`visible_edge`), trends, and the Matrix. Each checks both ends, or reads only the reader's visible set.

## The fix: in the Vault, never in a page or the Conduit

- `EventRecord` carries each end's handling.
- Both adapters filter on it in their own `WHERE` (rule 3), so an event with a hidden end is neither counted, nor bucketed, nor named, nor returned.

**Step 0: the decision record, first.**
- **Why one is needed:** `01_DOMAIN_MODEL.md` §9 (about :2160-2175) defines `EventRecord` with `handling` "carried per row, so a filtered query never joins back to the graph store to know what it may not show". Rows 3 and 4 below change that design, whether by a copy of each end's handling, kept current when a node's marking changes, or by a read of the ends at query time.
- **What you do:** write the change as an amendment to the decision that owns the analytics store's per-row handling (find it in `spec/06_DECISIONS.md`; if none owns it, a new ADR), together with the §9 edit. Give it as a diff for the owner, `SE9m_ADR.diff`, in your branch's `process/lanes/v062/` folder.
- **Then stop:** say "decision record" in your report, and give the diff's sha256 and the tests that read spec/06 and `ADR_RESERVATIONS.md`, run with it applied.
- **Build the rest only once the owner has approved it.** Write the conformance cases (rows 1, 2 and 5 to 8) red first meanwhile: they hold whichever design is chosen.

**The table (each row red first, on DuckDB and ClickHouse alike, through the same suite; the planted fault at the real call site: rule 15):**

| # | Do | Done when |
| --- | --- | --- |
| 1 | **The conformance case first:** a visible event whose source or target is hidden, in `OspreyFlow_Build/tests/conformance/analytics_port/test_suite.py`, for `histogram` (categorical on `source_id` and on `target_id`), `cross-filter` (a `target_id` and a `source_id` dimension), `first-seen`, `geobins` and `sightings`. GG5c's case (`away/GG5c`, `GG5c_records/GG5c_HIDDEN_END_CASE.diff`) is the shape. | Red on main on both adapters, then green. |
| 2 | **The oracle:** `filter.node_ids` and `filter.value_filters` naming a hidden end, on every route above. | The answer for a hidden end equals the answer for a node that does not exist. |
| 3 | **(a) Events already stored.** A store upgraded from 0.6.x or 0.7.0 holds events with no end handling. Choose a backfill at upgrade, or a read of the ends' handling at query time. Say which and why, and prove an upgraded store does not leak. | A case with events written in 0.6.x's shape is red, then green. The upgrade's own check joins RL2's upgrade test (item 4). |
| 4 | **(b) A node whose marking changes after its events were written.** The event's copy of the end's handling goes stale. | A node raised to SECRET stops being counted and named at once, not at the next load. A case proves it on both adapters. |
| 5 | **(c) Fail closed.** An event whose end's handling is unknown or missing. | It is neither counted nor named, never the other way. A case proves it on both adapters. |
| 6 | **(d) The same answer whatever is hidden.** A total, a bucket count, a status, an error and the timing give nothing away about a hidden end. | Besides row 2's "total above zero", the empty case and the refused case each give the same answer for a hidden end as for a missing one. |
| 7 | **(e) The Conduit's routes.** `histogram` takes a caller-chosen `field`. **The conductor's recommendation, for the owner's word:** `source_id` and `target_id` stay allowed as keys once the Vault filters, because the Vault's answer is then safe for every reader, and the Conduit adds no rule of its own. If the owner rules otherwise, the refusal is in words and is tested. | As the owner rules. |
| 8 | **The workspace's `HotspotHistogram`** on main needs no change once the Vault filters. | A case shows that its request, for a reader who cannot see a `Location` node, draws no bar for that node. |

**Acceptance on the Mac:** the DuckDB leg and every case that needs no live store. The ClickHouse leg is proved by GitHub's `conformance (stores)` job and by the server. **The release notes** name it as a security fix, in plain words (the owner: no deployment holds real data, so there is no patch for an earlier version and no notice to an operator; the running demo is not changed).

## Held until this lands, and released

- **Held for 0.7.1:** GG5c and GG5d2.
- **Released to 0.7.0 under the known issue:** GG3h and GG3i. They receive `first-seen`'s ids but draw or print only the ids of their own visible items (`livePlayback.ts` `itemTimes`; `liveLit.ts`, read against the store's links).
- **Released:** GR3d and the rules stream's alert pages. An alert explanation's transactions cannot name a hidden end, because every end is a referent and a hidden referent refuses the whole alert (`alerts.py:2097-2108`).

## Two more cases, from the trace of an alert's transactions (red first)

| # | Do | Done when |
| --- | --- | --- |
| 9 | **The invariant that covers an alert's transaction ends:** an event alert's event ends are a subset of its `referent_node_ids` (`rule_evaluation.py:373-376`, `aml_rules.py:121-130`). | A test that plants a finding whose events have an end outside `node_ids` is red, then green. |
| 10 | **A correction leaves an old revision's id in the transactions.** When a correction supersedes a referent, the alert moves to the new revision (`alerts.py:620-623`), but the events keep the old id (`adapter.py:647,653`), which the explanation serves raw and a pack shows as a name. | An event alert whose end is corrected names only the current revision, or refuses. Never the superseded id. |

## Out of scope

The graph port's aggregates (covered), trends (covered), and any page-side filter.
