"""Scenario CH: load rules (the Checks step) as a page of the GOV.UK tree (slice CK1; ADR-152 decision 12, "each rebuilt screen's
acceptance scenario is written first, run against today's React screen, then the page is built to pass it").

`spec/08_ACCEPTANCE_SCENARIOS.md` ("Scenario CH", directly after Scenario PU, the case's Published, which took the place of the retired published packs (R124; C-0953)) holds one row per behaviour of the React load-rules
screen the page rebuilds. Each row names (a) the source it was read from, by path and by words that must be in that file today, and
(b) the page's test that proves it, by id; every row runs on the GOV.UK tree. This file holds them in step:

* a scenario with no page test, or a page test with no scenario -> `test_the_real_inputs_have_no_problem`
* a row whose words are not in the file it cites                  -> `test_cited_words_that_are_not_in_the_source_are_caught`
* a row on another tree                                            -> `test_a_row_on_another_tree_is_caught`
* the FUNCTIONS row without CH's ids, or without its route         -> `test_the_function_row_with_the_wrong_route_or_ids_is_caught`
* the page's own path not in the route list once                   -> `test_the_page_s_own_route_is_listed_once`
* the page's words saying "recipe", "target model" or "Checks on load" -> `test_a_forbidden_word_in_the_page_is_caught`
* the module on the wrong tree, or claiming the Pipelines place    -> `test_the_module_on_the_default_tree_or_claiming_a_place_is_caught`

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path: `spec/08`, and under
`OspreyFlow_Core`: `apps/pages/FUNCTIONS.yaml`, `apps/pages/tree-govuk/routes.yaml`, `apps/pages/server/pageList.ts`,
`apps/pages/server/loadRules.ts`, `apps/pages/server/views/loadRulesWords.ts`, `apps/pages/tree-govuk/studio/load-rules.njk`,
the page's three tests, the walk, and the files a row cites.

Every planted fault is the real inputs with one thing changed (rule 15), run through the same `problems` the real inputs go
through, which finds nothing in them.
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
MODULE = PAGES / "server" / "loadRules.ts"
WORDS = PAGES / "server" / "views" / "loadRulesWords.ts"
TEMPLATE = PAGES / "tree-govuk" / "studio" / "load-rules.njk"
PAGE_TESTS = {
    "govuk/studio-load-rules.test.ts": PAGES / "test" / "govuk" / "studio-load-rules.test.ts",
    "govuk/keyboard/studio-load-rules.spec.ts": PAGES / "test" / "govuk" / "keyboard" / "studio-load-rules.spec.ts",
    "govuk/scripts-off/studio-load-rules.spec.ts": PAGES / "test" / "govuk" / "scripts-off" / "studio-load-rules.spec.ts",
}
WALK = PAGES / "test" / "govuk" / "studioLoadRulesWalk.ts"

SECTION = "## Scenario CH"
ROW = "studio-checks"
#: The page's own path, the row's route: CK1 closes the row.
PATH = "/studio/load-rules"
ID = re.compile(r"^CH\d+$")
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(CH\d+)\b""")
NONE_PREFIX = "none:"
#: The rows that are a duty of the page with no counterpart in the React screen; no other row may cite none.
PAGE_ONLY = {"CH8", "CH10"}
#: What the brief asks of the page, each line with its rows: a line with no row is a behaviour nobody will build or test.
BRIEF: dict[str, tuple[str, ...]] = {
    "the intro, the not-chosen sentence and the four-column table": ("CH1",),
    "save exactly the ticked rules and their hits; the saved sentence": ("CH2",),
    "the rule that always applies": ("CH3",),
    "no rule offered": ("CH4",),
    "checks_refused in its words, the ticks kept": ("CH5",),
    "access control, every read and the write (rule 4)": ("CH6",),
    "no pipeline chosen: the dataset's pipelines as links": ("CH7",),
    "anti-forgery on the save": ("CH8",),
    "keyboard (rule 13)": ("CH9",),
    "scripts off": ("CH10",),
}
#: The Studio's words (ADR-140 decision 2): a recipe is a pipeline, checks on load are load rules.
FORBIDDEN = re.compile(r"\brecipe|target\s+model|checks\s+on\s+load", re.IGNORECASE)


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
        if not line.startswith("| CH"):
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) == 5 and ID.match(cells[0]):
            out[cells[0]] = cells
    return out


