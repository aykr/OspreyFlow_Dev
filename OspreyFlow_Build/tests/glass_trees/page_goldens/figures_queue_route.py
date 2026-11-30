"""The alert queue's goldens for the figures page (module named `figures_queue_route` beside the queue page's `alert_queue_route`; catch-up, 29 November 2026): `GET /v1/investigations/{id}/alert-queue` (`services/api/app.py`, `read_alert_queue`), run in
process over the report route's worlds and readers (`report_route.py`), for the *Alerts* panel's newest alerts on the alert
monitoring page (slice GR3d; React's `fetchNewestAlerts`, which asks the route with no query: the active alerts).

**What runs for real:** the route, its right (`read_alert_queue`), `require_queue_rows` (the rows only to a reader Rules and
Monitoring is offered to and to the Reports Viewer: a data engineer is refused them, 403), its viewer dependency, the audit
row, and FastAPI's serialisation of `QueuedAlert`. **What stands in**, at the seam the report route's goldens use: the queue's
read (`alert_queue.monitoring_queue`, which reads the alert store and the graph) is `queue_rows_as_the_reader`, the world's
alerts filtered by `report_route.seen_by` **as the reader it is handed** and by the statuses the route asks for.

One golden for each world and reader whose figures page the page tests draw (a drawn page reads the queue once): not for a reader
past a bound (that page draws no figure and reads no queue), nor a refused reader, nor a missing case.
"""

from __future__ import annotations

from typing import Any

import pytest

from schemas.domain import Principal

from . import report_route
from .shapes import Ask, Golden

ROUTE_ID = "alert-queue"
CLOCK_MODULES = (*report_route.CLOCK_MODULES, "services.api.alert_queue")
_NO_QUEUE = {"past-the-bound", "customers-past-the-bound", "missing"}


def goldens() -> list[Golden]:
    seen: list[Golden] = []
    for golden in report_route.goldens():
        # A world past its bound draws no figure for the reader past it, so reads no queue; the reader under it does.
        under_the_bound = golden.world == "past-the-bound" and golden.reader == "official-editor"
        if (golden.world in _NO_QUEUE and not under_the_bound) or golden.reader in ("no-right", "outsider"):
            continue
        if any(g.world == golden.world and g.reader == golden.reader for g in seen):
            continue
        seen.append(Golden(golden.world, golden.reader, [Ask(path=f"/v1/investigations/{report_route.CASES[golden.world]}/alert-queue")]))
    return seen


async def queue_rows_as_the_reader(store: Any, graph: Any, analytics: Any, investigation_id: str, reader: Principal, *,
                                   statuses: list[str] | None = None, **kwargs: Any) -> list[Any]:  # fmt: skip
    rows = report_route.seen_by(report_route.world_of(investigation_id), reader)
    return [q for q in rows if statuses is None or q.alert.status in statuses]


def run(chosen: list[Golden], monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    from services.api import alert_queue

    # After the journey harness's own stand-in for the queue (it answers no rows), so this one is the one the route reads.
    original = report_route._journey_client_hook

    def hook(mp: pytest.MonkeyPatch) -> None:
        original(mp)
        mp.setattr(alert_queue, "monitoring_queue", queue_rows_as_the_reader)

    return report_route.run(chosen, monkeypatch, route_id=ROUTE_ID, after_harness=hook)
