"""The Working-Set Service's orchestration — `spec/03_CONDUIT_MIDDLEWARE.md`
§4, "the most important component in the Conduit". Owns four things
nothing else in the platform can safely do on its own: the cap check that
never truncates (counted over the reader's own projected view, ADR-124 decision 2),
the reconnect-or-resnapshot decision for the delta protocol (§3.2), and —
the divergence-review fix — the per-read handling projection §4 itself
requires: "The stored set is source-fidelity. The projection applied on
read is: resolution collapse at the session's τ, handling filter for the
principal, then delta computation."

**Why the store can hold more than one principal legitimately fetched.**
An investigation is not single-principal for its whole life: a shared
team investigation (`investigations.py`'s `owning_unit` is
unit-wide, not creator-only), means a later reader's own `Principal` may
be a different, less-privileged one than whoever's `expand()`/`seed()`
call originally populated a given node. `GraphPort`'s own access filtering
at the point of fetch is still the only thing that ever decides what gets
*written* — nothing here second-guesses that, and there is no unfiltered
port call anywhere in this class. What `_project`/`project_delta` add is
a *second*, independent filter for whoever is *reading* the store back,
using the same predicate the adapter's compiled Gremlin is built from
(`ontology.handling.principal_may_view`), so a stored node that one
principal was entitled to fetch is not disclosed to a different principal
who is not.

**A drawn item's cited document** (ADR-143 Amendment 8; slice GG4b). The stored bodies keep every
cited document, so every read that fills the working set is made inside `cited_documents_kept`; and
every send of a body to a person goes through `withhold_sources` with the result of one batched read
for the answer, made with the reader's principal (`_readable_documents`), never recorded and never
kept for a later one. A send made with no read withholds every cited document.

No count of what a reader may not read leaves this class (ADR-124 decision 1): a figure tied to a
seed, a link type or a colleague's action can be made to point at the one item it counts. The caps
are the same: each is counted over `_project` of the stored set for the reader asking, plus what the
request adds, so a stored item the reader may not read moves no figure they are shown.
"""

from __future__ import annotations

import asyncio
import json
import logging
from collections import OrderedDict
from collections.abc import Awaitable, Callable, Container, Iterable, Mapping, Sequence
from dataclasses import dataclass
from typing import Any

from services.api.access import narrow_to_visible
from services.api.cache import principal_class
from services.api.change_stream import ChangeStreamEntry, ChangeStreamWriter
from services.resolve.projection import DEFAULT_THRESHOLD, compute_clusters, diff_clusters
from valkey.asyncio import Valkey

from conduit_common.identity import new_edge_id, now_utc
from ontology.errors import HandlingSchemeError
from ontology.handling import (
    HandlingScheme,
    cited_documents,
    cited_documents_kept,
    principal_may_read,
    principal_may_view,
    readable_cited_documents,
    withhold_sources,
    without_legal_basis,
)
from ports.graph import GraphPort
from schemas.case_views import ViewFilter
from schemas.domain import (
    CONNECTIONS_SHOWN,
    NOT_SAME_AS,
    SAME_AS,
    AuditStub,
    ClusterId,
    Edge,
    EdgeId,
    EdgeWrite,
    ExpandRequest,
    Handling,
    Node,
    NodeId,
    Principal,
    Provenance,
    ProvenanceState,
    SourceRef,
    Subgraph,
)

from .access_index import ABSENT, AccessEntries, AccessSignature
from .models import (
    MAX_EDGES,
    MAX_NODES,
    AddedByIds,
    CardinalityPreview,
    ClusterExplanation,
    ClusterNotFoundError,
    DeltaAdd,
    DeltaRemove,
    DeltaRemoveSent,
    DeltaReplaceEdge,
    DeltaReplaceEdgeSent,
    DeltaReproject,
    DeltaSnapshot,
    DeltaViewOverCap,
    ExpansionOutcome,
    LimitExceeded,
    LimitExceededError,
    LinksAmongOutcome,
    NarrowingFilter,
    NodeNotInWorkingSetError,
    PairwiseExplanation,
    RemovedElement,
    RemovedRecord,
    ResolutionOutcome,
    SameNodeAssertionError,
    WorkingSetDelta,
    WorkingSetDeltaSent,
)
from .store import WorkingSetStorage

_log = logging.getLogger(__name__)


def _decode_comparison_vector(raw: Any) -> dict[str, Any] | None:
    if not isinstance(raw, str):
        return None
    result: dict[str, Any] = json.loads(raw)
    return result


#: ADR-124 decision 4: the only two reasons a `DeltaReproject` is sent with. What the service stores
#: is one of them too; an older entry may hold prose that names ids, and is sent as the threshold.
REASON_THRESHOLD = "resolution_threshold"
REASON_MANUAL = "manual_resolution"
#: Step 3h (ADR-124 Amendment 19): a reader's own clusters, sent as nodes enter their view.
REASON_ENTRY = "resolution_on_entry"


def _without_cluster(node: Node) -> Node:
    """A node as the shared path sends it (ADR-124 Amendment 19): with no cluster id. A cluster id
    is a node id
    (the cluster's root), and a cluster joined through a member one reader may not see tells them it
    is there,
    so the only cluster id a reader is ever sent is one computed for them (`_reader_clusters`). A
    value stored
    before the amendment is dropped here, on every read, and never reaches a reader."""
    if node.resolution.cluster_id is None:
        return node
    return node.model_copy(
        update={"resolution": node.resolution.model_copy(update={"cluster_id": None})}
    )


def _bodies(delta: WorkingSetDelta | WorkingSetDeltaSent) -> list[Node | Edge]:
    """The nodes and links `delta` carries whole, stored or sent."""
    if isinstance(delta, DeltaAdd | DeltaSnapshot):
        return [*delta.nodes, *delta.edges]
    if isinstance(delta, DeltaReplaceEdge | DeltaReplaceEdgeSent):
        return [delta.edge]
    return []


def _with_clusters(nodes: list[Node], clusters: Mapping[NodeId, ClusterId]) -> list[Node]:
    """`nodes` with the reader's own cluster ids set (`_reader_clusters`); a node in no cluster of
    more than one
    has none."""
    return [
        n.model_copy(
            update={"resolution": n.resolution.model_copy(update={"cluster_id": clusters[n.id]})}
        )
        if n.id in clusters
        else n
        for n in nodes
    ]


#: ADR-098 decision 1: an expansion that adds at most this many new nodes, into a view of at most
#: `AUTO_LINKS_MAX_VIEW_NODES`, also brings the links among its nodes and the view. Beyond either,
#: the canvas offers *Show links among these*.
AUTO_LINKS_MAX_NEW_NODES = 100
AUTO_LINKS_MAX_VIEW_NODES = 2_000

#: How many readable-signature sets one service keeps (`WorkingSetService._reader_counts`). Each is
#: a handful of short keys, so the bound is only a bound.
READABLE_CACHE_SIZE = 256

#: How many ids one membership read of the counted index takes (`_ReaderCounts.visible_among`).
_MEMBERSHIP_CHUNK = 5_000


class _SignaturesRenumbered(Exception):
    """The entries were read at another epoch than the signature table they would be judged by."""


@dataclass
class _ReaderCounts:
    """One reader's figures for a case, read at one moment (ADR-124 decision 2, Amendment 4): how
    many nodes and links are in their projected view, and what is needed to say whether some named
    ids are. Never the view itself: nothing the caps and previews need is the whole set.

    `readable` is the signature keys in use (a node or a link carries them) that the reader may
    read; `nodes` and `edges` are the sums of the store's counts over them (a link counts when its
    own signature and both ends' are readable, and an end that is not stored never is).
    `judgements` is the memo of which signature keys the reader may read, shared with the service's
    cache; a signature is judged when something carries it and not before.

    `epoch` is the epoch the signature table was read at. A rebuild that renumbers the signatures
    replaces it, and the numbers in entries read afterwards name other signatures than this table
    does; `would_add` notices (the entries carry the epoch they were read at), calls `reload`,
    which reads the counts again and replaces `signatures`, `readable`, `nodes` and `edges` here,
    and starts over. Callers read `nodes` and `edges` after `would_add`, never before."""

    store: WorkingSetStorage
    case: str
    principal: Principal
    scheme: HandlingScheme
    signatures: Mapping[str, AccessSignature]
    judgements: dict[str, bool]
    readable: frozenset[str]
    nodes: int
    edges: int
    epoch: str = ""
    reload: Callable[[], Awaitable[None]] | None = None

    def is_readable(self, key: str | None) -> bool:
        """Whether the reader may read signature `key`; one the store has no definition for (a
        signature stored since the counts were read) is not."""
        if key is None or key not in self.signatures:
            return False
        if key not in self.judgements:
            signature = self.signatures[key]
            self.judgements[key] = principal_may_read(
                signature.handling(), list(signature.datasets), self.principal, self.scheme
            )
        return self.judgements[key]

    def visibly_stored(self, entries: AccessEntries) -> tuple[set[NodeId], set[EdgeId]]:
        """Of the ids `entries` was read for, those in the reader's view now: a node whose
        signature they may read, a link whose own and both ends' signatures they may read."""
        nodes = {i for i, sig in entries.nodes.items() if self.is_readable(sig)}
        edges = {
            i
            for i, (sig, source, target) in entries.edges.items()
            if self.is_readable(sig)
            and self.is_readable(entries.ends.get(source))
            and self.is_readable(entries.ends.get(target))
        }
        return nodes, edges

    async def would_add(
        self,
        node_ids: Iterable[NodeId],
        edge_ids: Iterable[EdgeId],
        nodes: Iterable[Node] = (),
    ) -> tuple[int, int, AccessEntries]:
        """How many of these ids are not yet in the reader's view, and the entries they were judged
        by (also what says which of them the store holds at all).

        **A node the store does not hold completes the links stored at it.** Removing a node leaves
        its links stored with that end `absent`; when the node comes back they join the view
        whether or not the request names them. For each such new node the links at it are read
        (the adjacency holds them whether or not the node is stored), and each that the reader may
        read, whose other end is stored and readable or is one of the new nodes, is counted too
        (once, and not again if the request names it). `nodes` gives the bodies of the new nodes,
        which says whether a new node is readable; an id with no body is taken to be.

        **A renumbering between the counts and the entries** is met by reading the counts again
        and starting over, once; a second one raises (nothing is served from a table that keeps
        changing)."""
        for attempt in (0, 1):
            try:
                return await self._would_add_once(node_ids, edge_ids, nodes)
            except _SignaturesRenumbered:
                if attempt or self.reload is None:
                    raise
                await self.reload()
        raise AssertionError("unreachable")  # pragma: no cover

    async def _entries(
        self, node_ids: Sequence[NodeId], edge_ids: Sequence[EdgeId]
    ) -> AccessEntries:
        entries = await self.store.access_entries(self.case, node_ids, edge_ids)
        if entries.epoch != self.epoch:
            raise _SignaturesRenumbered
        return entries

    async def _would_add_once(
        self,
        node_ids: Iterable[NodeId],
        edge_ids: Iterable[EdgeId],
        nodes: Iterable[Node],
    ) -> tuple[int, int, AccessEntries]:
        node_list = list(dict.fromkeys(node_ids))
        edge_list = list(dict.fromkeys(edge_ids))
        entries = await self._entries(node_list, edge_list)
        visible_nodes, visible_edges = self.visibly_stored(entries)
        new_edges = len(edge_list) - len(visible_edges)
        arriving = [n for n in node_list if n not in entries.nodes]
        if arriving:
            bodies = {n.id: n for n in nodes}
            arriving_readable = {
                n: (
                    principal_may_read(
                        bodies[n].handling, bodies[n].datasets, self.principal, self.scheme
                    )
                    if n in bodies
                    else True
                )
                for n in arriving
            }
            at = await self.store.adjacent_edge_ids(self.case, arriving)
            completed_ids = sorted({e for es in at.values() for e in es} - set(edge_list))
            if completed_ids:
                links = await self._entries([], completed_ids)
                for sig, source, target in links.edges.values():
                    if self.is_readable(sig) and all(
                        arriving_readable[end]
                        if end in arriving_readable
                        else self.is_readable(links.ends.get(end))
                        for end in (source, target)
                    ):
                        new_edges += 1
        return len(node_list) - len(visible_nodes), new_edges, entries

    async def visibly_stored_among(self, node_ids: Iterable[NodeId]) -> set[NodeId]:
        """Of the named ids, those the store holds and the reader may read: the membership read of
        the counted access index, one entry per id asked about (ADR-124 decision 3). An id the store
        holds but the reader may not read is not in the result, exactly as one it does not hold is
        not: nothing downstream can tell them apart."""
        nodes, _ = await self.visible_among(node_ids, ())
        return nodes

    async def visible_among(
        self, node_ids: Iterable[NodeId], edge_ids: Iterable[EdgeId]
    ) -> tuple[set[NodeId], set[EdgeId]]:
        """Of the named node and link ids, those in the reader's view now: a node whose signature
        they may read, a link whose own and both ends' signatures they may read, an end that is not
        stored never. Read from the counted index in chunks (`_MEMBERSHIP_CHUNK` ids to a read), so
        that a restore's whole case is a bounded number of reads and no body. A renumbering met
        between the counts and the entries is handled as `would_add` handles it."""
        nodes: set[NodeId] = set()
        edges: set[EdgeId] = set()
        node_list = list(dict.fromkeys(node_ids))
        edge_list = list(dict.fromkeys(edge_ids))
        for start in range(0, len(node_list), _MEMBERSHIP_CHUNK):
            chunk = node_list[start : start + _MEMBERSHIP_CHUNK]
            nodes |= (await self._visible_chunk(chunk, []))[0]
        for start in range(0, len(edge_list), _MEMBERSHIP_CHUNK):
            chunk = edge_list[start : start + _MEMBERSHIP_CHUNK]
            edges |= (await self._visible_chunk([], chunk))[1]
        return nodes, edges

    async def _visible_chunk(
        self, node_ids: Sequence[NodeId], edge_ids: Sequence[EdgeId]
    ) -> tuple[set[NodeId], set[EdgeId]]:
        for attempt in (0, 1):
            try:
                entries = await self._entries(node_ids, edge_ids)
            except _SignaturesRenumbered:
                if attempt or self.reload is None:
                    raise
                await self.reload()
            else:
                return self.visibly_stored(entries)
        raise AssertionError("unreachable")  # pragma: no cover

    async def visible_node_ids(self) -> set[NodeId]:
        """The ids of the reader's visible nodes. Only for a view the counts have shown to be
        small (`expand` asks the graph for the links among them): reads the store's node entries."""
        return {
            node_id
            for node_id, sig in (await self.store.stored_node_signatures(self.case)).items()
            if self.is_readable(sig)
        }


