"""`GET` and `PUT /v1/admin/places-shown` at the route, on the real Postgres store (security batch
S4; REQ-075, ruling R27 of 3 December 2026; the shape batch 5 proposed, its ready report of 2
December 23:00, item 6; rules 4 and 12; ruling R16): which places and views a deployment shows,
for Admin › Places and views (batch 5's `apps/pages/server/admin/places.ts`).

Each invariant and the case that fails without it:
- both routes are behind Administer system: a person without it is refused 403 `right_required`
  on each, and a refused `PUT` changes nothing and writes no audit row
  (`test_without_administer_system_both_routes_are_refused_and_nothing_changes`);
- Admin is never hideable: `admin` in `hidden` is refused in words, with nothing changed
  (`test_admin_cannot_be_hidden`);
- `PUT` takes exactly `{"hidden": [ids]}`, each id one the deployment names
  (`test_a_put_naming_anything_else_is_refused`);
- each change is audited, in the change's own transaction, with what was hidden before and after
  (`test_each_change_is_audited_with_before_and_after`);
- the choice is the store's, read back by a new store and a new request
  (`test_the_choice_is_held_by_the_store`).

The audit is the real Postgres `AuditWriter` in the same schema, so "audited" is read from its
table, not from a fake.

Run where a Postgres is given: the Conduit's store-backed job, once `ci.yml` lists it (the security
batch's diff for the owner).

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
from services.api.places_shown import PlacesShownStore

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
ROUTE = "/v1/admin/places-shown"
ALL_SHOWN = {
    "places": [
        {"id": "glass", "shown": True},
        {"id": "ingest", "shown": True},
        {"id": "rules", "shown": True},
        {"id": "reports", "shown": True},
    ],
    "views": [
        {"id": "map", "shown": True},
        {"id": "timeline", "shown": True},
        {"id": "matrix", "shown": True},
        {"id": "documents", "shown": True},
    ],
}


def shown_except(*hidden: str) -> dict[str, Any]:
    return {
        part: [{"id": e["id"], "shown": e["id"] not in hidden} for e in entries]
        for part, entries in ALL_SHOWN.items()
    }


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


async def call(
    w: SimpleNamespace,
    principal: Principal,
    method: str = "GET",
    body: Any = None,
    store: PlacesShownStore | None = None,
) -> httpx.Response:
    app.dependency_overrides[get_principal] = lambda: principal
    app.dependency_overrides[get_audit] = lambda: w.audit
    app.dependency_overrides[get_places_shown] = lambda: store or w.store
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://t"
        ) as client:
            return await client.request(method, ROUTE, json=body)
    finally:
        app.dependency_overrides.clear()


async def audited(w: SimpleNamespace) -> list[asyncpg.Record]:
    return await w.admin.fetch(
        f'SELECT action, principal_id, resolved_query FROM "{w.schema}".audit_log '
        "WHERE action = 'places_shown_change' ORDER BY id"
    )


async def test_an_administrator_reads_every_place_and_view_shown_at_first(
    world: SimpleNamespace,
) -> None:
    got = await call(world, ADMIN)
    assert (got.status_code, got.json()) == (200, ALL_SHOWN)
    assert "admin" not in got.text


async def test_without_administer_system_both_routes_are_refused_and_nothing_changes(
    world: SimpleNamespace,
) -> None:
    for method, body in (("GET", None), ("PUT", {"hidden": ["map"]})):
        got = await call(world, OTHERS, method, body)
        assert got.status_code == 403, (method, got.text)
        assert got.json()["detail"] == {"error": "right_required", "right": "administer_system"}
    assert (await call(world, ADMIN)).json() == ALL_SHOWN
    assert await audited(world) == []


async def test_admin_cannot_be_hidden(world: SimpleNamespace) -> None:
    for hidden in (["admin"], ["map", "admin"]):
        got = await call(world, ADMIN, "PUT", {"hidden": hidden})
        assert got.status_code == 422, got.text
        assert got.json()["detail"]["error"] == "admin_always_shown"
    assert (await call(world, ADMIN)).json() == ALL_SHOWN
    assert await audited(world) == []


@pytest.mark.parametrize(
    "body",
    [
        {"hidden": ["no-such-place"]},
        {"hidden": ["map"], "shown": ["glass"]},
        {"hidden": "map"},
        {},
        ["map"],
    ],
    ids=["an-unknown-id", "another-field", "not-a-list", "no-hidden", "a-bare-list"],
)
async def test_a_put_naming_anything_else_is_refused(world: SimpleNamespace, body: Any) -> None:
    got = await call(world, ADMIN, "PUT", body)
    assert got.status_code == 422, got.text
    assert (await call(world, ADMIN)).json() == ALL_SHOWN
    assert await audited(world) == []


async def test_each_change_is_audited_with_before_and_after(world: SimpleNamespace) -> None:
    first = await call(world, ADMIN, "PUT", {"hidden": ["map", "ingest", "map"]})
    assert (first.status_code, first.json()) == (200, shown_except("map", "ingest"))
    second = await call(world, ADMIN, "PUT", {"hidden": ["timeline"]})
    assert (second.status_code, second.json()) == (200, shown_except("timeline"))
    rows = await audited(world)
    assert [(r["action"], r["principal_id"]) for r in rows] == [
        ("places_shown_change", "admin-1"),
        ("places_shown_change", "admin-1"),
    ]
    import json

    queries = [json.loads(r["resolved_query"]) for r in rows]
    assert queries == [
        {"hidden_before": [], "hidden": ["ingest", "map"]},
        {"hidden_before": ["ingest", "map"], "hidden": ["timeline"]},
    ]


async def test_the_choice_is_held_by_the_store(world: SimpleNamespace) -> None:
    await call(world, ADMIN, "PUT", {"hidden": ["reports", "documents"]})
    again = await PlacesShownStore.connect(world.dsn)
    try:
        got = await call(world, ADMIN, store=again)
    finally:
        await again.close()
    assert got.json() == shown_except("reports", "documents")
    cleared = await call(world, ADMIN, "PUT", {"hidden": []})
    assert cleared.json() == ALL_SHOWN


class _AuditThatFailsAfterWriting:
    """Writes the real audit row through the connection it is given (as `AuditWriter` does), then
    fails: the change's own transaction must take both back."""

    def __init__(self, real: AuditWriter) -> None:
        self.real = real

    async def record(self, **kwargs: Any) -> None:
        await self.real.record(**kwargs)
        raise RuntimeError("the audit failed after its row was written")


