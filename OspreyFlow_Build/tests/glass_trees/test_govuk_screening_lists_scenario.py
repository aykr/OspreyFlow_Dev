"""Scenario SL: the Studio's screening lists as a page of the GOV.UK tree (slice IS5c1; ADR-152 decision 12, "each rebuilt screen's
acceptance scenario is written first, run against today's React screen, then the page is built to pass it").

`spec/08_ACCEPTANCE_SCENARIOS.md` ("Scenario SL", directly after Scenario SN) holds one row per behaviour of the React section
`apps/workspace/src/ingest/sources/ScreeningLists.tsx` that the page rebuilds. Each row names (a) the source it was read from, by path
and by words that must be in that file today, and (b) the page's test that proves it, by id; every row runs on the GOV.UK tree. This
file holds them in step:

* a scenario with no page test, or a page test with no scenario -> `test_the_real_inputs_have_no_problem`
* a row whose words are not in the file it cites                  -> `test_cited_words_that_are_not_in_the_source_are_caught`
* a row on another tree                                            -> `test_a_row_on_another_tree_is_caught`
* the section anywhere but directly after SN                       -> `test_the_section_moved_to_the_end_is_caught`
* the FUNCTIONS row without SL's ids, or without its route         -> `test_the_function_row_without_the_ids_or_its_route_is_caught`
* the page's own path not in the route list once                   -> `test_the_page_s_own_route_is_listed_once`
* the page's words saying "recipe" or "target model"               -> `test_a_forbidden_word_in_the_page_is_caught`
* the module on the wrong tree, or claiming Sources' place         -> `test_the_module_on_the_default_tree_or_with_a_place_is_caught`

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path: `spec/08`, and under
`OspreyFlow_Core`: `apps/pages/FUNCTIONS.yaml`, `apps/pages/tree-govuk/routes.yaml`, `apps/pages/server/pageList.ts`,
`apps/pages/server/screeningLists.ts`, `apps/pages/server/views/screeningListsWords.ts`,
`apps/pages/tree-govuk/studio/screening-lists.njk`, the page's three tests, the walk, and the files a row cites.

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
MODULE = PAGES / "server" / "screeningLists.ts"
WORDS = PAGES / "server" / "views" / "screeningListsWords.ts"
TEMPLATE = PAGES / "tree-govuk" / "studio" / "screening-lists.njk"
WALK = PAGES / "test" / "govuk" / "screeningListsWalk.ts"
PAGE_TESTS = {
    "govuk/screening-lists.test.ts": PAGES / "test" / "govuk" / "screening-lists.test.ts",
    "govuk/screening-lists-manage.test.ts": PAGES / "test" / "govuk" / "screening-lists-manage.test.ts",
    "govuk/keyboard/screening-lists.spec.ts": PAGES / "test" / "govuk" / "keyboard" / "screening-lists.spec.ts",
    "govuk/scripts-off/screening-lists.spec.ts": PAGES / "test" / "govuk" / "scripts-off" / "screening-lists.spec.ts",
}

SECTION = "## Scenario SL"
AFTER = "Scenario SN"
ROW = "studio-screening-lists"
#: The page's own path, and the row's route since IS5c2 made managing the lists a part of the page.
PATH = "/studio/screening-lists"
ID = re.compile(r"^SL\d+$")
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(SL\d+)\b""")
NONE_PREFIX = "none:"
#: The rows that are a duty of the page with no counterpart in the React screen; no other row may cite none.
PAGE_ONLY = {"SL9", "SL12", "SL22", "SL24", "SL25"}
#: What the brief asks of the page, each line with its rows: a line with no row is a behaviour nobody will build or test.
BRIEF: dict[str, tuple[str, ...]] = {
    "two deployment lists, one subscribed: React's seven columns, a row each": ("SL1",),
    "no list imported: React's empty sentence, no table": ("SL2",),
    "access control, the deployment read (rule 4): Manage and a failure's words only on its 200": ("SL3",),
    "access control, the subscription read (rule 4)": ("SL4",),
    "subscribe: one PUT, no body; 303; React's sentence": ("SL5",),
    "stop reading: one DELETE; 303; React's sentence": ("SL6",),
    "an unknown list posted by hand: a list that does not exist's words": ("SL7",),
    "a composite dataset: its words, no button after it": ("SL8",),
    "_csrf missing: refused, nothing sent": ("SL9",),
    "a failure of either read: an alert, never the empty sentence": ("SL10",),
    "keyboard (rule 13): React's subscribe, list and unsubscribe cases": ("SL11",),
    "scripts off": ("SL12",),
    # IS5c2: managing the lists.
    "import a template list: one POST of exactly name, template, location; the banner names it": ("SL13",),
    "the blank template with no mapping: React's Still to give, nothing sent": ("SL14",),
    "list_refused: its detail, the form kept": ("SL15",),
    "refresh: one POST; 303; the outcome in words": ("SL16",),
    "schedule weekly, then by hand only": ("SL17",),
    "schedule_refused: its words, nothing changed": ("SL18",),
    "own list rows, first import": ("SL19",),
    "the management's access control, every read and write (rule 4)": ("SL20",),
    "an unknown list's refresh or schedule": ("SL21",),
    "_csrf missing on each form": ("SL22",),
    "keyboard (rule 13): React's four management cases": ("SL23",),
    "the management with scripts off": ("SL24",),
    "the row: route /studio/screening-lists, listed once": ("SL25",),
}
FORBIDDEN = re.compile(r"\brecipe|target\s+model", re.IGNORECASE)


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
        if not line.startswith("| SL"):
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) == 5 and ID.match(cells[0]):
            out[cells[0]] = cells
    return out


