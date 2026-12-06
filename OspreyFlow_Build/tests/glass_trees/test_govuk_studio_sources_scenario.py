"""Scenario SN: the Studio's Sources as a page of the GOV.UK tree (slice IS5b1; ADR-152 decision 12, "each rebuilt screen's
acceptance scenario is written first, run against today's React screen, then the page is built to pass it").

`spec/08_ACCEPTANCE_SCENARIOS.md` ("Scenario SN", directly after Scenario WH, since main's alert and watches sections follow B) holds one row per behaviour of the React Sources
place the page rebuilds. Each row names (a) the source it was read from, by path and by words that must be in that file today,
and (b) the page's test that proves it, by id; every row runs on the GOV.UK tree. This file holds them in step:

* a scenario with no page test, or a page test with no scenario -> `test_the_real_inputs_have_no_problem`
* a row whose words are not in the file it cites                  -> `test_cited_words_that_are_not_in_the_source_are_caught`
* a row on another tree                                            -> `test_a_row_on_another_tree_is_caught`
* the FUNCTIONS row without SN's ids, or without its route         -> `test_the_function_row_without_the_ids_or_its_route_is_caught`
* the page's own path not in the route list once                   -> `test_the_page_s_own_route_is_listed_once`
* the page's words saying "recipe" or "target model"               -> `test_a_forbidden_word_in_the_page_is_caught`
* the module on the wrong tree, or naming no place                 -> `test_the_module_on_the_default_tree_or_with_no_place_is_caught`

IS5b2 adds SN11 to SN22 (one source's page, `?source=`, and the refresh by form, `POST /studio/sources`) and their page test,
`govuk/studio-source.test.ts`. IS5b3 adds SN23 to SN32 (`govuk/studio-source-governance.test.ts`). IS5b4 adds SN33 to SN46
(registering a source, step by step, and *Add files*; `govuk/studio-source-register.test.ts`) and writes the row's route,
`/studio/sources`.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path: `spec/08`, and under
`OspreyFlow_Core`: `apps/pages/FUNCTIONS.yaml`, `apps/pages/tree-govuk/routes.yaml`, `apps/pages/server/pageList.ts`,
`apps/pages/server/studioSources.ts`, `apps/pages/server/views/studioSourcesWords.ts`,
`apps/pages/tree-govuk/studio/sources.njk`, the page's three tests, and the files a row cites.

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
MODULE = PAGES / "server" / "studioSources.ts"
WORDS = PAGES / "server" / "views" / "studioSourcesWords.ts"
TEMPLATE = PAGES / "tree-govuk" / "studio" / "sources.njk"
PAGE_TESTS = {
    "govuk/studio-sources.test.ts": PAGES / "test" / "govuk" / "studio-sources.test.ts",
    "govuk/studio-source.test.ts": PAGES / "test" / "govuk" / "studio-source.test.ts",
    "govuk/studio-source-governance.test.ts": PAGES / "test" / "govuk" / "studio-source-governance.test.ts",
    "govuk/studio-source-register.test.ts": PAGES / "test" / "govuk" / "studio-source-register.test.ts",
    "govuk/keyboard/studio-sources.spec.ts": PAGES / "test" / "govuk" / "keyboard" / "studio-sources.spec.ts",
    "govuk/scripts-off/studio-sources.spec.ts": PAGES / "test" / "govuk" / "scripts-off" / "studio-sources.spec.ts",
    # Batch 1 of 0.7.5, slice 7b: the files loaded but not registered, registered in one step.
    "govuk/studio-sources-register-files.test.ts": PAGES / "test" / "govuk" / "studio-sources-register-files.test.ts",
    "govuk/keyboard/studio-batch1.spec.ts": PAGES / "test" / "govuk" / "keyboard" / "studio-batch1.spec.ts",
}

SECTION = "## Scenario SN"
ROW = "studio-sources"
#: The page's own path, and the row's route since IS5b4 made registering a source a page too.
PATH = "/studio/sources"
ID = re.compile(r"^SN\d+$")
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(SN\d+)\b""")
NONE_PREFIX = "none:"
#: The rows that are a duty of the page with no counterpart in the React screen; no other row may cite none.
PAGE_ONLY = {"SN10", "SN19", "SN22", "SN30", "SN32", "SN43", "SN45", "SN46", *(f"SN{n}" for n in range(47, 58))}
#: What the brief asks of the page, each line with its rows: a line with no row is a behaviour nobody will build or test.
BRIEF: dict[str, tuple[str, ...]] = {
    "the registered sources as a table with five columns": ("SN1",),
    "none registered": ("SN2",),
    "a case that loads into no dataset": ("SN3",),
    "access control (rule 4)": ("SN4",),
    "a read that fails": ("SN5",),
    "a body the page cannot read": ("SN6",),
    "one read of the sources": ("SN7",),
    "the place, on the GOV.UK tree only": ("SN8",),
    "keyboard (rule 13)": ("SN9",),
    "scripts off": ("SN10",),
    # IS5b2: one source's page, and the refresh by form.
    "the source's page: governance, default marking, profile, lineage": ("SN11",),
    "the profile masked for the reader": ("SN12",),
    "the source's page's access control, every read (rule 4)": ("SN13",),
    "Re-profile, and Open in a pipeline": ("SN14",),
    "Refresh now": ("SN15",),
    "Refresh now refused": ("SN16",),
    "pause with a reason, then resume": ("SN17",),
    "without the right to schedule pipelines": ("SN18",),
    "anti-forgery on the refresh forms": ("SN19",),
    "a failure of any read": ("SN20",),
    "the source's page by keyboard (rule 13)": ("SN21",),
    "the source's page with scripts off": ("SN22",),
    # IS5b3: a source's governance and default marking, by form.
    "edit governance: exactly SourceGovernanceInput; 303; the pipelines needing attention": ("SN23",),
    "a marking lowered: the route's problems, the form kept": ("SN24",),
    "markings offered at or below the reader's clearance": ("SN25",),
    "the default marking cleared: null": ("SN26",),
    "the rights words: the route's, all of them": ("SN27",),
    "source_changed: the race said, the form read again": ("SN28",),
    "the edits' access control (rule 4)": ("SN29",),
    "the edits' anti-forgery": ("SN30",),
    "the edits by keyboard (rule 13)": ("SN31",),
    "the edits with scripts off": ("SN32",),
    # IS5b4: registering a source, step by step, and Add files.
    "a file source through every step: one POST of exactly the answers; 303 to the new source's page": ("SN33",),
    "every file already registered: React's empty sentence, no Next": ("SN34",),
    "a SQL connection: table and columns, shaped as readOf shapes them": ("SN35",),
    "Back from step 3: step 2 with its answer kept": ("SN36",),
    "source_already_registered, source_not_offered, refresh_needs_a_key: each on its step": ("SN37",),
    "read_refused to a non-administrator: the route's fixed words only": ("SN38",),
    "the registration's access control, every read and the write (rule 4)": ("SN39",),
    "a composite dataset: its refusal in words, no step after it": ("SN40",),
    "a hidden field tampered with: the Conduit's refusal said": ("SN41",),
    "Add files to the case: a link to GG3e's form": ("SN42",),
    "the registration's anti-forgery": ("SN43",),
    "the registration by keyboard, React's register case and the six connector cases (rule 13)": ("SN44",),
    "the registration with scripts off": ("SN45",),
    "the row: route /studio/sources, listed once": ("SN46",),
    # Batch 1 of 0.7.5, slice 7b (the design of 16 November, §5.2; gaps row 14a): the loaded files registered in one step.
    "the files loaded but not registered, named on the list": ("SN47",),
    "one form: each file's own governance": ("SN48",),
    "each ticked file one POST of exactly its answers": ("SN49",),
    "a missing answer sends no file": ("SN50",),
    "one file refused, another taken: each said": ("SN51",),
    "the one-step registration's access control (rule 4)": ("SN52",),
    "the folder's read failed: said, never none": ("SN53",),
    "the one-step registration with scripts off": ("SN54",),
    "the one-step registration's anti-forgery": ("SN55",),
    "a marking above the registrant's clearance": ("SN56",),
    "the one-step registration by keyboard (rule 13)": ("SN57",),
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
        if not line.startswith("| SN"):
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) == 5 and ID.match(cells[0]):
            out[cells[0]] = cells
    return out


