"""The owners in the page service's table of not-yet-offered keyboard ids (slice GRAPH2; I7a's case (iii)).

`apps/pages/test/govuk/keyboard/pageRegistries.ts` lists every action id no GOV.UK page offers yet, each
with the part that will offer it: a row of `slices.tsv`, or `unowned` (which the backlog takes). Part of
that list is the live page's own, `NOT_OFFERED_LIVE_ACTIONS` in `modules/graph/liveActions.ts`, which the
table reads as it is. I7a held the owners from its own Vitest case; the product folder may read nothing in
this one (`tests/test_core_stands_alone.py`), so the cross-check is here. What the table owes the registries
themselves (offered or listed, never both, never neither) stays in `registryCoverage.test.ts` beside it.

Which case fails if the invariant is broken (rule 12):

* an id waiting for a part that is not a row of `slices.tsv`, written in the table or in the live page's
  list      -> `test_the_real_tables_name_only_real_owners`; planted in both
* a line the reader cannot parse, so an owner would go unchecked
            -> it is a fault itself, never skipped; planted as a row over two lines, a computed owner and
               a second spread
* a list or `slices.tsv` moved or renamed, so nothing is read
            -> `test_the_real_files_are_really_read`; a missing list is a fault

Every planted fault is the real file's text with one thing changed (rule 15), run through the same
`owner_faults` the real files go through. It reads source text only: there is no read path here, so
rule 4 has nothing to hold.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[3]
PAGES = ROOT / "OspreyFlow_Core" / "apps" / "pages"
TABLE = PAGES / "test" / "govuk" / "keyboard" / "pageRegistries.ts"
LIVE = PAGES / "modules" / "graph" / "liveActions.ts"
INSPECTOR = PAGES / "modules" / "graph" / "liveInspector.ts"
SLICES_TSV = ROOT / "OspreyFlow_Build" / "process" / "lanes" / "v062" / "slices.tsv"

#: The spreads the table may hold: the live page's own lists, each read from its file below (the link menu's since GG2h3).
LIVE_SPREAD = (
    "...Object.entries(NOT_OFFERED_LIVE_ACTIONS).map(([id, by]) => "
    '({ registry: "CANVAS_ACTIONS", id, by })),'
)
#: The inspector's own lists (slices GG3d1 and GG3d2), each spread into the table as the live page's is and read from
#: `modules/graph/liveInspector.ts` by the same rules (the Themes 2 catch-up: GRAPH2's reader met the inspector's spreads).
INSPECTOR_SPREADS = {
    name: f"...Object.entries({name}).map(([id, by]) => ({{ registry: \"{registry}\", id, by }})),"
    for name, registry in (
        ("NOT_OFFERED_INSPECTOR_ACTIONS", "INSPECTOR_ACTIONS"),
        ("NOT_OFFERED_LINK_EVENTS_ACTIONS", "LINK_EVENTS_ACTIONS"),
        ("NOT_OFFERED_LINK_NOTES_ACTIONS", "LINK_NOTES_ACTIONS"),
        ("NOT_OFFERED_LINK_CHANGE_ACTIONS", "LINK_CHANGE_ACTIONS"),
    )
}

LINK_SPREAD = (
    "...Object.entries(NOT_OFFERED_LINK_MENU_ACTIONS).map(([id, by]) => "
    '({ registry: "LINK_MENU_ACTIONS", id, by })),'
)
LIVE_LISTS = ("NOT_OFFERED_LIVE_ACTIONS", "NOT_OFFERED_LINK_MENU_ACTIONS")
#: One entry to a line in each list, its parts string literals. Anything else is a fault, never skipped.
OWNED_ROW = re.compile(r'\{ registry: "\w+", id: "(?P<id>[\w-]+)", by: "(?P<by>\w+)" \},')
LIVE_ENTRY = re.compile(r'"(?P<id>[\w-]+)": "(?P<by>\w+)",')


def slice_ids(text: str) -> set[str]:
    rows = (line for line in text.splitlines() if line.strip() and not line.startswith("#"))
    return {row.split("\t")[0] for row in rows} - {"", "id"}


def _list_lines(text: str, name: str, close: str) -> list[str] | None:
    """The lines inside `export const <name>: … = [` (or `{`), trailing and whole-line comments left out."""
    found = re.search(
        rf"^export const {name}:[^\n]*= [\[{{]\n(.*?)^{re.escape(close)};$", text, re.M | re.S
    )
    if found is None:
        return None
    lines = (re.sub(r"(^|\s)//.*$", "", line).strip() for line in found.group(1).splitlines())
    return [line for line in lines if line]


def owners(table: str, live: str, inspector: str | None = None) -> tuple[list[tuple[str, str]], list[str]]:
    """Each (action id, owner) the lists hold, and each fault in reading them."""
    if inspector is None:
        inspector = INSPECTOR.read_text(encoding="utf-8")
    found: list[tuple[str, str]] = []
    faults: list[str] = []
    spread = {line: name for name, line in INSPECTOR_SPREADS.items()}

    rows = _list_lines(table, "NOT_YET_OFFERED", "]")
    if rows is None:
        faults.append("NOT_YET_OFFERED is not in pageRegistries.ts")
    else:
        if LIVE_SPREAD not in rows:
            faults.append("NOT_YET_OFFERED does not read NOT_OFFERED_LIVE_ACTIONS")
        for line in rows:
            if line in (LIVE_SPREAD, LINK_SPREAD):
                continue
            if line in spread:
                entries = _list_lines(inspector, spread[line], "}")
                if entries is None:
                    faults.append(f"{spread[line]} is not in liveInspector.ts")
                    continue
                for entry_line in entries:
                    entry = LIVE_ENTRY.fullmatch(entry_line)
                    if entry is None:
                        faults.append(f"cannot read this line of {spread[line]}: {entry_line}")
                    else:
                        found.append((entry["id"], entry["by"]))
                continue
            row = OWNED_ROW.fullmatch(line)
            if row is None:
                faults.append(f"cannot read this line of NOT_YET_OFFERED: {line}")
            else:
                found.append((row["id"], row["by"]))

    for name in LIVE_LISTS:
        if name == "NOT_OFFERED_LINK_MENU_ACTIONS" and rows is not None and LINK_SPREAD not in rows:
            continue
        entries = _list_lines(live, name, "}")
        if entries is None:
            faults.append(f"{name} is not in liveActions.ts")
            continue
        for line in entries:
            entry = LIVE_ENTRY.fullmatch(line)
            if entry is None:
                faults.append(f"cannot read this line of {name}: {line}")
            else:
                found.append((entry["id"], entry["by"]))
    return found, faults


def owner_faults(table: str, live: str, ids: set[str], inspector: str | None = None) -> list[str]:
    found, faults = owners(table, live, inspector)
    return faults + [
        f'{action} waits for {by}, which is not a row of slices.tsv and not "unowned"'
        for action, by in found
        if by != "unowned" and by not in ids
    ]


def _real() -> tuple[str, str, set[str]]:
    return (
        TABLE.read_text(encoding="utf-8"),
        LIVE.read_text(encoding="utf-8"),
        slice_ids(SLICES_TSV.read_text(encoding="utf-8")),
    )


def _planted(text: str, old: str, new: str) -> str:
    assert text.count(old) == 1, f"the real file no longer holds {old!r} once"
    return text.replace(old, new)


TABLE_ROW = '{ registry: "MATRIX_ACTIONS", id: "expand-from-a-row-by-keyboard", by: "GG2f1" },'
LIVE_ROW = '"menu-item-view-messages": "GG3d1",'
LINK_ROW = '"hide-link-from-the-menu": "GG2g1",'
SPREAD = "...Object.entries(NOT_OFFERED_LIVE_ACTIONS)"


def test_the_real_tables_name_only_real_owners() -> None:
    assert owner_faults(*_real()) == []


def test_the_real_files_are_really_read() -> None:
    table, live, ids = _real()
    found, faults = owners(table, live)
    assert faults == []
    assert ("expand-from-a-row-by-keyboard", "GG2f1") in found, "a row of the table"
    assert ("menu-item-view-messages", "GG3d1") in found, "a row of the live page's list"
    assert ("hide-link-from-the-menu", "GG2g1") in found, "a row of the live page's link-menu list"
    assert {"GG2b", "GRAPH2"} <= ids and len(ids) > 50


@pytest.mark.parametrize("which", ["table", "live", "link"])
def test_an_owner_that_is_no_row_of_slices_tsv_is_caught(which: str) -> None:
    table, live, ids = _real()
    if which == "table":
        table = _planted(table, TABLE_ROW, TABLE_ROW.replace('"GG2f1"', '"GG9z"'))
        action = "expand-from-a-row-by-keyboard"
    elif which == "live":
        live = _planted(live, LIVE_ROW, LIVE_ROW.replace('"GG3d1"', '"GG9z"'))
        action = "menu-item-view-messages"
    else:
        live = _planted(live, LINK_ROW, LINK_ROW.replace('"GG2g1"', '"GG9z"'))
        action = "hide-link-from-the-menu"
    assert owner_faults(table, live, ids) == [
        f'{action} waits for GG9z, which is not a row of slices.tsv and not "unowned"'
    ]


def test_unowned_passes() -> None:
    table, live, ids = _real()
    table = _planted(table, TABLE_ROW, TABLE_ROW.replace('"GG2f1"', '"unowned"'))
    assert owner_faults(table, live, ids) == []


@pytest.mark.parametrize(
    ("which", "old", "new"),
    [
        ("table", TABLE_ROW, TABLE_ROW.replace(", by:", ",\n    by:")),
        ("table", TABLE_ROW, TABLE_ROW.replace('"GG2f1"', "LATER")),
        ("table", TABLE_ROW, "...MORE_ROWS,"),
        ("live", LIVE_ROW, LIVE_ROW.replace('"GG3d1"', "LATER")),
        ("live", LINK_ROW, LINK_ROW.replace('"GG2g1"', "LATER")),
        ("live", LIVE_ROW, "...MORE_ROWS,"),
    ],
)
def test_a_line_the_reader_cannot_parse_is_a_fault(which: str, old: str, new: str) -> None:
    table, live, ids = _real()
    if which == "table":
        table = _planted(table, old, new)
    else:
        live = _planted(live, old, new)
    faults = owner_faults(table, live, ids)
    assert faults and all("cannot read" in fault for fault in faults), faults


@pytest.mark.parametrize("which", ["table", "spread", "live"])
def test_a_list_that_is_not_there_is_a_fault(which: str) -> None:
    table, live, ids = _real()
    if which == "table":
        table = _planted(table, "export const NOT_YET_OFFERED:", "export const LATER:")
        words = "NOT_YET_OFFERED is not in pageRegistries.ts"
    elif which == "spread":
        table = "\n".join(line for line in table.splitlines() if SPREAD not in line)
        words = "NOT_YET_OFFERED does not read NOT_OFFERED_LIVE_ACTIONS"
    else:
        live = _planted(live, "export const NOT_OFFERED_LIVE_ACTIONS:", "export const LATER:")
        words = "NOT_OFFERED_LIVE_ACTIONS is not in liveActions.ts"
    assert words in owner_faults(table, live, ids)


INSPECTOR_ROW = '"accept-a-finding-by-keyboard": "GG3d2",'


def test_an_inspector_owner_that_is_no_row_of_slices_tsv_is_caught() -> None:
    """The inspector's lists are read, not skipped: a planted owner in one is found (rule 15)."""
    table, live, ids = _real()
    inspector = _planted(INSPECTOR.read_text(encoding="utf-8"), INSPECTOR_ROW, INSPECTOR_ROW.replace('"GG3d2"', '"GG9z"'))
    assert owner_faults(table, live, ids, inspector) == [
        'accept-a-finding-by-keyboard waits for GG9z, which is not a row of slices.tsv and not "unowned"'
    ]


def test_an_inspector_list_that_is_not_there_is_a_fault() -> None:
    table, live, ids = _real()
    inspector = _planted(
        INSPECTOR.read_text(encoding="utf-8"), "export const NOT_OFFERED_LINK_NOTES_ACTIONS:", "export const LATER:"
    )
    assert "NOT_OFFERED_LINK_NOTES_ACTIONS is not in liveInspector.ts" in owner_faults(table, live, ids, inspector)
