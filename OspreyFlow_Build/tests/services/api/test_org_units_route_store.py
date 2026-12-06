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
- the list counts the administrator's own unit's people, datasets and live cases (another unit is
  named, uncounted), and names each person whose unit is not on the list, with the unit they hold
  (`test_the_list_counts_and_names_the_unknown`);
- the units datasets and live cases belong to are declared at every start, never people's units,
  and a unit taken off stays off (`test_the_first_list_holds_the_units_already_in_use`).
- the installer's units are given once ever, each added by the installer: a unit taken off later
  is not put back, even when every unit is taken off (`test_a_fresh_list_starts_with_the_installers_units`);
- a deployment upgraded with data already in a unit is given them too, beside the units in use
  (`test_an_upgraded_list_is_given_the_installers_units_once`);
- the setting is a JSON list of unit names, never the arrivals' unit, and anything else stops the
  start in words (`test_the_starting_units_setting_is_a_list_of_names`).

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
from services.api.org_units import OrgUnitStore, starting_units_from

from conduit_common.identity import new_id
from schemas.admin import PersonAccount
from schemas.domain import Principal

pytestmark = pytest.mark.store

NORTH = "Intelligence unit, North"
SOUTH = "Intelligence unit, South"
ADMIN = Principal(id="admin-1", clearance="SECRET", org_unit=NORTH, roles=["osprey-admin"])
#: C3 (the owner's ruling R101): an administrator holding Manage the organisation, which no built-in
#: role holds; given here as a single grant, as a custom role gives it.
ORG = Principal(
    id="org-1",
    clearance="SECRET",
    org_unit=NORTH,
    roles=["osprey-admin", "right:manage_organisation"],
)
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


async def open_units(w: SimpleNamespace, starting: tuple[str, ...] = ()) -> OrgUnitStore:
    if w.units is not None:
        await w.units.close()
    w.units = await OrgUnitStore.connect(w.dsn, starting_units=starting)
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
    assert (await call(world, ORG, "POST", body={"name": SOUTH})).status_code == 201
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
    answer = await call(world, ORG, "POST", body={"name": "  Intelligence   unit, South "})
    assert answer.status_code == 201, answer.text
    assert answer.json()["name"] == SOUTH
    assert await audited(world) == [("unit_added", SOUTH)]
    await open_units(world)
    assert await listed(world) == [SOUTH]


async def test_a_duplicate_or_a_blank_name_is_refused(world: SimpleNamespace) -> None:
    await open_units(world)
    assert (await call(world, ORG, "POST", body={"name": SOUTH})).status_code == 201
    again = await call(world, ORG, "POST", body={"name": "intelligence UNIT,  south"})
    assert again.status_code == 409, again.text
    assert again.json()["detail"] == {
        "error": "unit_taken",
        "message": f"{SOUTH} is already on the list",
    }
    blank = await call(world, ORG, "POST", body={"name": "   "})
    assert blank.status_code == 422, blank.text
    assert blank.json()["detail"] == {"error": "unit_name", "message": "Enter the unit's name"}
    extra = await call(world, ORG, "POST", body={"name": "East", "people": ["x"]})
    assert extra.status_code == 422
    assert await listed(world) == [SOUTH]
    assert await audited(world) == [("unit_added", SOUTH)]


