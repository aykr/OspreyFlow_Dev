"""A case's saved results (FS3; the owner's rulings R96, "computed results kept only when saved,
with their inputs", and R97 Decision 3, a brief's trend or pattern becomes a saved result a dossier
cites).

A saved result is what an analysis found, kept with what was asked: a "How are these connected?"
answer (`connections`), a query's matches (`query`) or a trend's figures (`trend`). Metrics and a
report canvas's blocks join as their tasks land (FC2, FS6).

**Read and frozen in the Conduit, as the person saving it** (`saved_result_service.py`), never taken
from a request, as a pack's items are. **Never changed**: the store has no update and no delete,
and an id is saved once. "Run it again" saves a new one.

**Rule 3, decided in the store's query** (`viewable_handlings_sql`): a result rests on the handlings
of everything it holds (each node and link of an answer, each event a trend counted), and a reader
is given it only when they may view every one. The service reads each node it holds again through
the graph as the reader, as its second line. A dossier citing a result copies those handlings into
its entry, so the dossier's own rule (`dossiers.py`) covers it too.

**What the second line does not cover (the FS3 review, S3), said plainly.**
- **Links.** Only a result's nodes are read again. `GraphPort` has no `get_edge` (a known gap), so
  a link reclassified upwards since the save is caught only by the handling it was saved with.
- **A trend's events.** A trend keeps no nodes, so it has no second line at all: an event
  reclassified upwards after the save stays counted in that saved result, for good, even for a
  reader below its new level; a new save of the trend counts as the saver now may. Rechecking
  needs a count of the trend's own fixed window as the reader, and the trend's function counts
  back from now; that recount is a follow-up, not built.
"""

from __future__ import annotations

import asyncio
import json
from datetime import datetime
from typing import Any, Literal, Protocol

import asyncpg
from pydantic import BaseModel, Field

from ontology.handling import HandlingScheme
from schemas.domain import Handling, Principal

from .dossiers import StoredEntry, entry_viewable
from .handling_sql import viewable_handlings_sql

ResultKind = Literal["connections", "query", "trend"]

_BOOTSTRAP_SQL = """
CREATE TABLE IF NOT EXISTS saved_results (
    id TEXT PRIMARY KEY,
    investigation_id TEXT NOT NULL,
    result JSONB NOT NULL,
    saved_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS saved_results_investigation_id_idx ON saved_results (investigation_id);
"""


class SavedResult(BaseModel):
    id: str
    investigation_id: str
    kind: ResultKind
    #: What was asked, in words, as its saver read it ("How are these connected? Vance, Ryan to
    #: Pryce, Jamie").
    title: str
    #: What was found, in words ("4 steps: through Wing F and Okafor, Lee").
    summary: str
    #: What was asked, as the analysis took it (a `ConnectionsRequest`, a `PatternQuery`, a
    #: trend's id).
    inputs: dict[str, Any]
    #: What was found, as the analysis answered it then.
    found: dict[str, Any]
    #: The graph's nodes it holds, read again as the reader at every read.
    node_ids: list[str] = Field(default_factory=list)
    #: What it rests on: never on the wire.
    handlings: list[Handling] = Field(default_factory=list)
    saved_by: str
    saved_at: datetime


def result_viewable(result: SavedResult, reader: Principal, scheme: HandlingScheme) -> bool:
    """The Python rule, the store query's second line: `dossiers.entry_viewable`'s, over the
    result's handlings."""
    entry = StoredEntry(
        id=result.id, kind="result", side="for", ref=result.id, handlings=result.handlings
    )
    return entry_viewable(entry, reader, scheme)


class SavedResultStorage(Protocol):
    async def save(self, result: SavedResult) -> None:
        """Keeps it; `ValueError` for an id already saved (a result is never changed)."""
        ...

    async def get(self, case_id: str, result_id: str) -> SavedResult | None:
        """The raw record in this case, with no access check: for the service's own use."""
        ...

    async def readable(
        self, case_id: str, reader: Principal, scheme: HandlingScheme
    ) -> list[SavedResult]: ...

    async def readable_one(
        self, case_id: str, result_id: str, reader: Principal, scheme: HandlingScheme
    ) -> SavedResult | None: ...


