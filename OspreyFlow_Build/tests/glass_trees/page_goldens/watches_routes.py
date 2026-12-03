"""Watched patterns' goldens (slice RM3a): the reader's watches, `GET /v1/investigations/{id}/monitors` (`services/api/app.py`,
`list_monitors_route`), their saved patterns, `GET …/patterns` (`patterns_list_route`), a saved pattern watched, `POST …/monitors`
(`create_monitor_route`), and a watch's own schedule, `PUT …/monitors/{id}/schedule` (`set_monitor_schedule`), run in process for the
GOV.UK watches page (`apps/pages/server/watches.ts`; `apps/pages/test/govuk/watches.test.ts`).

**What runs for real:** the app and the four routes, their rights (`keep_watches`, `investigate`) and the place (`require_rules_place`),
the case's Viewer and Editor checks, the drawn case's refusal (`refuse_rules_in_a_drawn_case_as_editor`), the pattern's ownership proved
first (`patterns_store.get_authorized`, the same missing pattern for another's), the monitor's dataset taken from its pattern's, FastAPI's
validation of `CreateMonitorRequest` and `MonitorScheduleInput` (a weekly schedule names its day; a daily one none), and the audit rows.

**What stands in, at the narrowest seam:** the alert queue's stand-ins for the cases and the audit (`alert_queue_route.py`), with this
page's case and readers added only while it runs; the pattern store (each reader's own patterns alone, as the real store's `WHERE owner_id`
is; another's is missing); and the monitor store (each reader's own watches alone, the same `WHERE owner_id`; a schedule set on another's
is missing), each golden its own, so the reads after a write answer what it left.
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any

import pytest

from . import alert_queue_route as queue
from .shapes import Ask, Golden

ROUTE_ID = "watches-routes"
CLOCK_MODULES: tuple[str, ...] = queue.CLOCK_MODULES

CASE = "case-watching"
DRAWN_CASE = "case-watching-drawn"
OWNER, OTHER = "analyst-watch-owner", "analyst-watch-other"
#: The owner's two saved patterns, and the other reader's one.
PAYEES, MIDNIGHT, THEIRS = "pat-new-payees", "pat-midnight-calls", "pat-theirs"
#: The owner's watches: one on a pattern they hold, one on a pattern they can no longer read; and the other reader's.
WATCHING, ORPHANED, OTHERS = "m-payees", "m-orphaned", "m-theirs"

_READERS: dict[str, tuple[str, list[str], dict[str, str]]] = {
    "watch-owner": (OWNER, ["analyst"], {CASE: "editor"}),
    "watch-other": (OTHER, ["analyst"], {CASE: "editor"}),
    # A Rule author: the place is offered, and neither `keep_watches` nor `investigate` is held.
    "watch-no-right": ("writer-watch", ["rule_author"], {CASE: "author"}),
    # A data engineer: the place is not offered.
    "watch-no-place": ("engineer-watch", ["data_engineer"], {CASE: "author"}),
    "watch-outsider": ("analyst-watch-outsider", ["analyst"], {}),
    "watch-drawn": ("analyst-watch-drawn", ["analyst"], {DRAWN_CASE: "editor"}),
}


def _path(rest: str, case: str = CASE) -> str:
    return f"/v1/investigations/{case}{rest}"


MONITORS = Ask(path=_path("/monitors"))
PATTERNS = Ask(path=_path("/patterns"))
#: RM3b: the page also reads the reader's hotlists.
HOTLISTS = Ask(path=_path("/hotlists"))


def watch(pattern_id: str, case: str = CASE) -> Ask:
    return Ask(path=_path("/monitors", case), method="POST", json={"pattern_id": pattern_id})


def schedule(monitor_id: str, body: dict[str, Any]) -> Ask:
    return Ask(path=_path(f"/monitors/{monitor_id}/schedule"), method="PUT", json=body)


WEEKLY = {"every": "weekly", "hour": 9, "weekday": 2}


def goldens() -> list[Golden]:
    page = [MONITORS, PATTERNS, HOTLISTS]
    return [
        # The page, a saved pattern watched, the page, a watch's schedule set weekly, the page.
        Golden("watching", "watch-owner", [*page, watch(MIDNIGHT), *page, schedule(WATCHING, WEEKLY), *page]),
        Golden("watching", "watch-other", [*page, schedule(WATCHING, WEEKLY), *page, watch(PAYEES)]),
        # Bodies the page never sends, refused by the route itself: a weekly schedule with no day, a daily one with a day.
        Golden("shapes", "watch-other", [schedule(OTHERS, {"every": "weekly", "hour": 9}), schedule(OTHERS, {"every": "daily", "hour": 9, "weekday": 2})]),
        Golden("refused", "watch-no-right", [*page]),
        Golden("refused", "watch-no-place", [*page]),
        Golden("refused", "watch-outsider", [*page, Ask(path=_path("/monitors", "no-such-case"))]),
        Golden("drawn", "watch-drawn", [Ask(path=_path("/monitors", DRAWN_CASE)), Ask(path=_path("/patterns", DRAWN_CASE)),
                                        Ask(path=_path("/hotlists", DRAWN_CASE)), watch("pat-drawn", DRAWN_CASE),
                                        Ask(path=_path("/monitors", DRAWN_CASE)), Ask(path=_path("/patterns", DRAWN_CASE)),
                                        Ask(path=_path("/hotlists", DRAWN_CASE))]),
    ]  # fmt: skip


# ------------------------------------------------------------------------------------------------ the world

_MADE = datetime(2026, 11, 10, 9, 0, tzinfo=UTC)


def _pattern(pattern_id: str, name: str, owner: str) -> Any:
    from schemas.domain import PatternNode, PatternQuery, SavedPattern

    return SavedPattern(id=f"sp-{pattern_id}", pattern_id=pattern_id, version=1, name=name, owner_id=owner, created_at=_MADE,
                        definition=PatternQuery(nodes=[PatternNode(var="subject", entity_type="Person")], edges=[]), dataset_id="harbour-extract")  # fmt: skip


class Patterns:
    """`PatternStore`'s reads: the reader's own patterns alone; another's is the same missing pattern as one not there."""

    def __init__(self) -> None:
        self.held = [_pattern(PAYEES, "Payments to new payees", OWNER), _pattern(MIDNIGHT, "Calls after midnight", OWNER),
                     _pattern(THEIRS, "Someone else's pattern", OTHER), _pattern("pat-drawn", "On a drawn board", "analyst-watch-drawn")]  # fmt: skip

    async def list_authorized(self, principal: Any) -> list[Any]:
        return [p for p in self.held if p.owner_id == principal.id]

    async def get_authorized(self, pattern_id: str, principal: Any, *, version: int | None = None) -> Any:
        from services.api.pattern_store import PatternNotFoundError

        for p in self.held:
            if p.pattern_id == pattern_id and p.owner_id == principal.id:
                return p
        raise PatternNotFoundError(pattern_id)


