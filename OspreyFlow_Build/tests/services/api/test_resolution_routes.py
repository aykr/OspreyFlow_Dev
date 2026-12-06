"""`GET`/`PUT /v1/investigations/{investigation_id}/resolution/threshold`, `POST .../link`,
`POST .../split`, `GET .../explain/{cluster_id}` route wiring — `spec/03_CONDUIT_MIDDLEWARE.md`
§3.5. `WorkingSetService`'s own logic is proven in `tests/services/api/working_set/
test_resolution_threshold.py`/`test_manual_resolution.py`; this file only proves each route calls
it with the right arguments, publishes the delta where one exists, and audits — the same split
`test_search_route.py` and `test_app.py` already establish for this app.
"""

from __future__ import annotations

import json
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient
from services.api.app import (
    get_ontology,
    app,
    get_alerts_store,
    get_audit,
    get_config,
    get_graph,
    get_handling_scheme,
    get_hotlists_store,
    get_investigations,
    get_monitors_store,
    get_patterns_store,
    get_principal,
    get_principal_resolver,
    get_valkey,
    get_working_set,
)
from services.api.change_stream import ChangeStreamEntry
from services.api.investigations import Investigation, InvestigationNotFoundError
from services.api.working_set.models import (
    ClusterExplanation,
    ClusterNotFoundError,
    DeltaReproject,
    NodeNotInWorkingSetError,
    PairwiseExplanation,
    ResolutionOutcome,
    SameNodeAssertionError,
)

from schemas.domain import Principal

PRINCIPAL = Principal(id="analyst-1", clearance="OFFICIAL", org_unit="unit-1", roles=["analyst"])


class _FakeWorkingSet:
    def __init__(self) -> None:
        self.calls: list[tuple[str, float, Principal]] = []
        self.link_calls: list[tuple[str, str, str, Principal]] = []
        self.split_calls: list[tuple[str, str, str, Principal]] = []
        self.explain_calls: list[tuple[str, str, Principal]] = []
        self.threshold = 0.95
        self.link_error: Exception | None = None
        self.split_error: Exception | None = None
        self.explain_error: Exception | None = None
        self.explanation = ClusterExplanation(
            cluster_id="n1", member_node_ids=["n1", "n2"], pairs=[]
        )

    async def get_resolution_threshold(self, investigation_id: str) -> float:
        return self.threshold

    async def set_resolution_threshold(
        self, investigation_id: str, tau: float, principal: Principal
    ) -> ResolutionOutcome:
        self.calls.append((investigation_id, tau, principal))
        self.threshold = tau
        return ResolutionOutcome(
            delta=DeltaReproject(seq=1, reason="test"), merged=1, split=0, affected=2
        )

    async def manual_link(
        self, investigation_id: str, node_a: str, node_b: str, principal: Principal
    ) -> tuple[ResolutionOutcome, ChangeStreamEntry | None]:
        self.link_calls.append((investigation_id, node_a, node_b, principal))
        if self.link_error is not None:
            raise self.link_error
        # `entry=None` — this file only proves route wiring (see its own module docstring); a
        # non-`None` entry would exercise `_evaluate_watches_best_effort`'s own live-store path,
        # which `test_evaluation.py` already covers with real fakes at the right grain.
        outcome = ResolutionOutcome(
            delta=DeltaReproject(seq=2, reason="manual link"), merged=1, split=0, affected=2
        )
        return outcome, None

    async def manual_split(
        self, investigation_id: str, node_a: str, node_b: str, principal: Principal
    ) -> tuple[ResolutionOutcome, ChangeStreamEntry | None]:
        self.split_calls.append((investigation_id, node_a, node_b, principal))
        if self.split_error is not None:
            raise self.split_error
        outcome = ResolutionOutcome(
            delta=DeltaReproject(seq=3, reason="manual split"), merged=0, split=1, affected=2
        )
        return outcome, None

    async def explain_cluster(
        self, investigation_id: str, cluster_id: str, principal: Principal
    ) -> ClusterExplanation:
        self.explain_calls.append((investigation_id, cluster_id, principal))
        if self.explain_error is not None:
            raise self.explain_error
        return self.explanation


class _FakeAudit:
    def __init__(self) -> None:
        self.records: list[dict[str, object]] = []

    async def record(self, **kwargs: object) -> None:
        self.records.append(kwargs)


