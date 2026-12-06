"""Every case route refuses a person without a case-reading right (the G4 fixes, 6 December 2026; rules 3 and 4;
R100: a Reports viewer reads published reports, never the case's graph, documents, links or Explore).

The sweep walks the app's own route table, so a route added later is held to it without being named here. Each route
under `/v1/investigations/{investigation_id}` is called as a Reports viewer (`reports_viewer`: `read_reports`,
`read_cases`, never `investigate`), with the case store replaced by one that fails loudly if it is ever asked: a
route must answer 403 `right_required` from its right check, before the case is looked for, so a refused person learns
nothing of the case. The routes R100 opens to a Reports viewer are named in `OPENED_BY_REPORTS`, each with its reason.

Each invariant and the case that fails without it:
- each case route outside `OPENED_BY_REPORTS` answers a Reports viewer 403 `right_required` before the case is looked
  for (`test_every_case_route_refuses_a_reports_viewer_before_the_case_is_looked_for`); when one does not, the failure
  says whether it asked the case store first or failed some other way;
- each case WebSocket route (the live stream) closes a Reports viewer's socket 1008, as for a missing case, before the
  case is looked for, so a later socket cannot go unseen
  (`test_every_case_socket_closes_on_a_reports_viewer_before_the_case_is_looked_for`);
- every route under the case's path is an HTTP route or a socket, both walked here
  (`test_every_case_route_is_one_the_sweep_walks`);
- each route named in `OPENED_BY_REPORTS` is still a case route, so the list cannot go stale
  (`test_every_route_the_reports_open_is_a_case_route`).
- no route the owner's R103 closes (saved views, working set, batch expansions, live stream, site plans) is exempted,
  and each is still a case route (`test_no_route_the_owner_closed_is_exempted`).

ADR-112 Amendment 10 records the routes closed, the routes left open and why, and the stream.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none; routes come from the app's own route table.
"""

from __future__ import annotations

import re
from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.routing import APIRoute, APIWebSocketRoute
from fastapi.testclient import TestClient
from schemas.domain import Principal
from services.api.app import app, get_investigations, get_principal
from starlette.websockets import WebSocketDisconnect

CASE = "/v1/investigations/{investigation_id}"
VIEWER = Principal(
    id="viewer-1", clearance="SECRET", org_unit="unit-1", roles=["reports_viewer"]
)

#: Why a route below is open to a Reports viewer (ADR-112 Amendment 10). At group 3 (`b8078b2ac`) it named the same
#: right as now, one a Reports viewer holds or none: the case itself, its reports and published packs, and what a report
#: page reads. R90 (role levels) makes that every case of their unit, not only one shared with them.
GROUP_3 = "open to a Reports viewer at group 3, the same check as now"
#: Refused to a Reports viewer at group 3 (`share_case`), opened by FS8 under R90 (ADR-052 Amendment 13): who can work
#: the case, shown to anyone who can open it. A widening the owner's R90 ruling made, named in the hand-back.
R90_FS8 = (
    "refused at group 3 (share_case); opened by FS8 under R90, ADR-052 Amendment 13"
)
#: A dossier's published versions (Reports > Published; R98, R100, FS4): `read_reports` and a Viewer's level, the same
#: check as the published packs they replace, whose two routes went with R124 (ADR-113 Amendment 6).
R124_PUBLISHED = "the published dossiers, in place of the published packs (R98, R100, R124; ADR-113 Amendment 6)"


