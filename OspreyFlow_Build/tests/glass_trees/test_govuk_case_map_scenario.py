"""Scenario MP's case-map rows: a case's saved view's places on a map, read-only, with a table of the same places, on the GOV.UK tree
(slice GG5b2; ADR-152 decisions 1, 3, 5, 6, 8 and 9; the owner's standing (a) to GG5b2's questions 1, 2 and 8).

**There is no React-first proof** (decision 12 asks for one only "where one exists"): the workspace's map draws the live working set,
never one saved view. The rows are written first, and the page test (`apps/pages/test/govuk/case-map.test.ts`) and its browser cases
(`case-map.spec.ts`) are the proof.

This file holds the document, the page tests, the `map-and-site-plans` row, the route list, the page module and the field census of
`GeometryRecord` in step:

* a case-map row with no case in the test it names, or a case with no row  -> `test_every_row_has_its_case_and_back`
* a row whose cited words are not in the file it cites                     -> `test_every_row_cites_words_that_are_in_the_source`
* the paragraph not saying what the page is, who may see it, scripts off,
  the cap, the refusal, the reads, or what it leaves out                   -> `test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off`
* the row without GG5b2 or the case-map ids, or given a route before I8    -> `test_the_map_row_carries_the_slice_and_its_ids_and_no_route`
* the page's path not in the route list, or listed twice                   -> `test_the_route_list_holds_the_page_s_path_once`
* the page module not the row's, at the path, for the GOV.UK tree alone,
  answering GET alone, or not in the one table of pages                    -> `test_the_page_module_is_the_map_rows_at_its_path`
* a field of `GeometryRecord` neither drawn, checked nor named as left out,
  or the scenario's left-out sentence not the census's                     -> `test_the_field_census_is_the_models_fields`

`GeometryRecord` is read from its source by `ast`, so a field added to it fails this test until the page draws it or the scenario names
it as left out. The view's own fields are GG2b's census (`test_govuk_saved_view_scenario.py`), which this page reads through the same
strict reader. It checks its own path once, never the whole route list or a count of pages (`test_route_pins.py`).

THE FOLDERS THIS TEST WALKS: none. It reads named files only, by path, and plants every fault in an in-memory copy of what it read.
Every planted fault is the real inputs with one thing changed (rule 15), run through the same checks the real inputs go through.
"""

from __future__ import annotations

import ast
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
PAGE_TEST = PAGES / "test" / "govuk" / "case-map.test.ts"
BROWSER_TEST = PAGES / "test" / "govuk" / "case-map.spec.ts"
PAGE_MODULE = PAGES / "server" / "caseMap.ts"
WORDS = PAGES / "server" / "views" / "caseMapWords.ts"
PAGE_LIST = PAGES / "server" / "pageList.ts"
ANALYTICS = CORE / "packages" / "schemas" / "analytics.py"

