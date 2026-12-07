"""Scenario PU: Reports › Published as a page of the GOV.UK tree (FC12; the owner's rulings R98, R100 and R124; ADR-152 decisions 5, 6,
7, 10 and 12). It was the published packs (slice GR6a1) until R124 took report packs away (ADR-113 Amendment 6); it is now the case's
published dossiers and, beside them, its published reports (FS6; Amendment 7 decision 5), one read as published, and a publication
withdrawn.

This file holds the document, the page test (`apps/pages/test/govuk/published-dossiers.test.ts`), the page's own function row
(`reports-published`), the route list and the page module in step.

* a scenario row with no page test case, or a case with no row            -> `test_every_scenario_has_a_page_test_and_back`
* a row whose cited words are not in the file it cites                    -> `test_every_row_cites_words_that_are_in_the_source`
* a scenario that does not say what the page is, who may see it, that it
  reads strictly, what it leaves out, and that it works with scripts off  -> `test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off`
* a field named as left out that no generated type has, or a list in the
  page test that is not the scenario's                                    -> `test_every_field_named_as_left_out_is_a_field_of_the_generated_types`
* the `reports-published` row without its scenario ids, without its
  route, or on another slice                                              -> `test_the_pages_own_row_carries_the_scenario`
* the page's path not in the route list, or listed twice                  -> `test_the_route_list_holds_the_page_once`
* the page module not the row's, at another path, for another tree,
  answering more than GET and POST, or not in the one table of pages      -> `test_the_page_module_is_its_own_rows_at_its_path`
* the scenario out of its place (after Scenario C, before Scenario DM),
  or Scenario PK or TS back                                               -> `test_the_scenario_sits_after_scenario_c_and_pk_and_ts_are_gone`

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path, and plants every fault in an
in-memory copy of what it read; it never writes into the repository. The files, from the repository's root:
`OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md` and the files its rows cite, and under `OspreyFlow_Core`: `apps/pages/FUNCTIONS.yaml`,
`apps/pages/tree-govuk/routes.yaml`, `apps/pages/test/govuk/published-dossiers.test.ts`, `apps/pages/test/govuk/keyboard/published.spec.ts`,
`apps/pages/test/govuk/scripts-off/published.spec.ts`, `apps/pages/server/{published,pageList}.ts`, `services/api/dossier_service.py` (`PublishedDossier`) and
`services/api/report_canvas_service.py` (`PublishedReport`), models of the Conduit's own with no generated type.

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
PAGE_TEST = PAGES / "test" / "govuk" / "published-dossiers.test.ts"
PART_TESTS: list[tuple[int, Path]] = []
KEYBOARD_TEST = PAGES / "test" / "govuk" / "keyboard" / "published.spec.ts"
SCRIPTS_OFF_TEST = PAGES / "test" / "govuk" / "scripts-off" / "published.spec.ts"
PAGE_MODULE = PAGES / "server" / "published.ts"
PAGE_LIST = PAGES / "server" / "pageList.ts"
#: Each model the census walks, and the file that declares it.
MODELS = {
    "PublishedDossier": CORE / "services" / "api" / "dossier_service.py",
    "PublishedReport": CORE / "services" / "api" / "report_canvas_service.py",
}

SECTION = "## Scenario PU "
ID = re.compile(r"^PU\d+$")
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(PU\d+): """)
PAGE_TEST_NAME = "published-dossiers.test.ts"
PATH = "/reports/published"
ROW = "reports-published"
#: The rows, in order (FC12).
EXPECTED_IDS = [f"PU{n}" for n in range(1, 14)]
ROW_NAME = "Reports: published dossiers and reports, read and withdrawn"
ROW_SLICE = "FC12"
#: The models the census walks: the Conduit's own, in `dossier_service.py` and `report_canvas_service.py`.
CENSUS_TYPES = ("PublishedDossier", "PublishedReport")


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
        if line.startswith("| PU"):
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
    """A Pydantic model's own fields, as its class body declares them."""
    found = re.search(rf"^class {name}\(BaseModel\):\n(.*?)(?:\n\n\n|\Z)", text, flags=re.DOTALL | re.MULTILINE)
    return re.findall(r"^    ([a-z_]+): ", found.group(1), flags=re.MULTILINE) if found else []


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
        "generated": {name: read(MODELS[name]) for name in CENSUS_TYPES},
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
            found.append(f"{row_id} is not an id of the form PU<number>")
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
        ("that it reads strictly", "**Reads strictly.**"),
        ("the fields left out", "**Left out, by field name**"),
        ("scripts off", "**Works with scripts off.**"),
        ("the order sent", "in the order sent, newest first"),
        ("read-only but for Withdraw", "It is read-only, but for Withdraw"),
        ("the refusal", "a 404 with the very same page as a path nothing serves"),
        ("the filtering rule", "filters nothing after the answer comes"),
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
    named = left_out(section_of(data["spec_08"]))
    if not named:
        return ["the scenario names no field as left out"]
    found: list[str] = []
    for key in named:
        type_name, _, field = key.partition(".")
        if type_name not in CENSUS_TYPES:
            found.append(f"{key}: {type_name} is not a type the census walks")
        elif field not in fields_of(data["generated"][type_name], type_name):
            found.append(f"{key}: the model {type_name} has no field {field}")
    if len(set(named)) != len(named):
        found.append("a field is named as left out twice")
    held = re.search(r"const LEFT_OUT = \[([^\]]*)\]", data["page_test"])
    in_test = re.findall(r'"([A-Za-z]+\.[a-z_]+)"', held.group(1)) if held else []
    if not in_test:
        found.append(f"{PAGE_TEST_NAME} holds no LEFT_OUT list")
    elif sorted(in_test) != sorted(named):
        found.append(f"the page test's LEFT_OUT list and the scenario's sentence differ: only in the test {sorted(set(in_test) - set(named))}, "
                     f"only in the scenario {sorted(set(named) - set(in_test))}")  # fmt: skip
    return found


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
        found.append(f"the {ROW} row has the route {row['route']!r}: the function is whole, so its route is {PATH}")
    if row["name"] != ROW_NAME or row["slice"] != ROW_SLICE or row["status"] != "planned":
        found.append(f"the {ROW} row's name, slice or status has moved")
    if "apps/pages/server/published.ts" not in row["where"]:
        found.append(f"the {ROW} row's where does not name the page")
    return found


