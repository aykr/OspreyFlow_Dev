"""The report canvas's store (FS6; the owner's rulings R99 and R100; the draft ADR-152 Amendment 7,
Decision 5): a case's reports, each a title and blocks over the case's own data.

A **block** is a kind of item or event of the case, or one of its dossiers (`source`, `kind`), a
way of showing it (`view`: count, table, breakdown by a property, over time, by day and hour, on the
map; a dossier's summary), its own dates, and its place on a twelve-column grid. **A report stores
no figure.** Each is computed for its reader when the report is read
(`report_canvas_service.py`), through the ports' own access-filtered reads, so a report holds
nothing a reader could be shown above their access.

**Every change is a version**, as a dossier's is (`dossiers.py`): a pure transition under one lock
per case, in both stores. **Publishing freezes a version** for Reports viewers (R99, R100), once;
withdrawing hides it, once, and keeps it in the case record.
"""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable, Collection
from datetime import date, datetime
from typing import Literal, Protocol

import asyncpg
from pydantic import BaseModel, Field

MAX_BLOCKS = 24
#: The one answer to a dossier block naming a dossier the adder may not read, and to one naming
#: no dossier in the case (rule 3: it tells "hidden" from "absent" in nothing; the N-fixes
#: review's M1).
NO_SUCH_DOSSIER = "That dossier is not in this case."
MAX_TITLE_CHARS = 200
GRID_COLUMNS = 12

Source = Literal["item", "event", "dossier"]
View = Literal["count", "table", "breakdown", "over_time", "day_hour", "map", "summary"]

VIEW_WORDS: dict[str, str] = {
    "count": "a count",
    "table": "a table",
    "breakdown": "a breakdown by a property",
    "over_time": "over time",
    "day_hour": "by day and hour",
    "map": "on the map",
    "summary": "a summary",
}
#: Which views each source can take: an item has no time or place of its own here; a dossier is a
#: summary of its conclusion.
VIEWS_OF: dict[str, frozenset[str]] = {
    "event": frozenset({"count", "table", "breakdown", "over_time", "day_hour", "map"}),
    "item": frozenset({"count", "table", "breakdown"}),
    "dossier": frozenset({"summary"}),
}
SOURCE_WORDS = {"event": "A kind of event", "item": "A kind of item", "dossier": "A dossier"}

_BOOTSTRAP_SQL = """
CREATE TABLE IF NOT EXISTS canvas_reports (
    id TEXT PRIMARY KEY,
    investigation_id TEXT NOT NULL,
    started_by TEXT NOT NULL,
    started_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS canvas_reports_investigation_id_idx ON canvas_reports (investigation_id);
CREATE TABLE IF NOT EXISTS canvas_report_versions (
    report_id TEXT NOT NULL REFERENCES canvas_reports (id),
    version INTEGER NOT NULL,
    made_by TEXT NOT NULL,
    made_at TIMESTAMPTZ NOT NULL,
    content JSONB NOT NULL,
    PRIMARY KEY (report_id, version)
);
CREATE TABLE IF NOT EXISTS canvas_report_publications (
    report_id TEXT NOT NULL REFERENCES canvas_reports (id),
    version INTEGER NOT NULL,
    published_by TEXT NOT NULL,
    published_at TIMESTAMPTZ NOT NULL,
    withdrawn_by TEXT,
    withdrawn_at TIMESTAMPTZ,
    withdrawal_reason TEXT,
    PRIMARY KEY (report_id, version)
);
"""


class ReportRefusal(Exception):
    """A refusal `app.py` answers with `status_code` and
    `{"error": error, "detail": <sentence>}`."""

    status_code = 422
    error = "report_refused"


class ReportNotFoundError(ReportRefusal, LookupError):
    status_code = 404
    error = "report_not_found"

    def __init__(self) -> None:
        super().__init__("That report is not in this case.")


class ReportVersionNotFoundError(ReportRefusal, LookupError):
    status_code = 404
    error = "report_version_not_found"

    def __init__(self) -> None:
        super().__init__("That report has no such version.")


