"""A case's cache rebuilt from its durable record (Q4; the conductor's C-0956b, Q4-1 (a)): the
bodies of exactly the ids the record holds, read from the graph by one principal of the Conduit's
own, and written into the cache, which each reader's projection filters as it always has (rule 3).

**The principal.** `system:working-set-rebuild`, made by `rebuild_principal` and used in
`rebuild_case` alone: the scheme's highest clearance, every dataset (`datasets=None`), and no
receivable restricted handling code, as the resolution trigger's service principal
(`services/resolve/trigger.py`), for the same reason: no one unit can stand for every unit a case's
items come from. No token can name it (`principal_auth`'s `_verified_parts` refuses a `system:`
subject), no route makes it, and its reads are never handed to a person: they go into the cache
alone.

**What it reads.** `get_nodes` and `get_edges` of the recorded ids, and nothing else: no traversal,
no expansion, no list. A link comes back only with both its ends readable, as `get_edges` answers
it.

**What it cannot read.** An item marked with a restricted handling code (or since removed from the
graph) is not read, so it is not put in the cache: it stays in the record, untouched, and is counted
in the audit's `not_read`, never named. The cost is the trigger's, disclosed: a case's restricted
items are missing from its cache after a rebuild until the conductor's Q4-2 is answered.

**Its audit.** `working_set_rebuilt`, with the case, the count read, and the count not read: never
an id, a type or a name.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any, Protocol

from ontology.handling import HandlingScheme
from ports.graph import GraphPort
from schemas.domain import Edge, Node, Principal

from .record import WorkingSetRecord

REBUILD_PRINCIPAL_ID = "system:working-set-rebuild"


class _Cache(Protocol):
    async def add_nodes(self, investigation_id: str, nodes: Sequence[Node]) -> None: ...
    async def add_edges(self, investigation_id: str, edges: Sequence[Edge]) -> None: ...
    async def set_threshold(self, investigation_id: str, tau: float) -> None: ...


class _Audit(Protocol):
    async def record(self, **kwargs: Any) -> None: ...


@dataclass(frozen=True)
class RebuildOutcome:
    read: int
    not_read: int


def rebuild_principal(scheme: HandlingScheme) -> Principal:
    """The rebuild's own principal: made here, for `rebuild_case`'s read alone."""
    return Principal(
        id=REBUILD_PRINCIPAL_ID,
        clearance=scheme.classification[-1],
        org_unit=REBUILD_PRINCIPAL_ID,
        receivable_handling_codes=[],
    )


async def _read_bodies(
    graph: GraphPort, node_ids: set[str], edge_ids: set[str], principal: Principal
) -> tuple[list[Node], list[Edge]]:
    """The bodies of exactly these ids: one `get_nodes` and one `get_edges`, nothing wider."""
    nodes = await graph.get_nodes(sorted(node_ids), principal) if node_ids else []
    edges = await graph.get_edges(sorted(edge_ids), principal) if edge_ids else []
    return list(nodes), list(edges)


async def rebuild_case(
    case_id: str,
    *,
    record: WorkingSetRecord,
    cache: _Cache,
    graph: GraphPort,
    scheme: HandlingScheme,
    audit: _Audit | None,
) -> RebuildOutcome:
    """Writes into the cache the bodies of what the record holds for `case_id`, and its tau."""
    node_ids, edge_ids = await record.ids(case_id)
    principal = rebuild_principal(scheme)
    nodes, edges = await _read_bodies(graph, node_ids, edge_ids, principal)
    if nodes:
        await cache.add_nodes(case_id, nodes)
    if edges:
        await cache.add_edges(case_id, edges)
    tau = await record.threshold(case_id)
    if tau is not None:
        await cache.set_threshold(case_id, tau)
    read = len(nodes) + len(edges)
    outcome = RebuildOutcome(read=read, not_read=len(node_ids) + len(edge_ids) - read)
    if audit is not None:
        await audit.record(
            principal=principal,
            action="working_set_rebuilt",
            investigation_id=case_id,
            resolved_query={"not_read": outcome.not_read},
            result_cardinality=outcome.read,
        )
    return outcome


__all__ = ["REBUILD_PRINCIPAL_ID", "RebuildOutcome", "rebuild_case", "rebuild_principal"]
