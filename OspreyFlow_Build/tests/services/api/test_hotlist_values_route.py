"""Hotlists that take any value, at the route (R53, the owner's ruling of 3 December 2026; ADR-038 Amendment 1, drafted):
`POST …/hotlists` keeps how to match a value and where to look, `GET …/hotlists` offers the kinds one may look in, and
`POST …/hotlists/check` counts the values in the case an entry would match today, **as the person**.

Offline: the hotlist store and the graph are in-memory fakes that refuse what the real ones refuse (another's hotlist is not
listed; an item the reader may not see is never returned, and a page of `list_nodes` may be wholly hidden yet carry a next
cursor, as `ListNodesPage` says). The same access cases run on the real graph store in `test_hotlist_values_route_store.py`
(R16: at the route, with one store container).

What a mistake would do, and the case that catches it:

- the count read as the service, not the person, so a value only in hidden items is counted:
  `test_a_value_only_in_items_the_person_may_not_see_counts_nothing_and_answers_as_a_missing_one`;
- another dataset's item counted: `test_an_item_of_a_dataset_the_case_does_not_read_is_not_counted`;
- a wholly hidden page taken as the end (a silent cut, rule 2): `test_a_wholly_hidden_page_does_not_end_the_count`;
- past the read limit, a cut said as a whole count (rule 2): `test_past_the_limit_the_count_says_it_is_not_complete`;
- a pattern the engine cannot run kept, or refused without words: `test_a_pattern_the_engine_cannot_run_is_refused_in_words`;
- the check open to someone the hotlists are not: `test_the_check_asks_what_the_hotlists_ask`.
"""

from __future__ import annotations

from collections.abc import AsyncIterator, Iterator
from contextlib import asynccontextmanager
from datetime import UTC, date, datetime
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from conduit_common.identity import new_id
from ontology.loader import load_default_ontology
from schemas.domain import (
    AuditStub,
    Hotlist,
    ListNodesPage,
    Node,
    Principal,
    Provenance,
    ProvenanceState,
    SourceRef,
)
from services.api import app as conduit_app
from services.api import hotlist_check
from services.api.app import (
    app,
    get_audit,
    get_graph,
    get_hotlists_store,
    get_investigations,
    get_monitoring_settings,
    get_ontology,
    get_principal,
)
from services.api.config import MonitoringSettings
from tests.services.api.test_monitoring_routes import _Audit, _Case
from services.api.investigations import AccessLevel

NOW = datetime(2026, 12, 3, 9, 0, tzinfo=UTC)
ONTOLOGY = load_default_ontology()
_ORDER = {"OFFICIAL": 0, "OFFICIAL-SENSITIVE": 1, "SECRET": 2}


class _Hotlists:
    """Each hotlist its owner's alone, as the real store keeps them (another's is never listed)."""

    def __init__(self) -> None:
        self.kept: list[Hotlist] = []

    async def create(self, principal: Principal, *, identifier: str, review_date: date, audience: str = "only_me",
                     match: str = "exact", look_in: str = "any") -> Hotlist:  # fmt: skip
        hotlist = Hotlist(id=new_id(), identifier=identifier, identifier_typed=identifier, owner_id=principal.id,
                          review_date=review_date, created_at=NOW, audience=audience,  # type: ignore[arg-type]
                          match=match, look_in=look_in)  # type: ignore[arg-type]  # fmt: skip
        self.kept.append(hotlist)
        return hotlist

    async def list_authorized(self, principal: Principal) -> list[Hotlist]:
        return [h for h in self.kept if h.owner_id == principal.id]


