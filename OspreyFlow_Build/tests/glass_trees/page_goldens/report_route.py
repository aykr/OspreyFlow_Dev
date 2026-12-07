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

CASES = {
    "main": "case-wing",
    "empty": "case-quiet",
    "past-the-bound": "case-busy",
    "missing": "case-that-is-not-there",
    # GR3b2: each world a page case builds of its own, named for what it holds.
    "closed-not-raised": "case-old-closures",
    "open-by-age": "case-open-ages",
    "none-open": "case-none-open",
    "open-not-raised": "case-old-open",
    "team": "case-team",
    "nothing-closed": "case-nothing-closed",
    "other-kinds": "case-other-kinds",
    "customers-past-the-bound": "case-customers",
    "keyboard": "case-keys",
    # GR3c: a case that reads `fibo` and another pack, so the route sends both its KYC card and its POLE card.
    "cards": "case-cards",
    # GR3c: a case that reads `fibo` alone: a KYC card and no POLE card.
    "kyc-only": "case-kyc",
}
#: The packs each case reads (ADR-126 decision 3): `kyc` is sent when `fibo` is among them, `pole` when they are anything but
#: exactly `["fibo"]`. A case not named reads none, so it has a POLE card and no KYC card.
DOMAINS = {CASES["customers-past-the-bound"]: ["fibo"], CASES["cards"]: ["fibo", "niem"], CASES["kyc-only"]: ["fibo"]}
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


def _reader(id_: str, clearance: str, levels: dict[str, str], roles: Sequence[str] = ("reports_viewer",),
            datasets: Sequence[str] = ()) -> Reader:  # fmt: skip
    return Reader(Principal(id=id_, clearance=clearance, org_unit="unit-1", roles=list(roles), datasets=list(datasets)), levels)


#: GR6b: the dataset the data feeds' pipelines load into, which the two editors may read (`DataFeed`s are the recipes feeding
#: the reader's datasets: `data_feeds_route`).
FEED_DATASET = "ds-case"