@dataclass(frozen=True)
class Restored:
    """What a restore makes: the snapshot that is stored and published, which every reader projects
    to their own view (ADR-124 decision 6), and the restorer's own response, which is that snapshot
    projected for the restorer and never the stored whole."""

    published: DeltaSnapshot
    response: DeltaSnapshot


@dataclass(frozen=True)
class RevertRemoval:
    """One case a revert removed elements from, and the stored removal it appended: published as it
    is (`notify.publish_delta`), which projects it for each connected reader."""

    investigation_id: str
    delta: DeltaRemove


class WorkingSetService:
    def __init__(
        self,
        graph: GraphPort,
        store: WorkingSetStorage,
        handling_scheme: HandlingScheme,
        *,
        valkey: Valkey | None = None,
    ) -> None:
        self._graph = graph
        self._store = store
        self._scheme = handling_scheme
        # Optional, default `None` — every existing test constructing this service directly keeps
        # working unchanged; `app.py`'s own production wiring passes the real client. When given,
        # a manual `SAME_AS`/`NOT_SAME_AS` write publishes to the corpus-wide change stream
        # (`06_DECISIONS.md` ADR-037's own amendment names manual assertion, B11's mechanism, as
        # one of its three accepted producers — `services/api/change_stream.py`'s own docstring).
        self._valkey = valkey
        #: Which signatures a reader may read, by (case, epoch, signatures version, access class):
        #: see `_reader_counts`. Per service, never shared between processes or between stores.
        self._readable: OrderedDict[tuple[str, str, int, str], dict[str, bool]] = OrderedDict()
        #: How many times a reader's view could not be counted against the caps because a
        #: signature in use carries a handling code the scheme no longer defines (the cap check
        #: was skipped). Never expected to move; each is also logged.
        self.uncountable_views = 0

    @property
    def publisher(self) -> Valkey | None:
        """The client a caller publishes `remove_reverted`'s returned removals on
        (`notify.publish_delta`); `None` where this service was built without one (ADR-109
        Amendment 11: an alert path's purge is published to connected canvases at once)."""
        return self._valkey

    def _project(
        self,
        nodes: Sequence[Node],
        edges: Sequence[Edge],
        principal: Principal,
        known: Mapping[NodeId, Node] | None = None,
        readable_documents: Container[str] | None = None,
    ) -> tuple[list[Node], list[Edge], int]:
        """The read-time handling filter `03_CONDUIT_MIDDLEWARE.md` §4
        requires. An edge is visible only if both its own handling block
        clears *and* both endpoints are among the visible nodes — an edge
        whose handling alone would pass but which points at a node this
        principal cannot see would itself disclose that hidden node's
        existence, exactly the leak `principal_may_view` exists to
        prevent at node level."""
        # A link's ends are judged against `nodes` and, where given, the rest of the working set
        # (`known`): a delta replayed or pushed alone carries only its own nodes, and a link from
        # one of them to a node already on the canvas is the reader's to see (9 October 2026: it was
        # dropped as though hidden). A link whose end is in neither has left the view: it is left
        # out, since nothing is withheld from the reader by it.
        ends = {**(known or {}), **{n.id: n for n in nodes}}
        readable = {
            node_id
            for node_id, n in ends.items()
            if principal_may_read(n.handling, n.datasets, principal, self._scheme)
        }
        # ADR-130 Amendment 2: each element is sent with its sources only where every dataset it
        # belongs to is one the reader's case reads. A copy: the stored bodies keep the record.
        visible_nodes = [
            _without_cluster(withhold_sources(n, principal, readable_documents))
            for n in nodes
            if n.id in readable
        ]
        visible_edges: list[Edge] = []
        hidden_edges = 0
        for e in edges:
            if e.source not in ends or e.target not in ends:
                continue
            if (
                principal_may_read(e.handling, e.datasets, principal, self._scheme)
                and e.source in readable
                and e.target in readable
            ):
                visible_edges.append(withhold_sources(e, principal, readable_documents))
            else:
                hidden_edges += 1
        hidden_count = (len(nodes) - len(visible_nodes)) + hidden_edges
        return visible_nodes, visible_edges, hidden_count

    async def _readable_documents(
        self, elements: Sequence[Node | Edge], principal: Principal
    ) -> frozenset[str]:
        """ADR-143 Amendment 8 items 2 and 3: of the documents the drawn elements among `elements`
        cite, those `principal` may read now, by one `get_nodes` for all of them. It asks the
        reader's own question through the adapter's access step; an answer that cites nothing
        makes no read, and a read that fails keeps nothing. A service built with no graph keeps
        nothing."""
        if self._graph is None:
            return frozenset()
        return await readable_cited_documents(elements, principal, self._graph.get_nodes)

    async def _projected(
        self,
        deltas: Sequence[WorkingSetDelta],
        principal: Principal,
        known: Mapping[NodeId, Node] | None = None,
    ) -> list[WorkingSetDeltaSent]:
        """`deltas` as `principal` is sent them, with **one** batched read of the documents their
        drawn elements cite for all of them (a frame, a catch-up, a restore's answer). What is
        asked about is what `project_delta` would send, so a document cited only by an element
        this reader is not sent is not asked about."""
        sent: list[Node | Edge] = []
        for delta in deltas:
            if cited_documents(_bodies(delta)):
                with cited_documents_kept():
                    sent += _bodies(self.project_delta(delta, principal, known))
        documents = await self._readable_documents(sent, principal)
        return [self.project_delta(delta, principal, known, documents) for delta in deltas]

    async def _projected_membership(
        self, nodes: Sequence[Node], edges: Sequence[Edge], principal: Principal
    ) -> tuple[list[Node], list[Edge]]:
        """Stored bodies as `principal` may see them (`_project`), with one batched read of the
        documents the drawn ones cite."""
        snapshot = DeltaSnapshot(seq=0, nodes=list(nodes), edges=list(edges))
        (sent,) = await self._projected([snapshot], principal)
        assert isinstance(sent, DeltaSnapshot)
        return sent.nodes, sent.edges

    def project_delta(
        self,
        delta: WorkingSetDelta,
        principal: Principal,
        known: Mapping[NodeId, Node] | None = None,
        readable_documents: Container[str] | None = None,
    ) -> WorkingSetDeltaSent:
        """Re-filters one already-recorded delta for `principal` — the
        replay-on-reconnect path (`sync`) and the live WebSocket push
        (`app.py`'s `_forward_notifications`) both need this: a delta
        recorded when a *different* principal populated the store must
        not reach *this* principal's socket or reconnect catch-up
        verbatim. It returns the delta alone: how much it hid is not reported to anyone
        (ADR-124 decision 1).

        **Every delta is projected** (decision 4): a removal names ids and a replacement names two
        links, so each carries a record of what it names (`DeltaRemove.removed`,
        `DeltaReplaceEdge.removed`) from which this decides what `principal` is sent, and the
        sent forms never hold the record. A reproject is sent with a fixed reason code and only
        the cluster keys the reader may read. `known` is the working set's nodes, which a link's
        ends and a cluster's keys are judged against; without it no end or key can be judged and
        none is sent. `readable_documents` is the answer's batched read (`_projected`); given
        none, no drawn item's cited document is sent (ADR-143 Amendment 8)."""
        if isinstance(delta, DeltaAdd):
            nodes, edges, _ = self._project(
                delta.nodes, delta.edges, principal, known, readable_documents
            )
            return delta.model_copy(update={"nodes": nodes, "edges": edges})
        if isinstance(delta, DeltaSnapshot):
            nodes, edges, _ = self._project(
                delta.nodes, delta.edges, principal, None, readable_documents
            )
            # `withheld` is `sync`'s full snapshot's alone (ADR-124 decision 5): whatever a stored
            # snapshot carries, replayed or pushed, is not sent.
            return delta.model_copy(update={"nodes": nodes, "edges": edges, "withheld": None})
        if isinstance(delta, DeltaRemove):
            return self._project_removal(delta, principal, known)
        if isinstance(delta, DeltaReplaceEdge):
            return self._project_replacement(delta, principal, known, readable_documents)
        if isinstance(delta, DeltaReproject):
            # ADR-124 Amendment 19: a marker, never another reader's cluster ids. A value is a node
            # id,
            # and a cluster another reader formed through a member this one may not see would tell
            # them it is there (rule 3). Stored reprojects from before the amendment carry ids; none
            # is sent. The reader's own clusters come with their own reads (`_reader_clusters`).
            return DeltaReproject(
                seq=delta.seq,
                reason=REASON_MANUAL if delta.reason == REASON_MANUAL else REASON_THRESHOLD,
                affected_cluster_ids={},
            )
        # No rule for it, so nothing to send: a delta of a kind added later names ids of its own,
        # and passing it on unprojected is how a hidden one reaches a socket.
        raise TypeError(f"no projection for a delta of type {type(delta).__name__}")

    def _may_read_element(self, element: RemovedElement | None, principal: Principal) -> bool:
        return element is not None and principal_may_read(
            element.handling, element.datasets, principal, self._scheme
        )

    def _may_read_ends(
        self,
        ends: Sequence[NodeId | None],
        principal: Principal,
        known: Mapping[NodeId, Node] | None,
        removed: RemovedRecord | None = None,
    ) -> bool:
        """Whether `principal` may read every one of these nodes, judged by the working set's body
        (`known`) or, for a node removed in the same delta, by its record. A node found in neither
        cannot be judged and is not readable: the safe side."""
        for end in ends:
            if end is None:
                return False
            body = (known or {}).get(end)
            if body is not None:
                if not principal_may_read(body.handling, body.datasets, principal, self._scheme):
                    return False
            elif not self._may_read_element((removed.nodes if removed else {}).get(end), principal):
                return False
        return True

    def _project_removal(
        self, delta: DeltaRemove, principal: Principal, known: Mapping[NodeId, Node] | None
    ) -> DeltaRemoveSent:
        record = delta.removed or RemovedRecord()
        node_ids = [
            node_id
            for node_id in delta.node_ids
            if self._may_read_element(record.nodes.get(node_id), principal)
        ]
        edge_ids = [
            edge_id
            for edge_id in delta.edge_ids
            if (element := record.edges.get(edge_id)) is not None
            and self._may_read_element(element, principal)
            and self._may_read_ends([element.source, element.target], principal, known, record)
        ]
        return DeltaRemoveSent(seq=delta.seq, node_ids=node_ids, edge_ids=edge_ids)

    def _project_replacement(
        self,
        delta: DeltaReplaceEdge,
        principal: Principal,
        known: Mapping[NodeId, Node] | None,
        readable_documents: Container[str] | None = None,
    ) -> DeltaAdd | DeltaRemoveSent | DeltaReplaceEdgeSent:
        """The four rows of ADR-124 decision 4: the replace, the new link alone as an addition, the
        old link alone as a removal, or nothing. Each half is judged by its own marking and both of
        its ends."""
        new = delta.edge
        new_ok = principal_may_read(
            new.handling, new.datasets, principal, self._scheme
        ) and self._may_read_ends([new.source, new.target], principal, known)
        old = delta.removed
        old_ok = (
            old is not None
            and self._may_read_element(old, principal)
            and self._may_read_ends([old.source, old.target], principal, known)
        )
        if old_ok and new_ok:
            return DeltaReplaceEdgeSent(
                seq=delta.seq,
                old_edge_id=delta.old_edge_id,
                edge=withhold_sources(new, principal, readable_documents),
            )
        if new_ok:
            return DeltaAdd(
                seq=delta.seq, edges=[withhold_sources(new, principal, readable_documents)]
            )
        if old_ok:
            return DeltaRemoveSent(seq=delta.seq, edge_ids=[delta.old_edge_id])
        return DeltaRemoveSent(seq=delta.seq)

    async def project_live(
        self, investigation_id: str, delta: WorkingSetDelta, principal: Principal
    ) -> WorkingSetDeltaSent:
        """A live push, projected for `principal` with its links' ends judged against the working
        set as it now stands (`_project`'s `known`)."""
        known = await self._store.source_fidelity_nodes(investigation_id)
        (sent,) = await self._projected([delta], principal, known)
        return sent

    async def get_resolution_threshold(self, investigation_id: str) -> float:
        """`GET /v1/resolution/threshold` (`03_CONDUIT_MIDDLEWARE.md` §3.5). `None` in the store
        means no `PUT` has ever run for this investigation — `DEFAULT_THRESHOLD` (Balanced, 0.95,
        `01_DOMAIN_MODEL.md` §4's three detents) is the session's starting point, not a stored
        value that happens to equal it."""
        stored = await self._store.get_threshold(investigation_id)
        return stored if stored is not None else DEFAULT_THRESHOLD

    async def set_resolution_threshold(
        self, investigation_id: str, tau: float, principal: Principal
    ) -> ResolutionOutcome:
        """`PUT /v1/resolution/threshold` (`03_CONDUIT_MIDDLEWARE.md` §3.5, §4): "resolution
        collapse at the session's τ" re-projected against the *full* source-fidelity node set —
        not merely the nodes a single prior `expand()` happened to include — since a threshold
        change can affect any two nodes currently in the working set, not only ones a specific
        delta touched.

        Resolution edges are fetched via the same `GraphPort.expand()` every other read uses,
        scoped to `SAME_AS`/`NOT_SAME_AS` via `ExpandRequest.edge_types` — no new `GraphPort`
        method needed, and the same access filter every other read already goes through
        (`03_CONDUIT_MIDDLEWARE.md` §6: "Filtering in the Conduit after retrieval is forbidden").

        The outcome this returns carries the three summary counts `01_DOMAIN_MODEL.md` §4's own
        example gives ("3 entities merged, 1 split, 47 nodes affected"), the acting analyst's own,
        from their own view; the delta it records, which every reader receives, does not (ADR-124
        decision 1). The delta carries, since Phase 6a Stage 2, the affected nodes' own new cluster
        ids (`DeltaReproject.affected_cluster_ids`) — never the full working set — so a client
        can update cluster rendering in place instead of re-fetching via `sync`/`current_membership`
        on every move.

        `node_ids` is narrowed to `principal`'s own visible subset of the investigation-shared
        population before either `compute_clusters` call — access control lives in the adapter.
        `source_fidelity_
        nodes` is investigation-shared, not scoped to this caller's clearance (the same fact
        `_manual_assertion` documents). Checked precisely: this does *not* leak through the
        `merged`/`split`/`affected` counts themselves — `GraphPort.expand` already excludes any
        edge with either endpoint hidden from `principal` (`test_projection_access_control.py`),
        so a node this principal cannot see always arrives with no edges and sits in
        `compute_clusters`' union-find as an untouched singleton at every τ, never registering as
        affected. What an unfiltered population actually breaks is the *write*: `compute_clusters`
        returns a full mapping over whatever ids it is given, and persisting that mapping for a
        hidden node would silently reset its own `resolution.cluster_id` — collapsing state a
        better-cleared principal legitimately established — purely because this principal called
        this endpoint. Narrowing to the visible subset closes that write path, not a read leak.
        `expand`'s own access-filtered seed query (`render_seed_nodes_gremlin`) already returns
        exactly the principal-visible subset of any seed list, including a seed with no matching
        edges at all, so intersecting the requested `node_ids` with `subgraph.nodes`'
        own ids is sufficient — no separate `get_node` round trip per node is needed the way
        `_manual_assertion` needs one per *named* node, because here the full candidate set is
        already the thing being visibility-checked in bulk. Narrowing itself is
        `services/api/access.py`'s `narrow_to_visible` — shared with `explain_cluster` below and,
        since Phase 6a Stage 4, the Dossier's own assembly, rather than a third independent copy
        of this exact pattern."""
        old_tau = await self.get_resolution_threshold(investigation_id)
        nodes_by_id = await self._store.source_fidelity_nodes(investigation_id)
        node_ids = list(nodes_by_id.keys())

        result = await narrow_to_visible(
            self._graph, node_ids, principal, edge_types=[SAME_AS, NOT_SAME_AS]
        )
        visible_ids = list(result.nodes.keys())
        same_as_edges = [e for e in result.edges if e.type == SAME_AS]
        not_same_as_edges = [e for e in result.edges if e.type == NOT_SAME_AS]

        before = compute_clusters(visible_ids, same_as_edges, not_same_as_edges, old_tau)
        after = compute_clusters(visible_ids, same_as_edges, not_same_as_edges, tau)
        delta_counts = diff_clusters(before, after)

        # ADR-124 Amendment 19: no cluster id is written to the case's shared nodes, and the shared
        # stream gets a marker only; the acting reader's own clusters, from their own view, go back
        # on
        # their response. Every other reader computes their own on their next read (rule 3).
        await self._store.set_threshold(investigation_id, tau)

        seq = await self._store.next_seq(investigation_id)
        await self._store.append_delta(
            investigation_id,
            DeltaReproject(seq=seq, reason=REASON_THRESHOLD, affected_cluster_ids={}),
        )
        delta = DeltaReproject(
            seq=seq,
            reason=REASON_THRESHOLD,
            affected_cluster_ids=delta_counts.affected_cluster_ids,
        )
        return ResolutionOutcome(
            delta=delta,
            merged=delta_counts.merged,
            split=delta_counts.split,
            affected=delta_counts.nodes_affected,
        )

    async def manual_link(
        self, investigation_id: str, node_a: NodeId, node_b: NodeId, principal: Principal
    ) -> tuple[ResolutionOutcome, ChangeStreamEntry | None]:
        """`POST /v1/resolution/link` (`03_CONDUIT_MIDDLEWARE.md` §3.5): "analyst-asserted
        `SAME_AS`" — `01_DOMAIN_MODEL.md` §4: "a manual link is a `SAME_AS` with score 1.0 and
        `provenance.state = asserted`." Only `score` is set on the new edge: `model_version`/
        `comparison_vector` are Splink's own output fields (`01_DOMAIN_MODEL.md` §4), and a manual
        decision was not produced by any model run — leaving them unset rather than inventing a
        placeholder value keeps `explain`'s `manually_asserted` flag the one honest signal for
        "why is this pair linked", not a fabricated model tag.

        Returns the change-stream entry `_manual_assertion` published alongside the reprojection
        (Phase 7 Stage 6c) — `app.py`'s `link_resolution_route` is the one caller with a live
        principal in scope to evaluate hotlists/monitors against it; `manual_split` below returns
        the identical shape for interface consistency, but a `NOT_SAME_AS` write can only shrink a
        pattern's match set (`06_DECISIONS.md` ADR-037's own "removing an edge can only shrink a
        match set, never grow it"), so nothing calls evaluation from that route."""
        return await self._manual_assertion(
            investigation_id,
            node_a,
            node_b,
            principal,
            edge_type=SAME_AS,
            properties={"score": 1.0},
            reason="link",
        )

    async def manual_split(
        self, investigation_id: str, node_a: NodeId, node_b: NodeId, principal: Principal
    ) -> tuple[ResolutionOutcome, ChangeStreamEntry | None]:
        """`POST /v1/resolution/split` (`03_CONDUIT_MIDDLEWARE.md` §3.5): "analyst-asserted
        `NOT_SAME_AS`" — `01_DOMAIN_MODEL.md` §4: "a manual split is a `NOT_SAME_AS` edge that the
        projection always honours and no future resolution run may override." `compute_clusters`
        already enforces the "always honours" half (`projection.py`'s own docstring;
        `test_a_manual_split_survives_even_at_a_broad_threshold` is the proof); the "no future run
        may override" half is `services/resolve/conflicts.py`'s job, once a corpus-wide resolution
        run actually happens — recording, not silently re-merging, is that module's whole point."""
        return await self._manual_assertion(
            investigation_id,
            node_a,
            node_b,
            principal,
            edge_type=NOT_SAME_AS,
            properties={},
            reason="split",
        )

    async def _manual_assertion(
        self,
        investigation_id: str,
        node_a: NodeId,
        node_b: NodeId,
        principal: Principal,
        *,
        edge_type: str,
        properties: dict[str, Any],
        reason: str,
    ) -> tuple[ResolutionOutcome, ChangeStreamEntry | None]:
        if node_a == node_b:
            raise SameNodeAssertionError(node_a)

        nodes_by_id = await self._store.source_fidelity_nodes(investigation_id)
        if node_a not in nodes_by_id or node_b not in nodes_by_id:
            raise NodeNotInWorkingSetError(f"{node_a}, {node_b}")

        # `source_fidelity_nodes` is the *investigation-shared* set (`WorkingSetStorage`'s own
        # docstring: "one Valkey hash per investigation"), not a projection scoped to this specific
        # caller's own clearance — two principals can share one investigation at different
        # clearances, both passing `AuthorizedInvestigationDep` via the same `org_unit`. Membership
        # in that shared dict is necessary but not sufficient: re-verify both nodes are visible to
        # *this* principal specifically, via the same principal-scoped `GraphPort.get_node` every
        # other read already goes through, before writing a permanent edge naming them. `None`
        # here is indistinguishable from "not in the working set" — the same existence-leak
        # discipline the route already applies to `NodeNotInWorkingSetError`, extended to a write
        # no silent-truncation exception applies to.
        if await self._graph.get_node(node_a, principal) is None:
            raise NodeNotInWorkingSetError(node_a)
        if await self._graph.get_node(node_b, principal) is None:
            raise NodeNotInWorkingSetError(node_b)

        node_ids = list(nodes_by_id.keys())
        tau = await self.get_resolution_threshold(investigation_id)

        # Same narrowing `set_resolution_threshold` applies, and for the same reason: this
        # investigation-shared `node_ids` list is not scoped to `principal`'s own clearance. The
        # `node_a`/`node_b` check above proves those two specific nodes are visible; it says
        # nothing about the rest of the population `compute_clusters` runs over. Per that method's
        # own docstring, this is a write-path fix, not a read leak: `merged`/`split`/`affected`
        # can't be inflated by a hidden node with no visible edges (it's an untouched singleton at
        # every τ), but persisting `compute_clusters`' output unfiltered would still let this call
        # silently reset a hidden node's own stored `cluster_id`.
        resolution_edges: list[Edge] = []
        visible_ids: list[NodeId] = []
        if node_ids:
            subgraph = await self._graph.expand(
                ExpandRequest(node_ids=node_ids, depth=1, edge_types=[SAME_AS, NOT_SAME_AS]),
                principal,
            )
            resolution_edges = subgraph.edges
            visible = {n.id for n in subgraph.nodes}
            visible_ids = [node_id for node_id in node_ids if node_id in visible]
        same_as_edges = [e for e in resolution_edges if e.type == SAME_AS]
        not_same_as_edges = [e for e in resolution_edges if e.type == NOT_SAME_AS]
        before = compute_clusters(visible_ids, same_as_edges, not_same_as_edges, tau)

        now = now_utc()
        new_edge = Edge(
            id=new_edge_id(),
            type=edge_type,
            source=node_a,
            target=node_b,
            properties=properties,
            provenance=Provenance(
                state=ProvenanceState.ASSERTED,
                sources=[
                    SourceRef(
                        document_id=f"manual:{node_a}:{node_b}",
                        locator=principal.id,
                        excerpt_hash="",
                    )
                ],
                first_seen=now,
            ),
            # A Document's legal basis is its own alone (ADR-094 Amendment 2).
            handling=without_legal_basis(nodes_by_id[node_a].handling),
            audit=AuditStub(created_at=now, created_by=principal.id),
        )
        # ADR-143 Amendment 1: the analyst's own decision is written in the case's analyst layer.
        from ..dataset_scope import analyst_writes_into, with_the_layer

        into = await analyst_writes_into()
        principal = with_the_layer(principal)
        new_edge = new_edge.model_copy(update={"datasets": into})
        edge_write = EdgeWrite(
            id=new_edge.id,
            type=edge_type,
            source=node_a,
            target=node_b,
            properties=properties,
            provenance=new_edge.provenance,
            handling=new_edge.handling,
            created_by=principal.id,
            created_at=now,
            datasets=into,
        )

        tx = await self._graph.begin_transaction()
        try:
            (stored_id,) = await self._graph.upsert_edges([edge_write], tx)
        except Exception:
            await self._graph.rollback_transaction(tx)
            raise
        await self._graph.commit_transaction(tx)
        # The link the store holds: a write that merged into a link of its audience is that link.
        new_edge = new_edge.model_copy(update={"id": stored_id})

        entry: ChangeStreamEntry | None = None
        if self._valkey is not None:
            entry = await ChangeStreamWriter(self._valkey).publish(
                "manual_assertion", edge_ids=[new_edge.id], investigation_id=investigation_id
            )

        if edge_type == SAME_AS:
            same_as_edges = [*same_as_edges, new_edge]
        else:
            not_same_as_edges = [*not_same_as_edges, new_edge]
        after = compute_clusters(visible_ids, same_as_edges, not_same_as_edges, tau)
        delta_counts = diff_clusters(before, after)

        # ADR-124 Amendment 19, as for a threshold move: a marker on the shared stream, the actor's
        # own
        # clusters on their response, nothing written to the shared nodes.
        seq = await self._store.next_seq(investigation_id)
        await self._store.append_delta(
            investigation_id, DeltaReproject(seq=seq, reason=REASON_MANUAL, affected_cluster_ids={})
        )
        delta = DeltaReproject(
            seq=seq,
            reason=REASON_MANUAL,
            affected_cluster_ids=delta_counts.affected_cluster_ids,
        )
        outcome = ResolutionOutcome(
            delta=delta,
            merged=delta_counts.merged,
            split=delta_counts.split,
            affected=delta_counts.nodes_affected,
        )
        return outcome, entry

    async def explain_cluster(
        self, investigation_id: str, cluster_id: ClusterId, principal: Principal
    ) -> ClusterExplanation:
        """`GET /v1/resolution/explain/{cluster}` (`03_CONDUIT_MIDDLEWARE.md` §3.5): "the
        comparison vector and score that produced a cluster... Return the per-comparison match
        weights, not just the total." Reads the working set's *last-computed*
        `resolution.cluster_id` annotation — `set_resolution_threshold`/`manual_link`/
        `manual_split` are the only writers of it — rather than recomputing clusters fresh, so
        what an analyst sees explained is exactly the clustering their session is currently
        showing, not whatever a threshold that happens to be current right now would produce.

        Found alongside Phase 6a Stage 2's own `set_resolution_threshold` gap, same cause: this
        route names a `cluster_id`, not individual nodes, so nothing upstream of this method had
        ever checked that every member of that cluster is visible to `principal` — a lower-
        clearance principal naming a cluster containing a hidden node would previously get that
        node's own id back directly in `member_node_ids`, worse than an aggregate-count leak. The
        candidate membership (from investigation-shared, unfiltered `source_fidelity_nodes`) is
        narrowed to `expand`'s own principal-filtered result before being returned, the same
        pattern as `set_resolution_threshold`; an empty result after narrowing raises
        `ClusterNotFoundError`, indistinguishable from the cluster never having existed, per
        the same existence-leak discipline access control must hold to."""
        # ADR-124 Amendment 19: the reader's own clusters, as their canvas was given them, not a
        # value
        # stored on the shared nodes (none is any more).
        clusters = await self._reader_clusters(investigation_id, principal)
        candidate_ids = {node_id for node_id, cluster in clusters.items() if cluster == cluster_id}
        if not candidate_ids:
            raise ClusterNotFoundError(cluster_id)

        tau = await self.get_resolution_threshold(investigation_id)
        result = await narrow_to_visible(
            self._graph, list(candidate_ids), principal, edge_types=[SAME_AS, NOT_SAME_AS]
        )
        resolution_edges = result.edges
        member_ids = set(result.nodes.keys())
        if not member_ids:
            raise ClusterNotFoundError(cluster_id)

        pairs = [
            PairwiseExplanation(
                node_a=edge.source,
                node_b=edge.target,
                edge_type=edge.type,  # type: ignore[arg-type]
                score=edge.properties.get("score"),
                model_version=edge.properties.get("model_version"),
                comparison_vector=_decode_comparison_vector(
                    edge.properties.get("comparison_vector")
                ),
                manually_asserted=edge.provenance.state == ProvenanceState.ASSERTED,
                meets_threshold=(edge.properties.get("score") or 0.0) >= tau,
            )
            for edge in resolution_edges
            if edge.source in member_ids and edge.target in member_ids
        ]
        return ClusterExplanation(
            cluster_id=cluster_id, member_node_ids=sorted(member_ids), pairs=pairs
        )

    async def cluster_of(
        self, investigation_id: str, principal: Principal, node_id: NodeId
    ) -> list[NodeId]:
        """FC4 (ADR-112 Amendment 15): the other members of `node_id`'s cluster in this case, as
        this reader's canvas is given them (`_reader_clusters`, walked out from this one node): a
        member they may not see is in no cluster of theirs, so it is never named and never counted.
        Empty where the item is in no cluster of more than one."""
        clusters = await self._reader_clusters(investigation_id, principal, touching=[node_id])
        own = clusters.get(node_id)
        if own is None:
            return []
        return sorted(n for n, cluster in clusters.items() if cluster == own and n != node_id)

    async def canvas_stores_item(self, investigation_id: str, node_id: NodeId) -> bool:
        """FC4 (ADR-112 Amendment 15, decision 2): whether this case's working set stores
        `node_id`, by id alone. A caller asks it only of a case the reader may open, about an item
        the reader may see; the answer alone is never said for any other case."""
        held, _ = await self._store.held_among(investigation_id, [node_id], [])
        return node_id in held

    async def _reader_clusters(
        self,
        investigation_id: str,
        principal: Principal,
        *,
        touching: Iterable[NodeId] | None = None,
    ) -> dict[NodeId, ClusterId]:
        """Step 3h (ADR-124 Amendment 19; rule 6, "collapses them at query time"): the cluster each
        of
        `principal`'s nodes is in at the case's τ, for every node in a cluster of more than one.

        Over what they may see, and only that (rule 3): their own visible nodes (the counted index's
        entries, not the bodies), narrowed again by the adapter, and the SAME_AS and NOT_SAME_AS
        links
        among them it gives them. That is `narrow_to_visible`, an `expand` over those types, the
        read a
        threshold move makes (`edges_among` is not asked past `AUTO_LINKS_MAX_VIEW_NODES`). A member
        they may not see is in neither, so it contributes no cluster id and joins nothing, and each
        cluster's id is its smallest visible member's (`compute_clusters`), never a hidden one's.

        `touching`: only the clusters these nodes are in, walked out from them through the view's
        resolution links (an add's new nodes): an add whose nodes have no such link reads one small
        `expand` and stops, rather than the whole view's. Left out, the whole view (a snapshot).
        A view that cannot be counted (a handling code the scheme no longer defines) gets no
        clusters: nothing is said rather than something unchecked. For this reader's responses
        only."""
        if self._graph is None:
            # A service built with no graph (a store-only test, a stream's replay): no link can be
            # read,
            # so no cluster is said.
            return {}
        try:
            view = await self._reader_counts(investigation_id, principal)
        except HandlingSchemeError:
            return {}
        in_view = await view.visible_node_ids()
        if len(in_view) < 2:
            return {}
        if touching is None:
            result = await narrow_to_visible(
                self._graph, sorted(in_view), principal, edge_types=[SAME_AS, NOT_SAME_AS]
            )
            members, links = set(result.nodes), list(result.edges)
        else:
            # Out from the new nodes, one `expand` a step: each node the adapter shows this reader,
            # in their
            # view, and each resolution link it gives them with both ends shown and in their view.
            members, links = set(), []
            seen_links: set[EdgeId] = set()
            frontier = {n for n in touching if n in in_view}
            while frontier:
                step = await self._graph.expand(
                    ExpandRequest(
                        node_ids=sorted(frontier), depth=1, edge_types=[SAME_AS, NOT_SAME_AS]
                    ),
                    principal,
                )
                shown = {n.id for n in step.nodes} & in_view
                members |= frontier & shown
                reached: set[NodeId] = set()
                for e in step.edges:
                    if e.id in seen_links or e.source not in shown or e.target not in shown:
                        continue
                    seen_links.add(e.id)
                    links.append(e)
                    reached |= {e.source, e.target}
                frontier = reached - members
            links = [e for e in links if e.source in members and e.target in members]
        same_as = [e for e in links if e.type == SAME_AS]
        if not same_as:
            return {}
        not_same_as = [e for e in links if e.type == NOT_SAME_AS]
        tau = await self.get_resolution_threshold(investigation_id)
        clusters = compute_clusters(sorted(members), same_as, not_same_as, tau)
        sizes: dict[ClusterId, int] = {}
        for cluster in clusters.values():
            sizes[cluster] = sizes.get(cluster, 0) + 1
        return {node_id: cluster for node_id, cluster in clusters.items() if sizes[cluster] > 1}

    async def _reader_counts(self, investigation_id: str, principal: Principal) -> _ReaderCounts:
        """`principal`'s own figures for the case (ADR-124 decision 2): the nodes and links in their
        projected view, which is what `_project` keeps of the stored set, where a link counts only
        when it and both its ends are readable. Not a count of readable elements one by one: a
        readable link to a node the reader may not read is not in their view, and counting it would
        let the figure move with the hidden node. Every cap and every preview figure is these
        counts plus what the request adds.

        **From counts, not the set** (Amendment 4): reading and validating every body cost 3.2 s of
        a 3.4 s preview at 50,000 nodes and 100,000 links, and loading an entry per element still
        cost 1.1 s at 250,000 links. The store keeps, in the transaction of each write, the
        number of nodes of each signature and of links of each (link, source end, target end)
        signatures, with `ABSENT` for an end that is not stored. Which signatures the reader may
        read is `principal_may_read` over the signature table alone, which is small; the figures
        are sums over the readable ones. The same rules as `_project`, which
        `test_access_index.py` holds this to after every one of a run of random writes.

        **Which signatures are readable is kept** by (case, epoch, signatures version, access
        class). The signatures version counts up when a signature is first stored, so a case that
        gains a signature is a new key; the epoch is new after a `clear`, which restarts the
        signatures' keys, so a case that starts again is never taken for the one before. The access
        class (`cache.principal_class`: clearance, the receivable codes, `org_unit`, the datasets)
        is part of the key because a reader of another class must never be given another's
        readable set: that would be a rule 3 matter."""
        view = _ReaderCounts(
            self._store,
            investigation_id,
            principal,
            self._scheme,
            {},
            {},
            frozenset(),
            0,
            0,
        )

        async def reload() -> None:
            await self._read_counts_into(view)

        view.reload = reload
        await reload()
        return view

    async def _read_counts_into(self, view: _ReaderCounts) -> None:
        """Read the case's counts and set `view` from them: its signature table and epoch, the
        memo of judgements for (case, epoch, signatures version, access class), the readable
        signatures and the figures. Also what a request does again when a renumbering is met
        between its reads (`_ReaderCounts.would_add`)."""
        investigation_id, principal = view.case, view.principal
        counts = await self._store.access_counts(investigation_id)
        key = (investigation_id, counts.epoch, counts.sigs_version, principal_class(principal))
        judgements = self._readable.get(key)
        if judgements is None:
            judgements = self._readable[key] = {}
            while len(self._readable) > READABLE_CACHE_SIZE:
                self._readable.popitem(last=False)
        else:
            self._readable.move_to_end(key)
        view.signatures = counts.signatures
        view.judgements = judgements
        view.epoch = counts.epoch
        # Only signatures something carries are judged: the table keeps one for as long as the case
        # lives, and one whose handling code the scheme has since dropped cannot be judged.
        in_use = {k for k, n in counts.node_counts.items() if n > 0} | {
            k for triple, n in counts.edge_counts.items() if n > 0 for k in triple if k != ABSENT
        }
        view.readable = frozenset(k for k in in_use if view.is_readable(k))
        view.nodes = sum(n for k, n in counts.node_counts.items() if k in view.readable)
        view.edges = sum(
            n
            for (edge_sig, source_sig, target_sig), n in counts.edge_counts.items()
            if edge_sig in view.readable
            and source_sig in view.readable
            and target_sig in view.readable
        )

    async def seed(
        self,
        investigation_id: str,
        nodes: Sequence[Node],
        edges: Sequence[Edge],
        principal: Principal,
    ) -> ExpansionOutcome:
        """`POST /seed` (`03_CONDUIT_MIDDLEWARE.md` §3.2) — from a search result or saved subgraph,
        and the one write path every server-side caller of a seed goes through (ADR-124 decision 7).

        **What is stored is what the Vault holds, never what the caller wrote.** Each submitted
        node id is read through `GraphPort.get_nodes`, and each link id through `get_edges`, for
        the seeding principal (the case-scoped one, so the case's datasets apply, ADR-099): the
        Vault's bodies are stored, and a caller's body is used for its id alone. A body forged to
        look readable is therefore never stored, and a hidden id, a superseded id and an id the
        Vault does not hold are left out alike, with the same response and the same following
        snapshot and no error to tell them apart (ids are derived and can be guessed, so a seed
        must not be a membership test, rule 4).

        **Verify each link.** `get_edges` returns a link only when it and both its ends are
        readable in the Vault; this keeps it only if each end is also seeded in this request (and
        returned) or already in the reader's view. A link to a node neither on the canvas nor in
        the request is dropped, as one to a hidden node is.

        The cap is counted over the reader's view after this filtering (`_add`). The cost is two
        by-id reads (one of nodes, one of links) and, for links with an end not in the request, one
        read of the counted index."""
        outcome, _ = await self._seed_ids(
            investigation_id, [n.id for n in nodes], [e.id for e in edges], principal
        )
        return outcome

    async def add_by_ids(
        self,
        investigation_id: str,
        node_ids: Sequence[NodeId],
        link_ids: Sequence[str],
        principal: Principal,
    ) -> AddedByIds:
        """*Show all on graph* under an Ask & Chat answer (v0.6.0 #5): the nodes and links an
        answer's markers stand for, put on the case's working set by id alone, read as `seed` reads
        them (each id through the Vault for the case-scoped reader, a link kept only where both its
        ends are readable and on the canvas or in this add; rule 3), the cap counted as any add's
        (rule 2). `not_shown` counts the ids asked for that are not on the canvas after it, never
        naming one."""
        outcome, shown = await self._seed_ids(investigation_id, node_ids, link_ids, principal)
        asked = len(set(node_ids)) + len(set(link_ids))
        return AddedByIds(outcome=outcome, not_shown=asked - shown)

    async def _seed_ids(
        self,
        investigation_id: str,
        node_ids_asked: Sequence[NodeId],
        edge_ids_asked: Sequence[str],
        principal: Principal,
    ) -> tuple[ExpansionOutcome, int]:
        """`seed`'s reading, by id: the outcome, and how many of the distinct ids asked for are on
        the canvas after it (the readable nodes and the kept links)."""
        node_ids = list(dict.fromkeys(node_ids_asked))
        edge_ids = list(dict.fromkeys(edge_ids_asked))
        # What fills the working set keeps its cited documents (ADR-143 Amendment 8 item 5): the
        # stored bodies are everyone's, and each send decides again.
        with cited_documents_kept():
            vault_nodes = {n.id: n for n in await self._graph.get_nodes(node_ids, principal)}
            vault_edges = {e.id: e for e in await self._graph.get_edges(edge_ids, principal)}
        seeded = [vault_nodes[i] for i in node_ids if i in vault_nodes]
        wanted_ends = {
            end for e in vault_edges.values() for end in (e.source, e.target)
        } - vault_nodes.keys()
        on_the_canvas: set[NodeId] = set()
        if wanted_ends:
            reader = await self._reader_counts(investigation_id, principal)
            on_the_canvas = await reader.visibly_stored_among(wanted_ends)
        verified = vault_nodes.keys() | on_the_canvas
        kept = [
            vault_edges[i]
            for i in edge_ids
            if i in vault_edges
            and vault_edges[i].source in verified
            and vault_edges[i].target in verified
        ]
        outcome = await self._add(investigation_id, seeded, kept, principal)
        return outcome, len(seeded) + len(kept)

    async def add_by_identifiers(
        self,
        investigation_id: str,
        nodes: Sequence[Node],
        principal: Principal,
        *,
        with_links: bool = False,
    ) -> ExpansionOutcome:
        """ADR-128 decision 1 (B2): the nodes `add_by_identifiers.resolve_identifiers` found, added
        through `seed`, so the Vault is read again for each, the cap is counted over the reader's
        view and a breach is the typed `LimitExceededError` with nothing added (rule 2).

        **By default no links**: the nodes alone, and "Show links among all" draws them.
        **`with_links`** brings every link among the added nodes and the nodes already on the
        canvas, in the same single add, so a breach by the links leaves the nodes out too. Past
        `AUTO_LINKS_MAX_VIEW_NODES` (the canvas and the new nodes together) they cannot be named to
        the graph in one ask (`expand`'s own limit), so no link is asked for and the outcome says
        `not_asked`, as `expand`'s does (rule 2: `added` would claim every link among what was
        named was brought, and none was asked for)."""
        if not with_links:
            return await self.seed(investigation_id, nodes, [], principal)
        view = await self._reader_counts(investigation_id, principal)
        new_ids = {n.id for n in nodes}
        new_count, _, _ = await view.would_add(new_ids, ())
        if view.nodes + new_count > AUTO_LINKS_MAX_VIEW_NODES:
            outcome = await self.seed(investigation_id, nodes, [], principal)
            return outcome.model_copy(update={"links_among": "not_asked"})
        wanted = new_ids | await view.visible_node_ids()
        with cited_documents_kept():  # named by id only: `seed` reads each again
            among = await self._graph.edges_among(sorted(wanted), principal)
        outcome = await self.seed(investigation_id, nodes, among, principal)
        return outcome.model_copy(update={"links_among": "added"})

    async def expand(
        self, investigation_id: str, req: ExpandRequest, principal: Principal
    ) -> ExpansionOutcome:
        """`POST /expand`: the filtered result the analyst receives, added to the working set. No
        figure for what the filter left out is asked for or returned (ADR-124 decision 1)."""
        with cited_documents_kept():  # a read that fills the working set
            subgraph = await self._graph.expand(req, principal)
        # ADR-098: the links the expansion did not walk along, among its nodes and the view, when
        # it is small enough to ask; all of them or, if they would pass the cap, none. The view is
        # the reader's own (ADR-124 decision 2): a stored node they may not read is not in it, so
        # neither the choice to ask nor the cap moves with it.
        view = await self._reader_counts(investigation_id, principal)
        new_ids = {n.id for n in subgraph.nodes}
        new_count, _, _ = await view.would_add(new_ids, ())
        view_size = view.nodes + new_count
        if new_count > AUTO_LINKS_MAX_NEW_NODES or view_size > AUTO_LINKS_MAX_VIEW_NODES:
            outcome = await self._add(
                investigation_id, subgraph.nodes, subgraph.edges, principal, view=view
            )
            return outcome.model_copy(update={"links_among": "not_asked"})
        # The view is small here, so its nodes can be named for the graph.
        in_view = sorted(await view.visible_node_ids() | new_ids)
        with cited_documents_kept():
            among = await self._graph.edges_among(in_view, principal)
        walked = {e.id for e in subgraph.edges}
        extra = [e for e in among if e.id not in walked]
        try:
            outcome = await self._add(
                investigation_id,
                subgraph.nodes,
                [*subgraph.edges, *extra],
                principal,
                view=view,
            )
            return outcome.model_copy(update={"links_among": "added"})
        except LimitExceededError:
            if not extra:
                raise
        outcome = await self._add(
            investigation_id, subgraph.nodes, subgraph.edges, principal, view=view
        )
        return outcome.model_copy(update={"links_among": "view_full"})

    async def links_among(
        self,
        investigation_id: str,
        principal: Principal,
        node_ids: Sequence[NodeId] | None = None,
        degree: int = 1,
    ) -> LinksAmongOutcome:
        """`POST .../links-among` (ADR-098): the links among the named nodes that are in the view,
        or among the whole view, added all or none against the cap (rule 2). The graph read is
        access-filtered for `principal` in the adapter (rule 3).

        Past one degree (Amendment 4), also the routes between each pair of them: the fewest
        degrees that join the pair, up to `degree`, as ADR-116 finds them (`paths_at_length`, the
        reader's search in the adapter), their nodes and links added with the direct ones."""
        # What the reader may read of the ids named, before anything else (ADR-124 decision 3): a
        # stored id they may not read is dropped here exactly as one the store does not hold is, so
        # nothing after this, in the result or in the time it takes, depends on which it was.
        reader = await self._reader_counts(investigation_id, principal)
        ids = (
            await reader.visible_node_ids()
            if node_ids is None
            else await reader.visibly_stored_among(node_ids)
        )
        with cited_documents_kept():  # a read that fills the working set
            among = await self._graph.edges_among(sorted(ids), principal)
        route_nodes: dict[NodeId, Node] = {}
        route_edges: dict[EdgeId, Edge] = {e.id: e for e in among}
        unconnected = more = connected = 0
        if degree > 1:
            chosen = sorted(ids)
            for i, source in enumerate(chosen):
                for target in chosen[i + 1 :]:
                    for length in range(1, degree + 1):
                        with cited_documents_kept():
                            routes = await self._graph.paths_at_length(
                                source, target, length, CONNECTIONS_SHOWN, principal
                            )
                        if routes.paths:
                            for path in routes.paths:
                                route_nodes.update({n.id: n for n in path.nodes})
                                route_edges.update({e.id: e for e in path.edges})
                            more += routes.more
                            connected += 1
                            break
                    else:
                        unconnected += 1
        existing_nodes = await self._store.node_ids(investigation_id)
        existing_edges = await self._store.edge_ids(investigation_id)
        new_nodes = [n for n in route_nodes.values() if n.id not in existing_nodes]
        new = [e for e in route_edges.values() if e.id not in existing_edges]
        outcome = await self._add(investigation_id, new_nodes, new, principal)
        return LinksAmongOutcome(
            delta=outcome.delta, added=len(new), added_nodes=len(new_nodes), degree=degree,
            unconnected_pairs=unconnected, more_routes_pairs=more, connected_pairs=connected,
        )  # fmt: skip

    async def expand_preview(
        self, investigation_id: str, req: ExpandRequest, principal: Principal
    ) -> CardinalityPreview:
        """`POST /expand/preview` — cardinality only, no mutation
        (`03_CONDUIT_MIDDLEWARE.md` §3.2). Runs the same `GraphPort` read `expand` does, and the
        same cap arithmetic, over the reader's own projected view plus what the request adds
        (ADR-124 decision 2), but never calls `_add` — nothing is written to the store or appended
        to the delta stream. The counts are the same with and without a stored item the reader may
        not read, so a per-type preview cannot be used to find one."""
        subgraph = await self._graph.expand(req, principal)
        view = await self._reader_counts(investigation_id, principal)
        new_nodes, new_edges, _ = await view.would_add(
            (n.id for n in subgraph.nodes), (e.id for e in subgraph.edges), subgraph.nodes
        )
        would_be_nodes = view.nodes + new_nodes
        would_be_edges = view.edges + new_edges
        return CardinalityPreview(
            candidate_node_count=would_be_nodes,
            candidate_edge_count=would_be_edges,
            link_count=_links_at(req, subgraph),
            would_breach=_cap_breach(would_be_nodes, would_be_edges),
        )

    async def add_written(
        self,
        investigation_id: str,
        nodes: Sequence[Node],
        edges: Sequence[Edge],
        principal: Principal,
    ) -> DeltaAdd:
        """Puts nodes and links this Conduit has just written into the case's working set and
        returns the delta that says so (ADR-089: the Document an email becomes, and an entity
        accepted from it). Nothing is filtered here: the caller wrote them under a handling it
        could itself see, and the cap check and the sequence are `_add`'s own, counted over
        `principal`'s own view (ADR-124 decision 2).

        ADR-099: the copy is stamped as the write was (`DatasetStampingGraph`), each element that
        names no dataset given the request's case's first; otherwise the canvas, drawn from these
        copies, would hold back what the case has just written."""
        from ..dataset_scope import case_datasets

        held = case_datasets()
        if held:
            into = [held[0]]
            nodes = [n if n.datasets else n.model_copy(update={"datasets": into}) for n in nodes]
            edges = [e if e.datasets else e.model_copy(update={"datasets": into}) for e in edges]
        outcome = await self._add(investigation_id, nodes, edges, principal)
        return outcome.delta

    async def add_stored_document(
        self,
        investigation_id: str,
        written: Node,
        edges: Sequence[Edge],
        principal: Principal,
    ) -> DeltaAdd:
        """`add_written` for an uploaded Document (ADR-094 Amendment 2). A Document is
        content-addressed, so what the store holds after the write can be more than what was
        written: the same file uploaded before keeps the legal basis it was first uploaded under,
        and may belong to datasets this case does not read. The delta, the stream and the working
        set therefore carry the stored Document as `principal` reads it, with whatever the adapter
        withholds from them withheld. Where they cannot read it, they carry what was written with
        no legal basis: never one the store does not hold.

        A copy the working set already holds is replaced only where it says another basis than the
        stored one now does (a Document stored without one, given one by this write)."""
        stored = await self._graph.get_node(written.id, principal)
        if stored is None:
            unread = written.model_copy(update={"handling": without_legal_basis(written.handling)})
            return await self.add_written(investigation_id, [unread], edges, principal)
        held = await self._store.get_node(investigation_id, written.id)
        delta = await self.add_written(investigation_id, [stored], edges, principal)
        if held is not None and held.handling.legal_basis != stored.handling.legal_basis:
            (replacement,) = (n for n in delta.nodes if n.id == stored.id)
            await self._store.add_nodes(investigation_id, [replacement])
        return delta

    async def ensure_room(
        self,
        investigation_id: str,
        node_ids: Sequence[str],
        edge_ids: Sequence[str],
        principal: Principal,
    ) -> None:
        """Raises `LimitExceededError` if adding these ids would take `principal`'s own view of the
        case past its cap (ADR-124 decision 2). For a caller that writes the graph first and then
        adds what it wrote: it asks here before writing, so a refused request leaves nothing in the
        graph either (rule 2, ADR-092)."""
        view = await self._reader_counts(investigation_id, principal)
        new_nodes, new_edges, _ = await view.would_add(node_ids, edge_ids)
        breach = _cap_breach(view.nodes + new_nodes, view.edges + new_edges)
        if breach is not None:
            raise LimitExceededError(breach)

    async def _new_within_cap(
        self,
        investigation_id: str,
        nodes: Sequence[Node],
        edges: Sequence[Edge],
        principal: Principal,
        view: _ReaderCounts | None = None,
    ) -> tuple[list[Node], list[Edge]]:
        """What of `nodes` and `edges` is new to the store, refusing the whole request if it would
        take `principal`'s own view past the cap. The stored set decides what is written (the
        store's entries for these ids say which it holds); the reader's view decides what is
        counted (ADR-124 decision 2). `view` is given by a caller that has just read it."""
        view = view or await self._reader_counts(investigation_id, principal)
        new_in_view_nodes, new_in_view_edges, entries = await view.would_add(
            (n.id for n in nodes), (e.id for e in edges), nodes
        )
        new_nodes = [n for n in nodes if n.id not in entries.nodes]
        new_edges = [e for e in edges if e.id not in entries.edges]
        breach = _cap_breach(view.nodes + new_in_view_nodes, view.edges + new_in_view_edges)
        if breach is not None:
            raise LimitExceededError(breach)
        return new_nodes, new_edges

    async def _links_returning_with(
        self,
        investigation_id: str,
        arriving: Sequence[Node],
        asked: set[EdgeId],
        principal: Principal,
    ) -> list[Edge]:
        """The stored links a node coming back brings into the view (build order step 18c, D5).
        Removing a node leaves its links stored with that end absent; once the node is stored
        again they are in the view (`would_add` counts them against the cap, and a snapshot draws
        them), so the change sent says so, or the canvas never draws them and `links_among`,
        finding them stored, adds nothing. Each is read from the store after the add, kept only
        when both its ends are stored, and filtered for `principal` as any change is (rule 3): a
        link they may not read, or one to an end they may not read, is not in the change. The
        links are returned as stored, their cited documents kept: the change is stored with them,
        and each send of it is projected for its reader (ADR-143 Amendment 8 item 5)."""
        if not arriving:
            return []
        at = await self._store.adjacent_edge_ids(investigation_id, [n.id for n in arriving])
        ids = sorted({e for es in at.values() for e in es} - asked)
        if not ids:
            return []
        bodies = await asyncio.gather(*(self._store.get_edge(investigation_id, i) for i in ids))
        links = [e for e in bodies if e is not None]
        end_ids = sorted({end for e in links for end in (e.source, e.target)})
        ends = await asyncio.gather(*(self._store.get_node(investigation_id, i) for i in end_ids))
        known = {n.id: n for n in ends if n is not None}
        _, visible, _ = self._project([], links, principal, known)
        shown = {e.id for e in visible}
        return [e for e in links if e.id in shown]

    async def _writers_view(
        self, stored: DeltaAdd, returning: set[EdgeId], principal: Principal
    ) -> DeltaAdd:
        """The add as its writer is answered: each drawn element, and each stored link the add
        brought back, as `principal` may be sent it, with one batched read of the documents the
        drawn ones cite. Everything else was read from the Vault as this writer, or written by
        the Conduit for them, and goes as it was."""
        documents = await self._readable_documents(_bodies(stored), principal)

        def theirs[Element: (Node, Edge)](element: Element) -> Element:
            if element.provenance.drawn is None and element.id not in returning:
                return element
            return withhold_sources(element, principal, documents)

        return stored.model_copy(
            update={
                "nodes": [theirs(n) for n in stored.nodes],
                "edges": [theirs(e) for e in stored.edges],
            }
        )

    async def _add(
        self,
        investigation_id: str,
        nodes: Sequence[Node],
        edges: Sequence[Edge],
        principal: Principal,
        *,
        view: _ReaderCounts | None = None,
        empty_on_failure: bool = False,
    ) -> ExpansionOutcome:
        """`03_CONDUIT_MIDDLEWARE.md` §4: "On breach the service does not
        truncate". The cap check runs — and can raise — *before* any
        write, so a would-be-breaching call never partially lands: it is
        rejected whole, or it succeeds whole, never a silent slice of
        either the requested nodes or the requested edges."""
        new_nodes, new_edges = await self._new_within_cap(
            investigation_id, nodes, edges, principal, view
        )

        try:
            await self._store.add_nodes(investigation_id, new_nodes)
            await self._store.add_edges(investigation_id, new_edges)
            returning = await self._links_returning_with(
                investigation_id, new_nodes, {e.id for e in edges}, principal
            )

            seq = await self._store.next_seq(investigation_id)
            stored = DeltaAdd(seq=seq, nodes=list(nodes), edges=[*edges, *returning])
            await self._store.append_delta(investigation_id, stored)
        except BaseException:
            if empty_on_failure:
                # A write of several chunks that stopped part-way: the case it was filling is
                # emptied, so that what is left is nothing rather than something that looks like
                # a complete copy.
                await self._store.clear(investigation_id)
            raise

        # What is answered is the writer's own view of what was stored, which holds the stored add
        # for `publish_delta` alone (ADR-143 Amendment 8).
        theirs = await self._writers_view(stored, {e.id for e in returning}, principal)
        delta = theirs.holding(stored)

        # Step 3h: the reader's own clusters as nodes, or a resolution link, enter their view.
        clusters: DeltaReproject | None = None
        if new_nodes or any(e.type in (SAME_AS, NOT_SAME_AS) for e in new_edges):
            touched = {n.id for n in new_nodes} | {
                end for e in new_edges for end in (e.source, e.target)
            }
            ids = await self._reader_clusters(investigation_id, principal, touching=touched)
            if ids:
                clusters = DeltaReproject(
                    seq=delta.seq, reason=REASON_ENTRY, affected_cluster_ids=ids
                )
        return ExpansionOutcome(delta=delta, clusters=clusters)

    async def current_membership(self, investigation_id: str) -> tuple[list[Node], list[Edge]]:
        """The full source-fidelity (unfiltered) membership — `app.py`'s
        history step recording calls this right after any mutation, so a
        step captures what actually exists in the working set, not one
        principal's filtered view of it. Deliberately unfiltered: `restore`
        re-projects fresh against whoever is restoring, and cannot do that
        correctly from a body that was already filtered for someone else
        (`history.py`'s module docstring)."""
        nodes = await self._store.source_fidelity_nodes(investigation_id)
        edges = await self._store.source_fidelity_edges(investigation_id)
        return list(nodes.values()), list(edges.values())

    async def visible_membership(
        self, investigation_id: str, principal: Principal
    ) -> tuple[list[Node], list[Edge]]:
        """The working set as `principal` may see it, with the same `_project` every list read
        runs: what the change form's offered types are read from (ADR-090)."""
        nodes, edges = await self.current_membership(investigation_id)
        return await self._projected_membership(nodes, edges, principal)

    def may_view_all(self, handlings: Sequence[Handling], principal: Principal) -> bool:
        """`principal` may view every one of `handlings`, by the same two axes the analytics store
        applies to an event (`principal_may_view`). A handling the scheme no longer defines is not
        viewable: fail closed, as `packs.item_visible` does."""
        try:
            return all(principal_may_view(h, principal, self._scheme) for h in handlings)
        except HandlingSchemeError:
            return False

    async def visible_node(
        self, investigation_id: str, node_id: NodeId, principal: Principal
    ) -> Node | None:
        """The node `node_id` as `principal` may see it in this case, or `None`: not in the working
        set and above `principal` read the same, as `visible_edge` has it (ADR-092's reader).

        For a check, and for what the Conduit reads from it itself: no document read is made, so a
        drawn node comes without any document it cites (ADR-143 Amendment 8). A caller that sends
        a body to a person takes it from `visible_membership`."""
        found = await self._store.get_node(investigation_id, node_id)
        if found is None:
            return None
        visible, _, _ = self._project([found], [], principal)
        return visible[0] if visible else None

    async def visible_edge(
        self, investigation_id: str, edge_id: EdgeId, principal: Principal
    ) -> Edge | None:
        """The link `edge_id` as `principal` may see it, or `None`.

        `None` covers three cases that must read identically to the caller: the link is not in
        this investigation's working set, its own handling is above `principal`, or one of its
        ends is (or has left the working set). Link notes use this as their whole access
        question — a note is readable and writable exactly when its link is visible — so a
        refusal here must not reveal which of the three it was, the same rule `_project` already
        follows for every list read. It reads the one link and its two ends, not the whole set,
        and runs the same `_project` the lists use, so the two can never disagree. As
        `visible_node`, it makes no document read, so a drawn link comes without any document it
        cites (ADR-143 Amendment 8)."""
        edge = await self._store.get_edge(investigation_id, edge_id)
        if edge is None:
            return None
        ends = [
            end
            for end in (
                await self._store.get_node(investigation_id, edge.source),
                await self._store.get_node(investigation_id, edge.target),
            )
            if end is not None
        ]
        _, visible, _ = self._project(ends, [edge], principal)
        return visible[0] if visible else None

    async def visible_link_end_types(
        self, investigation_id: str, edge_id: EdgeId, principal: Principal
    ) -> tuple[str, str] | None:
        """The entity types of the link `edge_id`'s source and target, as `principal` may see
        them, or `None` exactly where `visible_edge` gives `None` (security batch S5, ADR-152
        decision 11 row X11): the same one read of the link and its two ends and the same
        `_project`, so a link above the reader, one with an end above the reader and one not in
        the case all give the one answer."""
        edge = await self._store.get_edge(investigation_id, edge_id)
        if edge is None:
            return None
        ends = [
            end
            for end in (
                await self._store.get_node(investigation_id, edge.source),
                await self._store.get_node(investigation_id, edge.target),
            )
            if end is not None
        ]
        seen, visible, _ = self._project(ends, [edge], principal)
        if not visible:
            return None
        types = {node.id: node.type for node in seen}
        return types[visible[0].source], types[visible[0].target]

    async def visible_ends_and_link(
        self,
        investigation_id: str,
        end_ids: Sequence[NodeId],
        edge_id: EdgeId,
        principal: Principal,
    ) -> tuple[set[NodeId], bool]:
        """For an answer that names a link and its ends (ADR-092's reader): which of `end_ids`
        `visible_node` would give `principal`, and whether `visible_edge` would give the link,
        from one read and one `_project`.

        The read is made once and in full whatever it finds, so nothing in the trips taken follows
        what is hidden. The link is judged against `end_ids` alone: one whose own ends are not
        among them is not given."""
        nodes, edges = await self._store.get_members(investigation_id, end_ids, [edge_id])
        seen, links, _ = self._project(list(nodes.values()), list(edges.values()), principal)
        return {n.id for n in seen}, bool(links)

    async def end_types(self, investigation_id: str, edge: Edge) -> tuple[str, str] | None:
        """The entity types at the two ends of `edge`, from the working set, or `None` if either end
        has left it. A change of a link's type has to be checked against them."""
        source = await self._store.get_node(investigation_id, edge.source)
        target = await self._store.get_node(investigation_id, edge.target)
        if source is None or target is None:
            return None
        return source.type, target.type

    async def replace_edge(
        self, investigation_id: str, old_edge: Edge, new_edge: Edge
    ) -> DeltaReplaceEdge:
        """Swaps one link for its replacement in the working set and records the step, so a client
        that reconnects is told of it. Membership only: nothing is checked here, the caller has
        already shown the principal may change the old link (`link_changes.py`).

        The delta records what the old link was (its handling, datasets and ends) so that each
        reader's projection can be decided from it (ADR-124 decision 4). The record is of the
        working set's own stored copy of the old link, which is what its readers were sent (the
        caller's may be the Vault's, whose datasets and marking can differ); the caller's is used
        when the working set holds none, in which case no reader has it on a canvas.

        The new link is stamped with the case's first dataset when it names none, as `add_written`
        stamps what the Conduit writes (ADR-099): otherwise the copy the canvas is drawn from
        belongs to none, and a reader scoped to the case is never sent it."""
        from ..dataset_scope import case_datasets

        held = case_datasets()
        if held and not new_edge.datasets:
            new_edge = new_edge.model_copy(update={"datasets": [held[0]]})
        stored = await self._store.get_edge(investigation_id, old_edge.id) or old_edge
        await self._store.remove_edges(investigation_id, [old_edge.id])
        await self._store.add_edges(investigation_id, [new_edge])
        seq = await self._store.next_seq(investigation_id)
        delta = DeltaReplaceEdge(
            seq=seq,
            old_edge_id=old_edge.id,
            edge=new_edge,
            removed=RemovedElement(
                handling=stored.handling,
                datasets=list(stored.datasets),
                source=stored.source,
                target=stored.target,
            ),
        )
        await self._store.append_delta(investigation_id, delta)
        return delta

    async def withheld_for(self, investigation_id: str, principal: Principal) -> bool:
        """The export gate's own trusted source for the manifest's standing sentence
        (`06_DECISIONS.md` ADR-045, ADR-124 decision 9, `services/api/export.py::submit_export`):
        whether the case's stored set holds anything `principal` may not view, judged exactly as
        `DeltaSnapshot.withheld` is (`_holds_what_the_reader_may_not_view`: the counted access
        index, handling alone, datasets ignored). A yes or no, never a count: there is no figure
        for withheld material anywhere (decision 1). Computed here, server-side, against
        `principal`'s own current access, never accepted from a client submission: a client-supplied
        flag would let an artefact state that nothing was withheld when items were, an active
        misstatement of completeness, which is a materially worse failure than the disclosure
        ADR-045's own `disclose` default already accepts the cost of."""
        return await self._holds_what_the_reader_may_not_view(investigation_id, principal)

    async def filtered_view(
        self, investigation_id: str, principal: Principal, keeps: ViewFilter
    ) -> tuple[list[Node], list[Edge]]:
        """A filtered case view opened now (ADR-144 decision 2): the reader's own projection of
        the case's working set, narrowed by `keeps`, and nothing else. Projected first, so a node
        or link they may not read is never in the result and a type only hidden material holds
        selects what an absent type selects. Empty is an answer, not an error. Writes nothing."""
        narrow = NarrowingFilter.model_validate(keeps.model_dump())
        stored_nodes = await self._store.source_fidelity_nodes(investigation_id)
        stored_edges = await self._store.source_fidelity_edges(investigation_id)
        visible_nodes, visible_edges = await self._projected_membership(
            list(stored_nodes.values()), list(stored_edges.values()), principal
        )
        nodes = [n for n in visible_nodes if narrow.keeps_node(n)]
        kept = {n.id for n in nodes}
        edges = [
            e
            for e in visible_edges
            if e.source in kept and e.target in kept and narrow.keeps_link_in_time(e)
        ]
        return nodes, edges

    async def restore(
        self,
        investigation_id: str,
        nodes: Sequence[Node],
        edges: Sequence[Edge],
        principal: Principal,
    ) -> Restored:
        """`POST /history/{step}` (`03_CONDUIT_MIDDLEWARE.md` §3.1):
        replaces the working set's current membership with a previously
        recorded step's stored bodies, re-projecting the handling filter
        fresh against `principal` — never reinstating whatever was visible
        when the step was written, since a principal's access may have
        narrowed since, or a different, less-privileged principal on a
        shared investigation may be the one restoring
        (`history.py`'s module docstring; `tests/services/api/
        test_history.py`'s narrower-clearance-restore case is the proof).

        Never calls `store.clear()` — that would also drop the seq
        counter, and a restore's `DeltaSnapshot` must carry the *next*
        monotonic seq, continuing the same sequence every other delta
        does, not restart it. Both nodes and edges are reconciled the same
        way instead: the target set is added first (`add_nodes`/`add_edges` are
        upserts), then whatever is no longer in it is removed (`remove_edges`, then
        `remove_nodes`), so that a failure part-way never leaves less than the case held.
        Edges need this exactly as much as nodes do — an edge added *after* the step was recorded,
        between two nodes both still present at that step, has both
        endpoints intact and would never be excluded by `_project`'s
        endpoint check, so without an explicit `remove_edges` pass it
        would silently survive a restore that is supposed to erase it."""
        step_node_ids = {n.id for n in nodes}
        step_edge_ids = {e.id for e in edges}

        # The step's members are judged against the Vault as it is now, for this restorer (the
        # case's datasets are in `principal`, ADR-099): what comes back is what is stored, the
        # Vault's current bodies and never the step's recorded ones, so a node raised since is not
        # written back at its old marking, and a member the restorer may not read is not added.
        with cited_documents_kept():  # what is stored again keeps its cited documents
            vault_nodes = await self._graph.get_nodes(sorted(step_node_ids), principal)
            vault_edges = await self._graph.get_edges(sorted(step_edge_ids), principal)

        # The cap, before anything is written (rule 2, decision 2). The restorer's own view after
        # this restore is the Vault's readable members plus the step members they may read in the
        # store that the Vault now withholds, which are left stored and stay in it; everything else
        # in their view is reconciled away, and what is outside it is not counted. Steps record the
        # whole stored set, which has no ceiling, so this is the restorer's figure and never the
        # stored whole's (rule 3). On a breach: the typed `limit_exceeded`, and nothing written.
        reader = await self._reader_counts(investigation_id, principal)
        vault_node_ids = {n.id for n in vault_nodes}
        vault_edge_ids = {e.id for e in vault_edges}
        stored_node_ids = await self._store.node_ids(investigation_id)
        stored_edge_ids = await self._store.edge_ids(investigation_id)
        left_nodes, left_edges = await reader.visible_among(
            (step_node_ids & stored_node_ids) - vault_node_ids,
            (step_edge_ids & stored_edge_ids) - vault_edge_ids,
        )
        breach = _cap_breach(len(vault_node_ids | left_nodes), len(vault_edge_ids | left_edges))
        if breach is not None:
            raise LimitExceededError(breach)

        # The adds first and the removes last (links before nodes): the writes are chunked and a
        # failure part-way leaves a superset of what the case held, never a loss.
        await self._store.add_nodes(investigation_id, vault_nodes)
        await self._store.add_edges(investigation_id, vault_edges)

        # What the step lacks is reconciled only where it is in the restorer's own view (the test
        # decision 2 uses); everything else stays stored, a readable link to a hidden end included.
        # Read after the adds: a member the Vault has declassified is written by them, which can
        # bring a stored link of theirs into the restorer's view.
        reader = await self._reader_counts(investigation_id, principal)
        stale_node_ids, stale_edge_ids = await reader.visible_among(
            await self._store.node_ids(investigation_id) - step_node_ids,
            await self._store.edge_ids(investigation_id) - step_edge_ids,
        )
        if stale_edge_ids:
            await self._store.remove_edges(investigation_id, sorted(stale_edge_ids))
        if stale_node_ids:
            await self._store.remove_nodes(investigation_id, sorted(stale_node_ids))

        # What is stored and published is the whole stored set, with no flag: every reader,
        # replaying it or receiving it live, projects it to their own view (`project_delta`), so a
        # reconnect equals a full snapshot for every reader. The restorer's response is that
        # snapshot projected for them, never the whole.
        all_nodes = list((await self._store.source_fidelity_nodes(investigation_id)).values())
        all_edges = list((await self._store.source_fidelity_edges(investigation_id)).values())
        seq = await self._store.next_seq(investigation_id)
        snapshot = DeltaSnapshot(seq=seq, nodes=all_nodes, edges=all_edges)
        await self._store.append_delta(investigation_id, snapshot)
        (response,) = await self._projected([snapshot], principal)
        assert isinstance(response, DeltaSnapshot)
        return Restored(published=snapshot, response=response)

    async def _record_of_nodes(
        self,
        investigation_id: str,
        node_ids: Sequence[NodeId],
        edge_ids: Sequence[EdgeId] = (),
    ) -> RemovedRecord:
        """What each stored node of `node_ids` is, as `principal_may_read` judges it: its handling
        and datasets, which are its signature in the counted index (`access_counts` holds the
        table, `access_entries` each node's number, one `HMGET`). An id the store does not hold has
        no entry. A renumbering between the two reads is met by reading again, once."""
        ids = list(dict.fromkeys(node_ids))
        for attempt in (0, 1):
            # The entries first, then the table: signatures are only ever added to it within an
            # epoch, so a signature an entry names (written before the entries were read) is
            # defined by a table read after them. The other order leaves a node written between the
            # two with an entry the table does not define, and it drops out of the record.
            entries = await self._store.access_entries(
                investigation_id, ids, list(dict.fromkeys(edge_ids))
            )
            counts = await self._store.access_counts(investigation_id)
            if entries.epoch == counts.epoch:
                break
            if attempt:
                raise RuntimeError("the access index kept being renumbered under a removal")
        record = RemovedRecord()
        for node_id, key in entries.nodes.items():
            signature = counts.signatures.get(key)
            if signature is not None:
                record.nodes[node_id] = RemovedElement(
                    handling=signature.handling(), datasets=list(signature.datasets)
                )
        for edge_id, (key, source, target) in entries.edges.items():
            signature = counts.signatures.get(key)
            if signature is not None:
                record.edges[edge_id] = RemovedElement(
                    handling=signature.handling(),
                    datasets=list(signature.datasets),
                    source=source,
                    target=target,
                )
        return record

    async def remove_reverted(
        self, node_ids: Sequence[NodeId], edge_ids: Sequence[EdgeId]
    ) -> list[RevertRemoval]:
        """A revert's removal (ADR-127 decision 6), which is not `remove`. `remove` is a reader's
        act: it takes only ids whose stored body that reader may read, and leaves a link standing
        after its end is gone. This removes **the load's own elements**, whoever may read them (no
        principal here: the operator's clearance is no part of what a revert took back), from
        **every case that stores any of them**; and the links that end at a removed node, named or
        not, since nothing hung from what the load wrote may stay.

        For each such case, in an order a rerun can finish: the stored delta stream is dropped (its
        bodies, and any earlier record, can name what was reverted, so a client behind is sent a
        full snapshot from the stores, not the reverted bodies back), the links and nodes are
        removed, and one `DeltaRemove` is appended carrying the ids and the record of what each
        was. The record is what lets every connected reader be sent the removal projected for
        them (`project_delta`: only the ids that reader may read, and nothing for the rest).
        Returns the cases changed with their stored removal, for the caller to publish; a case
        holding none of the ids is not touched and burns no sequence number. A second call, with
        everything gone, changes nothing and returns `[]`.

        A failure after the removal and before the removal is appended cannot be rerun (nothing is
        held any more), so the sequence number is taken before anything is removed: it leaves a
        gap, and every client's next catch-up is a full snapshot from the stores. The sockets of
        that case are unaware until they next resynchronise."""
        nodes = list(dict.fromkeys(node_ids))
        links = list(dict.fromkeys(edge_ids))
        removals: list[RevertRemoval] = []
        for case in await self._store.case_ids():
            held_nodes, held_links = await self._store.held_among(case, nodes, links)
            if not held_nodes and not held_links:
                continue
            adjacent = await self._store.adjacent_edge_ids(case, sorted(held_nodes))
            hanging = {e for ids in adjacent.values() for e in ids}
            _, stored_links = await self._store.held_among(case, [], sorted(held_links | hanging))
            record = await self._record_of_nodes(case, sorted(held_nodes), sorted(stored_links))
            # The number first. A process that dies after the elements are gone finds nothing held
            # on its rerun, so the delta it never stored is not sent again; the counter having
            # moved past every client is what tells them: the next catch-up finds a gap, not a
            # stream with nothing after its number, and is sent a full snapshot.
            seq = await self._store.next_seq(case)
            await self._store.drop_deltas(case)
            await self._store.remove_edges(case, sorted(stored_links))
            await self._store.remove_nodes(case, sorted(held_nodes))
            delta = DeltaRemove(
                seq=seq,
                node_ids=sorted(held_nodes),
                edge_ids=sorted(stored_links),
                removed=record,
            )
            await self._store.append_delta(case, delta)
            removals.append(RevertRemoval(case, delta))
        return removals

    async def remove(
        self, investigation_id: str, node_ids: Sequence[NodeId], principal: Principal
    ) -> DeltaRemove:
        """`DELETE /nodes` — "remove from the working set (not from the
        Vault)" (`03_CONDUIT_MIDDLEWARE.md` §3.2). Removal never breaches a
        cap, so there is no check to run here — only the delta to record.

        What each node was is read before it is removed, from the counted access index and not from
        the bodies (one lookup for all the ids), and the delta records it (ADR-124 decision 4):
        that is what lets every reader be sent only the ids they may read.
        The delta is the stored form, which holds the record; the route publishes it as it is and
        sends nothing of it to anyone (`project_delta`)."""
        # Only ids whose stored body the reader may read are removed (decision 6): a hidden id and
        # an absent one are ignored alike, with the same response and the same history entry, and
        # the delta names only what was removed.
        reader = await self._reader_counts(investigation_id, principal)
        removable = await reader.visibly_stored_among(node_ids)
        removed_ids = [i for i in dict.fromkeys(node_ids) if i in removable]
        record = await self._record_of_nodes(investigation_id, removed_ids)
        await self._store.remove_nodes(investigation_id, removed_ids)
        seq = await self._store.next_seq(investigation_id)
        delta = DeltaRemove(seq=seq, node_ids=removed_ids, removed=record)
        await self._store.append_delta(investigation_id, delta)
        return delta

    async def sync(
        self, investigation_id: str, principal: Principal, *, last_acknowledged_seq: int | None
    ) -> list[WorkingSetDeltaSent]:
        """The reconnect decision (`03_CONDUIT_MIDDLEWARE.md` §3.2): a
        client with no prior sequence (`last_acknowledged_seq is None`, a
        first connect) or one whose last-seen sequence has fallen off the
        capped delta stream gets a full `DeltaSnapshot`. A client that is
        merely behind gets exactly the deltas it missed, in order — never
        a patch attempt when the gap can't be proven closed. This is what
        makes "disconnects mid-stream, reconnects and arrives at a
        byte-identical set" true regardless of how long the gap was —
        **for `principal`'s own view of it**: every delta returned here is
        re-projected via `project_delta` before it leaves this method,
        since the stream may hold entries a *different* principal
        originally populated (§4's per-read handling filter). Nothing says how much was
        left out: no notice, no count (ADR-124 decision 1)."""
        if last_acknowledged_seq is not None:
            raw_deltas = await self._store.deltas_after(investigation_id, last_acknowledged_seq)
            if raw_deltas is not None:
                # The reader's own view, counted from the index, before anything is read or sent
                # (decision 2): past a cap, the deltas are not sent.
                breach = await self._view_breach(investigation_id, principal)
                if breach is not None:
                    seq = await self._store.current_seq(investigation_id)
                    return [DeltaViewOverCap(seq=seq, would_be=breach)]
                known = await self._store.source_fidelity_nodes(investigation_id)
                # One read of the cited documents for the whole catch-up.
                return await self._projected(raw_deltas, principal, known)

        # The sequence number first, and then the bodies: a write landing between the two reads
        # leaves a snapshot that holds it or carries a number below it, and the client replays it.
        # Read the other way round, the snapshot would carry the write's number without its content
        # and the client would skip that delta for good.
        seq = await self._store.current_seq(investigation_id)
        breach = await self._view_breach(investigation_id, principal)
        if breach is not None:
            return [DeltaViewOverCap(seq=seq, would_be=breach)]
        nodes = await self._store.source_fidelity_nodes(investigation_id)
        edges = await self._store.source_fidelity_edges(investigation_id)
        visible_nodes, visible_edges = await self._projected_membership(
            list(nodes.values()), list(edges.values()), principal
        )
        # Step 3h: the reader's own clusters, set on the snapshot they are sent.
        visible_nodes = _with_clusters(
            visible_nodes, await self._reader_clusters(investigation_id, principal)
        )
        return [
            DeltaSnapshot(
                seq=seq,
                nodes=visible_nodes,
                edges=visible_edges,
                withheld=await self._holds_what_the_reader_may_not_view(
                    investigation_id, principal
                ),
            )
        ]

    async def view_breach(
        self, investigation_id: str, principal: Principal
    ) -> LimitExceeded | None:
        """The cap `principal`'s own projected view of the case is past, or `None`: the check
        `sync` runs before a snapshot (ADR-124 decision 2), for a plain read of the working set
        (the members route, the owner's ruling R68), which refuses as the stream does."""
        return await self._view_breach(investigation_id, principal)

    async def _view_breach(
        self, investigation_id: str, principal: Principal
    ) -> LimitExceeded | None:
        """The cap `principal`'s own projected view of the case is past, or `None`: counted from
        the counted access index (Amendment 4), so no body is read and nothing of any other
        reader's view is in the figure (rule 3)."""
        try:
            view = await self._reader_counts(investigation_id, principal)
        except HandlingSchemeError as error:
            # A signature in use carries a handling code the scheme no longer defines: the view
            # cannot be counted. The paths this guards behave as they did before the check (a
            # projection of a stored element with such a code raises, one of a link with an absent
            # end does not), and the flag treats the code as withheld (Amendment 7); none of that
            # is decided here. It is visible, as an index rebuild is: counted, and logged.
            self.uncountable_views += 1
            _log.warning(
                "the view of %s could not be counted against the caps, so the check was skipped "
                "(%s; %d in this process)",
                investigation_id,
                error,
                self.uncountable_views,
            )
            return None
        return _cap_breach(view.nodes, view.edges)

    async def over_cap_after(
        self, investigation_id: str, delta: WorkingSetDeltaSent, principal: Principal
    ) -> DeltaViewOverCap | None:
        """For the live forward (decision 2): `DeltaViewOverCap` if `delta`, as projected for this
        reader, adds something they can read and their view is now past a cap, else `None`. The
        view is recounted only when something readable was added: a removal, a reproject and an
        addition that projects to nothing cost no read. `delta` carries the sequence number it
        replaces."""
        adds = (
            isinstance(delta, DeltaAdd | DeltaSnapshot) and bool(delta.nodes or delta.edges)
        ) or isinstance(delta, DeltaReplaceEdgeSent)
        if not adds:
            return None
        breach = await self._view_breach(investigation_id, principal)
        return None if breach is None else DeltaViewOverCap(seq=delta.seq, would_be=breach)

    async def _holds_what_the_reader_may_not_view(
        self, investigation_id: str, principal: Principal
    ) -> bool:
        """The standing sentence's flag (ADR-124 decision 5): whether the case's stored set holds
        any node or link whose own stored handling `principal` may not view.

        **From the counted index, at a fixed cost** (Amendment 4): the signatures that some stored
        node, or some stored link, carries (a count above zero), judged by `principal_may_view`,
        which is handling alone. A signature folds the element's datasets in with its handling, and
        the judgement here ignores them: material outside the case's datasets that the reader is
        cleared for is outside the case's world, not withheld from it (ADR-099). A link counts by
        its own signature, the first of its triple, and never by its ends: a readable link to a
        hidden node is not withheld through the link, the node is withheld on its own. A signature
        whose handling code the scheme no longer defines cannot be judged and counts as withheld.
        Nothing is read per element."""
        counts = await self._store.access_counts(investigation_id)
        in_use = {key for key, n in counts.node_counts.items() if n > 0} | {
            triple[0] for triple, n in counts.edge_counts.items() if n > 0
        }
        for key in in_use:
            signature = counts.signatures.get(key)
            if signature is None:
                return True
            try:
                if not principal_may_view(signature.handling(), principal, self._scheme):
                    return True
            except HandlingSchemeError:
                return True
        return False