def route_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    if data["routes"].count(PATH) != 1:
        found.append(f"the route list holds {PATH} {data['routes'].count(PATH)} times, not once")
    return found


def module_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for label, needle in (("its id", f'id: "{ROW}"'), ("its path", f'path: "{PATH}"'), ("the GOV.UK tree alone", 'trees: ["govuk"]'),
                          ("GET and POST (the withdrawal's form)", 'methods: ["GET", "POST"]')):  # fmt: skip
        if needle not in data["page_module"]:
            found.append(f"the page module does not name {label}: {needle!r}")
    if not re.search(r"^  publishedPage,$", data["page_list"], flags=re.MULTILINE) or 'import { publishedPage } from "./published.js";' not in data["page_list"]:
        found.append("the one table of pages (pageList.ts) does not hold the page, on lines of its own")
    return found


CHECKS = (scenario_problems, prose_problems, citation_problems, census_problems, function_problems, route_problems, module_problems)


def test_the_real_inputs_have_no_problem() -> None:
    data = inputs()
    for check in CHECKS:
        assert check(data) == [], check.__name__


def test_every_scenario_has_a_page_test_and_back() -> None:
    assert scenario_problems(inputs()) == []
    assert KEYBOARD_TEST.is_file() and SCRIPTS_OFF_TEST.is_file()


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


