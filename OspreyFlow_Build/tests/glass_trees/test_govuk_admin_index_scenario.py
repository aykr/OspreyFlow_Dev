"""Scenario AX: the Admin index and its side navigation, one page of the GOV.UK tree at `/admin`, the section in its query (slice AD3c;
ADR-145 decisions 5 and 13; ADR-152 decisions 5, 7 and 12; the owner's rulings D295 and D297 of 28 November 2026).

**There is no React-first proof** (decision 12 asks for one only "where one exists"): the React Admin place has no scenario in
`spec/08`. The scenario is written first, from the React place's section list (`apps/workspace/src/admin/sections.json`), the Conduit's
routes and the ADR's text, and the page test (`apps/pages/test/govuk/admin-index.test.ts`) is the proof.

This file holds the document, the page test, the `admin` function row, the route list and the section table in step:

* a scenario with no page test, or a page test with no scenario      -> `test_every_scenario_has_a_page_test_and_back`
* a row whose cited words are not in the file it cites                -> `test_every_row_cites_words_that_are_in_the_source`
* a scenario that does not say what the page is, who may see it, that
  the side navigation is never the control, and that it works with
  scripts off                                                         -> `test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off`
* the `admin` row without AX's ids after AP's, or not at /admin       -> `test_the_admin_row_carries_both_scenarios_and_no_route`
* `/admin` not in the route list once, or the old `/admin/people` left -> `test_the_route_list_holds_admin_once_and_not_the_old_address`
* AX15 saying a `DELETE` on the rows path is 405 while the real
  Conduit has a parametrised `DELETE /v1/admin/people/{user_id}`,
  which Starlette's router prefers to the rows route's method-only
  match (catch-up, 29 November 2026)                                  -> `test_ax15_says_where_a_delete_on_the_rows_path_goes`
* a section of the table that is not the React place's (its label,
  group, place or right), a coming section that is not one of its two,
  or two entries with one id                                          -> `test_the_section_table_is_the_react_place_s`

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path, and plants every fault in an
in-memory copy of what it read. The files, from the repository's root: `OspreyFlow_Build/spec/{08_ACCEPTANCE_SCENARIOS,03_CONDUIT_MIDDLEWARE,06_DECISIONS}.md`,
and under `OspreyFlow_Core`: `apps/pages/FUNCTIONS.yaml`, `apps/pages/tree-govuk/routes.yaml`,
`apps/pages/test/govuk/admin-index.test.ts`, `apps/pages/test/govuk/keyboard/admin-index.spec.ts`,
`apps/pages/server/admin/{sections,coming,people,page}.ts`, `apps/pages/server/{pages,cases}.ts`,
`apps/pages/server/views/notFoundWords.ts`, `apps/workspace/src/admin/sections.json`, `services/api/app.py`.

Every planted fault is the real inputs with one thing changed (rule 15), run through the same `problems` the real inputs go through.
"""

# ruff: noqa: E501

from __future__ import annotations

import json
import re
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest
import yaml
from tests import react_record

BUILD = Path(__file__).resolve().parents[2]
ROOT = BUILD.parent
CORE = ROOT / "OspreyFlow_Core"
PAGES = CORE / "apps" / "pages"
SPEC_08 = BUILD / "spec" / "08_ACCEPTANCE_SCENARIOS.md"
FUNCTIONS = PAGES / "FUNCTIONS.yaml"
ROUTES = PAGES / "tree-govuk" / "routes.yaml"
PAGE_TEST = PAGES / "test" / "govuk" / "admin-index.test.ts"
KEYBOARD_TEST = PAGES / "test" / "govuk" / "keyboard" / "admin-index.spec.ts"
ADMIN = PAGES / "server" / "admin"
SECTIONS_JSON = react_record.path("src/admin/sections.json")
APP = CORE / "services" / "api" / "app.py"

