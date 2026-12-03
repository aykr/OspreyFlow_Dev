"""Scenario RN: the Runs place as a page of the GOV.UK tree, each deployed pipeline's runs by day as a table (slice IS5d1), and a
load's revert command shown to whoever may revert one (slice IS5d2; ADR-152
decision 12, "each rebuilt screen's acceptance scenario is written first, run against today's React screen, then the page is built
to pass it").

`spec/08_ACCEPTANCE_SCENARIOS.md` ("Scenario RN", directly after Scenario PB) holds one row per behaviour of the React Runs tab the page
rebuilds. Each row names (a) the source it was read from, by path and by words that must be in that file today, and (b) the page's test
that proves it, by id; every row runs on the GOV.UK tree. This file holds them in step:

* a scenario with no page test, or a page test with no scenario -> `test_the_real_inputs_have_no_problem`
* a row whose words are not in the file it cites                  -> `test_cited_words_that_are_not_in_the_source_are_caught`
* a row on another tree                                            -> `test_a_row_on_another_tree_is_caught`
* the section anywhere but directly after Scenario PB              -> `test_the_section_moved_to_the_end_is_caught`
* the FUNCTIONS row without RN's ids, or without its route (IS5d2) -> `test_the_function_row_without_the_ids_or_the_route_is_caught`
* the page's own path not in the route list once                   -> `test_the_page_s_own_route_is_listed_once`
* the module not the Runs place, or on the Default tree            -> `test_the_module_not_the_runs_place_or_on_the_default_tree_is_caught`
* the page's words saying "recipe" or "publish"                    -> `test_a_forbidden_word_in_the_page_is_caught`
* the walks missing, or clicking                                    -> `test_the_walks_open_a_day_and_run_now_by_keyboard`

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path: `spec/08`, and under
`OspreyFlow_Core`: `apps/pages/FUNCTIONS.yaml`, `apps/pages/tree-govuk/routes.yaml`, `apps/pages/server/pageList.ts`,
`apps/pages/server/runs.ts`, `apps/pages/server/views/runsWords.ts`, `apps/pages/tree-govuk/studio/runs.njk`, the page's three
tests and the revert's, the walk, and the files a row cites.

Every planted fault is the real inputs with one thing changed (rule 15), run through the same `problems` the real inputs go through,
which finds nothing in them.
"""

from __future__ import annotations

import copy
import re
from pathlib import Path
from typing import Any

import yaml

from tests import react_citation
from scripts import tree_parity

BUILD = Path(__file__).resolve().parents[2]
CORE = BUILD.parent / "OspreyFlow_Core"
PAGES = CORE / "apps" / "pages"
SPEC = BUILD / "spec" / "08_ACCEPTANCE_SCENARIOS.md"
FUNCTIONS = PAGES / "FUNCTIONS.yaml"
ROUTES = PAGES / "tree-govuk" / "routes.yaml"
PAGE_LIST = PAGES / "server" / "pageList.ts"
MODULE = PAGES / "server" / "runs.ts"
WORDS = PAGES / "server" / "views" / "runsWords.ts"
TEMPLATE = PAGES / "tree-govuk" / "studio" / "runs.njk"
PAGE_TESTS = {
    "govuk/studio-runs.test.ts": PAGES / "test" / "govuk" / "studio-runs.test.ts",
    "govuk/studio-runs-revert.test.ts": PAGES / "test" / "govuk" / "studio-runs-revert.test.ts",
    "govuk/keyboard/studio-runs.spec.ts": PAGES / "test" / "govuk" / "keyboard" / "studio-runs.spec.ts",
    "govuk/scripts-off/studio-runs.spec.ts": PAGES / "test" / "govuk" / "scripts-off" / "studio-runs.spec.ts",
}
WALK = PAGES / "test" / "govuk" / "studioRunsWalk.ts"

