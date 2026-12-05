"""Admin › Menu's rows, the rights by place (0.7.5 lane B2, FC13; the owner's ruling R101, from TASKS_BY_AREA's decision column
and the final prototype's `admin` › Menu: "Hidden takes the place's rights away, so it leaves the menu and its pages refuse; Read
opens it to read; Work adds its actions"). The rows are `services/api/admin_menu.py`'s `MENU_ROWS`; a role's level in a row is worked
out from its rights alone, and setting a level writes rights alone, so the menu and the roles are one source of truth.

Which test fails if it is broken (rule 12):
- a right in no row, or in two (one row's change would change another, or a right would be out of the menu's reach) -> the "once"
  case;
- a row that opens on a right outside its own sets, or a Read set that does not open the row -> the "opens" case;
- a role's level read wrongly (Hidden while it holds the opening right; Work without a Work right) -> the levels cases;
- Hidden leaving a row's right behind, Read keeping a Work right, Work missing one -> the setting cases;
- a level a row does not offer accepted -> the offered case.
"""

from __future__ import annotations

import pytest
from services.api.admin_menu import MENU_ROWS, MenuRefused, level_of, rights_with

from schemas.rights import ROLE_RIGHTS, Right


def _row(row_id: str):  # type: ignore[no-untyped-def]
    return next(r for r in MENU_ROWS if r.id == row_id)


def test_every_right_is_in_exactly_one_row() -> None:
    seen: dict[Right, str] = {}
    for row in MENU_ROWS:
        for right in row.read | row.work:
            assert right not in seen, f"{right} is in {seen[right]} and {row.id}"
            seen[right] = row.id
    assert set(seen) == set(Right), f"in no row: {sorted(set(Right) - set(seen))}"


def test_each_row_opens_on_its_own_rights_and_a_read_set_opens_its_row() -> None:
    for row in MENU_ROWS:
        assert row.opens and row.opens <= row.read | row.work, row.id
        if row.read:
            assert row.opens <= row.read, row.id
        assert not row.read & row.work, row.id


def test_the_rows_are_the_prototypes_in_its_order() -> None:
    assert [r.name for r in MENU_ROWS] == [
        "Cases: graph, map, timeline",
        "Board",
        "Submitted data",
        "Reports",
        "Dossiers",
        "Load data",
        "Review submitted data",
        "Rules and alerts",
        "Admin",
    ]


def test_a_roles_level_is_read_from_its_rights() -> None:
    cases, reports, admin = _row("cases"), _row("reports"), _row("admin")
    assert level_of(frozenset(), cases) == "hidden"
    assert level_of(frozenset({Right.INVESTIGATE}), cases) == "read"
    assert level_of(frozenset({Right.INVESTIGATE, Right.EDIT_GRAPH}), cases) == "work"
    # A Work right without the right that opens the row leaves the row hidden: the menu would not show the place.
    assert level_of(frozenset({Right.SHARE_CASE}), cases) == "hidden"
    assert level_of(frozenset({Right.READ_REPORTS}), reports) == "read"
    assert level_of(ROLE_RIGHTS["osprey-admin"], admin) == "work"
    assert level_of(ROLE_RIGHTS["analyst"], admin) == "hidden"
    assert level_of(ROLE_RIGHTS["reports_viewer"], cases) == "hidden"


def test_setting_a_level_writes_that_rows_rights_alone() -> None:
    cases, rules = _row("cases"), _row("rules")
    start = frozenset({Right.INVESTIGATE, Right.EDIT_GRAPH, Right.READ_ALERT_QUEUE, Right.TRIAGE_ALERTS})
    hidden = rights_with(start, cases, "hidden")
    assert not hidden & (cases.read | cases.work)
    assert {Right.READ_ALERT_QUEUE, Right.TRIAGE_ALERTS} <= hidden
    read = rights_with(start, cases, "read")
    assert read & (cases.read | cases.work) == cases.read
    assert level_of(read, cases) == "read"
    work = rights_with(start, cases, "work")
    assert cases.read | cases.work <= work
    assert level_of(work, cases) == "work"
    assert rights_with(start, rules, "read") & (rules.read | rules.work) == rules.read


def test_a_level_the_row_does_not_offer_is_refused() -> None:
    board = _row("board")
    assert board.levels == ("hidden", "work")
    with pytest.raises(MenuRefused):
        rights_with(frozenset(), board, "read")
    assert _row("cases").levels == ("hidden", "read", "work")
