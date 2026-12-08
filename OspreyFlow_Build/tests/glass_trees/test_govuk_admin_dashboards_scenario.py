"""Scenario DI: Admin › Dashboard identities, a section of the GOV.UK tree's Admin page at `/admin?section=dashboards` (slice AD3g;
ADR-111 decision 7 and Amendment 2; ADR-148 Amendment 10; ADR-152 decisions 5, 6 and 12; the owner's rulings D295 and D297 of 28 November
2026, and A-O-A9 (a)). The last Admin section: with it the `admin` row's route is `/admin`.

The scenario is written from the React Dashboards screen's words, the Conduit's routes and the ADRs' text, and the page test
(`apps/pages/test/govuk/admin-dashboards.test.ts`) is the proof.

This file holds the document, the page test, the keyboard cases, the section module and the `admin` function row in step:

* a scenario with no page test, or a page test with no scenario      -> `test_every_scenario_has_a_page_test_and_back`
* a row whose cited words are not in the file it cites                -> `test_every_row_cites_words_that_are_in_the_source`
* a scenario that does not say what the page is, who may see it, that
  the secret is shown once, that the row closes, and scripts off      -> `test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off`
* the `admin` row without DI's ids after DP's, or not at `/admin`     -> `test_the_admin_row_carries_di_after_dp_and_its_route`
* the section not listed in `sections.ts`, or a keyboard case gone    -> `test_the_section_is_listed_and_walked_by_keyboard`
* the scenario out of its place (directly after DP)                   -> `test_the_scenario_sits_after_dp`

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path, and plants every fault in an
in-memory copy of what it read. The files, from the repository's root: `OspreyFlow_Build/spec/{08_ACCEPTANCE_SCENARIOS,06_DECISIONS}.md`,
and under `OspreyFlow_Core`: `apps/pages/FUNCTIONS.yaml`, `apps/pages/test/govuk/admin-dashboards.test.ts`,
`apps/pages/test/govuk/{keyboard,scripts-off}/admin-dashboards.spec.ts`, `apps/pages/server/admin/sections.ts`, and the files the rows
cite (`apps/workspace/src/admin/sections/Dashboards.tsx`, `packages/glass-shared/src/admin/{dashboardWords,api}.ts`,
`packages/schemas/admin.py`, `services/api/app.py`, `apps/pages/server/csrf.ts`, `apps/workspace/src/admin/sections.json`).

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
#: The page tests that prove DI's rows, each named in its rows' page-test cell.
PAGE_TESTS = ["admin-dashboards.test.ts"]
KEYBOARD_TEST = GOVUK_TESTS / "keyboard" / "admin-dashboards.spec.ts"
SCRIPTS_OFF_TEST = GOVUK_TESTS / "scripts-off" / "admin-dashboards.spec.ts"
SECTIONS = PAGES / "server" / "admin" / "sections.ts"

SECTION = "## Scenario DI —"
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(DI\d+): """)
#: DI1 to DI11 (slice AD3g).
EXPECTED_IDS = [f"DI{n}" for n in range(1, 12)]
#: The `admin` row's ids before DI's: AP, AX, AR, DS and CX (AD-a), then OP, SY, MO, MG, GD, AU and DP (AD-b).
BEFORE = [f"AP{n}" for n in range(1, 69)] + [f"AX{n}" for n in range(1, 22)] + [f"AR{n}" for n in range(1, 23)] + [f"DS{n}" for n in range(1, 34)] + [f"CX{n}" for n in range(1, 22)] + [f"OP{n}" for n in range(1, 25)] + [f"SY{n}" for n in range(1, 10)] + [f"MO{n}" for n in range(1, 55)] + [f"MG{n}" for n in range(1, 43)] + [f"GD{n}" for n in range(1, 7)] + [f"AU{n}" for n in range(1, 13)] + [f"DP{n}" for n in range(1, 7)]
#: The keyboard and scripts-off cases each form needs (rule 13): words in a DI11 case's title.
WALKED = ("Register a dashboard by keyboard", "Remove a dashboard by keyboard")
#: A keyboard case's title: DI11.
WALK_TITLE = re.compile(r"""\btest\(\s*"(DI11: [^"]+)\"""")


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
        if line.startswith("| DI"):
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
            found.append(f"{row_id} runs on {tree!r}: Admin › Dashboard identities is the GOV.UK tree's")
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
            ("the secret shown once", "**A dashboard's secret is shown once**"),
            ("never in the session", "never in the session, the address, a log line, a hidden field or any later page"),
            ("the row closes", "the `admin` row's route is `/admin`"),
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
        return [f"the admin row's scenario is {admin['scenario']!r}, not the sections' ids then DI's"]
    if admin["route"] != "/admin":
        return [f"the admin row's route is {admin['route']!r}, not /admin: this part closes the row"]
    return []


