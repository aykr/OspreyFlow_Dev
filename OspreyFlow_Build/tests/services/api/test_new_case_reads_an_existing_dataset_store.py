"""R86 at the route on the real Postgres stores (the owner's ruling, 5 December 2026; ADR-099
Amendment 17; rules 3, 4 and 12; ruling R16): New case asks only which existing dataset of the
person's unit the case reads, and never makes a dataset. New datasets come only through Load data.

Each invariant and the case that fails without it:
- a new case naming an existing dataset of the unit reads it
  (`test_a_new_case_reads_the_dataset_it_names`);
- a request that would make a dataset (`new_dataset_name`, alone or beside a named one) is
  refused in the route's words, and neither a case nor a dataset is made
  (`test_a_new_case_never_makes_a_dataset`);
- another unit's dataset, and one that does not exist, get one answer, and nothing is made
  (`test_another_units_dataset_is_answered_as_none`).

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
    get_datasets,
    get_investigations,
    get_principal,
    get_target_models,
)
from services.api.config import PostgresConfig
from services.api.datasets import Dataset, PostgresDatasetStore
from services.api.investigations import InvestigationStore
from services.api.target_models import InMemoryTargetModelStore

from conduit_common.identity import new_id
from schemas.domain import Principal

pytestmark = pytest.mark.store

ANALYST = Principal(id="an-1", clearance="OFFICIAL", org_unit="unit-north", roles=["analyst"])
REFUSED = {"error": "dataset_refused"}


class _Audit:
    async def record(self, **_: Any) -> None:
        return None


@pytest.fixture
async def world() -> AsyncIterator[SimpleNamespace]:
    base = PostgresConfig.from_env().dsn
    schema = f"new_case_{new_id().lower()}"
    admin = await asyncpg.connect(base)
    await admin.execute(f'CREATE SCHEMA "{schema}"')
    dsn = f"{base}{'&' if '?' in base else '?'}search_path={schema}"
    datasets = await PostgresDatasetStore.connect(dsn)
    cases = await InvestigationStore.connect(dsn)
    when = datetime(2026, 12, 1, tzinfo=UTC)
    for dataset_id, unit in (("pid", "unit-north"), ("south", "unit-south")):
        await datasets.register(Dataset(id=dataset_id, name=f"Data of {unit}", owning_unit=unit,
                                        created_at=when, created_by="de-1"))  # fmt: skip
    w = SimpleNamespace(datasets=datasets, cases=cases, admin=admin, schema=schema)
    try:
        yield w
    finally:
        await datasets.close()
        await cases.close()
        await admin.execute(f'DROP SCHEMA "{schema}" CASCADE')
        await admin.close()


async def post(w: SimpleNamespace, body: dict[str, Any]) -> httpx.Response:
    app.dependency_overrides[get_principal] = lambda: ANALYST
    app.dependency_overrides[get_audit] = _Audit
    app.dependency_overrides[get_datasets] = lambda: w.datasets
    app.dependency_overrides[get_investigations] = lambda: w.cases
    app.dependency_overrides[get_target_models] = lambda: InMemoryTargetModelStore(
        core_types=frozenset()
    )
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://t"
        ) as client:
            return await client.post("/v1/investigations", json=body)
    finally:
        app.dependency_overrides.clear()


async def counts(w: SimpleNamespace) -> tuple[int, int]:
    s = w.schema
    return (
        await w.admin.fetchval(f'SELECT count(*) FROM "{s}".investigations'),
        await w.admin.fetchval(f'SELECT count(*) FROM "{s}".datasets WHERE kind = \'source\''),
    )


async def test_a_new_case_reads_the_dataset_it_names(world: SimpleNamespace) -> None:
    made = await post(world, {"name": "Fenwick Moor throw-overs", "dataset_ids": ["pid"]})
    assert made.status_code == 201, made.text
    reads = await world.datasets.of_case(made.json()["id"], ANALYST)
    assert [d.id for d in reads] == ["pid"]


async def test_a_new_case_never_makes_a_dataset(world: SimpleNamespace) -> None:
    before = await counts(world)
    for body in (
        {"name": "A", "new_dataset_name": "Made with the case"},
        {"name": "B", "dataset_ids": ["pid"], "new_dataset_name": "Also made"},
    ):
        answer = await post(world, body)
        assert (answer.status_code, answer.json()) == (422, REFUSED), body
    assert await counts(world) == before


async def test_another_units_dataset_is_answered_as_none(world: SimpleNamespace) -> None:
    before = await counts(world)
    theirs = await post(world, {"name": "C", "dataset_ids": ["south"]})
    missing = await post(world, {"name": "D", "dataset_ids": ["no-such-dataset"]})
    assert (theirs.status_code, theirs.content) == (missing.status_code, missing.content)
    assert (theirs.status_code, theirs.json()) == (422, REFUSED)
    assert await counts(world) == before


ENGINEER = Principal(id="de-1", clearance="OFFICIAL", org_unit="unit-north", roles=["data_engineer"])


async def make(w: SimpleNamespace, who: Principal, path: str, body: dict[str, Any]) -> httpx.Response:
    app.dependency_overrides[get_principal] = lambda: who
    app.dependency_overrides[get_audit] = _Audit
    app.dependency_overrides[get_datasets] = lambda: w.datasets
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://t"
        ) as client:
            return await client.post(path, json=body)
    finally:
        app.dependency_overrides.clear()


async def test_only_a_data_engineer_makes_a_dataset(world: SimpleNamespace) -> None:
    """C2 (R101; R86: datasets come only through Load data): making a dataset or a composite is the
    Load data right's, a Data engineer's; an Analyst is refused before anything is read, and a
    composite of another unit's dataset is refused as one that does not exist."""
    before = await counts(world)
    for path, body in (("/v1/datasets", {"name": "Analyst's data"}),
                       ("/v1/datasets/composites", {"name": "Mix", "member_ids": ["pid"]})):
        refused = await make(world, ANALYST, path, body)
        assert refused.status_code == 403, (path, refused.text)
        assert refused.json()["detail"] == {"error": "right_required", "right": "edit_pipelines"}
    assert await counts(world) == before
    made = await make(world, ENGINEER, "/v1/datasets", {"name": "Engineer's data"})
    assert made.status_code == 201, made.text
    theirs = await make(world, ENGINEER, "/v1/datasets/composites",
                        {"name": "Mix", "member_ids": ["pid", "south"]})  # fmt: skip
    missing = await make(world, ENGINEER, "/v1/datasets/composites",
                         {"name": "Mix", "member_ids": ["pid", "no-such"]})  # fmt: skip
    assert (theirs.status_code, theirs.content) == (missing.status_code, missing.content) == (
        422, b'{"error":"dataset_refused"}',
    )  # fmt: skip
