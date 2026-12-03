"""Hotlists' goldens (slice RM3b): the reader's hotlists, `GET /v1/investigations/{id}/hotlists` (`services/api/app.py`,
`list_hotlists_route`), a new hotlist, `POST …/hotlists` (`create_hotlist_route`), and who its alerts reach changed,
`PUT …/hotlists/{id}/audience` (`set_hotlist_audience_route`), run in process for the GOV.UK watches page (`apps/pages/server/watches.ts`;
`apps/pages/test/govuk/hotlists.test.ts`).

**What runs for real:** the app and the three routes, their right (`keep_watches`) and the place, the case's Viewer and Editor checks, the
deployment's audience setting read (`MonitoringSettings`: the default audience and whether owners may choose), **the audience refusal**
(`HotlistAudienceFixed`, 403 `hotlist_audience_fixed`, in the route's own words), FastAPI's validation of `CreateHotlistRequest` (a real
date), and the audit rows.

**What stands in, at the narrowest seam:** RM3a's world (`watches_routes.py`: the case and readers) and the alert queue's stand-ins; the
deployment's monitoring settings (one world where owners may choose, one where they may not); the hotlist store (each reader's own
hotlists alone, as the real store's `WHERE owner_id`; another's is missing); and the alert store's `publish_rule_facts` (the trends'
concern, ADR-134 decision 3: nothing to publish here).
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import UTC, date, datetime
from typing import Any

import pytest

from . import alert_queue_route as queue
from . import watches_routes as watches
from .shapes import Ask, Golden

ROUTE_ID = "hotlists-routes"
CLOCK_MODULES: tuple[str, ...] = queue.CLOCK_MODULES

CASE = watches.CASE
MINE, TEAMS, THEIRS = "h-mine", "h-team", "h-theirs"
#: A synthetic identifier the page test types (rule 9), and its review date.
TYPED = "07700 900111"
REVIEW = "2027-03-01"

HOTLISTS = watches.HOTLISTS


def create(body: dict[str, Any]) -> Ask:
    return Ask(path=f"/v1/investigations/{CASE}/hotlists", method="POST", json=body)


def audience(hotlist_id: str, value: str) -> Ask:
    return Ask(path=f"/v1/investigations/{CASE}/hotlists/{hotlist_id}/audience", method="PUT", json={"audience": value})


_FIXED_READER = "watch-fixed"


def goldens() -> list[Golden]:
    page = [watches.MONITORS, watches.PATTERNS, HOTLISTS]
    return [
        # Owners may choose: the page, a hotlist made for the team, the page, one hotlist's audience changed, the page.
        Golden("hotlists", "watch-owner", [*page, create({"identifier": TYPED, "review_date": REVIEW, "audience": "team"}), *page,
                                           audience(MINE, "team"), *page]),
        Golden("hotlists", "watch-other", [*page, audience(MINE, "team"), *page]),
        # The deployment fixes the audience: no audience sent, and a choice posted by hand refused in the route's words.
        Golden("fixed", _FIXED_READER, [*page, create({"identifier": TYPED, "review_date": REVIEW}), *page,
                                        audience("h-fixed", "team"), *page]),
        Golden("shapes", "watch-owner", [create({"identifier": TYPED, "review_date": "2027-02-30"})]),
        Golden("refused", "watch-no-right", [watches.MONITORS, HOTLISTS]),
    ]  # fmt: skip


class Hotlists:
    """`HotlistStore`: the reader's own hotlists alone (`WHERE owner_id`); another's is the same missing hotlist as one not there."""

    def __init__(self) -> None:
        from schemas.domain import Hotlist

        made = datetime(2026, 11, 10, 9, 0, tzinfo=UTC)

        def one(id_: str, typed: str, owner: str, review: date, **more: Any) -> Any:
            return Hotlist(id=id_, identifier=typed.replace(" ", ""), identifier_typed=typed, identifier_canonical=True, owner_id=owner,
                           review_date=review, created_at=made, dataset_id="harbour-extract", **more)  # fmt: skip

        self.held = [
            one(MINE, "07700 900222", watches.OWNER, date(2027, 1, 15)),
            one(TEAMS, "orders@example.org", watches.OWNER, date(2027, 2, 1), audience="team"),
            one(THEIRS, "07700 900333", watches.OTHER, date(2027, 1, 20)),
            one("h-fixed", "07700 900444", "analyst-watch-fixed", date(2027, 1, 25)),
        ]
        self.made = 0

    async def list_authorized(self, principal: Any) -> list[Any]:
        return [h for h in self.held if h.owner_id == principal.id]

    async def get_authorized(self, hotlist_id: str, principal: Any) -> Any:
        from services.api.hotlists import HotlistNotFoundError

        for h in self.held:
            if h.id == hotlist_id and h.owner_id == principal.id:
                return h
        raise HotlistNotFoundError(hotlist_id)

    async def create(self, principal: Any, *, identifier: str, review_date: date, audience: str, match: str = "exact",
                     look_in: str = "any") -> Any:  # fmt: skip
        from schemas.domain import Hotlist

        self.made += 1
        hotlist = Hotlist(id=f"h-new-{self.made}", identifier=identifier.replace(" ", ""), identifier_typed=identifier, identifier_canonical=True,
                          owner_id=principal.id, review_date=review_date, created_at=datetime(2026, 11, 23, 9, 0, tzinfo=UTC), audience=audience,
                          match=match, look_in=look_in)  # fmt: skip
        self.held.append(hotlist)
        return hotlist

    async def set_audience(self, hotlist_id: str, principal: Any, audience: str) -> Any:
        found = await self.get_authorized(hotlist_id, principal)
        changed = found.model_copy(update={"audience": audience})
        self.held = [changed if h.id == hotlist_id else h for h in self.held]
        return changed


class Alerts(queue.QueueStore):
    async def publish_rule_facts(self, rule_id: str) -> None:
        """The trends' facts kept again (ADR-134 decision 3): nothing to publish in this world."""


def run(chosen: Sequence[Golden], monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    from schemas.domain import Principal
    from ontology.loader import load_default_ontology
    from services.api.app import get_datasets, get_hotlists_store, get_monitoring_settings, get_monitors_store, get_ontology, get_patterns_store
    from services.api.config import MonitoringSettings

    monkeypatch.setitem(queue.CASES, "watching", (CASE, "Watching"))
    readers = {**watches._READERS, _FIXED_READER: ("analyst-watch-fixed", ["analyst"], {CASE: "editor"})}
    for name, (id_, roles, levels) in readers.items():
        monkeypatch.setitem(queue.READERS, name, queue.Reader(Principal(id=id_, clearance="OFFICIAL", org_unit="unit-1", roles=roles), levels))
    out: dict[str, Any] = {}
    for golden in chosen:
        settings = MonitoringSettings(hotlist_audience="only_me", hotlist_audience_editable=golden.world != "fixed")
        extra = {get_monitors_store: queue._the(watches.Monitors()), get_patterns_store: queue._the(watches.Patterns()),
                 get_datasets: queue._the(watches._datasets()), get_hotlists_store: queue._the(Hotlists()),
                 get_monitoring_settings: queue._the(settings),
                 # R53: the kinds a hotlist may look in, and the value's check, read the core domain model.
                 get_ontology: queue._the(load_default_ontology())}  # fmt: skip
        out.update(queue.answer([golden], monkeypatch, ROUTE_ID, extra=extra, store=Alerts))
    return out
