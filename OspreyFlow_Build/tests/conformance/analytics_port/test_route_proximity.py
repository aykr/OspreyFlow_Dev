"""`POST /v1/analytics/near-incidents` and `POST /v1/analytics/seen-together` at the route, with
one store: the real analytics adapter (the owner's rulings R16 and R30 of 2 and 3 December 2026: a
new Conduit read path gets its access-control test at the route with one store container, in the
same batch as the route).

Here, in the `AnalyticsPort` suite's own folder, so it runs over every registered adapter: DuckDB
everywhere, and ClickHouse in CI's `conformance (stores)` job, which runs this whole folder against
its ClickHouse service. The app is driven through `httpx`'s ASGI transport in the test's own event
loop, so the store's async client is used in the loop that made it.

What a mistake here would do, and the case that catches it:

- the route reading as someone other than the person, so a read or an incident they may not see is
  matched, named, counted or used to rank (`test_the_route_reads_as_the_person`);
- a reader cleared for the incident log but not for the number-plate reads shown a read (the data
  design, section 6) (`test_a_reader_cleared_for_the_incidents_but_not_the_reads`);
- a case the person holds no level on answered, or read at all
  (`test_a_case_the_person_cannot_see_answers_not_found_and_reads_nothing`);
- another case's events pulled in through `inherited` (`test_an_inherited_sent_is_discarded`);
- a read not audited as the other analytics reads are (`test_each_read_is_audited`);
- a part answer past the bound, or a 500 (`test_past_the_bound_the_route_refuses_in_words`).

- a vehicle, person, camera or incident item the person may not see *as an item*, reached through a
  read or an incident they may see, counted, ranked, timed, paired or counted toward the bound
  (security fix A1, ADR-010 Amendment 3; S2): the cases at the end of this file, asked of the
  routes as they ship.
- an incident the person may not see (marked SECRET, or at a SECRET place) counted toward near's
  incidents limit, so the route refuses, or refuses with a `would_be` moved, where a store without
  it answers (the S2 review's W1:
  `test_a_hidden_incident_adds_nothing_to_near_count_or_toward_its_limit_at_the_route`).
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest
from services.api.app import (
    app,
    get_analytics,
    get_audit,
    get_investigations,
    get_principal,
    get_working_set,
)

from adapters.analytics_duckdb import proximity
from schemas.analytics import EventRecord
from schemas.domain import Principal
from tests.conformance.analytics_port.test_suite import _event
from tests.conformance.registry import ANALYTICS_PORT_ADAPTERS, AnalyticsAdapterFactory
from tests.services.api.test_link_events import _Cases

pytestmark = pytest.mark.parametrize("factory", ANALYTICS_PORT_ADAPTERS, ids=str)

CASE = "inv-1"
ANALYST = Principal(id="analyst-1", clearance="OFFICIAL", org_unit="unit-1", roles=["analyst"])
CLEARED = Principal(id="analyst-2", clearance="SECRET", org_unit="unit-1", roles=["analyst"])
NEAR, TOGETHER = "/v1/analytics/near-incidents", "/v1/analytics/seen-together"
#: Sunday 8 March 2026, 07:48 UTC; arbitrary coordinates, no real place meant.
T0 = datetime(2026, 3, 8, 7, 48, tzinfo=UTC)
SQUARE = [
    {"lat": 10.0, "lon": 20.0},
    {"lat": 10.0, "lon": 20.1},
    {"lat": 10.1, "lon": 20.1},
    {"lat": 10.1, "lon": 20.0},
]


def _incident(at: datetime, node: str, **kwargs: Any) -> EventRecord:
    return _event(
        occurred_at=at, edge_type="occurred_at", source_id=node, target_id="yard-04",
        edge_id=f"occ-{node}", investigation_scope=CASE, **kwargs,
    )  # fmt: skip


def _read(subject: str, at: datetime, **kwargs: Any) -> EventRecord:
    return _event(
        occurred_at=at, edge_type="present_at", source_id=subject, target_id="cam-east",
        lat=10.05, lon=20.05, edge_id=f"pa-{subject}", investigation_scope=CASE, **kwargs,
    )  # fmt: skip


def _near_body(case: str = CASE, **changes: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "incidents": {"investigation_scope": case, "edge_types": ["occurred_at"]},
        "sightings": {"investigation_scope": case, "edge_types": ["present_at"]},
        "boundary": SQUARE,
    }
    body.update(changes)
    return body


def _together_body(case: str = CASE, **changes: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "sightings": {"investigation_scope": case, "edge_types": ["present_at"]},
        "subjects": ["van", "pickup"],
    }
    body.update(changes)
    return body


class _Audit:
    def __init__(self) -> None:
        self.records: list[dict[str, Any]] = []

    async def record(self, **kwargs: Any) -> None:
        self.records.append(kwargs)


class _WorkingSet:
    async def current_membership(self, investigation_id: str) -> tuple[list[Any], list[Any]]:
        return [], []


class _Counting:
    """The real adapter, with a count of the reads asked of it, so "reads nothing" is observed."""

    def __init__(self, adapter: Any) -> None:
        self._adapter, self.asked = adapter, 0

    async def near_incidents(self, req: Any, principal: Principal) -> Any:
        self.asked += 1
        return await self._adapter.near_incidents(req, principal)

    async def seen_together(self, req: Any, principal: Principal) -> Any:
        self.asked += 1
        return await self._adapter.seen_together(req, principal)


@asynccontextmanager
async def _route(
    factory: AnalyticsAdapterFactory,
    events: list[EventRecord],
    principal: Principal = ANALYST,
) -> AsyncIterator[tuple[httpx.AsyncClient, _Audit, _Counting]]:
    audit = _Audit()
    async with factory.context(events) as adapter:
        counting = _Counting(adapter)
        app.dependency_overrides[get_principal] = lambda: principal
        app.dependency_overrides[get_analytics] = lambda: counting
        app.dependency_overrides[get_audit] = lambda: audit
        app.dependency_overrides[get_investigations] = lambda: _Cases({CASE})
        app.dependency_overrides[get_working_set] = lambda: _WorkingSet()
        try:
            transport = httpx.ASGITransport(app=app)
            async with httpx.AsyncClient(transport=transport, base_url="http://conduit") as client:
                yield client, audit, counting
        finally:
            app.dependency_overrides.clear()


async def _post(
    factory: AnalyticsAdapterFactory,
    events: list[EventRecord],
    route: str,
    body: dict[str, Any],
    principal: Principal = ANALYST,
) -> httpx.Response:
    async with _route(factory, events, principal) as (client, _, _):
        return await client.post(route, json=body)


def _story() -> list[EventRecord]:
    day2 = T0 + timedelta(days=7)
    return [
        _incident(T0, "inc-1"),
        _incident(day2, "inc-2"),
        _read("van", T0 - timedelta(minutes=4)),
        _read("van", day2 + timedelta(minutes=3)),
        _read("pickup", T0 + timedelta(minutes=2)),
    ]


async def test_the_route_reads_as_the_person(factory: AnalyticsAdapterFactory) -> None:
    """A hidden read that would put a hidden car at the top, a hidden incident that would add to the
    van, and a hidden read that would pair the two subjects again: the person's answer is the
    answer over a store without them, on both routes. The cleared reader's is not."""
    story = _story()
    day3 = T0 + timedelta(days=14)
    hidden = [
        _read("hidden-car", T0, classification="SECRET"),
        _read("hidden-car", T0 + timedelta(days=7), classification="SECRET"),
        _incident(day3, "inc-hidden", classification="SECRET"),
        _read("van", day3),
        _read("pickup", T0 - timedelta(minutes=3), classification="SECRET"),
    ]
    without = [hidden[3]]  # the one visible read among them, near only the hidden incident
    for route, body in ((NEAR, _near_body()), (TOGETHER, _together_body())):
        seen = await _post(factory, [*story, *hidden], route, body)
        alone = await _post(factory, [*story, *without], route, body)
        assert seen.status_code == 200, seen.text
        assert seen.json() == alone.json()
        cleared = await _post(factory, [*story, *hidden], route, body, principal=CLEARED)
        assert cleared.json() != seen.json()
    near = (await _post(factory, [*story, *hidden], NEAR, _near_body())).json()
    assert near["state"] == "inferred" and near["tolerance_minutes"] == 15
    assert near["incidents"] == 2
    assert [(s["node_id"], s["incidents"], s["days"]) for s in near["subjects"]] == [
        ("van", 2, 2),
        ("pickup", 1, 1),
    ]
    assert "hidden-car" not in str(near) and "inc-hidden" not in str(near)
    together = (await _post(factory, [*story, *hidden], TOGETHER, _together_body())).json()
    assert together["total"] == 1 and together["state"] == "inferred"


