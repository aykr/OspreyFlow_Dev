"""The organisation's units at the route, on the real Postgres stores (the owner's ruling R89,
5 December 2026; `06_DECISIONS.md` ADR-145 Amendment 21; rules 4 and 12; ruling R16): Admin ›
Organisation and units' reads and writes, `GET`, `POST /v1/admin/units` and
`DELETE /v1/admin/units/{name}`.

Each invariant and the case that fails without it:
- all three routes are behind Manage people, and a refused write changes nothing and writes no
  audit row (`test_without_manage_people_every_route_is_refused_and_nothing_changes`);
- a unit is added once, audited in the same transaction, and read back by a new store
  (`test_a_unit_is_added_audited_and_held`);
- a duplicate, ignoring case and spacing, and a blank name are refused in words, with nothing
  added (`test_a_duplicate_or_a_blank_name_is_refused`);
- a unit is removed only when no person, dataset or case belongs to it, each counted on its own,
  and a unit the list doesn't hold is 404 (`test_a_unit_is_removed_only_when_empty`);
- the list counts each unit's people, datasets and live cases, and names each person whose unit
  is not on the list, with the unit they hold (`test_the_list_counts_and_names_the_unknown`);
- a deployment from before the list starts with the units its datasets and live cases belong
  to, not its people's (`test_the_first_list_holds_the_units_already_in_use`).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from types import SimpleNamespace
from typing import Any
from urllib.parse import quote

import asyncpg
import httpx
import pytest
from services.api.app import (
    app,
    get_audit,
    get_datasets,
    get_identity_admin,
    get_investigations,
    get_org_units,
    get_principal,
)
from services.api.audit import AuditWriter
from services.api.config import PostgresConfig
from services.api.datasets import PostgresDatasetStore
from services.api.investigations import InvestigationStore
from services.api.org_units import OrgUnitStore

from conduit_common.identity import new_id
from schemas.admin import PersonAccount
from schemas.domain import Principal

pytestmark = pytest.mark.store

NORTH = "Intelligence unit, North"
SOUTH = "Intelligence unit, South"
ADMIN = Principal(id="admin-1", clearance="SECRET", org_unit=NORTH, roles=["osprey-admin"])
#: Every other built-in role together: none holds Manage people.
OTHERS = Principal(
    id="analyst-1",
    clearance="SECRET",
    org_unit=NORTH,
    roles=["analyst", "data_engineer", "reports_viewer", "rule_author"],
)


def _person(pid: str, unit: str | None, name: str | None = None) -> PersonAccount:
    return PersonAccount(
        id=pid, username=pid, name=name or pid, enabled=True, roles=["analyst"], org_unit=unit
    )


class _People:
    def __init__(self, people: list[PersonAccount]) -> None:
        self.people = people

    async def list_people(self) -> list[PersonAccount]:
        return list(self.people)


@pytest.fixture
async def world() -> AsyncIterator[SimpleNamespace]:
    """A schema of its own: the dataset and case stores first (a deployment from before the
    list), then the units store, and the audit table."""
    base = PostgresConfig.from_env().dsn
    schema = f"org_units_{new_id().lower()}"
    admin = await asyncpg.connect(base)
    await admin.execute(f'CREATE SCHEMA "{schema}"')
    dsn = f"{base}{'&' if '?' in base else '?'}search_path={schema}"
    datasets = await PostgresDatasetStore.connect(dsn)
    cases = await InvestigationStore.connect(dsn)
    audit = await AuditWriter.connect(dsn)
    w = SimpleNamespace(
        dsn=dsn, datasets=datasets, cases=cases, audit=audit, admin=admin, schema=schema,
        people=_People([]), units=None,
    )  # fmt: skip
    try:
        yield w
    finally:
        if w.units is not None:
            await w.units.close()
        await datasets.close()
        await cases.close()
        await audit.close()
        await admin.execute(f'DROP SCHEMA "{schema}" CASCADE')
        await admin.close()


async def open_units(w: SimpleNamespace) -> OrgUnitStore:
    if w.units is not None:
        await w.units.close()
    w.units = await OrgUnitStore.connect(w.dsn)
    return w.units  # type: ignore[no-any-return]


async def call(
    w: SimpleNamespace, principal: Principal, method: str, path: str = "", body: Any = None
) -> httpx.Response:
    app.dependency_overrides[get_principal] = lambda: principal
    app.dependency_overrides[get_audit] = lambda: w.audit
    app.dependency_overrides[get_org_units] = lambda: w.units
    app.dependency_overrides[get_identity_admin] = lambda: w.people
    app.dependency_overrides[get_datasets] = lambda: w.datasets
    app.dependency_overrides[get_investigations] = lambda: w.cases
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://t"
        ) as client:
            return await client.request(method, f"/v1/admin/units{path}", json=body)
    finally:
        app.dependency_overrides.clear()


def at(unit: str) -> str:
    return "/" + quote(unit, safe="")


async def audited(w: SimpleNamespace) -> list[tuple[str, str]]:
    rows = await w.admin.fetch(
        f'SELECT action, resolved_query FROM "{w.schema}".audit_log '
        "WHERE action IN ('unit_added', 'unit_removed') ORDER BY id"
    )
    import json

    return [(r["action"], json.loads(r["resolved_query"])["org_unit"]) for r in rows]


async def listed(w: SimpleNamespace) -> list[str]:
    answer = await call(w, ADMIN, "GET")
    assert answer.status_code == 200, answer.text
    return [u["name"] for u in answer.json()["units"]]


async def test_without_manage_people_every_route_is_refused_and_nothing_changes(
    world: SimpleNamespace,
) -> None:
    await open_units(world)
    assert (await call(world, ADMIN, "POST", body={"name": SOUTH})).status_code == 201
    for method, path, body in (
        ("GET", "", None),
        ("POST", "", {"name": "Intelligence unit, East"}),
        ("DELETE", at(SOUTH), None),
    ):
        answer = await call(world, OTHERS, method, path, body)
        assert answer.status_code == 403, (method, answer.text)
        assert answer.json()["detail"]["error"] == "right_required"
    assert await listed(world) == [SOUTH]
    assert await audited(world) == [("unit_added", SOUTH)]


async def test_a_unit_is_added_audited_and_held(world: SimpleNamespace) -> None:
    await open_units(world)
    answer = await call(world, ADMIN, "POST", body={"name": "  Intelligence   unit, South "})
    assert answer.status_code == 201, answer.text
    assert answer.json()["name"] == SOUTH
    assert await audited(world) == [("unit_added", SOUTH)]
    await open_units(world)
    assert await listed(world) == [SOUTH]


async def test_a_duplicate_or_a_blank_name_is_refused(world: SimpleNamespace) -> None:
    await open_units(world)
    assert (await call(world, ADMIN, "POST", body={"name": SOUTH})).status_code == 201
    again = await call(world, ADMIN, "POST", body={"name": "intelligence UNIT,  south"})
    assert again.status_code == 409, again.text
    assert again.json()["detail"] == {
        "error": "unit_taken",
        "message": f"{SOUTH} is already on the list",
    }
    blank = await call(world, ADMIN, "POST", body={"name": "   "})
    assert blank.status_code == 422, blank.text
    assert blank.json()["detail"] == {"error": "unit_name", "message": "Enter the unit's name"}
    extra = await call(world, ADMIN, "POST", body={"name": "East", "people": ["x"]})
    assert extra.status_code == 422
    assert await listed(world) == [SOUTH]
    assert await audited(world) == [("unit_added", SOUTH)]


async def test_a_unit_is_removed_only_when_empty(world: SimpleNamespace) -> None:
    await open_units(world)
    for unit in ("Person's unit", "Dataset's unit", "Case's unit", "Empty unit"):
        assert (await call(world, ADMIN, "POST", body={"name": unit})).status_code == 201
    world.people.people = [_person("p1", "Person's unit")]
    await world.datasets.create(
        Principal(id="de-1", clearance="SECRET", org_unit="Dataset's unit"), "Seized phones"
    )
    await world.cases.create(
        Principal(id="an-1", clearance="SECRET", org_unit="Case's unit"), name="Wing F phones"
    )
    for unit in ("Person's unit", "Dataset's unit", "Case's unit"):
        answer = await call(world, ADMIN, "DELETE", at(unit))
        assert answer.status_code == 409, (unit, answer.text)
        assert answer.json()["detail"] == {
            "error": "unit_not_empty",
            "message": f"{unit} can be removed only when no person, dataset or case belongs to it",
        }
    gone = await call(world, ADMIN, "DELETE", at("Empty unit"))
    assert gone.status_code == 204, gone.text
    missing = await call(world, ADMIN, "DELETE", at("Empty unit"))
    assert missing.status_code == 404
    assert missing.json()["detail"]["error"] == "unit_not_found"
    assert await listed(world) == ["Case's unit", "Dataset's unit", "Person's unit"]
    assert ("unit_removed", "Empty unit") in await audited(world)
    assert [a for a in await audited(world) if a[0] == "unit_removed"] == [
        ("unit_removed", "Empty unit")
    ]


async def test_the_list_counts_and_names_the_unknown(world: SimpleNamespace) -> None:
    await open_units(world)
    for unit in (NORTH, SOUTH):
        assert (await call(world, ADMIN, "POST", body={"name": unit})).status_code == 201
    world.people.people = [
        _person("p1", NORTH), _person("p2", NORTH), _person("p3", SOUTH),
        _person("p4", "Intel North", name="Jo Hart"), _person("p5", None, name="Sam Lee"),
    ]  # fmt: skip
    north = Principal(id="de-1", clearance="SECRET", org_unit=NORTH)
    await world.datasets.create(north, "Prison Intelligence Dataset (synthetic demo)")
    await world.datasets.create(north, "Port freight review (synthetic demo)")
    await world.cases.create(north, name="Fenwick Moor throw-overs")
    removed = await world.cases.create(north, name="Old contraband review")
    await world.cases.remove(removed.id, by=north)
    answer = await call(world, ADMIN, "GET")
    assert answer.status_code == 200, answer.text
    assert answer.json() == {
        "units": [
            {"name": NORTH, "people": 2, "datasets": 2, "cases": 1},
            {"name": SOUTH, "people": 1, "datasets": 0, "cases": 0},
        ],
        "not_on_the_list": [
            {"id": "p4", "name": "Jo Hart", "unit": "Intel North"},
            {"id": "p5", "name": "Sam Lee", "unit": None},
        ],
    }


async def test_the_first_list_holds_the_units_already_in_use(world: SimpleNamespace) -> None:
    await world.datasets.create(Principal(id="d", clearance="S", org_unit=NORTH), "Seized phones")
    await world.cases.create(Principal(id="a", clearance="S", org_unit=SOUTH), name="Wing F")
    gone = await world.cases.create(
        Principal(id="a", clearance="S", org_unit="Gone unit"), name="X"
    )
    await world.cases.remove(gone.id, by=Principal(id="a", clearance="S", org_unit="Gone unit"))
    world.people.people = [_person("p1", "Intel North")]
    await open_units(world)
    assert await listed(world) == [NORTH, SOUTH]
    # Made once: a unit taken off the list afterwards is not put back by the next start, though
    # a case still belongs to it (the store is told what belongs; here, as if nothing did).
    await world.units.remove(SOUTH, ADMIN, world.audit, belonging=0)
    await open_units(world)
    assert await listed(world) == [NORTH]


# --- a person's unit is chosen from the list (R89) ---------------------------------------------


class _Directory(_People):
    """The identity provider, refusing nothing, recording what it is asked to write."""

    def __init__(self) -> None:
        super().__init__([_person("p1", NORTH)])
        self.written: list[tuple[str, str]] = []

    async def invite(self, body: Any) -> Any:
        from schemas.admin import SignInDelivery

        self.written.append(("invite", body.org_unit))
        return SignInDelivery(person=_person("p9", body.org_unit), delivery="email")

    async def set_access(self, user_id: str, access: Any, *, givable: Any) -> PersonAccount:
        self.written.append(("access", access.org_unit))
        return _person(user_id, access.org_unit)


class _Roles:
    async def current_rights(self) -> dict[str, Any]:
        return {}


async def people_call(
    w: SimpleNamespace, method: str, path: str, body: Any, directory: _Directory
) -> httpx.Response:
    from services.api.app import get_custom_roles, get_handling_scheme

    from ontology.handling import load_uk_le_scheme

    app.dependency_overrides[get_principal] = lambda: ADMIN
    app.dependency_overrides[get_audit] = lambda: w.audit
    app.dependency_overrides[get_org_units] = lambda: w.units
    app.dependency_overrides[get_identity_admin] = lambda: directory
    app.dependency_overrides[get_custom_roles] = lambda: _Roles()
    app.dependency_overrides[get_handling_scheme] = load_uk_le_scheme
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://t"
        ) as client:
            return await client.request(method, path, json=body)
    finally:
        app.dependency_overrides.clear()


async def test_a_person_is_given_only_a_unit_on_the_list(world: SimpleNamespace) -> None:
    """Invite and a person's access each refuse a unit the list doesn't hold, in words, before the
    identity provider is asked; a listed unit is written."""
    await open_units(world)
    assert (await call(world, ADMIN, "POST", body={"name": NORTH})).status_code == 201
    directory = _Directory()
    invite = {"username": "jo.hart", "clearance": "OFFICIAL", "roles": ["analyst"]}
    access = {"clearance": "OFFICIAL", "receivable_handling_codes": []}
    for unit in ("Intel North", "intelligence unit, north"):
        for method, path, body in (
            ("POST", "/v1/admin/people", {**invite, "org_unit": unit}),
            ("PUT", "/v1/admin/people/p1/access", {**access, "org_unit": unit}),
        ):
            answer = await people_call(world, method, path, body, directory)
            assert answer.status_code == 422, (unit, path, answer.text)
            assert answer.json()["detail"] == {
                "error": "unit_not_on_the_list",
                "message": f"{unit} is not one of the organisation's units: choose one from "
                "the list, or add it in Admin › Organisation and units",
            }
    assert directory.written == []
    made = await people_call(
        world, "POST", "/v1/admin/people", {**invite, "org_unit": NORTH}, directory
    )
    assert made.status_code == 201, made.text
    changed = await people_call(
        world, "PUT", "/v1/admin/people/p1/access", {**access, "org_unit": NORTH}, directory
    )
    assert changed.status_code == 200, changed.text
    assert changed.json()["org_unit"] == NORTH
    assert directory.written == [("invite", NORTH), ("access", NORTH)]
