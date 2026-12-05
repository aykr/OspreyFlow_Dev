"""The alert queue route's goldens (slice RM1b; the owner's GR3b ruling (a), 25 November 2026: "the report route first (GR3b),
then AD3b and RM1b as each page's next part"): `GET /v1/investigations/{id}/alert-queue` (`services/api/app.py`,
`read_alert_queue`), run in process over synthetic worlds for the GOV.UK alert queue page
(`apps/pages/test/govuk/alert-queue.test.ts`, `keyboard/alert-queue.spec.ts`).

**What runs for real:** the app, the route, its right (`require_right(read_alert_queue)`, asked first), `require_queue_rows` (403
`queue_rows_not_offered` for a reader the Rules and Monitoring place is not offered to and who is not a Reports Viewer), its viewer
dependency (the same 404 for no level as for no case), its query's own checks (FastAPI's 422 for `status`, `kind`, `severity`,
`show` and `older_than_days`), **the whole of `alert_queue.monitoring_queue`** (the evidence read once per kind as the reader, the
raiser's reads, the all-or-nothing leaving out, the summary in words with each entity named, the row's kind, severity, audience
and suppressed mark), the assignee's name (`principal_names`), the audit row, and FastAPI's serialisation of `QueuedAlert`.

**What stands in, at the narrowest seam** (the pattern of `tests/services/api/test_alert_queue_counts.py`):

* the alert store's queue query is `QueueStore.list_queue`: the case's typology and analyst alerts, and the hotlist, monitor and
  drawn-watch alerts the reader owns, with each row's kind, severity and audience worked out as the real query's SQL works them
  (`_KIND_SQL`, `_SEVERITY_SQL`, `_AUDIENCE_SQL`), the status filter applied, most severe first and then the newest;
* the graph and the analytics are `ClearedGraph` and `ClearedAnalytics`: **each answers a batched read as the reader it is handed**,
  leaving out a node, a link or a transaction above the reader's clearance, as each adapter's own access step does (rule 3: the
  rule is asked in the read, never after it). A stand-in that read one identity for every reader would serve the SECRET reader's
  alert to the OFFICIAL one, and `test_page_goldens.py`'s queue leak case is red for it;
* the case store is `Cases`: each reader's level on each case, and for anyone else the `InvestigationNotFoundError` a case that is
  not there gets.

**The worlds** (all synthetic, rule 9):

* `wing` (`case-wing`, "Wing review"): three alerts the OFFICIAL reader may see and one citing an entity only the SECRET reader may
  (`HIDDEN_ALERT`), which the OFFICIAL reader's queue leaves out and does not count;
* `harbour` (`case-harbour`, "Harbour case"): one alert, read by a second analyst who holds only this case;
* `quiet` (`case-quiet`): no alert;
* `words` (`case-words`, "Kinds and states"): one alert of each kind and state the page names in words, with `status=all` asked
  too so the closed one is a golden;
* `many` (`case-many`, "Busy case"): 150 alerts, none to be cut;
* `refused`: every refusal, each written by the route (no right, the rows not offered, no level, a case that is not there, another
  analyst's case) and the query's 422 for each checked parameter.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from typing import Any

import pytest

from schemas.domain import Principal

from .shapes import Ask, Golden

ROUTE_ID = "alert-queue-route"
#: Every module on the route's path that reads the clock: `_leads_today` (`app`), a row's suppressed mark (`alert_queue`), and the
#: store's own `older_than_days` arithmetic (`alerts`, never reached by these worlds but fixed so it cannot drift).
CLOCK_MODULES: tuple[str, ...] = ("services.api.app", "services.api.alert_queue", "services.api.alerts")

#: The one team (a custom role, ADR-145 Amendment 5): the wing case's team-routed alert goes to it.
TEAM = "team-wing"
#: RM1e's team, led by the suppressor, whose alerts are in a case of their own (so no other world's lists change).
TEAM_TWO = "team-desk"

CASES: dict[str, tuple[str, str]] = {
    "wing": ("case-wing", "Wing review"),
    "harbour": ("case-harbour", "Harbour case"),
    "quiet": ("case-quiet", "Quiet case"),
    "words": ("case-words", "Kinds and states"),
    "many": ("case-many", "Busy case"),
    # Listed by the case list alone (its id is not a plain name, so the page never reads its queue): the links' own escaping.
    "quay": ("case with / and ?", "Harbour & <quay> case"),
    "desk": ("case-desk", "Desk review"),
    # RM1f: the queue's filters, each alone and all together, read by two readers of different clearance.
    "filters": ("case-filters", "Filter review"),
}
MISSING_CASE = "no-such-case"
#: The one alert of `wing` the OFFICIAL reader may not see: its entity needs SECRET.
HIDDEN_ALERT = "alert-wing-restricted"

_RANK = {"OFFICIAL": 0, "SECRET": 1}
#: What each node, link and transaction needs: anything not named here is OFFICIAL.
_NEEDS = {"n-restricted": "SECRET", "e-restricted": "SECRET", "t-restricted": "SECRET"}
_NAMES = {
    "n-jordan": "Jordan Reed",
    "n-avery": "Avery Lane",
    "n-harbour": "Harbour Quay Traders",
    "n-restricted": "Restricted Holdings",
}


@dataclass(frozen=True)
class Reader:
    principal: Principal
    #: The level held on each case id; a case not named is one the person holds no level on.
    levels: dict[str, str] = field(default_factory=dict)


def _reader(id_: str, clearance: str, roles: Sequence[str], cases: Sequence[str], level: str = "viewer") -> Reader:
    levels = {CASES[c][0]: level for c in cases}
    return Reader(Principal(id=id_, clearance=clearance, org_unit="unit-1", roles=list(roles)), levels)


READERS: dict[str, Reader] = {
    "official-analyst": _reader("analyst-official", "OFFICIAL", ["analyst"], ["wing", "quay", "quiet", "words", "many"]),
    "secret-analyst": _reader("analyst-secret", "SECRET", ["analyst"], ["wing"]),
    "harbour-analyst": _reader("analyst-harbour", "OFFICIAL", ["analyst"], ["harbour"]),
    # Holds a level on the case and not the queue's read (the administrator's role has no `read_alert_queue`).
    "no-right": _reader("administrator", "SECRET", ["osprey-admin"], ["wing"]),
    # Holds the queue's read and neither right that opens Rules and Monitoring: the rows are not offered, the counts are.
    "counts-only": _reader("engineer", "SECRET", ["data_engineer"], ["wing"]),
    # Holds no case at all.
    "nobody": _reader("analyst-new", "OFFICIAL", ["analyst"], []),
    # RM1d1's workers, each an Editor, each with a flow of its own (`alert_work_route.py`), so no two goldens ask one request.
    "claimer": _reader("analyst-claimer", "OFFICIAL", ["analyst"], ["wing"], "editor"),
    "assigner": _reader("analyst-assigner", "OFFICIAL", ["analyst"], ["words"], "editor"),
    # The wing team (`TEAMS`): its lead, and a member who is not its lead.
    "lead": _reader("analyst-lead", "OFFICIAL", ["analyst", f"role:{TEAM}"], ["wing"], "editor"),
    "member": _reader("analyst-member", "OFFICIAL", ["analyst", f"role:{TEAM}"], ["wing"], "editor"),
    # RM1d2's: a member of the words case who closes, and a second who decides a proposed close.
    "closer": _reader("analyst-closer", "OFFICIAL", ["analyst"], ["words"], "editor"),
    "approver": _reader("analyst-approver", "OFFICIAL", ["analyst"], ["words"], "editor"),
    # RM1e's: the desk team's lead, and a member of it who is not its lead.
    "suppressor": _reader("analyst-suppressor", "OFFICIAL", ["analyst", f"role:{TEAM_TWO}"], ["desk"], "editor"),
    "desk-member": _reader("analyst-desk", "OFFICIAL", ["analyst", f"role:{TEAM_TWO}"], ["desk"], "editor"),
    # Catch-up, 29 November 2026: an Editor of the harbour case, whose one alert closed leaves no open alert in the queue (AL33).
    "harbour-closer": _reader("analyst-harbour-closer", "OFFICIAL", ["analyst"], ["harbour"], "editor"),
    # RM1f: the filters' two readers, who hold the filters case alone.
    "filter-official": _reader("analyst-filter-official", "OFFICIAL", ["analyst"], ["filters"]),
    "filter-secret": _reader("analyst-filter-secret", "SECRET", ["analyst"], ["filters"]),
}
#: The people a claimed alert is held by, by the name the identity provider gives them (`principal_names`); `who` has none.
PEOPLE = {"sam": "Sam Example", "analyst-claimer": "Casey Claimer", "analyst-assigner": "Ash Assigner", "analyst-lead": "Lee Lead",
          "analyst-member": "Morgan Member", "analyst-closer": "Cam Closer", "analyst-approver": "Avi Approver",
          "analyst-suppressor": "Sol Suppressor", "analyst-desk": "Dee Desk",
          "analyst-harbour-closer": "Hal Harbour"}  # fmt: skip
#: A case's grants beyond the readers' own levels: Sam holds the words case at Editor, so an alert there may be given to Sam.
EXTRA_GRANTS = {"case-words": {"sam": "editor"}}


def _queue(world: str, **query: str) -> Ask:
    return Ask(path=f"/v1/investigations/{CASES[world][0]}/alert-queue", query=dict(query))


def _queue_of(case_id: str) -> Ask:
    return Ask(path=f"/v1/investigations/{case_id}/alert-queue")


#: One value the route refuses for each parameter it checks (FastAPI's 422).
REFUSED_QUERIES: dict[str, str] = {"status": "archived", "kind": "rumour", "severity": "urgent", "show": "everyone",
                                   "older_than_days": "0"}  # fmt: skip


#: RM1f: each filter alone, as the page sends it, and all five together.
FILTERED: tuple[dict[str, str], ...] = (
    {"show": "mine"}, {"show": "team"}, {"show": "unassigned"}, {"older_than_days": "7"}, {"status": "closed"}, {"status": "all"},
    {"kind": "hotlist"}, {"severity": "high"},
    {"show": "mine", "older_than_days": "7", "status": "all", "kind": "typology", "severity": "high"},
)  # fmt: skip


def goldens() -> list[Golden]:
    return [
        Golden("filters", "filter-official", [_queue("filters"), *[_queue("filters", **q) for q in FILTERED]]),
        Golden("filters", "filter-secret", [_queue("filters"), _queue("filters", status="closed"), _queue("filters", show="mine")]),
        Golden("wing", "official-analyst", [_queue("wing")]),
        Golden("wing", "secret-analyst", [_queue("wing")]),
        Golden("harbour", "harbour-analyst", [_queue("harbour")]),
        Golden("quiet", "official-analyst", [_queue("quiet")]),
        Golden("words", "official-analyst", [_queue("words"), _queue("words", status="all")]),
        Golden("many", "official-analyst", [_queue("many")]),
        Golden("refused", "official-analyst", [
            _queue_of(MISSING_CASE),
            _queue("harbour"),
            *[_queue("wing", **{name: value}) for name, value in REFUSED_QUERIES.items()],
        ]),
        Golden("refused", "no-right", [_queue("wing")]),
        Golden("refused", "counts-only", [_queue("wing")]),
        Golden("refused", "harbour-analyst", [_queue("wing")]),
    ]


# ------------------------------------------------------------------------------------------------ the worlds


def _at(text: str) -> datetime:
    return datetime.fromisoformat(text)


def _alert(id_: str, case: str, *, rule_id: str, created_at: str, nodes: Sequence[str], typology: str | None = None,
           words: str | None = None, owner: str = "deployer", **more: Any) -> Any:  # fmt: skip
    from schemas.domain import Alert, AlertMode

    return Alert(id=id_, rule_id=rule_id, owner_id=owner, mode=AlertMode.FULL, referent_node_ids=list(nodes),
                 investigation_id=CASES[case][0], created_at=_at(created_at), dataset_id=f"dataset-of-{case}",
                 typology=typology, words=words, **more)  # fmt: skip


def everything() -> list[Any]:
    """Every alert the store holds, whoever reads it: who sees which is the store's query and the evidence read, as the reader."""
    from schemas.domain import AlertCitation

    owner = READERS["official-analyst"].principal.id
    wing = [
        _alert("alert-wing-1", "wing", rule_id="typology:structuring", typology="structuring", created_at="2026-11-20T09:15:00+00:00",
               words="Payments just under the limit from n-jordan to n-avery", nodes=["n-jordan", "n-avery"], edge_ids=["e-jordan"],
               event_ids=["t-jordan-1", "t-jordan-2"], alert_node_id="alert-node-wing-1",
               citations=[AlertCitation(words="Jordan Reed on a watch list", node_ids=["n-jordan"], edge_ids=[])]),
        # Shared with the owner's team (its unit written on it): every analyst of the unit may read it, and its hotlist entry is the
        # owner's alone (`Hotlists`).
        _alert("alert-wing-2", "wing", rule_id="hotlist:h-wing", created_at="2026-11-21T08:00:00+00:00", nodes=["n-avery"],
               owner=owner, severity="high", team="unit-1"),
        # Routed to the wing team: its members alone read it, and its lead gives it to a member (ADR-146 Amendment 1).
        _alert("alert-wing-team", "wing", rule_id="typology:structuring", typology="structuring", created_at="2026-11-21T15:00:00+00:00",
               words="Payments split across the team's accounts by n-jordan", nodes=["n-jordan"], routed_team=TEAM),
        _alert("alert-wing-3", "wing", rule_id="typology:rapid_movement", typology="rapid_movement",
               created_at="2026-11-19T14:30:00+00:00", words="Money moved on within the hour by n-avery", nodes=["n-avery"],
               status="claimed", assignee="sam"),
        _alert(HIDDEN_ALERT, "wing", rule_id="typology:circular_flow", typology="circular_flow",
               created_at="2026-11-22T11:00:00+00:00", words="Money went round through n-restricted and back to n-jordan",
               nodes=["n-jordan", "n-restricted"], edge_ids=["e-restricted"], event_ids=["t-restricted"]),
    ]  # fmt: skip
    harbour = [
        _alert("alert-harbour-1", "harbour", rule_id="typology:structuring", typology="structuring",
               created_at="2026-11-18T10:00:00+00:00", words="Cash paid in through n-harbour", nodes=["n-harbour"]),
    ]
    day = "2026-11-20T09:15:00+00:00"
    words = [
        _alert("alert-words-1", "words", rule_id="typology:structuring", typology="structuring", created_at=day,
               words="A structuring finding", nodes=["n-jordan"]),
        _alert("alert-words-2", "words", rule_id="typology:dormant_reactivated", typology="dormant_reactivated", created_at=day,
               words="A dormant account woke", nodes=["n-jordan"]),
        _alert("alert-words-3", "words", rule_id="typology:a_typology_nobody_named", typology="a_typology_nobody_named",
               created_at=day, words="A typology nobody named", nodes=["n-jordan"]),
        _alert("alert-words-4", "words", rule_id="analyst:dataset:harbour-extract", created_at=day, words="A dataset alert",
               nodes=["n-jordan"]),
        _alert("alert-words-5", "words", rule_id="hotlist:h-words", created_at=day, nodes=["n-avery"], owner=owner),
        _alert("alert-words-6", "words", rule_id="monitor:m-words", created_at=day, nodes=["n-avery"], owner=owner,
               status="claimed", assignee="who"),
        _alert("alert-words-7", "words", rule_id="analyst:a-words", created_at=day, words="Raised by hand", nodes=["n-avery"],
               status="closing", disposition="false_positive", disposition_reason="Duplicate of an earlier finding",
               close_proposed_by="sam", close_proposed_at=_at(day)),
        _alert("alert-words-8", "words", rule_id="drawn_watch:w-words", created_at=day, words="A load met a drawn item",
               nodes=["n-avery"], owner=owner, status="closed", disposition="false_positive", disposition_reason="reason-of-close",
               decided_by="sam", decided_at=_at(day)),
        _alert("alert-words-9", "words", rule_id="typology:structuring", typology="structuring", created_at=day,
               words="Held by someone", nodes=["n-jordan"], status="claimed", assignee="sam"),
        _alert("alert-words-10", "words", rule_id="typology:structuring", typology="structuring", created_at=day,
               words="Suppressed one", nodes=["n-jordan"], suppressed_until=date(2026, 12, 1), suppress_reason="reason-marker",
               suppressed_by="sam"),
        _alert("alert-words-11", "words", rule_id="typology:structuring", typology="structuring",
               created_at="2026-11-20T10:15:00+01:00", words="Written with an offset", nodes=["n-jordan"]),
        # RM1d2: a high-severity alert the case shares (its close is proposed, and a second person decides), and a high-severity hotlist
        # alert its owner alone may read (closed at once: there is no second reader).
        _alert("alert-words-12", "words", rule_id="typology:kyc_screening", typology="kyc_screening", created_at="2026-11-20T08:00:00+00:00",
               words="A screening match to decide", nodes=["n-jordan"]),
        _alert("alert-words-13", "words", rule_id="hotlist:h-closer", created_at="2026-11-20T07:00:00+00:00", nodes=["n-avery"],
               owner="analyst-closer", severity="high"),
        # A close Sam proposed, which a second member sends back.
        _alert("alert-words-14", "words", rule_id="typology:structuring", typology="structuring", created_at="2026-11-19T09:15:00+00:00",
               words="A close to send back", nodes=["n-jordan"], status="closing", disposition="false_positive",
               disposition_reason="Looked like a duplicate", close_proposed_by="sam", close_proposed_at=_at(day)),
    ]  # fmt: skip
    many = [
        _alert(f"alert-many-{n}", "many", rule_id="typology:structuring", typology="structuring",
               created_at=(datetime(2026, 11, 20, 12, 0, tzinfo=UTC) - timedelta(minutes=n)).isoformat(),
               words=f"Finding number {n}", nodes=["n-jordan"])
        for n in range(1, 151)
    ]  # fmt: skip
    desk = [
        _alert("alert-desk-1", "desk", rule_id="typology:structuring", typology="structuring", created_at="2026-11-21T10:00:00+00:00",
               words="Payments split across the desk's accounts by n-jordan", nodes=["n-jordan"], routed_team=TEAM_TWO),
        _alert("alert-desk-closed", "desk", rule_id="typology:structuring", typology="structuring", created_at="2026-11-20T10:00:00+00:00",
               words="A closed one of the desk's", nodes=["n-jordan"], routed_team=TEAM_TWO, status="closed", disposition="false_positive",
               disposition_reason="Not ours", decided_by="sam", decided_at=_at("2026-11-21T10:00:00+00:00")),
    ]  # fmt: skip
    # RM1f: one of each thing a filter tells apart, each given its own age (now is 23 November 2026, 09:00), and a closed alert only the
    # SECRET reader may see.
    mine = READERS["filter-official"].principal.id
    filters = [
        _alert("alert-f-open", "filters", rule_id="typology:structuring", typology="structuring", created_at="2026-11-22T10:00:00+00:00",
               words="A structuring finding to filter", nodes=["n-jordan"]),
        _alert("alert-f-hotlist", "filters", rule_id="hotlist:h-f", created_at="2026-11-10T10:00:00+00:00", nodes=["n-avery"], owner=mine,
               severity="low"),
        _alert("alert-f-mine", "filters", rule_id="typology:rapid_movement", typology="rapid_movement", created_at="2026-11-15T10:00:00+00:00",
               words="Money moved on, held by the reader", nodes=["n-avery"], status="claimed", assignee=mine, severity="high"),
        _alert("alert-f-team", "filters", rule_id="hotlist:h-f-team", created_at="2026-11-21T10:00:00+00:00", nodes=["n-avery"],
               owner="analyst-elsewhere", severity="high", team="unit-1"),
        _alert("alert-f-suppressed", "filters", rule_id="typology:structuring", typology="structuring", created_at="2026-11-21T11:00:00+00:00",
               words="Suppressed for now", nodes=["n-jordan"], suppressed_until=date(2026, 12, 1), suppress_reason="reason-marker",
               suppressed_by="sam"),
        _alert("alert-f-closed", "filters", rule_id="typology:structuring", typology="structuring", created_at="2026-11-18T10:00:00+00:00",
               words="A closed finding anyone may read", nodes=["n-jordan"], status="closed", disposition="false_positive",
               disposition_reason="Not ours", decided_by="sam", decided_at=_at("2026-11-19T10:00:00+00:00")),
        _alert("alert-f-closed-restricted", "filters", rule_id="typology:circular_flow", typology="circular_flow",
               created_at="2026-11-17T10:00:00+00:00", words="Money went round through n-restricted", nodes=["n-jordan", "n-restricted"],
               edge_ids=["e-restricted"], status="closed", disposition="false_positive", disposition_reason="Looked into",
               decided_by="sam", decided_at=_at("2026-11-19T10:00:00+00:00")),
        _alert("alert-f-analyst", "filters", rule_id="analyst:a-f", created_at="2026-11-20T10:00:00+00:00", words="Raised by hand to filter",
               nodes=["n-avery"]),
    ]  # fmt: skip
    return wing + harbour + words + many + desk + filters


