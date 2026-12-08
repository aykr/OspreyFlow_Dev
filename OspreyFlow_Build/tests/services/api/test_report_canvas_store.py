"""The report canvas's store contract (FS6; the owner's rulings R99 and R100; the draft ADR-152 Amendment 7, Decision 5; rule 1: this
suite before either store), run against the in-memory store and the Postgres store alike.

A report is a title and blocks over the case's own data: each block a kind of item or event (or a dossier), a way of showing it
(count, table, breakdown by a property, over time, by day and hour, on the map), its own dates, and its place on a twelve-column grid.
A report stores no figure: each is computed for its reader when read. Every change is a version; publishing freezes a version for
Reports viewers; withdrawing it hides it and keeps it.

Each invariant and the case that fails without it:
- a report starts at version 1 and round-trips, with its blocks in order (`test_a_report_round_trips`);
- every change is a version, the earlier ones kept (`test_every_change_is_a_version`);
- each refusal by name, never a cut: a title empty or too long, a view the source cannot take, a breakdown with no property, a block off
  the grid, a twenty-fifth block, a block not there, dates the wrong way round (`test_each_refusal_is_by_name`);
- Tidy lays the blocks out in order, left to right, two to a row, nothing changed but their places (`test_tidy_lays_the_blocks_out`);
- a version is published once and withdrawn once, both kept; cases do not share (`test_a_version_is_published_and_withdrawn_once`);
- changes arriving together each get their own version (`test_changes_arriving_together_each_get_a_version`);
- Move up and down on each store: one swap with the neighbour in reading order, in one version, the earlier kept; two moves arriving
  together each applied to the newest version, no place lost or doubled (the F2/C4 review's S8: `test_a_move_is_a_version_on_each_store`).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

import asyncio
import contextlib
from collections.abc import AsyncIterator
from datetime import UTC, date, datetime
from typing import Literal

import asyncpg
import pytest
from services.api.config import PostgresConfig
from services.api.report_canvas import (
    MAX_BLOCKS,
    AlreadyPublishedError,
    Block,
    BlockNotFoundError,
    InMemoryReports,
    NotPublishedError,
    ReportContent,
    ReportRefusal,
    ReportStorage,
    ReportStore,
    started,
    with_title,
)
from services.api import report_canvas

from conduit_common.identity import new_id


def _every(content: ReportContent) -> set[str]:
    """Every block's id: the store's tests act as someone shown every block (`shown` is required, the N-fixes review's S5; who is
    shown what is the service's, tested in `test_report_canvas_service.py`)."""
    return {b.id for b in content.blocks}


def with_block(content: ReportContent, block: Block) -> ReportContent:
    return report_canvas.with_block(content, block, _every(content))


def without_block(content: ReportContent, block_id: str) -> ReportContent:
    return report_canvas.without_block(content, block_id, _every(content))


def with_block_changed(content: ReportContent, block_id: str, **changes: object) -> ReportContent:
    return report_canvas.with_block_changed(content, block_id, _every(content), **changes)


def with_block_moved(content: ReportContent, block_id: str, x: int, y: int, w: int, h: int) -> ReportContent:
    return report_canvas.with_block_moved(content, block_id, _every(content), x, y, w, h)


def with_block_reordered(content: ReportContent, block_id: str, direction: Literal["up", "down"]) -> ReportContent:
    return report_canvas.with_block_reordered(content, block_id, direction, _every(content))


def tidied(content: ReportContent) -> ReportContent:
    return report_canvas.tidied(content, _every(content))


NOW = datetime(2026, 12, 6, 15, 0, tzinfo=UTC)
LATER = datetime(2026, 12, 6, 16, 0, tzinfo=UTC)
PRIYA, ALEX = "acct-priya", "acct-alex"


@contextlib.asynccontextmanager
async def _schema() -> AsyncIterator[str]:
    base = PostgresConfig.from_env().dsn
    schema = f"reports_{new_id().lower()}"
    admin = await asyncpg.connect(base)
    await admin.execute(f'CREATE SCHEMA "{schema}"')
    try:
        yield f"{base}{'&' if '?' in base else '?'}search_path={schema}"
    finally:
        await admin.execute(f'DROP SCHEMA "{schema}" CASCADE')
        await admin.close()


@pytest.fixture(params=["memory", pytest.param("postgres", marks=pytest.mark.store)])
async def store(request: pytest.FixtureRequest) -> AsyncIterator[ReportStorage]:
    if request.param == "memory":
        yield InMemoryReports()
        return
    async with _schema() as url:
        made = await ReportStore.connect(url)
        try:
            yield made
        finally:
            await made.close()


def _block(source: str = "event", kind: str = "Call", view: str = "over_time", **more: object) -> Block:
    return Block(id=new_id(), source=source, kind=kind, view=view, **more)  # type: ignore[arg-type]


def _plain(change):  # noqa: ANN001, ANN202
    async def apply(content: ReportContent) -> ReportContent:
        return change(content)

    return apply


async def test_a_report_round_trips(store: ReportStorage) -> None:
    case, report = new_id(), new_id()
    made = await store.create(case, report, PRIYA, NOW, started("  Throw-over weeks  "))
    assert (made.version, made.content.title, made.content.blocks) == (1, "Throw-over weeks", [])
    calls = _block(date_from=date(2026, 3, 1), date_to=date(2026, 4, 30))
    people = _block("item", "Person", "breakdown", property="wing")
    await store.change(case, report, ALEX, LATER, _plain(lambda c: with_block(with_block(c, calls), people)))
    read = await store.latest(case, report)
    assert read is not None and (read.version, read.made_by, read.started_by) == (2, ALEX, PRIYA)
    assert [(b.kind, b.view, b.property, b.date_from) for b in read.content.blocks] == [
        ("Call", "over_time", None, date(2026, 3, 1)), ("Person", "breakdown", "wing", None),
    ]  # fmt: skip
    assert [r.report_id for r in await store.list_latest(case)] == [report]
    assert await store.latest(new_id(), report) is None


async def test_every_change_is_a_version(store: ReportStorage) -> None:
    case, report = new_id(), new_id()
    await store.create(case, report, PRIYA, NOW, started("Weeks"))
    block = _block()
    await store.change(case, report, PRIYA, NOW, _plain(lambda c: with_block(c, block)))
    await store.change(case, report, PRIYA, NOW, _plain(lambda c: with_block_changed(c, block.id, view="day_hour")))
    await store.change(case, report, PRIYA, NOW, _plain(lambda c: without_block(c, block.id)))
    history = await store.history(case, report)
    assert [(v.version, [b.view for b in v.content.blocks]) for v in history] == [(1, []), (2, ["over_time"]), (3, ["day_hour"]), (4, [])]
    old = await store.version(case, report, 2)
    assert old is not None and old.content.blocks[0].view == "over_time"


def test_each_refusal_is_by_name() -> None:
    content = started("Weeks")
    with pytest.raises(ReportRefusal, match="cannot be empty"):
        started("  ")
    with pytest.raises(ReportRefusal, match="200 characters"):
        with_title(content, "x" * 201)
    with pytest.raises(ReportRefusal, match="by day and hour"):
        with_block(content, _block("item", "Person", "day_hour"))
    with pytest.raises(ReportRefusal, match="property"):
        with_block(content, _block("item", "Person", "breakdown"))
    with pytest.raises(ReportRefusal, match="grid"):
        with_block(content, _block(x=11, w=4))
    with pytest.raises(ReportRefusal, match="dates"):
        with_block(content, _block(date_from=date(2026, 4, 1), date_to=date(2026, 3, 1)))
    full = content
    for _ in range(MAX_BLOCKS):
        full = with_block(full, _block())
    with pytest.raises(ReportRefusal, match=f"{MAX_BLOCKS} blocks"):
        with_block(full, _block())
    with pytest.raises(BlockNotFoundError):
        without_block(content, "no-such-block")
    with pytest.raises(BlockNotFoundError):
        with_block_moved(content, "no-such-block", 0, 0, 6, 4)
    dossier = with_block(content, _block("dossier", "dossier-1", "summary"))
    assert dossier.blocks[0].view == "summary"
    with pytest.raises(ReportRefusal, match="over time"):
        with_block(content, _block("dossier", "dossier-1", "over_time"))


def test_tidy_lays_the_blocks_out() -> None:
    content = started("Weeks")
    for n in range(3):
        content = with_block(content, _block(kind=f"K{n}", x=(n * 3) % 9, y=n * 5, w=4, h=3))
    tidy = tidied(content)
    assert [(b.kind, b.x, b.y, b.w, b.h) for b in tidy.blocks] == [("K0", 0, 0, 6, 4), ("K1", 6, 0, 6, 4), ("K2", 0, 4, 6, 4)]
    assert [(b.view, b.source) for b in tidy.blocks] == [(b.view, b.source) for b in content.blocks]


async def test_a_version_is_published_and_withdrawn_once(store: ReportStorage) -> None:
    case, report = new_id(), new_id()
    await store.create(case, report, PRIYA, NOW, started("Weeks"))
    made = await store.publish(case, report, 1, PRIYA, NOW)
    assert (made.report_id, made.version, made.withdrawn_at) == (report, 1, None)
    with pytest.raises(AlreadyPublishedError):
        await store.publish(case, report, 1, PRIYA, NOW)
    with pytest.raises(LookupError):
        await store.publish(case, report, 9, PRIYA, NOW)
    with pytest.raises(LookupError):
        await store.publish(new_id(), report, 1, PRIYA, NOW)
    gone = await store.withdraw(case, report, 1, ALEX, LATER, "Superseded.")
    assert (gone.withdrawn_by, gone.withdrawal_reason) == (ALEX, "Superseded.")
    with pytest.raises(NotPublishedError):
        await store.withdraw(case, report, 1, ALEX, LATER, "Twice")
    assert [(p.version, p.withdrawn_by) for p in await store.publications(case)] == [(1, ALEX)]
    assert await store.publications(new_id()) == []


async def test_changes_arriving_together_each_get_a_version(store: ReportStorage) -> None:
    case, report = new_id(), new_id()
    await store.create(case, report, PRIYA, NOW, started("Weeks"))

    async def add(n: int) -> None:
        async def change(content: ReportContent) -> ReportContent:
            await asyncio.sleep(0)
            return with_block(content, _block(kind=f"K{n}"))

        await store.change(case, report, PRIYA, NOW, change)

    await asyncio.gather(*(add(n) for n in range(10)))
    latest = await store.latest(case, report)
    assert latest is not None and latest.version == 11 and len(latest.content.blocks) == 10


async def test_a_move_is_a_version_on_each_store(store: ReportStorage) -> None:
    """The F2/C4 clearing review's S8: Move (`with_block_reordered`) through each store, Postgres's included."""
    case, report = new_id(), new_id()
    await store.create(case, report, PRIYA, NOW, started("Weeks"))
    a, b, c = (_block(kind=k, x=0, y=y) for k, y in (("A", 0), ("B", 4), ("C", 8)))
    await store.change(case, report, PRIYA, NOW, _plain(lambda content: with_block(with_block(with_block(content, a), b), c)))
    moved = await store.change(case, report, ALEX, LATER, _plain(lambda content: with_block_reordered(content, a.id, "down")))
    assert moved.version == 3 and moved.made_by == ALEX
    assert {x.kind: x.y for x in moved.content.blocks} == {"A": 4, "B": 0, "C": 8}
    before = await store.version(case, report, 2)
    assert before is not None and {x.kind: x.y for x in before.content.blocks} == {"A": 0, "B": 4, "C": 8}

    async def move(block_id: str, direction: str) -> None:
        async def change(content: ReportContent) -> ReportContent:
            await asyncio.sleep(0)
            return with_block_reordered(content, block_id, direction)  # type: ignore[arg-type]

        await store.change(case, report, PRIYA, LATER, change)

    await asyncio.gather(move(a.id, "down"), move(b.id, "down"))
    latest = await store.latest(case, report)
    assert latest is not None and latest.version == 5
    assert sorted(x.y for x in latest.content.blocks) == [0, 4, 8]