SECTION = "## Scenario RN"
AFTER = "Scenario PB"
ROW = "studio-runs"
#: The page's own path, and since a load's revert (IS5d2) closed the row, the row's route.
PATH = "/studio/runs"
ID = re.compile(r"^RN\d+$")
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(RN\d+)\b""")
NONE_PREFIX = "none:"
PAGE_ONLY = {"RN11"}
BRIEF: dict[str, tuple[str, ...]] = {
    "a table: caption, day headers, pipeline row headers, state in words": ("RN1",),
    "a failed and a held run: needs a person": ("RN2",),
    "a cell chosen: that day's runs in React's words, UTC": ("RN3",),
    "React's two sentences": ("RN4",),
    "runs refused or failing: could not be read": ("RN5",),
    "access control, every read (rule 4)": ("RN6",),
    "a draft is not a row": ("RN7",),
    "one render, no read doubled": ("RN8",),
    "the place": ("RN9",),
    "keyboard (rule 13)": ("RN10",),
    "scripts off": ("RN11",),
    # Slice IS5d2: a load's revert.
    "the command shown to whoever holds revert_loads": ("RN12",),
    "anyone else: the reason, no command and no load id": ("RN13",),
    "revertCommand held to React's": ("RN14",),
    "a run with no load": ("RN15",),
    "the rights unknown: no command (rule 4)": ("RN16",),
    "the row's route, listed once": ("RN17",),
}
FORBIDDEN = re.compile(r"\brecipe|\bpublish|target\s+model", re.IGNORECASE)


def norm(text: str) -> str:
    return re.sub(r"\s+", " ", text)


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def section_of(spec: str) -> str:
    start = spec.find(SECTION)
    if start < 0:
        return ""
    rest = spec[start:]
    end = rest.find("\n## ", len(SECTION))
    return rest if end < 0 else rest[:end]


def rows_of(spec: str) -> dict[str, list[str]]:
    out: dict[str, list[str]] = {}
    for line in section_of(spec).splitlines():
        if not line.startswith("| RN"):
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) == 5 and ID.match(cells[0]):
            out[cells[0]] = cells
    return out


def cited(cell: str) -> list[tuple[str, list[str]]]:
    return [(path, re.findall(r'"([^"]+)"', words)) for path, words in re.findall(r'`([^`]+)`((?:\s*;?\s*"[^"]+")*)', cell)]


def section_follows(spec: str) -> str:
    start = spec.find(SECTION)
    found = re.findall(r"^## (Scenario \w+)", spec[:start], re.M)
    return found[-1] if found else ""


def inputs() -> dict[str, Any]:
    spec = read(SPEC)
    sources: dict[str, str] = {}
    for cells in rows_of(spec).values():
        for path, _ in cited(cells[2]):
            if (CORE / path).is_file():
                sources[path] = read(CORE / path)
    return {
        "spec": spec,
        "tests": {name: read(path) for name, path in PAGE_TESTS.items() if path.is_file()},
        "sources": sources,
        "functions": yaml.safe_load(read(FUNCTIONS))["functions"],
        "routes": tree_parity.govuk_tree_routes(),
        "page_list": read(PAGE_LIST),
        "module": read(MODULE) if MODULE.is_file() else "",
        "words": {name: read(path) for name, path in (("runsWords.ts", WORDS), ("runs.njk", TEMPLATE)) if path.is_file()},
    }


def shown(name: str, body: str) -> str:
    """What a person reads: the template without its comments and expressions, and the words module's `RUNS_WORDS`. Codes and stored
    statuses keep their names (ADR-140 decision 2), so a key such as `published` is not a shown word."""
    if name.endswith(".njk"):
        return re.sub(r"\{\{.*?\}\}|\{%.*?%\}", "", re.sub(r"\{#.*?#\}", "", body, flags=re.S), flags=re.S)
    block = re.search(r"export const RUNS_WORDS = \{.*?\} as const;", body, re.S)
    return block.group(0) if block else body


def route_problems(data: dict[str, Any]) -> list[str]:
    """The page's own path is in the GOV.UK route list, once (it pins no other path: test_route_pins.py)."""
    n = data["routes"].count(PATH)
    return [] if n == 1 else [f"{PATH} is listed {n} times in tree-govuk/routes.yaml, not once"]


def problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    rows = rows_of(data["spec"])
    if not rows:
        return [f"spec/08 has no `{SECTION}` section with scenario rows"]
    if section_follows(data["spec"]) != AFTER:
        found.append(f"Scenario RN follows {section_follows(data['spec'])!r}, not {AFTER}")
    titled = {name: set(TITLE.findall(text)) for name, text in data["tests"].items()}
    for name in PAGE_TESTS:
        if name not in data["tests"]:
            found.append(f"the page test {name} is missing")
    for sid, (_, behaviour, source, page, tree) in rows.items():
        if tree != "GOV.UK":
            found.append(f"{sid} runs on {tree!r}, not on the GOV.UK tree")
        name = page.strip("` ")
        if name not in PAGE_TESTS:
            found.append(f"{sid} names the page test {name!r}, which is not one of {sorted(PAGE_TESTS)}")
        elif sid not in titled.get(name, set()):
            found.append(f"{sid} names {name}, which has no test titled {sid}")
        if behaviour.startswith(NONE_PREFIX) or source == "none":
            if sid not in PAGE_ONLY:
                found.append(f"{sid} claims no React source, but only {sorted(PAGE_ONLY)} may")
            elif not behaviour.startswith(NONE_PREFIX) or len(behaviour) < len(NONE_PREFIX) + 30:
                found.append(f"{sid} claims no React source without saying why")
            continue
        cites = cited(source)
        if not cites:
            found.append(f"{sid} cites no source")
        for path, quoted in cites:
            if react_citation.withdrawn(path):
                continue
            text = data["sources"].get(path)
            if text is None:
                found.append(f"{sid} cites {path}, which is not a file this test reads")
                continue
            if not quoted:
                found.append(f"{sid} cites {path} with no words from it")
            for phrase in quoted:
                if norm(phrase) not in norm(text):
                    found.append(f"{sid} cites {path} for {phrase!r}, which is not in it today")
    for name, ids in titled.items():
        for orphan in sorted(ids - set(rows)):
            found.append(f"{name} has a test for {orphan}, which is no scenario of spec/08")
    for line, ids in BRIEF.items():
        for sid in ids:
            if sid not in rows:
                found.append(f"the brief's line {line!r} needs {sid}, which spec/08 does not have")
    for sid in sorted(set(rows) - {s for ids in BRIEF.values() for s in ids}):
        found.append(f"{sid} answers no line of the brief")
    row = {r["id"]: r for r in data["functions"]}.get(ROW)
    if row is None:
        found.append(f"FUNCTIONS.yaml lacks the {ROW} row")
    else:
        have = {part.strip() for part in row["scenario"].split(",") if part.strip()}
        missing = sorted(set(rows) - have)
        if missing:
            found.append(f"FUNCTIONS row {ROW} does not name {missing}")
        if row["route"] != PATH:
            found.append(f"FUNCTIONS row {ROW} has the route {row['route']!r}, not {PATH!r}")
    found += route_problems(data)
    module = data["module"]
    for needle in (f'id: "{ROW}"', f'path: "{PATH}"', 'methods: ["GET"]', 'trees: ["govuk"]', 'place: { area: "studio", id: "runs" }'):
        if needle not in module:
            found.append(f"the page's module does not say {needle}")
    if not re.search(r"^  studioRuns,$", data["page_list"], re.M):
        found.append("the page list does not hold the page on a line of its own")
    if "runsWords.ts" not in data["words"]:
        found.append("the page's words, server/views/runsWords.ts, are missing")
    for name, body in data["words"].items():
        for hit in FORBIDDEN.finditer(shown(name, body)):
            found.append(f"{name} says {hit.group(0)!r}")
    return found


# ---------------------------------------------------------------------------- the real inputs


def test_there_is_a_scenario_rn_directly_after_pb() -> None:
    spec = read(SPEC)
    assert SECTION in spec
    assert section_follows(spec) == AFTER
    assert len(rows_of(spec)) == len(BRIEF)


def test_the_real_inputs_have_no_problem() -> None:
    assert problems(inputs()) == []


def test_the_page_s_own_route_is_listed_once() -> None:
    data = inputs()
    assert route_problems(data) == []
    assert route_problems({**data, "routes": [r for r in data["routes"] if r != PATH]})
    assert route_problems({**data, "routes": [*data["routes"], PATH]})


