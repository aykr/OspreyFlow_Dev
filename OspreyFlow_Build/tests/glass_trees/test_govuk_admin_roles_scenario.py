"""Scenario AR: Admin › Roles, a section of the GOV.UK tree's Admin page at `/admin?section=roles` (slice AD3f1; ADR-145 decision 7 and
Amendment 5; ADR-112 Amendment 4; ADR-152 decisions 5, 6 and 12; the owner's rulings D295 and D297 of 28 November 2026).

**There is no React-first proof** (decision 12 asks for one only "where one exists"): the React Roles section has no scenario in
`spec/08`. The scenario is written first, from that screen's words, the Conduit's routes and the ADR's text, and the page test
(`apps/pages/test/govuk/admin-roles.test.ts`) is the proof.

This file holds the document, the page test, the keyboard cases, the section module and the `admin` function row in step:

* a scenario with no page test, or a page test with no scenario      -> `test_every_scenario_has_a_page_test_and_back`
* a row whose cited words are not in the file it cites                -> `test_every_row_cites_words_that_are_in_the_source`
* a scenario that does not say what the page is, who may see it, that
  who changed a role is not drawn, and that it works with scripts off  -> `test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off`
* the `admin` row without AR's ids after AX's                         -> `test_the_admin_row_carries_ar_after_ax`
* the section not listed in `sections.ts`, or the keyboard cases gone  -> `test_the_section_is_listed_and_walked_by_keyboard`

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path, and plants every fault in an
in-memory copy of what it read. The files, from the repository's root: `OspreyFlow_Build/spec/{08_ACCEPTANCE_SCENARIOS,06_DECISIONS}.md`,
and under `OspreyFlow_Core`: `apps/pages/FUNCTIONS.yaml`, `apps/pages/test/govuk/admin-roles.test.ts`, `apps/pages/test/govuk/admin-teams.test.ts`,
`apps/pages/test/govuk/{keyboard,scripts-off}/admin-roles.spec.ts`, `apps/pages/server/admin/sections.ts`, and the files the rows cite
(`apps/workspace/src/admin/sections/Roles.tsx`, `packages/schemas/admin.py`, `services/api/{app,custom_roles}.py`,
`apps/pages/server/csrf.ts`).

Every planted fault is the real inputs with one thing changed (rule 15), run through the same `problems` the real inputs go through.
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

BUILD = Path(__file__).resolve().parents[2]
ROOT = BUILD.parent
CORE = ROOT / "OspreyFlow_Core"
PAGES = CORE / "apps" / "pages"
SPEC_08 = BUILD / "spec" / "08_ACCEPTANCE_SCENARIOS.md"
FUNCTIONS = PAGES / "FUNCTIONS.yaml"
PAGE_TEST = PAGES / "test" / "govuk" / "admin-roles.test.ts"
#: Teams (slice AD3f2: AR13 to AR22), proved by their own page test.
TEAMS_TEST = PAGES / "test" / "govuk" / "admin-teams.test.ts"
KEYBOARD_TEST = PAGES / "test" / "govuk" / "keyboard" / "admin-roles.spec.ts"
SCRIPTS_OFF_TEST = PAGES / "test" / "govuk" / "scripts-off" / "admin-roles.spec.ts"
SECTIONS = PAGES / "server" / "admin" / "sections.ts"

SECTION = "## Scenario AR —"
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(AR\d+): """)
PAGE_TEST_NAME = "admin-roles.test.ts"
TEAMS_TEST_NAME = "admin-teams.test.ts"
#: AR1 to AR12 (slice AD3f1), then the teams' AR13 to AR22 (slice AD3f2).
EXPECTED_IDS = [f"AR{n}" for n in range(1, 23)]
#: The `admin` row's ids before AR's: AP1 to AP64, then AX1 to AX15.
BEFORE = [f"AP{n}" for n in range(1, 65)] + [f"AX{n}" for n in range(1, 16)]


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
        if line.startswith("| AR"):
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


def inputs() -> dict[str, Any]:
    return {
        "spec_08": read(SPEC_08),
        "functions": yaml.safe_load(read(FUNCTIONS))["functions"],
        "page_test": read(PAGE_TEST) + "\n" + read(TEAMS_TEST),
        "keyboard": read(KEYBOARD_TEST) if KEYBOARD_TEST.is_file() else "",
        "scripts_off": read(SCRIPTS_OFF_TEST) if SCRIPTS_OFF_TEST.is_file() else "",
        "sections": read(SECTIONS),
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
            found.append(f"{row_id} runs on {tree!r}: Admin › Roles is the GOV.UK tree's")
        if PAGE_TEST_NAME not in page_test and TEAMS_TEST_NAME not in page_test:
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
            ("the refusal", "a 404 with the very same page as a path nothing serves"),
            ("who made it is left out", "**Who changed a role or a version is read and never drawn**"),
        )
        if text not in section
    ]


