"""The Explore panel's routes (`06_DECISIONS.md` ADR-100): what the case's data holds, and its most
connected nodes, read under the case.

That every count and degree is the principal's own is proven where it is computed, in the store
(the conformance suite's ADR-100 cases). What these prove is the route's half of it: the store is
asked with the principal the real `get_principal` builds for this case, carrying exactly the case's
datasets (rule 4, and the gap `CLAUDE.md` rule 12 names: a stand-in principal would prove the
route's logic but not the scope its real caller depends on). So `get_principal` is not replaced
here; only the token resolver, the case's datasets and the graph stand in.

What a mistake would do, and the case that catches it:

- a route asking the store with an unscoped principal would count and rank every dataset
  (`test_the_counts_are_asked_with_the_cases_datasets`,
  `test_the_ranking_is_asked_with_the_cases_datasets_and_what_was_asked_for`);
- a case that reads no dataset counting everything (`test_a_case_reading_no_dataset_asks_for_none`);
- a ranking page with no bound, or one past the store's own (`test_the_page_is_bounded`);
- a ranking that loses its total, so a "top 10" no longer says of how many
  (`test_the_ranking_keeps_its_total_and_offset`);
- an answer without a principal (`test_neither_route_answers_without_a_principal`).
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

import pytest
from fastapi.testclient import TestClient
from services.api.app import app, get_audit, get_graph, get_investigations
from services.api.datasets import ANALYST_LAYER, Dataset, InMemoryDatasetStore

from schemas.domain import Principal
from schemas.explore import RankedNode, RankedNodes, TypeCounts
from tests.services.api.any_case import AnyCase
from tests.services.api.test_search_route import _FakeAudit, _node

ANALYST = Principal(id="analyst-1", clearance="OFFICIAL", org_unit="unit-1", roles=["analyst"])


class _Resolver:
    async def resolve_principal(self, token: str) -> Principal:
        return self.resolve(token)

    def resolve(self, token: str) -> Principal:
        return ANALYST


class _FakeGraph:
    def __init__(self) -> None:
        self.counts: list[Principal] = []
        self.formed: list[Principal] = []
        self.ranked: list[tuple[Principal, str | None, int, int]] = []
        self.busiest: list[tuple[Principal, str | None, int, int]] = []

    async def busiest_links(
        self,
        principal: Principal,
        *,
        edge_type: str | None = None,
        limit: int = 10,
        offset: int = 0,
        node_id: str | None = None,  # ADR-100 Amendment 8
    ) -> Any:
        from schemas.explore import RankedLinks

        self.busiest.append((principal, edge_type, limit, offset))
        return RankedLinks(links=[], total=0, offset=offset)

    async def type_counts(self, principal: Principal) -> TypeCounts:
        self.counts.append(principal)
        return TypeCounts(nodes={"Person": 5}, edges={"ASSOCIATE_OF": 4})

    async def match_count(self, pattern: Any, principal: Principal, *, ceiling: int) -> int:
        """Whether a starter chain is formed (ADR-100 Amendment 10): every one is, here."""
        self.formed.append(principal)
        return min(1, ceiling)

    async def most_connected(
        self,
        principal: Principal,
        *,
        entity_type: str | None = None,
        limit: int = 10,
        offset: int = 0,
    ) -> RankedNodes:
        self.ranked.append((principal, entity_type, limit, offset))
        return RankedNodes(nodes=[RankedNode(node=_node("hub"), degree=7)], total=42, offset=offset)


#: What a request under case-e reads: its dataset, then its analyst layer (ADR-143 decision 1).
READS = ["enron", "layer-e"]


@pytest.fixture
def client() -> Any:
    store = InMemoryDatasetStore()
    store.add(
        Dataset(
            id="enron",
            name="Enron",
            owning_unit="unit-1",
            created_at=datetime(2026, 1, 1, tzinfo=UTC),
            created_by="seed",
        )
    )
    store.cases["case-e"] = ["enron"]
    # Every case reads its analyst layer too (ADR-143 decision 1).
    store.add(
        Dataset(
            id="layer-e",
            name="Analyst layer: case-e",
            owning_unit="unit-1",
            created_at=datetime(2026, 1, 1, tzinfo=UTC),
            created_by="seed",
            kind=ANALYST_LAYER,
            layer_of="case-e",
        )
    )
    saved = {
        k: getattr(app.state, k, None) for k in ("principal_resolver", "datasets", "explore_cache")
    }
    app.state.principal_resolver = _Resolver()
    app.state.datasets = store
    # No kept answers: these tests ask what the route asks of the graph. Another file's app (a live
    # route test run first) leaves its `explore_cache` here, and its key holds no store.
    app.state.explore_cache = None
    graph = _FakeGraph()
    audit = _FakeAudit()
    app.dependency_overrides[get_graph] = lambda: graph
    app.dependency_overrides[get_investigations] = AnyCase
    app.dependency_overrides[get_audit] = lambda: audit
    yield TestClient(app, headers={"Authorization": "Bearer token"}), graph, audit
    app.dependency_overrides.clear()
    for key, value in saved.items():
        setattr(app.state, key, value)


class _LeftBehind:
    """What a predecessor's app leaves in `app.state`: a kept answer for this principal. The key
    holds no store or database, so in a suite that shares one Valkey across databases it would be
    served to the next file's case (seen: `test_reports.py` before this file, 7 failed)."""

    async def get(self, signature: str, principal: Principal) -> Any:
        return TypeCounts(nodes={"Person": 99}, edges={}).model_dump(mode="json") | {
            "computed_at": "2026-01-01T00:00:00Z"
        }

    async def put(self, *args: object) -> None:
        return None

    async def invalidate_prefix(self) -> None:
        return None


