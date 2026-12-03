"""Scenario DF: Data feeds as a GOV.UK page, read-only (slice GR6b, build GR4; ADR-110 decision 9; FUNCTIONS row
`reports-data-feeds`).

This file holds the document, the page test, the function row, the route list, the page list and the left-out fields in step:

* a scenario row with no page test case, or a page test case with no row               -> `test_every_scenario_has_a_page_test_and_back`
* a row whose cited words are not in the file it cites                                  -> `test_every_row_cites_words_that_are_in_the_source`
* the row missing, on another slice, without its route or with other scenario ids        -> `test_the_data_feeds_row_is_the_pages`
* the page's path not in the route list once, or the page not in the page list once     -> `test_the_route_list_and_the_page_list_hold_the_page`
* a field left out by the page test and not named in DF7, or named and not left out,
  or no field of the generated types                                                      -> `test_the_left_out_fields_are_the_generated_types_own`

Every planted fault is the real inputs with one thing changed (rule 15), run through the same check the real inputs go through.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path, and plants every fault in an
in-memory copy of what it read: `OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md`, and under `OspreyFlow_Core`:
`apps/pages/FUNCTIONS.yaml`, `apps/pages/tree-govuk/routes.yaml`, `apps/pages/server/pageList.ts`, `apps/pages/server/dataFeeds.ts`,
`apps/pages/test/govuk/data-feeds.test.ts`, its keyboard and scripts-off specs, `packages/schemas/generated/DataFeed.ts`, and each file
a row cites.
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
PAGE_LIST = PAGES / "server" / "pageList.ts"
MODULE = PAGES / "server" / "dataFeeds.ts"
PAGE_TEST = PAGES / "test" / "govuk" / "data-feeds.test.ts"
KEYBOARD = [PAGES / "test" / "govuk" / "keyboard" / "data-feeds.spec.ts", PAGES / "test" / "govuk" / "scripts-off" / "data-feeds.spec.ts"]
GENERATED = CORE / "packages" / "schemas" / "generated" / "DataFeed.ts"

SECTION = "## Scenario DF"
ID = re.compile(r"^DF\d+$")
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|'|`)(DF\d+): """)
PATH = "/reports/data-feeds"
ROW = "reports-data-feeds"
PAGE_TEST_NAME = "data-feeds.test.ts"
EXPECTED_ROWS = [f"DF{n}" for n in range(1, 9)]


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def inputs() -> dict[str, Any]:
    return {
        "spec_08": read(SPEC_08),
        "functions": yaml.safe_load(read(FUNCTIONS))["functions"],
        "routes": tree_parity.govuk_tree_routes(),
        "page_list": read(PAGE_LIST),
        "module": read(MODULE),
        "page_test": read(PAGE_TEST),
        "generated": read(GENERATED),
    }


def section_of(spec_08: str) -> str:
    start = spec_08.find(SECTION)
    if start == -1:
        return ""
    end = spec_08.find("\n## ", start + 1)
    return spec_08[start : end if end != -1 else len(spec_08)]


def rows_of(section: str) -> dict[str, list[str]]:
    rows: dict[str, list[str]] = {}
    for line in section.splitlines():
        if line.startswith("| DF"):
            cells = [cell.strip() for cell in line.strip().strip("|").split(" | ")]
            if len(cells) == 5:
                rows[cells[0]] = cells[1:]
    return rows


def cited(cell: str) -> list[tuple[str, list[str]]]:
    out: list[tuple[str, list[str]]] = []
    for part in cell.split(";"):
        path = re.search(r"`([^`]+)`", part)
        if path:
            out.append((path.group(1), re.findall(r'"([^"]+)"', part)))
    return out


