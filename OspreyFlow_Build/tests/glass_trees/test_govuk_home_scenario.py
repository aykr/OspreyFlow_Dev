"""Scenario HO: the GOV.UK Home (slice HM1, and NY1 and WL1 after it; the owner's rulings D295 and D297, and P7 (a), of 28 November
2026).

This file holds the scenario, its tests, the `top-bar-home` row and the section's place in step:

* a scenario row with no test, or a test with no row                            -> `test_every_scenario_has_a_test_and_back`
* a row whose cited words are not in the file it cites                           -> `test_every_row_cites_words_that_are_in_the_source`
* the `top-bar-home` row without its ids, still in KNOWN_WITHOUT_SCENARIO, or
  not borrowing `/` (P7 (a))                                                     -> `test_the_row_names_the_scenario_and_borrows_the_home_route`
* the section not directly after Scenario SG                                    -> `test_the_section_sits_after_scenario_sg`

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path, and plants every fault in an
in-memory copy of what it read; it never writes into the repository. The files, from the repository's root:
`OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md`, `OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py`,
`OspreyFlow_Core/apps/pages/FUNCTIONS.yaml`, `OspreyFlow_Core/apps/pages/test/govuk/home.test.ts`, `OspreyFlow_Core/scripts/
tree_parity.py` (imported) and the files the table's rows cite.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from pathlib import Path

import yaml

BUILD = Path(__file__).resolve().parents[2]
ROOT = BUILD.parent
CORE = ROOT / "OspreyFlow_Core"
PAGES = CORE / "apps" / "pages"
SPEC_08 = BUILD / "spec" / "08_ACCEPTANCE_SCENARIOS.md"
FUNCTIONS = PAGES / "FUNCTIONS.yaml"
KNOWN = BUILD / "tests" / "glass_trees" / "test_functions_yaml.py"
TESTS = {"home.test.ts": PAGES / "test" / "govuk" / "home.test.ts", "home-needs-you.test.ts": PAGES / "test" / "govuk" / "home-needs-you.test.ts"}

SECTION = "## Scenario HO"
BEFORE = "## Scenario SG"
ROW = "top-bar-home"
#: HM1's rows (HO1 to HO9), then NY1's (HO10 to HO16), whose row is `needs-you`. WL1 adds its own.
HM1_IDS = [f"HO{n}" for n in range(1, 10)]
NY1_IDS = [f"HO{n}" for n in range(10, 17)]
NY1_ROW = "needs-you"
TITLE_TS = re.compile(r"""\bit\(\s*(?:"|')(HO\d+)\b""")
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
        if line.startswith("| HO"):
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
        return ["spec/08 has no Scenario HO table"]
    problems = [f"{missing} has no row in Scenario HO" for missing in HM1_IDS + NY1_IDS if missing not in rows]
    named = {name: set(TITLE_TS.findall(text)) for name, text in tests.items()}
    for ho, cells in rows.items():
        test_file = cells[2].strip("`")
        if test_file not in tests:
            problems.append(f"{ho} names the test {test_file}, which is not one of this scenario's")
        elif ho not in named[test_file]:
            problems.append(f"{ho} has no case in {test_file}")
    for test_file, ids in named.items():
        problems += [f"{test_file} has a case {ho} with no row in Scenario HO" for ho in sorted(ids - set(rows))]
    return problems


def citation_problems(spec: str, read_source: Callable[[str], str | None]) -> list[str]:
    problems: list[str] = []
    for ho, cells in rows_of(section_of(spec)).items():
        cites = CITE.findall(cells[1])
        if not cites:
            problems.append(f"{ho} cites no path and words")
        for path, words in cites:
            text = read_source(path)
            if text is None:
                problems.append(f"{ho} cites {path}, which is not a file")
            elif words not in text and words not in _joined(text):
                problems.append(f"{ho} cites words not in {path}: {words!r}")
    return problems


def row_problems(functions: str, known: str) -> list[str]:
    from scripts import tree_parity

    rows = {row["id"]: row for row in yaml.safe_load(functions)["functions"]}
    row = rows.get(ROW)
    if row is None:
        return [f"FUNCTIONS.yaml has no {ROW} row"]
    ids = [one.strip() for one in str(row.get("scenario", "")).split(",") if one.strip()]
    problems = [f"the {ROW} row does not name {missing}" for missing in HM1_IDS if missing not in ids]
    block = re.search(r"^KNOWN_WITHOUT_SCENARIO = \{\n(.*?)^\}", known, re.M | re.S)
    if block is None or f'"{ROW}",' in block.group(1):
        problems.append(f"{ROW} is still listed in KNOWN_WITHOUT_SCENARIO")
    if row.get("route", "") != "/" or ROW not in tree_parity.BORROWED_ROUTES.get("/", frozenset()):
        problems.append(f"the {ROW} row does not borrow / as the owner's P7 (a) lets it")
    ny1 = rows.get(NY1_ROW, {})
    ny1_ids = [one.strip() for one in str(ny1.get("scenario", "")).split(",") if one.strip()]
    problems += [f"the {NY1_ROW} row does not name {missing}" for missing in NY1_IDS if missing not in ny1_ids]
    if block is not None and f'"{NY1_ROW}",' in block.group(1):
        problems.append(f"{NY1_ROW} is still listed in KNOWN_WITHOUT_SCENARIO")
    if ny1.get("route", "") != "/" or NY1_ROW not in tree_parity.BORROWED_ROUTES.get("/", frozenset()):
        problems.append(f"the {NY1_ROW} row does not borrow / as the owner's P7 (a) lets it")
    return problems


def placement_problems(spec: str) -> list[str]:
    headings = [line for line in spec.splitlines() if line.startswith("## ")]
    at = next((i for i, h in enumerate(headings) if h.startswith(SECTION)), None)
    if at is None or at == 0 or not headings[at - 1].startswith(BEFORE):
        return ["Scenario HO is not directly after Scenario SG"]
    return []


def _tests() -> dict[str, str]:
    return {name: read(path) for name, path in TESTS.items()}


def test_every_scenario_has_a_test_and_back() -> None:
    assert scenario_problems(read(SPEC_08), _tests()) == []


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(read(SPEC_08), _source) == []


def test_the_row_names_the_scenario_and_borrows_the_home_route() -> None:
    assert row_problems(read(FUNCTIONS), read(KNOWN)) == []


def test_the_section_sits_after_scenario_sg() -> None:
    assert placement_problems(read(SPEC_08)) == []


def test_each_check_is_red() -> None:
    spec, tests = read(SPEC_08), _tests()
    dropped = re.sub(r"^\| HO4 \|.*\n", "", spec, count=1, flags=re.M)
    assert "HO4 has no row in Scenario HO" in scenario_problems(dropped, tests)
    gone = {"home.test.ts": tests["home.test.ts"].replace('it("HO2:', 'it("Gone:')}
    assert "HO2 has no case in home.test.ts" in scenario_problems(spec, gone)
    cited = '`apps/pages/views/home.njk` "Links and nothing else: it works with scripts off."'
    moved = spec.replace(cited, '`apps/pages/views/home.njk` "Links and nothing else: it works with no script."', 1)
    assert moved != spec
    assert any("HO9 cites words not in" in p for p in citation_problems(moved, _source))
    functions, known = read(FUNCTIONS), read(KNOWN)
    unrouted = re.sub(r'(- id: top-bar-home\n(?:    .*\n)*?    route: )"/"', r'\1""', functions, count=1)
    assert unrouted != functions
    assert "the top-bar-home row does not borrow / as the owner's P7 (a) lets it" in row_problems(unrouted, known)
    still = known.replace('    "reports-dashboards",\n', '    "reports-dashboards",\n    "top-bar-home",\n', 1)
    assert still != known
    assert "top-bar-home is still listed in KNOWN_WITHOUT_SCENARIO" in row_problems(functions, still)
    section = section_of(spec)
    elsewhere = spec.replace(section, "", 1).replace("## Scenario B ", section + "## Scenario B ", 1)
    assert elsewhere != spec
    assert placement_problems(elsewhere) == ["Scenario HO is not directly after Scenario SG"]
