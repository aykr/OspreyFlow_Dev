"""Scenario CX: Admin › Connections, a section of the GOV.UK tree's Admin page at `/admin?section=connections` (slice AD3k1; ADR-140
Amendments 4, 13 and 15; ADR-152 decisions 5, 6 and 12; the owner's rulings D295 and D297 of 28 November 2026).

The scenario is written from the React Connections screen's words, the Conduit's routes and the ADR's text, and the page test
(`apps/pages/test/govuk/admin-connections.test.ts`) is the proof.

This file holds the document, the page test, the keyboard cases, the section module and the `admin` function row in step:

* a scenario with no page test, or a page test with no scenario      -> `test_every_scenario_has_a_page_test_and_back`
* a row whose cited words are not in the file it cites                -> `test_every_row_cites_words_that_are_in_the_source`
* a scenario that does not say what the page is, who may see it, that
  a secret is only its name, who named it is left out, scripts off    -> `test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off`
* the `admin` row without CX's ids after DS's                         -> `test_the_admin_row_carries_cx_after_ds`
* the section not listed in `sections.ts`, or a keyboard case gone    -> `test_the_section_is_listed_and_walked_by_keyboard`
* the scenario out of its place (directly after DS, before AX)        -> `test_the_scenario_sits_after_ds`

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path, and plants every fault in an
in-memory copy of what it read. The files, from the repository's root: `OspreyFlow_Build/spec/{08_ACCEPTANCE_SCENARIOS,06_DECISIONS}.md`,
and under `OspreyFlow_Core`: `apps/pages/FUNCTIONS.yaml`, `apps/pages/test/govuk/admin-connections.test.ts`,
`apps/pages/test/govuk/{keyboard,scripts-off}/admin-connections.spec.ts`, `apps/pages/server/admin/sections.ts`, and the files the rows
cite (`apps/workspace/src/admin/sections/Connections.tsx`, `packages/glass-shared/src/admin/connectionWords.ts`,
`packages/schemas/sources.py`, `services/api/app.py`, `apps/pages/server/csrf.ts`).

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
GOVUK_TESTS = PAGES / "test" / "govuk"
#: The page tests that prove CX's rows, each named in its rows' page-test cell.
PAGE_TESTS = ["admin-connections.test.ts", "admin-connections-new.test.ts"]
KEYBOARD_TEST = GOVUK_TESTS / "keyboard" / "admin-connections.spec.ts"
SCRIPTS_OFF_TEST = GOVUK_TESTS / "scripts-off" / "admin-connections.spec.ts"
SECTIONS = PAGES / "server" / "admin" / "sections.ts"

SECTION = "## Scenario CX —"
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(CX\d+): """)
#: CX1 to CX9 (slice AD3k1), then CX10 to CX21 (slice AD3k2, naming a connection).
EXPECTED_IDS = [f"CX{n}" for n in range(1, 22)]
#: The `admin` row's ids before CX's: AP1 to AP64, AX1 to AX15, AR1 to AR22, then DS1 to DS32.
BEFORE = [f"AP{n}" for n in range(1, 65)] + [f"AX{n}" for n in range(1, 16)] + [f"AR{n}" for n in range(1, 23)] + [f"DS{n}" for n in range(1, 33)]
#: The keyboard and scripts-off cases each form needs (rule 13): words in a CX9 case's title.
WALKED = ("Connected said", "Not connected said", "Name a connection by keyboard")
#: A keyboard case's title: CX9 for the list's tests, CX21 for naming a connection.
WALK_TITLE = re.compile(r"""\btest\(\s*"(CX(?:9|21): [^"]+)\"""")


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
        if line.startswith("| CX"):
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
        "page_test": "\n".join(read(GOVUK_TESTS / name) for name in PAGE_TESTS),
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
            found.append(f"{row_id} runs on {tree!r}: Admin › Connections is the GOV.UK tree's")
        if not any(name in page_test for name in PAGE_TESTS):
            found.append(f"{row_id} names no page test")
    named = set(TITLE.findall(data["page_test"]))
    found += [f"{r} has no page test case titled {r}" for r in sorted(set(rows) - named)]
    found += [f"the page test has a case titled {r}, which is no scenario" for r in sorted(named - set(rows))]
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
            ("a secret only by its name", "**A secret is only ever its name**"),
            ("who named it is left out", "Who named a connection is read and never drawn"),
            ("no field takes a secret's value", "**No field takes a secret's value**"),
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
        return [f"the admin row's scenario is {admin['scenario']!r}, not AP's, AX's, AR's and DS's ids then CX's"]
    return []


def place_problems(data: dict[str, Any]) -> list[str]:
    spec = data["spec_08"]
    ds, cx, ax = spec.find("## Scenario DS —"), spec.find(SECTION), spec.find("## Scenario AX —")
    if -1 in (ds, cx, ax) or not ds < cx < ax or spec.find("\n## ", ds + 1) != cx - 1:
        return ["Scenario CX is not directly after Scenario DS and before Scenario AX"]
    return []


