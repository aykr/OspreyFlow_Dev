"""Scenario SD: the Submitted data tab as a GOV.UK page, a case's submitted items and where each stands, and *Verify* by a form (FC11
step 3b; R94; ADR-152 decisions 1, 5, 6, 7, 8 and 12).

**There is no React-first proof** (decision 12 asks for one only "where one exists"): the page is new. The scenario is written first, and
the page test (`apps/pages/test/govuk/submitted.test.ts`, on a fixture Conduit that refuses as the routes refuse) is the proof.

This file holds the document, the page test, the keyboard and scripts-off walks, the `submitted-data` row, the route list and the page
module in step:

* a scenario with no page test case, or a case with no scenario        -> `test_every_scenario_has_a_page_test_and_back`
* a row whose cited words are not in the file it cites                  -> `test_every_row_cites_words_that_are_in_the_source`
* a scenario that does not say what the page is, who may see it, that
  it works with scripts off, what it leaves out, or its walks          -> `test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off`
* the row without its scenario ids, or given a route while the
  function is incomplete                                                -> `test_the_submitted_row_carries_the_scenario_and_no_route`
* the page's path not in the route list, or listed twice               -> `test_the_route_list_holds_the_submitted_path_once`
* the page module not the row's, at the path, for the GOV.UK tree
  alone, answering GET and POST alone, or not in the table of pages     -> `test_the_page_module_is_the_submitted_rows_at_its_path`
* a keyboard or scripts-off walk the scenario names that is not a case
  of its file                                                           -> `test_the_walks_the_scenario_names_are_cases_of_their_files`
* the section out of its place among the page scenarios                 -> `test_the_scenario_sits_after_the_admin_access_pages_and_before_the_studio_s`

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path, and plants every fault in an
in-memory copy of what it read; it never writes into the repository. The files, from the repository's root:
`OspreyFlow_Build/spec/{08_ACCEPTANCE_SCENARIOS,06_DECISIONS}.md`, and under `OspreyFlow_Core`: `apps/pages/FUNCTIONS.yaml`, `apps/pages/functions.d/b3-fc11.yaml`,
`apps/pages/tree-govuk/routes.yaml`, `apps/pages/test/govuk/submitted.test.ts`, `apps/pages/test/govuk/keyboard/submitted.spec.ts`,
`apps/pages/test/govuk/scripts-off/submitted.spec.ts`, `apps/pages/server/{submitted,pageList}.ts`,
`apps/pages/server/views/submittedWords.ts`, `services/api/app.py`, `packages/schemas/rights.py`.

Every planted fault is the real inputs with one thing changed (rule 15), in the shape the real input has, run through the same
`problems` the real inputs go through, which finds nothing in them.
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
SPEC = BUILD / "spec"

SPEC_08 = SPEC / "08_ACCEPTANCE_SCENARIOS.md"
FUNCTIONS = PAGES / "FUNCTIONS.yaml"
FUNCTIONS_D = PAGES / "functions.d"  # each batch's own rows, gathered after FUNCTIONS.yaml (slice L2); this page's is b3-fc11.yaml
PAGE_TEST = PAGES / "test" / "govuk" / "submitted.test.ts"
KEYBOARD_TEST = PAGES / "test" / "govuk" / "keyboard" / "submitted.spec.ts"
SCRIPTS_OFF_TEST = PAGES / "test" / "govuk" / "scripts-off" / "submitted.spec.ts"
PAGE_MODULE = PAGES / "server" / "submitted.ts"
PAGE_LIST = PAGES / "server" / "pageList.ts"

SECTION = "## Scenario SD"
ID = re.compile(r"^SD\d+$")
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(SD\d+): """)
KEYBOARD_TITLE = re.compile(r"""\btest\(\s*"(SK\d+): """)
SCRIPTS_OFF_TITLE = re.compile(r"""\btest\(\s*"(SO\d+): """)
PAGE_TEST_NAME = "submitted.test.ts"
PATH = "/cases/submitted"
EXPECTED_IDS = [f"SD{n}" for n in range(1, 10)]
KEYBOARD_IDS = ["SK1", "SK2", "SK3"]
SCRIPTS_OFF_IDS = ["SO1"]
ROW = "submitted-data"
ROW_NAME = "Submitted data: a case's submitted items, and verifying one"