_EDITOR_ON_ALL = {case: "editor" for world, case in CASES.items() if world != "missing"}
_VIEWER_ON = ("main", "empty", "closed-not-raised", "open-not-raised")
#: The two editors hold the held-rows grant as well (R128: no built-in reading role holds it now, and §7.8 shows the held
#: figures to an Editor holding it, C-0137a), so their goldens still show that held rows are counted per reader.
_HELD_READER = ("reports_viewer", "right:read_held_rows")
READERS: dict[str, Reader] = {
    "official-editor": _reader("reader-official", "OFFICIAL", _EDITOR_ON_ALL, roles=_HELD_READER, datasets=[FEED_DATASET]),
    "secret-editor": _reader("reader-secret", "SECRET", _EDITOR_ON_ALL, roles=_HELD_READER, datasets=[FEED_DATASET]),
    "official-viewer": _reader("viewer", "OFFICIAL", {CASES[w]: "viewer" for w in _VIEWER_ON}),
    # Another member of the `team` world's case: the team view's "Mine" is each reader's own.
    "colleague": _reader("colleague", "OFFICIAL", {CASES["team"]: "editor"}),
    # Holds a level on the case and lacks the right: the right is asked first, so the level is never reached.
    "no-right": _reader("no-right", "SECRET", {CASES["main"]: "editor"}, roles=("viewer",)),
    # Holds the right and no level on any case.
    "outsider": _reader("outsider", "OFFICIAL", {}),
    # GR3c: the analyst's role, which holds the four rights of the Reports places' tabs and not `read_report_feed`.
    "analyst": _reader("analyst", "OFFICIAL", {CASES["main"]: "editor"}, roles=("analyst",)),
    # GR3d: the data engineer's role holds the queue's read and the figures' and is refused the queue's rows (ADR-146 Amendment 2).
    "data-engineer": _reader("data-engineer", "OFFICIAL", {CASES["main"]: "editor"}, roles=("data_engineer",)),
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
        Golden("main", "analyst", [_ask("main", 12)]),
        Golden("main", "data-engineer", [_ask("main", 12)]),
        Golden("empty", "official-editor", [_ask("empty", 12)]),
        Golden("empty", "official-viewer", [_ask("empty", 12)]),
        Golden("empty", "secret-editor", [_ask("empty", 12)]),
        Golden("past-the-bound", "secret-editor", [_ask("past-the-bound", 12), _ask("past-the-bound", 4)]),
        Golden("past-the-bound", "official-editor", [_ask("past-the-bound", 12)]),
        Golden("missing", "official-editor", [_ask("missing", 12)]),
        Golden("missing", "no-right", [_ask("missing", 12)]),
        Golden("closed-not-raised", "official-editor", [_ask("closed-not-raised", 12)]),
        Golden("closed-not-raised", "official-viewer", [_ask("closed-not-raised", 12)]),
        Golden("open-by-age", "official-editor", [_ask("open-by-age", 52)]),
        Golden("none-open", "official-editor", [_ask("none-open", 12)]),
        Golden("open-not-raised", "official-editor", [_ask("open-not-raised", 12)]),
        Golden("open-not-raised", "official-viewer", [_ask("open-not-raised", 12)]),
        Golden("team", "official-editor", [_ask("team", 12)]),
        Golden("team", "colleague", [_ask("team", 12)]),
        Golden("nothing-closed", "official-editor", [_ask("nothing-closed", 12)]),
        Golden("other-kinds", "official-editor", [_ask("other-kinds", 12)]),
        Golden("customers-past-the-bound", "official-editor", [_ask("customers-past-the-bound", 12), _ask("customers-past-the-bound", 4)]),
        Golden("keyboard", "official-editor", [_ask("keyboard", 12), _ask("keyboard", 4)]),
        Golden("cards", "official-editor", [_ask("cards", 12)]),
        Golden("cards", "secret-editor", [_ask("cards", 12)]),
        Golden("kyc-only", "official-editor", [_ask("kyc-only", 12)]),
    ]


# ------------------------------------------------------------------------------------------------ the worlds


def _at(day: str, hours: float = 0) -> datetime:
    return datetime.fromisoformat(f"{day}T00:00:00+00:00") + timedelta(hours=hours)


def _alert(number: int, *, day: str, kind: str = "typology", typology: str | None = "structuring", node: str = "n-official",
           closed_as: str | None = None, took_hours: float = 0, decided_on: str | None = None,
           assignee: str | None = None) -> Any:  # fmt: skip
    """One alert. Closed (`closed_as`), it was decided `took_hours` after it was raised, or on `decided_on` (at 02:00) when
    the week of its decision is what a case is about; claimed by `assignee` while open."""
    from schemas.domain import Alert, AlertMode, QueuedAlert

    state: dict[str, Any] = {}
    if closed_as:
        decided = _at(decided_on, 2) if decided_on else _at(day, took_hours)
        state = {"status": "closed", "disposition": closed_as, "decided_at": decided}
    if assignee:
        state = {"status": state.get("status", "claimed"), "assignee": assignee, **state}
    alert = Alert(id=f"a-{number}", rule_id=f"{kind}:{typology or 'r'}", owner_id="raiser", mode=AlertMode.FULL,
                  created_at=_at(day), typology=typology if kind == "typology" else None, referent_node_ids=[node],
                  **state)  # fmt: skip
    return QueuedAlert(alert=alert, summary=f"Synthetic alert number {number}", kind=kind)


#: How long after it was raised an alert is decided, for each age band it is to close in.
_TOOK = {"under a day": 2, "1 to 7 days": 72, "7 to 30 days": 240, "over 30 days": 800}


