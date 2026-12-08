"""Scenario MG: Admin › Maps, a section of the GOV.UK tree's Admin page (slice AD3r, read-only; ADR-147; ADR-152 decisions 5 and 12; the
owner's rulings D295 and D297, and his key rules: write-only, replace and remove and never reveal).

This file holds the document, the page test, the `admin` function row, the route list and the section's module in step:

* a scenario with no page test, or a page test with no scenario     -> `test_every_scenario_has_a_page_test_and_back`
* a row whose cited words are not in the file it cites               -> `test_every_row_cites_words_that_are_in_the_source`
* a scenario that does not say what the page is, who may see it, that
  it works with scripts off, or that a key's state is words alone    -> `test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off`
* the `admin` row without MG's ids after MO's, or not at /admin      -> `test_the_admin_row_carries_the_ids_and_no_route`
* the section not listed, not the React place's, or its words reading
  a provider by a field they do not name                             -> `test_the_section_is_listed_and_reads_no_key`

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only: `OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md`
and the files its rows cite, and under `OspreyFlow_Core/apps/pages`: `FUNCTIONS.yaml`, `tree-govuk/routes.yaml`,
`test/govuk/admin-maps.test.ts`, `test/govuk/keyboard/admin-maps.spec.ts`, `server/admin/{sections,maps}.ts`,
`server/views/adminMapsWords.ts`. Every planted fault is the real inputs with one thing changed (rule 15).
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
PAGE_TEST = PAGES / "test" / "govuk" / "admin-maps.test.ts"
PROVIDERS_TEST = PAGES / "test" / "govuk" / "admin-maps-providers.test.ts"
AREAS_TEST = PAGES / "test" / "govuk" / "admin-maps-areas.test.ts"
#: WP part A, M1a (the 6 December prototype): the base maps and a map's page, MG33 to MG36.
BASE_TEST = PAGES / "test" / "govuk" / "admin-maps-base.test.ts"
KEYBOARD_TEST = PAGES / "test" / "govuk" / "keyboard" / "admin-maps.spec.ts"
SECTIONS = PAGES / "server" / "admin" / "sections.ts"
MODULE = PAGES / "server" / "admin" / "maps.ts"
WORDS = PAGES / "server" / "views" / "adminMapsWords.ts"

SECTION = "## Scenario MG"
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(MG\d+): """)
PAGE_TEST_NAME = "admin-maps.test.ts"
PROVIDERS_TEST_NAME = "admin-maps-providers.test.ts"
#: AD3r's read-only rows, then AD3s's providers and keys.
READ_IDS = [f"MG{n}" for n in range(1, 9)]
PROVIDER_IDS = [f"MG{n}" for n in range(9, 21)]
AREAS_TEST_NAME = "admin-maps-areas.test.ts"
AREA_IDS = [f"MG{n}" for n in range(21, 33)]
BASE_TEST_NAME = "admin-maps-base.test.ts"
BASE_IDS = [f"MG{n}" for n in range(33, 43)]
EXPECTED_IDS = READ_IDS + PROVIDER_IDS + AREA_IDS + BASE_IDS
#: The ids before MG's in the `admin` row: AP's, AX's, OP's, SY's and MO's.
BEFORE = [f"AP{n}" for n in range(1, 69)] + [f"AX{n}" for n in range(1, 22)] + [f"AR{n}" for n in range(1, 23)] + [f"DS{n}" for n in range(1, 34)] + [f"CX{n}" for n in range(1, 22)] + [f"OP{n}" for n in range(1, 25)] + [f"SY{n}" for n in range(1, 10)] + [f"MO{n}" for n in range(1, 55)]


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
        if line.startswith("| MG"):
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
        "providers_test": read(PROVIDERS_TEST),
        "areas_test": read(AREAS_TEST),
        "base_test": read(BASE_TEST),
        "sections": read(SECTIONS),
        "module": read(MODULE),
        "words": read(WORDS),
    }


