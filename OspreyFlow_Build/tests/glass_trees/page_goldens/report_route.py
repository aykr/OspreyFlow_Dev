"""The report route's goldens: `GET /v1/investigations/{id}/reports` (`services/api/app.py`, `read_case_report`), run in
process over synthetic worlds for the GOV.UK alert monitoring page (`apps/pages/test/govuk/alert-monitoring.test.ts`).

**What runs for real:** the app, the route, its right (`require_right(read_reports)`, asked first), its viewer dependency
(level Viewer, the same 404 for no level as for no case), its `weeks` query (FastAPI's 422 outside 1 to 52), every figure
of `services/api/reports.py` (the bound, the period, the team view, the held rows for Editors and above, POLE), the
export-ledger row and the audit row (written to the journey harness's stores, which keep nothing), and FastAPI's
serialisation of `ReportFigures`.

**What stands in, at the narrowest seam** (the pattern of `test_govuk_alert_monitoring_scenario.py`'s I15 half):

* the queue's all-or-nothing read (`reports.monitoring_queue_and_left_out`, which reads the graph) is `queue_as_the_reader`:
  the world's alerts, each citing a node that needs a clearance, filtered by `seen_by` **as the reader it is handed**;
* the case store is `Cases`: each reader's level on each case, and for anyone else the `InvestigationNotFoundError` a case
  that is not there gets (as `InvestigationStore.get_authorized` answers);
* the held rows are `HeldRows`: each row with a status and the clearance it needs, counted by `held_seen_by` as the reader;
* the alert store's borrowed-layer flag is the conformance fake `UnlimitedReachAlerts` (`report_store_fakes.py`);
* everything else past the case's check is the journey harness's (`test_reports_viewer_journey._journey_client`).

A stand-in that did not ask for the reader would fail I15's leak check (`test_page_goldens.py`, case 6), which runs on the
goldens on disk as well as on the route's answers now.

**The worlds.** `main` (`case-wing`) is the page test's `alertsOf()` world: eight alerts the OFFICIAL reader may see (five
structuring, two rapid movement, one hotlist match) and seven of a typology only the SECRET reader may, over the weeks of 9
and 16 November 2026. `empty` (`case-quiet`) has no alert. `past-the-bound` (`case-busy`) holds more alerts in the period
than `ALERT_BOUND` for the SECRET reader and fewer for the OFFICIAL one: the bound is counted from what the reader sees.
`missing` asks a case that is not there. All synthetic (rule 9).
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from functools import cache
from typing import Any

import pytest

from schemas.domain import Principal

from .shapes import Ask, Golden

ROUTE_ID = "report-route"
#: Every module on the route's path that reads the clock: `read_case_report`'s `today` (`app`), the figures' `generated_at`
#: (`reports`), and the POLE counts' `counted_at` when the counts are taken fresh (`explore`).
CLOCK_MODULES: tuple[str, ...] = ("services.api.app", "services.api.reports", "services.api.explore")

CASES = {"main": "case-wing", "empty": "case-quiet", "past-the-bound": "case-busy", "missing": "case-that-is-not-there"}
SECRET_ONLY_TYPOLOGY = "circular_flow"
#: What the OFFICIAL reader may see of `main`: 7 typology alerts (`alerts_total`), 8 raised of every kind, 5 open, and the
#: held rows of their marking. The leak check reads the golden against these.
OFFICIAL_MAIN: dict[str, Any] = {"total": 7, "raised": 8, "open": 5, "held": {"held": 2, "released": 5, "rejected": 1}}

_RANK = {"OFFICIAL": 0, "SECRET": 1}
_NODE_NEEDS = {"n-official": "OFFICIAL", "n-secret": "SECRET"}


@dataclass(frozen=True)
class Reader:
    principal: Principal
    #: The level held on each case; a case not named is one the person holds no level on.
    levels: dict[str, str] = field(default_factory=dict)


def _reader(id_: str, clearance: str, levels: dict[str, str], roles: Sequence[str] = ("reports_viewer",)) -> Reader:
    return Reader(Principal(id=id_, clearance=clearance, org_unit="unit-1", roles=list(roles)), levels)


_EDITOR_ON_ALL = {CASES["main"]: "editor", CASES["empty"]: "editor", CASES["past-the-bound"]: "editor"}
READERS: dict[str, Reader] = {
    "official-editor": _reader("reader-official", "OFFICIAL", _EDITOR_ON_ALL),
    "secret-editor": _reader("reader-secret", "SECRET", _EDITOR_ON_ALL),
    "official-viewer": _reader("viewer", "OFFICIAL", {CASES["main"]: "viewer", CASES["empty"]: "viewer"}),
    # Holds a level on the case and lacks the right: the right is asked first, so the level is never reached.
    "no-right": _reader("no-right", "SECRET", {CASES["main"]: "editor"}, roles=("viewer",)),
    # Holds the right and no level on any case.
    "outsider": _reader("outsider", "OFFICIAL", {}),
}


def _ask(world: str, weeks: int) -> Ask:
    return Ask(path=f"/v1/investigations/{CASES[world]}/reports", query={"weeks": str(weeks)})


def goldens() -> list[Golden]:
    return [
        Golden("main", "official-editor", [_ask("main", 12), _ask("main", 4), _ask("main", 0)]),
        Golden("main", "secret-editor", [_ask("main", 12), _ask("main", 4)]),
        Golden("main", "official-viewer", [_ask("main", 12)]),
        Golden("main", "no-right", [_ask("main", 12)]),
        Golden("main", "outsider", [_ask("main", 12)]),
        Golden("empty", "official-editor", [_ask("empty", 12)]),
        Golden("empty", "official-viewer", [_ask("empty", 12)]),
        Golden("empty", "secret-editor", [_ask("empty", 12)]),
        Golden("past-the-bound", "secret-editor", [_ask("past-the-bound", 12), _ask("past-the-bound", 4)]),
        Golden("past-the-bound", "official-editor", [_ask("past-the-bound", 12)]),
        Golden("missing", "official-editor", [_ask("missing", 12)]),
        Golden("missing", "no-right", [_ask("missing", 12)]),
    ]


# ------------------------------------------------------------------------------------------------ the worlds


def _at(day: str, hours: float = 0) -> datetime:
    return datetime.fromisoformat(f"{day}T00:00:00+00:00") + timedelta(hours=hours)


def _alert(number: int, *, day: str, kind: str = "typology", typology: str | None = "structuring", node: str = "n-official",
           closed_as: str | None = None, took_hours: float = 0) -> Any:  # fmt: skip
    from schemas.domain import Alert, AlertMode, QueuedAlert

    closed = {"status": "closed", "disposition": closed_as, "decided_at": _at(day, took_hours)} if closed_as else {}
    alert = Alert(id=f"a-{number}", rule_id=f"{kind}:{typology or 'r'}", owner_id="raiser", mode=AlertMode.FULL,
                  created_at=_at(day), typology=typology if kind == "typology" else None, referent_node_ids=[node],
                  **closed)  # fmt: skip
    return QueuedAlert(alert=alert, summary="", kind=kind)


@cache
def world_of(case_id: str) -> tuple[Any, ...]:
    """Each case's alerts, whoever reads them: the reader's view is `seen_by`'s."""
    if case_id == CASES["main"]:
        made = [
            _alert(1, day="2026-11-09"),
            _alert(2, day="2026-11-09", closed_as="false_positive", took_hours=2),
            _alert(3, day="2026-11-09", closed_as="true_positive", took_hours=72),
            _alert(4, day="2026-11-09", kind="hotlist", typology=None),
            _alert(5, day="2026-11-16"),
            _alert(6, day="2026-11-16", closed_as="false_positive", took_hours=2),
            _alert(7, day="2026-11-16", typology="rapid_movement"),
            _alert(8, day="2026-11-16", typology="rapid_movement"),
        ]
        made += [_alert(9 + i, day="2026-11-16", typology=SECRET_ONLY_TYPOLOGY, node="n-secret") for i in range(7)]
        return tuple(made)
    if case_id == CASES["past-the-bound"]:
        from services.api.reports import ALERT_BOUND

        # Five fewer than the bound for the OFFICIAL reader, five more for the SECRET one, all within the last four weeks.
        official = [_alert(i, day="2026-11-16") for i in range(ALERT_BOUND - 5)]
        secret = [_alert(ALERT_BOUND + i, day="2026-11-16", typology=SECRET_ONLY_TYPOLOGY, node="n-secret") for i in range(10)]
        return tuple(official + secret)
    return ()


