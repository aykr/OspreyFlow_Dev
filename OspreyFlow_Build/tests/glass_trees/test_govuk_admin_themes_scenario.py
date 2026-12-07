"""Scenario TH's GOV.UK rows: Admin › Themes, a section of the GOV.UK tree's Admin page (slice AD4b; ADR-152 Amendment 6, the owner's
answers of 29 November 2026; T-5 (a): no React part).

This file holds the document, the page test, the `admin` function row, the section's module and the shared logo files in step:

* a GOV.UK row with no page test, or a page test with no row           -> `test_every_scenario_has_a_page_test_and_back`
* a row whose cited words are not in the file it cites                 -> `test_every_row_cites_words_that_are_in_the_source`
* the scenario not saying what the page is, who may see it, scripts off -> `test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off`
* the `admin` row without TH's GOV.UK ids after DI's, or not at /admin      -> `test_the_admin_row_carries_the_ids_and_no_route`
* the section not listed, or out of its group, place or right          -> `test_the_section_is_listed_in_its_place`
* **the fixture's logo answers not the real check's** (a fixture that
  accepted what the real route refuses would hide the fault, rule 15)  -> `test_the_shared_logo_files_answer_as_the_real_check_does`

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only: `OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md`
and the files its rows cite, the files named in `OspreyFlow_Core/apps/pages/test/fixtures/appearance_logos/answers.json`, and under
`OspreyFlow_Core/apps/pages`: `FUNCTIONS.yaml`, `tree-govuk/routes.yaml`, `test/govuk/admin-themes.test.ts`,
`test/govuk/keyboard/admin-themes.spec.ts`, `server/admin/{sections,themes}.ts`. Every planted fault is the real inputs with one thing
changed (rule 15).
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

from tests import react_citation
from scripts import tree_parity

BUILD = Path(__file__).resolve().parents[2]
ROOT = BUILD.parent
CORE = ROOT / "OspreyFlow_Core"
PAGES = CORE / "apps" / "pages"
SPEC_08 = BUILD / "spec" / "08_ACCEPTANCE_SCENARIOS.md"
FUNCTIONS = PAGES / "FUNCTIONS.yaml"
ROUTES = PAGES / "tree-govuk" / "routes.yaml"
PAGE_TEST = PAGES / "test" / "govuk" / "admin-themes.test.ts"
KEYBOARD_TEST = PAGES / "test" / "govuk" / "keyboard" / "admin-themes.spec.ts"
SECTIONS = PAGES / "server" / "admin" / "sections.ts"
MODULE = PAGES / "server" / "admin" / "themes.ts"
LOGOS = PAGES / "test" / "fixtures" / "appearance_logos"

SECTION = "## Scenario TH"
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(TH\d+): """)
PAGE_TEST_NAME = "admin-themes.test.ts"
KEYBOARD_ONLY = {"TH39"}
#: AD4b's TH27 to TH40, then AD4e's form (TH60).
#: TH64: a renamed service's sign-in page and emails (FC17 part 3; TH61 to TH63 are AD4e's frame rows).
EXPECTED_IDS = [f"TH{n}" for n in range(27, 41)] + ["TH60", "TH64"]
#: What the admin row holds before TH's GOV.UK ids: every section's scenario so far, ending with DP's (slice AD3w).
#: The ids TH's follow: DI's, the part that closed the row (slice AD3g), which merged beside this one (INS1 catch-up, 30 November 2026).
LAST_BEFORE = [f"DI{n}" for n in range(1, 12)]


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def _find_file(name: str) -> Path | None:
    for base in (BUILD, CORE, ROOT, PAGES):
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
    """The GOV.UK rows: five cells (the Conduit's rows above them have four)."""
    rows: dict[str, list[str]] = {}
    for line in section.splitlines():
        if line.startswith("| TH"):
            cells = [cell.strip() for cell in line.strip().strip("|").split(" | ")]
            # AD4c's rows (the frame drawn from the route) are held by `test_govuk_frame_appearance_scenario.py`.
            if len(cells) == 5 and "frame-appearance.test.ts" not in cells[3]:
                rows[cells[0]] = cells[1:]
    return rows


def inputs() -> dict[str, Any]:
    return {
        "spec_08": read(SPEC_08),
        "functions": yaml.safe_load(read(FUNCTIONS))["functions"],
        "routes": tree_parity.govuk_tree_routes(),
        "page_test": read(PAGE_TEST),
        "keyboard_test": read(KEYBOARD_TEST),
        "sections": read(SECTIONS),
        "module": read(MODULE),
    }


def scenario_problems(data: dict[str, Any]) -> list[str]:
    rows = rows_of(section_of(data["spec_08"]))
    found: list[str] = []
    if list(rows) != EXPECTED_IDS:
        found.append(f"the scenario's GOV.UK ids are {list(rows)}, not {EXPECTED_IDS}")
    for row_id, (behaviour, read_from, page_test, tree) in rows.items():
        if not behaviour or not read_from:
            found.append(f"{row_id} says no behaviour or nothing of what it was read from")
        if tree != "GOV.UK":
            found.append(f"{row_id} runs on {tree!r}: the section is the GOV.UK tree's")
        if PAGE_TEST_NAME not in page_test:
            found.append(f"{row_id} names no page test")
    named = set(TITLE.findall(data["page_test"]))
    keyboard = set(TITLE.findall(data["keyboard_test"]))
    found += [f"{r} names a page test but no case of it is titled {r}" for r in sorted(set(rows) - named - KEYBOARD_ONLY)]
    found += [f"{r} has no keyboard case titled {r}" for r in sorted(KEYBOARD_ONLY - keyboard)]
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
            ("that it is an offer", "That is an offer, not the control"),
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
    at = ids.index(LAST_BEFORE[-1]) + 1 if LAST_BEFORE[-1] in ids else -1
    if at < 0 or ids[at : at + len(EXPECTED_IDS)] != EXPECTED_IDS:
        found.append(f"the admin row's scenario does not hold TH's GOV.UK ids after DI's: {admin['scenario']!r}")
    if admin["route"] != "/admin":
        found.append(f"the admin row's route is {admin['route']!r}, not /admin: slice AD3g closed the row")
    if data["routes"].count("/admin") != 1:
        found.append("the route list does not hold /admin once")
    return found


