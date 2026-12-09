"""Admin › Menu: the rights by place (0.7.5 lane B2, FC13; the owner's ruling R101, as
TASKS_BY_AREA's decision column and the final prototype's `admin` › Menu draw it: "Hidden takes
the place's rights away, so it leaves the menu and its pages refuse; Read opens it to read; Work
adds its actions. Finer rights inside a place, such as Verify and Merge, are on each role's
page").

**One source of truth.** The menu stores nothing of its own about roles: a role's level in a row is
worked out from its rights (`level_of`), and setting a level writes rights (`rights_with`), saved
as the custom role's next version through the custom role store, with the same refusals as making a
role (`custom_roles.role_refusal`, the last people manager). Built-in roles are fixed.

**The rows.** Each right is in exactly one row, so changing one row never changes another
(`test_admin_menu.py`). Whether a row's place is open is the frame's table alone
(`places_table.py`, held to `places.json`): a row is Hidden unless the frame offers its place and
the role holds one of its rights. Read is the row's `read` rights; Work adds its `work` rights. A
row with no `read` right offers Hidden and Work alone. Until FS1 (Submit, Verify, Merge) and FC12
(Reports' Create and Edit) bring their rights, Submitted data and Dossiers offer Hidden and Work,
and Reports Hidden and Read (the lane's report names the difference from the prototype).

**Admin's Work** goes only to a role for administrators: one that already holds an administration
right (made "based on Administrator"); anything else is refused in the prototype's words
(`ADMIN_NEEDS_ADMINISTRATORS`).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from schemas.rights import ADMINISTRATION_RIGHTS, Right

from .places_table import PLACE_NAMES, opens

R = Right

Level = Literal["hidden", "read", "work"]


@dataclass(frozen=True)
class MenuRow:
    id: str
    name: str
    read: frozenset[Right]
    work: frozenset[Right]
    #: The place the row is part of, as the frame names it (`places_table.py`).
    place: str = "glass"
    #: Rights the row opens on and shows, but never writes: each is on the roles page
    #: (`ON_THE_ROLES_PAGE`). C-2205, the owner's option (c): Submitted data shows Verify.
    shown: frozenset[Right] = frozenset()

    @property
    def levels(self) -> tuple[Level, ...]:
        # A row that only shows a right offers no level: the grid never gives or takes that right.
        if self.shown and not (self.read or self.work):
            return ()
        # A row with no right of its own offers Hidden alone.
        return (
            ("hidden", "read", "work")
            if self.read and self.work
            else ("hidden", "read")
            if self.read
            else ("hidden", "work")
            if self.work
            else ("hidden",)
        )


def _row(
    row_id: str,
    name: str,
    *,
    read: set[Right] | None = None,
    work: set[Right] | None = None,
    shown: set[Right] | None = None,
) -> MenuRow:
    place = {"loaddata": "ingest", "review": "ingest", "rules": "rules", "admin": "admin"}.get(
        row_id, "glass"
    )
    return MenuRow(
        row_id,
        name,
        frozenset(read or set()),
        frozenset(work or set()),
        place,
        frozenset(shown or set()),
    )


#: Rights the menu's grid never gives: each is a finer right, given on a role's own page by its
#: holder (R101: "finer rights stay on the role's page"). C3: Manage the organisation, which no
#: built-in role holds and only its holder gives, so Work on Admin in the grid never hands it out.
#: FS1 (R94): Verify and Merge, the finer rights the prototype names as the roles page's own.
ON_THE_ROLES_PAGE: frozenset[Right] = frozenset(
    {R.MANAGE_ORGANISATION, R.VERIFY_SUBMITTED, R.MERGE_SUBMITTED}
)

MENU_ROWS: tuple[MenuRow, ...] = (
    _row(
        "cases",
        "Cases: graph, map, timeline",
        # C2 (R90): work_cases and read_cases in place of share_case.
        read={R.INVESTIGATE, R.RUN_ANALYSIS, R.TRACE_OWNERSHIP, R.READ_CASES},
        work={
            R.CREATE_CASE,
            R.WORK_CASES,
            R.REMOVE_CASE,
            R.EXPORT,
            R.EXPORT_OVERRIDE,
            R.EDIT_GRAPH,
            R.CONFIRM_INFERRED,
            R.EXTRACT_FILES,
            R.RESOLVE_ENTITIES,
            R.ASK_MODEL,
            R.PROPOSE_TYPES,
            R.MANAGE_STRENGTH_INFLUENCERS,
            # ADR-112 Amendment 11: a site plan is added in a case's Maps and sites.
            R.ADD_SITE_PLANS,
        },
    ),
    # FC8 (R94, R127 Q3), met at landing C3: drawing on a board is submitting, so the Board row
    # is Submit data, as the prototype's Board (`work: [submit]`) (the conductor's C-2205).
    _row("board", "Board", work={R.SUBMIT_DATA}),
    # C-2205, the owner's option (c) (9 December): Submitted data opens on Verify and the menu
    # shows it, but Verify stays on the roles page (R94, FS1), so the grid never gives it.
    _row("submitted", "Submitted data", shown={R.VERIFY_SUBMITTED}),
    _row(
        "reports",
        "Reports",
        read={R.READ_REPORTS, R.READ_REPORT_FEED, R.READ_DATA_FEEDS},
    ),
    _row("dossiers", "Dossiers", work={R.RECORD_ASSESSMENT}),
    _row(
        "loaddata",
        "Load data",
        work={
            R.EDIT_PIPELINES,
            R.VERIFY_PIPELINES,
            R.PUBLISH_PIPELINES,
            R.RUN_PIPELINES,
            R.SCHEDULE_PIPELINES,
            R.ADD_INGEST_FILES,
            R.REVERT_LOADS,
            R.EDIT_TARGET_MODEL,
            R.WRITE_SQL_TRANSFORMS,
            R.READ_STORE_COMMANDS,
            # ADR-112 Amendment 13 (R128): held rows are a dataset's, so Load data's.
            R.READ_HELD_ROWS,
            R.DECIDE_HELD_ROWS,
        },
    ),
    _row(
        "review",
        "Review submitted data",
        work={R.REVIEW_PROMOTIONS, R.ACCEPT_TYPES, R.MERGE_DATASETS},
    ),
    _row(
        "rules",
        "Rules and alerts",
        work={
            R.READ_ALERT_QUEUE,
            R.READ_RULE_AUDIT,
            R.TRIAGE_ALERTS,
            R.AUTHOR_RULES,
            R.DEPLOY_RULES,
            R.KEEP_WATCHES,
            R.LOAD_SCREENING_LISTS,
        },
    ),
    _row("admin", "Admin", work=set(ADMINISTRATION_RIGHTS) - ON_THE_ROLES_PAGE),
)

ROWS_BY_ID: dict[str, MenuRow] = {row.id: row for row in MENU_ROWS}

#: The built-in roles in the Menu, in the prototype's order and words (FC13 review S2).
MENU_ROLE_ORDER: tuple[str, ...] = (
    "analyst",
    "reports_viewer",
    "data_engineer",
    "rule_author",
    "osprey-admin",
)
MENU_ROLE_NAMES: dict[str, str] = {
    "analyst": "Analyst",
    "reports_viewer": "Reports viewer",
    "data_engineer": "Data engineer",
    "rule_author": "Rule author",
    "osprey-admin": "Administrator",
}

#: The row that opens each place, named in a refusal of a row that cannot open it alone.
OPENERS: dict[str, str] = {
    "glass": "Cases: graph, map, timeline",
    "ingest": "Load data",
    "rules": "Rules and alerts",
    "admin": "Admin",
}

ADMIN_NEEDS_ADMINISTRATORS = (
    "Admin can only go to a role for administrators: make one based on Administrator"
)


class MenuRefused(Exception):
    """A change the menu refuses, in words, before anything is written."""

    def __init__(self, error: str, message: str) -> None:
        super().__init__(message)
        self.error = error
        self.message = message


def level_of(rights: frozenset[Right], row: MenuRow) -> Level:
    """A role's level in a row, from its rights alone, as the frame shows it: Hidden unless the
    frame offers the row's place
    (`places_table.opens`, held to `places.json`) and the role holds one of the row's rights."""
    if not opens(row.place, rights) or not rights & (row.read | row.work | row.shown):
        return "hidden"
    if rights & row.work and (not row.read or rights & row.read):
        return "work"
    return "read" if rights & row.read else "work"


