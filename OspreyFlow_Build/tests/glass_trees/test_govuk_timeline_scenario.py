"""Scenario TL: a case's timeline as a page, read-only, on the GOV.UK tree (slice GG3c; ADR-152 decisions 1, 5, 6, 7, 8 and 12; the
owner's word of 29 November 2026: every proposal (a) of GG3c's draft).

**There is no React-first proof** (decision 12 asks for one only "where one exists"): the React timeline is a strip under the canvas,
and each of the `timeline-playback` row's journeys starts from the canvas's selection and a brush; none reads a whole case's timeline by
its address. The scenario is written first, and the page test (`apps/pages/test/govuk/timeline.test.ts`) is the proof.

This file holds the document, the page test, the `timeline-playback` row, the route list, the page module and the field census in step:

* a scenario with no page test, or a page test with no scenario     -> `test_every_scenario_has_a_page_test_and_back`
* a row whose cited words are not in the file it cites               -> `test_every_row_cites_words_that_are_in_the_source`
* a scenario that does not say what the page shows, who may see it,
  that it works with scripts off, or what it leaves out             -> `test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off`
* the row without its scenario ids or its journeys, given a route
  while the function is incomplete                                   -> `test_the_timeline_row_carries_the_scenario_and_no_route`
* the page's path not in the route list, or listed twice            -> `test_the_route_list_holds_the_timeline_s_path_once`
* the page module not the row's, at the path, for the GOV.UK tree
  alone, answering GET alone, or not in the one table of pages       -> `test_the_page_module_is_the_timeline_rows_at_its_path`
* a field of `Histogram`, `HistogramBucket`, `CaseEvents` or
  `CaseEventHolder` neither drawn nor named as left out, a name for
  no field, or a field never on the wire the strict reader requires  -> `test_the_field_census_is_the_models_fields`
* the page's bucketings not the model's                              -> `test_the_page_allows_exactly_the_models_values`

The models are read from their source by `ast` (the classes' annotated fields, and `exclude=True` for a field never on the wire), so a
field added to a route's model fails this test until the page draws it or the scenario names it as left out.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path, and plants every fault in an
in-memory copy of what it read; it never writes into the repository. The files, from the repository's root:
`OspreyFlow_Build/spec/{08_ACCEPTANCE_SCENARIOS,02_GLASS_FRONTEND,03_CONDUIT_MIDDLEWARE,06_DECISIONS}.md`, and under
`OspreyFlow_Core`: `apps/pages/FUNCTIONS.yaml`, `apps/pages/tree-govuk/routes.yaml`, `apps/pages/test/govuk/timeline.test.ts`,
`apps/pages/test/govuk/keyboard/timeline.spec.ts`, `apps/pages/test/govuk/scripts-off/timeline.spec.ts`,
`apps/pages/server/{timeline,pageList,pages,app}.ts`, `apps/pages/server/views/{timelineWords,notFoundWords}.ts`,
`services/api/app.py`, `packages/schemas/analytics.py`, `packages/adapters/analytics_duckdb/adapter.py`,
`apps/workspace/src/timeline/Timeline.tsx`, `packages/glass-shared/src/analytics/eventsElsewhere.ts`.

Every planted fault is the real inputs with one thing changed (rule 15), run through the same `problems` the real inputs go through,
which finds nothing in them.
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
SPEC = BUILD / "spec"

SPEC_08 = SPEC / "08_ACCEPTANCE_SCENARIOS.md"
FUNCTIONS = PAGES / "FUNCTIONS.yaml"
ROUTES = PAGES / "tree-govuk" / "routes.yaml"
PAGE_TEST = PAGES / "test" / "govuk" / "timeline.test.ts"
KEYBOARD_TEST = PAGES / "test" / "govuk" / "keyboard" / "timeline.spec.ts"
SCRIPTS_OFF_TEST = PAGES / "test" / "govuk" / "scripts-off" / "timeline.spec.ts"
PAGE_MODULE = PAGES / "server" / "timeline.ts"
WORDS = PAGES / "server" / "views" / "timelineWords.ts"
PAGE_LIST = PAGES / "server" / "pageList.ts"
ANALYTICS = CORE / "packages" / "schemas" / "analytics.py"
APP = CORE / "services" / "api" / "app.py"

#: Each closed field's allowed values: the page's list (in `timelineWords.ts`) and where the model's own are defined (an enum's
#: members' values), so a bucketing added to the model fails here first.
VALUES: dict[str, tuple[str, Path, str]] = {
    "BUCKETINGS": ("HistogramBucketing", ANALYTICS, "enum"),
}

SECTION = "## Scenario TL"
ID = re.compile(r"^TL\d+$")
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(TL\d+): """)
PAGE_TEST_NAME = "timeline.test.ts"
PATH = "/cases/timeline"
#: GG3c's rows, then GG3h's window of dates (TL17 to TL21), then FC6's list, week and event (TL22 to TL27) and Play (TL28 to TL31), each a case of the page test.
# FC6 part 4: TL32 to TL35, the kinds and the item. FC6 part 5: TL36 and TL37, Save as a trend; S1: TL38, its right.
# The visual sweep's F06b (the owner's R208, 9 December 2026): TL39, by 7 days past 60 periods; TL40, the table's pages of 26 rows.
EXPECTED_IDS = [f"TL{n}" for n in range(1, 41)]
JOURNEYS = ["A4", "A5", "A11", "B16", "B17", "B18"]
ROW = "timeline-playback"
ROW_NAME = "Timeline and playback"