# The case map's own heading in full: since STUDIO1, spec/08 also has the proposed link types' "Scenario MP" (IS2d), and before this one.
SECTION = "## Scenario MP — A case's map"
PARAGRAPH = "**The case map (slice GG5b2"
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|'|`)(MP\d+): """)
PATH = "/cases/map"
ROW = "map-and-site-plans"
SLICE = "GG5b2"
#: GG5b1's rows come first (no page); GG5b2's case-map rows follow them.
CASE_MAP_IDS = [f"MP{n}" for n in range(20, 35)]
#: GG5d1's rows (the place search and the gazetteers) follow GG5b2's, with their own test files.
PLACES_IDS = [f"MP{n}" for n in range(35, 49)]
PLACES_TEST = PAGES / "test" / "govuk" / "map-places.test.ts"
PLACES_KEYBOARD = PAGES / "test" / "govuk" / "keyboard" / "case-map.spec.ts"
#: GG5e1's site plan rows follow GG5d1's, with their own page and tests (the `site-plans` row of FUNCTIONS.yaml).
#: GG5e2 (rotation and pitch) adds MP66 to MP76 to the same page and tests.
SITE_IDS = [f"MP{n}" for n in range(49, 77)]
SITE_TESTS = {
    "site-plans.test.ts": PAGES / "test" / "govuk" / "site-plans.test.ts",
    "site-plans.spec.ts": PAGES / "test" / "govuk" / "site-plans.spec.ts",
    "keyboard/sites.spec.ts": PAGES / "test" / "govuk" / "keyboard" / "sites.spec.ts",
}
BROWSER_ONLY = {"MP31"}
#: GG5f's rows: the graph drawn over the case map (Sigma 4 through `@sigma/layer-maplibre`), with their own test files; rewritten by
#: 0.7.5 batch 7 (piece 2; R29: the map library owns the camera, places and links are the map's own layers), same ids.
GRAPH_IDS = [f"MP{n}" for n in range(77, 92)]
#: GG5b1's two rows of its second round on the Mac (the built glyph list, no glyph installed), written as MP20 and MP21 there
#: and renumbered after GG5f's at EXT1's catch-up (30 November 2026); they are GG5b1's, with MP1 to MP19.
GLYPH_IDS = ["MP92", "MP93"]
#: 0.7.5 batch 6's rows (the map and the site plans, 2 December 2026), its own block after GG5b1's later rows. Applied at batch
#: 6's landing from the batch's diff.
BATCH6_IDS = [f"MP{n}" for n in range(94, 106)]
#: 0.7.5 batch 7's rows (the owner's rulings R68, the Graph | Map switch and the graph's map, and R32/R62, Play on the map; spec
#: commit 7ea28096c), their own block after batch 6's: the section's newest, so its last.
# FC1 (C-0154, Q3 (a)): MP110 to MP113, the case's own map only, join R68's block, whose map they make the only one.
R68_IDS = [f"MP{n}" for n in range(106, 114)]
#: P8's rows (R231, 7 December 2026; spec commit 65ac0e84d): whom to play lists, and the player over the map; named by their own
#: tests (TL1 ..., TM5, MT9), not titled MPnnn. The section's newest block, so its last, after R68's.
R231_IDS = [f"MP{n}" for n in range(114, 119)]
GRAPH_TESTS = {
    "case-map-graph.test.ts": PAGES / "test" / "govuk" / "case-map-graph.test.ts",
    "keyboard/case-map-camera.spec.ts": PAGES / "test" / "govuk" / "keyboard" / "case-map-camera.spec.ts",
}

#: What each behaviour of the brief is, by id: a behaviour with no row is one nobody will build or test.
BRIEF: dict[str, str] = {
    "1 scripts on, 12 circles, the table of 12": "MP20",
    "2 scripts off, the table whole, positions in words": "MP21",
    "3 a Person's geometry_ref not placed": "MP22",
    "4 an unresolved reference absent": "MP23",
    "5 two readers, each their own reads": "MP24",
    "6 one read of each, the unique references": "MP25",
    "7 a basemap not built, in the page's words": "MP26",
    "8 no located place": "MP27",
    "9 past the cap": "MP28",
    "10 every refusal, one 404": "MP29",
    "11 colours and names": "MP30",
    "12 keyboard and scripts off": "MP31",
    "13 no internal id": "MP32",
    "14 the moved steps": "MP33",
    "15 the page's own path": "MP34",
    # GG5f's table.
    "graph 1 12 places and 9 links as the map's own layers (batch 7)": "MP77",
    "graph 2 the arrows move and + and - zoom (batch 7)": "MP78",
    "graph 3 no Sigma: the map's own layers (batch 7)": "MP79",
    "graph 4 a link with an unlocated end": "MP80",
    "graph 5 readiness of the case's layers (batch 7)": "MP81",
    "graph 6 no WebGL 2": "MP82",
    "graph 7 the scoped allow-list": "MP83",
    "graph 8 I20 and the pin": "MP84",
    "graph 9 the policy and other origins": "MP85",
    "graph 10 shapes, and 3D by their heights (batch 7)": "MP86",
    "graph 11 turning and tilting (batch 7)": "MP87",
    "graph 12 scripts off": "MP88",
    "graph 13 two readers": "MP89",
    "graph 14 over the cap": "MP90",
    "graph 15 keyboard": "MP91",
}


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def _find_file(name: str) -> Path | None:
    for base in (BUILD, CORE, ROOT):
        candidate = base / name
        if candidate.is_file():
            return candidate
    return None


