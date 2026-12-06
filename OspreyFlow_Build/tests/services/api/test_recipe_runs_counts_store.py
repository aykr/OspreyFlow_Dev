"""FC15 part 2 (the owner's ruling of 6 December 2026, 08:01): the run ledger keeps, for each run from now on, the links it merged into and
the rows a full snapshot withdrew, beside Added, Matched and Links added; a run recorded before is "not recorded" (`None`), never 0. On the
real Postgres store. (What the provenance report calls the two, and what it shows, waits on the definitions question of 09:05.)

Each invariant and the case that fails without it (rule 12):
- a finished load keeps its own two counts, read back by `of_dataset`: `test_a_load_keeps_what_it_merged_and_withdrew`;
- a pipeline's run keeps its branches' together: `test_a_pipeline_run_sums_its_branches`;
- a run that merged and withdrew nothing reads 0, a recorded nothing: `test_nothing_merged_or_withdrawn_is_0`;
- a run recorded before the columns reads `None`, never 0 (a column defaulting to 0 fails it): `test_a_run_from_before_reads_not_recorded`;
- a run still running, or failed, has recorded neither: `test_a_run_not_finished_has_recorded_neither`;
- rule 12, the definition (spec 09, ADR-110 Amendment of 6 December 2026): a run's counts are what its own load records hold, the links
  merged into and the rows withdrawn, written through the real sink a run writes by; a count taken any other way (a record that leaves
  one out, a sum that misses a branch) disagrees with them: `test_the_counts_are_what_the_runs_records_hold`.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from datetime import UTC, datetime

import asyncpg
import pytest
from services.api.config import PostgresConfig
from services.api.load_records import LedgerSink
from services.api.recipe_runs import Counted, RecipeRunStore

from conduit_common.identity import new_id
from schemas.domain import Handling
from schemas.ingest import BranchRunReport, LoadReport, PipelineRunReport

pytestmark = pytest.mark.store

NOW = datetime(2026, 12, 6, 9, 0, tzinfo=UTC)
SOURCE = Handling(classification="OFFICIAL", handling_code="P", originator="unit-1", owning_unit="unit-1")


@pytest.fixture
async def schema() -> AsyncIterator[str]:
    base = PostgresConfig.from_env().dsn
    name = f"runs_counts_{new_id().lower()}"
    admin = await asyncpg.connect(base)
    await admin.execute(f'CREATE SCHEMA "{name}"')
    try:
        yield f"{base}{'&' if '?' in base else '?'}search_path={name}"
    finally:
        await admin.execute(f'DROP SCHEMA "{name}" CASCADE')
        await admin.close()


@pytest.fixture
async def store(schema: str) -> AsyncIterator[RecipeRunStore]:
    runs = await RecipeRunStore.connect(schema)
    try:
        yield runs
    finally:
        await runs.close()


async def _run(store: RecipeRunStore) -> str:
    return await store.start(
        recipe_id="r-1", recipe_version=1, investigation_id="ds-a", trigger="manual", slot=None, run_as="eng-1",
        source=SOURCE, now=NOW, counted=Counted(dataset_id="ds-a", owning_unit="unit-1"),
    )  # fmt: skip


def _load(merged: int, withdrawn: int, load_id: str = "load-1") -> LoadReport:
    return LoadReport(
        load_id=load_id, recipe_id="r-1", recipe_version=1, rows_read=10, nodes_created=4, nodes_referenced=3, edges_created=2,
        merged_edge_ids=[f"e-{load_id}-{i}" for i in range(merged)], rows_withdrawn=withdrawn,
    )  # fmt: skip


async def _only(store: RecipeRunStore) -> object:
    (run,) = await store.of_dataset("ds-a", since=None)
    return run


async def test_a_load_keeps_what_it_merged_and_withdrew(store: RecipeRunStore) -> None:
    run_id = await _run(store)
    await store.finish(run_id, report=_load(merged=2, withdrawn=3), now=NOW)
    run = await _only(store)
    assert (run.links_merged, run.rows_withdrawn) == (2, 3)  # type: ignore[attr-defined]
    # The three counts beside them are as they were.
    assert (run.nodes_created, run.nodes_referenced, run.edges_created) == (4, 3, 2)  # type: ignore[attr-defined]


async def test_a_pipeline_run_sums_its_branches(store: RecipeRunStore) -> None:
    run_id = await _run(store)
    report = PipelineRunReport(
        load_id="load-p", recipe_id="r-1", recipe_version=1,
        branches=[
            BranchRunReport(source_id="s-1", source_label="One", report=_load(merged=1, withdrawn=5, load_id="load-p:s-1")),
            BranchRunReport(source_id="s-2", source_label="Two", report=_load(merged=4, withdrawn=0, load_id="load-p:s-2")),
        ],
    )  # fmt: skip
    await store.finish(run_id, report=report, now=NOW)
    run = await _only(store)
    assert (run.links_merged, run.rows_withdrawn) == (5, 5)  # type: ignore[attr-defined]


async def test_nothing_merged_or_withdrawn_is_0(store: RecipeRunStore) -> None:
    run_id = await _run(store)
    await store.finish(run_id, report=_load(merged=0, withdrawn=0), now=NOW)
    run = await _only(store)
    assert (run.links_merged, run.rows_withdrawn) == (0, 0)  # type: ignore[attr-defined]


async def test_a_run_from_before_reads_not_recorded(store: RecipeRunStore, schema: str) -> None:
    run_id = await _run(store)
    await store.finish(run_id, report=_load(merged=2, withdrawn=3), now=NOW)
    # A run the ledger recorded before the two columns: as the columns are added to an older table, NULL.
    conn = await asyncpg.connect(schema)
    try:
        await conn.execute("UPDATE recipe_runs SET links_merged = NULL, rows_withdrawn = NULL WHERE run_id = $1", run_id)
        default = await conn.fetchval(
            "SELECT column_default FROM information_schema.columns WHERE table_name = 'recipe_runs' AND column_name = 'links_merged' "
            "AND table_schema = current_schema()"
        )
    finally:
        await conn.close()
    assert default is None, "a default would write 0 into every run recorded before the column"
    run = await _only(store)
    assert (run.links_merged, run.rows_withdrawn) == (None, None)  # type: ignore[attr-defined]


async def test_a_run_not_finished_has_recorded_neither(store: RecipeRunStore) -> None:
    await _run(store)
    run = await _only(store)
    assert (run.links_merged, run.rows_withdrawn) == (None, None)  # type: ignore[attr-defined]


async def test_the_counts_are_what_the_runs_records_hold(store: RecipeRunStore) -> None:
    run_id = await _run(store)
    sink = LedgerSink(store, run_id, created_by="eng-1", investigation_id="ds-a", started_at=NOW)
    branches = [_load(merged=3, withdrawn=2, load_id="load-q:s-1"), _load(merged=1, withdrawn=5, load_id="load-q:s-2")]
    for branch in branches:
        await sink.committed(branch, source="synthetic.csv")
    report = PipelineRunReport(
        load_id="load-q", recipe_id="r-1", recipe_version=1,
        branches=[BranchRunReport(source_id=f"s-{i}", source_label=f"S{i}", report=b) for i, b in enumerate(branches, 1)],
    )  # fmt: skip
    await store.finish(run_id, report=report, now=NOW)
    records = await store.records_of_run(run_id)
    assert len(records) == 2
    run = await _only(store)
    assert run.links_merged == sum(len(r.merged_edge_ids) for r in records) == 4  # type: ignore[attr-defined]
    assert run.rows_withdrawn == sum(r.rows_withdrawn for r in records) == 7  # type: ignore[attr-defined]
