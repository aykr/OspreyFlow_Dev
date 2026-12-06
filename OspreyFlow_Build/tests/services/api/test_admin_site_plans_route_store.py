"""Admin › Maps' site plans, the routes (the 6 December prototype; WP part A, M2): `GET /v1/admin/maps/site-plans` lists every plan of the
reader's units at their clearance, and `DELETE /v1/admin/maps/site-plans/{site_id}` removes one, on the real Postgres sites store, a
schema of its own each. Who added a plan is said by name, never an id (rule 7, ADR-106); its case by name only where the reader's own
case list holds it.

Each invariant and the case that fails without it (rules 3, 4 and 12):
- the list holds the reader's units' plans at their clearance alone, each its unit, who added it and when, whether it is pinned, and
  its case where the reader may see it: `test_the_list_is_the_readers_units_plans_at_their_clearance`;
- an account the directory cannot name is said as no one, never its id: `test_an_unnamed_maker_is_not_shown_by_id`;
- without the right to manage maps, the list and a removal are refused naming the right, and nothing is asked of the store:
  `test_without_the_right_nothing_is_read_or_removed`;
- a removal takes the plan out of the list and is audited; another unit's plan, one marked above the reader and one that does not
  exist are one 404, the same body: `test_a_removal_and_what_is_not_removed`.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from collections.abc import AsyncIterator, Iterable
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any

import asyncpg
import httpx
import pytest
from services.api.app import app, get_audit, get_investigations, get_principal, get_principal_names, get_sites
from services.api.config import PostgresConfig
from services.api.investigations import AccessLevel, Investigation
from services.api.sites import ControlPointRecord, SiteStore

from conduit_common.identity import new_id
from ontology.handling import load_uk_le_scheme
from schemas.domain import Principal

pytestmark = pytest.mark.store

ADMIN = Principal(id="admin-1", clearance="OFFICIAL-SENSITIVE", org_unit="unit-1", roles=["osprey-admin"])
MAKER = Principal(id="analyst-1", clearance="SECRET", org_unit="unit-1", roles=["analyst"])
OTHER = Principal(id="analyst-5", clearance="SECRET", org_unit="unit-2", roles=["analyst"])
NO_RIGHT = ADMIN.model_copy(update={"id": "analyst-2", "roles": ["analyst"]})
CORNERS = (
    ControlPointRecord(px=0, py=0, lon=-0.1, lat=51.6),
    ControlPointRecord(px=800, py=0, lon=-0.08, lat=51.6),
    ControlPointRecord(px=800, py=600, lon=-0.08, lat=51.58),
    ControlPointRecord(px=0, py=600, lon=-0.1, lat=51.58),
)


class Names:
    """ADR-106's directory: a name for the ids it knows, none for any other."""

    async def display_names(self, ids: Iterable[str]) -> dict[str, str]:
        known = {"analyst-1": "Priya Shah"}
        return {i: known[i] for i in ids if i in known}


class Cases:
    """The reader's own case list: `c-fenwick` alone (`c-quiet` is of their unit, but not in their list)."""

    async def list_for(self, principal: Principal) -> list[tuple[Investigation, AccessLevel]]:
        case = Investigation(id="c-fenwick", name="Fenwick Moor throw-overs", created_at=datetime(2026, 1, 1, tzinfo=UTC), created_by="alice", owning_unit="unit-1")
        return [(case, AccessLevel.VIEWER)]


class Audit:
    def __init__(self) -> None:
        self.entries: list[dict[str, Any]] = []

    async def record(self, **kw: Any) -> None:
        self.entries.append(kw)


