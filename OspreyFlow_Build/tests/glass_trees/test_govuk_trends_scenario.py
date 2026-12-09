"""Scenario TB: Trends as a page of the GOV.UK tree, the case's saved trends read, deleted and added to a pack (slice GR4d1 onward;
ADR-113 decision 1; ADR-126 decision 6; ADR-152 decisions 5, 6, 7, 10 and 12; the reports and alerts briefs of 28 November 2026, every
question answered (a)).

This file holds the document, the page test (`apps/pages/test/govuk/trends.test.ts`), the page's own function row (`reports-trends`), the
route list and the page module in step, as `test_govuk_published_scenario.py` does for scenario PB.

* a scenario row with no page test case, or a case with no row            -> `test_every_scenario_has_a_page_test_and_back`
* a row whose cited words are not in the file it cites                    -> `test_every_row_cites_words_that_are_in_the_source`
* a scenario that does not say what the page is, who may see it, its
  writes, that it reads strictly, that no id is drawn, and scripts off    -> `test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off`
* a field of `TrendDefinition`, `TrendFigures` or `TrendResult` the
  scenario neither names as drawn nor as left out, or names and no
  generated type has                                                       -> `test_every_field_named_as_left_out_is_a_field_of_the_generated_types`
* the `reports-trends` row without its scenario ids, without its route once
  GR4d2 made the function whole, or on another slice                       -> `test_the_pages_own_row_carries_the_scenario`
* the page's path not in the route list, or listed twice                  -> `test_the_route_list_holds_the_page_once`
* the page module not the row's, at another path, for another tree,
  answering more than GET and POST, or not in the one table of pages      -> `test_the_page_module_is_its_own_rows_at_its_path`
* the scenario out of its place (directly after Scenario AP, before AM)   -> `test_the_scenario_sits_directly_after_scenario_ap`

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path, and plants every fault in an
in-memory copy of what it read; it never writes into the repository. The files, from the repository's root:
`OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md` and the files its rows cite, and under `OspreyFlow_Core`: `apps/pages/FUNCTIONS.yaml`,
`apps/pages/tree-govuk/routes.yaml`, `apps/pages/test/govuk/trends.test.ts`, `apps/pages/test/govuk/keyboard/trends.spec.ts`,
`apps/pages/server/{trends,pageList}.ts` and `packages/schemas/generated/{TrendDefinition,TrendFigures,TrendResult}.ts`.

Every planted fault is the real inputs with one thing changed (rule 15), run through the same checks the real inputs pass.
"""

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
PAGE_TEST = PAGES / "test" / "govuk" / "trends.test.ts"
PART_TESTS: list[tuple[int, Path]] = [(17, PAGES / "test" / "govuk" / "trends-build.test.ts")]
KEYBOARD_TEST = PAGES / "test" / "govuk" / "keyboard" / "trends.spec.ts"
PAGE_MODULE = PAGES / "server" / "trends.ts"
PAGE_LIST = PAGES / "server" / "pageList.ts"
GENERATED = CORE / "packages" / "schemas" / "generated"