def _kind(alert: Any) -> str:
    """`_KIND_SQL`, in Python."""
    if alert.typology is not None:
        return "typology"
    return next(k for k in ("hotlist", "monitor", "analyst", "drawn_watch") if alert.rule_id.startswith(f"{k}:"))


def _shared(alert: Any) -> bool:
    """`_SHARED_SQL`, in Python: a full hotlist or monitor alert with its owner's team written on it."""
    from schemas.domain import AlertMode

    return alert.team is not None and alert.mode is AlertMode.FULL


def _audience(alert: Any) -> str:
    """`_AUDIENCE_SQL`, in Python, for these worlds (no routed team)."""
    if alert.typology is not None or alert.rule_id.startswith("analyst:"):
        return "case"
    return "team" if _shared(alert) else "owner"


def _in_scope(alert: Any, investigation_id: str, principal: Principal) -> bool:
    """`queue_scope`, in Python: a typology or analyst alert in its case; a hotlist, monitor or drawn-watch alert its owner's, or
    shared with the owner's team (the reader's unit)."""
    if alert.investigation_id != investigation_id:
        return False
    if alert.routed_team is not None:
        # ADR-146 decision 8: only the team's members (and the home case's Authors, none here) read a routed alert.
        return f"role:{alert.routed_team}" in principal.roles
    if _kind(alert) in ("typology", "analyst"):
        return True
    return alert.owner_id == principal.id or (_shared(alert) and alert.team == principal.org_unit)