def place_problems(data: dict[str, Any]) -> list[str]:
    spec = data["spec_08"]
    dp, di = spec.find("## Scenario DP —"), spec.find(SECTION)
    if -1 in (dp, di) or spec.find("\n## ", dp + 1) != di - 1:
        return ["Scenario DI is not directly after Scenario DP"]
    return []


def section_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    if 'import { dashboards } from "./dashboards.js";' not in data["sections"] or not re.search(r"^  dashboards,$", data["sections"], re.MULTILINE):
        found.append("Dashboard identities is not listed in server/admin/sections.ts")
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
    assert "keyboard/admin-dashboards.spec.ts" in section_of(read(SPEC_08))


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(inputs()) == []


def test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off() -> None:
    assert prose_problems(inputs()) == []


def test_the_admin_row_carries_di_after_dp_and_its_route() -> None:
    assert function_problems(inputs()) == []


def test_the_scenario_sits_after_dp() -> None:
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


def _route(route: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        next(r for r in data["functions"] if r["id"] == "admin")["route"] = route

    return plant


def _tree_of(row_id: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        line = next(line for line in data["spec_08"].splitlines() if line.startswith(f"| {row_id} |"))
        data["spec_08"] = data["spec_08"].replace(line, line.replace("| GOV.UK |", "| Default |"), 1)

    return plant


def _moved_before_dp(data: dict[str, Any]) -> None:
    section = section_of(data["spec_08"])
    spec = data["spec_08"].replace(section, "", 1)
    at = spec.find("## Scenario DP —")
    data["spec_08"] = spec[:at] + section + spec[at:]


PLANTS: list[tuple[str, Callable[[dict[str, Any]], None], Callable[[dict[str, Any]], list[str]], str]] = [
    ("a scenario row removed", _without_row("DI5"), scenario_problems, "not ['DI1'"),
    ("a page test case with no scenario row", _without_row("DI11"), scenario_problems, "titled DI11, which is no scenario"),
    ("a row run on the other tree", _tree_of("DI3"), scenario_problems, "DI3 runs on"),
    ("a case retitled so the page test names no DI4", _replace("page_test", 'it("DI4: ', 'it("DI44: '), scenario_problems, "no page test case titled DI4"),
    ("a cited word not in its file", _replace("spec_08", '"OspreyFlow keeps no copy. None on Entra ID"', '"OspreyFlow keeps a copy. None on Entra ID"'), citation_problems, "does not hold"),
    ("the secret said to be kept", _replace("spec_08", "never in the session, the address, a log line, a hidden field or any later page", "kept in the session for the next page"), prose_problems, "never in the session"),
    ("the row's closing left out", _replace("spec_08", "the `admin` row's route is `/admin`", "the `admin` row stays open"), prose_problems, "the row closes"),
    ("the admin row without DI", _admin_scenario(", ".join(BEFORE)), function_problems, "then DI's"),
    ("the admin row with DI before DP", _admin_scenario(", ".join([*BEFORE[:-6], *EXPECTED_IDS, *BEFORE[-6:]])), function_problems, "then DI's"),
    ("the admin row left unrouted", _route(""), function_problems, "not /admin"),
    ("the scenario moved before DP", _moved_before_dp, place_problems, "not directly after"),
    ("Dashboard identities not listed", _replace("sections", "  dashboards,\n", ""), section_problems, "not listed"),
    ("the keyboard spec without its remove case", _replace("keyboard", "DI11: Remove a dashboard by keyboard", "Remove a dashboard by keyboard"), section_problems, "keyboard spec has no keyboard case for Remove a dashboard by keyboard"),
    ("the scripts-off spec without its register case", _replace("scripts_off", "DI11: Register a dashboard by keyboard", "Register a dashboard by keyboard"), section_problems, "scripts-off spec has no keyboard case for Register a dashboard by keyboard"),
]


@pytest.mark.parametrize(("label", "plant", "check", "expected"), PLANTS, ids=[p[0] for p in PLANTS])
def test_the_check_fails_for_each_planted_fault(label: str, plant: Callable[[dict[str, Any]], None], check: Callable[[dict[str, Any]], list[str]], expected: str) -> None:
    data = inputs()
    assert check(data) == [], f"{check.__name__} is not clean before the plant"
    plant(data)
    found = check(data)
    assert any(expected in f for f in found), f"{label}: {found}"
