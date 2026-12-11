"""Scenario ML: Make live, the domain model's versions and its reference lists, on the GOV.UK Model page (slices IS2b, IS2c1
and IS2c2; ADR-152 decision 12, "each rebuilt screen's acceptance scenario is written first").

`spec/08_ACCEPTANCE_SCENARIOS.md` ("Scenario ML", directly after Scenario MP) holds one row per behaviour. There is no React
screen for it, so each row names (a) the Conduit source it was read from, by path and by words that must be in that file today,
or `none:` with why, for a duty of the page alone, and (b) the page's test that proves it, by id; every row runs on the GOV.UK
tree. This file holds them in step:

* a scenario with no page test, or a page test with no scenario -> `test_the_real_inputs_have_no_problem`
* a row whose words are not in the file it cites                  -> `test_cited_words_that_are_not_in_the_source_are_caught`
* a row on another tree                                            -> `test_a_row_on_another_tree_is_caught`
* a row claiming no source that is not the page's alone           -> `test_a_row_claiming_no_source_is_caught_unless_the_page_alone_has_the_duty`
* the section moved from directly after Scenario MP                -> `test_the_section_moved_is_caught`
* the Model page's own path not in the route list once             -> `test_the_page_s_own_route_is_listed_once`
* the view served on the Default tree, or dropped from the module  -> `test_the_view_left_on_the_default_tree_is_caught`
* the page's words saying "recipe" or "target model"               -> `test_a_forbidden_word_in_the_page_is_caught`
* the walks with scripts and without (rule 13)                     -> `test_the_walks_press_every_step`

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path: `spec/08`, and under
`OspreyFlow_Core`: `apps/pages/FUNCTIONS.yaml`, `apps/pages/tree-govuk/routes.yaml`, `apps/pages/server/model.ts`,
`apps/pages/server/views/modelLiveWords.ts`, `apps/pages/tree-govuk/studio/model-make-live.njk`, the page's three tests, the walk,
and the files a row cites.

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
MODULE = PAGES / "server" / "model.ts"
WORDS = PAGES / "server" / "views" / "modelLiveWords.ts"
TEMPLATE = PAGES / "tree-govuk" / "studio" / "model-make-live.njk"
VERSIONS_TEMPLATE = PAGES / "tree-govuk" / "studio" / "model-versions.njk"
LISTS_TEMPLATE = PAGES / "tree-govuk" / "studio" / "model-reference-lists.njk"
WALK = PAGES / "test" / "govuk" / "studioMakeLiveWalk.ts"
PAGE_TESTS = {
    "govuk/model-make-live.test.ts": PAGES / "test" / "govuk" / "model-make-live.test.ts",
    "govuk/model-versions.test.ts": PAGES / "test" / "govuk" / "model-versions.test.ts",
    "govuk/model-reference-lists.test.ts": PAGES / "test" / "govuk" / "model-reference-lists.test.ts",
    "govuk/keyboard/model-make-live.spec.ts": PAGES / "test" / "govuk" / "keyboard" / "model-make-live.spec.ts",
    "govuk/scripts-off/model-make-live.spec.ts": PAGES / "test" / "govuk" / "scripts-off" / "model-make-live.spec.ts",
}

SECTION = "## Scenario ML"
#: The page is the Model page's own view: its FUNCTIONS row is the Model page's.
ROW = "studio-model-text"
PATH = "/studio/model"
ID = re.compile(r"^ML\d+$")
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(ML\d+)\b""")
NONE_PREFIX = "none:"
#: The rows that are a duty of the page with no source to read (there is no React screen); no other row may cite none.
PAGE_ONLY = {"ML9", "ML10", "ML12", "ML13", "ML19", "ML20", "ML21", "ML28", "ML29", "ML30"}
#: What the brief asks of the page, each line with its rows: a line with no row is a behaviour nobody will build or test.
BRIEF: dict[str, tuple[str, ...]] = {
    "the impact read first, in words": ("ML1",),
    "make live with the version read, and the banner": ("ML2",),
    "the first make live's owners, the maker proposed": ("ML3",),
    "no owner named, said and nothing sent": ("ML4",),
    "a stale version in the Conduit's words, the impact re-read": ("ML5",),
    "a composite's model read-only": ("ML6",),
    "a composite the reader may not read neither named nor counted": ("ML7",),
    "the access control of the read and the write": ("ML8",),
    "anti-forgery on the form": ("ML9",),
    "an impact read that failed": ("ML10",),
    "the words": ("ML11",),
    "keyboard (rule 13)": ("ML12",),
    "scripts off": ("ML13",),
    # IS2c1: the versions and Open a draft from this version.
    "the version history as a table": ("ML14",),
    "open a draft from a previous version, and the banner": ("ML15",),
    "no form while a draft is open, and the sentence": ("ML16",),
    "the Conduit's refusals of a revert in its words": ("ML17",),
    "the access control of the versions read and the revert": ("ML18",),
    "a versions read that failed": ("ML19",),
    "the versions by keyboard (rule 13)": ("ML20",),
    "the versions with scripts off": ("ML21",),
    # IS2c2: the dataset's reference lists.
    "the lists as a table, the subscriptions only named": ("ML22",),
    "add a list without a Make live": ("ML23",),
    "give it rows from one of the dataset's files": ("ML24",),
    "a file not offered, in the Conduit's words": ("ML25",),
    "one right only, one form and a sentence": ("ML26",),
    "the access control of every list read and write": ("ML27",),
    "a lists read that failed": ("ML28",),
    "the lists by keyboard (rule 13)": ("ML29",),
    "the lists with scripts off": ("ML30",),
    # R125 (the leaves review's S2): the prototype's Rows, Used by and Changed.
    "used by: only what the reader reads, withheld without the right": ("ML31",),
    "rows and changed, from the version kept": ("ML32",),
}
FORBIDDEN = re.compile(r"\brecipe|target\s+model", re.IGNORECASE)
#: Each walk's steps, pressed by keyboard with scripts and without (rule 13).
STEPS = ("makeLiveFromTheModelPage", "firstMakeLiveWithOwners", "openADraftFromAVersion", "addAListAndGiveItRows")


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
        if not line.startswith("| ML"):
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
        "module": read(MODULE) if MODULE.is_file() else "",
        "words": {name: read(path) for name, path in (("modelLiveWords.ts", WORDS), ("model-make-live.njk", TEMPLATE), ("model-versions.njk", VERSIONS_TEMPLATE), ("model-reference-lists.njk", LISTS_TEMPLATE)) if path.is_file()},
    }


def problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    rows = rows_of(data["spec"])
    if not rows:
        return [f"spec/08 has no `{SECTION}` section with scenario rows"]
    if section_follows(data["spec"]) != "Scenario MP":
        found.append(f"Scenario ML follows {section_follows(data['spec'])!r}, not Scenario MP")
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
                found.append(f"{sid} claims no source, but only {sorted(PAGE_ONLY)} may")
            elif not behaviour.startswith(NONE_PREFIX) or len(behaviour) < len(NONE_PREFIX) + 30:
                found.append(f"{sid} claims no source without saying why")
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
    elif row["route"] != PATH:
        found.append(f"FUNCTIONS row {ROW} has the route {row['route']!r}, not {PATH!r}")
    found += route_problems(data)
    module = data["module"]
    for needle in (f'id: "{ROW}"', f'path: "{PATH}"', 'trees: ["govuk"]', '"make-live"', '"versions"', '"revert"', '"lists"', '"add-list"', '"list-rows"', "onGovuk(req)"):
        if needle not in module:
            found.append(f"the page's module does not say {needle}")
    for name in ("modelLiveWords.ts", "model-make-live.njk", "model-versions.njk", "model-reference-lists.njk"):
        if name not in data["words"]:
            found.append(f"the page's {name} is missing")
    for name, body in data["words"].items():
        for hit in FORBIDDEN.finditer(body):
            found.append(f"{name} says {hit.group(0)!r}")
    return found


def route_problems(data: dict[str, Any]) -> list[str]:
    """The Model page's own path is in the GOV.UK route list, once (it pins no other path: test_route_pins.py)."""
    n = data["routes"].count(PATH)
    return [] if n == 1 else [f"{PATH} is listed {n} times in tree-govuk/routes.yaml, not once"]


# ---------------------------------------------------------------------------- the real inputs


def test_there_is_a_scenario_ml_directly_after_mp() -> None:
    spec = read(SPEC)
    assert SECTION in spec
    assert section_follows(spec) == "Scenario MP"
    assert len(rows_of(spec)) == len(BRIEF)