def readable(element_id: str, reader: Principal) -> bool:
    """An element's own access step, as the reader: read only by a reader cleared for what it needs."""
    return _RANK[_NEEDS.get(element_id, "OFFICIAL")] <= _RANK[reader.clearance]


class QueueStore:
    """`AlertStore`'s queue reads, as the real query answers them (`queue_scope`, the kind, severity and status in SQL)."""

    @property
    def scheme(self) -> Any:
        from tests.services.api.repoint_journal_fakes import RaiserReads

        return RaiserReads.scheme

    def __init__(self) -> None:
        self.alerts = everything()

    async def settle_pending(self, graph: Any, *, now: Any = None) -> None:
        """A journal holding no record: nothing to settle."""

    async def handlings_by_id(self, alert_ids: Any) -> dict[str, Any]:
        held = {a.id for a in self.alerts}
        return {i: None for i in alert_ids if i in held}

    async def list_queue(self, investigation_id: str, principal: Principal, *, kinds: Any = None, severities: Any = None,
                         statuses: Any = None, show: Any = None, older_than_days: Any = None, **_: Any) -> list[Any]:  # fmt: skip
        from services.api import alerts as real
        from services.api.alerts import QueueRow, default_severity

        # RM1f: `show` and `older_than_days` as the real query applies them (`AlertStore.list_queue`): any `show` but *All* leaves out an
        # alert suppressed today; *Mine* keeps the reader's own and any with citations, *Unassigned* those held by nobody and any with
        # citations, *My teams'* those routed to a team of the reader's or shared with their unit; `older_than_days` keeps those raised
        # before that many days ago. The clock is the store module's own, which the goldens fix.
        now = real.datetime.now(UTC)

        def shown(a: Any) -> bool:
            cited = bool(a.citations)
            if show is not None and show != "all":
                if a.suppressed_until is not None and a.suppressed_until >= now.date():
                    return False
                if show == "mine" and not (a.assignee == principal.id or cited):
                    return False
                if show == "unassigned" and not (a.assignee is None or cited):
                    return False
                if show == "team" and not (a.routed_team in real.reader_teams(principal)
                                           or (a.routed_team is None and a.team == principal.org_unit and _shared(a))):  # fmt: skip
                    return False
            return older_than_days is None or a.created_at < now - timedelta(days=older_than_days)

        rows = []
        for a in self.alerts:
            kind = _kind(a)
            in_scope = _in_scope(a, investigation_id, principal)
            severity = a.severity or default_severity(kind, a.typology)  # type: ignore[arg-type]
            if not in_scope or (statuses is not None and a.status not in statuses) or not shown(a):
                continue
            if (kinds is not None and kind not in kinds) or (severities is not None and severity not in severities):
                continue
            rows.append(QueueRow(a, kind, severity, _audience(a)))  # type: ignore[arg-type]
        rank = {"high": 3, "medium": 2, "low": 1}
        rows.sort(key=lambda r: r.alert.id)
        rows.sort(key=lambda r: r.alert.created_at, reverse=True)
        rows.sort(key=lambda r: rank[r.severity], reverse=True)
        return rows

    async def case_of(self, alert_id: str) -> str | None:
        """`AlertStore.case_of`: the case an alert was raised in, whoever asks (the route checks the reader against it)."""
        return next((a.investigation_id for a in self.alerts if a.id == alert_id), None)

    async def set_queue_triage(self, alert_id: str, investigation_id: str, principal: Principal, *, expect_status: Sequence[str],
                               status: str, assignee: str | None, disposition: str | None = None, disposition_reason: str | None = None,
                               decided_by: str | None = None, alert_node_id: str | None = None,
                               close_proposed_by: str | None = None) -> Any:  # fmt: skip
        """`AlertStore.set_queue_triage`: one update, only of an alert in the reader's queue scope and in an expected state, else the
        conflict the real statement's `RETURNING` nothing raises (409 `alert_moved_on`)."""
        from services.api.alerts import AlertTriageConflict

        from . import FIXED_NOW

        for n, a in enumerate(self.alerts):
            if a.id == alert_id and _in_scope(a, investigation_id, principal) and a.status in expect_status:
                kept = a.close_proposed_by == close_proposed_by
                self.alerts[n] = a.model_copy(update={
                    "status": status, "assignee": assignee, "disposition": disposition, "disposition_reason": disposition_reason,
                    "decided_by": decided_by, "decided_at": FIXED_NOW if decided_by else None,
                    "alert_node_id": alert_node_id or a.alert_node_id, "close_proposed_by": close_proposed_by,
                    "close_proposed_at": None if close_proposed_by is None else (a.close_proposed_at if kept else FIXED_NOW),
                })  # fmt: skip
                return self.alerts[n]
        raise AlertTriageConflict(alert_id)

    async def set_suppression(self, alert_id: str, investigation_id: str, principal: Principal, *, until: Any, reason: str) -> Any:
        """`AlertStore.set_suppression`: one update, of an alert in the reader's queue scope; its status unchanged."""
        from services.api.alerts import AlertTriageConflict

        for n, a in enumerate(self.alerts):
            if a.id == alert_id and _in_scope(a, investigation_id, principal):
                self.alerts[n] = a.model_copy(update={"suppressed_until": until, "suppress_reason": reason, "suppressed_by": principal.id})
                return self.alerts[n]
        raise AlertTriageConflict(alert_id)

    async def get_queue_alert(self, alert_id: str, investigation_id: str, reader: Principal) -> Any:
        """`AlertStore.get_queue_alert`: one alert of the reader's queue in the case (`queue_scope`), else not found."""
        from services.api.alerts import AlertNotFoundError, QueueRow, default_severity

        for a in self.alerts:
            if a.id == alert_id and _in_scope(a, investigation_id, reader):
                kind = _kind(a)
                return QueueRow(a, kind, a.severity or default_severity(kind, a.typology), _audience(a))  # type: ignore[arg-type]
        raise AlertNotFoundError(alert_id)


