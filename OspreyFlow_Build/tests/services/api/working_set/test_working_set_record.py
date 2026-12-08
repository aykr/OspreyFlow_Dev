"""The working set's durable record (Q4; the owner's word of 7 December 2026, 05:45; spec 03 §4: a
case's items stay until removed, Postgres the record and Valkey their cache). Rule 1: this suite is
written before either record, and both run it: the in-memory one the service tests use, and the
Postgres one.

The record holds ids alone (rule 3): which nodes and links a case holds, and its match threshold. No
body, no handling and no name. Reads stay on the cache, filtered by each reader's projection as
today.

What a mistake here would do, and the case that catches it (rule 12):

- an id written and not read back, or read back under the other kind:
  `test_ids_come_back_as_written_by_kind`;
- a write repeated counted twice, or refused: `test_writing_the_same_ids_again_changes_nothing`;
- a removal taking more than it names, or failing on an id not held:
  `test_removing_takes_only_the_ids_named`;
- one case's ids read under another's: `test_one_cases_ids_are_never_another_cases`;
- a clear leaving ids or the threshold behind, or reaching another case:
  `test_clear_takes_the_case_whole_and_no_other`;
- the threshold not kept, or not replaced: `test_the_threshold_is_kept_and_replaced`;
- a case holding only a threshold, or only links, not listed:
  `test_every_case_holding_anything_is_listed`;
- a kind that is neither a node nor a link written: `test_a_kind_that_is_neither_is_refused`;
- (the C2 clearing review's S3) a cache's ids adopted twice, so a remove made after the first
  adoption is undone by a second, or a threshold the record holds overwritten by the cache's:
  `test_a_case_is_adopted_once_and_a_later_remove_stays`;
- (Postgres) the record lost when its store is opened again, as after a restart:
  `test_the_record_outlives_its_connection`.
"""

from __future__ import annotations

import contextlib
from collections.abc import AsyncIterator

import asyncpg
import pytest
from services.api.config import PostgresConfig
from services.api.working_set.record import (
    InMemoryWorkingSetRecord,
    PostgresWorkingSetRecord,
    WorkingSetRecord,
)

from conduit_common.identity import new_id

CASE, OTHER = "c-wharf", "c-ferry"


@contextlib.asynccontextmanager
async def _schema() -> AsyncIterator[str]:
    """A Postgres schema of its own, dropped after."""
    base = PostgresConfig.from_env().dsn
    schema = f"wsrecord_{new_id().lower()}"
    admin = await asyncpg.connect(base)
    await admin.execute(f'CREATE SCHEMA "{schema}"')
    try:
        yield f"{base}{'&' if '?' in base else '?'}search_path={schema}"
    finally:
        await admin.execute(f'DROP SCHEMA "{schema}" CASCADE')
        await admin.close()


@pytest.fixture(params=["memory", pytest.param("postgres", marks=pytest.mark.store)])
async def record(request: pytest.FixtureRequest) -> AsyncIterator[WorkingSetRecord]:
    if request.param == "memory":
        yield InMemoryWorkingSetRecord()
        return
    async with _schema() as url:
        held = await PostgresWorkingSetRecord.connect(url)
        try:
            yield held
        finally:
            await held.close()


async def test_ids_come_back_as_written_by_kind(record: WorkingSetRecord) -> None:
    await record.add(CASE, "node", ["n-1", "n-2"])
    await record.add(CASE, "edge", ["e-1"])
    assert await record.ids(CASE) == ({"n-1", "n-2"}, {"e-1"})
    # An id may be both a node's and a link's: each kind keeps its own.
    await record.add(CASE, "edge", ["n-1"])
    assert await record.ids(CASE) == ({"n-1", "n-2"}, {"e-1", "n-1"})


async def test_writing_the_same_ids_again_changes_nothing(record: WorkingSetRecord) -> None:
    await record.add(CASE, "node", ["n-1"])
    await record.add(CASE, "node", ["n-1", "n-1"])
    await record.add(CASE, "node", [])
    assert await record.ids(CASE) == ({"n-1"}, set())