#: What each behaviour of the page is, by id: a behaviour with no scenario is one nobody will build or test.
BRIEF: dict[str, tuple[str, ...]] = {
    "the reads in order, the rows said, no identifier, a hidden row not listed": ("SD1",),
    "the rows by state, each a link with its count": ("SD2",),
    "who is offered Verify, and the right said once": ("SD3",),
    "the asking page": ("SD4",),
    "the one post, then the list saying it is verified": ("SD5",),
    "each refusal in the page's words, nothing done": ("SD6",),
    "a failed list is never an empty list": ("SD7",),
    "a verification's comment, a rejection's reason and a merge said": ("SD8",),
    "structure and accessibility": ("SD9",),
}

#: What the scenario must say in its own words.
PROSE: tuple[tuple[str, str], ...] = (
    ("what the page is", "**What the page is.**"),
    ("who may see it", "**Who may see it.**"),
    ("scripts off", "**Works with scripts off.**"),
    ("what it leaves out", "**Left out, by field name.**"),
    ("the refusal", "**same 404 page, words and status, as a path nothing serves**"),
    ("the filtering rule", "filters nothing after the answer comes"),
    ("the one post", "is one `POST /cases/submitted`"),
    ("the reads in order", "In order, each once, a render reads the case"),
    ("the keyboard walks", "`apps/pages/test/govuk/keyboard/submitted.spec.ts`"),
    ("the scripts-off walk", "`apps/pages/test/govuk/scripts-off/submitted.spec.ts`"),
    ("this file", "`tests/glass_trees/test_govuk_submitted_scenario.py`"),
)


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def gathered_functions() -> list[dict[str, str]]:
    """The function rows as the build gathers them (`apps/pages/server/gathered.ts`): FUNCTIONS.yaml, then each functions.d file in name order."""
    rows: list[dict[str, str]] = list(yaml.safe_load(read(FUNCTIONS))["functions"])
    for batch in sorted(FUNCTIONS_D.glob("*.yaml")):
        rows.extend(yaml.safe_load(read(batch))["functions"])
    return rows


def _find_file(name: str) -> Path | None:
    for base in (BUILD, CORE, ROOT):
        candidate = base / name
        if candidate.is_file():
            return candidate
    return None


# ---------------------------------------------------------------------------------------------------- reading the inputs


def section_of(spec_08: str) -> str:
    start = spec_08.find(SECTION)
    if start == -1:
        return ""
    end = spec_08.find("\n## ", start + 1)
    return spec_08[start : end if end != -1 else len(spec_08)]


def rows_of(section: str) -> dict[str, list[str]]:
    """`{id: [behaviour, read-from, page test, tree]}` for each table row of the section."""
    rows: dict[str, list[str]] = {}
    for line in section.splitlines():
        if not line.startswith("| SD"):
            continue
        cells = [cell.strip() for cell in line.strip().strip("|").split(" | ")]
        if len(cells) == 5:
            rows[cells[0]] = cells[1:]
    return rows


def cited(cell: str) -> list[tuple[str, list[str]]]:
    """Each `path` of a read-from cell with the quoted words that go with it (the parts are split at `;`)."""
    out: list[tuple[str, list[str]]] = []
    for part in cell.split(";"):
        paths = re.findall(r"`([^`]+)`", part)
        words = re.findall(r'"([^"]+)"', part)
        if paths and words:
            out.append((paths[0], words))
    return out