async def test_a_reader_cleared_for_the_incidents_but_not_the_reads(
    factory: AnalyticsAdapterFactory,
) -> None:
    """The data design's section 6: reads marked higher than the incident log."""
    events = [
        _incident(T0, "inc-1"),
        _incident(T0 + timedelta(days=7), "inc-2"),
        _read("van", T0, classification="SECRET"),
        _read("pickup", T0 + timedelta(minutes=1), classification="SECRET"),
    ]
    near = (await _post(factory, events, NEAR, _near_body())).json()
    assert (near["incidents"], near["total"], near["subjects"]) == (2, 0, [])
    together = (await _post(factory, events, TOGETHER, _together_body())).json()
    assert (together["total"], together["together"]) == (0, [])
    cleared = (await _post(factory, events, NEAR, _near_body(), principal=CLEARED)).json()
    assert cleared["total"] == 2


@pytest.mark.parametrize("route", [NEAR, TOGETHER])
async def test_a_case_the_person_cannot_see_answers_not_found_and_reads_nothing(
    factory: AnalyticsAdapterFactory, route: str
) -> None:
    """`branch-1` exists, holds events in the store, and the person holds no level on it: it answers
    exactly as a case that does not exist, reads nothing, and is audited as a refusal."""

    def body(case: str) -> dict[str, Any]:
        return _near_body(case) if route == NEAR else _together_body(case)

    in_the_hidden_case = [
        _event(occurred_at=T0, edge_type="occurred_at", source_id="inc-h", target_id="yard",
               edge_id="occ-h", investigation_scope="branch-1"),
        _event(occurred_at=T0, edge_type="present_at", source_id="van", target_id="cam-east",
               lat=10.05, lon=20.05, edge_id="pa-h", investigation_scope="branch-1"),
        _event(occurred_at=T0, edge_type="present_at", source_id="pickup", target_id="cam-east",
               lat=10.05, lon=20.05, edge_id="pa-h2", investigation_scope="branch-1"),
    ]  # fmt: skip
    answers = []
    for case in ("branch-1", "no-such-case"):
        async with _route(factory, [*_story(), *in_the_hidden_case]) as (client, audit, counting):
            response = await client.post(route, json=body(case))
        assert response.status_code == 404
        assert counting.asked == 0
        assert [r["action"] for r in audit.records] == ["access_denied"]
        answers.append(response.json())
    assert answers[0] == answers[1]


