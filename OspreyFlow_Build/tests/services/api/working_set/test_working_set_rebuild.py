"""The working set's record before its cache, a cold cache rebuilt from the record, and the record
filled from the cache once (Q4; the owner's word of 7 December 2026, 05:45; the conductor's C-0956b:
Q4-1 (a), one Conduit-own principal for the rebuild's read alone).

`RecordedWorkingSetStore` stands where `ValkeyWorkingSetStore` stood: every write to a case's set
writes the durable record (`record.py`, ids alone) first, then the cache; a write the record refuses
leaves the cache untouched. The first time this Conduit is asked for a case whose cache holds
nothing while the record holds ids, the cache is rebuilt (`rebuild.py`): the bodies of exactly the
recorded ids, read by `system:working-set-rebuild`, a principal no token can name and no route hands
out, and written into the cache, which each reader's projection filters as it always has (rule 3).

What a mistake here would do, and the case that catches it (rule 12):

- a write reaching the cache and not the record, or the cache before the record:
  `test_a_write_reaches_the_record_first_and_a_refused_one_leaves_the_cache_alone`;
- a removal, a clear or a threshold not recorded:
  `test_removal_clear_and_threshold_reach_the_record`;
- a cold cache left empty, or rebuilt on every ask:
  `test_a_cold_cache_is_rebuilt_from_the_record_once`;
- a reader shown more, or less, after a rebuild than before:
  `test_a_readers_projection_after_a_rebuild_equals_their_projection_before`;
- the rebuild reading more than the recorded ids (a traversal, an expansion, every node), red with
  the plant beside it: `test_the_rebuild_reads_only_the_recorded_ids`;
- the rebuild unaudited, or its audit naming an id or a name:
  `test_the_rebuild_is_audited_with_the_case_and_the_count_alone`;
- an item the rebuild may not read taken out of the record, or said nowhere:
  `test_an_item_the_rebuild_may_not_read_stays_recorded_and_is_counted`;
- a token naming the rebuild's identity, or the identity used outside its one function:
  `test_no_token_can_name_the_rebuilds_identity_and_it_is_made_in_one_place`;
- the count of what was not read back told to anyone but an administrator, or naming a case or an
  item (the conductor's C-1009): `test_the_rebuilds_book_says_its_counts_to_administrators_alone`;
- the record not filled from a cache an older Conduit left, or filled twice over:
  `test_the_migration_fills_the_record_from_the_cache_and_is_idempotent`.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import pytest
from services.api.working_set import rebuild as rebuild_module
from services.api.working_set.rebuild import (
    REBUILD_PRINCIPAL_ID,
    SYSTEM_LINE,
    RebuildBook,
    rebuild_case,
    rebuild_principal,
)
from services.api.working_set.record import InMemoryWorkingSetRecord
from services.api.working_set.recorded import RecordedWorkingSetStore, migrate_from_cache
from services.api.working_set.service import WorkingSetService

from principal_auth import ClaimMapping, PrincipalResolutionError, principal_from_claims
from schemas.domain import Node, Principal, Subgraph

from .fakes import FakeGraphPort, FakeWorkingSetStore
from .test_visible_link import OFFICIAL_READER, SCHEME, SECRET_READER, edge, node

CASE = "c-wharf"
CORE = Path(__file__).resolve().parents[5] / "OspreyFlow_Core"


class _Audit:
    def __init__(self) -> None:
        self.records: list[dict[str, Any]] = []

    async def record(self, **kwargs: Any) -> None:
        self.records.append(kwargs)


def _restricted(node_id: str) -> Node:
    held = node(node_id)
    return held.model_copy(
        update={"handling": held.handling.model_copy(update={"handling_code": "R"})}
    )


NODES = [node("n-open"), node("n-near"), node("n-secret", "SECRET"), _restricted("n-restricted")]
EDGES = [edge("e-near", "n-open", "n-near"), edge("e-secret", "n-open", "n-secret", "SECRET")]


def _graph() -> FakeGraphPort:
    return FakeGraphPort(Subgraph(nodes=NODES, edges=EDGES), graph_nodes=NODES, graph_edges=EDGES)


class _World:
    """The cache (the fake Valkey store), the record, the graph and the audit, behind the store the
    service is given."""

    def __init__(self, record: InMemoryWorkingSetRecord | None = None) -> None:
        self.cache = FakeWorkingSetStore()
        self.record = record or InMemoryWorkingSetRecord()
        self.graph = _graph()
        self.audit = _Audit()
        # Its own book: the Conduit's `REBUILDS` is the System screen's, never a test's.
        self.book = RebuildBook()

        async def rebuild(case_id: str) -> None:
            await rebuild_case(
                case_id,
                record=self.record,
                cache=self.cache,
                graph=self.graph,
                scheme=SCHEME,
                audit=self.audit,
                book=self.book,
            )

        self.store = RecordedWorkingSetStore(self.cache, self.record, rebuild)
        self.service = WorkingSetService(self.graph, self.store, SCHEME)


class _RefusingRecord(InMemoryWorkingSetRecord):
    async def add(self, case_id: str, kind: Any, ids: Any) -> None:
        raise RuntimeError("the record could not be written")


async def test_a_write_reaches_the_record_first_and_a_refused_one_leaves_the_cache_alone() -> None:
    w = _World()
    await w.store.add_nodes(CASE, NODES[:2])
    await w.store.add_edges(CASE, EDGES[:1])
    assert await w.record.ids(CASE) == ({"n-open", "n-near"}, {"e-near"})
    assert await w.cache.node_ids(CASE) == {"n-open", "n-near"}
    refused = _World(_RefusingRecord())
    with pytest.raises(RuntimeError, match="could not be written"):
        await refused.store.add_nodes(CASE, NODES[:1])
    assert await refused.cache.node_count(CASE) == 0


async def test_removal_clear_and_threshold_reach_the_record() -> None:
    w = _World()
    await w.store.add_nodes(CASE, NODES[:2])
    await w.store.add_edges(CASE, EDGES[:1])
    await w.store.remove_nodes(CASE, ["n-near"])
    await w.store.remove_edges(CASE, ["e-near"])
    await w.store.set_threshold(CASE, 0.8)
    assert await w.record.ids(CASE) == ({"n-open"}, set())
    assert await w.record.threshold(CASE) == 0.8
    await w.store.clear(CASE)
    assert await w.record.ids(CASE) == (set(), set())
    assert await w.record.threshold(CASE) is None


async def _recorded_world() -> _World:
    """A case written through the store, then a Conduit that starts with an empty cache and the
    same record, as after a restart that lost Valkey's snapshot, or a restore."""
    before = _World()
    await before.store.add_nodes(CASE, NODES)
    await before.store.add_edges(CASE, EDGES)
    await before.store.set_threshold(CASE, 0.9)
    return _World(before.record)