def inputs() -> dict[str, Any]:
    """Everything `problems` reads, as text or parsed data: a plant changes one entry."""
    return {
        "spec_08": read(SPEC_08),
        "functions": gathered_functions(),
        "routes": tree_parity.govuk_tree_routes(),
        "page_test": read(PAGE_TEST),
        "keyboard_test": read(KEYBOARD_TEST),
        "scripts_off_test": read(SCRIPTS_OFF_TEST),
        "page_module": read(PAGE_MODULE),
        "page_list": read(PAGE_LIST),
    }


# ---------------------------------------------------------------------------------------------------- the checks


def scenario_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    section = section_of(data["spec_08"])
    if not section:
        return [f"spec/08 has no section headed {SECTION!r}"]
    rows = rows_of(section)
    if not rows:
        return ["the scenario SD section has no table row"]
    for row_id, cells in rows.items():
        if not ID.match(row_id):
            found.append(f"{row_id} is not an id of the form SD<number>")
        behaviour, read_from, page_test, tree = cells
        if not behaviour:
            found.append(f"{row_id} says no behaviour")
        if tree != "GOV.UK":
            found.append(f"{row_id} runs on {tree!r}: the Submitted data page is the GOV.UK tree's")
        if not read_from:
            found.append(f"{row_id} says nothing of what it was read from")
        if PAGE_TEST_NAME not in page_test:
            found.append(f"{row_id} names no page test")
    if list(rows) != EXPECTED_IDS:
        found.append(f"the scenario's ids are {list(rows)}, not {EXPECTED_IDS}")
    for behaviour, ids in BRIEF.items():
        for row_id in ids:
            if row_id not in rows:
                found.append(f"the behaviour {behaviour!r} has no scenario {row_id}")
    named_in_tests = set(TITLE.findall(data["page_test"]))
    for row_id in sorted(set(rows) - named_in_tests):
        found.append(f"{row_id} names {PAGE_TEST_NAME} but no case of it is titled {row_id}")
    for row_id in sorted(named_in_tests - set(rows)):
        found.append(f"{PAGE_TEST_NAME} has a case titled {row_id}, which is no scenario")
    return found


def prose_problems(data: dict[str, Any]) -> list[str]:
    """The scenario says, in its own words, what the page is, who may see it, that it works with scripts off, what it leaves out and
    where its walks are."""
    section = section_of(data["spec_08"])
    return [f"the scenario does not say {label}: {text!r}" for label, text in PROSE if text not in section]


def walk_problems(data: dict[str, Any]) -> list[str]:
    """The keyboard and scripts-off cases the scenario names are titled in their files, and no case of those files is unnamed."""
    section = section_of(data["spec_08"])
    found: list[str] = []
    for label, ids, title, source in (
        ("keyboard/submitted.spec.ts", KEYBOARD_IDS, KEYBOARD_TITLE, data["keyboard_test"]),
        ("scripts-off/submitted.spec.ts", SCRIPTS_OFF_IDS, SCRIPTS_OFF_TITLE, data["scripts_off_test"]),
    ):
        titled = title.findall(source)
        if titled != ids:
            found.append(f"{label} has cases {titled}, not {ids}")
        for case_id in ids:
            if not re.search(rf"\b{case_id}\b", section):
                found.append(f"the scenario does not name {case_id} of {label}")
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


def function_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    row = {r["id"]: r for r in data["functions"]}.get(ROW)
    if row is None:
        return [f"the {ROW} row is missing"]
    ids = [item.strip() for item in row["scenario"].split(",") if item.strip()]
    if ids != EXPECTED_IDS or ids != list(rows_of(section_of(data["spec_08"]))):
        found.append(f"the {ROW} row's scenario is {row['scenario']!r}, not the section's ids")
    if row["route"] != "":
        found.append(f"the {ROW} row has the route {row['route']!r}: the function is not complete, so its route stays empty")
    if row["status"] != "planned":
        found.append(f"the {ROW} row's status is {row['status']!r}, not planned")
    if row["name"] != ROW_NAME:
        found.append(f"the {ROW} row's name has moved: only its scenario is this slice's to fill")
    if PATH in [r.get("route") for r in data["functions"]]:
        found.append(f"a row has the route {PATH}: the Submitted data function is not complete")
    return found