@pytest.mark.parametrize("route", [NEAR, TOGETHER])
async def test_an_inherited_sent_is_discarded(factory: AnalyticsAdapterFactory, route: str) -> None:
    """ADR-144 Amendment 1: a case reads its own events alone, whatever `inherited` is sent."""
    other = [
        _event(
            occurred_at=T0, edge_type="present_at", source_id="van", target_id="cam-east",
            lat=10.05, lon=20.05, edge_id="pa-other", investigation_scope="other-case",
        ),
        _event(
            occurred_at=T0, edge_type="present_at", source_id="pickup", target_id="cam-east",
            lat=10.05, lon=20.05, edge_id="pa-other-2", investigation_scope="other-case",
        ),
    ]  # fmt: skip
    inherited = {"scopes": ["other-case"], "edge_ids": ["pa-other", "pa-other-2"]}
    other.append(
        _event(
            occurred_at=T0, edge_type="occurred_at", source_id="inc-other", target_id="yard",
            edge_id="occ-other", investigation_scope="other-case",
        )
    )  # fmt: skip
    inherited["edge_ids"].append("occ-other")
    events = [*other, _read("bike", T0)]
    base = _near_body() if route == NEAR else _together_body()
    sent = {key: dict(value) if isinstance(value, dict) else value for key, value in base.items()}
    for key in ("incidents", "sightings"):
        if key in sent:
            sent[key]["inherited"] = inherited
    response = await _post(factory, events, route, sent)
    assert response.status_code == 200, response.text
    assert response.json()["total"] == 0
    if route == NEAR:  # the other case's incident is not one of this case's
        assert response.json()["incidents"] == 0