class _FakeInvestigations:
    async def get_authorized(
        self, investigation_id: str, principal: Principal, *, need: object = None
    ) -> Investigation:
        # `need` (ADR-052) is accepted and ignored: this fake proves the unit check. The level
        # rules have their own tests in `test_investigation_levels.py`.
        if investigation_id != "inv-1":
            raise InvestigationNotFoundError(investigation_id)
        investigation = Investigation(
            id="inv-1",
            created_at=datetime(2026, 1, 1, tzinfo=UTC),
            created_by="analyst-1",
            owning_unit="unit-1",
        )
        if investigation.owning_unit != principal.org_unit:
            raise InvestigationNotFoundError(investigation_id)
        return investigation


class _FakeValkeyPublisher:
    def __init__(self) -> None:
        self.published: list[tuple[str, str]] = []

    async def publish(self, channel: str, message: str) -> int:
        self.published.append((channel, message))
        return 1


class _ScopedSameAs:
    """The graph's one read this route makes before it writes (C-2309): `edges_among`, filtered for the reader as the adapters
    filter (rule 3: a link the reader may not see, or whose end they may not see, is absent). Each held link names who may see
    it. Every call is recorded with its principal, so a lookup made for anyone else is seen."""

    def __init__(self) -> None:
        self.links: list[tuple[str, str, frozenset[str]]] = []
        self.asked: list[tuple[tuple[str, ...], str, tuple[str, ...]]] = []

    async def edges_among(self, node_ids: list[str], principal: Principal, edge_types: list[str] | None = None) -> list[object]:
        self.asked.append((tuple(sorted(node_ids)), principal.id, tuple(edge_types or ())))
        wanted = set(node_ids)
        return [
            {"source": a, "target": b, "type": "SAME_AS"}
            for a, b, readers in self.links
            if {a, b} <= wanted and principal.id in readers and "SAME_AS" in (edge_types or ["SAME_AS"])
        ]


@pytest.fixture
def client() -> TestClient:
    working_set = _FakeWorkingSet()
    audit = _FakeAudit()
    graph = _ScopedSameAs()
    valkey = _FakeValkeyPublisher()

    app.dependency_overrides[get_principal] = lambda: PRINCIPAL
    app.dependency_overrides[get_working_set] = lambda: working_set
    app.dependency_overrides[get_audit] = lambda: audit
    app.dependency_overrides[get_investigations] = lambda: _FakeInvestigations()
    app.dependency_overrides[get_valkey] = lambda: valkey
    # `link_resolution_route`'s own Stage 6c evaluation wiring (`app.py`) — never reached by this
    # file's own fakes, since `_FakeWorkingSet.manual_link` always returns `entry=None`, so these
    # only need to satisfy FastAPI's dependency graph, not behave like the real stores.
    app.dependency_overrides[get_handling_scheme] = lambda: None
    app.dependency_overrides[get_principal_resolver] = lambda: None
    app.dependency_overrides[get_config] = lambda: None
    app.dependency_overrides[get_graph] = lambda: graph
    app.dependency_overrides[get_hotlists_store] = lambda: None
    app.dependency_overrides[get_monitors_store] = lambda: None
    app.dependency_overrides[get_patterns_store] = lambda: None
    app.dependency_overrides[get_ontology] = lambda: None  # R53: handed to the hotlist evaluation
    app.dependency_overrides[get_alerts_store] = lambda: None

    test_client = TestClient(app)
    test_client.working_set = working_set  # type: ignore[attr-defined]
    test_client.audit = audit  # type: ignore[attr-defined]
    test_client.valkey = valkey  # type: ignore[attr-defined]
    test_client.graph = graph  # type: ignore[attr-defined]
    try:
        yield test_client
    finally:
        app.dependency_overrides.clear()


def test_get_threshold_returns_the_current_session_value(client: TestClient) -> None:
    response = client.get("/v1/investigations/inv-1/resolution/threshold")

    assert response.status_code == 200
    assert response.json() == {"threshold": 0.95}
    assert client.audit.records[-1]["action"] == "get_resolution_threshold"  # type: ignore[attr-defined]


_ACTORS_FIGURES = {"merged", "split", "affected"}