@pytest.fixture
def left_behind() -> Any:
    """Listed before `client` in a test's arguments, so it is in place when the client is built."""
    had = getattr(app.state, "explore_cache", None)
    app.state.explore_cache = _LeftBehind()
    yield
    app.state.explore_cache = had


def test_a_cache_left_in_the_app_by_an_earlier_file_is_never_served_here(  # type: ignore[no-untyped-def]
    left_behind, client
) -> None:
    """The fixture builds its own app state, whatever ran first: the route is asked of the graph,
    and the answer is the graph's, not a predecessor's kept one."""
    http, graph, _ = client

    counts = http.get("/v1/investigations/case-e/explore/counts").json()

    assert counts["nodes"] == {"Person": 5}, "served from a predecessor's cache"
    assert len(graph.counts) == 1


def test_the_counts_are_asked_with_the_cases_datasets(client) -> None:  # type: ignore[no-untyped-def]
    http, graph, audit = client
    response = http.get("/v1/investigations/case-e/explore/counts")
    assert response.status_code == 200
    body = response.json()
    assert {k: body[k] for k in ("nodes", "edges")} == {
        "nodes": {"Person": 5},
        "edges": {"ASSOCIATE_OF": 4},
    }
    assert body["computed_at"]  # ADR-100 Amendment 3: the figures say when they were counted
    assert [p.datasets for p in graph.counts] == [READS]
    assert audit.records[-1]["action"] == "explore_counts"


def test_the_ranking_is_asked_with_the_cases_datasets_and_what_was_asked_for(client) -> None:  # type: ignore[no-untyped-def]
    http, graph, audit = client
    response = http.get(
        "/v1/investigations/case-e/explore/most-connected",
        params={"entity_type": "Person", "limit": 5, "offset": 10},
    )
    assert response.status_code == 200
    ((principal, entity_type, limit, offset),) = graph.ranked
    assert principal.datasets == READS
    assert (entity_type, limit, offset) == ("Person", 5, 10)
    assert audit.records[-1]["action"] == "explore_most_connected"
    assert audit.records[-1]["result_cardinality"] == 1


def test_the_ranking_defaults_to_the_top_ten_of_every_type(client) -> None:  # type: ignore[no-untyped-def]
    http, graph, _ = client
    http.get("/v1/investigations/case-e/explore/most-connected")
    assert [(t, lim, off) for _, t, lim, off in graph.ranked] == [(None, 10, 0)]


def test_the_ranking_keeps_its_total_and_offset(client) -> None:  # type: ignore[no-untyped-def]
    http, _, _ = client
    body = http.get(
        "/v1/investigations/case-e/explore/most-connected", params={"offset": 10}
    ).json()
    assert body["total"] == 42 and body["offset"] == 10
    assert body["nodes"][0]["degree"] == 7 and body["nodes"][0]["node"]["id"] == "hub"