def _worlds() -> dict[str, list[Any]]:
    """The worlds each page case of GR3b2 built inline against the old fixture, each now its own case (`alert-monitoring.test.ts`
    names the case each serves). Days are 2026; `FIXED_NOW` is 23 November, 09:00 UTC."""
    old = "2026-01-05"
    return {
        # AM5: nothing raised in the period, and closures decided in it, one decided before it; one open; a hotlist open.
        "closed-not-raised": [
            _alert(1, day=old, closed_as="true_positive", decided_on="2026-11-16"),
            _alert(2, day=old, closed_as="false_positive", decided_on="2026-11-09"),
            _alert(3, day=old),
            _alert(4, day=old, closed_as="false_positive", decided_on="2026-02-02"),
            _alert(5, day=old, kind="hotlist", typology=None),
        ],
        # AM1: the open alerts by source and age, over 52 weeks.
        "open-by-age": [
            _alert(1, day="2026-11-23"),
            _alert(2, day="2026-11-23", closed_as="true_positive", took_hours=_TOOK["under a day"]),
            _alert(3, day="2026-11-20"),
            _alert(4, day="2026-11-02", kind="monitor", typology=None),
            _alert(5, day="2026-09-28", kind="monitor", typology=None),
            _alert(6, day="2026-09-28", kind="monitor", typology=None),
            _alert(7, day="2026-09-28", kind="hotlist", typology=None, closed_as="false_positive", took_hours=_TOOK["over 30 days"]),
        ],
        # AM1: no alert open.
        "none-open": [_alert(1, day="2026-11-09", closed_as="true_positive", took_hours=_TOOK["1 to 7 days"])],
        # AM5: nothing raised in the period, and alerts raised long ago still open.
        "open-not-raised": [
            _alert(1, day=old),
            _alert(2, day=old),
            _alert(3, day=old, kind="hotlist", typology=None),
            _alert(4, day=old, closed_as="true_positive", decided_on="2026-11-16"),
        ],
        # AM1: the team view, distinct figures in every column; claimed by the official editor or by the colleague.
        "team": [
            _alert(1, day="2026-11-23"),
            _alert(2, day="2026-11-23"),
            _alert(3, day="2026-11-09"),
            _alert(4, day="2026-11-16", assignee="reader-official"),
            _alert(5, day="2026-11-02", assignee="reader-official"),
            _alert(6, day="2026-10-05", assignee="colleague"),
            _alert(7, day="2026-10-05", assignee="colleague"),
            _alert(8, day="2026-10-05", assignee="colleague"),
            _alert(9, day="2026-11-09", closed_as="false_positive", decided_on="2026-11-16", assignee="reader-official"),
        ],
        # AM5: one alert raised and none closed.
        "nothing-closed": [_alert(1, day="2026-11-09")],
        # AM5: hotlist and monitor alerts alone, so the typology total is 0.
        "other-kinds": [
            _alert(1, day="2026-11-09", kind="hotlist", typology=None),
            _alert(2, day="2026-11-16", kind="hotlist", typology=None, closed_as="true_positive", took_hours=_TOOK["1 to 7 days"]),
            _alert(3, day="2026-11-16", kind="monitor", typology=None),
        ],
        # The keyboard case (AK1, AK2): two alerts in the last four weeks.
        "keyboard": [
            _alert(1, day="2026-11-09"),
            _alert(2, day="2026-11-16", typology="rapid_movement", closed_as="false_positive", took_hours=_TOOK["under a day"]),
        ],
    }