#: Each model the page reads, and the file it is defined in.
MODELS: dict[str, Path] = {
    "Histogram": ANALYTICS,
    "HistogramBucket": ANALYTICS,
    "CaseEvents": ANALYTICS,
    "CaseEventHolder": ANALYTICS,
    # FC6 part 2: the events route's page, its rows and their ends.
    "CaseEventPage": APP,
    "CaseEventRow": APP,
    "CaseEventEnd": APP,
}

#: What each behaviour of the page is, by id: a behaviour with no scenario is one nobody will build or test.
BRIEF: dict[str, tuple[str, ...]] = {
    "the count by the day, the case alone in the filter": ("TL1",),
    "every event on one day: by the hour": ("TL2",),
    "a long span: coarser periods, nothing cut": ("TL3",),
    "each bar and cell against its row": ("TL4",),
    "the weekday and hour grid, Monday first": ("TL5",),
    "structure, no inline style, keyboard and scripts off": ("TL6",),
    "no events: the holders named, each a link": ("TL7",),
    "no events and no holder": ("TL8",),
    "every refusal: one 404": ("TL9",),
    "the strict reader": ("TL10",),
    "a failed read, an ended session": ("TL11",),
    "no internal id": ("TL12",),
    "the field census": ("TL13",),
    "the trees, the lists, the case page's link and the words": ("TL14",),
    "the reads, as the person; markup as text": ("TL15",),
    "each check red against the real page with one thing changed": ("TL16",),
    "a window of dates on the count over time": ("TL17",),
    "the same window on the weekday grid, kept by each view's link": ("TL18",),
    "a wrong window said, nothing asked": ("TL19",),
    "the whole case, and the window carried to the graph": ("TL20",),
    "access control with a window (rule 4)": ("TL21",),
    "the List view, a page at a time, the total said": ("TL22",),
    "this week, and the weeks either side": ("TL23",),
    "choosing an event: its items and the graph": ("TL24",),
    "an event not given is the one 404": ("TL25",),
    "the strict reader of the events' page": ("TL26",),
    "access control on the list, a week and an event (rule 4)": ("TL27",),
    "Play and Speed, hidden until the module shows them": ("TL28",),
    "where Play starts and ends, of the reader's own events (rule 3)": ("TL29",),
    "the part a step swaps, never the player": ("TL30",),
    "a step: the server's own links, the swap, the end, the live line; by keys and with scripts off": ("TL31",),
    "the kinds of event, each counted, sent in every read": ("TL32",),
    "an item: read first, the one 404, every read narrowed": ("TL33",),
    "the kinds and the item on every link, through Play": ("TL34",),
    "the strict reader of the kinds' counts": ("TL35",),
    "save as a trend: the kinds, by week, over the window's length, said plainly": ("TL36",),
    "no trend form where there is no length or too many kinds": ("TL37",),
    "the right to run analysis said in place of the trend form, before any work": ("TL38",),
    "past 60 days with events, asked again by 7 days and said so": ("TL39",),
    "the table pages at 26 rows, every bar on each page; a wrong page the one 404": ("TL40",),
}