def rights_with(rights: frozenset[Right], row: MenuRow, level: str) -> frozenset[Right]:
    """The rights a role holds once its level in `row` is `level`: that row's rights replaced,
    every other right kept.
    """
    if not row.levels:
        raise MenuRefused(
            "level_not_offered",
            f"{row.name} shows {', '.join(sorted(r.value for r in row.shown))}, which is given on "
            "each role's page, not here",
        )
    if level not in row.levels:
        raise MenuRefused(
            "level_not_offered", f"{row.name} offers {', '.join(row.levels)}, not {level}"
        )
    kept = rights - row.read - row.work
    if level == "hidden":
        return kept
    written = kept | row.read if level == "read" else kept | row.read | row.work
    # R101: "combinations refused with a reason". A level whose rights do not open the row's place
    # would be said in the Menu and shown nowhere: refused, naming the row that opens the place.
    if not opens(row.place, written):
        opener = OPENERS[row.place]
        raise MenuRefused(
            "needs_its_place",
            f"{row.name} can only be given to a role that opens {PLACE_NAMES[row.place]}: "
            f"give it Read or Work on {opener} first",
        )
    return written


def admin_refusal(before: frozenset[Right], row: MenuRow, level: str) -> None:
    """Admin's Work to a role that holds no administration right is refused (the prototype's
    words).
    """
    if row.id == "admin" and level == "work" and not before & ADMINISTRATION_RIGHTS:
        raise MenuRefused("admin_needs_an_administrators_role", ADMIN_NEEDS_ADMINISTRATORS)


