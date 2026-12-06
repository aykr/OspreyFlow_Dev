"""`scripts.migrate_loads_to_datasets` against real Postgres, in a schema of its own, over the demo
seed's shape (WP-DS item 3; ADR-140 Amendment 25, approved): the Prison Intelligence case reading
its dataset and its layer; the seed's pipelines' runs made through the case, by the run ledger
itself, with their load records, a watermark, kept and withdrawn row keys; held rows and a schedule
and an external owner set in the case, in the columns the stores before WP-DS kept them in; and a
second case reading a composite.

- The dry run, at `_main` itself, changes no table, column, index or row.
- The real run leaves nothing keyed by the case: the ledger's own reads in the dataset find each
  load, key and watermark (the read path, not the rows alone), the held rows carry the dataset, the
  pipeline its dataset, and the case columns are gone. The composite's case is left whole, in words.
- A second run changes nothing.

Its own schema because the migration moves every case's rows in the database, and other tests'
rows in the shared one are theirs (asyncpg passes `search_path` on)."""

from __future__ import annotations

from collections.abc import AsyncIterator
from datetime import UTC, datetime

import asyncpg
import pytest
from scripts.migrate_loads_to_datasets import _main
from services.api.config import PostgresConfig
from services.api.datasets import Dataset, PostgresDatasetStore
from services.api.held_rows import HeldRowStore
from services.api.recipe_runs import RecipeRunStore
from services.api.studio_recipes import StudioRecipeStore

from conduit_common.identity import new_id
from ontology.handling import load_uk_le_scheme
from schemas.domain import Handling, Principal
from schemas.ingest import LoadRecord, LoadReport, SourceWatermark

CASE, PID, BOTH_CASE = "case-pid", "prison-intelligence", "case-both"
RECIPE = "pid-visit-bookings"
ENGINEER = Principal(id="eng-1", clearance="OFFICIAL", org_unit="unit-1", roles=["data_engineer"])
SOURCE = Handling(
    classification="OFFICIAL", handling_code="P", originator="unit-1", owning_unit="unit-1"
)
NOW = datetime(2026, 12, 5, 12, 0, tzinfo=UTC)
MARK = SourceWatermark(source_id="src-visits", column="booked_at", kind="text", value="2026-11-30")

pytestmark = pytest.mark.store

_SHAPE = (
    "SELECT table_name, column_name, data_type FROM information_schema.columns "
    "WHERE table_schema = $1 ORDER BY 1, 2"
)
_INDEXES = "SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = $1 ORDER BY 1"


@pytest.fixture
async def dsn() -> AsyncIterator[str]:
    base = PostgresConfig.from_env().dsn
    schema = f"migrate_loads_{new_id().lower()}"
    admin = await asyncpg.connect(base)
    await admin.execute(f'CREATE SCHEMA "{schema}"')
    try:
        yield f"{base}{'&' if '?' in base else '?'}search_path={schema}"
    finally:
        await admin.execute(f'DROP SCHEMA "{schema}" CASCADE')
        await admin.close()


def _record(load_id: str, case: str, *, watermark: SourceWatermark | None = None) -> LoadRecord:
    return LoadRecord(
        load_id=load_id, recipe_id=RECIPE, recipe_version=1, source="visits.csv",
        started_at=NOW, created_by=ENGINEER.id, investigation_id=case, watermark=watermark,
    )  # fmt: skip


