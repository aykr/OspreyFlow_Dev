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
- (the C2 clearing review's M1) a cache lost while the Conduit runs left empty, or made permanent
  by the next write: `test_a_cache_lost_while_the_conduit_runs_is_rebuilt_on_the_next_read` and
  `test_a_write_after_the_loss_keeps_what_the_record_held`;
- (the C2 re-check's M1, cases A and B) a check that takes a cache holding anything for a checked
  one, after a rebuild cut between its two writes or a write in flight across a flush:
  `test_a_rebuild_interrupted_between_its_two_writes_is_finished_by_the_next_check` and
  `test_a_write_in_flight_across_a_flush_leaves_the_rest_to_the_next_check`;
- (the re-check's M2 and, round 2, S8) a second Conduit's remove or clear, made while the first
  rebuilds, brought back by the first's late write, through the wiring's own store (red with the
  wiring's token dropped), with the plant beside it:
  `test_a_change_made_while_another_conduit_rebuilds_stands`;
- (round 2's M3) two checks after a loss taking the case from each other in turn, one serving an
  empty set, with the plant (the overwriting take) beside it:
  `test_two_conduits_checking_one_case_at_once_both_answer_in_full`; and a check that cannot finish
  answering from the unrebuilt cache instead of refusing:
  `test_a_check_that_cannot_finish_raises_and_never_serves_the_unrebuilt_cache`;
- (S3) a remove that lands while the start-up migration copies the cache into the record brought
  back by it: `test_a_remove_during_the_migration_stays_removed`;
- (S4) a link whose ends are two units' restricted items read back by any one unit, or not counted:
  `test_a_link_across_two_units_restricted_items_is_counted_and_not_read`;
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
  `test_the_migration_fills_the_record_from_the_cache_and_is_idempotent`;
- (C-1010) a restricted item of a unit the deployment holds left out of the rebuilt cache, or one of
  a unit it does not hold read back:
  `test_each_units_restricted_items_are_rebuilt_and_an_outside_units_are_not`;
- a unit's read asking for more than the ids still unread, or the units asked after none are left,
  red with the plant beside it: `test_each_unit_is_asked_only_for_the_ids_still_unread`;
- a case with no restricted item asking any unit at all:
  `test_a_case_with_no_restricted_item_asks_no_unit`;
- a restricted reader shown more, or less, after a per-unit rebuild than before:
  `test_a_restricted_readers_projection_after_a_per_unit_rebuild_equals_before`.
"""

from __future__ import annotations

import asyncio
import json
import random
import re
import uuid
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
from services.api.working_set.store import CheckSuperseded
from services.api.working_set.wiring import recorded_working_store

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


def _restricted(node_id: str, unit: str = "unit-1") -> Node:
    held = node(node_id)
    return held.model_copy(
        update={
            "handling": held.handling.model_copy(
                update={"handling_code": "R", "owning_unit": unit, "originator": unit}
            )
        }
    )


NODES = [node("n-open"), node("n-near"), node("n-secret", "SECRET"), _restricted("n-restricted")]
EDGES = [edge("e-near", "n-open", "n-near"), edge("e-secret", "n-open", "n-secret", "SECRET")]


def _graph() -> FakeGraphPort:
    return FakeGraphPort(Subgraph(nodes=NODES, edges=EDGES), graph_nodes=NODES, graph_edges=EDGES)


class _World:
    """The cache (the fake Valkey store), the record, the graph and the audit, behind the store the
    service is given."""

    def __init__(
        self,
        record: InMemoryWorkingSetRecord | None = None,
        *,
        units: tuple[str, ...] = (),
        graph: FakeGraphPort | None = None,
    ) -> None:
        self.cache = FakeWorkingSetStore()
        self.record = record or InMemoryWorkingSetRecord()
        self.graph = graph or _graph()
        self.audit = _Audit()
        # Its own book: the Conduit's `REBUILDS` is the System screen's, never a test's.
        self.book = RebuildBook()

        async def rebuild(case_id: str, token: str) -> None:
            await rebuild_case(
                case_id,
                record=self.record,
                cache=self.cache,
                graph=self.graph,
                scheme=SCHEME,
                units=units,
                audit=self.audit,
                book=self.book,
                token=token,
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


async def _written_and_read(w: _World) -> None:
    await w.store.add_nodes(CASE, NODES)
    await w.store.add_edges(CASE, EDGES)
    await w.store.set_threshold(CASE, 0.9)
    assert await w.store.node_ids(CASE) == {"n-open", "n-near", "n-secret", "n-restricted"}


async def test_a_cache_lost_while_the_conduit_runs_is_rebuilt_on_the_next_read() -> None:
    # One store, as one running Conduit holds it: written, read, then Valkey loses every key.
    w = _World(units=("unit-1",))
    await _written_and_read(w)
    w.cache.lose_everything()
    assert await w.store.node_ids(CASE) == {"n-open", "n-near", "n-secret", "n-restricted"}
    assert await w.store.edge_ids(CASE) == {"e-near", "e-secret"}
    assert await w.store.get_threshold(CASE) == 0.9
    # Rebuilt once for the loss: the reads after it ask the graph nothing more.
    asked = len(w.graph.get_nodes_requests)
    await w.store.node_ids(CASE)
    assert len(w.graph.get_nodes_requests) == asked
    assert [r["action"] for r in w.audit.records] == ["working_set_rebuilt"]


async def test_a_write_after_the_loss_keeps_what_the_record_held() -> None:
    w = _World(units=("unit-1",))
    await _written_and_read(w)
    w.cache.lose_everything()
    # The first thing after the loss is a write, not a read: the old ids come back beside the new.
    added = node("n-after")
    await w.store.add_nodes(CASE, [added])
    held = {"n-open", "n-near", "n-secret", "n-restricted", "n-after"}
    assert await w.cache.node_ids(CASE) == held
    assert (await w.record.ids(CASE))[0] == held
    # And a later Conduit on the same cache and record reads them all.
    later = _World(w.record, units=("unit-1",))
    later.cache = w.cache
    later.store = RecordedWorkingSetStore(w.cache, w.record, later.store._rebuild)
    assert await later.store.node_ids(CASE) == held


async def test_a_cache_restored_from_an_older_snapshot_is_checked_and_comes_back_as_recorded() -> None:
    """The owner's R161: a Valkey started from an older dump (an unclean stop, an operator's restore, a failover to a lagging
    replica) holds the case's ready mark from then, beside what the case held then. The mark is of another server run, so it
    is not trusted: the case is checked, what the record lacks taken out of the cache, what it holds put back, and the
    threshold made the record's. Red before: the old mark was trusted and the removed items served."""
    w = _World(units=("unit-1",))
    await _written_and_read(w)
    dump = w.cache.snapshot()
    await w.store.remove_edges(CASE, ["e-near"])
    await w.store.remove_nodes(CASE, ["n-near"])
    await w.store.set_threshold(CASE, 0.5)
    w.cache.restart_from(dump)
    assert await w.store.node_ids(CASE) == {"n-open", "n-secret", "n-restricted"}
    assert await w.store.edge_ids(CASE) == {"e-secret"}
    assert await w.store.get_threshold(CASE) == 0.5
    assert (await w.cache.node_ids(CASE), await w.cache.edge_ids(CASE)) == await w.record.ids(CASE)


async def test_a_server_that_gives_no_run_never_has_its_mark_trusted() -> None:
    """R161: a server whose `INFO server` gives no run id (a managed service that hides it) has no mark trusted: each call
    checks the case against the record (its cost), and each is answered as the record holds it."""
    w = _World(units=("unit-1",))
    w.cache.run_id = ""
    await _written_and_read(w)
    assert await w.cache.is_ready(CASE) is False
    await w.record.remove(CASE, "node", ["n-near"])  # as a dump's leftover would be
    assert await w.store.node_ids(CASE) == {"n-open", "n-secret", "n-restricted"}


async def test_a_rebuild_interrupted_between_its_two_writes_is_finished_by_the_next_check() -> None:
    """The C2 re-check's M1, case A: a rebuild that wrote the items and failed before the links
    (a Conduit stopped mid-rebuild, a Valkey error on the second write) leaves a cache that holds
    something; the next check rebuilds what the record holds and the cache lacks."""
    w = _World(units=("unit-1",))
    await _written_and_read(w)
    w.cache.lose_everything()
    real = w.cache.add_edges
    failed: list[str] = []

    async def fails_once(investigation_id: str, edges: Any, **more: Any) -> None:
        if not failed:
            failed.append(investigation_id)
            raise ConnectionError("Valkey went away between the rebuild's two writes")
        await real(investigation_id, edges, **more)

    w.cache.add_edges = fails_once  # type: ignore[method-assign]
    with pytest.raises(ConnectionError):
        await w.store.node_ids(CASE)
    assert await w.cache.node_ids(CASE) and not await w.cache.edge_ids(CASE)  # half rebuilt
    assert await w.store.edge_ids(CASE) == {"e-near", "e-secret"}
    assert await w.store.node_ids(CASE) == {"n-open", "n-near", "n-secret", "n-restricted"}


class _FlushedInFlight(InMemoryWorkingSetRecord):
    """A FLUSH that lands after a write passed the ready mark and wrote the record, before its
    write reaches the cache."""

    def __init__(self) -> None:
        super().__init__()
        self.flush: Any = None

    async def add(self, case_id: str, kind: Any, ids: Any) -> None:
        await super().add(case_id, kind, ids)
        if self.flush is not None:
            flush, self.flush = self.flush, None
            flush()


async def test_a_write_in_flight_across_a_flush_leaves_the_rest_to_the_next_check() -> None:
    """The C2 re-check's M1, case B: the cache then holds only the write in flight; the next check
    rebuilds what the record holds beside it."""
    record = _FlushedInFlight()
    w = _World(record, units=("unit-1",))
    await _written_and_read(w)
    record.flush = w.cache.lose_everything
    await w.store.add_nodes(CASE, [node("n-after")])
    assert await w.cache.node_ids(CASE) == {"n-after"}  # only the write in flight landed
    held = {"n-open", "n-near", "n-secret", "n-restricted", "n-after"}
    assert await w.store.node_ids(CASE) == held
    assert await w.store.edge_ids(CASE) == {"e-near", "e-secret"}


class _SlowGraph(FakeGraphPort):
    """The graph a Conduit's rebuild reads, each read taking `delay` seconds (plus up to `jitter`), the first of them held until
    released when `hold` is set: a check caught mid-rebuild. `during` runs once, at the first held read."""

    def __init__(self, delay: float = 0.0, jitter: float = 0.0) -> None:
        super().__init__(Subgraph(nodes=NODES, edges=EDGES), graph_nodes=NODES, graph_edges=EDGES)
        self.delay, self.jitter = delay, jitter
        self.hold: asyncio.Event | None = None
        self.reached = asyncio.Event()
        self.rng = random.Random(7)

    async def get_nodes(self, node_ids: Any, principal: Principal) -> list[Node]:
        if principal.id == REBUILD_PRINCIPAL_ID:
            if self.hold is not None:
                hold, self.hold = self.hold, None
                self.reached.set()
                await hold.wait()
            await asyncio.sleep(self.delay + self.rng.random() * self.jitter)
        return await super().get_nodes(node_ids, principal)


async def _no_units() -> list[str]:
    return ["unit-1"]


def _two_conduits(graph: _SlowGraph) -> tuple[Any, Any, FakeWorkingSetStore, InMemoryWorkingSetRecord]:
    """Two Conduits (the cluster profile's two replicas, or a script beside the Conduit), each its own store as production
    builds it (`recorded_working_store`, the wiring's own closure and token), on one cache and one record."""
    cache, record = FakeWorkingSetStore(), InMemoryWorkingSetRecord()

    def built() -> Any:
        return recorded_working_store(cache, record, graph=graph, scheme=SCHEME, units=_no_units, audit=_Audit())

    return built(), built(), cache, record


FULL = {"n-open", "n-near", "n-secret", "n-restricted"}


async def _race(delay: float, jitter: float, offset: float) -> list[Any]:
    """After a loss, both Conduits read the case at once (the second `offset` seconds later); each answer, or the error raised."""
    one, two, cache, _ = _two_conduits(_SlowGraph(delay, jitter))
    await one.add_nodes(CASE, NODES)
    await one.add_edges(CASE, EDGES)
    cache.lose_everything()

    async def later() -> set[str]:
        await asyncio.sleep(offset)
        return set(await two.node_ids(CASE))

    return list(await asyncio.gather(one.node_ids(CASE), later(), return_exceptions=True))


async def test_two_conduits_checking_one_case_at_once_both_answer_in_full(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    """The C2 re-check's M3 (round 2; rule 2): two checks of one case after a loss, with equal read times and with jitter, never
    take the case from each other in turn; the second waits for the first's mark, and both readers are answered in full, with
    nothing logged. Red before: one gave up after three rounds and served an empty set ([[], [full]])."""
    for delay, jitter, offset in [(0.05, 0.0, 0.0), (0.05, 0.0, 0.01), (0.05, 0.0, 0.02)] + [(0.02, 0.012, 0.005 * n) for n in range(8)]:
        assert await _race(delay, jitter, offset) == [FULL, FULL], (delay, jitter, offset)
    assert not [r for r in caplog.records if r.levelname == "WARNING"]
    # The plant (rule 15): the check as it was at 8a6f15971, taking the pending mark whether or not another holds it and, when
    # overtaken, beginning again at once, three times, then reading the cache as it is.

    async def overwrites(self: FakeWorkingSetStore, investigation_id: str, *_: Any) -> str:
        token = uuid.uuid4().hex
        self._ready_pending[investigation_id] = token
        return token

    async def as_it_was(self: Any, investigation_id: str) -> None:
        for _ in range(3):
            if await self._cache.is_ready(investigation_id):
                return
            token = await self._cache.begin_ready(investigation_id)
            try:
                await self._check(investigation_id, token)
            except CheckSuperseded:
                continue
            if await self._cache.finish_ready(investigation_id, token):
                return

    monkeypatch.setattr(FakeWorkingSetStore, "begin_ready", overwrites)
    monkeypatch.setattr(RecordedWorkingSetStore, "_ready", as_it_was)
    assert await _race(0.05, 0.0, 0.0) != [FULL, FULL]


class _LosesEveryCheck(_SlowGraph):
    """Valkey loses the case during every check: each rebuild's read empties the cache."""

    def __init__(self) -> None:
        super().__init__()
        self.cache: FakeWorkingSetStore | None = None

    async def get_nodes(self, node_ids: Any, principal: Principal) -> list[Node]:
        if principal.id == REBUILD_PRINCIPAL_ID and self.cache is not None:
            self.cache.lose_everything()
        return await super().get_nodes(node_ids, principal)


async def test_a_check_that_cannot_finish_raises_and_never_serves_the_unrebuilt_cache() -> None:
    """The C2 re-check's M3, its second half (rule 2): when a case cannot be checked (its keys lost during every check), the call
    is refused with a typed, retryable error, never answered from a cache that was not rebuilt. Red before: an empty answer, and
    a warning in the log."""
    graph = _LosesEveryCheck()
    one, _, cache, _ = _two_conduits(graph)
    await one.add_nodes(CASE, NODES)
    graph.cache = cache
    cache.lose_everything()
    with pytest.raises(Exception) as refused:
        await one.node_ids(CASE)
    assert type(refused.value).__name__ == "WorkingSetNotReady"


async def _during_a_rebuild(change: Any, *, lost: bool) -> tuple[FakeWorkingSetStore, InMemoryWorkingSetRecord]:
    """The first Conduit is held inside its rebuild's read after a loss; meanwhile (after a second loss, when `lost`) the second
    changes the case; then the first is let go."""
    graph = _SlowGraph()
    one, two, cache, record = _two_conduits(graph)
    await one.add_nodes(CASE, NODES)
    await one.add_edges(CASE, EDGES)
    await one.node_ids(CASE)
    cache.lose_everything()
    release = asyncio.Event()
    graph.hold, graph.reached = release, asyncio.Event()
    reached = graph.reached
    first = asyncio.create_task(one.node_ids(CASE))
    await reached.wait()
    if lost:
        cache.lose_everything()
    second = asyncio.create_task(change(two))
    await asyncio.sleep(0.05)
    release.set()
    await asyncio.gather(first, second)
    return cache, record


async def _remove_near(store: Any) -> None:
    await store.remove_edges(CASE, ["e-near"])
    await store.remove_nodes(CASE, ["n-near"])


async def _clear(store: Any) -> None:
    await store.clear(CASE)


async def test_a_change_made_while_another_conduit_rebuilds_stands(monkeypatch: pytest.MonkeyPatch) -> None:
    """The C2 re-check's M2 and S8 (round 2), through the wiring's own store: a remove or a clear made by a second Conduit while
    the first rebuilds stands, the cache holding nothing the record does not. With no second loss the second waits for the
    first's check; after one, the second's check takes the case and the first's late write of what it read before is refused
    (its token, which `recorded_working_store` passes, no longer the mark's). Red with `token=token` dropped from the wiring."""
    kept = {"n-open", "n-secret", "n-restricted"}
    for lost in (False, True):
        cache, record = await _during_a_rebuild(_remove_near, lost=lost)
        assert await record.ids(CASE) == (kept, {"e-secret"}), lost
        assert (await cache.node_ids(CASE), await cache.edge_ids(CASE)) == (kept, {"e-secret"}), lost
        cache, record = await _during_a_rebuild(_clear, lost=lost)
        assert await record.ids(CASE) == (set(), set()), lost
        assert await cache.node_ids(CASE) == set(), lost
    # The plant (rule 15): the rebuild's write made whatever the mark says, as before the M2 fix.
    monkeypatch.setattr(FakeWorkingSetStore, "_still_checking", lambda self, case, token: True)
    cache, record = await _during_a_rebuild(_remove_near, lost=True)
    assert "n-near" in await cache.node_ids(CASE)
    assert "n-near" not in (await record.ids(CASE))[0]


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


class _RemovesDuringItsRead(FakeWorkingSetStore):
    """An older Conduit's cache whose ids, once the migration has read them, lose one to a remove
    a request makes through the running Conduit's store, before the migration writes the record."""

    def __init__(self) -> None:
        super().__init__()
        self.during: Any = None

    async def node_ids(self, investigation_id: str) -> set[str]:
        held = await super().node_ids(investigation_id)
        during, self.during = self.during, None
        if during is not None:
            await during()
        return held


async def test_a_remove_during_the_migration_stays_removed() -> None:
    cache = _RemovesDuringItsRead()
    await cache.add_nodes(CASE, NODES[:2])
    await cache.add_edges(CASE, EDGES[:1])
    record = InMemoryWorkingSetRecord()

    async def rebuild(case_id: str, token: str) -> None:
        await rebuild_case(
            case_id, record=record, cache=cache, graph=_graph(), scheme=SCHEME, units=(), audit=None,
            token=token,
        )  # fmt: skip

    store = RecordedWorkingSetStore(cache, record, rebuild)

    async def remove() -> None:
        await store.remove_nodes(CASE, ["n-near"])
        await store.remove_edges(CASE, ["e-near"])

    cache.during = remove
    await migrate_from_cache(cache, record)
    assert await record.ids(CASE) == ({"n-open"}, set())
    # A later cold rebuild from that record brings nothing removed back.
    cold = _World(record)
    assert await cold.store.node_ids(CASE) == {"n-open"}


async def test_the_rebuilds_book_says_its_counts_to_administrators_alone() -> None:
    book = RebuildBook()
    assert book.health() == (True, None)
    w = await _recorded_world()
    await rebuild_case(
        CASE,
        record=w.record,
        cache=w.cache,
        graph=w.graph,
        scheme=SCHEME,
        units=(),
        audit=None,
        book=book,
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


# --- C-1010: the per-unit rebuild ---------------------------------------------------------------
# A restricted item is readable only by a principal holding its code and of its owning unit or its
# originator (`principal_may_view`). The record holds ids alone, so the rebuild cannot learn an
# unread item's unit from the item: it tries each unit the deployment declares
# (`OrgUnitStore.names()`), as `system:working-set-rebuild` of that unit holding the scheme's
# restricted codes, over only the ids
# still unread, and stops when none are left.

UNITS = ("unit-1", "unit-2", "unit-4")
WIDE_NODES = [
    node("n-open"),
    _restricted("n-r1", "unit-1"),
    _restricted("n-r2", "unit-2"),
    _restricted("n-r3", "unit-3"),  # a unit the deployment does not hold: an outside originator
]
# An open link whose far end is unit-2's restricted node: readable only once both ends are.
WIDE_EDGES = [edge("e-to-r2", "n-open", "n-r2")]


def _wide_graph() -> FakeGraphPort:
    return FakeGraphPort(
        Subgraph(nodes=WIDE_NODES, edges=WIDE_EDGES), graph_nodes=WIDE_NODES, graph_edges=WIDE_EDGES
    )


async def _wide_recorded(units: tuple[str, ...] = UNITS) -> _World:
    before = _World(graph=_wide_graph())
    await before.store.add_nodes(CASE, WIDE_NODES)
    await before.store.add_edges(CASE, WIDE_EDGES)
    return _World(before.record, units=units, graph=_wide_graph())


async def test_each_units_restricted_items_are_rebuilt_and_an_outside_units_are_not() -> None:
    w = await _wide_recorded()
    assert await w.store.node_ids(CASE) == {"n-open", "n-r1", "n-r2"}
    assert await w.cache.edge_ids(CASE) == {"e-to-r2"}
    # unit-3's stays in the record, unread, counted and never named.
    assert "n-r3" in (await w.record.ids(CASE))[0]
    (done,) = [r for r in w.audit.records if r["action"] == "working_set_rebuilt"]
    assert done["result_cardinality"] == 4
    assert done["resolved_query"] == {"not_read": 1}
    assert done["principal"].id == REBUILD_PRINCIPAL_ID
    assert w.book.not_read == 1
    # Every read was the rebuild's own identity; a unit's read held the scheme's restricted codes.
    asked = [*w.graph.get_nodes_requests, *w.graph.get_edges_requests]
    assert {p.id for _, p in asked} == {REBUILD_PRINCIPAL_ID}
    restricted = sorted(
        c for c, d in SCHEME.handling_codes.items() if d.dissemination == "restricted"
    )
    for _, p in asked:
        if p.org_unit != REBUILD_PRINCIPAL_ID:
            assert p.org_unit in UNITS and sorted(p.receivable_handling_codes) == restricted


async def test_a_link_across_two_units_restricted_items_is_counted_and_not_read(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # unit-1's restricted node and unit-2's, linked: no one unit's identity reads both ends.
    nodes = [_restricted("n-r1", "unit-1"), _restricted("n-r2", "unit-2")]
    edges = [edge("e-across", "n-r1", "n-r2")]

    def graph() -> FakeGraphPort:
        return FakeGraphPort(Subgraph(nodes=nodes, edges=edges), graph_nodes=nodes, graph_edges=edges)

    async def rebuilt(g: FakeGraphPort) -> _World:
        before = _World(graph=graph())
        await before.store.add_nodes(CASE, nodes)
        await before.store.add_edges(CASE, edges)
        w = _World(before.record, units=UNITS, graph=g)
        await w.store.node_ids(CASE)
        return w

    w = await rebuilt(graph())
    assert await w.cache.node_ids(CASE) == {"n-r1", "n-r2"}
    assert await w.cache.edge_ids(CASE) == set()
    assert "e-across" in (await w.record.ids(CASE))[1]
    (done,) = [r for r in w.audit.records if r["action"] == "working_set_rebuilt"]
    assert done["resolved_query"] == {"not_read": 1}
    assert "e-across" not in json.dumps(done["resolved_query"])
    # The plant (rule 15): a read by id that checks one end alone hands the link to unit-1's read.
    planted = graph()
    real_readable = planted._node_readable

    def far_end_waved_through(principal: Principal, end: Node) -> bool:
        return end.id == "n-r2" or real_readable(principal, end)

    monkeypatch.setattr(planted, "_node_readable", far_end_waved_through)
    leaked = await rebuilt(planted)
    assert await leaked.cache.edge_ids(CASE) != set()


def _unit_reads(graph: FakeGraphPort) -> list[tuple[str, str, list[str]]]:
    """Each read after the first, unit-less one: (kind, unit, ids asked)."""
    return [
        (kind, p.org_unit, sorted(ids))
        for kind, requests in (
            ("nodes", graph.get_nodes_requests),
            ("edges", graph.get_edges_requests),
        )
        for ids, p in requests
        if p.org_unit != REBUILD_PRINCIPAL_ID
    ]


async def test_each_unit_is_asked_only_for_the_ids_still_unread(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    w = await _wide_recorded()
    await w.store.node_ids(CASE)
    # unit-1 is asked for the three unread nodes and the unread link; it reads n-r1. unit-2 is asked
    # for what is left and reads n-r2 and the link; unit-4 is asked for n-r3 alone, reading nothing.
    assert _unit_reads(w.graph) == [
        ("nodes", "unit-1", ["n-r1", "n-r2", "n-r3"]),
        ("nodes", "unit-2", ["n-r2", "n-r3"]),
        ("nodes", "unit-4", ["n-r3"]),
        ("edges", "unit-1", ["e-to-r2"]),
        ("edges", "unit-2", ["e-to-r2"]),
    ]
    # Once nothing is left unread, no further unit is asked: without unit-3's item, unit-4 never is.
    before = _World(graph=_wide_graph())
    await before.store.add_nodes(CASE, WIDE_NODES[:3])
    await before.store.add_edges(CASE, WIDE_EDGES)
    done_early = _World(before.record, units=UNITS, graph=_wide_graph())
    await done_early.store.node_ids(CASE)
    assert {unit for _, unit, _ in _unit_reads(done_early.graph)} == {"unit-1", "unit-2"}
    # The plant (rule 15): a rebuild asking every unit for every recorded id, not the unread ones.
    widened = await _wide_recorded()
    real = rebuild_module._read_bodies

    async def every_id(graph: Any, node_ids: Any, edge_ids: Any, principal: Principal) -> Any:
        recorded = await widened.record.ids(CASE)
        return await real(graph, recorded[0], recorded[1], principal)

    monkeypatch.setattr(rebuild_module, "_read_bodies", every_id)
    await widened.store.node_ids(CASE)
    assert _unit_reads(widened.graph) != _unit_reads(w.graph)


async def test_a_case_with_no_restricted_item_asks_no_unit() -> None:
    before = _World()
    await before.store.add_nodes(CASE, NODES[:2])
    await before.store.add_edges(CASE, EDGES[:1])
    w = _World(before.record, units=UNITS)
    assert await w.store.node_ids(CASE) == {"n-open", "n-near"}
    assert _unit_reads(w.graph) == []


async def test_a_restricted_readers_projection_after_a_per_unit_rebuild_equals_before() -> None:
    readers = [
        OFFICIAL_READER,
        Principal(
            id="r-1", clearance="OFFICIAL", org_unit="unit-1", receivable_handling_codes=["R"]
        ),
        Principal(
            id="r-2", clearance="OFFICIAL", org_unit="unit-2", receivable_handling_codes=["R"]
        ),
    ]
    before = _World(graph=_wide_graph())
    await before.store.add_nodes(CASE, WIDE_NODES[:3])
    await before.store.add_edges(CASE, WIDE_EDGES)
    seen = {r.id: await before.service.visible_membership(CASE, r) for r in readers}
    after = _World(before.record, units=UNITS, graph=_wide_graph())

    def bodies(xs: Any) -> list[str]:
        return sorted(x.model_dump_json() for x in xs)

    for r in readers:
        nodes, edges = await after.service.visible_membership(CASE, r)
        assert bodies(nodes) == bodies(seen[r.id][0]), r.id
        assert bodies(edges) == bodies(seen[r.id][1]), r.id
    # Each restricted reader sees their own unit's item and not the other's.
    assert "n-r2" not in [n.id for n in seen["r-1"][0]]
    assert "n-r1" in [n.id for n in seen["r-1"][0]]