def cited(cell: str) -> list[tuple[str, list[str]]]:
    return [(path, re.findall(r'"([^"]+)"', words)) for path, words in re.findall(r'`([^`]+)`((?:\s*;?\s*"[^"]+")*)', cell)]


def section_follows(spec: str) -> str:
    """The heading of the section SN comes directly after."""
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
        "words": {name: read(path) for name, path in (("studioSourcesWords.ts", WORDS), ("sources.njk", TEMPLATE)) if path.is_file()},
    }


def problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    rows = rows_of(data["spec"])
    if not rows:
        return [f"spec/08 has no `{SECTION}` section with scenario rows"]
    if section_follows(data["spec"]) != "Scenario WH":
        found.append(f"Scenario SN follows {section_follows(data['spec'])!r}, not Scenario WH")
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
        have = {part.strip() for part in row["scenario"].split(",") if part.strip()}
        missing = sorted(set(rows) - have)
        if missing:
            found.append(f"FUNCTIONS row {ROW} does not name {missing}")
        if row["route"] != PATH:
            found.append(f"FUNCTIONS row {ROW} has the route {row['route']!r}, not {PATH!r}")
    found += route_problems(data)
    module = data["module"]
    for needle in (f'id: "{ROW}"', f'path: "{PATH}"', 'methods: ["GET", "POST"]', 'trees: ["govuk"]', 'place: { area: "studio", id: "sources" }'):
        if needle not in module:
            found.append(f"the page's module does not say {needle}")
    if not re.search(r"^  studioSources,$", data["page_list"], re.M):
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