class ClearedGraph:
    """The graph port's batched reads, each as the reader it is handed: what the reader may not read is simply absent."""

    async def get_nodes(self, node_ids: Any, principal: Principal) -> list[Any]:
        from schemas.domain import AuditStub, Node, Provenance, ProvenanceState, SourceRef

        def node(i: str) -> Any:
            return Node(id=i, type="Person", properties={"name": _NAMES.get(i, "A person")},
                        provenance=Provenance(state=ProvenanceState.ASSERTED, first_seen=datetime(2026, 11, 1, tzinfo=UTC),
                                              sources=[SourceRef(document_id="doc-1", locator="row 1", excerpt_hash="a" * 64)]),
                        handling={"classification": _NEEDS.get(i, "OFFICIAL"), "handling_code": "P", "originator": "unit-1",
                                  "owning_unit": "unit-1"},  # type: ignore[arg-type]
                        audit=AuditStub(created_at=datetime(2026, 11, 1, tzinfo=UTC), created_by="loader-1"))  # fmt: skip

        return [node(i) for i in sorted(set(node_ids)) if readable(i, principal)]

    async def get_edges(self, edge_ids: Any, principal: Principal) -> list[Any]:
        """A link is read only with both its ends, as the port's access step reads each end."""
        return [_edge(i) for i in sorted(set(edge_ids))
                if i in LINKS and readable(i, principal) and all(readable(end, principal) for end in LINKS[i][1:])]  # fmt: skip

    async def edges_among(self, node_ids: Any, principal: Principal) -> list[Any]:
        """No `ALERTED_ON` link is written in these worlds: an alert's own node stands alone."""
        return []


