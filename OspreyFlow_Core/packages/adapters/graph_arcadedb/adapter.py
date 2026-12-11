"""`GraphArcadeDBAdapter` — full `GraphPort` over ArcadeDB.

Every read method injects the access filter into the traversal itself
(`access_filter.py`) — never fetches broadly and filters the result — so an
unauthorised principal's query runs the same code path, with the same
predicate, whether or not a hidden record exists.

Every write validates against the ontology before it touches the store
(`ontology/validation.py`) — a property's declared type, a required
property's presence, and an edge's declared endpoint types are all checked
here, on the write path, not left for a caller to have got right.

No read here counts what it left out: a figure for what the reader may not read points at it
(ADR-124 decision 1), so `Subgraph` has no such field.
"""

from __future__ import annotations

import asyncio
from collections.abc import Callable, Hashable, Iterable, Mapping, Sequence
from datetime import UTC, datetime
from typing import Any, Literal

from conduit_common.identity import new_edge_id, now_utc
from ontology.errors import OntologyError
from ontology.handling import (
    HandlingScheme,
    audience_of,
    audience_parts,
    merge_handling,
    readable_cited_documents,
)
from ontology.influencers import (
    connection_strength,
    dataset_evidence,
    parity_strength,
    share_rarity,
)
from ontology.pattern_where import check_pattern_conditions
from ontology.validation import validate_edge_endpoints, validate_properties
from ontology.weights import WeightRules, load_weight_history, load_weight_rules
from ports.graph import (
    RARITY_PAIR_CAP,
    AmbiguousElementId,
    BulkEdgeResult,
    DatasetFootprint,
    FindLimitExceeded,
    LinkCloned,
    NodeIdHeld,
    NodeSuggestions,
    NotPromotable,
    PromotionReverted,
    RarityTooLarge,
    RestoredElements,
    StoredLink,
    StoredNode,
    SubgraphTooLarge,
    SuggestOptions,
    check_reach,
)
from ports.index_feed import PendingIndex
from schemas.compute import LinkStructure, StructureEdge, StructureNode
from schemas.domain import (
    AuditStub,
    Edge,
    EdgeId,
    EdgeWrite,
    ExpandRequest,
    Grading,
    Handling,
    Interval,
    ListNodesPage,
    NeighbourhoodStats,
    Node,
    NodeId,
    NodeWrite,
    OntologySchema,
    Path,
    PathRequest,
    PatternQuery,
    Principal,
    PrincipalId,
    Provenance,
    RoutesAtLength,
    SchemaReport,
    Subgraph,
    TxId,
    WeightComponents,
)
from schemas.explore import (
    ConfirmedNode,
    LoadSummary,
    RankedLink,
    RankedLinks,
    RankedNode,
    RankedNodes,
    RecentLoads,
    RecentlyConfirmed,
    SharedContact,
    SharedContacts,
    TypeCounts,
)
from schemas.ingest import LinkPriorState, RowTemplate, StoreCommands, stored_digest
from schemas.mapconfig import GAZETTEER_ONLY_IDENTIFIERS
from schemas.merge import merge_datasets, merge_interval, merge_properties, merge_provenance
from schemas.strength import (
    SHARED_VALUE,
    ActiveInfluencer,
    AppliedInfluencer,
    InfluencerTrigger,
    LinkStrength,
    PairRarity,
    RarityMeasure,
    RarityResult,
    RarityScope,
    SharedAttribute,
    StrengthComposition,
)

from .access_filter import AccessFilter
from .builders import (
    REACH_RECORDS_PARAM,
    BusiestLinksBuilder,
    ExpandBuilder,
    FindByIdentifierBuilder,
    GetNodeBuilder,
    ListNodesBuilder,
    MatchBuilder,
    MostConnectedBuilder,
    NeighbourhoodStatsBuilder,
    PathBuilder,
    RoutesAtLengthBuilder,
    SearchNodesBuilder,
    SuggestLocationsBuilder,
    SuggestNodesBuilder,
    render_count_deleted_visible_gremlin,
    render_count_visible_gremlin,
    render_edges_among_gremlin,
    render_existing_ids_sql,
    render_field_record_id_lookup_sql,
    render_get_edges_gremlin,
    render_get_nodes_gremlin,
    render_items_by_load_gremlin,
    render_link_structure_gremlin,
    render_live_node_ids_sql,
    render_reach_step_gremlin,
    render_recent_loads_gremlin,
    render_recently_confirmed_gremlin,
    render_record_id_lookup_sql,
    render_shared_contacts_gremlin,
    render_type_counts_gremlin,
    suggestion_scope,
)
from .bulk import BulkEdgeLoader, BulkTransport, GremlinBulkTransport
from .client import ArcadeDBClient, ArcadeDBError
from .gremlin_literals import (
    groovy_identifier,
    groovy_string_list_literal,
    groovy_string_literal,
)
from .lookup import RECORD_ID as _RECORD_ID
from .lookup import unique_id_types, vertex_records
from .naming import (
    logical_type_name,
    physical_edge_labels,
    physical_type_name,
    set_edge_aliases,
)
from .schema import apply_schema as _apply_schema_ddl
from .schema import drop_schema as _drop_schema_ddl
from .serialization import (
    _indexed_property_names,
    drawn_records,
    edge_from_element_map,
    edge_write_to_properties,
    node_from_element_map,
    node_write_to_properties,
)
from .strength import (
    Attribute,
    Counts,
    Member,
    ShareTotals,
    pair_contributions,
    pair_score,
    render_attribute_neighbours,
    render_kind_counts,
    render_kind_holders,
    render_link_type_counts,
    render_rarity_members,
    render_records_at_ends,
    render_records_linked,
)
from .weight import compute_weight

#: Ids per query for `get_nodes` and `get_edges` (ADR-124 decision 6): one `IN` list stays a bounded
#: parameter however many ids a caller asks for.
_ID_CHUNK = 1000

#: Subjects per query for `reaching` (R254). A query already sent runs to its end in the store (the
#: HTTP command API has no cancel), so this bounds how much work a cancelled caller leaves running.
_REACH_CHUNK = 500

#: The type of what a drawn item cites (ADR-143 decision 4): the one type its batched read asks.
_DOCUMENT_TYPE = "Document"

#: What ArcadeDB calls a record: `#<bucket>:<position>`. Checked before one is put in a Gremlin
#: literal, though the store is what said it.


#: How many links `strip_provenance_references` reads at a time.
_STRIP_PAGE = 500


def _without_references(provenance: object, prefix: str) -> dict[str, Any] | None:
    """`provenance` with every source whose `document_id` starts with `prefix` removed, or `None`
    when none does (nothing to write). Only `sources` changes."""
    if not isinstance(provenance, dict):
        return None
    sources = provenance.get("sources")
    if not isinstance(sources, list):
        return None
    kept = [
        s
        for s in sources
        if not (isinstance(s, dict) and str(s.get("document_id", "")).startswith(prefix))
    ]
    if len(kept) == len(sources):
        return None
    return {**provenance, "sources": kept}


def _count(row: Any) -> int:
    """A Gremlin `count()`'s one result, as the client returns it (a map, or the bare number)."""
    if isinstance(row, dict):
        return int(row.get("result") or 0)
    return int(row or 0)


def _same_as_ends(edges: Sequence[EdgeWrite]) -> list[NodeId]:
    """Both ends of every `SAME_AS` among `edges`: a merge re-reads its nodes (ADR-150)."""
    return [end for e in edges if e.type == "SAME_AS" for end in (e.source, e.target)]


#: The search index feed's outbox (ADR-150 decision 1), a document type of its own.
INDEX_PENDING = "IndexPending"


def _utc_text(at: datetime | None) -> str:
    """The time a deleting write records (SE9): `at`, else now, as UTC ISO 8601 text. The property
    is schemaless (the store's schema statements are pinned), and the client sends JSON, so the
    time goes as text it can read back."""
    return (at or datetime.now(UTC)).astimezone(UTC).isoformat()


def _id_chunks(ids: Sequence[str], *, size: int = _ID_CHUNK) -> list[list[str]]:
    """`ids` without repeats, in the order given, in lists of at most `size` (`_ID_CHUNK` unless
    said). No ids give no lists, so an empty read sends no query. A bare `str` is refused: it is a
    sequence of characters, and `get_nodes("01ABC")` would look up five one-character ids."""
    if isinstance(ids, str):
        raise TypeError("ids must be a sequence of ids, not a single string")
    unique = list(dict.fromkeys(ids))
    return [unique[start : start + size] for start in range(0, len(unique), size)]


#: How many nodes sharing one identifier value `find_node(also=...)` reads to choose among. Two
#: Endpoints sharing a text with different kinds is the case it exists for. More than this many
#: visible nodes sharing one value is ordinary (each source keeps its own copy, rule 6), so the read
#: is one past it and a lookup that overflows without a match raises `FindLimitExceeded`.
FIND_WITH_ALSO_LIMIT = 50