def section_of(spec_08: str) -> str:
    start = spec_08.find(SECTION)
    if start == -1:
        return ""
    end = spec_08.find("\n## ", start + 1)
    return spec_08[start : end if end != -1 else len(spec_08)]


def paragraph_of(section: str) -> str:
    start = section.find(PARAGRAPH)
    if start == -1:
        return ""
    end = section.find("\n\n", start)
    return section[start : end if end != -1 else len(section)]


def rows_of(section: str) -> dict[str, list[str]]:
    rows: dict[str, list[str]] = {}
    for line in section.splitlines():
        if not line.startswith("| MP"):
            continue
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


def model_fields(source: str, name: str) -> list[str] | None:
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.ClassDef) and node.name == name:
            return [
                item.target.id
                for item in node.body
                if isinstance(item, ast.AnnAssign) and isinstance(item.target, ast.Name) and item.target.id != "model_config"
            ]
    return None


def names(listed: str) -> list[str]:
    return re.findall(r'"([^"]+)"', listed)


CENSUS_LINE = re.compile(r"GeometryRecord: \{ drawn: \[([^\]]*)\], checked: \[([^\]]*)\], left: \[([^\]]*)\] \}")


def census_of(words: str) -> tuple[list[str], list[str], list[str]] | None:
    found = CENSUS_LINE.search(words)
    return (names(found.group(1)), names(found.group(2)), names(found.group(3))) if found else None


def left_out_sentence(paragraph: str) -> list[str]:
    found = re.search(r"\*\*Left out, by field name\.\*\* Of `GeometryRecord`: (.*?)\.(?: |$)", paragraph, flags=re.DOTALL)
    return re.findall(r"`(\w+)`", re.sub(r"\([^)]*\)", "", found.group(1))) if found else []


def inputs() -> dict[str, Any]:
    return {
        "spec_08": read(SPEC_08),
        "functions": yaml.safe_load(read(FUNCTIONS))["functions"],
        "routes": tree_parity.govuk_tree_routes(),
        "page_test": read(PAGE_TEST),
        "browser_test": read(BROWSER_TEST),
        "places_test": read(PLACES_TEST),
        "places_keyboard": read(PLACES_KEYBOARD),
        "site_tests": {name: read(path) for name, path in SITE_TESTS.items()},
        "graph_tests": {name: read(path) if path.is_file() else "" for name, path in GRAPH_TESTS.items()},
        "page_module": read(PAGE_MODULE),
        "page_list": read(PAGE_LIST),
        "words": read(WORDS),
        "analytics": read(ANALYTICS),
    }


# ---------------------------------------------------------------------------------------------------- the checks


