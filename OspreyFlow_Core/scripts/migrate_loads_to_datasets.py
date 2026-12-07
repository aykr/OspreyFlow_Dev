"""Moves what loading made through a case to that case's dataset, then drops the case columns
loading no longer reads (WP-DS item 3; `06_DECISIONS.md` ADR-140 Amendment 25, approved on 5
December 2026): "pipelines, runs, schedules and held rows made through a case move to that
case's dataset (its first, as the old reach chose). `schedule_case` is migrated, then dropped."

Run inside the deployment, where Postgres is reachable, dry run first:

    python -m scripts.migrate_loads_to_datasets --dry-run   # says what it would do
    python -m scripts.migrate_loads_to_datasets             # does it

**What moves.** A load carries no case: its run, its kept row keys and its held rows are keyed by
its dataset (the scope column, `investigation_id`, now names the dataset). Before WP-DS they were
keyed by the case they were loaded through. For each case found in a scope column, the dataset it
reads (a case reads one, its analyst layer kept apart: the dataset the old reach loaded into) is the
one its rows move to, in one transaction per case:

1. **The runs** (`recipe_runs`): the scope, the run's `dataset_id` where it had none, and each load
   record's own `investigation_id` (the run ledger's `load_records`), which the watermark, the
   revert's checks and the unreverted loads are read by.
2. **The kept and withdrawn row keys** (`loaded_row_keys`, `withdrawn_row_keys`), so a run in the
   dataset finds the rows its case had kept and loads none of them twice.
3. **The held rows** (`held_rows`): the scope, and the `dataset_id` the Load data routes read them
   by (Q1), where they had none. Until then such a row is seen by no one.

**Pipelines.** A pipeline with no dataset whose schedule or external owner was set in a case
(`studio_recipes.schedule_case`, `studio_external_owners.case_id`) is given that case's first
dataset, on every version: a scheduled run is scoped to the pipeline's dataset (decision 3) and a
pipeline naming none is refused in words.

**What is left, in words, never guessed.** A case whose first dataset is a composite (a load into a
composite is refused: ADR-099 Amendment 15), a case reading no dataset, and a scope value that is
neither a case nor a dataset are left whole and reported. So is a case whose kept keys would meet
another's under the dataset (two cases loading the same pipeline's rows into one dataset): moving
one would refuse on the key, moving neither keeps the rows loaded once each. A second run, once the
case reads a source, moves it.

**Then the columns are dropped,** each only when nothing it holds is still needed: `schedule_case`
and `studio_external_owners.case_id` once every pipeline they name has a dataset, and
`held_rows.investigation_id` once every held row has one. The scope column of the runs and keys
stays: it is the dataset now.

**Not moved: the analytics events.** A load's events before WP-DS carry the case's scope. A case's
reads of events take its own scope and its datasets' (`services/api/event_scope.py`), so they are
still counted in it; the analytics stores (DuckDB, ClickHouse) are not touched here.

**The dry run writes nothing by construction.** It opens no store (a store's `connect` adds
columns and tables), reads with plain `SELECT`s (`snapshot`), and every write the plan makes goes
through `Recorded`, which records it and makes nothing. Each case moves in one transaction, the
case's rows read again inside it: a load made through the case since the snapshot is moved with it,
and a key met since (a unique violation) rolls the case back, reported, for the next run. A second
run finds nothing keyed by a case and no column to drop, and changes nothing.
"""

from __future__ import annotations

import argparse
import asyncio
from collections.abc import Sequence
from dataclasses import dataclass, field
from typing import Any, Protocol

import asyncpg
from services.api.config import PostgresConfig

#: The tables keyed by a load's scope, with the column that keys them.
SCOPED = ("recipe_runs", "loaded_row_keys", "withdrawn_row_keys", "held_rows")
#: The key tables, whose primary key (recipe_id, investigation_id, row_key) a move could meet.
KEYED = ("loaded_row_keys", "withdrawn_row_keys")
#: The case columns loading no longer reads, dropped once nothing in them is needed.
CASE_COLUMNS = (
    ("studio_recipes", "schedule_case"),
    ("studio_external_owners", "case_id"),
    ("held_rows", "investigation_id"),
)


@dataclass(frozen=True)
class Move:
    """A case whose loading rows move to its first dataset."""

    case: str
    dataset: str


@dataclass(frozen=True)
class Snapshot:
    """What the migration reads before it writes."""

    #: Every value in a scope column (or a load record's), with how many rows carry it.
    scopes: dict[str, int]
    #: Each case's first dataset that is not its layer, and that dataset's kind.
    first_dataset: dict[str, tuple[str, str]]
    #: Every dataset id.
    datasets: frozenset[str]
    #: (table, column) of the columns present in the schema.
    columns: frozenset[tuple[str, str]]
    #: Each pipeline with a version naming no dataset, with the case its schedule or its external
    #: owner was set in (None when neither names one).
    pipelines: dict[str, str | None] = field(default_factory=dict)
    #: For each case, how many of its kept keys would meet a key already under its dataset, or
    #: under another case moving to the same dataset.
    meets: dict[str, int] = field(default_factory=dict)