def test_a_case_reading_no_dataset_asks_for_none(client) -> None:  # type: ignore[no-untyped-def]
    http, graph, _ = client
    http.get("/v1/investigations/case-unknown/explore/counts")
    http.get("/v1/investigations/case-unknown/explore/most-connected")
    assert [p.datasets for p in graph.counts] == [[]]
    assert [p.datasets for p, *_ in graph.ranked] == [[]]


def test_the_page_is_bounded(client) -> None:  # type: ignore[no-untyped-def]
    http, graph, _ = client
    path = "/v1/investigations/case-e/explore/most-connected"
    for bad in ({"limit": 0}, {"limit": 51}, {"offset": -1}):
        assert http.get(path, params=bad).status_code == 422, bad
    assert graph.ranked == []
    assert http.get(path, params={"limit": 50}).status_code == 200


def test_neither_route_answers_without_a_principal(client) -> None:  # type: ignore[no-untyped-def]
    _, graph, _ = client
    anonymous = TestClient(app)
    for path in ("counts", "most-connected"):
        response = anonymous.get(f"/v1/investigations/case-e/explore/{path}")
        assert response.status_code in (401, 403)
    assert graph.counts == [] and graph.ranked == []


def test_the_busiest_links_are_asked_with_the_cases_datasets(client) -> None:  # type: ignore[no-untyped-def]
    http, graph, audit = client
    response = http.get(
        "/v1/investigations/case-e/explore/busiest-links", params={"edge_type": "COMMUNICATED_WITH"}
    )
    assert response.status_code == 200
    ((principal, edge_type, limit, offset),) = graph.busiest
    assert principal.datasets == READS and (edge_type, limit, offset) == (
        "COMMUNICATED_WITH",
        10,
        0,
    )
    assert audit.records[-1]["action"] == "explore_busiest_links"
    for bad in ({"limit": 0}, {"limit": 51}, {"offset": -1}):
        assert (
            http.get("/v1/investigations/case-e/explore/busiest-links", params=bad).status_code
            == 422
        )


def test_the_busiest_days_are_asked_of_the_cases_own_events(client, monkeypatch) -> None:  # type: ignore[no-untyped-def]
    import services.api.app as app_module

    from schemas.analytics import Histogram, HistogramBucketing

    http, _, audit = client
    seen: list[Any] = []

    async def case_filter(event_filter, principal, investigations, audit_, working_set):  # type: ignore[no-untyped-def]
        seen.append((event_filter.investigation_scope, principal.datasets))
        return event_filter

    class _Analytics:
        async def histogram(self, req, principal):  # type: ignore[no-untyped-def]
            seen.append(req.interval_seconds)
            return Histogram(bucketing=HistogramBucketing.FIXED_INTERVAL, buckets=[], total=0)

    monkeypatch.setattr(app_module, "_case_event_filter", case_filter)
    app.dependency_overrides[app_module.get_analytics] = _Analytics
    app.dependency_overrides[app_module.get_working_set] = lambda: None
    response = http.get("/v1/investigations/case-e/explore/busiest-days")
    assert response.status_code == 200
    assert response.json()["days"] == [] and response.json()["total"] == 0
    assert seen == [("case-e", READS), 86_400]
    assert audit.records[-1]["action"] == "explore_busiest_days"


def test_the_new_routes_do_not_answer_without_a_principal(client) -> None:  # type: ignore[no-untyped-def]
    _, graph, _ = client
    anonymous = TestClient(app)
    for path in ("busiest-links", "busiest-days"):
        assert anonymous.get(f"/v1/investigations/case-e/explore/{path}").status_code in (401, 403)
    assert graph.busiest == []


def test_the_groups_are_found_with_the_cases_datasets(client) -> None:  # type: ignore[no-untyped-def]
    import services.api.app as app_module

    from schemas.compute import LinkStructure

    http, graph, audit = client
    seen: list[Principal] = []

    async def link_structure(principal, *, max_nodes, max_edges):  # type: ignore[no-untyped-def]
        seen.append(principal)
        return LinkStructure(nodes=[], edges=[])

    class _Compute:
        async def communities(self, req):  # type: ignore[no-untyped-def]
            return {}

    graph.link_structure = link_structure  # type: ignore[attr-defined]
    app.dependency_overrides[app_module.get_compute] = _Compute
    response = http.get("/v1/investigations/case-e/explore/groups")
    assert response.status_code == 200
    assert response.json()["groups"] == [] and response.json()["total_groups"] == 0
    assert [p.datasets for p in seen] == [READS]
    assert audit.records[-1]["action"] == "explore_groups"
    assert TestClient(app).get("/v1/investigations/case-e/explore/groups").status_code in (401, 403)