def scenario_problems(data: dict[str, Any]) -> list[str]:
    section = section_of(data["spec_08"])
    if not section:
        return [f"spec/08 has no section headed {SECTION!r}"]
    rows = rows_of(section)
    found: list[str] = []
    ids = [row_id for row_id in rows if 20 <= int(row_id[2:]) < 35]
    later = [row_id for row_id in rows if 35 <= int(row_id[2:]) < 49]
    sites = [row_id for row_id in rows if 49 <= int(row_id[2:]) < 77]
    graph = [row_id for row_id in rows if 77 <= int(row_id[2:]) < 92]
    if graph != GRAPH_IDS:
        found.append(f"GG5f's rows are {graph}, not {GRAPH_IDS}")
    for row_id in graph:
        _, read_from, tests, tree = rows[row_id]
        if tree != "GOV.UK" or not read_from:
            found.append(f"{row_id} is not the GOV.UK tree's, or says nothing of what it was read from")
        named = [name for name in GRAPH_TESTS if f"`{name}`" in tests]
        if not named:
            found.append(f"{row_id} names none of GG5f's tests")
        for name in named:
            if row_id not in set(TITLE.findall(data["graph_tests"][name])):
                found.append(f"{row_id} names {name}, but no case of it is titled {row_id}")
    titled_graph = set().union(*(set(TITLE.findall(text)) for text in data["graph_tests"].values()))
    for row_id in sorted(titled_graph - set(graph)):
        found.append(f"a case of GG5f's tests is titled {row_id}, which is no row of GG5f's")
    if ids != CASE_MAP_IDS:
        found.append(f"the case-map rows are {ids}, not {CASE_MAP_IDS}")
    if later != PLACES_IDS:
        found.append(f"GG5d1's rows are {later}, not {PLACES_IDS}")
    if sites != SITE_IDS:
        found.append(f"GG5e1's rows are {sites}, not {SITE_IDS}")
    for row_id in sites:
        _, read_from, tests, tree = rows[row_id]
        if tree != "GOV.UK" or not read_from:
            found.append(f"{row_id} is not the GOV.UK tree's, or says nothing of what it was read from")
        named = [name for name in SITE_TESTS if f"`{name}`" in tests]
        if not named:
            found.append(f"{row_id} names none of GG5e1's tests")
        for name in named:
            if row_id not in set(TITLE.findall(data["site_tests"][name])):
                found.append(f"{row_id} names {name}, but no case of it is titled {row_id}")
    titled_sites = set().union(*(set(TITLE.findall(text)) for text in data["site_tests"].values()))
    for row_id in sorted(titled_sites - set(sites)):
        found.append(f"a case of GG5e1's tests is titled {row_id}, which is no row of GG5e1's")
    batch6 = [r for r in rows if r in BATCH6_IDS]
    r68 = [r for r in rows if r in R68_IDS]
    r231 = [r for r in rows if r in R231_IDS]
    first = (
        len(rows) - len(ids) - len(later) - len(sites) - len(graph) - len(GLYPH_IDS) - len(batch6) - len(r68) - len(r231)
    )
    if list(rows)[:first] != [f"MP{n}" for n in range(1, 20)]:
        found.append("GG5b1's rows MP1 to MP19 no longer come first")
    end = len(rows) - len(r68) - len(r231)
    if list(rows)[end - len(batch6) - len(GLYPH_IDS) : end - len(batch6)] != GLYPH_IDS:
        found.append(f"GG5b1's later rows {GLYPH_IDS} are not the last before batch 6's")
    if batch6 != BATCH6_IDS or list(rows)[end - len(batch6) : end] != BATCH6_IDS:
        found.append(f"batch 6's rows are {batch6}, not {BATCH6_IDS} as the last before R68's")
    if r68 != R68_IDS or list(rows)[end : end + len(r68)] != R68_IDS:
        found.append(f"R68's rows are {r68}, not {R68_IDS} as the last before R231's")
    if r231 != R231_IDS or list(rows)[end + len(r68) :] != R231_IDS:
        found.append(f"R231's rows are {r231}, not {R231_IDS} as the section's last")
    for behaviour, row_id in BRIEF.items():
        if row_id not in rows:
            found.append(f"the brief's case {behaviour!r} has no row {row_id}")
    titled_vitest = set(TITLE.findall(data["page_test"]))
    titled_browser = set(TITLE.findall(data["browser_test"]))
    for row_id in ids:
        behaviour, read_from, tests, tree = rows[row_id]
        if not behaviour or not read_from:
            found.append(f"{row_id} says no behaviour, or nothing of what it was read from")
        if tree != "GOV.UK":
            found.append(f"{row_id} runs on {tree!r}: the case map is the GOV.UK tree's")
        if "case-map.test.ts" in tests and row_id not in titled_vitest:
            found.append(f"{row_id} names case-map.test.ts, but no case of it is titled {row_id}")
        if "case-map.spec.ts" in tests and row_id not in titled_browser:
            found.append(f"{row_id} names case-map.spec.ts, but no case of it is titled {row_id}")
        if "case-map.test.ts" not in tests and "case-map.spec.ts" not in tests:
            found.append(f"{row_id} names neither of the page's tests")
        if row_id not in BROWSER_ONLY and "case-map.test.ts" not in tests:
            found.append(f"{row_id} is a server behaviour but names no case of case-map.test.ts")
    for row_id in sorted((titled_vitest | titled_browser) - set(ids)):
        found.append(f"a case of the page's tests is titled {row_id}, which is no case-map row")
    titled_places = set(TITLE.findall(data["places_test"]))
    titled_keys = set(TITLE.findall(data["places_keyboard"]))
    for row_id in later:
        _, read_from, tests, tree = rows[row_id]
        if tree != "GOV.UK" or not read_from:
            found.append(f"{row_id} is not the GOV.UK tree's, or says nothing of what it was read from")
        if "map-places.test.ts" in tests and row_id not in titled_places:
            found.append(f"{row_id} names map-places.test.ts, but no case of it is titled {row_id}")
        if "keyboard/case-map.spec.ts" in tests and row_id not in titled_keys:
            found.append(f"{row_id} names keyboard/case-map.spec.ts, but no case of it is titled {row_id}")
    for row_id in sorted((titled_places | titled_keys) - set(later)):
        found.append(f"a case of GG5d1's tests is titled {row_id}, which is no row of GG5d1's")
    return found