#: Each link an alert cites: its type and its two ends.
LINKS = {"e-jordan": ("PAID", "n-jordan", "n-avery"), "e-restricted": ("PAID", "n-restricted", "n-jordan")}
#: Each transaction an alert cites: the link it moved on, when, and how much.
TRANSACTIONS = {
    "t-jordan-1": ("e-jordan", "2026-11-18T10:05:00+00:00", 9500.0),
    "t-jordan-2": ("e-jordan", "2026-11-19T16:40:00+00:00", 9750.5),
    "t-restricted": ("e-restricted", "2026-11-21T12:00:00+00:00", 40000.0),
}


def _handling(element_id: str) -> dict[str, str]:
    return {"classification": _NEEDS.get(element_id, "OFFICIAL"), "handling_code": "P", "originator": "unit-1", "owning_unit": "unit-1"}


def _edge(edge_id: str) -> Any:
    from schemas.domain import AuditStub, Edge, Provenance, ProvenanceState, SourceRef

    kind, source, target = LINKS[edge_id]
    return Edge(id=edge_id, type=kind, source=source, target=target, properties={},
                provenance=Provenance(state=ProvenanceState.ASSERTED, first_seen=datetime(2026, 11, 1, tzinfo=UTC),
                                      sources=[SourceRef(document_id="doc-1", locator="row 2", excerpt_hash="b" * 64)]),
                handling=_handling(edge_id),  # type: ignore[arg-type]
                audit=AuditStub(created_at=datetime(2026, 11, 1, tzinfo=UTC), created_by="loader-1"))  # fmt: skip