def test_the_walks_open_a_day_and_run_now_by_keyboard() -> None:
    """Rule 13: a cell's day opened and Run now or schedule followed, by Tab and Enter, with scripts and without, nothing clicked."""
    keyboard = read(PAGE_TESTS["govuk/keyboard/studio-runs.spec.ts"])
    off = read(PAGE_TESTS["govuk/scripts-off/studio-runs.spec.ts"])
    steps = ("openADaysRuns", "runNowFromRuns")
    for text in (keyboard, off):
        assert "withStudio(" in text
        for step in steps:
            assert step in text, step
    assert "javaScriptEnabled: false" in off and "javaScriptEnabled: false" not in keyboard
    walk = read(WALK)
    for needle in ('keyboard.press("Enter")', "a: Run now or schedule Subscribers (v2)", '"button: Run now"',
                   *[f"export async function {step}(" for step in steps]):
        assert needle in walk, needle
    assert ".click(" not in walk


# ---------------------------------------------------------------------------- planted faults


def planted() -> dict[str, Any]:
    return copy.deepcopy(inputs())


def test_a_row_removed_is_caught() -> None:
    data = planted()
    data["spec"] = "\n".join(line for line in data["spec"].splitlines() if not line.startswith("| RN4 |"))
    found = problems(data)
    assert any("has a test for RN4, which is no scenario" in p for p in found)
    assert any("needs RN4" in p for p in found)


def test_a_page_test_renamed_is_caught() -> None:
    data = planted()
    data["tests"]["govuk/studio-runs.test.ts"] = re.sub(r'it\(\s*"RN4: ', 'it("dropped: ', data["tests"]["govuk/studio-runs.test.ts"])
    assert any("RN4 names govuk/studio-runs.test.ts, which has no test titled RN4" in p for p in problems(data))


def test_cited_words_that_are_not_in_the_source_are_caught() -> None:
    data = planted()
    path = "packages/glass-shared/src/admin/operationsWords.ts"
    data["sources"][path] = data["sources"][path].replace("counts withheld — ", "Planted words.")
    assert any("RN3 cites" in p and "counts withheld — " in p for p in problems(data))


def test_a_row_on_another_tree_is_caught() -> None:
    data = planted()
    data["spec"] = re.sub(r"(\| RN1 \|[^\n]*\|) GOV\.UK \|", r"\1 Default |", data["spec"])
    assert any("RN1 runs on 'Default'" in p for p in problems(data))


def test_a_row_claiming_no_source_is_caught_unless_the_page_alone_has_the_duty() -> None:
    data = planted()
    data["spec"] = re.sub(r"(\| RN4 \| )([^|]*)\|[^|]*\|", r"\1none: the React screen has nothing like this for the page to keep, so cites none | none |", data["spec"])
    assert any("RN4 claims no React source" in p for p in problems(data))


def test_the_section_moved_to_the_end_is_caught() -> None:
    data = planted()
    section = section_of(data["spec"])
    data["spec"] = data["spec"].replace(section, "") + "\n" + section
    assert any("Scenario RN follows" in p for p in problems(data))


def test_the_function_row_without_the_ids_or_the_route_is_caught() -> None:
    data = planted()
    for row in data["functions"]:
        if row["id"] == ROW:
            row["route"] = ""
            row["scenario"] = "B13"
    found = problems(data)
    assert any(f"{ROW} has the route ''" in p for p in found)
    assert any(f"{ROW} does not name ['RN1', 'RN10'" in p for p in found)


def test_the_module_not_the_runs_place_or_on_the_default_tree_is_caught() -> None:
    data = planted()
    data["module"] = data["module"].replace('trees: ["govuk"]', 'trees: ["default"]')
    assert any('trees: ["govuk"]' in p for p in problems(data))
    data = planted()
    data["module"] = data["module"].replace('place: { area: "studio", id: "runs" }', 'place: { area: "studio", id: "pipelines" }')
    assert any("does not say place:" in p for p in problems(data))


def test_the_page_left_out_of_the_page_list_is_caught() -> None:
    data = planted()
    data["page_list"] = data["page_list"].replace("  studioRuns,\n", "")
    assert any("the page list does not hold the page" in p for p in problems(data))


def test_a_forbidden_word_in_the_page_is_caught() -> None:
    for phrase in ("A recipe", "Publish it"):
        data = planted()
        data["words"]["runs.njk"] += f"\n<p>{phrase}</p>\n"
        assert any("runs.njk says" in p for p in problems(data)), phrase
        data = planted()
        data["words"]["runsWords.ts"] = data["words"]["runsWords.ts"].replace('  noRunThatDay: "No run that day.",', f'  noRunThatDay: "{phrase}",')
        assert any("runsWords.ts says" in p for p in problems(data)), phrase