def cited(cell: str) -> list[tuple[str, list[str]]]:
    return [(path, re.findall(r'"([^"]+)"', words)) for path, words in re.findall(r'`([^`]+)`((?:\s*;?\s*"[^"]+")*)', cell)]


def section_follows(spec: str) -> str:
    """The heading of the section CH comes directly after."""
    start = spec.find(SECTION)
    before = spec[:start]
    found = re.findall(r"^## (Scenario \w+)", before, re.M)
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
        "words": {name: read(path) for name, path in (("loadRulesWords.ts", WORDS), ("load-rules.njk", TEMPLATE)) if path.is_file()},
    }


def problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    rows = rows_of(data["spec"])
    if not rows:
        return [f"spec/08 has no `{SECTION}` section with scenario rows"]
    if section_follows(data["spec"]) != "Scenario PU":
        found.append(f"Scenario CH follows {section_follows(data['spec'])!r}, not Scenario PU")
    titled = {name: set(TITLE.findall(text)) for name, text in data["tests"].items()}
    for name in PAGE_TESTS:
        if name not in data["tests"]:
            found.append(f"the page test {name} is missing")
    for sid, (_, behaviour, source, page, tree) in rows.items():
        if tree != "GOV.UK":
            found.append(f"{sid} runs on {tree!r}, not on the GOV.UK tree")
        if not behaviour:
            found.append(f"{sid} says nothing of the behaviour")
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
    by_id = {row["id"]: row for row in data["functions"]}
    row = by_id.get(ROW)
    if row is None:
        found.append(f"FUNCTIONS.yaml lacks the {ROW} row")
    else:
        have = sorted(part.strip() for part in row["scenario"].split(",") if part.strip())
        if have != sorted(rows):
            found.append(f"FUNCTIONS row {ROW} names scenarios {have}, not {sorted(rows)}")
        if row["route"] != PATH:
            found.append(f"FUNCTIONS row {ROW} has the route {row['route']!r}, not {PATH!r}")
    found += route_problems(data)
    module = data["module"]
    for needle in (f'id: "{ROW}"', f'path: "{PATH}"', 'methods: ["GET", "POST"]', 'trees: ["govuk"]'):
        if needle not in module:
            found.append(f"the page's module does not say {needle}")
    # It opens with Pipelines as the open place, but is not the Pipelines place: IS4a's page names that (F1).
    if re.search(r"^\s*place:\s*\{", module, re.M):
        found.append("the page's module names a Studio place: the Pipelines place is IS4a's")
    if not re.search(r"^  loadRules,$", data["page_list"], re.M):
        found.append("the page list does not hold the page on a line of its own")
    for name, body in data["words"].items():
        for hit in FORBIDDEN.finditer(body):
            found.append(f"{name} says {hit.group(0)!r}")
    return found


def route_problems(data: dict[str, Any]) -> list[str]:
    """The page's own path is in the GOV.UK route list, once (it pins no other path: test_route_pins.py)."""
    n = data["routes"].count(PATH)
    return [] if n == 1 else [f"{PATH} is listed {n} times in tree-govuk/routes.yaml, not once"]


# ---------------------------------------------------------------------------- the real inputs


def test_there_is_a_scenario_ch_directly_after_the_published_pu() -> None:
    spec = read(SPEC)
    assert SECTION in spec
    assert section_follows(spec) == "Scenario PU"
    assert len(rows_of(spec)) == len(BRIEF)


def test_the_real_inputs_have_no_problem() -> None:
    assert problems(inputs()) == []


def test_the_page_s_own_route_is_listed_once() -> None:
    data = inputs()
    assert route_problems(data) == []
    assert route_problems({**data, "routes": [r for r in data["routes"] if r != PATH]})
    assert route_problems({**data, "routes": [*data["routes"], PATH]})


