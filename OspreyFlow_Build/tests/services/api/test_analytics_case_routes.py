"""The timeline's reads are case reads (ADR-084 Amendment 2, ADR-052 §8).

The analytics routes carry their case in the request body (`EventFilter.investigation_scope`)
rather than the path, and until this change they checked no case level at all: any signed-in
account could ask for any case's histogram, and only the per-event handling filter stood between
it and the counts. They now take the same gate as every case route, at Viewer, and on a branch
they widen the read to the visible parents' events on the links the branch holds.

What a mistake here would do, and the case that catches it:

- a timeline read of a case the account has no level on would reveal its event counts
  (`test_a_case_the_account_cannot_see_answers_not_found_and_reads_nothing`);
- a case counting another case's events (`test_a_case_made_from_another_reads_its_own_events_alone`;
  ADR-144 Amendment 1, which ended ADR-084 Amendment 2's inheritance);
- a request body could name another case's events into a read through `inherited`
  (`test_an_inherited_sent_by_the_caller_is_discarded`).

The adapter's own handling of `inherited` is the conformance suite's to prove.
"""

from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient
from services.api.app import (
    app,
    get_analytics,
    get_audit,
    get_graph,
    get_investigations,
    get_principal,
    get_working_set,
)

from schemas.analytics import (
    EventListResult,
    FirstSeenResult,
    Histogram,
    HistogramBucketing,
    NearIncidentsResult,
    SeenTogetherResult,
)
from schemas.domain import Principal

from .test_link_events import _Cases
from .working_set.test_visible_link import edge, node

ANALYST = Principal(id="analyst-1", clearance="OFFICIAL", org_unit="unit-1", roles=["analyst"])

FILTER = {"investigation_scope": "branch-1"}
BODIES: dict[str, dict[str, Any]] = {
    "/v1/analytics/histogram": {"filter": FILTER, "interval_seconds": 3600},
    "/v1/analytics/cross-filter": {
        "filter": FILTER,
        "dimensions": [{"name": "t", "bucketing": "fixed_interval", "interval_seconds": 3600}],
    },
    "/v1/analytics/first-seen": {"filter": FILTER},
    "/v1/analytics/geobins": {"filter": FILTER, "precision": 4},
    "/v1/analytics/sightings": {"filter": FILTER},
    # 0.7.5 piece 6 (R30): two filters, each gated and each read as its case's own events.
    "/v1/analytics/near-incidents": {
        "incidents": FILTER,
        "sightings": FILTER,
        "boundary": [{"lat": 0, "lon": 0}, {"lat": 0, "lon": 1}, {"lat": 1, "lon": 1}],
    },
    "/v1/analytics/seen-together": {"sightings": FILTER, "subjects": ["a", "b"]},
    # FC6 (R100): the timeline's list of events, a page with the total (ADR-089's `list_events`).
    "/v1/analytics/events": {"filter": FILTER, "limit": 50},
}


class _Analytics:
    def __init__(self) -> None:
        self.filters: list[Any] = []

    async def histogram(self, req: Any, principal: Principal) -> Histogram:
        self.filters.append(req.filter)
        return Histogram(bucketing=HistogramBucketing.FIXED_INTERVAL, buckets=[], total=0)

    async def cross_filter(self, req: Any, principal: Principal) -> dict[str, Histogram]:
        self.filters.append(req.filter)
        return {}

    async def first_seen(self, req: Any, principal: Principal) -> FirstSeenResult:
        self.filters.append(req.filter)
        return FirstSeenResult()

    async def geo_bins(self, req: Any, principal: Principal) -> list[Any]:
        self.filters.append(req.filter)
        return []

    async def list_sightings(self, req: Any, principal: Principal) -> list[Any]:
        self.filters.append(req.filter)
        return []

    async def near_incidents(self, req: Any, principal: Principal) -> NearIncidentsResult:
        self.filters.extend([req.incidents, req.sightings])
        return NearIncidentsResult(tolerance_minutes=req.tolerance_minutes, incidents=0, total=0)

    async def list_events(self, req: Any, principal: Principal) -> EventListResult:
        self.filters.append(req.filter)
        return EventListResult(total=0)

    async def seen_together(self, req: Any, principal: Principal) -> SeenTogetherResult:
        self.filters.append(req.sightings)
        return SeenTogetherResult(
            tolerance_minutes=req.tolerance_minutes, subjects=req.subjects, total=0
        )