def cited(cell: str) -> list[tuple[str, list[str]]]:
    return [(path, re.findall(r'"([^"]+)"', words)) for path, words in re.findall(r'`([^`]+)`((?:\s*;?\s*"[^"]+")*)', cell)]


def section_follows(spec: str) -> str:
    """The heading of the section SL comes directly after."""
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
        "words": {name: read(path) for name, path in (("screeningListsWords.ts", WORDS), ("screening-lists.njk", TEMPLATE)) if path.is_file()},
    }


def problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    rows = rows_of(data["spec"])
    if not rows:
        return [f"spec/08 has no `{SECTION}` section with scenario rows"]
    if section_follows(data["spec"]) != AFTER:
        found.append(f"Scenario SL follows {section_follows(data['spec'])!r}, not {AFTER}")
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
    by_id = {row["id"]: row for row in data["functions"]}
    row = by_id.get(ROW)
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
    for needle in (f'id: "{ROW}"', f'path: "{PATH}"', 'methods: ["GET", "POST"]', 'trees: ["govuk"]', 'place: "sources"'):
        if needle not in module:
            found.append(f"the page's module does not say {needle}")
    if re.search(r"^\s*place: \{", module, re.M):
        found.append("the page's module claims a place of its own, which is Sources' page's")
    if not re.search(r"^  screeningLists,$", data["page_list"], re.M):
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


def test_there_is_a_scenario_sl_directly_after_sn() -> None:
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


def test_the_walks_subscribe_and_stop_by_keyboard_with_scripts_and_without() -> None:
    """Rule 13: React's three cases, by keyboard, with scripts and without, and nothing is clicked."""
    keyboard = read(PAGE_TESTS["govuk/keyboard/screening-lists.spec.ts"])
    off = read(PAGE_TESTS["govuk/scripts-off/screening-lists.spec.ts"])
    steps = ("opensTheListsByKeyboard", "subscribesByKeyboard", "stopsReadingByKeyboard",
             "importsATemplateList", "importsABlankList", "importsOwnRows", "stopsTheSchedule")
    for text in (keyboard, off):
        assert "withStudio(" in text
        for step in steps:
            assert step in text, step
    assert "javaScriptEnabled: false" in off and "javaScriptEnabled: false" not in keyboard
    walk = read(WALK)
    for needle in ('keyboard.press("Enter")', '"a: Screening lists"', *[f"export async function {step}(" for step in steps]):
        assert needle in walk, needle
    assert ".click(" not in walk


