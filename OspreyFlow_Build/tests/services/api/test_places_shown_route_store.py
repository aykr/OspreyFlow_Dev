"""The menu's order on the real Postgres store, at the route and in the store (0.7.5 lane B2, FC13; the owner's ruling R101:
"Admin sets the order of the menu, never the names"; rules 4 and 12). R101 also retired Admin › Places and views (R27, the
security batch's S4): its routes `GET` and `PUT /v1/admin/places-shown` are gone.

Each invariant and the case that fails without it:
- the order route is behind Administer system: a person without it is refused 403 `right_required`, and nothing changes and no
  audit row is written (`test_the_order_route_is_behind_administer_system_and_kept_with_its_audit`);
- a kept order is the store's, read back by a new store, and audited in the change's own transaction; an order that is not the four
  places once each writes nothing (`test_the_menus_order_is_kept_and_audited_in_one_transaction_and_a_wrong_order_writes_nothing`);
- the retired routes answer as nothing does (`test_the_retired_places_shown_routes_are_gone`).

The audit is the real Postgres `AuditWriter` in the same schema, so "audited" is read from its table, not from a fake.

Run where a Postgres is given: the Conduit's store-backed job (`ci.yml` lists this file already).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from types import SimpleNamespace
from typing import Any

import asyncpg
import httpx
import pytest
from services.api.app import app, get_audit, get_places_shown, get_principal
from services.api.audit import AuditWriter
from services.api.config import PostgresConfig
from services.api.places_shown import PlacesShownStore, UnknownOrderError

from conduit_common.identity import new_id
from schemas.domain import Principal

pytestmark = pytest.mark.store

ADMIN = Principal(id="admin-1", clearance="SECRET", org_unit="unit-1", roles=["osprey-admin"])
#: Every other built-in role together: none holds Administer system.
OTHERS = Principal(
    id="analyst-1",
    clearance="SECRET",
    org_unit="unit-1",
    roles=["analyst", "data_engineer", "reports_viewer", "rule_author"],
)
ORDER_ROUTE = "/v1/admin/menu/order"


@pytest.fixture
async def world() -> AsyncIterator[SimpleNamespace]:
    """A schema of its own, holding the places store and the audit table."""
    base = PostgresConfig.from_env().dsn
    schema = f"places_shown_{new_id().lower()}"
    admin = await asyncpg.connect(base)
    await admin.execute(f'CREATE SCHEMA "{schema}"')
    dsn = f"{base}{'&' if '?' in base else '?'}search_path={schema}"
    store = await PlacesShownStore.connect(dsn)
    audit = await AuditWriter.connect(dsn)
    try:
        yield SimpleNamespace(dsn=dsn, store=store, audit=audit, admin=admin, schema=schema)
    finally:
        await store.close()
        await audit.close()
        await admin.execute(f'DROP SCHEMA "{schema}" CASCADE')
        await admin.close()


async def call(w: SimpleNamespace, principal: Principal, method: str, path: str, body: Any = None) -> httpx.Response:
    app.dependency_overrides[get_principal] = lambda: principal
    app.dependency_overrides[get_audit] = lambda: w.audit
    app.dependency_overrides[get_places_shown] = lambda: w.store
    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as client:
            return await client.request(method, path, json=body)
    finally:
        app.dependency_overrides.clear()


async def order_rows(w: SimpleNamespace) -> list[asyncpg.Record]:
    return await w.admin.fetch(
        f'SELECT resolved_query FROM "{w.schema}".audit_log WHERE action = \'menu_order_change\' ORDER BY id'
    )


async def test_the_order_route_is_behind_administer_system_and_kept_with_its_audit(world: SimpleNamespace) -> None:
    refused = await call(world, OTHERS, "PUT", ORDER_ROUTE, {"order": ["rules", "glass", "ingest", "admin"]})
    assert refused.status_code == 403, refused.text
    assert refused.json()["detail"] == {"error": "right_required", "right": "administer_system"}
    assert await world.store.order() is None
    assert await order_rows(world) == []
    kept = await call(world, ADMIN, "PUT", ORDER_ROUTE, {"order": ["rules", "glass", "ingest", "admin"]})
    assert (kept.status_code, kept.json()) == (200, {"order": ["rules", "glass", "ingest", "admin"]})
    again = await PlacesShownStore.connect(world.dsn)
    try:
        assert await again.order() == ["rules", "glass", "ingest", "admin"]
    finally:
        await again.close()
    assert len(await order_rows(world)) == 1


async def test_the_menus_order_is_kept_and_audited_in_one_transaction_and_a_wrong_order_writes_nothing(
    world: SimpleNamespace,
) -> None:
    """The real table: none kept is the default (None), a permutation of the four places is kept with its audit row, and an order
    that is not one is refused before anything is written."""
    assert await world.store.order() is None
    kept = await world.store.set_order(["rules", "glass", "ingest", "admin"], ADMIN, world.audit)
    assert kept == ["rules", "glass", "ingest", "admin"]
    assert await world.store.order() == ["rules", "glass", "ingest", "admin"]
    assert len(await order_rows(world)) == 1
    for wrong in (["glass", "ingest", "rules"], ["glass", "ingest", "rules", "admin", "help"], ["glass", "glass", "rules", "admin"]):
        with pytest.raises(UnknownOrderError):
            await world.store.set_order(wrong, ADMIN, world.audit)
    assert await world.store.order() == ["rules", "glass", "ingest", "admin"]
    assert len(await order_rows(world)) == 1


async def test_the_retired_places_shown_routes_are_gone(world: SimpleNamespace) -> None:
    """R101 retired Admin › Places and views: neither of its routes answers, for an administrator either."""
    for method, body in (("GET", None), ("PUT", {"hidden": ["map"]})):
        got = await call(world, ADMIN, method, "/v1/admin/places-shown", body)
        assert got.status_code in (404, 405), (method, got.status_code)
