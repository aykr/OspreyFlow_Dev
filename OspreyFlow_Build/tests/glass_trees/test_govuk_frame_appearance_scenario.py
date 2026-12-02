"""Scenario TH's frame rows (slice AD4c; `06_DECISIONS.md` ADR-152 Amendment 6 points 5 and 7): the table, the page test and the
`govuk-frame` row of `apps/pages/FUNCTIONS.yaml` held in step, each row's cited words found in its source, and the fixture Conduit's
logo policy held to the real route's.

Which test fails if the invariant is broken (rule 12):
  - a row with no case in `frame-appearance.test.ts`, or a case with no row             -> test_every_row_has_a_case_and_back
  - a row citing words its source does not hold                                        -> test_every_row_cites_words_its_source_holds
  - the `govuk-frame` row not naming TH41 to TH50 and FR35                             -> test_the_frame_row_names_the_rows
  - the fixture's logo policy drifting from `services/api/app.py`'s `LOGO_POLICY`      -> test_the_fixture_logo_policy_is_the_routes
Each check is shown red against the real files with one thing changed (rule 15): `test_each_check_is_red`.
"""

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
PAGE_TEST = PAGES / "test" / "govuk" / "frame-appearance.test.ts"
FIXTURE = PAGES / "test" / "govuk" / "adminThemesConduit.ts"
APP = CORE / "services" / "api" / "app.py"

SECTION = "## Scenario TH"
PAGE_TEST_NAME = "frame-appearance.test.ts"
#: AD4c's TH41 to TH50, then AD4e's frame rows (TH61 to TH63).
EXPECTED_IDS = [f"TH{n}" for n in range(41, 51)] + ["TH61", "TH62", "TH63"]
ROW = "govuk-frame"
TITLE = re.compile(r"""\bit\(\s*(?:"|')((?:TH|FR)\d+): """)


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def section_of(spec_08: str) -> str:
    start = spec_08.find(SECTION)
    if start == -1:
        return ""
    end = spec_08.find("\n## ", start + 1)
    return spec_08[start : end if end != -1 else len(spec_08)]


def rows_of(section: str) -> dict[str, list[str]]:
    """The rows whose page test is this slice's: five cells, the page test `frame-appearance.test.ts`."""
    rows: dict[str, list[str]] = {}
    for line in section.splitlines():
        if line.startswith("| TH"):
            cells = [cell.strip() for cell in line.strip().strip("|").split(" | ")]
            if len(cells) == 5 and PAGE_TEST_NAME in cells[3]:
                rows[cells[0]] = cells[1:]
    return rows


def inputs() -> dict[str, Any]:
    return {
        "spec_08": read(SPEC_08),
        "functions": yaml.safe_load(read(FUNCTIONS))["functions"],
        "page_test": read(PAGE_TEST),
        "fixture": read(FIXTURE),
        "app": read(APP),
    }


def _find(name: str) -> Path | None:
    for base in (CORE, BUILD, ROOT):
        if (base / name).is_file():
            return base / name
    return None


def _joined(text: str) -> str:
    """The file's text with each line's comment markers and indentation taken away and the lines joined by a space, so that words a
    comment wraps over two lines are found as the row writes them (as `test_govuk_frame_scenario.py` reads them)."""
    lines = [
        re.sub(r"^\s*(?://|/\*\*|\*|#|<!--|\{#-?)?\s?", "", line) for line in text.splitlines()
    ]
    return re.sub(r"\s+", " ", " ".join(lines))


def scenario_problems(data: dict[str, Any]) -> list[str]:
    rows = rows_of(section_of(data["spec_08"]))
    found: list[str] = []
    if list(rows) != EXPECTED_IDS:
        found.append(f"the frame's rows are {list(rows)}, not {EXPECTED_IDS}")
    for row_id, (behaviour, read_from, _test, tree) in rows.items():
        if not behaviour or not read_from:
            found.append(f"{row_id} says no behaviour or nothing of what it was read from")
        wanted = "GOV.UK"  # TH50 too, since the Default tree went (0.7.5, slice D4)
        if tree != wanted:
            found.append(f"{row_id} runs on {tree!r}, not {wanted}")
    named = set(TITLE.findall(data["page_test"]))
    found += [f"{r} has no case titled {r} in {PAGE_TEST_NAME}" for r in sorted(set(rows) - named)]
    found += [
        f"{PAGE_TEST_NAME} has a case titled {r}, which is no row"
        for r in sorted(named - set(rows) - {"FR35"})
    ]
    return found


