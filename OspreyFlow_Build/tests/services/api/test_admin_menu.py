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
from services.api.admin_menu import MENU_ROWS, ON_THE_ROLES_PAGE, MenuRefused, level_of, rights_with

from schemas.rights import ROLE_RIGHTS, Right


def _row(row_id: str):  # type: ignore[no-untyped-def]
    return next(r for r in MENU_ROWS if r.id == row_id)


def test_every_right_is_in_exactly_one_row() -> None:
    seen: dict[Right, str] = {}
    for row in MENU_ROWS:
        for right in row.read | row.work:
            assert right not in seen, f"{right} is in {seen[right]} and {row.id}"
            seen[right] = row.id
    # A right the grid never gives (C3) is in no row, and only those.
    assert set(seen) | ON_THE_ROLES_PAGE == set(Right), f"in no row: {sorted(set(Right) - set(seen))}"
    assert not set(seen) & ON_THE_ROLES_PAGE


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


def test_held_rows_sit_in_the_load_data_row() -> None:
    """ADR-112 Amendment 13 decision 2 (R128): held rows are a dataset's, so their two rights are
    Load data's work, not Rules and alerts'."""
    held = {Right.READ_HELD_ROWS, Right.DECIDE_HELD_ROWS}
    by_name = {r.name: r for r in MENU_ROWS}
    assert held <= by_name["Load data"].work
    assert not held & (by_name["Rules and alerts"].read | by_name["Rules and alerts"].work)


def test_the_board_row_is_submit_data() -> None:
    """FC8 (R94, R127 Q3) met FC13 at landing C3: draw_on_boards and promote_to_dataset are retired
    for submit_data, so the Board row is the prototype's Board (`work: [submit]`) (the conductor's
    C-2205)."""
    assert _row("board").work == {Right.SUBMIT_DATA} and not _row("board").read


def test_a_row_with_no_right_of_its_own_offers_hidden_alone() -> None:
    """A row with no right of its own, read, worked or shown, offers Hidden alone: Work there would
    write no right, so it is refused, and every role reads Hidden."""
    from services.api.admin_menu import MenuRow

    empty = MenuRow("none", "Nothing", frozenset(), frozenset())
    assert empty.levels == ("hidden",)
    with pytest.raises(MenuRefused):
        rights_with(frozenset(), empty, "work")
    assert level_of(ROLE_RIGHTS["analyst"], empty) == "hidden"


def test_submitted_data_shows_verify_and_never_gives_it() -> None:
    """C-2205, the owner's option (c) (9 December): Submitted data's row opens on Verify and the
    menu shows it, but Verify stays one of the roles page's finer rights (R94, FS1), so no level
    set in the grid gives or takes it."""
    row = _row("submitted")
    assert row.shown == {Right.VERIFY_SUBMITTED}
    assert not row.read and not row.work
    assert {Right.VERIFY_SUBMITTED, Right.MERGE_SUBMITTED} <= ON_THE_ROLES_PAGE
    # Shown: a role holding Verify, where the frame opens the Glass, reads Work; one without, Hidden.
    opened = frozenset({Right.INVESTIGATE})
    assert level_of(opened | {Right.VERIFY_SUBMITTED}, row) == "work"
    assert level_of(opened, row) == "hidden"
    assert level_of(ROLE_RIGHTS["analyst"], row) == "work"
    assert level_of(ROLE_RIGHTS["data_engineer"], row) == "hidden"
    # Never given or taken in the grid: every level is refused, Hidden included.
    assert row.levels == ()
    for level in ("hidden", "read", "work"):
        with pytest.raises(MenuRefused) as refused:
            rights_with(opened | {Right.VERIFY_SUBMITTED}, row, level)
        assert refused.value.error == "level_not_offered"
        assert "role's page" in refused.value.message


