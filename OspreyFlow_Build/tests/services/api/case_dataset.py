"""A case and the data written for it share one dataset, for route tests that run the real app
over real stores (ADR-099).

Since ADR-099 a case reads only its own datasets, so a test that writes nodes straight into the
graph and then reads them through a case must put both in the same dataset, as a real load into the
case does. `dataset_for(principal)` is that dataset (one per unit, since a case may only name its
own unit's); `give_case_its_dataset` records it as the case's."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

import pytest
from services.api.config import PostgresConfig
from services.api.datasets import Dataset, PostgresDatasetStore

from schemas.domain import Principal


#: The units the route tests' people belong to, declared on the organisation's list before a test makes anything in
#: them (R89, ADR-145 Amendment 21: nothing is made under a unit not on the list). A fresh store, as CI's, starts with
#: none, so a test that only ever ran on a store where they were in use would pass here and fail there (G4's run
#: 47616403060: 13 tests, `unit_not_on_the_list`).
TEST_UNITS = ("unit-1", "unit-2")


def declare_test_units(units: tuple[str, ...] = TEST_UNITS, app: Any = None) -> None:
    """Declares the test units on the organisation's list, as an administrator's Add would, idempotently, through the
    store's own write. Run in a thread of its own, so a test inside an event loop may call it too.

    Given the test's `app`, it writes to Postgres only when that app holds the real list
    (`OrgUnitStore`, a store test's lifespan). An app built on fakes holds the conftest's
    stand-in, which declares every unit, or a test's own `InMemoryOrgUnitStore`, whose list is
    that test's to set: neither is touched, so no unmarked unit test reaches a store (G4's run
    47652832107, test (0): four tests through `post_new_case`, `OSPREY_STORE_MARK=fail`)."""
    import asyncio
    import concurrent.futures

    from services.api.org_units import OrgUnitStore

    if app is not None and not isinstance(getattr(app.state, "org_units", None), OrgUnitStore):
        return

    async def declare() -> None:
        store = await OrgUnitStore.connect(PostgresConfig.from_env().dsn)
        try:
            async with store._pool.acquire() as conn:
                await OrgUnitStore._declare(conn, units, by="test")
        finally:
            await store.close()

    with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
        pool.submit(asyncio.run, declare()).result()


def dataset_for(principal: Principal) -> str:
    return f"route-test-{principal.org_unit}"


async def give_case_its_dataset(investigation_id: str, principal: Principal) -> None:
    store = await PostgresDatasetStore.connect(PostgresConfig.from_env().dsn)
    try:
        await store.add(
            Dataset(
                id=dataset_for(principal),
                name="Route test data",
                owning_unit=principal.org_unit,
                created_at=datetime.now(UTC),
                created_by="test",
            )
        )
        await store.set_for_case(investigation_id, [dataset_for(principal)], principal)
    finally:
        await store.close()


def post_new_case(
    client: Any, headers: dict[str, str] | None = None, name: str | None = None, **body: object
) -> Any:
    """`POST /v1/investigations` for a case over a new, empty dataset of the caller's unit, made
    first (`POST /v1/datasets`): since R86 (ADR-099 Amendment 17) New case only names an existing
    dataset of the unit, and a dataset is made apart from any case. The dataset's name is unique,
    so a test may make many. The case's answer is returned, as the client gave it."""
    from uuid import uuid4

    sent = headers or {}
    made = _made_as_load_data_would(client, sent, f"Test data {uuid4().hex[:12]}")
    assert made.status_code == 201, made.text
    case: dict[str, object] = {"dataset_ids": [made.json()["id"]], **body}
    if name is not None:
        case["name"] = name
    return client.post("/v1/investigations", headers=sent, json=case)


def _made_as_load_data_would(client: Any, headers: dict[str, str], name: str) -> Any:
    """`POST /v1/datasets` for the caller's unit, its Load data right (C2, R101: `edit_pipelines`, a Data engineer's) taken
    as held for this one request: the dataset an engineer of the unit would have made before the case. Every other check
    the route makes (the caller, their unit) stands. If the right on the route changes, this fails, naming it."""
    from fastapi.routing import APIRoute

    from schemas.rights import Right

    app = client.app
    declare_test_units(app=app)
    route = next(r for r in app.routes
                 if isinstance(r, APIRoute) and r.path == "/v1/datasets" and "POST" in (r.methods or ()))  # fmt: skip
    checks = [d.call for d in route.dependant.dependencies
              if getattr(d.call, "required_right", None) == Right.EDIT_PIPELINES]  # fmt: skip
    assert checks, "POST /v1/datasets no longer asks edit_pipelines: change post_new_case with it"
    for check in checks:
        app.dependency_overrides[check] = lambda: None
    try:
        return client.post("/v1/datasets", headers=headers, json={"name": name})
    finally:
        for check in checks:
            app.dependency_overrides.pop(check, None)


#: The layer `in_a_case_with_a_layer` holds for a test.
TEST_LAYER = "analyst-layer-of-the-test-case"


@pytest.fixture
def in_a_case_with_a_layer(monkeypatch: pytest.MonkeyPatch) -> str:
    """For a test that drives an analyst's own writer (a mark made by hand, a manual link or split)
    directly, outside any request: the writer then holds a case's layer, as it does under a route
    (ADR-143 Amendment 1), and refuses without one. Nothing else of the case's scope is set."""
    from services.api import dataset_scope

    monkeypatch.setattr(dataset_scope, "analyst_layer", lambda: TEST_LAYER)
    return TEST_LAYER
