"""Which routes of the Conduit answer without sign-in (Scenario TH, row TH5; slice AD4a1;
`spec/03_CONDUIT_MIDDLEWARE.md` §1, "no page of this API answers without sign-in except"):
exactly `/healthz` (`liveness_route`, the owner's decision of 24 September 2026), `GET /v1/appearance`
(`get_appearance_route`, ADR-152 Amendment 6 point 7) and `GET /v1/appearance/logo`
(`get_appearance_logo_route`, point 5; slice AD4a2).

Until this file, nothing pinned that set: `test_route_rights.py`'s table gives `None` both to a
route any signed-in person may call and to one nobody need sign in for, and `liveness_route` only
called itself "the single exception". A route is taken to ask for sign-in when its dependency tree,
walked whole, holds the Conduit's bearer scheme (`services/api/auth.bearer_scheme`), which every
identity the Conduit knows comes through: a person's (`get_principal`) and a service identity's
(`get_service_identity`). Every HTTP route is walked, found from the app's own route list, so a
route added later is walked too. The one WebSocket route resolves its principal in its own body
(ADR-148 Amendment 10: "the socket asks no `get_principal`") and is named below as that, not as a
route without sign-in.

**Red (rule 15), on a copy of the app's routes:** a second route declared with no principal, as a
route that copied the appearance read's shape would be, is found and named.
"""

from __future__ import annotations

from collections.abc import Iterable

from fastapi import FastAPI
from fastapi.dependencies.models import Dependant
from fastapi.routing import APIRoute, APIWebSocketRoute
from services.api.app import app
from services.api.auth import bearer_scheme

#: The routes that answer with no principal, written here as the test's own data.
WITHOUT_SIGN_IN = {"liveness_route", "get_appearance_route", "get_appearance_logo_route"}
#: The WebSocket routes, each of which resolves its principal in its own body.
SOCKETS_SIGNING_IN_THEMSELVES = {"stream"}


def _asks_for_sign_in(dependant: Dependant) -> bool:
    if dependant.call is bearer_scheme:
        return True
    return any(_asks_for_sign_in(d) for d in dependant.dependencies)


def without_sign_in(routes: Iterable[object]) -> set[str]:
    found: set[str] = set()
    for route in routes:
        if isinstance(route, APIWebSocketRoute):
            continue
        assert isinstance(route, APIRoute), f"a route of a kind this walk does not read: {route!r}"
        if not _asks_for_sign_in(route.dependant):
            found.add(route.endpoint.__name__)
    return found


def test_only_these_routes_answer_without_a_principal() -> None:
    found = without_sign_in(app.routes)
    assert found == WITHOUT_SIGN_IN, (
        f"answering without sign-in, not named here: {sorted(found - WITHOUT_SIGN_IN)}; "
        f"named here, but asking for sign-in: {sorted(WITHOUT_SIGN_IN - found)}"
    )
    sockets = {r.endpoint.__name__ for r in app.routes if isinstance(r, APIWebSocketRoute)}
    assert sockets == SOCKETS_SIGNING_IN_THEMSELVES


def test_the_walk_reads_every_route_and_most_ask_for_sign_in() -> None:
    """Not vacuous: the walk sees hundreds of routes, a person's and a service identity's among
    those that ask for sign-in."""
    http = [r for r in app.routes if isinstance(r, APIRoute)]
    assert len(http) > 300
    asking = {r.endpoint.__name__ for r in http if _asks_for_sign_in(r.dependant)}
    assert {
        "me_route", "readiness_route", "put_appearance_route", "put_appearance_logo_route",
        "delete_appearance_logo_route", "start_external_run_route",
    } <= asking  # fmt: skip


def test_a_second_route_with_no_principal_is_found() -> None:
    planted = FastAPI(openapi_url=None, docs_url=None, redoc_url=None)

    @planted.get("/v1/appearance-copy")
    async def a_planted_route_with_no_principal() -> dict[str, str]:
        return {}

    routes = [*app.routes, *planted.routes]
    found = without_sign_in(routes)
    assert found == WITHOUT_SIGN_IN | {"a_planted_route_with_no_principal"}
    assert found != WITHOUT_SIGN_IN
