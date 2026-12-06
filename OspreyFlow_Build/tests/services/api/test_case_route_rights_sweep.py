"""Every case route refuses a person without a case-reading right (the G4 fixes, 6 December 2026; rules 3 and 4;
R100: a Reports viewer reads published reports, never the case's graph, documents, links or Explore).

The sweep walks the app's own route table, so a route added later is held to it without being named here. Each route
under `/v1/investigations/{investigation_id}` is called as a Reports viewer (`reports_viewer`: `read_reports`,
`read_cases`, never `investigate`), with the case store replaced by one that fails loudly if it is ever asked: a
route must answer 403 `right_required` from its right check, before the case is looked for, so a refused person learns
nothing of the case. The routes R100 opens to a Reports viewer are named in `OPENED_BY_REPORTS`, each with its reason.

Each invariant and the case that fails without it:
- each case route outside `OPENED_BY_REPORTS` answers a Reports viewer 403 `right_required` before the case is looked
  for (`test_every_case_route_refuses_a_reports_viewer_before_the_case_is_looked_for`);
- each route named in `OPENED_BY_REPORTS` is still a case route, so the list cannot go stale
  (`test_every_route_the_reports_open_is_a_case_route`).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none; routes come from the app's own route table.
"""

from __future__ import annotations

import re
from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
from services.api.app import app, get_investigations, get_principal

from schemas.domain import Principal

CASE = "/v1/investigations/{investigation_id}"
VIEWER = Principal(id="viewer-1", clearance="SECRET", org_unit="unit-1", roles=["reports_viewer"])

#: Why a route below is open to a Reports viewer: it was before 0.7.5's access change (group 3, `b8078b2ac`), so it is
#: no regression of that change. Whether R100 ("viewers see published reports only") closes any of them is the
#: owner's ruling, asked in the G4 fixes' report; until then each stays as it was, named here.
GROUP_3 = "open to a Reports viewer at group 3; R100's reading of it is with the owner"

#: The case routes open to a Reports viewer, by method and path, each with its reason.
OPENED_BY_REPORTS: dict[tuple[str, str], str] = {
    ("GET", "/v1/investigations/{investigation_id}"): GROUP_3,
    ("GET", "/v1/investigations/{investigation_id}/access"): GROUP_3,
    ("GET", "/v1/investigations/{investigation_id}/alert-queue"): GROUP_3,
    ("GET", "/v1/investigations/{investigation_id}/alert-queue/counts"): GROUP_3,
    ("GET", "/v1/investigations/{investigation_id}/batch-expansions/{job_id}"): GROUP_3,
    ("GET", "/v1/investigations/{investigation_id}/data-feeds"): GROUP_3,
    ("GET", "/v1/investigations/{investigation_id}/datasets"): GROUP_3,
    ("GET", "/v1/investigations/{investigation_id}/models/engines"): GROUP_3,
    ("GET", "/v1/investigations/{investigation_id}/packs/{pack_id}/published"): GROUP_3,
    ("GET", "/v1/investigations/{investigation_id}/published"): GROUP_3,
    ("GET", "/v1/investigations/{investigation_id}/reports"): GROUP_3,
    ("GET", "/v1/investigations/{investigation_id}/reports/feed"): GROUP_3,
    ("GET", "/v1/investigations/{investigation_id}/views"): GROUP_3,
    ("GET", "/v1/investigations/{investigation_id}/views/{view_id}"): GROUP_3,
    ("GET", "/v1/investigations/{investigation_id}/working-set/members"): GROUP_3,
    ("PUT", "/v1/investigations/{investigation_id}/tab"): GROUP_3,
}


#: A refusal for the person's rights, made before the case is looked for: a right, or the place it opens (the Rules place).
REFUSALS = {"right_required", "place_required"}


class _NeverAsked:
    """The case store: asked at all, the route looked for the case before refusing the person."""

    def __getattr__(self, name: str) -> Any:
        raise AssertionError(f"the case store was asked ({name}) before the right was checked")


@pytest.fixture
def client() -> Iterator[TestClient]:
    app.dependency_overrides[get_principal] = lambda: VIEWER
    app.dependency_overrides[get_investigations] = lambda: _NeverAsked()
    try:
        yield TestClient(app, raise_server_exceptions=False)
    finally:
        app.dependency_overrides.clear()


def case_routes() -> list[tuple[str, str]]:
    return sorted(
        (method, route.path)
        for route in app.routes
        if isinstance(route, APIRoute) and route.path.startswith(CASE)
        for method in route.methods or ()
        if method != "HEAD"
    )


def _url(path: str) -> str:
    return re.sub(r"\{[^}]+\}", "x1", path)


def test_every_case_route_refuses_a_reports_viewer_before_the_case_is_looked_for(client: TestClient) -> None:
    opened: list[str] = []
    for method, path in case_routes():
        if (method, path) in OPENED_BY_REPORTS:
            continue
        answer = client.request(method, _url(path), json={})
        body = answer.json() if answer.headers.get("content-type", "").startswith("application/json") else {}
        detail = body.get("detail") if isinstance(body, dict) else None
        refused = isinstance(detail, dict) and detail.get("error") in REFUSALS
        if answer.status_code != 403 or not refused:
            opened.append(f"{method} {path}: {answer.status_code} {str(body)[:80]}")
    assert not opened, f"{len(opened)} case routes a Reports viewer is not refused:\n" + "\n".join(opened)


def test_every_route_the_reports_open_is_a_case_route() -> None:
    assert set(OPENED_BY_REPORTS) <= set(case_routes())