class _Graph:
    """Nodes by type; `list_nodes` reads as `GraphPort` says: a page is a key range of every node of the type, in id order,
    with the ones the principal may not see left out (their clearance, or a dataset the principal does not read), so a
    page can be empty and still carry a next cursor."""

    def __init__(self) -> None:
        self.nodes: list[Node] = []
        self.readers: list[Principal] = []

    def add(self, node_type: str, properties: dict[str, Any], *, classification: str = "OFFICIAL",
            dataset: str = "ds-1", node_id: str | None = None) -> str:  # fmt: skip
        node = Node(
            id=node_id or new_id(), type=node_type, properties=properties, datasets=[dataset],
            provenance=Provenance(state=ProvenanceState.ASSERTED, first_seen=NOW, sources=[
                SourceRef(document_id="doc-1", locator="row 1", excerpt_hash="a" * 64)]),
            handling={"classification": classification, "handling_code": "P",  # type: ignore[arg-type]
                      "originator": "unit-a", "owning_unit": "unit-a"},
            audit=AuditStub(created_at=NOW, created_by="loader-1"),
        )  # fmt: skip
        self.nodes.append(node)
        return node.id

    def _visible(self, node: Node, principal: Principal) -> bool:
        cleared = _ORDER[principal.clearance] >= _ORDER[str(node.handling.classification)]
        return cleared and any(d in principal.datasets for d in node.datasets)

    async def list_nodes(self, entity_type: str, principal: Principal, *, cursor: str | None = None,
                         limit: int = 500) -> ListNodesPage:  # fmt: skip
        self.readers.append(principal)
        every = sorted((n for n in self.nodes if n.type == entity_type), key=lambda n: n.id)
        after = [n for n in every if cursor is None or n.id > cursor]
        page, rest = after[:limit], after[limit:]
        return ListNodesPage(nodes=[n for n in page if self._visible(n, principal)],
                             next_cursor=page[-1].id if rest else None)  # fmt: skip


@asynccontextmanager
async def _no_lifespan(_: FastAPI) -> AsyncIterator[None]:
    yield


class _World:
    def __init__(self) -> None:
        self.case = f"case-{new_id()}"
        self.owner = Principal(id=f"owner-{new_id()}", clearance="OFFICIAL", org_unit="unit-a",
                               roles=["analyst"], datasets=["ds-1"])  # fmt: skip
        self.viewer = self.owner.model_copy(update={"id": f"viewer-{new_id()}"})
        self.outsider = self.owner.model_copy(update={"id": f"outsider-{new_id()}"})
        self.no_right = self.owner.model_copy(update={"id": f"noright-{new_id()}", "roles": []})
        self.as_: Principal = self.owner
        self.investigations = _Case(self.case, {
            self.owner.id: AccessLevel.EDITOR, self.viewer.id: AccessLevel.VIEWER,
            self.no_right.id: AccessLevel.EDITOR,
        })  # fmt: skip
        self.hotlists = _Hotlists()
        self.graph = _Graph()
        self.audit = _Audit()


@pytest.fixture
def world() -> Iterator[tuple[_World, TestClient]]:
    w = _World()
    previous = app.router.lifespan_context
    app.router.lifespan_context = _no_lifespan
    app.dependency_overrides.update({
        get_principal: lambda: w.as_,
        get_investigations: lambda: w.investigations,
        get_graph: lambda: w.graph,
        get_audit: lambda: w.audit,
        get_hotlists_store: lambda: w.hotlists,
        get_monitoring_settings: lambda: MonitoringSettings("only_me", hotlist_audience_editable=True),
        get_ontology: lambda: ONTOLOGY,
    })  # fmt: skip
    try:
        with TestClient(app, raise_server_exceptions=False) as client:
            yield w, client
    finally:
        app.dependency_overrides.clear()
        app.router.lifespan_context = previous


def _phone(w: _World, value: str, **kw: Any) -> str:
    return w.graph.add("Endpoint", {"value_normalised": value, "endpoint_kind": "msisdn"}, **kw)


def _check(client: TestClient, w: _World, value: str, match: str = "exact", look_in: str = "any") -> Any:
    return client.post(f"/v1/investigations/{w.case}/hotlists/check",
                       json={"identifier": value, "match": match, "look_in": look_in})  # fmt: skip


# --- keeping how to match it, and where to look -----------------------------------------------------------------------


