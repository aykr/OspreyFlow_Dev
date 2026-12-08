"""The working set's durable record (Q4; the owner's word of 7 December 2026, 05:45; spec 03 §4):
which nodes and links each case holds, and its match threshold, kept in PostgreSQL. Valkey
(`ValkeyWorkingSetStore`) is their cache: every write to a case's set writes this record first, and
a cache that holds nothing for a case this record holds is rebuilt from it. Postgres's own backup
carries these tables, so a restore brings a case's items back.

**Ids alone (rule 3).** The record holds no body, no handling and no name: what a case holds, never
what anything is. Reads stay on the cache, filtered by each reader's projection as today; nothing
here is handed to a person.

`tests/services/api/working_set/test_working_set_record.py` is the contract both records run.
"""

from __future__ import annotations

from collections.abc import Iterable
from typing import Literal, Protocol

import asyncpg

Kind = Literal["node", "edge"]
_KINDS: tuple[Kind, ...] = ("node", "edge")


def _kind(kind: str) -> Kind:
    if kind not in _KINDS:
        raise ValueError(f"a working set's record holds a node or edge, not {kind!r}")
    return kind


class WorkingSetRecord(Protocol):
    async def add(self, case_id: str, kind: Kind, ids: Iterable[str]) -> None: ...
    async def remove(self, case_id: str, kind: Kind, ids: Iterable[str]) -> None: ...
    async def ids(self, case_id: str) -> tuple[set[str], set[str]]:
        """The case's node ids and edge ids."""
        ...

    async def clear(self, case_id: str) -> None: ...
    async def set_threshold(self, case_id: str, tau: float) -> None: ...
    async def threshold(self, case_id: str) -> float | None: ...
    async def case_ids(self) -> list[str]:
        """Every case holding an id or a threshold."""
        ...

    async def adopt(
        self, case_id: str, node_ids: Iterable[str], edge_ids: Iterable[str], tau: float | None
    ) -> bool:
        """Once per case, in one step: what a cache already held for it (an older Conduit's, from
        before the record), its ids and its threshold where the record has none. `False`, and
        nothing written, when the case was adopted before. Every write's check adopts first, so a
        remove is always after the adoption and is never undone by it (the C2 review's S3)."""
        ...


class InMemoryWorkingSetRecord:
    """The record in memory, for the service's tests: the same contract as the Postgres one."""

    def __init__(self) -> None:
        self._ids: dict[str, dict[Kind, set[str]]] = {}
        self._tau: dict[str, float] = {}
        self._adopted: set[str] = set()

    async def add(self, case_id: str, kind: Kind, ids: Iterable[str]) -> None:
        held = self._ids.setdefault(case_id, {"node": set(), "edge": set()})[_kind(kind)]
        held.update(ids)

    async def remove(self, case_id: str, kind: Kind, ids: Iterable[str]) -> None:
        kind = _kind(kind)
        held = self._ids.get(case_id)
        if held is not None:
            held[kind].difference_update(ids)

    async def ids(self, case_id: str) -> tuple[set[str], set[str]]:
        held = self._ids.get(case_id, {"node": set(), "edge": set()})
        return set(held["node"]), set(held["edge"])

    async def clear(self, case_id: str) -> None:
        self._ids.pop(case_id, None)
        self._tau.pop(case_id, None)

    async def set_threshold(self, case_id: str, tau: float) -> None:
        self._tau[case_id] = tau

    async def threshold(self, case_id: str) -> float | None:
        return self._tau.get(case_id)

    async def case_ids(self) -> list[str]:
        holding = {c for c, held in self._ids.items() if held["node"] or held["edge"]}
        return sorted(holding | set(self._tau))

    async def adopt(
        self, case_id: str, node_ids: Iterable[str], edge_ids: Iterable[str], tau: float | None
    ) -> bool:
        # The marker last, as in the Postgres record's one transaction: an adoption that fails to
        # write is not one, and the start's next try adopts the case.
        if case_id in self._adopted:
            return False
        await self.add(case_id, "node", node_ids)
        await self.add(case_id, "edge", edge_ids)
        if tau is not None and case_id not in self._tau:
            self._tau[case_id] = tau
        self._adopted.add(case_id)
        return True


_BOOTSTRAP_SQL = """
CREATE TABLE IF NOT EXISTS working_set_items (
    case_id TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('node', 'edge')),
    item_id TEXT NOT NULL,
    added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (case_id, kind, item_id)
);
CREATE TABLE IF NOT EXISTS working_set_thresholds (
    case_id TEXT PRIMARY KEY,
    tau DOUBLE PRECISION NOT NULL
);
CREATE TABLE IF NOT EXISTS working_set_cases (
    case_id TEXT PRIMARY KEY,
    adopted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
"""


