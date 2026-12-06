"""`GET /v1/datasets/{dataset_id}/access`, "Who can work on this dataset" (R125; the prototype's `loaddata`, its `rights` screen:
"Access is by unit and role, never one person at a time"), at the route on the real Postgres dataset store (rules 3 and 4; ruling
R16).

The answer is the dataset's owning unit and, for each built-in role that opens it, the work the role does there (load and change it,
work cases on it, read its reports), read from the role's own rights. Never a person, a name or a count of people. Each invariant and
the case that fails without it:
- the answer is the unit and its roles, each role's work read from its rights (`test_the_unit_and_the_roles_that_open_it`);
- another unit's dataset is no dataset at all, even for a reader the dataset gate was made to pass: the unit is asked in the store's
  own `WHERE`, and the answer is byte for byte the answer for a dataset that does not exist
  (`test_another_units_dataset_is_answered_as_none_byte_for_byte`);
- no role is listed with work its rights do not hold, so the administrator and the Rule author, who hold none of the three, are
  not listed at all (the leaves review's S3: `test_no_role_is_listed_with_work_it_does_not_do`);
- the read stays behind Edit pipelines, the Reports viewer included (`test_the_read_needs_edit_pipelines`);
- nobody is named or counted, and the read is audited (`test_no_person_is_named_and_the_read_is_audited`).

Run where a Postgres is given: the Conduit's store-backed job, once `ci.yml` lists it (B4's owner diff).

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
from services.api.app import app, get_audit, get_datasets, get_principal
from services.api.config import PostgresConfig
from services.api.datasets import Dataset, PostgresDatasetStore

from conduit_common.identity import new_id
from schemas.domain import Principal
from schemas.rights import ROLE_RIGHTS, Right

pytestmark = pytest.mark.store

WHEN = datetime(2026, 11, 1, tzinfo=UTC)
#: As `get_principal` scopes a reader to the dataset of their path (`scope_to_dataset`).
ENGINEER = Principal(
    id="eng-1",
    clearance="SECRET",
    org_unit="unit-1",
    roles=["data_engineer"],
    datasets=["ds-harbour"],
)
#: A reader of another unit whom the dataset gate was made to pass: only the store's own `WHERE` stands between them and the dataset.
STRANGER = Principal(
    id="eng-2",
    clearance="SECRET",
    org_unit="unit-2",
    roles=["data_engineer"],
    datasets=["ds-harbour"],
)
ANALYST = Principal(
    id="ana-1", clearance="SECRET", org_unit="unit-1", roles=["analyst"], datasets=["ds-harbour"]
)
REPORTS = Principal(
    id="rv-1",
    clearance="SECRET",
    org_unit="unit-1",
    roles=["reports_viewer"],
    datasets=["ds-harbour"],
)


class _Audit:
    def __init__(self) -> None:
        self.records: list[dict[str, Any]] = []

    async def record(self, **entry: Any) -> None:
        self.records.append(entry)


@pytest.fixture
async def world() -> AsyncIterator[SimpleNamespace]:
    base = PostgresConfig.from_env().dsn
    admin = await asyncpg.connect(base)
    schema = f"dataset_access_{new_id().lower()}"
    await admin.execute(f'CREATE SCHEMA "{schema}"')
    store = await PostgresDatasetStore.connect(
        f"{base}{'&' if '?' in base else '?'}search_path={schema}"
    )
    await store.register(
        Dataset(
            id="ds-harbour",
            name="Harbour calls",
            owning_unit="unit-1",
            created_at=WHEN,
            created_by="seed",
        )
    )
    await store.register(
        Dataset(
            id="ds-airport",
            name="Airport movements",
            owning_unit="unit-2",
            created_at=WHEN,
            created_by="seed",
        )
    )
    yield SimpleNamespace(store=store)
    await store.close()
    await admin.execute(f'DROP SCHEMA "{schema}" CASCADE')
    await admin.close()


async def ask(
    store: PostgresDatasetStore,
    principal: Principal,
    dataset_id: str = "ds-harbour",
    audit: _Audit | None = None,
) -> httpx.Response:
    app.dependency_overrides[get_principal] = lambda: principal
    app.dependency_overrides[get_datasets] = lambda: store
    app.dependency_overrides[get_audit] = lambda: audit or _Audit()
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://t"
        ) as client:
            return await client.get(f"/v1/datasets/{dataset_id}/access")
    finally:
        app.dependency_overrides.clear()


async def test_the_unit_and_the_roles_that_open_it(world: SimpleNamespace) -> None:
    got = await ask(world.store, ENGINEER)
    assert got.status_code == 200, got.text
    body = got.json()
    assert body["dataset_id"] == "ds-harbour" and body["unit"] == "unit-1"
    works = {r["role"]: r["works"] for r in body["roles"]}
    # Each role's work read from its own rights: Edit pipelines loads, Work cases works cases, Read reports reads its reports. The
    # Data engineer loads (and its rights hold the other two); the Analyst works cases and does not load; the Reports viewer reads
    # reports alone.
    assert works["data_engineer"][0] == "load"
    assert "cases" in works["analyst"] and "load" not in works["analyst"]
    assert works["reports_viewer"] == ["reports"]
    # A role that does none of the three is not listed.
    assert all(r["works"] for r in body["roles"])


async def test_no_role_is_listed_with_work_it_does_not_do(world: SimpleNamespace) -> None:
    """The leaves review's S3: the route walks every built-in role, administrative ones included, so each listed work is checked
    against the role's own bundle, both ways: a role is listed with exactly the works its rights hold, and one holding none of the
    three (the administrator, the Rule author) is not listed. The role's rights alone decide, never the unit or the reader."""
    got = await ask(world.store, ENGINEER)
    assert got.status_code == 200, got.text
    listed = {r["role"]: r["works"] for r in got.json()["roles"]}
    right_of = {"load": Right.EDIT_PIPELINES, "cases": Right.WORK_CASES, "reports": Right.READ_REPORTS}
    expected = {
        role: works
        for role, rights in ROLE_RIGHTS.items()
        if (works := [w for w, r in right_of.items() if r in rights])
    }
    assert listed == expected
    assert "osprey-admin" not in listed and "rule_author" not in listed
    assert set(listed) == {"analyst", "data_engineer", "reports_viewer"}


async def test_another_units_dataset_is_answered_as_none_byte_for_byte(
    world: SimpleNamespace,
) -> None:
    held = await ask(world.store, STRANGER)
    never = await ask(
        world.store, STRANGER.model_copy(update={"datasets": ["ds-none"]}), dataset_id="ds-none"
    )
    assert held.status_code == 404
    assert (held.status_code, held.content) == (never.status_code, never.content)
    assert "unit-1" not in held.text and "Harbour" not in held.text


async def test_the_read_needs_edit_pipelines(world: SimpleNamespace) -> None:
    for reader in (ANALYST, REPORTS):
        got = await ask(world.store, reader)
        assert got.status_code == 403, (reader.id, got.text)
        assert got.json()["detail"] == {"error": "right_required", "right": "edit_pipelines"}


async def test_no_person_is_named_and_the_read_is_audited(world: SimpleNamespace) -> None:
    audit = _Audit()
    got = await ask(world.store, ENGINEER, audit=audit)
    assert got.status_code == 200
    assert set(got.json()) == {"dataset_id", "unit", "roles"}
    assert all(set(r) == {"role", "works"} for r in got.json()["roles"])
    assert ENGINEER.id not in got.text
    assert [(r["action"], r["resolved_query"]) for r in audit.records] == [
        ("read_dataset_access", {"dataset_id": "ds-harbour"})
    ]
