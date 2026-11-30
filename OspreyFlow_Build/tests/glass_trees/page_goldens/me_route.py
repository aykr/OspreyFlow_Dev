"""The signed-in person's own reads' goldens (slice RM1d1): `GET /v1/me` (their id, to tell their own claim and their own proposed close)
and `GET /v1/me/rights` (what they may do, so a form is drawn only for a holder of `triage_alerts`: presentation, never a gate, ADR-112).

The same readers as the queue route's (`alert_queue_route.READERS`). **What runs for real:** both routes, the role table (`rights_for`).
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

import pytest

from . import alert_queue_route as queue
from .shapes import Ask, Golden

ROUTE_ID = "me-route"
CLOCK_MODULES: tuple[str, ...] = ("services.api.app",)


def goldens() -> list[Golden]:
    return [Golden("me", reader, [Ask(path="/v1/me"), Ask(path="/v1/me/rights")]) for reader in queue.READERS]


def run(chosen: Sequence[Golden], monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    return queue.answer(chosen, monkeypatch, ROUTE_ID)