class BlockNotFoundError(ReportRefusal, LookupError):
    status_code = 404
    error = "block_not_found"

    def __init__(self) -> None:
        super().__init__("That block is not on this report.")


class AlreadyPublishedError(ReportRefusal):
    status_code = 409
    error = "already_published"

    def __init__(self) -> None:
        super().__init__("That version is already published.")


class NotPublishedError(ReportRefusal, LookupError):
    status_code = 404
    error = "publication_not_found"

    def __init__(self) -> None:
        super().__init__("That version is not published, or was withdrawn already.")


class BlockAtEndError(ReportRefusal):
    status_code = 409
    error = "block_at_end"

    def __init__(self) -> None:
        super().__init__("That block is already at that end of the report.")


class Block(BaseModel):
    id: str
    source: Source
    #: The kind of item or event (its type's name), or a dossier's id.
    kind: str
    view: View
    #: The property a breakdown counts by.
    property: str | None = None
    date_from: date | None = None
    date_to: date | None = None
    x: int = 0
    y: int = 0
    w: int = 6
    h: int = 4


class ReportContent(BaseModel):
    title: str
    blocks: list[Block] = Field(default_factory=list)


class StoredReportVersion(BaseModel):
    report_id: str
    investigation_id: str
    version: int
    made_by: str
    made_at: datetime
    content: ReportContent
    started_by: str
    started_at: datetime


class ReportPublication(BaseModel):
    report_id: str
    investigation_id: str
    version: int
    published_by: str
    published_at: datetime
    withdrawn_by: str | None = None
    withdrawn_at: datetime | None = None
    withdrawal_reason: str | None = None


# --- the transitions ------------------------------------------------------------------------


def _title(text: str) -> str:
    cleaned = text.strip()
    if not cleaned:
        raise ReportRefusal("A title cannot be empty.")
    if len(cleaned) > MAX_TITLE_CHARS:
        raise ReportRefusal(f"A title can be at most {MAX_TITLE_CHARS} characters.")
    return cleaned


def _checked(block: Block) -> Block:
    if block.view not in VIEWS_OF[block.source]:
        raise ReportRefusal(
            f"{SOURCE_WORDS[block.source]} cannot be shown {VIEW_WORDS[block.view]}."
        )
    if block.view == "breakdown" and not (block.property or "").strip():
        raise ReportRefusal("A breakdown needs the property it counts by.")
    if not (0 <= block.x and 1 <= block.w and block.x + block.w <= GRID_COLUMNS):
        raise ReportRefusal("A block must sit on the twelve-column grid.")
    if not (0 <= block.y and 1 <= block.h <= GRID_COLUMNS):
        raise ReportRefusal("A block must sit on the twelve-column grid.")
    if block.date_from and block.date_to and block.date_from > block.date_to:
        raise ReportRefusal("The dates are the wrong way round.")
    return block


def _index(content: ReportContent, block_id: str, shown: Collection[str]) -> int:
    """Where the block is in the list, if it is one the person acting is shown (`shown`, their
    ids; rule 3, the N-fixes review's M2): a block they may not see is not found, word for word
    as a block that is not there."""
    if block_id in shown:
        for n, block in enumerate(content.blocks):
            if block.id == block_id:
                return n
    raise BlockNotFoundError


def _replaced(content: ReportContent, n: int, block: Block) -> ReportContent:
    blocks = list(content.blocks)
    blocks[n] = _checked(block)
    return content.model_copy(update={"blocks": blocks})


def started(title: str) -> ReportContent:
    return ReportContent(title=_title(title))


def with_title(content: ReportContent, title: str) -> ReportContent:
    return content.model_copy(update={"title": _title(title)})


def with_block(content: ReportContent, block: Block, shown: Collection[str]) -> ReportContent:
    """The block added at the end. The cap counts the blocks the person adding is shown (`shown`,
    their ids; the F2/C4 re-clearing's N1, rule 3): a block they may not see is never counted, so
    the refusal tells them nothing of it. A report may so hold more than `MAX_BLOCKS` in all, by
    blocks the last adder was not shown; a reader shown every block is then shown them all. The
    service refuses a dossier block naming a dossier the adder may not read (the N-fixes review's
    M1), so each block anyone adds is one they are shown and counts against their own cap."""
    if len([b for b in content.blocks if b.id in shown]) >= MAX_BLOCKS:
        raise ReportRefusal(f"A report can hold at most {MAX_BLOCKS} blocks.")
    return content.model_copy(update={"blocks": [*content.blocks, _checked(block)]})