def test_whats_new_is_asked_with_the_cases_datasets(client) -> None:  # type: ignore[no-untyped-def]
    """ADR-100 Amendment 6: the loads, confirmations and each marked node's lookup are all asked
    with the case's principal, which is what keeps a mark on another dataset's node out."""
    import services.api.app as app_module
    from services.api.suppression import SuppressionMark

    from schemas.explore import RecentLoads, RecentlyConfirmed

    http, graph, audit = client
    seen: list[tuple[str, Principal]] = []

    async def recent_loads(principal, *, limit=10):  # type: ignore[no-untyped-def]
        seen.append(("loads", principal))
        return RecentLoads(loads=[], total=3)

    async def recently_confirmed(principal, *, limit=10):  # type: ignore[no-untyped-def]
        seen.append(("confirmed", principal))
        return RecentlyConfirmed(nodes=[], total=0)

    async def get_node(node_id, principal, *, include_superseded=False):  # type: ignore[no-untyped-def]
        seen.append(("node", principal))
        return None

    class _Marks:
        async def recent(self) -> list[SuppressionMark]:
            return [
                SuppressionMark(
                    node_id="elsewhere",
                    investigation_id="other",
                    marked_by="colleague",
                    marked_at=datetime(2026, 10, 8, tzinfo=UTC),
                    reason="proposed",
                )
            ]

    graph.recent_loads = recent_loads  # type: ignore[attr-defined]
    graph.recently_confirmed = recently_confirmed  # type: ignore[attr-defined]
    graph.get_node = get_node  # type: ignore[attr-defined]
    app.dependency_overrides[app_module.get_suppression_marks] = _Marks
    response = http.get("/v1/investigations/case-e/explore/whats-new")
    assert response.status_code == 200
    body = response.json()
    assert body["loads_total"] == 3 and body["marked"] == [] and body["marked_total"] == 0
    assert [(what, p.datasets) for what, p in seen] == [
        ("loads", READS),
        ("confirmed", READS),
        ("node", READS),
    ]
    assert audit.records[-1]["action"] == "explore_whats_new"
    anonymous = TestClient(app).get("/v1/investigations/case-e/explore/whats-new")
    assert anonymous.status_code in (401, 403)


def test_the_starter_questions_suit_the_types_the_case_can_see(client) -> None:  # type: ignore[no-untyped-def]
    """ADR-100 Amendment 7: the questions are built from the case's own counts, asked with the
    case's datasets, so a type only another dataset holds shapes none."""
    import services.api.app as app_module

    from ontology.loader import load_default_ontology

    http, graph, audit = client
    app.dependency_overrides[app_module.get_ontology] = load_default_ontology
    response = http.get("/v1/investigations/case-e/explore/starter-questions")
    assert response.status_code == 200
    body = response.json()
    # `_FakeGraph.type_counts` answers Person 5 and ASSOCIATE_OF 4.
    assert body["questions"][0]["id"] == CHAIN
    assert body["total"] >= 1
    assert [p.datasets for p in graph.counts] == [READS]
    # Amendment 10: whether each chain is formed is asked of the store with the case's datasets too.
    assert graph.formed and all(p.datasets == READS for p in graph.formed)
    assert audit.records[-1]["action"] == "explore_starter_questions"
    anonymous = TestClient(app).get("/v1/investigations/case-e/explore/starter-questions")
    assert anonymous.status_code in (401, 403)