#: What the scenario must say in its own words.
PROSE: tuple[tuple[str, str], ...] = (
    ("what the page is", "**What the page is.**"),
    ("who may see it", "**Who may see it.**"),
    ("scripts off", "**Works with scripts off.**"),
    ("what it leaves out", "**Left out, by field name.**"),
    ("the refusal", "**the same 404 page, words and status, as a path nothing serves**"),
    ("read-only", "read-only"),
    ("the Default tree", "answers `/cases/timeline` as a path nothing serves"),
    ("the filtering rule", "filters nothing after the answer comes"),
    ("no cut", "so nothing is cut and the total does not change (rule 2)"),
    ("the empty periods", '**periods with no events are not listed, and the page says so** ("Periods with no events are not listed.")'),
    ("Monday first", "Monday first (the route's weekday 0)"),
    ("UTC", "Times are said in UTC, as the route counts them."),
    ("at most four reads", "so at most four reads a render"),
)


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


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
        if not line.startswith("| TL"):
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


def model_fields(source: str, name: str) -> tuple[list[str], set[str]] | None:
    """The annotated fields of the class `name` in `source`, in order, and those marked `exclude=True` (never on the wire)."""
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.ClassDef) and node.name == name:
            fields: list[str] = []
            excluded: set[str] = set()
            for item in node.body:
                if isinstance(item, ast.AnnAssign) and isinstance(item.target, ast.Name):
                    if item.target.id == "model_config":
                        continue
                    fields.append(item.target.id)
                    value = item.value
                    if isinstance(value, ast.Call) and any(
                        k.arg == "exclude" and isinstance(k.value, ast.Constant) and k.value.value is True
                        for k in value.keywords
                    ):
                        excluded.add(item.target.id)
            return fields, excluded
    return None


CENSUS_LINE = re.compile(r"^\s*(\w+): \{ drawn: \[([^\]]*)\], left: \[([^\]]*)\] \},?$", re.MULTILINE)


def names(listed: str) -> list[str]:
    return re.findall(r'"([^"]+)"', listed)


def census_of(words: str) -> dict[str, tuple[list[str], list[str]]]:
    """`{model: (drawn, left out)}` as the page's words module declares them (`CENSUS` in `timelineWords.ts`)."""
    block = re.search(r"export const CENSUS = \{(.*?)\n\} as const;", words, flags=re.DOTALL)
    if block is None:
        return {}
    return {m.group(1): (names(m.group(2)), names(m.group(3))) for m in CENSUS_LINE.finditer(block.group(1))}


def left_out_sentence(section: str) -> dict[str, list[str]]:
    """`{model: [field, ...]}` from the scenario's "Left out, by field name" paragraph: each `Of `Model`:` part, its backticked fields."""
    para = next((p for p in section.split("\n\n") if p.startswith("**Left out, by field name.**")), "")
    # The clause after the last model ("Every other field ...") names what is drawn, not what is left out.
    para = para.split("Every other field")[0]
    out: dict[str, list[str]] = {}
    for part in re.split(r"(?=Of `)", para):
        head = re.match(r"Of `(\w+)`: (.*)", part, flags=re.DOTALL)
        if head:
            # The backticked names outside each clause's parentheses (`a` (why), `b` (why)): a parenthesis may itself hold others.
            body = re.sub(r"\([^)]*\)", "", head.group(2))
            out[head.group(1)] = re.findall(r"`(\w+)`", body)
    return out


def inputs() -> dict[str, Any]:
    """Everything `problems` reads, as text or parsed data: a plant changes one entry."""
    return {
        "spec_08": read(SPEC_08),
        "functions": yaml.safe_load(read(FUNCTIONS))["functions"],
        "routes": tree_parity.govuk_tree_routes(),
        "page_test": read(PAGE_TEST),
        "page_module": read(PAGE_MODULE),
        "page_list": read(PAGE_LIST),
        "words": read(WORDS),
        "models": {name: read(path) for name, path in MODELS.items()},
        "value_sources": {path: read(path) for _, path, _ in VALUES.values()},
    }


# ---------------------------------------------------------------------------------------------------- the checks


