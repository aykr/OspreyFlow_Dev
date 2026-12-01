"""Scenario EX: a case's Explore figures and Find connections as GOV.UK pages, read-only (slice GG4g; ADR-152 decisions 1, 5, 6, 7, 8
and 12; ADR-100 and ADR-116; the owner's word of 29 November 2026: every proposal (a) of GG4g's brief).

**There is no React-first proof** (decision 12 asks for one only "where one exists"): the React Explore panel and Find connections are
drawers over the canvas, and every pick in them puts something on it. The scenario is written first, and the page tests
(`apps/pages/test/govuk/explore.test.ts` and `connections.test.ts`) are the proof.

This file holds the document, the two page tests, the `graph-extras` and `find-connections` rows, the route list, the two page modules
and the field census in step:

* a scenario with no page test, or a page test case with no scenario      -> `test_every_scenario_has_a_page_test_and_back`
* a row whose cited words are not in the file it cites                    -> `test_every_row_cites_words_that_are_in_the_source`
* a scenario that does not say what the pages show, who may see them,
  that they work with scripts off, or what they leave out                  -> `test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off`
* a row without its scenario ids, given a route while incomplete           -> `test_the_two_rows_carry_the_scenario_and_no_route`
* a page's path not in the route list, or listed twice                    -> `test_the_route_list_holds_each_path_once`
* a page module not its row's, at its path, for the GOV.UK tree alone,
  answering GET alone, or not in the one table of pages                    -> `test_the_page_modules_are_the_rows_at_their_paths`
* a field of a model the pages read neither drawn nor named as left out,
  a name for no field, or a field never on the wire the reader requires    -> `test_the_field_census_is_the_models_fields`
* the scenario out of its place                                            -> `test_the_scenario_sits_after_the_timeline_s_and_before_the_studio_s`

The generic readers (a section's cited words, a model's fields by `ast`, the census block, the left-out sentence) are the timeline
scenario test's own, imported, not copied.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path, and plants every fault in an
in-memory copy of what it read; it never writes into the repository. The files, from the repository's root:
`OspreyFlow_Build/spec/{08_ACCEPTANCE_SCENARIOS,02_GLASS_FRONTEND,03_CONDUIT_MIDDLEWARE,06_DECISIONS}.md`, and under `OspreyFlow_Core`:
`apps/pages/FUNCTIONS.yaml`, `apps/pages/tree-govuk/routes.yaml`, `apps/pages/test/govuk/{explore,connections}.test.ts`,
`apps/pages/test/govuk/keyboard/explore.spec.ts`, `apps/pages/test/govuk/scripts-off/explore.spec.ts`,
`apps/pages/server/{explore,connections,pageList,pages,app}.ts`, `apps/pages/server/views/{exploreWords,notFoundWords}.ts`,
`services/api/{app,search}.py`, `packages/schemas/{explore,domain}.py`, `apps/workspace/src/explore/ExplorePanel.tsx`.

Every planted fault is the real inputs with one thing changed (rule 15), run through the same `problems` the real inputs go through,
which finds nothing in them.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest
import yaml

from tests.glass_trees.test_govuk_timeline_scenario import _find_file, census_of, cited, left_out_sentence, model_fields

BUILD = Path(__file__).resolve().parents[2]
ROOT = BUILD.parent
CORE = ROOT / "OspreyFlow_Core"
PAGES = CORE / "apps" / "pages"
SPEC = BUILD / "spec"

SPEC_08 = SPEC / "08_ACCEPTANCE_SCENARIOS.md"
FUNCTIONS = PAGES / "FUNCTIONS.yaml"
ROUTES = PAGES / "tree-govuk" / "routes.yaml"
PAGE_TESTS = {
    "explore.test.ts": PAGES / "test" / "govuk" / "explore.test.ts",
    "connections.test.ts": PAGES / "test" / "govuk" / "connections.test.ts",
    # GG4g2: the pathfinder's page, and the live graph's lit half's own logic (its keyboard cases are `keyboard/live-graph.spec.ts`'s).
    "paths.test.ts": PAGES / "test" / "govuk" / "paths.test.ts",
    "live-paths.test.ts": PAGES / "test" / "govuk" / "live-paths.test.ts",
}
KEYBOARD_TEST = PAGES / "test" / "govuk" / "keyboard" / "explore.spec.ts"
SCRIPTS_OFF_TEST = PAGES / "test" / "govuk" / "scripts-off" / "explore.spec.ts"
WORDS = PAGES / "server" / "views" / "exploreWords.ts"
PAGE_LIST = PAGES / "server" / "pageList.ts"
EXPLORE_MODELS = CORE / "packages" / "schemas" / "explore.py"
DOMAIN = CORE / "packages" / "schemas" / "domain.py"
SEARCH = CORE / "services" / "api" / "search.py"

SECTION = "## Scenario EX"
ID = re.compile(r"^EX\d+$")
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(EX\d+): """)
EXPECTED_IDS = [f"EX{n}" for n in range(1, 37)]