async def test_a_cold_cache_is_rebuilt_from_the_record_once() -> None:
    w = await _recorded_world()
    assert await w.cache.node_count(CASE) == 0
    assert await w.store.node_ids(CASE) == {"n-open", "n-near", "n-secret"}
    assert await w.cache.get_threshold(CASE) == 0.9
    asked = len(w.graph.get_nodes_requests)
    await w.store.node_ids(CASE)
    await w.store.edge_ids(CASE)
    assert len(w.graph.get_nodes_requests) == asked
    # A case the record does not hold is not rebuilt, and asks the graph nothing.
    assert await w.store.node_ids("c-none") == set()
    assert len(w.graph.get_nodes_requests) == asked


async def test_a_readers_projection_after_a_rebuild_equals_their_projection_before() -> None:
    before = _World()
    await before.store.add_nodes(CASE, NODES)
    await before.store.add_edges(CASE, EDGES)
    seen = {
        reader.id: await before.service.visible_membership(CASE, reader)
        for reader in (OFFICIAL_READER, SECRET_READER)
    }
    after = _World(before.record)
    for reader in (OFFICIAL_READER, SECRET_READER):
        nodes, edges = await after.service.visible_membership(CASE, reader)
        then_nodes, then_edges = seen[reader.id]

        # The same bodies, as this reader is sent them; the set's order is no part of its contract.
        def bodies(xs: Any) -> list[str]:
            return sorted(x.model_dump_json() for x in xs)

        assert bodies(nodes) == bodies(then_nodes), reader.id
        assert bodies(edges) == bodies(then_edges), reader.id
    assert "n-secret" not in [n.id for n in seen[OFFICIAL_READER.id][0]]


def _read_problems(graph: FakeGraphPort, recorded: tuple[set[str], set[str]]) -> list[str]:
    """What the rebuild asked the graph beyond the recorded ids, and by whom."""
    found: list[str] = []
    for ids, principal in graph.get_nodes_requests:
        if set(ids) - recorded[0]:
            found.append(f"nodes beyond the record: {sorted(set(ids) - recorded[0])}")
        if principal.id != REBUILD_PRINCIPAL_ID:
            found.append(f"nodes read as {principal.id}")
    for ids, principal in graph.get_edges_requests:
        if set(ids) - recorded[1]:
            found.append(f"links beyond the record: {sorted(set(ids) - recorded[1])}")
    if graph.expand_requests:
        found.append("an expansion")
    return found


async def test_the_rebuild_reads_only_the_recorded_ids(monkeypatch: pytest.MonkeyPatch) -> None:
    w = await _recorded_world()
    recorded = await w.record.ids(CASE)
    await w.store.node_ids(CASE)
    assert _read_problems(w.graph, recorded) == []
    assert w.graph.get_nodes_requests and w.graph.get_edges_requests
    # The plant (rule 15): a rebuild that widens its read, as a traversal from each node would.
    widened = await _recorded_world()

    async def wider(graph: Any, node_ids: Any, edge_ids: Any, principal: Principal) -> Any:
        nodes = await graph.get_nodes(sorted(set(node_ids) | {"n-elsewhere"}), principal)
        edges = await graph.get_edges(sorted(edge_ids), principal)
        return nodes, edges

    monkeypatch.setattr(rebuild_module, "_read_bodies", wider)
    await widened.store.node_ids(CASE)
    assert _read_problems(widened.graph, recorded) != []


