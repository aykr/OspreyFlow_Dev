"""Scenario AL: an alert's own page, read-only, on the GOV.UK tree (slice RM1c; ADR-146 decision 6; ADR-152 decisions 1, 5, 6 and 12;
the owner's D295 and D297, 28 November 2026: every screen a GOV.UK page for 0.7.0).

This file holds the scenario (`spec/08`, "Scenario AL", directly after Scenario B: the owner's 10:45 ruling of 28 November), the page
test's case titles, the `alert-detail` row of `FUNCTIONS.yaml`, the page's path in the tree's route list (once) and the keyboard cases in
step. The access rules are the vitest file's (`apps/pages/test/govuk/alert.test.ts`, over the routes' own goldens) and the goldens'
(`test_page_goldens.py`); this file holds the documents to the page.

* a scenario row with no page test case, or a case with no row                  -> `test_every_scenario_has_a_page_test_and_back`
* a row whose cited words are not in the file it cites                            -> `test_every_row_cites_words_that_are_in_the_source`
* the section not directly after Scenario B                                       -> `test_the_section_is_where_the_owner_ruled`
* the `alert-detail` row given a route before RM1g, or without its scenarios     -> `test_the_function_row_and_the_route_list_are_in_step`
* the path not in the route list once, or the page not in the page list once      -> `test_the_function_row_and_the_route_list_are_in_step`
* no keyboard case, a pointer used, or the queue's new links not walked (rule 13) -> `test_the_keyboard_cases_walk_the_page_and_the_queues_links`

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path, and plants every fault in an
in-memory copy: `OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md`, and under `OspreyFlow_Core/apps/pages`: `FUNCTIONS.yaml`,
`tree-govuk/routes.yaml`, `server/pageList.ts`, `test/govuk/alert.test.ts`, `test/govuk/keyboard/{alert,alert-queue}.spec.ts`, and the
files the rows cite.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest
import yaml

from tests import react_citation
from scripts import tree_parity

BUILD = Path(__file__).resolve().parents[2]
ROOT = BUILD.parent
CORE = ROOT / "OspreyFlow_Core"
PAGES = CORE / "apps" / "pages"

SPEC_08 = BUILD / "spec" / "08_ACCEPTANCE_SCENARIOS.md"
FUNCTIONS = PAGES / "FUNCTIONS.yaml"
ROUTES = PAGES / "tree-govuk" / "routes.yaml"
PAGE_LIST = PAGES / "server" / "pageList.ts"
PAGE_TEST = PAGES / "test" / "govuk" / "alert.test.ts"
#: RM1d1's cases: working the alert. RM1d2's: closing it.
WORK_TEST = PAGES / "test" / "govuk" / "alert-work.test.ts"
CLOSE_TEST = PAGES / "test" / "govuk" / "alert-close.test.ts"
#: RM1e's: suppressing it.
SUPPRESS_TEST = PAGES / "test" / "govuk" / "alert-suppress.test.ts"
KEYBOARD = PAGES / "test" / "govuk" / "keyboard" / "alert.spec.ts"
QUEUE_KEYBOARD = PAGES / "test" / "govuk" / "keyboard" / "alert-queue.spec.ts"

SECTION = "## Scenario AL"
BEFORE = "## Scenario B "
ROUTE = "/alerts"
ROW = "alert-detail"
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(AL\d+): """)


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8") if path.is_file() else ""


def _find(name: str) -> Path | None:
    for base in (BUILD, CORE, ROOT):
        if (base / name).is_file():
            return base / name
    return None


def inputs() -> dict[str, Any]:
    return {
        "spec_08": read(SPEC_08),
        "functions": yaml.safe_load(read(FUNCTIONS))["functions"],
        "routes": tree_parity.govuk_tree_routes(),
        "page_list": read(PAGE_LIST),
        "page_test": read(PAGE_TEST),
        "work_test": read(WORK_TEST),
        "close_test": read(CLOSE_TEST),
        "suppress_test": read(SUPPRESS_TEST),
        "keyboard": read(KEYBOARD),
        "queue_keyboard": read(QUEUE_KEYBOARD),
    }


def section_of(spec: str) -> str:
    start = spec.find(SECTION)
    if start == -1:
        return ""
    end = spec.find("\n## ", start + 1)
    return spec[start : end if end != -1 else len(spec)]


def rows_of(section: str) -> dict[str, list[str]]:
    rows: dict[str, list[str]] = {}
    for line in section.splitlines():
        if line.startswith("| AL"):
            cells = [c.strip() for c in line.strip().strip("|").split(" | ")]
            if len(cells) == 5:
                rows[cells[0]] = cells[1:]
    return rows


