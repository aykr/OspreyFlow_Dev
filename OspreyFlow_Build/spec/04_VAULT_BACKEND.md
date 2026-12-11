# 04 — The Vault (Backend)

Every component here sits behind a port from `00_ARCHITECTURE.md` §2 and is supported only if
its adapter passes the port's conformance suite. That suite is the contract. Read §6 before
choosing anything.

## 1. Graph store

### 1.1 The choice

| | ArcadeDB | JanusGraph | HugeGraph |
| --- | --- | --- | --- |
| Licence | Apache-2.0 | Apache-2.0 | Apache-2.0 (ASF top-level) |
| Deployment | Single binary, or embedded in a JVM | Server + storage backend + index backend | Server + RocksDB, or PD/HStore cluster |
| Query languages | SQL, openCypher, Gremlin, GraphQL | Gremlin | Gremlin, openCypher, REST |
| Scale ceiling | Single node to small cluster with Raft | Billions of edges across a cluster | Very large, with a separate Go OLAP engine |
| Operational weight | Very low | High — Cassandra/ScyllaDB plus OpenSearch | Medium to high |
| Community size | Smallest of the three | Largest | Large, much of it Chinese-language |
| Role here | **Default for `local-lite`** | **Default for `cluster`** | Candidate third adapter |

**`local-lite` uses ArcadeDB.** One container, no storage backend to operate, and it starts in
seconds on a laptop. The transportability requirement is a laptop requirement first.

**`cluster` uses JanusGraph** over ScyllaDB (or Cassandra) with **OpenSearch** as the index
backend. Note the substitution: the Gemini specification names Elasticsearch, which is under
SSPL/Elastic Licence and fails the open-source constraint that the same document sets. This is
the same trap it correctly identifies for FalkorDB.

JanusGraph's official release cadence is slow — 1.1.0 is the current tagged release and 1.2.0
has been in per-commit builds for some time. Pin a specific per-commit build, record the hash in
`deploy/versions.lock`, and treat a JanusGraph upgrade as a deliberate quarterly exercise with
the conformance suite as the gate. Do not track the per-commit stream continuously.

**HugeGraph is worth a third adapter** once the first two are stable, for one specific reason:
its Vermeer OLAP engine gives server-side PageRank, weakly connected components, BFS, local
clustering coefficient and label propagation over very large graphs via a REST call. That is a
ready-made `ComputePort` implementation at a scale where the alternative is standing up Spark.

### 1.2 Query dialects

Adapters declare which query languages they can render, and the Conduit picks a builder backend
from what the configured adapter advertises:

| Adapter | Dialects declared | Note |
| --- | --- | --- |
| `arcadedb` | `gremlin`, `opencypher` | Native Cypher engine; Gremlin via the TinkerPop bridge |
| `janusgraph` | `gremlin` | TinkerPop-native |
| `hugegraph` | `gremlin`, `opencypher` | Separate Cypher engine |

Gremlin is the v1 default because it is the only dialect all three speak. openCypher is the
second backend to write when one is worth writing, and it is the on-ramp to GQL — since GQL
published as ISO/IEC 39075:2024, openCypher's stated purpose has been to evolve toward GQL
conformance by absorbing GQL features. No engine in this candidate set declares GQL conformance
today; when one does, it declares `gql` in its `dialects` and the builders gain a third
`render()`. See ADR-003's GQL amendment.

The builders describe intent — expand, path, match, aggregate — not syntax, which is what makes
a second dialect a `render()` method rather than a project. The `GraphPort` conformance suite is
parameterised by dialect: a new backend proves identical results on the same fixtures before it
is supported.

### 1.3 Conformance caveat that will bite

Gremlin support differs in depth between these engines. ArcadeDB implements the TinkerPop bridge
over its own native engine; JanusGraph is TinkerPop-native. Traversal steps that work on one may
be unsupported, slow, or subtly different on the other — `repeat().until()` semantics, ordering
guarantees without an explicit `order()`, and index selection are the usual offenders.