# ---------------------------------------------------------------------------- planted faults


def planted() -> dict[str, Any]:
    return copy.deepcopy(inputs())


def test_a_row_removed_is_caught() -> None:
    data = planted()
    data["spec"] = "\n".join(line for line in data["spec"].splitlines() if not line.startswith("| SL4 |"))
    found = problems(data)
    assert any("has a test for SL4, which is no scenario" in p for p in found)
    assert any("needs SL4" in p for p in found)


def test_a_page_test_renamed_is_caught() -> None:
    data = planted()
    data["tests"]["govuk/screening-lists.test.ts"] = re.sub(r'it\(\s*"SL4: ', 'it("dropped: ', data["tests"]["govuk/screening-lists.test.ts"])
    assert any("SL4 names govuk/screening-lists.test.ts, which has no test titled SL4" in p for p in problems(data))


def test_cited_words_that_are_not_in_the_source_are_caught() -> None:
    data = planted()
    path = "services/api/app.py"
    data["sources"][path] = data["sources"][path].replace("async def dataset_list_subscriptions(", "Planted words.")
    assert any("SL4 cites" in p and "async def dataset_list_s" in p for p in problems(data))


def test_a_row_on_another_tree_is_caught() -> None:
    data = planted()
    data["spec"] = re.sub(r"(\| SL1 \|[^\n]*\|) GOV\.UK \|", r"\1 Default |", data["spec"])
    assert any("SL1 runs on 'Default'" in p for p in problems(data))


def test_a_row_claiming_no_source_is_caught_unless_the_page_alone_has_the_duty() -> None:
    data = planted()
    data["spec"] = re.sub(r"(\| SL7 \| )([^|]*)\|[^|]*\|", r"\1none: the React screen has nothing like this for the page to keep, so cites none | none |", data["spec"])
    assert any("SL7 claims no React source" in p for p in problems(data))


def test_the_section_moved_to_the_end_is_caught() -> None:
    data = planted()
    section = section_of(data["spec"])
    data["spec"] = data["spec"].replace(section, "") + "\n" + section
    assert any("Scenario SL follows" in p for p in problems(data))


def test_the_function_row_without_the_ids_or_its_route_is_caught() -> None:
    data = planted()
    for row in data["functions"]:
        if row["id"] == ROW:
            row["route"] = ""
            row["scenario"] = ""
    found = problems(data)
    assert any(f"{ROW} has the route '', not '{PATH}'" in p for p in found)
    assert any(f"{ROW} does not name ['SL1', 'SL10', 'SL11'" in p for p in found)


def test_the_module_on_the_default_tree_or_with_a_place_is_caught() -> None:
    data = planted()
    data["module"] = data["module"].replace('trees: ["govuk"]', 'trees: ["default"]')
    assert any('trees: ["govuk"]' in p for p in problems(data))
    data = planted()
    data["module"] = data["module"].replace('  trees: ["govuk"],\n', '  trees: ["govuk"],\n  place: { area: "studio", id: "sources" },\n')
    assert any("claims a place of its own" in p for p in problems(data))


def test_the_page_left_out_of_the_page_list_is_caught() -> None:
    data = planted()
    data["page_list"] = data["page_list"].replace("  screeningLists,\n", "")
    assert any("the page list does not hold the page" in p for p in problems(data))


def test_a_forbidden_word_in_the_page_is_caught() -> None:
    for phrase in ("A recipe", "the target model"):
        data = planted()
        data["words"]["screening-lists.njk"] += f"\n<p>{phrase}</p>\n"
        assert any("screening-lists.njk says" in p for p in problems(data)), phrase