def test_a_hotlist_keeps_how_to_match_it_and_where_to_look(world: tuple[_World, TestClient]) -> None:
    w, client = world
    made = client.post(f"/v1/investigations/{w.case}/hotlists", json={
        "identifier": "07700 900 4", "review_date": "2027-01-01", "match": "starts_with", "look_in": "Endpoint"})
    assert made.status_code == 201, made.text
    assert (made.json()["match"], made.json()["look_in"]) == ("starts_with", "Endpoint")
    listed = client.get(f"/v1/investigations/{w.case}/hotlists").json()
    assert [(h["match"], h["look_in"]) for h in listed["hotlists"]] == [("starts_with", "Endpoint")]


def test_a_hotlist_made_as_before_is_exact_on_any_identifier(world: tuple[_World, TestClient]) -> None:
    w, client = world
    made = client.post(f"/v1/investigations/{w.case}/hotlists",
                       json={"identifier": "07700 900310", "review_date": "2027-01-01"})  # fmt: skip
    assert made.status_code == 201, made.text
    assert (made.json()["match"], made.json()["look_in"]) == ("exact", "any")


def test_the_list_offers_each_kind_that_holds_an_identifier(world: tuple[_World, TestClient]) -> None:
    w, client = world
    kinds = client.get(f"/v1/investigations/{w.case}/hotlists").json()["kinds"]
    assert {"Endpoint", "Person", "Device", "Location", "Organisation"} <= set(kinds)
    assert not {"Alert", "Event", "Document"} & set(kinds)  # nothing to look in on them
    assert kinds == sorted(kinds)


@pytest.mark.parametrize(
    ("body", "words"),
    [
        ({"identifier": r"(a)\1", "match": "pattern"}, "back-reference"),
        ({"identifier": "a" * 201, "match": "pattern"}, "200"),
        ({"identifier": "07700", "match": "fuzzy"}, "how to match"),
        ({"identifier": "07700", "look_in": "Starship"}, "Starship"),
        ({"identifier": "07700", "look_in": "Alert"}, "Alert"),
        ({"identifier": "   "}, "empty"),
    ],
)
def test_a_pattern_the_engine_cannot_run_is_refused_in_words(
    world: tuple[_World, TestClient], body: dict[str, str], words: str
) -> None:
    """For keeping and for checking alike: 422 `hotlist_value_refused`, the words for the person, and nothing kept."""
    w, client = world
    for path, extra in (("hotlists", {"review_date": "2027-01-01"}), ("hotlists/check", {})):
        refused = client.post(f"/v1/investigations/{w.case}/{path}", json={**body, **extra})
        assert refused.status_code == 422, (path, refused.text)
        assert refused.json()["error"] == "hotlist_value_refused"
        assert words in refused.json()["detail"]
    assert w.hotlists.kept == []


# --- checking what it matches -----------------------------------------------------------------------------------------


def test_the_check_counts_the_distinct_values_it_would_match(world: tuple[_World, TestClient]) -> None:
    w, client = world
    for value in ("+447700900418", "+447700900419", "+447700900419", "+447700900518"):
        _phone(w, value)
    w.graph.add("Person", {"prison_number": "+4477009004xx"})  # a Person's identifier, looked in for "any"
    answer = _check(client, w, "07700 900 4", "starts_with")
    assert answer.status_code == 200, answer.text
    assert answer.json() == {
        "values": 3, "complete": True, "limit": hotlist_check.CHECK_LIMIT,
        "shown": [{"value": "+447700900418", "kind": "Endpoint"}, {"value": "+447700900419", "kind": "Endpoint"},
                  {"value": "+4477009004xx", "kind": "Person"}],
    }  # fmt: skip


def test_look_in_one_kind_counts_that_kind_alone(world: tuple[_World, TestClient]) -> None:
    w, client = world
    _phone(w, "+447700900418")
    w.graph.add("Person", {"prison_number": "+447700900418"})
    assert _check(client, w, "+447700900418", "exact", "Endpoint").json()["values"] == 1
    assert _check(client, w, "+447700900418", "exact", "Person").json()["shown"] == [
        {"value": "+447700900418", "kind": "Person"}]