def test_a_roles_level_is_read_from_its_rights() -> None:
    cases, reports, admin = _row("cases"), _row("reports"), _row("admin")
    assert level_of(frozenset(), cases) == "hidden"
    assert level_of(frozenset({Right.INVESTIGATE}), cases) == "read"
    assert level_of(frozenset({Right.INVESTIGATE, Right.EDIT_GRAPH}), cases) == "work"
    # Share case opens Analyse networks (the frame's table), so a role holding it alone has Work there, as the frame shows it.
    # C2 (R90): work_cases and read_cases in place of share_case.
    assert level_of(frozenset({Right.WORK_CASES}), cases) == "work"
    # read_cases alone opens no place in the frame's table (places.json), so Hidden there, as the frame shows it.
    assert level_of(frozenset({Right.READ_CASES}), cases) == "hidden"
    assert level_of(frozenset({Right.INVESTIGATE, Right.READ_CASES}), cases) == "read"
    # Board's right alone opens no place: Hidden, as the frame shows it.
    assert level_of(frozenset({Right.SUBMIT_DATA}), _row("board")) == "hidden"
    assert level_of(frozenset({Right.READ_REPORTS}), reports) == "read"
    assert level_of(ROLE_RIGHTS["osprey-admin"], admin) == "work"
    assert level_of(ROLE_RIGHTS["analyst"], admin) == "hidden"
    # C2 (R90): the Reports viewer holds read_cases and reads the unit's cases.
    assert level_of(ROLE_RIGHTS["reports_viewer"], cases) == "read"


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
    # Rules and alerts offers Hidden and Work: its place needs a Work right beside the queue.
    assert rules.levels == ("hidden", "work")
    assert rules.read | rules.work <= rights_with(start, rules, "work")


def test_a_level_the_row_does_not_offer_is_refused() -> None:
    board = _row("board")
    assert board.levels == ("hidden", "work")
    with pytest.raises(MenuRefused):
        rights_with(frozenset(), board, "read")
    assert _row("cases").levels == ("hidden", "read", "work")


# --- The Menu says what the frame shows (FC13 review M1; R101: "one source of truth") ---------------------------------------
# The reviewer's probes (`~/v075-review-fc13-scratch/probe.py`, `probe2.py`), as tests: for every built-in role and every row, the
# Menu's level is not Hidden exactly when the frame offers the row's place (`places_table.opens`, held to `places.json` by
# `test_places_table.py`) and the role holds one of the row's rights; and each row's level set alone either opens the row's place
# or is refused with its reason (R101: "combinations refused with a reason").


def test_for_every_built_in_role_the_menu_says_what_the_frame_shows() -> None:
    from services.api.places_table import opens

    wrong = []
    for role, rights in ROLE_RIGHTS.items():
        for row in MENU_ROWS:
            # A shown right opens the row as its own do (C-2205 (c): Submitted data shows Verify).
            shown = opens(row.place, rights) and bool(rights & (row.read | row.work | row.shown))
            if (level_of(rights, row) != "hidden") != shown:
                wrong.append(f"{role} {row.id}: menu {level_of(rights, row)}, frame {'shows' if shown else 'hides'} {row.place}")
    assert wrong == []


def test_each_rows_level_set_alone_opens_its_place_or_is_refused_with_a_reason() -> None:
    from services.api.places_table import opens

    wrong = []
    for row in MENU_ROWS:
        for level in row.levels:
            if level == "hidden":
                continue
            try:
                written = rights_with(frozenset(), row, level)
            except MenuRefused as refused:
                assert refused.message, (row.id, level)
                continue
            if not opens(row.place, written):
                wrong.append(f"{row.id} {level}: written, yet the frame does not show {row.place}")
    assert wrong == []


def test_hidden_takes_every_one_of_the_rows_rights_away() -> None:
    for role, rights in ROLE_RIGHTS.items():
        # A row offering no level (C-2205 (c)) refuses Hidden too: the showing case holds it.
        for row in (r for r in MENU_ROWS if "hidden" in r.levels):
            assert not rights_with(rights, row, "hidden") & (row.read | row.work), (role, row.id)