# --------------------------------------------------------------------------------------------- the
# answers


class MenuRowAnswer(BaseModel):
    id: str
    name: str
    levels: list[Level]
    #: The rights the row opens on and shows, given on each role's page (C-2205 (c)).
    shown: list[str] = []


class MenuRoleAnswer(BaseModel):
    id: str
    name: str
    built_in: bool
    levels: dict[str, Level]


class MenuAnswer(BaseModel):
    """`GET /v1/admin/menu`: each row, each role's level in it (built-in roles first, then the
    custom roles), and the order.
    """

    rows: list[MenuRowAnswer]
    roles: list[MenuRoleAnswer]
    order: list[str]


class MenuChange(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: str = Field(min_length=1, max_length=200)
    row: str
    level: Level


class MenuChanges(BaseModel):
    """`PUT /v1/admin/menu`'s body: custom roles' levels, saved all or nothing."""

    model_config = ConfigDict(extra="forbid")

    changes: list[MenuChange] = Field(max_length=500)


class MenuSaved(BaseModel):
    saved: int
    menu: MenuAnswer


class MenuOrder(BaseModel):
    model_config = ConfigDict(extra="forbid")

    order: list[str]


def role_answer(
    role_id: str, name: str, rights: frozenset[Right], *, built_in: bool
) -> MenuRoleAnswer:
    return MenuRoleAnswer(
        id=role_id,
        name=name,
        built_in=built_in,
        levels={row.id: level_of(rights, row) for row in MENU_ROWS},
    )


def rows_answer() -> list[MenuRowAnswer]:
    return [
        MenuRowAnswer(
            id=row.id,
            name=row.name,
            levels=list(row.levels),
            shown=sorted(r.value for r in row.shown),
        )
        for row in MENU_ROWS
    ]


__all__ = [
    "ADMIN_NEEDS_ADMINISTRATORS",
    "MENU_ROWS",
    "ROWS_BY_ID",
    "MenuAnswer",
    "MenuChange",
    "MenuChanges",
    "MenuOrder",
    "MenuRefused",
    "MenuRow",
    "MenuSaved",
    "admin_refusal",
    "level_of",
    "rights_with",
    "role_answer",
    "rows_answer",
]