def scenario_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    section = section_of(data["spec_08"])
    if not section:
        return [f"spec/08 has no section headed {SECTION!r}"]
    rows = rows_of(section)
    if not rows:
        return ["the scenario TL section has no table row"]
    for row_id, cells in rows.items():
        if not ID.match(row_id):
            found.append(f"{row_id} is not an id of the form TL<number>")
        behaviour, read_from, page_test, tree = cells
        if not behaviour:
            found.append(f"{row_id} says no behaviour")
        if tree != "GOV.UK":
            found.append(f"{row_id} runs on {tree!r}: the timeline page is the GOV.UK tree's")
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
    """The scenario says, in its own words, what the page shows, who may see it, that it works with scripts off and what it leaves out."""
    section = section_of(data["spec_08"])
    found: list[str] = []
    for label, text in PROSE:
        if text not in section:
            found.append(f"the scenario does not say {label}: {text!r}")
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
    rows = {row["id"]: row for row in data["functions"]}
    row = rows.get(ROW)
    if row is None:
        return [f"the {ROW} row is missing"]
    ids = [item.strip() for item in row["scenario"].split(",") if item.strip()]
    if ids != JOURNEYS + EXPECTED_IDS or ids[len(JOURNEYS) :] != list(rows_of(section_of(data["spec_08"]))):
        found.append(f"the {ROW} row's scenario is {row['scenario']!r}, not its journeys and the section's ids")
    if row["route"] != "":
        found.append(f"the {ROW} row has the route {row['route']!r}: the function is not complete, so its route stays empty")
    if row["status"] != "planned":
        found.append(f"the {ROW} row's status is {row['status']!r}, not planned")
    if row["name"] != ROW_NAME:
        found.append(f"the {ROW} row's name has moved: only its scenario is this slice's to fill")
    if PATH in [r.get("route") for r in data["functions"]]:
        found.append(f"a row has the route {PATH}: the timeline function is not complete")
    return found


def route_problems(data: dict[str, Any]) -> list[str]:
    # The page's own path is in the tree's route list, once. Whether the list and the pages that name the GOV.UK tree agree is
    # checked in one place, `apps/pages/test/govuk/help.test.ts` (HP9), from the files themselves, so a page added to the tree
    # edits no other page's test (`test_route_pins.py`).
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
        ("GET alone", 'methods: ["GET"]'),
    ):
        if needle not in text:
            found.append(f"the page module does not name {label}: {needle!r}")
    if not re.search(r"\btimelinePage\b", data["page_list"]):
        found.append("the one table of pages (pageList.ts) does not hold the timeline page")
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
            found.append(f"the page's census has no line for {model}")
            continue
        drawn, left = census[model]
        for field in sorted(set(fields) - set(drawn) - set(left)):
            found.append(f"{model}.{field} is neither drawn by the page nor named as left out")
        for field in sorted((set(drawn) | set(left)) - set(fields)):
            found.append(f"the census names {model}.{field}, which the model does not have")
        for field in sorted(set(drawn) & set(left)):
            found.append(f"the census has {model}.{field} both drawn and left out")
        # The strict reader requires every field the census names (`REQUIRED`): a field never on the wire would refuse every answer.
        for field in sorted(excluded & (set(drawn) | set(left))):
            found.append(f"{model}.{field} is never on the wire, but the page's strict reader requires it")
        if sorted(sentence.get(model, [])) != sorted(left):
            found.append(
                f"the scenario's left-out sentence names {sentence.get(model, [])} of {model}, the page leaves out {left}"
            )
    for model in sorted(set(sentence) - set(data["models"])):
        found.append(f"the scenario's left-out sentence names {model}, which the page does not read")
    return found


def model_values(source: str, name: str, how: str) -> list[str] | None:
    """The values of the enum `name` (its members' string values), in order, from `source`."""
    for node in ast.walk(ast.parse(source)):
        if how == "enum" and isinstance(node, ast.ClassDef) and node.name == name:
            return [
                item.value.value
                for item in node.body
                if isinstance(item, ast.Assign) and isinstance(item.value, ast.Constant) and isinstance(item.value.value, str)
            ]
    return None


def values_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for listed, (name, path, how) in VALUES.items():
        page = re.search(rf"export const {listed}(?::[^=]*)? = \[([^\]]*)\]", data["words"])
        if page is None:
            found.append(f"timelineWords.ts declares no {listed} list")
            continue
        model = model_values(data["value_sources"][path], name, how)
        if model is None:
            found.append(f"{name} is not in {path.name}")
        elif sorted(names(page.group(1))) != sorted(model):
            found.append(f"the page's {listed} are {names(page.group(1))}, but {name} holds {model}")
    return found


CHECKS = (
    scenario_problems,
    prose_problems,
    citation_problems,
    function_problems,
    route_problems,
    module_problems,
    census_problems,
    values_problems,
)