async def test_removing_takes_only_the_ids_named(record: WorkingSetRecord) -> None:
    await record.add(CASE, "node", ["n-1", "n-2", "n-3"])
    await record.add(CASE, "edge", ["n-2"])
    await record.remove(CASE, "node", ["n-2", "n-not-held"])
    await record.remove(CASE, "edge", [])
    assert await record.ids(CASE) == ({"n-1", "n-3"}, {"n-2"})


async def test_one_cases_ids_are_never_another_cases(record: WorkingSetRecord) -> None:
    await record.add(CASE, "node", ["n-1"])
    await record.add(OTHER, "node", ["n-9"])
    await record.remove(OTHER, "node", ["n-1"])
    assert await record.ids(CASE) == ({"n-1"}, set())
    assert await record.ids(OTHER) == ({"n-9"}, set())
    assert await record.ids("c-none") == (set(), set())


async def test_clear_takes_the_case_whole_and_no_other(record: WorkingSetRecord) -> None:
    for case in (CASE, OTHER):
        await record.add(case, "node", ["n-1"])
        await record.add(case, "edge", ["e-1"])
        await record.set_threshold(case, 0.8)
    await record.clear(CASE)
    assert await record.ids(CASE) == (set(), set())
    assert await record.threshold(CASE) is None
    assert await record.ids(OTHER) == ({"n-1"}, {"e-1"})
    assert await record.threshold(OTHER) == 0.8


async def test_the_threshold_is_kept_and_replaced(record: WorkingSetRecord) -> None:
    assert await record.threshold(CASE) is None
    await record.set_threshold(CASE, 0.95)
    assert await record.threshold(CASE) == 0.95
    await record.set_threshold(CASE, 0.7)
    assert await record.threshold(CASE) == 0.7
    assert await record.threshold(OTHER) is None


async def test_every_case_holding_anything_is_listed(record: WorkingSetRecord) -> None:
    await record.add("c-nodes", "node", ["n-1"])
    await record.add("c-links", "edge", ["e-1"])
    await record.set_threshold("c-tau", 0.9)
    await record.add("c-gone", "node", ["n-1"])
    await record.remove("c-gone", "node", ["n-1"])
    assert sorted(await record.case_ids()) == ["c-links", "c-nodes", "c-tau"]


async def test_a_kind_that_is_neither_is_refused(record: WorkingSetRecord) -> None:
    with pytest.raises(ValueError, match="node or edge"):
        await record.add(CASE, "cluster", ["x"])  # type: ignore[arg-type]
    with pytest.raises(ValueError, match="node or edge"):
        await record.remove(CASE, "Node", ["x"])  # type: ignore[arg-type]
    assert await record.ids(CASE) == (set(), set())


async def test_a_case_is_adopted_once_and_a_later_remove_stays(record: WorkingSetRecord) -> None:
    assert await record.adopt(CASE, ["n-1", "n-2"], ["e-1"], 0.8) is True
    assert await record.ids(CASE) == ({"n-1", "n-2"}, {"e-1"})
    assert await record.threshold(CASE) == 0.8
    await record.remove(CASE, "node", ["n-2"])
    # The same cache read again (the start's migration, after a write's check adopted the case).
    assert await record.adopt(CASE, ["n-1", "n-2"], ["e-1"], 0.5) is False
    assert await record.ids(CASE) == ({"n-1"}, {"e-1"})
    assert await record.threshold(CASE) == 0.8
    # A case the record holds a threshold for keeps it when it is adopted.
    await record.set_threshold("c-held", 0.7)
    assert await record.adopt("c-held", [], [], 0.2) is True
    assert await record.threshold("c-held") == 0.7
    # Another case is its own.
    assert await record.adopt("c-other", ["n-2"], [], None) is True
    assert await record.ids("c-other") == ({"n-2"}, set())


@pytest.mark.store
async def test_the_record_outlives_its_connection() -> None:
    async with _schema() as url:
        first = await PostgresWorkingSetRecord.connect(url)
        try:
            await first.add(CASE, "node", ["n-1"])
            await first.add(CASE, "edge", ["e-1"])
            await first.set_threshold(CASE, 0.85)
        finally:
            await first.close()
        again = await PostgresWorkingSetRecord.connect(url)
        try:
            assert await again.ids(CASE) == ({"n-1"}, {"e-1"})
            assert await again.threshold(CASE) == 0.85
        finally:
            await again.close()