class ClearedAnalytics:
    async def list_events(self, req: Any, principal: Principal) -> Any:
        """`AnalyticsPort.list_events`, as the reader: a transaction they may not read is simply absent."""
        from schemas.analytics import EventListResult, EventRecord

        shown = []
        for i in sorted(set(req.filter.event_ids)):
            if i not in TRANSACTIONS or not readable(i, principal):
                continue
            link, at, amount = TRANSACTIONS[i]
            shown.append(EventRecord(event_id=i, investigation_scope=req.filter.investigation_scope, edge_id=link, edge_type=LINKS[link][0],
                                     source_id=LINKS[link][1], target_id=LINKS[link][2], occurred_at=_at(at),
                                     properties={"amount": amount}, handling=_handling(i)))  # type: ignore[arg-type]  # fmt: skip
        return EventListResult(total=len(shown), events=shown)


#: The hotlists: each by its id, its owner and the identifier its owner wrote (synthetic: a number in the range kept for drama).
HOTLISTS = {"h-wing": ("analyst-official", "07700 900123"), "h-words": ("analyst-official", "07700 900456")}


class Hotlists:
    """`HotlistStore.get_authorized`: a hotlist to its owner alone, as the real query asks (`owner_id = $2`)."""

    async def get_authorized(self, hotlist_id: str, principal: Principal) -> Any:
        from schemas.domain import Hotlist
        from services.api.hotlists import HotlistNotFoundError

        if hotlist_id not in HOTLISTS or HOTLISTS[hotlist_id][0] != principal.id:
            raise HotlistNotFoundError(hotlist_id)
        owner, identifier = HOTLISTS[hotlist_id]
        return Hotlist(id=hotlist_id, identifier=identifier.replace(" ", ""), identifier_typed=identifier, identifier_canonical=True,
                       owner_id=owner, review_date=date(2027, 2, 1), created_at=datetime(2026, 11, 1, tzinfo=UTC))  # fmt: skip


