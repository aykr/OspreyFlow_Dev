"""The working set's store with its durable record (Q4; spec 03 §4: Postgres the record, Valkey the
cache). `RecordedWorkingSetStore` stands where `ValkeyWorkingSetStore` stood and keeps its contract
(`WorkingSetStorage`):

- **Every write records first.** Adding, removing, clearing and the threshold write the record
  (`record.py`, ids alone) before the cache: a write the record refuses raises, and the cache is not
  touched, so the cache never holds what the record does not. A rewrite of links in place keeps
  their ids, so the record has nothing to change.
- **A cold cache is rebuilt, once.** The first time this Conduit is asked anything about a case, and
  the cache holds nothing for it while the record holds ids, `rebuild` fills the cache from the
  record (`rebuild.py`). Each case is checked once per process; a cache emptied by its own writes
  (a case whose items were all removed) has an empty record too, so it is never rebuilt.
- **Reads are the cache's,** filtered by each reader's projection as they always were (rule 3).

`migrate_from_cache` fills the record once at start from the cases a cache already holds (an older
Conduit's, before the record), idempotently.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable, Sequence
from typing import Any

from schemas.domain import Edge, EdgeId, Node, NodeId

from .access_index import AccessCounts, AccessEntries
from .models import WorkingSetDelta
from .record import WorkingSetRecord
from .store import EdgeRewrite, WorkingSetStorage


class RecordedWorkingSetStore:
    def __init__(
        self,
        cache: WorkingSetStorage,
        record: WorkingSetRecord,
        rebuild: Callable[[str], Awaitable[Any]],
    ) -> None:
        self._cache = cache
        self._record = record
        self._rebuild = rebuild
        self._checked: set[str] = set()

    @property
    def cache(self) -> WorkingSetStorage:
        return self._cache

    async def _ready(self, investigation_id: str) -> None:
        """The case's cache, rebuilt from the record when it holds nothing the record holds."""
        if investigation_id in self._checked:
            return
        if (
            await self._cache.node_count(investigation_id) == 0
            and await self._cache.edge_count(investigation_id) == 0
        ):
            node_ids, edge_ids = await self._record.ids(investigation_id)
            if node_ids or edge_ids:
                await self._rebuild(investigation_id)
        self._checked.add(investigation_id)

    def __getattr__(self, name: str) -> Any:
        """Anything else the cache offers that is not of one case (its own start-up work)."""
        return getattr(self._cache, name)

    # --- writes: the record first -----------------------------------------------------------------

    async def add_nodes(self, investigation_id: str, nodes: Sequence[Node]) -> None:
        await self._ready(investigation_id)
        await self._record.add(investigation_id, "node", [n.id for n in nodes])
        await self._cache.add_nodes(investigation_id, nodes)

    async def add_edges(self, investigation_id: str, edges: Sequence[Edge]) -> None:
        await self._ready(investigation_id)
        await self._record.add(investigation_id, "edge", [e.id for e in edges])
        await self._cache.add_edges(investigation_id, edges)

    async def remove_nodes(self, investigation_id: str, node_ids: Sequence[NodeId]) -> None:
        await self._ready(investigation_id)
        await self._record.remove(investigation_id, "node", node_ids)
        await self._cache.remove_nodes(investigation_id, node_ids)

    async def remove_edges(self, investigation_id: str, edge_ids: Sequence[EdgeId]) -> None:
        await self._ready(investigation_id)
        await self._record.remove(investigation_id, "edge", edge_ids)
        await self._cache.remove_edges(investigation_id, edge_ids)

    async def clear(self, investigation_id: str) -> None:
        await self._record.clear(investigation_id)
        await self._cache.clear(investigation_id)
        self._checked.add(investigation_id)

    async def set_threshold(self, investigation_id: str, tau: float) -> None:
        await self._ready(investigation_id)
        await self._record.set_threshold(investigation_id, tau)
        await self._cache.set_threshold(investigation_id, tau)

    async def rewrite_edges_if_unchanged(
        self, investigation_id: str, rewrite: Callable[[Edge], Edge | None]
    ) -> EdgeRewrite:
        await self._ready(investigation_id)
        return await self._cache.rewrite_edges_if_unchanged(investigation_id, rewrite)

    # --- reads: the cache's, once it is ready -----------------------------------------------------

    async def source_fidelity_nodes(self, investigation_id: str) -> dict[NodeId, Node]:
        await self._ready(investigation_id)
        return await self._cache.source_fidelity_nodes(investigation_id)

    async def source_fidelity_edges(self, investigation_id: str) -> dict[EdgeId, Edge]:
        await self._ready(investigation_id)
        return await self._cache.source_fidelity_edges(investigation_id)

    async def access_counts(self, investigation_id: str) -> AccessCounts:
        await self._ready(investigation_id)
        return await self._cache.access_counts(investigation_id)

    async def access_entries(
        self, investigation_id: str, node_ids: Sequence[NodeId], edge_ids: Sequence[EdgeId]
    ) -> AccessEntries:
        await self._ready(investigation_id)
        return await self._cache.access_entries(investigation_id, node_ids, edge_ids)

    async def adjacent_edge_ids(
        self, investigation_id: str, node_ids: Sequence[NodeId]
    ) -> dict[NodeId, list[EdgeId]]:
        await self._ready(investigation_id)
        return await self._cache.adjacent_edge_ids(investigation_id, node_ids)

    async def stored_node_signatures(self, investigation_id: str) -> dict[NodeId, str]:
        await self._ready(investigation_id)
        return await self._cache.stored_node_signatures(investigation_id)

    async def node_ids(self, investigation_id: str) -> set[NodeId]:
        await self._ready(investigation_id)
        return await self._cache.node_ids(investigation_id)

    async def edge_ids(self, investigation_id: str) -> set[EdgeId]:
        await self._ready(investigation_id)
        return await self._cache.edge_ids(investigation_id)

    async def get_edge(self, investigation_id: str, edge_id: EdgeId) -> Edge | None:
        await self._ready(investigation_id)
        return await self._cache.get_edge(investigation_id, edge_id)

    async def get_node(self, investigation_id: str, node_id: NodeId) -> Node | None:
        await self._ready(investigation_id)
        return await self._cache.get_node(investigation_id, node_id)

    async def get_members(
        self, investigation_id: str, node_ids: Sequence[NodeId], edge_ids: Sequence[EdgeId]
    ) -> tuple[dict[NodeId, Node], dict[EdgeId, Edge]]:
        await self._ready(investigation_id)
        return await self._cache.get_members(investigation_id, node_ids, edge_ids)

    async def case_ids(self) -> list[str]:
        """Every case the cache or the record holds: a revert reaches a case whose cache is cold."""
        return sorted(set(await self._cache.case_ids()) | set(await self._record.case_ids()))

    async def held_among(
        self, investigation_id: str, node_ids: Sequence[NodeId], edge_ids: Sequence[EdgeId]
    ) -> tuple[set[NodeId], set[EdgeId]]:
        await self._ready(investigation_id)
        return await self._cache.held_among(investigation_id, node_ids, edge_ids)

    async def drop_deltas(self, investigation_id: str) -> None:
        await self._cache.drop_deltas(investigation_id)

    async def node_count(self, investigation_id: str) -> int:
        await self._ready(investigation_id)
        return await self._cache.node_count(investigation_id)

    async def edge_count(self, investigation_id: str) -> int:
        await self._ready(investigation_id)
        return await self._cache.edge_count(investigation_id)

    async def next_seq(self, investigation_id: str) -> int:
        return await self._cache.next_seq(investigation_id)

    async def current_seq(self, investigation_id: str) -> int:
        return await self._cache.current_seq(investigation_id)

    async def append_delta(self, investigation_id: str, delta: WorkingSetDelta) -> None:
        await self._cache.append_delta(investigation_id, delta)

    async def deltas_after(
        self, investigation_id: str, since_seq: int
    ) -> list[WorkingSetDelta] | None:
        await self._ready(investigation_id)
        return await self._cache.deltas_after(investigation_id, since_seq)

    async def get_threshold(self, investigation_id: str) -> float | None:
        await self._ready(investigation_id)
        return await self._cache.get_threshold(investigation_id)


async def migrate_from_cache(cache: WorkingSetStorage, record: WorkingSetRecord) -> int:
    """Once at start: every case the cache holds is written into the record (its ids, and its
    threshold where the record has none), idempotently. Returns how many cases the cache held."""
    cases = await cache.case_ids()
    for case_id in cases:
        await record.add(case_id, "node", await cache.node_ids(case_id))
        await record.add(case_id, "edge", await cache.edge_ids(case_id))
        tau = await cache.get_threshold(case_id)
        if tau is not None and await record.threshold(case_id) is None:
            await record.set_threshold(case_id, tau)
    return len(cases)


__all__ = ["RecordedWorkingSetStore", "migrate_from_cache"]
