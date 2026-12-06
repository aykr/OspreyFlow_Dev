"""Scenario SY: Admin › System, a section of the GOV.UK tree's Admin page (slice AD3n; ADR-110 Amendment 1; ADR-135 decision 5;
ADR-145 Amendment 4 decision 7; ADR-152 decisions 5 and 12; the owner's rulings D295 and D297, and O-A6 (a) of 28 November 2026).

This file holds the document, the page test, the `admin` function row, the route list and the section's module in step:

* a scenario with no page test, or a page test with no scenario     -> `test_every_scenario_has_a_page_test_and_back`
* a row whose cited words are not in the file it cites               -> `test_every_row_cites_words_that_are_in_the_source`
* a scenario that does not say what the page is, who may see it, that
  it works with scripts off, that a key is said Yes or No and never
  shown, or that a component's failure text is never shown (O-A6)   -> `test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off`
* the `admin` row without SY's ids after OP's, or not at /admin      -> `test_the_admin_row_carries_the_ids_and_no_route`
* the section not listed, not the React place's, or the words reading
  a component's failure text                                        -> `test_the_section_is_listed_and_reads_no_failure_text`

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only: `OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md`
and the files its rows cite, and under `OspreyFlow_Core/apps/pages`: `FUNCTIONS.yaml`, `tree-govuk/routes.yaml`,
`test/govuk/admin-system.test.ts`, `test/govuk/keyboard/admin-system.spec.ts`, `server/admin/{sections,system}.ts`,
`server/views/adminSystemWords.ts`. Every planted fault is the real inputs with one thing changed (rule 15).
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
PAGE_TEST = PAGES / "test" / "govuk" / "admin-system.test.ts"
KEYBOARD_TEST = PAGES / "test" / "govuk" / "keyboard" / "admin-system.spec.ts"
SECTIONS = PAGES / "server" / "admin" / "sections.ts"
MODULE = PAGES / "server" / "admin" / "system.ts"
WORDS = PAGES / "server" / "views" / "adminSystemWords.ts"

SECTION = "## Scenario SY"
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(SY\d+): """)
PAGE_TEST_NAME = "admin-system.test.ts"
EXPECTED_IDS = [f"SY{n}" for n in range(1, 10)]
BEFORE = [f"AP{n}" for n in range(1, 66)] + [f"AX{n}" for n in range(1, 22)] + [f"AR{n}" for n in range(1, 23)] + [f"DS{n}" for n in range(1, 34)] + [f"CX{n}" for n in range(1, 22)] + [f"OP{n}" for n in range(1, 25)]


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
        if line.startswith("| SY"):
            cells = [cell.strip() for cell in line.strip().strip("|").split(" | ")]
            if len(cells) == 5:
                rows[cells[0]] = cells[1:]
    return rows


def inputs() -> dict[str, Any]:
    return {
        "spec_08": read(SPEC_08),
        "functions": yaml.safe_load(read(FUNCTIONS))["functions"],
        "routes": tree_parity.govuk_tree_routes(),
        "page_test": read(PAGE_TEST),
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
        if PAGE_TEST_NAME not in page_test:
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
            ("a key never shown", "said as present, Yes or No, and never the key"),
            ("O-A6 (a)", "**A component's own failure text is never shown**"),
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
        found.append(f"the admin row's scenario is {admin['scenario']!r}, not AP's, AX's, OP's, then SY's ids")
    # Slice AD3g, the last section's part, closed the row: its route is the Admin page's.
    if admin["route"] != "/admin":
        found.append(f"the admin row has the route {admin['route']!r}, not /admin: slice AD3g closed it")
    if data["routes"].count("/admin") != 1:
        found.append("the route list does not hold /admin once")
    return found


def section_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    if not re.search(r"^  system,$", data["sections"], flags=re.MULTILINE):
        found.append("the Admin section list (sections.ts) does not hold System")
    for label, needle in (("its id", 'id: "system"'), ("its label", 'label: "System"'), ("its group", 'group: "Running the service"'), ("its order", "order: 0"), ("its right", 'right: "administer_system"')):
        if needle not in data["module"]:
            found.append(f"the System section does not name {label}: {needle!r}")
    # O-A6 (a): the words never read a component's own failure text.
    code = re.sub(r"//.*|/\*[\s\S]*?\*/", "", data["words"])
    # A component's field, read by index or by name (the update notice's own `detail`, its words, is another thing).
    if re.search(r"""\[\s*["']detail["']\s*\]|\b(?:c|component)\.detail\b""", code):
        found.append("the words read a component's own failure text (detail)")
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


def test_the_section_is_listed_and_reads_no_failure_text() -> None:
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
    ("a case retitled", _replace("page_test", 'it("SY4: ', 'it("SY44: '), scenario_problems, "titled SY4"),
    ("a row on the other tree", _replace("spec_08", "| `admin-system.test.ts` | GOV.UK |", "| `admin-system.test.ts` | Default |"), scenario_problems, "runs on"),
    ("the key shown", _replace("spec_08", "said as present, Yes or No, and never the key", "shown"), prose_problems, "a key never shown"),
    ("words a source does not hold", _replace("spec_08", '`packages/schemas/admin.py` "whether its key is present — never the key"', '`packages/schemas/admin.py` "whether its key is shown"'), citation_problems, "does not hold"),
    ("the admin row without SY", _admin(scenario=", ".join(BEFORE)), function_problems, "then SY's ids"),
    ("the admin row left unrouted", _admin(route=""), function_problems, "slice AD3g closed it"),
    ("System left out of the list", _replace("sections", "  system,\n", ""), section_problems, "does not hold System"),
    ("System offered on another right", _replace("module", 'right: "administer_system"', 'right: "operate_schedules"'), section_problems, "its right"),
    ("the failure text read", _replace("words", 'const said = c["ok"]', 'const shown = c["detail"];\n    const said = c["ok"]'), section_problems, "failure text"),
]


@pytest.mark.parametrize(("label", "plant", "check", "expected"), PLANTS, ids=[p[0] for p in PLANTS])
def test_the_check_fails_for_each_planted_fault(label: str, plant: Callable[[dict[str, Any]], None], check: Callable[[dict[str, Any]], list[str]], expected: str) -> None:
    data = inputs()
    assert check(data) == []
    plant(data)
    found = check(data)
    assert found, f"{label}: the check found nothing"
    assert any(expected in message for message in found), (label, found)