def seen_by(alerts: Sequence[Any], reader: Principal) -> list[Any]:
    """The all-or-nothing check, as the reader: an alert citing anything above the reader's clearance is in nothing."""
    rank = _RANK[reader.clearance]
    return [q for q in alerts if all(_RANK[_NODE_NEEDS[n]] <= rank for n in q.alert.referent_node_ids)]


async def queue_as_the_reader(store: Any, graph: Any, analytics: Any, investigation_id: str, reader: Principal,
                              **kwargs: Any) -> tuple[list[Any], bool]:  # fmt: skip
    world = world_of(investigation_id)
    shown = seen_by(world, reader)
    return shown, len(shown) != len(world)


#: Each case's held rows, as (status, the clearance a row needs): one held row on `main` only the SECRET reader may see.
HELD = {
    CASES["main"]: [("held", "OFFICIAL")] * 2 + [("held", "SECRET")] + [("released", "OFFICIAL")] * 5 + [("rejected", "OFFICIAL")],
    CASES["empty"]: [("held", "OFFICIAL")] * 2 + [("released", "OFFICIAL")] * 5 + [("rejected", "OFFICIAL")],
}


def held_seen_by(rows: Sequence[tuple[str, str]], reader: Principal) -> list[tuple[str, str]]:
    return [r for r in rows if _RANK[r[1]] <= _RANK[reader.clearance]]


