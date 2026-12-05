"""The menu's order (0.7.5 lane B2, FC13; the owner's ruling R101: "Admin sets the order of the
menu, never the names"): the four places in the order everyone sees them, set in Admin › Menu
behind Administer system, and given to every person with their rights (`GET /v1/me/rights`'s
`place_order`). Help is always last and is not stored.

R101 also retired Admin › Places and views (R27, the security batch's S4): "Menu is the roles'
rights shown place by place, one source of truth, not a separate show/hide". Its routes and page
are gone; its table, `places_hidden`, is still made so a deployment's rows are kept as they were,
and nothing reads it.

Only a kept order is stored, one row per place; a fresh deployment's order is `PLACE_ORDER`. A
change replaces the whole order and writes its audit row in the same transaction
(`AuditWriter.record(conn=...)`), so no change stands without its record.
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Protocol

import asyncpg

from schemas.domain import Principal

#: Admin › Menu's order (0.7.5 lane B2, FC13; R101: "order but not names"): the four places, as a
#: fresh deployment shows them. Help is always last and is not one of them.
PLACE_ORDER: tuple[str, ...] = ("glass", "ingest", "rules", "admin")

_BOOTSTRAP_SQL = """
CREATE TABLE IF NOT EXISTS places_hidden (
    id TEXT PRIMARY KEY,
    hidden_by TEXT NOT NULL,
    hidden_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS places_order (
    position INTEGER PRIMARY KEY,
    id TEXT NOT NULL UNIQUE,
    ordered_by TEXT NOT NULL,
    ordered_at TIMESTAMPTZ NOT NULL
);
"""


class _Audit(Protocol):
    async def record(
        self,
        *,
        principal: Principal,
        action: str,
        resolved_query: dict[str, object],
        result_cardinality: int,
        conn: asyncpg.Connection | None = None,
    ) -> None: ...


class UnknownOrderError(Exception):
    """An order that is not the four places, each once."""


def checked_order(order: Sequence[str]) -> list[str]:
    """The menu's order, or the refusal: exactly the four places, each once (Help is never one of
    them).
    """
    if len(order) != len(PLACE_ORDER) or sorted(order) != sorted(PLACE_ORDER):
        raise UnknownOrderError(", ".join(order))
    return list(order)


class PlacesShownStore:
    def __init__(self, pool: asyncpg.Pool) -> None:
        self._pool = pool

    @classmethod
    async def connect(cls, dsn: str) -> PlacesShownStore:
        # One connection: a rare, administrator's write and its read (the Conduit's pool ceiling,
        # `harness/profiles.py` `CONDUIT_POOL_CEILING`).
        pool = await asyncpg.create_pool(dsn=dsn, min_size=1, max_size=1)
        async with pool.acquire() as conn:
            await conn.execute(_BOOTSTRAP_SQL)
        return cls(pool)

    async def close(self) -> None:
        await self._pool.close()

    async def order(self) -> list[str] | None:
        """The menu's order as kept, or None where none is (the default, `PLACE_ORDER`)."""
        async with self._pool.acquire() as conn:
            rows = await conn.fetch("SELECT id FROM places_order ORDER BY position")
        held = [r["id"] for r in rows]
        try:
            return checked_order(held) if held else None
        except UnknownOrderError:
            # A table edited by hand: the default, never a menu missing a place.
            return None

    async def set_order(
        self, order: Sequence[str], principal: Principal, audit: _Audit
    ) -> list[str]:
        """Replaces the menu's order (refused whole by `checked_order` first) and audits it with
        the order before, in one
        transaction (`menu_order_change`)."""
        wanted = checked_order(order)
        async with self._pool.acquire() as conn, conn.transaction():
            before = [
                r["id"]
                for r in await conn.fetch(
                    "SELECT id FROM places_order ORDER BY position FOR UPDATE"
                )
            ]
            await conn.execute("DELETE FROM places_order")
            now = datetime.now(UTC)
            await conn.executemany(
                "INSERT INTO places_order (position, id, ordered_by, ordered_at) "
                "VALUES ($1, $2, $3, $4)",
                [(i, place, principal.id, now) for i, place in enumerate(wanted)],
            )
            await audit.record(
                principal=principal,
                action="menu_order_change",
                resolved_query={"before": before or None, "order": wanted},
                result_cardinality=len(wanted),
                conn=conn,
            )
        return wanted


__all__ = [
    "PLACE_ORDER",
    "PlacesShownStore",
    "UnknownOrderError",
    "checked_order",
]