def _run_overrides(seeded: list[tuple[str, list[str], list[str], Principal]]) -> None:
    """The working set, its history and the notifier stand in; what is seeded is kept."""
    import services.api.app as app_module
    from services.api.working_set.models import DeltaAdd, ExpansionOutcome

    from ontology.loader import load_default_ontology

    class _WorkingSet:
        async def seed(self, case, nodes, edges, principal):  # type: ignore[no-untyped-def]
            seeded.append((case, [n.id for n in nodes], [e.id for e in edges], principal))
            return ExpansionOutcome(delta=DeltaAdd(seq=7, nodes=list(nodes), edges=list(edges)))

        async def current_membership(self, case):  # type: ignore[no-untyped-def]
            return [], []

    class _History:
        async def record_step(self, *args, **kwargs):  # type: ignore[no-untyped-def]
            return None

    class _Valkey:
        async def publish(self, *args):  # type: ignore[no-untyped-def]
            return 1

    app.dependency_overrides[app_module.get_ontology] = load_default_ontology
    app.dependency_overrides[app_module.get_working_set] = _WorkingSet
    app.dependency_overrides[app_module.get_history] = _History
    app.dependency_overrides[app_module.get_valkey] = _Valkey


CHAIN = "chain:ASSOCIATE_OF:Person:Person:ASSOCIATE_OF:Person"


def test_a_starter_question_runs_onto_the_case_with_its_datasets(client) -> None:  # type: ignore[no-untyped-def]
    from schemas.domain import Subgraph

    http, graph, audit = client
    seen: list[Principal] = []

    async def match_count(pattern, principal, *, ceiling):  # type: ignore[no-untyped-def]
        seen.append(principal)
        return 2

    async def match(pattern, principal):  # type: ignore[no-untyped-def]
        seen.append(principal)
        return Subgraph(nodes=[_node("hub"), _node("c1")], edges=[])

    async def edges_among(node_ids, principal, edge_types=None):  # type: ignore[no-untyped-def]
        seen.append(principal)
        return []

    graph.match_count, graph.match, graph.edges_among = match_count, match, edges_among  # type: ignore[attr-defined]
    seeded: list[tuple[str, list[str], list[str], Principal]] = []
    _run_overrides(seeded)
    response = http.post(f"/v1/investigations/case-e/explore/starter-questions/{CHAIN}/run")
    assert response.status_code == 200, response.text
    assert response.json()["added_nodes"] == 2
    # Whether each offered chain is formed (Amendment 10), then the run's count, match and links.
    assert len(seen) >= 4 and all(p.datasets == READS for p in seen)
    assert [(case, ids, p.datasets) for case, ids, _, p in seeded] == [
        ("case-e", ["hub", "c1"], READS)
    ]
    assert audit.records[-1]["action"] == "explore_starter_run"


def test_a_starter_question_past_the_limit_adds_nothing_and_says_so(client) -> None:  # type: ignore[no-untyped-def]
    http, graph, _ = client

    async def match_count(pattern, principal, *, ceiling):  # type: ignore[no-untyped-def]
        return ceiling

    graph.match_count = match_count  # type: ignore[attr-defined]
    seeded: list[tuple[str, list[str], list[str], Principal]] = []
    _run_overrides(seeded)
    response = http.post(f"/v1/investigations/case-e/explore/starter-questions/{CHAIN}/run")
    assert response.status_code == 409
    assert response.json() == {"error": "too_many_matches", "at_least": 1000}
    assert seeded == []
    unknown = http.post("/v1/investigations/case-e/explore/starter-questions/anything/run")
    assert unknown.status_code == 404


def test_who_shares_contacts_is_asked_with_the_cases_datasets(client) -> None:  # type: ignore[no-untyped-def]
    from schemas.explore import SharedContacts

    http, graph, audit = client
    asked: list[tuple[str, str, Principal]] = []

    async def shared_contacts(node_id, principal, *, edge_type, min_shared=2, limit=10):  # type: ignore[no-untyped-def]
        asked.append((node_id, edge_type, principal))
        return SharedContacts(contacts=[], total=4)

    graph.shared_contacts = shared_contacts  # type: ignore[attr-defined]
    _run_overrides([])
    response = http.get("/v1/investigations/case-e/nodes/hub/shared-contacts?edge_type=USES")
    assert response.status_code == 200 and response.json()["total"] == 4
    assert [(n, e, p.datasets) for n, e, p in asked] == [("hub", "USES", READS)]
    assert audit.records[-1]["action"] == "shared_contacts"
    refused = http.get("/v1/investigations/case-e/nodes/hub/shared-contacts?edge_type=SAME_AS")
    assert refused.status_code == 422
    assert len(asked) == 1


