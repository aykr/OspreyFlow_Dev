"""In-memory fakes for `WorkingSetService` unit tests. `WorkingSetStorage`
and the two `GraphPort` methods the service calls are both structural
(`Protocol`), so exercising the service's own logic — the cap check over the reader's
view, the access index, the reconnect gap detection — needs neither
a live Valkey nor a live ArcadeDB. `tests/services/api/
test_valkey_store.py` covers `ValkeyWorkingSetStore` itself against the
real thing, once `make dev-up` exists to provide one.
"""

from __future__ import annotations

import copy
import itertools
import json
import uuid
from collections.abc import Awaitable, Callable, Sequence
from typing import Any
from datetime import UTC, datetime

from services.api.rule_evaluation import handling_readable
from services.api.working_set.access_index import (
    AccessCounts,
    AccessEntries,
    CountedIndex,
    IndexState,
    signature_id,
    signature_of,
)
from services.api.working_set.models import WorkingSetDelta, decode_delta, lacks_record
from services.api.working_set.store import CheckSuperseded, EdgeRewrite, _refuse_a_move

from adapters.graph_arcadedb.serialization import _refuse_withheld
from ontology.handling import load_uk_le_scheme, readable_cited_documents, withhold_sources
from schemas.domain import (
    AuditStub,
    Edge,
    EdgeId,
    EdgeWrite,
    ExpandRequest,
    Handling,
    Node,
    NodeId,
    Path,
    Principal,
    Provenance,
    ProvenanceState,
    RoutesAtLength,
    SourceRef,
    Subgraph,
    TxId,
)

_SCHEME = load_uk_le_scheme()

#: Epoch tokens for the fake's access index: one new token for each case's life.
_EPOCHS = itertools.count(1)

#: `FakeGraphPort.get_node`'s own default "visible" response — its content is never asserted on
#: by any test; only whether `get_node` was called and whether it returned `None` is.
_FAKE_VISIBLE_NODE = Node(
    id="fake-visible-node",
    type="Person",
    properties={},
    provenance=Provenance(
        state=ProvenanceState.ASSERTED,
        sources=[SourceRef(document_id="d", locator="l", excerpt_hash="")],
        first_seen=datetime(2026, 1, 1, tzinfo=UTC),
    ),
    handling=Handling(
        classification="OFFICIAL", handling_code="P", originator="u", owning_unit="u"
    ),
    audit=AuditStub(created_at=datetime(2026, 1, 1, tzinfo=UTC), created_by="fixture"),
)


