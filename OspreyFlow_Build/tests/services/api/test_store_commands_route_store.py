"""`GET /v1/datasets/{id}/pipelines/{pipeline}/store-commands` at the route, with one store: the real Postgres pipeline
store (ruling R16 of 2 December 2026: a new Conduit read path gets its access-control test in the same batch, at the route
with one store container; ADR-003 Amendment 2, ruling R22). The access cases of `test_store_commands_route.py`, whose
listing double this replaces with `StudioRecipeStore` in a schema of its own, so which pipelines a reader's own listing
holds is Postgres's answer, not a fake's.

Run where a Postgres is given (`PostgresConfig.from_env()`): the Conduit's store-backed job, once `ci.yml` lists it (batch 1's
patch for the owner).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

# ruff: noqa: F811 - `world`, `dsn` and `recipes` are fixtures, taken by name

from collections.abc import AsyncIterator
from types import SimpleNamespace
from typing import Any

import asyncpg
import httpx
import pytest
from conduit_common.identity import new_id
from schemas.domain import Principal

from services.api.app import app
from services.api.config import PostgresConfig
from services.api.studio_recipes import StudioRecipeStore
from tests.services.api import test_store_commands_route as offline
from tests.services.api.test_store_commands_route import world  # noqa: F401 (the fixture)

pytestmark = pytest.mark.store

HANDLING = {"classification": "OFFICIAL", "handling_code": "P", "originator": "unit-1", "owning_unit": "unit-1"}


@pytest.fixture
async def dsn() -> AsyncIterator[str]:
    """A schema of its own (asyncpg passes `search_path` on as a server setting)."""
    base = PostgresConfig.from_env().dsn
    schema = f"store_commands_{new_id().lower()}"
    admin = await asyncpg.connect(base)
    await admin.execute(f'CREATE SCHEMA "{schema}"')
    yield f"{base}{'&' if '?' in base else '?'}search_path={schema}"
    await admin.execute(f'DROP SCHEMA "{schema}" CASCADE')
    await admin.close()


async def _made(store: StudioRecipeStore, dataset: str) -> str:
    """A pipeline of `dataset`, made in the holder's own unit by a person whose case reads it, with the row template."""
    maker = Principal(id="mk-1", clearance="SECRET", org_unit="unit-1", roles=["data_engineer"], datasets=[dataset])
    draft = await store.create_draft(maker, label=f"Calls {dataset}", connector_profile="generic-csv",
                                     source_location=None, handling=HANDLING, legal_basis="Synthetic test basis")  # fmt: skip
    await store.update_row_template(draft.recipe_id, maker, row_template=offline._template(), unmapped_fields=[])
    return draft.recipe_id


@pytest.fixture
async def recipes(dsn: str) -> AsyncIterator[SimpleNamespace]:
    store = await StudioRecipeStore.connect(dsn)
    made = SimpleNamespace(store=store, here=await _made(store, offline.DATASET), elsewhere=await _made(store, "ds-b"))
    yield made
    await store.close()


@pytest.fixture
async def pg_world(world: SimpleNamespace, recipes: SimpleNamespace, monkeypatch: pytest.MonkeyPatch) -> AsyncIterator[SimpleNamespace]:
    """The offline test's app and people, with the Postgres pipeline store in place of its listing double.

    The app is driven in the test's own event loop (`httpx.ASGITransport`), the loop the store's pool was made in. The offline
    `world`'s `TestClient` runs the app in a loop of its own on another thread, and asyncpg's connections belong to the loop that
    made them: on CI's first real run (run 47194164105) every read of the store failed with "another operation is in progress"."""
    monkeypatch.setattr(app.state, "studio_recipes", recipes.store, raising=False)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as client:
        yield SimpleNamespace(client=client, recipes=recipes)


async def _get(w: SimpleNamespace, person: str, pipeline: str, dataset: str = offline.DATASET) -> Any:
    return await w.client.get(f"/v1/datasets/{dataset}/pipelines/{pipeline}/store-commands", headers={"Authorization": f"Bearer {person}"})


async def test_on_postgres_a_holder_reads_the_commands_of_the_datasets_pipeline(pg_world: SimpleNamespace) -> None:
    answer = await _get(pg_world, "holder", pg_world.recipes.here)
    assert answer.status_code == 200, answer.text
    assert answer.json()["described"] is True


async def test_on_postgres_store_commands_are_refused_without_read_store_commands(pg_world: SimpleNamespace) -> None:
    answer = await _get(pg_world, "engineer", pg_world.recipes.here)
    assert answer.status_code == 403
    assert "INSERT" not in answer.text


async def test_on_postgres_store_commands_are_refused_for_a_pipeline_of_a_dataset_the_reader_cannot_open(pg_world: SimpleNamespace) -> None:
    other = await _get(pg_world, "stranger", pg_world.recipes.here)
    nowhere = await _get(pg_world, "stranger", pg_world.recipes.here, dataset="ds-none")
    assert other.status_code == 404
    assert (nowhere.status_code, nowhere.json()) == (other.status_code, other.json())
    elsewhere = await _get(pg_world, "holder", pg_world.recipes.elsewhere)
    missing = await _get(pg_world, "holder", "no-such-pipeline")
    assert elsewhere.status_code == 404
    assert (missing.status_code, missing.json()) == (elsewhere.status_code, elsewhere.json())


async def test_on_postgres_store_commands_are_read_by_a_holder_of_the_datasets_unit_without_a_case_and_a_layer_is_refused(
    pg_world: SimpleNamespace,
) -> None:
    """The review's M2 on the real store, turned round by R90 and R102 (ADR-140 Amendment 25 draft, decision 1): the neighbour
    is in the pipeline's unit and holds the right, and no case of theirs reads the dataset; Load data opens on a dataset of the
    unit, so they read its pipeline's commands. A case's layer of the same unit is refused at the dataset's gate, in the words
    a dataset that does not exist gets."""
    assert (await _get(pg_world, "neighbour", pg_world.recipes.elsewhere, dataset="ds-b")).status_code == 200
    near = await _get(pg_world, "neighbour", pg_world.recipes.here)
    assert near.status_code == 200, near.text
    assert near.json()["described"] is True
    layer = await _get(pg_world, "neighbour", pg_world.recipes.here, dataset="ds-layer")
    nowhere = await _get(pg_world, "neighbour", pg_world.recipes.here, dataset="ds-none")
    assert layer.status_code == 404
    assert "INSERT" not in layer.text
    assert (nowhere.status_code, nowhere.json()) == (layer.status_code, layer.json())