def prose_problems(data: dict[str, Any]) -> list[str]:
    paragraph = " ".join(paragraph_of(section_of(data["spec_08"])).split())
    if not paragraph:
        return [f"Scenario MP has no paragraph starting {PARAGRAPH!r}"]
    found: list[str] = []
    for label, text in (
        ("what the page is", "**What the page is.**"),
        ("the address", "`/cases/map?case=<case id>&view=<view id>`"),
        ("read-only", "read-only"),
        ("scripts off", "**Works with scripts off:**"),
        ("who may see it", "**Who may see it.**"),
        ("the cap", "**Past the cap, nothing:**"),
        ("the refusal", "**the same 404 page, words and status, as a path nothing serves**"),
        ("the reads", "once per render and as the person"),
        ("the filtering rule", "it filters nothing after the answers come"),
        ("an unresolved reference", "not dimmed and not counted"),
        ("no id in the block", "with no node id and no reference"),
        ("what it leaves out", "**Left out, by field name.**"),
        ("the keyboard", "the page offers none of"),
        ("decision 9", "It merges only after WS4b."),
    ):
        if text not in paragraph:
            found.append(f"the case-map paragraph does not say {label}: {text!r}")
    return found


def citation_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for row_id, cells in rows_of(section_of(data["spec_08"])).items():
        if int(row_id[2:]) < 20:
            continue  # GG5b1's rows are its own test's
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
    row = next((r for r in data["functions"] if r.get("id") == ROW), None)
    if row is None:
        return [f"the {ROW} row is missing"]
    found: list[str] = []
    slices = [s.strip() for s in str(row.get("slice", "")).split(",")]
    if SLICE not in slices:
        found.append(f"the {ROW} row's slice is {row.get('slice')!r}, which does not name {SLICE}")
    ids = [s.strip() for s in str(row.get("scenario", "")).split(",") if s.strip()]
    if [i for i in ids if i.startswith("MP")] != CASE_MAP_IDS + PLACES_IDS + GRAPH_IDS:
        found.append(f"the {ROW} row's scenario does not carry the case-map ids {CASE_MAP_IDS + PLACES_IDS + GRAPH_IDS} in order")
    if "GG5d1" not in slices:
        found.append(f"the {ROW} row's slice does not name GG5d1")
    if row.get("route") != "":
        found.append(f"the {ROW} row has the route {row.get('route')!r}: its route stays empty until I8")
    return found


def route_problems(data: dict[str, Any]) -> list[str]:
    count = data["routes"].count(PATH)
    return [] if count == 1 else [f"the route list holds {PATH} {count} times, not once"]