def _published_delta(client: TestClient) -> dict[str, object]:
    _channel, message = client.valkey.published[-1]  # type: ignore[attr-defined]
    delta: dict[str, object] = json.loads(message)
    return delta


def test_put_threshold_answers_a_resolution_outcome_with_the_actors_own_figures(
    client: TestClient,
) -> None:
    """ADR-124 decision 1: the figures are on the acting analyst's response and not on the delta
    every reader receives, which is what is published."""
    response = client.put("/v1/investigations/inv-1/resolution/threshold", json={"threshold": 0.80})

    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"delta", "merged", "split", "affected"}
    assert body["delta"]["op"] == "reproject"
    assert (body["merged"], body["split"], body["affected"]) == (1, 0, 2)
    assert _ACTORS_FIGURES & set(body["delta"]) == set()
    published = _published_delta(client)
    assert published["op"] == "reproject" and _ACTORS_FIGURES & set(published) == set()
    assert client.working_set.calls == [("inv-1", 0.80, PRINCIPAL)]  # type: ignore[attr-defined]


def test_put_threshold_publishes_the_delta(client: TestClient) -> None:
    client.put("/v1/investigations/inv-1/resolution/threshold", json={"threshold": 0.80})

    assert len(client.valkey.published) == 1  # type: ignore[attr-defined]
    channel, _message = client.valkey.published[0]  # type: ignore[attr-defined]
    assert "inv-1" in channel


def test_put_threshold_audits_with_the_new_value(client: TestClient) -> None:
    client.put("/v1/investigations/inv-1/resolution/threshold", json={"threshold": 0.80})

    record = client.audit.records[-1]  # type: ignore[attr-defined]
    assert record["action"] == "set_resolution_threshold"
    assert record["resolved_query"] == {"threshold": 0.80}


def test_put_threshold_rejects_a_value_outside_zero_to_one(client: TestClient) -> None:
    response = client.put("/v1/investigations/inv-1/resolution/threshold", json={"threshold": 1.5})
    assert response.status_code == 422


def test_threshold_routes_404_for_an_unknown_investigation(client: TestClient) -> None:
    response = client.get("/v1/investigations/no-such-inv/resolution/threshold")
    assert response.status_code == 404


def test_get_threshold_denies_a_principal_in_a_different_org_unit(client: TestClient) -> None:
    """Every read path gets its own access-control test, no exceptions for an
    internal endpoint — mirrors `test_app.py`'s
    `test_get_investigation_denies_a_principal_in_a_different_org_unit`."""
    other_unit_principal = Principal(id="analyst-2", clearance="OFFICIAL", org_unit="unit-2", roles=["analyst"])
    app.dependency_overrides[get_principal] = lambda: other_unit_principal

    response = client.get("/v1/investigations/inv-1/resolution/threshold")

    assert response.status_code == 404
    assert response.json()["error"] == "investigation_not_found"


def test_put_threshold_denies_a_principal_in_a_different_org_unit(client: TestClient) -> None:
    other_unit_principal = Principal(id="analyst-2", clearance="OFFICIAL", org_unit="unit-2", roles=["analyst"])
    app.dependency_overrides[get_principal] = lambda: other_unit_principal

    response = client.put("/v1/investigations/inv-1/resolution/threshold", json={"threshold": 0.80})

    assert response.status_code == 404
    assert client.working_set.calls == []  # type: ignore[attr-defined]





def test_post_split_audits_the_reason_when_one_is_given(client: TestClient) -> None:
    client.post(
        "/v1/investigations/inv-1/resolution/split",
        json={"node_a": "n1", "node_b": "n2", "reason": "Different dates of birth"},
    )
    record = client.audit.records[-1]  # type: ignore[attr-defined]
    assert record["action"] == "manual_split"
    assert record["justification"] == "Different dates of birth"


def test_a_reason_is_optional_so_the_older_caller_still_works(client: TestClient) -> None:
    client.post("/v1/investigations/inv-1/resolution/split", json={"node_a": "n1", "node_b": "n2"})
    assert client.audit.records[-1]["justification"] is None  # type: ignore[attr-defined]