@cache
def world_of(case_id: str) -> tuple[Any, ...]:
    """Each case's alerts, whoever reads them: the reader's view is `seen_by`'s. The `cards` world holds `main`'s alerts too,
    so one page of it has every figure the route sends (the field census reads it)."""
    if case_id in (CASES["main"], CASES["cards"]):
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

        # One alert the OFFICIAL reader may see, under the bound, and five more than the bound for the SECRET reader, all within the
        # last four weeks: the bound is counted from what each reader sees. (One, not thousands, since the OFFICIAL reader's drawn
        # page reads the queue's rows too, GR3d, and its golden holds every row the reader may see.)
        official = [_alert(0, day="2026-11-16")]
        secret = [_alert(1 + i, day="2026-11-16", typology=SECRET_ONLY_TYPOLOGY, node="n-secret") for i in range(ALERT_BOUND + 4)]
        return tuple(official + secret)
    for world, made in _worlds().items():
        if case_id == CASES[world]:
            return tuple(made)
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
_TWO_FIVE_ONE = [("held", "OFFICIAL")] * 2 + [("released", "OFFICIAL")] * 5 + [("rejected", "OFFICIAL")]
HELD = {
    **{CASES[w]: [("held", "OFFICIAL")] * 2 + [("held", "SECRET")] + [("released", "OFFICIAL")] * 5 + [("rejected", "OFFICIAL")]
       for w in ("main", "cards")},
    **{CASES[w]: _TWO_FIVE_ONE for w in ("empty", "closed-not-raised", "open-not-raised", "team", "open-by-age", "none-open",
                                         "nothing-closed", "other-kinds", "keyboard")},
}  # fmt: skip


def _node(id_: str, type_: str, **properties: Any) -> Any:
    from types import SimpleNamespace

    return SimpleNamespace(id=id_, type=type_, properties=properties)


@dataclass(frozen=True)
class Customer:
    """A customer of a world's graph: a person, the clearance their record needs, their country, and their one verifying
    document's expiry (`None`: it does not expire; a day before `FIXED_NOW`: expired, so the customer is unverified)."""

    id: str
    needs: str = "OFFICIAL"
    country: str = "GB"
    expires_on: str | None = None


def customers_of(world: str) -> list[Customer]:
    """The deployment's customers in each world. The graph is the deployment's, not a case's: the KYC card counts every
    verifying document the reader can see (`reports._customers`, with no case and no date), so only a case reading `fibo`
    asks, and only the worlds below hold any."""
    from services.api.reports import CUSTOMER_BOUND

    if world == "customers-past-the-bound":
        # More than the bound, every one at OFFICIAL: met for every period.
        return [Customer(f"person-{i}") for i in range(CUSTOMER_BOUND + 100)]
    if world in ("cards", "kyc-only"):
        return [
            Customer("person-verified-low"),
            Customer("person-verified-medium", country="XA"),
            Customer("person-unverified-medium", country="VG", expires_on="2026-10-01"),
            Customer("person-unverified-xb", country="XB", expires_on="2026-10-01"),
            # Only the SECRET reader may see this one: in no figure of the OFFICIAL reader's.
            Customer("person-secret", needs="SECRET", country="XA"),
        ]
    return []


def customers_seen_by(world: str, reader: Principal) -> list[Customer]:
    return [c for c in customers_of(world) if _RANK[c.needs] <= _RANK[reader.clearance]]


class WorldGraph:
    """The graph reads the KYC card makes (`reports._customers`, `kyc.assess`), each as the reader: the documents it can
    see a page at a time, the person each is held by, a person, and their documents; no listing, no endpoint. Only `id`,
    `type`, `properties`, `nodes`, `edges` and `next_cursor` are read of what it answers."""

    def __init__(self, world: str) -> None:
        self.world = world

    def _seen(self, reader: Principal) -> dict[str, Customer]:
        return {c.id: c for c in customers_seen_by(self.world, reader)}

    async def list_nodes(self, entity_type: str, principal: Principal, *, cursor: Any = None, limit: int = 500) -> Any:
        from types import SimpleNamespace

        every = [f"doc-{c}" for c in self._seen(principal)] if entity_type == "Document" else []
        start = int(cursor or 0)
        page = every[start : start + limit]
        more = start + limit < len(every)
        return SimpleNamespace(nodes=[_node(d, "Document") for d in page], next_cursor=str(start + limit) if more else None)

    async def get_node(self, node_id: str, principal: Principal) -> Any:
        customer = self._seen(principal).get(node_id)
        return None if customer is None else _node(customer.id, "Person", given_names="Synthetic", family_name=customer.id,
                                                    country=customer.country)  # fmt: skip

    async def expand(self, req: Any, principal: Principal) -> Any:
        from types import SimpleNamespace

        seen = self._seen(principal)
        found: list[Any] = []
        if req.edge_types == ["VERIFIED_BY"] and req.direction == "in":
            found = [_node(d.removeprefix("doc-"), "Person") for d in req.node_ids if d.removeprefix("doc-") in seen]
        elif req.edge_types == ["VERIFIED_BY"] and req.direction == "out":
            found = [_node(f"doc-{c.id}", "Document", document_kind="passport", expires_on=c.expires_on)
                     for n in req.node_ids if (c := seen.get(n)) is not None]  # fmt: skip
        return SimpleNamespace(nodes=found, edges=[])


