"""The rule editor's Test and the builder's preview, bounded in time and stopped when the person
leaves (the owner's ruling R254, 11 December 2026).

Both run a sentence over the stored data as the person asking (`rule_sentences.preview_sentence`).
On `sweep` Test ran for 144 s and nothing stopped it when the person gave up (C-2730): Uvicorn does
not cancel a handler whose client has gone, and nothing bounded the whole. `bounded` runs the work
beside a watch on the client:

- **past `TIME_LIMIT_SECONDS`** the work is cancelled and `RuleRunTooLong` raised: a typed refusal
  in words (`could_not_test`, `could_not_preview`), never a count of part of the subjects (rule 2),
  as `batch_expansion.TIME_LIMIT_SECONDS` refuses a batch expansion that runs too long;
- **when the client disconnects** the work is cancelled and `ClientLeft` raised: nobody is answered.

Cancelling the work cancels its graph reads. A Gremlin query already sent is not stopped in ArcadeDB
(its HTTP command API has no cancel), so the judgement's reads go in chunks, one after another
(`rule_sentences.REACH_CHUNK`, `graph_arcadedb`'s `_REACH_CHUNK`): the work stops within one chunk.
"""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable
from typing import Literal

import httpx
from starlette.requests import Request

#: R254: the longest Test or preview runs before it is refused in words. Under the demo script's
#: 60 s and the pages service's 90 s wait for the Conduit, so the person is told, not left waiting.
TIME_LIMIT_SECONDS: float = 45

Action = Literal["test", "preview"]

_WORDS: dict[Action, str] = {
    "test": (
        "Could not test the rule in the time allowed, so nothing was counted and nothing was kept "
        "on the draft. Try again, or narrow the rule with a further condition"
    ),
    "preview": (
        "Could not preview the rule in the time allowed, so nothing was counted. Try again, or "
        "narrow the rule with a further condition"
    ),
}


class RuleRunTooLong(Exception):
    """Test or a preview ran past `TIME_LIMIT_SECONDS`; its work was cancelled (a typed 409)."""

    def __init__(self, action: Action) -> None:
        super().__init__(_WORDS[action])
        self.code = f"could_not_{action}"


class ClientLeft(Exception):
    """The person's client disconnected; the work was cancelled and nobody is answered."""


async def client_left(request: Request) -> None:
    """Returns once the client has disconnected. A route's body, if it has one, was read before the
    handler ran; a message still to come is the body of a route with none, or the disconnect."""
    while (await request.receive())["type"] != "http.disconnect":
        pass


async def bounded[T](work: Awaitable[T], *, action: Action, request: Request) -> T:
    """`work`'s answer, unless the time limit passes first (`RuleRunTooLong`) or the client leaves
    (`ClientLeft`); either way the work is cancelled, and waited for, before this returns. A read
    the store does not answer within its client's own timeout (ArcadeDB's 30 s, one chunk) is the
    same refusal as the limit: the run could not finish in the time allowed."""
    task = asyncio.ensure_future(work)
    watch = asyncio.ensure_future(client_left(request))
    try:
        done, _ = await asyncio.wait(
            {task, watch}, timeout=TIME_LIMIT_SECONDS, return_when=asyncio.FIRST_COMPLETED
        )
        if task in done:
            try:
                return task.result()
            except httpx.TimeoutException as slow:
                raise RuleRunTooLong(action) from slow
        if watch in done:
            raise ClientLeft
        raise RuleRunTooLong(action)
    finally:
        for pending in (task, watch):
            pending.cancel()
        await asyncio.gather(task, watch, return_exceptions=True)


__all__ = ["TIME_LIMIT_SECONDS", "ClientLeft", "RuleRunTooLong", "bounded", "client_left"]
