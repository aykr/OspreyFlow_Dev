"""Which places and views a deployment shows (REQ-075, ruling R27 of 3 December 2026; the security
batch's S4): Admin › Places and views, behind Administer system.

A deployment-wide choice, not a person's: no role or right changes, and a place or view not shown
is hidden from everyone. Admin is never one of them: it is where the choice is made and undone, so
it can never be hidden (`AdminAlwaysShownError`). The ids are the ones Admin › Places and views
names (batch 5's places words, their `PLACE_NAMES`); any other is refused (`UnknownPlaceError`),
so nothing the page cannot show is ever stored.

Only what is hidden is stored, one row per id; a fresh deployment shows everything. A change
replaces the whole hidden set and writes its audit row in the same transaction
(`AuditWriter.record(conn=...)`), so a change is never held without its record. Hiding a place in
the frame and on Home is a later change: this store records the choice only.
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Protocol

import asyncpg
from pydantic import BaseModel, ConfigDict

from schemas.domain import Principal

#: The places, then the views, in the page's order.
PLACES: tuple[str, ...] = ("glass", "ingest", "rules", "reports")
VIEWS: tuple[str, ...] = ("map", "timeline", "matrix", "documents")
#: Never hideable.
ADMIN = "admin"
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


class Shown(BaseModel):
    id: str
    shown: bool


class PlacesShown(BaseModel):
    """`GET`/`PUT /v1/admin/places-shown`: each place and view, shown or not. Who changed it is
    the audit's to say, not this answer's."""

    places: list[Shown]
    views: list[Shown]


class PlacesShownChange(BaseModel):
    """`PUT`'s body: exactly the ids to hide, the rest shown."""

    model_config = ConfigDict(extra="forbid", strict=True)

    hidden: list[str]


class AdminAlwaysShownError(Exception):
    """`admin` asked to be hidden."""


class UnknownPlaceError(Exception):
    """An id that names no place or view of this deployment."""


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


def answer(hidden: Sequence[str]) -> PlacesShown:
    held = set(hidden)
    return PlacesShown(
        places=[Shown(id=i, shown=i not in held) for i in PLACES],
        views=[Shown(id=i, shown=i not in held) for i in VIEWS],
    )


def checked(hidden: Sequence[str]) -> list[str]:
    """The ids to hide, once each and sorted, or the refusal: Admin first, then an unknown id."""
    if ADMIN in hidden:
        raise AdminAlwaysShownError
    unknown = sorted(set(hidden) - set(PLACES) - set(VIEWS))
    if unknown:
        raise UnknownPlaceError(", ".join(unknown))
    return sorted(set(hidden))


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

    async def hidden(self) -> list[str]:
        async with self._pool.acquire() as conn:
            rows = await conn.fetch("SELECT id FROM places_hidden ORDER BY id")
        return [r["id"] for r in rows]

    async def change(self, hidden: Sequence[str], principal: Principal, audit: _Audit) -> list[str]:
        """Replaces the hidden set with `hidden` (refused whole by `checked` first) and audits the
        change with what was hidden before, in one transaction. Returns the new hidden set."""
        wanted = checked(hidden)
        async with self._pool.acquire() as conn, conn.transaction():
            before = [
                r["id"]
                for r in await conn.fetch("SELECT id FROM places_hidden ORDER BY id FOR UPDATE")
            ]
            await conn.execute("DELETE FROM places_hidden")
            if wanted:
                now = datetime.now(UTC)
                await conn.executemany(
                    "INSERT INTO places_hidden (id, hidden_by, hidden_at) VALUES ($1, $2, $3)",
                    [(i, principal.id, now) for i in wanted],
                )
            await audit.record(
                principal=principal,
                action="places_shown_change",
                resolved_query={"hidden_before": before, "hidden": wanted},
                result_cardinality=len(wanted),
                conn=conn,
            )
        return wanted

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
    "ADMIN",
    "PLACE_ORDER",
    "UnknownOrderError",
    "checked_order",
    "PLACES",
    "VIEWS",
    "AdminAlwaysShownError",
    "PlacesShown",
    "PlacesShownChange",
    "PlacesShownStore",
    "UnknownPlaceError",
    "answer",
]
