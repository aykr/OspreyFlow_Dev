"""A restore brings a case's items back (Q4; spec 03 §4: PostgreSQL the record, Valkey the cache,
which a backup does not carry).

The deployment's backup dumps the Conduit's database whole (`harness/backup.py`,
`backup_postgres_all`: `pg_dump --clean --if-exists` of each database, excluding only the model
gateway's sealed tables). The record's two tables live in that database, so a restore carries them
with no step of its own; after it, the cache is empty and each case is rebuilt from the record.

What a mistake here would do, and the case that catches it (rule 12):

- the record opened on a database the backup does not dump, or the dump of the Conduit's database
  told to leave the record's tables or their rows out, red with the plant beside it in the shape the
  real call site builds (`_without_secrets`'s exclusions):
  `test_the_record_is_in_the_database_the_backup_dumps_whole`;
- the record's rows, carried as a plain dump carries data (`COPY`), not enough to rebuild a cold
  cache to the same ids and threshold: `test_the_records_rows_alone_rebuild_a_cold_cache`.

- a real `pg_dump` and `pg_restore` of the record not bringing a case back:
  `test_a_real_dump_and_restore_of_the_record_rebuild_a_cold_cache`. It runs where both tools are on
  the path. On a developer's machine without them it skips; in CI (`CI` set) their absence fails it,
  so the round trip cannot go silently unrun (the conductor's R152, rule 15):
  `test_in_ci_a_missing_pg_dump_fails_and_never_skips`.
"""

from __future__ import annotations

import asyncio
import contextlib
import io
import os
import shutil
import subprocess
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

import asyncpg
import pytest
from conduit_common.identity import new_id
from harness import backup
from schemas.domain import Subgraph
from services.api.config import PostgresConfig
from services.api.working_set.record import PostgresWorkingSetRecord
from services.api.working_set.wiring import recorded_working_store

from .fakes import FakeGraphPort, FakeWorkingSetStore
from .test_visible_link import SCHEME, edge, node

CORE = Path(__file__).resolve().parents[5] / "OspreyFlow_Core"
CASE = "c-wharf"
TABLES = ("working_set_items", "working_set_thresholds")
ENV = "POSTGRES_USER=osprey\nPOSTGRES_DB=ospreyflow\n"


def _drops_the_record(command: list[str]) -> list[str]:
    """The options of a `pg_dump` command that would leave the record's tables, or their rows, out:
    any table filter, any exclusion naming them, or a dump of the schema alone."""
    found = []
    for arg in command:
        if (
            arg in ("-t", "--table", "-s", "--schema-only", "-n", "--schema", "-N")
            or arg.startswith(("--table=", "--schema=", "--exclude-schema="))
            or arg.startswith(("--exclude-table", "-T"))
            and any(t in arg for t in TABLES)
        ):
            found.append(arg)
    return found