async def test_a_unit_is_removed_only_when_empty(world: SimpleNamespace) -> None:
    await open_units(world)
    for unit in ("Person's unit", "Dataset's unit", "Case's unit", "Empty unit"):
        assert (await call(world, ORG, "POST", body={"name": unit})).status_code == 201
    world.people.people = [_person("p1", "Person's unit")]
    await world.datasets.create(
        Principal(id="de-1", clearance="SECRET", org_unit="Dataset's unit"), "Seized phones"
    )
    await world.cases.create(
        Principal(id="an-1", clearance="SECRET", org_unit="Case's unit"), name="Wing F phones"
    )
    for unit in ("Person's unit", "Dataset's unit", "Case's unit"):
        answer = await call(world, ORG, "DELETE", at(unit))
        assert answer.status_code == 409, (unit, answer.text)
        assert answer.json()["detail"] == {
            "error": "unit_not_empty",
            "message": f"{unit} can be removed only when no person, dataset or case belongs to it",
        }
    gone = await call(world, ORG, "DELETE", at("Empty unit"))
    assert gone.status_code == 204, gone.text
    missing = await call(world, ORG, "DELETE", at("Empty unit"))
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
        assert (await call(world, ORG, "POST", body={"name": unit})).status_code == 201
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
    # Review S1: only the administrator's own unit is counted; another unit is named, uncounted,
    # so nothing made there shows here.
    assert answer.json() == {
        "units": [
            {"name": NORTH, "people": 2, "datasets": 2, "cases": 1},
            {"name": SOUTH, "people": None, "datasets": None, "cases": None},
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
    # A unit taken off (nothing belonging to it) is not put back by the next start; a unit data
    # comes to belong to (a seed registering a dataset directly) is declared at the next start.
    assert (await call(world, ORG, "POST", body={"name": "Empty"})).status_code == 201
    assert (await call(world, ORG, "DELETE", at("Empty"))).status_code == 204
    await world.datasets.create(Principal(id="d", clearance="S", org_unit="Later"), "Seeded")
    await open_units(world)
    assert await listed(world) == [NORTH, SOUTH, "Later"]


async def test_a_fresh_list_starts_with_the_installers_units(world: SimpleNamespace) -> None:
    await open_units(world, ("administration", "verify"))
    assert await listed(world) == ["administration", "verify"]
    added_by = await world.admin.fetch(
        f'SELECT name, added_by FROM "{world.schema}".org_units ORDER BY name_key'
    )
    assert [(r["name"], r["added_by"]) for r in added_by] == [
        ("administration", "installer"), ("verify", "installer"),
    ]  # fmt: skip
    # Taken off by an administrator, it stays off at the next start: they were given once.
    assert (await call(world, ORG, "DELETE", at("verify"))).status_code == 204
    await open_units(world, ("administration", "verify"))
    assert await listed(world) == ["administration"]
    # Every unit taken off: still not refilled (the recheck's S2).
    assert (await call(world, ORG, "DELETE", at("administration"))).status_code == 204
    await open_units(world, ("administration", "verify"))
    assert await listed(world) == []


async def test_an_upgraded_list_is_given_the_installers_units_once(world: SimpleNamespace) -> None:
    """The recheck's S1: a deployment from before the list, holding data in a unit, is given the
    installer's units beside the units in use, so its first administrator's unit is declared too."""
    await world.datasets.create(Principal(id="d", clearance="S", org_unit="verify"), "Seized phones")
    await open_units(world, ("administration", "verify"))
    assert await listed(world) == ["administration", "verify"]
    await world.datasets.create(Principal(id="d", clearance="S", org_unit=NORTH), "Later")
    assert (await call(world, ORG, "DELETE", at("administration"))).status_code == 204
    await open_units(world, ("administration", "verify"))
    assert await listed(world) == [NORTH, "verify"]


def test_the_starting_units_setting_is_a_list_of_names() -> None:
    assert starting_units_from({}) == ()
    assert starting_units_from({"OSPREY_INITIAL_UNITS": ""}) == ()
    assert starting_units_from({"OSPREY_INITIAL_UNITS": '["verify", "Intelligence unit, North"]'}) == (
        "verify", "Intelligence unit, North",
    )  # fmt: skip
    # N1: the arrivals' unit is never a starting unit (they open nothing until given a unit).
    for wrong in ("verify", '{"unit": "verify"}', '["verify", 3]', '["  "]', '["verify", "unassigned"]'):
        with pytest.raises(ValueError, match="OSPREY_INITIAL_UNITS"):
            starting_units_from({"OSPREY_INITIAL_UNITS": wrong})


async def test_only_manage_the_organisation_removes_a_unit(world: SimpleNamespace) -> None:
    """C3 (the owner's ruling R101: "unit removal only for Manage the organisation holders"). An
    administrator without it is refused 403 naming the right, and nothing is removed or audited;
    one holding it removes the same unit. Adding a unit is a holder's too (ADR-145 Amendment 25)."""
    await open_units(world)
    assert (await call(world, ORG, "POST", body={"name": SOUTH})).status_code == 201
    refused = await call(world, ADMIN, "DELETE", at(SOUTH))
    assert refused.status_code == 403, refused.text
    assert refused.json()["detail"] == {"error": "right_required", "right": "manage_organisation"}
    assert await listed(world) == [SOUTH]
    assert [a for a in await audited(world) if a[0] == "unit_removed"] == []
    assert (await call(world, ORG, "DELETE", at(SOUTH))).status_code == 204
    assert await audited(world) == [("unit_added", SOUTH), ("unit_removed", SOUTH)]


async def test_only_manage_the_organisation_adds_a_unit(world: SimpleNamespace) -> None:
    """ADR-145 Amendment 25 decision 1 (the owner's ruling R126, S1): an administrator without
    Manage the organisation is refused 403 naming it, and nothing is added or audited; a holder adds
    the same unit."""
    await open_units(world)
    refused = await call(world, ADMIN, "POST", body={"name": SOUTH})
    assert refused.status_code == 403, refused.text
    assert refused.json()["detail"] == {"error": "right_required", "right": "manage_organisation"}
    assert await listed(world) == []
    assert await audited(world) == []
    assert (await call(world, ORG, "POST", body={"name": SOUTH})).status_code == 201
    assert await listed(world) == [SOUTH]
    assert await audited(world) == [("unit_added", SOUTH)]


async def test_manage_the_organisation_sees_every_units_counts(world: SimpleNamespace) -> None:
    """C3 (R101: "S1 counts across units ... for Manage the organisation holders"). A holder sees
    each unit's people, datasets and live cases counted; any other administrator still sees their
    own unit's alone, another unit named and uncounted (review S1, rule 3)."""
    await open_units(world)
    for unit in (NORTH, SOUTH):
        assert (await call(world, ORG, "POST", body={"name": unit})).status_code == 201
    world.people.people = [_person("p1", NORTH), _person("p2", SOUTH), _person("p3", SOUTH)]
    south = Principal(id="de-2", clearance="SECRET", org_unit=SOUTH)
    await world.datasets.create(south, "Custody suites (synthetic demo)")
    await world.cases.create(south, name="South yard")
    held = await call(world, ORG, "GET")
    assert held.status_code == 200, held.text
    assert held.json()["units"] == [
        {"name": NORTH, "people": 1, "datasets": 0, "cases": 0},
        {"name": SOUTH, "people": 2, "datasets": 1, "cases": 1},
    ]
    other = (await call(world, ADMIN, "GET")).json()["units"]
    assert other == [
        {"name": NORTH, "people": 1, "datasets": 0, "cases": 0},
        {"name": SOUTH, "people": None, "datasets": None, "cases": None},
    ]

