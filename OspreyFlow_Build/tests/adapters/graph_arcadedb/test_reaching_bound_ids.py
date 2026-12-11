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
  `test_a_cancelled_reach_sends_no_further_chunk`;
- a node many subjects reach stepped from once per subject, not once (a chunk beside three hubs
  took 38 s on ArcadeDB 26.10.1 walked per subject) —
  `test_a_node_many_subjects_reach_is_stepped_from_once_a_step`.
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
_STEP = ".bothE()"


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
    walks = [(q, p) for q, p in store.gremlin_sent if _STEP in q]
    chunks = -(-1_200 // arcadedb._REACH_CHUNK)
    assert len(walks) == chunks * 2, "each step of each chunk, an empty frontier's too"
    firsts = {q for q, p in walks if p}
    assert len(firsts) == 1, "one compiled script for every chunk's first step"
    assert all("#9:" not in q and "n000" not in q for q, _ in walks)
    bound = [rid for _, p in walks if p for rid in p[REACH_RECORDS_PARAM]]
    assert sorted(bound) == sorted(f"#9:{i}" for i in range(1_200)) and len(set(bound)) == len(bound)


async def test_a_chunk_of_absent_ids_still_sends_its_query_and_never_g_v_of_nothing() -> None:
    store = _Store([])
    assert await _adapter(store).reaching(_ids(3), 2, "Device", READER) == {}
    sent = [(q, p) for q, p in store.gremlin_sent if _STEP in q]
    assert len(sent) == 2, "both steps sent, as for a hidden id"
    assert all(q.startswith("g.V().limit(0)") and not p for q, p in sent)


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
    assert len([q for q, _ in store.gremlin_sent if _STEP in q]) == 1


class _Hubs(_Store):
    """`_Store` holding a small graph: numbers `n0..`, each joined to every hub `h0..h2`, and a SIM
    `s{i}` joined to a handset `d{i}` for even `i`. The step query is answered from it (the access
    step aside: everything here is visible), and each step's bound record ids are kept."""

    def __init__(self, numbers: int) -> None:
        super().__init__([f"n{i:06d}" for i in range(numbers)])
        self.links: dict[str, set[str]] = {}
        self.label: dict[str, str] = {}
        rid = {}
        for i in range(numbers):
            rid[f"n{i:06d}"] = f"#9:{i}"
            self.label[f"#9:{i}"] = "mx_Endpoint"
        for h in range(3):
            rid[f"h{h}"] = f"#10:{h}"
            self.label[f"#10:{h}"] = "mx_Person"
        for i in range(0, numbers, 2):
            rid[f"s{i}"], rid[f"d{i}"] = f"#11:{i}", f"#12:{i}"
            self.label[f"#11:{i}"], self.label[f"#12:{i}"] = "mx_Sim", "mx_Device"
            self._join(rid[f"n{i:06d}"], rid[f"s{i}"])
            self._join(rid[f"s{i}"], rid[f"d{i}"])
        for i in range(numbers):
            for h in range(3):
                self._join(rid[f"n{i:06d}"], rid[f"h{h}"])
        self.id_of = {r: i for i, r in rid.items()}
        self.stepped: list[list[str]] = []

    def _join(self, a: str, b: str) -> None:
        self.links.setdefault(a, set()).add(b)
        self.links.setdefault(b, set()).add(a)

    async def gremlin(self, query: str, *, params: Any = None, **_: Any) -> list[dict[str, Any]]:
        self.gremlin_sent.append((query, params))
        if _STEP not in query:
            return [{"id": self.id_of[r]} for r in (params or {}).get("rids", [])]
        frontier = list((params or {}).get(REACH_RECORDS_PARAM, []))
        self.stepped.append(frontier)
        last = "hasLabel(" in query
        return [
            {"u": u, "w": self.id_of[u], "v": v, "l": self.label[v], "i": self.id_of[v]}
            for u in frontier
            for v in sorted(self.links.get(u, ()))
            if not last or self.label[v] == "mx_Device"
        ]


async def test_a_node_many_subjects_reach_is_stepped_from_once_a_step(monkeypatch: Any) -> None:
    """R254: three hubs each joined to every number. Walked per subject, a chunk crossed every
    hub's links once per number (38 s for 500 numbers on ArcadeDB 26.10.1); stepped, each hub is in
    the second step's frontier once, and every number still has its answer."""
    store = _Hubs(40)
    async def named(self: Any, ids: list[str], principal: Any) -> list[Any]:
        from types import SimpleNamespace

        return [SimpleNamespace(id=i) for i in ids]

    monkeypatch.setattr(GraphArcadeDBAdapter, "get_nodes", named)
    got = await _adapter(store).reaching(_ids(40), 2, "Device", READER)
    answers = {k: v.id for k, v in got.items()}
    assert answers == {f"n{i:06d}": f"d{i}" for i in range(0, 40, 2)}
    first, second = store.stepped
    assert len(first) == 40
    assert sorted(second) == sorted({"#10:0", "#10:1", "#10:2"} | {f"#11:{i}" for i in range(0, 40, 2)})