async def test_the_rebuild_is_audited_with_the_case_and_the_count_alone() -> None:
    w = await _recorded_world()
    await w.store.node_ids(CASE)
    (done,) = [r for r in w.audit.records if r["action"] == "working_set_rebuilt"]
    assert done["investigation_id"] == CASE
    assert done["principal"].id == REBUILD_PRINCIPAL_ID
    # Three nodes and two links read; the restricted node is counted as not read, never named.
    assert done["result_cardinality"] == 5
    assert done["resolved_query"] == {"not_read": 1}
    said = json.dumps({k: v for k, v in done.items() if k != "principal"}, default=str)
    for element in [*NODES, *EDGES]:
        assert element.id not in said
    assert "Person" not in said


async def test_an_item_the_rebuild_may_not_read_stays_recorded_and_is_counted() -> None:
    w = await _recorded_world()
    await w.store.node_ids(CASE)
    assert "n-restricted" in (await w.record.ids(CASE))[0]
    assert "n-restricted" not in await w.cache.node_ids(CASE)


async def test_no_token_can_name_the_rebuilds_identity_and_it_is_made_in_one_place() -> None:
    principal = rebuild_principal(SCHEME)
    assert (principal.id, principal.clearance) == (REBUILD_PRINCIPAL_ID, SCHEME.classification[-1])
    assert principal.receivable_handling_codes == [] and principal.datasets is None
    for sub in (REBUILD_PRINCIPAL_ID, "system:resolution-trigger", "system:anything"):
        claims = {"sub": sub, "clearance": "OFFICIAL", "org_unit": "unit-1", "roles": ["analyst"]}
        with pytest.raises(PrincipalResolutionError, match="the Conduit's own"):
            principal_from_claims(claims, ClaimMapping())
    # A person's subject still resolves.
    person = principal_from_claims(
        {"sub": "acct-1", "clearance": "OFFICIAL", "org_unit": "unit-1", "roles": []},
        ClaimMapping(),
    )
    assert person.id == "acct-1"
    # The identity is named in one file of the Conduit's code, and made in one function there.
    named = [
        p.relative_to(CORE).as_posix()
        for root in ("services", "packages")
        for p in (CORE / root).rglob("*.py")
        if "working-set-rebuild" in p.read_text(encoding="utf-8")
    ]
    assert named == ["services/api/working_set/rebuild.py"]
    source = (CORE / "services/api/working_set/rebuild.py").read_text(encoding="utf-8")
    assert len(re.findall(r"\brebuild_principal\(", source)) == 2  # its definition and its one use


async def test_the_migration_fills_the_record_from_the_cache_and_is_idempotent() -> None:
    cache = FakeWorkingSetStore()
    await cache.add_nodes(CASE, NODES[:2])
    await cache.add_edges(CASE, EDGES[:1])
    await cache.set_threshold(CASE, 0.75)
    record = InMemoryWorkingSetRecord()
    assert await migrate_from_cache(cache, record) == 1
    assert await record.ids(CASE) == ({"n-open", "n-near"}, {"e-near"})
    assert await record.threshold(CASE) == 0.75
    assert await migrate_from_cache(cache, record) == 1
    assert await record.ids(CASE) == ({"n-open", "n-near"}, {"e-near"})
    # A threshold since set in the record is the record's: the cache's never overwrites it.
    await record.set_threshold(CASE, 0.6)
    await migrate_from_cache(cache, record)
    assert await record.threshold(CASE) == 0.6


async def test_the_rebuilds_book_says_its_counts_to_administrators_alone() -> None:
    book = RebuildBook()
    assert book.health() == (True, None)
    w = await _recorded_world()
    await rebuild_case(
        CASE, record=w.record, cache=w.cache, graph=w.graph, scheme=SCHEME, audit=None, book=book
    )
    ok, said = book.health()
    assert ok is False
    assert said == (
        "1 case's working set rebuilt since the Conduit started; 1 item could not be read back"
    )
    for element in [*NODES, *EDGES]:
        assert element.id not in said
    assert CASE not in said
    # No reader's route or answer carries it: the book is read in the System screen's route alone,
    # behind `administer_system`, and the count is in no other module of the Conduit.
    api = CORE / "services/api"
    readers = sorted(
        p.relative_to(CORE).as_posix()
        for p in api.rglob("*.py")
        if re.search(r"\bREBUILDS\b|\bnot_read\b", p.read_text(encoding="utf-8"))
    )
    assert readers == ["services/api/app.py", "services/api/working_set/rebuild.py"]
    app_source = (api / "app.py").read_text(encoding="utf-8")
    route = app_source[app_source.index("async def system_status_route(") :]
    route = route[: route.index("\n\n\n")]
    assert app_source.count("REBUILDS") == route.count("REBUILDS") == 1
    assert not re.search(r"\bnot_read\b", app_source)
    assert SYSTEM_LINE in (api / "working_set/rebuild.py").read_text(encoding="utf-8")