class FakeWorkingSetStore:
    def __init__(self) -> None:
        self._nodes: dict[str, dict[NodeId, Node]] = {}
        self._edges: dict[str, dict[EdgeId, Edge]] = {}
        self._seq: dict[str, int] = {}
        #: The access index, kept beside the bodies as the Valkey store keeps it (ADR-124
        #: Amendment 4): written by the same methods that write the bodies, never derived from
        #: them on read, so a method that forgets it is a difference a test can see.
        self._index: dict[str, IndexState] = {}
        self._deltas: dict[str, list[WorkingSetDelta]] = {}
        self._thresholds: dict[str, float] = {}
        #: The ready and pending marks (Q4; the C2 review's M1): keys beside the case's own, gone
        #: with them in `clear` and in `lose_everything`, as in Valkey.
        #: Each case's ready mark holds the server run it was made in (R161); a restart is a new run.
        self._ready: dict[str, str] = {}
        self._ready_pending: dict[str, str] = {}
        self.run_id = uuid.uuid4().hex
        #: Set to simulate the capped stream trimming older entries —
        #: `None` means unbounded (the default; most tests don't care).
        self.stream_maxlen: int | None = None
        #: Called by `rewrite_edges_if_unchanged` between its read and its write, with the case id.
        self._between_read_and_write: Callable[[str], Awaitable[None]] | None = None

    def _n(self, investigation_id: str) -> dict[NodeId, Node]:
        return self._nodes.setdefault(investigation_id, {})

    def _e(self, investigation_id: str) -> dict[EdgeId, Edge]:
        return self._edges.setdefault(investigation_id, {})

    def _d(self, investigation_id: str) -> list[WorkingSetDelta]:
        return self._deltas.setdefault(investigation_id, [])

    async def source_fidelity_nodes(self, investigation_id: str) -> dict[NodeId, Node]:
        return dict(self._n(investigation_id))

    async def source_fidelity_edges(self, investigation_id: str) -> dict[EdgeId, Edge]:
        return dict(self._e(investigation_id))

    async def node_ids(self, investigation_id: str) -> set[NodeId]:
        return set(self._n(investigation_id))

    async def case_ids(self) -> list[str]:
        return sorted({*self._nodes, *self._edges})

    async def held_among(
        self, investigation_id: str, node_ids: Sequence[NodeId], edge_ids: Sequence[EdgeId]
    ) -> tuple[set[NodeId], set[EdgeId]]:
        return (
            set(node_ids) & set(self._n(investigation_id)),
            set(edge_ids) & set(self._e(investigation_id)),
        )

    async def drop_deltas(self, investigation_id: str) -> None:
        self._deltas.pop(investigation_id, None)

    async def edge_ids(self, investigation_id: str) -> set[EdgeId]:
        return set(self._e(investigation_id))

    async def get_edge(self, investigation_id: str, edge_id: EdgeId) -> Edge | None:
        return self._e(investigation_id).get(edge_id)

    async def get_node(self, investigation_id: str, node_id: NodeId) -> Node | None:
        return self._n(investigation_id).get(node_id)

    async def get_members(
        self, investigation_id: str, node_ids: Sequence[NodeId], edge_ids: Sequence[EdgeId]
    ) -> tuple[dict[NodeId, Node], dict[EdgeId, Edge]]:
        """Its own read of the bodies, not `get_node` and `get_edge` called in turn, so a test that
        counts those sees one batched read as one. Refuses an empty list, as `HMGET` does."""
        if not node_ids or not edge_ids:
            raise ValueError("wrong number of arguments for 'hmget' command")
        nodes, edges = self._n(investigation_id), self._e(investigation_id)
        return (
            {i: nodes[i] for i in node_ids if i in nodes},
            {i: edges[i] for i in edge_ids if i in edges},
        )

    def _state(self, investigation_id: str) -> IndexState:
        return self._index.setdefault(investigation_id, IndexState())

    async def add_nodes(self, investigation_id: str, nodes: Sequence[Node]) -> None:
        if not nodes:
            return
        self._n(investigation_id).update({n.id: n for n in nodes})
        state = self._state(investigation_id)
        for n in nodes:
            signature = signature_of(n.handling, n.datasets)
            state.set_node(n.id, signature_id(signature), signature)
        state.written(f"epoch-{next(_EPOCHS)}")

    async def add_edges(self, investigation_id: str, edges: Sequence[Edge]) -> None:
        if not edges:
            return
        self._e(investigation_id).update({e.id: e for e in edges})
        state = self._state(investigation_id)
        for e in edges:
            signature = signature_of(e.handling, e.datasets)
            state.set_edge(e.id, signature_id(signature), signature, e.source, e.target)
        state.written(f"epoch-{next(_EPOCHS)}")

    async def rewrite_edges_if_unchanged(
        self, investigation_id: str, rewrite: Callable[[Edge], Edge | None]
    ) -> EdgeRewrite:
        """The store's conditional rewrite, over this fake's bodies: a link is replaced only if the
        body in the fake is still the one that was read (equal as a model), so a link a test
        removes or replaces from `_between_read_and_write` is skipped."""
        read = dict(self._e(investigation_id))
        changes: list[tuple[Edge, Edge]] = []
        for old in read.values():
            new = rewrite(old)
            if new is None:
                continue
            _refuse_a_move(old, new)
            changes.append((old, new))
        if self._between_read_and_write is not None:
            await self._between_read_and_write(investigation_id)
        rewritten = 0
        for old, new in changes:
            if self._e(investigation_id).get(old.id) == old:
                self._e(investigation_id)[old.id] = new
                rewritten += 1
        return EdgeRewrite(rewritten=rewritten, skipped=len(changes) - rewritten)

    async def remove_nodes(self, investigation_id: str, node_ids: Sequence[NodeId]) -> None:
        if not node_ids:
            return
        store = self._n(investigation_id)
        state = self._state(investigation_id)
        for node_id in node_ids:
            store.pop(node_id, None)
            state.remove_node(node_id)
        state.written(f"epoch-{next(_EPOCHS)}")

    async def remove_edges(self, investigation_id: str, edge_ids: Sequence[EdgeId]) -> None:
        if not edge_ids:
            return
        store = self._e(investigation_id)
        state = self._state(investigation_id)
        for edge_id in edge_ids:
            store.pop(edge_id, None)
            state.remove_edge(edge_id)
        state.written(f"epoch-{next(_EPOCHS)}")

    async def access_counts(self, investigation_id: str) -> AccessCounts:
        return self._state(investigation_id).counts()

    async def access_entries(
        self, investigation_id: str, node_ids: Sequence[NodeId], edge_ids: Sequence[EdgeId]
    ) -> AccessEntries:
        return self._state(investigation_id).entries(list(node_ids), list(edge_ids))

    async def adjacent_edge_ids(
        self, investigation_id: str, node_ids: Sequence[NodeId]
    ) -> dict[NodeId, list[EdgeId]]:
        return self._state(investigation_id).adjacent(list(node_ids))

    async def stored_node_signatures(self, investigation_id: str) -> dict[NodeId, str]:
        return dict(self._state(investigation_id).index.nodes)

    async def counted_index(self, investigation_id: str) -> CountedIndex:
        """Everything the index holds, for the consistency tests."""
        return self._state(investigation_id).index

    async def node_count(self, investigation_id: str) -> int:
        return len(self._n(investigation_id))

    async def edge_count(self, investigation_id: str) -> int:
        return len(self._e(investigation_id))

    async def next_seq(self, investigation_id: str) -> int:
        self._seq[investigation_id] = self._seq.get(investigation_id, 0) + 1
        return self._seq[investigation_id]

    async def current_seq(self, investigation_id: str) -> int:
        return self._seq.get(investigation_id, 0)

    async def append_delta(self, investigation_id: str, delta: WorkingSetDelta) -> None:
        deltas = self._d(investigation_id)
        # As the real stream: what is stored is JSON, and what is read back is what decoding that
        # makes of it, so a form that does not survive the trip does not survive it here.
        deltas.append(decode_delta(json.loads(delta.model_dump_json())))
        if self.stream_maxlen is not None and len(deltas) > self.stream_maxlen:
            del deltas[: len(deltas) - self.stream_maxlen]

    async def deltas_after(
        self, investigation_id: str, since_seq: int
    ) -> list[WorkingSetDelta] | None:
        current = await self.current_seq(investigation_id)
        if since_seq >= current:
            return []
        # Filter to "after `since_seq`" first, the same way `XRANGE
        # (since_seq-0 +` does against the real stream — only *then* is
        # the first entry's seq meaningful as "the oldest retained entry
        # the client doesn't already have", which is what the gap check
        # below actually needs to compare against.
        after = [d for d in self._d(investigation_id) if d.seq > since_seq]
        if not after or after[0].seq != since_seq + 1:
            return None  # trimmed past what the client last saw
        if any(lacks_record(d) for d in after):
            return None  # as the real store: a removal with no record cannot be projected
        return after

    async def clear(self, investigation_id: str) -> None:
        self._nodes.pop(investigation_id, None)
        self._edges.pop(investigation_id, None)
        self._index.pop(investigation_id, None)
        self._seq.pop(investigation_id, None)
        self._deltas.pop(investigation_id, None)
        self._thresholds.pop(investigation_id, None)
        self._ready.pop(investigation_id, None)
        self._ready_pending.pop(investigation_id, None)

    async def is_ready(self, investigation_id: str) -> bool:
        # As the store: a server that gives no run has no mark trusted.
        return bool(self.run_id) and self._ready.get(investigation_id) == self.run_id

    async def drop_checked(
        self, investigation_id: str, token: str, node_ids: Sequence[NodeId], edge_ids: Sequence[EdgeId]
    ) -> None:
        for step in ("edges", "nodes"):
            if not self._still_checking(investigation_id, token):
                raise CheckSuperseded(investigation_id)
            if step == "edges":
                await self.remove_edges(investigation_id, edge_ids)
            else:
                await self.remove_nodes(investigation_id, node_ids)

    async def begin_ready(self, investigation_id: str) -> str | None:
        """As the store's `SET … NX`: taken only if no check holds it. (The fake's mark does not
        expire; the live test holds the expiry.)"""
        if investigation_id in self._ready_pending:
            return None
        token = uuid.uuid4().hex
        self._ready_pending[investigation_id] = token
        return token

    async def keep_ready(self, investigation_id: str, token: str) -> bool:
        return self._ready_pending.get(investigation_id) == token

    async def give_up_ready(self, investigation_id: str, token: str) -> None:
        if self._ready_pending.get(investigation_id) == token:
            del self._ready_pending[investigation_id]

    def _still_checking(self, investigation_id: str, token: str) -> bool:
        """The scripts' guard (`access_scripts.py`): the pending mark is still this check's."""
        return self._ready_pending.get(investigation_id) == token

    async def write_checked(
        self,
        investigation_id: str,
        token: str,
        nodes: Sequence[Node],
        edges: Sequence[Edge],
        tau: float | None,
    ) -> None:
        """As the store's: each step asks the mark first, and a refused one writes nothing."""
        for step in ("nodes", "edges", "tau"):
            if step == "tau" and tau is None:
                return
            if not self._still_checking(investigation_id, token):
                raise CheckSuperseded(investigation_id)
            if step == "nodes":
                await self.add_nodes(investigation_id, nodes)
            elif step == "edges":
                await self.add_edges(investigation_id, edges)
            else:
                assert tau is not None
                await self.set_threshold(investigation_id, tau)

    async def finish_ready(self, investigation_id: str, token: str) -> bool:
        if self._ready_pending.get(investigation_id) != token:
            return False
        del self._ready_pending[investigation_id]
        self._ready[investigation_id] = self.run_id
        return True

    async def get_threshold(self, investigation_id: str) -> float | None:
        return self._thresholds.get(investigation_id)

    async def set_threshold(self, investigation_id: str, tau: float) -> None:
        self._thresholds[investigation_id] = tau

    def snapshot(self) -> dict[str, Any]:
        """Only a test calls it: every key as Valkey's `SAVE` writes it to its dump."""
        return copy.deepcopy({k: v for k, v in self.__dict__.items() if not callable(v)})

    def restart_from(self, snapshot: dict[str, Any]) -> None:
        """Only a test calls it: Valkey stopped uncleanly and started from an older dump (or an
        operator's restore, or a failover to a replica that lagged), as a new server run, with every
        key as the dump held it, the case's ready mark included, while the Conduit keeps running."""
        self.__dict__.update(copy.deepcopy(snapshot))
        self.run_id = uuid.uuid4().hex

    def lose_everything(self) -> None:
        """Only a test calls it: every key gone at once, as a Valkey restarted without its snapshot
        (or FLUSHALL) leaves the real store, while the Conduit holding this store keeps running."""
        fresh = FakeWorkingSetStore()
        between = self._between_read_and_write
        self.__dict__.update(fresh.__dict__)
        self._between_read_and_write = between


