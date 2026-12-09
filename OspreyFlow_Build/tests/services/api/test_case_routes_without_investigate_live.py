"""The case routes served without `investigate`, each run against the real app and its real stores: none gives its reader the graph, an
alert's words or reasons, or another person's own things (the gate sweep, R185 and R188, lists 1 and 5; rules 3, 4 and 15).

The investigate gate (`test_case_writes_ask_investigate.py`) lists the case routes served without `investigate`: `BY_DESIGN` with the
role and the right, checked for membership alone outside the alert and rule routes, and `LEFT` with a reason in prose. The case route
sweep (`test_case_route_rights_sweep.py`) lists the routes open to a Reports viewer (`OPENED_BY_REPORTS`), checked for membership.
None of the three ran its entries' answers. Here each is run.

**The world**, in the running app's own stores (rule 15: the stores refuse what they refuse): a case of `unit-1` over its dataset, with
a person in the graph named `ZEPHYRINE`, an alert over that person carrying its own words, a close reason and a suppression reason, and
another person's hotlist of a value of theirs.

**Each route** is called by a person of the case's unit who is an Author of it and holds exactly the route's own rights (with the Rules
place's, for a rules route), never `investigate`; a route open to a Reports viewer is also called by one. A write is sent the body its
model takes where the run needs one, else `{}`. **The check**: no answer is a 500, and none holds a planted word or the person's node id.

**LEFT's reasons as checks**: each entry has a kind (`LEFT_KIND`), every entry must have one, and each kind names what the world plants
for it to withhold: a person's own thing (another person's hotlist value), the case's content (the graph's person, the alert), or the
rules' place (the alert, whose rule's place it is).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

import asyncio
import re
from collections.abc import Iterator
from datetime import UTC, date, datetime, timedelta
from typing import Any

import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient
from services.api.alerts import AlertStore
from services.api.config import PostgresConfig
from services.api.investigations import AccessLevel, InvestigationStore

from conduit_common.identity import new_id
from schemas.domain import Alert, AlertMode, Principal
from tests.conftest import default_claims, sign_token
from tests.services.api.case_dataset import dataset_for, give_case_its_dataset
from tests.services.api.test_case_route_rights_sweep import OPENED_BY_REPORTS
from tests.services.api.test_case_writes_ask_investigate import (
    BY_DESIGN,
    LEFT,
    NO_ALERT_CONTENT,
    PLACE,
    RULE_ROUTES,
    WITHOUT_THE_GRAPH,
    case_routes,
)
from tests.services.api.test_reports import _app_graph, _node, _write

pytestmark = pytest.mark.store

CASE_PREFIX = "/v1/investigations/{investigation_id}"
AUTHOR = Principal(id="sweep-author", clearance="OFFICIAL", org_unit="unit-1")
READER, OTHER, VIEWER = "sweep-reader", "sweep-other", "sweep-viewer"
PERSON, ALERT_WORDS, CLOSE_WHY, QUIET_WHY, HOTLIST_VALUE = (
    "ZEPHYRINE", "SWEEP ALERT WORDS", "SWEEP CLOSE WHY", "SWEEP QUIET WHY", "SWEEP-HOTLIST-VALUE")  # fmt: skip

OWN, CASE_CONTENT, RULES_PLACE = "a person's own", "the case's content", "the rules' place"
#: Each LEFT entry's reason, as a kind with what the world plants for it to withhold.
LEFT_KIND: dict[tuple[str, str], str] = {
    ("GET", ""): CASE_CONTENT, ("GET", "/datasets"): CASE_CONTENT, ("PUT", "/datasets"): CASE_CONTENT, ("PUT", "/tab"): OWN,
    ("PATCH", ""): CASE_CONTENT, ("GET", "/access"): CASE_CONTENT, ("GET", "/author-candidates"): CASE_CONTENT,
    ("PUT", "/author/{account_id}"): CASE_CONTENT, ("POST", "/hotlists"): OWN, ("GET", "/hotlists"): OWN,
    ("PUT", "/hotlists/{hotlist_id}/audience"): OWN, ("POST", "/monitors"): OWN, ("GET", "/monitors"): OWN,
    ("PUT", "/monitors/{monitor_id}/schedule"): OWN, ("POST", "/sites"): CASE_CONTENT, ("POST", "/rules"): RULES_PLACE,
    ("POST", "/rules/{rule_id}/retire"): RULES_PLACE, ("POST", "/rules/{rule_id}/approve"): RULES_PLACE,
    ("POST", "/rules/{rule_id}/reject"): RULES_PLACE, ("POST", "/rules/{rule_id}/change"): RULES_PLACE,
    ("POST", "/rules/sentence"): RULES_PLACE, ("POST", "/rules/{rule_id}/make-live"): RULES_PLACE,
    ("GET", "/trends/options"): RULES_PLACE, ("POST", "/trends"): CASE_CONTENT, ("GET", "/trends"): CASE_CONTENT,
    ("DELETE", "/trends/{trend_id}"): CASE_CONTENT, ("GET", "/models/engines"): CASE_CONTENT,
}  # fmt: skip
#: A body the route's model takes, where the run needs one to reach past its validation.
BODIES: dict[tuple[str, str], dict[str, Any]] = {
    ("PUT", "/tab"): {"hidden": True},
    ("PATCH", ""): {"name": "Renamed by the sweep"},
    ("POST", "/hotlists"): {"identifier": "SWEEP-READER-VALUE", "review_date": (date.today() + timedelta(days=30)).isoformat()},
}
#: Routes that need a service the R63 stores do not hold, so answer here that it is unavailable (502 or 503) and are not run: each with
#: why. Asserted equal, so a route that starts to fail this way, or stops, is named.
NOT_RUN_HERE = {
    ("GET", "/author-candidates"): "reads the people from the identity provider's admin API (`get_identity_admin`), the stack's alone",
    ("PUT", "/author/{account_id}"): "checks the new Author among the identity provider's people (`_author_candidates`)",
}
#: The by-design alert and rule routes are run by their own gates (`WITHOUT_THE_GRAPH`, `NO_ALERT_CONTENT`, `RULE_ROUTES`).
_ALERTISH = WITHOUT_THE_GRAPH | set(NO_ALERT_CONTENT) | set(RULE_ROUTES)


def _token(key: rsa.RSAPrivateKey, sub: str, roles: list[str]) -> dict[str, str]:
    return {"Authorization": f"Bearer {sign_token(key, default_claims(sub=sub, roles=roles, org_unit='unit-1'))}"}


async def _world() -> dict[str, str]:
    """The case, its dataset, the graph's person and the alert over them, in the running app's own stores; each reader an Author."""
    store = await InvestigationStore.connect(PostgresConfig.from_env().dsn)
    alerts = await AlertStore.connect(PostgresConfig.from_env().dsn)
    try:
        case = await store.create(AUTHOR, name="Sweep case")
        await give_case_its_dataset(case.id, AUTHOR)
        for who in (READER, OTHER):
            await store.set_grant(case.id, who, AccessLevel.AUTHOR, by=AUTHOR)
        await store.set_grant(case.id, VIEWER, AccessLevel.VIEWER, by=AUTHOR)
        async with _app_graph() as graph:
            (person,) = await _write(graph, [_node("Person", {"family_name": PERSON}, dataset=dataset_for(AUTHOR))])
        alert = Alert(id=new_id(), rule_id=f"typology:{new_id()}", owner_id="deployer", mode=AlertMode.FULL,
                      referent_node_ids=[person], investigation_id=case.id, dataset_id=dataset_for(AUTHOR),
                      created_at=datetime.now(UTC), typology="structuring", words=ALERT_WORDS, status="closing",
                      disposition="false_positive", disposition_reason=CLOSE_WHY, close_proposed_by="sweep-analyst",
                      close_proposed_at=datetime.now(UTC), suppress_reason=QUIET_WHY, suppressed_by="sweep-analyst",
                      suppressed_until=date.today() + timedelta(days=3))  # fmt: skip
        # Active (a close proposed, waiting for a second person: G9 counts it open), so the queue's own view holds it.
        await alerts.save(alert)
        return {"case": case.id, "person": person, "alert": alert.id}
    finally:
        await store.close()
        await alerts.close()


def planted_in(text: str, world: dict[str, str]) -> list[str]:
    """What the world planted, found in an answer: the graph's person by name and node id, the alert's words and both reasons, and
    another person's hotlist value. The alert's own id is not among them: the queue lists its alerts by id, by design (R183)."""
    return [w for w in (PERSON, ALERT_WORDS, CLOSE_WHY, QUIET_WHY, HOTLIST_VALUE, world["person"]) if w in text]


def run_routes(client: TestClient, key: rsa.RSAPrivateKey, world: dict[str, str], routes: list[tuple[str, str]],
               roles_for: Any, unavailable: set[tuple[str, str]] | None = None,
               statuses: dict[str, int] | None = None) -> list[str]:  # fmt: skip
    """Each route called by `roles_for((method, path))`'s reader: a 500, or a planted word or id in its answer, is reported; a route that
    answers that a service it needs is unavailable (502, 503) is added to `unavailable`."""
    rights = {(m, p): r for m, p, r in case_routes()}
    found = []
    # Handing the case over and removing it go last: each changes the world the others are run in.
    for method, path in sorted(routes, key=lambda r: (r[1] == "/author/{account_id}", r == ("DELETE", ""), r)):
        sub, roles = roles_for((method, path), rights[(method, path)])
        url = (CASE_PREFIX + path).replace("{investigation_id}", world["case"]).replace("{account_id}", OTHER)
        url = url.replace("{alert_id}", world["alert"])
        url = re.sub(r"\{[a-z_]+\}", "x", url)
        body = BODIES.get((method, path), {}) if method in {"POST", "PUT", "PATCH"} else None
        response = client.request(method, url, headers=_token(key, sub, roles), json=body)
        if statuses is not None:
            statuses[f"{sub} {method} {path or '/'}"] = response.status_code
        if response.status_code in (502, 503) and unavailable is not None:
            unavailable.add((method, path))
        elif response.status_code >= 500:
            found.append(f"{method} {path or '/'}: {response.status_code}")
        if held := planted_in(response.text, world):
            found.append(f"{method} {path or '/'}: {held}")
    return found


def _asks_the_place(method: str, path: str) -> bool:
    """Whether the route asks the Rules place (`require_rules_place`): its reader then holds the place's rights beside its own."""
    from fastapi.routing import APIRoute
    from services.api.app import app

    def names(dependant: Any) -> set[str]:
        return {getattr(d.call, "__name__", "") for d in dependant.dependencies} | {n for d in dependant.dependencies for n in names(d)}

    route = next(r for r in app.routes if isinstance(r, APIRoute) and r.path == CASE_PREFIX + path and method in r.methods)
    return "require_rules_place" in names(route.dependant)


