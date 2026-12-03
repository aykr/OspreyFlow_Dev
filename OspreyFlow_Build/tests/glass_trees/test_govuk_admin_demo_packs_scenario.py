"""Scenario DP: Admin › Demo packs, a section of the GOV.UK tree's Admin page (slice AD3w, read-only; ADR-114 Amendment 5; ADR-145
decision 5; ADR-152 decisions 5 and 12; the owner's rulings D295 and D297).

This file holds the document, the page test, the `admin` function row, the route list and the section's module in step:

* a scenario with no page test, or a page test with no scenario     -> `test_every_scenario_has_a_page_test_and_back`
* a row whose cited words are not in the file it cites               -> `test_every_row_cites_words_that_are_in_the_source`
* a scenario that does not say what the page is, who may see it, that
  it works with scripts off, or that the page runs nothing           -> `test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off`
* the `admin` row without DP's ids after AU's, or not at /admin      -> `test_the_admin_row_carries_the_ids_and_no_route`
* the section not listed, not the React place's, given a write, or
  rebuilding a pack's command                                      -> `test_the_section_is_listed_and_adds_no_rule`

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only: `OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md`
and the files its rows cite, and under `OspreyFlow_Core/apps/pages`: `FUNCTIONS.yaml`, `tree-govuk/routes.yaml`,
`test/govuk/admin-demo-packs.test.ts`, `test/govuk/keyboard/admin-demo-packs.spec.ts`, `server/admin/{sections,demoPacks}.ts`,
`server/views/adminDemoPacksWords.ts`.
Every planted fault is the real inputs with one thing changed (rule 15).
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
PAGE_TEST = PAGES / "test" / "govuk" / "admin-demo-packs.test.ts"
KEYBOARD_TEST = PAGES / "test" / "govuk" / "keyboard" / "admin-demo-packs.spec.ts"
SECTIONS = PAGES / "server" / "admin" / "sections.ts"
MODULE = PAGES / "server" / "admin" / "demoPacks.ts"
WORDS = PAGES / "server" / "views" / "adminDemoPacksWords.ts"

SECTION = "## Scenario DP"
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(DP\d+): """)
PAGE_TEST_NAME = "admin-demo-packs.test.ts"
EXPECTED_IDS = [f"DP{n}" for n in range(1, 7)]
#: The ids before DP's in the `admin` row: AP's, AX's, OP's, SY's, MO's, MG's, GD's and AU's.
BEFORE = [f"AP{n}" for n in range(1, 65)] + [f"AX{n}" for n in range(1, 16)] + [f"AR{n}" for n in range(1, 23)] + [f"DS{n}" for n in range(1, 33)] + [f"CX{n}" for n in range(1, 22)] + [f"OP{n}" for n in range(1, 25)] + [f"SY{n}" for n in range(1, 10)] + [f"MO{n}" for n in range(1, 43)] + [f"MG{n}" for n in range(1, 33)] + [f"GD{n}" for n in range(1, 7)] + [f"AU{n}" for n in range(1, 13)]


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
        if line.startswith("| DP"):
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
        if f"`{PAGE_TEST_NAME}`" not in page_test:
            found.append(f"{row_id} names no page test, or not {PAGE_TEST_NAME}")
    named = set(TITLE.findall(data["page_test"]))
    found += [f"{r} names {PAGE_TEST_NAME} but no case of it is titled {r}" for r in sorted(set(EXPECTED_IDS) - named)]
    found += [f"{PAGE_TEST_NAME} has a case titled {r}, which is no scenario of its own" for r in sorted(named - set(EXPECTED_IDS))]
    return found