def section_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    if not re.search(r"^  themes,$", data["sections"], flags=re.MULTILINE):
        found.append("the Admin section list (sections.ts) does not hold Themes")
    if not re.search(r'^import \{ themes \} from "\./themes\.js";$', data["sections"], flags=re.MULTILINE):
        found.append("the Admin section list does not import Themes")
    for label, needle in (("its id", 'id: "themes"'), ("its label", 'label: "Themes"'), ("its group", 'group: "What people see"'), ("its order", "order: 2"), ("its right", 'right: "administer_system"')):
        if needle not in data["module"]:
            found.append(f"the Themes section does not name {label}: {needle!r}")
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


def test_the_section_is_listed_in_its_place() -> None:
    assert section_problems(inputs()) == []


# ---------------------------------------------------------------------------------------------------- the shared logo files


def logo_answers() -> dict[str, dict[str, Any]]:
    return json.loads(read(LOGOS / "answers.json"))


def logo_problems(answers: dict[str, dict[str, Any]], check: Callable[[bytes, str], Any]) -> list[str]:
    """Each file of the shared folder, put to the real check: the table must say what the check says."""
    from services.api.appearance_logo import LogoRefused

    found: list[str] = []
    for name, row in sorted(answers.items()):
        data = (LOGOS / name).read_bytes()
        try:
            checked = check(data, row["type"])
            said: dict[str, Any] = {"type": row["type"], "status": 200, "sha256": checked.sha256}
        except LogoRefused as refused:
            said = {"type": row["type"], "status": refused.status, "words": refused.words}
        if said != row:
            found.append(f"{name}: the table says {row}, the real check {said}")
    return found


def test_the_shared_logo_files_answer_as_the_real_check_does() -> None:
    from services.api.appearance_logo import checked_logo

    answers = logo_answers()
    assert logo_problems(answers, checked_logo) == []
    # Not vacuous: the table holds files the check accepts and files it refuses, by size, kind and an SVG nested fault.
    assert {r["status"] for r in answers.values()} == {200, 413, 422}
    assert "nested-onload.svg" in answers and answers["nested-onload.svg"]["status"] == 422


def test_a_table_that_accepts_what_the_check_refuses_is_found() -> None:
    from services.api.appearance_logo import checked_logo

    planted = logo_answers()
    row = planted["nested-onload.svg"]
    planted["nested-onload.svg"] = {"type": row["type"], "status": 200, "sha256": "0" * 64}
    assert any("nested-onload.svg" in p for p in logo_problems(planted, checked_logo))


# ---------------------------------------------------------------------------------------------------- planted faults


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


def _retitle_keyboard(data: dict[str, Any]) -> None:
    assert 'test("TH39: ' in data["keyboard_test"]
    data["keyboard_test"] = data["keyboard_test"].replace('test("TH39: ', 'test("TH-39: ')


def _without_th(data: dict[str, Any]) -> None:
    admin = next(r for r in data["functions"] if r["id"] == "admin")
    admin["scenario"] = ", ".join(i for i in admin["scenario"].split(", ") if not i.startswith("TH"))


PLANTS: list[tuple[str, Callable[[dict[str, Any]], None], Callable[[dict[str, Any]], list[str]], str]] = [
    ("a case retitled", _replace("page_test", 'it("TH31: ', 'it("TH311: '), scenario_problems, "titled TH31"),
    ("the keyboard cases retitled", _retitle_keyboard, scenario_problems, "no keyboard case titled TH39"),
    ("a row on the other tree", _replace("spec_08", "| `admin-themes.test.ts` | GOV.UK |\n| TH28", "| `admin-themes.test.ts` | Default |\n| TH28"), scenario_problems, "runs on"),
    ("who may see it unsaid", _replace("spec_08", "**Who may see it.**", "**Who.**"), prose_problems, "who may see it"),
    ("words a source does not hold", _replace("spec_08", '`apps/pages/server/views/adminThemesWords.ts` "Remove the logo? The header shows the names only."', '`apps/pages/server/views/adminThemesWords.ts` "Remove the logo now."'), citation_problems, "does not hold"),
    ("the admin row without TH", _without_th, function_problems, "after DI's"),
    ("the admin row unrouted", _admin(route=""), function_problems, "not /admin"),
    ("Themes left out of the list", _replace("sections", "  themes,\n", ""), section_problems, "does not hold Themes"),
    ("Themes offered on another right", _replace("module", 'right: "administer_system"', 'right: "manage_people"'), section_problems, "its right"),
    ("Themes put before the Menu", _replace("module", "order: 2", "order: 0"), section_problems, "its order"),
]


@pytest.mark.parametrize(("label", "plant", "check", "expected"), PLANTS, ids=[p[0] for p in PLANTS])
def test_the_check_fails_for_each_planted_fault(label: str, plant: Callable[[dict[str, Any]], None], check: Callable[[dict[str, Any]], list[str]], expected: str) -> None:
    data = inputs()
    assert check(data) == []
    plant(data)
    found = check(data)
    assert found, f"{label}: the check found nothing"
    assert any(expected in message for message in found), (label, found)
