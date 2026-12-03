"""Scenario CN: Connect as a page of the GOV.UK tree (slice IS5f1; ADR-152 decision 12, "each rebuilt screen's
acceptance scenario is written first, run against today's React screen, then the page is built to pass it").

`spec/08_ACCEPTANCE_SCENARIOS.md` ("Scenario CN", directly after Scenario SL) holds one row per behaviour of the React screen
`apps/workspace/src/ingest/ConnectScreen.tsx` that the page rebuilds. Each row names (a) the source it was read from, by path
and by words that must be in that file today, and (b) the page's test that proves it, by id; every row runs on the GOV.UK tree. This
file holds them in step:

* a scenario with no page test, or a page test with no scenario -> `test_the_real_inputs_have_no_problem`
* a row whose words are not in the file it cites                  -> `test_cited_words_that_are_not_in_the_source_are_caught`
* a row on another tree                                            -> `test_a_row_on_another_tree_is_caught`
* the section anywhere but directly after SL                       -> `test_the_section_moved_to_the_end_is_caught`
* the FUNCTIONS row without CN's ids, or without its route         -> `test_the_function_row_without_the_ids_or_its_route_is_caught`
* the page's own path not in the route list once                   -> `test_the_page_s_own_route_is_listed_once`
* the page's words saying "recipe" or "target model"               -> `test_a_forbidden_word_in_the_page_is_caught`
* the module on the wrong tree, or claiming a place of its own      -> `test_the_module_on_the_default_tree_or_with_a_place_is_caught`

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
MODULE = PAGES / "server" / "studioConnect.ts"
WORDS = PAGES / "server" / "views" / "connectWords.ts"
TEMPLATE = PAGES / "tree-govuk" / "studio" / "connect.njk"
WALK = PAGES / "test" / "govuk" / "studioConnectWalk.ts"
PAGE_TESTS = {
    "govuk/studio-connect.test.ts": PAGES / "test" / "govuk" / "studio-connect.test.ts",
    "govuk/studio-profile.test.ts": PAGES / "test" / "govuk" / "studio-profile.test.ts",
    "govuk/studio-deduplicate.test.ts": PAGES / "test" / "govuk" / "studio-deduplicate.test.ts",
    "govuk/keyboard/studio-connect.spec.ts": PAGES / "test" / "govuk" / "keyboard" / "studio-connect.spec.ts",
    "govuk/scripts-off/studio-connect.spec.ts": PAGES / "test" / "govuk" / "scripts-off" / "studio-connect.spec.ts",
}

SECTION = "## Scenario CN"
AFTER = "Scenario SL"
ROW = "studio-connect"
#: The page's own path, and the row's route since IS5f3 made Connect whole (Profile and the key).
PATH = "/studio/connect"
ID = re.compile(r"^CN\d+$")
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(CN\d+)\b""")
NONE_PREFIX = "none:"
#: The rows that are a duty of the page with no counterpart in the React screen; no other row may cite none.
PAGE_ONLY = {"CN10", "CN14", "CN20", "CN22", "CN31", "CN32"}
#: What the brief asks of the page, each line with its rows: a line with no row is a behaviour nobody will build or test.
BRIEF: dict[str, tuple[str, ...]] = {
    "a new draft from a file on the server: one POST of exactly ConnectDraftInput; 303; the banner": ("CN1",),
    "editing the draft's legal basis: one PATCH": ("CN2",),
    "no marking chosen: React's Left blank words; no classification sent": ("CN3",),
    "add a unit with scripts off: redrawn, nothing sent": ("CN4",),
    "ready_for_profile false: React's sentence, no Continue link": ("CN5",),
    "source_not_offered: its words, the form kept": ("CN6",),
    "the rights tip: disabled buttons with the reason; forged posts refused": ("CN7",),
    "access control, every read (rule 4)": ("CN8",),
    "a composite case: its words, no form": ("CN9",),
    "_csrf missing: refused, nothing sent": ("CN10",),
    "round 2: an upload, streamed": ("CN11",),
    "round 2: an upload over the cap": ("CN12",),
    "keyboard (rule 13)": ("CN13",),
    "scripts off": ("CN14",),
    # IS5f2: Profile.
    "a profiled source of three columns: the table": ("CN15",),
    "values_masked: the notice, the values as sent": ("CN16",),
    "409 recipe_not_ready_for_profile: React's sentence and the link back": ("CN17",),
    "source_unreadable, connector_not_available, source_handling_incomplete": ("CN18",),
    "Profile's access control (rule 4)": ("CN19",),
    "a body missing a required SourceProfile field": ("CN20",),
    "Profile by keyboard (rule 13)": ("CN21",),
    "Profile with scripts off": ("CN22",),
    # IS5f3: the deduplication key.
    "set a key of two columns, one through a transform": ("CN23",),
    "save with the key untouched: no deduplicate": ("CN24",),
    "clear the key: an empty key": ("CN25",),
    "a several-column binding kept and sent back": ("CN26",),
    "a column the source does not have (422)": ("CN27",),
    "the key's access control (rule 4)": ("CN28",),
    "the transforms catalogue unreadable": ("CN29",),
    "the key by keyboard (rule 13)": ("CN30",),
    "the key with scripts off": ("CN31",),
    "the row: route /studio/connect, listed once": ("CN32",),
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
        if not line.startswith("| CN"):
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) == 5 and ID.match(cells[0]):
            out[cells[0]] = cells
    return out


def cited(cell: str) -> list[tuple[str, list[str]]]:
    return [(path, re.findall(r'"([^"]+)"', words)) for path, words in re.findall(r'`([^`]+)`((?:\s*;?\s*"[^"]+")*)', cell)]