#: The `cards` world's kept per-type counts, as each reader sees them (`GraphPort.type_counts`): an `Alert` (in no POLE
#: figure), a type the ontology does not know (`Informant`, under *Other*), and a system link (`SAME_AS`, in no link count).
POLE_COUNTS: dict[str, tuple[dict[str, int], dict[str, int]]] = {
    "OFFICIAL": (
        {"Person": 12, "Organisation": 3, "Establishment": 1, "Location": 5, "Event": 9, "Alert": 4, "Account": 7,
         "Document": 4, "Informant": 2},
        {"COMMUNICATED_WITH": 20, "HOLDS": 7, "SAME_AS": 3},
    ),
    "SECRET": (
        {"Person": 16, "Organisation": 3, "Establishment": 1, "Location": 5, "Event": 9, "Alert": 4, "Account": 7,
         "Document": 5, "Informant": 5},
        {"COMMUNICATED_WITH": 26, "HOLDS": 8, "SAME_AS": 3},
    ),
}  # fmt: skip


class PoleCounts:
    """`GraphPort.type_counts` for the `cards` world, as the reader: what the explore service keeps and the POLE card reads."""

    async def type_counts(self, principal: Principal) -> Any:
        from schemas.explore import TypeCounts

        nodes, edges = POLE_COUNTS[principal.clearance]
        return TypeCounts(nodes=dict(nodes), edges=dict(edges), computed_at=None)


def held_seen_by(rows: Sequence[tuple[str, str]], reader: Principal) -> list[tuple[str, str]]:
    return [r for r in rows if _RANK[r[1]] <= _RANK[reader.clearance]]


class HeldRows:
    """`HeldRowStore`'s two reads the report asks, each as the reader (the real store asks marking and reach in SQL). Held rows
    are the dataset's (WP-DS item 3): the report asks for the rows of the datasets its case reads, and in each world those
    datasets hold the world's case's rows (`HELD`), whichever of them is asked; the store's own dataset filter is live in
    `tests/ingest/test_use_it_only.py`."""

    def __init__(self, world: str) -> None:
        self._rows = HELD.get(CASES.get(world, ""), [])

    async def list_authorized(self, dataset_ids: Sequence[str], principal: Principal, *, status: str = "held") -> list[Any]:
        return [r for r in held_seen_by(self._rows, principal) if r[0] == status]

    async def left_out_for(self, dataset_ids: Sequence[str], principal: Principal, *, status: str = "held") -> bool:
        every = [r for r in self._rows if r[0] == status]
        return len(every) != len(await self.list_authorized(dataset_ids, principal, status=status))


