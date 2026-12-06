"""Scenario DS: Admin › Datasets, a section of the GOV.UK tree's Admin page at `/admin?section=datasets` (slice AD3h; ADR-136 decision 2;
ADR-145 decision 8 and Amendment 4 decision 6; ADR-152 decisions 5, 6 and 12; the owner's rulings D295 and D297 of 28 November 2026, and
the owner's answer A-O-A4 (a)).

The scenario is written from the React Datasets screen's words, the Conduit's routes and the ADRs' text, and the page test
(`apps/pages/test/govuk/admin-datasets.test.ts`) is the proof.

This file holds the document, the page test, the keyboard cases, the section module and the `admin` function row in step:

* a scenario with no page test, or a page test with no scenario      -> `test_every_scenario_has_a_page_test_and_back`
* a row whose cited words are not in the file it cites                -> `test_every_row_cites_words_that_are_in_the_source`
* a scenario that does not say what the page is, who may see it,
  another unit's refusal in words, and that it works with scripts off -> `test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off`
* the `admin` row without DS's ids after AR's                         -> `test_the_admin_row_carries_ds_after_ar`
* the section not listed in `sections.ts`, or a keyboard case gone    -> `test_the_section_is_listed_and_walked_by_keyboard`
* the scenario out of its place (directly after AR, before AX)        -> `test_the_scenario_sits_after_ar`

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path, and plants every fault in an
in-memory copy of what it read. The files, from the repository's root: `OspreyFlow_Build/spec/{08_ACCEPTANCE_SCENARIOS,06_DECISIONS}.md`,
and under `OspreyFlow_Core`: `apps/pages/FUNCTIONS.yaml`, `apps/pages/test/govuk/admin-datasets.test.ts`,
`apps/pages/test/govuk/{keyboard,scripts-off}/admin-datasets.spec.ts`, `apps/pages/server/admin/sections.ts`, and the files the rows cite
(`apps/workspace/src/admin/sections/Datasets.tsx`, `packages/schemas/admin.py`, `services/api/app.py`, `apps/pages/server/csrf.ts`).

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
#: The page tests that prove DS's rows, each named in its rows' page-test cell.
PAGE_TESTS = ["admin-datasets.test.ts", "admin-dataset-owners.test.ts", "admin-dataset-cases.test.ts"]
KEYBOARD_TEST = GOVUK_TESTS / "keyboard" / "admin-datasets.spec.ts"
SCRIPTS_OFF_TEST = GOVUK_TESTS / "scripts-off" / "admin-datasets.spec.ts"
SECTIONS = PAGES / "server" / "admin" / "sections.ts"

SECTION = "## Scenario DS —"
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(DS\d+): """)
#: DS1 to DS11 (slice AD3h), then DS12 to DS21 (slice AD3i, a dataset's owners), then DS22 to DS32 (slice AD3j, the linked cases),
#: then DS33 (the security batch's S8, AD3j: the delete names its dry run).
EXPECTED_IDS = [f"DS{n}" for n in range(1, 34)]
#: The `admin` row's ids before DS's: AP1 to AP65 (AP65: the security batch's S8), AX1 to AX19, then AR1 to AR22.
BEFORE = [f"AP{n}" for n in range(1, 66)] + [f"AX{n}" for n in range(1, 20)] + [f"AR{n}" for n in range(1, 23)]
#: The keyboard and scripts-off cases each form needs (rule 13): words in a DS11 case's title.
WALKED = ("Save egress", "promotion policy", "Change owner", "merge dry run", "Delete now")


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
        if line.startswith("| DS"):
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
            found.append(f"{row_id} runs on {tree!r}: Admin › Datasets is the GOV.UK tree's")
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
            ("another unit's refusal", "**Another unit's dataset** (SE4c)"),
            ("the refusal in words", "the page draws that refusal in words"),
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
        return [f"the admin row's scenario is {admin['scenario']!r}, not AP's, AX's and AR's ids then DS's"]
    return []


def place_problems(data: dict[str, Any]) -> list[str]:
    spec = data["spec_08"]
    ar, ds, ax = spec.find("## Scenario AR —"), spec.find(SECTION), spec.find("## Scenario AX —")
    if -1 in (ar, ds, ax) or not ar < ds < ax or spec.find("\n## ", ar + 1) != ds - 1:
        return ["Scenario DS is not directly after Scenario AR and before Scenario AX"]
    return []