def without_block(content: ReportContent, block_id: str, shown: Collection[str]) -> ReportContent:
    _index(content, block_id, shown)
    return content.model_copy(update={"blocks": [b for b in content.blocks if b.id != block_id]})


def with_block_changed(
    content: ReportContent, block_id: str, shown: Collection[str], **changes: object
) -> ReportContent:
    """A block's view, property or dates changed; its place kept."""
    allowed = {"view", "property", "date_from", "date_to"}
    if set(changes) - allowed:
        raise ValueError(f"only {sorted(allowed)} change here")
    n = _index(content, block_id, shown)
    return _replaced(content, n, content.blocks[n].model_copy(update=changes))


def with_block_moved(
    content: ReportContent, block_id: str, shown: Collection[str], x: int, y: int, w: int, h: int
) -> ReportContent:
    n = _index(content, block_id, shown)
    return _replaced(
        content, n, content.blocks[n].model_copy(update={"x": x, "y": y, "w": w, "h": h})
    )


def with_block_reordered(
    content: ReportContent,
    block_id: str,
    direction: Literal["up", "down"],
    shown: Collection[str],
) -> ReportContent:
    """*Move up* and *Move down* (R99: every drag of the prototype is a button): the block changes
    places with the one before or after it in reading order (top to bottom, then left to right,
    then as listed, as a page draws them). The two exchange their places on the grid, each taking
    the other's size with the place, and their positions in the list, so the order changes even
    where the two sat at the same place, and every other block keeps its own place and order. At
    an end it is refused (409 `block_at_end`).

    `shown`, the ids of the blocks the mover is shown (the F2/C4 clearing review's M4; rule 3):
    the neighbour is the next of those, so a block the mover may not see keeps its place and is
    never the one changed with, and a block not among them is not found."""
    n = _index(content, block_id, shown)
    blocks = list(content.blocks)
    order = sorted(
        (i for i in range(len(blocks)) if blocks[i].id in shown),
        key=lambda i: (blocks[i].y, blocks[i].x, i),
    )
    at = order.index(n) + (-1 if direction == "up" else 1)
    if not 0 <= at < len(order):
        raise BlockAtEndError
    m = order[at]
    mine, theirs = blocks[n], blocks[m]
    place = ("x", "y", "w", "h")
    blocks[m] = mine.model_copy(update={k: getattr(theirs, k) for k in place})
    blocks[n] = theirs.model_copy(update={k: getattr(mine, k) for k in place})
    return content.model_copy(update={"blocks": blocks})