**The ArcadeDB in use is 26.10.1** (`harness/render.py`, `deploy/compose/dev.yaml`; ADR-101). It moved
from 25.5.1, where changing one record's value under a `NOTUNIQUE` index dropped every other record
with that value from the index, so a revert hid every node of its type from a typed read. On 26.10.1
Gremlin runs with `-Darcadedb.gremlin.engine=groovy`, because the default grammar parser refuses the
bound variables and closures the adapter's writes use, and that engine answers over HTTP only to
`root`. 26.10.1 also sends a Gremlin map as `{"result": [{"key", "value"}, ...]}`; the client turns it
back into the map the adapter reads, the `id` property winning over the record id
(`client._gremlin_row`). Every command asks for every row (`"limit": -1`): left out, the HTTP endpoint
stops at 20,000 rows and says so only in a `truncated` flag, which once let a larger read come back cut
as if whole; a reply still marked truncated is refused (`ResultTruncatedError`, rule 2).
On a Raft cluster every request goes to the leader saying `X-ArcadeDB-Read-Consistency: eventual`: on
26.10.1 the Groovy engine's commands lose their parameters, or run twice, anywhere else (ADR-101
Amendment 2; `05_DEPLOYMENT.md` §3b).

The mitigation is to keep the surface small. The Conduit builds Gremlin from a bounded set of
composable builders — expand, path, match, aggregate — not free-form traversal strings. The
conformance suite runs every builder against every adapter and asserts identical results on a
fixture graph. Adding a builder means adding a conformance case first.

### 1.4 Schema and indexing

Both engines need explicit indexes; neither will be usable without them.

- Composite index on every `identifiers` field declared in the ontology.
- An index for every property the ontology marks `indexed: true`. The flag is a schema
  instruction, not documentation — a loader that reads it and a migration runner that ignores it
  leaves a field that looks indexed and scans.
  On ArcadeDB an indexed property is also kept as its own top-level field, copied from the
  `properties` map when a node is written; the index and the search read the field. So applying a
  schema also fills that field, for text properties, on nodes written before the property was
  indexed, where it is missing and never where it is present (ADR-074 Amendment 1). A refused fill is
  logged by name and does not stop the schema step. "Missing" is found with `ifnull(field, '') = ''`,
  not `field IS NULL`: ArcadeDB answers the latter from the index, which holds no entry for a missing
  value, so it matches nothing (ADR-074 Amendment 2).
- Composite index on `(type, handling.classification)` — the access filter runs on every read
  and an unindexed filter there costs more than the query.
- `datasets` (ADR-099) is a top-level list field beside the handling fields. The access step tests
  it with `filter(values("datasets").unfold().is(within(...)))`, not `has("datasets", within(...))`,
  which compares the whole list with each value and matches nothing (still so on 26.10.1). The field
  is indexed by item on every type (`datasets BY ITEM`, ADR-099 Amendment 6), which answers a SQL read
  by dataset (`WHERE datasets CONTAINS ...`) from the index.
- Mixed/full-text index on name-like properties, served by OpenSearch on the cluster profile.
- Vertex-centric index on `(edge_type, interval.from)` for every temporal edge type. Without
  this, timeline-filtered expansion on a high-degree node scans the whole adjacency list, which
  is the most common performance cliff in this class of system.

Schema is generated from the ontology by `packages/ontology`, applied by a migration runner,
and versioned. An ontology change that requires reindexing must say so before it runs, not
during.

The ArcadeDB runner sends the schema's DDL as one `sqlscript` request, the same statements in the
same order it once sent one at a time (admin's T1, 10 November 2026: a fresh database's schema had
taken 15.8 s and takes 0.2 s, on the owner's test server under a lease: stack c, taken by the
orchestrator at 2026-11-10T11:13:03Z). The copy-ups of indexed text fields run after it,
one statement each, a refusal there logged as before. Its failures are the statement-by-statement
apply's, never worse:

- a parse error applies nothing, since ArcadeDB parses the whole script before running it;
- a refusal while it runs leaves the statements before it applied, raises `SchemaApplyError` and
  is never retried; the next apply, every statement being `IF NOT EXISTS`, completes the schema.
  Nothing is dropped to undo it, since a drop could take a type another replica had just created
  and written to (the cluster profile starts several Conduits and workers at once);