def route_problems(data: dict[str, Any]) -> list[str]:
    # Whether the list and the pages that name the GOV.UK tree agree is checked in one place, `apps/pages/test/govuk/help.test.ts`
    # (HP9); here the page's own path is in the tree's route list, once.
    found: list[str] = []
    if data["routes"].count(PATH) != 1:
        found.append(f"the route list {data['routes']!r} holds {PATH} {data['routes'].count(PATH)} times, not once")
    if len(set(data["routes"])) != len(data["routes"]):
        found.append("the route list names a path twice")
    return found


def module_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    text = data["page_module"]
    for label, needle in (
        ("its id", f'id: "{ROW}"'),
        ("its path", f'path: "{PATH}"'),
        ("the GOV.UK tree alone", 'trees: ["govuk"]'),
        ("GET and POST alone", 'methods: ["GET", "POST"]'),
    ):
        if needle not in text:
            found.append(f"the page module does not name {label}: {needle!r}")
    # An entry of the list itself (a line `  submittedPage,`), not merely the import that names it: the import alone mounts nothing.
    if not re.search(r"^\s+submittedPage,\s*$", data["page_list"], flags=re.MULTILINE):
        found.append("the one table of pages (pageList.ts) does not hold the Submitted data page")
    return found


CHECKS = (scenario_problems, prose_problems, walk_problems, citation_problems, function_problems, route_problems, module_problems)


# ---------------------------------------------------------------------------------------------------- the real inputs


def test_the_real_inputs_have_no_problem() -> None:
    data = inputs()
    for check in CHECKS:
        assert check(data) == [], check.__name__


def test_every_scenario_has_a_page_test_and_back() -> None:
    assert scenario_problems(inputs()) == []
    assert KEYBOARD_TEST.is_file(), "the scenario names keyboard/submitted.spec.ts, which is not a file"
    assert SCRIPTS_OFF_TEST.is_file(), "the scenario names scripts-off/submitted.spec.ts, which is not a file"


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(inputs()) == []


def test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off() -> None:
    assert prose_problems(inputs()) == []


def test_the_walks_the_scenario_names_are_cases_of_their_files() -> None:
    assert walk_problems(inputs()) == []


def test_the_submitted_row_carries_the_scenario_and_no_route() -> None:
    assert function_problems(inputs()) == []


def test_the_route_list_holds_the_submitted_path_once() -> None:
    assert route_problems(inputs()) == []


def test_the_page_module_is_the_submitted_rows_at_its_path() -> None:
    assert module_problems(inputs()) == []


def placement_problems(spec_08: str) -> list[str]:
    names = [line.split(" — ")[0].removeprefix("## Scenario ") for line in spec_08.splitlines() if line.startswith("## Scenario ")]
    if names.count("SD") != 1:
        return [f"spec/08 has {names.count('SD')} Scenario SD sections, not one"]
    at = names.index("SD")
    found: list[str] = []
    if "TL" not in names[:at]:
        found.append("Scenario SD comes before Scenario TL")
    if "S" not in names[at + 1 :]:
        found.append("Scenario SD comes after Scenario S")
    return found


def test_the_scenario_sits_after_the_admin_access_pages_and_before_the_studio_s() -> None:
    """Scenario SD sits with the GOV.UK tree's page scenarios, after the first of them (TL) and before Scenario S, the Default tree's
    Studio, which ends the file."""
    assert placement_problems(read(SPEC_08)) == []


def test_the_placement_check_fails_for_a_section_in_the_wrong_place() -> None:
    spec_08 = read(SPEC_08)
    assert placement_problems(spec_08) == []
    section = section_of(spec_08)
    moved = spec_08.replace(section, "", 1).replace("## Scenario A —", section + "## Scenario A —", 1)
    assert moved != spec_08
    assert placement_problems(moved) != []