@pytest.mark.parametrize("route", [NEAR, TOGETHER])
async def test_each_read_is_audited(factory: AnalyticsAdapterFactory, route: str) -> None:
    body = _near_body() if route == NEAR else _together_body()
    async with _route(factory, _story()) as (client, audit, _):
        response = await client.post(route, json=body)
    assert response.status_code == 200
    (record,) = audit.records
    action = "analytics_near_incidents" if route == NEAR else "analytics_seen_together"
    assert record["action"] == action
    assert record["investigation_id"] == CASE
    assert record["principal"] == ANALYST
    assert record["resolved_query"]["tolerance_minutes"] == 15
    assert record["result_cardinality"] == response.json()["total"]


async def test_the_tolerance_sent_is_the_one_used_and_echoed(
    factory: AnalyticsAdapterFactory,
) -> None:
    events = [_incident(T0, "inc-1"), _read("van", T0 - timedelta(minutes=20))]
    default = (await _post(factory, events, NEAR, _near_body())).json()
    assert (default["tolerance_minutes"], default["total"]) == (15, 0)
    wider = (await _post(factory, events, NEAR, _near_body(tolerance_minutes=25))).json()
    assert (wider["tolerance_minutes"], wider["total"]) == (25, 1)


async def test_past_the_bound_the_route_refuses_in_words(
    factory: AnalyticsAdapterFactory, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(proximity, "MAX_SIGHTINGS", 2)
    response = await _post(factory, _story(), NEAR, _near_body())
    assert response.status_code == 409
    assert response.json() == {
        "error": "limit_exceeded",
        "cap_kind": "sightings",
        "cap": 2,
        "would_be": 3,
        "options": [
            "narrow_the_window",
            "draw_a_smaller_boundary",
            "choose_fewer_incidents",
        ],
    }


async def test_seen_together_past_the_bound_offers_only_the_window(
    factory: AnalyticsAdapterFactory, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(proximity, "MAX_SIGHTINGS", 2)
    response = await _post(factory, _story(), TOGETHER, _together_body())
    assert response.status_code == 409
    assert response.json() == {
        "error": "limit_exceeded",
        "cap_kind": "sightings",
        "cap": 2,
        "would_be": 3,
        "options": ["narrow_the_window"],
    }


@pytest.mark.parametrize(
    "route,body",
    [
        (NEAR, _near_body(boundary=SQUARE[:2])),
        (NEAR, _near_body(tolerance_minutes=0)),
        (NEAR, {**_near_body(), "sightings": {"investigation_scope": "inv-2"}}),
        (TOGETHER, _together_body(subjects=["van"])),
        (
            TOGETHER,
            _together_body(sightings={"investigation_scope": CASE, "node_ids": ["x"]}),
        ),
    ],
    ids=["two-corners", "no-tolerance", "two-cases", "one-subject", "node-ids"],
)
async def test_a_malformed_question_is_refused_before_a_read(
    factory: AnalyticsAdapterFactory, route: str, body: dict[str, Any]
) -> None:
    async with _route(factory, _story()) as (client, _, counting):
        response = await client.post(route, json=body)
    assert response.status_code == 422
    assert counting.asked == 0


# --- S2 (security list row S2; R47): an end the person may not see, at the route, the routes on -----------------
#
# Security fix A1 (ADR-010 Amendment 3): an event is read only by a person who may read its own marking and both its
# ends'. Here the read or the incident is OFFICIAL, and one of its ends (the subject, the camera, the incident item or
# its place) is SECRET in the graph store, given through the conformance seam (`ends=`). Asked as the routes really
# receive it, with the routes as they ship: no switch overridden, so these answer only once A1 turns them on. A hidden
# end never changes a count, a time apart, a position, a ranking or a "seen together" pair: the answer equals the one
# over a store without the events naming it. The SECRET reader's answer differs, so no case is vacuous.


def _secret() -> Any:
    from schemas.domain import Handling

    return Handling(classification="SECRET", handling_code="P", owning_unit="unit-1", originator="unit-1")


@asynccontextmanager
async def _as_shipped(
    factory: AnalyticsAdapterFactory, events: list[EventRecord], ends: dict[str, Any], principal: Principal
) -> AsyncIterator[httpx.AsyncClient]:
    async with factory.context(events, ends=ends) as adapter:
        app.dependency_overrides[get_principal] = lambda: principal
        app.dependency_overrides[get_analytics] = lambda: adapter
        app.dependency_overrides[get_audit] = lambda: _Audit()
        app.dependency_overrides[get_investigations] = lambda: _Cases({CASE})
        app.dependency_overrides[get_working_set] = lambda: _WorkingSet()
        try:
            transport = httpx.ASGITransport(app=app)
            async with httpx.AsyncClient(transport=transport, base_url="http://conduit") as client:
                yield client
        finally:
            app.dependency_overrides.clear()


async def _shipped(
    factory: AnalyticsAdapterFactory, events: list[EventRecord], route: str, body: dict[str, Any],
    ends: dict[str, Any] | None = None, principal: Principal = ANALYST,
) -> tuple[int, Any]:  # fmt: skip
    async with _as_shipped(factory, events, ends or {}, principal) as client:
        response = await client.post(route, json=body)
    return response.status_code, response.json()


def _at(camera: str, subject: str, at: datetime, edge: str, lat: float = 10.05, lon: float = 20.05) -> EventRecord:
    return _event(
        occurred_at=at, edge_type="present_at", source_id=subject, target_id=camera, lat=lat, lon=lon,
        edge_id=edge, investigation_scope=CASE,
    )  # fmt: skip


def _hidden_end_story(end: str) -> tuple[list[EventRecord], str]:
    """OFFICIAL events naming one SECRET end, by the end hidden. Each would change the near answer if counted: a
    hidden car at the top; the van's nearest read moved nearer, to another position; a third incident for the van."""
    day3 = T0 + timedelta(days=14)
    if end == "subject":
        return [_at("cam-east", "car-secret", T0, "pa-cs1"), _at("cam-east", "car-secret", T0 + timedelta(days=7),
                "pa-cs2"), _at("cam-east", "car-secret", T0 + timedelta(minutes=1), "pa-cs3")], "car-secret"  # fmt: skip
    if end == "camera":
        return [_at("cam-secret", "van", T0 - timedelta(minutes=1), "pa-vs", lat=10.09, lon=20.09)], "cam-secret"
    if end == "incident item":
        return [_incident(day3, "inc-secret"), _at("cam-east", "van", day3, "pa-v3")], "inc-secret"
    return [_event(occurred_at=day3, edge_type="occurred_at", source_id="inc-3", target_id="yard-secret",
                   edge_id="occ-3", investigation_scope=CASE), _at("cam-east", "van", day3, "pa-v3")], "yard-secret"


ENDS_HIDDEN = ["subject", "camera", "incident item", "incident place"]


@pytest.mark.parametrize("end", ENDS_HIDDEN)
async def test_near_counts_ranks_and_times_no_read_or_incident_by_an_end_the_person_cannot_see(
    factory: AnalyticsAdapterFactory, end: str
) -> None:
    """Red while the route is off (501). With the event predicate cut back to the event's own marking, red for the
    leak itself: the hidden car ranked first, the van's match moved nearer, or a third incident counted."""
    hidden, node = _hidden_end_story(end)
    story = _story()
    without = await _shipped(factory, story, NEAR, _near_body())
    with_it = await _shipped(factory, [*story, *hidden], NEAR, _near_body(), ends={node: _secret()})
    assert without[0] == 200, without
    assert with_it == without
    assert node not in str(with_it[1])
    assert [(s["node_id"], s["incidents"], s["days"]) for s in with_it[1]["subjects"]] == [("van", 2, 2), ("pickup", 1, 1)]
    cleared = await _shipped(factory, [*story, *hidden], NEAR, _near_body(), ends={node: _secret()}, principal=CLEARED)
    assert cleared != without


async def test_an_end_not_known_is_read_by_no_one_at_the_near_route(factory: AnalyticsAdapterFactory) -> None:
    """Fail closed (decision 3): an end whose marking is not known is read by no one, the most cleared included."""
    hidden, node = _hidden_end_story("subject")
    story = _story()
    for principal in (ANALYST, CLEARED):
        without = await _shipped(factory, story, NEAR, _near_body(), principal=principal)
        with_it = await _shipped(factory, [*story, *hidden], NEAR, _near_body(), ends={node: None}, principal=principal)
        assert without[0] == 200, without
        assert with_it == without


@pytest.mark.parametrize("end", ["camera", "subject"])
async def test_seen_together_pairs_no_read_by_an_end_the_person_cannot_see(
    factory: AnalyticsAdapterFactory, end: str
) -> None:
    """The van and the pickup at a SECRET camera, two minutes apart: no pair, and the total is unchanged. With the
    pickup itself SECRET, naming it answers exactly as naming a subject no store holds."""
    story = _story()
    if end == "camera":
        hidden = [_at("cam-secret", "van", T0 + timedelta(days=1), "pa-x1"),
                  _at("cam-secret", "pickup", T0 + timedelta(days=1, minutes=2), "pa-x2")]  # fmt: skip
        without = await _shipped(factory, story, TOGETHER, _together_body())
        with_it = await _shipped(factory, [*story, *hidden], TOGETHER, _together_body(), ends={"cam-secret": _secret()})
        assert without[0] == 200, without
        assert with_it == without and with_it[1]["total"] == 1
        cleared = await _shipped(factory, [*story, *hidden], TOGETHER, _together_body(),
                                 ends={"cam-secret": _secret()}, principal=CLEARED)  # fmt: skip
        assert cleared[1]["total"] == 2
        return
    named = await _shipped(factory, story, TOGETHER, _together_body(), ends={"pickup": _secret()})
    nowhere = await _shipped(factory, story, TOGETHER, _together_body(subjects=["van", "pickup-nowhere"]))
    assert named[0] == nowhere[0] == 200, (named, nowhere)
    assert {k: v for k, v in named[1].items() if k != "subjects"} == {
        k: v for k, v in nowhere[1].items() if k != "subjects"
    }
    assert named[1]["total"] == 0
    cleared = await _shipped(factory, story, TOGETHER, _together_body(), ends={"pickup": _secret()}, principal=CLEARED)
    assert cleared[1]["total"] == 1


async def test_a_read_by_a_hidden_end_moves_no_bound_at_the_route(
    factory: AnalyticsAdapterFactory, monkeypatch: pytest.MonkeyPatch
) -> None:
    """At the bound, reads at a SECRET camera are not counted toward it: answered as without them, never refused
    (a refusal's count that moved with what is hidden would tell the person it is there)."""
    monkeypatch.setattr(proximity, "MAX_SIGHTINGS", 3)
    story = _story()
    hidden = [_at("cam-secret", "van", T0, "pa-b1"), _at("cam-secret", "bike", T0, "pa-b2")]
    without = await _shipped(factory, story, NEAR, _near_body())
    with_it = await _shipped(factory, [*story, *hidden], NEAR, _near_body(), ends={"cam-secret": _secret()})
    assert without[0] == 200, without
    assert with_it == without


def _page_near_body() -> dict[str, Any]:
    """Batch 7's `nearRequest` exactly (`batch7Near.ts`), with a window: the incidents in it, the reads in it widened
    by the tolerance either side, the page's tolerance, `min_incidents` 1, and its own page of 50."""
    start, end = T0 - timedelta(days=1), T0 + timedelta(days=8)
    def iso(moment: datetime) -> str:
        return moment.strftime("%Y-%m-%dT%H:%M:%SZ")  # `intervalOf`'s shape, to the second

    return {
        "incidents": {"investigation_scope": CASE, "edge_types": ["occurred_at"],
                      "window": {"valid_from": iso(start), "valid_to": iso(end)}},
        "sightings": {"investigation_scope": CASE, "edge_types": ["present_at"],
                      "window": {"valid_from": iso(start - timedelta(minutes=15)),
                                 "valid_to": iso(end + timedelta(minutes=15))}},
        "boundary": SQUARE, "tolerance_minutes": 15, "min_incidents": 1, "offset": 0, "limit": 50,
    }  # fmt: skip


async def _shipped_bytes(
    factory: AnalyticsAdapterFactory, events: list[EventRecord], body: dict[str, Any],
    ends: dict[str, Any] | None = None, principal: Principal = ANALYST,
) -> tuple[int, bytes]:  # fmt: skip
    async with _as_shipped(factory, events, ends or {}, principal) as client:
        response = await client.post(NEAR, json=body)
    return response.status_code, response.content


#: An incident the person may not see, inside the window and the boundary's day: marked SECRET itself (the review's
#: SECRET-marked incident, W1), or OFFICIAL at a SECRET place (an end, A1).
HIDDEN_INCIDENTS = {
    "marked SECRET": (_incident(T0 + timedelta(days=3), "inc-secret", classification="SECRET"), {}),
    "at a SECRET place": (
        _event(occurred_at=T0 + timedelta(days=3), edge_type="occurred_at", source_id="inc-3",
               target_id="yard-secret", edge_id="occ-3", investigation_scope=CASE),
        {"yard-secret": _secret()},
    ),
}  # fmt: skip


@pytest.mark.parametrize("hidden", list(HIDDEN_INCIDENTS), ids=list(HIDDEN_INCIDENTS))
async def test_a_hidden_incident_adds_nothing_to_near_count_or_toward_its_limit_at_the_route(
    factory: AnalyticsAdapterFactory, monkeypatch: pytest.MonkeyPatch, hidden: str
) -> None:
    """W1 of the S2 review: an incident the person may not see adds nothing to near's incidents count nor toward its
    limit (rule 3). At the bound the answer is the one over a store without it, byte for byte, never refused; past the
    bound the refusal is that store's, byte for byte, its `would_be` not moved. The SECRET reader's is refused at the
    bound, so the case is not vacuous. Red with the incidents' count built without the access rule (review plant 4)."""
    incident, ends = HIDDEN_INCIDENTS[hidden]
    story, body = _story(), _page_near_body()
    monkeypatch.setattr(proximity, "MAX_INCIDENTS", 2)  # the story's own two incidents: at the bound
    without = await _shipped_bytes(factory, story, body)
    with_it = await _shipped_bytes(factory, [*story, incident], body, ends=ends)
    assert without[0] == 200, without
    assert with_it == without
    cleared = await _shipped_bytes(factory, [*story, incident], body, ends=ends, principal=CLEARED)
    assert cleared[0] == 409 and b'"would_be":3' in cleared[1], cleared
    monkeypatch.setattr(proximity, "MAX_INCIDENTS", 1)  # past the bound: refused, as without it
    without = await _shipped_bytes(factory, story, body)
    with_it = await _shipped_bytes(factory, [*story, incident], body, ends=ends)
    assert without[0] == 409 and b'"would_be":2' in without[1], without
    assert with_it == without


async def test_seen_together_as_the_trail_asks_pairs_nothing_by_a_hidden_end(factory: AnalyticsAdapterFactory) -> None:
    """Batch 7's trail asks without `edge_types`, in a window, with its own page (`caseMapTrail.ts`, `togetherOf`), so
    every event whose source is a subject is read, a delivery to a SECRET depot as much as a camera's read. Neither a
    hidden camera nor a hidden depot gives a pair, and the answer equals the one without them."""
    window = {"valid_from": (T0 - timedelta(days=1)).isoformat(), "valid_to": (T0 + timedelta(days=3)).isoformat()}
    body = {"sightings": {"investigation_scope": CASE, "window": window}, "subjects": ["van", "pickup"],
            "tolerance_minutes": 15, "offset": 0, "limit": 50}  # fmt: skip
    story = _story()
    hidden = [
        _at("cam-secret", "van", T0 + timedelta(days=1), "pa-t1"),
        _at("cam-secret", "pickup", T0 + timedelta(days=1, minutes=2), "pa-t2"),
        _event(occurred_at=T0 + timedelta(days=2), edge_type="delivered_to", source_id="van", target_id="depot-secret",
               lat=10.07, lon=20.07, edge_id="dl-1", investigation_scope=CASE),
        _event(occurred_at=T0 + timedelta(days=2, minutes=1), edge_type="delivered_to", source_id="pickup",
               target_id="depot-secret", lat=10.07, lon=20.07, edge_id="dl-2", investigation_scope=CASE),
    ]  # fmt: skip
    ends = {"cam-secret": _secret(), "depot-secret": _secret()}
    without = await _shipped(factory, story, TOGETHER, body)
    with_them = await _shipped(factory, [*story, *hidden], TOGETHER, body, ends=ends)
    assert without[0] == 200, without
    assert with_them == without and with_them[1]["total"] == 1
    cleared = await _shipped(factory, [*story, *hidden], TOGETHER, body, ends=ends, principal=CLEARED)
    assert cleared[1]["total"] == 3