def scenario_problems(data: dict[str, Any]) -> list[str]:
    section = section_of(data["spec_08"])
    if not section:
        return [f"spec/08 has no section headed {SECTION!r}"]
    found: list[str] = []
    rows = rows_of(section)
    if sorted(rows, key=lambda r: int(r[2:])) != EXPECTED_ROWS:
        found.append(f"the scenario's rows are {sorted(rows)}, not DF1 to DF8")
    for row_id, (behaviour, read_from, page_test, tree) in rows.items():
        if not ID.match(row_id) or not behaviour or not read_from:
            found.append(f"{row_id} says no behaviour or nothing of what it was read from")
        if tree != "GOV.UK":
            found.append(f"{row_id} runs on {tree!r}: the page is the GOV.UK tree's")
        if PAGE_TEST_NAME not in page_test:
            found.append(f"{row_id} names no page test")
    titled = set(TITLE.findall(data["page_test"]))
    for row_id in sorted(set(rows) - titled):
        found.append(f"{row_id} names {PAGE_TEST_NAME} but no case of it is titled {row_id}")
    for row_id in sorted(titled - set(rows)):
        found.append(f"{PAGE_TEST_NAME} has a case titled {row_id}, which is no scenario")
    for text in ("counted for the reader", "no new Conduit route", "404", "scripts off"):
        if text not in section:
            found.append(f"the scenario's own text does not say {text!r}")
    return found


def _find_file(path: str) -> Path | None:
    for base in (CORE, BUILD, ROOT):
        if (base / path).is_file():
            return base / path
        if path.startswith("OspreyFlow_Build/") and (ROOT / path).is_file():
            return ROOT / path
    return None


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


def function_problems(data: dict[str, Any]) -> list[str]:
    rows = {row["id"]: row for row in data["functions"]}
    row = rows.get(ROW)
    if row is None:
        return [f"the row {ROW} is missing"]
    found: list[str] = []
    if row["slice"] != "GR4":
        found.append(f"the row's slice is {row['slice']!r}, not GR4")
    if row["route"] != PATH:
        found.append(f"the row's route is {row['route']!r}, not {PATH}: the page is the whole function")
    ids = [item.strip() for item in row["scenario"].split(",") if item.strip()]
    if ids != list(rows_of(section_of(data["spec_08"]))):
        found.append(f"the row's scenario ids {ids} are not the section's rows")
    return found


def route_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    if data["routes"].count(PATH) != 1:
        found.append(f"the route list holds {PATH} {data['routes'].count(PATH)} times, not once")
    listed = re.search(r"export const PAGES: readonly PageModule\[\] = \[([\s\S]*?)\];", data["page_list"])
    if listed is None or [n.strip() for n in listed.group(1).split(",")].count("dataFeeds") != 1:
        found.append("the page list does not hold dataFeeds once")
    if f'path: "{PATH}"' not in data["module"] or f'id: "{ROW}"' not in data["module"] or 'trees: ["govuk"]' not in data["module"]:
        found.append("the page module is not the row's page at its path for the GOV.UK tree")
    return found


def left_out_in_spec(spec_08: str) -> list[str]:
    row = rows_of(section_of(spec_08)).get("DF7", ["", "", "", ""])[0]
    listed = re.search(r"\*\*left out, (.*?)\*\*", row)
    return re.findall(r"`([^`]+)`", listed.group(1)) if listed else []


def left_out_in_page_test(page_test: str) -> list[str]:
    found = re.search(r"const LEFT_OUT = \[([^\]]*)\]", page_test)
    return re.findall(r'"([^"]+)"', found.group(1)) if found else []


def generated_fields(generated: str) -> set[str]:
    fields: set[str] = set()
    for iface in ("DataFeed", "ScheduleRunView"):
        body = re.search(rf"export interface {iface} \{{([\s\S]*?)\n\}}", generated)
        fields |= set(re.findall(r"^ {2}([a-z_]+)\??:", body.group(1), flags=re.M)) if body else set()
    return fields


def field_problems(data: dict[str, Any]) -> list[str]:
    named, listed = left_out_in_spec(data["spec_08"]), left_out_in_page_test(data["page_test"])
    found: list[str] = []
    if not named:
        found.append("DF7 names no field as left out")
    if not listed:
        found.append(f"{PAGE_TEST_NAME} has no list `const LEFT_OUT = [...]`")
    found += [f"{f} is on the page test's list and DF7 does not name it" for f in sorted(set(listed) - set(named))]
    found += [f"DF7 names {f} as left out, and it is not on the page test's list" for f in sorted(set(named) - set(listed))]
    fields = generated_fields(data["generated"])
    found += [f"{f} is not a field of the generated types" for f in sorted(set(named) | set(listed)) if f not in fields]
    return found


