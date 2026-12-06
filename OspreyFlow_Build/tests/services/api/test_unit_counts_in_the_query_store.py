"""Admin › Organisation and units' counts, and a dashboard's cases, are filtered in the store's own
query by the reader (rule 3: "injected into the traversal or the `WHERE` clause — never applied in
the Conduit after retrieval"; the C3 review's M1, 6 December 2026), on the real Postgres store.

Each invariant and the case that fails without it (rule 12):
- a reader without Manage the organisation is counted their own units' live cases, and the query
  returns no other unit's row at all (`test_a_non_holders_case_counts_come_back_filtered`);
- the same for datasets (`test_a_non_holders_dataset_counts_come_back_filtered`);
- a holder of Manage the organisation is counted every unit (`test_a_holder_is_counted_every_unit`);
- the SQL each sends carries the reader's units as an argument, not a filter applied to its rows
  afterwards (`test_the_sql_carries_the_readers_units`);
- a dashboard's cases are named for the reader's units in the query: a case of another unit chosen
  for it before (a row left from an earlier choice) is not named
  (`test_a_dashboards_cases_are_read_for_the_readers_units`).

What the store holds and what it does not: cases and datasets carry a unit, not a classification or
handling codes (those are the graph elements'), so the unit is the whole of the store-side filter.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any

import asyncpg
import pytest
from services.api.config import PostgresConfig
from services.api.datasets import PostgresDatasetStore
from services.api.investigations import InvestigationStore

from conduit_common.identity import new_id
from schemas.domain import Principal

pytestmark = pytest.mark.store

NORTH, SOUTH = "Intelligence unit, North", "Intelligence unit, South"
ANALYST = Principal(id="priya", clearance="OFFICIAL", org_unit=NORTH, roles=["analyst"])
FAR = Principal(id="fay", clearance="OFFICIAL", org_unit=SOUTH, roles=["analyst"])
ENGINEER = Principal(id="dee", clearance="OFFICIAL", org_unit=NORTH, roles=["data_engineer"])
FAR_ENGINEER = Principal(id="sam", clearance="OFFICIAL", org_unit=SOUTH, roles=["data_engineer"])
ADMIN = Principal(id="root", clearance="SECRET", org_unit=NORTH, roles=["osprey-admin"])
HOLDER = Principal(id="org", clearance="SECRET", org_unit=NORTH,
                   roles=["osprey-admin", "right:manage_organisation"])  # fmt: skip


class _Recording:
    """The store's pool, recording each query and its arguments as sent."""

    def __init__(self, pool: Any) -> None:
        self.pool = pool
        self.sent: list[tuple[str, tuple[Any, ...]]] = []

    def acquire(self) -> _Acquired:
        return _Acquired(self)


class _Acquired:
    def __init__(self, recording: _Recording) -> None:
        self.recording = recording

    async def __aenter__(self) -> _Conn:
        self.conn = await self.recording.pool.acquire()
        return _Conn(self.conn, self.recording)

    async def __aexit__(self, *_: object) -> None:
        await self.recording.pool.release(self.conn)


class _Conn:
    def __init__(self, conn: Any, recording: _Recording) -> None:
        self._conn = conn
        self._recording = recording

    async def fetch(self, sql: str, *args: Any) -> Any:
        self._recording.sent.append((sql, args))
        return await self._conn.fetch(sql, *args)

    def __getattr__(self, name: str) -> Any:
        return getattr(self._conn, name)


@pytest.fixture
async def world() -> AsyncIterator[SimpleNamespace]:
    base = PostgresConfig.from_env().dsn
    schema = f"unit_counts_{new_id().lower()}"
    admin = await asyncpg.connect(base)
    await admin.execute(f'CREATE SCHEMA "{schema}"')
    dsn = f"{base}{'&' if '?' in base else '?'}search_path={schema}"
    cases = await InvestigationStore.connect(dsn)
    datasets = await PostgresDatasetStore.connect(dsn)
    north = await cases.create(ANALYST, name="North's case")
    south = await cases.create(FAR, name="South's case")
    await datasets.create(ENGINEER, "North's dataset")
    await datasets.create(FAR_ENGINEER, "South's dataset")
    w = SimpleNamespace(cases=cases, datasets=datasets, admin=admin, schema=schema,
                        north=north.id, south=south.id)  # fmt: skip
    try:
        yield w
    finally:
        await cases.close()
        await datasets.close()
        await admin.execute(f'DROP SCHEMA "{schema}" CASCADE')
        await admin.close()


async def test_a_non_holders_case_counts_come_back_filtered(world: SimpleNamespace) -> None:
    assert await world.cases.live_cases_by_unit(ADMIN, every_unit=False) == {NORTH: 1}


async def test_a_non_holders_dataset_counts_come_back_filtered(world: SimpleNamespace) -> None:
    assert await world.datasets.datasets_by_unit(ADMIN, every_unit=False) == {NORTH: 1}


async def test_a_holder_is_counted_every_unit(world: SimpleNamespace) -> None:
    assert await world.cases.live_cases_by_unit(HOLDER, every_unit=True) == {NORTH: 1, SOUTH: 1}
    assert await world.datasets.datasets_by_unit(HOLDER, every_unit=True) == {NORTH: 1, SOUTH: 1}


async def test_the_sql_carries_the_readers_units(world: SimpleNamespace) -> None:
    for store, read in (
        (world.cases, lambda: world.cases.live_cases_by_unit(ADMIN, every_unit=False)),
        (world.datasets, lambda: world.datasets.datasets_by_unit(ADMIN, every_unit=False)),
        (world.cases, lambda: world.cases.dashboard_cases_read("dash-north", ADMIN)),
    ):
        recording = _Recording(store._pool)
        store._pool = recording
        try:
            await read()
        finally:
            store._pool = recording.pool
        assert recording.sent, "the read sent no query"
        assert any("owning_unit = ANY" in sql and [NORTH] in [list(a) for a in args
                   if isinstance(a, list)] for sql, args in recording.sent), recording.sent  # fmt: skip


async def test_a_dashboards_cases_are_read_for_the_readers_units(world: SimpleNamespace) -> None:
    now = datetime.now(UTC)
    for case in (world.north, world.south):
        await world.admin.execute(
            f'INSERT INTO "{world.schema}".dashboard_cases VALUES ($1, $2, $3, $4)',
            "dash-north", case, "root", now,
        )  # fmt: skip
    assert await world.cases.dashboard_cases_read("dash-north", ADMIN) == ["North's case"]
