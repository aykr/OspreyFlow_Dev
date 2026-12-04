"""Who was near and seen together refuse until security fix A1 lands (the owner's ruling R47,
3 December 2026; the "near" review's M1).

Until A1, an event carries no marking for its ends (SE9m), so a read the reader may see would name,
count and pair a vehicle, person, camera or incident item they may not see. The two routes are
therefore off, as the trail (R41) and the map's heat are: a reader holding `investigate` is refused
before any store is read, and the refusal is the same whatever is asked. A1 turns them on in the
change that lands it, with their tests.

What a mistake here would do, and the case that catches it:

- a route answering, so an item above the reader is named, counted or paired
  (`test_a_reader_is_refused_and_no_store_is_read`);
- the refusal telling one request from another: a case that exists from one that does not, or a
  well-formed body from a malformed one (`test_the_refusal_is_the_same_whatever_is_asked`);
- the refusal coming before the right, so a person without `investigate` learns the routes'
  state (`test_without_the_right_the_answer_is_still_the_right_s`).
"""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient
from services.api.app import (
    app,
    get_analytics,
    get_audit,
    get_investigations,
    get_principal,
    get_working_set,
)

from schemas.domain import Principal

ANALYST = Principal(id="analyst-1", clearance="OFFICIAL", org_unit="unit-1", roles=["analyst"])
NO_ROLE = Principal(id="nobody-1", clearance="OFFICIAL", org_unit="unit-1", roles=[])
NEAR, TOGETHER = "/v1/analytics/near-incidents", "/v1/analytics/seen-together"
ROUTES = [NEAR, TOGETHER]
#: The answer while A1 has not landed: no count, no name, nothing of the request.
REFUSED = {"error": "not_available_yet"}
SQUARE = [{"lat": 10.0, "lon": 20.0}, {"lat": 10.0, "lon": 20.1}, {"lat": 10.1, "lon": 20.1}]


def _body(route: str, case: str) -> dict[str, Any]:
    reads = {"investigation_scope": case, "edge_types": ["present_at"]}
    if route == NEAR:
        incidents = {"investigation_scope": case, "edge_types": ["occurred_at"]}
        return {"incidents": incidents, "sightings": reads, "boundary": SQUARE}
    return {"sightings": reads, "subjects": ["van", "pickup"]}


class _Untouchable:
    """Stands for a store: any use of it at all is recorded, so "no store is read" is observed."""

    def __init__(self, name: str, touched: list[str]) -> None:
        self._name, self._touched = name, touched

    def __getattr__(self, attribute: str) -> Any:
        self._touched.append(f"{self._name}.{attribute}")
        raise AssertionError(f"{self._name}.{attribute} used while the routes are off")


@pytest.fixture
def touched() -> Iterator[list[str]]:
    """Every store a route asked for, or used: none may be, while the routes are off."""
    seen: list[str] = []

    def _provider(name: str) -> Any:
        def _give() -> _Untouchable:
            seen.append(name)
            return _Untouchable(name, seen)

        return _give

    app.dependency_overrides[get_principal] = lambda: ANALYST
    for name, dependency in {
        "analytics": get_analytics,
        "audit": get_audit,
        "investigations": get_investigations,
        "working_set": get_working_set,
    }.items():
        app.dependency_overrides[dependency] = _provider(name)
    yield seen
    app.dependency_overrides.clear()


@pytest.mark.parametrize("route", ROUTES)
def test_a_reader_is_refused_and_no_store_is_read(route: str, touched: list[str]) -> None:
    response = TestClient(app).post(route, json=_body(route, "inv-1"))
    assert (response.status_code, response.json()) == (501, REFUSED)
    assert touched == []


@pytest.mark.parametrize("route", ROUTES)
def test_the_refusal_is_the_same_whatever_is_asked(route: str, touched: list[str]) -> None:
    """A case, a case no one holds, a malformed body and none: one answer, byte for byte."""
    asked = [_body(route, "inv-1"), _body(route, "no-such-case"), {"boundary": []}, {}]
    client = TestClient(app)
    answers = {(r.status_code, r.content) for r in (client.post(route, json=b) for b in asked)}
    assert len(answers) == 1, answers
    assert touched == []


@pytest.mark.parametrize("route", ROUTES)
def test_without_the_right_the_answer_is_still_the_right_s(route: str, touched: list[str]) -> None:
    app.dependency_overrides[get_principal] = lambda: NO_ROLE
    response = TestClient(app).post(route, json=_body(route, "inv-1"))
    assert response.status_code == 403
    assert response.json()["detail"] == {"error": "right_required", "right": "investigate"}
    assert touched == []
