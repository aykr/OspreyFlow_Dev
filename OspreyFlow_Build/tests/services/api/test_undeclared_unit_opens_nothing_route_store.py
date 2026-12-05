"""R89 as the owner ruled it (his answer to Q5, 5 December 2026; the access lane's review of 14:02,
M1): a person whose unit is not on the organisation's declared list opens nothing. Through the real
app and its real `get_principal`, only the token's resolver stood in for, on the real Postgres
stores (ADR-145 Amendment 21; rules 3, 4 and 12; ruling R16).

Each invariant and the case that fails without it:
- an Analyst and a Reports viewer of a unit not on the list get, for their unit's case, exactly the
  answer a case that does not exist gets, and list none
  (`test_an_undeclared_units_people_open_no_case`);
- they list no dataset of their unit and cannot start a case on one: the answer a dataset that does
  not exist gets (`test_an_undeclared_units_people_reach_no_dataset`);
- they make no dataset, refused in words (`test_an_undeclared_unit_makes_no_dataset`);
- the same people, their unit declared, open all of it (`test_declared_the_same_people_open_it`).
- a fresh install, its units store opened with the setting a fresh render writes, lets the demo
  unit's engineer make a dataset, its analyst start a case on it and its reader open it, and a
  person arriving unassigned opens none of it (`test_a_fresh_install_opens_its_demo_units_data`).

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
from services.api.app import app
from services.api.config import PostgresConfig
from services.api.datasets import Dataset, PostgresDatasetStore
from services.api.investigations import InvestigationStore
from services.api.org_units import InMemoryOrgUnitStore, OrgUnitStore, starting_units_from
from services.api.target_models import InMemoryTargetModelStore

from conduit_common.identity import new_id
from schemas.domain import Principal

pytestmark = pytest.mark.store

OFF_THE_LIST = "Intel North"
PEOPLE = {
    "analyst": Principal(id="kim", clearance="OFFICIAL", org_unit=OFF_THE_LIST, roles=["analyst"]),
    "reader": Principal(id="rae", clearance="OFFICIAL", org_unit=OFF_THE_LIST,
                        roles=["reports_viewer"]),
    "engineer": Principal(id="dee", clearance="OFFICIAL", org_unit=OFF_THE_LIST,
                          roles=["data_engineer"]),
}  # fmt: skip
MISSING = {"error": "investigation_not_found"}


class _Resolver:
    async def resolve_principal(self, token: str) -> Principal:
        return PEOPLE[token]


class _Audit:
    async def record(self, **_: Any) -> None:
        return None


@pytest.fixture
async def world() -> AsyncIterator[SimpleNamespace]:
    base = PostgresConfig.from_env().dsn
    schema = f"undeclared_{new_id().lower()}"
    admin = await asyncpg.connect(base)
    await admin.execute(f'CREATE SCHEMA "{schema}"')
    dsn = f"{base}{'&' if '?' in base else '?'}search_path={schema}"
    datasets = await PostgresDatasetStore.connect(dsn)
    cases = await InvestigationStore.connect(dsn)
    when = datetime(2026, 12, 1, tzinfo=UTC)
    await datasets.register(Dataset(id="theirs", name="Their data", owning_unit=OFF_THE_LIST,
                                    created_at=when, created_by="dee"))  # fmt: skip
    case = await cases.create(PEOPLE["analyst"], name="Their case")
    await datasets.set_for_case(case.id, ["theirs"], PEOPLE["analyst"], case_name=case.name)
    units = InMemoryOrgUnitStore(["Intelligence unit, North"])
    state = {
        "principal_resolver": _Resolver(),
        "investigations": cases,
        "datasets": datasets,
        "audit": _Audit(),
        "org_units": units,
        "target_models": InMemoryTargetModelStore(core_types=frozenset()),
    }
    saved = {k: getattr(app.state, k, None) for k in state}
    for key, value in state.items():
        setattr(app.state, key, value)
    w = SimpleNamespace(case=case.id, units=units, datasets=datasets, dsn=dsn)
    try:
        yield w
    finally:
        for key, value in saved.items():
            setattr(app.state, key, value)
        await datasets.close()
        await cases.close()
        await admin.execute(f'DROP SCHEMA "{schema}" CASCADE')
        await admin.close()


async def ask(who: str, method: str, path: str, body: Any = None) -> httpx.Response:
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://t",
        headers={"Authorization": f"Bearer {who}"},
    ) as client:
        return await client.request(method, path, json=body)


async def test_an_undeclared_units_people_open_no_case(world: SimpleNamespace) -> None:
    for who in ("analyst", "reader"):
        theirs = await ask(who, "GET", f"/v1/investigations/{world.case}")
        missing = await ask(who, "GET", "/v1/investigations/no-such-case")
        assert (theirs.status_code, theirs.json()) == (missing.status_code, missing.json()) == (
            404, MISSING,
        ), who  # fmt: skip
        listed = await ask(who, "GET", "/v1/investigations")
        assert (listed.status_code, listed.json()) == (200, []), who


async def test_an_undeclared_units_people_reach_no_dataset(world: SimpleNamespace) -> None:
    listed = await ask("analyst", "GET", "/v1/datasets")
    assert (listed.status_code, listed.json()) == (200, [])
    theirs = await ask("analyst", "POST", "/v1/investigations",
                       {"name": "X", "dataset_ids": ["theirs"]})  # fmt: skip
    missing = await ask("analyst", "POST", "/v1/investigations",
                        {"name": "Y", "dataset_ids": ["no-such-dataset"]})  # fmt: skip
    assert (theirs.status_code, theirs.content) == (missing.status_code, missing.content)
    assert theirs.status_code == 422


async def test_an_undeclared_unit_makes_no_dataset(world: SimpleNamespace) -> None:
    made = await ask("engineer", "POST", "/v1/datasets", {"name": "New data"})
    assert made.status_code == 422, made.text
    assert made.json()["detail"]["error"] == "unit_not_on_the_list"
    # C2: making a dataset is the Load data right's (edit_pipelines), so an analyst is refused for it first.
    refused = await ask("analyst", "POST", "/v1/datasets", {"name": "New data"})
    assert refused.status_code == 403, refused.text
    assert refused.json()["detail"] == {"error": "right_required", "right": "edit_pipelines"}
    assert [d.id for d in await world.datasets.list_all()] == ["theirs"]


async def test_declared_the_same_people_open_it(world: SimpleNamespace) -> None:
    await world.units.add(OFF_THE_LIST, PEOPLE["analyst"], _Audit())
    opened = await ask("reader", "GET", f"/v1/investigations/{world.case}")
    assert opened.status_code == 200, opened.text
    listed = await ask("analyst", "GET", "/v1/datasets")
    assert [d["id"] for d in listed.json()] == ["theirs"]
    assert (await ask("engineer", "POST", "/v1/datasets", {"name": "New data"})).status_code == 201


async def test_with_no_units_store_nobody_opens_anything(world: SimpleNamespace) -> None:
    """The 14:37 recheck's N3: an app with no units store to ask fails closed, so even a declared
    unit's people open nothing (the missing case's answer), rather than everyone opening
    everything."""
    await world.units.add(OFF_THE_LIST, PEOPLE["analyst"], _Audit())
    saved = app.state.org_units
    app.state.org_units = None
    try:
        theirs = await ask("reader", "GET", f"/v1/investigations/{world.case}")
        assert (theirs.status_code, theirs.json()) == (404, MISSING)
        assert (await ask("analyst", "GET", "/v1/datasets")).json() == []
    finally:
        app.state.org_units = saved


async def test_the_real_units_store_decides_through_the_real_sign_in(
    world: SimpleNamespace,
) -> None:
    """The 14:37 recheck's N1: the deployment's own `OrgUnitStore` on Postgres, asked by the real
    `get_principal`. Its first list holds the units data belongs to ("Intel North", where the case
    and dataset are); a unit spelt differently by case or spacing, or not listed, is not declared,
    so its people open nothing."""
    real = await OrgUnitStore.connect(world.dsn)
    saved = app.state.org_units
    app.state.org_units = real
    try:
        assert await real.is_declared(OFF_THE_LIST)
        opened = await ask("reader", "GET", f"/v1/investigations/{world.case}")
        assert opened.status_code == 200, opened.text
        for spelt in ("intel north", "Intel  North", "Intel North "):
            PEOPLE["respelt"] = PEOPLE["reader"].model_copy(update={"org_unit": spelt})
            assert not await real.is_declared(spelt), spelt
            theirs = await ask("respelt", "GET", f"/v1/investigations/{world.case}")
            assert (theirs.status_code, theirs.json()) == (404, MISSING), spelt
    finally:
        PEOPLE.pop("respelt", None)
        app.state.org_units = saved
        await real.close()


async def test_a_fresh_install_opens_its_demo_units_data(world: SimpleNamespace) -> None:
    """The conductor's ruling of 20:43: a fresh render, then the demo accounts open their unit's
    data. A schema of its own with nothing in it, as a fresh install's Postgres; its units store
    opened with the env file a fresh render writes, as the Conduit opens it at its first start."""
    from harness.render import render

    from schemas.deployment import OspreyConfig

    rendered = render(OspreyConfig(), allow_unpinned=True)
    env_file = next(t for p, t in rendered.artefacts.items() if p.endswith("deployment.env"))
    env = dict(line.split("=", 1) for line in env_file.splitlines() if "=" in line and not line.startswith("#"))
    base = PostgresConfig.from_env().dsn
    schema = f"fresh_{new_id().lower()}"
    admin = await asyncpg.connect(base)
    await admin.execute(f'CREATE SCHEMA "{schema}"')
    dsn = f"{base}{'&' if '?' in base else '?'}search_path={schema}"
    datasets = await PostgresDatasetStore.connect(dsn)
    cases = await InvestigationStore.connect(dsn)
    units = await OrgUnitStore.connect(dsn, starting_units=starting_units_from(env))
    demo = {
        "demo-engineer": Principal(id="e", clearance="OFFICIAL", org_unit="verify", roles=["data_engineer"]),
        "demo-analyst": Principal(id="a", clearance="OFFICIAL", org_unit="verify", roles=["analyst"]),
        "demo-reader": Principal(id="r", clearance="OFFICIAL", org_unit="verify", roles=["reports_viewer"]),
        "arrival": Principal(id="n", clearance="OFFICIAL", org_unit="unassigned", roles=["analyst"]),
    }
    saved = {k: getattr(app.state, k) for k in ("investigations", "datasets", "org_units")}
    app.state.investigations, app.state.datasets, app.state.org_units = cases, datasets, units
    PEOPLE.update(demo)
    try:
        made = await ask("demo-engineer", "POST", "/v1/datasets", {"name": "Demo data"})
        assert made.status_code == 201, made.text
        case = await ask("demo-analyst", "POST", "/v1/investigations",
                         {"name": "Demo case", "dataset_ids": [made.json()["id"]]})  # fmt: skip
        assert case.status_code in (200, 201), case.text
        opened = await ask("demo-reader", "GET", f"/v1/investigations/{case.json()['id']}")
        assert opened.status_code == 200, opened.text
        theirs = await ask("arrival", "GET", f"/v1/investigations/{case.json()['id']}")
        assert (theirs.status_code, theirs.json()) == (404, MISSING)
        assert (await ask("arrival", "GET", "/v1/datasets")).json() == []
    finally:
        for key in demo:
            PEOPLE.pop(key, None)
        for key, value in saved.items():
            setattr(app.state, key, value)
        await units.close()
        await datasets.close()
        await cases.close()
        await admin.execute(f'DROP SCHEMA "{schema}" CASCADE')
        await admin.close()
