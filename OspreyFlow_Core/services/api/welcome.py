"""Whether a person has seen the Welcome page (0.7.5 group 4, task FC16; the owner's ruling R100:
"a Welcome page for a first sign-in, by role, reopened from Help").

One row per person who has seen it, written the first time and never changed, so "when" is the
first sign-in's. The flag is the person's own: the routes (`GET /v1/me/welcome`, `POST
/v1/me/welcome/seen`) read and write the caller's row alone, by the principal's id, never by
anything a request names. Nothing here is a right or a secret, and a lost row only shows the
Welcome page once more, so it is not audited.
"""

from __future__ import annotations

from datetime import UTC, datetime

import asyncpg

_BOOTSTRAP_SQL = """
CREATE TABLE IF NOT EXISTS welcome_seen (
    person_id TEXT PRIMARY KEY,
    seen_at TIMESTAMPTZ NOT NULL
);
"""


class WelcomeStore:
    """The flag in Postgres: the first time each person saw the Welcome page."""

    def __init__(self, pool: asyncpg.Pool) -> None:
        self._pool = pool

    @classmethod
    async def connect(cls, dsn: str) -> WelcomeStore:
        pool = await asyncpg.create_pool(dsn=dsn, min_size=1, max_size=4)
        async with pool.acquire() as conn:
            await conn.execute(_BOOTSTRAP_SQL)
        return cls(pool)

    async def close(self) -> None:
        await self._pool.close()

    async def seen_at(self, person_id: str) -> datetime | None:
        """When the person first saw it; `None` when they have not."""
        async with self._pool.acquire() as conn:
            value = await conn.fetchval(
                "SELECT seen_at FROM welcome_seen WHERE person_id = $1", person_id
            )
        return value  # type: ignore[no-any-return]

    async def mark_seen(self, person_id: str, *, now: datetime | None = None) -> datetime:
        """Marks it seen, once: a second mark keeps the first time. Returns the time kept."""
        async with self._pool.acquire() as conn:
            kept = await conn.fetchval(
                "INSERT INTO welcome_seen (person_id, seen_at) VALUES ($1, $2) "
                "ON CONFLICT (person_id) DO UPDATE SET seen_at = welcome_seen.seen_at "
                "RETURNING seen_at",
                person_id,
                now or datetime.now(UTC),
            )
        return kept  # type: ignore[no-any-return]