def scenario_problems(data: dict[str, Any]) -> list[str]:
    section = section_of(data["spec_08"])
    if not section:
        return [f"spec/08 has no section headed {SECTION!r}"]
    rows = rows_of(section)
    found = [f"{r} runs on {cells[3]!r}, not the GOV.UK tree" for r, cells in rows.items() if cells[3] != "GOV.UK"]
    for name, key in (("alert.test.ts", "page_test"), ("alert-work.test.ts", "work_test"), ("alert-close.test.ts", "close_test"),
                      ("alert-suppress.test.ts", "suppress_test")):
        titled = set(TITLE.findall(data[key]))
        page_rows = {r for r, cells in rows.items() if re.search(rf"(?<![\w-]){re.escape(name)}", cells[2])}
        found += [f"{r} names {name} but no case of it is titled {r}" for r in sorted(page_rows - titled)]
        found += [f"{name} has a case titled {r}, which is no scenario" for r in sorted(titled - set(rows))]
    for text in ("read-only", "/alerts/<id>", "303", "alert-detail"):
        if text not in section.replace("**", ""):
            found.append(f"the scenario's own text does not say {text!r}")
    return found


def citation_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for row_id, cells in rows_of(section_of(data["spec_08"])).items():
        for part in cells[1].split(";"):
            paths, words = re.findall(r"`([^`]+)`", part), re.findall(r'"([^"]+)"', part)
            if not paths or not words:
                continue
            if react_citation.withdrawn(paths[0]):
                continue
            source = _find(paths[0])
            if source is None:
                found.append(f"{row_id} cites {paths[0]}, which is not a file")
                continue
            text = read(source)
            found += [f"{row_id}: {paths[0]} does not hold {w!r}" for w in words if w not in text]
    return found


def placement_problems(data: dict[str, Any]) -> list[str]:
    spec = data["spec_08"]
    start = spec.find(SECTION)
    if start == -1:
        return [f"spec/08 has no section headed {SECTION!r}"]
    headings = [m.group(0) for m in re.finditer(r"^## .*$", spec[:start], re.M)]
    if not headings or not headings[-1].startswith(BEFORE):
        return [f"Scenario AL comes after {headings[-1] if headings else 'nothing'!r}, not directly after Scenario B"]
    return []


def function_problems(data: dict[str, Any]) -> list[str]:
    row = next((r for r in data["functions"] if r["id"] == ROW), None)
    if row is None:
        return [f"FUNCTIONS.yaml has no row {ROW}"]
    found: list[str] = []
    ids = {i.strip() for i in row["scenario"].split(",")}
    section_ids = set(rows_of(section_of(data["spec_08"])))
    if not section_ids or not section_ids <= ids:
        found.append(f"the {ROW} row's scenario does not name {sorted(section_ids - ids)}")
    if row["route"] != "":
        found.append(f"the {ROW} row has the route {row['route']!r}: it stays empty until RM1g closes the function")
    if row["slice"] != "RM1" or row["status"] != "planned":
        found.append(f"the {ROW} row is {row['slice']!r}, {row['status']!r}: RM1, planned until RM1g")
    if "apps/pages/server/alert.ts" not in row["where"]:
        found.append(f"the {ROW} row's `where` does not name the page")
    if data["routes"].count(ROUTE) != 1:
        found.append(f"the route list holds {ROUTE} {data['routes'].count(ROUTE)} times, not once")
    if len(re.findall(r"^\s+alertPage,$", data["page_list"], re.M)) != 1:
        found.append("the page list does not hold alertPage once, on a line of its own")
    return found


def keyboard_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for name, text in (("keyboard/alert.spec.ts", data["keyboard"]), ("keyboard/alert-queue.spec.ts", data["queue_keyboard"])):
        code = "\n".join(line for line in text.splitlines() if not line.lstrip().startswith("//"))
        if not code:
            found.append(f"{name} is not a file")
            continue
        if re.search(r"\.click\(|page\.mouse", code):
            found.append(f"{name} uses a pointer")
    if "tabOrder(page)" not in data["keyboard"]:
        found.append("keyboard/alert.spec.ts does not read the tab order")
    for action in ("Claim", "Release", "Give", "Close the alert", "Propose the close", "Approve", "Send back", "Withdraw the close", "Suppress until…"):
        if f'name: "{action}"' not in data["keyboard"]:
            found.append(f"keyboard/alert.spec.ts does not press {action} (rule 13: each action its own step)")
    if "/alerts?alert=" not in data["queue_keyboard"]:
        found.append("keyboard/alert-queue.spec.ts does not follow a row's link to its alert (rule 13)")
    return found