SECTION = "## Scenario TB "
ID = re.compile(r"^TB\d+$")
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(TB\d+): """)
PAGE_TEST_NAME = "trends.test.ts"
PATH = "/reports/trends"
ROW = "reports-trends"
#: The rows of each part, in order: RM2a1's, then each later part's after them.
# FC6 part 5: TB33, the timeline's Save as a trend taken by this page.
EXPECTED_IDS = [f"TB{n}" for n in range(1, 34)]
ROW_NAME = "Reports: trends, built, previewed, saved, read and deleted"
ROW_SLICE = "GR4"
#: The types the census walks, each in its own generated file.
CENSUS_TYPES = ("TrendDefinition", "TrendFigures", "TrendResult")
GENERATED_FILE = {name: name for name in CENSUS_TYPES}


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def _find_file(name: str) -> Path | None:
    for base in (BUILD, CORE, ROOT):
        if (base / name).is_file():
            return base / name
    return None


def section_of(spec: str) -> str:
    start = spec.find(SECTION)
    if start == -1:
        return ""
    end = spec.find("\n## ", start + 1)
    return spec[start : end if end != -1 else len(spec)]


def rows_of(section: str) -> dict[str, list[str]]:
    rows: dict[str, list[str]] = {}
    for line in section.splitlines():
        if line.startswith("| TB"):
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


def fields_of(text: str, name: str) -> list[str]:
    found = re.search(rf"export interface {name} \{{\n(.*?)\n\}}", text, flags=re.DOTALL)
    return re.findall(r"^  ([a-z_]+)\??: ", found.group(1), flags=re.MULTILINE) if found else []


def left_out(section: str) -> list[str]:
    sentence = re.search(r"\*\*Left out, by field name\*\*([^\n]*)", section)
    return re.findall(r"`([A-Za-z]+\.[a-z_]+)`", sentence.group(1)) if sentence else []


def inputs() -> dict[str, Any]:
    return {
        "spec_08": read(SPEC_08),
        "functions": yaml.safe_load(read(FUNCTIONS))["functions"],
        "routes": tree_parity.govuk_tree_routes(),
        "page_test": read(PAGE_TEST),
        "part_tests": {path.name: (first, read(path)) for first, path in PART_TESTS},
        "page_module": read(PAGE_MODULE),
        "page_list": read(PAGE_LIST),
        "generated": {name: read(GENERATED / f"{GENERATED_FILE[name]}.ts") for name in CENSUS_TYPES},
    }


# ---------------------------------------------------------------------------------------------------- the checks


def scenario_problems(data: dict[str, Any]) -> list[str]:
    section = section_of(data["spec_08"])
    if not section:
        return [f"spec/08 has no section headed {SECTION!r}"]
    rows = rows_of(section)
    found: list[str] = []
    for row_id, (behaviour, read_from, page_test, tree) in rows.items():
        if not ID.match(row_id):
            found.append(f"{row_id} is not an id of the form TB<number>")
        if not behaviour or not read_from:
            found.append(f"{row_id} says no behaviour, or nothing of what it was read from")
        if tree != "GOV.UK":
            found.append(f"{row_id} runs on {tree!r}: the page is the GOV.UK tree's")
        if _test_of(data, row_id) not in page_test:
            found.append(f"{row_id} names no page test ({_test_of(data, row_id)})")
    if list(rows) != EXPECTED_IDS:
        found.append(f"the scenario's ids are {list(rows)}, not {EXPECTED_IDS}")
    texts = {PAGE_TEST_NAME: data["page_test"], **{name: text for name, (_, text) in data["part_tests"].items()}}
    for name, text in texts.items():
        mine = {r for r in rows if ID.match(r) and _test_of(data, r) == name}
        named = set(TITLE.findall(text))
        found += [f"{row_id} names {name} but no case of it is titled {row_id}" for row_id in sorted(mine - named)]
        found += [f"{name} has a case titled {row_id}, which is no scenario of it" for row_id in sorted(named - mine)]
    return found


def _test_of(data: dict[str, Any], row_id: str) -> str:
    """The page test a row's part wrote: the last part whose first row is at or before it."""
    number = int(row_id[2:]) if ID.match(row_id) else 0
    name = PAGE_TEST_NAME
    for part, (first, _) in sorted(data["part_tests"].items(), key=lambda kv: kv[1][0]):
        if number >= first:
            name = part
    return name


def prose_problems(data: dict[str, Any]) -> list[str]:
    section = section_of(data["spec_08"])
    found: list[str] = []
    for label, text in (
        ("what the page is", "**What the page is.**"),
        ("who may see it", "**Who may see it.**"),
        ("the writes", "**Writes.**"),
        ("that it reads strictly", "**Reads strictly.**"),
        ("scripts off", "**Works with scripts off.**"),
        ("the order sent", "in the order sent"),
        ("the confirmation", "Delete asks first"),
        ("the refusal", "a 404 with the very same page as a path nothing serves"),
        ("no id", "No id is drawn (rule 7)"),
    ):
        if text not in section:
            found.append(f"the scenario does not say {label}: {text!r}")
    return found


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
            found += [f"{row_id}: {path} does not hold {word!r}" for word in words if word not in text]
    return found