def _dumps_of_the_conduits_database(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> list[list[str]]:
    deployment = tmp_path / "deploy"
    deployment.mkdir(parents=True)
    (deployment / "compose.yaml").write_text("services: {}\n", encoding="utf-8")
    (deployment / "deployment.env").write_text(ENV, encoding="utf-8")
    seen: list[list[str]] = []

    def run(command: list[str], *, item: str, capture: bool = True) -> str:
        tail = command[command.index("postgres") + 1 :]
        if tail[:1] == ["pg_dumpall"]:
            return "CREATE ROLE osprey;\n"
        if tail[:1] == ["psql"]:
            return "ospreyflow\nsuperset\n"
        if tail[:1] == ["pg_dump"]:
            if tail[-1] == "ospreyflow":
                seen.append(tail)
            return "CREATE TABLE working_set_items ();\n"
        raise AssertionError(command)

    monkeypatch.setattr(backup, "_run", run)
    backup.backup_postgres_all(deployment / "compose.yaml", tmp_path / "set")
    return seen


def test_the_record_is_in_the_database_the_backup_dumps_whole(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    app = (CORE / "services/api/app.py").read_text(encoding="utf-8")
    assert "PostgresWorkingSetRecord.connect(config.postgres.dsn)" in app
    (dumped,) = _dumps_of_the_conduits_database(monkeypatch, tmp_path)
    assert _drops_the_record(dumped) == []
    # The plant (rule 15), where the real call site's exclusions come from.
    real = backup._without_secrets
    monkeypatch.setattr(
        backup,
        "_without_secrets",
        lambda database: [
            *real(database),
            "--exclude-table-data=public.working_set_items",
        ],
    )
    (planted,) = _dumps_of_the_conduits_database(monkeypatch, tmp_path / "planted")
    assert _drops_the_record(planted) == [
        "--exclude-table-data=public.working_set_items"
    ]


@contextlib.asynccontextmanager
async def _schema() -> AsyncIterator[tuple[str, str]]:
    base = PostgresConfig.from_env().dsn
    schema = f"wsrestore_{new_id().lower()}"
    admin = await asyncpg.connect(base)
    await admin.execute(f'CREATE SCHEMA "{schema}"')
    try:
        yield schema, f"{base}{'&' if '?' in base else '?'}search_path={schema}"
    finally:
        await admin.execute(f'DROP SCHEMA "{schema}" CASCADE')
        await admin.close()


async def _copy(source: str, target: str) -> None:
    """Each of the record's tables carried from one schema to the other as `COPY` text."""
    conn = await asyncpg.connect(PostgresConfig.from_env().dsn)
    try:
        for table in TABLES:
            buffer = io.BytesIO()
            await conn.copy_from_table(table, schema_name=source, output=buffer)
            buffer.seek(0)
            await conn.copy_to_table(table, schema_name=target, source=buffer)
    finally:
        await conn.close()


@pytest.mark.store
async def test_the_records_rows_alone_rebuild_a_cold_cache() -> None:
    nodes = [node("n-open"), node("n-near")]
    edges = [edge("e-near", "n-open", "n-near")]
    graph = FakeGraphPort(
        Subgraph(nodes=nodes, edges=edges), graph_nodes=nodes, graph_edges=edges
    )

    async def no_units() -> list[str]:
        return []

    def store(cache: Any, record: Any) -> Any:
        return recorded_working_store(
            cache, record, graph=graph, scheme=SCHEME, units=no_units, audit=None
        )

    async with _schema() as (old_schema, old_dsn), _schema() as (new_schema, new_dsn):
        old = await PostgresWorkingSetRecord.connect(old_dsn)
        try:
            written = store(FakeWorkingSetStore(), old)
            await written.add_nodes(CASE, nodes)
            await written.add_edges(CASE, edges)
            await written.set_threshold(CASE, 0.85)
            await written.add_nodes("c-other", [node("n-open")])
        finally:
            await old.close()
        # The new deployment: its record's tables made empty at start, then the rows restored.
        new = await PostgresWorkingSetRecord.connect(new_dsn)
        try:
            await _copy(old_schema, new_schema)
            cold = FakeWorkingSetStore()
            restored = store(cold, new)
            assert await restored.node_ids(CASE) == {"n-open", "n-near"}
            assert await restored.edge_ids(CASE) == {"e-near"}
            assert await restored.get_threshold(CASE) == 0.85
            assert await restored.node_ids("c-other") == {"n-open"}
            assert sorted(await restored.case_ids()) == ["c-other", CASE]
        finally:
            await new.close()


def _pg_tools() -> tuple[str, str]:
    """`pg_dump` and `pg_restore` from the path. Missing, the round trip skips on a developer's
    machine and fails in CI, where it must run (R152)."""
    dump, restore = shutil.which("pg_dump"), shutil.which("pg_restore")
    if dump and restore:
        return dump, restore
    said = "pg_dump and pg_restore are not on the path, so the record's dump and restore did not run"
    if os.environ.get("CI"):
        pytest.fail(f"{said}: in CI they must be (R152)")
    pytest.skip(said)


async def _tool(*command: str, given: bytes | None = None) -> bytes:
    """One run of a Postgres client tool, off the event loop: its standard output."""
    done = await asyncio.to_thread(
        subprocess.run, list(command), input=given, capture_output=True, check=True
    )
    return bytes(done.stdout)


def test_in_ci_a_missing_pg_dump_fails_and_never_skips(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setenv("PATH", str(tmp_path))  # a folder with neither tool
    monkeypatch.setenv("CI", "true")
    with pytest.raises(pytest.fail.Exception, match="in CI they must be"):
        _pg_tools()
    monkeypatch.delenv("CI")
    with pytest.raises(pytest.skip.Exception):
        _pg_tools()


@pytest.mark.store
async def test_a_real_dump_and_restore_of_the_record_rebuild_a_cold_cache() -> None:
    dump, restore = _pg_tools()
    base = PostgresConfig.from_env().dsn
    nodes = [node("n-open"), node("n-near")]
    edges = [edge("e-near", "n-open", "n-near")]
    graph = FakeGraphPort(
        Subgraph(nodes=nodes, edges=edges), graph_nodes=nodes, graph_edges=edges
    )

    async def no_units() -> list[str]:
        return []

    async with _schema() as (schema, dsn):
        record = await PostgresWorkingSetRecord.connect(dsn)
        try:
            written = recorded_working_store(
                FakeWorkingSetStore(),
                record,
                graph=graph,
                scheme=SCHEME,
                units=no_units,
                audit=None,
            )
            await written.add_nodes(CASE, nodes)
            await written.add_edges(CASE, edges)
            await written.set_threshold(CASE, 0.7)
        finally:
            await record.close()
        # The dump on its standard output and the restore from its input, so either tool may be a
        # wrapper that runs it in the database's own container.
        dumped = await _tool(
            dump, "--format=custom", f"--schema={schema}", f"--dbname={base}"
        )
        admin = await asyncpg.connect(base)
        try:
            await admin.execute(f'DROP SCHEMA "{schema}" CASCADE')
        finally:
            await admin.close()
        await _tool(restore, f"--dbname={base}", given=dumped)
        restored = await PostgresWorkingSetRecord.connect(dsn)
        try:
            cold = recorded_working_store(
                FakeWorkingSetStore(),
                restored,
                graph=graph,
                scheme=SCHEME,
                units=no_units,
                audit=None,
            )
            assert await cold.node_ids(CASE) == {"n-open", "n-near"}
            assert await cold.edge_ids(CASE) == {"e-near"}
            assert await cold.get_threshold(CASE) == 0.7
        finally:
            await restored.close()
