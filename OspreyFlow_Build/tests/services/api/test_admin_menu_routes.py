"""Admin › Menu's routes (0.7.5 lane B2, FC13; the owner's ruling R101, from TASKS_BY_AREA's decision column and the final
prototype's `admin` › Menu). The real app, `require_right` and the routes run; the role and places stores are the stand-ins of
`test_admin_roles_routes.py` (whose `world` this file shares) and one here holding the menu's order as the real table holds it.

    GET /v1/admin/menu          Manage people: each row, each role's level in it, and the menu's order
    PUT /v1/admin/menu          Manage people: custom roles' levels, each a new version of the role, all or nothing
    PUT /v1/admin/menu/order    Administer system: the four places' order (Help is always last and never stored)
    GET /v1/me/rights           anyone signed in: also the menu's order, so the frame draws the places in it

Which test fails if it is broken (rule 12; each check shown red by removing it, the lane's report):
- a route answered without its right (rule 4)                                    -> test_every_menu_route_refuses_without_its_right
- a built-in role changed                                                         -> test_a_built_in_role_is_refused_and_nothing_written
- Admin's rights given to a role that is not an administrators' role               -> test_work_on_admin_needs_a_role_for_administrators
- part of a refused save written (one role changed, another refused)               -> the same two cases (nothing written)
- the role-making refusals skipped (a right the giver does not hold, a pair, the last people manager)
                                                                                    -> test_the_role_refusals_hold_through_the_menu
- a change not audited, or written as something other than the role's next version -> test_a_saved_level_is_the_roles_next_version_and_audited
- the order not a permutation of the four places, or not audited                  -> the order cases
- the order not given to the frame                                                 -> test_everyone_reads_the_order_with_their_rights
"""

from __future__ import annotations

from collections.abc import Iterator
from types import SimpleNamespace
from typing import Any

import pytest
from services.api.app import app

from schemas.rights import Right
from tests.services.api.test_admin_roles_routes import _as, world  # noqa: F401  (the shared world)


class _Places:
    """The places store as the real one holds the menu's order: the four places, or none kept (the default order)."""

    def __init__(self) -> None:
        self.kept: list[str] | None = None
        self.changes: list[list[str]] = []

    async def hidden(self) -> list[str]:
        return []

    async def order(self) -> list[str] | None:
        return None if self.kept is None else list(self.kept)

    async def set_order(self, order: list[str], principal: Any, audit: Any) -> list[str]:
        from services.api.places_shown import checked_order

        wanted = checked_order(order)
        before = self.kept
        self.kept = wanted
        self.changes.append(wanted)
        await audit.record(principal=principal, action="menu_order_change",
                           resolved_query={"before": before, "order": wanted}, result_cardinality=len(wanted))  # fmt: skip
        return wanted


@pytest.fixture
def menu(world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch) -> Iterator[SimpleNamespace]:  # noqa: F811
    places = _Places()
    monkeypatch.setattr(app.state, "places_shown", places, raising=False)
    world.places = places
    yield world


def _levels(body: dict[str, Any], role_id: str) -> dict[str, str]:
    return next(r for r in body["roles"] if r["id"] == role_id)["levels"]


def test_every_menu_route_refuses_without_its_right(menu: SimpleNamespace) -> None:
    c = menu.client
    # Neither Manage people nor Administer system: an analyst.
    assert c.get("/v1/admin/menu", headers=_as("ana-1")).status_code == 403
    assert c.put("/v1/admin/menu", headers=_as("ana-1"), json={"changes": []}).status_code == 403
    assert c.put("/v1/admin/menu/order", headers=_as("ana-1"), json={"order": ["admin", "glass", "ingest", "rules"]}).status_code == 403
    # Manage people alone opens the rights table, not the order.
    assert c.get("/v1/admin/menu", headers=_as("ppl-1")).status_code == 200
    assert c.put("/v1/admin/menu/order", headers=_as("ppl-1"), json={"order": ["admin", "glass", "ingest", "rules"]}).status_code == 403
    assert menu.places.changes == []
    # No bearer at all.
    assert c.get("/v1/admin/menu").status_code == 401