@pytest.fixture
async def world() -> AsyncIterator[SimpleNamespace]:
    base = PostgresConfig.from_env().dsn
    schema = f"admin_plans_{new_id().lower()}"
    admin = await asyncpg.connect(base)
    await admin.execute(f'CREATE SCHEMA "{schema}"')
    store = await SiteStore.connect(f"{base}{'&' if '?' in base else '?'}search_path={schema}", load_uk_le_scheme())
    for key, (case, maker, label, marking) in {
        "fenwick": ("c-fenwick", MAKER, "Fenwick Moor: the site plan", "OFFICIAL"),
        "quiet": ("c-quiet", MAKER, "Quiet case's yard", "OFFICIAL-SENSITIVE"),
        "wing": ("c-fenwick", MAKER, "Fenwick Moor: the wing plan", "SECRET"),
        "theirs": ("c-harwood", OTHER, "Harwood Grange: the site plan", "OFFICIAL"),
        "unnamed": ("c-fenwick", ADMIN, "A plan by an account with no name", "OFFICIAL"),
    }.items():
        await store.create(
            investigation_id=case, principal=maker, label=label, image_object_key=f"sites/site-{key}/image",
            image_width_px=800, image_height_px=600, marking=marking, site_id=f"site-{key}",
        )  # fmt: skip
    await store.set_control_points("site-fenwick", MAKER, CORNERS)
    audit = Audit()
    yield SimpleNamespace(store=store, audit=audit)
    await store.close()
    await admin.execute(f'DROP SCHEMA "{schema}" CASCADE')
    await admin.close()


async def call(world: SimpleNamespace, method: str, path: str, principal: Principal = ADMIN) -> httpx.Response:
    app.dependency_overrides[get_principal] = lambda: principal
    app.dependency_overrides[get_investigations] = Cases
    app.dependency_overrides[get_principal_names] = Names
    app.dependency_overrides[get_audit] = lambda: world.audit
    app.dependency_overrides[get_sites] = lambda: world.store
    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as client:
            return await client.request(method, path)
    finally:
        app.dependency_overrides.clear()


LIST = "/v1/admin/maps/site-plans"


async def test_the_list_is_the_readers_units_plans_at_their_clearance(world: SimpleNamespace) -> None:
    answer = await call(world, "GET", LIST)
    assert answer.status_code == 200, answer.text
    plans = {p["id"]: p for p in answer.json()["plans"]}
    assert set(plans) == {"site-fenwick", "site-quiet", "site-unnamed"}
    fenwick = plans["site-fenwick"]
    assert (fenwick["label"], fenwick["unit"], fenwick["added_by"], fenwick["pinned"], fenwick["case"]) == (
        "Fenwick Moor: the site plan", "unit-1", "Priya Shah", True, "Fenwick Moor throw-overs",
    )  # fmt: skip
    assert fenwick["added_at"].startswith("20")
    # A case of the reader's unit not in their own case list is not named.
    assert (plans["site-quiet"]["pinned"], plans["site-quiet"]["case"]) == (False, None)
    for hidden in ("site-wing", "site-theirs", "Harwood", "wing plan"):
        assert hidden not in answer.text


async def test_an_unnamed_maker_is_not_shown_by_id(world: SimpleNamespace) -> None:
    plans = {p["id"]: p for p in (await call(world, "GET", LIST)).json()["plans"]}
    assert plans["site-unnamed"]["added_by"] is None
    assert "admin-1" not in (await call(world, "GET", LIST)).text


async def test_without_the_right_nothing_is_read_or_removed(world: SimpleNamespace) -> None:
    for method, path in (("GET", LIST), ("DELETE", f"{LIST}/site-fenwick")):
        refused = await call(world, method, path, NO_RIGHT)
        assert refused.status_code == 403, (method, refused.text)
        assert refused.json()["detail"] == {"error": "right_required", "right": "manage_geospatial"}
    assert [p["id"] for p in (await call(world, "GET", LIST)).json()["plans"]].count("site-fenwick") == 1


async def test_a_removal_and_what_is_not_removed(world: SimpleNamespace) -> None:
    removed = await call(world, "DELETE", f"{LIST}/site-fenwick")
    assert removed.status_code == 200, removed.text
    assert "site-fenwick" not in [p["id"] for p in (await call(world, "GET", LIST)).json()["plans"]]
    entry = next(e for e in world.audit.entries if e.get("action") == "site_plan_removed")
    assert entry["resolved_query"] == {"site_id": "site-fenwick"}
    bodies = []
    for site in ("site-theirs", "site-wing", "site-nothing", "site-fenwick"):
        answer = await call(world, "DELETE", f"{LIST}/{site}")
        assert answer.status_code == 404, (site, answer.text)
        bodies.append(answer.content)
    assert len(set(bodies)) == 1