def citation_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for row_id, cells in rows_of(section_of(data["spec_08"])).items():
        cited = re.findall(r'`([^`]+\.[a-z]+)` "([^"]+)"', cells[1])
        if not cited:
            found.append(f"{row_id} cites no path and words")
        for path, words in cited:
            if react_citation.withdrawn(path):
                continue
            source = _find(path)
            if source is None:
                found.append(f"{row_id} cites {path}, which is not a file")
            elif words not in read(source) and words not in _joined(read(source)):
                found.append(f"{row_id}: {path} does not hold {words!r}")
    return found


def function_problems(data: dict[str, Any]) -> list[str]:
    row = next((r for r in data["functions"] if r["id"] == ROW), None)
    if row is None:
        return [f"FUNCTIONS.yaml has no {ROW} row"]
    ids = [i.strip() for i in str(row["scenario"]).split(",") if i.strip()]
    return [f"the {ROW} row does not name {i}" for i in [*EXPECTED_IDS, "FR35"] if i not in ids]


def policy_problems(data: dict[str, Any]) -> list[str]:
    real = re.search(r'^LOGO_POLICY: Final\[str\] = "([^"]+)"', data["app"], re.M)
    fake = re.search(r'^export const LOGO_POLICY = "([^"]+)";', data["fixture"], re.M)
    if real is None or fake is None:
        return ["the logo policy is not found in the route or in the fixture"]
    return (
        []
        if real.group(1) == fake.group(1)
        else [f"the fixture's logo policy {fake.group(1)!r} is not the route's {real.group(1)!r}"]
    )


def test_every_row_has_a_case_and_back() -> None:
    assert scenario_problems(inputs()) == []


def test_every_row_cites_words_its_source_holds() -> None:
    assert citation_problems(inputs()) == []


def test_the_frame_row_names_the_rows() -> None:
    assert function_problems(inputs()) == []


def test_the_fixture_logo_policy_is_the_routes() -> None:
    assert policy_problems(inputs()) == []


def _spec(old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        assert old in data["spec_08"], old
        data["spec_08"] = data["spec_08"].replace(old, new, 1)

    return plant


def _field(key: str, old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        assert old in data[key], old
        data[key] = data[key].replace(old, new, 1)

    return plant


def _row_without(row_id: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        row = next(r for r in data["functions"] if r["id"] == ROW)
        row["scenario"] = ", ".join(i for i in row["scenario"].split(", ") if i != row_id)

    return plant


PLANTS: list[
    tuple[str, Callable[[dict[str, Any]], None], Callable[[dict[str, Any]], list[str]], str]
] = [
    ("a row removed", _spec("| TH44 |", "| XX44 |"), scenario_problems, "not ['TH41'"),
    (
        "a row on the other tree",
        _spec(
            'who is reading" | `frame-appearance.test.ts` | GOV.UK |',
            'who is reading" | `frame-appearance.test.ts` | Default |',
        ),
        scenario_problems,
        "runs on 'Default'",
    ),
    (
        "a case with no row",
        _field("page_test", 'it("TH49:', 'it("TH59:'),
        scenario_problems,
        "TH59",
    ),
    (
        "words a source does not hold",
        _spec('"a page draws only what passed"', '"a page draws whatever it is sent"'),
        citation_problems,
        "does not hold",
    ),
    ("the row's id left out", _row_without("TH47"), function_problems, "TH47"),
    (
        "the fixture's policy drifted",
        _field("fixture", "style-src 'unsafe-inline'; sandbox", "style-src 'unsafe-inline'"),
        policy_problems,
        "is not the route's",
    ),
]


@pytest.mark.parametrize(("name", "plant", "check", "expected"), PLANTS, ids=[p[0] for p in PLANTS])
def test_each_check_is_red(
    name: str,
    plant: Callable[[dict[str, Any]], None],
    check: Callable[[dict[str, Any]], list[str]],
    expected: str,
) -> None:
    data = inputs()
    assert check(data) == [], f"{name}: not clean first"
    plant(data)
    found = check(data)
    assert any(expected in line for line in found), (name, found)