@dataclass
class Plan:
    moves: list[Move] = field(default_factory=list)
    #: (pipeline id, dataset id).
    pipelines: list[tuple[str, str]] = field(default_factory=list)
    #: Each value, pipeline or column left, with why, in words.
    left: list[str] = field(default_factory=list)


@dataclass
class Report:
    plan: Plan
    moved: list[Move] = field(default_factory=list)
    dropped: list[str] = field(default_factory=list)
    #: Every write made (or, in a dry run, that would be made), in order.
    writes: list[str] = field(default_factory=list)
    left: list[str] = field(default_factory=list)


def plan(snap: Snapshot) -> Plan:
    """Which case moves to which dataset, and what is left and why. Pure: read from `snap` alone."""
    out = Plan()
    targets: dict[str, list[str]] = {}
    for value in sorted(snap.scopes):
        if value in snap.datasets:
            continue  # already a dataset's: a load since WP-DS
        first = snap.first_dataset.get(value)
        if first is None:
            out.left.append(
                f"{snap.scopes[value]} row(s) under {value!r}, which is neither a case reading a "
                "dataset nor a dataset: left as they are"
            )
            continue
        dataset, kind = first
        if kind == "composite":
            out.left.append(
                f"case {value!r} reads the composite {dataset!r}, which is never loaded into: its "
                f"{snap.scopes[value]} row(s) are left until the case reads a source dataset"
            )
            continue
        if snap.meets.get(value, 0):
            out.left.append(
                f"case {value!r}: {snap.meets[value]} kept row key(s) would meet another's under "
                f"{dataset!r}: left, so no row is lost or loaded twice"
            )
            continue
        out.moves.append(Move(value, dataset))
        targets.setdefault(dataset, []).append(value)
    for pipeline, case in sorted(snap.pipelines.items()):
        first = snap.first_dataset.get(case) if case is not None else None
        if first is None or first[1] == "composite":
            why = "names no case" if case is None else f"was set in {case!r}, which reads no source"
            out.left.append(f"pipeline {pipeline!r} has no dataset and {why}: give it one")
            continue
        out.pipelines.append((pipeline, first[0]))
    return out


class Writer(Protocol):
    async def write(self, said: str, sql: str, *args: Any) -> None: ...


class Recorded:
    """A dry run's writer: records what it would write and writes nothing."""

    def __init__(self, writes: list[str]) -> None:
        self._writes = writes

    async def write(self, said: str, sql: str, *args: Any) -> None:
        self._writes.append(said)


class Written:
    """A real run's writer, on one connection inside the case's transaction."""

    def __init__(self, conn: asyncpg.Connection, writes: list[str]) -> None:
        self._conn = conn
        self._writes = writes

    async def write(self, said: str, sql: str, *args: Any) -> None:
        await self._conn.execute(sql, *args)
        self._writes.append(said)


async def _columns(conn: asyncpg.Connection) -> frozenset[tuple[str, str]]:
    rows = await conn.fetch(
        "SELECT table_name, column_name FROM information_schema.columns "
        "WHERE table_schema = current_schema()"
    )
    return frozenset((r["table_name"], r["column_name"]) for r in rows)


