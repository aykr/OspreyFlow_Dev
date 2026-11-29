"""The case list's goldens (slice RM1b): `GET /v1/investigations` (`services/api/app.py`, `list_investigations`), the cases the
reader holds a level on, which the alert queue page reads beside the queue (`apps/pages/server/alertQueue.ts`: the links of
`/alert-queue`, and the case's name in the caption).

The same readers, cases and stand-ins as the queue route's (`alert_queue_route.py`), so a case named in one golden is the case
named in the other. **What runs for real:** the app, the route, its packs derived from the case's dataset (none chosen, so the
stored packs stand), the case's datasets as the reader reads them, and FastAPI's serialisation of `InvestigationListing`. **What
stands in:** the case store (`Cases.list_for`, each reader's own levels and nothing else: a case they hold no level on is not
listed) and the dataset store.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

import pytest

from . import alert_queue_route as queue
from .shapes import Ask, Golden

ROUTE_ID = "case-list-route"
CLOCK_MODULES: tuple[str, ...] = ("services.api.app",)

LIST = Ask(path="/v1/investigations")
#: The readers the page signs in as: each one's own list.
LISTED = ("official-analyst", "secret-analyst", "harbour-analyst", "no-right", "counts-only", "nobody", "filter-official", "filter-secret")


def goldens() -> list[Golden]:
    return [Golden("cases", reader, [LIST]) for reader in LISTED]


def run(chosen: Sequence[Golden], monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    return queue.answer(chosen, monkeypatch, ROUTE_ID)