class PostgresWorkingSetRecord:
    """The record in PostgreSQL: one row per id a case holds, one per case's threshold."""

    def __init__(self, pool: asyncpg.Pool) -> None:
        self._pool = pool

    @classmethod
    async def connect(cls, dsn: str) -> PostgresWorkingSetRecord:
        pool = await asyncpg.create_pool(dsn=dsn, min_size=1, max_size=4)
        async with pool.acquire() as conn, conn.transaction():
            await conn.execute("SELECT pg_advisory_xact_lock(94095)")
            await conn.execute(_BOOTSTRAP_SQL)
        return cls(pool)

    async def close(self) -> None:
        await self._pool.close()

    async def add(self, case_id: str, kind: Kind, ids: Iterable[str]) -> None:
        kind = _kind(kind)
        wanted = sorted(set(ids))
        if not wanted:
            return
        async with self._pool.acquire() as conn:
            await conn.execute(
                "INSERT INTO working_set_items (case_id, kind, item_id) "
                "SELECT $1, $2, unnest($3::text[]) ON CONFLICT DO NOTHING",
                case_id,
                kind,
                wanted,
            )

    async def remove(self, case_id: str, kind: Kind, ids: Iterable[str]) -> None:
        kind = _kind(kind)
        gone = sorted(set(ids))
        if not gone:
            return
        async with self._pool.acquire() as conn:
            await conn.execute(
                "DELETE FROM working_set_items "
                "WHERE case_id = $1 AND kind = $2 AND item_id = ANY($3::text[])",
                case_id,
                kind,
                gone,
            )

    async def ids(self, case_id: str) -> tuple[set[str], set[str]]:
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT kind, item_id FROM working_set_items WHERE case_id = $1", case_id
            )
        nodes = {r["item_id"] for r in rows if r["kind"] == "node"}
        edges = {r["item_id"] for r in rows if r["kind"] == "edge"}
        return nodes, edges

    async def clear(self, case_id: str) -> None:
        async with self._pool.acquire() as conn, conn.transaction():
            await conn.execute("DELETE FROM working_set_items WHERE case_id = $1", case_id)
            await conn.execute("DELETE FROM working_set_thresholds WHERE case_id = $1", case_id)

    async def set_threshold(self, case_id: str, tau: float) -> None:
        async with self._pool.acquire() as conn:
            await conn.execute(
                "INSERT INTO working_set_thresholds (case_id, tau) VALUES ($1, $2) "
                "ON CONFLICT (case_id) DO UPDATE SET tau = EXCLUDED.tau",
                case_id,
                tau,
            )

    async def threshold(self, case_id: str) -> float | None:
        async with self._pool.acquire() as conn:
            tau = await conn.fetchval(
                "SELECT tau FROM working_set_thresholds WHERE case_id = $1", case_id
            )
        return None if tau is None else float(tau)

    async def case_ids(self) -> list[str]:
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT case_id FROM working_set_items "
                "UNION SELECT case_id FROM working_set_thresholds"
            )
        return sorted(r["case_id"] for r in rows)

    async def adopt(
        self, case_id: str, node_ids: Iterable[str], edge_ids: Iterable[str], tau: float | None
    ) -> bool:
        # The marker row and the ids in one transaction: a second adoption of the same case waits on
        # the first's row until it commits, then finds it and writes nothing.
        async with self._pool.acquire() as conn, conn.transaction():
            won = await conn.fetchval(
                "INSERT INTO working_set_cases (case_id) VALUES ($1) "
                "ON CONFLICT DO NOTHING RETURNING case_id",
                case_id,
            )
            if won is None:
                return False
            for kind, ids in (("node", node_ids), ("edge", edge_ids)):
                wanted = sorted(set(ids))
                if wanted:
                    await conn.execute(
                        "INSERT INTO working_set_items (case_id, kind, item_id) "
                        "SELECT $1, $2, unnest($3::text[]) ON CONFLICT DO NOTHING",
                        case_id,
                        kind,
                        wanted,
                    )
            if tau is not None:
                await conn.execute(
                    "INSERT INTO working_set_thresholds (case_id, tau) VALUES ($1, $2) "
                    "ON CONFLICT (case_id) DO NOTHING",
                    case_id,
                    tau,
                )
        return True


__all__ = [
    "InMemoryWorkingSetRecord",
    "Kind",
    "PostgresWorkingSetRecord",
    "WorkingSetRecord",
]
