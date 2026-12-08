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

**What it reads.** `get_nodes` and `get_edges` of the recorded ids the cache lacks, and nothing
else: no traversal, no expansion, no list. A link comes back only with both its ends readable, as
`get_edges` answers it. What the cache already holds is left as it is (a stamped copy, a link
rewritten in place), so a rebuild cut short, or a write that landed after a flush, is finished by
the next check without reading the rest again (the C2 re-check's M1).

**Its write is its check's** (the re-check's M2). Given its check's token, the rebuild writes
through `write_checked`: nothing is written once the case's pending mark is no longer that check's
(another Conduit's check, a clear, a loss), and `CheckSuperseded` is raised, before any audit.

**Restricted items, unit by unit (the conductor's C-1010).** A restricted item is readable only by a
principal holding its code and of its owning unit or its originator (`principal_may_view`). The
record holds ids alone, so an unread item's unit cannot be learned from it. After the first read,
for each unit the deployment declares (`OrgUnitStore.names()`, given as `units`), the same identity
of that unit, holding every restricted code of the scheme, is asked for **only the ids still
unread**, and no unit is asked once none are left. A case with no restricted item asks no unit.

**What it cannot read.** An item whose owning unit and originator are both units the deployment does
not declare (an outside originator), or one since removed from the graph, is not read, so it is not
put in the cache: it stays in the record, untouched, and is counted in the audit's `not_read`, never
named.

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
#: The System screen's line (`GET /v1/admin/system`, `administer_system` alone): never a reader's.
SYSTEM_LINE = "Working sets rebuilt from their record"


class _Cache(Protocol):
    async def node_ids(self, investigation_id: str) -> set[str]: ...
    async def edge_ids(self, investigation_id: str) -> set[str]: ...
    async def add_nodes(self, investigation_id: str, nodes: Sequence[Node]) -> None: ...
    async def add_edges(self, investigation_id: str, edges: Sequence[Edge]) -> None: ...
    async def set_threshold(self, investigation_id: str, tau: float) -> None: ...
    async def write_checked(
        self,
        investigation_id: str,
        token: str,
        nodes: Sequence[Node],
        edges: Sequence[Edge],
        tau: float | None,
    ) -> None: ...


class _Audit(Protocol):
    async def record(self, **kwargs: Any) -> None: ...


@dataclass(frozen=True)
class RebuildOutcome:
    read: int
    not_read: int


def _plural(n: int, one: str, many: str) -> str:
    return f"{n:,} {one if n == 1 else many}"


class RebuildBook:
    """What this Conduit has rebuilt since it started, counted and nothing named: read by the System
    screen alone (the conductor's C-1009). A count of what a reader may not see is never a reader's
    (rule 3), so no reader's route reads this."""

    def __init__(self) -> None:
        self.cases = 0
        self.not_read = 0

    def note(self, outcome: RebuildOutcome) -> None:
        self.cases += 1
        self.not_read += outcome.not_read

    def health(self) -> tuple[bool, str | None]:
        if self.cases == 0:
            return True, None
        cases = _plural(self.cases, "case's working set", "cases' working sets")
        said = f"{cases} rebuilt since the Conduit started"
        if self.not_read == 0:
            return True, said
        return False, f"{said}; {_plural(self.not_read, 'item', 'items')} could not be read back"


#: The Conduit's own book, as `end_handling.BOOK` is.
REBUILDS = RebuildBook()


def rebuild_principal(scheme: HandlingScheme, unit: str | None = None) -> Principal:
    """The rebuild's own principal: made here, for `rebuild_case`'s read alone. With no unit it
    receives no restricted code; with a unit it is of that unit and receives every restricted code
    of the scheme (C-1010), so it reads exactly that unit's restricted items."""
    if unit is None:
        return Principal(
            id=REBUILD_PRINCIPAL_ID,
            clearance=scheme.classification[-1],
            org_unit=REBUILD_PRINCIPAL_ID,
            receivable_handling_codes=[],
        )
    return Principal(
        id=REBUILD_PRINCIPAL_ID,
        clearance=scheme.classification[-1],
        org_unit=unit,
        receivable_handling_codes=sorted(
            code
            for code, defined in scheme.handling_codes.items()
            if defined.dissemination == "restricted"
        ),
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
    units: Sequence[str],
    audit: _Audit | None,
    book: RebuildBook | None = None,
    token: str | None = None,
) -> RebuildOutcome:
    """Writes into the cache the bodies of what the record holds for `case_id` and the cache
    lacks, and its tau: under the check's `token` (`write_checked`) when a check runs it."""
    recorded_nodes, recorded_edges = await record.ids(case_id)
    node_ids = recorded_nodes - await cache.node_ids(case_id)
    edge_ids = recorded_edges - await cache.edge_ids(case_id)
    nodes: list[Node] = []
    edges: list[Edge] = []
    unread_nodes, unread_edges = set(node_ids), set(edge_ids)
    # The first read receives no restricted code; then each declared unit, over what is unread.
    readers = [rebuild_principal(scheme, unit) for unit in (None, *units)]
    for principal in readers:
        if not unread_nodes and not unread_edges:
            break
        found_nodes, found_edges = await _read_bodies(graph, unread_nodes, unread_edges, principal)
        nodes += found_nodes
        edges += found_edges
        unread_nodes -= {n.id for n in found_nodes}
        unread_edges -= {e.id for e in found_edges}
    principal = readers[0]
    tau = await record.threshold(case_id)
    if token is not None:
        await cache.write_checked(case_id, token, nodes, edges, tau)
    else:
        if nodes:
            await cache.add_nodes(case_id, nodes)
        if edges:
            await cache.add_edges(case_id, edges)
        if tau is not None:
            await cache.set_threshold(case_id, tau)
    read = len(nodes) + len(edges)
    outcome = RebuildOutcome(read=read, not_read=len(node_ids) + len(edge_ids) - read)
    (REBUILDS if book is None else book).note(outcome)
    if audit is not None:
        await audit.record(
            principal=principal,
            action="working_set_rebuilt",
            investigation_id=case_id,
            resolved_query={"not_read": outcome.not_read},
            result_cardinality=outcome.read,
        )
    return outcome


__all__ = [
    "REBUILDS",
    "REBUILD_PRINCIPAL_ID",
    "SYSTEM_LINE",
    "RebuildBook",
    "RebuildOutcome",
    "rebuild_case",
    "rebuild_principal",
]