def census_problems(data: dict[str, Any]) -> list[str]:
    """Every field of the census types is named once in the scenario, as drawn or as left out (case 14), and every name is a field."""
    section = section_of(data["spec_08"])
    named = set(drawn_or_left_out(section))
    found: list[str] = []
    for name in CENSUS_TYPES:
        fields = fields_of(data["generated"][name], name)
        if not fields:
            found.append(f"no generated interface {name}")
        for f in fields:
            if f"{name}.{f}" not in named:
                found.append(f"{name}.{f} is neither drawn nor left out in the scenario")
    for qualified in sorted(named):
        type_name, _, f = qualified.partition(".")
        if type_name not in CENSUS_TYPES or f not in fields_of(data["generated"][type_name], type_name):
            found.append(f"the scenario names {qualified}, which is no field of the generated types")
    return found


def drawn_or_left_out(section: str) -> list[str]:
    out: list[str] = []
    for label in (r"\*\*Drawn, by field name\*\*", r"\*\*Left out, by field name\*\*"):
        sentence = re.search(label + r"([^\n]*)", section)
        if sentence:
            out += re.findall(r"`([A-Za-z]+\.[a-z_]+)`", sentence.group(1))
    return out


def function_problems(data: dict[str, Any]) -> list[str]:
    rows = {row["id"]: row for row in data["functions"]}
    row = rows.get(ROW)
    if row is None:
        return [f"the {ROW} row is missing"]
    found: list[str] = []
    ids = [item.strip() for item in row["scenario"].split(",") if item.strip()]
    if ids != list(rows_of(section_of(data["spec_08"]))):
        found.append(f"the {ROW} row's scenario is {row['scenario']!r}, not the section's ids")
    if row["route"] != PATH:
        found.append(f"the {ROW} row has the route {row['route']!r}: GR4d2 made the function whole, so its route is {PATH}")
    if row["name"] != ROW_NAME or row["slice"] != ROW_SLICE or row["status"] != "planned":
        found.append(f"the {ROW} row's name, slice or status has moved")
    if "apps/pages/server/trends.ts" not in row["where"]:
        found.append(f"the {ROW} row's where does not name the page")
    return found


def route_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    if data["routes"].count(PATH) != 1:
        found.append(f"the route list holds {PATH} {data['routes'].count(PATH)} times, not once")
    return found


def module_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for label, needle in (("its id", f'id: "{ROW}"'), ("its path", f'const PATH = "{PATH}"'), ("its path, by the constant", "path: PATH"), ("the GOV.UK tree alone", 'trees: ["govuk"]'),
                          ("GET and POST", 'methods: ["GET", "POST"]')):  # fmt: skip
        if needle not in data["page_module"]:
            found.append(f"the page module does not name {label}: {needle!r}")
    if not re.search(r"^  trendsPage,$", data["page_list"], flags=re.MULTILINE) or 'import { trendsPage } from "./trends.js";' not in data["page_list"]:
        found.append("the one table of pages (pageList.ts) does not hold the page, on lines of its own")
    return found


CHECKS = (scenario_problems, prose_problems, citation_problems, census_problems, function_problems, route_problems, module_problems)


def test_the_real_inputs_have_no_problem() -> None:
    data = inputs()
    for check in CHECKS:
        assert check(data) == [], check.__name__


def test_every_scenario_has_a_page_test_and_back() -> None:
    assert scenario_problems(inputs()) == []
    assert KEYBOARD_TEST.is_file()


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(inputs()) == []


def test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off() -> None:
    assert prose_problems(inputs()) == []


def test_every_field_named_as_left_out_is_a_field_of_the_generated_types() -> None:
    assert census_problems(inputs()) == []


def test_the_pages_own_row_carries_the_scenario() -> None:
    assert function_problems(inputs()) == []


def test_the_route_list_holds_the_page_once() -> None:
    assert route_problems(inputs()) == []


def test_the_page_module_is_its_own_rows_at_its_path() -> None:
    assert module_problems(inputs()) == []


def placement_problems(spec: str) -> list[str]:
    ap = spec.find("## Scenario AP ")
    tb = spec.find(SECTION)
    after = spec.find("\n## ", ap + 1)
    if ap == -1 or tb == -1 or tb != after + 1:
        return ["Scenario TB is not the section directly after Scenario AP"]
    if not tb < spec.find("## Scenario AM "):
        return ["Scenario TB is not before Scenario AM"]
    return []


def test_the_scenario_sits_directly_after_scenario_ap() -> None:
    assert placement_problems(read(SPEC_08)) == []