def test_the_real_inputs_have_no_problem() -> None:
    data = inputs()
    for check in (scenario_problems, citation_problems, function_problems, route_problems, field_problems):
        assert check(data) == [], check.__name__


def test_every_scenario_has_a_page_test_and_back() -> None:
    assert scenario_problems(inputs()) == []
    for path in KEYBOARD:
        assert path.is_file(), path
        assert path.name in section_of(read(SPEC_08)) or path.parent.name in section_of(read(SPEC_08))


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(inputs()) == []


def test_the_data_feeds_row_is_the_pages() -> None:
    assert function_problems(inputs()) == []


def test_the_route_list_and_the_page_list_hold_the_page() -> None:
    assert route_problems(inputs()) == []


def test_the_left_out_fields_are_the_generated_types_own() -> None:
    assert field_problems(inputs()) == []
    assert {"recipe_id", "run_id", "run_as", "load_id"} <= set(left_out_in_page_test(read(PAGE_TEST))), "an identifier is drawn"


# ---------------------------------------------------------------------------------------------------- planted faults (rule 15)


def _in_section(old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        section = section_of(data["spec_08"])
        assert old in section, f"the plant's anchor {old!r} is not in scenario DF"
        data["spec_08"] = data["spec_08"].replace(section, section.replace(old, new, 1), 1)

    return plant


def _row(**changes: Any) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        next(r for r in data["functions"] if r.get("id") == ROW).update(changes)

    return plant


def _replace(key: str, old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        assert old in data[key], f"the plant's anchor {old!r} is not in {key}"
        data[key] = data[key].replace(old, new, 1)

    return plant


PLANTS: list[tuple[str, Callable[[dict[str, Any]], None], Callable[[dict[str, Any]], list[str]], str]] = [
    ("a scenario row removed", lambda d: d.update(spec_08="\n".join(l for l in d["spec_08"].splitlines() if not l.startswith("| DF3 |"))), scenario_problems, "not DF1 to DF8"),
    ("a page test case with no row", _replace("page_test", 'it("DF2: ', 'it("DF9: '), scenario_problems, "titled DF2"),
    ("a row on the other tree", _in_section("| GOV.UK |", "| Default |"), scenario_problems, "GOV.UK tree's"),
    ("words a source does not hold", _in_section("a run's counts only where the reader may view the source", "a run's counts for every reader"), citation_problems, "does not hold"),
    ("the row on another slice", _row(slice="GR6"), function_problems, "not GR4"),
    ("the row without its route", _row(route=""), function_problems, "not /reports/data-feeds"),
    ("the row's ids not the section's", _row(scenario="DF1, DF2"), function_problems, "not the section's rows"),
    ("the path left out of the route list", lambda d: d["routes"].remove(PATH), route_problems, "0 times"),
    ("the path listed twice", lambda d: d["routes"].append(PATH), route_problems, "2 times"),
    ("the page left out of the page list", _replace("page_list", "  dataFeeds,\n", ""), route_problems, "does not hold dataFeeds"),
    ("a field left out and not named", _in_section("`metering`", "`meter`"), field_problems, "DF7 does not name it"),
    ("run_as printed (named nowhere)", _replace("page_test", '"run_as", ', ""), field_problems, "not on the page test's list"),
    ("a name that is no field", _replace("page_test", '"metering"]', '"metering", "no_such_field"]'), field_problems, "not a field"),
]


@pytest.mark.parametrize(("label", "plant", "check", "expected"), PLANTS, ids=[p[0] for p in PLANTS])
def test_the_check_fails_for_each_planted_fault(
    label: str,
    plant: Callable[[dict[str, Any]], None],
    check: Callable[[dict[str, Any]], list[str]],
    expected: str,
) -> None:
    data = inputs()
    assert check(data) == [], f"{check.__name__} is not clean on the real inputs, so a plant proves nothing"
    plant(data)
    problems = check(data)
    assert any(expected in message for message in problems), f"{label}: {problems!r} does not say {expected!r}"
