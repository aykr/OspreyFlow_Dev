"""An alert's own address's goldens (slice RM1c): `GET /v1/alerts/{alert_id}` (`services/api/app.py`, `open_alert_at_address`), the
case an alert is worked in, read first by the GOV.UK alert page (`apps/pages/server/alert.ts`), and its refusals.

The same readers, worlds and stand-ins as the queue route's (`alert_queue_route.py`). **What runs for real:** the app, the route, its
right (`read_alert_queue`) and its place (`require_rules_place`, 403 `place_required`), the case's level check (made for a missing alert
too, on no case), the reader scoped to the alert's case, the queue's own read of the alert and its evidence as the reader
(`alert_queue.explain`, whose refusal is the same 404 `alert_not_found` for a missing alert and one the reader may not see), and the
names. The refusal's wait (`rules_place.sleep`) is not slept.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

import pytest

from . import alert_queue_route as queue
from .shapes import Ask, Golden

ROUTE_ID = "alert-address-route"
CLOCK_MODULES: tuple[str, ...] = queue.CLOCK_MODULES

#: The alerts the page opens, by id, and what each shows.
CLAIMED = "alert-wing-3"
CLOSING = "alert-words-7"
HOTLIST = "alert-wing-2"
CITING = "alert-wing-1"
SUPPRESSED = "alert-words-10"
MISSING = "alert-that-is-not-there"


def at(alert_id: str) -> Ask:
    return Ask(path=f"/v1/alerts/{alert_id}")


def goldens() -> list[Golden]:
    return [
        Golden("alerts", "official-analyst", [at(CLAIMED), at(CLOSING), at(HOTLIST), at(CITING), at(SUPPRESSED)]),
        # The hotlist alert, shared with the unit, read by an analyst who is not the hotlist's owner.
        Golden("alerts", "secret-analyst", [at(HOTLIST), at(queue.HIDDEN_ALERT)]),
        # Every refusal, each the route's own: a hidden alert and a missing one alike (404), another case's alert (404), the place not
        # offered (403 `place_required`), the right not held (403).
        Golden("refused", "official-analyst", [at(queue.HIDDEN_ALERT), at(MISSING)]),
        Golden("refused", "harbour-analyst", [at(CLAIMED)]),
        Golden("refused", "counts-only", [at(CLAIMED)]),
        Golden("refused", "no-right", [at(CLAIMED)]),
    ]


def run(chosen: Sequence[Golden], monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    return queue.answer(chosen, monkeypatch, ROUTE_ID)
