"""Scenario OP: Admin › Operations, a section of the GOV.UK tree's Admin page (slices AD3l and AD3m; ADR-145 decision 9; ADR-141;
ADR-152 decisions 5 and 12; the owner's rulings D295 and D297, and O-A5 (a) of 28 November 2026).

This file holds the document, the page test, the `admin` function row, the route list and the section's module in step:

* a scenario with no page test, or a page test with no scenario     -> `test_every_scenario_has_a_page_test_and_back`
* a row whose cited words are not in the file it cites               -> `test_every_row_cites_words_that_are_in_the_source`
* a scenario that does not say what the page is, who may see it, that
  it works with scripts off, or that the cap at 50 is said          -> `test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off`
* the `admin` row without OP's ids after AX's, or not at /admin      -> `test_the_admin_row_carries_the_ids_and_no_route`
* the section not listed, not the React place's, or the cap's
  sentence not the scenario's                                       -> `test_the_section_is_listed_and_says_the_cap`

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only: `OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md`
and the files its rows cite, and under `OspreyFlow_Core/apps/pages`: `FUNCTIONS.yaml`, `tree-govuk/routes.yaml`,
`test/govuk/admin-operations.test.ts`, `test/govuk/keyboard/admin-operations.spec.ts`, `server/admin/{sections,operations}.ts`,
`server/views/adminOperationsWords.ts`. Every planted fault is the real inputs with one thing changed (rule 15).
"""

# ruff: noqa: E501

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
PAGE_TEST = PAGES / "test" / "govuk" / "admin-operations.test.ts"
#: Slice AD3m's actions (OP13 on) are proved by their own file.
ACTIONS_TEST = PAGES / "test" / "govuk" / "admin-operations-actions.test.ts"
KEYBOARD_TEST = PAGES / "test" / "govuk" / "keyboard" / "admin-operations.spec.ts"
SECTIONS = PAGES / "server" / "admin" / "sections.ts"
MODULE = PAGES / "server" / "admin" / "operations.ts"
WORDS = PAGES / "server" / "views" / "adminOperationsWords.ts"