def test_a_shared_pair_goes_onto_the_case_with_its_datasets(client) -> None:  # type: ignore[no-untyped-def]
    from schemas.domain import Subgraph

    http, graph, audit = client
    seen: list[Principal] = []

    async def get_node(node_id, principal, *, include_superseded=False):  # type: ignore[no-untyped-def]
        seen.append(principal)
        return None if node_id == "hidden" else _node(node_id)

    async def match(pattern, principal):  # type: ignore[no-untyped-def]
        seen.append(principal)
        return Subgraph(nodes=[_node("hub"), _node("phone")], edges=[])

    async def edges_among(node_ids, principal, edge_types=None):  # type: ignore[no-untyped-def]
        seen.append(principal)
        return []

    graph.get_node, graph.match, graph.edges_among = get_node, match, edges_among  # type: ignore[attr-defined]
    seeded: list[tuple[str, list[str], list[str], Principal]] = []
    _run_overrides(seeded)
    path = "/v1/investigations/case-e/nodes/hub/shared-contacts/{}/canvas?edge_type=USES"
    response = http.post(path.format("c1"))
    assert response.status_code == 200, response.text
    assert [(case, ids) for case, ids, _, _ in seeded] == [("case-e", ["hub", "c1", "phone"])]
    assert {tuple(p.datasets or []) for p in seen} == {tuple(READS)}
    assert {tuple(p.datasets or []) for *_, p in seeded} == {tuple(READS)}
    assert audit.records[-1]["action"] == "shared_pair_canvas"
    assert http.post(path.format("hidden")).status_code == 404


def test_the_canvas_marks_are_read_as_the_case_reader_and_audited(client) -> None:  # type: ignore[no-untyped-def]
    """v0.5.2 route row S7: the canvas reads its suppression marks back. The working set is asked
    with the case's principal (its datasets), so its projection, the only ids the marks store is
    given, is this reader's (`tests/services/api/working_set/test_suppression_marks_read.py` has the
    projection itself); the read is audited, and refused without a principal."""
    import services.api.app as app_module
    from services.api.suppression import SuppressionMark

    http, graph, audit = client
    seen: list[Principal] = []

    class _WorkingSet:
        async def visible_membership(self, case, principal):  # type: ignore[no-untyped-def]
            seen.append(principal)
            return [_node("n-1"), _node("n-2")], []

    class _Marks:
        async def marked_among(self, node_ids):  # type: ignore[no-untyped-def]
            return {
                n: SuppressionMark(
                    node_id=n,
                    investigation_id="case-e",
                    marked_by="colleague",
                    marked_at=datetime(2026, 11, 14, tzinfo=UTC),
                    reason="a duplicate of a confirmed record",
                )
                for n in node_ids
                if n == "n-2"
            }

    app.dependency_overrides[app_module.get_working_set] = _WorkingSet
    app.dependency_overrides[app_module.get_suppression_marks] = _Marks
    response = http.get("/v1/investigations/case-e/suppression-marks")
    assert response.status_code == 200
    assert [(m["node_id"], m["reason"]) for m in response.json()] == [
        ("n-2", "a duplicate of a confirmed record")
    ]
    assert [p.datasets for p in seen] == [READS]
    assert audit.records[-1]["action"] == "list_suppression_marks"
    assert TestClient(app).get("/v1/investigations/case-e/suppression-marks").status_code in (
        401,
        403,
    )


def test_a_suppression_mark_needs_words_and_keeps_them_trimmed(client: Any) -> None:
    """v0.5.2 route row S8 (ADR-046 step 1, "a reversible mark with a reason"): the reason is
    required on the server, not only in the Glass's box. None, or spaces alone, is a 422 and
    writes nothing; words are kept, trimmed."""
    import services.api.app as app_module
    from services.api.suppression import SuppressionMark

    http, graph, audit = client
    written: list[str] = []

    class _Marks:
        async def mark(self, node_id, investigation_id, principal, graph, *, reason):  # type: ignore[no-untyped-def]
            written.append(reason)
            return SuppressionMark(
                node_id=node_id,
                investigation_id=investigation_id,
                marked_by=principal.id,
                marked_at=datetime(2026, 11, 14, tzinfo=UTC),
                reason=reason,
            )

    app.dependency_overrides[app_module.get_suppression_marks] = _Marks
    url = "/v1/investigations/case-e/nodes/n-1/suppression-mark"
    for reason in ("", "   "):
        assert (
            http.post(url, json={"investigation_id": "case-e", "reason": reason}).status_code == 422
        )
    assert http.post(url, json={"investigation_id": "case-e"}).status_code == 422
    assert written == []
    kept = http.post(url, json={"investigation_id": "case-e", "reason": "  a duplicate of n-7  "})
    assert kept.status_code == 200
    assert written == ["a duplicate of n-7"]