class Monitors:
    """`MonitorStore`'s reads and writes: the reader's own watches alone (`WHERE owner_id`); another's is missing."""

    def __init__(self) -> None:
        from schemas.domain import Monitor

        self.held = [
            Monitor(id=WATCHING, pattern_id=PAYEES, owner_id=OWNER, created_at=_MADE, dataset_id="harbour-extract"),
            Monitor(id=ORPHANED, pattern_id="pat-deleted", owner_id=OWNER, created_at=_MADE, dataset_id="harbour-extract", every="never"),
            Monitor(id=OTHERS, pattern_id=THEIRS, owner_id=OTHER, created_at=_MADE, dataset_id="harbour-extract", every="weekly", hour=7,
                    weekday=5),
        ]  # fmt: skip
        self.made = 0

    async def list_authorized(self, principal: Any) -> list[Any]:
        return [m for m in self.held if m.owner_id == principal.id]

    async def create(self, principal: Any, *, pattern_id: str) -> Any:
        from schemas.domain import Monitor

        self.made += 1
        dataset = principal.datasets[0] if principal.datasets else None
        monitor = Monitor(id=f"m-new-{self.made}", pattern_id=pattern_id, owner_id=principal.id, created_at=_MADE, dataset_id=dataset)
        self.held.append(monitor)
        return monitor

    async def set_schedule(self, monitor_id: str, principal: Any, schedule: Any) -> Any:
        from services.api.monitors import MonitorNotFoundError

        for i, m in enumerate(self.held):
            if m.id == monitor_id and m.owner_id == principal.id:
                self.held[i] = m.model_copy(update={"every": schedule.every, "hour": schedule.hour, "weekday": schedule.weekday})
                return self.held[i]
        raise MonitorNotFoundError(monitor_id)


def _datasets() -> Any:
    """The case's one dataset, a source; the drawn case's, a drawn board (on which no watch runs until it is merged)."""
    from services.api.datasets import DRAWN, Dataset, InMemoryDatasetStore

    store = InMemoryDatasetStore()
    store.add(Dataset(id="harbour-extract", name="Harbour payments (synthetic)", owning_unit="unit-1", created_at=_MADE, created_by="eng"))
    store.add(Dataset(id="ds-drawn", name="A drawn board", owning_unit="unit-1", created_at=_MADE, created_by="eng", kind=DRAWN))
    store.cases[CASE] = ["harbour-extract"]
    store.cases[DRAWN_CASE] = ["ds-drawn"]
    return store


# ------------------------------------------------------------------------------------------------ the run


def run(chosen: Sequence[Golden], monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    from schemas.domain import Principal
    from services.api.app import get_datasets, get_monitors_store, get_patterns_store, get_ontology
    from ontology.loader import load_default_ontology

    monkeypatch.setitem(queue.CASES, "watching", (CASE, "Watching"))
    monkeypatch.setitem(queue.CASES, "watching-drawn", (DRAWN_CASE, "Watching a drawn board"))
    for name, (id_, roles, levels) in _READERS.items():
        monkeypatch.setitem(queue.READERS, name, queue.Reader(Principal(id=id_, clearance="OFFICIAL", org_unit="unit-1", roles=roles), levels))
    out: dict[str, Any] = {}
    for golden in chosen:
        datasets = _datasets()
        from services.api.app import get_hotlists_store, get_monitoring_settings
        from services.api.config import MonitoringSettings

        from . import hotlists_routes

        extra = {get_monitors_store: queue._the(Monitors()), get_patterns_store: queue._the(Patterns()), get_datasets: queue._the(datasets),
                 get_hotlists_store: queue._the(hotlists_routes.Hotlists()), get_monitoring_settings: queue._the(MonitoringSettings()),
                 get_ontology: queue._the(load_default_ontology())}  # fmt: skip
        out.update(queue.answer([golden], monkeypatch, ROUTE_ID, extra=extra))
    return out
