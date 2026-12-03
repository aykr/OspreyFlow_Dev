"""`GET /v1/datasets/{id}/ontology` at the route, with one store: the real Postgres model store (ruling
R16 of 2 December 2026: a new Conduit read path gets its access-control test in the same batch, at the
route with one store container, no whole-stack run; backlog B1). The same cases as
`test_dataset_ontology_route.py`, whose in-memory store this replaces with `PostgresTargetModelStore`
in a schema of its own, so the reads, the live version and the draft are Postgres's, not a fake's.

Run where a Postgres is given (`PostgresConfig.from_env()`): the Conduit's store-backed conformance
job, once its list names this file (`ci.yml`; the owner's file, so the line is in batch 1's patch).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

# ruff: noqa: F811 - `world`, `dsn` and `models` are fixtures, taken by name

from collections.abc import AsyncIterator
from types import SimpleNamespace

import asyncpg
import httpx
import pytest
from conduit_common.identity import new_id
from schemas.dataset_model import ModelExtension, TargetModelDraftInput

from services.api.app import app
from services.api.config import PostgresConfig
from services.api.target_models import CORE_TYPES_FOR_TESTS, PostgresTargetModelStore
from tests.services.api import test_model_draft_expected_version as harness
from tests.services.api.test_model_draft_expected_version import world  # noqa: F401 (the fixture)

pytestmark = pytest.mark.store

URL = f"/v1/datasets/{harness.DATASET}/ontology"
BERTH = ModelExtension(
    name="Berth", kind="entity_type", added_in=1, pole_class="location"
)
BERTHED_AT = ModelExtension(
    name="BERTHED_AT",
    kind="link_type",
    added_in=1,
    from_type="Vehicle",
    to_type="Berth",
)


@pytest.fixture
async def dsn() -> AsyncIterator[str]:
    """A schema of its own (asyncpg passes `search_path` on as a server setting)."""
    base = PostgresConfig.from_env().dsn
    schema = f"dataset_ontology_{new_id().lower()}"
    admin = await asyncpg.connect(base)
    await admin.execute(f'CREATE SCHEMA "{schema}"')
    yield f"{base}{'&' if '?' in base else '?'}search_path={schema}"
    await admin.execute(f'DROP SCHEMA "{schema}" CASCADE')
    await admin.close()


@pytest.fixture
async def models(dsn: str) -> AsyncIterator[PostgresTargetModelStore]:
    held = await PostgresTargetModelStore.connect(dsn, core_types=CORE_TYPES_FOR_TESTS)
    yield held
    await held.close()


@pytest.fixture
async def pg_world(
    world: SimpleNamespace,
    models: PostgresTargetModelStore,
    monkeypatch: pytest.MonkeyPatch,
) -> AsyncIterator[SimpleNamespace]:
    """The harness's app and people, with the Postgres store in place of the in-memory one, the app driven in the test's own
    event loop (`httpx.ASGITransport`), the loop the store's pool was made in: a `TestClient` serves the app from a loop of its own
    on another thread, where asyncpg's connections fail ("another operation is in progress", CI run 47194164105)."""
    monkeypatch.setattr(app.state, "target_models", models, raising=False)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as client:
        yield SimpleNamespace(client=client, models=models)


async def _seed(models: PostgresTargetModelStore) -> None:
    alice = harness.PEOPLE["alice"]
    await models.open_draft(harness.DATASET, alice)
    await models.save_draft(
        harness.DATASET, TargetModelDraftInput(extensions=[BERTH, BERTHED_AT]), alice
    )
    await models.make_live(harness.DATASET, 1, alice)
    await models.open_draft(harness.DATASET, alice)
    quay = ModelExtension(
        name="Quay", kind="entity_type", added_in=2, pole_class="location"
    )
    await models.save_draft(
        harness.DATASET,
        TargetModelDraftInput(extensions=[BERTH, BERTHED_AT, quay]),
        alice,
    )


async def test_on_postgres_the_route_answers_the_live_types_and_not_the_draft(
    pg_world: SimpleNamespace,
) -> None:
    await _seed(pg_world.models)
    answer = await pg_world.client.get(URL, headers=harness._headers("bob"))
    assert answer.status_code == 200, answer.text
    names = {t["name"] for t in answer.json()["entity_types"]}
    assert "Berth" in names and "Quay" not in names
    assert "BERTHED_AT" in {t["name"] for t in answer.json()["edge_types"]}


async def test_on_postgres_the_route_is_refused_without_edit_pipelines(
    pg_world: SimpleNamespace,
) -> None:
    await _seed(pg_world.models)
    answer = await pg_world.client.get(URL, headers=harness._headers("analyst"))
    assert answer.status_code == 403
    assert "Berth" not in answer.text


async def test_on_postgres_the_route_is_refused_for_a_dataset_the_reader_cannot_open(
    pg_world: SimpleNamespace,
) -> None:
    await _seed(pg_world.models)
    mine_not = await pg_world.client.get(URL, headers=harness._headers("stranger"))
    nowhere = await pg_world.client.get(
        "/v1/datasets/ds-none/ontology", headers=harness._headers("stranger")
    )
    assert mine_not.status_code == 404
    assert (nowhere.status_code, nowhere.json()) == (
        mine_not.status_code,
        mine_not.json(),
    )
    assert "Berth" not in mine_not.text
