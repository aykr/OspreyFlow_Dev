"""Scenario MP: the proposed link types as a page of the GOV.UK tree (slice IS2d; ADR-152 decision 12, "each rebuilt
screen's acceptance scenario is written first, run against today's React screen, then the page is built to pass it").

`spec/08_ACCEPTANCE_SCENARIOS.md` ("Scenario MP", directly after main's Scenario CN, connection strength, which follows MS) holds one row per behaviour of the React
proposals block the page rebuilds. Each row names (a) the source it was read from, by path and by words that must be in
that file today, and (b) the page's test that proves it, by id; every row runs on the GOV.UK tree. This file holds them in
step:

* a scenario with no page test, or a page test with no scenario -> `test_the_real_inputs_have_no_problem`
* a row whose words are not in the file it cites                  -> `test_cited_words_that_are_not_in_the_source_are_caught`
* a row on another tree                                            -> `test_a_row_on_another_tree_is_caught`
* the FUNCTIONS row without MP's ids, or without its route         -> `test_the_function_row_with_the_wrong_route_or_ids_is_caught`
* the page's own path not in the route list once                   -> `test_the_page_s_own_route_is_listed_once`
* the page's words saying "recipe", "target model" or "live"       -> `test_a_forbidden_word_in_the_page_is_caught`
* the walks with scripts and without (rule 13)                     -> `test_the_walks_press_every_decision`

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path: `spec/08`, and
under `OspreyFlow_Core`: `apps/pages/FUNCTIONS.yaml`, `apps/pages/tree-govuk/routes.yaml`, `apps/pages/server/pageList.ts`,
`apps/pages/server/modelProposals.ts`, `apps/pages/server/views/modelProposalsWords.ts`,
`apps/pages/tree-govuk/studio/model-proposals.njk`, the page's three tests, and the files a row cites.

Every planted fault is the real inputs with one thing changed (rule 15), run through the same `problems` the real inputs
go through, which finds nothing in them.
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
MODULE = PAGES / "server" / "modelProposals.ts"
WORDS = PAGES / "server" / "views" / "modelProposalsWords.ts"
TEMPLATE = PAGES / "tree-govuk" / "studio" / "model-proposals.njk"
PAGE_TESTS = {
    "govuk/model-proposals.test.ts": PAGES / "test" / "govuk" / "model-proposals.test.ts",
    "govuk/keyboard/model-proposals.spec.ts": PAGES / "test" / "govuk" / "keyboard" / "model-proposals.spec.ts",
    "govuk/scripts-off/model-proposals.spec.ts": PAGES / "test" / "govuk" / "scripts-off" / "model-proposals.spec.ts",
}

SECTION = "## Scenario MP"
ROW = "studio-model-proposals"
#: The page's own path, the row's route.
PATH = "/studio/model/proposals"
ID = re.compile(r"^MP\d+$")
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(MP\d+)\b""")
NONE_PREFIX = "none:"
#: The rows that are a duty of the page with no counterpart in the React screen; no other row may cite none.
PAGE_ONLY = {"MP11", "MP16"}
#: What the brief asks of the page, each line with its rows: a line with no row is a behaviour nobody will build or test.
BRIEF: dict[str, tuple[str, ...]] = {
    "the proposals as summary cards with their status tags": ("MP1",),
    "a withheld proposal as one line": ("MP2",),
    "accept with a basis and a reason, the body exactly that": ("MP3",),
    "no basis or no reason said, typed text kept, nothing sent": ("MP4",),
    "decline with a reason": ("MP5",),
    "the store's refusal in its words": ("MP6",),
    "one sentence for not found and another unit's": ("MP7",),
    "a composite's model read-only": ("MP8",),
    "the list's access control": ("MP9",),
    "the decisions' access control": ("MP10",),
    "anti-forgery on the decision": ("MP11",),
    "one read of the list": ("MP12",),
    "a body the page cannot read": ("MP13",),
    "the links in, on the GOV.UK tree only": ("MP14",),
    "keyboard (rule 13)": ("MP15",),
    "scripts off": ("MP16",),
    "the words": ("MP17",),
}
FORBIDDEN = re.compile(r"\brecipe|target\s+model|\bis\s+live\b|\bmade\s+live\s+now\b|went\s+live", re.IGNORECASE)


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
        if not line.startswith("| MP"):
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) == 5 and ID.match(cells[0]):
            out[cells[0]] = cells
    return out


def cited(cell: str) -> list[tuple[str, list[str]]]:
    return [(path, re.findall(r'"([^"]+)"', words)) for path, words in re.findall(r'`([^`]+)`((?:\s*;?\s*"[^"]+")*)', cell)]


def section_follows(spec: str) -> str:
    """The heading of the section MP comes directly after."""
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
        "words": {name: read(path) for name, path in (("modelProposalsWords.ts", WORDS), ("model-proposals.njk", TEMPLATE)) if path.is_file()},
    }


def problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    rows = rows_of(data["spec"])
    if not rows:
        return [f"spec/08 has no `{SECTION}` section with scenario rows"]
    if section_follows(data["spec"]) != "Scenario CN":
        found.append(f"Scenario MP follows {section_follows(data['spec'])!r}, not Scenario CN")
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
    if "modelProposals" not in data["page_list"]:
        found.append("the page list does not hold the page")
    for name, body in data["words"].items():
        for hit in FORBIDDEN.finditer(body):
            found.append(f"{name} says {hit.group(0)!r}")
    return found