class Cases:
    """The case store as the real one answers a level check and a listing: each reader's own level, else a case that is not there."""

    async def get_authorized(self, investigation_id: str, principal: Principal, *, need: Any) -> Any:
        from services.api.investigations import AccessLevel, InsufficientAccessError, InvestigationNotFoundError

        level = await self.effective_level(investigation_id, principal)
        if level is None:
            raise InvestigationNotFoundError(investigation_id)
        if need.rank > AccessLevel(level).rank:
            # The real store's own words (`InvestigationStore.get_authorized`).
            raise InsufficientAccessError(f"{need.value} access is needed on this case; this account has {AccessLevel(level).value}")
        return _case(investigation_id)

    async def effective_level(self, investigation_id: str, principal: Principal) -> Any:
        from services.api.investigations import AccessLevel

        reader = _reader_of(principal)
        if reader is None:
            extra = EXTRA_GRANTS.get(investigation_id, {}).get(principal.id)
            return None if extra is None else AccessLevel(extra)
        return None if investigation_id not in reader.levels else AccessLevel(reader.levels[investigation_id])

    async def list_for(self, principal: Principal) -> list[Any]:
        from services.api.investigations import AccessLevel

        reader = _reader_of(principal)
        held = [] if reader is None else [c for c, _ in CASES.values() if c in reader.levels]
        return [(_case(c), AccessLevel(reader.levels[c])) for c in held]  # type: ignore[union-attr]

    async def hidden_tab_ids(self, principal: Principal) -> set[str]:
        return set()

    async def list_grants(self, investigation_id: str) -> dict[str, Any]:
        """Each person's level on the case: the readers' own, and `EXTRA_GRANTS`."""
        from services.api.investigations import AccessLevel

        grants = {r.principal.id: AccessLevel(r.levels[investigation_id]) for r in READERS.values() if investigation_id in r.levels}
        grants.update({who: AccessLevel(level) for who, level in EXTRA_GRANTS.get(investigation_id, {}).items()})
        return grants

    async def authors(self, investigation_id: str) -> list[str]:
        """The case's Authors (R90): the readers and `EXTRA_GRANTS` holding Author, as `list_grants` gives them."""
        return sorted(who for who, level in (await self.list_grants(investigation_id)).items() if level.value == "author")

    async def get(self, investigation_id: str) -> Any:
        return _case(investigation_id)


def _reader_of(principal: Principal) -> Reader | None:
    return next((r for r in READERS.values() if r.principal.id == principal.id), None)


def _case(case_id: str) -> Any:
    from services.api.investigations import Investigation

    name = next(n for c, n in CASES.values() if c == case_id)
    return Investigation(id=case_id, name=name, created_at=datetime(2026, 11, 2, 9, 0, tzinfo=UTC), created_by="analyst-official",
                         owning_unit="unit-1", domains=["niem"])  # fmt: skip


class CaseDatasets:
    """The dataset store a case route reads: each case reads one synthetic dataset, and none is chosen (the packs stand as stored)."""

    async def ids_of_case(self, investigation_id: str) -> list[str]:
        return [f"dataset-of-{investigation_id}"]

    async def layer_of_case(self, investigation_id: str) -> None:
        return None

    async def read_only_layer_of(self, investigation_id: str) -> None:
        return None

    async def chosen_of_case(self, investigation_id: str) -> list[Any]:
        return []

    async def of_case(self, investigation_id: str, principal: Principal) -> list[Any]:
        from types import SimpleNamespace

        return [SimpleNamespace(id="harbour-extract", name="Harbour prison extract (synthetic)")]


class Names:
    async def display_names(self, ids: list[str]) -> dict[str, str]:
        return {i: PEOPLE[i] for i in ids if i in PEOPLE}

    async def people(self, ids: list[str]) -> set[str]:
        """The ids the identity provider holds as people: every reader and Sam, no service account."""
        return set(ids) & ({r.principal.id for r in READERS.values()} | set(PEOPLE))


class NoWorkingSet:
    """The working-set service a close is handed (to purge a re-marked copy): no case's working set holds a copy here."""

    async def remove_reverted(self, *args: Any, **kwargs: Any) -> None:
        return None