def test_the_placement_check_fails_for_the_section_moved_after_scenario_am() -> None:
    """Rule 15: the real document with Scenario TB cut out and put back after Scenario AM."""
    spec = read(SPEC_08)
    section = section_of(spec)
    moved = spec.replace(section, "", 1)
    am = moved.find("## Scenario AM ")
    nxt = moved.find("\n## ", am + 1) + 1
    moved = moved[:nxt] + section + moved[nxt:]
    assert placement_problems(moved)


# ---------------------------------------------------------------------------------------------------- planted faults (rule 15)


def _replace(key: str, old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        assert old in data[key], f"the plant's anchor {old!r} is not in {key}"
        data[key] = data[key].replace(old, new, 1)

    return plant


def _in_section(old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        section = section_of(data["spec_08"])
        assert old in section, f"the plant's anchor {old!r} is not in the TB section"
        data["spec_08"] = data["spec_08"].replace(section, section.replace(old, new, 1), 1)

    return plant


def _row(**changes: Any) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        next(r for r in data["functions"] if r["id"] == ROW).update(changes)

    return plant


def _without_row(row_id: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        data["spec_08"] = "\n".join(line for line in data["spec_08"].splitlines() if not line.startswith(f"| {row_id} |"))

    return plant


PLANTS: list[tuple[str, Callable[[dict[str, Any]], None], Callable[[dict[str, Any]], list[str]], str]] = [
    ("a scenario row removed", _without_row("TB5"), scenario_problems, "titled TB5, which is no scenario"),
    ("a case retitled", _replace("page_test", 'it("TB7: ', 'it("TB77: '), scenario_problems, "titled TB7"),
    ("a row on the other tree", _in_section("| `trends.test.ts` | GOV.UK |\n| TB2 ", "| `trends.test.ts` | Default |\n| TB2 "), scenario_problems, "TB1 runs on"),
    ("words a source does not hold", _in_section('`packages/schemas/trends.py` "The highest classification among the events counted"', '`packages/schemas/trends.py` "The lowest classification among the events counted"'), citation_problems, "does not hold"),
    ("the refusal sentence left out", _in_section("a 404 with the very same page as a path nothing serves", "a refusal"), prose_problems, "the refusal"),
    ("a field neither drawn nor left out", _in_section("`TrendDefinition.created_by`, ", ""), census_problems, "TrendDefinition.created_by is neither"),
    ("a field named that no type has", _in_section("`TrendDefinition.created_by`", "`TrendDefinition.made_by`"), census_problems, "no field of the generated types"),
    ("the row without its scenario", _row(scenario=""), function_problems, "scenario"),
    ("the row's route emptied once the function is whole", _row(route=""), function_problems, "made the function whole"),
    ("the row on another slice", _row(slice="GR3"), function_problems, "has moved"),
    ("the path listed twice", lambda d: d["routes"].append(PATH), route_problems, "not once"),
    ("the path left out of the list", lambda d: d["routes"].remove(PATH), route_problems, "not once"),
    ("the page at another path", _replace("page_module", f'const PATH = "{PATH}"', 'const PATH = "/trends"'), module_problems, "its path"),
    ("the page for both trees", _replace("page_module", 'trees: ["govuk"]', 'trees: ["default", "govuk"]'), module_problems, "GOV.UK tree alone"),
    ("the page answering PUT", _replace("page_module", 'methods: ["GET", "POST"]', 'methods: ["GET", "POST", "PUT"]'), module_problems, "GET and POST"),
    ("the page under another row", _replace("page_module", f'id: "{ROW}"', 'id: "reports-published"'), module_problems, "its id"),
    ("the page left out of the table of pages", _replace("page_list", "  trendsPage,\n", ""), module_problems, "does not hold the page"),
]


@pytest.mark.parametrize(("label", "plant", "check", "expected"), PLANTS, ids=[p[0] for p in PLANTS])
def test_the_check_fails_for_each_planted_fault(label: str, plant: Callable[[dict[str, Any]], None],
                                                check: Callable[[dict[str, Any]], list[str]], expected: str) -> None:  # fmt: skip
    data = inputs()
    assert check(data) == [], f"{label}: the real inputs are not clean for this check"
    plant(data)
    problems = check(data)
    assert any(expected in p for p in problems), f"{label}: {problems}"