async def _demo_copy(dsn: str) -> dict[str, str]:
    """The demo seed's shape, as the stores before WP-DS left it. Returns the load ids."""
    datasets = await PostgresDatasetStore.connect(dsn)
    try:
        await datasets.register(
            Dataset(id=PID, name="Prison Intelligence", owning_unit="unit-1", created_at=NOW,
                    created_by=ENGINEER.id)
        )  # fmt: skip
        await datasets.set_for_case(CASE, [PID], ENGINEER, case_name="Prison Intelligence")
    finally:
        await datasets.close()
    ledger = await RecipeRunStore.connect(dsn)
    loads = {"first": new_id(), "second": new_id(), "composite": new_id()}
    try:
        for name, case, keys, withdrawn in (
            ("first", CASE, ["k1", "k2", "k3"], []),
            ("second", CASE, ["k4"], ["k3"]),
            ("composite", BOTH_CASE, ["k1"], []),
        ):
            run_id = await ledger.start(
                recipe_id=RECIPE, recipe_version=1, investigation_id=case, trigger="manual",
                slot=None, run_as=ENGINEER.id, source=SOURCE, now=NOW,
            )  # fmt: skip
            await ledger.add_record(
                run_id, _record(loads[name], case, watermark=MARK if name == "first" else None),
                row_keys=keys, row_key_fingerprint="fp-1", withdrawn_row_keys=withdrawn,
            )  # fmt: skip
            await ledger.finish(run_id, report=LoadReport(
                load_id=loads[name], recipe_id=RECIPE, recipe_version=1, rows_read=len(keys),
                nodes_created=len(keys)), now=NOW)  # fmt: skip
    finally:
        await ledger.close()
    await (await StudioRecipeStore.connect(dsn)).close()
    await (await HeldRowStore.connect(dsn, load_uk_le_scheme())).close()
    conn = await asyncpg.connect(dsn)
    try:
        # A second case, reading a composite of the dataset (ADR-099 Amendment 12).
        await conn.execute(
            "INSERT INTO datasets (id, name, owning_unit, created_at, created_by, kind) "
            "VALUES ('both', 'Both', 'unit-1', $1, 'eng-1', 'composite')",
            NOW,
        )
        await conn.execute("INSERT INTO investigation_datasets VALUES ($1, 'both', 0)", BOTH_CASE)
        # The columns the stores kept the case in before WP-DS, and what the seed's runs left there.
        await conn.execute(
            "ALTER TABLE studio_recipes ADD COLUMN schedule_case TEXT; "
            "ALTER TABLE studio_external_owners ADD COLUMN case_id TEXT; "
            "ALTER TABLE held_rows ADD COLUMN investigation_id TEXT"
        )
        await conn.execute(
            "INSERT INTO studio_recipes (recipe_id, version, label, status, content, owning_unit, "
            "created_by, created_at, schedule_watch, schedule_case, dataset_id) VALUES "
            "($1, 1, 'Visit bookings', 'published', 'x', 'unit-1', 'eng-1', $2, 'visits.csv', $3, "
            "NULL)",
            RECIPE, NOW, CASE,
        )  # fmt: skip
        await conn.execute(
            "INSERT INTO studio_external_owners (recipe_id, client_id, owner, set_at, case_id) "
            "VALUES ($1, 'orchestrator', 'eng-1', $2, $3)",
            RECIPE, NOW, CASE,
        )  # fmt: skip
        await conn.execute(
            "INSERT INTO held_rows (id, recipe_id, recipe_version, load_id, source, row_index, "
            "row_content, rule_id, reason, handling, handling_classification, handling_code, "
            "owning_unit, originator, held_at, investigation_id, dataset_id) VALUES "
            "($1, $2, 1, $3, 'visits.csv', 4, '{}'::jsonb, 'r-1', 'too high', '{}'::jsonb, "
            "'SECRET', 'P', 'unit-1', 'unit-1', $4, $5, NULL)",
            new_id(), RECIPE, loads["first"], NOW, CASE,
        )  # fmt: skip
        # The composite's case's own held row, which is left with it, so its column stays.
        await conn.execute(
            "INSERT INTO held_rows (id, recipe_id, recipe_version, load_id, source, row_index, "
            "row_content, rule_id, reason, handling, handling_classification, handling_code, "
            "owning_unit, originator, held_at, investigation_id, dataset_id) VALUES "
            "($1, $2, 1, $3, 'visits.csv', 0, '{}'::jsonb, 'r-1', 'too high', '{}'::jsonb, "
            "'SECRET', 'P', 'unit-1', 'unit-1', $4, $5, NULL)",
            new_id(), RECIPE, loads["composite"], NOW, BOTH_CASE,
        )  # fmt: skip
    finally:
        await conn.close()
    return loads