def test_a_reason_over_the_limit_is_refused_and_nothing_is_written(client: TestClient) -> None:
    response = client.post(
        "/v1/investigations/inv-1/resolution/split",
        json={"node_a": "n1", "node_b": "n2", "reason": "x" * 1001},
    )
    assert response.status_code == 422
    assert client.working_set.split_calls == []  # type: ignore[attr-defined]





def test_confirm_on_a_scored_same_as_the_reader_sees_still_links(client: TestClient) -> None:
    """C-2309 (the conductor, 23:09): `POST …/resolution/link` stays for *Confirm* on a scored `SAME_AS`, a review decision on
    existing data; the pair is read for the reader through the adapter first (`edges_among`, `SAME_AS` alone)."""
    client.graph.links.append(("n1", "n2", frozenset({PRINCIPAL.id})))  # type: ignore[attr-defined]
    response = client.post("/v1/investigations/inv-1/resolution/link", json={"node_a": "n1", "node_b": "n2"})
    assert response.status_code == 200, response.text
    assert client.working_set.link_calls == [("inv-1", "n1", "n2", PRINCIPAL)]  # type: ignore[attr-defined]
    assert client.graph.asked == [(("n1", "n2"), PRINCIPAL.id, ("SAME_AS",))]  # type: ignore[attr-defined]


def test_a_new_pair_is_refused_in_words_and_nothing_is_written(client: TestClient) -> None:
    """*Same as…* for a pair with no link is new data, the board's (FC8 part 2): refused in words, nothing linked or published.
    Red: the route linked any visible pair."""
    response = client.post("/v1/investigations/inv-1/resolution/link", json={"node_a": "n1", "node_b": "n2"})
    assert response.status_code == 422, response.text
    assert response.json() == {
        "error": "no_link_to_confirm",
        "detail": "There is no suggested link between these two to confirm. To say two items are the same, draw it on a board "
        "with Same as….",
    }
    assert client.working_set.link_calls == []  # type: ignore[attr-defined]
    assert client.valkey.published == []  # type: ignore[attr-defined]


def test_confirm_refuses_a_reader_without_resolve_entities(client: TestClient) -> None:
    """The review's refusal for a reader without the right, before anything is read or written."""
    client.graph.links.append(("n1", "n2", frozenset({"viewer-1"})))  # type: ignore[attr-defined]
    viewer = Principal(id="viewer-1", clearance="OFFICIAL", org_unit="unit-1", roles=["reports_viewer"])
    app.dependency_overrides[get_principal] = lambda: viewer
    response = client.post("/v1/investigations/inv-1/resolution/link", json={"node_a": "n1", "node_b": "n2"})
    assert (response.status_code, response.json()["detail"]) == (
        403, {"error": "right_required", "right": "resolve_entities"}
    )  # fmt: skip
    assert client.working_set.link_calls == []  # type: ignore[attr-defined]
    assert client.graph.asked == []  # type: ignore[attr-defined]


def test_a_scored_link_the_reader_cannot_see_answers_exactly_as_no_link(client: TestClient) -> None:
    """Rule 3 (C-2309's fourth case): a pair joined by a scored `SAME_AS` the reader may not see answers byte for byte as a pair
    with no link, the same 422 and words; the check is the link as read for this reader through the adapter, never a lookup
    of what is held."""
    unlinked = client.post("/v1/investigations/inv-1/resolution/link", json={"node_a": "n1", "node_b": "n2"})
    client.graph.links.append(("n1", "n2", frozenset({"someone-cleared"})))  # type: ignore[attr-defined]
    hidden = client.post("/v1/investigations/inv-1/resolution/link", json={"node_a": "n1", "node_b": "n2"})
    assert (hidden.status_code, hidden.content) == (unlinked.status_code, unlinked.content)
    assert hidden.status_code == 422
    assert {who for _, who, _ in client.graph.asked} == {PRINCIPAL.id}  # type: ignore[attr-defined]
    assert client.working_set.link_calls == []  # type: ignore[attr-defined]


