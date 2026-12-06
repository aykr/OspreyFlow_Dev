"""Admin › Dashboards chooses the cases each dashboard pulls, at the route on the real Postgres store
(the owner's answer to the access lane's Q2, 5 December 2026: "(c) is in 0.7.5"; ADR-052 Amendment
14; rules 3, 4 and 12; ruling R16). The Author's Viewer grant to a dashboard, (b), goes with it.

Each invariant and the case that fails without it:
- an administrator of the dashboard's unit chooses its cases, the set whole; the dashboard then
  lists and opens exactly those, at Viewer, and no other case of the unit
  (`test_a_dashboard_pulls_exactly_the_cases_chosen_for_it`);
- only a live case of the dashboard's own unit is chosen: another unit's, a removed one and one that
  does not exist are refused alike, with nothing changed (`test_only_a_live_case_of_its_unit`);
- another unit's dashboard, and one that does not exist, are the same 404, and the right is
  `manage_dashboards` (`test_another_units_dashboard_is_not_found`);
- a case removed after it was chosen is no longer read (`test_a_removed_case_is_not_pulled`);
- the Author's grant is gone: its route is refused and a grant row left from before opens nothing
  (`test_the_authors_grant_is_gone`);
- a dashboard removed from Admin › Dashboards keeps no choice (`test_a_removed_dashboard_keeps_none`);
- a dashboard is registered only for one of the administrator's own units, refused before the
  identity provider is asked (rule 3; the conductor, 6 December 2026:
  `test_a_dashboard_is_registered_only_for_your_own_unit`);
- another unit's dashboard is not removed, nor its cases revoked: the same 404 (rule 3:
  `test_another_units_dashboard_is_not_removed`);
- the list names the live cases each dashboard of the reader's unit reads, by name only, and says
  nothing of another unit's dashboard's cases, neither names nor a count (FE10; rules 3, 4 and 7:
  `test_the_list_names_the_cases_only_for_your_units_dashboards`);
- one dashboard, its unit and clearance, is read through the same unit gate as its cases: another
  unit's and one that does not exist are the same 404, and the right is `manage_dashboards`
  (FE10: `test_one_dashboard_is_read_through_its_unit`).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from types import SimpleNamespace
from typing import Any

import asyncpg
import httpx
import pytest
from services.api.app import (
    app,
    get_audit,
    get_identity_admin,
    get_investigations,
    get_handling_scheme,
    get_principal,
    get_report_freshness,
)
from services.api.config import PostgresConfig
from services.api.investigations import (
    AccessLevel,
    InvestigationNotFoundError,
    InvestigationStore,
)

from conduit_common.identity import new_id
from schemas.admin import DashboardIdentity, RegisteredDashboard
from schemas.domain import Principal

pytestmark = pytest.mark.store

NORTH, SOUTH = "Intelligence unit, North", "Intelligence unit, South"
ADMIN = Principal(id="root", clearance="SECRET", org_unit=NORTH, roles=["osprey-admin"])
FAR_ADMIN = Principal(id="root-s", clearance="SECRET", org_unit=SOUTH, roles=["osprey-admin"])
ANALYST = Principal(id="priya", clearance="OFFICIAL", org_unit=NORTH, roles=["analyst"])
FAR = Principal(id="fay", clearance="OFFICIAL", org_unit=SOUTH, roles=["analyst"])
DASH = Principal(id="dash-north", clearance="OFFICIAL", org_unit=NORTH, roles=["reports_viewer"],
                 routes=["GET /v1/investigations"])  # fmt: skip


class _Directory:
    def __init__(self) -> None:
        self.dashboards = [
            DashboardIdentity(client_id="osprey-dashboard-north", account_id="dash-north",
                              org_unit=NORTH, clearance="OFFICIAL"),
            DashboardIdentity(client_id="osprey-dashboard-south", account_id="dash-south",
                              org_unit=SOUTH, clearance="OFFICIAL"),
        ]  # fmt: skip

    async def list_dashboards(self) -> list[DashboardIdentity]:
        return list(self.dashboards)

    async def create_dashboard(self, name: str, *, clearance: str, org_unit: str,
                               application_id: str | None = None) -> RegisteredDashboard:
        made = DashboardIdentity(client_id=f"osprey-dashboard-{name}", account_id=f"dash-{name}",
                                 org_unit=org_unit, clearance=clearance)  # fmt: skip
        self.dashboards.append(made)
        return RegisteredDashboard(dashboard=made, secret="fake-secret-not-real")


class _NoFeed:
    """Reporting is off: no dashboard has figures pulled."""

    async def by_dashboard(self) -> dict[str, Any]:
        return {}

    async def reopen(self, client_id: str) -> int:
        return 0

    async def holds_rows(self, client_id: str) -> bool:
        raise AssertionError(f"the removal went past the unit gate to the mart for {client_id}")

    async def stamp(self, client_id: str) -> bool:
        raise AssertionError(f"the removal stamped {client_id} past the unit gate")


class _Audit:
    def __init__(self) -> None:
        self.rows: list[dict[str, Any]] = []

    async def record(self, **kwargs: Any) -> None:
        self.rows.append(kwargs)


@pytest.fixture
async def world() -> AsyncIterator[SimpleNamespace]:
    base = PostgresConfig.from_env().dsn
    schema = f"dash_cases_{new_id().lower()}"
    admin = await asyncpg.connect(base)
    await admin.execute(f'CREATE SCHEMA "{schema}"')
    dsn = f"{base}{'&' if '?' in base else '?'}search_path={schema}"
    cases = await InvestigationStore.connect(dsn)
    a = await cases.create(ANALYST, name="Fenwick Moor throw-overs")
    b = await cases.create(ANALYST, name="Wing F phones")
    theirs = await cases.create(FAR, name="South's case")
    gone = await cases.create(ANALYST, name="Removed")
    await cases.remove(gone.id, by=ANALYST)
    directory = _Directory()
    saved = getattr(app.state, "identity_admin", None)
    app.state.identity_admin = directory
    w = SimpleNamespace(cases=cases, admin=admin, schema=schema, a=a.id, b=b.id,
                        theirs=theirs.id, gone=gone.id, audit=_Audit(), directory=directory)  # fmt: skip
    try:
        yield w
    finally:
        app.state.identity_admin = saved
        await cases.close()
        await admin.execute(f'DROP SCHEMA "{schema}" CASCADE')
        await admin.close()


async def call(
    w: SimpleNamespace, who: Principal, method: str, path: str, body: Any = None
) -> httpx.Response:
    app.dependency_overrides[get_principal] = lambda: who
    app.dependency_overrides[get_audit] = lambda: w.audit
    app.dependency_overrides[get_investigations] = lambda: w.cases
    app.dependency_overrides[get_identity_admin] = lambda: w.directory
    app.dependency_overrides[get_report_freshness] = _NoFeed
    app.dependency_overrides[get_handling_scheme] = lambda: SimpleNamespace(
        classification=["OFFICIAL", "SECRET"], handling_codes=[]
    )
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://t"
        ) as client:
            return await client.request(method, path, json=body)
    finally:
        app.dependency_overrides.clear()


CASES = "/v1/admin/dashboards/osprey-dashboard-north/cases"


async def test_a_dashboard_pulls_exactly_the_cases_chosen_for_it(world: SimpleNamespace) -> None:
    assert await world.cases.list_for(DASH) == []
    chosen = await call(world, ADMIN, "PUT", CASES, {"case_ids": [world.a]})
    assert chosen.status_code == 200, chosen.text
    listed = await call(world, ADMIN, "GET", CASES)
    assert listed.status_code == 200
    assert {(c["name"], c["chosen"]) for c in listed.json()} == {
        ("Fenwick Moor throw-overs", True), ("Wing F phones", False),
    }  # fmt: skip
    assert [c.id for c, _ in await world.cases.list_for(DASH)] == [world.a]
    assert await world.cases.effective_level(world.a, DASH) is AccessLevel.VIEWER
    with pytest.raises(InvestigationNotFoundError):
        await world.cases.get_authorized(world.b, DASH, need=AccessLevel.VIEWER)
    # The set whole: choosing again replaces it.
    assert (await call(world, ADMIN, "PUT", CASES, {"case_ids": [world.b]})).status_code == 200
    assert [c.id for c, _ in await world.cases.list_for(DASH)] == [world.b]
    assert [r["action"] for r in world.audit.rows].count("choose_dashboard_cases") == 2


async def test_only_a_live_case_of_its_unit(world: SimpleNamespace) -> None:
    await call(world, ADMIN, "PUT", CASES, {"case_ids": [world.a]})
    answers = []
    for wrong in (world.theirs, world.gone, "no-such-case"):
        answer = await call(world, ADMIN, "PUT", CASES, {"case_ids": [world.b, wrong]})
        answers.append((answer.status_code, answer.content))
    assert len(set(answers)) == 1, answers
    assert answers[0][0] == 422
    assert [c.id for c, _ in await world.cases.list_for(DASH)] == [world.a]


async def test_another_units_dashboard_is_not_found(world: SimpleNamespace) -> None:
    south = await call(world, ADMIN, "PUT", "/v1/admin/dashboards/osprey-dashboard-south/cases",
                       {"case_ids": []})  # fmt: skip
    nobody = await call(world, ADMIN, "PUT", "/v1/admin/dashboards/osprey-dashboard-x/cases",
                        {"case_ids": []})  # fmt: skip
    assert (south.status_code, south.content) == (nobody.status_code, nobody.content)
    assert south.status_code == 404
    far = await call(world, FAR_ADMIN, "GET", CASES)
    assert far.status_code == 404
    refused = await call(world, ANALYST, "GET", CASES)
    assert refused.status_code == 403
    assert refused.json()["detail"] == {"error": "right_required", "right": "manage_dashboards"}


async def test_a_removed_case_is_not_pulled(world: SimpleNamespace) -> None:
    await call(world, ADMIN, "PUT", CASES, {"case_ids": [world.a, world.b]})
    await world.cases.remove(world.a, by=ANALYST)
    assert [c.id for c, _ in await world.cases.list_for(DASH)] == [world.b]


async def test_the_authors_grant_is_gone(world: SimpleNamespace) -> None:
    answer = await call(world, ANALYST, "PUT",
                        f"/v1/investigations/{world.a}/access/grants/dash-north",
                        {"level": "viewer"})  # fmt: skip
    assert answer.status_code == 404  # no such route any more
    from fastapi.routing import APIRoute

    paths = {r.path for r in app.routes if isinstance(r, APIRoute)}
    assert "/v1/investigations/{investigation_id}/access/grants/{account_id}" not in paths
    await world.admin.execute(
        f'INSERT INTO "{world.schema}".investigation_grants VALUES ($1, $2, \'viewer\')',
        world.a, DASH.id,
    )  # fmt: skip
    assert await world.cases.effective_level(world.a, DASH) is None


async def test_a_removed_dashboard_keeps_none(world: SimpleNamespace) -> None:
    await call(world, ADMIN, "PUT", CASES, {"case_ids": [world.a]})
    await world.cases.revoke_everywhere(DASH.id, by=ADMIN)
    assert await world.cases.list_for(DASH) == []


async def test_the_list_names_the_cases_only_for_your_units_dashboards(
    world: SimpleNamespace,
) -> None:
    await call(world, ADMIN, "PUT", CASES, {"case_ids": [world.a, world.b]})
    south = await call(world, FAR_ADMIN, "PUT", "/v1/admin/dashboards/osprey-dashboard-south/cases",
                       {"case_ids": [world.theirs]})  # fmt: skip
    assert south.status_code == 200, south.text
    await world.cases.remove(world.b, by=ANALYST)
    listed = await call(world, ADMIN, "GET", "/v1/admin/dashboards")
    assert listed.status_code == 200, listed.text
    reads = {d["client_id"]: d["cases_read"] for d in listed.json()}
    assert reads == {"osprey-dashboard-north": ["Fenwick Moor throw-overs"],
                     "osprey-dashboard-south": None}  # fmt: skip
    # Another unit's dashboard: neither its cases' names nor their ids, nor how many there are.
    assert "South's case" not in listed.text and world.theirs not in listed.text
    assert world.a not in listed.text, "names only: no case id reaches the wire"
    far = await call(world, FAR_ADMIN, "GET", "/v1/admin/dashboards")
    assert {d["client_id"]: d["cases_read"] for d in far.json()} == {
        "osprey-dashboard-north": None, "osprey-dashboard-south": ["South's case"],
    }  # fmt: skip
    assert "Fenwick Moor" not in far.text


async def test_one_dashboard_is_read_through_its_unit(world: SimpleNamespace) -> None:
    await call(world, ADMIN, "PUT", CASES, {"case_ids": [world.a]})
    one = await call(world, ADMIN, "GET", "/v1/admin/dashboards/osprey-dashboard-north")
    assert one.status_code == 200, one.text
    body = one.json()
    assert (body["org_unit"], body["clearance"], body["cases_read"]) == (
        NORTH, "OFFICIAL", ["Fenwick Moor throw-overs"],
    )  # fmt: skip
    south = await call(world, ADMIN, "GET", "/v1/admin/dashboards/osprey-dashboard-south")
    nobody = await call(world, ADMIN, "GET", "/v1/admin/dashboards/osprey-dashboard-x")
    assert (south.status_code, south.content) == (nobody.status_code, nobody.content)
    assert south.status_code == 404
    assert (await call(world, FAR_ADMIN, "GET", "/v1/admin/dashboards/osprey-dashboard-north")
            ).status_code == 404  # fmt: skip
    refused = await call(world, ANALYST, "GET", "/v1/admin/dashboards/osprey-dashboard-north")
    assert refused.status_code == 403
    assert refused.json()["detail"] == {"error": "right_required", "right": "manage_dashboards"}
    assert "read_dashboard" in [r["action"] for r in world.audit.rows]


async def test_another_units_dashboard_is_not_removed(world: SimpleNamespace) -> None:
    """Rule 3 (found by B4 on FE10's list, 6 December 2026; carried onto landing G4 by the
    conductor): Remove asked no unit, so an administrator of another unit removed a dashboard and
    revoked every case it reads. Now it is the cases route's 404, refused before anything is revoked
    or stamped."""
    await call(world, ADMIN, "PUT", CASES, {"case_ids": [world.a]})
    far = await call(world, FAR_ADMIN, "DELETE", "/v1/admin/dashboards/osprey-dashboard-north")
    assert far.status_code == 404, far.text
    assert far.json()["detail"] == {"error": "dashboard_not_found"}
    assert [d.client_id for d in world.directory.dashboards] == [
        "osprey-dashboard-north", "osprey-dashboard-south",
    ]  # fmt: skip
    assert [c.id for c, _ in await world.cases.list_for(DASH)] == [world.a], "nothing revoked"


async def test_a_dashboard_is_registered_only_for_your_own_unit(world: SimpleNamespace) -> None:
    """Registering asked no unit, so an administrator made an identity in a unit they could then
    neither choose cases for nor remove (the conductor, 6 December 2026)."""
    far = await call(world, FAR_ADMIN, "POST", "/v1/admin/dashboards",
                     {"name": "north-figures", "clearance": "OFFICIAL", "org_unit": NORTH})  # fmt: skip
    assert far.status_code == 403, far.text
    assert far.json()["detail"] == {"error": "dashboard_outside_your_unit", "org_unit": NORTH}
    assert "osprey-dashboard-north-figures" not in [d.client_id for d in world.directory.dashboards]
    own = await call(world, ADMIN, "POST", "/v1/admin/dashboards",
                     {"name": "north-figures", "clearance": "OFFICIAL", "org_unit": NORTH})  # fmt: skip
    assert own.status_code == 201, own.text