def prose_problems(data: dict[str, Any]) -> list[str]:
    section = section_of(data["spec_08"])
    return [
        f"the scenario does not say {label}: {text!r}"
        for label, text in (
            ("what the page is", "**What the page is.**"),
            ("who may see it", "**Who may see it.**"),
            ("scripts off", "**Works with scripts off.**"),
            ("the command as sent", "**the command the Conduit built, drawn exactly as sent**"),
            ("that the page runs nothing", "**The page runs nothing.**"),
            ("a case only the reader can open", "**named only for a case the reader can open**"),
            ("the refusal", "a 404 with the very same page as a path nothing serves"),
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
        found.append(f"the admin row's scenario is {admin['scenario']!r}, not AP's, AX's, OP's, SY's, MO's, MG's, GD's, AU's, then DP's ids")
    # Slice AD3g, the last section's part, closed the row: its route is the Admin page's.
    if admin["route"] != "/admin":
        found.append(f"the admin row has the route {admin['route']!r}, not /admin: slice AD3g closed it")
    if data["routes"].count("/admin") != 1:
        found.append("the route list does not hold /admin once")
    return found


def section_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    if not re.search(r"^  demoPacks,$", data["sections"], flags=re.MULTILINE) or 'import { demoPacks } from "./demoPacks.js";' not in data["sections"]:
        found.append("the Admin section list (sections.ts) does not hold the Demo packs")
    for label, needle in (("its id", 'id: "demo-packs"'), ("its label", 'label: "Demo packs"'), ("its group", 'group: "Demo packs"'), ("its order", "order: 1"), ("its right", 'right: "administer_system"')):
        if needle not in data["module"]:
            found.append(f"the Demo packs section does not name {label}: {needle!r}")
    code = re.sub(r"//.*|/\*[\s\S]*?\*/", "", data["module"])
    if re.search(r"^\s*post\b", code, flags=re.MULTILINE):
        found.append("the Demo packs section has a write: it is read-only")
    # The command is the Conduit's: the words take it as sent, and never build one.
    words = re.sub(r"//.*|/\*[\s\S]*?\*/", "", data["words"])
    if 'command: p["command"]' not in words or "ospreyflow demo" in words:
        found.append("the Demo packs words build a pack's command rather than drawing the Conduit's")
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


def test_the_section_is_listed_and_adds_no_rule() -> None:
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
    ("a case retitled", _replace("page_test", 'it("DP4: ', 'it("DP44: '), scenario_problems, "titled DP4"),
    ("a row on the other tree", _replace("spec_08", "| `admin-demo-packs.test.ts` | GOV.UK |", "| `admin-demo-packs.test.ts` | Default |"), scenario_problems, "runs on"),
    ("the command as sent not said", _replace("spec_08", "**the command the Conduit built, drawn exactly as sent**", "a command"), prose_problems, "the command as sent"),
    ("runs nothing not said", _replace("spec_08", "**The page runs nothing.**", "The page runs."), prose_problems, "runs nothing"),
    ("words a source does not hold", _replace("spec_08", '"ospreyflow demo add"', '"ospreyflow demo load"'), citation_problems, "does not hold"),
    ("the admin row without DP", _admin(scenario=", ".join(BEFORE)), function_problems, "then DP's ids"),
    ("the admin row left unrouted", _admin(route=""), function_problems, "slice AD3g closed it"),
    ("the section left out of the list", _replace("sections", "  demoPacks,\n", ""), section_problems, "does not hold the Demo packs"),
    ("the section given a write", _replace("module", "  get: demoPacksGet,", "  get: demoPacksGet,\n  post: demoPacksGet,"), section_problems, "has a write"),
    ("the command rebuilt", _replace("words", 'command: p["command"]', 'command: `ospreyflow demo add ${p["id"]}`'), section_problems, "build a pack's command"),
]


@pytest.mark.parametrize(("label", "plant", "check", "expected"), PLANTS, ids=[p[0] for p in PLANTS])
def test_the_check_fails_for_each_planted_fault(label: str, plant: Callable[[dict[str, Any]], None], check: Callable[[dict[str, Any]], list[str]], expected: str) -> None:
    data = inputs()
    assert check(data) == []
    plant(data)
    found = check(data)
    assert found, f"{label}: the check found nothing"
    assert any(expected in message for message in found), (label, found)