class _WorkingSet:
    async def current_membership(self, investigation_id: str) -> tuple[list[Any], list[Any]]:
        if investigation_id == "branch-1":
            return [node("a"), node("b")], [edge("e1", "a", "b"), edge("e2", "b", "a")]
        return [], []


class _Audit:
    def __init__(self) -> None:
        self.records: list[dict[str, object]] = []

    async def record(self, **kwargs: object) -> None:
        self.records.append(kwargs)


@pytest.fixture
def client() -> Any:
    analytics = _Analytics()
    audit = _Audit()
    cases = _Cases({"inv-1", "branch-1"})
    app.dependency_overrides[get_principal] = lambda: ANALYST
    app.dependency_overrides[get_analytics] = lambda: analytics
    app.dependency_overrides[get_audit] = lambda: audit
    app.dependency_overrides[get_investigations] = lambda: cases
    app.dependency_overrides[get_working_set] = lambda: _WorkingSet()
    # The events route names each end from the graph (FC6 part 2); this fake store answers no event.
    app.dependency_overrides[get_graph] = lambda: None
    test_client = TestClient(app)
    test_client.analytics = analytics  # type: ignore[attr-defined]
    test_client.audit = audit  # type: ignore[attr-defined]
    test_client.cases = cases  # type: ignore[attr-defined]
    yield test_client
    app.dependency_overrides.clear()


@pytest.mark.parametrize("route", sorted(BODIES))
def test_a_case_the_account_cannot_see_answers_not_found_and_reads_nothing(
    client: Any, route: str
) -> None:
    hidden = {"investigation_scope": "another-units-case"}
    body = {key: hidden if value is FILTER else value for key, value in BODIES[route].items()}
    response = client.post(route, json=body)
    assert response.status_code == 404
    assert client.analytics.filters == []
    assert any(r["action"] == "access_denied" for r in client.audit.records)


@pytest.mark.parametrize("route", sorted(BODIES))
def test_a_case_made_from_another_reads_its_own_events_alone(client: Any, route: str) -> None:
    """ADR-144 Amendment 1: no case counts another's events, even one it was made from before
    L3.2 and whose events the account may see."""
    response = client.post(route, json=BODIES[route])
    assert response.status_code == 200, response.text
    assert client.analytics.filters, "no filter reached the store"
    for sent in client.analytics.filters:
        assert sent.investigation_scope == "branch-1"
        assert sent.inherited is None


def test_a_case_that_is_not_a_branch_reads_its_own_events_only(client: Any) -> None:
    body = {**BODIES["/v1/analytics/histogram"], "filter": {"investigation_scope": "inv-1"}}
    assert client.post("/v1/analytics/histogram", json=body).status_code == 200
    (sent,) = client.analytics.filters
    assert sent.inherited is None


def test_a_branch_whose_parent_the_account_cannot_see_reads_its_own_events_only(
    client: Any,
) -> None:
    client.cases.visible = {"branch-1"}
    assert (
        client.post("/v1/analytics/histogram", json=BODIES["/v1/analytics/histogram"]).status_code
        == 200
    )
    (sent,) = client.analytics.filters
    assert sent.inherited is None


def test_an_inherited_sent_by_the_caller_is_discarded(client: Any) -> None:
    body = {
        **BODIES["/v1/analytics/histogram"],
        "filter": {
            "investigation_scope": "inv-1",
            "inherited": {"scopes": ["another-units-case"], "edge_ids": ["e1"]},
        },
    }
    assert client.post("/v1/analytics/histogram", json=body).status_code == 200
    (sent,) = client.analytics.filters
    assert sent.inherited is None