def test_a_suppression_mark_is_kept_and_audited_under_the_case_the_route_gated(client: Any) -> None:
    """Rule 3 (GRAPH1 review): the route gates the case in its path (`InvestigationEditorDep`);
    the mark is kept, and its audit entry written, under that case, never under an
    `investigation_id` the body names, which the Editor gate never checked (a reader at Editor on
    one case would otherwise write a mark, and an audit line, against a case they may not open)."""
    import services.api.app as app_module
    from services.api.suppression import SuppressionMark

    http, graph, audit = client
    written: list[str] = []

    class _Marks:
        async def mark(self, node_id, investigation_id, principal, graph, *, reason):  # type: ignore[no-untyped-def]
            written.append(investigation_id)
            return SuppressionMark(
                node_id=node_id,
                investigation_id=investigation_id,
                marked_by=principal.id,
                marked_at=datetime(2026, 11, 14, tzinfo=UTC),
                reason=reason,
            )

    app.dependency_overrides[app_module.get_suppression_marks] = _Marks
    url = "/v1/investigations/case-e/nodes/n-1/suppression-mark"
    answer = http.post(
        url, json={"investigation_id": "case-not-gated", "reason": "a duplicate of n-7"}
    )
    assert answer.status_code == 200
    assert written == ["case-e"]
    assert answer.json()["investigation_id"] == "case-e"
    assert audit.records[-1]["action"] == "mark_node_for_suppression"
    assert audit.records[-1]["investigation_id"] == "case-e"


def test_an_answers_items_are_put_on_the_canvas_by_id_as_the_case_reader(client: Any) -> None:
    """v0.6.0 #5 (*Show all on graph*): the route asks the working set by id with the case's
    principal (its datasets), audits it, refuses without a principal, and passes a cap refusal
    through as the typed `limit_exceeded` with its three choices (rule 2), never a cut add."""
    import services.api.app as app_module
    from services.api.working_set.models import (
        AddedByIds,
        DeltaAdd,
        ExpansionOutcome,
        LimitExceeded,
        LimitExceededError,
    )

    http, graph, audit = client
    seen: list[tuple[list[str], list[str], Principal]] = []
    _run_overrides([])

    class _WorkingSet:
        async def add_by_ids(self, case, node_ids, link_ids, principal):  # type: ignore[no-untyped-def]
            seen.append((list(node_ids), list(link_ids), principal))
            if "too-many" in node_ids:
                too_many = LimitExceeded(cap_kind="nodes", cap=50_000, would_be=50_001)
                raise LimitExceededError(too_many)
            return AddedByIds(
                outcome=ExpansionOutcome(delta=DeltaAdd(seq=3, nodes=[_node("n-1")], edges=[])),
                not_shown=1,
            )

        async def current_membership(self, case):  # type: ignore[no-untyped-def]
            return [], []

    app.dependency_overrides[app_module.get_working_set] = _WorkingSet
    url = "/v1/investigations/case-e/working-set/add-by-ids"
    response = http.post(url, json={"node_ids": ["n-1", "n-2"], "link_ids": []})
    assert response.status_code == 200, response.text
    assert response.json()["not_shown"] == 1
    assert [n["id"] for n in response.json()["outcome"]["delta"]["nodes"]] == ["n-1"]
    assert [(ids, links, p.datasets) for ids, links, p in seen] == [(["n-1", "n-2"], [], READS)]
    assert audit.records[-1]["action"] == "add_by_ids"
    refused = http.post(url, json={"node_ids": ["too-many"]})
    assert refused.status_code == 409
    assert refused.json()["error"] == "limit_exceeded"
    # R146 (C-0154 Q2 (b)): two options, no saved view.
    assert refused.json()["options"] == ["filter", "promote_to_batch"]
    assert TestClient(app).post(url, json={"node_ids": ["n-1"]}).status_code in (401, 403)
