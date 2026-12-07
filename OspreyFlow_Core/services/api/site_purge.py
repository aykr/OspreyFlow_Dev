"""Removed site plans, deleted for good after 30 days, row and file (Admin › Maps; WP part A,
M2's follow-up; the owner's R107 as corrected on 6 December 2026, 12:01).

A site plan's file is one object of its own in the site-images bucket
(`site_images.object_key_for`: keyed on the site's id), so nothing else holds it and deleting it
takes nothing from anyone else. The row goes first (`SiteStore.purge_removed`, which answers the
files' keys), then each file: a removed plan is out of every read already, and its row is gone
before its file, so no reader can reach a plan whose file is gone. A file that cannot be deleted
is said in the log and in the answer; its row stays gone, so the file is left with nothing
pointing at it, never the other way round.

Run once a day across the replicas (`run_daily_purge`), claimed in Valkey as the daily sweep is
(`kyc_sweep.run_daily`).
"""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from datetime import UTC, date, datetime
from typing import Any, Protocol

from services.ingest.staging import ObjectStorageConfig

from conduit_common.valkey_compat import reply

from .site_images import delete_site_image

log = logging.getLogger(__name__)

_CLAIM = "osprey:site-plan-purge:"


class _RemovedRows(Protocol):
    async def purge_removed(self, *, now: datetime) -> list[str]: ...
    async def held_plans_left(self) -> list[str]: ...
    async def held_plan_deleted(self, site_id: str) -> None: ...


@dataclass
class PurgeSaid:
    """The files deleted, and those whose delete failed (their rows are gone all the same)."""

    deleted: list[str] = field(default_factory=list)
    failed: list[str] = field(default_factory=list)


async def purge_site_plans(
    sites: _RemovedRows,
    storage: ObjectStorageConfig,
    *,
    now: datetime,
    fs: Any = None,
    delete: Callable[..., bool] = delete_site_image,
) -> PurgeSaid:
    """The plans removed more than 30 days before `now`: the row, then each file."""
    said = PurgeSaid()
    for image_key in await sites.purge_removed(now=now):
        # C-0137b: a plan removed while its page was still to choose has its held PDF beside its
        # image key (`held_plan_key_for`); it goes too, and is said only when there was one.
        held_key = image_key.rsplit("/", 1)[0] + "/plan.pdf"
        for key, always in ((image_key, True), (held_key, False)):
            try:
                gone = await asyncio.to_thread(delete, storage=storage, object_key=key, fs=fs)
            except Exception:  # noqa: BLE001 - one file's failure is said, and the rest still go
                log.exception("a removed site plan's file could not be deleted: %s", key)
                said.failed.append(key)
                continue
            if always or gone:
                said.deleted.append(key)
    # The race re-check's S2: a live site's held PDF whose delete failed after its page was drawn.
    for site_id in await sites.held_plans_left():
        key = f"sites/{site_id}/plan.pdf"
        try:
            await asyncio.to_thread(delete, storage=storage, object_key=key, fs=fs)
        except Exception:  # noqa: BLE001 - one file's failure is said, and the rest still go
            log.exception("a site plan's held PDF could not be deleted: %s", key)
            said.failed.append(key)
            continue
        await sites.held_plan_deleted(site_id)
        said.deleted.append(key)
    return said


class _Claims(Protocol):
    def set(self, key: str, value: str, *, nx: bool, ex: int) -> Any: ...


async def run_daily_purge(
    claims: _Claims,
    run: Callable[[date], Awaitable[Any]],
    *,
    every_seconds: float = 3600,
    today: date | None = None,
    once: bool = False,
) -> None:
    """The lifespan task: each hour, claim today (one replica wins) and, if won, purge.
    `today` and `once` are the tests'."""
    while True:
        day = today or datetime.now(UTC).date()
        try:
            if await reply(claims.set(f"{_CLAIM}{day.isoformat()}", "1", nx=True, ex=2 * 86400)):
                done = await run(day)
                log.info("site plan purge %s: %s", day, done)
        except Exception:  # noqa: BLE001 - a failed purge is logged and tried again tomorrow
            log.exception("the site plan purge for %s failed", day)
        if once:
            return
        await asyncio.sleep(every_seconds)


__all__ = ["PurgeSaid", "purge_site_plans", "run_daily_purge"]