SECTION = "## Scenario AX"
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(AX\d+): """)
PAGE_TEST_NAME = "admin-index.test.ts"
PATH = "/admin"
EXPECTED_IDS = [f"AX{n}" for n in range(1, 16)]
#: Scenario AP's ids: AP1 to AP11, the invite's AP12 to AP24 (slice AD3d), and AD3e1 to AD3e3's AP25 to AP64.
AP_IDS = [f"AP{n}" for n in range(1, 65)]
GROUPS = ["People", "Data", "Running", "Policies", "Audit", "Demo packs"]
#: A section of the GOV.UK tree alone, which the React place does not have and never will in 0.7.0, held to this table instead of
#: `sections.json`: Admin › Themes (slice AD4b; the owner's T-5 (a) of 29 November 2026: "no React part, and AD4d is not built").
GOVUK_ONLY: dict[str, dict[str, Any]] = {
    "themes": {"id": "themes", "label": "Themes", "group": "Running", "order": 5, "right": "administer_system"},
}


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def _find_file(name: str) -> Path | None:
    for base in (BUILD, CORE, ROOT):
        if (base / name).is_file():
            return base / name
    return react_record.find(name)


def section_of(spec_08: str) -> str:
    start = spec_08.find(SECTION)
    if start == -1:
        return ""
    end = spec_08.find("\n## ", start + 1)
    return spec_08[start : end if end != -1 else len(spec_08)]


def rows_of(section: str) -> dict[str, list[str]]:
    rows: dict[str, list[str]] = {}
    for line in section.splitlines():
        if line.startswith("| AX"):
            cells = [cell.strip() for cell in line.strip().strip("|").split(" | ")]
            if len(cells) == 5:
                rows[cells[0]] = cells[1:]
    return rows


def cited(cell: str) -> list[tuple[str, list[str]]]:
    out: list[tuple[str, list[str]]] = []
    for part in cell.split(";"):
        paths = re.findall(r"`([^`]+)`", part)
        words = re.findall(r'"([^"]+)"', part)
        if paths and words:
            out.append((paths[0], words))
    return out


ENTRY = re.compile(
    r'id: "(?P<id>[a-z-]+)",\s*label: "(?P<label>[^"]+)",\s*group: "(?P<group>[^"]+)",\s*order: (?P<order>\d+),\s*right: "(?P<right>[a-z_]+)"(?:,\s*coming:\s*"(?P<coming>[^"]+)")?'
)


def entries(text: str) -> list[dict[str, str]]:
    return [m.groupdict() for m in ENTRY.finditer(text)]


def inputs() -> dict[str, Any]:
    listed = re.findall(r"^import \{ (\w+) \} from \"\./(\w+)\.js\";$", read(ADMIN / "sections.ts"), flags=re.MULTILINE)
    return {
        "spec_08": read(SPEC_08),
        "functions": yaml.safe_load(read(FUNCTIONS))["functions"],
        "routes": yaml.safe_load(read(ROUTES))["routes"],
        "page_test": read(PAGE_TEST),
        "sections": {name: read(ADMIN / f"{module}.ts") for name, module in listed},
        "coming": read(ADMIN / "coming.ts"),
        "react": json.loads(read(SECTIONS_JSON)),
        "app": read(APP),
    }


# ---------------------------------------------------------------------------------------------------- the checks


def scenario_problems(data: dict[str, Any]) -> list[str]:
    section = section_of(data["spec_08"])
    if not section:
        return [f"spec/08 has no section headed {SECTION!r}"]
    rows = rows_of(section)
    found: list[str] = []
    if list(rows) != EXPECTED_IDS:
        found.append(f"the scenario's ids are {list(rows)}, not {EXPECTED_IDS}")
    for row_id, (behaviour, read_from, page_test, tree) in rows.items():
        if not behaviour or not read_from:
            found.append(f"{row_id} says no behaviour or nothing of what it was read from")
        if tree != "GOV.UK":
            found.append(f"{row_id} runs on {tree!r}: the Admin page is the GOV.UK tree's")
        if PAGE_TEST_NAME not in page_test:
            found.append(f"{row_id} names no page test")
    named = set(TITLE.findall(data["page_test"]))
    found += [f"{r} names {PAGE_TEST_NAME} but no case of it is titled {r}" for r in sorted(set(rows) - named)]
    found += [f"{PAGE_TEST_NAME} has a case titled {r}, which is no scenario" for r in sorted(named - set(rows))]
    return found


def prose_problems(data: dict[str, Any]) -> list[str]:
    section = section_of(data["spec_08"])
    return [
        f"the scenario does not say {label}: {text!r}"
        for label, text in (
            ("what the page is", "**What the page is.**"),
            ("who may see it", "**Who may see it.**"),
            ("scripts off", "**Works with scripts off.**"),
            ("the offer is not the control", "**That offer is never the control**"),
            ("the refusal", "a 404 with the very same page as a path nothing serves"),
            ("the query form", "the section in its query (`/admin?section=people`)"),
            ("the old address", "the old address `/admin/people` is a path nothing serves"),
        )
        if text not in section
    ]


def citation_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for row_id, cells in rows_of(section_of(data["spec_08"])).items():
        for path, words in cited(cells[1]):
            source = _find_file(path)
            if source is None:
                found.append(f"{row_id} cites {path}, which is not a file")
                continue
            text = read(source)
            found += [f"{row_id}: {path} does not hold {w!r}" for w in words if w not in text]
    return found


def function_problems(data: dict[str, Any]) -> list[str]:
    admin = next((row for row in data["functions"] if row["id"] == "admin"), None)
    if admin is None:
        return ["the admin row is missing"]
    ids = [i.strip() for i in admin["scenario"].split(",") if i.strip()]
    found: list[str] = []
    # AP's ids, then AX's; each later section's scenario follows (Roles' AR since slice AD3f1, AD3l's OP on), each held in step by its own test.
    if ids[: len(AP_IDS) + len(EXPECTED_IDS)] != AP_IDS + EXPECTED_IDS:
        found.append(f"the admin row's scenario is {admin['scenario']!r}, not AP's ids then AX's")
    # Slice AD3g, the last section's part, closed the row: its route is the Admin page's.
    if admin["route"] != "/admin":
        found.append(f"the admin row has the route {admin['route']!r}, not /admin: slice AD3g closed it")
    return found


def route_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    if data["routes"].count(PATH) != 1:
        found.append(f"the route list holds {PATH} {data['routes'].count(PATH)} times, not once")
    if "/admin/people" in data["routes"]:
        found.append("the route list still holds the old address /admin/people")
    return found


def section_table_problems(data: dict[str, Any]) -> list[str]:
    """Each listed section and each coming one is the React place's: the same label, group, place in its group and right."""
    react: dict[str, dict[str, Any]] = {}
    for group in data["react"]["groups"]:
        for order, s in enumerate(group["sections"], 1):
            react[s["id"]] = {**s, "group": group["label"], "order": order}
    for section_id, entry in GOVUK_ONLY.items():
        assert section_id not in react, f"{section_id} is in the React place's list: it is no longer the GOV.UK tree's alone"
        react[section_id] = entry
    found: list[str] = []
    seen: list[str] = []
    built = [(name, entries(text)) for name, text in data["sections"].items()]
    for name, found_entries in built:
        if len(found_entries) != 1:
            found.append(f"the section module {name} does not say its id, label, group, order and right once")
            continue
        seen.append(found_entries[0]["id"])
    for entry in [e for _, es in built for e in es[:1]] + entries(data["coming"]):
        r = react.get(entry["id"])
        if r is None:
            found.append(f"the Admin section {entry['id']!r} is not one of the React place's")
            continue
        for key in ("label", "group", "right"):
            if entry[key] != r[key]:
                found.append(f"the Admin section {entry['id']!r} has the {key} {entry[key]!r}, not the React place's {r[key]!r}")
        if int(entry["order"]) != r["order"]:
            found.append(f"the Admin section {entry['id']!r} is at {entry['order']} in its group, not the React place's {r['order']}")
        if entry["group"] not in GROUPS:
            found.append(f"the Admin section {entry['id']!r} names the group {entry['group']!r}, which is not one")
        if (entry.get("coming") is not None) != ("coming" in r):
            found.append(f"the Admin section {entry['id']!r} is coming on one side and built on the other")
        elif entry.get("coming") is not None and entry["coming"] != r["coming"]:
            found.append(f"the coming section {entry['id']!r} does not say the React place's sentence")
    coming_ids = [e["id"] for e in entries(data["coming"])]
    if sorted(coming_ids) != sorted(s for s, r in react.items() if "coming" in r):
        found.append(f"the coming sections are {coming_ids}, not the React place's")
    every = seen + coming_ids
    found += [f"two Admin sections claim the id {i!r}" for i in sorted({i for i in every if every.count(i) > 1})]
    if "people" not in seen:
        found.append("People is not a listed section")
    # The row closes (slice AD3g): every section of the React place but the coming ones is a section here, listed in `sections.ts`.
    found += [f"the React place's section {i!r} has no page here: the admin row cannot close" for i, r in react.items() if "coming" not in r and i not in seen]
    return found


