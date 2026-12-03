"""A node's marking changed after its events were written, carried to them in the background
(ADR-010 Amendment 3 decision 7; the owner's ruling of 30 November 2026, D445 decision 7).

A write that changes the stored handling of a node that already exists records a request in the
analytics store (`request_after_write`), in the same request and after its graph write. The
Conduit's loop (`run_every`, started in the lifespan) applies the requests every
`INTERVAL_SECONDS`. The window the record names: until the loop next applies a request, the events
naming a raised node are read at its old marking. A pass that fails keeps its requests (they are
rows in the analytics store) and the next pass applies them; a request that cannot be recorded
fails its write in words."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Callable, Sequence
from typing import Protocol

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

    async def apply_end_handling_requests(self) -> int: ...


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


async def apply_once(analytics: _Requests) -> int:
    """One pass: the number of nodes whose requests were applied. A failure is said in the log and
    keeps every request for the next pass, so nothing is lost; the pass answers 0."""
    try:
        return await analytics.apply_end_handling_requests()
    except Exception:
        logger.error(
            "Marking changes could not be carried to their events this pass; "
            "they are kept for the next.",
            exc_info=True,
        )
        return 0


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