async def test_a_change_whose_audit_fails_is_not_kept_and_leaves_no_row(
    world: SimpleNamespace,
) -> None:
    """The security batch's review, item 2 (spec 03; `places_shown.py`): the audit is written in
    the change's own transaction. A failed audit leaves the hidden set as it was and no audit row
    for a change that did not happen. The plant: the audit given no connection (`conn=None`), its
    row committed on its own, and a row is left behind."""
    failing = _AuditThatFailsAfterWriting(world.audit)
    app.dependency_overrides[get_principal] = lambda: ADMIN
    app.dependency_overrides[get_audit] = lambda: failing
    app.dependency_overrides[get_places_shown] = lambda: world.store
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://t"
        ) as client:
            with pytest.raises(RuntimeError, match="the audit failed"):
                await client.put(ROUTE, json={"hidden": ["map"]})
    finally:
        app.dependency_overrides.clear()
    assert await world.store.hidden() == []
    assert await audited(world) == []


# --- Admin › Menu's order (0.7.5 lane B2, FC13; R101), kept beside the hidden set -------------------------------------


async def test_the_menus_order_is_kept_and_audited_in_one_transaction_and_a_wrong_order_writes_nothing(
    world: SimpleNamespace,
) -> None:
    """The real table: none kept is the default (None), a permutation of the four places is kept with its audit row, and an order
    that is not one is refused before anything is written."""
    from services.api.places_shown import UnknownOrderError

    assert await world.store.order() is None
    kept = await world.store.set_order(["rules", "glass", "ingest", "admin"], ADMIN, world.audit)
    assert kept == ["rules", "glass", "ingest", "admin"]
    assert await world.store.order() == ["rules", "glass", "ingest", "admin"]
    rows = await world.admin.fetch(
        f'SELECT resolved_query FROM "{world.schema}".audit_log WHERE action = \'menu_order_change\' ORDER BY id'
    )
    assert len(rows) == 1
    for wrong in (["glass", "ingest", "rules"], ["glass", "ingest", "rules", "admin", "help"], ["glass", "glass", "rules", "admin"]):
        with pytest.raises(UnknownOrderError):
            await world.store.set_order(wrong, ADMIN, world.audit)
    assert await world.store.order() == ["rules", "glass", "ingest", "admin"]
    rows = await world.admin.fetch(
        f'SELECT 1 FROM "{world.schema}".audit_log WHERE action = \'menu_order_change\''
    )
    assert len(rows) == 1