# ---------------------------------------------------------------------------------------------------- the real inputs


def test_the_real_inputs_have_no_problem() -> None:
    data = inputs()
    for check in CHECKS:
        assert check(data) == [], check.__name__


def test_every_scenario_has_a_page_test_and_back() -> None:
    assert scenario_problems(inputs()) == []
    assert KEYBOARD_TEST.is_file(), "TL6 names keyboard/timeline.spec.ts, which is not a file"
    assert SCRIPTS_OFF_TEST.is_file(), "TL6 names scripts-off/timeline.spec.ts, which is not a file"
    section = section_of(read(SPEC_08))
    for name in ("keyboard/timeline.spec.ts", "scripts-off/timeline.spec.ts", "test_govuk_timeline_scenario.py"):
        assert name in section, name


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(inputs()) == []


def test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off() -> None:
    assert prose_problems(inputs()) == []


def test_the_timeline_row_carries_the_scenario_and_no_route() -> None:
    assert function_problems(inputs()) == []


def test_the_route_list_holds_the_timeline_s_path_once() -> None:
    assert route_problems(inputs()) == []


def test_the_page_module_is_the_timeline_rows_at_its_path() -> None:
    assert module_problems(inputs()) == []


def test_the_field_census_is_the_models_fields() -> None:
    assert census_problems(inputs()) == []


def test_the_page_allows_exactly_the_models_values() -> None:
    assert values_problems(inputs()) == []


def test_the_scenario_sits_after_the_reader_s_and_before_the_studio_s() -> None:
    """Scenario TL sits with the GOV.UK tree's page scenarios: after DR (the page it was built after), before Scenario S (the Default
    tree's Studio, which ends the file). A later page's scenario may come between TL and S."""
    assert placement_problems(read(SPEC_08)) == []


def placement_problems(spec_08: str) -> list[str]:
    names = [line.split(" — ")[0].removeprefix("## Scenario ") for line in spec_08.splitlines() if line.startswith("## Scenario ")]
    if names.count("TL") != 1:
        return [f"spec/08 has {names.count('TL')} Scenario TL sections, not one"]
    at = names.index("TL")
    found: list[str] = []
    if "DR" not in names[:at]:
        found.append("Scenario TL comes before Scenario DR")
    if "S" not in names[at + 1 :]:
        found.append("Scenario TL comes after Scenario S")
    return found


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