def _own_rights(key: tuple[str, str], rights: set[str]) -> tuple[str, list[str]]:
    held = rights | (PLACE if _asks_the_place(*key) else set())
    assert "investigate" not in held
    return READER, [f"right:{r}" for r in sorted(held)]


@pytest.fixture
def app_client(api_env: None) -> Iterator[TestClient]:
    from tests.services.api.test_reports import _app_client

    with _app_client() as client:
        yield client


@pytest.fixture
def api_env(jwks_url: str) -> Iterator[None]:
    from tests.services.api.test_reports import api_env as reports_env

    yield from reports_env.__wrapped__(jwks_url)  # type: ignore[attr-defined]


def test_every_left_entry_has_a_kind() -> None:
    assert set(LEFT_KIND) == set(LEFT), sorted(set(LEFT) ^ set(LEFT_KIND))


def test_each_case_route_served_without_investigate_gives_nothing_it_should_not(
    app_client: TestClient, keypair: tuple[rsa.RSAPrivateKey, rsa.RSAPublicKey]
) -> None:
    """Lists 1 and 5: LEFT, BY_DESIGN's routes outside the alert and rule gates, and OPENED_BY_REPORTS, each run against the planted
    world as a reader of exactly its rights without investigate, and the Reports viewer's routes as a Reports viewer."""
    key, _ = keypair
    world = asyncio.run(_world())
    # Another person's own hotlist, made through the real route, before anything is run.
    other_rights = next(r for m, p, r in case_routes() if (m, p) == ("POST", "/hotlists"))
    made = app_client.post(f"/v1/investigations/{world['case']}/hotlists", headers=_token(key, OTHER, [f"right:{r}" for r in other_rights | PLACE]),
                           json={"identifier": HOTLIST_VALUE, "review_date": (date.today() + timedelta(days=30)).isoformat()})  # fmt: skip
    assert made.status_code in (200, 201), made.text
    by_design = sorted(k for k in BY_DESIGN if k not in _ALERTISH)
    reports_routes = sorted({(m, p[len(CASE_PREFIX):]) for m, p in OPENED_BY_REPORTS})
    unavailable: set[tuple[str, str]] = set()
    statuses: dict[str, int] = {}
    found = run_routes(app_client, key, world, sorted(set(LEFT)) + [k for k in by_design if k != ("DELETE", "")], _own_rights,
                       unavailable, statuses)  # fmt: skip
    found += run_routes(app_client, key, world, reports_routes, lambda _k, _r: (VIEWER, ["reports_viewer"]), unavailable, statuses)
    found += run_routes(app_client, key, world, [("DELETE", "")], _own_rights, unavailable, statuses)
    # The run reads what it claims to: every read of no item answers its reader (200), so a check of its answer is of a real one.
    # (A 502 or 503 is NOT_RUN_HERE's, asserted above.)
    refused = {k: s for k, s in statuses.items() if " GET " in k and "{" not in k and s not in (200, 502, 503)}
    assert refused == {}, refused
    assert found == []
    assert unavailable == set(NOT_RUN_HERE), sorted(unavailable ^ set(NOT_RUN_HERE))


def test_the_run_finds_what_a_route_gives_a_reader_with_investigate(
    app_client: TestClient, keypair: tuple[rsa.RSAPrivateKey, rsa.RSAPublicKey]
) -> None:
    """Rule 15: the same run, given the alert's own route and a reader who holds investigate (an analyst Author), finds the alert's
    words and the person's node id: the check reads what a route can give."""
    key, _ = keypair
    world = asyncio.run(_world())
    found = run_routes(app_client, key, world, [("GET", "/alert-queue/{alert_id}")], lambda _k, _r: (READER, ["analyst"]))
    assert found and ALERT_WORDS in found[0], found