#: Each page: its module, its path, its FUNCTIONS row, the row's journeys kept before the scenario's ids, and the ids it carries.
SHARED = [f"EX{n}" for n in range(15, 23)]
PAGES_OF: dict[str, dict[str, Any]] = {
    "explore": {
        "module": PAGES / "server" / "explore.ts",
        "export": "explorePage",
        "path": "/cases/explore",
        "row": "graph-extras",
        # B21 is the pathfinder's (GG4g's correction), so it moved to the `pathfinder` row with GG4g2.
        "journeys": ["A9"],
        "ids": [f"EX{n}" for n in range(1, 10)] + SHARED,
    },
    "connections": {
        "module": PAGES / "server" / "connections.ts",
        "export": "connectionsPage",
        "path": "/cases/connections",
        "row": "find-connections",
        "journeys": [],
        "ids": [f"EX{n}" for n in range(10, 15)] + SHARED,
    },
    "paths": {
        "module": PAGES / "server" / "paths.ts",
        "export": "pathsPage",
        "path": "/cases/paths",
        "row": "pathfinder",
        "journeys": ["B21"],
        "ids": [f"EX{n}" for n in range(23, 37)],
    },
}
#: The new rows' own cells: Find connections (GG4g question 2 (a)), and the pathfinder (GG4g2: one page is one row), each its own
#: function, as GR4a's board page was given its own row.
NEW_ROWS = [
    {"id": "find-connections", "name": "Find connections", "where": "apps/workspace/src/connections/", "slice": "GG4g"},
    {"id": "pathfinder", "name": "The pathfinder: the shortest routes between two items", "where": "apps/workspace/src/canvas/PathfinderOverlay.tsx, apps/workspace/src/canvas/PathfinderErrorOverlay.tsx", "slice": "GG4g2"},
]

#: Each model the pages read, and the file it is defined in.
MODELS: dict[str, Path] = {
    "TypeCounts": EXPLORE_MODELS,
    "RankedNodes": EXPLORE_MODELS,
    "RankedNode": EXPLORE_MODELS,
    "RankedLinks": EXPLORE_MODELS,
    "RankedLink": EXPLORE_MODELS,
    "BusiestDays": EXPLORE_MODELS,
    "BusyDay": EXPLORE_MODELS,
    "Groups": EXPLORE_MODELS,
    "Group": EXPLORE_MODELS,
    "Bridge": EXPLORE_MODELS,
    "WhatsNew": EXPLORE_MODELS,
    "LoadSummary": EXPLORE_MODELS,
    "ConfirmedNode": EXPLORE_MODELS,
    "MarkedNode": EXPLORE_MODELS,
    "Connections": DOMAIN,
    "Path": DOMAIN,
    "SuggestResponse": SEARCH,
}