def _replace(key: str, old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        assert old in data[key], f"the plant's anchor {old!r} is not in {key}"
        data[key] = data[key].replace(old, new, 1)

    return plant


def _in_section(old: str, new: str) -> Callable[[dict[str, Any]], None]:
    """A change inside Scenario TL's own section: other scenarios carry some of the same sentences."""

    def plant(data: dict[str, Any]) -> None:
        section = section_of(data["spec_08"])
        assert old in section, f"the plant's anchor {old!r} is not in Scenario TL"
        data["spec_08"] = data["spec_08"].replace(section, section.replace(old, new, 1), 1)

    return plant


def _in_section_everywhere(old: str, new: str) -> Callable[[dict[str, Any]], None]:
    """Every use of a phrase in Scenario TL's own section changed: the section says some things twice (its prose and a row)."""

    def plant(data: dict[str, Any]) -> None:
        section = section_of(data["spec_08"])
        assert old in section, f"the plant's anchor {old!r} is not in Scenario TL"
        data["spec_08"] = data["spec_08"].replace(section, section.replace(old, new), 1)

    return plant


def _model(model: str, old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        assert old in data["models"][model], f"the plant's anchor {old!r} is not in {model}'s source"
        data["models"][model] = data["models"][model].replace(old, new, 1)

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


def _source(path: Path, old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        assert old in data["value_sources"][path], f"the plant's anchor {old!r} is not in {path.name}"
        data["value_sources"][path] = data["value_sources"][path].replace(old, new, 1)

    return plant


PLANTS: list[tuple[str, Callable[[dict[str, Any]], None], Callable[[dict[str, Any]], list[str]], str]] = [
    ("a scenario row removed", _without_row("TL9"), scenario_problems, "no scenario TL9"),
    ("a page test case with no scenario row", _without_row("TL16"), scenario_problems, "titled TL16"),
    ("a row run on the other tree", _tree_of_row("TL3", "Default"), scenario_problems, "TL3 runs on"),
    ("a case retitled so the page test names no TL4", _replace("page_test", 'it("TL4: ', 'it("TL44: '), scenario_problems, "titled TL4"),
    (
        "the refusal sentence left out",
        _in_section("**the same 404 page, words and status, as a path nothing serves**", "a refusal"),
        prose_problems,
        "the refusal",
    ),
    ("scripts off left out", _in_section("**Works with scripts off.**", "**Works.**"), prose_problems, "scripts off"),
    ("Monday first left out", _in_section_everywhere("Monday first (the route's weekday 0)", "Sunday first"), prose_problems, "Monday first"),
    (
        "words a source does not hold",
        _in_section('`services/api/app.py` "It counts the case\'s own events alone"', '`services/api/app.py` "It counts every event"'),
        citation_problems,
        "does not hold",
    ),
    (
        "a path that is not a file",
        _in_section('`packages/schemas/analytics.py` "0 = Monday"', '`packages/schemas/histogram.py` "0 = Monday"'),
        citation_problems,
        "which is not a file",
    ),
    ("the row without its scenario", _row(ROW, scenario=", ".join(JOURNEYS)), function_problems, "scenario"),
    ("the row without its journeys", _row(ROW, scenario=", ".join(EXPECTED_IDS)), function_problems, "scenario"),
    ("the row routed while incomplete", _row(ROW, route=PATH), function_problems, "stays empty"),
    ("the row's name moved", _row(ROW, name="Another function"), function_problems, "has moved"),
    ("the page's path listed twice", lambda d: d["routes"].append(PATH), route_problems, "not once"),
    ("the page's path left out of the list", lambda d: d["routes"].remove(PATH), route_problems, "not once"),
    ("the page at another path", _replace("page_module", f'path: "{PATH}"', 'path: "/timeline"'), module_problems, "its path"),
    ("the page for both trees", _replace("page_module", 'trees: ["govuk"]', 'trees: ["default", "govuk"]'), module_problems, "GOV.UK tree alone"),
    ("the page answering POST", _replace("page_module", 'methods: ["GET"]', 'methods: ["GET", "POST"]'), module_problems, "GET alone"),
    ("the page under another row", _replace("page_module", f'id: "{ROW}"', 'id: "documents"'), module_problems, "its id"),
    (
        "the page left out of the table of pages",
        lambda d: d.update(page_list=d["page_list"].replace("timelinePage", "somethingElse")),
        module_problems,
        "does not hold the timeline page",
    ),
    (
        "a field added to a bucket",
        _model("HistogramBucket", "    label: str | None = None\n", "    label: str | None = None\n    week: int | None = None\n"),
        census_problems,
        "HistogramBucket.week is neither drawn",
    ),
    (
        "a field added to the holders' answer",
        _model("CaseEvents", "    has_events: bool\n", "    has_events: bool\n    total: int = 0\n"),
        census_problems,
        "CaseEvents.total is neither drawn",
    ),
    (
        "a census name for no field",
        _replace("words", '"label", "count"], left: []', '"label", "count"], left: ["minute"]'),
        census_problems,
        "HistogramBucket.minute, which the model does not have",
    ),
    (
        "a field the page leaves out that the scenario's sentence does not name",
        _replace("words", '"hour", "label", "count"], left: []', '"hour", "count"], left: ["label"]'),
        census_problems,
        "left-out sentence names",
    ),
    (
        "a field both drawn and left out",
        _replace("words", '"label", "count"], left: []', '"label", "count"], left: ["count"]'),
        census_problems,
        "both drawn and left out",
    ),
    (
        "a field taken off the wire that the reader still requires",
        _model("HistogramBucket", "    label: str | None = None\n", "    label: str | None = Field(default=None, exclude=True)\n"),
        census_problems,
        "never on the wire",
    ),
    (
        "a bucketing added to the model",
        _source(ANALYTICS, '    CATEGORICAL = "categorical"\n', '    CATEGORICAL = "categorical"\n    CALENDAR = "calendar"\n'),
        values_problems,
        "HistogramBucketing holds",
    ),
    (
        "a bucketing dropped from the page",
        _replace("words", 'export const BUCKETINGS = ["fixed_interval", "weekday_hour", "categorical"] as const;', 'export const BUCKETINGS = ["fixed_interval", "weekday_hour"] as const;'),
        values_problems,
        "the page's BUCKETINGS",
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
