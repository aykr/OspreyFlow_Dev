"""An alert read without `investigate` gives the alert, its rule and its counts, and never the graph (the owner's ruling, the
conductor's word of 9 December 2026, 04:58; rules 3 and 4).

`GET …/alert-queue/{id}` (`explain_alert`) and its copy at the alert's own address, `GET /v1/alerts/{id}`, need `read_alert_queue`
and Rules and alerts' place. A Rule author holds both and not `investigate`, and was given every entity, link and transaction the
alert cites, by id, label and property; `POST …/alert-queue/{id}/canvas` (`alert_canvas`, `triage_alerts`) put them on the case's
graph. A reader without `investigate` now gets the alert with no entity, link or transaction (no id, no label, no property), its rule,
and how many of each it rests on, counted over exactly what the same explanation shows a holder of `investigate` (read as the reader,
all or nothing: nothing hidden from them is counted); the canvas refuses them, 403 `right_required` naming `investigate`.

A Reports viewer is refused all three by the place (403 `place_required`, ADR-146 decision 2) and was before: no entity reaches them
either way, and the place is not opened to them here. A holder of `investigate` (the analyst) still gets the full answer.

The readers are the built-in roles, and a custom role holding exactly the routes' rights and the place's (`custom_roles.expand`, as
the Conduit resolves one). The fakes answer as the adapters do (`test_alert_evidence_withheld.py`).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

import json
import re
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

import pytest
from fastapi.testclient import TestClient
from schemas.domain import Alert, AlertCitation, AlertMode, Hotlist, Interval, Principal
from schemas.rights import Right, rights_for
from services.api.alerts import SCREENING_MATCH_WORDS, QueueRow
from services.api.app import (
    app,
    get_alerts_store,
    get_analytics,
    get_audit,
    get_datasets,
    get_graph,
    get_history,
    get_hotlists_store,
    get_investigations,
    get_principal,
    get_principal_names,
    get_valkey,
    get_working_set,
)
from services.api.custom_roles import expand
from services.api.datasets import InMemoryDatasetStore
from services.api.investigations import AccessLevel
from services.api.working_set.models import DeltaAdd, ExpansionOutcome

from tests.services.api.test_alert_evidence_withheld import (
    CASE,
    NOW,
    Analytics,
    Graph,
    Recorder,
    TriageStore,
    _alert,
)
from tests.services.api.test_monitoring_routes import _Case, _Names, _no_lifespan

#: An alert citing two entities, a link between them and one transaction, its words naming an entity by its id.
ALERT = _alert("a-1", nodes=["n-a", "n-b"], edges=["e-1"], events=["t-1"], words="Finding a-1 over n-a")
#: Every id, label and property value of the graph the alert rests on: none may appear in an answer without `investigate`.
GRAPH_WORDS = ("n-a", "n-b", "e-1", "t-1", "e-x", "Name of n-a", "Name of n-b", "PAID", "Person", "doc-1", "row 1")

EXPLAIN = f"/v1/investigations/{CASE}/alert-queue/{ALERT.id}"
ADDRESS = f"/v1/alerts/{ALERT.id}"
CANVAS = f"/v1/investigations/{CASE}/alert-queue/{ALERT.id}/canvas"


def _person(pid: str, roles: list[str]) -> Principal:
    return Principal(id=pid, clearance="OFFICIAL", org_unit="unit-1", roles=roles)


def custom_reader(rights: set[str]) -> Principal:
    """Exactly these rights through a custom role, as the Conduit resolves one; never `investigate`."""
    held = expand(_person("custom-1", ["role:alerts"]), {"alerts": [Right(r) for r in sorted(rights)]})
    assert Right.INVESTIGATE not in rights_for(held.roles)
    return held


RULE_AUTHOR = _person("author-1", ["rule_author"])
REPORTS_VIEWER = _person("viewer-1", ["reports_viewer"])
ANALYST = _person("analyst-1", ["analyst"])
WITHOUT = {"rule_author": RULE_AUTHOR, "custom": custom_reader({"read_alert_queue", "triage_alerts"})}


class KindedStore(TriageStore):
    """The queue's row as the real store kinds it: by the rule that raised the alert (a watch alert is `hotlist`, which is what
    asks `with_what_fired_it` to say what fired it)."""

    async def get_queue_alert(self, alert_id: str, investigation_id: str, reader: Principal) -> QueueRow:
        row = await super().get_queue_alert(alert_id, investigation_id, reader)
        kind = "hotlist" if row.alert.rule_id.startswith("hotlist:") else row.kind
        return QueueRow(row.alert, kind, row.severity, row.audience)  # type: ignore[arg-type]

    async def cited_by_ids(self, alert_ids: Any) -> dict[str, Alert]:
        """`AlertStore.cited_by_ids`: each alert asked, unscoped (the rule audit's check)."""
        return {a.id: a for a in self.alerts if a.id in set(alert_ids)}

    async def routed_readable(self, alert_ids: Any, principal: Principal) -> set[str]:
        """`AlertStore.routed_readable`: those routed to no team or to one of the reader's (the store's query)."""
        from services.api.alerts import reader_teams

        teams = set(reader_teams(principal))
        return {a.id for a in self.alerts if a.id in set(alert_ids) and (a.routed_team is None or a.routed_team in teams)}

    async def set_suppression(self, alert_id: str, *_: Any, **__: Any) -> Alert:
        """`AlertStore.set_suppression`, recorded as a write, answering the alert as stored (the triage paths' tests)."""
        self.writes.append(f"suppress {alert_id}")
        return next(a for a in self.alerts if a.id == alert_id)


class _Seen:
    def __init__(self) -> None:
        self.seeded: list[tuple[list[str], list[str]]] = []


class _Audit:
    async def record(self, **_: Any) -> None:
        return None


@pytest.fixture
def served() -> Iterator[tuple[TestClient, dict[str, Principal], _Seen]]:
    with routes_over_one_alert() as routes:
        yield routes


@contextmanager
def routes_over_one_alert() -> Iterator[tuple[TestClient, dict[str, Principal], _Seen]]:
    """The routes over one alert, as `who["as"]` reads them; the canvas's seeds are recorded."""
    with routes_over([ALERT]) as routes:
        yield routes


@contextmanager
def routes_over(
    alerts: list[Alert], *, hidden: set[str] | None = None, hotlists: Any = None
) -> Iterator[tuple[TestClient, dict[str, Principal], _Seen]]:
    """The routes over these alerts, `hidden` ids hidden from every reader by the graph and analytics fakes (as an adapter's
    access step hides them), and `hotlists` the hotlist store the explanation reads (`None` as before)."""
    assert Right.INVESTIGATE not in rights_for(RULE_AUTHOR.roles) | rights_for(REPORTS_VIEWER.roles)
    assert Right.INVESTIGATE in rights_for(ANALYST.roles)
    who: dict[str, Principal] = {"as": ANALYST}
    seen = _Seen()
    recorder = Recorder()

    class WorkingSet:
        async def seed(self, case: str, nodes: Any, edges: Any, principal: Principal) -> ExpansionOutcome:
            seen.seeded.append(([n.id for n in nodes], [e.id for e in edges]))
            return ExpansionOutcome(delta=DeltaAdd(seq=7, nodes=list(nodes), edges=list(edges)))

        async def current_membership(self, case: str) -> tuple[list[Any], list[Any]]:
            return [], []

    class History:
        async def record_step(self, *_: Any, **__: Any) -> None:
            return None

    class Valkey:
        async def publish(self, *_: Any) -> int:
            return 1

    levels = {p.id: AccessLevel.EDITOR for p in (RULE_AUTHOR, REPORTS_VIEWER, ANALYST, *WITHOUT.values())}
    store = KindedStore(alerts)

    async def case_of(alert_id: str) -> str | None:
        return CASE if alert_id in {a.id for a in alerts} else None

    store.case_of = case_of  # type: ignore[method-assign]
    previous = app.router.lifespan_context
    app.router.lifespan_context = _no_lifespan
    app.dependency_overrides.update({
        get_principal: lambda: who["as"],
        get_investigations: lambda: _Case(CASE, levels),
        get_graph: lambda: Graph(recorder, hidden),
        get_analytics: lambda: Analytics(recorder, hidden),
        get_alerts_store: lambda: store,
        get_audit: _Audit,
        get_principal_names: lambda: _Names(),
        get_hotlists_store: lambda: hotlists,
        get_datasets: lambda: InMemoryDatasetStore(),
        get_working_set: WorkingSet,
        get_history: History,
        get_valkey: Valkey,
    })  # fmt: skip
    try:
        with TestClient(app, raise_server_exceptions=False) as client:
            yield client, who, seen
    finally:
        app.dependency_overrides.clear()
        app.router.lifespan_context = previous


def answers(client: TestClient, who: dict[str, Principal], reader: Principal) -> dict[str, tuple[int, Any]]:
    """The three routes' status and body as `reader`."""
    who["as"] = reader
    out = {}
    for name, method, url in (("explain", "GET", EXPLAIN), ("address", "GET", ADDRESS), ("canvas", "POST", CANVAS)):
        response = client.request(method, url)
        out[name] = (response.status_code, response.json())
    return out


def graph_words_in(body: Any) -> list[str]:
    """Each of `GRAPH_WORDS` found in the answer, as a whole word (`e-1` is not found in `case-1`)."""
    text = json.dumps(body)
    return [w for w in GRAPH_WORDS if re.search(rf"(?<![\w-]){re.escape(w)}(?![\w-])", text)]


def _explanation(name: str, body: Any) -> dict[str, Any]:
    return body["explanation"] if name == "address" else body


@pytest.mark.parametrize("reader", sorted(WITHOUT))
def test_a_reader_without_investigate_gets_the_alert_its_rule_and_its_counts_and_no_graph(
    served: tuple[TestClient, dict[str, Principal], _Seen], reader: str
) -> None:
    """Red at 3a7d22e84: the explanation and the address gave the Rule author both entities, the link and the transaction, by id,
    label and property, and the canvas put them on the case's graph."""
    client, who, seen = served
    got = answers(client, who, WITHOUT[reader])
    for name in ("explain", "address"):
        status, body = got[name]
        assert status == 200, (name, body)
        assert graph_words_in(body) == [], (name, graph_words_in(body))
        explained = _explanation(name, body)
        assert (explained["alert"]["id"], explained["alert"]["rule_id"], explained["alert"]["typology"]) == (
            "a-1", "typology:r1", "structuring")  # fmt: skip
        assert explained["nodes"] == explained["edges"] == explained["transactions"] == []
        assert explained["graph_withheld"] == {"entities": 2, "links": 1, "transactions": 1}
    assert got["canvas"] == (403, {"detail": {"error": "right_required", "right": "investigate"}})
    assert seen.seeded == []


def test_a_reports_viewer_reaches_no_entity_or_link_by_any_of_the_three(
    served: tuple[TestClient, dict[str, Principal], _Seen],
) -> None:
    """Refused by the place before anything is read (ADR-146 decision 2), as before this change: the place is not opened."""
    client, who, seen = served
    got = answers(client, who, REPORTS_VIEWER)
    for name, (status, body) in got.items():
        assert status == 403 and graph_words_in(body) == [], (name, status, body)
    assert seen.seeded == []


def test_a_holder_of_investigate_still_gets_the_full_answer(served: tuple[TestClient, dict[str, Principal], _Seen]) -> None:
    """Rule 4's other half: the analyst is given every entity, link and transaction, the words naming the entity, and the canvas."""
    client, who, seen = served
    got = answers(client, who, ANALYST)
    for name in ("explain", "address"):
        status, body = got[name]
        assert status == 200, (name, body)
        explained = _explanation(name, body)
        assert sorted(n["id"] for n in explained["nodes"]) == ["n-a", "n-b"]
        assert [e["id"] for e in explained["edges"]] == ["e-1"]
        assert [t["event_id"] for t in explained["transactions"]] == ["t-1"]
        assert explained["summary"] == "Finding a-1 over Name of n-a"
        assert explained["alert"]["referent_node_ids"] == ["n-a", "n-b"]
        assert explained.get("graph_withheld") is None
    assert got["canvas"][0] == 200
    assert seen.seeded == [(["n-a", "n-b"], ["e-1"])]


def test_the_counts_are_the_lists_a_holder_is_shown(served: tuple[TestClient, dict[str, Principal], _Seen]) -> None:
    """Rule 3: the counts are not widened. Each is the length of the list the same route shows a holder of `investigate` (the
    entities without the alert's own node), read as the reader; an alert any part of which is hidden from them is not shown at all."""
    client, who, _ = served
    full = answers(client, who, ANALYST)["explain"][1]
    shaped = answers(client, who, WITHOUT["rule_author"])["explain"][1]
    own = full["alert"]["alert_node_id"]
    assert shaped["graph_withheld"] == {
        "entities": len([n for n in full["nodes"] if n["id"] != own]),
        "links": len(full["edges"]),
        "transactions": len(full["transactions"]),
    }


# --- What else the explanation carries: citations, the window, what fired a watch alert, the hotlist's entry (rules 3 and 12) ---

#: Words that name a listed party, an identifier, an entity's own node: none may reach a reader without `investigate`.
LISTED = "PETROVA, Elena"
HOTLISTED = "+447700900310"
ALERT_NODE = "al-node-9"
WINDOW = Interval(valid_from=NOW.replace(day=1), valid_to=NOW.replace(day=5))

SCREENING = _alert("s-1", nodes=["n-a", "n-b"], edges=["e-1"], words=f"Finding s-1 over n-a {SCREENING_MATCH_WORDS}").model_copy(
    update={
        "alert_node_id": ALERT_NODE,
        "window": WINDOW,
        "citations": [
            AlertCitation(words=f"“{LISTED}” on a sanctions list (list-a), score 0.95", node_ids=["n-a", "n-b"], edge_ids=["e-1"])
        ],
    }
)
WATCH = Alert(
    id="w-1", rule_id="hotlist:h-1", owner_id="deployer", mode=AlertMode.FULL, referent_node_ids=["n-a"],
    investigation_id=CASE, created_at=NOW, alert_node_id=ALERT_NODE, window=WINDOW,
)  # fmt: skip


class Hotlists:
    """`HotlistStore.get_authorized`, owner-checked: the entry of `h-1`, the alert's own hotlist."""

    async def get_authorized(self, hotlist_id: str, principal: Principal) -> Hotlist:
        assert hotlist_id == "h-1"
        return Hotlist(id="h-1", identifier=HOTLISTED, owner_id="deployer", review_date=NOW.date(), created_at=NOW)


WITHHELD_WORDS = (LISTED, HOTLISTED, ALERT_NODE, "sanctions list", SCREENING_MATCH_WORDS, "Finding s-1", *GRAPH_WORDS)


def _words_in(body: Any) -> list[str]:
    text = json.dumps(body)
    return [w for w in WITHHELD_WORDS if re.search(rf"(?<![\w-]){re.escape(w)}(?![\w-])", text)]


def _routes_of(alert: Alert) -> dict[str, str]:
    return {"explain": f"/v1/investigations/{CASE}/alert-queue/{alert.id}", "address": f"/v1/alerts/{alert.id}"}


def _read(client: TestClient, who: dict[str, Principal], reader: Principal, alert: Alert, name: str) -> dict[str, Any]:
    who["as"] = reader
    response = client.get(_routes_of(alert)[name])
    assert response.status_code == 200, (name, response.text)
    body = response.json()
    return body["explanation"] if name == "address" else body


@pytest.mark.parametrize("name", ["explain", "address"])
@pytest.mark.parametrize("reader", sorted(WITHOUT))
def test_a_screening_alerts_citations_window_and_own_node_are_not_given_without_investigate(reader: str, name: str) -> None:
    """Rule 12: `citations`, `window` and `alert_node_id` were cleared by a line no test could miss (the alert under test had none).
    A screening alert's citation names a listed party and its list; without `investigate` the alert has no citation, no window,
    no node of its own, and its words (which carry the finding) are gone."""
    with routes_over([SCREENING]) as (client, who, _):
        given = _read(client, who, WITHOUT[reader], SCREENING, name)
        assert _words_in(given) == [], _words_in(given)
        shown = given["alert"]
        assert shown["citations"] == [] and shown.get("window") is None and shown.get("alert_node_id") is None
        assert shown.get("words") is None and shown["referent_node_ids"] == [] and shown["edge_ids"] == []
        assert given["graph_withheld"] == {"entities": 2, "links": 1, "transactions": 0}


@pytest.mark.parametrize("name", ["explain", "address"])
def test_a_holder_of_investigate_is_given_the_citations_window_and_own_node(name: str) -> None:
    """The same alert, as the analyst: the other half, so the test above cannot pass by the alert having none."""
    with routes_over([SCREENING]) as (client, who, _):
        given = _read(client, who, ANALYST, SCREENING, name)
        shown = given["alert"]
        assert [c["words"] for c in shown["citations"]] == [f"“{LISTED}” on a sanctions list (list-a), score 0.95"]
        assert shown["window"] is not None and shown["alert_node_id"] == ALERT_NODE
        assert LISTED in shown["words"]


@pytest.mark.parametrize("name", ["explain", "address"])
@pytest.mark.parametrize("reader", sorted(WITHOUT))
def test_a_watch_alerts_fired_on_hotlist_entry_and_window_are_not_given_without_investigate(reader: str, name: str) -> None:
    """Rule 12: what fired a watch alert (the matched node's label and files) and the hotlist's entry (the identifier) were
    cleared by lines no test reached (no hotlist store, no watch alert). A reader without `investigate` gets neither."""
    with routes_over([WATCH], hotlists=Hotlists()) as (client, who, _):
        given = _read(client, who, WITHOUT[reader], WATCH, name)
        assert _words_in(given) == [], _words_in(given)
        assert given.get("fired_on") is None and given.get("hotlist") is None
        assert given["alert"].get("window") is None and given["alert"].get("alert_node_id") is None
        assert given["summary"] == "A hotlisted identifier appeared"
        assert given["graph_withheld"] == {"entities": 1, "links": 0, "transactions": 0}


def test_a_holder_of_investigate_is_told_what_fired_a_watch_alert_and_its_hotlist_entry() -> None:
    """The other half, on the route that says it (the explanation): the analyst gets `fired_on` and the hotlist's entry."""
    with routes_over([WATCH], hotlists=Hotlists()) as (client, who, _):
        given = _read(client, who, ANALYST, WATCH, "explain")
        assert [f["label"] for f in given["fired_on"]] == ["Name of n-a"]
        assert given["fired_on"][0]["files"][0]["name"] == "doc-1"
        assert given["hotlist"]["identifier"] == HOTLISTED
        assert given["alert"]["window"] is not None


def test_the_counts_leave_out_a_citation_hidden_from_the_reader_and_are_what_a_holder_is_shown() -> None:
    """Rule 3 (the counts are not widened): a screening alert with two citations, the second naming an entity hidden from the
    reader. The alert is served with only the citation they may read whole (ADR-146 Amendment 7), so the count leaves the hidden
    entity out, and is exactly the length of the list a holder of `investigate` is shown with the same clearance. Unhidden, the
    same alert counts three: the hiding is what the test sees."""
    two = SCREENING.model_copy(update={
        "referent_node_ids": ["n-a", "n-b", "n-c"],
        "citations": [
            *SCREENING.citations,
            AlertCitation(words="“HIDDEN, Person” on a list (list-b), score 0.9", node_ids=["n-c"]),
        ],
    })  # fmt: skip
    with routes_over([two], hidden={"n-c"}) as (client, who, _):
        holder = _read(client, who, ANALYST, two, "explain")
        assert sorted(n["id"] for n in holder["nodes"]) == sorted(["n-a", "n-b", ALERT_NODE])
        for reader in WITHOUT.values():
            for name in ("explain", "address"):
                given = _read(client, who, reader, two, name)
                assert given["graph_withheld"] == {
                    "entities": len([n for n in holder["nodes"] if n["id"] != ALERT_NODE]),
                    "links": len(holder["edges"]),
                    "transactions": len(holder["transactions"]),
                }
                assert given["graph_withheld"]["entities"] == 2
                assert "n-c" not in json.dumps(given) and "HIDDEN" not in json.dumps(given) and "list-b" not in json.dumps(given)
    with routes_over([two]) as (client, who, _):
        assert _read(client, who, WITHOUT["rule_author"], two, "explain")["graph_withheld"]["entities"] == 3