- the script has its own read timeout (600 s, not a single statement's 30 s; connecting keeps
  30 s); it is re-sent whole after a failure to connect and after a 5xx whose class is not a
  known-permanent one, as a single statement was, and never after a read that timed out, since it
  may still be running there: its outcome is unknown and the error says so.

Proved by `test_schema_batch.py` (a golden statement list; an ArcadeDB stand-in that parses the
whole script first and keeps what ran before a refusal) and `test_schema_batch_live.py`
(the full ontology's schema dump, batched against one at a time, fresh and applied again).
**Not yet run against the Raft cluster** (`ARCADEDB_HA`): no live test applies the batch through a
leader.

## 2. Columnar analytics

| | DuckDB | ClickHouse |
| --- | --- | --- |
| Deployment | In-process, no server | Distributed server |
| Profile | `local-lite` | `cluster` |
| Ceiling | Comfortable to ~100 GB single node | Petabyte scale, high concurrency |
| Ops cost | None | Real |

Same SQL surface in both adapters, kept deliberately narrow: time bucketing, geospatial binning,
grouped counts, windowed baselines. Where dialects diverge, the adapter absorbs it; the
`AnalyticsPort` contract does not change.

**As built (13 October 2026, ADR-114 decision 9):** `adapters/analytics_clickhouse` passes the
`AnalyticsPort` suite unchanged beside DuckDB, against a live ClickHouse 25.8. It speaks ClickHouse's
HTTP interface through `httpx` with every value a typed query parameter (no driver, and no value in
the SQL text), and reuses the DuckDB adapter's access predicate as it stands. The dialect gaps it
absorbs: a JSON property read as `json_extract_string` reads it; `ST_Covers` as `pointInPolygon`
plus an explicit on-ring test (ClickHouse's own boundary handling varies by edge, measured); a
polygon kept as its WKB beside a MultiPolygon form for containment; updates as synchronous
mutations. Its own cases (`tests/test_analytics_clickhouse.py`) prove a value cannot become SQL
and that a polygon with a hole covers what DuckDB covers. The Conduit and the prefetch job open
the store `components.analytics_engine` names (`services/api/analytics_store.py`), refusing any
other name rather than falling back to an in-process DuckDB; a deployment naming ClickHouse renders
it as a service with its own volume and a password minted at apply. **`ospreyflow backup` refuses a
ClickHouse deployment in words** until the set copies ClickHouse, rather than taking a set without
its events. The Helm chart is the rest of stage B7.

**Storage is Parquet in object storage, in both profiles.** DuckDB reads it directly; ClickHouse
ingests from it. This is the second reason the staging layer earns its place: migrating from
laptop to cluster is a ClickHouse ingest against files that already exist, not an export from
one engine and an import into another.

Partition by `(investigation_scope, month)`. Cluster within a partition by
`(edge_id, timestamp)` so that the timeline's most common query — events for a set of edges in a
window — reads a small number of contiguous ranges.

`DuckPGQ` (the SQL/PGQ community extension) is worth watching for the laptop profile, since it
would allow pattern matching over the event tables without a graph round-trip. It is a community
extension under active development — do not build on it in v1, and revisit at the point where
`GraphPort` gains a SQL/PGQ adapter.

## 3. Graph compute

Three implementations, selected by working-set size, as set out in `00_ARCHITECTURE.md` §2.3.

**graphology + graphology-metrics** in a browser Web Worker, up to 20k nodes. This tier exists
so the metric panel updates as the analyst moves the timeline brush. A server round-trip on
every brush change would make the interaction unusable no matter how fast the server is.

**rustworkx** (Apache-2.0) in the Conduit's compute worker, up to roughly 2M nodes. Rust core,
Python API, and considerably faster than NetworkX on exactly the algorithms required here.
NetworkX remains useful as a reference implementation for the conformance fixtures.

**GraphFrames on Spark**, or HugeGraph Vermeer, above that. Batch only; results are written back
as node properties with a computation timestamp and the algorithm version.

All three must agree. The conformance suite runs a fixture graph of about 5,000 nodes through
every tier and asserts identical output for degree, betweenness, clustering coefficient, Louvain
communities (Leiden is unavailable on either compute tier — `06_DECISIONS.md` ADR-029) and the
Clique Metric, within a stated numerical tolerance for the iterative algorithms — measured, not
assumed: `rel=1e-9` for the exact metrics, `rel=1e-4` for the iterative ones (ADR-028's own
addendum). A metric that changes value when the working set crosses a size boundary destroys
analyst trust the first time someone notices, and they will notice.

## 4. Model serving

```
Conduit ──► LiteLLM proxy ──┬──► Ollama            (local-lite: LLM + VLM, quantised)
                            ├──► vLLM              (cluster: LLM + VLM, GPU)
                            ├──► faster-whisper    (ASR, both profiles)
                            └──► text-embeddings   (embeddings, both profiles)
Conduit ──► ner (Stanza)                            (the fast recogniser, called directly
                                                     at OSPREY_RECOGNISER_URL, not through LiteLLM)
```

LiteLLM (MIT core, self-hostable, runs air-gapped) presents one OpenAI-compatible endpoint.
Everything above it speaks one protocol. Routing, fallback, per-team budgets and rate limits are
`litellm-config.yaml`.
As built (ADR-135 Amendment 3): limits are per engine, set in *Admin › Models* and held on each
hosted engine's own gateway key, never on a model entry (whose `rpm`/`tpm` the gateway does not
enforce, measured); every hosted entry is priced a unit a token, so a budget is in tokens. Per-team
limits are a further amendment's, now that teams are built (ADR-145 Amendment 5).

The example below shows the shape. A deployment's rendered `litellm.yaml` carries its own
`models.extraction` (`qwen2.5:7b-instruct` by default, the 14b the other choice, each pinned by
digest, served with `num_ctx` 32,768), `models.vision`, `models.transcription` and
`models.embedding` (ADR-095).

```yaml
model_list:
  - model_name: extract-text          # logical name used in code — never a vendor name
    litellm_params:
      model: ollama/qwen2.5:14b-instruct
      api_base: http://ollama:11434
  - model_name: extract-vision
    litellm_params:
      model: ollama/qwen2-vl:7b
      api_base: http://ollama:11434
  - model_name: embed
    litellm_params:
      model: ollama/bge-m3
      api_base: http://ollama:11434

router_settings:
  fallbacks: [{extract-text: [extract-text-large]}]
  num_retries: 2
  timeout: 120
```

**Code never names a model.** It names a role: `extract-text`, `extract-vision`, `transcribe`,
`embed`, `summarise`. The model behind a role is chosen on the setup harness's *Models* screen from
the pinned list and rendered into the table (ADR-095), which is the flexibility requirement satisfied
concretely rather than aspirationally.

**Egress is default-denied.** The model gateway is the only component permitted to reach a
network outside the deployment, and in the default configuration it is not permitted either. A
deployment that wants a hosted model enables it deliberately, per role, with the handling codes
that may be sent to it declared explicitly. An extraction request carrying `OFFICIAL-SENSITIVE`
material must not be able to reach a hosted endpoint by a routing accident.

**As built (13 October 2026, ADR-114 Amendments 6 and 7):** a hosted model is the client's own provider,
used for a role only for material whose handling code is sendable (`services/api/model_routing.py`,
material with no handling given never sent); and the rendered deployment's containers sit on an
internal network with no route out, the model gateway joining the `egress` network only when a
provider is named.

**As built (1 November 2026, ADR-136):** a second condition, per dataset. Material reaches a hosted
engine only when its handling code is sendable **and** every dataset it comes from allows that engine:
egress `none` (every dataset's setting until an administrator changes it, those made before ADR-136
included), `contracted` (only a provider marked `privacy_contract: true`) or `any`. Material whose
datasets are not given or not found is `none`. Each caller names the datasets on its request (Ask the
case: the case's; a Document: its own; an extraction in a case: the case's), and the routing reads
their egress from the `datasets` table (`model_routing.dataset_refusal`). A case's analyst layer
reads as the strictest of what its case otherwise reads, under that dataset's name
(`datasets.as_its_case`; ADR-136 Amendment 1, `01_DOMAIN_MODEL.md` §2.2a); a
composite made by the migration or a seed starts at the strictest of its members'
(`datasets.compose_for_case`), so a migrated case may send exactly what it sent before.

## 5. Supporting services

| Service | Choice | Licence | Role |
| --- | --- | --- | --- |
| Object store | SeaweedFS (`chrislusf/seaweedfs:4.48`) | Apache-2.0, run unmodified as a separate service | Original documents, staged Parquet, tiles |
| Search index | OpenSearch | Apache-2.0 | Full text, embeddings, JanusGraph mixed index |
| Cache and queue | Valkey | BSD-3 | Working set, session, cache, local queue |
| Cluster queue | NATS JetStream | Apache-2.0 | Job distribution on the cluster profile |
| Identity | Keycloak | Apache-2.0 | OIDC, roles, clearance claims |
| Relational store | PostgreSQL | PostgreSQL Licence | Investigations, judgements, audit, users, jobs; datasets, composites' members and what each case reads (`datasets`, `composite_members`, `investigation_datasets`, ADR-099 Amendments 12 and 13); questions to the model (`case_questions`, ADR-098); link-type proposals and the overlay (ADR-090); saved patterns, watches, alerts and Studio recipes |
| Recogniser | Stanza 1.10.1, in the `ner` sidecar | Apache-2.0 | The fast named-entity pass, CPU (ADR-098) |
| Tiles | PMTiles / TileServer GL | BSD-3 / MIT | Offline basemaps |
| Observability | OpenTelemetry + Prometheus + Loki | Apache-2.0 | |

The object store the install runs is SeaweedFS (Apache-2.0), run unmodified in its own container
(`harness/render.py`, the `objectstore` service). It replaced MinIO (AGPL-3.0) under ADR-114
Amendment 9, because MinIO's public images were withdrawn; the adapter surface was small —
everything goes through an S3-compatible client either way, and the MediaStore conformance suite
proved the change. The image's licence and its place in the licence register are in
`spec/LICENCE_REGISTER.yaml` (row B3).

PostgreSQL rather than the graph store for investigations, judgements and audit. Relational data
belongs in a relational store, the audit stream needs a different durability and retention
story than the graph, and keeping the graph store free of platform metadata is what keeps it
swappable.

## 6. The conformance suites

`tests/conformance/` is the enforcement mechanism for the entire swap-boundary claim. Without
it, "swappable" is a slide, not a property.

Each port has a suite that runs against every adapter in CI, on the same fixture dataset.

**GraphPort suite** — write and read back every ontology type; expand at depth 1–4; k-shortest
paths; pattern match; temporal filtering on a vertex-centric index; access filter with three
principals of differing clearance; assert that an unauthorised principal cannot detect a
filtered node's existence via path length, degree count or aggregate bucket; transaction
rollback; schema migration up and down. A dataset section modelled on the handling one (ADR-099):
another dataset's node and link match a graph where they never existed, through every read. Its
analyst-layer case (ADR-143 decision 3, `graph_port/test_analyst_layer.py`): links written into case
A's layer from a loaded node (to a drawn node, and to another loaded node) leave that node's degree,
degree by type, most-connected rank, type counts, `expand` neighbourhood and paths **unchanged under
case B** reading the same source, measured before and after the write; shown red by the same
measurements differing with A's layer added to B's read set.
`reaching` (ADR-133 Amendment 11): many subjects at once, the node of a type each reaches first
within N links (the fewest, then the smallest id), never the subject itself; a hidden node of the
type is no answer and a hidden node or link between joins nothing, and a reader's answer is the one
a store without the hidden elements gives; the same compiled queries for every chunk, the ids bound,
never in their text, and a node many subjects reach stepped from once a step, not once per subject. `edges_among` (ADR-098); `get_nodes` and `get_edges` (ADR-124), each leaving out a hidden, superseded, reverted, other-dataset or absent id identically, a link with any unreadable
end, and past one 1,000-id chunk; `type_counts` and `most_connected`, each checked right on
its own and unchanged once hidden, other-dataset and reverted neighbours are added beside it
(ADR-100); `busiest_links` and `link_structure`, the same way, the structure refused past its caps
with only what is seen counted (ADR-100 Amendments 4 and 5); `recent_loads` and `recently_confirmed`,
unchanged once hidden, other-dataset and reverted elements of the same loads, and a corrected
revision, are added (ADR-100 Amendment 6); a pinned node honoured on a chain, two who share two
contacts walked backwards and joined, in any drawing order, never resting on a hidden node or link
or another dataset's, and every counted node returned however many ways it matches (ADR-100
Amendment 7); `shared_contacts` counting only visible contacts over visible links, and B19's join
never resting on a hidden link (ADR-100 Amendment 8); reverting, correcting and re-writing one
of three nodes leaves the others listed (ADR-101).

