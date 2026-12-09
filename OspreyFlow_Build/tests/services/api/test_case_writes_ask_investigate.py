"""A case route whose answer, refusals or computation rest on what `investigate` guards asks `investigate` too (the F2/C4 sweep of
8 December 2026, the conductor's 23:02 word; R162(3); rules 3 and 4).

A right is an action, `investigate` is the right to read the case: the graph, its documents and e-mails, its assessments, its analytics
events, its link-type proposals and notes, its site plans. A custom role (Admin > Menu) can hold an action right without
`investigate`, which no built-in role does for these rights; such a role must not read through a write, a refusal or a computed answer
what the reads refuse it. Each route the sweep closed is in `CLOSED`, and is refused here, 403 `right_required` naming
`investigate`, before anything else, to someone holding exactly its own right (built through `custom_roles.expand`, as the Conduit
resolves a custom role).

Every other case route without `investigate` is either in `BY_DESIGN`, one by one, a place a built-in role reaches without it by
design (Rules and alerts, Reports, the feeds, the rule audit, removing a case), with the role and the right, checked to be held by
that role without `investigate`; or in `LEFT` with the reason its answer, refusals and computation rest on nothing it guards. A new case route without `investigate`
in neither fails `test_every_case_route_without_investigate_is_accounted_for` (rule 12), shown red by a planted route.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
from schemas.domain import Principal
from schemas.rights import LEGACY_ROLE_RIGHTS, ROLE_RIGHTS, Right, rights_for
from services.api.app import app, get_principal
from services.api.custom_roles import expand

from tests.services.api.test_alert_read_without_investigate import CASE as ALERT_CASE
from tests.services.api.test_alert_read_without_investigate import (
    custom_reader,
    graph_words_in,
    routes_over_one_alert,
)

CASE = "/v1/investigations/{investigation_id}"
EDITOR = Principal(id="editor-1", clearance="OFFICIAL", org_unit="unit-1", roles=["analyst"])

#: (method, path under the case): the routes the sweep closed, each reading what `investigate` guards. The reason, by family.
CLOSED: dict[tuple[str, str], str] = {
    ("POST", "/resolution/link"): "resolves nodes read as the person; a node they may not see is refused",
    ("POST", "/resolution/split"): "splits a cluster read as the person",
    ("POST", "/compute/{metric}"): "computes a metric over the case's graph as the person",
    ("POST", "/ingest/extract"): "extracts entities from the case's documents",
    ("GET", "/ingest/candidates"): "answers the entities extracted from the case's documents",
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
    ("POST", "/links/{edge_id}/events/{event_id}/extract"): "extracts from a link's e-mail",
    ("POST", "/documents/{document_id}/designations"): "reads the case's document",
    ("POST", "/documents"): "reads the holder node as the person; one they may not see is refused",
    ("PUT", "/nodes/{node_id}/picture"): "reads the node as the person",
    ("DELETE", "/nodes/{node_id}/picture"): "reads the node as the person",
    ("POST", "/documents/{document_id}/extract"): "extracts from the case's document",
    ("POST", "/documents/{document_id}/candidates/{candidate_id}/place"): "places what the case's document holds on a board (FC10): reads the finding, the document and the board",
    ("POST", "/boards/{board_id}/references"): "adds an item the case holds to a board (FC9)",
    ("POST", "/boards/{board_id}/analysis-links"): "submits a link between two items of the case from an analysis (FC5)",
    ("POST", "/boards/{board_id}/evidence"): "attaches a file to an item of the case on a board (FC9)",
    ("POST", "/boards/{board_id}/same-as"): "submits two items of the case as the same (FC8 part 2)",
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
    ("POST", "/alert-queue/{alert_id}/canvas"): "puts the alert's node, entities and cited links on the canvas (the owner's ruling, 9 December 2026)",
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
    ("GET", "/trends/options"): "the ontology's event types, and the case's rules by name as the reader's own rules list reads them, to "
    "split a trend by (run_analysis; the gate sweep found it asks no Rules place)",
    ("POST", "/trends"): "stores the definition sent, checked against the ontology",
    ("GET", "/trends"): "the case's trend definitions, whose own read is this route's right",
    ("DELETE", "/trends/{trend_id}"): "a trend definition, as GET …/trends lists them",
    ("GET", "/models/engines"): "the deployment's engines and the case's datasets' egress",
}


#: (method, path under the case): (the right, the built-in role holding it without `investigate`, why its place is reached without it).
#: Listed one by one (the review's S3), so a new route carrying one of these rights fails the gate until someone places it.
BY_DESIGN: dict[tuple[str, str], tuple[str, str, str]] = {
    ("DELETE", ""): ("remove_case", "osprey-admin", "removing a case, done without investigate by design"),
    ("GET", "/alert-assignees"): ("triage_alerts", "rule_author", "Rules and alerts: triage, done without investigate by design"),
    ("GET", "/alert-queue"): ("read_alert_queue", "reports_viewer", "Rules and alerts: the alert queue, read without investigate by design; each row with no graph and no reason's words (R183 item 5)"),
    ("GET", "/alert-queue/counts"): ("read_alert_queue", "reports_viewer", "Rules and alerts: the alert queue, read without investigate by design"),
    ("GET", "/alert-queue/{alert_id}"): ("read_alert_queue", "rule_author", "Rules and alerts: the alert, its rule and its counts, never its graph, without investigate (the owner's ruling, 9 December 2026)"),
    ("GET", "/alert-sources"): ("read_alert_queue", "reports_viewer", "Rules and alerts: the alert queue, read without investigate by design"),
    ("GET", "/alert-teams"): ("read_alert_queue", "reports_viewer", "Rules and alerts: the alert queue, read without investigate by design"),
    ("GET", "/data-feeds"): ("read_data_feeds", "reports_viewer", "the data feeds, read without investigate by design"),
    ("GET", "/published/dossiers"): ("read_reports", "reports_viewer", "Reports: published reports and dossiers, read without investigate by design (R100)"),
    ("GET", "/published/dossiers/{dossier_id}"): ("read_reports", "reports_viewer", "Reports: published reports and dossiers, read without investigate by design (R100)"),
    ("GET", "/published/reports"): ("read_reports", "reports_viewer", "Reports: published reports and dossiers, read without investigate by design (R100)"),
    ("GET", "/published/reports/{report_id}"): ("read_reports", "reports_viewer", "Reports: published reports and dossiers, read without investigate by design (R100)"),
    ("GET", "/reports"): ("read_reports", "reports_viewer", "Reports: published reports and dossiers, read without investigate by design (R100)"),
    ("GET", "/reports/feed"): ("read_report_feed", "reports_viewer", "the report feed, read without investigate by design"),
    ("GET", "/rules"): ("read_alert_queue", "reports_viewer", "Rules and alerts: the alert queue, read without investigate by design"),
    ("GET", "/rules/audit"): ("read_rule_audit", "osprey-admin", "the rule audit, read without investigate by design"),
    ("GET", "/rules/datasets"): ("author_rules", "rule_author", "Rules and alerts: the rule editor, used without investigate by design"),
    ("GET", "/rules/{rule_id}/draft"): ("read_alert_queue", "reports_viewer", "Rules and alerts: the alert queue, read without investigate by design"),
    ("GET", "/rules/{rule_id}/export.{kind}"): ("read_alert_queue", "reports_viewer", "Rules and alerts: the alert queue, read without investigate by design"),
    ("GET", "/rules/{rule_id}/runs"): ("read_alert_queue", "reports_viewer", "Rules and alerts: the alert queue, read without investigate by design"),
    ("GET", "/rules/{rule_id}/versions"): ("read_alert_queue", "reports_viewer", "Rules and alerts: the alert queue, read without investigate by design"),
    ("POST", "/alert-queue/{alert_id}/approve-close"): ("triage_alerts", "rule_author", "Rules and alerts: triage, done without investigate by design; answered with no graph and no reason's words (R183 items 5 and 6)"),
    ("POST", "/alert-queue/{alert_id}/assign"): ("triage_alerts", "rule_author", "Rules and alerts: triage, done without investigate by design; answered with no graph and no reason's words (R183 items 5 and 6)"),
    ("POST", "/alert-queue/{alert_id}/claim"): ("triage_alerts", "rule_author", "Rules and alerts: triage, done without investigate by design; answered with no graph and no reason's words (R183 items 5 and 6)"),
    ("POST", "/alert-queue/{alert_id}/disposition"): ("triage_alerts", "rule_author", "Rules and alerts: triage, done without investigate by design; answered with no graph and no reason's words (R183 items 5 and 6)"),
    ("POST", "/alert-queue/{alert_id}/release"): ("triage_alerts", "rule_author", "Rules and alerts: triage, done without investigate by design; answered with no graph and no reason's words (R183 items 5 and 6)"),
    ("POST", "/alert-queue/{alert_id}/send-back"): ("triage_alerts", "rule_author", "Rules and alerts: triage, done without investigate by design; answered with no graph and no reason's words (R183 items 5 and 6)"),
    ("POST", "/alert-queue/{alert_id}/suppress"): ("triage_alerts", "rule_author", "Rules and alerts: triage, done without investigate by design; answered with no graph and no reason's words (R183 items 5 and 6)"),
    ("POST", "/rules/drafts"): ("author_rules", "rule_author", "Rules and alerts: the rule editor, used without investigate by design"),
    ("POST", "/rules/drafts/pattern"): ("author_rules", "rule_author", "Rules and alerts: the rule editor, used without investigate by design (a draft from the writer's own saved pattern; reads no graph)"),
    ("POST", "/rules/sentence/compile"): ("read_alert_queue", "rule_author", "Rules and alerts: the rule editor's sentence check, against the ontology; reads nothing from a store"),
    ("PUT", "/rules/{rule_id}/draft/pattern"): ("author_rules", "rule_author", "Rules and alerts: the rule editor, used without investigate by design (a pattern rule's draft saved again; reads no graph)"),
    ("POST", "/rules/import"): ("author_rules", "rule_author", "Rules and alerts: the rule editor, used without investigate by design"),
    ("POST", "/rules/{rule_id}/test"): ("author_rules", "rule_author", "Rules and alerts: the rule editor, used without investigate by design"),
    ("PUT", "/rules/{rule_id}/draft"): ("author_rules", "rule_author", "Rules and alerts: the rule editor, used without investigate by design"),
}


def _held_without_investigate(role: str) -> set[str]:
    """The rights a built-in role holds without `investigate`."""
    rights = ROLE_RIGHTS.get(role) or LEGACY_ROLE_RIGHTS.get(role) or frozenset()
    return set() if Right.INVESTIGATE in rights else {r.value for r in rights}


def _rights_of(route: APIRoute) -> set[str]:
    return {
        str(getattr(dep.call, "required_right").value)
        for dep in route.dependant.dependencies
        if hasattr(dep.call, "required_right")
    }


def case_routes(served: Any = None) -> list[tuple[str, str, set[str]]]:
    """(method, path under the case, rights) of every case route the app (or `served`, for a plant) serves."""
    found = []
    for route in (served or app).routes:
        if isinstance(route, APIRoute) and route.path.startswith(CASE):
            for method in sorted(route.methods):
                found.append((method, route.path[len(CASE):], _rights_of(route)))
    return found


def unaccounted(routes: list[tuple[str, str, set[str]]]) -> list[str]:
    return [
        f"{method} …{path} ({sorted(rights)})"
        for method, path, rights in routes
        if "investigate" not in rights and (method, path) not in LEFT and (method, path) not in BY_DESIGN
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
    assert sorted(set(LEFT) & set(CLOSED)) == [] and sorted(set(BY_DESIGN) & (set(LEFT) | set(CLOSED))) == []


def test_each_by_design_route_is_served_with_its_right_held_by_its_role_without_investigate() -> None:
    """The listed reason holds: the route is served, asks its right and not `investigate`, and its role holds that right without it."""
    routes = {(m, p): r for m, p, r in case_routes()}
    for key, (right, role, _) in BY_DESIGN.items():
        assert key in routes and right in routes[key] and "investigate" not in routes[key], key
        assert right in _held_without_investigate(role), (key, role, right)


#: By-design routes served without `investigate` in a shape without the graph or a reason's words (the owner's ruling of 9 December
#: 2026, and R183 items 5 and 6), each run here as a reader holding exactly its right and the place's, and none of the graph's ids,
#: labels or properties, nor a reason's words, found in its answer.
WITHOUT_THE_GRAPH = {
    ("GET", "/alert-queue/{alert_id}"),
    ("GET", "/alert-queue"),
    ("POST", "/alert-queue/{alert_id}/claim"),
    ("POST", "/alert-queue/{alert_id}/release"),
    ("POST", "/alert-queue/{alert_id}/disposition"),
    ("POST", "/alert-queue/{alert_id}/approve-close"),
    ("POST", "/alert-queue/{alert_id}/send-back"),
    ("POST", "/alert-queue/{alert_id}/assign"),
    ("POST", "/alert-queue/{alert_id}/suppress"),
}
#: The by-design alert routes that carry no alert's content, and what they carry instead.
NO_ALERT_CONTENT = {
    ("GET", "/alert-queue/counts"): "counts alone, over the rows the reader is shown (rule 3; ADR-146 Amendment 2 point 3)",
    ("GET", "/alert-assignees"): "the people an alert may be given to, by name",
    ("GET", "/alert-teams"): "the teams alerts go to and their members, by name",
    ("GET", "/alert-sources"): "what raises alerts: the rules and watches, by name",
}
#: The by-design rule routes (the review's S1), and what each carries: none an alert's content or the graph's, but the rule audit.
RULE_ROUTES = {
    ("GET", "/rules"): "the case's rules: names, sentences, states",
    ("GET", "/rules/datasets"): "the datasets a rule may be written for",
    ("GET", "/rules/{rule_id}/draft"): "a rule's draft: its sentence or pattern, never a match",
    ("GET", "/rules/{rule_id}/versions"): "a rule's versions: who changed it, when, its sentence or pattern",
    ("GET", "/rules/{rule_id}/export.{kind}"): "a rule as a standard file: the rule alone",
    ("GET", "/rules/{rule_id}/runs"): "its schedule and runs; how many alerts a run raised only to whom those alerts go (a routed rule's "
    "team, a just-me rule's author: R185); anyone else reads that it ran",
    ("POST", "/rules/drafts"): "a new draft, saved",
    ("POST", "/rules/drafts/pattern"): "a new draft from the writer's own saved pattern",
    ("POST", "/rules/sentence/compile"): "a sentence checked against the ontology; reads no store",
    ("PUT", "/rules/{rule_id}/draft/pattern"): "a pattern rule's draft, saved again",
    ("POST", "/rules/import"): "a rule read from a standard file",
    ("POST", "/rules/{rule_id}/test"): "how many alerts the draft would raise, counted as the tester within their reach (rule 7)",
    ("PUT", "/rules/{rule_id}/draft"): "a draft, saved again",
    ("GET", "/rules/audit"): "the rule audit (ADR-052 §4's safety net): its entries may name nodes the reader may read (rule 3), "
    "not withheld for want of investigate; to the owner (landing R report)",
}
#: The place's own rights (`rules_place.py`): an opening right and its needs, held beside a route's own by the reader run below.
PLACE = {"read_alert_queue", "author_rules"}


def unplaced_alert_routes(by_design: Any) -> list[str]:
    """Each by-design alert or rule route (its path starts `/alert` or `/rules`) neither shaped nor listed with what it carries."""
    placed = WITHOUT_THE_GRAPH | set(NO_ALERT_CONTENT) | set(RULE_ROUTES)
    return [f"{m} {p}" for m, p in sorted(by_design) if p.startswith(("/alert", "/rules")) and (m, p) not in placed]


def test_every_alert_route_without_investigate_is_shaped_or_carries_no_alert() -> None:
    assert unplaced_alert_routes(BY_DESIGN) == []
    assert sorted(WITHOUT_THE_GRAPH & set(NO_ALERT_CONTENT)) == [] and WITHOUT_THE_GRAPH <= set(BY_DESIGN)
    assert set(RULE_ROUTES) <= set(BY_DESIGN), sorted(set(RULE_ROUTES) - set(BY_DESIGN))


def test_a_new_alert_route_neither_shaped_nor_listed_is_found() -> None:
    """Rule 15: a planted by-design alert route, the shape BY_DESIGN holds, is reported."""
    assert unplaced_alert_routes([*BY_DESIGN, ("GET", "/alert-queue/{alert_id}/planted")]) == ["GET /alert-queue/{alert_id}/planted"]
    # The review's S1: a rule route too.
    assert unplaced_alert_routes([*BY_DESIGN, ("GET", "/rules/{rule_id}/planted")]) == ["GET /rules/{rule_id}/planted"]


def test_each_route_served_without_investigate_without_its_graph_gives_none(monkeypatch: pytest.MonkeyPatch) -> None:
    from tests.services.api.test_alert_triage_without_investigate import (
        ROUTES,
        answer,
        reason_words_in,
        triage_routes,
    )

    routes = {(m, p): r for m, p, r in case_routes()}
    by_key = {key: name for name, key in ROUTES.items()}
    for method, path in sorted(WITHOUT_THE_GRAPH):
        assert "investigate" not in routes[(method, path)], path
        reader = custom_reader(routes[(method, path)] | PLACE)
        if (method, path) == ("GET", "/alert-queue/{alert_id}"):
            with routes_over_one_alert() as (client, who, _):
                who["as"] = reader
                response = client.request(method, f"/v1/investigations/{ALERT_CASE}" + path.replace("{alert_id}", "a-1"))
                status, body = response.status_code, response.json()
        else:
            assert (method, path) in by_key, f"{method} {path} has no case in test_alert_triage_without_investigate.py"
            with triage_routes(monkeypatch) as (triage_client, triage_who):
                status, body = answer(triage_client, triage_who, reader, by_key[(method, path)])
        assert status == 200 and graph_words_in(body) == [] and reason_words_in(body) == [], (path, status, body)



def test_each_route_said_to_carry_no_alert_carries_none(monkeypatch: pytest.MonkeyPatch) -> None:
    """The review's M2 (rule 15): a route is in NO_ALERT_CONTENT only while its answer, to a reader of exactly its rights and the
    place's, holds none of the graph and no reason's words, over alerts that carry a close reason and a suppression reason (one of
    them suppressed today). Red with What raises alerts handing out a suppression's reason (the review's M1)."""
    from tests.services.api.test_alert_triage_without_investigate import (
        NO_CONTENT_ROUTES,
        answer,
        reason_words_in,
        triage_routes,
    )

    routes = {(m, p): r for m, p, r in case_routes()}
    by_key = {key: name for name, key in NO_CONTENT_ROUTES.items()}
    assert set(by_key) == set(NO_ALERT_CONTENT), "each route said to carry no alert has a case that runs it"
    for method, path in sorted(NO_ALERT_CONTENT):
        reader = custom_reader(routes[(method, path)] | PLACE)
        with triage_routes(monkeypatch) as (client, who):
            status, body = answer(client, who, reader, by_key[(method, path)])
        assert status == 200 and graph_words_in(body) == [] and reason_words_in(body) == [], (path, status, body)


def test_each_rule_route_gives_a_reader_without_investigate_nothing_they_may_not_see() -> None:
    """R185 (rule 15): RULE_ROUTES is run, each entry as a reader of exactly its rights and the place's without investigate, over a
    just-me rule of another person's with a run and a version its author tested, a rule routed to a team the reader is not in, and
    alerts carrying reasons: no graph, no reason's words, no count they may not see, and no answer of 500. Red with `/runs` telling
    them the just-me rule's count."""
    from tests.services.api.test_rule_routes_without_investigate import run_each

    routes = {(m, p): r for m, p, r in case_routes()}
    assert all("investigate" not in routes[key] for key in RULE_ROUTES)
    assert run_each({key: routes[key] for key in RULE_ROUTES}, PLACE) == []