def test_the_real_inputs_have_no_problem() -> None:
    assert problems(inputs()) == []


def test_the_page_s_own_route_is_listed_once() -> None:
    data = inputs()
    assert route_problems(data) == []
    assert route_problems({**data, "routes": [r for r in data["routes"] if r != PATH]})
    assert route_problems({**data, "routes": [*data["routes"], PATH]})


def test_the_walks_press_every_step() -> None:
    """Rule 13: from the Model page, the link, the impact read, Make live pressed and the banner read; and a first Make live
    with its owners. Each by keyboard, with scripts and without, and never a click."""
    keyboard = read(PAGE_TESTS["govuk/keyboard/model-make-live.spec.ts"])
    off = read(PAGE_TESTS["govuk/scripts-off/model-make-live.spec.ts"])
    for text in (keyboard, off):
        assert "withStudio(" in text
        for step in STEPS:
            assert f"walk(page, {step})" in text, step
    assert "javaScriptEnabled: false" in off and "javaScriptEnabled: false" not in keyboard
    walk = read(WALK)
    # Enter is pressed by the shared helper, `focusThenEnter(` (item 3), or by a literal press.
    assert 'keyboard.press("Enter")' in walk or "focusThenEnter(" in walk
    for needle in ('"Make this draft live"', '"Make live"', "is live", '"See the version history"', "Open a draft from version", '"Reference lists, and adding one from a file"', '"Add a list"', *[f"export async function {s}(" for s in STEPS]):
        assert needle in walk, needle
    assert ".click(" not in walk


# ---------------------------------------------------------------------------- planted faults


def planted() -> dict[str, Any]:
    return copy.deepcopy(inputs())


def test_a_row_removed_is_caught() -> None:
    data = planted()
    data["spec"] = "\n".join(line for line in data["spec"].splitlines() if not line.startswith("| ML7 |"))
    found = problems(data)
    assert any("has a test for ML7, which is no scenario" in p for p in found)
    assert any("needs ML7" in p for p in found)


def test_a_page_test_renamed_is_caught() -> None:
    data = planted()
    data["tests"]["govuk/model-make-live.test.ts"] = re.sub(r'it\(\s*"ML8: ', 'it("dropped: ', data["tests"]["govuk/model-make-live.test.ts"])
    assert any("ML8 names govuk/model-make-live.test.ts, which has no test titled ML8" in p for p in problems(data))


def test_cited_words_that_are_not_in_the_source_are_caught() -> None:
    data = planted()
    path = "packages/schemas/dataset_model.py"
    data["sources"][path] = data["sources"][path].replace("a dataset cannot go live without someone who answers for it", "no")
    assert any("ML4 cites" in p and "answers for it" in p for p in problems(data))


def test_a_row_on_another_tree_is_caught() -> None:
    data = planted()
    data["spec"] = re.sub(r"(\| ML1 \|[^\n]*\|) GOV\.UK \|", r"\1 Default |", data["spec"])
    assert any("ML1 runs on 'Default'" in p for p in problems(data))


def test_a_row_claiming_no_source_is_caught_unless_the_page_alone_has_the_duty() -> None:
    data = planted()
    data["spec"] = re.sub(r"(\| ML7 \| )([^|]*)\|[^|]*\|", r"\1none: the Conduit has nothing like this for the page to keep, so cites none | none |", data["spec"])
    assert any("ML7 claims no source" in p for p in problems(data))


def test_the_section_moved_is_caught() -> None:
    data = planted()
    section = section_of(data["spec"])
    data["spec"] = data["spec"].replace(section, "") + "\n" + section
    assert any("Scenario ML follows" in p for p in problems(data))


def test_the_view_left_on_the_default_tree_is_caught() -> None:
    data = planted()
    data["module"] = data["module"].replace("onGovuk(req)", "true")
    assert any("onGovuk(req)" in p for p in problems(data))
    data = planted()
    data["module"] = data["module"].replace('"make-live"', '"live"')
    assert any('"make-live"' in p for p in problems(data))


def test_a_forbidden_word_in_the_page_is_caught() -> None:
    for phrase in ("A recipe", "the target model"):
        data = planted()
        data["words"]["model-make-live.njk"] += f"\n<p>{phrase}</p>\n"
        assert any("model-make-live.njk says" in p for p in problems(data)), phrase