def test_there_is_a_scenario_sn_directly_after_wh() -> None:
    spec = read(SPEC)
    assert SECTION in spec
    assert section_follows(spec) == "Scenario WH"
    assert len(rows_of(spec)) == len(BRIEF)


def test_the_real_inputs_have_no_problem() -> None:
    assert problems(inputs()) == []


def test_the_page_s_own_route_is_listed_once() -> None:
    data = inputs()
    assert route_problems(data) == []
    assert route_problems({**data, "routes": [r for r in data["routes"] if r != PATH]})
    assert route_problems({**data, "routes": [*data["routes"], PATH]})


def test_the_walks_open_the_place_by_keyboard_with_scripts_and_without() -> None:
    """Rule 13: the Sources tab is reached and opened by keyboard, with scripts and without, and nothing is clicked."""
    keyboard = read(PAGE_TESTS["govuk/keyboard/studio-sources.spec.ts"])
    off = read(PAGE_TESTS["govuk/scripts-off/studio-sources.spec.ts"])
    steps = ("opensSourcesByKeyboard", "reprofilesAndOpensInAPipeline", "pausesWithWhyAndResumes", "readsAgain", "editsTheGovernance", "declaresTheDefaultMarking",
             "registersAFileSource", "registersThroughAConnection")
    for text in (keyboard, off):
        assert "withStudio(" in text
        for step in steps:
            assert step in text, step
    assert "javaScriptEnabled: false" in off and "javaScriptEnabled: false" not in keyboard
    walk = read(PAGES / "test" / "govuk" / "studioSourcesWalk.ts")
    for needle in ('keyboard.press("Enter")', '"a: Sources and pipelines"', '"button: Re-profile"', '"a: Open in a pipeline"', '"button: Pause the refresh"',
                   '"button: Resume the refresh"', '"button: Refresh now"', *[f"export async function {step}(" for step in steps]):
        assert needle in walk, needle
    assert ".click(" not in walk
    # IS5b4: React's register case, and each of its six connector cases, by keyboard and with scripts off.
    for text in (keyboard, off):
        for kind in ('"sql"', '"api"', '"json"', '"s3"', '"athena-table"', '"athena-named"'):
            assert kind in text, kind