def test_a_known_left_route_reads_as_exactly_its_own_right() -> None:
    """The N-fixes review's S2: `_rights_of` itself, on a real route: PUT …/datasets asks `work_cases` and nothing else."""
    assert {(m, p): r for m, p, r in case_routes()}[("PUT", "/datasets")] == {"work_cases"}


def test_a_real_route_planted_without_investigate_is_found() -> None:
    """The review's S2 (rule 15): a real route, added with `add_api_route` to an app of its own beside the Conduit's routes, read
    through `case_routes` and `_rights_of` as the gate reads the Conduit's, is reported with its right."""
    from fastapi import Depends, FastAPI
    from services.api.app import require_right

    planted = FastAPI()
    planted.router.routes.extend(app.router.routes)

    async def planted_write() -> dict[str, str]:
        return {}

    planted.add_api_route(CASE + "/planted", planted_write, methods=["POST"], dependencies=[Depends(require_right(Right.EDIT_GRAPH))])
    assert unaccounted(case_routes(planted)) == ["POST …/planted (['edit_graph'])"]


def test_a_new_route_with_a_right_some_role_holds_without_investigate_is_found() -> None:
    """The review's S3: "by design" is a listed route, not a right, so a new route carrying `triage_alerts` (which rule_author holds
    without `investigate`) fails the gate until someone places it."""
    planted = [*case_routes(), ("POST", "/planted-alerts", {"triage_alerts"})]
    assert unaccounted(planted) == ["POST …/planted-alerts (['triage_alerts'])"]


def test_a_new_case_route_without_investigate_is_found() -> None:
    """Rule 15: a planted route, the shape `case_routes` gives (a write with an action right and no `investigate`), is reported."""
    planted = [*case_routes(), ("POST", "/planted", {"edit_graph"})]
    assert unaccounted(planted) == ["POST …/planted (['edit_graph'])"]
    # And a closed route that lost `investigate` again is found by the closed check's own shape.
    routes = {(m, p): r for m, p, r in case_routes()}
    routes[("POST", "/judgements")] = {"record_assessment"}
    assert [f"{m} {p}" for (m, p) in CLOSED if "investigate" not in routes[(m, p)]] == ["POST /judgements"]