def test_the_menu_reads_each_roles_level_and_the_order(menu: SimpleNamespace) -> None:
    body = menu.client.get("/v1/admin/menu", headers=_as("adm-1")).json()
    assert [r["id"] for r in body["rows"]] == ["cases", "board", "submitted", "reports", "dossiers", "loaddata", "review", "rules", "admin"]
    assert next(r for r in body["rows"] if r["id"] == "board")["levels"] == ["hidden", "work"]
    built = {r["id"]: r for r in body["roles"] if r["built_in"]}
    assert set(built) == {"analyst", "data_engineer", "osprey-admin", "reports_viewer", "rule_author"}
    assert built["osprey-admin"]["levels"]["admin"] == "work"
    # C2 (R90, ADR-112 Amendment 9): the Reports viewer holds read_cases, so reads the unit's cases.
    assert built["reports_viewer"]["levels"]["cases"] == "read"
    assert built["reports_viewer"]["levels"]["reports"] == "read"
    # The custom role "Intel desk" (investigate, read_reports): read on cases and reports, hidden elsewhere.
    desk = _levels(body, "r1")
    assert (desk["cases"], desk["reports"], desk["board"], desk["admin"]) == ("read", "read", "hidden", "hidden")
    assert next(r for r in body["roles"] if r["id"] == "r1")["built_in"] is False
    assert body["order"] == ["glass", "ingest", "rules", "admin"]


def test_a_saved_level_is_the_roles_next_version_and_audited(menu: SimpleNamespace) -> None:
    reply = menu.client.put("/v1/admin/menu", headers=_as("adm-1"), json={"changes": [{"role": "r1", "row": "board", "level": "work"}, {"role": "r1", "row": "reports", "level": "hidden"}]})
    assert reply.status_code == 200, reply.text
    assert reply.json()["saved"] == 2
    role = menu.roles.roles["r1"]
    assert role.version == 2
    assert set(role.rights) == {Right.INVESTIGATE, Right.SUBMIT_DATA}
    entry = menu.audit.entries[-1]
    assert entry["action"] == "change_custom_role"
    assert entry["resolved_query"]["via"] == "menu"
    assert entry["resolved_query"]["after"]["rights"] == sorted(["investigate", "submit_data"])
    assert _levels(reply.json()["menu"], "r1")["board"] == "work"


def test_submitted_data_shows_verify_and_a_save_never_gives_it(menu: SimpleNamespace) -> None:
    """C-2205, the owner's option (c): the row says it opens on Verify, offers no level to set, and a
    save naming it is refused before anything is written (Verify is the roles page's, R94/FS1)."""
    body = menu.client.get("/v1/admin/menu", headers=_as("adm-1")).json()
    row = next(r for r in body["rows"] if r["id"] == "submitted")
    assert (row["shown"], row["levels"]) == (["verify_submitted"], [])
    assert next(r for r in body["rows"] if r["id"] == "board")["shown"] == []
    assert _levels(body, "analyst")["submitted"] == "work"
    assert _levels(body, "data_engineer")["submitted"] == "hidden"
    for level in ("work", "hidden"):
        reply = menu.client.put("/v1/admin/menu", headers=_as("adm-1"), json={"changes": [{"role": "r1", "row": "submitted", "level": level}]})
        assert reply.status_code == 422, reply.text
        assert reply.json()["detail"]["error"] == "level_not_offered"
    assert menu.roles.roles["r1"].version == 1
    assert menu.audit.entries == []


def test_a_built_in_role_is_refused_and_nothing_written(menu: SimpleNamespace) -> None:
    reply = menu.client.put("/v1/admin/menu", headers=_as("adm-1"), json={"changes": [{"role": "r1", "row": "board", "level": "work"}, {"role": "analyst", "row": "admin", "level": "work"}]})
    assert reply.status_code == 409
    assert reply.json()["detail"]["error"] == "built_in_role"
    assert menu.roles.roles["r1"].version == 1
    assert menu.audit.entries == []


def test_work_on_admin_needs_a_role_for_administrators(menu: SimpleNamespace) -> None:
    reply = menu.client.put("/v1/admin/menu", headers=_as("adm-1"), json={"changes": [{"role": "r1", "row": "board", "level": "work"}, {"role": "r1", "row": "admin", "level": "work"}]})
    assert reply.status_code == 409
    assert reply.json()["detail"] == {"error": "admin_needs_an_administrators_role", "message": "Admin can only go to a role for administrators: make one based on Administrator"}
    assert menu.roles.roles["r1"].version == 1
    # A role already for administrators may be given Admin's Work.
    menu.roles.seed("r9", "Desk admins", [Right.MANAGE_PEOPLE])
    assert menu.client.put("/v1/admin/menu", headers=_as("adm-1"), json={"changes": [{"role": "r9", "row": "admin", "level": "work"}]}).status_code == 200
    assert Right.ADMINISTER_SYSTEM in menu.roles.roles["r9"].rights


