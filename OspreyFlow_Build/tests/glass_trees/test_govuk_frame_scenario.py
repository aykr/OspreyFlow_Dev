"""Scenario FR: the GOV.UK frame (slice GF1, and GF2 and HM2 after it; ADR-152 decisions 13 and 14; the owner's rulings
D295 and D297 and O-F1 (a) of 28 November 2026).

This file holds the scenario, its tests, the `govuk-frame` row and the tree's route list in step:

* a scenario row with no test, or a test with no row                          -> `test_every_scenario_has_a_test_and_back`
* a row whose cited words are not in the file it cites                         -> `test_every_row_cites_words_that_are_in_the_source`
* the `govuk-frame` row without its scenario ids, or still listed as having
  none, or its route not the statements page (GF2 writes it), or the
  light/dark switch's exception taken away                                    -> `test_fr24_the_row_names_the_scenario_and_its_route`
* the statements page's path not in the route list, or listed twice            -> `test_the_route_list_holds_the_statements_page_once`
* the section not directly after the opening section "Which test proves these" -> `test_the_section_sits_after_the_opening_section`

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path, and plants every fault
in an in-memory copy of what it read; it never writes into the repository. The files, from the repository's root:
`OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md`, `OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py`,
`OspreyFlow_Build/tests/harness/test_pages_setting.py`, and under `OspreyFlow_Core`: `apps/pages/FUNCTIONS.yaml`,
`apps/pages/tree-govuk/routes.yaml`, `apps/pages/test/govuk/frame.test.ts`, and the files the table's rows cite.

Every planted fault is the real inputs with one thing changed (rule 15), run through the same `problems` the real inputs go
through, which finds nothing in them.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from pathlib import Path

import pytest
import yaml
from tests import react_record

BUILD = Path(__file__).resolve().parents[2]
ROOT = BUILD.parent
CORE = ROOT / "OspreyFlow_Core"
PAGES = CORE / "apps" / "pages"
SPEC_08 = BUILD / "spec" / "08_ACCEPTANCE_SCENARIOS.md"
FUNCTIONS = PAGES / "FUNCTIONS.yaml"
ROUTES = PAGES / "tree-govuk" / "routes.yaml"
EXCEPTIONS = PAGES / "PARITY_EXCEPTIONS.yaml"
KNOWN = BUILD / "tests" / "glass_trees" / "test_functions_yaml.py"
TESTS = {
    "frame.test.ts": PAGES / "test" / "govuk" / "frame.test.ts",
    "test_pages_setting.py": BUILD / "tests" / "harness" / "test_pages_setting.py",
    # GF2: the page service's build and the render (FR20 to FR22), and this file's own row case (FR24).
    "test_default_build_holds_no_gds_transport.py": BUILD / "tests" / "glass_trees" / "test_default_build_holds_no_gds_transport.py",
    "test_govuk_frame_scenario.py": Path(__file__).resolve(),
    # HM2: the places in the header and the context banner (FR25 to FR34).
    "frame-places.test.ts": PAGES / "test" / "govuk" / "frame-places.test.ts",
    # AD4c: the source of the frame's settings, the appearance in force (FR35).
    "frame-appearance.test.ts": PAGES / "test" / "govuk" / "frame-appearance.test.ts",
}

SECTION = "## Scenario FR"
OPENING = "## Which test proves these, and at which tier"
ROW = "govuk-frame"
PATH = "/accessibility-statement"
#: GF1's rows, then GF2's (FR15 to FR24), then HM2's (FR25 to FR34), then AD4c's (FR35).
GF1_IDS = [f"FR{n}" for n in range(1, 36)]
#: How each test file names a case: vitest's `it("FR1: …")`, pytest's `test_fr7_…`.
TITLE_TS = re.compile(r"""\bit\(\s*(?:"|')(FR\d+)\b""")
TITLE_PY = re.compile(r"^def test_(fr\d+)_", re.M)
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
        if line.startswith("| FR"):
            cells = [cell.strip() for cell in line.strip().strip("|").split("|")]
            rows[cells[0]] = cells[1:]
    return rows


def named_in_tests(texts: dict[str, str]) -> dict[str, set[str]]:
    """`{test file: ids it has a case for}`."""
    found: dict[str, set[str]] = {}
    for name, text in texts.items():
        ids = set(TITLE_TS.findall(text)) | {m.upper() for m in TITLE_PY.findall(text)}
        found[name] = ids
    return found


def _source(cited: str) -> Path | None:
    for base in (BUILD, CORE, ROOT):
        if (base / cited).is_file():
            return base / cited
    return react_record.find(cited)


def _joined(text: str) -> str:
    """The file's text with each line's leading comment markers and indentation taken away and the lines joined by a space,
    so that cited words a comment wraps over two lines are found as written in the row."""
    lines = [re.sub(r"^\s*(?://|/\*\*|\*|#|<!--)?\s?", "", line) for line in text.splitlines()]
    return re.sub(r"\s+", " ", " ".join(lines))


# ------------------------------------------------------------------------------------------------ the problems


def scenario_problems(spec: str, tests: dict[str, str]) -> list[str]:
    rows = rows_of(section_of(spec))
    problems: list[str] = []
    if not rows:
        return ["spec/08 has no Scenario FR table"]
    for missing in [fr for fr in GF1_IDS if fr not in rows]:
        problems.append(f"{missing} has no row in Scenario FR")
    named = named_in_tests(tests)
    for fr, cells in rows.items():
        test_file = cells[2].strip("`")
        if test_file not in tests:
            problems.append(f"{fr} names the test {test_file}, which is not one of this scenario's")
        elif fr not in named[test_file]:
            problems.append(f"{fr} has no case in {test_file}")
    for test_file, ids in named.items():
        for fr in sorted(ids - set(rows)):
            problems.append(f"{test_file} has a case {fr} with no row in Scenario FR")
    return problems


def citation_problems(spec: str, read_source: Callable[[str], str | None]) -> list[str]:
    problems: list[str] = []
    for fr, cells in rows_of(section_of(spec)).items():
        cites = CITE.findall(cells[1])
        if not cites:
            problems.append(f"{fr} cites no path and words")
        for path, words in cites:
            text = read_source(path)
            if text is None:
                problems.append(f"{fr} cites {path}, which is not a file")
            elif words not in text and words not in _joined(text):
                problems.append(f"{fr} cites words not in {path}: {words!r}")
    return problems


def row_problems(functions: str, known: str) -> list[str]:
    rows = {row["id"]: row for row in yaml.safe_load(functions)["functions"]}
    row = rows.get(ROW)
    if row is None:
        return [f"FUNCTIONS.yaml has no {ROW} row"]
    problems: list[str] = []
    ids = [one.strip() for one in str(row.get("scenario", "")).split(",") if one.strip()]
    for missing in [fr for fr in GF1_IDS if fr not in ids]:
        problems.append(f"the {ROW} row does not name {missing}")
    block = re.search(r"^KNOWN_WITHOUT_SCENARIO = \{\n(.*?)^\}", known, re.M | re.S)
    if block is None or f'"{ROW}",' in block.group(1):
        problems.append(f"{ROW} is still listed in KNOWN_WITHOUT_SCENARIO")
    if row.get("route", "") != PATH:
        problems.append(f"the {ROW} row's route is {row.get('route')!r}: its page is {PATH}")
    return problems


def exception_problems(exceptions: str) -> list[str]:
    """The light/dark switch stays the row's agreed exception (GF2: the row closes with it kept)."""
    rows = yaml.safe_load(exceptions) or {}
    listed = rows.get("exceptions", rows) if isinstance(rows, dict) else rows
    found = [e for e in listed if isinstance(e, dict) and e.get("id") == ROW]
    if not found or "light/dark switch" not in str(found[0].get("reason", "")):
        return [f"the {ROW} row's light/dark exception is gone from PARITY_EXCEPTIONS.yaml"]
    return []


def route_problems(routes: str) -> list[str]:
    listed = yaml.safe_load(routes)["routes"]
    count = listed.count(PATH)
    return [] if count == 1 else [f"{PATH} is listed {count} times in the route list"]


def placement_problems(spec: str) -> list[str]:
    headings = [line for line in spec.splitlines() if line.startswith("## ")]
    at = next((i for i, h in enumerate(headings) if h.startswith(SECTION)), None)
    if at is None or at == 0 or not headings[at - 1].startswith(OPENING):
        return ["Scenario FR is not directly after the opening section"]
    return []


# ------------------------------------------------------------------------------------------------ the tests


def _tests() -> dict[str, str]:
    return {name: read(path) for name, path in TESTS.items()}


def _read_source(path: str) -> str | None:
    found = _source(path)
    return read(found) if found else None


def test_every_scenario_has_a_test_and_back() -> None:
    assert scenario_problems(read(SPEC_08), _tests()) == []


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(read(SPEC_08), _read_source) == []


def test_fr24_the_row_names_the_scenario_and_its_route() -> None:
    assert row_problems(read(FUNCTIONS), read(KNOWN)) == []
    assert exception_problems(read(EXCEPTIONS)) == []


def test_the_route_list_holds_the_statements_page_once() -> None:
    assert route_problems(read(ROUTES)) == []


def test_the_section_sits_after_the_opening_section() -> None:
    assert placement_problems(read(SPEC_08)) == []


# ------------------------------------------------------------------------------------------------ each check, red


def _drop_row(spec: str, fr: str) -> str:
    return re.sub(rf"^\| {fr} \|.*\n", "", spec, count=1, flags=re.M)


@pytest.mark.parametrize(
    ("name", "plant", "expected"),
    [
        ("a row dropped", lambda s, t: (_drop_row(s, "FR10"), t), "FR10 has no row"),
        (
            "a case with no row",
            lambda s, t: (_drop_row(s, "FR13"), t),
            "frame.test.ts has a case FR13 with no row",
        ),
        (
            "a row with no case",
            lambda s, t: (s, {**t, "frame.test.ts": t["frame.test.ts"].replace('it("FR11:', 'it("Gone:')}),
            "FR11 has no case in frame.test.ts",
        ),
        (
            "a harness row with no case",
            lambda s, t: (s, {**t, "test_pages_setting.py": t["test_pages_setting.py"].replace("def test_fr8_", "def test_gone_")}),
            "FR8 has no case in test_pages_setting.py",
        ),
    ],
)
def test_the_scenario_check_is_red(name: str, plant: Callable[[str, dict[str, str]], tuple[str, dict[str, str]]], expected: str) -> None:
    spec, tests = plant(read(SPEC_08), _tests())
    found = scenario_problems(spec, tests)
    assert any(expected in line for line in found), (name, found)


def test_the_citation_check_is_red_for_words_not_in_the_source() -> None:
    spec = read(SPEC_08).replace('"a header with neither says OspreyFlow"', '"a header with neither says Osprey"', 1)
    spec = spec.replace('"a header with neither says Osprey"', '"a header with nothing says OspreyFlow"', 1)
    assert any("FR2 cites words not in" in line for line in citation_problems(spec, _read_source))
    moved = read(SPEC_08).replace("`apps/pages/server/help.ts` \"makes", "`apps/pages/server/helped.ts` \"makes", 1)
    assert any("FR11 cites apps/pages/server/helped.ts" in line for line in citation_problems(moved, _read_source))


def test_the_row_check_is_red() -> None:
    functions, known = read(FUNCTIONS), read(KNOWN)
    dropped = re.sub(r'scenario: "FR1, FR2, [^"]*FR34[^"]*"', 'scenario: "FR1"', functions, count=1)
    assert dropped != functions
    assert "the govuk-frame row does not name FR34" in row_problems(dropped, known)
    still = known.replace('    "reports-dashboards",\n', '    "reports-dashboards",\n    "govuk-frame",\n', 1)
    assert still != known
    assert "govuk-frame is still listed in KNOWN_WITHOUT_SCENARIO" in row_problems(functions, still)
    rerouted = re.sub(r'(- id: govuk-frame\n(?:    .*\n)*?    route: )"/accessibility-statement"', r'\1""', functions, count=1)
    assert rerouted != functions
    assert any("route is ''" in line for line in row_problems(rerouted, known))
    exceptions = read(EXCEPTIONS)
    gone = re.sub(r"(?m)^  - id: govuk-frame\n(?:    .*\n)*", "", exceptions, count=1)
    assert gone != exceptions
    assert exception_problems(gone) == ["the govuk-frame row's light/dark exception is gone from PARITY_EXCEPTIONS.yaml"]


def test_the_route_and_placement_checks_are_red() -> None:
    routes = read(ROUTES)
    assert route_problems(routes.replace(f"  - {PATH}\n", "")) == [f"{PATH} is listed 0 times in the route list"]
    assert route_problems(routes + f"  - {PATH}\n") == [f"{PATH} is listed 2 times in the route list"]
    spec = read(SPEC_08)
    section = section_of(spec)
    moved = spec.replace(section, "", 1).replace("## Scenario B ", section + "## Scenario B ", 1)
    assert placement_problems(moved) == ["Scenario FR is not directly after the opening section"]