SECTION = "## Scenario OP"
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(OP\d+): """)
PAGE_TEST_NAME = "admin-operations.test.ts"
EXPECTED_IDS = [f"OP{n}" for n in range(1, 25)]
BEFORE = [f"AP{n}" for n in range(1, 66)] + [f"AX{n}" for n in range(1, 22)] + [f"AR{n}" for n in range(1, 23)] + [f"DS{n}" for n in range(1, 34)] + [f"CX{n}" for n in range(1, 22)]
CAP = "The latest runs are shown, up to 50; older runs are not listed here."


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def _find_file(name: str) -> Path | None:
    for base in (BUILD, CORE, ROOT):
        if (base / name).is_file():
            return base / name
    return None


def section_of(spec_08: str) -> str:
    start = spec_08.find(SECTION)
    if start == -1:
        return ""
    end = spec_08.find("\n## ", start + 1)
    return spec_08[start : end if end != -1 else len(spec_08)]


def rows_of(section: str) -> dict[str, list[str]]:
    rows: dict[str, list[str]] = {}
    for line in section.splitlines():
        if line.startswith("| OP"):
            cells = [cell.strip() for cell in line.strip().strip("|").split(" | ")]
            if len(cells) == 5:
                rows[cells[0]] = cells[1:]
    return rows


def inputs() -> dict[str, Any]:
    return {
        "spec_08": read(SPEC_08),
        "functions": yaml.safe_load(read(FUNCTIONS))["functions"],
        "routes": tree_parity.govuk_tree_routes(),
        "page_test": read(PAGE_TEST) + "\n" + read(ACTIONS_TEST),
        "sections": read(SECTIONS),
        "module": read(MODULE),
        "words": read(WORDS),
    }


def scenario_problems(data: dict[str, Any]) -> list[str]:
    rows = rows_of(section_of(data["spec_08"]))
    found: list[str] = []
    if list(rows) != EXPECTED_IDS:
        found.append(f"the scenario's ids are {list(rows)}, not {EXPECTED_IDS}")
    for row_id, (behaviour, read_from, page_test, tree) in rows.items():
        if not behaviour or not read_from:
            found.append(f"{row_id} says no behaviour or nothing of what it was read from")
        if tree != "GOV.UK":
            found.append(f"{row_id} runs on {tree!r}: the section is the GOV.UK tree's")
        if PAGE_TEST_NAME not in page_test and "admin-operations-actions.test.ts" not in page_test:
            found.append(f"{row_id} names no page test")
    named = set(TITLE.findall(data["page_test"]))
    found += [f"{r} names a page test but no case of it is titled {r}" for r in sorted(set(rows) - named)]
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
            ("the refusal", "a 404 with the very same page as a path nothing serves"),
            ("the cap is said", "**the page says so whenever it draws 50**"),
            ("who made it", "left out for 0.7.0"),
        )
        if text not in section
    ]


def citation_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for row_id, cells in rows_of(section_of(data["spec_08"])).items():
        for part in cells[1].split(";"):
            paths = re.findall(r"`([^`]+)`", part)
            words = re.findall(r'"([^"]+)"', part)
            if not (paths and words):
                continue
            if react_citation.withdrawn(paths[0]):
                continue
            source = _find_file(paths[0])
            if source is None:
                found.append(f"{row_id} cites {paths[0]}, which is not a file")
                continue
            text = read(source)
            found += [f"{row_id}: {paths[0]} does not hold {w!r}" for w in words if w not in text]
    return found


def function_problems(data: dict[str, Any]) -> list[str]:
    admin = next((row for row in data["functions"] if row["id"] == "admin"), None)
    if admin is None:
        return ["the admin row is missing"]
    ids = [i.strip() for i in admin["scenario"].split(",") if i.strip()]
    found: list[str] = []
    if ids[: len(BEFORE) + len(EXPECTED_IDS)] != BEFORE + EXPECTED_IDS:
        found.append(f"the admin row's scenario is {admin['scenario']!r}, not AP's, AX's, then OP's ids")
    # Slice AD3g, the last section's part, closed the row: its route is the Admin page's.
    if admin["route"] != "/admin":
        found.append(f"the admin row has the route {admin['route']!r}, not /admin: slice AD3g closed it")
    if data["routes"].count("/admin") != 1:
        found.append("the route list does not hold /admin once")
    return found


def section_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    if not re.search(r"^  operations,$", data["sections"], flags=re.MULTILINE):
        found.append("the Admin section list (sections.ts) does not hold Operations")
    for label, needle in (("its id", 'id: "operations"'), ("its label", 'label: "Operations"'), ("its group", 'group: "Running the service"'), ("its right", 'right: "operate_schedules"')):
        if needle not in data["module"]:
            found.append(f"the Operations section does not name {label}: {needle!r}")
    if f'capped: "{CAP}"' not in data["words"]:
        found.append("the words do not hold the cap's sentence as the scenario says it")
    if CAP not in section_of(data["spec_08"]):
        found.append("the scenario does not say the cap's sentence")
    return found


CHECKS = (scenario_problems, prose_problems, citation_problems, function_problems, section_problems)


def test_the_real_inputs_have_no_problem() -> None:
    data = inputs()
    for check in CHECKS:
        assert check(data) == [], check.__name__


def test_every_scenario_has_a_page_test_and_back() -> None:
    assert scenario_problems(inputs()) == []
    assert PAGE_TEST.is_file() and KEYBOARD_TEST.is_file()


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(inputs()) == []


def test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off() -> None:
    assert prose_problems(inputs()) == []


def test_the_admin_row_carries_the_ids_and_no_route() -> None:
    assert function_problems(inputs()) == []


def test_the_section_is_listed_and_says_the_cap() -> None:
    assert section_problems(inputs()) == []


def _replace(key: str, old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        assert old in data[key], f"the plant's anchor {old!r} is not in {key}"
        if key == "spec_08":
            start = data[key].find(SECTION)
            data[key] = data[key][:start] + data[key][start:].replace(old, new, 1)
            return
        data[key] = data[key].replace(old, new, 1)

    return plant


def _admin(**changes: Any) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        next(r for r in data["functions"] if r["id"] == "admin").update(changes)

    return plant


PLANTS: list[tuple[str, Callable[[dict[str, Any]], None], Callable[[dict[str, Any]], list[str]], str]] = [
    ("a case retitled", _replace("page_test", 'it("OP7: ', 'it("OP77: '), scenario_problems, "titled OP7"),
    ("a row on the other tree", _replace("spec_08", "| `admin-operations.test.ts` | GOV.UK |", "| `admin-operations.test.ts` | Default |"), scenario_problems, "runs on"),
    ("the cap not said", _replace("spec_08", "**the page says so whenever it draws 50**", "**the page shows them**"), prose_problems, "the cap is said"),
    ("words a source does not hold", _replace("spec_08", '`services/api/recipe_runs.py` "limit: int = 50"', '`services/api/recipe_runs.py` "limit: int = 500"'), citation_problems, "does not hold"),
    ("the admin row without OP", _admin(scenario=", ".join(BEFORE)), function_problems, "then OP's ids"),
    ("the admin row left unrouted", _admin(route=""), function_problems, "slice AD3g closed it"),
    ("Operations left out of the list", _replace("sections", "  operations,\n", ""), section_problems, "does not hold Operations"),
    ("Operations offered on another right", _replace("module", 'right: "operate_schedules"', 'right: "administer_system"'), section_problems, "its right"),
    ("the cap's sentence changed", _replace("words", "older runs are not listed here.", "older runs are elsewhere."), section_problems, "cap's sentence"),
]


@pytest.mark.parametrize(("label", "plant", "check", "expected"), PLANTS, ids=[p[0] for p in PLANTS])
def test_the_check_fails_for_each_planted_fault(label: str, plant: Callable[[dict[str, Any]], None], check: Callable[[dict[str, Any]], list[str]], expected: str) -> None:
    data = inputs()
    assert check(data) == []
    plant(data)
    found = check(data)
    assert found, f"{label}: the check found nothing"
    assert any(expected in message for message in found), (label, found)