def test_the_walks_attach_leave_off_hold_and_save_by_keyboard() -> None:
    """Rule 13: a box ticked and one left off with Space, a hold chosen with an arrow key, Save pressed with Enter, with scripts
    and without, and nothing clicked."""
    keyboard = read(PAGE_TESTS["govuk/keyboard/studio-load-rules.spec.ts"])
    off = read(PAGE_TESTS["govuk/scripts-off/studio-load-rules.spec.ts"])
    for text in (keyboard, off):
        assert "withStudio(" in text
        assert "attachLeaveOffHoldAndSave" in text
    assert "javaScriptEnabled: false" in off and "javaScriptEnabled: false" not in keyboard
    walk = read(WALK)
    for needle in ('keyboard.press("Space")', 'keyboard.press("Enter")', 'keyboard.press("ArrowDown")', '"button: Save the load rules"',
                   "export async function attachLeaveOffHoldAndSave("):
        assert needle in walk, needle
    assert ".click(" not in walk


# ---------------------------------------------------------------------------- planted faults


def planted() -> dict[str, Any]:
    return copy.deepcopy(inputs())


def test_a_row_removed_is_caught() -> None:
    data = planted()
    data["spec"] = "\n".join(line for line in data["spec"].splitlines() if not line.startswith("| CH6 |"))
    found = problems(data)
    assert any("has a test for CH6, which is no scenario" in p for p in found)
    assert any("needs CH6" in p for p in found)


def test_a_page_test_renamed_is_caught() -> None:
    data = planted()
    data["tests"]["govuk/studio-load-rules.test.ts"] = re.sub(r'it\(\s*"CH6: ', 'it("dropped: ', data["tests"]["govuk/studio-load-rules.test.ts"])
    assert any("CH6 names govuk/studio-load-rules.test.ts, which has no test titled CH6" in p for p in problems(data))


def test_cited_words_that_are_not_in_the_source_are_caught() -> None:
    data = planted()
    path = "services/api/load_checks.py"
    data["sources"][path] = data["sources"][path].replace("runs after the load commits, so a hit cannot hold its rows.", "Planted words.")
    assert any("CH5 cites" in p and "runs after the load comm" in p for p in problems(data))


def test_a_row_on_another_tree_is_caught() -> None:
    data = planted()
    data["spec"] = re.sub(r"(\| CH1 \|[^\n]*\|) GOV\.UK \|", r"\1 Default |", data["spec"])
    assert any("CH1 runs on 'Default'" in p for p in problems(data))


def test_a_row_claiming_no_source_is_caught_unless_the_page_alone_has_the_duty() -> None:
    data = planted()
    data["spec"] = re.sub(r"(\| CH4 \| )([^|]*)\|[^|]*\|", r"\1none: the React screen has nothing like this for the page to keep, so cites none | none |", data["spec"])
    assert any("CH4 claims no React source" in p for p in problems(data))


def test_the_section_moved_to_the_end_is_caught() -> None:
    data = planted()
    section = section_of(data["spec"])
    data["spec"] = data["spec"].replace(section, "") + "\n" + section
    assert any("Scenario CH follows" in p for p in problems(data))


def test_the_function_row_with_the_wrong_route_or_ids_is_caught() -> None:
    data = planted()
    for row in data["functions"]:
        if row["id"] == ROW:
            row["route"] = ""
            row["scenario"] = ""
    found = problems(data)
    assert any(f"{ROW} has the route ''" in p for p in found)
    assert any(f"{ROW} names scenarios []" in p for p in found)


def test_the_module_on_the_default_tree_or_claiming_a_place_is_caught() -> None:
    data = planted()
    data["module"] = data["module"].replace('trees: ["govuk"]', 'trees: ["default"]')
    assert any('trees: ["govuk"]' in p for p in problems(data))
    data = planted()
    data["module"] = data["module"].replace('  trees: ["govuk"],', '  trees: ["govuk"],\n  place: { area: "studio", id: "pipelines" },')
    assert any("names a Studio place" in p for p in problems(data))


def test_the_page_left_out_of_the_page_list_is_caught() -> None:
    data = planted()
    data["page_list"] = data["page_list"].replace("  loadRules,\n", "")
    assert any("the page list does not hold the page" in p for p in problems(data))


def test_a_forbidden_word_in_the_page_is_caught() -> None:
    for phrase in ("A recipe", "the target model", "Checks on load"):
        data = planted()
        data["words"]["load-rules.njk"] += f"\n<p>{phrase}</p>\n"
        assert any("load-rules.njk says" in p for p in problems(data)), phrase
