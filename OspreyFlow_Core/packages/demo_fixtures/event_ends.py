"""Each end's handling for a fixture's events, read from the graph store the fixture has just
written (ADR-010 Amendment 3 decision 5: an end's handling is the end node's as the graph store
holds it once the writer's own node writes are made). For the fixtures whose ends include nodes
another stage wrote (the HMP people and yards), so the fixture does not restate a marking
another module chose.

Read as the seeding principal, through the port's own access filter: a node the seeder may not
read is not known, and its events are read by no one (decision 3), never given the link's
marking in its place."""

from __future__ import annotations

from collections.abc import Sequence

from ports.graph import GraphPort
from schemas.analytics import EventRecord, with_end_handlings
from schemas.domain import Handling, Principal

#: Node ids per `get_nodes` call.
_CHUNK = 500


async def with_stored_ends(
    events: Sequence[EventRecord], graph: GraphPort, principal: Principal
) -> list[EventRecord]:
    ids = sorted({e.source_id for e in events} | {e.target_id for e in events})
    stored: dict[str, Handling] = {}
    for i in range(0, len(ids), _CHUNK):
        for node in await graph.get_nodes(ids[i : i + _CHUNK], principal):
            stored[node.id] = node.handling
    return with_end_handlings(events, stored.get)
