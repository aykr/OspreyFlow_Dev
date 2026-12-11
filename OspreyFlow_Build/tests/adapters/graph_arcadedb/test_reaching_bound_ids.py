"""`reaching` without a store (R254): what it sends.

The cause of the rule editor's Test taking 144 s on `sweep` (C-2730): one `expand` per number, each a
Gremlin script with the number's id written into its text, so ArcadeDB's Groovy engine compiled every
one afresh (4,503 scripts for about 1,500 numbers). `reaching` asks many subjects at once, with their
record ids bound as a parameter. What it answers for a hidden node, a hidden bridge or a chunk
boundary is proven against ArcadeDB (`tests/conformance/graph_port/test_suite.py`, the `reaching`
cases). Here, the shape, and what a cancelled caller leaves running:
- an id or a record id in the query's text, or a text that changes between chunks —
  `test_reaching_binds_its_record_ids_and_writes_no_id_into_the_query`;
- an absent id costing less than a hidden one, or `g.V([])` (every vertex) for a chunk of absent ids
  — `test_a_chunk_of_absent_ids_still_sends_its_query_and_never_g_v_of_nothing`;
- a cancelled caller whose later chunks are still sent —
  `test_a_cancelled_reach_sends_no_further_chunk`.
"""

from __future__ import annotations

import asyncio
from typing import Any, cast

import adapters.graph_arcadedb.adapter as arcadedb
from adapters.graph_arcadedb.adapter import GraphArcadeDBAdapter
from adapters.graph_arcadedb.builders import REACH_RECORDS_PARAM
from ontology.handling import load_uk_le_scheme
from ontology.loader import load_default_ontology
from schemas.domain import Principal

READER = Principal(id="reader", clearance="OFFICIAL", org_unit="unit-1", datasets=["enron"])
_TYPES_SQL = "SELECT name, type, indexes FROM schema:types"


def _ids(count: int) -> list[str]:
    return [f"n{i:06d}" for i in range(count)]


class _Store:
    """Stands in for ArcadeDB: SQL resolves each id it holds to a record id; every Gremlin query
    answers no rows, after `pause` seconds. It keeps what it was sent."""

    def __init__(self, held: list[str], pause: float = 0.0) -> None:
        self.held = set(held)
        self.pause = pause
        self.gremlin_sent: list[tuple[str, dict[str, Any] | None]] = []

    async def sql(self, command: str, *, params: Any = None, **_: Any) -> list[dict[str, Any]]:
        if command == _TYPES_SQL:
            name = f"mx_{load_default_ontology().entity_types[0].name}"
            index = {"name": "T[id]", "typeName": "T", "unique": True, "properties": ["id"]}
            return [{"name": name, "type": "vertex", "indexes": [index]}]
        return [{"rid": f"#9:{int(i[1:])}"} for i in (params or {}).get("ids", []) if i in self.held]

    async def gremlin(self, query: str, *, params: Any = None, **_: Any) -> list[dict[str, Any]]:
        self.gremlin_sent.append((query, params))
        await asyncio.sleep(self.pause)
        return []


def _adapter(store: _Store) -> GraphArcadeDBAdapter:
    return GraphArcadeDBAdapter(cast(Any, store), load_uk_le_scheme())


async def test_reaching_binds_its_record_ids_and_writes_no_id_into_the_query() -> None:
    ids = _ids(1_200)
    store = _Store(ids)
    assert await _adapter(store).reaching(ids, 2, "Device", READER) == {}
    walks = [(q, p) for q, p in store.gremlin_sent if "repeat(" in q]
    assert len(walks) == -(-1_200 // arcadedb._REACH_CHUNK)
    assert len({q for q, _ in walks}) == 1, "one compiled script for every chunk"
    (text,) = {q for q, _ in walks}
    assert "#9:" not in text and "n000" not in text
    bound = [rid for _, p in walks for rid in (p or {})[REACH_RECORDS_PARAM]]
    assert bound == [f"#9:{i}" for i in range(1_200)]


async def test_a_chunk_of_absent_ids_still_sends_its_query_and_never_g_v_of_nothing() -> None:
    store = _Store([])
    assert await _adapter(store).reaching(_ids(3), 2, "Device", READER) == {}
    ((query, params),) = [(q, p) for q, p in store.gremlin_sent if "repeat(" in q]
    assert query.startswith("g.V().limit(0)") and not params


async def test_a_cancelled_reach_sends_no_further_chunk(monkeypatch: Any) -> None:
    """R254: a running Gremlin query is not cancelled in the store (the HTTP command API has none),
    so the adapter stops between chunks: cancelled during the first, the second is never sent."""
    monkeypatch.setattr(arcadedb, "_REACH_CHUNK", 2)
    ids = _ids(6)
    store = _Store(ids, pause=0.2)
    walk = asyncio.create_task(_adapter(store).reaching(ids, 2, "Device", READER))
    await asyncio.sleep(0.1)
    walk.cancel()
    try:
        await walk
    except asyncio.CancelledError:
        pass
    await asyncio.sleep(0.5)
    assert len([q for q, _ in store.gremlin_sent if "repeat(" in q]) == 1
