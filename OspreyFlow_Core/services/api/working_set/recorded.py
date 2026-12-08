"""The working set's store with its durable record (Q4; spec 03 §4: Postgres the record, Valkey the
cache). `RecordedWorkingSetStore` stands where `ValkeyWorkingSetStore` stood and keeps its contract
(`WorkingSetStorage`):

- **Every write records first.** Adding, removing, clearing and the threshold write the record
  (`record.py`, ids alone) before the cache: a write the record refuses raises, and the cache is not
  touched, so the cache never holds what the record does not. A rewrite of links in place keeps
  their ids, so the record has nothing to change.
- **A cold cache is rebuilt, whenever it went cold.** Every call first asks the cache for the case's
  ready mark (`is_ready`: one Valkey EXISTS, no record read). The mark is a key beside the case's
  own, so a Valkey that loses its data (a restart without its snapshot, a flush) loses the mark with
  it, while this Conduit keeps running or not (the C2 clearing review's M1). Without the mark, the
  case is checked: the cache's ids adopted into the record if this case never was (`adopt`), then,
  if the record holds ids the cache lacks, or a threshold the cache has none of, `rebuild` writes
  them into the cache from the record (`rebuild.py`). A cache holding something is not taken for a
  checked one: a rebuild cut between its two writes, or a write that landed after a flush, leaves
  the rest to this check (the C2 re-check's M1). The check writes a pending mark first and makes it
  the ready mark only if the mark is still its own (`finish_ready`): a loss during the check takes
  the pending mark too, and the check runs again. A cache emptied by its own writes has an empty
  record too, so it is never rebuilt.
- **One check's write at a time, across Conduits.** The lock below holds one check of a case at a
  time in this Conduit. Across Conduits (the cluster profile's replicas, a script beside the
  Conduit) the pending mark decides: the rebuild writes only while the mark is its check's own
  (`write_checked`), so a check another Conduit's check, clear or loss superseded writes nothing,
  never what it read before that one's remove (the re-check's M2), and runs again.
- **Reads are the cache's,** filtered by each reader's projection as they always were (rule 3).

`migrate_from_cache` adopts at start every case a cache already holds (an older Conduit's, before
the record): the same one-step adoption each write's check makes first, so a remove that lands
while it runs is never undone by it (the review's S3).
"""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Awaitable, Callable, Sequence
from typing import Any

from schemas.domain import Edge, EdgeId, Node, NodeId

from .access_index import AccessCounts, AccessEntries
from .models import WorkingSetDelta
from .record import WorkingSetRecord
from .store import CheckSuperseded, EdgeRewrite, WorkingSetStorage

_log = logging.getLogger(__name__)

#: How many times one call checks a case whose ready mark the cache keeps losing before it reads
#: the cache as it is (the next call checks again: nothing is marked ready that was not).
_CHECKS = 3


class RecordedWorkingSetStore:
    def __init__(
        self,
        cache: WorkingSetStorage,
        record: WorkingSetRecord,
        rebuild: Callable[[str, str], Awaitable[Any]],
    ) -> None:
        self._cache = cache
        self._record = record
        self._rebuild = rebuild
        #: One check of a case at a time in this Conduit; the others wait for it, never read a cache
        #: half rebuilt.
        self._locks: dict[str, asyncio.Lock] = {}

    @property
    def cache(self) -> WorkingSetStorage:
        return self._cache

    async def _ready(self, investigation_id: str) -> None:
        """The case's cache checked against the record since it last lost its data."""
        lock = self._locks.setdefault(investigation_id, asyncio.Lock())
        if await self._cache.is_ready(investigation_id) and not lock.locked():
            return
        async with lock:
            for _ in range(_CHECKS):
                if await self._cache.is_ready(investigation_id):
                    return
                token = await self._cache.begin_ready(investigation_id)
                try:
                    await self._check(investigation_id, token)
                except CheckSuperseded:
                    continue  # another check took the case: whatever it marked is read next
                if await self._cache.finish_ready(investigation_id, token):
                    return
            _log.warning(
                "the working set cache lost a case's ready mark %d times in one check", _CHECKS
            )

    async def _check(self, investigation_id: str, token: str) -> None:
        """Adopt what the cache holds if the record never had this case; then write into the
        cache what the record holds and the cache lacks."""
        held_nodes = await self._cache.node_ids(investigation_id)
        held_edges = await self._cache.edge_ids(investigation_id)
        held_tau = await self._cache.get_threshold(investigation_id)
        await self._record.adopt(investigation_id, held_nodes, held_edges, held_tau)
        node_ids, edge_ids = await self._record.ids(investigation_id)
        if (
            node_ids - held_nodes
            or edge_ids - held_edges
            or (held_tau is None and await self._record.threshold(investigation_id) is not None)
        ):
            await self._rebuild(investigation_id, token)

    async def is_ready(self, investigation_id: str) -> bool:
        return await self._cache.is_ready(investigation_id)

    async def begin_ready(self, investigation_id: str) -> str:
        return await self._cache.begin_ready(investigation_id)

    async def finish_ready(self, investigation_id: str, token: str) -> bool:
        return await self._cache.finish_ready(investigation_id, token)

    async def write_checked(
        self,
        investigation_id: str,
        token: str,
        nodes: Sequence[Node],
        edges: Sequence[Edge],
        tau: float | None,
    ) -> None:
        await self._cache.write_checked(investigation_id, token, nodes, edges, tau)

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
        await self._ready(investigation_id)
        await self._record.clear(investigation_id)
        await self._cache.clear(investigation_id)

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
    """At start: every case the cache holds adopted into the record (its ids, and its threshold
    where the record has none), each in one step and once (`adopt`), as each write's check adopts
    first. Returns how many cases the cache held."""
    cases = await cache.case_ids()
    for case_id in cases:
        await record.adopt(
            case_id,
            await cache.node_ids(case_id),
            await cache.edge_ids(case_id),
            await cache.get_threshold(case_id),
        )
    return len(cases)


__all__ = ["RecordedWorkingSetStore", "migrate_from_cache"]