async def _rows(conn: asyncpg.Connection) -> list[tuple[object, ...]]:
    out: list[tuple[object, ...]] = []
    for table in ("recipe_runs", "loaded_row_keys", "withdrawn_row_keys", "held_rows",
                  "studio_recipes", "studio_external_owners"):  # fmt: skip
        rows = await conn.fetch(f"SELECT * FROM {table}")  # noqa: S608 - fixed names
        out.extend(tuple(sorted((k, str(v)) for k, v in r.items())) for r in rows)
    return sorted(out, key=str)


async def test_the_dry_run_at_its_real_call_site_changes_no_table_column_index_or_row(
    dsn: str,
) -> None:
    await _demo_copy(dsn)
    conn = await asyncpg.connect(dsn)
    try:
        schema = await conn.fetchval("SELECT current_schema()")
        shape = await conn.fetch(_SHAPE, schema)
        indexes = await conn.fetch(_INDEXES, schema)
        rows = await _rows(conn)
        assert await _main(["--dry-run"], dsn=dsn) == 1, "the composite's case is left, said"
        assert await conn.fetch(_SHAPE, schema) == shape
        assert await conn.fetch(_INDEXES, schema) == indexes
        assert await _rows(conn) == rows
    finally:
        await conn.close()


async def test_the_real_run_moves_the_cases_loading_to_its_dataset_then_a_second_changes_nothing(
    dsn: str, capsys: pytest.CaptureFixture[str]
) -> None:
    loads = await _demo_copy(dsn)
    assert await _main([], dsn=dsn) == 1, "the composite's case is left, said"
    out = capsys.readouterr().out
    assert f"case {CASE} -> dataset {PID}" in out and "composite" in out
    assert "held_rows.investigation_id kept: 1 row(s)" in out
    ledger = await RecipeRunStore.connect(dsn)
    try:
        # The ledger's own reads, in the dataset, find what the case had.
        found = {r.load_id for r in await ledger.unreverted_loads(PID, [RECIPE])}
        assert found == {loads["first"], loads["second"]}
        assert await ledger.unreverted_loads(CASE, [RECIPE]) == []
        assert await ledger.kept_row_keys(RECIPE, PID, ["k1", "k2", "k3", "k4"]) == {
            "k1",
            "k2",
            "k4",
        }, "k3 was withdrawn by the second load"
        assert await ledger.withdrawn_row_keys_among(RECIPE, PID, ["k3"]) == {"k3"}
        assert await ledger.watermark(RECIPE, PID, "src-visits") == MARK
        assert await ledger.fingerprints(RECIPE, PID) == {"fp-1": 2}
    finally:
        await ledger.close()
    conn = await asyncpg.connect(dsn)
    try:
        assert (
            await conn.fetchval(
                "SELECT count(*) FROM recipe_runs WHERE investigation_id = $1", CASE
            )
            == 0
        )
        stamped = await conn.fetch(
            "SELECT dataset_id FROM recipe_runs WHERE investigation_id = $1", PID
        )
        assert {r["dataset_id"] for r in stamped} == {PID}
        held = {r["load_id"]: (r["dataset_id"], r["investigation_id"]) for r in await conn.fetch(
            "SELECT load_id, dataset_id, investigation_id FROM held_rows")}  # fmt: skip
        assert held == {loads["first"]: (PID, PID), loads["composite"]: (None, BOTH_CASE)}
        assert await conn.fetchval("SELECT dataset_id FROM studio_recipes") == PID
        columns = {
            (r["table_name"], r["column_name"])
            for r in await conn.fetch(
                "SELECT table_name, column_name FROM information_schema.columns "
                "WHERE table_schema = current_schema()"
            )
        }
        assert (
            not {("studio_recipes", "schedule_case"), ("studio_external_owners", "case_id")}
            & columns
        ), "the case columns nothing needs are dropped"
        assert ("held_rows", "investigation_id") in columns, "kept: the composite's row needs it"
        # The composite's case is left whole: its run is still its own.
        assert (
            await conn.fetchval(
                "SELECT count(*) FROM recipe_runs WHERE investigation_id = $1", BOTH_CASE
            )
            == 1
        )
        rows = await _rows(conn)
        assert await _main([], dsn=dsn) == 1
        assert await _rows(conn) == rows, "a second run changes nothing"
    finally:
        await conn.close()