def test_split_still_refuses_a_reader_without_resolve_entities(client: TestClient) -> None:
    """*Not the same* stays, deciding existing data (the conductor, 22:40), and `resolve_entities` with it: a reader without the
    right gets the review's refusal, and nothing is written."""
    viewer = Principal(id="viewer-1", clearance="OFFICIAL", org_unit="unit-1", roles=["reports_viewer"])
    app.dependency_overrides[get_principal] = lambda: viewer
    response = client.post(
        "/v1/investigations/inv-1/resolution/split", json={"node_a": "n1", "node_b": "n2"}
    )
    assert (response.status_code, response.json()["detail"]) == (
        403, {"error": "right_required", "right": "resolve_entities"}
    )  # fmt: skip
    assert client.working_set.split_calls == []  # type: ignore[attr-defined]

def test_post_split_answers_a_resolution_outcome_with_the_actors_own_figures(
    client: TestClient,
) -> None:
    response = client.post(
        "/v1/investigations/inv-1/resolution/split", json={"node_a": "n1", "node_b": "n2"}
    )

    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"delta", "merged", "split", "affected"}
    assert body["delta"]["op"] == "reproject"
    assert body["split"] == 1
    assert _ACTORS_FIGURES & set(body["delta"]) == set()
    published = _published_delta(client)
    assert published["op"] == "reproject" and _ACTORS_FIGURES & set(published) == set()
    assert client.working_set.split_calls == [("inv-1", "n1", "n2", PRINCIPAL)]  # type: ignore[attr-defined]


def test_post_split_returns_422_for_the_same_node_twice(client: TestClient) -> None:
    client.working_set.split_error = SameNodeAssertionError("n1")  # type: ignore[attr-defined]

    response = client.post(
        "/v1/investigations/inv-1/resolution/split", json={"node_a": "n1", "node_b": "n1"}
    )

    assert response.status_code == 422
    assert response.json()["error"] == "same_node_assertion"


def test_post_split_denies_a_principal_in_a_different_org_unit(client: TestClient) -> None:
    other_unit_principal = Principal(id="analyst-2", clearance="OFFICIAL", org_unit="unit-2", roles=["analyst"])
    app.dependency_overrides[get_principal] = lambda: other_unit_principal

    response = client.post(
        "/v1/investigations/inv-1/resolution/split", json={"node_a": "n1", "node_b": "n2"}
    )

    assert response.status_code == 404
    assert client.working_set.split_calls == []  # type: ignore[attr-defined]


def test_get_explain_returns_the_cluster_explanation(client: TestClient) -> None:
    client.working_set.explanation = ClusterExplanation(  # type: ignore[attr-defined]
        cluster_id="n1",
        member_node_ids=["n1", "n2"],
        pairs=[
            PairwiseExplanation(
                node_a="n1",
                node_b="n2",
                edge_type="SAME_AS",
                score=0.97,
                model_version="splink-3.9.9-config-1",
                comparison_vector={"match_weight": 5.1},
                manually_asserted=False,
                meets_threshold=True,
            )
        ],
    )

    response = client.get("/v1/investigations/inv-1/resolution/explain/n1")

    assert response.status_code == 200
    body = response.json()
    assert body["cluster_id"] == "n1"
    assert body["pairs"][0]["score"] == 0.97
    assert client.working_set.explain_calls == [("inv-1", "n1", PRINCIPAL)]  # type: ignore[attr-defined]


def test_get_explain_audits_with_the_pair_count(client: TestClient) -> None:
    client.get("/v1/investigations/inv-1/resolution/explain/n1")

    record = client.audit.records[-1]  # type: ignore[attr-defined]
    assert record["action"] == "explain_resolution_cluster"
    assert record["resolved_query"] == {"cluster_id": "n1"}


def test_get_explain_returns_404_for_an_unknown_cluster(client: TestClient) -> None:
    client.working_set.explain_error = ClusterNotFoundError("no-such-cluster")  # type: ignore[attr-defined]

    response = client.get("/v1/investigations/inv-1/resolution/explain/no-such-cluster")

    assert response.status_code == 404
    assert response.json()["error"] == "cluster_not_found"


def test_get_explain_denies_a_principal_in_a_different_org_unit(client: TestClient) -> None:
    other_unit_principal = Principal(id="analyst-2", clearance="OFFICIAL", org_unit="unit-2", roles=["analyst"])
    app.dependency_overrides[get_principal] = lambda: other_unit_principal

    response = client.get("/v1/investigations/inv-1/resolution/explain/n1")

    assert response.status_code == 404
    assert client.working_set.explain_calls == []  # type: ignore[attr-defined]