#: What each behaviour of the brief's table is, by id: a behaviour with no scenario is one nobody will build or test.
BRIEF: dict[str, tuple[str, ...]] = {
    "1 what the case holds": ("EX1",),
    "2 most connected, total 3,204": ("EX2",),
    "3 the last page": ("EX3",),
    "4 by entity type, one opened": ("EX4",),
    "5 busiest links": ("EX5",),
    "6 groups past the cap": ("EX7",),
    "7 what's new": ("EX8",),
    "8 no id anywhere": ("EX9",),
    "9 names matched, ends chosen": ("EX10",),
    "10 widened to 3 degrees": ("EX11",),
    "11 more at a degree": ("EX12",),
    "12 no route up to the reach": ("EX13",),
    "13 the same node twice": ("EX14",),
    "14 every refusal: one 404": ("EX15",),
    "15 the strict reader": ("EX16",),
    "16 the Conduit fails, or 401": ("EX17",),
    "17 keyboard and scripts off": ("EX18",),
    # GG4g2's table.
    "paths 1 the routes as a table, the body exact": ("EX23",),
    "paths 2 no route": ("EX24",),
    "paths 3 past the ceilings, nothing sent": ("EX25",),
    "paths 4 the same item twice": ("EX26",),
    "paths 5 the hidden hop (rule 4)": ("EX27",),
    "paths 6 a hidden end as an unknown one": ("EX28",),
    "paths 7 the case's refusals": ("EX29",),
    "paths 8 no right to investigate": ("EX30",),
    "paths 9 Find paths… lit, Next route": ("EX33",),
    "paths 10 an item not on the graph": ("EX34",),
    "paths 11 Escape on the result and the error": ("EX35",),
    "paths 12 no internal id": ("EX31",),
    "paths 13 keyboard": ("EX32",),
    "paths B21 on the GOV.UK tree": ("EX36",),
}

PROSE: tuple[tuple[str, str], ...] = (
    ("what the page is", "**What the page is.**"),
    ("who may see it", "**Who may see it.**"),
    ("scripts off", "**Works with scripts off.**"),
    ("what it leaves out", "**Left out, by field name.**"),
    ("the refusal", "**the same 404 page, words and status, as a path nothing serves**"),
    ("read-only", "read-only"),
    ("the Default tree", "answers `/cases/explore` and `/cases/connections` as paths nothing serves"),
    ("the filtering rule", "filter nothing after the answer comes"),
    ("all shown only when whole", '**"All 7 shown." is said only when every one is on the page**'),
    ("no option past the cap", "offers no option, since this read-only page can take none of rule 2's three"),
    ("exactly the two ends", 'with exactly `{"source", "target"}`'),
    ("each degree its own group", "so each degree keeps its own group and a longer route never hides a shorter one"),
)


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def section_of(spec_08: str) -> str:
    start = spec_08.find(SECTION)
    if start == -1:
        return ""
    end = spec_08.find("\n## ", start + 1)
    return spec_08[start : end if end != -1 else len(spec_08)]


def rows_of(section: str) -> dict[str, list[str]]:
    rows: dict[str, list[str]] = {}
    for line in section.splitlines():
        if not line.startswith("| EX"):
            continue
        cells = [cell.strip() for cell in line.strip().strip("|").split(" | ")]
        if len(cells) == 5:
            rows[cells[0]] = cells[1:]
    return rows


def inputs() -> dict[str, Any]:
    return {
        "spec_08": read(SPEC_08),
        "functions": yaml.safe_load(read(FUNCTIONS))["functions"],
        "routes": yaml.safe_load(read(ROUTES))["routes"],
        "page_tests": {name: read(path) for name, path in PAGE_TESTS.items()},
        "modules": {name: read(page["module"]) for name, page in PAGES_OF.items()},
        "page_list": read(PAGE_LIST),
        "words": read(WORDS),
        "models": {name: read(path) for name, path in MODELS.items()},
    }


# ---------------------------------------------------------------------------------------------------- the checks


