"""`GraphPort` — `spec/00_ARCHITECTURE.md` §2.1.

Persistent property graph: write, traverse, subgraph extraction, schema
management. Gremlin/TinkerPop 3.8 is the query language; the transport is
each adapter's own business (WebSocket/GraphBinary or an HTTP command
endpoint are both conformant). Gremlin never leaves the Vault — nothing
above this port may see it.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import datetime
from typing import Literal, Protocol, runtime_checkable

from schemas.compute import LinkStructure
from schemas.domain import (
    Edge,
    EdgeId,
    EdgeWrite,
    ExpandRequest,
    Grading,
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
    RoutesAtLength,
    SchemaReport,
    Subgraph,
    TxId,
)
from schemas.explore import (
    RankedLinks,
    RankedNodes,
    RecentLoads,
    RecentlyConfirmed,
    SharedContacts,
    TypeCounts,
)
from schemas.ingest import LinkPriorState, RowTemplate, StoreCommands
from schemas.strength import (
    ActiveInfluencer,
    LinkStrength,
    RarityMeasure,
    RarityResult,
    RarityScope,
    StrengthComposition,
)


class SubgraphTooLarge(Exception):
    """`GraphPort.vault_subgraph` would return more than the caller's cap. The counts are of what
    the principal can *see*: reporting what exists would disclose what is hidden (`CLAUDE.md`
    rule 3). `edges` is `None` when the node count alone already breached and edges were not
    counted."""

    def __init__(self, *, nodes: int, edges: int | None) -> None:
        super().__init__(f"{nodes} visible nodes, {edges} visible edges")
        self.nodes = nodes
        self.edges = edges


@dataclass(frozen=True)
class StoredNode:
    """What `GraphPort.stored_writes` says of one node: the load that last wrote it (`None` for a
    write outside a load, a Files-tab upload for one) and whether it is reverted."""

    load_id: str | None
    reverted: bool
    #: Replaced by a correction (`supersede_node`): the successor is a node of its own.
    superseded: bool = False
    #: That successor's id, as the store holds it (ADR-109 Amendment 10: the alert store's repoint
    #: settle follows it to the newest revision). Not part of equality, so what the revert compares
    #: is unchanged.
    superseded_by: str | None = field(default=None, compare=False)


@dataclass(frozen=True)
class RestoredElements:
    """What `GraphPort.restore_withdrawn` brought back: the nodes and links that load had withdrawn
    and that are live again. A link left withdrawn because its pair was written again since is not
    among them."""

    node_ids: tuple[NodeId, ...] = ()
    edge_ids: tuple[EdgeId, ...] = ()


class NotPromotable(Exception):
    """`GraphPort.promote_elements` refused whole, before anything is written: one of the ids is
    not a live element (missing, reverted, withdrawn or superseded). Says how many, never which."""

    def __init__(self, count: int) -> None:
        super().__init__(f"{count} element(s) cannot be promoted: not live")
        self.count = count


@dataclass(frozen=True)
class PromotionReverted:
    """What `GraphPort.revert_promotion` took the dataset back from, or `withdraw_layer`
    withdrew."""

    nodes: int = 0
    edges: int = 0


#: `supersede_node`'s report of one cloned link: the original's id, its clone's, and the original's
#: type (two types may hold one id, ADR-110 Amendment 18), awaited before the transaction commits.
LinkCloned = Callable[[str, str, str], Awaitable[None]]


@dataclass(frozen=True)
class DatasetFootprint:
    """What `GraphPort.dataset_footprints` says of one dataset, for one reader: how many live nodes
    and links of it the reader may read, the size of their stored properties (the length of the
    properties as the store renders them, counted in the store) and the file sizes of its pictures
    (image Documents' `size_bytes`). Numbers only."""

    nodes: int = 0
    edges: int = 0
    properties_bytes: int = 0
    #: A picture attached before `size_bytes` was written counts 0.
    picture_bytes: int = 0


@dataclass(frozen=True)
class StoredLink:
    """What `GraphPort.stored_link_states` says of one link: whether it is reverted, and whether it
    is superseded (an analyst's link change replaced it; the replacement is a link of its own)."""

    reverted: bool
    superseded: bool
    #: The link that replaced it, as the store holds it (ADR-109 Amendment 10). Not part of
    #: equality, so what the revert compares is unchanged.
    superseded_by: str | None = field(default=None, compare=False)
    #: How many link types hold the id (ADR-110 Amendment 18: two may). Not part of equality.
    held_by: int = field(default=1, compare=False)


class RarityTooLarge(Exception):
    """`GraphPort.shared_attribute_rarity` refused rather than worked out in part (rule 2): the
    pairs it would have to score exceed `cap`. The Conduit renders it as `limit_exceeded`."""

    def __init__(self, *, pairs: int, cap: int) -> None:
        super().__init__(f"{pairs:,} pairs to score, more than the {cap:,} allowed")
        self.pairs = pairs
        self.cap = cap


#: The most entity pairs one rarity read scores before it is refused (rule 2).
RARITY_PAIR_CAP = 2_000_000


class FindLimitExceeded(Exception):
    """`find_node(also=...)` read its bound of visible nodes sharing the identifier's value, found
    none carrying the `also` values, and there were more (rule 2: refused, never a silent miss). The
    nodes counted are only those the principal may see, so the refusal discloses nothing."""

    def __init__(self, entity_type: str, identifier_field: str, bound: int) -> None:
        super().__init__(
            f"more than {bound} visible {entity_type} nodes share one {identifier_field}; "
            "the lookup cannot choose among them"
        )
        self.entity_type, self.identifier_field, self.bound = entity_type, identifier_field, bound


class AmbiguousElementId(Exception):
    """`GraphPort.revert_elements` was given an id that two stored types of one kind both hold.
    Ids are unique per type, not across the store, and a load's record keeps no types, so the call
    cannot tell which element it meant; it is refused whole and changes nothing."""

    def __init__(self, kind: str, count: int) -> None:
        super().__init__(f"{count} {kind} id(s) are held by more than one stored type")
        self.kind = kind
        self.count = count


class NodeIdHeld(Exception):
    """`GraphPort.insert_nodes` was given an id a node already holds, or one id twice. The call is
    refused whole and writes nothing. The words name no id and no type and read the same whatever
    holds the id, since the holder may be a node the writer cannot read (rule 3)."""

    def __init__(self) -> None:
        super().__init__("this is already recorded")


#: `GraphPort.reaching`'s furthest walk, the sentence builder's own bound on "within N steps"
#: (`schemas.sentences.WithinStepsRelationship`).
REACH_STEPS_MOST = 4


def check_reach(node_ids: Sequence[NodeId], steps: int) -> None:
    """What `GraphPort.reaching` refuses, in every adapter and every fake alike (rule 15): a bare
    `str` for `node_ids`, and `steps` outside 1 to `REACH_STEPS_MOST`."""
    if isinstance(node_ids, str):
        raise TypeError("node_ids must be a sequence of ids, not a single string")
    if isinstance(steps, bool) or not isinstance(steps, int) or not 1 <= steps <= REACH_STEPS_MOST:
        raise ValueError(f"steps must be a whole number from 1 to {REACH_STEPS_MOST}")


class GraphPort(Protocol):
    #: Query dialects this adapter can render — `{"gremlin"}`,
    #: `{"gremlin", "opencypher"}`, `{"gql"}` — ADR-003's amendment. The
    #: Conduit selects a builder backend from what the configured adapter
    #: advertises; the conformance suite is parametrised by dialect.
    dialects: frozenset[str]

    # Transaction lifecycle. `upsert_nodes`/`upsert_edges` take a `TxId`
    # produced by `begin_transaction`; nothing is durable until
    # `commit_transaction`, and `rollback_transaction` discards every write
    # made under it — the conformance suite's transaction-rollback case
    # exercises exactly this.
    async def begin_transaction(self) -> TxId: ...
    async def commit_transaction(self, tx: TxId) -> None: ...
    async def rollback_transaction(self, tx: TxId) -> None: ...

    async def upsert_nodes(self, nodes: Sequence[NodeWrite], tx: TxId) -> list[NodeId]: ...
    async def insert_nodes(self, nodes: Sequence[NodeWrite], tx: TxId) -> list[NodeId]:
        """Create each node, never merging (the owner's A12 ruling of 5 December 2026). An id
        already held by any node, whatever the caller may read and whatever its state (superseded
        or reverted included, since an id names one node for good), or one id given twice,
        refuses the whole call with `NodeIdHeld` before anything is written. Otherwise exactly
        `upsert_nodes` creating each one: the given ids, in order, each at revision 1. For a
        writer whose ids come from elsewhere and must never change a node already recorded."""
        ...

    async def upsert_edges(self, edges: Sequence[EdgeWrite], tx: TxId) -> list[EdgeId]:
        """Write each link, merging into the stored link of its own audience (ADR-102 Amendment 3).
        `EdgeWrite.writes` is how many writes one stands for (ADR-127 Amendment 19): a new link is
        stored at revision `writes`, and a merge adds `writes` to the stored revision, so a caller
        that combined its writes first leaves the revision one-at-a-time would. A `writes` below
        one is refused. Every other writer (`supersede_edge`) refuses a `writes` that is not 1."""
        ...

    async def get_node(
        self, node_id: NodeId, principal: Principal, *, include_superseded: bool = False
    ) -> Node | None:
        """`include_superseded=True` is the one way to retrieve a node
        `supersede_node` has replaced — otherwise excluded from every read
        by default (`01_DOMAIN_MODEL.md` §2.4). It only lifts *that*
        exclusion: classification and `handling_code` still apply
        underneath, so a principal who could not see the record cannot see
        its history either."""
        ...

    async def get_nodes(self, node_ids: Sequence[NodeId], principal: Principal) -> list[Node]:
        """ADR-124 decision 6: the given ids looked up alone, with no traversal and no neighbour
        read: resolved through each stored type's unique `id` index, then read through the access
        step, per 1,000 ids (ADR-124 Amendment 2). Access-filtered in the adapter (rule 3), by the
        same step as every other read: `principal`'s clearance, a restricted `handling_code`, the
        case's datasets, and the structural exclusion of a reverted or superseded node. A hidden,
        superseded, reverted or absent id is left out identically: nothing in the result, and no
        error, says which. Each node comes back once however often its id is given, ordered by id.
        No ids give `[]`. `node_ids` is a sequence of ids: a bare `str` is a `TypeError`, since it
        is a sequence of characters and would be read as one-character ids."""
        ...

    async def count_visible(self, node_ids: Sequence[NodeId], principal: Principal) -> int:
        """How many of the given ids `principal` may read: exactly `len(await get_nodes(node_ids,
        principal))`, counted in the store through the same access step and structural exclusions,
        so a view of 50,000 ids is counted without reading 50,000 nodes (rule 3: the access step is
        in the query, never applied to a count of what was retrieved). A hidden, superseded,
        reverted or absent id is not counted, identically: nothing in the number says which, or how
        many, were left out. Each id counts once however often it is given. No ids give `0`. A bare
        `str` is a `TypeError`, as for `get_nodes`. For a caller that must tell a reader how many
        of a saved selection they may see (a case view's `chosen`, C045) and never how many they
        may not."""
        ...

    async def count_deleted_visible(self, node_ids: Sequence[NodeId], principal: Principal) -> int:
        """SE9, ADR-144 Amendment 7: how many of the given ids are **deleted** (set `reverted` by a
        revert or a withdrawal, and not superseded) **and would pass `principal`'s access step if
        they were live**: their clearance, a restricted `handling_code`, the case's datasets.
        Counted in the store, the access step in the query (rule 3), the one every other read
        carries with its reverted test turned round, so an axis added to the step reaches this
        count with no change here; only a number leaves the adapter. A missing id, a live one, a
        superseded one (a correction, never a deletion) and a deleted one above the reader are each
        not counted, identically: nothing in the number, or in the requests made, says which. A
        node deleted and written again is live (the fresh create clears the flag) and is not
        counted. The time and the person of a deletion are for the record: a deletion made before
        the store kept them counts if the reader could see the element. Each id counts once however
        often it is given. No ids give `0`. A bare `str` is a `TypeError`, as for `get_nodes`. For
        a case view's `missing`, and for nothing that names or locates a deleted element."""
        ...

    async def existing_node_ids(self, node_ids: Sequence[NodeId]) -> set[NodeId]:
        """ADR-127 decision 6. Which of `node_ids` name a node already in the store, **whatever the
        caller may read**: no principal, no access step. For the recipe engine's write path alone,
        to tell a node an upsert merges into from one it creates (a content `Document`'s id is the
        hash of its bytes, so the same text from another load, holder or upload names the same
        node). It answers what `upsert_nodes` would do: a write to a superseded node's id merges
        into it, so it is named; a write to a reverted node's id is a fresh create (ADR-127
        Amendment 6), so a reverted node is not, unless it is also superseded: it stays superseded,
        a write merges, and it is named. A
        route must never call it, or any caller could ask whether an id exists
        (`tests/test_unfiltered_node_lookup_confined.py`). Each id once however often given; no ids
        give the empty set; a bare `str` is a `TypeError`, as for `get_nodes`."""
        ...

    async def get_edges(self, edge_ids: Sequence[EdgeId], principal: Principal) -> list[Edge]:
        """`get_nodes`, for links. A link comes back only when the link *and both its ends* pass
        the access step (rule 3): a readable link to a hidden end is left out as a hidden link is,
        so the result for a list is the result for the list without those ids. A superseded,
        reverted or absent id is left out the same way. Each link comes back once, ordered by id.
        No ids give `[]`. A bare `str` for `edge_ids` is a `TypeError`, as for `get_nodes`. If the
        store holds two copies of one link id (ADR-056 Amendments 15 and 19), the one that comes
        back is whichever the store answered last: the port does not choose between them."""
        ...

    async def supersede_node(
        self,
        node_id: NodeId,
        replacement: NodeWrite,
        tx: TxId,
        *,
        on_link_cloned: LinkCloned | None = None,
    ) -> NodeId:
        """`01_DOMAIN_MODEL.md` §2.4: "Nodes are versioned, not
        overwritten. A correction writes a new revision and points the old
        one forward." Writes `replacement` as a new node at
        `revision = node_id's current revision + 1`, sets `node_id`'s own
        `AuditStub.superseded_by` to the new node's id, and returns that
        new id. The old node is never deleted or edited otherwise — every
        prior revision, and the full `superseded_by` chain between them,
        remains individually retrievable via `get_node(...,
        include_superseded=True)`. Phase 6's retraction and Phase 8's
        judgement-review loop are the callers; the capability lands here,
        against the one adapter that exists, so both phases build on a
        conformance-tested primitive rather than each inventing their
        own. Repoints every edge incident to `node_id` onto the new node
        (cloned, not moved — an edge's endpoints are fixed at creation in
        every TinkerPop-family store), so a correction does not silently
        disconnect the corrected node from its own network. The
        superseded originals of those edges are excluded from ordinary
        reads the same way `node_id` itself now is.

        Each original also names its clone as `superseded_by` (its stored
        state, `stored_link_states`), and each clone is reported to
        `on_link_cloned` as `(old, new, old_type)` inside `tx`, before its
        commit: an alert citing the original follows it to the clone
        through the alert store's repoint journal, as it follows a
        `supersede_edge` (`06_DECISIONS.md` ADR-109 Amendment 11)."""
        ...

    async def supersede_edge(
        self, edge_id: EdgeId, replacement: EdgeWrite, tx: TxId, *, old_type: str
    ) -> EdgeId:
        """The same operation as `supersede_node`, for an edge. `old_type` is the old link's own
        type (the ontology's name), which every caller holds: the old link is read and marked in
        that type alone, never another type holding the same id (ADR-110 Amendment 18). `§3`:
        an edge carries `AuditStub` too, and `01_DOMAIN_MODEL.md` §5's
        `Judgement.supporting`/`contradicting` can name an `EdgeId`
        directly — a correction to the evidence itself must leave that
        reference resolvable to *something*, the same reason a corrected
        `Person` cannot just vanish. Unlike `supersede_node`, there is
        nothing to repoint: nothing in this domain model references an
        edge by id except an assessment's evidence list, which is a
        historical citation, not a live graph reference — it is expected
        to follow the `superseded_by` pointer, not be silently rewritten."""
        ...

    async def find_node(
        self,
        entity_type: str,
        identifier_field: str,
        value: str,
        principal: Principal,
        *,
        also: Mapping[str, str] | None = None,
    ) -> Node | None:
        """**`also`** names further properties that must equal: where two visible nodes share the
        identifier's value (an Endpoint's `value_normalised` is shared by a handle and an account
        holding the same text) a caller that wants one kind asks for it here, since the lookup
        returns one node and a check made afterwards on whichever came back first would be a coin
        toss. It is not answered "in the same query": a property such as an Endpoint's kind is not
        a field a query can test, so the adapter reads the visible nodes sharing the value, one
        past its bound, and takes the first carrying every `also` value. If none of those does and
        there were more than the bound, it raises `FindLimitExceeded` (rule 2) and never answers
        `None`, since `None` means no visible node matches and an unread one might. The filter is
        applied before the bound, so only nodes the principal may see count towards it.

        `01_DOMAIN_MODEL.md` §7's `match_on`/`on_match` needs this: the
        recipe engine's `on_match: reference` looks an entity up by its
        declared identifier before deciding whether to create a new node,
        and there is no other way to express that query — `match()`'s
        `PatternQuery` has no property-value predicate, only an entity
        type. Added in Phase 2, without raising the gap first, the same way
        Phase 1 added transactions and schema management beyond
        `00_ARCHITECTURE.md` §2.1's illustrative snippet.

        Takes no `tx`: it always reads committed state. A node written via
        `upsert_nodes(..., tx)` under a still-open transaction is **not**
        guaranteed visible to `find_node` until that transaction commits —
        confirmed empirically against the ArcadeDB adapter (Phase 5's HMP
        fixture work, `packages/demo_fixtures/hmp_graph.py`), which does
        not offer read-your-writes within one open transaction. A caller
        that needs an `on_match: reference` lookup to see an earlier write
        in the same batch must commit between the write and the lookup, not
        assume `find_node` sees into an open transaction."""
        ...

    async def search_nodes(
        self, query: str, principal: Principal, *, limit: int = 20
    ) -> list[Node]:
        """The Glass's global search box (`02_GLASS_FRONTEND.md`'s workspace
        layout) — `find_node` generalised across
        every entity type's declared `identifiers`
        (`schemas.domain.EntityTypeDef.identifiers`) instead of one
        caller-named `(entity_type, identifier_field)` pair, since the
        analyst does not know which type or field their query matches
        before searching.

        **Exact match, not full text.** `query` must equal a declared
        identifier value for a hit — no substring, prefix or fuzzy
        matching. `03_CONDUIT_MIDDLEWARE.md` §3.3 reserves "full text and
        embeddings" for OpenSearch, not wired into any deployment profile
        yet (Phase 6+/8); building fuzzy matching directly into this
        adapter's Gremlin would duplicate that future component and fight
        the boundary the docs already draw, for a capability (`TextP`-style
        predicates) this adapter has never needed and is not proven to
        support. This method is the v1 scope: it is a genuine capability
        gap `find_node` alone could not close (one caller-named field is not
        a search box), added the same way `find_node` grew `GraphPort` past its own
        illustrative sketch (`00_ARCHITECTURE.md` §2.1) — not a reason to
        also reach for fuzzy matching in the same change.

        Access-filtered exactly like every other read: a node whose
        identifier matches but whose handling excludes `principal` must not
        appear, count toward `limit`, or otherwise be detectable — the same
        existence-leak discipline `find_node` itself already proves.

        A node in a `gazetteer-*` dataset matches a request reader on its
        `name` alone, never on its gazetteer's source identifiers (rule 7,
        ADR-147 Amendment 1 decision 3b), inside the traversal, so neither
        a hit nor its absence tells the reader an identifier. No node of any
        dataset matches a request reader on an identifier only a gazetteer
        carries (`GAZETTEER_ONLY_IDENTIFIERS`, Amendment 3), as none is sent
        one; a search on those alone matches nothing."""
        ...

    async def suggest_locations(
        self, name: str, principal: Principal, *, limit: int = 20
    ) -> list[Node]:
        """The geocoder's own candidate retrieval, a disclosed gap — `services/geocoder/
        match.py`'s `match_place_mention` scores caller-supplied
        candidates but has never had a way to find its own; this closes
        that gap for `Location.name` specifically.

        **Deliberately not `search_nodes`, and not full text.**
        `search_nodes` (above) is exact-identifier match, generalised
        across every entity type's `identifiers` — extending it to fuzzy/
        prefix matching would break its own documented contract and, per
        its docstring, "fight the boundary" `03_CONDUIT_MIDDLEWARE.md`
        §3.3 and `04_VAULT_BACKEND.md` draw around full text and
        embeddings living in OpenSearch (Phase 6+/8, not wired into any
        deployment profile yet). This method does not build that
        capability either: it is a coarse, bounded, graph-native prefix/
        substring scan over `Location.name` only — not a Lucene/full-text
        index, no relevance scoring, no tokenisation pipeline — proportionate
        to the geocoder's own "not Splink-grade" scope (`services/geocoder/
        match.py`), which re-scores whatever this returns with `difflib`.

        Access-filtered exactly like every other read: a `Location` whose
        `handling` excludes `principal` must not appear, count toward
        `limit`, or otherwise be detectable."""
        ...

    async def suggest_nodes(
        self,
        prefix: str,
        principal: Principal,
        *,
        limit: int = 10,
        options: SuggestOptions | None = None,
    ) -> NodeSuggestions:
        """The Glass search box as the analyst types (ADR-059): nodes whose declared identifiers
        or indexed string properties **start with** `prefix`, case-sensitively, unless `options`
        (ADR-061) asks for `contains`, an exact match, case to be ignored, or only some types. A
        type name the ontology does not have is refused with `ValueError`. A separate read
        from `search_nodes`, which stays an exact match (its contract, and the reason
        `suggest_locations` is separate too).

        Bounded and graph-native, not full text: a prefix scan of only the entity types that
        carry a suggestable field, label first (an unlabelled lookup scans every vertex,
        ADR-058 Amendment 9). An empty `prefix` is refused with `ValueError`; the Conduit also
        refuses one shorter than its minimum, so a bare scan is never asked for.

        Never truncates silently (rule 2): returns at most `limit` nodes and sets `more` when
        another visible node matched. Access-filtered like every read (rule 3): a node whose
        `handling` excludes `principal` must not appear, count toward `limit` or set `more`.

        A node in a `gazetteer-*` dataset matches a request reader on its `name` alone, never on
        its gazetteer's source identifiers (rule 7, ADR-147 Amendment 1 decision 3b), inside the
        traversal, so the rows, `more` and any count follow it. No node of any dataset matches a
        request reader on an identifier only a gazetteer carries (`GAZETTEER_ONLY_IDENTIFIERS`,
        Amendment 3)."""
        ...

    async def expand(self, req: ExpandRequest, principal: Principal) -> Subgraph: ...

    async def reaching(
        self,
        node_ids: Sequence[NodeId],
        steps: int,
        target_type: str,
        principal: Principal,
    ) -> dict[NodeId, Node]:
        """R254 (the owner, 11 December 2026): for many subjects at once, which reach a node of
        `target_type` within `steps` links, by any links the principal may see, and the node each
        reaches first: the fewest links away, then the smallest id. A subject that reaches none,
        that the principal may not see, or that does not exist, is not in the answer, and the
        three are told apart by nothing. A subject is never its own answer.

        **Access control at every hop, in the adapter (rule 3).** The subject, each link, each node
        passed through and the node reached all pass the access step, as `expand`'s do: a hidden
        node of `target_type` is no answer, and a hidden node or link in the middle joins nothing,
        so neither the answer nor which node is named in it can show that a hidden one exists.

        **Set-based, and bounded.** One read answers many subjects: the adapter takes them in
        chunks and passes the ids as bound parameters, never written into the query's text, so one
        compiled query serves every chunk. It stops each walk at the first node of `target_type`.
        A cancelled caller stops it between chunks: a query already sent runs to its end in the
        store, so the work stops within one chunk.

        **Refusals, the same in every adapter and fake (`check_reach`):** a bare `str` for
        `node_ids` is a `TypeError`; `steps` outside 1 to `REACH_STEPS_MOST` is a `ValueError`. No
        ids give an empty answer and send no query."""
        ...

    async def edges_among(
        self,
        node_ids: Sequence[NodeId],
        principal: Principal,
        edge_types: list[str] | None = None,
    ) -> list[Edge]:
        """Every edge whose two ends are both in `node_ids` (ADR-098 decision 1): the links among
        what is on screen, which an expansion (the seed's own links only) leaves out. Each edge
        once. Access-filtered in the adapter (rule 3): an edge the principal may not see, or one
        whose other end they may not see, is absent and counted nowhere. `edge_types` narrows to
        those logical types. An empty or one-node set has none."""
        ...

    async def paths(self, req: PathRequest, principal: Principal) -> list[Path]: ...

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
        """ADR-116 decision 5: the simple routes of exactly `length` links from `source` to
        `target` — at most `limit` of them, with `more` set when others exist (rule 2) — found with
        the access predicate at every step, as `paths` is (01 §6.3): a route through a node or link
        the principal cannot see is never found, so nothing here, nor the fewest degrees a caller
        works out from it, can show that one exists. A `NOT_SAME_AS` link (an analyst's judgement
        that two records are different people) is never a step on a route."""
        ...

    async def match(self, pattern: PatternQuery, principal: Principal) -> Subgraph: ...

    async def match_count(
        self, pattern: PatternQuery, principal: Principal, *, ceiling: int
    ) -> int:
        """`spec/02_GLASS_FRONTEND.md` §3.3's "estimated result count" for the visual query
        builder, and `08_ACCEPTANCE_SCENARIOS.md` B19's own "estimated count shown before
        running". **Principal-filtered.** A pattern's estimate is shown directly to the analyst, so
        it must be filtered by this same call, the same way `match()` itself is — an unfiltered
        count here is exactly what the Glass must never see, and the same
        existence-leak-by-aggregate access control must prevent, not a shortcut.

        Compiles the identical access-filtered traversal `match()` does (same `has_access`
        injected at every step) up to a `.dedup().count()` tail in place of `match()`'s own
        `.select(...).by(elementMap())` — cheaper (no property hydration) while guaranteeing the
        count and the eventual result set can never disagree about *who* is let through, only
        about how many are materialised.

        `ceiling` bounds the traversal's own `.limit()` before `.count()` — a real, unavoidable
        cost bound for a weakly-constrained pattern, not `pattern.limit` itself (a caller
        deciding whether a match needs the job hand-off, `03_CONDUIT_MIDDLEWARE.md` §3.3, must
        see past `pattern.limit` to know how far past it the true count goes). A returned count
        equal to `ceiling` means "at least `ceiling`", never a claim that `ceiling` is the exact
        total — the caller is the one that knows whether its own `ceiling` was exact or a floor,
        since this method's own return type carries no such flag itself."""
        ...

    async def neighbourhood_stats(
        self, node_id: NodeId, principal: Principal
    ) -> NeighbourhoodStats: ...

    async def dataset_footprints(
        self, dataset_ids: Sequence[str], principal: Principal
    ) -> dict[str, DatasetFootprint]:
        """ADR-143 Amendment 2 decision 2: for each dataset asked, what `principal` may read of it,
        as counts: its live nodes and links, their properties' size and its pictures' file sizes.
        Admin › Datasets reads each case's analyst layer this way, for cases the administrator is
        no member of: the dataset is the one asked, in place of the principal's own, and
        **everything else is the access step every read uses** (classification, handling code and
        unit, reverted and superseded; a link counts only with both ends readable by those, its
        ends in whichever dataset, so a link drawn from a loaded node counts), so a hidden
        item is in no count and no size (rule 3; ADR-124 decision 10). Counted in the store's own
        query: no element, id, label, property or object ref leaves it. Every id asked is answered,
        zeros for one with nothing readable, so the answer says nothing of which exist."""
        ...

    async def dataset_items_by_load(
        self, dataset_id: str, principal: Principal
    ) -> dict[str | None, int]:
        """FC15, Load data's provenance report ("Where the items come from"): the dataset's live
        nodes `principal` may read, counted by the load that wrote them (`audit.load_id`; `None` for
        what no load wrote). As `dataset_footprints`, the dataset asked stands in place of the
        reader's own and everything else is the access step every read uses (classification,
        handling code and unit, reverted and superseded), counted in the store's own query (rule 3):
        no element, id, label or property leaves it, and a load with nothing the reader may read is
        not answered, so a zero says nothing of what exists."""
        ...

    async def type_counts(self, principal: Principal) -> TypeCounts:
        """`06_DECISIONS.md` ADR-100: how many nodes of each entity type and links of each link
        type `principal` can see. Counted in the store with the access step (rule 3): a hidden or
        other-dataset node is in no count, and a link counts only when both its ends can be seen."""
        ...

    async def most_connected(
        self,
        principal: Principal,
        *,
        entity_type: str | None = None,
        limit: int = 10,
        offset: int = 0,
    ) -> RankedNodes:
        """`06_DECISIONS.md` ADR-100: nodes by degree, most first, ties by id; of one entity type
        when named. A degree counts only links `principal` can see to nodes it can see, so a
        ranking is the same as in a graph where nothing hidden existed (rule 3). `total` is how
        many nodes are ranked; a page past the end is empty, never a slice that looks whole."""
        ...

    async def busiest_links(
        self,
        principal: Principal,
        *,
        edge_type: str | None = None,
        limit: int = 10,
        offset: int = 0,
        node_id: str | None = None,
    ) -> RankedLinks:
        """`06_DECISIONS.md` ADR-100 decision 5: links by how many records each stands for
        (`occurrences`), most first, ties by id, of one link type when named, each with both its
        ends. Only links `principal` can see whose two ends it can see are ranked or counted in
        `total` (rule 3); a page past the end is empty. With `node_id` (Amendment 8), only that
        node's own links are ranked — how a dense node is brought to the canvas with its N busiest
        rather than all or nothing — under exactly the same access rules."""
        ...

    async def link_structure(
        self, principal: Principal, *, max_nodes: int, max_edges: int
    ) -> LinkStructure:
        """`06_DECISIONS.md` ADR-100 Amendment 5: every node and link `principal` can see, as only
        its structure (ids, types, ends, weights), for the case's groups. Access in the read
        (rule 3): a hidden node is absent and so is every link to it. Over a cap it raises
        `SubgraphTooLarge` with the counts of what the principal can see, never a slice (rule 2);
        the counts are taken first, so a breach is cheap."""
        ...

    async def recent_loads(self, principal: Principal, *, limit: int = 10) -> RecentLoads:
        """`06_DECISIONS.md` ADR-100 decision 7, Amendment 6: what `principal` can see, grouped by
        the load that wrote it (`audit.load_id`; `None` for what no load wrote), the newest first
        by its newest element, ties by id. Only visible nodes, and visible links whose two ends are
        visible, are counted, and a load that wrote nothing visible is not listed (rule 3); `total`
        is how many loads are."""
        ...

    async def recently_confirmed(
        self, principal: Principal, *, limit: int = 10
    ) -> RecentlyConfirmed:
        """`06_DECISIONS.md` ADR-100 decision 7, Amendment 6: the nodes `principal` can see whose
        provenance says an analyst confirmed them, the latest first, ties by id; `total` is how
        many. A superseded revision is not one (rule 3's access step excludes it)."""
        ...

    async def shared_contacts(
        self,
        node_id: NodeId,
        principal: Principal,
        *,
        edge_type: str,
        min_shared: int = 2,
        limit: int = 10,
    ) -> SharedContacts:
        """`06_DECISIONS.md` ADR-100 Amendment 7 decision 4: the nodes linked by `edge_type` to at
        least `min_shared` of the nodes `node_id` links to by it, most shared first, ties by id,
        with how many there are. Every link and node on the way passes the access step (rule 3):
        a hidden contact or link is in no count. A node the principal cannot see shares with
        nobody."""
        ...

    async def connection_strengths(
        self,
        edge_ids: Sequence[EdgeId],
        principal: Principal,
        *,
        influencers: Sequence[ActiveInfluencer],
        composition: StrengthComposition = "standard",
    ) -> list[LinkStrength]:
        """`06_DECISIONS.md` ADR-139 decisions 2, 5 and 9: each link of `edge_ids` the principal
        may see (the link and both its ends, as `get_edges`), with its connection strength: its
        stored weight with the `influencers` that apply to it (`ontology/influencers.py`), ordered
        by id. A hidden or absent id is left out, as `get_edges` leaves it out.

        A triggered influencer applies only where an **evidencing record the principal may see**
        exists: a node of the trigger's type whose property holds one of its values, at one end of
        the link, or linked to both ends by links the principal may see (rule 3). A record they
        may not see, or a record reached only over a link they may not see, changes nothing; so
        the strength is the strength in a world without it. A **dataset-triggered** influencer
        (Amendment 2) applies only where the link belongs to one of its datasets that the
        principal may read. Nothing is stored.

        `composition="client_parity"` (Amendment 2): the strength is the link's rarity term plus
        the adds that apply (`ontology/influencers.py`'s `parity_strength`), worked out in each
        dataset the link belongs to and the principal may read, the highest kept and named. The
        term is `1 − 1/n`, `n` the links of the link's type in that dataset the principal may see
        (the link and both its ends), so a hidden link is in no `n`."""
        ...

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
        """`06_DECISIONS.md` ADR-139 decision 4 and Amendment 2: shared-attribute rarity over what
        the principal may see. For two visible entities `u`, `v` of one type, an attribute (a
        shared value) is a visible node (of no type in `exclude_types`) linked to each by a
        visible link. **`measure="share"`, the client's and the default:**

            rarity(a)    = 1 − C(k(a), 2) / Σ_b C(k(b), 2)
            rarity(u, v) = the highest rarity(a) over the values they share

        where `k(a)` is how many entities of their type the principal may see linked to `a` by a
        link they may see, and `b` runs over every visible value of `a`'s type in scope.
        **`measure="idf"`:**

            rarity(u, v) = Σ over shared attributes a of ln(N_visible / df_visible(a))

        where `N_visible` is how many entities of their type the principal may see in scope, and
        `df_visible(a)` how many of those are linked to `a` by a link they may see. **Scope**
        `"dataset"`: worked out in each dataset `u`, `v` and `a` all belong to, the highest kept
        and named (no dataset in common: no score); `"case"`: across every dataset the principal
        may read. Never stored, never over the corpus: a hidden entity sharing `a` is in no count,
        so the score is the score in a world without it.

        `node_values`: for each of `node_ids` the principal may see, its highest rarity with
        another of `node_ids` (`partners="among"`) or with any visible entity of its type
        (`"any"`); none when nothing scores above 0. `pairs`: each requested pair, with its
        shared attributes ranked by their contribution, highest first; in `"any"` mode, also each
        node's best pair. More than `cap` pairs to score, or (`share`) more than `cap` holders to
        read for the sums, is `RarityTooLarge`, never scored in part (rule 2).

        `composition="client_parity"`: each pair returned also carries its parity score, the
        rarity plus the adds of the `influencers` naming `SHARED_VALUE` that apply in the dataset
        (a dataset-triggered one only where the principal may read it), on the client's scale and
        drawn on 0–1."""
        ...

    async def apply_schema(self, schema: OntologySchema) -> SchemaReport: ...
    async def revert_schema(self, to_version: int) -> SchemaReport: ...

    async def list_nodes(
        self,
        entity_type: str,
        principal: Principal,
        *,
        cursor: NodeId | None = None,
        limit: int = 500,
    ) -> ListNodesPage:
        """The first bulk read this port has ever had — `06_DECISIONS.md`
        ADR-025: the corpus-wide resolution trigger needs "every `Person`
        node," and nothing before this could produce it (`find_node`/
        `search_nodes` need an exact identifier value, `expand`/`paths`
        need a known seed, `match` needs a bounded pattern). Paginated,
        access-controlled exactly like every other read.

        **Cursor: keyset on `id`, not an offset.** `NodeId`s are ULIDs —
        lexicographically sortable and fixed at creation
        (`01_DOMAIN_MODEL.md` §2) — so `cursor` is the last id already
        returned and a page selects `id > cursor`, ordered by `id`. This is
        not snapshot isolation: a node written *after* a scan starts is
        picked up by a later page in the ordinary case (its id sorts after
        the current cursor), never duplicated, and a node that already
        existed is visited exactly once regardless of what else is written
        concurrently while the scan runs. `06_DECISIONS.md` ADR-025's own
        "re-run whole, never resume from a checkpoint" recovery model is
        what makes this an acceptable trade rather than a defect: a node
        missed by one pass (only possible under ULID clock skew across
        writers) is corrected by the next triggered run, not by this
        method trying to guarantee a perfect snapshot it cannot cheaply
        give.

        **Not `limit_exceeded`'s contract.** That typed error is
        analyst-facing — three interactive options a person chooses
        between (`03_CONDUIT_MIDDLEWARE.md` §4). This method's only caller
        is a service principal that pages; there is no one to offer a
        choice to. `ListNodesPage.next_cursor is None` is the sole signal
        of exhaustion, never an empty `nodes` list on its own — a page can
        legitimately return zero *visible* nodes while more exist further
        on, if this page's key range happens to be entirely hidden from
        `principal`. A caller that pages once and treats it as the whole
        population recreates, one layer up, exactly the silent truncation
        rule 2 forbids this port from producing itself.

        Access-filtered exactly like every other read: a node hidden from
        `principal` must not appear, must not count toward `limit`, and
        the pagination shape itself (page count, last page size, whether a
        final page carries a `next_cursor`) must be identical to a graph
        where that hidden node never existed — the same existence-leak
        discipline `find_node`/`search_nodes` already prove, extended to a
        paginated result."""
        ...

    async def vault_subgraph(
        self, principal: Principal, *, max_nodes: int, max_edges: int
    ) -> Subgraph:
        """`06_DECISIONS.md` ADR-057: every node and edge `principal` can see in the graph this
        adapter is connected to (under ADR-056, one vault's graph; a case supplies only the
        authorisation, never the scope). The overview's read.

        **Access control is in the read itself,** like every other (`CLAUDE.md` rule 3): a hidden
        node is absent, is not counted, and its edges are absent. A count of hidden elements is
        what the Conduit must never pass on, and `Subgraph` has no field for one.

        **Never a slice (rule 2).** Over `max_nodes` or `max_edges` this raises `SubgraphTooLarge`
        carrying the counts of what the principal can see; it never returns a subset. The adapter
        counts before it reads, so a breach is cheap.

        **Not paged, deliberately.** The caller needs the whole subgraph at once to find
        communities; the caps (the working set's 50,000 and 250,000) bound it. A page that looked
        like the whole
        would be the silent truncation rule 2 forbids, which is why `list_nodes`' cursor is not
        reused."""
        ...

    async def revert_elements(
        self,
        node_ids: Sequence[NodeId],
        edge_ids: Sequence[EdgeId],
        tx: TxId,
        *,
        by: PrincipalId | None = None,
        at: datetime | None = None,
    ) -> None:
        """Marks existing elements reverted (`AuditStub.reverted`,
        `01_DOMAIN_MODEL.md` §2.4) — `services/ingest/load_revert.py` is
        its caller for a load, and `scripts/revert_promotion.py` (through
        `drawn_merge.MergeCommit.undo_writes`) for a drawn merge's own
        writes, its copies and links (ADR-143 Amendment 7). A reverted
        element is invisible to every read
        method afterwards, any principal, the same way a hidden record is
        invisible to an unauthorised one; it is never actually deleted, so
        the audit trail stays intact. No `principal` argument, matching
        `upsert_nodes`/`upsert_edges` — this is a backend write attributed
        by the caller's own audit trail (the load ledger), not a
        principal-scoped read.

        Each id is resolved to its stored type through that type's unique `id` index, nodes among
        the vertex types and links among the edge types only, and set reverted by SQL on that
        type, in chunks. An id held by two types of one kind raises `AmbiguousElementId` before
        anything is written. Setting the flag again changes nothing, so a rerun is safe.

        **The record of a deletion** (SE9, ADR-144 Amendment 7): the same statement that sets
        `reverted` sets `reverted_at` (`at`, else the adapter's clock, UTC) and `reverted_by` (`by`,
        the principal who acted, `None` where the caller names none), in the same transaction, so a
        rolled-back revert records nothing. Nothing reads them: `count_deleted_visible` counts by
        the flag, so a deletion made before they were kept counts all the same. A rerun sets them
        again."""
        ...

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
        """ADR-110 Amendment 6 point 3, as Amendment 15 leaves it: no refresh calls this since
        Amendment 15 (a full snapshot withdraws its dropped rows' events alone, never an element);
        it stays in the port, with its conformance, for `restore_withdrawn`'s records made before.
        Each live one of `node_ids`/`edge_ids` is set reverted, so every read leaves it out for
        every reader with no read changed, and `audit.withdrawn_by_load` records the refresh.
        An element already reverted is left as it is (it is not this load's to
        restore). Unknown ids and none are a safe no-op; resolved as `revert_elements` resolves
        them, refusing an ambiguous id. Records `reverted_at` and `reverted_by` with the flag, as
        `revert_elements` does."""
        ...

    async def restore_withdrawn(self, load_id: str, tx: TxId) -> RestoredElements:
        """The revert of the refresh `load_id`: every element it withdrew is live again, its
        `withdrawn_by_load` cleared. Nothing else is touched, never an element reverted for another
        reason (the revert of the load that made it clears `withdrawn_by_load`, so it is not found
        here), and never a link whose pair (type and ends) has a live link written since: each link
        is written once, so that one stays withdrawn. Running it again restores nothing. The
        restored element is live again, so `reverted_at` and `reverted_by` are cleared with the flag
        (a deletion taken back is not one)."""
        ...

    async def promote_elements(
        self,
        node_ids: Sequence[NodeId],
        edge_ids: Sequence[EdgeId],
        dataset_id: str,
        load_id: str,
        tx: TxId,
    ) -> None:
        """ADR-143 decision 8: a promotion's one load. Each element gains `dataset_id` in its
        `datasets` (ADR-099 decision 2's union: the same element, never a copy, never a merge of
        two) and is stamped `promoted_by_load = load_id`; nothing else of it changes (its marking,
        its provenance, its `analyst_drawn` class). Every id must be a live element not promoted by
        another load already, or the call raises `NotPromotable` before anything is written (all
        or nothing). A backend write, as
        `revert_elements` is: no principal; the caller checks what the proposer may promote."""
        ...

    async def revert_promotion(self, load_id: str, dataset_id: str, tx: TxId) -> PromotionReverted:
        """The revert of promotion `load_id`: `dataset_id` taken back from exactly the elements
        that load promoted, and their stamp cleared, so each is in the analyst layer only again.
        Nothing else is touched; running it again takes back nothing."""
        ...

    async def withdraw_layer(
        self,
        dataset_id: str,
        withdrawal: str,
        tx: TxId,
        *,
        by: PrincipalId | None = None,
        at: datetime | None = None,
    ) -> PromotionReverted:
        """A removed case's layer deleted (ADR-143 Amendment 2 decision 1): every live element
        whose `datasets` is exactly `[dataset_id]` is set reverted (`withdrawn_by_load =
        withdrawal`), never deleted, so the audit keeps it. An element holding another dataset too
        (one promoted from the layer) is never touched. Records `reverted_at` and `reverted_by` with
        the flag, as `revert_elements` does."""
        ...

    async def live_edges_touching(
        self, node_ids: Sequence[NodeId], tx: TxId | None = None
    ) -> set[EdgeId]:
        """ADR-127 Amendment 6. The ids of the live links (neither reverted nor superseded) with
        one of `node_ids` at either end, **whatever the caller may read**: no principal, no access
        step. For the revert alone, to tell whether a link outside the load being reverted rests on
        a node the load created (a later load may only have referenced the node, which its record
        keeps as a count). A route must never call it
        (`tests/test_unfiltered_node_lookup_confined.py`). Each id once however often given; no ids
        give the empty set; a bare `str` is a `TypeError`. Given `tx`, read inside that open
        transaction (ADR-143 Amendment 5 decisions 8 and 12: a promotion's revert reads and writes
        as one view), so a link it has written and not yet committed is seen; only a link between
        nodes already committed is tested (the revert reads before it writes)."""
        ...

    async def live_nodes_naming_geometry(
        self, geometry_refs: Sequence[str]
    ) -> dict[str, set[NodeId]]:
        """As `live_edges_touching`, for the geometry partition: for each of `geometry_refs` that a
        live node (neither reverted nor superseded) names in its `geometry_ref`, the ids of those
        nodes, whatever the caller may read. A ref no live node names is absent from the answer.
        For the revert alone, so a point a later load's `Location` still names is not removed. No
        refs give `{}`; a bare `str` is a `TypeError`."""
        ...

    async def stored_writes(self, node_ids: Sequence[NodeId]) -> dict[NodeId, StoredNode]:
        """As `live_edges_touching`, for the last write to each node: its stored `audit.load_id`
        (`None` for a write outside a load) and whether it is reverted, whatever the caller may
        read and whatever the node's state (a superseded node is answered too). An id no node
        holds is absent. A write onto an existing node rewrites the load (a merge, even one by
        another load or by an upload, and a fresh create over a reverted node), so this is how the
        revert tells that a node it created has since been written by someone else, and whether an
        earlier attempt already reverted it, and whether a correction has superseded it (its
        successor is in no load's record), and the node that superseded it (`superseded_by`, which
        the alert store's repoint settle follows, ADR-109 Amendment 10). Graph data for the revert
        and that settle alone (rule 3): never passed to a reader. No ids give `{}`; a bare `str` is
        a `TypeError`."""
        ...

    async def stored_link_states(
        self, edge_ids: Sequence[EdgeId], *, edge_type: str | None = None
    ) -> dict[EdgeId, StoredLink]:
        """As `stored_writes`, for links: each stored link's `reverted` and `superseded` flags and
        its successor (`superseded_by`), whatever the caller may read, each id found through its
        type's unique `id` index, over every edge type, or `edge_type`'s alone when given (another
        type holding the id is then never reached). An id no link holds is absent. Over every type,
        an id two types hold is answered as the worst of them (superseded if either is, reverted
        only if both are), with `held_by` the number of types holding it. For the revert, which
        refuses a load whose created link an analyst has changed, and the alert store's repoint
        settle (ADR-109 Amendment 10) alone: never passed to a reader (rule 3). No ids give `{}`;
        a bare `str` is a `TypeError`."""
        ...

    async def read_link_state(
        self, edge_id: EdgeId, edge_type: str, tx: TxId | None = None
    ) -> LinkPriorState | None:
        """ADR-110 Amendment 16: the link of `edge_type` (the ontology's name) holding `edge_id`,
        exactly as stored, whatever the caller may read, through that type's unique `id` index
        alone (Amendment 18: a read names its type, so another type holding the id is never
        reached or told of); inside `tx` when given, so a load reads it before its own write in the
        same transaction. `None` if no link of that type holds the id. Graph data for the revert
        alone (rule 3): never passed to a view, report or log.

        **Opaque.** The state is the adapter's own stored form: `edge_type` is the ontology's name
        for the link's type, and `stored` is the record as the adapter keeps it.
        On ArcadeDB that is every stored property of the link (its `id`, ends, flattened and nested
        handling, `reverted`, `superseded_by` when set, `datasets`, `properties` and their
        flattened copies, `occurrences`, `weight`, `weight_components`, `provenance`, `basis`,
        `interval`, `audit`) except the store's own `@` fields and the flattened `valid_from` and
        `valid_to`, which a restore derives from `interval`. None of these changes unless the link
        is written: nothing the store keeps for itself (a read time, a counter) is among them, so a
        link nobody wrote reads back to the same `stored_digest`.
        It means something only to `restore_link_state` on the same adapter, which puts it back
        exactly (the conformance suite's round trip); no caller reads or interprets its parts,
        beyond `handling`, `revision` and `load_id`."""
        ...

    async def restore_link_state(self, state: LinkPriorState, tx: TxId) -> bool:
        """ADR-110 Amendment 16: puts the link back exactly as `state.stored` holds it, only while
        the link still reads back to `state.left_digest` (as the load left it, `stored_digest`),
        checked inside `tx`. `True` once it is back (and, nothing written, when it already reads
        back to `state.stored`, so a rerun finishes); `False`, nothing changed, for anything else:
        written since by any writer (a later load, a correction's `superseded_by`, a revert, a
        re-stamp of its datasets, a provenance strip), absent, or a state with no `left_digest`.
        The write is to the state's own type alone, never another type holding the same id. The
        link keeps `state.handling`, never a weaker marking. A write: the stamping wrapper's
        guards and after-write hooks run."""
        ...

    async def regrade_drawn(self, element_id: str, grading: Grading, original: Grading) -> bool:
        """Sets one live drawn node's or link's grade and its original (`provenance.drawn.grading`
        and `original_grading`) in place, and nothing else: no second write merges into it, so a
        link's occurrences, weight (ADR-120) and audit are left as they are, and a node keeps its
        resolution state (`06_DECISIONS.md` ADR-143 Amendment 6). Returns True when exactly that
        element was changed; False, writing nothing, when `element_id` names no live element
        (none, reverted or superseded) or one with no drawn assertion. An id held by two types
        raises `AmbiguousElementId`. `scripts/grading_change.py` is the only caller.

        No `principal` argument, like `strip_provenance_references`: an operator's write on the
        stored body, never a read, never routed through the Conduit. The named exception to
        ADR-080's "every change is a supersede": nothing is superseded, and the change is recorded
        in the audit trail by the command, with the original kept beside the new grade."""
        ...

    async def strip_provenance_references(self, prefix: str) -> int:
        """Removes every provenance entry whose `document_id` starts with `prefix` from every link
        in the Vault, superseded and reverted ones included, and returns how many links changed
        (ADR-124 decision 11). `scripts/strip_change_provenance.py` is the only caller: it removes
        the `manual:change:<old id>` and `manual:remove-picture:<old id>` entries that successors
        written before U10 carry, naming a link a reader of the successor may not be able to read.

        No `principal` argument, like `revert_elements`: it is an operator's one-off write on the
        stored body, not a read. It changes no claim, only a reference, which is the named
        exception to ADR-080's "every change is a supersede": nothing is superseded, `audit` is
        untouched, and the link keeps its other sources. Idempotent: a second call with the same
        prefix changes nothing and returns 0."""
        ...


SuggestMode = Literal["starts_with", "contains", "exact"]


@dataclass(frozen=True)
class SuggestOptions:
    """How `GraphPort.suggest_nodes` matches (ADR-061). The default is exactly ADR-059's: the
    value **starts with** what was typed, case-sensitively, on every type that carries a string
    identifier. `ignore_case` and `contains` cannot use an index, so they scan the labelled types;
    `types` (entity type names) narrows that scan."""

    mode: SuggestMode = "starts_with"
    ignore_case: bool = False
    types: tuple[str, ...] | None = None


@dataclass(frozen=True)
class NodeSuggestions:
    """What `GraphPort.suggest_nodes` found for a partial value: the first `limit` visible nodes,
    and whether more visible nodes matched. `more` is counted after the access filter, so it can
    never say that a hidden node exists (ADR-059)."""

    nodes: list[Node] = field(default_factory=list)
    more: bool = False


@dataclass(frozen=True)
class BulkEdgeResult:
    """What `BulkGraphLoader.bulk_load_edges` did, in full: nothing is dropped silently.

    `written` are the ids of the edges now stored, one per distinct pair. `collisions` are the
    aggregated writes whose pair was already stored; they were **not** written, and the caller
    routes them through `GraphPort.upsert_edges`, which merges (ADR-058 D3). `received` is how
    many `EdgeWrite`s arrived, so `received - len(written) - len(collisions)` is the number
    collapsed by aggregating repeated pairs in this call."""

    written: list[EdgeId] = field(default_factory=list)
    collisions: list[EdgeWrite] = field(default_factory=list)
    received: int = 0
    chunks: int = 0


@runtime_checkable
class BulkGraphLoader(Protocol):
    """An optional capability of a graph adapter (ADR-058): write a *set* of edges in bulk.

    `upsert_edges` is the low-volume path: it merges on write, weighs each edge against the live
    corpus and costs several store round trips per edge. A set that arrives together (an Ingest
    Studio publish, a seed) goes through this instead, and the engine falls back to chunked
    `upsert_edges` for an adapter that does not declare it. The contract:

    - **Validation is identical to `upsert_edges`.** Every edge is checked against the active
      ontology (type, properties, endpoint types) and the handling scheme. The loader is never
      trusted: a bad edge raises `OntologyError`, and it raises *before anything is written*.
    - **Endpoints already exist,** committed by the caller (a node written in the same load is
      written first). A missing endpoint raises `OntologyError`, as `upsert_edges` does.
    - **Repeated pairs are aggregated** by the one shared merge rule (`schemas.merge`): occurrences
      add, every provenance source is kept, the interval widens, the first write's id survives.
    - **A pair already stored is not written** and comes back in `collisions` (a reverted edge is
      not a collision, as in `upsert_edges`: a fresh edge starts).
    - **Weights are against the corpus as it stands at the end of the load** (existing edges plus
      this call's), with the formula and `WeightComponents` unchanged and `computed_at` the end of
      the load (`01_DOMAIN_MODEL.md` §6.1, ADR-058 D4).
    - **No `TxId`.** The call is too large for one transaction, so the adapter commits in chunks of
      `chunk_size` edges, each in its own. A failure part-way raises with the earlier chunks
      committed; the caller reverts by `load_id` and reruns, it does not resume (ADR-058 D6).
    - `progress(done, total)` is called after each chunk if given.
    """

    async def bulk_load_edges(
        self,
        edges: Sequence[EdgeWrite],
        *,
        chunk_size: int = 500,
        progress: Callable[[int, int], None] | None = None,
    ) -> BulkEdgeResult: ...


@runtime_checkable
class DescribesLoads(Protocol):
    """ADR-003 Amendment 2 point 6: an adapter that can say, read-only, the write commands it sends
    to load one row of a row template, every value a named parameter. Optional: an adapter that
    does not implement it cannot describe its writes, and the Studio says so."""

    def describe_load(self, template: RowTemplate) -> StoreCommands: ...