def module_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for label, needle in (
        ("its id", f'id: "{ROW}"'),
        ("its path", f'path: "{PATH}"'),
        ("the GOV.UK tree alone", 'trees: ["govuk"]'),
        ("GET, and POST for the gazetteers (GG5d1)", 'methods: ["GET", "POST"]'),
    ):
        if needle not in data["page_module"]:
            found.append(f"the page module does not name {label}: {needle!r}")
    if not re.search(r"^import \{ caseMapPage \} from \"\./caseMap\.js\";$", data["page_list"], flags=re.MULTILINE):
        found.append("the one table of pages (pageList.ts) does not import the case map page")
    if not re.search(r"^\s+caseMapPage,$", data["page_list"], flags=re.MULTILINE):
        found.append("the one table of pages (pageList.ts) does not list the case map page")
    return found


def census_problems(data: dict[str, Any]) -> list[str]:
    fields = model_fields(data["analytics"], "GeometryRecord")
    if fields is None:
        return ["GeometryRecord is not in packages/schemas/analytics.py"]
    census = census_of(data["words"])
    if census is None:
        return ["caseMapWords.ts declares no GeometryRecord census"]
    drawn, checked, left = census
    named = drawn + checked + left
    found = [f"GeometryRecord.{f} is neither drawn, checked nor named as left out" for f in fields if f not in named]
    found += [f"the census names GeometryRecord.{f}, which the model does not have" for f in named if f not in fields]
    if len(set(named)) != len(named):
        found.append("the census names a field of GeometryRecord twice")
    sentence = left_out_sentence(" ".join(paragraph_of(section_of(data["spec_08"])).split()))
    if sorted(sentence) != sorted(left):
        found.append(f"the scenario's left-out sentence names {sentence}, the page leaves out {left}")
    return found


CHECKS = (scenario_problems, prose_problems, citation_problems, function_problems, route_problems, module_problems, census_problems)


# ---------------------------------------------------------------------------------------------------- the real inputs


def test_the_real_inputs_have_no_problem() -> None:
    data = inputs()
    for check in CHECKS:
        assert check(data) == [], check.__name__


def test_every_row_has_its_case_and_back() -> None:
    assert scenario_problems(inputs()) == []
    assert "test_govuk_case_map_scenario.py" in read(Path(__file__)) and BROWSER_TEST.is_file()


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(inputs()) == []


def test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off() -> None:
    assert prose_problems(inputs()) == []


def test_the_map_row_carries_the_slice_and_its_ids_and_no_route() -> None:
    assert function_problems(inputs()) == []


def test_the_route_list_holds_the_page_s_path_once() -> None:
    assert route_problems(inputs()) == []


def test_the_page_module_is_the_map_rows_at_its_path() -> None:
    assert module_problems(inputs()) == []


def test_the_field_census_is_the_models_fields() -> None:
    assert census_problems(inputs()) == []


# ---------------------------------------------------------------------------------------------------- planted faults (rule 15)