def test_each_kind_of_match_is_counted(world: tuple[_World, TestClient]) -> None:
    w, client = world
    _phone(w, "+447700900418")
    _phone(w, "+447700900999")
    assert _check(client, w, "07700 900418").json()["values"] == 1
    assert _check(client, w, "900 4", "contains").json()["values"] == 1
    assert _check(client, w, r"^\+4477009009\d\d$", "pattern").json()["values"] == 1
    assert _check(client, w, r"\+44", "pattern").json()["values"] == 2


def test_a_value_only_in_items_the_person_may_not_see_counts_nothing_and_answers_as_a_missing_one(
    world: tuple[_World, TestClient],
) -> None:
    """R53 and rule 3: the count reads as the person. A value held only by a SECRET item, checked by an OFFICIAL reader,
    answers exactly as a value nobody holds, byte for byte."""
    w, client = world
    _phone(w, "+447700900418")
    _phone(w, "+447700900777", classification="SECRET")
    hidden = _check(client, w, "+447700900777")
    missing = _check(client, w, "+447700900666")
    assert hidden.status_code == missing.status_code == 200
    assert hidden.content == missing.content
    assert hidden.json()["values"] == 0
    assert _check(client, w, "+447700900", "starts_with").json()["values"] == 1  # the visible one alone
    assert all(r.id == w.owner.id and r.datasets == ["ds-1"] for r in w.graph.readers)  # as the person, never the service


def test_an_item_of_a_dataset_the_case_does_not_read_is_not_counted(world: tuple[_World, TestClient]) -> None:
    w, client = world
    _phone(w, "+447700900418", dataset="ds-other")
    assert _check(client, w, "+447700900418").json()["values"] == 0


def plant_a_cleared_reader(monkeypatch: pytest.MonkeyPatch) -> None:
    """Rule 15's plant, in the shape the route really runs: the route hands `check_values` a SECRET-cleared copy of the reader
    that also reads the other dataset, as a route reading as the service would. Undone by `monkeypatch` at the test's end."""
    real = conduit_app.check_values

    async def as_a_cleared_reader(graph: Any, reader: Principal, ontology: Any, **asked: Any) -> Any:
        cleared = reader.model_copy(update={"clearance": "SECRET", "datasets": [*reader.datasets, "ds-other"]})
        return await real(graph, cleared, ontology, **asked)

    monkeypatch.setattr(conduit_app, "check_values", as_a_cleared_reader)


def the_hidden_values_are_seen_under_the_plant(client: TestClient, w: _World, monkeypatch: pytest.MonkeyPatch) -> None:
    """With the plant, the comparisons the access cases make come out the other way: a hidden value is counted and does not
    answer as a missing one. So those cases fail if the route ever reads as anyone but the person (M2 of the review)."""
    plant_a_cleared_reader(monkeypatch)
    hidden = _check(client, w, "+447700900777")
    missing = _check(client, w, "+447700900666")
    assert hidden.json()["values"] == 1
    assert hidden.content != missing.content
    assert _check(client, w, "+447700900888").json()["values"] == 1


def test_the_access_cases_would_see_a_route_reading_as_a_cleared_reader(
    world: tuple[_World, TestClient], monkeypatch: pytest.MonkeyPatch
) -> None:
    w, client = world
    _phone(w, "+447700900777", classification="SECRET")
    _phone(w, "+447700900888", dataset="ds-other")
    the_hidden_values_are_seen_under_the_plant(client, w, monkeypatch)


def test_a_wholly_hidden_page_does_not_end_the_count(
    world: tuple[_World, TestClient], monkeypatch: pytest.MonkeyPatch
) -> None:
    w, client = world
    monkeypatch.setattr(hotlist_check, "PAGE_SIZE", 2)
    _phone(w, "+447700900411", classification="SECRET", node_id="01-a")
    _phone(w, "+447700900412", classification="SECRET", node_id="01-b")
    _phone(w, "+447700900413", node_id="01-c")
    assert _check(client, w, "+447700900", "starts_with", "Endpoint").json()["values"] == 1


def test_past_the_limit_the_count_says_it_is_not_complete(
    world: tuple[_World, TestClient], monkeypatch: pytest.MonkeyPatch
) -> None:
    w, client = world
    monkeypatch.setattr(hotlist_check, "PAGE_SIZE", 2)
    monkeypatch.setattr(hotlist_check, "CHECK_LIMIT", 3)
    for n in range(5):
        _phone(w, f"+44770090041{n}")
    answer = _check(client, w, "+447700900", "starts_with", "Endpoint").json()
    assert answer["complete"] is False
    assert answer["limit"] == 3
    assert 0 < answer["values"] < 5