**AnalyticsPort suite** — identical histogram, geobin and baseline results across adapters,
including edge cases: empty window, single-event window, window crossing a DST boundary, null
coordinates; `first_seen` (ADR-087), `list_events` paged with its total (ADR-089), `event_ids`
(ADR-089 Amendment 1) and `inherited` events (ADR-084 Amendment 2; since ADR-144 Amendment 1 the
Conduit always sends none, and the port still honours them). `alert_trend` over
`load_alert_facts` (ADR-134 decision 3): alerts per week or month, split by rule, typology,
severity or outcome, counted only for a reader in the alert's audience (its case; its owner, or
its owner's team when shared), within the reader's datasets, who may view every handling it rests
on — one hidden handling of several hides it — and never for an alert whose handlings are not
known; an alert kept twice counted once as it now is; bounded at 104 periods and 12 series,
refused whole, counted from what the reader sees. Both adapters run one predicate
(`adapters/analytics_duckdb/alert_facts.py`).
`event_frequency` (ADR-133 decision 1, stage (b)): for named subjects at either end of an event,
the most events and the largest total of a declared amount in any span of D days (ends included)
within the window, and the first event ever up to the window's end; an event to itself counted once;
an event the principal may not see adds nothing and is never a first, and a node reached only through
hidden events is absent — the access step in the query, as every read's. A span is exact to the microsecond
the store holds, at any length up to the 366 days allowed. Its declared amounts, and `account_activity`'s, are
read as ADR-133 Amendment 10 says: each rounded to 9 places and summed as a decimal (0.1 and 0.2 make 0.3) on
every adapter; one past 10^29, inf or nan is no amount, its event still counted; a total of 10^28 or more is
refused whole (`AmountTotalOutOfRange`), never wrapped or cut.
`account_activity` (ADR-133 decision 2, stage (c)): for named accounts at either end of an event,
the events and the total of a declared amount within the window (ends included) and in the D days
before its start, the first event in the window and the last before it however long before; an
event at the window's start is in the window; an event to itself counted once; an event the principal
may not see is not counted, totalled, first or last, and an account reached only through hidden
events is absent. What the AML templates "a dormant account reactivated" and "a sudden rise in
velocity" compare an account with.