def _replace(key: str, old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        assert old in data[key], f"the plant's anchor {old!r} is not in {key}"
        data[key] = data[key].replace(old, new, 1)

    return plant


def _in_paragraph(old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        paragraph = paragraph_of(section_of(data["spec_08"]))
        assert old in paragraph, f"the plant's anchor {old!r} is not in the case-map paragraph"
        data["spec_08"] = data["spec_08"].replace(paragraph, paragraph.replace(old, new, 1), 1)

    return plant


def _every(key: str, old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        assert old in data[key], f"the plant's anchor {old!r} is not in {key}"
        data[key] = data[key].replace(old, new)

    return plant


def _without_row(row_id: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        data["spec_08"] = "\n".join(line for line in data["spec_08"].splitlines() if not line.startswith(f"| {row_id} |"))

    return plant


def _swap_rows(first: str, second: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        lines = data["spec_08"].splitlines()
        a = next(i for i, line in enumerate(lines) if line.startswith(f"| {first} |"))
        b = next(i for i, line in enumerate(lines) if line.startswith(f"| {second} |"))
        lines[a], lines[b] = lines[b], lines[a]
        data["spec_08"] = "\n".join(lines)

    return plant


def _row(**changes: Any) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        row = next(r for r in data["functions"] if r.get("id") == ROW)
        row.update(changes)

    return plant


def _routes(change: Callable[[list[str]], list[str]]) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        data["routes"] = change(data["routes"])

    return plant


PLANTS: dict[str, tuple[Callable[[dict[str, Any]], list[str]], Callable[[dict[str, Any]], None]]] = {
    "a case-map row taken out": (scenario_problems, _without_row("MP27")),
    "a row's tree changed": (scenario_problems, _replace("spec_08", "| `case-map.test.ts` | GOV.UK |\n| MP34", "| `case-map.test.ts` | Default |\n| MP34")),
    "a case retitled to no row": (scenario_problems, _replace("page_test", 'it("MP27: ', 'it("MP99: ')),
    "a row whose test has no case of it": (scenario_problems, _replace("page_test", 'it("MP22: ', 'it("MP-22: ')),
    "the browser case of the keyboard row taken out": (scenario_problems, _every("browser_test", 'test("MP31: ', 'test("MP-31: ')),
    "a GG5d1 row taken out": (scenario_problems, _without_row("MP42")),
    "a GG5e1 row taken out": (scenario_problems, _without_row("MP55")),
    "a batch 6 row taken out": (scenario_problems, _without_row("MP100")),
    "an R68 row taken out": (scenario_problems, _without_row("MP107")),
    "an R68 row before batch 6's last": (scenario_problems, _swap_rows("MP105", "MP106")),
    "batch 6's rows after R68's": (scenario_problems, _swap_rows("MP94", "MP109")),
    "GG5d1's keyboard cases retitled": (scenario_problems, _every("places_keyboard", 'test("MP48: ', 'test("MP-48: ')),
    "a GG5d1 case retitled to no row": (scenario_problems, _replace("places_test", 'it("MP36: ', 'it("MP93: ')),
    "the row without GG5d1": (function_problems, _row(slice="GG5, GG5b2")),
    "the cited words not in the source": (citation_problems, _replace("spec_08", '"absent, not dimmed"', '"absent, never drawn at all"')),
    "the paragraph's scripts-off sentence taken out": (prose_problems, _in_paragraph("**Works with scripts", "**Without scripts")),
    "the paragraph's filtering rule taken out": (prose_problems, _in_paragraph("nothing after the answers come", "what the answers say")),
    "the row without GG5b2": (function_problems, _row(slice="GG5")),
    "the row given a route": (function_problems, _row(route="/cases/map")),
    "the row's ids out of order": (function_problems, _row(scenario="A1, MP21, MP20")),
    "the path listed twice": (route_problems, _routes(lambda r: [*r, PATH])),
    "the path not listed": (route_problems, _routes(lambda r: [p for p in r if p != PATH])),
    "the page offered to the Default tree too": (module_problems, _replace("page_module", 'trees: ["govuk"]', 'trees: ["govuk", "default"]')),
    "the page answering DELETE": (module_problems, _replace("page_module", 'methods: ["GET", "POST"]', 'methods: ["GET", "POST", "DELETE"]')),
    "the page not in the table of pages": (module_problems, _replace("page_list", "  caseMapPage,\n", "")),
    "a model field not in the census": (census_problems, _replace("analytics", "    geometry_wkb: bytes | None = None\n    handling: Handling\n", "    geometry_wkb: bytes | None = None\n    handling: Handling\n    footprint: str | None = None\n")),
    "a left-out field dropped from the census": (census_problems, _replace("words", '"source_crs", ', "")),
    "the sentence naming a field the census draws": (census_problems, _in_paragraph("`source_y` and `handling`", "`source_y`, `lat` and `handling`")),
}


@pytest.mark.parametrize("name", sorted(PLANTS))
def test_each_planted_fault_is_red(name: str) -> None:
    check, plant = PLANTS[name]
    data = inputs()
    assert check(data) == [], f"{check.__name__} is not green before the plant"
    plant(data)
    assert check(data) != [], f"{check.__name__} did not see: {name}"