def test_the_check_shows_the_first_twenty_values_in_order(world: tuple[_World, TestClient]) -> None:
    w, client = world
    for n in range(25):
        _phone(w, f"+4477009004{n:02d}")
    answer = _check(client, w, "+447700900", "starts_with").json()
    assert answer["values"] == 25
    assert [s["value"] for s in answer["shown"]] == [f"+4477009004{n:02d}" for n in range(20)]


def test_the_check_asks_what_the_hotlists_ask(world: tuple[_World, TestClient]) -> None:
    w, client = world
    _phone(w, "+447700900418")
    w.as_ = w.viewer
    assert _check(client, w, "+447700900418").status_code == 200  # a Viewer may check (adding needs an Editor)
    w.as_ = w.no_right
    refused = _check(client, w, "+447700900418")
    assert refused.status_code == 403
    assert refused.json()["detail"]["error"] == "right_required"
    w.as_ = w.outsider
    assert _check(client, w, "+447700900418").status_code == 404
    del app.dependency_overrides[get_principal]
    assert _check(client, w, "+447700900418").status_code == 401


def test_the_check_is_audited_without_the_value(world: tuple[_World, TestClient]) -> None:
    w, client = world
    _phone(w, "+447700900418")
    _check(client, w, "07700 900418")
    (record,) = [r for r in w.audit.records if r["action"] == "hotlists_check"]
    assert record["result_cardinality"] == 1
    assert "900418" not in repr(record)


# --- R53 on RE2 (the owner, through the conductor, 3 December 2026, about 17:05 UTC) ------------------------------------


@pytest.mark.parametrize(
    ("pattern", "words"),
    [
        (r"\pN{1000}", "memory"),  # over the engine's memory budget
        (r"[\p{L}\d]{1000}", "memory"),
        (r"(a{50}){50}", "1000"),  # RE2's repeat limit, counts multiplied
        (r"a{1001}", "1000"),
        (r"(?<=a)b", "look-behind"),
        (r"(a)\1", "back-reference"),
    ],
)
def test_a_pattern_re2_refuses_is_422_in_words_at_both_routes(
    world: tuple[_World, TestClient], pattern: str, words: str
) -> None:
    """In the shape the route receives: a JSON body with the pattern as typed, `match: pattern`. Never a 500, never a
    silent non-match (a 200 that counts nothing), and nothing kept."""
    w, client = world
    body = {"identifier": pattern, "match": "pattern", "look_in": "any"}
    for path, extra in (("hotlists", {"review_date": "2027-01-01"}), ("hotlists/check", {})):
        refused = client.post(f"/v1/investigations/{w.case}/{path}", json={**body, **extra})
        assert refused.status_code == 422, (path, refused.status_code, refused.text)
        assert refused.json()["error"] == "hotlist_value_refused"
        assert words in refused.json()["detail"], refused.json()["detail"]
    assert w.hotlists.kept == []


@pytest.mark.parametrize("pattern", [r"(?i)zz26", r"\p{Lu}{2}26", r"7{3}|a{1000}"])
def test_a_pattern_re2_runs_is_kept_and_checked(world: tuple[_World, TestClient], pattern: str) -> None:
    """What RE2 runs in linear time is taken: a case-insensitive flag, a Unicode class, a count up to RE2's 1000."""
    w, client = world
    w.graph.add("Endpoint", {"value_normalised": "ZZ26 QXA"})
    checked = _check(client, w, pattern, "pattern")
    assert checked.status_code == 200, checked.text
    made = client.post(f"/v1/investigations/{w.case}/hotlists",
                       json={"identifier": pattern, "match": "pattern", "review_date": "2027-01-01"})  # fmt: skip
    assert made.status_code == 201, made.text
    assert _check(client, w, r"(?i)zz26", "pattern").json()["values"] == 1