def _links_at(req: ExpandRequest, subgraph: Subgraph) -> int:
    """The links of the asked types at the asked nodes in what the adapter's expand returned
    (ADR-098 Amendment 8): the read is access-filtered in the traversal (rule 3), and a link is
    counted only when its other end was returned too, so a link to a node the reader may not read
    is never counted."""
    asked = set(req.node_ids)
    returned = asked | {n.id for n in subgraph.nodes}
    types = set(req.edge_types) if req.edge_types else None
    return sum(
        1
        for e in subgraph.edges
        if (types is None or e.type in types)
        and (e.source in asked or e.target in asked)
        and e.source in returned
        and e.target in returned
    )


def _cap_breach(would_be_nodes: int, would_be_edges: int) -> LimitExceeded | None:
    """Nodes are checked before edges: `03_CONDUIT_MIDDLEWARE.md` §4 names
    "50,000 nodes, 250,000 edges" in that order, and a request that would
    breach both reports the node cap — the more fundamental of the two,
    since a working set is edgeless without its nodes."""
    if would_be_nodes > MAX_NODES:
        return LimitExceeded(cap_kind="nodes", cap=MAX_NODES, would_be=would_be_nodes)
    if would_be_edges > MAX_EDGES:
        return LimitExceeded(cap_kind="edges", cap=MAX_EDGES, would_be=would_be_edges)
    return None
