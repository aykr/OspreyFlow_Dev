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
from schemas.domain import Principal
from schemas.rights import Right, rights_for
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
GRAPH_WORDS = ("n-a", "n-b", "e-1", "t-1", "e-x", "Name of", "PAID", "Person", "doc-1", "row 1")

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
    store = TriageStore([ALERT])

    async def case_of(alert_id: str) -> str | None:
        return CASE if alert_id == ALERT.id else None

    store.case_of = case_of  # type: ignore[method-assign]
    previous = app.router.lifespan_context
    app.router.lifespan_context = _no_lifespan
    app.dependency_overrides.update({
        get_principal: lambda: who["as"],
        get_investigations: lambda: _Case(CASE, levels),
        get_graph: lambda: Graph(recorder),
        get_analytics: lambda: Analytics(recorder),
        get_alerts_store: lambda: store,
        get_audit: _Audit,
        get_principal_names: _Names,
        get_hotlists_store: lambda: None,
        get_datasets: InMemoryDatasetStore,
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