**RecognisePort suite** (ADR-098) — a person, an organisation and a place found with their spans;
spans count characters, not bytes; an empty text has no entities and the recogniser names itself; a
text past the limit is refused, never read in part. (Mapping the recogniser's labels to ontology
types, and proposing nothing as accepted, is the Conduit's and is tested there.)

**MediaStore suite** (ADR-094) — a file put comes back whole; the same bytes get the same reference
and different bytes another; a reference says what kind of file it names; a reference never put, or
one this store does not make, is not found; a file held under a name the store does not make is
refused. A store that cannot be reached, does not answer, or fails the call is unavailable
(`MediaUnavailableError`, an `OSError`), on a read and on a write, never not found; a read in the
`interactive` profile of a hung store ends in about 10 s; the real store's own refusal of a key it
does not hold stays not found (ADR-094 Amendment 4, draft; `test_suite.py`'s live cases through the
proxy, and `test_unavailable.py`'s with no store).

**ComputePort suite** — identical metric values across all three tiers on the 5,000-node
fixture, within tolerance. Communities found from a graph's structure alone are those of its whole records,
on every tier, and a request names exactly one of the two (ADR-100 Amendment 5).

**ModelPort suite** — schema-constrained output validates against the ontology schema; a
deliberately malformed model response is rejected rather than partially parsed; the golden
extraction set meets the recorded precision and recall floor.

A component without a green suite is not a supported component, whatever its merits. Say so in
the documentation, because the failure mode otherwise is someone swapping in an untested adapter
in production and discovering the differences during an investigation.

> **The bulk loader's section (ADR-058 D1, D7, accepted in its Amendment 1;
> `tests/conformance/graph_port/test_bulk_loader.py`).** It was written before the adapter built the capability
> (rule 1) and proves: the same validation as
> `upsert_*`; one element and many give the same stored result; a pair already stored is handed back, not merged or
> dropped; `revert_load` removes exactly what the load wrote; and the count of ids stored twice is reported.

> **The create-only write's section (the owner's A12 ruling of 5 December 2026; `tests/conformance/graph_port/test_suite.py`'s
> `test_insert_nodes_*`).** Written before the adapter built it (rule 1). `GraphPort.insert_nodes` creates each node and
> never merges: a new id is created as written, at revision 1. An id already held refuses the whole call with
> `NodeIdHeld` and writes nothing of it, whatever holds the id: a node the writer can read, one above their clearance,
> one under a restricted code they do not hold, one in data their case does not read, a superseded node and a
> reverted one (an id names one node for good). So does one id given twice in a call. The refusal's words are the
> same whatever holds the id and name no id and no type (rule 3). The Conduit's stamping graph stamps and refuses as
> for `upsert_nodes` (a composite, a dataset the registry does not know, a marking above the ceiling), then calls
> the adapter's insert (`test_dataset_scope.py`'s `test_the_create_only_write_*`). The review queue's accept writes
> its finding through it (`03_CONDUIT_MIDDLEWARE.md` §3.6; `tests/extract/test_writer.py`).