def citation_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for row_id, cells in rows_of(section_of(data["spec_08"])).items():
        for path, words in cited(cells[1]):
            if react_citation.withdrawn(path):
                continue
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
    if ids[: len(BEFORE) + len(EXPECTED_IDS)] != BEFORE + EXPECTED_IDS:
        return [f"the admin row's scenario is {admin['scenario']!r}, not AP's and AX's ids then AR's"]
    return []


def section_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    if 'import { roles } from "./roles.js";' not in data["sections"] or not re.search(r"^  roles,$", data["sections"], re.MULTILINE):
        found.append("Roles is not listed in server/admin/sections.ts")
    for name, text in (("keyboard", data["keyboard"]), ("scripts-off", data["scripts_off"])):
        titles = re.findall(r"""\btest\(\s*"(AR(?:12|22): [^"]+)\"""", text)
        for action in ("Copy", "New role", "Edit", "versions", "Make a team", "the lead", "a cover"):
            if not any(action in t for t in titles):
                found.append(f"the {name} spec has no AR12 case for {action}")
    return found


CHECKS = (scenario_problems, prose_problems, citation_problems, function_problems, section_problems)


def test_the_real_inputs_have_no_problem() -> None:
    data = inputs()
    for check in CHECKS:
        assert check(data) == [], check.__name__


def test_every_scenario_has_a_page_test_and_back() -> None:
    assert scenario_problems(inputs()) == []
    assert "keyboard/admin-roles.spec.ts" in section_of(read(SPEC_08))


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(inputs()) == []


def test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off() -> None:
    assert prose_problems(inputs()) == []


def test_the_admin_row_carries_ar_after_ax() -> None:
    assert function_problems(inputs()) == []


def test_the_section_is_listed_and_walked_by_keyboard() -> None:
    assert section_problems(inputs()) == []


# ---------------------------------------------------------------------------------------------------- planted faults (rule 15)


def _replace(key: str, old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        assert old in data[key], f"the plant's anchor {old!r} is not in {key}"
        data[key] = data[key].replace(old, new, 1)

    return plant


def _without_row(row_id: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        line = next(line for line in data["spec_08"].splitlines() if line.startswith(f"| {row_id} |"))
        data["spec_08"] = data["spec_08"].replace(line + "\n", "", 1)

    return plant


def _admin_scenario(scenario: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        next(r for r in data["functions"] if r["id"] == "admin")["scenario"] = scenario

    return plant


def _tree_of(row_id: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        line = next(line for line in data["spec_08"].splitlines() if line.startswith(f"| {row_id} |"))
        data["spec_08"] = data["spec_08"].replace(line, line.replace("| GOV.UK |", "| Default |"), 1)

    return plant


PLANTS: list[tuple[str, Callable[[dict[str, Any]], None], Callable[[dict[str, Any]], list[str]], str]] = [
    ("a scenario row removed", _without_row("AR5"), scenario_problems, "not ['AR1'"),
    ("a page test case with no scenario row", _without_row("AR12"), scenario_problems, "titled AR12, which is no scenario"),
    ("a row run on the other tree", _tree_of("AR3"), scenario_problems, "AR3 runs on"),
    ("a case retitled so the page test names no AR9", _replace("page_test", 'it("AR9: ', 'it("AR99: '), scenario_problems, "no case of it is titled AR9"),
    ("a cited word not in its file", _replace("spec_08", '"How many people hold it now."', '"How many people hold it today."'), citation_problems, "does not hold"),
    ("who changed a role said to be drawn", _replace("spec_08", "**Who changed a role or a version is read and never drawn**", "Who changed a role is drawn"), prose_problems, "who made it is left out"),
    ("the admin row without AR", _admin_scenario(", ".join(BEFORE)), function_problems, "then AR's"),
    ("the admin row with AR before AX", _admin_scenario(", ".join([*BEFORE[:64], *EXPECTED_IDS, *BEFORE[64:]])), function_problems, "then AR's"),
    ("Roles not listed", _replace("sections", "  roles,\n", ""), section_problems, "not listed"),
    ("the keyboard spec without its cover case", _replace("keyboard", "AR22: Save a cover by keyboard", "Save a cover by keyboard"), section_problems, "keyboard spec has no AR12 case for a cover"),
    ("a teams case retitled", _replace("page_test", 'it("AR17: ', 'it("AR77: '), scenario_problems, "no case of it is titled AR17"),
    ("the keyboard spec without its versions case", _replace("keyboard", "AR12: a role's versions by keyboard", "a role's versions by keyboard"), section_problems, "keyboard spec has no AR12 case for versions"),
]


@pytest.mark.parametrize(("label", "plant", "check", "expected"), PLANTS, ids=[p[0] for p in PLANTS])
def test_the_check_fails_for_each_planted_fault(label: str, plant: Callable[[dict[str, Any]], None], check: Callable[[dict[str, Any]], list[str]], expected: str) -> None:
    data = inputs()
    assert check(data) == [], f"{check.__name__} is not clean before the plant"
    plant(data)
    found = check(data)
    assert any(expected in f for f in found), f"{label}: {found}"
