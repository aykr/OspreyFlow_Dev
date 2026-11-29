"""The report feed's goldens: `GET /v1/investigations/{id}/reports/feed?format=csv` (`services/api/app.py`,
`read_report_feed`), run in process over the report route's worlds and readers (`report_route.py`) for the alert
monitoring page's CSV download (slice GR3c).

**What runs for real:** the route, its right (`read_report_feed`, asked first), its viewer dependency, the figures'
computation (the same one as the report route's: `reports.case_report_and_withheld`), `reports.feed_rows` and the CSV
writer, the ledger row and the audit row (to the journey harness's stores), and the route's own `text/csv` answer.
**What stands in** is `report_route`'s, at the same seams, each asking for the reader. Two readers of different clearance
are each written their own CSV (rule 4: I15's pair, for the download); the analyst's role lacks the right; the outsider
holds no level.
"""

from __future__ import annotations

from typing import Any

import pytest

from . import report_route
from .shapes import Ask, Golden

ROUTE_ID = "report-feed"
CLOCK_MODULES = report_route.CLOCK_MODULES


def _ask(world: str, weeks: int) -> Ask:
    return Ask(path=f"/v1/investigations/{report_route.CASES[world]}/reports/feed", query={"format": "csv", "weeks": str(weeks)})


def goldens() -> list[Golden]:
    return [
        Golden("main", "official-editor", [_ask("main", 12), _ask("main", 4)]),
        Golden("main", "secret-editor", [_ask("main", 12)]),
        Golden("main", "analyst", [_ask("main", 12)]),
        Golden("main", "outsider", [_ask("main", 12)]),
        Golden("missing", "official-editor", [_ask("missing", 12)]),
        Golden("past-the-bound", "secret-editor", [_ask("past-the-bound", 12)]),
        Golden("cards", "official-editor", [_ask("cards", 12)]),
        # The keyboard case's download (AK3).
        Golden("keyboard", "official-editor", [_ask("keyboard", 12)]),
    ]


def run(chosen: list[Golden], monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    return report_route.run(chosen, monkeypatch, route_id=ROUTE_ID)