CHECKS = (scenario_problems, citation_problems, placement_problems, function_problems, keyboard_problems)


def test_the_real_inputs_have_no_problem() -> None:
    data = inputs()
    for check in CHECKS:
        assert check(data) == [], check.__name__


def test_every_scenario_has_a_page_test_and_back() -> None:
    assert scenario_problems(inputs()) == []
    assert PAGE_TEST.is_file()


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(inputs()) == []


def test_the_section_is_where_the_owner_ruled() -> None:
    assert placement_problems(inputs()) == []


def test_the_function_row_and_the_route_list_are_in_step() -> None:
    assert function_problems(inputs()) == []


def test_the_keyboard_cases_walk_the_page_and_the_queues_links() -> None:
    assert keyboard_problems(inputs()) == []


def _replace(key: str, old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        assert old in data[key], f"the plant's anchor {old!r} is not in {key}"
        data[key] = data[key].replace(old, new, 1)

    return plant


def _row(**changes: Any) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        next(r for r in data["functions"] if r["id"] == ROW).update(changes)

    return plant


def _move_section(data: dict[str, Any]) -> None:
    spec = data["spec_08"]
    section = section_of(spec)
    spec = spec.replace(section, "", 1)
    at = spec.find("## Cross-cutting assertions")
    at = spec.find("\n## ", at + 1) + 1
    data["spec_08"] = spec[:at] + section + spec[at:]


PLANTS: list[tuple[str, Callable[[dict[str, Any]], None], Callable[[dict[str, Any]], list[str]], str]] = [
    ("a row removed", lambda d: d.update(spec_08="\n".join(l for l in d["spec_08"].splitlines() if not l.startswith("| AL7 |"))),
     scenario_problems, "titled AL7"),
    ("a row on the other tree", _replace("spec_08", "| alert.test.ts | GOV.UK |", "| alert.test.ts | Default |"), scenario_problems, "GOV.UK tree"),
    ("cited words not in the source", _replace("spec_08", '`services/api/alert_queue.py`: "The finding in words',
                                              '`services/api/alert_queue.py`: "The finding in prose'), citation_problems, "does not hold"),
    ("the section moved after another", _move_section, placement_problems, "not directly after Scenario B"),
    ("the row given its route early", _row(route=ROUTE), function_problems, "stays empty"),
    ("the row without a scenario", _row(scenario="AL1"), function_problems, "does not name"),
    ("the path left out of the list", lambda d: d["routes"].remove(ROUTE), function_problems, "not once"),
    ("the path listed twice", lambda d: d["routes"].append(ROUTE), function_problems, "not once"),
    ("the page left out of the page list", _replace("page_list", "  alertPage,\n", ""), function_problems, "alertPage once"),
    ("a keyboard case with a pointer", _replace("keyboard", "tabOrder(page)", "tabOrder(page); await page.getByRole('link').click()"),
     keyboard_problems, "pointer"),
    ("the queue's links not walked", _replace("queue_keyboard", "/alerts?alert=", "/elsewhere?"), keyboard_problems, "rule 13"),
    ("a work row with no case", lambda d: d.update(work_test=d["work_test"].replace('it("AL23: ', 'it("ALX: ')), scenario_problems, "titled AL23"),
    ("Release not pressed by keyboard", _replace("keyboard", 'name: "Release"', 'name: "Let go"'), keyboard_problems, "Release"),
    ("Approve not pressed by keyboard", lambda d: d.update(keyboard=d["keyboard"].replace('name: "Approve"', 'name: "Agree"')), keyboard_problems, "Approve"),
    ("Suppress not pressed by keyboard", lambda d: d.update(keyboard=d["keyboard"].replace('name: "Suppress until…"', 'name: "Quiet"')), keyboard_problems, "Suppress"),
    ("a suppress row with no case", lambda d: d.update(suppress_test=d["suppress_test"].replace('it("AL37: ', 'it("ALZ: ')), scenario_problems, "titled AL37"),
    ("a close row with no case", lambda d: d.update(close_test=d["close_test"].replace('it("AL31: ', 'it("ALY: ')), scenario_problems, "titled AL31"),
]


@pytest.mark.parametrize(("label", "plant", "check", "expected"), PLANTS, ids=[p[0] for p in PLANTS])
def test_the_check_fails_for_each_planted_fault(
    label: str, plant: Callable[[dict[str, Any]], None], check: Callable[[dict[str, Any]], list[str]], expected: str
) -> None:
    data = inputs()
    assert check(data) == [], f"{label}: the real inputs are not clean for this check"
    plant(data)
    found = check(data)
    assert any(expected in m for m in found), (label, found)