def section_follows(spec: str) -> str:
    """The heading of the section CN comes directly after."""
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
        "words": {name: read(path) for name, path in (("connectWords.ts", WORDS), ("connect.njk", TEMPLATE)) if path.is_file()},
    }


def problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    rows = rows_of(data["spec"])
    if not rows:
        return [f"spec/08 has no `{SECTION}` section with scenario rows"]
    if section_follows(data["spec"]) != AFTER:
        found.append(f"Scenario CN follows {section_follows(data['spec'])!r}, not {AFTER}")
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
    for needle in (f'id: "{ROW}"', f'path: "{PATH}"', 'methods: ["GET", "POST"]', 'trees: ["govuk"]', 'place: "pipelines"'):
        if needle not in module:
            found.append(f"the page's module does not say {needle}")
    if re.search(r"^\s*place: \{", module, re.M):
        found.append("the page's module claims a place of its own, which is Pipelines' page's")
    if not re.search(r"^  studioConnect,$", data["page_list"], re.M):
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


def test_there_is_a_scenario_cn_directly_after_sl() -> None:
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


def test_the_walks_connect_by_keyboard_with_scripts_and_without() -> None:
    """Rule 13: Connect's every control by keyboard, with scripts and without, and nothing is clicked."""
    keyboard = read(PAGE_TESTS["govuk/keyboard/studio-connect.spec.ts"])
    off = read(PAGE_TESTS["govuk/scripts-off/studio-connect.spec.ts"])
    steps = ("createsADraftByKeyboard", "addsAUnitAndSavesByKeyboard", "uploadsAFileByKeyboard", "readsTheProfileByKeyboard", "setsAndClearsTheKeyByKeyboard")
    for text in (keyboard, off):
        assert "withStudio(" in text
        for step in steps:
            assert step in text, step
    assert "javaScriptEnabled: false" in off and "javaScriptEnabled: false" not in keyboard
    walk = read(WALK)
    for needle in ('keyboard.press("Enter")', '"button: Create draft"', '"button: Add unit"', *[f"export async function {step}(" for step in steps]):
        assert needle in walk, needle
    assert ".click(" not in walk


# ---------------------------------------------------------------------------- planted faults


def planted() -> dict[str, Any]:
    return copy.deepcopy(inputs())


def test_a_row_removed_is_caught() -> None:
    data = planted()
    data["spec"] = "\n".join(line for line in data["spec"].splitlines() if not line.startswith("| CN4 |"))
    found = problems(data)
    assert any("has a test for CN4, which is no scenario" in p for p in found)
    assert any("needs CN4" in p for p in found)


def test_a_page_test_renamed_is_caught() -> None:
    data = planted()
    data["tests"]["govuk/studio-connect.test.ts"] = re.sub(r'it\(\s*"CN4: ', 'it("dropped: ', data["tests"]["govuk/studio-connect.test.ts"])
    assert any("CN4 names govuk/studio-connect.test.ts, which has no test titled CN4" in p for p in problems(data))


def test_cited_words_that_are_not_in_the_source_are_caught() -> None:
    data = planted()
    path = "services/api/app.py"
    data["sources"][path] = data["sources"][path].replace("async def create_studio_recipe_draft(", "Planted words.")
    assert any("CN1 cites" in p and "async def create_studio_" in p for p in problems(data))


def test_a_row_on_another_tree_is_caught() -> None:
    data = planted()
    data["spec"] = re.sub(r"(\| CN1 \|[^\n]*\|) GOV\.UK \|", r"\1 Default |", data["spec"])
    assert any("CN1 runs on 'Default'" in p for p in problems(data))


def test_a_row_claiming_no_source_is_caught_unless_the_page_alone_has_the_duty() -> None:
    data = planted()
    data["spec"] = re.sub(r"(\| CN6 \| )([^|]*)\|[^|]*\|", r"\1none: the React screen has nothing like this for the page to keep, so cites none | none |", data["spec"])
    assert any("CN6 claims no React source" in p for p in problems(data))


def test_the_section_moved_to_the_end_is_caught() -> None:
    data = planted()
    section = section_of(data["spec"])
    data["spec"] = data["spec"].replace(section, "") + "\n" + section
    assert any("Scenario CN follows" in p for p in problems(data))


def test_the_function_row_without_the_ids_or_its_route_is_caught() -> None:
    data = planted()
    for row in data["functions"]:
        if row["id"] == ROW:
            row["route"] = ""
            row["scenario"] = "B1, B2, B3"
    found = problems(data)
    assert any(f"{ROW} has the route '', not '{PATH}'" in p for p in found)
    assert any(f"{ROW} does not name ['CN1', 'CN10', 'CN11'" in p for p in found)


def test_the_module_on_the_default_tree_or_with_a_place_is_caught() -> None:
    data = planted()
    data["module"] = data["module"].replace('trees: ["govuk"]', 'trees: ["default"]')
    assert any('trees: ["govuk"]' in p for p in problems(data))
    data = planted()
    data["module"] = data["module"].replace('  trees: ["govuk"],\n', '  trees: ["govuk"],\n  place: { area: "studio", id: "sources" },\n')
    assert any("claims a place of its own" in p for p in problems(data))


def test_the_page_left_out_of_the_page_list_is_caught() -> None:
    data = planted()
    data["page_list"] = data["page_list"].replace("  studioConnect,\n", "")
    assert any("the page list does not hold the page" in p for p in problems(data))


def test_a_forbidden_word_in_the_page_is_caught() -> None:
    for phrase in ("A recipe", "the target model"):
        data = planted()
        data["words"]["connect.njk"] += f"\n<p>{phrase}</p>\n"
        assert any("connect.njk says" in p for p in problems(data)), phrase