def tidied(content: ReportContent, shown: Collection[str]) -> ReportContent:
    """The prototype's "Tidy": the blocks in their order, two to a row, each half the width.

    Only the blocks the person tidying is shown (`shown`, their ids; the F2/C4 re-clearing's N1,
    rule 3) are laid out, as if no other were there: a block they may not see keeps its place and
    takes none of theirs, so neither its place nor the gap it would leave tells them of it."""
    half = GRID_COLUMNS // 2
    blocks = list(content.blocks)
    mine = [i for i, b in enumerate(blocks) if b.id in shown]
    for n, i in enumerate(mine):
        update = {"x": (n % 2) * half, "y": (n // 2) * 4, "w": half, "h": 4}
        blocks[i] = blocks[i].model_copy(update=update)
    return content.model_copy(update={"blocks": blocks})


# --- storage --------------------------------------------------------------------------------

Change = Callable[[ReportContent], Awaitable[ReportContent]]


class ReportStorage(Protocol):
    async def create(
        self, case_id: str, report_id: str, by: str, at: datetime, content: ReportContent
    ) -> StoredReportVersion: ...

    async def change(
        self, case_id: str, report_id: str, by: str, at: datetime, change: Change
    ) -> StoredReportVersion: ...

    async def latest(self, case_id: str, report_id: str) -> StoredReportVersion | None: ...

    async def version(
        self, case_id: str, report_id: str, version: int
    ) -> StoredReportVersion | None: ...

    async def history(self, case_id: str, report_id: str) -> list[StoredReportVersion]: ...

    async def list_latest(self, case_id: str) -> list[StoredReportVersion]: ...

    async def publish(
        self, case_id: str, report_id: str, version: int, by: str, at: datetime
    ) -> ReportPublication: ...

    async def withdraw(
        self, case_id: str, report_id: str, version: int, by: str, at: datetime, reason: str
    ) -> ReportPublication: ...

    async def publications(self, case_id: str) -> list[ReportPublication]: ...


def _first(
    case_id: str, report_id: str, by: str, at: datetime, content: ReportContent
) -> StoredReportVersion:
    return StoredReportVersion(
        report_id=report_id, investigation_id=case_id, version=1, made_by=by, made_at=at,
        content=content, started_by=by, started_at=at,
    )  # fmt: skip


def _next(
    held: StoredReportVersion, by: str, at: datetime, content: ReportContent
) -> StoredReportVersion:
    return held.model_copy(
        update={"version": held.version + 1, "made_by": by, "made_at": at, "content": content}
    )


class InMemoryReports:
    """What `ReportStore` does, minus the database: the same transitions and one lock per case
    (rule 15)."""

    def __init__(self) -> None:
        self.versions: dict[str, list[StoredReportVersion]] = {}
        self.published: dict[tuple[str, int], ReportPublication] = {}
        self._locks: dict[str, asyncio.Lock] = {}

    def _lock(self, case_id: str) -> asyncio.Lock:
        return self._locks.setdefault(case_id, asyncio.Lock())

    def _held(self, case_id: str, report_id: str) -> list[StoredReportVersion]:
        held = self.versions.get(report_id, [])
        return held if held and held[0].investigation_id == case_id else []

    async def create(
        self, case_id: str, report_id: str, by: str, at: datetime, content: ReportContent
    ) -> StoredReportVersion:
        async with self._lock(case_id):
            if report_id in self.versions:
                raise ValueError(f"report {report_id} exists")
            made = _first(case_id, report_id, by, at, content)
            self.versions[report_id] = [made]
            return made

    async def change(
        self, case_id: str, report_id: str, by: str, at: datetime, change: Change
    ) -> StoredReportVersion:
        async with self._lock(case_id):
            held = self._held(case_id, report_id)
            if not held:
                raise ReportNotFoundError
            made = _next(held[-1], by, at, await change(held[-1].content))
            held.append(made)
            return made

    async def latest(self, case_id: str, report_id: str) -> StoredReportVersion | None:
        held = self._held(case_id, report_id)
        return held[-1] if held else None

    async def version(
        self, case_id: str, report_id: str, version: int
    ) -> StoredReportVersion | None:
        held = self._held(case_id, report_id)
        return held[version - 1] if 0 < version <= len(held) else None

    async def history(self, case_id: str, report_id: str) -> list[StoredReportVersion]:
        return list(self._held(case_id, report_id))

    async def list_latest(self, case_id: str) -> list[StoredReportVersion]:
        found = [v[-1] for v in self.versions.values() if v[0].investigation_id == case_id]
        return sorted(found, key=lambda v: (v.started_at, v.report_id))

    async def publish(
        self, case_id: str, report_id: str, version: int, by: str, at: datetime
    ) -> ReportPublication:
        async with self._lock(case_id):
            if await self.version(case_id, report_id, version) is None:
                raise ReportVersionNotFoundError
            if (report_id, version) in self.published:
                raise AlreadyPublishedError
            made = ReportPublication(
                report_id=report_id, investigation_id=case_id, version=version,
                published_by=by, published_at=at,
            )  # fmt: skip
            self.published[(report_id, version)] = made
            return made

    async def withdraw(
        self, case_id: str, report_id: str, version: int, by: str, at: datetime, reason: str
    ) -> ReportPublication:
        async with self._lock(case_id):
            held = self.published.get((report_id, version))
            if held is None or held.investigation_id != case_id or held.withdrawn_at is not None:
                raise NotPublishedError
            gone = held.model_copy(
                update={"withdrawn_by": by, "withdrawn_at": at, "withdrawal_reason": reason}
            )
            self.published[(report_id, version)] = gone
            return gone

    async def publications(self, case_id: str) -> list[ReportPublication]:
        mine = [p for p in self.published.values() if p.investigation_id == case_id]
        return sorted(mine, key=lambda p: (p.published_at, p.report_id, p.version), reverse=True)


_SELECT = (
    "SELECT r.id, r.investigation_id, r.started_by, r.started_at, v.version, v.made_by, "
    "v.made_at, v.content FROM canvas_reports r JOIN canvas_report_versions v "
    "ON v.report_id = r.id"
)


def _row(row: asyncpg.Record) -> StoredReportVersion:
    return StoredReportVersion(
        report_id=row["id"],
        investigation_id=row["investigation_id"],
        version=row["version"],
        made_by=row["made_by"],
        made_at=row["made_at"],
        content=ReportContent.model_validate_json(row["content"]),
        started_by=row["started_by"],
        started_at=row["started_at"],
    )


def _publication(row: asyncpg.Record, case_id: str) -> ReportPublication:
    return ReportPublication(
        report_id=row["report_id"], investigation_id=case_id, version=row["version"],
        published_by=row["published_by"], published_at=row["published_at"],
        withdrawn_by=row["withdrawn_by"], withdrawn_at=row["withdrawn_at"],
        withdrawal_reason=row["withdrawal_reason"],
    )  # fmt: skip


class ReportStore:
    """Postgres. A report row, one row per version, one per publication; every change takes the
    case's advisory lock for its transaction."""

    def __init__(self, pool: asyncpg.Pool) -> None:
        self._pool = pool

    @classmethod
    async def connect(cls, dsn: str) -> ReportStore:
        pool = await asyncpg.create_pool(dsn=dsn, min_size=1, max_size=4)
        async with pool.acquire() as conn, conn.transaction():
            await conn.execute("SELECT pg_advisory_xact_lock(99099)")
            await conn.execute(_BOOTSTRAP_SQL)
        return cls(pool)

    async def close(self) -> None:
        await self._pool.close()

    @staticmethod
    async def _case_lock(conn: asyncpg.Connection, case_id: str) -> None:
        await conn.execute("SELECT pg_advisory_xact_lock(99099, hashtext($1))", case_id)

    @staticmethod
    async def _one(
        conn: asyncpg.Connection, case_id: str, report_id: str, version: int | None
    ) -> StoredReportVersion | None:
        which = "v.version = $3" if version is not None else "TRUE"
        row = await conn.fetchrow(
            f"{_SELECT} WHERE r.id = $1 AND r.investigation_id = $2 AND {which} "
            "ORDER BY v.version DESC LIMIT 1",
            report_id,
            case_id,
            *([version] if version is not None else []),
        )
        return _row(row) if row else None

    @staticmethod
    async def _insert_version(conn: asyncpg.Connection, made: StoredReportVersion) -> None:
        await conn.execute(
            "INSERT INTO canvas_report_versions (report_id, version, made_by, made_at, content) "
            "VALUES ($1, $2, $3, $4, $5)",
            made.report_id,
            made.version,
            made.made_by,
            made.made_at,
            made.content.model_dump_json(),
        )

    async def create(
        self, case_id: str, report_id: str, by: str, at: datetime, content: ReportContent
    ) -> StoredReportVersion:
        made = _first(case_id, report_id, by, at, content)
        async with self._pool.acquire() as conn, conn.transaction():
            await self._case_lock(conn, case_id)
            inserted = await conn.fetchval(
                "INSERT INTO canvas_reports (id, investigation_id, started_by, started_at) "
                "VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING RETURNING id",
                report_id,
                case_id,
                by,
                at,
            )
            if inserted is None:
                raise ValueError(f"report {report_id} exists")
            await self._insert_version(conn, made)
        return made

    async def change(
        self, case_id: str, report_id: str, by: str, at: datetime, change: Change
    ) -> StoredReportVersion:
        async with self._pool.acquire() as conn, conn.transaction():
            await self._case_lock(conn, case_id)
            held = await self._one(conn, case_id, report_id, None)
            if held is None:
                raise ReportNotFoundError
            made = _next(held, by, at, await change(held.content))
            await self._insert_version(conn, made)
        return made

    async def latest(self, case_id: str, report_id: str) -> StoredReportVersion | None:
        async with self._pool.acquire() as conn:
            return await self._one(conn, case_id, report_id, None)

    async def version(
        self, case_id: str, report_id: str, version: int
    ) -> StoredReportVersion | None:
        async with self._pool.acquire() as conn:
            return await self._one(conn, case_id, report_id, version)

    async def history(self, case_id: str, report_id: str) -> list[StoredReportVersion]:
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                f"{_SELECT} WHERE r.id = $1 AND r.investigation_id = $2 ORDER BY v.version",
                report_id,
                case_id,
            )
        return [_row(r) for r in rows]

    async def list_latest(self, case_id: str) -> list[StoredReportVersion]:
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                f"{_SELECT} WHERE r.investigation_id = $1 AND v.version = "
                "(SELECT MAX(version) FROM canvas_report_versions m WHERE m.report_id = r.id) "
                "ORDER BY r.started_at, r.id",
                case_id,
            )
        return [_row(r) for r in rows]

    async def publish(
        self, case_id: str, report_id: str, version: int, by: str, at: datetime
    ) -> ReportPublication:
        async with self._pool.acquire() as conn, conn.transaction():
            await self._case_lock(conn, case_id)
            if await self._one(conn, case_id, report_id, version) is None:
                raise ReportVersionNotFoundError
            made = await conn.fetchval(
                "INSERT INTO canvas_report_publications "
                "(report_id, version, published_by, published_at) VALUES ($1, $2, $3, $4) "
                "ON CONFLICT DO NOTHING RETURNING report_id",
                report_id,
                version,
                by,
                at,
            )
            if made is None:
                raise AlreadyPublishedError
        return ReportPublication(
            report_id=report_id, investigation_id=case_id, version=version, published_by=by,
            published_at=at,
        )  # fmt: skip

    async def withdraw(
        self, case_id: str, report_id: str, version: int, by: str, at: datetime, reason: str
    ) -> ReportPublication:
        async with self._pool.acquire() as conn, conn.transaction():
            await self._case_lock(conn, case_id)
            row = await conn.fetchrow(
                "UPDATE canvas_report_publications p SET withdrawn_by = $4, withdrawn_at = $5, "
                "withdrawal_reason = $6 FROM canvas_reports r WHERE p.report_id = r.id "
                "AND r.investigation_id = $1 AND p.report_id = $2 AND p.version = $3 "
                "AND p.withdrawn_at IS NULL RETURNING p.*",
                case_id,
                report_id,
                version,
                by,
                at,
                reason,
            )
        if row is None:
            raise NotPublishedError
        return _publication(row, case_id)

    async def publications(self, case_id: str) -> list[ReportPublication]:
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT p.* FROM canvas_report_publications p "
                "JOIN canvas_reports r ON r.id = p.report_id WHERE r.investigation_id = $1 "
                "ORDER BY p.published_at DESC, p.report_id DESC, p.version DESC",
                case_id,
            )
        return [_publication(r, case_id) for r in rows]


__all__ = [
    "MAX_BLOCKS",
    "NO_SUCH_DOSSIER",
    "AlreadyPublishedError",
    "Block",
    "BlockAtEndError",
    "BlockNotFoundError",
    "InMemoryReports",
    "NotPublishedError",
    "ReportContent",
    "ReportNotFoundError",
    "ReportPublication",
    "ReportRefusal",
    "ReportStorage",
    "ReportStore",
    "ReportVersionNotFoundError",
    "StoredReportVersion",
    "started",
    "tidied",
    "with_block",
    "with_block_changed",
    "with_block_moved",
    "with_block_reordered",
    "with_title",
    "without_block",
]
