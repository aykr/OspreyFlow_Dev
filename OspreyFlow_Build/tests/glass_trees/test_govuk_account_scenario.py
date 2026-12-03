"""Scenario SG: signing in and the account on the GOV.UK tree (slice SI1, and SI2, SA1 and SI3 after it; the owner's rulings D295 and
D297 of 28 November 2026).

This file holds the scenario, its tests, the `sign-in-session` row, the route list and the section's place in step:

* a scenario row with no test, or a test with no row                           -> `test_every_scenario_has_a_test_and_back`
* a row whose cited words are not in the file it cites                          -> `test_every_row_cites_words_that_are_in_the_source`
* the `sign-in-session` row without its ids, or still in KNOWN_WITHOUT_SCENARIO  -> `test_the_row_names_the_scenario`
* `/account` not in the route list, or listed twice                              -> `test_the_route_list_holds_the_account_page_once`
* the section not directly after Scenario GW                                    -> `test_the_section_sits_after_scenario_gw`

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path, and plants every fault in an
in-memory copy of what it read; it never writes into the repository. The files, from the repository's root:
`OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md`, `OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py`,
`OspreyFlow_Core/apps/pages/FUNCTIONS.yaml`, `OspreyFlow_Core/apps/pages/tree-govuk/routes.yaml`,
`OspreyFlow_Core/apps/pages/test/govuk/account.test.ts`, and the files the table's rows cite.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from pathlib import Path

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
KNOWN = BUILD / "tests" / "glass_trees" / "test_functions_yaml.py"
TESTS = {
    "account.test.ts": PAGES / "test" / "govuk" / "account.test.ts",
    "session-words.test.ts": PAGES / "test" / "govuk" / "session-words.test.ts",
    "test_govuk_account_scenario.py": Path(__file__).resolve(),
    "signin-assets.test.ts": PAGES / "test" / "govuk" / "signin-assets.test.ts",
    "test_pages_setting.py": BUILD / "tests" / "harness" / "test_pages_setting.py",
}

SECTION = "## Scenario SG"
# GG2b and GG2e1 appended GV and GW after DR on main first; this section follows them (main's first, the FRM1b merge).
BEFORE = "## Scenario GW"
ROW = "sign-in-session"
PATH = "/account"
#: SI1's rows (SG1 to SG7), then SI2's (SG8 to SG16), then SA1's (SG17 to SG23). SI3 is not built (the owner's O-S2 (a)).
SI1_IDS = [f"SG{n}" for n in range(1, 24)]
SA1_ROW = "signin-govuk-assets"
TITLE_PY = re.compile(r"^def test_(sg\d+)_", re.M)
TITLE_TS = re.compile(r"""\bit\(\s*(?:"|')(SG\d+)\b""")
CITE = re.compile(r"`([^`]+\.[a-z]+)` \"([^\"]+)\"")


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def section_of(spec: str) -> str:
    start = spec.find(SECTION)
    if start == -1:
        return ""
    end = spec.find("\n## ", start + 1)
    return spec[start : end if end != -1 else len(spec)]


def rows_of(section: str) -> dict[str, list[str]]:
    rows: dict[str, list[str]] = {}
    for line in section.splitlines():
        if line.startswith("| SG"):
            cells = [cell.strip() for cell in line.strip().strip("|").split("|")]
            rows[cells[0]] = cells[1:]
    return rows


def _joined(text: str) -> str:
    lines = [re.sub(r"^\s*(?://|/\*\*|\*|#|<!--|\{#-?)?\s?", "", line) for line in text.splitlines()]
    return re.sub(r"\s+", " ", " ".join(lines))


def _source(cited: str) -> str | None:
    for base in (BUILD, CORE, ROOT):
        if (base / cited).is_file():
            return read(base / cited)
    return None


def scenario_problems(spec: str, tests: dict[str, str]) -> list[str]:
    rows = rows_of(section_of(spec))
    if not rows:
        return ["spec/08 has no Scenario SG table"]
    problems = [f"{missing} has no row in Scenario SG" for missing in SI1_IDS if missing not in rows]
    named = {name: set(TITLE_TS.findall(text)) | {m.upper() for m in TITLE_PY.findall(text)} for name, text in tests.items()}
    for sg, cells in rows.items():
        test_file = cells[2].strip("`")
        if test_file not in tests:
            problems.append(f"{sg} names the test {test_file}, which is not one of this scenario's")
        elif sg not in named[test_file]:
            problems.append(f"{sg} has no case in {test_file}")
    for test_file, ids in named.items():
        problems += [f"{test_file} has a case {sg} with no row in Scenario SG" for sg in sorted(ids - set(rows))]
    return problems


def citation_problems(spec: str, read_source: Callable[[str], str | None]) -> list[str]:
    problems: list[str] = []
    for sg, cells in rows_of(section_of(spec)).items():
        cites = CITE.findall(cells[1])
        if not cites:
            problems.append(f"{sg} cites no path and words")
        for path, words in cites:
            if react_citation.withdrawn(path):
                continue
            text = read_source(path)
            if text is None:
                problems.append(f"{sg} cites {path}, which is not a file")
            elif words not in text and words not in _joined(text):
                problems.append(f"{sg} cites words not in {path}: {words!r}")
    return problems


def row_problems(functions: str, known: str) -> list[str]:
    rows = {row["id"]: row for row in yaml.safe_load(functions)["functions"]}
    row = rows.get(ROW)
    if row is None:
        return [f"FUNCTIONS.yaml has no {ROW} row"]
    ids = [one.strip() for one in str(row.get("scenario", "")).split(",") if one.strip()]
    problems = [f"the {ROW} row does not name {missing}" for missing in SI1_IDS[:16] if missing not in ids]
    sa1 = rows.get(SA1_ROW, {})
    sa1_ids = [one.strip() for one in str(sa1.get("scenario", "")).split(",") if one.strip()]
    problems += [f"the {SA1_ROW} row does not name {missing}" for missing in SI1_IDS[16:] if missing not in sa1_ids]
    if sa1.get("status") != "parity exception" or sa1.get("route", ""):
        problems.append(f"the {SA1_ROW} row is not the owner's wiring line: a parity exception with no route (P7 (a))")
    block = re.search(r"^KNOWN_WITHOUT_SCENARIO = \{\n(.*?)^\}", known, re.M | re.S)
    if block is None or f'"{ROW}",' in block.group(1) or f'"{SA1_ROW}",' in block.group(1):
        problems.append(f"{ROW} is still listed in KNOWN_WITHOUT_SCENARIO")
    if row.get("route", "") != PATH:
        problems.append(f"the {ROW} row's route is {row.get('route')!r}: its page is {PATH}")
    return problems


def route_problems(routes: str) -> list[str]:
    count = yaml.safe_load(routes)["routes"].count(PATH)
    return [] if count == 1 else [f"{PATH} is listed {count} times in the route list"]


def placement_problems(spec: str) -> list[str]:
    headings = [line for line in spec.splitlines() if line.startswith("## ")]
    at = next((i for i, h in enumerate(headings) if h.startswith(SECTION)), None)
    if at is None or at == 0 or not headings[at - 1].startswith(BEFORE):
        return ["Scenario SG is not directly after Scenario GW"]
    return []


def _tests() -> dict[str, str]:
    return {name: read(path) for name, path in TESTS.items()}


def test_every_scenario_has_a_test_and_back() -> None:
    assert scenario_problems(read(SPEC_08), _tests()) == []


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(read(SPEC_08), _source) == []


def test_the_row_names_the_scenario() -> None:
    assert row_problems(read(FUNCTIONS), read(KNOWN)) == []


def test_the_route_list_holds_the_account_page_once() -> None:
    assert route_problems(read(ROUTES)) == []


def test_the_section_sits_after_scenario_gw() -> None:
    assert placement_problems(read(SPEC_08)) == []


def test_each_check_is_red() -> None:
    spec, tests = read(SPEC_08), _tests()
    dropped = re.sub(r"^\| SG3 \|.*\n", "", spec, count=1, flags=re.M)
    assert "SG3 has no row in Scenario SG" in scenario_problems(dropped, tests)
    gone = {**tests, "account.test.ts": tests["account.test.ts"].replace('it("SG4:', 'it("Gone:')}
    assert "SG4 has no case in account.test.ts" in scenario_problems(spec, gone)
    cited = '`apps/pages/server/views/accountWords.ts` "Your account\'s details could not be read."'
    moved = spec.replace(cited, '`apps/pages/server/views/accountWords.ts` "Your account could not be read."', 1)
    assert moved != spec
    assert any("SG4 cites words not in" in p for p in citation_problems(moved, _source))
    functions, known = read(FUNCTIONS), read(KNOWN)
    assert "the sign-in-session row does not name SG7" in row_problems(functions.replace(", SG7,", ",", 1), known)
    unrouted = functions.replace('    route: "/account"', '    route: ""', 1)
    assert unrouted != functions
    assert "the sign-in-session row's route is '': its page is /account" in row_problems(unrouted, known)
    still = known.replace('    "reports-dashboards",\n', '    "reports-dashboards",\n    "sign-in-session",\n', 1)
    assert still != known
    assert "sign-in-session is still listed in KNOWN_WITHOUT_SCENARIO" in row_problems(functions, still)
    routes = read(ROUTES)
    assert route_problems(routes.replace(f"  - {PATH}\n", "")) == [f"{PATH} is listed 0 times in the route list"]
    section = section_of(spec)
    elsewhere = spec.replace(section, "", 1).replace("## Scenario B ", section + "## Scenario B ", 1)
    assert elsewhere != spec
    assert placement_problems(elsewhere) == ["Scenario SG is not directly after Scenario GW"]


def test_sg15_the_row_closes_at_the_account_page_and_the_tree_counts_it() -> None:
    """SG15: the `sign-in-session` row's route is `/account`, the page SI1 built, and the tree's state reads the row as having its
    page (it is in the route list), so the row closes by a path and the owner's P7 is not needed for it."""
    rows = {row["id"]: row for row in yaml.safe_load(read(FUNCTIONS))["functions"]}
    assert rows[ROW]["route"] == PATH
    assert PATH in tree_parity.govuk_tree_routes()
