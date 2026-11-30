"""The signed-in person's rights: `GET /v1/me/rights` (`services/api/app.py`, `my_rights_route`), run in process for the
readers of the report route's worlds (`report_route.py`), for the Reports places' navigation and the CSV download's link
(slice GR3c). The route reads the principal's roles alone (`rights_for`), so the world is the reader: one golden each, under
the world `me`. "Not a gate": every route still asks its own right, and the page draws a place or a link from this only.
"""

from __future__ import annotations

from typing import Any

import pytest

from . import report_route
from .shapes import Ask, Golden

ROUTE_ID = "me-rights"
CLOCK_MODULES = report_route.CLOCK_MODULES


def goldens() -> list[Golden]:
    return [Golden("me", reader, [Ask(path="/v1/me/rights")]) for reader in report_route.READERS]


def run(chosen: list[Golden], monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    return report_route.run(chosen, monkeypatch, route_id=ROUTE_ID)