def scenario_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    section = section_of(data["spec_08"])
    if not section:
        return [f"spec/08 has no section headed {SECTION!r}"]
    rows = rows_of(section)
    if list(rows) != EXPECTED_IDS:
        found.append(f"the scenario's ids are {list(rows)}, not {EXPECTED_IDS}")
    titled: dict[str, set[str]] = {name: set(TITLE.findall(text)) for name, text in data["page_tests"].items()}
    for row_id, (behaviour, read_from, page_test, tree) in rows.items():
        if not ID.match(row_id):
            found.append(f"{row_id} is not an id of the form EX<number>")
        if not behaviour:
            found.append(f"{row_id} says no behaviour")
        if tree != "GOV.UK":
            found.append(f"{row_id} runs on {tree!r}: the Explore and Find connections pages are the GOV.UK tree's")
        if not read_from:
            found.append(f"{row_id} says nothing of what it was read from")
        # By the backticked names alone: `paths.test.ts` is inside `live-paths.test.ts`.
        named = [name for name in PAGE_TESTS if name in re.findall(r"`([^`]+)`", page_test)]
        if not named:
            found.append(f"{row_id} names no page test")
        for name in named:
            if row_id not in titled[name]:
                found.append(f"{row_id} names {name} but no case of it is titled {row_id}")
    for name, ids in titled.items():
        for row_id in sorted(ids - set(rows)):
            found.append(f"{name} has a case titled {row_id}, which is no scenario")
        for row_id in sorted(ids & set(rows)):
            if name not in re.findall(r"`([^`]+)`", rows[row_id][2]):
                found.append(f"{name} has a case titled {row_id}, but the row does not name {name}")
    for behaviour, ids in BRIEF.items():
        for row_id in ids:
            if row_id not in rows:
                found.append(f"the brief's case {behaviour!r} has no scenario {row_id}")
    return found


def prose_problems(data: dict[str, Any]) -> list[str]:
    section = section_of(data["spec_08"])
    return [f"the scenario does not say {label}: {text!r}" for label, text in PROSE if text not in section]


def citation_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for row_id, cells in rows_of(section_of(data["spec_08"])).items():
        for path, words in cited(cells[1]):
            source = _find_file(path)
            if source is None:
                found.append(f"{row_id} cites {path}, which is not a file")
                continue
            text = read(source)
            found += [f"{row_id}: {path} does not hold {word!r}" for word in words if word not in text]
    return found


def function_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    rows = {row["id"]: row for row in data["functions"]}
    for name, page in PAGES_OF.items():
        row = rows.get(page["row"])
        if row is None:
            found.append(f"the {page['row']} row is missing")
            continue
        ids = [item.strip() for item in row["scenario"].split(",") if item.strip()]
        if ids != page["journeys"] + page["ids"]:
            found.append(f"the {page['row']} row's scenario is {row['scenario']!r}, not {page['journeys'] + page['ids']}")
        # Both functions are incomplete on the GOV.UK tree (starter questions, putting a node or a route on the graph, the pathfinder),
        # so neither row has a route: `scripts/tree_parity.py` reads a route as the function covered.
        if row["route"] != "":
            found.append(f"the {page['row']} row has the route {row['route']!r}: the function is not complete, so its route stays empty")
        if row["status"] != "planned":
            found.append(f"the {page['row']} row's status is {row['status']!r}, not planned")
        if page["path"] in [r.get("route") for r in data["functions"]]:
            found.append(f"a row has the route {page['path']}: the function is not complete")
    for expected in NEW_ROWS:
        new = rows.get(expected["id"])
        if new is not None:
            for key, value in expected.items():
                if new.get(key) != value:
                    found.append(f"the {expected['id']} row's {key} is {new.get(key)!r}, not {value!r}")
    if "apps/workspace/src/connections/" in rows.get("graph-extras", {}).get("where", ""):
        found.append("the graph-extras row still names apps/workspace/src/connections/, which the find-connections row now holds")
    return found


def route_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for page in PAGES_OF.values():
        if data["routes"].count(page["path"]) != 1:
            found.append(f"the route list holds {page['path']} {data['routes'].count(page['path'])} times, not once")
    if len(set(data["routes"])) != len(data["routes"]):
        found.append("the route list names a path twice")
    return found