class Teams:
    """The custom-role store's two team reads (`app.state.custom_roles`): the wing team, led by the lead, with no cover."""

    async def current_rights(self, ids: Any = None) -> dict[str, frozenset[Any]]:
        """Each team's role's rights (R90: who works a case is read from them too): the two teams' roles confer none of their own."""
        return {TEAM: frozenset(), TEAM_TWO: frozenset()}

    async def team(self, role_id: str, today: Any) -> Any:
        from schemas.admin import Team

        leads = {TEAM: ("Wing team", "analyst-lead"), TEAM_TWO: ("Desk team", "analyst-suppressor")}
        if role_id not in leads:
            return None
        name, lead = leads[role_id]
        return Team(role_id=role_id, display_name=name, mailbox=f"{role_id}@example.org", lead=lead, acting_lead=lead)

    async def teams(self, today: Any) -> list[Any]:
        return [await self.team(TEAM, today), await self.team(TEAM_TWO, today)]


class People:
    """The identity provider's people (`get_identity_admin`): every reader, each enabled, each holding their own roles."""

    async def list_people(self) -> list[Any]:
        from types import SimpleNamespace

        # Sam holds the words case through `EXTRA_GRANTS` and is no reader of a golden, so is listed beside them.
        readers = [(r.principal.id, list(r.principal.roles), r.principal.org_unit) for r in READERS.values()]
        return [SimpleNamespace(id=i, roles=roles, enabled=True, system_account=False, org_unit=unit, clearance="OFFICIAL")
                for i, roles, unit in [*readers, ("sam", ["analyst"], "unit-1")]]  # fmt: skip


class Audit:
    async def record(self, **_: Any) -> None:
        """Written and kept nowhere: the route's audit row is the route's, not the page's."""


# ------------------------------------------------------------------------------------------------ the run


def _body(response: Any) -> Any:
    return response.json() if response.headers.get("content-type", "").startswith("application/json") else response.text


def _the(held: Any) -> Any:
    """A dependency answering one object, with no parameter of its own: FastAPI reads a parameter's default as a query value and pydantic
    copies it, so `lambda held=store: held` would hand each request a copy and a read after a write would not see the write."""

    def provide() -> Any:
        return held

    return provide


def answer(chosen: Sequence[Golden], monkeypatch: pytest.MonkeyPatch, route_id: str, extra: dict[Any, Any] | None = None,
           store: type[Any] | None = None) -> dict[str, Any]:  # fmt: skip
    """Each golden's asks, sent to the app as its reader, over the stand-ins above (shared with the case list's route module). `extra`
    replaces any of them with a route module's own (RM2a1's rules routes: the names it adds, the reader's own hotlists); `store`, the
    queue store's class, with one of its subclasses (RM2a2: the reads the rule audit makes of it)."""
    from fastapi.testclient import TestClient
    from services.api.app import (
        app,
        get_alerts_store,
        get_analytics,
        get_audit,
        get_datasets,
        get_graph,
        get_investigations,
        get_hotlists_store,
        get_identity_admin,
        get_principal,
        get_working_set,
        get_principal_names,
    )

    from tests.services.api.test_monitoring_routes import _no_lifespan

    monkeypatch.setattr(app.router, "lifespan_context", _no_lifespan)
    # The address's refusal waits out a quantum (`rules_place.refusal_wait`): its timing is not a golden's, so the wait is not slept.
    from services.api import rules_place

    async def _no_wait(seconds: float) -> None:
        return None

    monkeypatch.setattr(rules_place, "sleep", _no_wait)
    app.dependency_overrides.update({
        get_investigations: Cases, get_graph: ClearedGraph, get_analytics: ClearedAnalytics, get_alerts_store: QueueStore,
        get_audit: Audit, get_principal_names: Names, get_datasets: CaseDatasets, get_hotlists_store: Hotlists,
        get_identity_admin: People, get_working_set: NoWorkingSet,
    })  # fmt: skip
    app.dependency_overrides.update(extra or {})
    # The team reads (`_leads_today`, `_team_names`, the alert-teams route) read the app's own custom-role store.
    monkeypatch.setattr(app.state, "custom_roles", Teams(), raising=False)
    # `_team_members_in_case` asks the app's people directory itself, not through a dependency.
    monkeypatch.setattr(app.state, "identity_admin", People(), raising=False)
    out: dict[str, Any] = {}
    with TestClient(app, raise_server_exceptions=False) as client:
        for golden in chosen:
            reader = READERS[golden.reader]
            app.dependency_overrides[get_principal] = lambda who=reader.principal: who
            # One store for the whole golden, so a read after a write answers what the write left (RM1d1).
            app.dependency_overrides[get_alerts_store] = _the((store or QueueStore)())
            answers = []
            for ask in golden.asks:
                response = client.request(ask.method, ask.path, params=ask.query, json=ask.json, headers={"Authorization": "Bearer golden"})
                sent = {} if ask.json is None else {"json": ask.json}
                # A body that is not JSON (RM2a2: a rule's BPMN file) keeps the media type it was sent as, as `report_route._answer` does.
                media = response.headers.get("content-type", "")
                typed = {} if media.startswith("application/json") else {"media_type": media}
                answers.append({"method": ask.method, "path": ask.path, "query": dict(ask.query), **sent,
                                "status": response.status_code, "body": _body(response), **typed})  # fmt: skip
            out[golden.name] = {
                "route": route_id,
                "world": golden.world,
                "reader": golden.reader,
                "clearance": reader.principal.clearance,
                "levels": dict(reader.levels),
                "written_by": f"python -m scripts.page_goldens --write {route_id}",
                "answers": answers,
            }
    return out


def run(chosen: Sequence[Golden], monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    return answer(chosen, monkeypatch, ROUTE_ID)