class GraphArcadeDBAdapter:
    """`spec/00_ARCHITECTURE.md` §2.1. `dialects` is `{"gremlin"}` in Phase 1
    (ADR-003's amendment) — a second dialect adds a `render_<dialect>` to
    each builder in `builders.py`, not a change here."""

    dialects: frozenset[str] = frozenset({"gremlin"})

    def __init__(
        self,
        client: ArcadeDBClient,
        handling_scheme: HandlingScheme,
        *,
        weight_rules: WeightRules | None = None,
        bulk_transport: BulkTransport | None = None,
    ) -> None:
        self._client = client
        self._access = AccessFilter(handling_scheme)
        self._scheme = handling_scheme
        # The weights file is read once, here: every weight this adapter stores is computed under
        # this version's rules and records it (ADR-120 D3).
        self._weight_rules = weight_rules or load_weight_rules()
        # The bulk-load capability (`ports.graph.BulkGraphLoader`, ADR-058). The transport is
        # swappable so the loader's logic is testable without a store.
        self._bulk = BulkEdgeLoader(
            bulk_transport or GremlinBulkTransport(client),
            self._weight_rules,
            handling_scheme=handling_scheme,
        )
        self._schema: OntologySchema | None = None
        # In-memory only: a real migration runner persists applied versions
        # to survive a restart. Reverting to a version never applied in
        # this adapter's lifetime is out of scope for Phase 1.
        self._schema_history: dict[int, OntologySchema] = {}

    # --- transactions --------------------------------------------------

    async def begin_transaction(self) -> TxId:
        return await self._client.begin_transaction()

    async def commit_transaction(self, tx: TxId) -> None:
        await self._client.commit_transaction(tx)

    async def rollback_transaction(self, tx: TxId) -> None:
        await self._client.rollback_transaction(tx)

    async def aclose(self) -> None:
        """Stops the keep-alive of every transaction still open (ADR-127 Amendment 20) and closes
        the connections."""
        await self._client.aclose()

    # --- writes ----------------------------------------------------------

    def _require_schema(self) -> OntologySchema:
        if self._schema is None:
            raise OntologyError("no ontology schema has been applied — call apply_schema first")
        return self._schema

    async def _find_existing_node(
        self, node_id: NodeId, *, session_id: TxId, type_name: str | None = None
    ) -> dict[str, Any] | None:
        """Unfiltered by design — an internal lookup during a trusted write, the same as
        `supersede_node`'s own. A second `upsert_nodes` call for the same id
        (a re-ingested load; the same fixture seeded twice, `tests/conformance/graph_port/
        test_suite.py`'s own case for this) must find and update the existing node, never insert
        a duplicate that collides on the same declared `id` property."""
        found = await self._vertex_records(
            [node_id], tx=session_id, types=None if type_name is None else [type_name]
        )
        if node_id not in found:
            return None
        rid_lit = groovy_string_literal(found[node_id][0])
        results = await self._client.gremlin(f"g.V({rid_lit}).elementMap()", session_id=session_id)
        return results[0] if results else None

    async def insert_nodes(self, nodes: Sequence[NodeWrite], tx: TxId) -> list[NodeId]:
        """The create-only write (the port's docstring). The call's ids are looked up in this
        transaction through every vertex type's unique `id` index, the same unfiltered lookup
        `upsert_nodes` makes before it writes, so a node any reader holds (superseded or reverted
        included) is found; one found, or one id given twice, refuses the call before any write.
        Then `upsert_nodes` creates each. Two transactions inserting one id at once are left to
        the type's unique `id` index, which refuses the second at commit."""
        ids = [str(write.id) for write in nodes]
        if len(set(ids)) != len(ids) or await self._vertex_records(ids, tx=tx):
            raise NodeIdHeld
        return await self.upsert_nodes(nodes, tx)

    async def upsert_nodes(self, nodes: Sequence[NodeWrite], tx: TxId) -> list[NodeId]:
        """A real upsert, keyed on `write.id` — select-then-branch (`UPDATE ... WHERE id = :id`
        vs `INSERT INTO`), the same shape `upsert_edges` below already uses, not ArcadeDB's own
        `UPDATE ... UPSERT`: merging provenance and bumping `audit.revision` both need the
        existing row's own values *before* the write, so a preceding lookup is unavoidable either
        way, and branching on it explicitly reads the same as `upsert_edges`'s own `existing is
        not None` shape rather than a second, differently-shaped mechanism.

        **What merges, what does not — the same split `_merge_provenance`'s own docstring already
        states for edges.** `provenance` merges (`01_DOMAIN_MODEL.md` §7: every source row
        reference is retained; de-duplicated by `(document_id, locator)`), and `audit.revision`
        increments rather than resetting. The write's own `properties`/`handling`/`resolution`
        are the latest write's values (except that a write never lowers an asserted node:
        `schemas.merge`), not deep-merged field by field — the same "latest write
        wins" `upsert_edges` already applies to everything it does not name as cumulative, since
        there is no way to resolve two *conflicting* values for one ontology property without
        inventing a merge rule the ontology itself does not declare. Nothing is silently dropped
        by this: the one thing `01_DOMAIN_MODEL.md` requires never to shrink — the provenance
        list — never does.
        """
        schema = self._require_schema()
        ids: list[NodeId] = []
        # The call's ids resolved once, by SQL through every vertex type's unique `id` index
        # (ADR-124 Amendment 18), not only the types written: an id another type already holds is
        # refused below, never inserted beside it as a second vertex under one id (which no
        # per-type unique index could refuse). An id written earlier in this call is resolved
        # again, in its own type, since its record is new.
        known = await self._vertex_records([write.id for write in nodes], tx=tx)
        # Every write checked before the first is sent, so a refused call writes nothing: an id is
        # written as the type the store holds it in, and as one type throughout the call. The
        # refusal names neither type: the holder may be a node its writer cannot read (rule 3).
        typed = {node_id: stored for node_id, (_rid, stored) in known.items()}
        for write in nodes:
            entity_type = schema.entity_type(write.type)
            if entity_type is None:
                raise OntologyError(f"{write.type!r} is not a type in the active ontology")
            validate_properties(entity_type, write.properties)
            wanted = physical_type_name(write.type)
            if typed.setdefault(write.id, wanted) != wanted:
                raise OntologyError(
                    f"the id {write.id!r} is held by a node of another type: a node's type is not "
                    "changed by a write, and one id is never two nodes. If a generator or pipeline "
                    "moved this record to another type, give it an id of its own in that type "
                    "(an id names one node for good, reverted or not)"
                )
        written: set[str] = set()
        for write in nodes:
            entity_type = schema.entity_type(write.type)
            assert entity_type is not None  # checked above, before any write
            node_id = write.id
            if node_id in written:
                existing = await self._find_existing_node(
                    node_id, session_id=tx, type_name=physical_type_name(write.type)
                )
            elif node_id in known:
                rid_lit = groovy_string_literal(known[node_id][0])
                found = await self._client.gremlin(f"g.V({rid_lit}).elementMap()", session_id=tx)
                existing = found[0] if found else None
            else:
                existing = None
            written.add(node_id)
            # A reverted node is not merged into (ADR-127 Amendment 6): its body, marking and
            # datasets were taken back with its load, so none of them may carry into the write.
            # The write is a fresh create under the same id, which `UPDATE` below clears of
            # `reverted` because the new audit is `reverted = false`.
            replaces_reverted = existing is not None and existing.get("reverted") is True
            if existing is not None and not replaces_reverted:
                existing_audit = AuditStub.model_validate(existing["audit"])
                audit = existing_audit.model_copy(
                    update={
                        "revision": existing_audit.revision + 1,
                        "load_id": write.load_id,
                        "recipe_id": write.recipe_id,
                        "recipe_version": write.recipe_version,
                    }
                )
                merged_provenance = self._merge_provenance(
                    existing.get("provenance"), write.provenance
                )
                merged_properties = self._merge_properties(existing, write)
                merged_datasets = merge_datasets(existing.get("datasets"), write.datasets)
                merged_handling = self._merge_handling(existing, write.handling)
            else:
                audit = AuditStub(
                    created_at=write.created_at,
                    created_by=write.created_by,
                    load_id=write.load_id,
                    recipe_id=write.recipe_id,
                    recipe_version=write.recipe_version,
                    # Only `reverted` is cleared: a node superseded as well stays the old revision,
                    # so reads keep following its successor (the stored property is left as it is).
                    superseded_by=(
                        existing.get("superseded_by")
                        if existing is not None and replaces_reverted
                        else None
                    ),
                )
                merged_provenance = write.provenance
                merged_properties = write.properties
                merged_datasets = merge_datasets(None, write.datasets)
                merged_handling = write.handling

            merged_write = write.model_copy(
                update={
                    "properties": merged_properties,
                    "provenance": merged_provenance,
                    "datasets": merged_datasets,
                    "handling": merged_handling,
                }
            )
            props = node_write_to_properties(
                merged_write, node_id=node_id, audit=audit, entity_type=entity_type
            )
            type_name = groovy_identifier(physical_type_name(write.type))
            set_clause = ", ".join(f"{key} = :{key}" for key in props)
            if replaces_reverted:
                # A fresh create is no longer withdrawn (ADR-110 Amendment 6 point 3): the row came
                # back, and the snapshot's revert has nothing of its own left here.
                props["withdrawn_by_load"] = None
                # The record of the deletion goes with the flag (SE9): a live node carries none.
                props["reverted_at"] = None
                props["reverted_by"] = None
                set_clause = ", ".join(f"{key} = :{key}" for key in props)
            if existing is not None:  # live (merged above) or reverted (replaced whole)
                await self._client.sql(
                    f"UPDATE {type_name} SET {set_clause} WHERE id = :id",
                    params=props,
                    session_id=tx,
                )
            else:
                await self._client.sql(
                    f"INSERT INTO {type_name} SET {set_clause}", params=props, session_id=tx
                )
            ids.append(node_id)
        await self._index_pending(ids, tx)  # ADR-150 decision 1: a load
        return ids

    async def _find_existing_edge(
        self,
        type_name: str,
        source: NodeId,
        target: NodeId,
        *,
        directed: bool,
        audience: Hashable,
        session_id: TxId,
        source_rid: str | None = None,
    ) -> dict[str, Any] | None:
        """`01_DOMAIN_MODEL.md` §3: one summarised edge per pair per type.
        A second `upsert_edges` call for the same (type, source, target) —
        the same pair recurring in a later ingest load — must find and
        merge into this edge, never add a second one. A *reverted* edge is
        excluded: a later load touching the same pair starts a fresh edge
        rather than silently resurrecting retracted data by piling more
        occurrences onto it. A *superseded* edge is excluded too: its
        replacement is the pair's edge now (`supersede_edge` leaves the old
        one in place for citations), and a write merged into the old one
        would vanish from every ordinary read.

        **Only a link of the write's own audience** (ADR-102 Amendment 3): the same classification,
        handling code, set of datasets and, under a restricted code, units (`audience_of`). A link
        another audience can see is not this write's to merge into, however it matches by pair, or a
        reader of the first would see the link vanish and its path and degree move when a stricter
        write arrived, and a link restricted to one unit would carry another unit's row. The pair's
        links are all read and the one of this audience, if any, is returned. There is usually at
        most one, since writes of one audience merge, but `supersede_edge` can put a replacement
        beside a live link of its audience, so the choice is deterministic: the higher revision,
        then the later creation, then the greater id, never whichever the store returns first."""
        if source_rid is None:
            found = await self._vertex_records([source], tx=session_id)
            if source not in found:
                return None
            source_rid = found[source][0]
        src_lit = groovy_string_literal(source_rid)
        tgt_lit = groovy_string_literal(target)
        label_lit = groovy_string_literal(type_name)
        step = "outE" if directed else "bothE"
        other = "inV" if directed else "otherV"
        # From the source's record id (ADR-124 Amendment 18); the target is matched among the
        # source's own neighbours, which reads no other vertex.
        query = (
            f'g.V({src_lit}).{step}({label_lit}).has("reverted",false)'
            f'.hasNot("superseded_by").where({other}().has("id",{tgt_lit})).elementMap()'
        )
        results = await self._client.gremlin(query, session_id=session_id)
        same = [row for row in results if self._stored_audience(row) == audience]
        if not same:
            return None

        def newest(row: Mapping[str, Any]) -> tuple[int, datetime, str]:
            audit = AuditStub.model_validate(row["audit"])
            return (audit.revision, audit.created_at, str(row["id"]))

        return max(same, key=newest)

    async def _edge_id_taken(self, type_name: str, edge_id: EdgeId, *, session_id: TxId) -> bool:
        """Whether an edge of this type already holds `edge_id`, whatever its state. Edge `id` is
        UNIQUE per type (`schema.py`) and a reverted or superseded edge keeps its id, so this asks
        no `reverted` or `superseded_by` question. Asked of the type's unique `id` index by SQL, as
        `get_nodes` and `existing_node_ids` are, not by a traversal that may scan the type."""
        rows = await self._client.sql(
            render_existing_ids_sql(type_name), params={"ids": [edge_id]}, session_id=session_id
        )
        return bool(rows)

    def _stored_audience(self, row: Mapping[str, Any]) -> Hashable:
        """The audience of a stored link read back as an element map: the same key `audience_of`
        gives the write. A link with no datasets property has none."""
        datasets = row.get("datasets") or []
        return audience_parts(
            str(row.get("handling_classification")),
            str(row.get("handling_code")),
            [datasets] if isinstance(datasets, str) else [str(d) for d in datasets],
            str(row.get("originator")),
            str(row.get("owning_unit")),
            self._scheme,
        )

    async def _sum_occurrences(self, query: str, session_id: TxId) -> int:
        results = await self._client.gremlin(query, session_id=session_id)
        if not results:
            return 0
        return int(results[0].get("result") or 0)

    async def _corpus_edge_stats(
        self,
        type_name: str,
        source: NodeId,
        target: NodeId,
        *,
        session_id: TxId,
        corpus_total: int | None = None,
        ends: Mapping[str, tuple[str, str]] | None = None,
    ) -> tuple[int, int, int]:
        """Occurrences-weighted degree of `source` and `target` and the
        corpus-wide total for this edge type, *before* this write's own
        delta is added — `upsert_edges` adds that delta itself, since it is
        the one write not yet reflected in the store at the moment this
        query runs. Reverted and superseded edges are excluded
        throughout: retracted data must not still weigh on the corpus statistics live edges are
        scored against, and a superseded link's occurrences live on in its successor (ADR-120
        Amendment 5), so counting both would count them twice.

        `corpus_total`, when the caller already holds it, is used as it stands and the store is not
        asked: the total is a whole-corpus traversal, and `upsert_edges` reads it once per call and
        carries it forward rather than once per edge (ADR-056 Amendment 22)."""
        label_lit = groovy_string_literal(type_name)
        if ends is None:
            ends = await self._vertex_records([source, target], tx=session_id)

        async def degree(node_id: NodeId) -> int:
            if node_id not in ends:
                return 0
            rid_lit = groovy_string_literal(ends[node_id][0])
            return await self._sum_occurrences(
                f'g.V({rid_lit}).bothE({label_lit}).has("reverted",false)'
                '.hasNot("superseded_by").values("occurrences").sum()',
                session_id,
            )

        # Each end from its record id (ADR-124 Amendment 18), not a scan of the store by `id`.
        source_degree = await degree(source)
        target_degree = await degree(target)
        if corpus_total is not None:
            return source_degree, target_degree, corpus_total
        corpus_total = await self._sum_occurrences(
            # Reached from the vertices, each edge once through its source's out-list: a scan of the
            # type (`g.E()`) also counts the stray second records ArcadeDB sometimes stores, which
            # no traversal reaches (ADR-056 Amendment 19). It visits every vertex, so it costs a
            # vertex scan more than the edge scan did. A link that is reverted or superseded is not
            # counted, as no read returns it (ADR-120 Amendment 5).
            f'g.V().outE({label_lit}).has("reverted",false).hasNot("superseded_by")'
            '.values("occurrences").sum()',
            session_id,
        )
        return source_degree, target_degree, corpus_total

    @staticmethod
    def _merge_provenance(existing: object, incoming: Provenance) -> Provenance:
        """The merge rule is shared with the bulk path (`schemas.merge`, ADR-058 D5): the stored
        value arrives as a dict, so it is validated and handed to the shared rule."""
        return merge_provenance(Provenance.model_validate(existing) if existing else None, incoming)

    @staticmethod
    def _merge_properties(existing: dict[str, Any], write: NodeWrite | EdgeWrite) -> dict[str, Any]:
        """The shared rule (`schemas.merge.merge_properties`): the latest write's properties, unless
        it would lower an asserted element."""
        stored = existing.get("provenance")
        return merge_properties(
            existing.get("properties"),
            write.properties,
            existing_provenance=Provenance.model_validate(stored) if stored else None,
            incoming_provenance=write.provenance,
        )

    @staticmethod
    def _merge_interval(existing: object, incoming: Interval | None) -> Interval | None:
        return merge_interval(Interval.model_validate(existing) if existing else None, incoming)

    async def upsert_edges(self, edges: Sequence[EdgeWrite], tx: TxId) -> list[EdgeId]:
        schema = self._require_schema()
        ids: list[EdgeId] = []
        now = now_utc()
        # Read once per call, per type, then carried forward: the corpus total is a whole-corpus
        # traversal, and the only change it can see during this call is the call's own writes
        # (ADR-056 Amendment 22). Never kept between calls, since anything may write or revert then.
        corpus_totals: dict[str, int] = {}
        # Every end of the call's edges, by SQL through each vertex type's unique `id` index, once
        # (ADR-124 Amendment 18): the store is never scanned by `id` once per edge.
        ends = await self._edge_ends(edges, schema, tx=tx)
        for write in edges:
            edge_type = schema.edge_type(write.type)
            if edge_type is None:
                raise OntologyError(f"{write.type!r} is not a type in the active ontology")
            validate_properties(edge_type, write.properties)
            if write.writes < 1:
                raise OntologyError(
                    f"a write standing for {write.writes} writes: a link is the product of at "
                    "least one"
                )

            source_type = logical_type_name(ends[write.source][1]) if write.source in ends else None
            target_type = logical_type_name(ends[write.target][1]) if write.target in ends else None
            if source_type is None:
                raise OntologyError(f"edge source {write.source!r} does not exist")
            if target_type is None:
                raise OntologyError(f"edge target {write.target!r} does not exist")
            validate_edge_endpoints(edge_type, source_type=source_type, target_type=target_type)

            type_name = groovy_identifier(physical_type_name(write.type))
            existing = await self._find_existing_edge(
                type_name,
                write.source,
                write.target,
                directed=edge_type.directed,
                audience=audience_of(write.handling, write.datasets, self._scheme),
                session_id=tx,
                source_rid=ends[write.source][0],
            )

            if existing is not None:
                edge_id = str(existing["id"])
                merged_occurrences = int(existing.get("occurrences") or 1) + write.occurrences
                merged_interval = self._merge_interval(existing.get("interval"), write.interval)
                merged_provenance = self._merge_provenance(
                    existing.get("provenance"), write.provenance
                )
                merged_properties = self._merge_properties(existing, write)
                merged_datasets = merge_datasets(existing.get("datasets"), write.datasets)
                merged_handling = self._merge_handling(existing, write.handling)
                existing_audit = AuditStub.model_validate(existing["audit"])
                audit = existing_audit.model_copy(
                    update={
                        "revision": existing_audit.revision + write.writes,
                        "load_id": write.load_id,
                        "recipe_id": write.recipe_id,
                        "recipe_version": write.recipe_version,
                    }
                )
            else:
                # A write of a fixed id (`HOLDS`, a mention, a seeder's pair id) whose id a link of
                # another audience holds cannot create under it: edge `id` is UNIQUE. It is a link
                # of its own under a new id, which is what this call returns (ADR-102 Amendment 3).
                edge_id = write.id
                if await self._edge_id_taken(type_name, edge_id, session_id=tx):
                    edge_id = new_edge_id()
                merged_occurrences = write.occurrences
                merged_interval = write.interval
                merged_provenance = write.provenance
                merged_properties = write.properties
                merged_datasets = merge_datasets(None, write.datasets)
                merged_handling = write.handling
                audit = AuditStub(
                    created_at=write.created_at,
                    created_by=write.created_by,
                    revision=write.writes,
                    load_id=write.load_id,
                    recipe_id=write.recipe_id,
                    recipe_version=write.recipe_version,
                )

            weight, components = await self._weigh_edge(
                type_name,
                write,
                merged_occurrences=merged_occurrences,
                merged_interval=merged_interval,
                now=now,
                session_id=tx,
                corpus_total=corpus_totals.get(type_name),
                ends=ends,
            )
            # `corpus_total_occurrences` is the total with this write's delta in it, which is what
            # the store would answer for the next edge of this type once this one is written.
            corpus_totals[type_name] = components.corpus_total_occurrences
            merged_write = write.model_copy(
                update={
                    "properties": merged_properties,
                    "occurrences": merged_occurrences,
                    "interval": merged_interval,
                    "provenance": merged_provenance,
                    "datasets": merged_datasets,
                    "handling": merged_handling,
                }
            )
            props = edge_write_to_properties(
                merged_write,
                edge_id=edge_id,
                audit=audit,
                edge_type=edge_type,
                weight=weight,
                weight_components=components,
            )
            # Bound Gremlin/Groovy variable names are prefixed: TinkerPop
            # statically imports `T.id`/`T.label` as bare `id`/`label` in
            # this scripting context, so a parameter literally named `id`
            # silently resolves to that enum instead of the bound value.
            bound_params = {f"prop_{key}": value for key, value in props.items()}
            _date_keys = {"valid_from", "valid_to"}
            property_steps = "".join(
                f".property({key!r}, new Date(prop_{key}))"
                if key in _date_keys
                else f".property({key!r}, prop_{key})"
                for key in props
            )
            if existing is not None:
                # ADR-110 Amendment 18: its own type alone, never another type holding the id. The
                # link a traversal reached (`_find_existing_edge`), from its source's record id
                # through its own adjacency (ADR-124 Amendment 18): never by the type's `id` index,
                # which may hold a stray second record of the link that no traversal reaches
                # (ADR-056 Amendments 15, 16 and 19), where the merge would be written and read by
                # nothing; and never by `g.E().hasLabel(…).has("id", …)`, which scans every edge.
                step = "outE" if edge_type.directed else "bothE"
                command = (
                    f"g.V({groovy_string_literal(ends[write.source][0])})"
                    f".{step}({groovy_string_literal(type_name)})"
                    f'.has("id",{groovy_string_literal(edge_id)}){property_steps}'
                )
                await self._client.gremlin(command, params=bound_params, session_id=tx)
                if merged_interval is not None and merged_interval.valid_to is None:
                    # ADR-127 decision 11: a merge that leaves the span open writes no flattened
                    # `valid_to`, so the closed write's own would stay, a wrong end for the next
                    # reader. Removed by SQL on the type, through its unique `id` index, in the same
                    # transaction as the update above.
                    await self._client.sql(
                        f"UPDATE `{type_name}` REMOVE valid_to WHERE id = :id",
                        params={"id": edge_id},
                        session_id=tx,
                    )
            else:
                # From the ends' record ids (ADR-124 Amendment 18).
                command = (
                    f'g.V(src).as("__src").V(tgt).addE("{type_name}").from("__src"){property_steps}'
                )
                await self._client.gremlin(
                    command,
                    params={
                        "src": ends[write.source][0],
                        "tgt": ends[write.target][0],
                        **bound_params,
                    },
                    session_id=tx,
                )
            ids.append(edge_id)
        await self._index_pending(_same_as_ends(edges), tx)  # ADR-150 decision 1: a merge
        return ids

    async def bulk_load_edges(
        self,
        edges: Sequence[EdgeWrite],
        *,
        chunk_size: int = 500,
        progress: Callable[[int, int], None] | None = None,
    ) -> BulkEdgeResult:
        """`ports.graph.BulkGraphLoader` (ADR-058): the contract is stated there, the logic is
        `bulk.BulkEdgeLoader`'s. No `TxId`: it commits in chunks of its own."""
        result = await self._bulk.load(
            self._require_schema(), edges, chunk_size=chunk_size, progress=progress
        )
        # ADR-150 decision 1, a merge loaded in bulk: the chunks commit on their own, so the
        # outbox is written after them; a merge changes no document, and the drift check finds a
        # crash between the two.
        await self._index_pending(_same_as_ends(edges), None)
        return result

    async def _weigh_edge(
        self,
        type_name: str,
        write: EdgeWrite,
        *,
        merged_occurrences: int,
        merged_interval: Interval | None,
        now: datetime,
        session_id: TxId,
        corpus_total: int | None = None,
        ends: Mapping[str, tuple[str, str]] | None = None,
    ) -> tuple[float, WeightComponents]:
        """`01_DOMAIN_MODEL.md` §6.1. `merged_occurrences` already reflects
        this write; the corpus-wide degree/total queries do not yet, since
        the store has not been updated at the point they run — so this
        write's own delta (`write.occurrences`) is added to each below."""
        source_degree, target_degree, corpus_total = await self._corpus_edge_stats(
            type_name,
            write.source,
            write.target,
            session_id=session_id,
            corpus_total=corpus_total,
            ends=ends,
        )
        delta = write.occurrences
        # A link from a node to itself is read back twice from that node (`bothE`), so the stored
        # degree already counts a stored loop's occurrences twice and this write's must be added
        # twice too, as the bulk loader counts it (ADR-120 Amendment 4). The type's total counts
        # each edge once.
        self_loop = write.source == write.target
        degree_delta = 2 * delta if self_loop else delta
        components = WeightComponents(
            occurrences=merged_occurrences,
            corpus_pair_count=merged_occurrences,
            corpus_source_degree=source_degree + degree_delta,
            corpus_target_degree=target_degree + degree_delta,
            corpus_total_occurrences=corpus_total + delta,
            computed_at=now,
            parameter_set=self._weight_rules.parameter_set(write.type),
        )
        weight = compute_weight(
            components,
            edge_type=write.type,
            valid_to=merged_interval.valid_to if merged_interval else None,
            now=now,
            rules=self._weight_rules,
            self_loop=self_loop,
        )
        return weight, components

    # --- reads -----------------------------------------------------------

    async def _cited_for(
        self, records: Iterable[Mapping[str, Any]], principal: Principal
    ) -> frozenset[str]:
        """ADR-143 Amendment 8 items 2 to 4: the one batched read for a port read's answer. Of the
        documents the drawn elements among `records` cite, those `principal` may read now; each
        element of the answer is then read with this result. `records` are what this read sends,
        already past the access step. An answer that cites nothing, or one read in full or with
        its cited documents kept (a read written back, or one that fills the working set), makes
        no read; a read that fails keeps nothing (`readable_cited_documents`)."""
        return await readable_cited_documents(drawn_records(records), principal, self._documents)

    async def _documents(self, document_ids: list[str], principal: Principal) -> list[Node]:
        """The question drawing asks (ADR-143 decision 4), put by this adapter's own access step:
        of `document_ids`, the Documents `principal` reads (its handling and its case's datasets).
        `get_nodes`' own read, asked of the Document type alone: the record ids through its unique
        `id` index, then the access step. Sent even when no id resolved: an absent id costs what a
        hidden one costs."""
        found: dict[str, Node] = {}
        types = [
            t
            for t in await self._types_with_unique_id("vertex")
            if logical_type_name(t) == _DOCUMENT_TYPE
        ]
        for chunk in _id_chunks(document_ids):
            rids = await self._record_ids(types, chunk)
            query = render_get_nodes_gremlin(rids, self._access, principal)
            for record in await self._client.gremlin(query):
                node = node_from_element_map(record, principal)
                found[node.id] = node
        return list(found.values())

    async def get_node(
        self, node_id: NodeId, principal: Principal, *, include_superseded: bool = False
    ) -> Node | None:
        query = GetNodeBuilder(node_id, include_superseded=include_superseded).render_gremlin(
            self._access, principal
        )
        results = await self._client.gremlin(query)
        if not results:
            return None
        documents = await self._cited_for(results[:1], principal)
        return node_from_element_map(results[0], principal, documents)

    async def _types_with_unique_id(self, kind: str) -> list[str]:
        """The stored types of `kind` (`"vertex"` or `"edge"`) a lookup by id can ask, from the
        store itself on every call (ADR-124 Amendment 2): exactly those that carry a unique index
        on `id` alone. Not this process's applied ontology: a link type another process created
        since (a proposal's own storage type) would be left out, and its links would read as
        absent. A type without that index is not asked, since asking would scan it."""
        return await unique_id_types(self._client, kind)

    async def _record_ids(
        self, type_names: Sequence[str], ids: list[str], *, tx: TxId | None = None
    ) -> list[str]:
        """The record ids of the elements holding `ids`, over each stored type in `type_names`
        (ADR-124 decision 6). One SQL query per type, run together: a type's own unique `id` index
        answers it, which Gremlin's `has("id", within(...))` does not (it scans the store). The
        ids are bound as `:ids`. Nothing here is access-filtered and nothing leaves the adapter:
        the Gremlin step that follows is what applies the access step. Every type asked exists,
        so there is no missing type to read as no rows: any error is raised."""
        found = await asyncio.gather(
            *(
                self._client.sql(render_record_id_lookup_sql(t), params={"ids": ids}, session_id=tx)
                for t in type_names
            )
        )
        rids: list[str] = []
        for rows in found:
            for row in rows:
                rid = row.get("rid")
                if not isinstance(rid, str) or not _RECORD_ID.match(rid):
                    raise ValueError(f"not an ArcadeDB record id: {rid!r}")
                rids.append(rid)
        return rids

    async def _vertex_records(
        self,
        node_ids: Sequence[NodeId],
        *,
        tx: TxId | None,
        types: Sequence[str] | None = None,
    ) -> dict[str, tuple[str, str]]:
        """Each id's vertex as (record id, stored type), through the unique `id` index of each
        vertex type in `types`, or of every one (`lookup.vertex_records`, ADR-124 Amendment 18):
        the write path's lookups, never `g.V().has("id", …)`, which scanned every vertex once per
        item."""
        return await vertex_records(self._client, [str(i) for i in node_ids], tx=tx, types=types)

    async def _edge_ends(
        self, edges: Sequence[EdgeWrite], schema: OntologySchema, *, tx: TxId
    ) -> dict[str, tuple[str, str]]:
        """The ends of a call's edges, asked first of the types the ontology lets those edges join
        (ADR-124 Amendment 18), so a call costs one query per type its links can reach rather than
        one per type in the store. An end not found there is asked again of every type, so an end
        of a type the link does not allow is still found, and refused for its type, not reported
        missing; a type that joins anything (`*`) asks every type at once."""
        ids = [i for write in edges for i in (write.source, write.target)]
        joined: set[str] = set()
        anything = False
        for write in edges:
            edge_type = schema.edge_type(write.type)
            allowed = [] if edge_type is None else edge_type.from_types + edge_type.to_types
            if edge_type is None or "*" in allowed:
                anything = True
                break
            joined.update(physical_type_name(t) for t in allowed)
        types: set[str] | None = None if anything else joined
        ends = await self._vertex_records(
            ids, tx=tx, types=None if types is None else sorted(types)
        )
        missing = [i for i in ids if i not in ends]
        if missing and types is not None:
            ends.update(await self._vertex_records(missing, tx=tx))
        return ends

    async def get_nodes(self, node_ids: Sequence[NodeId], principal: Principal) -> list[Node]:
        records: list[dict[str, Any]] = []
        chunks = _id_chunks(node_ids)
        types = await self._types_with_unique_id("vertex") if chunks else []
        for chunk in chunks:
            rids = await self._record_ids(types, chunk)
            # Sent even when no id resolved: an absent id must cost what a hidden one costs.
            query = render_get_nodes_gremlin(rids, self._access, principal)
            records += await self._client.gremlin(query)
        documents = await self._cited_for(records, principal)
        found: dict[str, Node] = {}
        for record in records:
            node = node_from_element_map(record, principal, documents)
            found[node.id] = node
        return [found[node_id] for node_id in sorted(found)]

    async def count_visible(self, node_ids: Sequence[NodeId], principal: Principal) -> int:
        chunks = _id_chunks(node_ids)
        types = await self._types_with_unique_id("vertex") if chunks else []
        counted = 0
        for chunk in chunks:
            rids = await self._record_ids(types, chunk)
            # Sent even when no id resolved: an absent id must cost what a hidden one costs.
            query = render_count_visible_gremlin(rids, self._access, principal)
            results = await self._client.gremlin(query)
            counted += int(results[0].get("result") or 0) if results else 0
        return counted

    async def count_deleted_visible(self, node_ids: Sequence[NodeId], principal: Principal) -> int:
        counted = 0
        chunks = _id_chunks(node_ids)
        types = await self._types_with_unique_id("vertex") if chunks else []
        for chunk in chunks:
            rids = await self._record_ids(types, chunk)
            # Sent even when no id resolved: an absent id must cost what a hidden one costs.
            query = render_count_deleted_visible_gremlin(rids, self._access, principal)
            results = await self._client.gremlin(query)
            counted += int(results[0].get("result") or 0) if results else 0
        return counted

    async def existing_node_ids(self, node_ids: Sequence[NodeId]) -> set[NodeId]:
        found: set[NodeId] = set()
        chunks = _id_chunks(node_ids)
        types = await self._types_with_unique_id("vertex") if chunks else []
        for chunk in chunks:
            rows = await asyncio.gather(
                *(
                    self._client.sql(render_live_node_ids_sql(t), params={"ids": chunk})
                    for t in types
                )
            )
            found.update(str(row["id"]) for result in rows for row in result)
        return found

    async def get_edges(self, edge_ids: Sequence[EdgeId], principal: Principal) -> list[Edge]:
        records: list[dict[str, Any]] = []
        chunks = _id_chunks(edge_ids)
        types = await self._types_with_unique_id("edge") if chunks else []
        for chunk in chunks:
            rids = await self._record_ids(types, chunk)
            # Sent even when no id resolved, as above.
            query = render_get_edges_gremlin(rids, self._access, principal)
            records += await self._client.gremlin(query)
        documents = await self._cited_for(records, principal)
        found: dict[str, Edge] = {}
        for record in records:
            edge = edge_from_element_map(record, principal, documents)
            found[edge.id] = edge
        return [found[edge_id] for edge_id in sorted(found)]

    async def find_node(
        self,
        entity_type: str,
        identifier_field: str,
        value: str,
        principal: Principal,
        *,
        also: Mapping[str, str] | None = None,
    ) -> Node | None:
        # `also` names properties that are not stored top-level (an Endpoint's kind), so they
        # cannot be asked for in the query: the visible nodes sharing the value are read, one past
        # the bound, and the first carrying them is taken. One past, so that overflowing is
        # knowable: more than the bound read with no match is `FindLimitExceeded`, never `None`
        # (rule 2), since an unread node might match. Without `also`, one node is read.
        query = FindByIdentifierBuilder(
            entity_type, identifier_field, value, limit=FIND_WITH_ALSO_LIMIT + 1 if also else 1
        ).render_gremlin(self._access, principal)
        results = await self._client.gremlin(query)
        for element in results:
            node = node_from_element_map(element, principal)
            if all(str(node.properties.get(k)) == v for k, v in (also or {}).items()):
                # Only the node answered is read with its cited documents: one read for the call.
                documents = await self._cited_for([element], principal)
                return node_from_element_map(element, principal, documents)
        if also and len(results) > FIND_WITH_ALSO_LIMIT:
            raise FindLimitExceeded(entity_type, identifier_field, FIND_WITH_ALSO_LIMIT)
        return None

    async def search_nodes(
        self, query: str, principal: Principal, *, limit: int = 20
    ) -> list[Node]:
        schema = self._require_schema()
        # **Declared identifiers, plus every property the ontology marks `indexed: true`** —
        # round 13cd, and the second half is the fix.
        #
        # `identifiers:` is a list of *property names* for `Person` (`nino`), `Device` (`imei`),
        # `Location` (`postcode`) and `Organisation` (`org_ref`), and searching them works. For
        # `Endpoint` it is not: `01_DOMAIN_MODEL.md` declares `identifiers: [e164, handle, email,
        # imsi]`, which are identifier **kinds**, while the value always lives in
        # `value_normalised` and the kind in `endpoint_kind`. The two lists do not even agree —
        # `endpoint_kind`'s enum says `msisdn` where `identifiers` says `e164`.
        #
        # **Nothing in this repository has ever written an `e164` property**, checked directly, so
        # every ingested or seeded `Endpoint` was invisible to search: an analyst could load a
        # number and then not find it. Measured over the wire in REPORT-13bf — `POST /v1/search`
        # for `+441621926368` returned 0 hits after a load that demonstrably created it.
        #
        # `indexed: true` is the ontology's own statement that a property is one you look things
        # up by, which is exactly what an index is for, so it is the right second source rather
        # than a special case naming `Endpoint`. A new type gets searchable identifiers by
        # declaring them, with no change here.
        #
        # **A stated consequence, not an accident:** `Location.name` is also `indexed: true`, so
        # an exact search for a location's name now returns it. That is a legitimate hit rather
        # than a leak — the access filter below applies unchanged, and `suggest_locations` remains
        # the separate prefix-search route.
        searchable_fields = {
            field for entity in schema.entity_types for field in entity.identifiers
        }
        searchable_fields |= {
            prop.name
            for entity in schema.entity_types
            for prop in entity.properties
            if prop.indexed
        }
        identifier_fields = tuple(sorted(searchable_fields))
        if not identifier_fields:
            return []
        # ADR-124 Amendment 21: the candidates first, by SQL, then the match and the access step
        # in a traversal from them alone. `g.V().or(...)` read the whole store for each search.
        rids = await self._search_candidates(schema, identifier_fields, query, principal)
        found: dict[str, dict[str, Any]] = {}
        for chunk in _id_chunks(rids) or [[]]:
            builder = SearchNodesBuilder(
                identifier_fields, query, limit=limit, record_ids=tuple(chunk)
            )
            for row in await self._client.gremlin(builder.render_gremlin(self._access, principal)):
                found.setdefault(str(row.get("id")), row)
        records = list(found.values())[:limit]
        documents = await self._cited_for(records, principal)
        return [node_from_element_map(r, principal, documents) for r in records]

    async def _search_candidates(
        self,
        schema: OntologySchema,
        identifier_fields: tuple[str, ...],
        query: str,
        principal: Principal,
    ) -> list[str]:
        """`search_nodes`' candidates (ADR-124 Amendment 21): the record ids of every vertex that
        could match, one SQL query per stored vertex type and searchable field that type keeps at
        its top level (its identifiers and indexed properties, `_indexed_property_names`, which the
        write flattens; any other property stays inside `properties`, where `has(field, value)`
        never matched it), run together, the value bound. A field matched for no request reader
        (`GAZETTEER_ONLY_IDENTIFIERS`, ADR-147 Amendment 3) is not asked for one. A type the store
        does not hold (no unique `id` index, Amendment 2) is not asked. Nothing here is
        access-filtered, and the traversal from these records applies the match again, so a
        candidate the lookup over-finds is dropped there; the result is ordered, without repeats,
        so the chunks, and the round trips, depend only on how many vertices hold the value."""
        asked = set(identifier_fields)
        if principal.datasets is not None:
            asked -= set(GAZETTEER_ONLY_IDENTIFIERS)
        stored = set(await self._types_with_unique_id("vertex"))
        pairs = [
            (physical_type_name(entity.name), name)
            for entity in schema.entity_types
            if physical_type_name(entity.name) in stored
            for name in sorted(asked & _indexed_property_names(entity))
        ]
        found = await asyncio.gather(
            *(
                self._client.sql(
                    render_field_record_id_lookup_sql(type_name, name), params={"value": query}
                )
                for type_name, name in pairs
            )
        )
        rids: set[str] = set()
        for rows in found:
            for row in rows:
                rid = row.get("rid")
                if not isinstance(rid, str) or not _RECORD_ID.match(rid):
                    raise ValueError(f"not an ArcadeDB record id: {rid!r}")
                rids.add(rid)
        return sorted(rids)

    async def suggest_locations(
        self, name: str, principal: Principal, *, limit: int = 20
    ) -> list[Node]:
        builder = SuggestLocationsBuilder(name, limit=limit)
        results = await self._client.gremlin(builder.render_gremlin(self._access, principal))
        documents = await self._cited_for(results, principal)
        return [node_from_element_map(r, principal, documents) for r in results]

    async def suggest_nodes(
        self,
        prefix: str,
        principal: Principal,
        *,
        limit: int = 10,
        options: SuggestOptions | None = None,
    ) -> NodeSuggestions:
        if not prefix:
            raise ValueError("suggest_nodes needs a prefix: an empty one is a scan of every vertex")
        options = options or SuggestOptions()
        labels, fields = suggestion_scope(self._require_schema(), options.types)
        if not labels:
            return NodeSuggestions()
        builder = SuggestNodesBuilder(
            labels,
            fields,
            prefix,
            limit=limit,
            mode=options.mode,
            ignore_case=options.ignore_case,
        )
        results = await self._client.gremlin(builder.render_gremlin(self._access, principal))
        documents = await self._cited_for(results[:limit], principal)
        nodes = [node_from_element_map(r, principal, documents) for r in results]
        return NodeSuggestions(nodes=nodes[:limit], more=len(nodes) > limit)

    async def vault_subgraph(
        self, principal: Principal, *, max_nodes: int, max_edges: int
    ) -> Subgraph:
        """ADR-057 stage 3. Not implemented yet, on purpose: the port's conformance cases come first
        (`CLAUDE.md` rule 1), and this must fail loudly, never return an empty graph."""
        raise NotImplementedError(
            "vault_subgraph is ADR-057 stage 3; its conformance cases come first"
        )

    async def list_nodes(
        self,
        entity_type: str,
        principal: Principal,
        *,
        cursor: NodeId | None = None,
        limit: int = 500,
    ) -> ListNodesPage:
        builder = ListNodesBuilder(entity_type, cursor, limit)
        results = await self._client.gremlin(builder.render_gremlin(self._access, principal))
        documents = await self._cited_for(results, principal)
        nodes = [node_from_element_map(r, principal, documents) for r in results]
        # A short page is not itself proof of exhaustion (the port's own
        # docstring): only ask for one more than requested to know whether
        # a further page exists would need a second query, so instead the
        # correct signal is "this page came back full" — a page shorter
        # than `limit` cannot be followed by more of *this* entity type
        # under keyset-on-id ordering, since every remaining node's id is
        # necessarily greater than every id already returned.
        next_cursor = nodes[-1].id if len(nodes) == limit else None
        return ListNodesPage(nodes=nodes, next_cursor=next_cursor)

    async def expand(self, req: ExpandRequest, principal: Principal) -> Subgraph:
        builder = ExpandBuilder(req)
        seed_records = await self._client.gremlin(
            builder.render_seed_nodes_gremlin(self._access, principal)
        )
        node_records = await self._client.gremlin(
            builder.render_nodes_gremlin(self._access, principal)
        )
        edge_records = await self._client.gremlin(
            builder.render_edges_gremlin(self._access, principal)
        )
        documents = await self._cited_for([*seed_records, *node_records, *edge_records], principal)
        nodes_by_id = {
            r["id"]: node_from_element_map(r, principal, documents)
            for r in (*seed_records, *node_records)
        }
        return Subgraph(
            nodes=list(nodes_by_id.values()),
            edges=[edge_from_element_map(r, principal, documents) for r in edge_records],
        )

    async def reaching(
        self,
        node_ids: Sequence[NodeId],
        steps: int,
        target_type: str,
        principal: Principal,
    ) -> dict[NodeId, Node]:
        """R254: each chunk of `_REACH_CHUNK` ids is resolved to record ids through each vertex
        type's unique `id` index (as `get_nodes` is), then stepped outward `steps` times, one
        Gremlin query a step over the chunk's distinct frontier, with the record ids bound, never
        written into the text (`render_reach_step_gremlin`). Which subject reached which node is
        kept here: a subject is answered at the first step that reaches a node of `target_type`
        (nearest, then the smallest id), and a node it has already passed is not stepped from again
        for it, which is what a simple path is for the nearest. Every step's query is sent for
        every chunk, an empty frontier included, so the round trips depend on how many ids were
        asked and on `steps`, never on which of them the reader may see (rule 3). The queries go
        one after another, so a cancelled caller stops before the next; the one in flight runs to
        its end in the store. The nodes reached are read once, at the end, as the reader."""
        check_reach(node_ids, steps)
        chunks = _id_chunks(node_ids, size=_REACH_CHUNK)
        if not chunks:
            return {}
        types = await self._types_with_unique_id("vertex")
        label = physical_type_name(target_type)
        query = {
            (last, found): render_reach_step_gremlin(
                self._access, principal, target_type=target_type, last=last, any_record=found
            )
            for last in (True, False)
            for found in (True, False)
        }
        nearest: dict[NodeId, NodeId] = {}
        for chunk in chunks:
            asked = set(chunk)
            frontier = sorted(set(await self._record_ids(types, chunk)))
            at: dict[str, set[NodeId]] = {}  # frontier record id -> the subjects standing there
            passed: dict[NodeId, set[str]] = {}  # subject -> the record ids it has stood on
            for step in range(1, steps + 1):
                last = step == steps
                rows = await self._client.gremlin(
                    query[(last, bool(frontier))],
                    params={REACH_RECORDS_PARAM: frontier} if frontier else None,
                )
                found: dict[NodeId, NodeId] = {}
                onward: dict[str, set[NodeId]] = {}
                for row in rows:
                    here, there = str(row["u"]), str(row["v"])
                    if step == 1:
                        subject = str(row["w"])
                        if subject not in asked:
                            continue
                        passed.setdefault(subject, {here})
                        standing = {subject}
                    else:
                        standing = at.get(here, set())
                    for subject in standing:
                        if there in passed[subject]:
                            continue
                        if row["l"] == label:
                            reached = str(row["i"])
                            if subject not in found or reached < found[subject]:
                                found[subject] = reached
                        elif not last:
                            onward.setdefault(there, set()).add(subject)
                nearest.update(found)
                at = {}
                for there, standing in onward.items():
                    still = standing - found.keys()
                    if still:
                        at[there] = still
                        for subject in still:
                            passed[subject].add(there)
                frontier = sorted(at)
        named = await self.get_nodes(sorted(set(nearest.values())), principal)
        by_id = {n.id: n for n in named}
        return {s: by_id[t] for s, t in sorted(nearest.items()) if t in by_id}

    async def edges_among(
        self,
        node_ids: Sequence[str],
        principal: Principal,
        edge_types: list[str] | None = None,
    ) -> list[Edge]:
        """ADR-124 Amendment 20: each chunk of the ids is resolved to record ids through each vertex
        type's unique `id` index (as `get_nodes` is), the links leaving those records are read with
        the access step on both ends and the link, and a link is kept where its far end's id was
        asked for. Each link is reached from its own source alone, and each source record is in one
        chunk, so a link across two chunks is found once, with no merging by id: two links of
        different types may hold one id, and both are listed, as before. Every chunk's query is
        sent, so the round trips depend on how many ids were asked, never on which of them the
        reader may see (rule 3)."""
        if isinstance(node_ids, str):
            raise TypeError("node_ids must be a sequence of ids, not a single string")
        wanted = set(node_ids)
        if len(wanted) < 2:
            return []
        types = await self._types_with_unique_id("vertex")
        records: list[dict[str, Any]] = []
        for chunk in _id_chunks(sorted(wanted)):
            rids = await self._record_ids(types, chunk)
            query = render_edges_among_gremlin(rids, self._access, principal, edge_types)
            records += [row["e"] for row in await self._client.gremlin(query) if row["t"] in wanted]
        documents = await self._cited_for(records, principal)
        return [edge_from_element_map(record, principal, documents) for record in records]

    async def paths(self, req: PathRequest, principal: Principal) -> list[Path]:
        query = PathBuilder(req).render_gremlin(self._access, principal)
        if query is None:
            return []
        results = await self._client.gremlin(query)
        return await self._hydrate_paths([record["result"] for record in results], principal)

    async def paths_at_length(
        self,
        source: NodeId,
        target: NodeId,
        length: int,
        limit: int,
        principal: Principal,
        *,
        edge_types: list[str] | None = None,
    ) -> RoutesAtLength:
        builder = RoutesAtLengthBuilder(
            source, target, length, limit, tuple(edge_types) if edge_types is not None else None
        )
        query = builder.render_gremlin(self._access, principal)
        if query is None:
            return RoutesAtLength(length=length, paths=[], more=False)
        raw_paths: list[list[str]] = [r["result"] for r in await self._client.gremlin(query)]
        return RoutesAtLength(
            length=length,
            paths=await self._hydrate_paths(raw_paths[:limit], principal),
            more=len(raw_paths) > limit,
        )

    async def _hydrate_paths(self, raw_paths: list[list[str]], principal: Principal) -> list[Path]:
        """Each found path's alternating node and link ids, as full nodes and links."""
        if not raw_paths:
            return []

        # `06_DECISIONS.md` ADR-033: hydrate every distinct id across every found path in two
        # batch queries (nodes, edges), not per-path or per-step — bounded by k*max_hops, tiny
        # against the working-set scale every other builder here is sized for.
        all_node_ids = sorted({node_id for steps in raw_paths for node_id in steps[0::2]})
        all_edge_ids = sorted({edge_id for steps in raw_paths for edge_id in steps[1::2]})
        node_query = PathBuilder.render_hydrate_nodes_gremlin(all_node_ids, self._access, principal)
        node_results = await self._client.gremlin(node_query)
        edge_results: list[dict[str, Any]] = []
        if all_edge_ids:
            edge_query = PathBuilder.render_hydrate_edges_gremlin(
                all_node_ids, all_edge_ids, self._access, principal
            )
            edge_results = await self._client.gremlin(edge_query)
        # One read of the cited documents for every path of the answer.
        documents = await self._cited_for([*node_results, *edge_results], principal)
        nodes_by_id = {
            r["id"]: node_from_element_map(r, principal, documents) for r in node_results
        }
        edges_by_id: dict[EdgeId, Edge] = {
            r["id"]: edge_from_element_map(r, principal, documents) for r in edge_results
        }

        paths: list[Path] = []
        for steps in raw_paths:
            node_ids = steps[0::2]
            edge_ids = steps[1::2]
            paths.append(
                Path(
                    nodes=[nodes_by_id[i] for i in node_ids],
                    edges=[edges_by_id[i] for i in edge_ids],
                    length=len(edge_ids),
                )
            )
        return paths

    def _check_conditions(self, pattern: PatternQuery) -> None:
        """ADR-121: a condition the applied ontology refuses (an unindexed or `sensitivity: high`
        property, an unknown one) raises `PatternConditionRefused`, by name, before anything is
        compiled: the route checks first to tell the analyst, and this holds for every other caller
        of the port (a monitor, a typology rule) all the same."""
        if any(node.where for node in pattern.nodes):
            check_pattern_conditions(pattern, self._require_schema())

    async def match(self, pattern: PatternQuery, principal: Principal) -> Subgraph:
        self._check_conditions(pattern)
        query = MatchBuilder(pattern).render_gremlin(self._access, principal)
        results = await self._client.gremlin(query)
        # One element map per node, each once (`MatchBuilder._nodes_tail`).
        documents = await self._cited_for(results, principal)
        nodes = {
            node.id: node
            for node in (node_from_element_map(r, principal, documents) for r in results)
        }
        return Subgraph(nodes=list(nodes.values()), edges=[])

    async def match_count(
        self, pattern: PatternQuery, principal: Principal, *, ceiling: int
    ) -> int:
        self._check_conditions(pattern)
        query = MatchBuilder(pattern).render_count_gremlin(self._access, principal, ceiling=ceiling)
        results = await self._client.gremlin(query)
        if not results:
            return 0
        return int(results[0].get("result") or 0)

    async def neighbourhood_stats(
        self, node_id: NodeId, principal: Principal
    ) -> NeighbourhoodStats:
        query = NeighbourhoodStatsBuilder(node_id).render_gremlin(self._access, principal)
        results = await self._client.gremlin(query)
        raw_degree_by_type: dict[str, int] = results[0] if results else {}
        degree_by_type = {
            logical_type_name(label): count for label, count in raw_degree_by_type.items()
        }
        return NeighbourhoodStats(
            node_id=node_id,
            degree=sum(degree_by_type.values()),
            degree_by_type=degree_by_type,
        )

    async def dataset_footprints(
        self, dataset_ids: Sequence[str], principal: Principal
    ) -> dict[str, DatasetFootprint]:
        """`GraphPort.dataset_footprints`: per dataset, one query for its nodes and one for its
        links, each the access step (`gremlin_has_step`) with the dataset asked as the reader's
        datasets, a link's ends held to the handling axes alone, so a link from a loaded node
        counts. The counts and sums are the store's (`asString().length()`,
        `select("size_bytes")`)."""
        asked = sorted(set(dataset_ids))
        ends = self._access.gremlin_has_step(principal.model_copy(update={"datasets": None}))
        size = 'coalesce(unfold().values("properties").asString().length().sum(),constant(0))'
        pictures = (
            'coalesce(unfold().filter(values("properties").select("media_kind").is("image"))'
            '.values("properties").select("size_bytes").sum(),constant(0))'
        )

        async def one(dataset: str) -> DatasetFootprint:
            reader = principal.model_copy(update={"datasets": [dataset]})
            has = self._access.gremlin_has_step(reader)
            (nodes,) = await self._client.gremlin(
                f'g.V().{has}.fold().project("n","b","p")'
                f".by(count(local)).by({size}).by({pictures})"
            )
            (edges,) = await self._client.gremlin(
                f"g.E().{has}.where(outV().{ends}).where(inV().{ends})"
                f'.fold().project("n","b").by(count(local)).by({size})'
            )
            return DatasetFootprint(
                nodes=int(nodes["n"]), edges=int(edges["n"]),
                properties_bytes=int(nodes["b"]) + int(edges["b"]), picture_bytes=int(nodes["p"]),
            )  # fmt: skip

        found = await asyncio.gather(*(one(d) for d in asked))
        return dict(zip(asked, found, strict=True))

    async def dataset_items_by_load(
        self, dataset_id: str, principal: Principal
    ) -> dict[str | None, int]:
        """`GraphPort.dataset_items_by_load` (FC15): one query, `render_items_by_load_gremlin`; the
        empty key is what no load wrote. A load with nothing readable is in no group, so it is not
        answered."""
        rows = await self._client.gremlin(
            render_items_by_load_gremlin(self._access, principal, dataset_id)
        )
        found: dict[str | None, int] = {}
        for row in rows:
            for key, count in (row or {}).items():
                found[key if key != "" else None] = found.get(key if key != "" else None, 0) + int(
                    count
                )
        return found

    async def type_counts(self, principal: Principal) -> TypeCounts:
        nodes_query, edges_query = render_type_counts_gremlin(self._access, principal)
        return TypeCounts(
            nodes=_logical_counts(await self._client.gremlin(nodes_query)),
            edges=_logical_counts(await self._client.gremlin(edges_query)),
        )

    async def most_connected(
        self,
        principal: Principal,
        *,
        entity_type: str | None = None,
        limit: int = 10,
        offset: int = 0,
    ) -> RankedNodes:
        builder = MostConnectedBuilder(entity_type, limit, offset)
        totals = await self._client.gremlin(builder.render_total_gremlin(self._access, principal))
        rows = await self._client.gremlin(builder.render_page_gremlin(self._access, principal))
        documents = await self._cited_for([r["node"] for r in rows], principal)
        return RankedNodes(
            nodes=[
                RankedNode(
                    node=node_from_element_map(r["node"], principal, documents),
                    degree=int(r["degree"]),
                )
                for r in rows
            ],
            total=int(totals[0].get("result") or 0),
            offset=offset,
        )

    async def busiest_links(
        self,
        principal: Principal,
        *,
        edge_type: str | None = None,
        limit: int = 10,
        offset: int = 0,
        node_id: str | None = None,
    ) -> RankedLinks:
        builder = BusiestLinksBuilder(edge_type, limit, offset, node_id)
        totals = await self._client.gremlin(builder.render_total_gremlin(self._access, principal))
        rows = await self._client.gremlin(builder.render_page_gremlin(self._access, principal))
        documents = await self._cited_for(
            [r[part] for r in rows for part in ("edge", "source", "target")], principal
        )
        return RankedLinks(
            links=[
                RankedLink(
                    edge=edge_from_element_map(r["edge"], principal, documents),
                    source=node_from_element_map(r["source"], principal, documents),
                    target=node_from_element_map(r["target"], principal, documents),
                )
                for r in rows
            ],
            total=int(totals[0].get("result") or 0),
            offset=offset,
        )

    def _merge_handling(self, existing: dict[str, Any], incoming: Handling) -> Handling:
        """ADR-102: a write onto an element already stored never lowers its handling."""
        return merge_handling(Handling.model_validate(existing["handling"]), incoming, self._scheme)

    async def recent_loads(self, principal: Principal, *, limit: int = 10) -> RecentLoads:
        nodes_query, links_query = render_recent_loads_gremlin(self._access, principal)
        merged: dict[str, dict[str, Any]] = {}
        for kind, query in (("nodes", nodes_query), ("links", links_query)):
            rows = await self._client.gremlin(query)
            for load, held in (rows[0] if rows else {}).items():
                into = merged.setdefault(
                    load, {"nodes": 0, "links": 0, "latest": None, "recipe": "", "version": -1}
                )
                into[kind] = int(held["n"])
                latest = datetime.fromisoformat(str(held["latest"]))
                if into["latest"] is None or latest > into["latest"]:
                    into["latest"] = latest
                into["recipe"] = into["recipe"] or held.get("recipe") or ""
                if into["version"] in (None, -1):
                    into["version"] = held.get("version")
        loads = [
            LoadSummary(
                load_id=load or None,
                recipe_id=held["recipe"] or None,
                recipe_version=None if held["version"] in (None, -1) else int(held["version"]),
                nodes=held["nodes"],
                links=held["links"],
                latest=held["latest"],
            )
            for load, held in merged.items()
        ]
        loads.sort(key=lambda s: (-s.latest.timestamp(), s.load_id or ""))
        return RecentLoads(loads=loads[:limit], total=len(loads))

    async def recently_confirmed(
        self, principal: Principal, *, limit: int = 10
    ) -> RecentlyConfirmed:
        count_query, page_query = render_recently_confirmed_gremlin(
            self._access, principal, limit=limit
        )
        (counted,) = await self._client.gremlin(count_query)
        rows = await self._client.gremlin(page_query)
        documents = await self._cited_for([r["node"] for r in rows], principal)
        return RecentlyConfirmed(
            nodes=[
                ConfirmedNode(
                    node=node_from_element_map(r["node"], principal, documents),
                    confirmed_at=datetime.fromisoformat(str(r["at"])),
                    confirmed_by=str(r["by"]),
                )
                for r in rows
            ],
            total=int(counted.get("result") or 0),
        )

    async def shared_contacts(
        self,
        node_id: NodeId,
        principal: Principal,
        *,
        edge_type: str,
        min_shared: int = 2,
        limit: int = 10,
    ) -> SharedContacts:
        count_query, page_query = render_shared_contacts_gremlin(
            self._access,
            principal,
            node_id,
            edge_type=edge_type,
            min_shared=min_shared,
            limit=limit,
        )
        (counted,) = await self._client.gremlin(count_query)
        page = await self._client.gremlin(page_query)
        shared = {str(r["id"]): int(r["n"]) for r in page}
        contact_records = (
            await self._client.gremlin(
                f'g.V().has("id",within({groovy_string_list_literal(list(shared))}))'
                f".{self._access.gremlin_has_step(principal)}.elementMap()"
            )
            if shared
            else []
        )
        documents = await self._cited_for(contact_records, principal)
        nodes = {
            node.id: node
            for node in (node_from_element_map(r, principal, documents) for r in contact_records)
        }
        return SharedContacts(
            contacts=[
                SharedContact(node=nodes[i], shared=n) for i, n in shared.items() if i in nodes
            ],
            total=int(counted.get("result") or 0),
        )

    # --- connection strength and rarity (ADR-139) ---------------------------------------------

    async def _vertex_record_ids(self, ids: Sequence[str]) -> list[str]:
        """The record ids of the vertices holding `ids`, by each vertex type's unique `id` index
        (as `get_nodes` resolves them); nothing here is access-filtered, the Gremlin that follows
        is."""
        chunks = _id_chunks(ids)
        if not chunks:
            return []
        types = await self._types_with_unique_id("vertex")
        rids: list[str] = []
        for chunk in chunks:
            rids.extend(await self._record_ids(types, chunk))
        return rids

    def _rule_facts(self, edge: Edge) -> tuple[int | None, float | None]:
        """What is heavy for the link's type, or its fixed strength, under the version its weight
        was computed under (`parameter_set`), or the current version when it names none."""
        rules = self._weight_rules
        stamp = edge.weight_components.parameter_set if edge.weight_components else None
        if stamp:
            version = stamp.split("/", 1)[0]
            if version.isdigit():
                history = load_weight_history()
                if 1 <= int(version) <= len(history):
                    rules = history[int(version) - 1]
        _, rule = rules.rule_for(edge.type)
        return rule.heavy, rule.fixed

    async def connection_strengths(
        self,
        edge_ids: Sequence[EdgeId],
        principal: Principal,
        *,
        influencers: Sequence[ActiveInfluencer],
        composition: StrengthComposition = "standard",
    ) -> list[LinkStrength]:
        edges = await self.get_edges(edge_ids, principal)
        if not edges:
            return []
        evidence: dict[str, dict[str, str]] = {e.id: {} for e in edges}
        for active in influencers:
            trigger = active.influencer.trigger
            if not isinstance(trigger, InfluencerTrigger) or not active.influencer.enabled:
                continue
            relevant = [e for e in edges if e.type in active.influencer.link_types]
            if not relevant:
                continue
            ends = sorted({end for e in relevant for end in (e.source, e.target)})
            rids = await self._vertex_record_ids(ends)
            at_ends = {
                str(r["result"]) if isinstance(r, dict) else str(r)
                for r in await self._client.gremlin(
                    render_records_at_ends(rids, trigger, self._access, principal)
                )
            }
            linked = {
                str(r["id"]): {str(x) for x in r.get("r") or []}
                for r in await self._client.gremlin(
                    render_records_linked(rids, trigger, self._access, principal)
                )
            }
            for edge in relevant:
                if (
                    edge.source in at_ends
                    or edge.target in at_ends
                    or linked.get(edge.source, set()) & linked.get(edge.target, set())
                ):
                    evidence[edge.id][active.influencer.id] = trigger.entity_type
        readable = principal.datasets
        live = [a for a in influencers if a.influencer.enabled]

        def in_scope(edge: Edge) -> list[str | None]:
            """The datasets a link is read in: its own the reader may read (none: across the
            case)."""
            own = sorted(d for d in edge.datasets if readable is None or d in readable)
            return list(own) or [None]

        # Client parity's `n`: the visible links of each type, per dataset and across the case.
        type_counts: dict[str, dict[str | None, int]] = {}
        if composition == "client_parity":
            for edge_type in sorted({e.type for e in edges}):
                total_query, by_dataset_query = render_link_type_counts(
                    physical_edge_labels(edge_type), self._access, principal
                )
                (total,) = await self._client.gremlin(total_query)
                per: dict[str | None, int] = {None: _count(total)}
                for row in await self._client.gremlin(by_dataset_query):
                    if isinstance(row, dict) and "result" not in row:
                        per.update({str(k): int(v) for k, v in row.items()})
                type_counts[edge_type] = per
        found: list[LinkStrength] = []
        for edge in edges:
            heavy, fixed = self._rule_facts(edge)
            if composition == "client_parity":
                best: tuple[float, float, float, str | None, list[AppliedInfluencer]] | None = None
                for dataset in in_scope(edge):
                    term = share_rarity(1, type_counts[edge.type].get(dataset, 0))
                    seen = {
                        **evidence[edge.id],
                        **dataset_evidence(live, edge.type, dataset, readable),
                    }
                    raw, drawn, said = parity_strength(term, edge.type, live, seen)
                    if best is None or raw > best[0]:
                        best = (raw, drawn, term, dataset, said)
                assert best is not None
                raw, drawn, term, dataset, said = best
                found.append(
                    LinkStrength(
                        edge_id=edge.id, edge_type=edge.type, base_weight=edge.weight,
                        strength=drawn, parameter_set=(
                            edge.weight_components.parameter_set
                            if edge.weight_components else None
                        ),
                        heavy=heavy, fixed=fixed, occurrences=edge.occurrences,
                        last_seen=edge.interval.valid_to if edge.interval else None,
                        applied=said, composition="client_parity", rarity_term=term,
                        raw_sum=raw, dataset=dataset,
                    )
                )  # fmt: skip
                continue
            for dataset in in_scope(edge):
                for key, value in dataset_evidence(live, edge.type, dataset, readable).items():
                    evidence[edge.id].setdefault(key, value)
            strength, applied = connection_strength(
                edge.weight, edge.type, influencers, evidence[edge.id], self._weight_rules
            )
            found.append(
                LinkStrength(
                    edge_id=edge.id,
                    edge_type=edge.type,
                    base_weight=edge.weight,
                    strength=strength,
                    parameter_set=(
                        edge.weight_components.parameter_set if edge.weight_components else None
                    ),
                    heavy=heavy,
                    fixed=fixed,
                    occurrences=edge.occurrences,
                    last_seen=edge.interval.valid_to if edge.interval else None,
                    applied=applied,
                )
            )
        return found

    async def shared_attribute_rarity(
        self,
        node_ids: Sequence[NodeId],
        principal: Principal,
        *,
        scope: RarityScope = "dataset",
        pairs: Sequence[tuple[NodeId, NodeId]] = (),
        partners: Literal["among", "any"] = "among",
        exclude_types: Sequence[str] = ("Alert",),
        cap: int = RARITY_PAIR_CAP,
        measure: RarityMeasure = "share",
        influencers: Sequence[ActiveInfluencer] = (),
        composition: StrengthComposition = "standard",
    ) -> RarityResult:
        if composition == "client_parity":
            measure = "share"  # the client's sum is on their scale only with their measure
        asked = list(dict.fromkeys([*node_ids, *(x for p in pairs for x in p)]))
        rids = await self._vertex_record_ids(asked)
        members: dict[str, Member] = {}
        for row in await self._client.gremlin(
            render_rarity_members(rids, exclude_types, self._access, principal)
        ):
            members[str(row["id"])] = Member(
                id=str(row["id"]),
                label=str(row["l"]),
                datasets=frozenset(str(d) for d in row.get("ds") or []),
                attributes=frozenset(str(x) for x in row.get("nb") or []),
            )
        among = partners == "among"
        population = {i: members[i] for i in dict.fromkeys(node_ids) if i in members}
        # The attributes to read: any two of the population share (among), or every one any of
        # them holds (anyone of the kind), and those of the pairs asked for.
        wanted: set[str] = set()
        if among:
            seen: dict[tuple[str, str], int] = {}
            for m in population.values():
                for a in m.attributes:
                    seen[(a, m.label)] = seen.get((a, m.label), 0) + 1
            wanted |= {a for (a, _), n in seen.items() if n >= 2}
        else:
            wanted |= {a for m in population.values() for a in m.attributes}
        for u, v in pairs:
            if u in members and v in members:
                wanted |= members[u].attributes & members[v].attributes
        attributes: dict[str, Attribute] = {}
        attribute_rids = await self._vertex_record_ids(sorted(wanted))
        for row in await self._client.gremlin(
            render_attribute_neighbours(attribute_rids, self._access, principal)
        ):
            attributes[str(row["id"])] = Attribute(
                id=str(row["id"]),
                datasets=frozenset(str(d) for d in row.get("ds") or []),
                neighbours={
                    str(n["id"]): (str(n["l"]), frozenset(str(d) for d in n.get("ds") or []))
                    for n in row.get("nb") or []
                },
                label=str(row.get("l") or ""),
            )
        work = pair_contributions(population, attributes, among=among)
        if work > cap:
            raise RarityTooLarge(pairs=work, cap=cap)
        # The client's ΣN: every visible value of each kind a scored pair may share, with its
        # visible holders of the pair's kind, counted first and refused past the cap (rule 2).
        totals = ShareTotals()
        if measure == "share":
            kinds = sorted(
                {(shared_value.label, m.label) for m in members.values() for x in m.attributes
                 if (shared_value := attributes.get(x)) is not None}
            )  # fmt: skip
            queries = [render_kind_holders(k, h, self._access, principal) for k, h in kinds]
            steps = 0
            for count_query, _ in queries:
                (counted,) = await self._client.gremlin(count_query)
                steps += _count(counted)
            if work + steps > cap:
                raise RarityTooLarge(pairs=work + steps, cap=cap)
            for (attribute_kind, holder_kind), (_, holders_query) in zip(
                kinds, queries, strict=True
            ):
                for row in await self._client.gremlin(holders_query):
                    totals.add_value(
                        attribute_kind, holder_kind, [str(d) for d in row.get("ds") or []],
                        [[str(d) for d in h.get("ds") or []] for h in row.get("h") or []],
                    )  # fmt: skip
        counts = Counts()
        for kind in sorted({m.label for m in members.values()}):
            total_query, by_dataset_query = render_kind_counts(kind, self._access, principal)
            (total,) = await self._client.gremlin(total_query)
            by_dataset = await self._client.gremlin(by_dataset_query)
            per: dict[str | None, int] = {None: int(total.get("result") or 0)}
            for row in by_dataset:
                if isinstance(row, dict) and "result" not in row:
                    per.update({str(k): int(v) for k, v in row.items()})
            counts.by_kind[kind] = per
        per_dataset = scope == "dataset"
        readable = principal.datasets

        live = [a for a in influencers if a.influencer.enabled]

        def adds_for(u: str, v: str) -> Any:
            """Client parity's adds for a pair through a shared value, in one dataset (in
            `None`, across the case: any dataset both belong to and the reader may read)."""

            def evidenced(dataset: str | None) -> dict[str, str]:
                if dataset is not None:
                    return dataset_evidence(live, SHARED_VALUE, dataset, readable)
                found: dict[str, str] = {}
                for d in sorted(members[u].datasets & members[v].datasets):
                    for key, value in dataset_evidence(live, SHARED_VALUE, d, readable).items():
                        found.setdefault(key, value)
                return found

            return evidenced

        def score(
            u: str, v: str, *, with_adds: bool = False
        ) -> tuple[float | None, str | None, list[tuple[str, float]]]:
            if u not in members or v not in members:
                return None, None, []
            add_for = None
            if with_adds:
                evidenced = adds_for(u, v)

                def add_for(dataset: str | None) -> float:
                    return parity_strength(0.0, SHARED_VALUE, live, evidenced(dataset))[0]

            return pair_score(
                members[u], members[v], attributes, counts,
                per_dataset=per_dataset, readable=readable, measure=measure, totals=totals,
                add_for=add_for,
            )  # fmt: skip

        # Each entity's best pair: among the population, or with anyone of its kind.
        best: dict[str, tuple[float, str]] = {}
        for member in population.values():
            if among:
                others = {
                    o for a in member.attributes if a in attributes
                    for o in attributes[a].neighbours if o in population and o != member.id
                }  # fmt: skip
            else:
                others = {
                    o for a in member.attributes if a in attributes
                    for o, (label, _) in attributes[a].neighbours.items()
                    if label == member.label and o != member.id
                }  # fmt: skip
                missing = sorted(o for o in others if o not in members)
                if missing:
                    for row in await self._client.gremlin(
                        render_rarity_members(
                            await self._vertex_record_ids(missing), exclude_types,
                            self._access, principal,
                        )
                    ):  # fmt: skip
                        members[str(row["id"])] = Member(
                            id=str(row["id"]),
                            label=str(row["l"]),
                            datasets=frozenset(str(d) for d in row.get("ds") or []),
                            attributes=frozenset(str(x) for x in row.get("nb") or []),
                        )
            for other in sorted(others):
                value, _, _ = score(member.id, other)
                held = best.get(member.id)
                if value is not None and value > 0 and (held is None or value > held[0]):
                    best[member.id] = (value, other)
        node_values = {u: value for u, (value, _) in best.items()}
        explained = list(pairs)
        if not among:
            explained += [(u, other) for u, (_, other) in sorted(best.items())]
        attribute_nodes = {
            n.id: n
            for n in await self.get_nodes(
                sorted({a for u, v in explained if u in members and v in members
                        for a in members[u].attributes & members[v].attributes}),
                principal,
            )
        }  # fmt: skip
        parity = composition == "client_parity"
        results: list[PairRarity] = []
        for u, v in explained:
            value, dataset, parts = score(u, v, with_adds=parity)
            parity_raw = parity_drawn = None
            parity_applied: list[AppliedInfluencer] = []
            if parity and value is not None:
                parity_raw, parity_drawn, parity_applied = parity_strength(
                    value, SHARED_VALUE, live, adds_for(u, v)(dataset)
                )
            results.append(
                PairRarity(
                    a=u,
                    b=v,
                    score=value,
                    dataset=dataset,
                    shared=[
                        SharedAttribute(node=attribute_nodes[a], score=s)
                        for a, s in parts
                        if a in attribute_nodes
                    ],
                    parity_raw=parity_raw,
                    parity_strength=parity_drawn,
                    parity_applied=parity_applied,
                )
            )
        return RarityResult(
            scope=scope, node_values=node_values, pairs=results, measure=measure,
            composition=composition,
        )  # fmt: skip

    async def link_structure(
        self, principal: Principal, *, max_nodes: int, max_edges: int
    ) -> LinkStructure:
        queries = render_link_structure_gremlin(self._access, principal)
        (counted,) = await self._client.gremlin(queries["node_count"])
        nodes = int(counted.get("result") or 0)
        if nodes > max_nodes:
            raise SubgraphTooLarge(nodes=nodes, edges=None)
        (counted,) = await self._client.gremlin(queries["edge_count"])
        edges = int(counted.get("result") or 0)
        if edges > max_edges:
            raise SubgraphTooLarge(nodes=nodes, edges=edges)
        return LinkStructure(
            nodes=[
                StructureNode(id=str(r["id"]), type=logical_type_name(str(r["type"])))
                for r in await self._client.gremlin(queries["nodes"])
            ],
            edges=[
                StructureEdge(
                    id=str(r["id"]), source=str(r["s"]), target=str(r["t"]), weight=float(r["w"])
                )
                for r in await self._client.gremlin(queries["edges"])
            ],
        )

    # --- the database commands view (ADR-003 Amendment 2) --------------------

    #: What `upsert_nodes` sets on every node beside the type's own properties
    #: (`serialization.node_write_to_properties`), in its order.
    _NODE_KEYS_BEFORE = (
        "id", "handling_classification", "handling_code", "owning_unit", "originator", "reverted",
        "datasets",
    )  # fmt: skip
    _NODE_KEYS_AFTER = ("properties", "provenance", "handling", "resolution", "audit")
    #: And on every link beside its own (`serialization.edge_write_to_properties`).
    _EDGE_KEYS = (
        "id", "source", "target", "handling_classification", "handling_code", "owning_unit",
        "originator", "reverted", "datasets", "properties", "occurrences", "weight",
        "weight_components", "provenance", "handling", "audit",
    )  # fmt: skip

    def describe_load(self, template: RowTemplate) -> StoreCommands:
        """The commands `upsert_nodes` and `upsert_edges` send for one row of `template`, as they
        build them: an item is written by ArcadeDB SQL, a new one by `INSERT` and one already held
        by `UPDATE` on its id; a link by a Gremlin `addE` between its two ends. Every value is a
        named parameter (`:name` in SQL, `prop_name` in Gremlin), never a row's value, and a column
        a property is bound to is not named. Read-only and pure: nothing is sent (ADR-003
        Amendment 2)."""
        lines: list[str] = []
        for entity in template.entities:
            type_name = groovy_identifier(physical_type_name(entity.type))
            keys = [*self._NODE_KEYS_BEFORE, *sorted(entity.properties), *self._NODE_KEYS_AFTER]
            set_clause = ", ".join(f"{key} = :{key}" for key in keys)
            lines += [
                f"-- {entity.type} “{entity.ref}”: a new record, or the one already held, by id",
                f"INSERT INTO {type_name} SET {set_clause}",
                f"UPDATE {type_name} SET {set_clause} WHERE id = :id",
                "",
            ]
        for edge in template.edges:
            type_name = groovy_identifier(physical_type_name(edge.type))
            keys = [*self._EDGE_KEYS[:9], *sorted(edge.properties), *self._EDGE_KEYS[9:]]
            steps = "".join(f".property({key!r}, prop_{key})" for key in keys)
            lines += [
                f"// {edge.type} from “{edge.from_ref}” to “{edge.to_ref}”",
                f'g.V(src).as("__src").V(tgt).addE("{type_name}").from("__src"){steps}',
                "",
            ]
        return StoreCommands(
            language="ArcadeDB SQL for items, Gremlin for links", text="\n".join(lines).rstrip()
        )

    # --- schema ------------------------------------------------------------

    async def apply_schema(self, schema: OntologySchema) -> SchemaReport:
        report = await _apply_schema_ddl(self._client, schema)
        self.use_schema(schema)
        return report

    def use_schema(self, schema: OntologySchema) -> None:
        """Takes `schema` in memory only, as `apply_schema` leaves the adapter, and sends the store
        nothing: no DDL, no backfill. For a read-only caller (the seed's `--check`) that needs to
        read a type and resolve a link's stored name without writing to the deployment."""
        # ADR-090 Amendment 1: the old names a type answers to, and each proposal's own storage
        # label (its links read as the name it is an alias of).
        aliases: dict[str, list[str]] = {t.name: list(t.aliases) for t in schema.edge_types}
        for storage, logical in schema.storage_aliases.items():
            aliases.setdefault(logical, []).append(storage)
        set_edge_aliases(aliases)
        self._schema = schema
        self._schema_history[schema.version] = schema

    async def revert_schema(self, to_version: int) -> SchemaReport:
        target = self._schema_history.get(to_version)
        if target is None:
            raise OntologyError(
                f"cannot revert to version {to_version}: no schema at that version has been "
                "applied in this adapter's lifetime"
            )
        current = self._require_schema()
        stale_entities = {e.name for e in current.entity_types} - {
            e.name for e in target.entity_types
        }
        stale_edges = {e.name for e in current.edge_types} - {e.name for e in target.edge_types}
        if stale_entities or stale_edges:
            partial = OntologySchema(
                version=current.version,
                entity_types=[e for e in current.entity_types if e.name in stale_entities],
                edge_types=[e for e in current.edge_types if e.name in stale_edges],
            )
            await _drop_schema_ddl(self._client, partial)

        report = await _apply_schema_ddl(self._client, target)
        self._schema = target
        return report

    # --- the search index feed (ADR-150) --------------------------------------

    async def _index_pending(self, node_ids: Sequence[NodeId], tx: TxId | None) -> None:
        """Records `node_ids` in the outbox, in the write's own transaction (`tx`), so the write and
        its record commit or roll back together. A node recorded twice is read twice; the indexer's
        writes are idempotent."""
        for chunk in _id_chunks([str(i) for i in node_ids]):
            await self._client.sql(
                f"INSERT INTO {INDEX_PENDING} CONTENT :rows",
                params={"rows": [{"node_id": node_id} for node_id in chunk]},
                session_id=tx,
            )

    async def pending_index(self, limit: int) -> list[PendingIndex]:
        rows = await self._client.sql(
            f"SELECT @rid AS ref, node_id FROM {INDEX_PENDING} ORDER BY @rid LIMIT :limit",
            params={"limit": int(limit)},
        )
        return [PendingIndex(ref=str(r["ref"]), node_id=str(r["node_id"])) for r in rows]

    async def clear_pending_index(self, refs: Sequence[str]) -> None:
        for chunk in _id_chunks(list(refs)):
            for ref in chunk:
                if not _RECORD_ID.match(ref):
                    raise ValueError(f"not an ArcadeDB record id: {ref!r}")
            refs_literal = ", ".join(chunk)
            await self._client.sql(f"DELETE FROM {INDEX_PENDING} WHERE @rid IN [{refs_literal}]")

    async def nodes_for_index(self, node_ids: Sequence[NodeId]) -> dict[NodeId, Node | None]:
        """`IndexFeedSource.nodes_for_index`: unfiltered by design, for the indexer alone (ADR-150
        decision 2). No access step and no reader: the document carries the node's own marking and
        the query side filters by it. A node not live (reverted, withdrawn, superseded) or absent is
        None."""
        found: dict[NodeId, Node | None] = {str(i): None for i in node_ids}
        chunks = _id_chunks(list(found))
        types = await self._types_with_unique_id("vertex") if chunks else []
        for chunk in chunks:
            rids = await self._record_ids(types, chunk)
            if not rids:
                continue
            for record in await self._client.gremlin(
                f"g.V({groovy_string_list_literal(rids)}).elementMap()"
            ):
                if record.get("reverted") is True or record.get("superseded_by"):
                    continue
                node = node_from_element_map(record)
                found[node.id] = node
        return found

    async def live_node_ids(self, *, after: NodeId | None, limit: int) -> list[NodeId]:
        """`IndexFeedSource.live_node_ids`: every live node's id after `after`, in id order, over
        every vertex type, each through its own `id` index."""
        types = await self._types_with_unique_id("vertex")
        where = "(reverted IS NULL OR reverted = false) AND superseded_by IS NULL"
        if after is not None:
            where += " AND id > :cursor"
        pages = await asyncio.gather(
            *(
                self._client.sql(
                    f"SELECT id FROM `{groovy_identifier(t)}` WHERE {where} "
                    "ORDER BY id LIMIT :limit",
                    params={"cursor": after, "limit": int(limit)},
                )
                for t in types
            )
        )
        return sorted(str(r["id"]) for rows in pages for r in rows)[:limit]

    # --- revert ------------------------------------------------------------

    async def revert_elements(
        self,
        node_ids: Sequence[NodeId],
        edge_ids: Sequence[EdgeId],
        tx: TxId,
        *,
        by: PrincipalId | None = None,
        at: datetime | None = None,
    ) -> None:
        # Resolved first, written after: an id two types of one kind hold cannot be told apart (a
        # load's record keeps no types), and the call is refused before any of it is written.
        # Nodes are looked up among the vertex types only and links among the edge types only, so
        # a node id that is also a link's id reverts the node alone. Each id is found through its
        # type's unique `id` index and set by SQL on that type, in chunks (`has("id", within(...))`
        # scans the store, and `g.E()` matches a link of any type). Setting the flag again on an
        # element is harmless, which is what lets a rerun repeat a chunk.
        plan = [
            *[("node", t, ids) for t, ids in await self._holders("vertex", node_ids, tx)],
            *[("link", t, ids) for t, ids in await self._holders("edge", edge_ids, tx)],
        ]
        # A revert clears `withdrawn_by_load` too (ADR-110 Amendment 6 point 3): reverting the load
        # that made an element takes it back for good, so the withdrawing refresh's later revert
        # cannot restore it.
        # The deletion's record (SE9, ADR-144 Amendment 7) is set by the one statement that sets the
        # flag, in this transaction: when and by whom, for the audit. Nothing reads it back.
        when = _utc_text(at)
        for _, type_name, ids in plan:
            await self._client.sql(
                f"UPDATE `{groovy_identifier(type_name)}` SET reverted = true, "
                "reverted_at = :at, reverted_by = :whom, withdrawn_by_load = null "
                "WHERE id IN :ids",
                params={"ids": ids, "at": when, "whom": by},
                session_id=tx,
            )
        await self._index_pending(  # ADR-150 decision 1: a deletion
            [i for kind, _, ids in plan if kind == "node" for i in ids], tx
        )

    async def withdraw_elements(
        self,
        node_ids: Sequence[NodeId],
        edge_ids: Sequence[EdgeId],
        load_id: str,
        tx: TxId,
        *,
        by: PrincipalId | None = None,
        at: datetime | None = None,
    ) -> None:
        # Resolved as a revert resolves (an ambiguous id refused before anything is written), and
        # only a live element is withdrawn: one already reverted is not this refresh's to restore.
        plan = [
            *[t_ids for t_ids in await self._holders("vertex", node_ids, tx)],
            *[t_ids for t_ids in await self._holders("edge", edge_ids, tx)],
        ]
        when = _utc_text(at)
        for type_name, ids in plan:
            await self._client.sql(
                f"UPDATE `{groovy_identifier(type_name)}` SET reverted = true, "
                "reverted_at = :at, reverted_by = :whom, withdrawn_by_load = :load "
                "WHERE id IN :ids AND reverted = false",
                params={"ids": ids, "load": load_id, "at": when, "whom": by},
                session_id=tx,
            )
        await self._index_pending(list(node_ids), tx)  # ADR-150 decision 1: a deletion

    async def promote_elements(
        self,
        node_ids: Sequence[NodeId],
        edge_ids: Sequence[EdgeId],
        dataset_id: str,
        load_id: str,
        tx: TxId,
    ) -> None:
        # Resolved and checked first, written after (all or nothing, ADR-143 decision 8): every id
        # must be held by exactly one type of its kind and be live, or nothing is written.
        wanted = len(set(node_ids)) + len(set(edge_ids))
        plan = [
            *(await self._holders("vertex", sorted(set(node_ids)), tx)),
            *(await self._holders("edge", sorted(set(edge_ids)), tx)),
        ]
        rows: list[tuple[str, dict[str, Any]]] = []
        for type_name, ids in plan:
            found = await self._client.sql(
                f"SELECT id, datasets, reverted, superseded_by, promoted_by_load FROM "
                f"`{groovy_identifier(type_name)}` WHERE id IN :ids",
                params={"ids": ids},
                session_id=tx,
            )
            rows += [(type_name, r) for r in found]
        # Live, and not promoted by another load already (one element, one promotion: a second
        # stamp would leave the first load's revert taking back nothing).
        live = [
            (t, r)
            for t, r in rows
            if r.get("reverted") is not True
            and not r.get("superseded_by")
            and not r.get("promoted_by_load")
        ]
        self._refuse_unless_all_live(wanted, len(live))
        for type_name, row in live:
            await self._client.sql(
                f"UPDATE `{groovy_identifier(type_name)}` SET datasets = :datasets, "
                "promoted_by_load = :load WHERE id = :id",
                params={
                    "id": row["id"],
                    "load": load_id,
                    "datasets": merge_datasets(row.get("datasets"), [dataset_id]),
                },
                session_id=tx,
            )
        await self._index_pending(list(node_ids), tx)  # ADR-150 decision 1: a promotion

    @staticmethod
    def _refuse_unless_all_live(wanted: int, live: int) -> None:
        """All or nothing (ADR-143 decision 8): refused before anything is written."""
        if live != wanted:
            raise NotPromotable(wanted - live)

    async def revert_promotion(self, load_id: str, dataset_id: str, tx: TxId) -> PromotionReverted:
        counts = {"vertex": 0, "edge": 0}
        for kind in counts:
            for type_name in await self._types_with_unique_id(kind):
                name = groovy_identifier(type_name)
                found = await self._client.sql(
                    f"SELECT id, datasets FROM `{name}` WHERE promoted_by_load = :load",
                    params={"load": load_id},
                    session_id=tx,
                )
                for row in found:
                    kept = sorted(set(row.get("datasets") or []) - {dataset_id})
                    await self._client.sql(
                        f"UPDATE `{name}` SET datasets = :datasets, promoted_by_load = null "
                        "WHERE id = :id",
                        params={"id": row["id"], "datasets": kept},
                        session_id=tx,
                    )
                if kind == "vertex":  # ADR-150 decision 1: a promotion taken back
                    await self._index_pending([str(r["id"]) for r in found], tx)
                counts[kind] += len(found)
        return PromotionReverted(nodes=counts["vertex"], edges=counts["edge"])

    async def withdraw_layer(
        self,
        dataset_id: str,
        withdrawal: str,
        tx: TxId,
        *,
        by: PrincipalId | None = None,
        at: datetime | None = None,
    ) -> PromotionReverted:
        # By the `datasets BY ITEM` index, then only an element wholly the layer's: one promoted
        # from it holds the source too and is left (Amendment 2 decision 1).
        counts = {"vertex": 0, "edge": 0}
        when = _utc_text(at)
        for kind in counts:
            for type_name in await self._types_with_unique_id(kind):
                name = groovy_identifier(type_name)
                found = await self._client.sql(
                    f"SELECT id, datasets FROM `{name}` WHERE datasets CONTAINS :ds "
                    "AND reverted = false",
                    params={"ds": dataset_id},
                    session_id=tx,
                )
                ids = [str(r["id"]) for r in found if list(r.get("datasets") or []) == [dataset_id]]
                for chunk in _id_chunks(ids):
                    await self._client.sql(
                        f"UPDATE `{name}` SET reverted = true, reverted_at = :at, "
                        "reverted_by = :whom, withdrawn_by_load = :w "
                        "WHERE id IN :ids AND reverted = false",
                        params={"ids": chunk, "w": withdrawal, "at": when, "whom": by},
                        session_id=tx,
                    )
                if kind == "vertex":  # ADR-150 decision 1: a deleted case layer
                    await self._index_pending(ids, tx)
                counts[kind] += len(ids)
        return PromotionReverted(nodes=counts["vertex"], edges=counts["edge"])

    async def restore_withdrawn(self, load_id: str, tx: TxId) -> RestoredElements:
        nodes: list[NodeId] = []
        for type_name in await self._types_with_unique_id("vertex"):
            name = groovy_identifier(type_name)
            rows = await self._client.sql(
                f"SELECT id FROM `{name}` WHERE withdrawn_by_load = :load",
                params={"load": load_id},
                session_id=tx,
            )
            ids = [str(r["id"]) for r in rows]
            for chunk in _id_chunks(ids):
                await self._client.sql(
                    f"UPDATE `{name}` SET reverted = false, reverted_at = null, "
                    "reverted_by = null, withdrawn_by_load = null WHERE id IN :ids",
                    params={"ids": chunk},
                    session_id=tx,
                )
            nodes.extend(ids)
        await self._index_pending(nodes, tx)  # ADR-150 decision 1: a deletion taken back
        edges: list[EdgeId] = []
        for type_name in await self._types_with_unique_id("edge"):
            name = groovy_identifier(type_name)
            rows = await self._client.sql(
                f"SELECT id, source, target FROM `{name}` WHERE withdrawn_by_load = :load",
                params={"load": load_id},
                session_id=tx,
            )
            back: list[str] = []
            for row in rows:
                # Each link written once: a live link of this type between the same ends, written
                # since, keeps the pair, and the withdrawn one stays withdrawn (either direction,
                # since an undirected type may store the pair either way round).
                live = await self._client.sql(
                    f"SELECT count(*) AS n FROM `{name}` WHERE reverted = false "
                    "AND superseded_by IS NULL AND id <> :id AND ((source = :s AND target = :t) "
                    "OR (source = :t AND target = :s))",
                    params={"id": row["id"], "s": row["source"], "t": row["target"]},
                    session_id=tx,
                )
                if not live or int(live[0].get("n", 0)) == 0:
                    back.append(str(row["id"]))
            for chunk in _id_chunks(back):
                await self._client.sql(
                    f"UPDATE `{name}` SET reverted = false, reverted_at = null, "
                    "reverted_by = null, withdrawn_by_load = null WHERE id IN :ids",
                    params={"ids": chunk},
                    session_id=tx,
                )
            edges.extend(back)
        return RestoredElements(node_ids=tuple(nodes), edge_ids=tuple(edges))

    async def _holders(
        self, kind: str, ids: Sequence[str], tx: TxId | None = None
    ) -> list[tuple[str, list[str]]]:
        """For `ids`, the stored types of `kind` ("vertex" or "edge") that hold them, as (type, ids)
        in chunks of the adapter's size, each type's ids found from its unique `id` index. An id
        held by two types raises `AmbiguousElementId`, naming how many, never which."""
        chunks = _id_chunks(ids)
        if not chunks:
            return []
        types = await self._types_with_unique_id(kind)
        held: dict[str, list[str]] = {}
        owner: dict[str, str] = {}
        ambiguous: set[str] = set()
        for chunk in chunks:
            found = await asyncio.gather(
                *(
                    self._client.sql(
                        render_existing_ids_sql(t), params={"ids": chunk}, session_id=tx
                    )
                    for t in types
                )
            )
            for type_name, rows in zip(types, found, strict=True):
                for row in rows:
                    node_id = str(row["id"])
                    if node_id in owner and owner[node_id] != type_name:
                        ambiguous.add(node_id)
                    owner[node_id] = type_name
                    held.setdefault(type_name, []).append(node_id)
        if ambiguous:
            raise AmbiguousElementId("node" if kind == "vertex" else "link", len(ambiguous))
        return [
            (type_name, chunk)
            for type_name, found_ids in held.items()
            for chunk in _id_chunks(found_ids)
        ]

    async def live_edges_touching(
        self, node_ids: Sequence[NodeId], tx: TxId | None = None
    ) -> set[EdgeId]:
        found: set[EdgeId] = set()
        types = None
        for chunk in _id_chunks(node_ids):
            types = types if types is not None else await self._types_with_unique_id("vertex")
            rids = await self._record_ids(types, chunk, tx=tx)
            if not rids:
                continue
            # By record id, not by `has("id", ...)`: the node is read from its index, and only its
            # own links are walked. Live links only: neither reverted nor superseded, as every read.
            ids_literal = groovy_string_list_literal(rids)
            rows = await self._client.gremlin(
                f'g.V({ids_literal}).bothE().has("reverted",false).hasNot("superseded_by").values("id")',
                session_id=tx,
            )
            found.update(str(row["result"]) for row in rows)
        return found

    async def live_nodes_naming_geometry(
        self, geometry_refs: Sequence[str]
    ) -> dict[str, set[NodeId]]:
        named: dict[str, set[NodeId]] = {}
        chunks = _id_chunks(geometry_refs)
        types = await self._types_with_unique_id("vertex") if chunks else []
        for chunk in chunks:
            # `geometry_ref` is an unindexed property, held in the node's `properties` map, so this
            # reads each vertex type's own rows: an operator's lookup at revert, not a read path.
            results = await asyncio.gather(
                *(
                    self._client.sql(
                        f"SELECT id, properties.geometry_ref AS ref "
                        f"FROM `{groovy_identifier(t)}` WHERE properties.geometry_ref IN :refs "
                        "AND (reverted = false OR reverted IS NULL) AND superseded_by IS NULL",
                        params={"refs": chunk},
                    )
                    for t in types
                )
            )
            for rows in results:
                for row in rows:
                    named.setdefault(str(row["ref"]), set()).add(str(row["id"]))
        return named

    async def stored_writes(self, node_ids: Sequence[NodeId]) -> dict[NodeId, StoredNode]:
        found: dict[NodeId, StoredNode] = {}
        chunks = _id_chunks(node_ids)
        types = await self._types_with_unique_id("vertex") if chunks else []
        for chunk in chunks:
            results = await asyncio.gather(
                *(
                    self._client.sql(
                        f"SELECT id, audit.load_id AS load_id, reverted, superseded_by "
                        f"FROM `{groovy_identifier(t)}` WHERE id IN :ids",
                        params={"ids": chunk},
                    )
                    for t in types
                )
            )
            for rows in results:
                for row in rows:
                    load_id = row.get("load_id")
                    found[str(row["id"])] = StoredNode(
                        load_id=None if load_id is None else str(load_id),
                        reverted=row.get("reverted") is True,
                        superseded=row.get("superseded_by") is not None,
                        superseded_by=(
                            None if row.get("superseded_by") is None else str(row["superseded_by"])
                        ),
                    )
        return found

    async def stored_link_states(
        self, edge_ids: Sequence[EdgeId], *, edge_type: str | None = None
    ) -> dict[EdgeId, StoredLink]:
        gathered: dict[EdgeId, list[tuple[bool, str | None]]] = {}
        chunks = _id_chunks(edge_ids)
        if not chunks:
            types: list[str] = []
        elif edge_type is not None:
            types = [physical_type_name(edge_type)]  # that type's index alone
        else:
            types = await self._types_with_unique_id("edge")
        for chunk in chunks:
            results = await asyncio.gather(
                *(
                    self._client.sql(
                        f"SELECT id, reverted, superseded_by "
                        f"FROM `{groovy_identifier(t)}` WHERE id IN :ids",
                        params={"ids": chunk},
                    )
                    for t in types
                )
            )
            for rows in results:
                for row in rows:
                    by = row.get("superseded_by")
                    gathered.setdefault(str(row["id"]), []).append(
                        (row.get("reverted") is True, None if by is None else str(by))
                    )
        # An id two types hold is read as the worst of them: superseded if either copy is,
        # reverted only if both are, so the revert refuses when in doubt.
        return {
            edge_id: StoredLink(
                reverted=all(r for r, _ in states),
                superseded=any(by is not None for _, by in states),
                superseded_by=next((by for _, by in states if by is not None), None),
                held_by=len(states),
            )
            for edge_id, states in gathered.items()
        }

    # --- a link's prior state (ADR-110 Amendment 16) ---------------------------------

    #: What a stored link holds beside its properties that its prior state leaves out: ArcadeDB's
    #: own record fields, and the flattened span, which a restore derives from `interval` exactly
    #: as `upsert_edges` writes it (epoch milliseconds wrapped in `Date`).
    _NOT_PRIOR_STATE = frozenset({"valid_from", "valid_to"})

    async def read_link_state(
        self, edge_id: EdgeId, edge_type: str, tx: TxId | None = None
    ) -> LinkPriorState | None:
        type_name = groovy_identifier(physical_type_name(edge_type))
        rows = await self._client.sql(
            f"SELECT FROM `{type_name}` WHERE id = :id",
            params={"id": edge_id},
            session_id=tx,
        )
        if not rows:
            return None
        row = rows[0]
        audit = AuditStub.model_validate(row["audit"])
        return LinkPriorState(
            edge_id=edge_id,
            edge_type=edge_type,
            revision=audit.revision,
            load_id=audit.load_id,
            handling=Handling.model_validate(row["handling"]),
            stored=self._as_stored(row),
        )

    def _as_stored(self, row: Mapping[str, Any]) -> dict[str, Any]:
        return {
            k: v for k, v in row.items() if not k.startswith("@") and k not in self._NOT_PRIOR_STATE
        }

    async def restore_link_state(self, state: LinkPriorState, tx: TxId) -> bool:
        type_name = groovy_identifier(physical_type_name(state.edge_type))
        rows = await self._client.sql(
            f"SELECT FROM `{type_name}` WHERE id = :id",
            params={"id": state.edge_id},
            session_id=tx,
        )
        if not rows or state.left_digest is None:
            return False
        current = rows[0]
        held = stored_digest(self._as_stored(current))
        if held == stored_digest(state.stored):
            return True  # put back already, by an earlier attempt
        if held != state.left_digest:
            return False  # written since, by anyone
        props = {k: v for k, v in state.stored.items() if k != "id"}
        # Rule 3: the marking the state was read at, written back whole, never a weaker one.
        marking = state.handling
        props.update(
            {
                "handling_classification": marking.classification,
                "handling_code": marking.handling_code,
                "owning_unit": marking.owning_unit,
                "originator": marking.originator,
                "handling": marking.model_dump(mode="json"),
            }
        )
        interval = Interval.model_validate(props["interval"]) if props.get("interval") else None
        if interval is not None:
            props["valid_from"] = int(interval.valid_from.timestamp() * 1000)
            if interval.valid_to is not None:
                props["valid_to"] = int(interval.valid_to.timestamp() * 1000)
        bound = {f"prop_{key}": value for key, value in props.items()}
        steps = "".join(
            f".property({key!r}, new Date(prop_{key}))"
            if key in self._NOT_PRIOR_STATE
            else f".property({key!r}, prop_{key})"
            for key in props
        )
        await self._client.gremlin(
            # Its own type alone: another type holding the same id is never written (MF11).
            f"g.E().hasLabel({groovy_string_literal(type_name)})"
            f'.has("id",{groovy_string_literal(state.edge_id)}){steps}',
            params=bound,
            session_id=tx,
        )
        # What the later write added and the prior state never held (a closed span's end, a
        # property of its own) goes, so the link reads exactly as it did.
        added = sorted(
            k for k in current
            if not k.startswith("@") and k != "id" and k not in props
        )  # fmt: skip
        for key in added:
            await self._client.sql(
                f"UPDATE `{type_name}` REMOVE `{groovy_identifier(key)}` WHERE id = :id",
                params={"id": state.edge_id},
                session_id=tx,
            )
        return True

    # --- one-off provenance rewrite -------------------------------------------

    async def strip_provenance_references(self, prefix: str) -> int:
        """ADR-124 decision 11: a scan of every link type in the store, by `id` in index order and
        in pages, with no access step and no superseded or reverted filter (this is not a read for
        a reader). A link changes only if one of its provenance entries has a `document_id` that
        starts with `prefix`; the entries are removed from the stored `provenance` and nothing else
        is written. Each page is read from the id after the last one seen, so a rewrite never moves
        a record under the cursor."""
        changed = 0
        types = await self._types_with_unique_id("edge")
        for type_name in types:
            quoted = groovy_identifier(type_name)
            after = ""
            rewritten: set[str] = set()
            while True:
                rows = await self._client.sql(
                    f"SELECT id, provenance FROM `{quoted}` WHERE id > :after_id "
                    f"ORDER BY id LIMIT {_STRIP_PAGE}",
                    params={"after_id": after},
                )
                if not rows:
                    break
                for row in rows:
                    stripped = _without_references(row.get("provenance"), prefix)
                    if stripped is not None and row["id"] not in rewritten:
                        rewritten.add(row["id"])
                        await self._client.sql(
                            f"UPDATE `{quoted}` SET provenance = :provenance WHERE id = :id",
                            params={"provenance": stripped, "id": row["id"]},
                        )
                        changed += 1
                after = rows[-1]["id"]
                if len(rows) < _STRIP_PAGE:
                    break
        return changed

    async def regrade_drawn(self, element_id: str, grading: Grading, original: Grading) -> bool:
        """ADR-143 Amendment 6: `GraphPort.regrade_drawn`. The element's stored type is found from
        its unique `id` index, vertex or edge (`_holders`); its stored `provenance` is read whole,
        with no access step (an operator's write, not a reader's read), and written back with the
        drawn grade and original alone changed. Nothing else in the record is written: not the
        audit, not a link's occurrences or weight, not a node's resolution."""
        held = [
            type_name
            for kind in ("vertex", "edge")
            for type_name, ids in await self._holders(kind, [element_id])
            if element_id in ids
        ]
        if not held:
            return False
        if len(held) > 1:
            raise AmbiguousElementId("element", len(held))
        quoted = groovy_identifier(held[0])
        rows = await self._client.sql(
            f"SELECT provenance, reverted, superseded_by FROM `{quoted}` WHERE id = :id",
            params={"id": element_id},
        )
        if len(rows) != 1:
            return False
        row = rows[0]
        provenance = row.get("provenance")
        if not isinstance(provenance, dict):
            return False
        drawn = provenance.get("drawn")
        if row.get("reverted") is True or row.get("superseded_by") or not isinstance(drawn, dict):
            return False
        changed = {
            **provenance,
            "drawn": {
                **drawn,
                "grading": grading.model_dump(mode="json"),
                "original_grading": original.model_dump(mode="json"),
            },
        }
        # Guarded in the write itself, not only by the read before it: a record reverted or
        # superseded between the two is not changed, and the count says so.
        written = await self._client.sql(
            f"UPDATE `{quoted}` SET provenance = :provenance WHERE id = :id "
            "AND (reverted IS NULL OR reverted = false) AND superseded_by IS NULL",
            params={"provenance": changed, "id": element_id},
        )
        return _updated_count(written) == 1

    # --- supersession --------------------------------------------------------

    async def supersede_node(
        self,
        node_id: NodeId,
        replacement: NodeWrite,
        tx: TxId,
        *,
        on_link_cloned: LinkCloned | None = None,
    ) -> NodeId:
        schema = self._require_schema()
        entity_type = schema.entity_type(replacement.type)
        if entity_type is None:
            raise OntologyError(f"{replacement.type!r} is not a type in the active ontology")
        validate_properties(entity_type, replacement.properties)

        node_lit = groovy_string_literal(node_id)
        # Unfiltered by design — an internal lookup during a trusted write,
        # the same as the write path's lookups, not a principal-scoped read. It must
        # also find a node that is itself already superseded (the caller's
        # business whether that is sensible), so it never applies the
        # access filter's `hasNot("superseded_by")` step.
        existing_results = await self._client.gremlin(
            f'g.V().has("id",{node_lit}).elementMap()', session_id=tx
        )
        if not existing_results:
            raise OntologyError(f"cannot supersede {node_id!r}: no such node")
        existing_audit = AuditStub.model_validate(existing_results[0]["audit"])
        # ADR-099: a correction is the same element, so it keeps every dataset the old revision
        # was in, and any the replacement names besides.
        replacement = replacement.model_copy(
            update={
                "datasets": merge_datasets(
                    existing_results[0].get("datasets"), replacement.datasets
                )
            }
        )

        new_node_id = replacement.id
        new_audit = AuditStub(
            created_at=replacement.created_at,
            created_by=replacement.created_by,
            revision=existing_audit.revision + 1,
            load_id=replacement.load_id,
            recipe_id=replacement.recipe_id,
            recipe_version=replacement.recipe_version,
        )
        props = node_write_to_properties(
            replacement, node_id=new_node_id, audit=new_audit, entity_type=entity_type
        )
        type_name = groovy_identifier(physical_type_name(replacement.type))
        set_clause = ", ".join(f"{key} = :{key}" for key in props)
        await self._client.sql(
            f"INSERT INTO {type_name} SET {set_clause}", params=props, session_id=tx
        )

        new_id_lit = groovy_string_literal(new_node_id)
        await self._client.gremlin(
            f'g.V().has("id",{node_lit}).property("superseded_by", {new_id_lit})',
            session_id=tx,
        )

        await self._repoint_incident_edges(
            node_id,
            new_node_id,
            created_by=replacement.created_by,
            tx=tx,
            on_link_cloned=on_link_cloned,
        )
        await self._index_pending([node_id, new_node_id], tx)  # ADR-150 decision 1: a new version
        return new_node_id

    async def _repoint_incident_edges(
        self,
        old_node_id: NodeId,
        new_node_id: NodeId,
        *,
        created_by: str,
        tx: TxId,
        on_link_cloned: LinkCloned | None = None,
    ) -> None:
        """`superseded_by` only marks the old node invisible by default —
        it does nothing to the edges still recorded against it, and a
        correction must not silently disconnect the corrected node from
        its own network. An edge's endpoints are fixed at creation in
        ArcadeDB (confirmed empirically: `UPDATE ... SET out = ...`
        reports success but leaves `@out`/`@in` unchanged), so "re-point"
        means clone each incident edge onto the new node, with the same
        type, properties, occurrences, weight and provenance, and mark the
        original reverted — the same flag `revert_elements` uses, for the
        same reason: excluded from ordinary reads and from corpus-wide
        weight statistics, never deleted."""
        old_lit = groovy_string_literal(old_node_id)
        now = now_utc()

        # Both lists are read before anything is cloned: a clone of an out-link is itself a link
        # of this node only if it is a self-loop, and an in-link read after the out-links were
        # cloned would find such a clone, and the self-loop once more (L2.8c review round 2). A
        # self-loop is an out-link and an in-link both: it is cloned once, from the new node to
        # itself, and left out of the in-links.
        out_edges = await self._client.gremlin(
            f'g.V().has("id",{old_lit}).outE().has("reverted",false).elementMap()',
            session_id=tx,
        )
        in_edges = await self._client.gremlin(
            f'g.V().has("id",{old_lit}).inE().has("reverted",false).elementMap()',
            session_id=tx,
        )
        for edge_record in out_edges:
            target = edge_record["target"]
            clone = await self._clone_edge_onto(
                edge_record,
                source=new_node_id,
                target=new_node_id if target == old_node_id else target,
                created_by=created_by,
                now=now,
                tx=tx,
            )
            await self._name_clone(old_lit, edge_record, clone, tx, on_link_cloned)

        for edge_record in in_edges:
            if edge_record["source"] == old_node_id:
                continue  # a self-loop, cloned with the out-links
            clone = await self._clone_edge_onto(
                edge_record,
                source=edge_record["source"],
                target=new_node_id,
                created_by=created_by,
                now=now,
                tx=tx,
            )
            await self._name_clone(old_lit, edge_record, clone, tx, on_link_cloned)

        if out_edges or in_edges:
            await self._client.gremlin(
                f'g.V().has("id",{old_lit}).bothE().has("reverted",false)'
                '.property("reverted", true)',
                session_id=tx,
            )

    async def _name_clone(
        self,
        old_node_lit: str,
        edge_record: dict[str, Any],
        clone: EdgeId,
        tx: TxId,
        on_link_cloned: LinkCloned | None,
    ) -> None:
        """The original names its clone as `superseded_by`, as `supersede_edge` marks the link it
        replaces, so the graph's own stored state says where it went; and the caller is told,
        before the commit (ADR-109 Amendment 11). The original is found from the corrected node
        by its own type and id, so another type holding the same id (ADR-110 Amendment 18) is
        never marked."""
        old_type = logical_type_name(edge_record["label"])
        label_lit = groovy_string_literal(edge_record["label"])
        await self._client.gremlin(
            f'g.V().has("id",{old_node_lit}).bothE({label_lit}).has("reverted",false)'
            f'.has("id",{groovy_string_literal(edge_record["id"])})'
            f'.property("superseded_by", {groovy_string_literal(clone)})',
            session_id=tx,
        )
        if on_link_cloned is not None:
            await on_link_cloned(str(edge_record["id"]), clone, old_type)

    async def _clone_edge_onto(
        self,
        edge_record: dict[str, Any],
        *,
        source: NodeId,
        target: NodeId,
        created_by: str,
        now: datetime,
        tx: TxId,
    ) -> EdgeId:
        edge_type_name = logical_type_name(edge_record["label"])
        edge_type = self._require_schema().edge_type(edge_type_name)
        if edge_type is None:  # pragma: no cover — the old edge already proves this type is valid
            raise OntologyError(f"{edge_type_name!r} is not a type in the active ontology")

        interval = None
        if edge_record.get("interval"):
            interval = Interval.model_validate(edge_record["interval"])
        # Cloned-edge ids are minted here, not supplied by `supersede_node`'s
        # caller: the Conduit provides one `replacement` for the node being
        # corrected, but has no way to know in advance how many edges are
        # incident to it or what their new ids should be — that set is
        # discovered only once this adapter reads the node's current
        # neighbourhood, mid-transaction. Still routed through the shared
        # generator (`conduit_common.identity`) rather than a bare `ULID()`
        # call, so there is exactly one place that mints identifiers.
        cloned_edge_id = new_edge_id()
        write = EdgeWrite(
            id=cloned_edge_id,
            type=edge_type_name,
            source=source,
            target=target,
            properties=edge_record.get("properties") or {},
            interval=interval,
            occurrences=edge_record.get("occurrences", 1),
            # ADR-081 step B: a correction to the node does not change what stood behind the link.
            basis=edge_record.get("basis"),
            provenance=Provenance.model_validate(edge_record["provenance"]),
            handling=Handling.model_validate(edge_record["handling"]),
            created_by=created_by,
            created_at=now,
            datasets=list(edge_record.get("datasets") or []),
        )
        audit = AuditStub(created_at=now, created_by=created_by, revision=1)
        weight_components = WeightComponents.model_validate(edge_record["weight_components"])
        props = edge_write_to_properties(
            write,
            edge_id=cloned_edge_id,
            audit=audit,
            edge_type=edge_type,
            weight=edge_record.get("weight", 0.0),
            weight_components=weight_components,
        )
        type_name = groovy_identifier(physical_type_name(edge_type_name))
        bound_params = {f"prop_{key}": value for key, value in props.items()}
        date_keys = {"valid_from", "valid_to"}
        property_steps = "".join(
            f".property({key!r}, new Date(prop_{key}))"
            if key in date_keys
            else f".property({key!r}, prop_{key})"
            for key in props
        )
        command = (
            f'g.V().has("id", src).as("__src")'
            f'.V().has("id", tgt)'
            f'.addE("{type_name}").from("__src"){property_steps}'
        )
        await self._client.gremlin(
            command, params={"src": source, "tgt": target, **bound_params}, session_id=tx
        )
        return cloned_edge_id

    async def supersede_edge(
        self, edge_id: EdgeId, replacement: EdgeWrite, tx: TxId, *, old_type: str
    ) -> EdgeId:
        """Unlike `supersede_node`, nothing needs repointing: nothing in
        this domain model references an edge by id except an assessment's
        evidence list (`01_DOMAIN_MODEL.md` §5), which is expected to
        follow `superseded_by`, not be silently kept pointing at stale
        content."""
        if replacement.writes != 1:
            # Only `upsert_edges` folds writes (ADR-127 Amendment 19): a replacement's revision is
            # its predecessor's plus one, so a count it could not honour is refused, not ignored.
            raise OntologyError(
                f"a replacement edge stands for one write, not {replacement.writes}"
            )
        schema = self._require_schema()
        edge_type = schema.edge_type(replacement.type)
        if edge_type is None:
            raise OntologyError(f"{replacement.type!r} is not a type in the active ontology")
        validate_properties(edge_type, replacement.properties)

        edge_lit = groovy_string_literal(edge_id)
        # ADR-110 Amendment 18: the old link's own type, named by the caller, alone; another type
        # holding the same id is never read or marked.
        old_label = groovy_string_literal(groovy_identifier(physical_type_name(old_type)))
        existing_results = await self._client.gremlin(
            f'g.E().hasLabel({old_label}).has("id",{edge_lit}).elementMap()', session_id=tx
        )
        if not existing_results:
            raise OntologyError(f"cannot supersede {edge_id!r}: no such edge")
        existing_audit = AuditStub.model_validate(existing_results[0]["audit"])

        now = now_utc()
        # ADR-099: as for a node, the changed link keeps its datasets.
        replacement = replacement.model_copy(
            update={
                "datasets": merge_datasets(
                    existing_results[0].get("datasets"), replacement.datasets
                )
            }
        )
        replacement_edge_id = replacement.id
        new_audit = AuditStub(
            created_at=replacement.created_at,
            created_by=replacement.created_by,
            revision=existing_audit.revision + 1,
            load_id=replacement.load_id,
            recipe_id=replacement.recipe_id,
            recipe_version=replacement.recipe_version,
        )
        # The old link is marked first, so the replacement is weighed against counts that leave it
        # out: its occurrences live on in the replacement (ADR-120 Amendment 5).
        new_id_lit = groovy_string_literal(replacement_edge_id)
        await self._client.gremlin(
            f'g.E().hasLabel({old_label}).has("id",{edge_lit})'
            f'.property("superseded_by", {new_id_lit})',
            session_id=tx,
        )
        type_name = groovy_identifier(physical_type_name(replacement.type))
        weight, components = await self._weigh_edge(
            type_name,
            replacement,
            merged_occurrences=replacement.occurrences,
            merged_interval=replacement.interval,
            now=now,
            session_id=tx,
        )
        props = edge_write_to_properties(
            replacement,
            edge_id=replacement_edge_id,
            audit=new_audit,
            edge_type=edge_type,
            weight=weight,
            weight_components=components,
        )
        bound_params = {f"prop_{key}": value for key, value in props.items()}
        date_keys = {"valid_from", "valid_to"}
        property_steps = "".join(
            f".property({key!r}, new Date(prop_{key}))"
            if key in date_keys
            else f".property({key!r}, prop_{key})"
            for key in props
        )
        command = (
            f'g.V().has("id", src).as("__src")'
            f'.V().has("id", tgt)'
            f'.addE("{type_name}").from("__src"){property_steps}'
        )
        await self._client.gremlin(
            command,
            params={"src": replacement.source, "tgt": replacement.target, **bound_params},
            session_id=tx,
        )
        if "SAME_AS" in (replacement.type, old_type):  # ADR-150 decision 1: a merge changed
            await self._index_pending([replacement.source, replacement.target], tx)
        return replacement_edge_id


def _logical_counts(results: list[Any]) -> dict[str, int]:
    """A `groupCount().by(label())` by logical type name. Two storage labels of one type (an alias,
    ADR-090 Amendment 1) are one count."""
    counts: dict[str, int] = {}
    for label, count in (results[0] if results else {}).items():
        name = logical_type_name(label)
        counts[name] = counts.get(name, 0) + int(count)
    return counts


def _updated_count(rows: Any) -> int:
    """How many records an ArcadeDB `UPDATE` changed, from its answer (`[{"count": n}]`)."""
    if isinstance(rows, list) and len(rows) == 1 and isinstance(rows[0], dict):
        count = rows[0].get("count")
        if isinstance(count, int):
            return count
    raise ArcadeDBError(f"an UPDATE answered {rows!r}, not its count")
