"""The Rules and Monitoring page's reads' goldens (slice RM2a1): *What raises alerts*, `GET /v1/investigations/{id}/alert-sources`
(`services/api/app.py`, `read_alert_sources`), and the screening lists beneath it, `GET /v1/screening-lists` (`list_screening_lists`),
run in process for the GOV.UK rules page (`apps/pages/server/rules.ts`; `apps/pages/test/govuk/rules.test.ts`, `keyboard/rules.spec.ts`).

**What runs for real:** the app, both routes, their right (`require_right(read_alert_queue)`, asked first) and their place
(`require_rules_place`, 403 `place_required`), the case's viewer check (the same 404 for no level as for no case), **the whole of
`alert_sources.inventory`, `alert_sources.named` and `alert_queue.monitoring_queue`** (each row counted from the reader's own queue, the
evidence read as the reader, all or nothing, so an alert any of whose evidence is hidden is neither counted nor listed as suppressed),
`_team_names` over the app's custom-role store, the names (`principal_names`), the list route's `ListClearance` and its removal of
`schedule_owner`, both audit rows, and FastAPI's serialisation of `AlertSources` and `ScreeningListsOverview`.

**What stands in, at the narrowest seam:** the alert queue route's stand-ins (`alert_queue_route.py`: the queue store, the graph and the
analytics as the reader, the cases, the names, the teams), with this page's own case, readers and alerts added **only while this module
runs** (`monkeypatch.setitem`, so no other route's golden changes); the typology rule store's `list_for_case` (the case's rules); the
hotlist and monitor stores' `list_authorized` (**the reader's own watches only**, as the real stores' `WHERE owner_id` does); the pattern
store's `get_authorized`; and the screening list store's `subscriptions(cleared=…)`, **which answers only the lists whose marking the
reader's `ListClearance` holds**, as the real store's `WHERE` does (ADR-146 Amendment 7; rule 3).
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import UTC, date, datetime
from typing import Any

import pytest

from . import alert_queue_route as queue
from .shapes import Ask, Golden

ROUTE_ID = "rules-routes"
#: The queue's clock modules, and `alert_sources` (its 30 days are counted from now).
CLOCK_MODULES: tuple[str, ...] = (*queue.CLOCK_MODULES, "services.api.alert_sources")

CASE = "case-rules"
EMPTY_CASE = "case-rules-empty"
MISSING_CASE = "no-such-case"
#: The alert only the SECRET reader may count: its evidence names a node that needs SECRET.
HIDDEN = "alert-rules-hidden"
#: The list only the SECRET reader is cleared for.
SECRET_LIST = "Restricted watch list (synthetic)"

#: This page's readers, added to the queue's while this module runs. Each holds a Viewer's level on the cases named.
_READERS: dict[str, tuple[str, str, list[str], list[str]]] = {
    # An analyst (the place is offered) who owns a live hotlist and a stopped watched pattern.
    "rules-official": ("analyst-rules-official", "OFFICIAL", ["analyst"], [CASE, EMPTY_CASE]),
    # An analyst cleared for SECRET who owns no watch: the official reader's watches are not theirs to see.
    "rules-secret": ("analyst-rules-secret", "SECRET", ["analyst"], [CASE, EMPTY_CASE]),
    # The queue's read without the place (a data engineer): 403 `place_required`.
    "rules-no-place": ("engineer-rules", "SECRET", ["data_engineer"], [CASE]),
    # A level on the case and not the queue's read (the administrator): 403 `right_required`.
    "rules-no-right": ("administrator-rules", "SECRET", ["osprey-admin"], [CASE]),
    # An analyst with no level on this case: 404, as for a case that is not there.
    "rules-outsider": ("analyst-rules-outsider", "OFFICIAL", ["analyst"], []),
}
#: The people the rows name, by the name the identity provider gives them; an id not here has no name.
_PEOPLE = {"robin-rules": "Robin Rulewright", "analyst-rules-official": "Olu Official", "sam": "Sam Example"}

STRUCTURING = "structuring-rules"
DRAFT = "draft-rules"
ROUTED = "routed-rules"
HOTLIST = "h-rules"
STOPPED = "m-rules-stopped"


def _sources(case: str = CASE) -> Ask:
    return Ask(path=f"/v1/investigations/{case}/alert-sources")


LISTS = Ask(path="/v1/screening-lists")


def _about(case: str = CASE) -> list[Ask]:
    """Batch 9 (0.7.5, R52): the reads the inventory's *About* column makes, as the reader: the case's rules (a sentence rule's
    subject), and the reader's own hotlists (a hotlist's Look in), watches and saved patterns (a rule over several items' types)."""
    return [Ask(path=f"/v1/investigations/{case}/{part}") for part in ("rules", "hotlists", "monitors", "patterns")]


def goldens() -> list[Golden]:
    return [
        Golden("rules", "rules-official", [_sources(), LISTS, *_about()]),
        Golden("rules", "rules-secret", [_sources(), LISTS, *_about()]),
        Golden("empty", "rules-secret", [_sources(EMPTY_CASE), LISTS]),
        Golden("refused", "rules-no-place", [_sources(), LISTS]),
        Golden("refused", "rules-no-right", [_sources(), LISTS]),
        Golden("refused", "rules-outsider", [_sources(), _sources(MISSING_CASE)]),
    ]


# ------------------------------------------------------------------------------------------------ the world


def _rules() -> list[Any]:
    from schemas.domain import RuleSentence, SentenceRuleParams, StructuringParams, TypologyRule

    made = datetime(2026, 11, 1, 9, 0, tzinfo=UTC)
    sentence = SentenceRuleParams(pattern_id="p-rules", sentence=RuleSentence.model_validate({"subject": "Person", "team": "team",
                                                                                              "team_id": queue.TEAM}))  # fmt: skip
    return [
        TypologyRule(id=STRUCTURING, name="Payments just under the limit", investigation_id=CASE, owner_id="robin-rules", created_at=made,
                     status="active", dataset_id="harbour-extract", params=StructuringParams(threshold=10000, window_days=7, minimum_count=3)),
        # Made by someone the identity provider has no name for: the page says "someone", never the id.
        TypologyRule(id=DRAFT, name="Money moved on within the hour", investigation_id=CASE, owner_id="nameless-rules", created_at=made,
                     status="draft", params=StructuringParams(threshold=10000, window_days=7, minimum_count=3)),
        # Routed to the wing team (ADR-146 decision 8): its owner is the team, by the team's name.
        TypologyRule(id=ROUTED, name="Payments split across the team's accounts", investigation_id=CASE, owner_id="robin-rules",
                     created_at=made, status="active", params=sentence),
    ]  # fmt: skip


def _alerts() -> list[Any]:
    """The case's alerts: two of the structuring rule suppressed today (one by a person with no name), one the OFFICIAL reader may not
    see, two closed (one not of interest), and the official reader's hotlist's own."""
    from schemas.domain import Alert, AlertMode

    def alert(id_: str, rule_id: str, created: str, nodes: Sequence[str], **more: Any) -> Any:
        typology = "structuring" if rule_id.startswith("typology:") else None
        return Alert(id=id_, rule_id=rule_id, owner_id=more.pop("owner", "deployer"), mode=AlertMode.FULL, referent_node_ids=list(nodes),
                     investigation_id=CASE, created_at=datetime.fromisoformat(created), dataset_id="harbour-extract", typology=typology,
                     words=more.pop("words", "A synthetic finding"), **more)  # fmt: skip

    rule = f"typology:{STRUCTURING}"
    return [
        alert("alert-rules-1", rule, "2026-11-20T09:00:00+00:00", ["n-jordan"], suppressed_until=date(2026, 12, 1),
              suppress_reason="Waiting for the bank's reply", suppressed_by="sam"),
        alert("alert-rules-2", rule, "2026-11-21T09:00:00+00:00", ["n-avery"], suppressed_until=date(2026, 11, 30),
              suppress_reason="A known payroll run", suppressed_by="nameless-rules"),
        alert(HIDDEN, rule, "2026-11-22T09:00:00+00:00", ["n-jordan", "n-restricted"], edge_ids=["e-restricted"]),
        alert("alert-rules-closed-1", rule, "2026-10-01T09:00:00+00:00", ["n-jordan"], status="closed", disposition="false_positive",
              disposition_reason="Not of interest", decided_by="sam", decided_at=datetime(2026, 10, 2, tzinfo=UTC)),
        alert("alert-rules-closed-2", rule, "2026-10-03T09:00:00+00:00", ["n-jordan"], status="closed", disposition="true_positive",
              disposition_reason="Confirmed", decided_by="sam", decided_at=datetime(2026, 10, 4, tzinfo=UTC)),
        alert("alert-rules-hotlist", f"hotlist:{HOTLIST}", "2026-11-15T12:00:00+00:00", ["n-avery"], owner="analyst-rules-official"),
    ]  # fmt: skip


class Rules:
    """`TypologyRuleStore.list_for_case`: the case's rules, read by every member (ADR-109 ruling 3)."""

    async def list_for_case(self, investigation_id: str, principal: Any) -> list[Any]:
        return [r for r in _rules() if r.investigation_id == investigation_id]


class Watches:
    """The hotlist and monitor stores' `list_authorized`: the reader's own watches alone (the real stores' `WHERE owner_id`)."""

    def __init__(self, kind: str) -> None:
        self.kind = kind

    async def list_authorized(self, principal: Any) -> list[Any]:
        from schemas.domain import Hotlist, Monitor
        from services.api.watch_status import STOPPED_WHY

        made = datetime(2026, 11, 1, tzinfo=UTC)
        owner = "analyst-rules-official"
        held = (
            [Hotlist(id=HOTLIST, identifier="07700900789", identifier_typed="07700 900789", identifier_canonical=True, owner_id=owner,
                     review_date=date(2027, 2, 1), created_at=made, dataset_id="harbour-extract")]
            if self.kind == "hotlist"
            else [Monitor(id=STOPPED, pattern_id="p-gone", owner_id=owner, created_at=made, status="stopped", status_detail="revoked",
                          stopped_why=STOPPED_WHY["revoked"])]
        )  # fmt: skip
        return [w for w in held if w.owner_id == principal.id]

    async def get_authorized(self, hotlist_id: str, principal: Any) -> Any:
        """The queue's own hotlist read (the explanation's entry), for the queue's own worlds: answered as theirs."""
        return await queue.Hotlists().get_authorized(hotlist_id, principal)


class Patterns:
    """`PatternStore.get_authorized`: the stopped watch's pattern is gone (so the row is "Watched pattern", the route's own words)."""

    async def get_authorized(self, pattern_id: str, principal: Any, *, version: int | None = None) -> Any:
        from services.api.pattern_store import PatternNotFoundError

        raise PatternNotFoundError(pattern_id)

    async def list_authorized(self, principal: Any) -> list[Any]:
        """Batch 9 (the About column's read): the reader's own saved patterns, none of them the stopped watch's gone one."""
        return []


#: The deployment's lists, each with the marking the real store filters on.
def _lists() -> list[tuple[str, Any]]:
    from schemas.screening import ListSchedule, ScreeningListStatus

    return [
        ("OFFICIAL", ScreeningListStatus(
            list_name="Synthetic sanctions list", source="ofac_sdn", location="lists/synthetic-sdn.csv", synthetic=True,
            licence="Public domain (US government work)", version="2026-11-20", entries=1250,
            updated_at=datetime(2026, 11, 20, 6, 0, tzinfo=UTC), attempted_at=datetime(2026, 11, 20, 6, 0, tzinfo=UTC),
            schedule=ListSchedule.model_validate({"every": "daily", "hour": 6}), schedule_words="every day at 06:00",
            schedule_owner="engineer-rules", next_refresh=datetime(2026, 11, 24, 6, 0, tzinfo=UTC))),
        ("OFFICIAL", ScreeningListStatus(
            list_name="Synthetic UN list", source="un_consolidated", location="lists/synthetic-un.xml", synthetic=True,
            licence="Synthetic, made for OspreyFlow", licence_confirmed=False,
            licence_note="no open licence was found for the UN consolidated list, and the UN's general terms allow personal, "
                         "non-commercial use only")),
        ("SECRET", ScreeningListStatus(
            list_name=SECRET_LIST, source="ofsi_consolidated", location="lists/restricted.csv", synthetic=True,
            licence="Open Government Licence", version="2026-01-27", entries=40,
            updated_at=datetime(2026, 1, 27, 6, 0, tzinfo=UTC), attempted_at=datetime(2026, 11, 22, 6, 0, tzinfo=UTC),
            closed_note="the OFSI Consolidated List closed on 28 January 2026 and is no longer updated",
            failure="The last refresh could not read the file.")),
    ]  # fmt: skip


class Lists:
    """`ScreeningListStore.subscriptions`: only the lists whose marking the reader's clearance holds (the real store's `WHERE`)."""

    async def subscriptions(self, *, cleared: Any) -> list[Any]:
        return [status for marking, status in _lists() if marking in cleared.classifications]


class Names(queue.Names):
    async def display_names(self, ids: list[str]) -> dict[str, str]:
        return {**await super().display_names(ids), **{i: _PEOPLE[i] for i in ids if i in _PEOPLE}}


# ------------------------------------------------------------------------------------------------ the run


def _with_this_world(monkeypatch: pytest.MonkeyPatch) -> None:
    """This page's case, readers and alerts, added to the queue's stand-ins for this run alone."""
    from schemas.domain import Principal

    monkeypatch.setitem(queue.CASES, "rules", (CASE, "Rules review"))
    monkeypatch.setitem(queue.CASES, "rules-empty", (EMPTY_CASE, "A case with no rule"))
    for name, (id_, clearance, roles, cases) in _READERS.items():
        principal = Principal(id=id_, clearance=clearance, org_unit="unit-1", roles=roles)
        monkeypatch.setitem(queue.READERS, name, queue.Reader(principal, dict.fromkeys(cases, "viewer")))
    everything = queue.everything
    monkeypatch.setattr(queue, "everything", lambda: [*everything(), *_alerts()])


def run(chosen: Sequence[Golden], monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    from ontology.handling import load_uk_le_scheme
    from ontology.loader import load_default_ontology
    from services.api.app import (
        app,
        get_handling_scheme,
        get_hotlists_store,
        get_ontology,
        get_monitors_store,
        get_patterns_store,
        get_principal_names,
        get_screening_lists,
        get_typology_rules,
    )

    _with_this_world(monkeypatch)
    # Set before the queue's `answer`, which adds its own overrides beside these; `documents` puts every override back after.
    app.dependency_overrides.update({
        get_typology_rules: Rules, get_monitors_store: lambda: Watches("monitor"), get_patterns_store: Patterns,
        get_screening_lists: Lists, get_handling_scheme: load_uk_le_scheme,
        # R53: the hotlists' list (the About column's read) offers the kinds, from the core domain model.
        get_ontology: load_default_ontology,
    })  # fmt: skip
    return queue.answer(chosen, monkeypatch, ROUTE_ID, extra={get_principal_names: Names, get_hotlists_store: lambda: Watches("hotlist")})
