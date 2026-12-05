"""The pages' recorded worlds (`OspreyFlow_Core/apps/pages/test/recorded/*.json`) refuse what the real Conduit refuses (rule 15; the
frame answers review of 5 December 2026, should-fix 1).

A recording stands in for the Conduit. If it answers 2xx to a request the real route would refuse for the recorded reader, every page
test over it proves the page against a world the Conduit cannot produce. Since the service navigation follows the reader's rights (the
owner's answer of 12:21, point 3), that also changes which sections and tree leaves a page draws. So, for every recording that says the
reader's rights (`GET /v1/me/rights`):

1. each 2xx answer's route, matched by method and path, declares no check the reader does not pass: each right it names, and the Rules
   and alerts gate (`place:rules`: an opening right and every right of its `needs`, `services/api/rules_place.py`);
2. where the recording also says the reader's roles (`GET /v1/me`), those roles give exactly the recorded rights (`rights_for`).

The checks are the route's declared ones, its decorator's and its signature's (as `test_place_routes.py` and
`test_nav_sections_routes.py` read them); a check made inside a route's body is not read, so this can pass a recording a body check would
refuse, never the reverse. The queue rows' role check (`require_queue_rows`) is not read: it passes the Reports Viewer by role.

Which test fails (rule 12): a recording granting a gated or right-checked route to a reader without it -> `test_no_recording_grants_*`;
roles and rights that disagree -> `test_each_recording_s_roles_give_its_rights`; both shown red on planted recordings in the shapes those
defects take (rule 15) -> `test_a_planted_recording_is_refused`.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

from fastapi.routing import APIRoute

from schemas.rights import rights_for

RECORDED = Path(__file__).resolve().parents[4] / "OspreyFlow_Core/apps/pages/test/recorded"


def _routes() -> list[tuple[str, re.Pattern[str], APIRoute]]:
    from services.api.app import app

    out = []
    for route in app.routes:
        if isinstance(route, APIRoute):
            pattern = re.compile("^" + re.sub(r"\{[^}]+\}", "[^/]+", route.path) + "$")
            out.extend((method, pattern, route) for method in route.methods)
    return out


def _checks_of(dependant: object) -> set[str]:
    found: set[str] = set()
    for dependency in dependant.dependencies:  # type: ignore[attr-defined]
        call = dependency.call
        right = getattr(call, "required_right", None)
        if right is not None:
            found.add(str(right))
        place = getattr(call, "required_place", None)
        if place is not None:
            found.add(f"place:{place}")
        found |= _checks_of(dependency)
    return found


def _passes_gate(rights: set[str]) -> bool:
    from services.api.rules_place import NEEDS, OPENING_RIGHTS

    return bool(rights & {str(r) for r in OPENING_RIGHTS}) and {str(r) for r in NEEDS} <= rights


def _route_for(routes, method: str, path: str) -> APIRoute | None:
    bare = path.split("?")[0]
    hits = [r for m, pattern, r in routes if m == method and pattern.match(bare)]
    # The most literal path first (fewest parameters), as FastAPI's own order would serve a literal route before a parameterised one.
    hits.sort(key=lambda r: r.path.count("{"))
    return hits[0] if hits else None


def _said(answers: list[dict], request: str) -> dict | None:
    for answer in answers:
        if answer.get("request") == request and isinstance(answer.get("body"), dict):
            return answer["body"]
    return None


def _granted_problems(name: str, recording: dict, routes) -> list[str]:
    answers = recording.get("answers") or []
    said = _said(answers, "GET /v1/me/rights")
    if said is None:
        return []
    rights = set(said.get("rights") or [])
    problems = []
    for answer in answers:
        if not 200 <= int(answer.get("status", 200)) < 300:
            continue
        method, _, path = str(answer.get("request", "")).partition(" ")
        route = _route_for(routes, method, path)
        if route is None:
            continue
        missing = sorted(
            check
            for check in _checks_of(route.dependant)
            if (check == "place:rules" and not _passes_gate(rights)) or (not check.startswith("place:") and check not in rights)
        )
        if missing:
            problems.append(f"{name}: {answer['request']} answered {answer.get('status', 200)}, but the route also asks {missing}")
    return problems


def _roles_problems(name: str, recording: dict) -> list[str]:
    answers = recording.get("answers") or []
    said, me = _said(answers, "GET /v1/me/rights"), _said(answers, "GET /v1/me")
    if said is None or me is None or not me.get("roles"):
        return []
    real = {str(r) for r in rights_for(me["roles"])}
    recorded = set(said.get("rights") or [])
    if real == recorded:
        return []
    return [f"{name}: roles {me['roles']} give {sorted(real - recorded)} more and {sorted(recorded - real)} fewer than its recorded rights"]


def _recordings() -> list[tuple[str, dict]]:
    return [(path.stem, json.loads(path.read_text(encoding="utf-8"))) for path in sorted(RECORDED.glob("*.json"))]


def test_recordings_are_read() -> None:
    assert len([r for _, r in _recordings() if _said(r.get("answers") or [], "GET /v1/me/rights") is not None]) > 50


def test_no_recording_grants_what_its_route_refuses() -> None:
    routes = _routes()
    assert [p for name, rec in _recordings() for p in _granted_problems(name, rec, routes)] == []


def test_each_recording_s_roles_give_its_rights() -> None:
    assert [p for name, rec in _recordings() for p in _roles_problems(name, rec)] == []


def test_a_planted_recording_is_refused() -> None:
    routes = _routes()
    # The b9-alert shape: an alert opened for a reader holding the queue's read and investigate, but no gate.
    alert = {"answers": [
        {"request": "GET /v1/me/rights", "status": 200, "body": {"rights": ["investigate", "read_alert_queue"]}},
        {"request": "GET /v1/alerts/alert-1", "status": 200, "body": {}},
    ]}
    assert any("place:rules" in p for p in _granted_problems("planted", alert, routes))
    # The reports-packs shape: a right-checked read answered for a reader without the right.
    judgements = {"answers": [
        {"request": "GET /v1/me/rights", "status": 200, "body": {"rights": ["read_reports"]}},
        {"request": "GET /v1/investigations/c-1/judgements", "status": 200, "body": []},
    ]}
    assert any("investigate" in p for p in _granted_problems("planted", judgements, routes))
    # The same answered 403 is a refusal, not a grant.
    refused = {"answers": [judgements["answers"][0], {**judgements["answers"][1], "status": 403}]}
    assert _granted_problems("planted", refused, routes) == []
    # Roles whose real rights are not the recorded ones.
    roles = {"answers": [
        {"request": "GET /v1/me", "status": 200, "body": {"roles": ["analyst"]}},
        {"request": "GET /v1/me/rights", "status": 200, "body": {"rights": ["investigate"]}},
    ]}
    assert _roles_problems("planted", roles) != []