class Cases:
    """The case store as the real one answers a level check: each reader's own level, else a case that is not there."""

    async def get_authorized(self, investigation_id: str, principal: Principal, *, need: Any) -> Any:
        from services.api.investigations import AccessLevel, InsufficientAccessError, Investigation, InvestigationNotFoundError

        level = await self.effective_level(investigation_id, principal)
        if level is None:
            raise InvestigationNotFoundError(investigation_id)
        if need.rank > AccessLevel(level).rank:
            raise InsufficientAccessError(investigation_id)
        domains = DOMAINS.get(investigation_id, [])
        return Investigation(id=investigation_id, name="A synthetic case", created_at=datetime(2026, 1, 5, tzinfo=UTC),
                             created_by="someone", owning_unit="unit-1", domains=domains)  # fmt: skip

    async def effective_level(self, investigation_id: str, principal: Principal) -> Any:
        from services.api.investigations import AccessLevel

        for reader in READERS.values():
            if reader.principal.id == principal.id and investigation_id in reader.levels:
                return AccessLevel(reader.levels[investigation_id])
        return None

    async def list_for(self, principal: Principal) -> list[Any]:
        return []


# ------------------------------------------------------------------------------------------------ the run


def _answer(ask: Ask, response: Any) -> dict[str, Any]:
    """The route's answer as a golden holds it: JSON where the route sent JSON; otherwise its text, with the media type it
    was sent as (`media_type`, a CSV's), so the page tests' server sends it as the route did. (A 500's text is refused by
    the machinery.)"""
    answer = {"method": ask.method, "path": ask.path, "query": dict(ask.query), "status": response.status_code}
    media = response.headers.get("content-type", "")
    if media.startswith("application/json"):
        return {**answer, "body": response.json()}
    return {**answer, "body": response.text, "media_type": media}


def _journey_client_hook(monkeypatch: pytest.MonkeyPatch) -> None:
    """What every route's run sets after the journey harness: the report's queue read as the reader."""
    from services.api import reports

    # Looked up at call time, so a plant on this module's `seen_by` or `held_seen_by` reaches the route.
    monkeypatch.setattr(reports, "monitoring_queue_and_left_out", queue_as_the_reader)


def run(chosen: Sequence[Golden], monkeypatch: pytest.MonkeyPatch, route_id: str = ROUTE_ID,
        after_harness: Any = None) -> dict[str, Any]:  # fmt: skip
    """Every golden of `chosen` asked of the app with this module's stand-ins in place. The feed and the rights routes'
    modules (`report_feed.py`, `me_rights.py`) run their own asks through it, over the same worlds and readers."""
    from services.api.app import app, get_alerts_store, get_explore, get_graph, get_held_rows, get_investigations, get_principal
    from services.api.explore import ExploreService

    from tests.services.api.report_store_fakes import UnlimitedReachAlerts
    from tests.services.api.test_reports_viewer_journey import _journey_client

    client = _journey_client(monkeypatch, READERS["official-editor"].principal)
    from services.api.app import get_explore as _explore_dep

    explore = app.dependency_overrides[_explore_dep]
    (after_harness or _journey_client_hook)(monkeypatch)
    app.dependency_overrides[get_investigations] = Cases
    app.dependency_overrides[get_alerts_store] = UnlimitedReachAlerts
    out: dict[str, Any] = {}
    for golden in chosen:
        reader = READERS[golden.reader]
        app.dependency_overrides[get_principal] = lambda who=reader.principal: who
        # Each world is a deployment of its own: its graph, and (the `cards` world's) its kept per-type counts.
        app.dependency_overrides[get_graph] = lambda world=golden.world: WorldGraph(world)
        app.dependency_overrides[get_held_rows] = lambda world=golden.world: HeldRows(world)
        if golden.world == "cards":
            app.dependency_overrides[get_explore] = lambda: ExploreService(PoleCounts(), None)  # type: ignore[arg-type]
        else:
            app.dependency_overrides.pop(get_explore, None)
            app.dependency_overrides[get_explore] = explore
        answers = []
        for ask in golden.asks:
            response = client.request(ask.method, ask.path, params=ask.query, headers={"Authorization": "Bearer golden"})
            answers.append(_answer(ask, response))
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