CHECKS = (scenario_problems, prose_problems, citation_problems, function_problems, route_problems, section_table_problems)


def test_the_real_inputs_have_no_problem() -> None:
    data = inputs()
    for check in CHECKS:
        assert check(data) == [], check.__name__


def test_every_scenario_has_a_page_test_and_back() -> None:
    assert scenario_problems(inputs()) == []
    assert PAGE_TEST.is_file() and KEYBOARD_TEST.is_file()
    assert "keyboard/admin-index.spec.ts" in section_of(read(SPEC_08))


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(inputs()) == []


def test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off() -> None:
    assert prose_problems(inputs()) == []


def test_the_admin_row_carries_both_scenarios_and_no_route() -> None:
    assert function_problems(inputs()) == []


def test_the_route_list_holds_admin_once_and_not_the_old_address() -> None:
    assert route_problems(inputs()) == []


# A DELETE on `/v1/admin/people/rows` is not 405 in the real Conduit: Starlette takes the first FULL match (path and method) over an
# earlier PARTIAL one (path alone), so it reaches `remove_person_route` as a person called "rows". Probed against the real router on
# 29 November 2026 (the catch-up's report). AX15 must say so, and its fixture must model it, as long as app.py has that route.
_PERSON_DELETE = re.compile(r'@app\.delete\(\s*"/v1/admin/people/\{user_id\}"')
_ROWS_DELETE = re.compile(r'@app\.(?:delete|api_route)\(\s*"/v1/admin/people/rows"')


