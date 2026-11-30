"""An alert's explanation in its case's goldens (slice RM1c): `GET /v1/investigations/{id}/alert-queue/{alert_id}` (`services/api/app.py`,
`explain_alert`), which the GOV.UK alert page reads second, in the case the address named, for what the address leaves out.

**Why a second read** (RM1c's finding): the address answers `alert_queue.explain`'s explanation and the names, and nothing more, although
its docstring says it is "read as `explain_alert` reads it". `explain_alert` adds the lead's tools (`_with_lead_tools`: the routed team,
its name, whether the reader leads it, and whether the alert is suppressed today) and *what fired it* (`with_what_fired_it`: the
hotlist's entry, to its owner alone, and each matched node's sources). React reads it the same way: the address for the case
(`apps/workspace/src/alerts/address.ts`), then the queue's explanation in that case (`AlertQueue.tsx`, `explainAlert`).

The same readers, worlds and stand-ins as the queue route's, and the hotlist store (`Hotlists`, owner alone).
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

import pytest

from . import alert_address_route as address
from . import alert_queue_route as queue
from .shapes import Ask, Golden

ROUTE_ID = "alert-explain-route"
CLOCK_MODULES: tuple[str, ...] = queue.CLOCK_MODULES


def explain(alert_id: str) -> Ask:
    case = next(a.investigation_id for a in queue.everything() if a.id == alert_id)
    return Ask(path=f"/v1/investigations/{case}/alert-queue/{alert_id}")


def goldens() -> list[Golden]:
    return [
        Golden("alerts", "official-analyst", [explain(i) for i in (address.CLAIMED, address.CLOSING, address.HOTLIST, address.CITING,
                                                                   address.SUPPRESSED)]),  # fmt: skip
        Golden("alerts", "secret-analyst", [explain(address.HOTLIST), explain(queue.HIDDEN_ALERT)]),
    ]


def run(chosen: Sequence[Golden], monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    return queue.answer(chosen, monkeypatch, ROUTE_ID)
