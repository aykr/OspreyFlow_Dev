"""The live stream's subscription does not end on the Valkey client's 5-second socket timeout (the owner's ruling R46, 3
December 2026; found on the 0.7.5 preview, `2026-12-03_1112_live-graph-on-the-preview.md`).

The Conduit's Valkey client reads with the library's default `socket_timeout` of 5 seconds (`valkey` 6.2.0). The stream waited
for its case's changes on a subscription of that client (`pubsub.listen()`), which raises `TimeoutError("Timeout reading from
...")` after 5 quiet seconds; the stream's forwarding task ended, the connection dropped, and every live graph on a quiet case
closed 5 seconds after its snapshot. The stream now subscribes on a client of its own for subscriptions (`app.state.
valkey_subscriptions`, from `ValkeyConfig.subscription_kwargs`): no read timeout, and a health check that still finds a dead
connection.

Offline: the real `stream` route over the stand-ins `test_stream_scope.py` uses; the client the stream must not subscribe on is a
fake that raises the library's own `TimeoutError` on a quiet channel, as the real one does. The live case, against a real Valkey,
is in `test_change_stream.py` (CI's conformance job).
"""

from __future__ import annotations

import asyncio
from typing import Any
from unittest.mock import patch

import pytest
from services.api.app import stream
from services.api.config import ValkeyConfig
from valkey.exceptions import TimeoutError as ValkeyTimeout

from .test_stream_scope import CASE, TICKET_READER, _case_with, _Socket

pytestmark = pytest.mark.asyncio


class _TimingOutPubSub:
    """A subscription of the Conduit's ordinary client: on a quiet channel, its read times out (5 s, made instant here)."""

    def __init__(self, used: list[str]) -> None:
        self.used = used

    async def subscribe(self, channel: str) -> None:
        self.used.append("ordinary")

    async def listen(self) -> Any:
        raise ValkeyTimeout("Timeout reading from valkey:6379")
        yield  # pragma: no cover - an async generator

    async def unsubscribe(self, channel: str) -> None:
        return None

    async def aclose(self) -> None:
        return None


class _WaitingPubSub(_TimingOutPubSub):
    """A subscription with no read timeout: on a quiet channel it waits, as long as the socket stands."""

    async def subscribe(self, channel: str) -> None:
        self.used.append("subscriptions")

    async def listen(self) -> Any:
        await asyncio.Event().wait()
        yield  # pragma: no cover


class _Client:
    def __init__(self, pubsub: _TimingOutPubSub) -> None:
        self._pubsub = pubsub

    def pubsub(self) -> _TimingOutPubSub:
        return self._pubsub


async def test_the_subscription_client_reads_with_no_socket_timeout_and_checks_its_health() -> None:
    """The settings alone: a client built from them is the live test's (`test_change_stream.py`), against a real Valkey."""
    kwargs = ValkeyConfig(host="valkey", port=6379, db=0).subscription_kwargs()
    assert kwargs["socket_timeout"] is None
    assert kwargs["health_check_interval"] > 0
    assert {k: v for k, v in kwargs.items() if k not in ("socket_timeout", "health_check_interval")} == (
        ValkeyConfig(host="valkey", port=6379, db=0).client_kwargs()
    )


async def test_the_stream_waits_on_a_quiet_case_rather_than_ending_on_the_read_timeout() -> None:
    """The socket stays open on a quiet case: the forwarder is still waiting when the other side (the resync loop, here the
    socket closing after a moment) ends the stream; it never ended on its own."""
    working_set, datasets = await _case_with()
    socket = _Socket(working_set, datasets)
    used: list[str] = []
    socket.app.state.valkey = _Client(_TimingOutPubSub(used))
    socket.app.state.valkey_subscriptions = _Client(_WaitingPubSub(used))
    ended: list[str] = []

    async def _resyncs(*args: Any) -> None:
        await asyncio.sleep(0.3)
        ended.append("the socket went, after a quiet moment")

    with (
        patch("services.api.app._authenticate_websocket", return_value=TICKET_READER),
        patch("services.api.app._handle_resync_requests", _resyncs),
    ):
        await asyncio.wait_for(stream(socket, CASE), timeout=5)  # type: ignore[arg-type]
    assert used == ["subscriptions"], "the stream subscribed on the client whose reads end after 5 seconds"
    assert ended == ["the socket went, after a quiet moment"], "the stream ended before the socket did"