def scenario_problems(data: dict[str, Any]) -> list[str]:
    rows = rows_of(section_of(data["spec_08"]))
    found: list[str] = []
    if list(rows)[: len(EXPECTED_IDS)] != EXPECTED_IDS:
        found.append(f"the scenario's ids are {list(rows)}, not {EXPECTED_IDS} first")
    for row_id, (behaviour, read_from, page_test, tree) in rows.items():
        if not behaviour or not read_from:
            found.append(f"{row_id} says no behaviour or nothing of what it was read from")
        if tree != "GOV.UK":
            found.append(f"{row_id} runs on {tree!r}: the section is the GOV.UK tree's")
        expected = (
            PROVIDERS_TEST_NAME if row_id in PROVIDER_IDS else AREAS_TEST_NAME if row_id in AREA_IDS else BASE_TEST_NAME if row_id in BASE_IDS else PAGE_TEST_NAME
        )
        if row_id in EXPECTED_IDS and f"`{expected}`" not in page_test:
            found.append(f"{row_id} names no page test, or not {expected}")
    for name, key, ids in ((PAGE_TEST_NAME, "page_test", READ_IDS), (PROVIDERS_TEST_NAME, "providers_test", PROVIDER_IDS), (AREAS_TEST_NAME, "areas_test", AREA_IDS), (BASE_TEST_NAME, "base_test", BASE_IDS)):
        named = set(TITLE.findall(data[key]))
        found += [f"{r} names {name} but no case of it is titled {r}" for r in sorted(set(ids) - named)]
        found += [f"{name} has a case titled {r}, which is no scenario of its own" for r in sorted(named - set(ids))]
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
            ("a key's state in words alone", "**where its key is, in words alone**"),
            ("who made it", "left out for 0.7.0"),
            ("tier 1 only", "no provider is reached"),
            ("how a map key crosses the page service", "**How a map key crosses the page service**"),
            ("that it is AD3p1's path", "**By AD3p1's path exactly**"),
            ("that the key is sent once", "**once**"),
            ("that a refused person is sent nothing", "**nothing sent**"),
            ("that an edit carries no key", "**An edit never carries a key**"),
            ("the second route", "The second route stays"),
            ("that an area's write is the whole list", "**the whole list sent each time, made from the view read fresh**"),
            ("that the build is the server's command", "**the local basemap's build said as the server's command"),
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
        found.append(f"the admin row's scenario is {admin['scenario']!r}, not AP's, AX's, OP's, SY's, MO's, then MG's ids")
    # Slice AD3g, the last section's part, closed the row: its route is the Admin page's.
    if admin["route"] != "/admin":
        found.append(f"the admin row has the route {admin['route']!r}, not /admin: slice AD3g closed it")
    if data["routes"].count("/admin") != 1:
        found.append("the route list does not hold /admin once")
    return found


def section_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    if not re.search(r"^  maps,$", data["sections"], flags=re.MULTILINE) or 'import { maps } from "./maps.js";' not in data["sections"]:
        found.append("the Admin section list (sections.ts) does not hold Maps")
    for label, needle in (("its id", 'id: "maps"'), ("its label", 'label: "Maps"'), ("its group", 'group: "Data"'), ("its order", "order: 4"), ("its right", 'right: "manage_geospatial"')):
        if needle not in data["module"]:
            found.append(f"the Maps section does not name {label}: {needle!r}")
    # The key rules: no field that could hold a key, nor a provider's address or credential, is read; no provider walked.
    code = re.sub(r"//.*|/\*[\s\S]*?\*/", "", data["words"])
    # The section's own view (`mapsView`) draws no address and no credential. The edit form's draft (AD3s's `draftOf`) reads the
    # address to draw it back for editing, as React's edit form does; nothing anywhere in the module reads a key or a credential.
    start, end = code.find("export function mapsView("), code.find("export function mapsHistoryView(")
    section_view = code[start:end] if 0 <= start < end else code
    if re.search(r"""\[\s*["'](?:key|api_key|secret|token|source|endpoint|credential|credential_param)["']\s*\]|\.(?:api_key|secret|credential)\b|Object\.(?:entries|keys|values)\(\s*(?:p|row|provider)\s*\)""", section_view):
        found.append("the words read a provider by a field they do not name (a key, an address, a credential, or a walk of its properties)")
    if re.search(r"""\[\s*["'](?:key|api_key|secret|token|credential)["']\s*\]|\.(?:api_key|secret|credential)\b""", code):
        found.append("the words module reads a key or a credential")
    return found