class InMemorySavedResults:
    """What `SavedResultStore` does, minus the database (rule 15)."""

    def __init__(self) -> None:
        self.rows: dict[str, SavedResult] = {}
        self._lock = asyncio.Lock()

    async def save(self, result: SavedResult) -> None:
        async with self._lock:
            if result.id in self.rows:
                raise ValueError(f"result {result.id} is already saved")
            self.rows[result.id] = result

    async def get(self, case_id: str, result_id: str) -> SavedResult | None:
        found = self.rows.get(result_id)
        return found if found is not None and found.investigation_id == case_id else None

    async def readable(
        self, case_id: str, reader: Principal, scheme: HandlingScheme
    ) -> list[SavedResult]:
        mine = [
            r
            for r in self.rows.values()
            if r.investigation_id == case_id and result_viewable(r, reader, scheme)
        ]
        return sorted(mine, key=lambda r: (r.saved_at, r.id))

    async def readable_one(
        self, case_id: str, result_id: str, reader: Principal, scheme: HandlingScheme
    ) -> SavedResult | None:
        found = await self.get(case_id, result_id)
        return found if found is not None and result_viewable(found, reader, scheme) else None


class SavedResultStore:
    """Postgres. One row per result, the whole result as JSON; read only through the reader's
    handlings."""

    def __init__(self, pool: asyncpg.Pool) -> None:
        self._pool = pool

    @classmethod
    async def connect(cls, dsn: str) -> SavedResultStore:
        pool = await asyncpg.create_pool(dsn=dsn, min_size=1, max_size=5)
        async with pool.acquire() as conn, conn.transaction():
            await conn.execute("SELECT pg_advisory_xact_lock(96097)")
            await conn.execute(_BOOTSTRAP_SQL)
        return cls(pool)

    async def close(self) -> None:
        await self._pool.close()

    async def save(self, result: SavedResult) -> None:
        async with self._pool.acquire() as conn:
            made = await conn.fetchval(
                "INSERT INTO saved_results (id, investigation_id, result, saved_at) "
                "VALUES ($1, $2, $3, $4) "
                "ON CONFLICT (id) DO NOTHING RETURNING id",
                result.id,
                result.investigation_id,
                result.model_dump_json(),
                result.saved_at,
            )
        if made is None:
            raise ValueError(f"result {result.id} is already saved")

    async def get(self, case_id: str, result_id: str) -> SavedResult | None:
        async with self._pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT result FROM saved_results WHERE id = $1 AND investigation_id = $2",
                result_id,
                case_id,
            )
        return SavedResult.model_validate(json.loads(row["result"])) if row else None

    async def readable(
        self, case_id: str, reader: Principal, scheme: HandlingScheme
    ) -> list[SavedResult]:
        viewable, params = viewable_handlings_sql("result->'handlings'", reader, scheme, 2)
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT result FROM saved_results "
                f"WHERE investigation_id = $1 AND {viewable} ORDER BY saved_at, id",
                case_id,
                *params,
            )
        return [SavedResult.model_validate(json.loads(r["result"])) for r in rows]

    async def readable_one(
        self, case_id: str, result_id: str, reader: Principal, scheme: HandlingScheme
    ) -> SavedResult | None:
        viewable, params = viewable_handlings_sql("result->'handlings'", reader, scheme, 3)
        async with self._pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT result FROM saved_results "
                f"WHERE id = $1 AND investigation_id = $2 AND {viewable}",
                result_id,
                case_id,
                *params,
            )
        return SavedResult.model_validate(json.loads(row["result"])) if row else None


__all__ = [
    "InMemorySavedResults",
    "ResultKind",
    "SavedResult",
    "SavedResultStorage",
    "SavedResultStore",
    "result_viewable",
]