#: The case routes open to a Reports viewer, by method and path, each with its reason.
OPENED_BY_REPORTS: dict[tuple[str, str], str] = {
    ("GET", "/v1/investigations/{investigation_id}"): GROUP_3,
    ("GET", "/v1/investigations/{investigation_id}/access"): R90_FS8,
    ("GET", "/v1/investigations/{investigation_id}/alert-queue"): GROUP_3,
    ("GET", "/v1/investigations/{investigation_id}/alert-queue/counts"): GROUP_3,
    ("GET", "/v1/investigations/{investigation_id}/data-feeds"): GROUP_3,
    ("GET", "/v1/investigations/{investigation_id}/datasets"): GROUP_3,
    ("GET", "/v1/investigations/{investigation_id}/models/engines"): GROUP_3,
    ("GET", "/v1/investigations/{investigation_id}/published/dossiers"): R124_PUBLISHED,
    ("GET", "/v1/investigations/{investigation_id}/published/dossiers/{dossier_id}"): R124_PUBLISHED,
    # FS6 (R99, R100): the published reports, read as the published dossiers are.
    ("GET", "/v1/investigations/{investigation_id}/published/reports"): R124_PUBLISHED,
    ("GET", "/v1/investigations/{investigation_id}/published/reports/{report_id}"): R124_PUBLISHED,
    ("GET", "/v1/investigations/{investigation_id}/reports"): GROUP_3,
    ("GET", "/v1/investigations/{investigation_id}/reports/feed"): GROUP_3,
    ("PUT", "/v1/investigations/{investigation_id}/tab"): GROUP_3,
}

#: The owner's ruling R103 (6 December 2026, the G4 fixes' M2): a Reports viewer is refused the case's saved views, its
#: working set, its batch expansions, its live stream and its site plans; each asks `investigate`. None may be exempted
#: above (`test_no_route_the_owner_closed_is_exempted`); the sweeps above prove each refused before the case is asked.
CLOSED_BY_R103: tuple[tuple[str, str], ...] = (
    ("GET", f"{CASE}/views"),
    ("GET", f"{CASE}/views/{{view_id}}"),
    ("GET", f"{CASE}/working-set/members"),
    ("GET", f"{CASE}/batch-expansions/{{job_id}}"),
    ("WS", f"{CASE}/stream"),
    ("GET", f"{CASE}/sites"),
    ("GET", f"{CASE}/sites/{{site_id}}"),
    ("GET", f"{CASE}/sites/{{site_id}}/image"),
)


#: A refusal for the person's rights, made before the case is looked for: a right, or the place it opens (the Rules place).
REFUSALS = {"right_required", "place_required"}


class _NeverAsked:
    """The case store: asked at all, the route looked for the case before refusing the person."""

    def __getattr__(self, name: str) -> Any:
        raise AssertionError(
            f"the case store was asked ({name}) before the right was checked"
        )


@pytest.fixture
def client() -> Iterator[TestClient]:
    app.dependency_overrides[get_principal] = lambda: VIEWER
    app.dependency_overrides[get_investigations] = lambda: _NeverAsked()
    # An audit writer that writes nothing: the case's own dependency takes one before it asks the case store, so a
    # route that skips its right reaches the store, and the red says so (S3), rather than stopping at a missing writer.
    saved = getattr(app.state, "audit", None)
    app.state.audit = _Audit()
    try:
        yield TestClient(app, raise_server_exceptions=False)
    finally:
        app.dependency_overrides.clear()
        app.state.audit = saved


def _why(method: str, path: str) -> str:
    """S3 (the review of 09:39): a route that answered 500 is asked again with the server's exception raised, so the
    failure says whether it looked for the case before the right or failed some other way. The case store's own
    assertion is looked for along the whole chain, as a route may fail again in handling it (its audit, say)."""
    try:
        TestClient(app, raise_server_exceptions=True).request(
            method, _url(path), json={}
        )
    except Exception as error:  # noqa: BLE001 - any failure is named, not hidden
        seen: BaseException | None = error
        while seen is not None:
            if isinstance(seen, AssertionError) and "the case store was asked" in str(
                seen
            ):
                return f"it asked the case store before the right ({seen})"[:160]
            seen = seen.__cause__ or seen.__context__
        return f"failed: {type(error).__name__}: {error}"[:160]
    return "a 500 that did not happen again"


class _Resolver:
    """The bearer token's principal, for the socket (it asks no `get_principal`)."""

    async def resolve_principal(self, _token: str) -> Principal:
        return VIEWER


class _Audit:
    async def record(self, **_: Any) -> None:
        return None