def key_path_problems(data: dict[str, Any]) -> list[str]:
    """The map key's path (AD3s, O-A7 (a)), closed by the owner's R105 (ADR-147 Amendment 7: no key is entered here; the owner
    enters it on the server): no key read from a form and none sent in any body, the form never passed on, the session given fixed
    words only, nothing logged, and a redirect made from an id alone."""
    code = re.sub(r"//.*|/\*[\s\S]*?\*/", "", data["module"])
    found: list[str] = []
    if re.search(r"""field\(\s*req\.body\s*,\s*"key"\s*\)|req\.body\s*(?:\?\.)?\s*\[\s*["']key["']\s*\]|req\.body\.key\b""", code):
        found.append("a key is read from a form (R105: no key is entered here)")
    sends = re.findall(r"\bjson:\s*(.*?)\s*\}\);?\s*$", code, flags=re.MULTILINE)
    if [s for s in sends if re.search(r"\bkey\b", s)]:
        found.append("a key is sent in a body (R105: no key is entered here)")
    if re.search(r"\bjson:\s*(?:req\.body|body)\b", code):
        found.append("the form is passed on")
    for assignment in re.findall(r"req\.session\.\w+\s*=\s*([^;]+);", code):
        if not assignment.strip().startswith("ADMIN_MAPS_WORDS."):
            found.append(f"the session is given something other than fixed words: {assignment.strip()!r}")
    if re.search(r"\b(?:console\.\w+|log)\s*\(", code):
        found.append("the module that carries a key logs")
    if re.search(r"""location:(?!\s*(?:providerHref\(|SECTION_HREF\b))""", code):
        found.append("a redirect's address is made from something other than the provider's id")
    return found


CHECKS = (scenario_problems, prose_problems, citation_problems, function_problems, section_problems, key_path_problems)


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


def test_the_section_is_listed_and_reads_no_key() -> None:
    assert section_problems(inputs()) == []


def test_the_map_key_is_read_once_sent_once_and_kept_nowhere() -> None:
    assert key_path_problems(inputs()) == []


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
    ("a case retitled", _replace("page_test", 'it("MG4: ', 'it("MG44: '), scenario_problems, "titled MG4"),
    ("a row on the other tree", _replace("spec_08", "| `admin-maps.test.ts` | GOV.UK |", "| `admin-maps.test.ts` | Default |"), scenario_problems, "runs on"),
    ("the key's state not said as words", _replace("spec_08", "**where its key is, in words alone**", "its key"), prose_problems, "words alone"),
    ("words a source does not hold", _replace("spec_08", '`packages/glass-shared/src/admin/mapsWords.ts` "Key from the installer\'s settings"', '`packages/glass-shared/src/admin/mapsWords.ts` "Key from the vault"'), citation_problems, "does not hold"),
    ("the admin row without MG", _admin(scenario=", ".join(BEFORE)), function_problems, "then MG's ids"),
    ("the admin row left unrouted", _admin(route=""), function_problems, "slice AD3g closed it"),
    ("Maps left out of the list", _replace("sections", "  maps,\n", ""), section_problems, "does not hold Maps"),
    ("Maps given another right", _replace("module", 'right: "manage_geospatial"', 'right: "administer_system"'), section_problems, "its right"),
    ("a key field read", _replace("words", 'const p = row["provider"];', 'const p = row["provider"];\n    const held = p["credential"];'), section_problems, "do not name"),
    ("a credential read for the form", _replace("words", 'credential_param: text(p["credential_param"]),', 'credential_param: text(p["credential"]),'), section_problems, "reads a key or a credential"),
    ("a map key read again (R105)", _replace("module", "  return { kind: \"not-found\" };\n}\n\nexport const maps", "  const key = field(req.body, \"key\");\n  return { kind: \"not-found\" };\n}\n\nexport const maps"), key_path_problems, "read from a form"),
    ("the map form passed on", _replace("module", "json: { provider } });", "json: req.body });"), key_path_problems, "form is passed on"),
    ("a map key sent with an edit", _replace("module", "json: { provider } });", "json: { provider, key } });"), key_path_problems, "sent in a body"),
    ("the form in the session", _replace("module", "req.session.mapsSaid = ADMIN_MAPS_WORDS.checkedAndAdded(", "req.session.mapsSaid = String(req.body) + ADMIN_MAPS_WORDS.checkedAndAdded("), key_path_problems, "other than fixed words"),
    ("the form logged", _replace("module", "  const draft: AddDraft = {", "  console.info(req.body);\n  const draft: AddDraft = {"), key_path_problems, "logs"),
    ("the form in a redirect", _replace("module", "location: providerHref(", "location: `/admin?k=${String(req.body)}` + providerHref("), key_path_problems, "other than the provider's id"),
    ("a provider walked", _replace("words", 'const p = row["provider"];', 'const p = row["provider"];\n    const all = Object.entries(p);'), section_problems, "walk of its properties"),
]


@pytest.mark.parametrize(("label", "plant", "check", "expected"), PLANTS, ids=[p[0] for p in PLANTS])
def test_the_check_fails_for_each_planted_fault(label: str, plant: Callable[[dict[str, Any]], None], check: Callable[[dict[str, Any]], list[str]], expected: str) -> None:
    data = inputs()
    assert check(data) == []
    plant(data)
    found = check(data)
    assert found, f"{label}: the check found nothing"
    assert any(expected in message for message in found), (label, found)
