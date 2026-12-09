"""R90 (ADR-052 Amendment 13, ADR-112 Amendment 9; rules 3, 4 and 12): a Reports viewer reads every
case of their unit, its views and reports, and changes nothing. Through the real app, its token,
`get_principal`, the rights and the case level against the real stores, on every case route there
is (`test_investigation_levels.NEEDS`), so a route added later is classed here or this fails.

Each invariant and the case that fails without it:
- every case read a Reports viewer opens answers them past both gates: neither a refusal nor the
  missing case's answer (`test_a_reports_viewer_opens_every_case_read_meant_for_them`). The reads
  they open are the Viewer routes whose right is one they hold, or none (R100, ADR-112 Amendment 10);
- every other case route refuses them 403, every write among them, whatever its level
  (`test_a_reports_viewer_is_refused_every_other_case_route`);
- another unit's Reports viewer gets, on every read a Reports viewer opens, exactly the answer a
  case that does not exist gets (`test_another_units_reports_viewer_finds_no_case`).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none; routes come from the app's own
route table.
"""

from __future__ import annotations

import asyncio
import re
from typing import Any

import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
from services.api.config import PostgresConfig
from services.api.investigations import AccessLevel, InvestigationStore

from schemas.domain import Principal
from schemas.rights import REPORTS_VIEWER, Right
from tests.conftest import default_claims, sign_token
from tests.services.api.case_dataset import give_case_its_dataset
from tests.services.api.test_investigation_levels import NEEDS
from tests.services.api.test_route_rights import ROUTE_RIGHTS, _routes, _token
from tests.services.api.test_route_rights import api_env as api_env  # the fixture

pytestmark = pytest.mark.store

AUTHOR = Principal(id="rv-author", clearance="OFFICIAL", org_unit="unit-1")
MISSING = {"error": "investigation_not_found"}


def _by_method_and_path() -> dict[tuple[str, str], APIRoute]:
    return {(m, r.path): r for r in _routes().values() for m in (r.methods or ())}


def _opened(route: APIRoute) -> bool:
    """A Viewer route whose right is `read_cases`, one a Reports viewer holds, or none; never one
    of the Rules and Monitoring place's (`require_rules_place`), which opens to those who write
    rules or work alerts, not to readers of a case's views and reports."""
    from services.api.app import require_rules_place

    if any(d.call is require_rules_place for d in route.dependant.dependencies):
        return False
    right = ROUTE_RIGHTS[route.endpoint.__name__]
    return right is None or Right(right) in REPORTS_VIEWER


def _classes() -> tuple[list[tuple[str, APIRoute]], list[tuple[str, APIRoute]]]:
    routes = _by_method_and_path()
    opened, refused = [], []
    for (method, path), level in sorted(NEEDS.items()):
        route = routes[(method, path)]
        (opened if level is AccessLevel.VIEWER and _opened(route) else refused).append(
            (method, route)
        )
    return opened, refused


def _call(client: TestClient, method: str, route: APIRoute, case: str, headers: Any) -> Any:
    path = re.sub(r"\{[a-z_.]+\}", "x", route.path.replace("{investigation_id}", case))
    return client.request(method, path, headers=headers, json={})


async def _case() -> str:
    store = await InvestigationStore.connect(PostgresConfig.from_env().dsn)
    try:
        case = await store.create(AUTHOR, name="Fenwick Moor throw-overs")
        await give_case_its_dataset(case.id, AUTHOR)
        return case.id
    finally:
        await store.close()


def test_the_classes_hold_the_reads_r90_names() -> None:
    """The reads are the reports, as R100 reads them ("viewers see published reports only"; the G4
    fixes, 6 December 2026): the case, its reports and what was open at group 3. Never the case's
    graph, documents, links, boards or Explore (`investigate`), nor, by R103, its saved views, its
    working set or a batch expansion; never a write, a drawing aid or a promotion."""
    opened, refused = _classes()
    names = {r.endpoint.__name__ for _, r in opened}
    # R124: a case's published dossiers stand where its published packs stood.
    for read in ("get_investigation", "read_case_report", "list_published_dossiers_route",
                 "read_published_dossier_route", "get_investigation_access"):
        assert read in names, read  # fmt: skip
    for kept in ("save_case_view", "share_case_view", "delete_case_view", "board_match_suggestions",
                 "list_board_promotions", "preview_trend", "list_packs", "seed_route", "search_route",
                 "open_board", "get_dossier_document_route", "get_investigation_access_history",
                 "explore_counts_route", "link_ends_route", "item_documents_route", "item_provenance_route", "list_sites",
                 "list_case_views", "open_case_view", "working_set_members", "get_batch_expansion"):
        assert kept not in names, kept  # fmt: skip
    assert len(opened) >= 10 and len(refused) >= 150


def test_a_reports_viewer_opens_every_case_read_meant_for_them(
    api_env: None, keypair: tuple[rsa.RSAPrivateKey, rsa.RSAPublicKey]
) -> None:
    key, _ = keypair
    case = asyncio.run(_case())
    reader = _token(key, "rv-reader", ["reports_viewer"])
    opened, _ = _classes()
    shut = []
    with TestClient(__import__("services.api.app", fromlist=["app"]).app) as client:
        for method, route in opened:
            answer = _call(client, method, route, case, reader)
            body = answer.json() if answer.headers.get("content-type", "").startswith(
                "application/json"
            ) else None
            if answer.status_code in (401, 403) or body == MISSING:
                shut.append((method, route.path, answer.status_code, body))
    assert shut == [], "\n".join(map(str, shut))


def test_a_reports_viewer_is_refused_every_other_case_route(
    api_env: None, keypair: tuple[rsa.RSAPrivateKey, rsa.RSAPublicKey]
) -> None:
    key, _ = keypair
    case = asyncio.run(_case())
    reader = _token(key, "rv-reader", ["reports_viewer"])
    _, refused = _classes()
    open_to_them = []
    with TestClient(__import__("services.api.app", fromlist=["app"]).app) as client:
        for method, route in refused:
            answer = _call(client, method, route, case, reader)
            if answer.status_code != 403:
                open_to_them.append((method, route.path, answer.status_code))
    assert open_to_them == []


def test_another_units_reports_viewer_finds_no_case(
    api_env: None, keypair: tuple[rsa.RSAPrivateKey, rsa.RSAPublicKey]
) -> None:
    key, _ = keypair
    case = asyncio.run(_case())
    claims = default_claims(sub="rv-far", roles=["reports_viewer"], org_unit="unit-2")
    far = {"Authorization": f"Bearer {sign_token(key, claims)}"}
    opened, _ = _classes()
    told = []
    with TestClient(__import__("services.api.app", fromlist=["app"]).app) as client:
        for method, route in opened:
            here = _call(client, method, route, case, far)
            gone = _call(client, method, route, "no-such-case", far)
            if (here.status_code, here.content) != (gone.status_code, gone.content):
                told.append((method, route.path, here.status_code, gone.status_code))
    assert told == []


#: The review's C1: the case routes opened to a Reports viewer that are not GETs, each a read (or
#: the reader's own tab flag), pinned by name so a write opened by a decorator fails here until it
#: is classed on purpose.
OPENED_NOT_GET = {"set_tab_state"}


def test_the_opened_routes_that_are_not_gets_are_the_reads_pinned() -> None:
    opened, _ = _classes()
    assert {r.endpoint.__name__ for m, r in opened if m != "GET"} == OPENED_NOT_GET