def test_the_scenario_sits_after_scenario_c_and_pk_and_ts_are_gone() -> None:
    spec = read(SPEC_08)
    c = spec.find("## Scenario C ")
    pb = spec.find(SECTION)
    assert c != -1 and c < pb < spec.find("## Scenario DM "), "Scenario PU is after Scenario C and before Scenario DM"
    # R124 (ADR-113 Amendment 6): the Packs page and trends shown together went with the report packs.
    assert "## Scenario PK " not in spec and "## Scenario TS " not in spec


# ---------------------------------------------------------------------------------------------------- planted faults (rule 15)


def _replace(key: str, old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        assert old in data[key], f"the plant's anchor {old!r} is not in {key}"
        data[key] = data[key].replace(old, new, 1)

    return plant


def _in_section(old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        section = section_of(data["spec_08"])
        assert old in section, f"the plant's anchor {old!r} is not in the PU section"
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
    ("a scenario row removed", _without_row("PU5"), scenario_problems, "titled PU5, which is no scenario"),
    ("a case retitled", _replace("page_test", 'it("PU7: ', 'it("PU77: '), scenario_problems, "titled PU7"),
    ("a row on the other tree", _in_section("| `published-dossiers.test.ts` | GOV.UK |\n| PU2 ", "| `published-dossiers.test.ts` | Default |\n| PU2 "), scenario_problems, "PU1 runs on"),
    ("words a source does not hold", _in_section('`services/api/app.py` "def withdraw_dossier_version_route("', '`services/api/app.py` "def withdraw_pack_route("'), citation_problems, "does not hold"),
    ("the refusal sentence left out", _in_section("a 404 with the very same page as a path nothing serves", "a refusal"), prose_problems, "the refusal"),
    ("read-only left out", _in_section("It is read-only, but for Withdraw", "It reads, and withdraws"), prose_problems, "read-only"),
    ("a left-out field the model does not have", _in_section("`PublishedDossier.dossier_id`", "`PublishedDossier.colour`"), census_problems, "no field colour"),
    ("a left-out field of a model the census does not walk", _in_section("`PublishedDossier.dossier_id`", "`DossierView.marking`"), census_problems, "not a type"),
    ("the page test's list not the scenario's", _replace("page_test", "const LEFT_OUT = [", 'const LEFT_OUT = ["PublishedDossier.hypothesis", '), census_problems, "differ"),
    ("the row without its scenario", _row(scenario=""), function_problems, "scenario"),
    ("the row's route emptied once the function is whole", _row(route=""), function_problems, "the function is whole"),
    ("the row on another slice", _row(slice="GR3"), function_problems, "has moved"),
    ("the path listed twice", lambda d: d["routes"].append(PATH), route_problems, "not once"),
    ("the path left out of the list", lambda d: d["routes"].remove(PATH), route_problems, "not once"),
    ("the page at another path", _replace("page_module", f'path: "{PATH}"', 'path: "/published"'), module_problems, "its path"),
    ("the page for both trees", _replace("page_module", 'trees: ["govuk"]', 'trees: ["default", "govuk"]'), module_problems, "GOV.UK tree alone"),
    ("the page answering PUT", _replace("page_module", 'methods: ["GET", "POST"]', 'methods: ["GET", "POST", "PUT"]'), module_problems, "GET and POST"),
    ("the page under another row", _replace("page_module", f'id: "{ROW}"', 'id: "reports-figures"'), module_problems, "its id"),
    ("the page left out of the table of pages", _replace("page_list", "  publishedPage,\n", ""), module_problems, "does not hold the page"),
]


@pytest.mark.parametrize(("label", "plant", "check", "expected"), PLANTS, ids=[p[0] for p in PLANTS])
def test_the_check_fails_for_each_planted_fault(label: str, plant: Callable[[dict[str, Any]], None],
                                                check: Callable[[dict[str, Any]], list[str]], expected: str) -> None:  # fmt: skip
    data = inputs()
    assert check(data) == [], f"{label}: the real inputs are not clean for this check"
    plant(data)
    problems = check(data)
    assert any(expected in p for p in problems), f"{label}: {problems}"