# ---------------------------------------------------------------------------- planted faults


def planted() -> dict[str, Any]:
    return copy.deepcopy(inputs())


def test_a_row_removed_is_caught() -> None:
    data = planted()
    data["spec"] = "\n".join(line for line in data["spec"].splitlines() if not line.startswith("| SN4 |"))
    found = problems(data)
    assert any("has a test for SN4, which is no scenario" in p for p in found)
    assert any("needs SN4" in p for p in found)


def test_a_page_test_renamed_is_caught() -> None:
    data = planted()
    data["tests"]["govuk/studio-sources.test.ts"] = re.sub(r'it\(\s*"SN4: ', 'it("dropped: ', data["tests"]["govuk/studio-sources.test.ts"])
    assert any("SN4 names govuk/studio-sources.test.ts, which has no test titled SN4" in p for p in problems(data))


def test_cited_words_that_are_not_in_the_source_are_caught() -> None:
    data = planted()
    path = "services/api/app.py"
    data["sources"][path] = data["sources"][path].replace("async def list_dataset_sources(", "Planted words.")
    assert any("SN4 cites" in p and "async def list_dataset_s" in p for p in problems(data))


def test_a_row_on_another_tree_is_caught() -> None:
    data = planted()
    data["spec"] = re.sub(r"(\| SN1 \|[^\n]*\|) GOV\.UK \|", r"\1 Default |", data["spec"])
    assert any("SN1 runs on 'Default'" in p for p in problems(data))


def test_a_row_claiming_no_source_is_caught_unless_the_page_alone_has_the_duty() -> None:
    data = planted()
    data["spec"] = re.sub(r"(\| SN7 \| )([^|]*)\|[^|]*\|", r"\1none: the React screen has nothing like this for the page to keep, so cites none | none |", data["spec"])
    assert any("SN7 claims no React source" in p for p in problems(data))


def test_the_section_moved_to_the_end_is_caught() -> None:
    data = planted()
    section = section_of(data["spec"])
    data["spec"] = data["spec"].replace(section, "") + "\n" + section
    assert any("Scenario SN follows" in p for p in problems(data))


def test_the_function_row_without_the_ids_or_its_route_is_caught() -> None:
    data = planted()
    for row in data["functions"]:
        if row["id"] == ROW:
            row["route"] = ""
            row["scenario"] = "B1, B2, B3, B13"
    found = problems(data)
    assert any(f"{ROW} has the route '', not '{PATH}'" in p for p in found)
    assert any(f"{ROW} does not name ['SN1', 'SN10', 'SN11'" in p for p in found)


def test_the_module_on_the_default_tree_or_with_no_place_is_caught() -> None:
    data = planted()
    data["module"] = data["module"].replace('trees: ["govuk"]', 'trees: ["default"]')
    assert any('trees: ["govuk"]' in p for p in problems(data))
    data = planted()
    data["module"] = data["module"].replace('place: { area: "studio", id: "sources" }', "")
    assert any("place:" in p for p in problems(data))


def test_the_page_left_out_of_the_page_list_is_caught() -> None:
    data = planted()
    data["page_list"] = data["page_list"].replace("  studioSources,\n", "")
    assert any("the page list does not hold the page" in p for p in problems(data))


def test_a_forbidden_word_in_the_page_is_caught() -> None:
    for phrase in ("A recipe", "the target model"):
        data = planted()
        data["words"]["sources.njk"] += f"\n<p>{phrase}</p>\n"
        assert any("sources.njk says" in p for p in problems(data)), phrase