def section_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    if 'import { connections } from "./connections.js";' not in data["sections"] or not re.search(r"^  connections,$", data["sections"], re.MULTILINE):
        found.append("Connections is not listed in server/admin/sections.ts")
    for name, text in (("keyboard", data["keyboard"]), ("scripts-off", data["scripts_off"])):
        titles = WALK_TITLE.findall(text)
        for action in WALKED:
            if not any(action in t for t in titles):
                found.append(f"the {name} spec has no keyboard case for {action}")
    return found


CHECKS = (scenario_problems, prose_problems, citation_problems, function_problems, place_problems, section_problems)


def test_the_real_inputs_have_no_problem() -> None:
    data = inputs()
    for check in CHECKS:
        assert check(data) == [], check.__name__


def test_every_scenario_has_a_page_test_and_back() -> None:
    assert scenario_problems(inputs()) == []
    assert "keyboard/admin-connections.spec.ts" in section_of(read(SPEC_08))


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(inputs()) == []


def test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off() -> None:
    assert prose_problems(inputs()) == []


def test_the_admin_row_carries_cx_after_ds() -> None:
    assert function_problems(inputs()) == []


def test_the_scenario_sits_after_ds() -> None:
    assert place_problems(inputs()) == []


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


def _moved_before_ds(data: dict[str, Any]) -> None:
    section = section_of(data["spec_08"])
    spec = data["spec_08"].replace(section, "", 1)
    at = spec.find("## Scenario DS —")
    data["spec_08"] = spec[:at] + section + spec[at:]


PLANTS: list[tuple[str, Callable[[dict[str, Any]], None], Callable[[dict[str, Any]], list[str]], str]] = [
    ("a scenario row removed", _without_row("CX5"), scenario_problems, "not ['CX1'"),
    ("a page test case with no scenario row", _without_row("CX9"), scenario_problems, "titled CX9, which is no scenario"),
    ("a row run on the other tree", _tree_of("CX3"), scenario_problems, "CX3 runs on"),
    ("a case retitled so the page test names no CX4", _replace("page_test", 'it("CX4: ', 'it("CX44: '), scenario_problems, "no page test case titled CX4"),
    ("a cited word not in its file", _replace("spec_08", '"Never a secret, only its name."', '"Never a secret, only a name."'), citation_problems, "does not hold"),
    ("a secret said to be drawn", _replace("spec_08", "**A secret is only ever its name**", "A secret is drawn"), prose_problems, "a secret only by its name"),
    ("who named it said to be drawn", _replace("spec_08", "Who named a connection is read and never drawn", "Who named a connection is drawn"), prose_problems, "who named it is left out"),
    ("the admin row without CX", _admin_scenario(", ".join(BEFORE)), function_problems, "then CX's"),
    ("the admin row with CX before DS", _admin_scenario(", ".join([*BEFORE[:101], *EXPECTED_IDS, *BEFORE[101:]])), function_problems, "then CX's"),
    ("the scenario moved before DS", _moved_before_ds, place_problems, "not directly after"),
    ("Connections not listed", _replace("sections", "  connections,\n", ""), section_problems, "not listed"),
    ("the keyboard spec without its Not connected case", _replace("keyboard", "CX9: Test connection by keyboard: the next test button", "Test connection by keyboard: the next test button"), section_problems, "keyboard spec has no keyboard case for Not connected said"),
    ("no field said to take a secret's value removed", _replace("spec_08", "**No field takes a secret's value**", "A field takes the secret"), prose_problems, "no field takes a secret's value"),
    ("a naming case retitled", _replace("page_test", 'it("CX14: ', 'it("CX41: '), scenario_problems, "no page test case titled CX14"),
    ("the scripts-off spec without its naming case", _replace("scripts_off", "CX21: Name a connection by keyboard", "Name a connection by keyboard"), section_problems, "scripts-off spec has no keyboard case for Name a connection by keyboard"),
    ("the scripts-off spec without its Connected case", _replace("scripts_off", "CX9: Test connection by keyboard: the first test button", "Test connection by keyboard: the first test button"), section_problems, "scripts-off spec has no keyboard case for Connected said"),
]


@pytest.mark.parametrize(("label", "plant", "check", "expected"), PLANTS, ids=[p[0] for p in PLANTS])
def test_the_check_fails_for_each_planted_fault(label: str, plant: Callable[[dict[str, Any]], None], check: Callable[[dict[str, Any]], list[str]], expected: str) -> None:
    data = inputs()
    assert check(data) == [], f"{check.__name__} is not clean before the plant"
    plant(data)
    found = check(data)
    assert any(expected in f for f in found), f"{label}: {found}"