async def snapshot(conn: asyncpg.Connection) -> Snapshot:
    """Plain `SELECT`s only: the dry run opens nothing that writes."""
    columns = await _columns(conn)
    scopes: dict[str, int] = {}
    for table in SCOPED:
        if (table, "investigation_id") not in columns:
            continue
        for row in await conn.fetch(
            f"SELECT investigation_id AS v, count(*) AS n FROM {table} "  # noqa: S608 - a fixed name
            "WHERE investigation_id IS NOT NULL GROUP BY investigation_id"
        ):
            scopes[row["v"]] = scopes.get(row["v"], 0) + int(row["n"])
    if ("recipe_runs", "load_records") in columns:
        for row in await conn.fetch(
            "SELECT rec->>'investigation_id' AS v, count(*) AS n FROM recipe_runs, "
            "jsonb_array_elements(load_records) AS rec WHERE load_records IS NOT NULL "
            "AND rec->>'investigation_id' IS NOT NULL GROUP BY 1"
        ):
            scopes[row["v"]] = scopes.get(row["v"], 0) + int(row["n"])
    datasets: frozenset[str] = frozenset()
    first: dict[str, tuple[str, str]] = {}
    if ("datasets", "id") in columns and ("investigation_datasets", "investigation_id") in columns:
        datasets = frozenset(r["id"] for r in await conn.fetch("SELECT id FROM datasets"))
        # A case reads one dataset (`investigation_datasets_one_per_case`), its layer kept apart
        # (`datasets.layer_of`); the layer is left out as `ids_of_case` leaves it.
        for row in await conn.fetch(
            "SELECT DISTINCT ON (c.investigation_id) c.investigation_id AS case_id, "
            "d.id AS dataset_id, d.kind FROM investigation_datasets c "
            "JOIN datasets d ON d.id = c.dataset_id WHERE d.kind <> 'analyst_layer' "
            "ORDER BY c.investigation_id, c.position"
        ):
            first[row["case_id"]] = (row["dataset_id"], row["kind"])
    pipelines: dict[str, str | None] = {}
    if ("studio_recipes", "dataset_id") in columns:
        scheduled = ("studio_recipes", "schedule_case") in columns
        owned = ("studio_external_owners", "case_id") in columns
        case_of = " , ".join(
            [
                *(["max(r.schedule_case)"] if scheduled else []),
                *(["max(o.case_id)"] if owned else []),
            ]
        )
        case_expr = f"COALESCE({case_of})" if case_of else "NULL"
        join = " LEFT JOIN studio_external_owners o ON o.recipe_id = r.recipe_id" if owned else ""
        for row in await conn.fetch(
            f"SELECT r.recipe_id, {case_expr} AS case_id FROM studio_recipes r{join} "  # noqa: S608
            "GROUP BY r.recipe_id HAVING bool_or(r.dataset_id IS NULL)"
        ):
            pipelines[row["recipe_id"]] = row["case_id"]
    snap = Snapshot(scopes, first, datasets, columns, pipelines)
    return Snapshot(scopes, first, datasets, columns, pipelines, await _meets(conn, snap))


async def _meets(conn: asyncpg.Connection, snap: Snapshot) -> dict[str, int]:
    """For each case, its kept keys another key would meet under its dataset: one already there, or
    another case's moving there too."""
    bound: dict[str, list[str]] = {}
    for value in snap.scopes:
        first = snap.first_dataset.get(value)
        if value not in snap.datasets and first is not None:
            bound.setdefault(first[0], []).append(value)
    meets: dict[str, int] = {}
    for dataset, cases in bound.items():
        for case in cases:
            others = [dataset, *(c for c in cases if c != case)]
            total = 0
            for table in KEYED:
                if (table, "investigation_id") not in snap.columns:
                    continue
                total += int(
                    await conn.fetchval(
                        f"SELECT count(*) FROM {table} a JOIN {table} b "  # noqa: S608 - fixed
                        "USING (recipe_id, row_key) WHERE a.investigation_id = $1 "
                        "AND b.investigation_id = ANY($2::text[])",
                        case,
                        others,
                    )
                )
            if total:
                meets[case] = total
    return meets


async def move_case(move: Move, columns: frozenset[tuple[str, str]], writer: Writer) -> None:
    """One case's runs, load records, kept and withdrawn keys and held rows, to its dataset."""
    case, dataset = move.case, move.dataset
    if ("recipe_runs", "investigation_id") in columns:
        stamp = ", dataset_id = COALESCE(dataset_id, $2)" if (
            "recipe_runs", "dataset_id") in columns else ""  # fmt: skip
        await writer.write(
            f"runs of {case} into {dataset}",
            f"UPDATE recipe_runs SET investigation_id = $2{stamp} WHERE investigation_id = $1",
            case,
            dataset,
        )
    if ("recipe_runs", "load_records") in columns:
        await writer.write(
            f"load records of {case} into {dataset}",
            "UPDATE recipe_runs SET load_records = ("
            "SELECT jsonb_agg(CASE WHEN rec->>'investigation_id' = $1 "
            "THEN jsonb_set(rec, '{investigation_id}', to_jsonb($2::text)) ELSE rec END "
            "ORDER BY ord) FROM jsonb_array_elements(load_records) WITH ORDINALITY AS t(rec, ord)) "
            "WHERE load_records IS NOT NULL AND jsonb_typeof(load_records) = 'array' "
            "AND load_records @> "
            "jsonb_build_array(jsonb_build_object('investigation_id', $1::text))",
            case,
            dataset,
        )
    for table in KEYED:
        if (table, "investigation_id") in columns:
            await writer.write(
                f"{table} of {case} into {dataset}",
                f"UPDATE {table} SET investigation_id = $2 WHERE investigation_id = $1",  # noqa: S608
                case,
                dataset,
            )
    if ("held_rows", "investigation_id") in columns:
        await writer.write(
            f"held rows of {case} into {dataset}",
            "UPDATE held_rows SET investigation_id = $2, dataset_id = COALESCE(dataset_id, $2) "
            "WHERE investigation_id = $1",
            case,
            dataset,
        )