def section_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    if 'import { datasets } from "./datasets.js";' not in data["sections"] or not re.search(r"^  datasets,$", data["sections"], re.MULTILINE):
        found.append("Datasets is not listed in server/admin/sections.ts")
    for name, text in (("keyboard", data["keyboard"]), ("scripts-off", data["scripts_off"])):
        titles = re.findall(r"""\btest\(\s*"(DS(?:11|21|32): [^"]+)\"""", text)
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
    assert "keyboard/admin-datasets.spec.ts" in section_of(read(SPEC_08))


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(inputs()) == []


def test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off() -> None:
    assert prose_problems(inputs()) == []


def test_the_admin_row_carries_ds_after_ar() -> None:
    assert function_problems(inputs()) == []


def test_the_scenario_sits_after_ar() -> None:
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


def _moved_before_ar(data: dict[str, Any]) -> None:
    section = section_of(data["spec_08"])
    spec = data["spec_08"].replace(section, "", 1)
    at = spec.find("## Scenario AR —")
    data["spec_08"] = spec[:at] + section + spec[at:]


PLANTS: list[tuple[str, Callable[[dict[str, Any]], None], Callable[[dict[str, Any]], list[str]], str]] = [
    ("a scenario row removed", _without_row("DS5"), scenario_problems, "not ['DS1'"),
    ("a page test case with no scenario row", _without_row("DS11"), scenario_problems, "titled DS11, which is no scenario"),
    ("a row run on the other tree", _tree_of("DS3"), scenario_problems, "DS3 runs on"),
    ("a case retitled so the page test names no DS8", _replace("page_test", 'it("DS8: ', 'it("DS88: '), scenario_problems, "no page test case titled DS8"),
    ("a cited word not in its file", _replace("spec_08", '"so its existence is not told (rule 3)"', '"so its existence is never told"'), citation_problems, "does not hold"),
    ("another unit's refusal not said in words", _replace("spec_08", "the page draws that refusal in words", "the page is the 404 page"), prose_problems, "the refusal in words"),
    ("the admin row without DS", _admin_scenario(", ".join(BEFORE)), function_problems, "then DS's"),
    ("the admin row with DS before AR", _admin_scenario(", ".join([*BEFORE[:79], *EXPECTED_IDS, *BEFORE[79:]])), function_problems, "then DS's"),
    ("the scenario moved before AR", _moved_before_ar, place_problems, "not directly after"),
    ("Datasets not listed", _replace("sections", "  datasets,\n", ""), section_problems, "not listed"),
    ("the keyboard spec without its policy case", _replace("keyboard", "DS11: Save the promotion policy by keyboard", "Save the promotion policy by keyboard"), section_problems, "keyboard spec has no keyboard case for promotion policy"),
    ("an owners' case retitled", _replace("page_test", 'it("DS15: ', 'it("DS55: '), scenario_problems, "no page test case titled DS15"),
    ("the keyboard spec without its owners case", _replace("keyboard", "DS21: Change owner by keyboard", "Change owner by keyboard"), section_problems, "keyboard spec has no keyboard case for Change owner"),
    ("a cases' case retitled", _replace("page_test", 'it("DS27: ', 'it("DS77: '), scenario_problems, "no page test case titled DS27"),
    ("the scripts-off spec without its delete case", _replace("scripts_off", "DS32: a delete dry run then Delete now by keyboard", "a delete dry run then Delete now by keyboard"), section_problems, "scripts-off spec has no keyboard case for Delete now"),
    ("the scripts-off spec without its egress case", _replace("scripts_off", "DS11: Save egress by keyboard", "Save egress by keyboard"), section_problems, "scripts-off spec has no keyboard case for Save egress"),
]


@pytest.mark.parametrize(("label", "plant", "check", "expected"), PLANTS, ids=[p[0] for p in PLANTS])
def test_the_check_fails_for_each_planted_fault(label: str, plant: Callable[[dict[str, Any]], None], check: Callable[[dict[str, Any]], list[str]], expected: str) -> None:
    data = inputs()
    assert check(data) == [], f"{check.__name__} is not clean before the plant"
    plant(data)
    found = check(data)
    assert any(expected in f for f in found), f"{label}: {found}"