def module_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for name, page in PAGES_OF.items():
        text = data["modules"][name]
        for label, needle in (
            ("its id", f'id: "{page["row"]}"'),
            ("its path", f'path: "{page["path"]}"'),
            ("the GOV.UK tree alone", 'trees: ["govuk"]'),
            ("GET alone", 'methods: ["GET"]'),
        ):
            if needle not in text:
                found.append(f"the {name} page module does not name {label}: {needle!r}")
        if not re.search(rf"\b{page['export']}\b", data["page_list"]):
            found.append(f"the one table of pages (pageList.ts) does not hold the {name} page")
    return found


def census_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    census = census_of(data["words"])
    sentence = left_out_sentence(section_of(data["spec_08"]))
    for model, source in data["models"].items():
        parsed = model_fields(source, model)
        if parsed is None:
            found.append(f"the model {model} is not in its source")
            continue
        fields, excluded = parsed
        if model not in census:
            found.append(f"the pages' census has no line for {model}")
            continue
        drawn, left = census[model]
        for field in sorted(set(fields) - set(drawn) - set(left)):
            found.append(f"{model}.{field} is neither drawn by the pages nor named as left out")
        for field in sorted((set(drawn) | set(left)) - set(fields)):
            found.append(f"the census names {model}.{field}, which the model does not have")
        for field in sorted(set(drawn) & set(left)):
            found.append(f"the census has {model}.{field} both drawn and left out")
        for field in sorted(excluded & (set(drawn) | set(left))):
            found.append(f"{model}.{field} is never on the wire, but the pages' strict reader requires it")
        if sorted(sentence.get(model, [])) != sorted(left):
            found.append(f"the scenario's left-out sentence names {sentence.get(model, [])} of {model}, the pages leave out {left}")
    for model in sorted(set(census) - set(data["models"])):
        found.append(f"the census has a line for {model}, which no route the pages read answers")
    for model in sorted(set(sentence) - set(data["models"])):
        found.append(f"the scenario's left-out sentence names {model}, which the pages do not read")
    return found


CHECKS = (scenario_problems, prose_problems, citation_problems, function_problems, route_problems, module_problems, census_problems)


def placement_problems(spec_08: str) -> list[str]:
    names = [line.split(" — ")[0].removeprefix("## Scenario ") for line in spec_08.splitlines() if line.startswith("## Scenario ")]
    if names.count("EX") != 1:
        return [f"spec/08 has {names.count('EX')} Scenario EX sections, not one"]
    at = names.index("EX")
    found: list[str] = []
    if "TL" not in names[:at]:
        found.append("Scenario EX comes before Scenario TL")
    if "S" not in names[at + 1 :]:
        found.append("Scenario EX comes after Scenario S")
    return found


# ---------------------------------------------------------------------------------------------------- the real inputs


def test_the_real_inputs_have_no_problem() -> None:
    data = inputs()
    for check in CHECKS:
        assert check(data) == [], check.__name__


def test_every_scenario_has_a_page_test_and_back() -> None:
    assert scenario_problems(inputs()) == []
    assert KEYBOARD_TEST.is_file(), "EX18 names keyboard/explore.spec.ts, which is not a file"
    assert SCRIPTS_OFF_TEST.is_file(), "EX18 names scripts-off/explore.spec.ts, which is not a file"
    section = section_of(read(SPEC_08))
    for name in ("keyboard/explore.spec.ts", "scripts-off/explore.spec.ts", "test_govuk_explore_scenario.py"):
        assert name in section, name


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(inputs()) == []


def test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off() -> None:
    assert prose_problems(inputs()) == []


def test_the_two_rows_carry_the_scenario_and_no_route() -> None:
    assert function_problems(inputs()) == []


def test_the_route_list_holds_each_path_once() -> None:
    assert route_problems(inputs()) == []