async def _drop_when_done(conn: asyncpg.Connection | None, report: Report, write: bool) -> None:
    """Each case column, dropped once nothing in it is needed; said, with why, when it is kept."""
    columns = await _columns(conn) if conn is not None else frozenset()
    checks = {
        ("studio_recipes", "schedule_case"): (
            "SELECT count(*) FROM studio_recipes WHERE schedule_case IS NOT NULL "
            "AND dataset_id IS NULL"
        ),
        ("studio_external_owners", "case_id"): (
            "SELECT count(*) FROM studio_external_owners o JOIN studio_recipes r "
            "USING (recipe_id) WHERE o.case_id IS NOT NULL AND r.dataset_id IS NULL"
        ),
        ("held_rows", "investigation_id"): (
            "SELECT count(*) FROM held_rows WHERE dataset_id IS NULL"
        ),
    }
    for table, column in CASE_COLUMNS:
        if conn is None or (table, column) not in columns:
            continue
        waiting = int(await conn.fetchval(checks[(table, column)]))
        if waiting:
            report.left.append(
                f"{table}.{column} kept: {waiting} row(s) still need it (they have no dataset)"
            )
            continue
        said = f"drop {table}.{column}"
        if write:
            await conn.execute(f"ALTER TABLE {table} DROP COLUMN {column}")
            report.dropped.append(f"{table}.{column}")
        report.writes.append(said)


async def migrate(snap: Snapshot, *, conn: asyncpg.Connection | None, write: bool) -> Report:
    """Every case moved, each in its own transaction on a real run; recorded on a dry run. Then the
    pipelines given a dataset, then the case columns dropped (`_drop_when_done`)."""
    report = Report(plan(snap))
    report.left.extend(report.plan.left)
    for move in report.plan.moves:
        if not write:
            await move_case(move, snap.columns, Recorded(report.writes))
            report.moved.append(move)
            continue
        assert conn is not None
        try:
            async with conn.transaction():
                await move_case(move, snap.columns, Written(conn, report.writes))
        except asyncpg.UniqueViolationError:
            report.left.append(
                f"case {move.case!r}: a key met another's under {move.dataset!r} since the "
                "snapshot; nothing of it moved. Run again."
            )
            continue
        report.moved.append(move)
    # Outside a case's transaction, each statement its own.
    writer: Writer = Written(conn, report.writes) if write and conn else Recorded(report.writes)
    if ("held_rows", "investigation_id") in snap.columns and any(
        value in snap.datasets for value in snap.scopes
    ):
        # A row held since a load's scope became its dataset (before the routes read `dataset_id`)
        # names the dataset in its scope alone.
        await writer.write(
            "held rows keyed by their dataset given it",
            "UPDATE held_rows h SET dataset_id = h.investigation_id FROM datasets d "
            "WHERE h.dataset_id IS NULL AND d.id = h.investigation_id",
        )
    for pipeline, dataset in report.plan.pipelines:
        await writer.write(
            f"pipeline {pipeline} into {dataset}",
            "UPDATE studio_recipes SET dataset_id = $2 WHERE recipe_id = $1 AND dataset_id IS NULL",
            pipeline,
            dataset,
        )
    if write:
        await _drop_when_done(conn, report, write)
    else:
        for table, column in CASE_COLUMNS:
            if (table, column) in snap.columns:
                report.writes.append(f"drop {table}.{column}, once nothing in it is needed")
    return report


def _parse(argv: Sequence[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    parser.add_argument(
        "--dry-run", action="store_true", help="say what it would do; write nothing"
    )
    return parser.parse_args(argv)


async def _main(argv: Sequence[str] | None = None, *, dsn: str | None = None) -> int:
    args = _parse(argv)
    write = not args.dry_run
    print("Dry run: nothing will be written." if not write else "Moving loading to the datasets.")
    conn = await asyncpg.connect(dsn or PostgresConfig.from_env().dsn)
    try:
        snap = await snapshot(conn)
        report = await migrate(snap, conn=conn if write else None, write=write)
    finally:
        await conn.close()
    for move in report.moved:
        print(f"  case {move.case} -> dataset {move.dataset}")
    for line in report.left:
        print(f"  left: {line}")
    for column in report.dropped:
        print(f"  dropped {column}")
    print(
        f"{len(report.moved)} case(s) {'moved' if write else 'to move'}, "
        f"{len(report.plan.pipelines)} pipeline(s) given a dataset, {len(report.left)} left; "
        f"{len(report.writes)} write(s) {'made' if write else 'that would be made'}."
    )
    print("Done." if write else "Dry run finished: nothing was written.")
    return 1 if report.left else 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(_main()))