def test_the_role_refusals_hold_through_the_menu(menu: SimpleNamespace) -> None:
    # Both halves of a pair: Work on Cases (propose types) and on Review (accept types), the pair FC8 left
    # (`FORBIDDEN_PAIRS`; promote_to_dataset and review_promotions went with the Promote… sheet).
    paired = menu.client.put("/v1/admin/menu", headers=_as("adm-1"), json={"changes": [{"role": "r1", "row": "cases", "level": "work"}, {"role": "r1", "row": "review", "level": "work"}]})
    assert paired.status_code == 409
    assert menu.roles.roles["r1"].version == 1
    # A right the giver does not hold: Manage people alone cannot give Admin's other rights.
    menu.roles.seed("r9", "Desk admins", [Right.MANAGE_PEOPLE])
    given = menu.client.put("/v1/admin/menu", headers=_as("ppl-1"), json={"changes": [{"role": "r9", "row": "admin", "level": "work"}]})
    assert given.status_code == 409
    assert set(menu.roles.roles["r9"].rights) == {Right.MANAGE_PEOPLE}
    # An unknown role, row or level is not found or refused before anything is written.
    assert menu.client.put("/v1/admin/menu", headers=_as("adm-1"), json={"changes": [{"role": "nope", "row": "board", "level": "work"}]}).status_code == 404
    assert menu.client.put("/v1/admin/menu", headers=_as("adm-1"), json={"changes": [{"role": "r1", "row": "nope", "level": "work"}]}).status_code == 422
    assert menu.client.put("/v1/admin/menu", headers=_as("adm-1"), json={"changes": [{"role": "r1", "row": "board", "level": "read"}]}).status_code == 422


def test_the_order_is_a_permutation_of_the_four_places_and_audited(menu: SimpleNamespace) -> None:
    c = menu.client
    reply = c.put("/v1/admin/menu/order", headers=_as("adm-1"), json={"order": ["ingest", "glass", "rules", "admin"]})
    assert reply.status_code == 200, reply.text
    assert reply.json()["order"] == ["ingest", "glass", "rules", "admin"]
    assert menu.audit.entries[-1]["action"] == "menu_order_change"
    for bad in (["glass", "ingest", "rules"], ["glass", "ingest", "rules", "admin", "help"], ["glass", "glass", "rules", "admin"], ["glass", "ingest", "rules", "reports"]):
        refused = c.put("/v1/admin/menu/order", headers=_as("adm-1"), json={"order": bad})
        assert refused.status_code == 422, bad
    assert menu.places.changes == [["ingest", "glass", "rules", "admin"]]
    assert c.get("/v1/admin/menu", headers=_as("adm-1")).json()["order"] == ["ingest", "glass", "rules", "admin"]


def test_everyone_reads_the_order_with_their_rights(menu: SimpleNamespace) -> None:
    assert menu.client.get("/v1/me/rights", headers=_as("ana-1")).json()["place_order"] == ["glass", "ingest", "rules", "admin"]
    menu.places.kept = ["rules", "glass", "ingest", "admin"]
    assert menu.client.get("/v1/me/rights", headers=_as("ana-1")).json()["place_order"] == ["rules", "glass", "ingest", "admin"]


def test_a_row_whose_rights_alone_open_no_place_is_refused_with_its_reason(menu: SimpleNamespace) -> None:
    """FC13 review M1 (R101: "combinations refused with a reason"): Board's right alone opens no place, so a role that opens
    Analyse networks may be given it and one that does not is refused, naming the row that opens the place; nothing is written."""
    menu.roles.seed("r8", "Feeds desk", [Right.READ_DATA_FEEDS])
    ok = menu.client.put("/v1/admin/menu", headers=_as("adm-1"), json={"changes": [{"role": "r8", "row": "board", "level": "work"}]})
    assert ok.status_code == 200, ok.text
    menu.roles.seed("r7", "Admin helpers", [Right.MANAGE_PEOPLE])
    refused = menu.client.put("/v1/admin/menu", headers=_as("adm-1"), json={"changes": [{"role": "r7", "row": "board", "level": "work"}]})
    assert refused.status_code == 409
    assert refused.json()["detail"] == {
        "error": "needs_its_place",
        "message": "Board can only be given to a role that opens Analyse networks: give it Read or Work on Cases: graph, map, timeline first",
    }
    assert menu.roles.roles["r7"].version == 1
