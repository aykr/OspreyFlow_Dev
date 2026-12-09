"""A case route whose answer, refusals or computation rest on what `investigate` guards asks `investigate` too (the F2/C4 sweep of
8 December 2026, the conductor's 23:02 word; R162(3); rules 3 and 4).

A right is an action, `investigate` is the right to read the case: the graph, its documents and e-mails, its assessments, its analytics
events, its link-type proposals and notes, its site plans. A custom role (Admin > Menu) can hold an action right without
`investigate`, which no built-in role does for these rights; such a role must not read through a write, a refusal or a computed answer
what the reads refuse it. Each route the sweep closed is in `CLOSED`, and is refused here, 403 `right_required` naming
`investigate`, before anything else, to someone holding exactly its own right (built through `custom_roles.expand`, as the Conduit
resolves a custom role).

Every other case route without `investigate` is either in a place a built-in role reaches without it by design (its right is held
by a built-in role that lacks `investigate`: Rules and alerts, Reports, the feeds, the rule audit, removing a case), or in `LEFT`
with the reason its answer, refusals and computation rest on nothing `investigate` guards. A new case route without `investigate`
in neither fails `test_every_case_route_without_investigate_is_accounted_for` (rule 12), shown red by a planted route.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from collections.abc import Iterator
import pytest
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
from services.api.app import app, get_principal
from services.api.custom_roles import expand

from schemas.domain import Principal
from schemas.rights import LEGACY_ROLE_RIGHTS, ROLE_RIGHTS, Right, rights_for

CASE = "/v1/investigations/{investigation_id}"
EDITOR = Principal(id="editor-1", clearance="OFFICIAL", org_unit="unit-1", roles=["analyst"])

#: (method, path under the case): the routes the sweep closed, each reading what `investigate` guards. The reason, by family.
CLOSED: dict[tuple[str, str], str] = {
    ("POST", "/resolution/link"): "resolves nodes read as the person; a node they may not see is refused",
    ("POST", "/resolution/split"): "splits a cluster read as the person",
    ("POST", "/compute/{metric}"): "computes a metric over the case's graph as the person",
    ("POST", "/ingest/extract"): "extracts entities from the case's documents",
    ("GET", "/ingest/candidates"): "answers the entities extracted from the case's documents",
    ("POST", "/ingest/candidates/{candidate_id}/accept"): "accepts an extracted entity into the graph",
    ("POST", "/ingest/candidates/{candidate_id}/reject"): "finds an extracted entity of the case's documents",
    ("POST", "/nodes/{node_id}/confirm"): "reads the node as the person; one they may not see is not found",
    ("POST", "/nodes/{node_id}/retract"): "reads the node as the person",
    ("POST", "/nodes/{node_id}/suppression-mark"): "reads the node as the person",
    ("DELETE", "/nodes/{node_id}/suppression-mark"): "reads the node as the person",
    ("POST", "/patterns/ask"): "a model searches the case's graph",
    ("POST", "/hotlists/check"): "counts the case's matching values as the person",
    ("POST", "/judgements"): "reads each cited node as the person and names any they may not see (the review's M1)",
    ("POST", "/gaps"): "reads each linked node as the person and names any they may not see (the review's M1)",
    ("POST", "/assumptions"): "names any linked judgement outside those GET …/judgements shows (the review's M2)",
    ("POST", "/links/{edge_id}/change"): "reads the link as the person",
    ("POST", "/link-types"): "refuses a name already offered in the case, which GET …/link-types shows",
    ("POST", "/link-types/{proposal_id}/withdraw"): "tells another's pending proposal of the case from none",
    ("POST", "/links/{edge_id}/events/{event_id}/extract"): "extracts from a link's e-mail",
    ("POST", "/documents/{document_id}/designations"): "reads the case's document",
    ("POST", "/documents"): "reads the holder node as the person; one they may not see is refused",
    ("PUT", "/nodes/{node_id}/picture"): "reads the node as the person",
    ("DELETE", "/nodes/{node_id}/picture"): "reads the node as the person",
    ("POST", "/documents/{document_id}/extract"): "extracts from the case's document",
    ("POST", "/documents/{document_id}/candidates/{candidate_id}/accept"): "accepts what the case's document holds",
    ("POST", "/documents/{document_id}/candidates/accept"): "accepts what the case's document holds",
    ("POST", "/documents/{document_id}/candidates/{candidate_id}/reject"): "finds what the case's document holds",
    ("POST", "/questions"): "Ask reads the case",
    ("POST", "/questions/will-read"): "says what Ask would read of the case",
    ("POST", "/questions/candidates/{candidate_id}/accept"): "accepts what an answer drew from the case",
    ("POST", "/questions/candidates/{candidate_id}/reject"): "finds what an answer drew from the case",
    ("POST", "/links/{edge_id}/events/documents"): "reads a link's e-mails as documents",
    ("POST", "/links/{edge_id}/events/{event_id}/candidates/{candidate_id}/accept"): "accepts what a link's e-mail holds",
    ("POST", "/links/{edge_id}/events/{event_id}/candidates/{candidate_id}/reject"): "finds what a link's e-mail holds",
    ("POST", "/links/{edge_id}/notes"): "a note on a link the person may see in the working set, else not found",
    ("PUT", "/links/{edge_id}/notes/{note_id}"): "as adding a note",
    ("DELETE", "/links/{edge_id}/notes/{note_id}"): "as adding a note",
    ("POST", "/export"): "exports the case's graph and assessments as the person",
    ("PATCH", "/sites/{site_id}/page"): "finds a site plan of the case, which GET …/sites shows",
    ("PATCH", "/sites/{site_id}/control-points"): "finds a site plan of the case",
    ("POST", "/sites/{site_id}/grid"): "writes and reads the graph and the analytics store",
    ("GET", "/ownership/{node_id}"): "traces ownership through the graph",
    ("POST", "/ownership/{node_id}/canvas"): "puts the traced ownership on the canvas",
    ("GET", "/kyc/{node_id}"): "reads the node and its neighbours",
    ("GET", "/risk/{node_id}"): "reads the node's neighbourhood",
    ("POST", "/trends/preview"): "counts the case's events",
    ("GET", "/trends/{trend_id}/figures"): "counts the case's events",
}

#: (method, path under the case): case routes without `investigate` whose answer, refusals and computation rest on nothing it guards.
LEFT: dict[tuple[str, str], str] = {
    ("GET", ""): "the case's own record (name, unit, dates), read with a level alone",
    ("GET", "/datasets"): "the case's datasets, case settings read with a level alone",
    ("PUT", "/datasets"): "sets the case's datasets and answers them, as GET …/datasets shows them",
    ("PUT", "/tab"): "the caller's own flag (ADR-084)",
    ("PATCH", ""): "renames the case; the name is GET …'s",
    ("GET", "/access"): "the reader's own level, the case's unit and Author (ADR-052 Amendment 13)",
    ("GET", "/author-candidates"): "people of the unit who could be Author: no case content",
    ("PUT", "/author/{account_id}"): "hands the case over; answers who holds it",
    ("POST", "/hotlists"): "the person's own hotlist of values they typed; nothing of the case read",
    ("GET", "/hotlists"): "the person's own hotlists",
    ("PUT", "/hotlists/{hotlist_id}/audience"): "the person's own hotlist; another's is not found",
    ("POST", "/monitors"): "a watch of the person's own pattern",
    ("GET", "/monitors"): "the person's own watches",
    ("PUT", "/monitors/{monitor_id}/schedule"): "the person's own watch; another's is not found",
    ("POST", "/sites"): "stores the plan sent; its refusals name the person's clearance and the case's ceiling, a case setting",
    ("POST", "/rules"): "the rules' own place, which rule_author reaches without investigate; reads the person's own pattern",
    ("POST", "/rules/{rule_id}/retire"): "the rules' own place",
    ("POST", "/rules/{rule_id}/approve"): "the rules' own place",
    ("POST", "/rules/{rule_id}/reject"): "the rules' own place",
    ("POST", "/rules/{rule_id}/change"): "the rules' own place; the drawn pattern is saved as the person",
    ("POST", "/rules/sentence"): "the rules' own place; the drawn pattern is saved as the person",
    ("POST", "/rules/{rule_id}/make-live"): "the rules' own place",
    ("GET", "/trends/options"): "the ontology's event types and the case's rules, the rules' place",
    ("POST", "/trends"): "stores the definition sent, checked against the ontology",
    ("GET", "/trends"): "the case's trend definitions, whose own read is this route's right",
    ("DELETE", "/trends/{trend_id}"): "a trend definition, as GET …/trends lists them",
    ("GET", "/models/engines"): "the deployment's engines and the case's datasets' egress",
}


def _held_without_investigate() -> set[str]:
    """Each right a built-in role holds without `investigate`: its place is reached without it by design."""
    tables = (ROLE_RIGHTS, LEGACY_ROLE_RIGHTS)
    return {r.value for t in tables for rights in t.values() if Right.INVESTIGATE not in rights for r in rights}


def _rights_of(route: APIRoute) -> set[str]:
    return {
        str(getattr(dep.call, "required_right").value)
        for dep in route.dependant.dependencies
        if hasattr(dep.call, "required_right")
    }


def case_routes() -> list[tuple[str, str, set[str]]]:
    """(method, path under the case, rights) of every case route the app serves."""
    found = []
    for route in app.routes:
        if isinstance(route, APIRoute) and route.path.startswith(CASE):
            for method in sorted(route.methods):
                found.append((method, route.path[len(CASE):], _rights_of(route)))
    return found


def unaccounted(routes: list[tuple[str, str, set[str]]]) -> list[str]:
    by_design = _held_without_investigate()
    return [
        f"{method} …{path} ({sorted(rights)})"
        for method, path, rights in routes
        if "investigate" not in rights and not (rights & by_design) and (method, path) not in LEFT
    ]


@pytest.fixture
def client() -> Iterator[TestClient]:
    try:
        yield TestClient(app, raise_server_exceptions=False)
    finally:
        app.dependency_overrides.clear()


def _holder_of(rights: set[str]) -> Principal:
    """Someone holding exactly these rights through a custom role, as the Conduit resolves them; never `investigate`."""
    held = expand(EDITOR.model_copy(update={"roles": ["role:sweep"]}), {"sweep": [Right(r) for r in rights]})
    assert Right.INVESTIGATE not in rights_for(held.roles)
    return held


@pytest.mark.parametrize(("method", "path"), sorted(CLOSED), ids=[f"{m} {p or '/'}" for m, p in sorted(CLOSED)])
def test_each_closed_route_refuses_its_right_without_investigate(client: TestClient, method: str, path: str) -> None:
    """Red before the sweep: each answered as its own right allowed (a 404 for the dummy ids, a 422, or the route's own work)."""
    rights = next(r for m, p, r in case_routes() if (m, p) == (method, path)) - {"investigate"}
    assert rights, f"{method} {path} declares no right of its own"
    app.dependency_overrides[get_principal] = lambda: _holder_of(rights)
    url = "/v1/investigations/inv-1" + path.replace("{", "x-").replace("}", "")
    answer = client.request(method, url, json={} if method in {"POST", "PUT", "PATCH"} else None)
    assert (answer.status_code, answer.json()) == (403, {"detail": {"error": "right_required", "right": "investigate"}})


def test_every_closed_route_asks_investigate_after_its_own_right() -> None:
    routes = {(m, p): r for m, p, r in case_routes()}
    assert sorted(k for k in CLOSED if k not in routes) == []
    assert sorted(f"{m} {p}" for (m, p) in CLOSED if "investigate" not in routes[(m, p)]) == []


def test_every_case_route_without_investigate_is_accounted_for() -> None:
    assert unaccounted(case_routes()) == []
    assert sorted(set(LEFT) & set(CLOSED)) == []


def test_a_new_case_route_without_investigate_is_found() -> None:
    """Rule 15: a planted route, the shape `case_routes` gives (a write with an action right and no `investigate`), is reported."""
    planted = [*case_routes(), ("POST", "/planted", {"edit_graph"})]
    assert unaccounted(planted) == ["POST …/planted (['edit_graph'])"]
    # And a closed route that lost `investigate` again is found by the closed check's own shape.
    routes = {(m, p): r for m, p, r in case_routes()}
    routes[("POST", "/judgements")] = {"record_assessment"}
    assert [f"{m} {p}" for (m, p) in CLOSED if "investigate" not in routes[(m, p)]] == ["POST /judgements"]

