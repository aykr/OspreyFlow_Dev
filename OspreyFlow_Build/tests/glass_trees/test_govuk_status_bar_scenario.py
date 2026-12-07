"""Scenario SB: the protective marking strip on the GOV.UK tree (slice SB2, and SB1 after it; ADR-115 decision 2; the owner's
rulings D295 and D297 of 28 November 2026).

This file holds the scenario, its tests, the `status-bar` row and the section's place in step, and is SB7's own test (the harness):

* a scenario row with no test, or a test with no row                          -> `test_every_scenario_has_a_test_and_back`
* a row whose cited words are not in the file it cites                         -> `test_every_row_cites_words_that_are_in_the_source`
* the `status-bar` row without its scenario ids, or A3 taken off it, or its
  route not `/help` (P7 (a)), or the canvas counts' line gone (O-F3 (a))      -> `test_the_row_names_the_scenario_beside_a3`
* the section not directly after Scenario FR                                   -> `test_the_section_sits_after_scenario_fr`
* the page service's block without `OSPREY_PAGES_MARKING`, or with it set to
  anything but `marking_floor`, or a marking outside the scheme rendered       -> `test_sb7_*`

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path, and plants every fault in an
in-memory copy of what it read; it never writes into the repository. The files, from the repository's root:
`OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md`, `OspreyFlow_Core/apps/pages/FUNCTIONS.yaml`,
`OspreyFlow_Core/apps/pages/test/govuk/marking-strip.test.ts`, this file, and the files the table's rows cite; and it renders the
reference's `small` shape in memory.

Every planted fault is the real inputs with one thing changed (rule 15), run through the same `problems` the real inputs go through.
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
EXCEPTIONS = PAGES / "PARITY_EXCEPTIONS.yaml"
TESTS = {
    "marking-strip.test.ts": PAGES / "test" / "govuk" / "marking-strip.test.ts",
    "withheld.test.ts": PAGES / "test" / "govuk" / "withheld.test.ts",
    "test_govuk_status_bar_scenario.py": Path(__file__).resolve(),
}

SECTION = "## Scenario SB"
BEFORE = "## Scenario FR"
ROW = "status-bar"
#: SB10 to SB13 and SB15, the page cases of `/packs/trends`, are retired with the report packs (the owner's ruling R124, ADR-113
#: Amendment 6); the other ids keep their numbers.
RETIRED = {"SB10", "SB11", "SB12", "SB13", "SB15"}
#: SB2's rows (SB1 to SB9), then SB1's (SB14), the retired left out.
SB2_IDS = [f"SB{n}" for n in range(1, 16) if f"SB{n}" not in RETIRED]
TITLE_TS = re.compile(r"""\bit\(\s*(?:"|')(SB\d+)\b""")
TITLE_PY = re.compile(r"^def test_(sb\d+)_", re.M)
CITE = re.compile(r"`([^`]+\.[a-z]+)` \"([^\"]+)\"")
VARIABLE = "OSPREY_PAGES_MARKING"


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
        if line.startswith("| SB"):
            cells = [cell.strip() for cell in line.strip().strip("|").split("|")]
            rows[cells[0]] = cells[1:]
    return rows


def named_in_tests(texts: dict[str, str]) -> dict[str, set[str]]:
    return {name: set(TITLE_TS.findall(text)) | {m.upper() for m in TITLE_PY.findall(text)} for name, text in texts.items()}


def _joined(text: str) -> str:
    lines = [re.sub(r"^\s*(?://|/\*\*|\*|#|<!--|\{#-?)?\s?", "", line) for line in text.splitlines()]
    return re.sub(r"\s+", " ", " ".join(lines))


def _source(cited: str) -> str | None:
    for base in (BUILD, CORE, ROOT):
        if (base / cited).is_file():
            return read(base / cited)
    return None


# ------------------------------------------------------------------------------------------------ the problems


def scenario_problems(spec: str, tests: dict[str, str]) -> list[str]:
    rows = rows_of(section_of(spec))
    if not rows:
        return ["spec/08 has no Scenario SB table"]
    problems = [f"{missing} has no row in Scenario SB" for missing in SB2_IDS if missing not in rows]
    problems += [f"{sb} is retired (R124) and has a row in Scenario SB" for sb in sorted(RETIRED & set(rows))]
    named = named_in_tests(tests)
    for sb, cells in rows.items():
        test_file = cells[2].strip("`")
        if test_file not in tests:
            problems.append(f"{sb} names the test {test_file}, which is not one of this scenario's")
        elif sb not in named[test_file]:
            problems.append(f"{sb} has no case in {test_file}")
    for test_file, ids in named.items():
        problems += [f"{test_file} has a case {sb} with no row in Scenario SB" for sb in sorted(ids - set(rows))]
    return problems


def citation_problems(spec: str, read_source: Callable[[str], str | None]) -> list[str]:
    problems: list[str] = []
    for sb, cells in rows_of(section_of(spec)).items():
        cites = CITE.findall(cells[1])
        if not cites:
            problems.append(f"{sb} cites no path and words")
        for path, words in cites:
            if react_citation.withdrawn(path):
                continue
            text = read_source(path)
            if text is None:
                problems.append(f"{sb} cites {path}, which is not a file")
            elif words not in text and words not in _joined(text):
                problems.append(f"{sb} cites words not in {path}: {words!r}")
    return problems


def row_problems(functions: str) -> list[str]:
    rows = {row["id"]: row for row in yaml.safe_load(functions)["functions"]}
    row = rows.get(ROW)
    if row is None:
        return [f"FUNCTIONS.yaml has no {ROW} row"]
    ids = [one.strip() for one in str(row.get("scenario", "")).split(",") if one.strip()]
    problems = [f"the {ROW} row does not name {missing}" for missing in ["A3", *SB2_IDS] if missing not in ids]
    problems += [f"the {ROW} row names {sb}, which is retired (R124)" for sb in sorted(RETIRED & set(ids))]
    if row.get("route", "") != "/help":
        problems.append(f"the {ROW} row's route is {row.get('route')!r}: the owner's P7 (a) names /help")
    return problems


def exception_problems(exceptions: str) -> list[str]:
    """The canvas's counts are the row's part-of-function line, the owner's (O-F3 (a)), and nothing more of the row is excepted."""
    lines = [e for e in (yaml.safe_load(exceptions) or {}).get("exceptions", []) if e.get("id") == ROW]
    if len(lines) != 1 or lines[0].get("scope") != "part of a function" or "O-F3 (a)" not in str(lines[0].get("agreed", "")):
        return [f"the {ROW} row's one part-of-function line, the canvas's counts (O-F3 (a)), is not in PARITY_EXCEPTIONS.yaml"]
    if "dimmed and grouped counts" not in str(lines[0].get("reason", "")):
        return [f"the {ROW} row's exception does not name the canvas's dimmed and grouped counts"]
    return []


def placement_problems(spec: str) -> list[str]:
    headings = [line for line in spec.splitlines() if line.startswith("## ")]
    at = next((i for i, h in enumerate(headings) if h.startswith(SECTION)), None)
    if at is None or at == 0 or not headings[at - 1].startswith(BEFORE):
        return ["Scenario SB is not directly after Scenario FR"]
    return []


# ------------------------------------------------------------------------------------------------ the tests


def _tests() -> dict[str, str]:
    return {name: read(path) for name, path in TESTS.items()}


def test_every_scenario_has_a_test_and_back() -> None:
    assert scenario_problems(read(SPEC_08), _tests()) == []


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(read(SPEC_08), _source) == []


def test_the_row_names_the_scenario_beside_a3() -> None:
    assert row_problems(read(FUNCTIONS)) == []
    assert exception_problems(read(EXCEPTIONS)) == []


def test_the_section_sits_after_scenario_fr() -> None:
    assert placement_problems(read(SPEC_08)) == []


def _drop_row(spec: str, sb: str) -> str:
    return re.sub(rf"^\| {sb} \|.*\n", "", spec, count=1, flags=re.M)


def test_each_check_is_red() -> None:
    spec, tests = read(SPEC_08), _tests()
    assert "SB4 has no row in Scenario SB" in scenario_problems(_drop_row(spec, "SB4"), tests)
    gone = {**tests, "marking-strip.test.ts": tests["marking-strip.test.ts"].replace('it("SB5:', 'it("Gone:')}
    assert "SB5 has no case in marking-strip.test.ts" in scenario_problems(spec, gone)
    moved = spec.replace('`harness/site.py` "The marking a surface', '`harness/site.py` "The marking any surface', 1)
    assert any("SB7 cites words not in harness/site.py" in p for p in citation_problems(moved, _source))
    functions = read(FUNCTIONS)
    dropped = re.sub(r'scenario: "A3, SB1, [^"]*SB14"', 'scenario: "SB1"', functions, count=1)
    assert dropped != functions
    assert "the status-bar row does not name A3" in row_problems(dropped)
    # A retired id put back, in the table and in the row, the shapes each takes at its own place.
    back = spec.replace("| SB14 |", "| SB12 | A count sent beside the flag is printed nowhere. | `x.ts` \"y\" | `withheld.test.ts` | GOV.UK |\n| SB14 |", 1)
    assert back != spec
    assert "SB12 is retired (R124) and has a row in Scenario SB" in scenario_problems(back, tests)
    named_back = functions.replace(', SB14"', ', SB14, SB15"', 1)
    assert named_back != functions
    assert "the status-bar row names SB15, which is retired (R124)" in row_problems(named_back)
    unrouted = re.sub(r'(- id: status-bar\n(?:    .*\n)*?    route: )"/help"', r'\1""', functions, count=1)
    assert unrouted != functions
    assert any("route is ''" in p for p in row_problems(unrouted))
    exceptions = read(EXCEPTIONS)
    gone = re.sub(r"(?m)^  - id: status-bar\n(?:    .*\n)*", "", exceptions, count=1)
    assert gone != exceptions
    assert exception_problems(gone) != []
    section = section_of(spec)
    elsewhere = spec.replace(section, "", 1).replace("## Scenario B ", section + "## Scenario B ", 1)
    assert elsewhere != spec
    assert placement_problems(elsewhere) == ["Scenario SB is not directly after Scenario FR"]


# ------------------------------------------------------------------------------------------------ SB7: the harness


def _small(**settings: Any) -> Any:
    from tools.reference_render import raw_config

    from schemas.deployment import OspreyConfig

    raw = raw_config("small")
    raw["appearance"] = {"brand": "govuk"}
    raw.update(settings)
    return OspreyConfig.model_validate(raw)


def _pages_environment(config: Any) -> dict[str, str]:
    from harness.render import compose_services, service_images

    return dict(compose_services(config, service_images(config, build_context="../../.."))["pages"]["environment"])


def marking_problems(environment: dict[str, str], config: Any) -> list[str]:
    from harness.site import marking_floor

    if VARIABLE not in environment:
        return [f"the page service's block has no {VARIABLE}: its strip would say nothing"]
    if environment[VARIABLE] != marking_floor(config):
        return [f"{VARIABLE} is {environment[VARIABLE]!r}, not marking_floor's {marking_floor(config)!r}"]
    return []


def test_sb7_the_harness_passes_the_deployments_marking_or_official() -> None:
    """ADR-115 Amendment 9 (the owner's R104, 6 December 2026): a deployment that sets no marking shows OFFICIAL on pages outside a
    case, never its scheme's lowest (PUBLIC), which the Preview showed."""
    chosen = _small(governance={"marking": "OFFICIAL-SENSITIVE"})
    assert marking_problems(_pages_environment(chosen), chosen) == []
    assert _pages_environment(chosen)[VARIABLE] == "OFFICIAL-SENSITIVE"
    left_out = _small()
    assert marking_problems(_pages_environment(left_out), left_out) == []
    assert _pages_environment(left_out)[VARIABLE] == "OFFICIAL"
    # A deployment may still choose the scheme's lowest itself.
    assert _pages_environment(_small(governance={"marking": "PUBLIC"}))[VARIABLE] == "PUBLIC"


def test_sb7_a_marking_outside_the_scheme_is_refused_at_render() -> None:
    with pytest.raises(ValueError, match="is not a classification of the handling scheme"):
        _pages_environment(_small(governance={"marking": "NOT-A-MARKING"}))


def test_sb7_the_variable_left_out_or_changed_is_red() -> None:
    config = _small(governance={"marking": "OFFICIAL-SENSITIVE"})
    real = _pages_environment(config)
    left_out = {k: v for k, v in real.items() if k != VARIABLE}
    assert marking_problems(left_out, config) == [f"the page service's block has no {VARIABLE}: its strip would say nothing"]
    assert marking_problems({**real, VARIABLE: "OFFICIAL"}, config) != []
