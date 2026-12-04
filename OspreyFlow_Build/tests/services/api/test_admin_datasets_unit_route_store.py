"""`GET /v1/admin/datasets` is cut to the administrator's own unit, at the route on the real
Postgres dataset store (security batch S8, AD3h; batch 5's ready report, "For the security
batch" 2; rules 3 and 4; ruling R16).

Every route on one dataset (its egress, its policy, its cases) already answers another unit's
dataset as no dataset at all (SE4c, `_admin_dataset_of_own_unit`); the list did not, and gave every
holder of Administer system every unit's datasets: names, units, egress and policy. Each invariant
and the case that fails without it:
- another unit's dataset is not listed, and the answer is byte for byte the answer for a
  deployment that never held it, the unit asked in the store's own `WHERE`
  (`test_another_units_dataset_is_left_out_byte_for_byte`);
- an administrator with no unit is listed nothing, as SE4c reads them
  (`test_an_administrator_with_no_unit_is_listed_nothing`);
- the list stays behind Administer system (`test_the_list_needs_administer_system`).

Run where a Postgres is given: the Conduit's store-backed job, once `ci.yml` lists it (the security
batch's diff for the owner).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from datetime import UTC, datetime
from types import SimpleNamespace

import asyncpg
import httpx
import pytest
from services.api.app import app, get_datasets, get_principal
from services.api.config import PostgresConfig
from services.api.datasets import Dataset, PostgresDatasetStore

from conduit_common.identity import new_id
from schemas.domain import Principal

pytestmark = pytest.mark.store

ADMIN = Principal(id="admin-1", clearance="SECRET", org_unit="unit-1", roles=["osprey-admin"])
NO_UNIT = ADMIN.model_copy(update={"id": "admin-0", "org_unit": None})
ANALYST = Principal(id="analyst-1", clearance="SECRET", org_unit="unit-1", roles=["analyst"])
WHEN = datetime(2026, 11, 1, tzinfo=UTC)


def _dataset(dataset_id: str, name: str, unit: str) -> Dataset:
    return Dataset(id=dataset_id, name=name, owning_unit=unit, created_at=WHEN, created_by="seed")


@pytest.fixture
async def world() -> AsyncIterator[SimpleNamespace]:
    base = PostgresConfig.from_env().dsn
    admin = await asyncpg.connect(base)
    schemas: list[str] = []
    stores: list[PostgresDatasetStore] = []

    async def fresh(*, theirs: bool) -> PostgresDatasetStore:
        schema = f"admin_datasets_{new_id().lower()}"
        schemas.append(schema)
        await admin.execute(f'CREATE SCHEMA "{schema}"')
        store = await PostgresDatasetStore.connect(
            f"{base}{'&' if '?' in base else '?'}search_path={schema}"
        )
        stores.append(store)
        await store.register(_dataset("ds-harbour", "Harbour calls", "unit-1"))
        if theirs:
            await store.register(_dataset("ds-airport", "Airport movements", "unit-2"))
        await store.register(_dataset("ds-quay", "Quay logs", "unit-1"))
        return store

    yield SimpleNamespace(fresh=fresh)
    for store in stores:
        await store.close()
    for schema in schemas:
        await admin.execute(f'DROP SCHEMA "{schema}" CASCADE')
    await admin.close()


async def ask(store: PostgresDatasetStore, principal: Principal = ADMIN) -> httpx.Response:
    app.dependency_overrides[get_principal] = lambda: principal
    app.dependency_overrides[get_datasets] = lambda: store
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://t"
        ) as client:
            return await client.get("/v1/admin/datasets")
    finally:
        app.dependency_overrides.clear()


async def test_another_units_dataset_is_left_out_byte_for_byte(world: SimpleNamespace) -> None:
    never = await ask(await world.fresh(theirs=False))
    held = await ask(await world.fresh(theirs=True))
    assert held.status_code == 200, held.text
    assert [d["id"] for d in held.json()] == ["ds-harbour", "ds-quay"]
    assert (held.status_code, held.content) == (never.status_code, never.content)
    assert "unit-2" not in held.text and "Airport" not in held.text


async def test_an_administrator_with_no_unit_is_listed_nothing(world: SimpleNamespace) -> None:
    got = await ask(await world.fresh(theirs=True), NO_UNIT)
    assert (got.status_code, got.json()) == (200, [])


async def test_the_list_needs_administer_system(world: SimpleNamespace) -> None:
    got = await ask(await world.fresh(theirs=True), ANALYST)
    assert got.status_code == 403
    assert got.json()["detail"] == {"error": "right_required", "right": "administer_system"}