def route_problems(data: dict[str, Any]) -> list[str]:
    """The page's own path is in the GOV.UK route list, once (it pins no other path: test_route_pins.py)."""
    n = data["routes"].count(PATH)
    return [] if n == 1 else [f"{PATH} is listed {n} times in tree-govuk/routes.yaml, not once"]


# ---------------------------------------------------------------------------- the real inputs


def test_there_is_a_scenario_mp_directly_after_connection_strength() -> None:
    spec = read(SPEC)
    assert SECTION in spec
    assert section_follows(spec) == "Scenario CN"
    assert len(rows_of(spec)) == len(BRIEF)


def test_the_real_inputs_have_no_problem() -> None:
    assert problems(inputs()) == []


def test_the_page_s_own_route_is_listed_once() -> None:
    data = inputs()
    assert route_problems(data) == []
    assert route_problems({**data, "routes": [r for r in data["routes"] if r != PATH]})
    assert route_problems({**data, "routes": [*data["routes"], PATH]})


def test_the_walks_press_every_decision() -> None:
    """Rule 13: add with a reason, decline, Cancel, the proposer's own refused, and one added again, each pressed by keyboard,
    with scripts and without."""
    keyboard = read(PAGE_TESTS["govuk/keyboard/model-proposals.spec.ts"])
    off = read(PAGE_TESTS["govuk/scripts-off/model-proposals.spec.ts"])
    steps = ("addWithReason", "declineWithReason", "cancelSendsNothing", "proposerRefused", "addedAgain")
    for text in (keyboard, off):
        assert "withStudio(" in text
        for step in steps:
            assert f"walk(page, {step})" in text, step
    assert "javaScriptEnabled: false" in off and "javaScriptEnabled: false" not in keyboard
    walk = read(PAGES / "test" / "govuk" / "studioProposalsWalk.ts")
    # Enter is pressed by the shared helper, `focusThenEnter(` (item 3), or by a literal press.
    assert 'keyboard.press("Enter")' in walk or "focusThenEnter(" in walk
    for needle in ('keyboard.press("Space")', '"Add to the draft model"', '"Decline"', '"Cancel"',
                   "to the draft model again", "You proposed this type", *[f"export async function {step}(" for step in steps]):
        assert needle in walk, needle
    assert ".click(" not in walk


# ---------------------------------------------------------------------------- planted faults


def planted() -> dict[str, Any]:
    return copy.deepcopy(inputs())


def test_a_row_removed_is_caught() -> None:
    data = planted()
    data["spec"] = "\n".join(line for line in data["spec"].splitlines() if not line.startswith("| MP7 |"))
    found = problems(data)
    assert any("has a test for MP7, which is no scenario" in p for p in found)
    assert any("needs MP7" in p for p in found)


def test_a_page_test_renamed_is_caught() -> None:
    data = planted()
    data["tests"]["govuk/model-proposals.test.ts"] = re.sub(r'it\(\s*"MP9: ', 'it("dropped: ', data["tests"]["govuk/model-proposals.test.ts"])
    assert any("MP9 names govuk/model-proposals.test.ts, which has no test titled MP9" in p for p in problems(data))


def test_cited_words_that_are_not_in_the_source_are_caught() -> None:
    data = planted()
    path = "services/api/link_types.py"
    data["sources"][path] = data["sources"][path].replace("You proposed this type, so another data engineer of the dataset decides it.", "Planted words.")
    assert any("MP6 cites" in p and "You proposed this type, " in p for p in problems(data))


def test_a_row_on_another_tree_is_caught() -> None:
    data = planted()
    data["spec"] = re.sub(r"(\| MP1 \|[^\n]*\|) GOV\.UK \|", r"\1 Default |", data["spec"])
    assert any("MP1 runs on 'Default'" in p for p in problems(data))


def test_a_row_claiming_no_source_is_caught_unless_the_page_alone_has_the_duty() -> None:
    data = planted()
    data["spec"] = re.sub(r"(\| MP7 \| )([^|]*)\|[^|]*\|", r"\1none: the React screen has nothing like this for the page to keep, so cites none | none |", data["spec"])
    assert any("MP7 claims no React source" in p for p in problems(data))


def test_the_section_moved_to_the_end_is_caught() -> None:
    data = planted()
    section = section_of(data["spec"])
    data["spec"] = data["spec"].replace(section, "") + "\n" + section
    assert any("Scenario MP follows" in p for p in problems(data))


def test_the_function_row_with_the_wrong_route_or_ids_is_caught() -> None:
    data = planted()
    for row in data["functions"]:
        if row["id"] == ROW:
            row["route"] = ""
            row["scenario"] = "MS1, MS2"
    found = problems(data)
    assert any(f"{ROW} has the route ''" in p for p in found)
    assert any(f"{ROW} names scenarios ['MS1', 'MS2']" in p for p in found)


def test_the_module_on_the_default_tree_is_caught() -> None:
    data = planted()
    data["module"] = data["module"].replace('trees: ["govuk"]', 'trees: ["default"]')
    assert any("trees: [\"govuk\"]" in p for p in problems(data))


def test_a_forbidden_word_in_the_page_is_caught() -> None:
    for phrase in ("A recipe", "the target model", "is live"):
        data = planted()
        data["words"]["model-proposals.njk"] += f"\n<p>{phrase}</p>\n"
        assert any("model-proposals.njk says" in p for p in problems(data)), phrase