# ---------------------------------------------------------------------------------------------------- planted faults (rule 15)


def _without_row(row_id: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        before = data["spec_08"]
        data["spec_08"] = "\n".join(line for line in before.splitlines() if not line.startswith(f"| {row_id} |"))
        assert data["spec_08"] != before, f"the plant's row {row_id} is not in spec 08"

    return plant


def _replace(key: str, old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        assert old in data[key], f"the plant's anchor {old!r} is not in {key}"
        data[key] = data[key].replace(old, new, 1)

    return plant


def _in_section(old: str, new: str) -> Callable[[dict[str, Any]], None]:
    """A change inside Scenario SD's own section: other scenarios carry some of the same sentences."""

    def plant(data: dict[str, Any]) -> None:
        section = section_of(data["spec_08"])
        assert old in section, f"the plant's anchor {old!r} is not in Scenario SD"
        data["spec_08"] = data["spec_08"].replace(section, section.replace(old, new, 1), 1)

    return plant


def _in_section_everywhere(old: str, new: str) -> Callable[[dict[str, Any]], None]:
    """Every use of a phrase in Scenario SD's own section changed: the section names a walk twice (its prose and a row)."""

    def plant(data: dict[str, Any]) -> None:
        section = section_of(data["spec_08"])
        assert old in section, f"the plant's anchor {old!r} is not in Scenario SD"
        data["spec_08"] = data["spec_08"].replace(section, section.replace(old, new), 1)

    return plant


def _tree_of_row(row_id: str, tree: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        lines = data["spec_08"].splitlines()
        index = next(i for i, line in enumerate(lines) if line.startswith(f"| {row_id} |"))
        assert lines[index].endswith("| GOV.UK |")
        lines[index] = lines[index][: -len("| GOV.UK |")] + f"| {tree} |"
        data["spec_08"] = "\n".join(lines)

    return plant


def _row(row_id: str, **changes: Any) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        next(r for r in data["functions"] if r.get("id") == row_id).update(changes)

    return plant


def _entry_dropped(data: dict[str, Any]) -> None:
    """The page's entry in the list dropped, its import kept (the shape of a page written but never mounted)."""
    before = data["page_list"]
    data["page_list"] = re.sub(r"^\s+submittedPage,\s*\n", "", before, flags=re.MULTILINE)
    assert data["page_list"] != before, "the plant's entry is not in pageList.ts"
    assert "import { submittedPage }" in data["page_list"]


PLANTS: list[tuple[str, Callable[[dict[str, Any]], None], Callable[[dict[str, Any]], list[str]], str]] = [
    ("a scenario row removed", _without_row("SD6"), scenario_problems, "no scenario SD6"),
    ("a scenario row removed leaves a case with no scenario", _without_row("SD9"), scenario_problems, "titled SD9"),
    ("a row run on the other tree", _tree_of_row("SD3", "Default"), scenario_problems, "SD3 runs on"),
    ("a case retitled so the page test names no SD4", _replace("page_test", 'it("SD4: ', 'it("SD44: '), scenario_problems, "titled SD4"),
    (
        "a case retitled so the page test names an SD no scenario has",
        _replace("page_test", 'it("SD5: ', 'it("SD55: '),
        scenario_problems,
        "titled SD55, which is no scenario",
    ),
    (
        "the refusal sentence left out",
        _in_section("**same 404 page, words and status, as a path nothing serves**", "a refusal"),
        prose_problems,
        "the refusal",
    ),
    ("scripts off left out", _in_section("**Works with scripts off.**", "**Works.**"), prose_problems, "scripts off"),
    (
        "the order of the reads left out",
        _in_section("In order, each once, a render reads the case", "A render reads the case"),
        prose_problems,
        "the reads in order",
    ),
    (
        "the keyboard walks left out",
        _in_section("`apps/pages/test/govuk/keyboard/submitted.spec.ts`", "a keyboard file"),
        prose_problems,
        "the keyboard walks",
    ),
    ("a keyboard case retitled", _replace("keyboard_test", 'test("SK2: ', 'test("SK22: '), walk_problems, "keyboard/submitted.spec.ts has cases"),
    ("a scripts-off case retitled", _replace("scripts_off_test", 'test("SO1: ', 'test("SO2: '), walk_problems, "scripts-off/submitted.spec.ts has cases"),
    ("a walk the scenario never names", _in_section_everywhere("SK2", "SK-two"), walk_problems, "does not name SK2"),
    (
        "words a source does not hold",
        _in_section(
            '`services/api/app.py` "changed_since_read"',
            '`services/api/app.py` "changed_since_the_read_of_it"',
        ),
        citation_problems,
        "does not hold",
    ),
    (
        "words the page's own file does not hold",
        _in_section(
            '`apps/pages/server/views/submittedWords.ts` "The submitted data could not be read."',
            '`apps/pages/server/views/submittedWords.ts` "The submitted data could not be fetched."',
        ),
        citation_problems,
        "does not hold",
    ),
    (
        "a path that is not a file",
        _in_section('`packages/schemas/rights.py` "verify_submitted"', '`packages/schemas/right.py` "verify_submitted"'),
        citation_problems,
        "which is not a file",
    ),
    ("the row without its scenario", _row(ROW, scenario=""), function_problems, "scenario"),
    ("the row with one id short", _row(ROW, scenario=", ".join(EXPECTED_IDS[:-1])), function_problems, "scenario"),
    ("the row routed while incomplete", _row(ROW, route=PATH), function_problems, "stays empty"),
    ("the row marked built", _row(ROW, status="built"), function_problems, "not planned"),
    ("the row's name moved", _row(ROW, name="Another function"), function_problems, "has moved"),
    ("the page's path listed twice", lambda d: d["routes"].append(PATH), route_problems, "not once"),
    ("the page's path left out of the list", lambda d: d["routes"].remove(PATH), route_problems, "not once"),
    ("the page at another path", _replace("page_module", f'path: "{PATH}"', 'path: "/submitted"'), module_problems, "its path"),
    ("the page for both trees", _replace("page_module", 'trees: ["govuk"]', 'trees: ["default", "govuk"]'), module_problems, "GOV.UK tree alone"),
    ("the page answering GET alone", _replace("page_module", 'methods: ["GET", "POST"]', 'methods: ["GET"]'), module_problems, "GET and POST alone"),
    ("the page answering PUT too", _replace("page_module", 'methods: ["GET", "POST"]', 'methods: ["GET", "POST", "PUT"]'), module_problems, "GET and POST alone"),
    ("the page under another row", _replace("page_module", f'id: "{ROW}"', 'id: "documents"'), module_problems, "its id"),
    (
        "the page left out of the table of pages",
        _entry_dropped,
        module_problems,
        "does not hold the Submitted data page",
    ),
]


@pytest.mark.parametrize(("label", "plant", "check", "expected"), PLANTS, ids=[p[0] for p in PLANTS])
def test_the_check_fails_for_each_planted_fault(
    label: str,
    plant: Callable[[dict[str, Any]], None],
    check: Callable[[dict[str, Any]], list[str]],
    expected: str,
) -> None:
    data = inputs()
    assert check(data) == []
    plant(data)
    found = check(data)
    assert found, f"{label}: the check found nothing"
    assert any(expected in message for message in found), (label, found)


def test_the_row_check_fails_when_functions_d_is_not_gathered(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    """The row is kept only in functions.d/b3-fc11.yaml (the owner's founding rule): read FUNCTIONS.yaml alone and it is missing."""
    assert function_problems(inputs()) == []
    monkeypatch.setitem(globals(), "FUNCTIONS_D", tmp_path)
    assert function_problems(inputs()) == [f"the {ROW} row is missing"]