@pytest.fixture
def socket_client() -> Iterator[TestClient]:
    keys = ("principal_resolver", "investigations", "audit", "people_store")
    saved = {key: getattr(app.state, key, None) for key in keys}
    app.state.principal_resolver, app.state.investigations = _Resolver(), _NeverAsked()
    app.state.audit, app.state.people_store = _Audit(), None
    try:
        yield TestClient(app)
    finally:
        for key, value in saved.items():
            setattr(app.state, key, value)


def case_routes() -> list[tuple[str, str]]:
    return sorted(
        (method, route.path)
        for route in app.routes
        if isinstance(route, APIRoute) and route.path.startswith(CASE)
        for method in route.methods or ()
        if method != "HEAD"
    )


def case_sockets() -> list[str]:
    return sorted(
        route.path
        for route in app.routes
        if isinstance(route, APIWebSocketRoute) and route.path.startswith(CASE)
    )


def _url(path: str) -> str:
    return re.sub(r"\{[^}]+\}", "x1", path)


def test_every_case_route_refuses_a_reports_viewer_before_the_case_is_looked_for(
    client: TestClient,
) -> None:
    opened: list[str] = []
    for method, path in case_routes():
        if (method, path) in OPENED_BY_REPORTS:
            continue
        answer = client.request(method, _url(path), json={})
        body = (
            answer.json()
            if answer.headers.get("content-type", "").startswith("application/json")
            else {}
        )
        detail = body.get("detail") if isinstance(body, dict) else None
        refused = isinstance(detail, dict) and detail.get("error") in REFUSALS
        if answer.status_code != 403 or not refused:
            why = _why(method, path) if answer.status_code == 500 else str(body)[:80]
            opened.append(f"{method} {path}: {answer.status_code}, {why}")
    assert not opened, (
        f"{len(opened)} case routes a Reports viewer is not refused:\n"
        + "\n".join(opened)
    )


def test_every_case_socket_closes_on_a_reports_viewer_before_the_case_is_looked_for(
    socket_client: TestClient,
) -> None:
    """M1 (the review of 09:39): the live stream sent a Reports viewer the case's graph on a Viewer level alone. Every
    case socket closes theirs 1008, as for a missing case, before the case is looked for."""
    sockets = case_sockets()
    assert "/v1/investigations/{investigation_id}/stream" in sockets
    opened: list[str] = []
    for path in sockets:
        try:
            with socket_client.websocket_connect(
                _url(path), headers={"Authorization": "Bearer x"}
            ) as socket:
                socket.receive_json()
            opened.append(f"{path}: accepted")
        except WebSocketDisconnect as closed:
            if closed.code != 1008:
                opened.append(f"{path}: closed {closed.code}, not 1008")
        except AssertionError as error:
            opened.append(
                f"{path}: {'it asked the case store before the right' if 'case store' in str(error) else error}"
            )
    assert not opened, (
        f"{len(opened)} case sockets a Reports viewer is not refused:\n"
        + "\n".join(opened)
    )


def test_every_case_route_is_one_the_sweep_walks() -> None:
    walked = (APIRoute, APIWebSocketRoute)
    others = [getattr(route, "path", "") for route in app.routes
              if getattr(route, "path", "").startswith(CASE) and not isinstance(route, walked)]  # fmt: skip
    assert others == []


def test_every_route_the_reports_open_is_a_case_route() -> None:
    assert set(OPENED_BY_REPORTS) <= set(case_routes())


def test_no_route_the_owner_closed_is_exempted() -> None:
    """R103: each route the owner closed is a case route the sweeps walk, and none is in `OPENED_BY_REPORTS`."""
    routes = {
        (method, route.path)
        for route in app.routes
        if isinstance(route, APIRoute)
        for method in route.methods
    } | {
        ("WS", route.path)
        for route in app.routes
        if isinstance(route, APIWebSocketRoute)
    }
    missing = [r for r in CLOSED_BY_R103 if r not in routes]
    exempted = [r for r in CLOSED_BY_R103 if r in OPENED_BY_REPORTS]
    assert (missing, exempted) == ([], [])