class HeldRows:
    """`HeldRowStore`'s two reads the report asks, each as the reader (the real store asks marking and reach in SQL)."""

    async def list_authorized(self, investigation_id: str, principal: Principal, *, status: str = "held") -> list[Any]:
        return [r for r in held_seen_by(HELD.get(investigation_id, []), principal) if r[0] == status]

    async def left_out_for(self, investigation_id: str, principal: Principal, *, status: str = "held") -> bool:
        every = [r for r in HELD.get(investigation_id, []) if r[0] == status]
        return len(every) != len(await self.list_authorized(investigation_id, principal, status=status))


class Cases:
    """The case store as the real one answers a level check: each reader's own level, else a case that is not there."""

    async def get_authorized(self, investigation_id: str, principal: Principal, *, need: Any) -> Any:
        from services.api.investigations import AccessLevel, InsufficientAccessError, Investigation, InvestigationNotFoundError

        level = await self.effective_level(investigation_id, principal)
        if level is None:
            raise InvestigationNotFoundError(investigation_id)
        if need.rank > AccessLevel(level).rank:
            raise InsufficientAccessError(investigation_id)
        return Investigation(id=investigation_id, name="A synthetic case", created_at=datetime(2026, 1, 5, tzinfo=UTC),
                             created_by="someone", owning_unit="unit-1", domains=[])  # fmt: skip

    async def effective_level(self, investigation_id: str, principal: Principal) -> Any:
        from services.api.investigations import AccessLevel

        for reader in READERS.values():
            if reader.principal.id == principal.id and investigation_id in reader.levels:
                return AccessLevel(reader.levels[investigation_id])
        return None

    async def list_for(self, principal: Principal) -> list[Any]:
        return []


# ------------------------------------------------------------------------------------------------ the run


def _body(response: Any) -> Any:
    """JSON where the route sent JSON; its text otherwise (a 500's, which the machinery refuses to write)."""
    return response.json() if response.headers.get("content-type", "").startswith("application/json") else response.text


def run(chosen: Sequence[Golden], monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    from services.api import reports
    from services.api.app import app, get_alerts_store, get_held_rows, get_investigations, get_principal

    from tests.services.api.report_store_fakes import UnlimitedReachAlerts
    from tests.services.api.test_reports_viewer_journey import _journey_client

    client = _journey_client(monkeypatch, READERS["official-editor"].principal)
    # Looked up at call time, so a plant on this module's `seen_by` or `held_seen_by` reaches the route.
    monkeypatch.setattr(reports, "monitoring_queue_and_left_out", queue_as_the_reader)
    app.dependency_overrides[get_investigations] = Cases
    app.dependency_overrides[get_held_rows] = HeldRows
    app.dependency_overrides[get_alerts_store] = UnlimitedReachAlerts
    out: dict[str, Any] = {}
    for golden in chosen:
        reader = READERS[golden.reader]
        app.dependency_overrides[get_principal] = lambda who=reader.principal: who
        answers = []
        for ask in golden.asks:
            response = client.request(ask.method, ask.path, params=ask.query, headers={"Authorization": "Bearer golden"})
            answers.append({"method": ask.method, "path": ask.path, "query": dict(ask.query),
                            "status": response.status_code, "body": _body(response)})  # fmt: skip
        out[golden.name] = {
            "route": ROUTE_ID,
            "world": golden.world,
            "reader": golden.reader,
            "clearance": reader.principal.clearance,
            "levels": dict(reader.levels),
            "written_by": f"python -m scripts.page_goldens --write {ROUTE_ID}",
            "answers": answers,
        }
    return out