def rows_delete_problems(data: dict[str, Any]) -> list[str]:
    if not _PERSON_DELETE.search(data["app"]) or _ROWS_DELETE.search(data["app"]):
        return ["app.py no longer routes a DELETE on the rows path to the person's removal: re-probe the router and rewrite AX15"]
    row = rows_of(section_of(data["spec_08"])).get("AX15", [""])[0]
    found: list[str] = []
    if "405" in row:
        found.append("AX15 says a DELETE on the rows path is 405: the real router sends it to the person's removal")
    if "remove_person_route" not in row:
        found.append("AX15 does not say a DELETE on the rows path reaches `remove_person_route`")
    return found


def test_ax15_says_where_a_delete_on_the_rows_path_goes() -> None:
    assert rows_delete_problems(inputs()) == []


def test_the_section_table_is_the_react_place_s() -> None:
    assert section_table_problems(inputs()) == []


# ---------------------------------------------------------------------------------------------------- planted faults (rule 15)


def _replace(key: str, old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        assert old in data[key], f"the plant's anchor {old!r} is not in {key}"
        data[key] = data[key].replace(old, new, 1)

    return plant


def _in_section(name: str, old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        assert old in data["sections"][name], f"the plant's anchor {old!r} is not in {name}"
        data["sections"][name] = data["sections"][name].replace(old, new, 1)

    return plant


def _admin(**changes: Any) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        next(r for r in data["functions"] if r["id"] == "admin").update(changes)

    return plant


def _without_row(row_id: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        data["spec_08"] = "\n".join(line for line in data["spec_08"].splitlines() if not line.startswith(f"| {row_id} |"))

    return plant


PLANTS: list[tuple[str, Callable[[dict[str, Any]], None], Callable[[dict[str, Any]], list[str]], str]] = [
    ("a row removed", _without_row("AX4"), scenario_problems, "not ['AX1'"),
    ("a case retitled", _replace("page_test", 'it("AX6: ', 'it("AX66: '), scenario_problems, "titled AX6"),
    ("the offer called the control", _replace("spec_08", "**That offer is never the control**", "**That offer is the control**"), prose_problems, "not the control"),
    ("words a source does not hold", _replace("spec_08", '`apps/workspace/src/admin/sections.json` "Approval rights"', '`apps/workspace/src/admin/sections.json` "Approval duties"'), citation_problems, "does not hold"),
    ("the admin row without AX", _admin(scenario=", ".join(AP_IDS)), function_problems, "AP's ids then AX's"),
    ("the admin row left unrouted", _admin(route=""), function_problems, "slice AD3g closed it"),
    ("/admin left out of the route list", lambda d: d["routes"].remove(PATH), route_problems, "not once"),
    ("the old address kept", lambda d: d["routes"].append("/admin/people"), route_problems, "old address"),
    ("a section relabelled", _in_section("people", 'label: "People and roles"', 'label: "People"'), section_table_problems, "the label"),
    ("a section in another group", _in_section("people", 'group: "People"', 'group: "Data"'), section_table_problems, "the group"),
    ("a section out of its place", _in_section("people", "order: 1", "order: 3"), section_table_problems, "at 3 in its group"),
    # AD4b: the GOV.UK tree's own section is held to its own table, as a React one is to the React place's.
    ("Themes out of its place", _in_section("themes", "order: 5", "order: 2"), section_table_problems, "'themes' is at 2 in its group"),
    ("Themes on another right", _in_section("themes", 'right: "administer_system"', 'right: "manage_people"'), section_table_problems, "'themes' has the right"),
    ("a section offered on another right", _in_section("people", 'right: "manage_people"', 'right: "administer_system"'), section_table_problems, "the right"),
    ("a coming section's sentence changed", _replace("coming", "and the formats accepted.", "and the sizes accepted."), section_table_problems, "sentence"),
    ("AX15 back to its 405", _replace("spec_08", "reaches the person's removal", "is 405; it reaches the person's removal"), rows_delete_problems, "is 405"),
    ("the real route's DELETE gone", _replace("app", '@app.delete(\n    "/v1/admin/people/{user_id}"', '@app.post(\n    "/v1/admin/people/{user_id}"'), rows_delete_problems, "re-probe"),
    ("a coming section dropped", _replace("coming", 'id: "uploads"', 'id: "people"'), section_table_problems, "two Admin sections claim"),
    ("a section of the React place not listed (the planted twin)", lambda d: d["sections"].pop("dashboards"), section_table_problems, "'dashboards' has no page here"),
]


@pytest.mark.parametrize(("label", "plant", "check", "expected"), PLANTS, ids=[p[0] for p in PLANTS])
def test_the_check_fails_for_each_planted_fault(label: str, plant: Callable[[dict[str, Any]], None], check: Callable[[dict[str, Any]], list[str]], expected: str) -> None:
    data = inputs()
    assert check(data) == []
    plant(data)
    found = check(data)
    assert found, f"{label}: the check found nothing"
    assert any(expected in message for message in found), (label, found)