def test_the_page_modules_are_the_rows_at_their_paths() -> None:
    assert module_problems(inputs()) == []


def test_the_field_census_is_the_models_fields() -> None:
    assert census_problems(inputs()) == []


def test_the_scenario_sits_after_the_timeline_s_and_before_the_studio_s() -> None:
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
        data["spec_08"] = "\n".join(line for line in data["spec_08"].splitlines() if not line.startswith(f"| {row_id} |"))

    return plant


def _in_section(old: str, new: str, every: bool = False) -> Callable[[dict[str, Any]], None]:
    """A change inside Scenario EX's own section (other scenarios carry some of the same sentences)."""

    def plant(data: dict[str, Any]) -> None:
        section = section_of(data["spec_08"])
        assert old in section, f"the plant's anchor {old!r} is not in Scenario EX"
        changed = section.replace(old, new) if every else section.replace(old, new, 1)
        data["spec_08"] = data["spec_08"].replace(section, changed, 1)

    return plant


def _tree_of_row(row_id: str, tree: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        lines = data["spec_08"].splitlines()
        index = next(i for i, line in enumerate(lines) if line.startswith(f"| {row_id} |"))
        assert lines[index].endswith("| GOV.UK |")
        lines[index] = lines[index][: -len("| GOV.UK |")] + f"| {tree} |"
        data["spec_08"] = "\n".join(lines)

    return plant


def _page_test(name: str, old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        assert old in data["page_tests"][name], f"the plant's anchor {old!r} is not in {name}"
        data["page_tests"][name] = data["page_tests"][name].replace(old, new, 1)

    return plant


def _module(name: str, old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        assert old in data["modules"][name], f"the plant's anchor {old!r} is not in the {name} module"
        data["modules"][name] = data["modules"][name].replace(old, new, 1)

    return plant


def _words(old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        assert old in data["words"], f"the plant's anchor {old!r} is not in exploreWords.ts"
        data["words"] = data["words"].replace(old, new, 1)

    return plant


def _model(model: str, old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        assert old in data["models"][model], f"the plant's anchor {old!r} is not in {model}'s source"
        data["models"][model] = data["models"][model].replace(old, new, 1)

    return plant


def _row(row_id: str, **changes: Any) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        next(r for r in data["functions"] if r.get("id") == row_id).update(changes)

    return plant


PLANTS: list[tuple[str, Callable[[dict[str, Any]], None], Callable[[dict[str, Any]], list[str]], str]] = [
    ("a scenario row removed", _without_row("EX7"), scenario_problems, "not ["),
    ("a page test case with no scenario row", _without_row("EX21"), scenario_problems, "which is no scenario"),
    ("a row run on the other tree", _tree_of_row("EX11", "Default"), scenario_problems, "EX11 runs on"),
    ("a case retitled so the page test names no EX4", _page_test("explore.test.ts", 'it("EX4: ', 'it("EX44: '), scenario_problems, "titled EX4"),
    (
        "a connections case under an Explore row",
        _page_test("connections.test.ts", 'it("EX12: ', 'it("EX2: '),
        scenario_problems,
        "the row does not name connections.test.ts",
    ),
    ("the refusal sentence left out", _in_section("**the same 404 page, words and status, as a path nothing serves**", "a refusal"), prose_problems, "the refusal"),
    ("scripts off left out", _in_section("**Works with scripts off.**", "**Works.**"), prose_problems, "scripts off"),
    (
        "every degree's group left out",
        _in_section("so each degree keeps its own group and a longer route never hides a shorter one", "so the last degree is shown"),
        prose_problems,
        "each degree its own group",
    ),
    (
        "words a source does not hold",
        _in_section('`packages/schemas/explore.py` "Both ends, so the pair can be named without another read."', '`packages/schemas/explore.py` "Both ends, read again."'),
        citation_problems,
        "does not hold",
    ),
    (
        "a path that is not a file",
        _in_section('`packages/schemas/domain.py` "CONNECTIONS_SHOWN: Final[int] = 10"', '`packages/schemas/paths.py` "CONNECTIONS_SHOWN: Final[int] = 10"'),
        citation_problems,
        "which is not a file",
    ),
    ("the Explore row without its scenario", _row("graph-extras", scenario="A9, B21"), function_problems, "graph-extras row's scenario"),
    ("the Explore row without its journeys", _row("graph-extras", scenario=", ".join(PAGES_OF["explore"]["ids"])), function_problems, "graph-extras row's scenario"),
    ("the Explore row routed while incomplete", _row("graph-extras", route="/cases/explore"), function_problems, "stays empty"),
    ("the connections row routed while incomplete", _row("find-connections", route="/cases/connections"), function_problems, "stays empty"),
    ("the connections row's where moved", _row("find-connections", where="apps/workspace/src/explore/"), function_problems, "find-connections row's where"),
    ("the old row still naming Find connections", _row("graph-extras", where="apps/workspace/src/explore/, apps/workspace/src/connections/"), function_problems, "still names"),
    ("the connections row removed", lambda d: d.update(functions=[r for r in d["functions"] if r["id"] != "find-connections"]), function_problems, "row is missing"),
    ("the pathfinder row without B21", _row("pathfinder", scenario=", ".join(PAGES_OF["paths"]["ids"])), function_problems, "pathfinder row's scenario"),
    ("the pathfinder page under the Explore row", _module("paths", 'id: "pathfinder"', 'id: "graph-extras"'), module_problems, "its id"),
    ("a live case titled as a page case", _page_test("live-paths.test.ts", 'it("EX34: ', 'it("EX24: '), scenario_problems, "the row does not name live-paths.test.ts"),
    ("the Explore path listed twice", lambda d: d["routes"].append("/cases/explore"), route_problems, "not once"),
    ("the connections path left out", lambda d: d["routes"].remove("/cases/connections"), route_problems, "not once"),
    ("the Explore page at another path", _module("explore", 'path: "/cases/explore"', 'path: "/explore"'), module_problems, "its path"),
    ("the connections page for both trees", _module("connections", 'trees: ["govuk"]', 'trees: ["default", "govuk"]'), module_problems, "GOV.UK tree alone"),
    ("the connections page answering POST", _module("connections", 'methods: ["GET"]', 'methods: ["GET", "POST"]'), module_problems, "GET alone"),
    ("the Explore page under another row", _module("explore", 'id: "graph-extras"', 'id: "search"'), module_problems, "its id"),
    (
        "a page left out of the table of pages",
        lambda d: d.update(page_list=d["page_list"].replace("connectionsPage", "somethingElse")),
        module_problems,
        "does not hold the connections page",
    ),
    ("a field added to a ranking", _model("RankedNodes", "    nodes: list[RankedNode]\n", "    nodes: list[RankedNode]\n    hidden: int = 0\n"), census_problems, "RankedNodes.hidden is neither drawn"),
    ("a field added to a route", _model("Path", "    length: int\n", "    length: int\n    cost: float = 0.0\n"), census_problems, "Path.cost is neither drawn"),
    ("a census name for no field", _words('left: ["end"]', 'left: ["end", "weekday"]'), census_problems, "BusyDay.weekday, which the model does not have"),
    ("a left-out field dropped from the scenario's sentence", _in_section("Of `ConfirmedNode`: `confirmed_by`.", "Of `ConfirmedNode`: none."), census_problems, "left-out sentence names"),
    ("a field both drawn and left out", _words('left: ["end"]', 'left: ["end", "count"]'), census_problems, "both drawn and left out"),
    (
        "a field taken off the wire that the reader still requires",
        _model("Path", "    length: int\n", "    length: int = Field(default=0, exclude=True)\n"),
        census_problems,
        "never on the wire",
    ),
    ("a census line for a model no route answers", _words("  TypeCounts: {", "  SharedContacts: { drawn: [], left: [] },\n  TypeCounts: {"), census_problems, "which no route the pages read answers"),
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
