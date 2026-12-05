"""`GET /v1/investigations/{id}/working-set/members` at the route, with real stores (the owner's ruling R68 of 4 December 2026;
R16 of 2 December: a new Conduit read path gets its access-control test at the route with a store container, no whole-stack run).
The same cases as `test_working_set_members_route.py`, with its in-memory stand-ins replaced:
- **the case and its levels:** `InvestigationStore` on Postgres, in a schema of its own. Alice creates the case, so she is its
  Author; Bob is granted Editor and Rita Viewer; Carol, of the same unit, holds nothing. So "a case this reader holds no level on"
  and "no such case" are told apart, or not, by the store's own query;
- **the case's read set:** `PostgresDatasetStore` in the same schema; the case reads `src` and not `other`, so the real
  `get_principal` scopes the reader through Postgres (ADR-099);
- **the graph:** `GraphArcadeDBAdapter` over a throwaway `conformance_*` database, which the projection asks for the documents the
  items cite (ADR-143 Amendment 8), through its own access step.
The working set itself is `FakeWorkingSetStore`: no Valkey is among the test stores (R63), and what the route withholds is decided by
the Conduit's projection (`WorkingSetService._project`), which the offline file's plant shows red.

Run where a Postgres and an ArcadeDB are given (`PostgresConfig.from_env`, `ArcadeDBConfig.from_env`): the Conduit's store-backed
conformance job, once its list names this file (`ci.yml`; the owner's file, so the line is in batch 7's R68 patch).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

# ruff: noqa: F811 - `world` is a fixture, taken by name
import uuid
from collections.abc import AsyncIterator, Sequence
from datetime import UTC, datetime
from types import SimpleNamespace

import asyncpg
import httpx
import pytest
from services.api.app import app
from services.api.config import PostgresConfig
from services.api.datasets import Dataset, PostgresDatasetStore
from services.api.investigations import AccessLevel, InvestigationStore
from services.api.working_set.service import WorkingSetService

from adapters.graph_arcadedb.testing import arcadedb_adapter
from ontology.handling import load_uk_le_scheme
from schemas.domain import Edge, Node

from .test_case_views import PEOPLE, UNIT, _Audit, _Resolver
from .test_hotlist_values_route import ONTOLOGY
from .test_working_set_members_route import (
    Harness,
    a_reader_without_investigate_reads_it,
    a_reader_without_the_case_is_answered_as_no_case,
    a_view_past_the_cap_is_refused_with_the_readers_own_figures,
    the_hidden_items_are_absent_byte_for_byte,
    the_hidden_items_are_seen_under_the_plant,
)
from .working_set.fakes import FakeWorkingSetStore
from .working_set.test_visible_link import SCHEME

pytestmark = pytest.mark.store


@pytest.fixture
async def dsn() -> AsyncIterator[str]:
    """A schema of its own (asyncpg passes `search_path` on as a server setting)."""
    base = PostgresConfig.from_env().dsn
    schema = "ws_members_" + uuid.uuid4().hex[:10]
    admin = await asyncpg.connect(base)
    await admin.execute(f'CREATE SCHEMA "{schema}"')
    try:
        yield f"{base}{'&' if '?' in base else '?'}search_path={schema}"
    finally:
        await admin.execute(f'DROP SCHEMA "{schema}" CASCADE')
        await admin.close()


@pytest.fixture
async def world(dsn: str) -> AsyncIterator[SimpleNamespace]:
    """The app in the test's own event loop (`httpx.ASGITransport`), where the stores' pools were made: a `TestClient` serves the app
    from a loop of its own on another thread, where asyncpg's connections fail (`test_dataset_ontology_route_store.py`)."""
    investigations = await InvestigationStore.connect(dsn)
    datasets = await PostgresDatasetStore.connect(dsn)
    alice, bob, rita = PEOPLE["alice"], PEOPLE["bob"], PEOPLE["rita"]
    case = await investigations.create(alice, name="Kestrel")
    await investigations.set_grant(case.id, bob.id, AccessLevel.EDITOR, by=alice)
    await investigations.set_grant(case.id, rita.id, AccessLevel.VIEWER, by=alice)
    for dataset_id, name in (("src", "Prison intel"), ("other", "Not read by the case")):
        when = datetime(2026, 11, 1, tzinfo=UTC)
        await datasets.register(Dataset(id=dataset_id, name=name, owning_unit=UNIT, created_at=when, created_by=alice.id))
    await datasets.set_for_case(case.id, ["src"], alice, case_name="Kestrel")
    working = FakeWorkingSetStore()
    clients: list[httpx.AsyncClient] = []
    async with arcadedb_adapter(ONTOLOGY, load_uk_le_scheme()) as graph:
        state = {
            "principal_resolver": _Resolver(),
            "investigations": investigations,
            "datasets": datasets,
            "audit": _Audit(),
            "graph": graph,
            "working_set": WorkingSetService(graph, working, SCHEME),
            "target_models": None,
            # None, and restored after: a file before this one in the session (`test_reports.py`) runs the app's lifespan,
            # which leaves its closed alerts store on `app.state`, and the route's purge then failed with "pool is closed".
            "alerts_store": None,
        }
        saved = {k: getattr(app.state, k, None) for k in state}
        for key, value in state.items():
            setattr(app.state, key, value)

        async def hold(nodes: Sequence[Node], edges: Sequence[Edge]) -> None:
            await working.clear(case.id)
            await working.add_nodes(case.id, list(nodes))
            await working.add_edges(case.id, list(edges))

        def as_(who: str) -> httpx.AsyncClient:
            client = httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app), base_url="http://t", headers={"Authorization": f"Bearer {who}"}
            )
            clients.append(client)
            return client

        try:
            yield SimpleNamespace(harness=Harness(as_=as_, case_id=case.id, no_case_id=f"no-such-{case.id}", hold=hold))
        finally:
            for client in clients:
                await client.aclose()
            for key, value in saved.items():
                setattr(app.state, key, value)
            await datasets.close()
            await investigations.close()


async def test_on_the_stores_the_hidden_items_are_absent_byte_for_byte(world: SimpleNamespace) -> None:
    await the_hidden_items_are_absent_byte_for_byte(world.harness)


async def test_on_the_stores_the_hidden_items_are_seen_under_the_plant(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    await the_hidden_items_are_seen_under_the_plant(world.harness, monkeypatch)


async def test_on_the_stores_a_reader_without_the_case_is_answered_as_no_case(world: SimpleNamespace) -> None:
    await a_reader_without_the_case_is_answered_as_no_case(world.harness)


async def test_on_the_stores_a_reader_without_investigate_reads_it(world: SimpleNamespace) -> None:
    await a_reader_without_investigate_reads_it(world.harness)


async def test_on_the_stores_a_view_past_the_cap_is_refused_with_the_readers_own_figures(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    await a_view_past_the_cap_is_refused_with_the_readers_own_figures(world.harness, monkeypatch)
