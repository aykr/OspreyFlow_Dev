"""A node's marking changed after its events were written, carried to them in the background
(ADR-010 Amendment 3 decision 7; the owner's ruling of 30 November 2026, D445 decision 7).

A write that changes the stored handling of a node that already exists records a request in the
analytics store (`request_after_write`), in the same request and after its graph write. The
Conduit's loop (`run_every`, started in the lifespan) applies the requests every
`INTERVAL_SECONDS`, and reconciles the events written after a re-mark was applied. From the
request until it is applied, the node's events are read by no one: never at the looser marking.

A node that fails does not stop the pass (the review's must-fix 2): the store reports it, keeps its
request (its events stay read by no one), and the next pass tries it again. The loop counts each
failing node's tries in `BOOK`, which Admin -> System reads (`SYSTEM_LINE`); the log says how many
nodes failed, never which. A pass that fails whole keeps every request the same way; a request that
cannot be recorded fails its write in words."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Protocol

from schemas.analytics import EndHandlingPass
from schemas.domain import Handling, NodeId

logger = logging.getLogger(__name__)

#: How often the loop applies requests: the bound of the window, with the update's own run time.
INTERVAL_SECONDS = 30.0

#: Tries to record a request before its write fails in words.
REQUEST_TRIES = 3


class _Requests(Protocol):
    async def request_end_handling(
        self, requests: Sequence[tuple[NodeId, Handling | None]]
    ) -> None: ...

    async def apply_end_handling_requests(self) -> EndHandlingPass: ...


class EndHandlingNotRecorded(RuntimeError):
    """The graph holds the new marking, but the request to carry it to the events could not be
    recorded."""

    def __init__(self) -> None:
        super().__init__(
            "The change was saved, but the new marking is not yet carried to its events: the "
            "analytics store did not answer. Make the change again once it is back, so that its "
            "events take the new marking."
        )


async def request_after_write(
    analytics: _Requests, requests: Sequence[tuple[NodeId, Handling | None]]
) -> None:
    """Records each node's handling as stored after the write; tried `REQUEST_TRIES` times, then
    refused in words."""
    if not requests:
        return
    for attempt in range(REQUEST_TRIES):
        try:
            await analytics.request_end_handling(requests)
            return
        except Exception:
            logger.warning(
                "A marking change could not be recorded for its events (try %d of %d).",
                attempt + 1,
                REQUEST_TRIES,
                exc_info=True,
            )
    raise EndHandlingNotRecorded


#: Admin -> System's line for the loop (`app.system_status_route`).
SYSTEM_LINE = "Marking changes reaching events"


@dataclass
class _Failing:
    tries: int
    since: datetime


@dataclass
class EndHandlingBook:
    """What the loop has found, for an administrator: each node still failing, with its tries and
    since when, and whether the last pass failed whole. Held by the Conduit (a restart starts it
    empty; the requests themselves are kept in the store, so a node still failing is counted again
    at the next pass)."""

    failing: dict[NodeId, _Failing] = field(default_factory=dict)
    last_pass_failed: str | None = None

    def record(self, done: EndHandlingPass, now: datetime) -> None:
        self.last_pass_failed = None
        for node_id in (*done.applied, *done.reconciled):
            if node_id not in done.failed:
                self.failing.pop(node_id, None)
        for node_id in done.failed:
            held = self.failing.get(node_id)
            self.failing[node_id] = (
                _Failing(held.tries + 1, held.since) if held else _Failing(1, now)
            )

    def record_pass_failure(self, kind: str) -> None:
        self.last_pass_failed = kind

    def health(self) -> tuple[bool, str | None]:
        """Ok, or not with what is wrong in words: counts and times, never a node or a marking."""
        said: list[str] = []
        if self.failing:
            count = len(self.failing)
            tries = max(f.tries for f in self.failing.values())
            since = min(f.since for f in self.failing.values()).strftime("%H:%M UTC")
            said.append(
                f"{count} node{'s' if count != 1 else ''} whose marking change has not reached "
                f"their events: retried every {int(INTERVAL_SECONDS)} s, {tries} "
                f"tr{'ies' if tries != 1 else 'y'} so far, since {since}. Their events are read by "
                "no one until it does."
            )
        if self.last_pass_failed is not None:
            said.append(
                f"The last pass failed ({self.last_pass_failed}): every change waiting is kept, "
                "its events read by no one, and the next pass tries again."
            )
        return (not said, " ".join(said) or None)


#: The Conduit's own book, which `run_every` keeps and Admin -> System reads.
BOOK = EndHandlingBook()


async def apply_once(
    analytics: _Requests, book: EndHandlingBook | None = None, now: datetime | None = None
) -> EndHandlingPass:
    """One pass, recorded in `book` (the Conduit's `BOOK` by default). A node that fails is counted
    and said in the log by number; a pass that fails whole keeps every request for the next and is
    said the same way; neither stops the loop."""
    book = BOOK if book is None else book
    try:
        done = await analytics.apply_end_handling_requests()
    except Exception as e:
        logger.error(
            "Marking changes could not be carried to their events this pass; "
            "they are kept for the next.",
            exc_info=True,
        )
        book.record_pass_failure(type(e).__name__)
        return EndHandlingPass()
    book.record(done, now or datetime.now(UTC))
    if done.failed:
        logger.error(
            "%d node(s) whose marking change could not be carried to their events this pass; "
            "kept, read by no one, and tried again at the next.",
            len(done.failed),
        )
    return done


async def run_every(
    analytics_of: Callable[[], _Requests | None], interval: float = INTERVAL_SECONDS
) -> None:
    """The Conduit's loop: a pass every `interval` seconds, from the app's analytics store as it
    is at each pass."""
    while True:
        analytics = analytics_of()
        if analytics is not None:
            await apply_once(analytics)
        await asyncio.sleep(interval)
