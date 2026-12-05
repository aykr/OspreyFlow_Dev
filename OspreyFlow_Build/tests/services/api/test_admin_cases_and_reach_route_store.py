"""Admin › Cases and a person's "What <name> can reach", at the route on the real Postgres stores
(the owner's ruling R90, 5 December 2026; ADR-052 Amendment 13, ADR-145 Amendment 21; rules 3, 4
and 12; ruling R16).

Each invariant and the case that fails without it:
- Admin › Cases lists every live case of the administrator's unit with the dataset it reads, its
  unit and its Author by name, and "No Author" where no Author can sign in; never another unit's
  case, a removed one, or anything inside a case (`test_admin_cases_lists_the_units_cases`);
- it is behind `administer_system` (`test_admin_cases_needs_administer_system`);
- a person's reach is their unit (and whether it is on the list), the unit's datasets, what their
  role does with its cases, their clearance and their codes; never a list of cases
  (`test_what_a_person_can_reach`);
- a person of another unit, or one the directory doesn't hold, is the same 404
  (`test_another_units_person_is_not_found`).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any

import asyncpg
import httpx
import pytest
from services.api.app import (
    app,
    get_audit,
    get_custom_roles,
    get_datasets,
    get_identity_admin,
    get_investigations,
    get_org_units,
    get_principal,
    get_principal_names,
)
from services.api.config import PostgresConfig
from services.api.datasets import Dataset, PostgresDatasetStore
from services.api.investigations import InvestigationStore
from services.api.org_units import InMemoryOrgUnitStore

from conduit_common.identity import new_id
from schemas.admin import PersonAccount
from schemas.domain import Principal

pytestmark = pytest.mark.store

NORTH, SOUTH = "Intelligence unit, North", "Intelligence unit, South"
ADMIN = Principal(id="root", clearance="SECRET", org_unit=NORTH, roles=["osprey-admin"])
PEOPLE_ONLY = Principal(id="pm", clearance="SECRET", org_unit=NORTH, roles=["right:manage_people"])
PRIYA = Principal(id="priya", clearance="OFFICIAL", org_unit=NORTH, roles=["analyst"])
CHRIS = Principal(id="chris", clearance="OFFICIAL", org_unit=NORTH, roles=["analyst"])
FAY = Principal(id="fay", clearance="OFFICIAL", org_unit=SOUTH, roles=["analyst"])


def _account(
    p: Principal, *, enabled: bool = True, codes: list[str] | None = None
) -> PersonAccount:
    return PersonAccount(id=p.id, username=p.id, name=f"Name {p.id}", enabled=enabled,
                         roles=list(p.roles), org_unit=p.org_unit, clearance=p.clearance,
                         receivable_handling_codes=codes or [])  # fmt: skip


class _Directory:
    async def list_people(self) -> list[PersonAccount]:
        return [
            _account(PRIYA, codes=["H"]), _account(CHRIS, enabled=False), _account(FAY),
            _account(Principal(id="rae", clearance="OFFICIAL", org_unit=NORTH,
                               roles=["reports_viewer"])),
            _account(Principal(id="kim", clearance="OFFICIAL", org_unit="Intel North",
                               roles=["analyst"])),
        ]  # fmt: skip


class _Names:
    async def display_names(self, ids: Any) -> dict[str, str]:
        return {i: f"Name {i}" for i in ids}


class _Audit:
    async def record(self, **_: Any) -> None:
        return None


class _Roles:
    async def current_rights(self, ids: Any = None) -> dict[str, Any]:
        return {}


@pytest.fixture
async def world() -> AsyncIterator[SimpleNamespace]:
    base = PostgresConfig.from_env().dsn
    schema = f"admin_cases_{new_id().lower()}"
    admin = await asyncpg.connect(base)
    await admin.execute(f'CREATE SCHEMA "{schema}"')
    dsn = f"{base}{'&' if '?' in base else '?'}search_path={schema}"
    datasets = await PostgresDatasetStore.connect(dsn)
    cases = await InvestigationStore.connect(dsn)
    when = datetime(2026, 12, 1, tzinfo=UTC)
    for dataset_id, name, unit in (
        ("pid", "Prison Intelligence Dataset (synthetic demo)", NORTH),
        ("port", "Port freight review (synthetic demo)", NORTH),
        ("south", "South's data", SOUTH),
    ):
        await datasets.register(Dataset(id=dataset_id, name=name, owning_unit=unit,
                                        created_at=when, created_by="de"))  # fmt: skip
    fenwick = await cases.create(PRIYA, name="Fenwick Moor throw-overs")
    await datasets.set_for_case(fenwick.id, ["pid"], PRIYA, case_name=fenwick.name)
    old = await cases.create(CHRIS, name="Old contraband review")
    await datasets.set_for_case(old.id, ["pid"], CHRIS, case_name=old.name)
    gone = await cases.create(PRIYA, name="Removed case")
    await cases.remove(gone.id, by=PRIYA)
    theirs = await cases.create(FAY, name="South's case")
    await datasets.set_for_case(theirs.id, ["south"], FAY, case_name=theirs.name)
    w = SimpleNamespace(datasets=datasets, cases=cases, admin=admin, schema=schema,
                        fenwick=fenwick.id, old=old.id)  # fmt: skip
    try:
        yield w
    finally:
        await datasets.close()
        await cases.close()
        await admin.execute(f'DROP SCHEMA "{schema}" CASCADE')
        await admin.close()


async def get(w: SimpleNamespace, who: Principal, path: str) -> httpx.Response:
    app.dependency_overrides[get_principal] = lambda: who
    app.dependency_overrides[get_audit] = _Audit
    app.dependency_overrides[get_datasets] = lambda: w.datasets
    app.dependency_overrides[get_investigations] = lambda: w.cases
    app.dependency_overrides[get_identity_admin] = _Directory
    app.dependency_overrides[get_principal_names] = _Names
    app.dependency_overrides[get_org_units] = lambda: InMemoryOrgUnitStore([NORTH, SOUTH])
    app.dependency_overrides[get_custom_roles] = _Roles
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://t"
        ) as client:
            return await client.get(path)
    finally:
        app.dependency_overrides.clear()


async def test_admin_cases_lists_the_units_cases(world: SimpleNamespace) -> None:
    answer = await get(world, ADMIN, "/v1/admin/cases")
    assert answer.status_code == 200, answer.text
    rows = {c["name"]: c for c in answer.json()}
    assert set(rows) == {"Fenwick Moor throw-overs", "Old contraband review"}
    assert rows["Fenwick Moor throw-overs"] == {
        "id": world.fenwick, "name": "Fenwick Moor throw-overs", "unit": NORTH,
        "dataset": {"id": "pid", "name": "Prison Intelligence Dataset (synthetic demo)"},
        "authors": [{"id": "priya", "name": "Name priya"}], "no_author": False,
    }  # fmt: skip
    # Chris, its only Author, can no longer sign in.
    assert rows["Old contraband review"]["no_author"] is True
    assert "South" not in answer.text and "Removed" not in answer.text


async def test_admin_cases_needs_administer_system(world: SimpleNamespace) -> None:
    for who in (PEOPLE_ONLY, PRIYA):
        answer = await get(world, who, "/v1/admin/cases")
        assert answer.status_code == 403, who.id
        assert answer.json()["detail"] == {"error": "right_required", "right": "administer_system"}


async def test_what_a_person_can_reach(world: SimpleNamespace) -> None:
    answer = await get(world, ADMIN, "/v1/admin/people/priya/reach")
    assert answer.status_code == 200, answer.text
    assert answer.json() == {
        "unit": NORTH, "unit_on_the_list": True,
        "datasets": [{"id": "port", "name": "Port freight review (synthetic demo)"},
                     {"id": "pid", "name": "Prison Intelligence Dataset (synthetic demo)"}],
        "cases": "works", "clearance": "OFFICIAL", "handling_codes": ["H"],
    }  # fmt: skip
    reader = (await get(world, ADMIN, "/v1/admin/people/rae/reach")).json()
    assert reader["cases"] == "reads"
    off_the_list = (await get(world, ADMIN, "/v1/admin/people/kim/reach"))
    assert off_the_list.status_code == 404  # another unit's spelling is not the admin's unit
    assert "Fenwick" not in answer.text, "never a list of cases"


async def test_another_units_person_is_not_found(world: SimpleNamespace) -> None:
    theirs = await get(world, ADMIN, "/v1/admin/people/fay/reach")
    nobody = await get(world, ADMIN, "/v1/admin/people/no-such-person/reach")
    assert (theirs.status_code, theirs.content) == (nobody.status_code, nobody.content)
    assert theirs.status_code == 404
    refused = await get(world, PRIYA, "/v1/admin/people/priya/reach")
    assert refused.status_code == 403
