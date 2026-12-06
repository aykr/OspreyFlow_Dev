"""`RecipeRunStore.of_dataset` (FC15, Load data's provenance report): a dataset's runs, newest first, since a time or ever, on the real
Postgres store. The dataset is in the query's own `WHERE` (rule 3), and the answer is bounded by the period, never by a row count (rule 2:
a report of part of the period would be a wrong report).

Each invariant and the case that fails without it (rule 12):
- another dataset's run is not answered, whether it was counted under its dataset (`dataset_id`) or made before that column and moved
  to the dataset by WP-DS's migration (`investigation_id`): `test_only_the_datasets_runs`;
- the period: a run before `since` is not answered, and with no `since` every run is, newest first: `test_since_and_ever`;
- no row limit cuts the answer: `test_no_row_limit`.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta

import asyncpg
import pytest
from services.api.config import PostgresConfig
from services.api.recipe_runs import Counted, RecipeRunStore

from conduit_common.identity import new_id
from schemas.domain import Handling

pytestmark = pytest.mark.store

NOW = datetime(2026, 12, 6, 9, 0, tzinfo=UTC)
SOURCE = Handling(classification="OFFICIAL", handling_code="P", originator="unit-1", owning_unit="unit-1")


@pytest.fixture
async def store() -> AsyncIterator[RecipeRunStore]:
    base = PostgresConfig.from_env().dsn
    schema = f"runs_of_dataset_{new_id().lower()}"
    admin = await asyncpg.connect(base)
    await admin.execute(f'CREATE SCHEMA "{schema}"')
    runs = await RecipeRunStore.connect(f"{base}{'&' if '?' in base else '?'}search_path={schema}")
    try:
        yield runs
    finally:
        await runs.close()
        await admin.execute(f'DROP SCHEMA "{schema}" CASCADE')
        await admin.close()


async def _run(store: RecipeRunStore, recipe: str, dataset: str, at: datetime, *, counted: bool = True) -> str:
    return await store.start(
        recipe_id=recipe, recipe_version=1, investigation_id=dataset, trigger="manual", slot=None, run_as="eng-1",
        source=SOURCE, now=at, counted=Counted(dataset_id=dataset, owning_unit="unit-1") if counted else None,
    )  # fmt: skip


async def test_only_the_datasets_runs(store: RecipeRunStore) -> None:
    mine = await _run(store, "r-1", "ds-a", NOW)
    moved = await _run(store, "r-2", "ds-a", NOW - timedelta(hours=1), counted=False)
    await _run(store, "r-3", "ds-b", NOW)
    assert [r.run_id for r in await store.of_dataset("ds-a", since=None)] == [mine, moved]


async def test_since_and_ever(store: RecipeRunStore) -> None:
    new = await _run(store, "r-1", "ds-a", NOW)
    old = await _run(store, "r-1", "ds-a", NOW - timedelta(days=40))
    assert [r.run_id for r in await store.of_dataset("ds-a", since=NOW - timedelta(days=30))] == [new]
    assert [r.run_id for r in await store.of_dataset("ds-a", since=None)] == [new, old]


async def test_no_row_limit(store: RecipeRunStore) -> None:
    for i in range(60):
        await _run(store, "r-1", "ds-a", NOW - timedelta(minutes=i))
    assert len(await store.of_dataset("ds-a", since=None)) == 60
