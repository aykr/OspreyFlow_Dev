"""The pages' service navigation table (`OspreyFlow_Core/apps/pages/server/navSections.json`; 0.7.5 group 4, the owner's answer of
5 December 2026, 12:21, point 3) held to the Conduit's routes.

The navigation shows a section to a person who can open at least one page in it. A page is listed with the read its first screen makes
and the checks that read declares (a right, or `place:rules`, the Rules and alerts gate). If the table named fewer checks than the
route, a reader would be shown a link to a page that refuses them; if more, a reader who can open the page would be shown no link. So
each listed page's checks must be exactly its route's declared checks (its decorator's and its signature's, as `test_place_routes.py`
reads them), save that the queue's shared read gives its rows only to the gate's holders (`require_queue_rows`, a role check made in a
dependency with no `required_place`), recorded as `place:rules` with `"rows": true`. A `place` entry is the place's own entry, which
`test_place_routes.py` already holds to exactly the single rights that open the place.

Which test fails (rule 12): a check missing from the table, or one too many -> `test_each_page_s_checks_are_its_route_s`; a read naming
no route -> `test_each_page_names_a_route_the_conduit_answers`; shown red on a planted table in the shapes those defects take (rule 15)
-> `test_a_planted_table_is_refused`.
"""
from __future__ import annotations

import json
from pathlib import Path

from fastapi.routing import APIRoute

TABLE = Path(__file__).resolve().parents[4] / "OspreyFlow_Core/apps/pages/server/navSections.json"
PLACES_JSON = Path(__file__).resolve().parents[4] / "OspreyFlow_Core/packages/glass-shared/src/shell/places.json"


def _routes() -> dict[str, APIRoute]:
    from services.api.app import app

    return {f"{method} {r.path}": r for r in app.routes if isinstance(r, APIRoute) for method in r.methods}


def _checks_of(dependant: object) -> set[str]:
    from services.api import app as conduit

    found: set[str] = set()
    for dependency in dependant.dependencies:  # type: ignore[attr-defined]
        call = dependency.call
        right = getattr(call, "required_right", None)
        if right is not None:
            found.add(str(right))
        place = getattr(call, "required_place", None)
        if place is not None:
            found.add(f"place:{place}")
        if call is conduit.require_queue_rows:
            found.add("rows")
        found |= _checks_of(dependency)
    return found


def _route_checks(route: APIRoute) -> set[str]:
    checks = _checks_of(route.dependant)
    # The rows' check passes a holder of the gate (and the Reports Viewer, by role, whom the pages cannot tell from their rights).
    return (checks - {"rows"}) | ({"place:rules"} if "rows" in checks else set())


def _problems(table: dict, routes: dict[str, APIRoute]) -> list[str]:
    problems: list[str] = []
    places = {p["id"] for p in json.loads(PLACES_JSON.read_text(encoding="utf-8"))["places"]}
    for section in table["sections"]:
        if section["place"] not in places:
            problems.append(f"{section['place']}: not a place of places.json")
        for page in section["pages"]:
            if page.get("entry") == "place":
                continue
            route = routes.get(page["read"])
            if route is None:
                problems.append(f"{page['path']}: {page['read']} is no route of the Conduit")
                continue
            want = _route_checks(route)
            have = set(page["checks"])
            if have != want:
                problems.append(f"{page['path']}: the table says {sorted(have)}, {page['read']} checks {sorted(want)}")
            if ("rows" in _checks_of(route.dependant)) != bool(page.get("rows")):
                problems.append(f"{page['path']}: rows is {bool(page.get('rows'))}, the route's rows check says otherwise")
    return problems


def _table() -> dict:
    return json.loads(TABLE.read_text(encoding="utf-8"))


def test_each_page_names_a_route_the_conduit_answers() -> None:
    routes = _routes()
    missing = [p["read"] for s in _table()["sections"] for p in s["pages"] if p.get("entry") != "place" and p["read"] not in routes]
    assert missing == []


def test_each_page_s_checks_are_its_route_s() -> None:
    assert _problems(_table(), _routes()) == []


def test_every_place_has_a_section() -> None:
    places = [p["id"] for p in json.loads(PLACES_JSON.read_text(encoding="utf-8"))["places"]]
    assert sorted(s["place"] for s in _table()["sections"]) == sorted(places)


def test_a_planted_table_is_refused() -> None:
    routes = _routes()
    real = _table()

    def planted(change) -> dict:
        table = json.loads(json.dumps(real))
        change(table)
        return table

    def rules_page(table: dict, path: str) -> dict:
        return next(p for s in table["sections"] if s["place"] == "rules" for p in s["pages"] if p["path"] == path)

    # An alert's page listed without the gate: a reader with the queue's read alone would be shown a link the route refuses.
    no_gate = planted(lambda t: rules_page(t, "/alerts")["checks"].remove("place:rules"))
    assert any(p.startswith("/alerts: the table says") for p in _problems(no_gate, routes))
    # A right the route does not ask, on a page still listed (Reports left the section, owner 14:55; the G4-RA review's M1).
    extra = planted(lambda t: rules_page(t, "/rules")["checks"].append("keep_watches"))
    assert any(p.startswith("/rules: the table says") for p in _problems(extra, routes))
    # The queue without its rows mark, and a read that is no route.
    no_rows = planted(lambda t: rules_page(t, "/alert-queue").pop("rows"))
    assert any(p.startswith("/alert-queue: rows is False") for p in _problems(no_rows, routes))
    gone = planted(lambda t: rules_page(t, "/watches").update(read="GET /v1/investigations/{investigation_id}/no-such"))
    assert any("is no route of the Conduit" in p for p in _problems(gone, routes))