> **The index feed's section (ADR-150 decisions 1 and 2; `tests/conformance/graph_port/test_index_outbox.py`).**
> The graph adapter also serves the narrower `IndexFeedSource` (`packages/ports/index_feed.py`), through which the
> search indexer alone reads. Its 13 cases, on real ArcadeDB, prove: every adapter write records the nodes it
> touched in the index outbox, in the write's own transaction, by event type (load, merge, new version,
> promotion, deletion); a rolled-back write records nothing; and the narrow read gives each node as stored, whole,
> or `None` for one that is not live. It is unfiltered by design, so it is a port apart from GraphPort, and no
> route may name it (`tests/services/search_index/test_index_feed_reach.py`); access is applied in the query to the
> index instead (ADR-149, `services/api/search_access.py`). One process at a time drains the outbox, under a lease
> in Valkey: the worker where the profile renders one (cluster, cloud-platform), and the Conduit's own lifespan,
> beside its job loop, where none is rendered (local-lite, Small; ADR-150 Amendment 4,
> `tests/services/search_index/test_conduit_feed_live.py`). A rebuild leaves the outbox alone, and the feed
> re-applies its rows after it.

## 7. Capacity guidance

Starting points, to be replaced by measurements from your own data.

| Profile | Graph | Events | Concurrent analysts | Shape |
| --- | --- | --- | --- | --- |
| `local-lite` | ≤ 5M nodes / 20M edges | ≤ 100M rows | 1–3 | One laptop, 16 GB RAM, 8 cores. Extraction on CPU is slow but works |
| `small` | ≤ 50M / 200M | ≤ 2B | ≤ 25 | 3 nodes, 64 GB each, one GPU |
| `cluster` | 500M+ / 2B+ | 50B+ | 250+ | Scylla 5+, JanusGraph 3+, ClickHouse 3+, GPU pool, Conduit autoscaled |

The dimension that actually breaks first is rarely the one people plan for. It is **working-set
projection latency under a high resolution-threshold change** — an analyst dragging τ across a
densely linked set of a million `SAME_AS` edges. Load-test that specific interaction before go-live.