class FakeGraphPort:
    """`expand` plus the transaction/`upsert_edges` trio
    `manual_link`/`manual_split` need — the full set `WorkingSetService` actually calls, still no
    real ArcadeDB. Configure `expand_result` per test; `expand_requests`
    records every call for assertions like "the same request drove both calls". `committed_edges`
    records every edge a test's `manual_link`/`manual_split` call actually persisted (only after
    `commit_transaction`, never after a `rollback_transaction`), so a test can assert on the write
    without needing a real transactional store."""

    def __init__(
        self,
        expand_result: Subgraph,
        *,
        hidden_node_ids: frozenset[NodeId] = frozenset(),
        graph_edges: Sequence[Edge] = (),
        graph_nodes: Sequence[Node] = (),
        superseded_node_ids: frozenset[NodeId] = frozenset(),
        hidden_edge_ids: frozenset[EdgeId] = frozenset(),
        superseded_edge_ids: frozenset[EdgeId] = frozenset(),
    ) -> None:
        self.expand_result = expand_result
        #: The graph's links, for `edges_among` (ADR-098) and `get_edges` (ADR-124). The links
        #: `expand_result` returns are in the graph too (see `_world_edges`).
        self._graph_edges = list(graph_edges)
        self.edges_among_requests: list[tuple[list[NodeId], Principal]] = []
        #: The nodes `get_nodes` and `get_edges` (ADR-124) can find, besides those `expand_result`
        #: returns (see `_world_nodes`): an id outside both is absent, as an id the Vault never held
        #: is. "Hidden" therefore means present but unreadable: each element is judged by its own
        #: body, for the principal given, as the adapter's access step judges it.
        self._graph_nodes = {n.id: n for n in graph_nodes}
        #: Overrides, kept for tests that name an id rather than build a body: left out whatever
        #: the body says, as `hidden_node_ids` is.
        self._superseded_node_ids = superseded_node_ids
        self._hidden_edge_ids = hidden_edge_ids
        self._superseded_edge_ids = superseded_edge_ids
        self.get_nodes_requests: list[tuple[list[NodeId], Principal]] = []
        #: Each batched read of cited documents a read made for its answer, as the adapter makes
        #: one (`GraphArcadeDBAdapter._documents`): the ids asked, and who asked.
        self.document_reads: list[tuple[list[NodeId], str]] = []
        self.count_visible_requests: list[tuple[list[NodeId], Principal]] = []
        self.count_deleted_visible_requests: list[tuple[list[NodeId], Principal]] = []
        #: What the store keeps of a deletion (SE9): the time and the person, set with `reverted`
        #: by `revert_elements` and cleared by a fresh create. `None` for either is a deletion
        #: written before the store kept them; the count does not read them.
        self.deletion_records: dict[NodeId, tuple[datetime | None, str | None]] = {}
        self.get_edges_requests: list[tuple[list[EdgeId], Principal]] = []
        self.paths_at_length_requests: list[tuple[NodeId, NodeId, int, Principal]] = []
        self.expand_requests: list[ExpandRequest] = []
        self.get_node_requests: list[tuple[NodeId, Principal]] = []
        self.committed_edges: list[EdgeWrite] = []
        self._pending_edges: dict[TxId, list[EdgeWrite]] = {}
        self._next_tx = 0
        #: Only for `get_node`, which predates ADR-124 and is not a stand-in for the adapter: every
        #: id not named here is visible to every principal, an id nobody holds included
        #: (`tests/resolve/test_projection_access_control.py` proves the real filtering against the
        #: real adapter). A test that only cares about `_manual_assertion`'s own *call shape* (does
        #: it call `get_node` and honour a `None` result) configures this. `get_nodes`,
        #: `get_edges` and `edges_among` also leave these ids out, as an override.
        self._hidden_node_ids = hidden_node_ids

    async def _sent[Element: (Node, Edge)](
        self, elements: Sequence[Element], principal: Principal
    ) -> list[Element]:
        """As the adapter sends one read's answer to `principal` (ADR-130 Amendment 2; ADR-143
        Amendment 8): one batched read of the documents its drawn elements cite, then each element
        withheld with that result."""
        documents = await readable_cited_documents(elements, principal, self._documents)
        return [withhold_sources(e, principal, documents) for e in elements]

    async def _documents(self, ids: list[NodeId], principal: Principal) -> list[Node]:
        """The fake's document store answering the reader's read, as the adapter's does: of the
        ids asked, the Documents the fake holds that `principal` reads by their own body (handling,
        datasets, reverted, superseded). An absent id and a hidden one are left out alike."""
        self.document_reads.append((list(ids), principal.id))
        world = self._world_nodes()
        return [
            withhold_sources(world[i], principal)
            for i in sorted(set(ids))
            if i in world
            and world[i].type == "Document"
            and self._node_readable(principal, world[i])
        ]

    async def get_node(
        self, node_id: NodeId, principal: Principal, *, include_superseded: bool = False
    ) -> Node | None:
        # Predates ADR-124 and is left as it was: it returns a visible node for any id not marked
        # hidden. `get_nodes` and `get_edges` below do not copy that.
        self.get_node_requests.append((node_id, principal))
        if node_id in self._hidden_node_ids:
            return None
        # As the adapter's element mapping does (ADR-130 Amendment 2): the body the fake holds for
        # the id, else the stand-in, with its sources withheld for a reader who may not have them.
        (sent,) = await self._sent(
            [self._world_nodes().get(node_id, _FAKE_VISIBLE_NODE)], principal
        )
        return sent

    def _world_nodes(self) -> dict[NodeId, Node]:
        """What a lookup by id can find: `graph_nodes` and the nodes `expand_result` returns."""
        return {**{n.id: n for n in self.expand_result.nodes}, **self._graph_nodes}

    def _world_edges(self) -> dict[EdgeId, Edge]:
        """The links `graph_edges` holds and the links `expand_result` returns."""
        return {
            **{e.id: e for e in self.expand_result.edges},
            **{e.id: e for e in self._graph_edges},
        }

    @staticmethod
    def _body_readable(
        principal: Principal,
        element: Node | Edge,
        *,
        superseded: bool,
        hidden: bool,
        deleted: bool = False,
    ) -> bool:
        """The adapter's access step, on the element's own body: handling, datasets, a superseded
        body, a reverted body; and the explicit overrides. `deleted=True` turns the reverted test
        round and leaves every other axis as it is (the adapter's `deleted` step: `reverted` true,
        not superseded, and the same handling and dataset axes), so a deletion is counted for a
        reader who could have seen the element live."""
        if hidden or superseded or element.audit.superseded_by is not None:
            return False
        if element.audit.reverted is not deleted:
            return False
        if principal.datasets is not None and not set(principal.datasets) & set(element.datasets):
            return False
        return handling_readable(_SCHEME, principal, element.handling)

    def _node_readable(self, principal: Principal, node: Node) -> bool:
        return self._body_readable(
            principal,
            node,
            superseded=node.id in self._superseded_node_ids,
            hidden=node.id in self._hidden_node_ids,
        )

    def _edge_readable(self, principal: Principal, edge: Edge) -> bool:
        return self._body_readable(
            principal,
            edge,
            superseded=edge.id in self._superseded_edge_ids,
            hidden=edge.id in self._hidden_edge_ids,
        )

    async def strip_provenance_references(self, prefix: str) -> int:
        """The port's one-off rewrite, over every link this fake holds (`graph_edges` and the links
        `expand_result` returns): the provenance entries whose `document_id` starts with `prefix`
        are removed, whether or not the link is hidden, superseded or reverted, and the number of
        links that changed is returned."""
        changed = 0

        def stripped(edge: Edge) -> Edge:
            nonlocal changed
            kept = [s for s in edge.provenance.sources if not s.document_id.startswith(prefix)]
            if len(kept) == len(edge.provenance.sources):
                return edge
            changed += 1
            return edge.model_copy(
                update={"provenance": edge.provenance.model_copy(update={"sources": kept})}
            )

        self._graph_edges = [stripped(e) for e in self._graph_edges]
        self.expand_result = self.expand_result.model_copy(
            update={"edges": [stripped(e) for e in self.expand_result.edges]}
        )
        return changed

    async def get_nodes(self, node_ids: Sequence[NodeId], principal: Principal) -> list[Node]:
        """ADR-124's read by id. Unlike `get_node` above, this finds only what the fake holds and
        judges each node by its own body for `principal`: an absent, an unreadable, a superseded
        and a reverted id are left out alike, each node once, ordered by id."""
        # A bare str is a sequence of characters: refused as the adapter does.
        if isinstance(node_ids, str):
            raise TypeError("ids must be a sequence of ids, not a single string")
        self.get_nodes_requests.append((list(node_ids), principal))
        world = self._world_nodes()
        # As the adapter's element mapping does (ADR-130 Amendment 2): sources withheld for a
        # reader whose case does not read every dataset of the node.
        return await self._sent(
            [
                world[i]
                for i in sorted(set(node_ids))
                if i in world and self._node_readable(principal, world[i])
            ],
            principal,
        )

    async def count_visible(self, node_ids: Sequence[NodeId], principal: Principal) -> int:
        """`get_nodes`' count, judged by each node's own body for `principal` (C045): the ids the
        fake holds and `principal` may read, each once. A fake that counted by the stored ids would
        pass every case that never plants a hidden node (rule 12), so the count is the readable
        subset's size, as the adapter's is."""
        if isinstance(node_ids, str):
            raise TypeError("ids must be a sequence of ids, not a single string")
        self.count_visible_requests.append((list(node_ids), principal))
        world = self._world_nodes()
        return sum(1 for i in set(node_ids) if i in world and self._node_readable(principal, world[i]))

    async def count_deleted_visible(self, node_ids: Sequence[NodeId], principal: Principal) -> int:
        """SE9: how many of the ids are deleted (reverted, not superseded) and would pass
        `principal`'s access step if live. Judged by each node's own body, never by the id alone: a
        fake counting every reverted id, or every id it holds, would pass each case that plants a
        hidden deletion (rule 12). An absent, a live, a superseded and a hidden deleted id are each
        not counted, alike. Returns a number and nothing else."""
        if isinstance(node_ids, str):
            raise TypeError("ids must be a sequence of ids, not a single string")
        self.count_deleted_visible_requests.append((list(node_ids), principal))
        world = self._world_nodes()
        return sum(
            1
            for i in set(node_ids)
            if i in world
            and self._body_readable(
                principal,
                world[i],
                superseded=i in self._superseded_node_ids,
                hidden=i in self._hidden_node_ids,
                deleted=True,
            )
        )

    async def revert_elements(
        self,
        node_ids: Sequence[NodeId],
        edge_ids: Sequence[EdgeId],
        tx: TxId,
        *,
        by: str | None = None,
        at: datetime | None = None,
    ) -> None:
        """Marks the held nodes reverted and records when and by whom with the flag, as the adapter
        does in the one statement; an id the fake does not hold is a no-op, as in the store."""
        for node_id in dict.fromkeys(node_ids):
            held = self._graph_nodes.get(node_id)
            if held is None:
                continue
            audit = held.audit.model_copy(update={"reverted": True})
            self._graph_nodes[node_id] = held.model_copy(update={"audit": audit})
            self.deletion_records[node_id] = (at or datetime.now(UTC), by)

    def recreate(self, node: Node) -> None:
        """A fresh create over a deleted node's id (ADR-127 Amendment 6): live again, the flag and
        the record cleared together."""
        self._graph_nodes[node.id] = node
        self.deletion_records.pop(node.id, None)

    async def get_edges(self, edge_ids: Sequence[EdgeId], principal: Principal) -> list[Edge]:
        """ADR-124's read by id: a link comes back only when it is held, it is readable by its own
        body, and both its ends are held and readable by theirs."""
        # A bare str is a sequence of characters: refused as the adapter does.
        if isinstance(edge_ids, str):
            raise TypeError("ids must be a sequence of ids, not a single string")
        self.get_edges_requests.append((list(edge_ids), principal))
        nodes = self._world_nodes()
        edges = self._world_edges()
        found: list[Edge] = []
        for edge_id in sorted(set(edge_ids)):
            edge = edges.get(edge_id)
            if edge is None or not self._edge_readable(principal, edge):
                continue
            ends = (nodes.get(edge.source), nodes.get(edge.target))
            if all(end is not None and self._node_readable(principal, end) for end in ends):
                found.append(edge)
        return await self._sent(found, principal)

    async def expand(self, req: ExpandRequest, principal: Principal) -> Subgraph:
        self.expand_requests.append(req)
        # As the adapter's element mapping does (ADR-130 Amendment 2): one read of the cited
        # documents for the whole answer.
        sent = await self._sent(
            [*self.expand_result.nodes, *self.expand_result.edges], principal
        )
        return Subgraph(
            nodes=[x for x in sent if isinstance(x, Node)],
            edges=[x for x in sent if isinstance(x, Edge)],
        )

    async def edges_among(
        self,
        node_ids: Sequence[NodeId],
        principal: Principal,
        edge_types: list[str] | None = None,
    ) -> list[Edge]:
        self.edges_among_requests.append((list(node_ids), principal))
        asked = set(node_ids)
        nodes = self._world_nodes()

        def end_readable(node_id: NodeId) -> bool:
            # An end the fake holds no body for (a node the test keeps only in its store) is
            # judged by the override sets alone, as before ADR-124.
            if node_id in nodes:
                return self._node_readable(principal, nodes[node_id])
            return node_id not in self._hidden_node_ids | self._superseded_node_ids

        return await self._sent(
            [
                e
                for e in self._world_edges().values()
                if e.source in asked
                and e.target in asked
                and (not edge_types or e.type in edge_types)
                and self._edge_readable(principal, e)
                and end_readable(e.source)
                and end_readable(e.target)
            ],
            principal,
        )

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
        """ADR-116's search over this fake's links: the simple routes of exactly `length` links,
        either way along each, never through a hidden node — as the real adapter refuses a route
        through what the reader cannot see (its conformance suite proves that, not this)."""
        self.paths_at_length_requests.append((source, target, length, principal))
        found: list[Path] = []

        def walk(at: NodeId, seen: list[NodeId], edges: list[Edge]) -> None:
            if len(edges) == length:
                if at == target:
                    nodes = [_FAKE_VISIBLE_NODE.model_copy(update={"id": n}) for n in seen]
                    found.append(Path(nodes=nodes, edges=list(edges), length=length))
                return
            for e in self._graph_edges:
                if edge_types and e.type not in edge_types:
                    continue
                other = e.target if e.source == at else e.source if e.target == at else None
                if other is None or other in seen or other in self._hidden_node_ids:
                    continue
                walk(other, [*seen, other], [*edges, e])

        if source not in self._hidden_node_ids and target not in self._hidden_node_ids:
            walk(source, [source], [])
        # One read of the cited documents for every route, as the adapter's hydration makes.
        shown = found[:limit]
        links = {e.id: e for e in await self._sent([e for p in shown for e in p.edges], principal)}
        return RoutesAtLength(
            length=length,
            paths=[p.model_copy(update={"edges": [links[e.id] for e in p.edges]}) for p in shown],
            more=len(found) > limit,
        )

    async def begin_transaction(self) -> TxId:
        self._next_tx += 1
        tx = f"tx-{self._next_tx}"
        self._pending_edges[tx] = []
        return tx

    async def commit_transaction(self, tx: TxId) -> None:
        self.committed_edges.extend(self._pending_edges.pop(tx))

    async def rollback_transaction(self, tx: TxId) -> None:
        self._pending_edges.pop(tx, None)

    async def upsert_edges(self, edges: Sequence[EdgeWrite], tx: TxId) -> list[EdgeId]:
        for write in edges:
            _refuse_withheld(write.provenance)  # as `serialization.py` refuses it
        self._pending_edges[tx].extend(edges)
        return [e.id for e in edges]
