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
(`test_admin_menu.py`). A row opens on the rights in `opens` (the place's own rights, as
`places.json` opens it): without one of them the row is Hidden, whatever else the role holds. Read
is the row's `read` rights; Work adds its `work` rights. A row with no `read` right offers Hidden
and Work alone. Until FS1 (Submit, Verify, Merge) and FC12 (Reports' Create and Edit) bring their
rights, Submitted data and Dossiers offer Hidden and Work, and Reports Hidden and Read (the lane's
report names the difference from the prototype).

**Admin's Work** goes only to a role for administrators: one that already holds an administration
right (made "based on Administrator"); anything else is refused in the prototype's words
(`ADMIN_NEEDS_ADMINISTRATORS`).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from schemas.rights import ADMINISTRATION_RIGHTS, Right

R = Right

Level = Literal["hidden", "read", "work"]


@dataclass(frozen=True)
class MenuRow:
    id: str
    name: str
    #: The rights that open the row: without one, it is Hidden.
    opens: frozenset[Right]
    read: frozenset[Right]
    work: frozenset[Right]
    #: The place the row is part of, as the frame names it (`places_table.py`).
    place: str = "glass"

    @property
    def levels(self) -> tuple[Level, ...]:
        return (
            ("hidden", "read", "work")
            if self.read and self.work
            else ("hidden", "read")
            if self.read
            else ("hidden", "work")
        )


def _row(
    row_id: str,
    name: str,
    *,
    opens: set[Right],
    read: set[Right] | None = None,
    work: set[Right] | None = None,
) -> MenuRow:
    place = {"loaddata": "ingest", "review": "ingest", "rules": "rules", "admin": "admin"}.get(row_id, "glass")
    return MenuRow(
        row_id, name, frozenset(opens), frozenset(read or set()), frozenset(work or set()), place
    )


MENU_ROWS: tuple[MenuRow, ...] = (
    _row(
        "cases",
        "Cases: graph, map, timeline",
        opens={R.INVESTIGATE},
        read={R.INVESTIGATE, R.RUN_ANALYSIS, R.TRACE_OWNERSHIP},
        work={
            R.CREATE_CASE,
            R.SHARE_CASE,
            R.REMOVE_CASE,
            R.EXPORT,
            R.EXPORT_OVERRIDE,
            R.EDIT_GRAPH,
            R.CONFIRM_INFERRED,
            R.EXTRACT_FILES,
            R.RESOLVE_ENTITIES,
            R.ASK_MODEL,
            R.PROPOSE_LINK_TYPE,
            R.PROPOSE_TYPES,
            R.MANAGE_STRENGTH_INFLUENCERS,
        },
    ),
    _row("board", "Board", opens={R.DRAW_ON_BOARDS}, work={R.DRAW_ON_BOARDS}),
    _row("submitted", "Submitted data", opens={R.PROMOTE_TO_DATASET}, work={R.PROMOTE_TO_DATASET}),
    _row(
        "reports",
        "Reports",
        opens={R.READ_REPORTS},
        read={R.READ_REPORTS, R.READ_REPORT_FEED, R.READ_DATA_FEEDS},
    ),
    _row("dossiers", "Dossiers", opens={R.RECORD_ASSESSMENT}, work={R.RECORD_ASSESSMENT}),
    _row(
        "loaddata",
        "Load data",
        opens={R.EDIT_PIPELINES},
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
        },
    ),
    _row(
        "review",
        "Review submitted data",
        opens={R.REVIEW_PROMOTIONS, R.ACCEPT_TYPES, R.MERGE_DATASETS},
        work={R.REVIEW_PROMOTIONS, R.ACCEPT_TYPES, R.MERGE_DATASETS},
    ),
    _row(
        "rules",
        "Rules and alerts",
        opens={R.READ_ALERT_QUEUE},
        read={R.READ_ALERT_QUEUE, R.READ_RULE_AUDIT, R.READ_HELD_ROWS},
        work={
            R.TRIAGE_ALERTS,
            R.AUTHOR_RULES,
            R.DEPLOY_RULES,
            R.DECIDE_HELD_ROWS,
            R.KEEP_WATCHES,
            R.LOAD_SCREENING_LISTS,
        },
    ),
    _row("admin", "Admin", opens=set(ADMINISTRATION_RIGHTS), work=set(ADMINISTRATION_RIGHTS)),
)

ROWS_BY_ID: dict[str, MenuRow] = {row.id: row for row in MENU_ROWS}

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
    """A role's level in a row, from its rights alone."""
    if not rights & row.opens:
        return "hidden"
    if rights & row.work and (not row.read or rights & row.read):
        return "work"
    return "read" if rights & row.read else "work"


def rights_with(rights: frozenset[Right], row: MenuRow, level: str) -> frozenset[Right]:
    """The rights a role holds once its level in `row` is `level`: that row's rights replaced,
    every other right kept.
    """
    if level not in row.levels:
        raise MenuRefused(
            "level_not_offered", f"{row.name} offers {', '.join(row.levels)}, not {level}"
        )
    kept = rights - row.read - row.work
    if level == "hidden":
        return kept
    if level == "read":
        return kept | row.read
    return kept | row.read | row.work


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
    return [MenuRowAnswer(id=row.id, name=row.name, levels=list(row.levels)) for row in MENU_ROWS]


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
