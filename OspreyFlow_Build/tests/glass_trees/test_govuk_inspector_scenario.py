"""Scenario IN: the inspector on the GOV.UK live graph page, read-only (slice GG3d1; ADR-152 decisions 3, 5, 9 and 12; the owner's word
of 29 November 2026: GG3d1 built, every proposal (a)).

**There is no React-first proof** (decision 12 asks for one only "where one exists"): no journey reads the inspector by itself. The
scenario is written first and the page tests are the proof (`apps/pages/test/govuk/inspector.test.ts`, `live-inspector.spec.ts`,
`keyboard/inspector.spec.ts`).

This file holds the document, the page tests, the `inspector` row and the field census in step:

* a scenario row with no case in its page test, or a case id with no row  -> `test_every_scenario_has_a_page_test_and_back`
* a row whose cited words are not in the file it cites                     -> `test_every_row_cites_words_that_are_in_the_source`
* a scenario that does not say what it shows, who may see it, that it
  works with scripts off, or what it leaves out                            -> `test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off`
* the row without its scenario ids, or given a route                       -> `test_the_inspector_row_carries_the_scenario_and_no_route`
* a field of a model the panel reads neither read by the view model's
  strict reader nor named as left out, or a name for no field              -> `test_the_field_census_is_the_models_fields`

The models are read from their source by `ast`, so a field added to a route's model fails here until the panel reads it or the
scenario names it as left out.

THE FOLDERS THIS TEST WALKS: none. It reads named files only, by path, and plants every fault in an in-memory copy of what it read;
it never writes into the repository. Every planted fault is the real inputs with one thing changed (rule 15), run through the same
`problems` the real inputs go through, which finds nothing in them.
"""

from __future__ import annotations

import ast
import copy
import re
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest
import yaml
from tests import react_record

BUILD = Path(__file__).resolve().parents[2]
ROOT = BUILD.parent
CORE = ROOT / "OspreyFlow_Core"
PAGES = CORE / "apps" / "pages"
SPEC_08 = BUILD / "spec" / "08_ACCEPTANCE_SCENARIOS.md"
FUNCTIONS = PAGES / "FUNCTIONS.yaml"
VIEW_MODEL = CORE / "packages" / "glass-shared" / "src" / "inspector" / "inspectorView.ts"
TESTS = {
    "inspector.test.ts": PAGES / "test" / "govuk" / "inspector.test.ts",
    "live-inspector.spec.ts": PAGES / "test" / "govuk" / "live-inspector.spec.ts",
    "inspector.spec.ts": PAGES / "test" / "govuk" / "keyboard" / "inspector.spec.ts",
    "inspector-write.test.ts": PAGES / "test" / "govuk" / "inspector-write.test.ts",
    "live-inspector-write.spec.ts": PAGES / "test" / "govuk" / "live-inspector-write.spec.ts",
    "risk.test.ts": PAGES / "test" / "govuk" / "risk.test.ts",
}

SECTION = "## Scenario IN"
EXPECTED_IDS = [f"IN{n}" for n in range(1, 46)]
ROW = "inspector"
TITLE = re.compile(r"""\b(?:it|test)\(\s*"([^"]*)\"""")
TOKEN = re.compile(r"\bIN\d+\b")

#: Each model the panel reads, the file it is defined in, and the strict reader (in `inspectorView.ts`) that reads it.
MODELS: dict[str, tuple[Path, str]] = {
    "LinkHistoryResponse": (CORE / "services" / "api" / "link_changes.py", "linkHistoryOf"),
    "LinkChange": (CORE / "services" / "api" / "link_changes.py", "linkHistoryOf"),
    "LinkEventListResponse": (CORE / "services" / "api" / "link_events.py", "linkEventsOf"),
    "EventRecord": (CORE / "packages" / "schemas" / "analytics.py", "linkEventsOf"),
    "LinkNoteListResponse": (CORE / "services" / "api" / "link_notes.py", "linkNotesOf"),
    "LinkNote": (CORE / "packages" / "schemas" / "domain.py", "linkNotesOf"),
    "SharedContacts": (CORE / "packages" / "schemas" / "explore.py", "sharedContactsOf"),
    "SharedContact": (CORE / "packages" / "schemas" / "explore.py", "sharedContactsOf"),
    # GG3d3: the risk page's, read by `riskReadOf` in `server/views/riskWords.ts` (READER_FILES).
    "NeighbourhoodRisk": (CORE / "packages" / "schemas" / "domain.py", "riskReadOf"),
    "RiskContribution": (CORE / "packages" / "schemas" / "domain.py", "riskReadOf"),
}

#: A reader that is not the view model's, by model: the file it is in.
READER_FILES: dict[str, Path] = {
    "NeighbourhoodRisk": PAGES / "server" / "views" / "riskWords.ts",
    "RiskContribution": PAGES / "server" / "views" / "riskWords.ts",
}

#: The fields the panel draws, by model: each must be read by its strict reader, by name.
DRAWN: dict[str, tuple[str, ...]] = {
    "LinkHistoryResponse": ("changes", "truncated"),
    "LinkChange": ("changed_at", "reason", "before", "after"),
    "LinkEventListResponse": ("total", "offset", "events"),
    "EventRecord": ("occurred_at", "properties"),
    "LinkNoteListResponse": ("notes",),
    "LinkNote": ("body", "created_at", "edited_at", "mine"),
    "SharedContacts": ("contacts", "total"),
    "SharedContact": ("node", "shared"),
    "NeighbourhoodRisk": ("score", "max_hops", "decay", "window_days", "as_of", "contributions"),
    "RiskContribution": ("name", "hops", "contribution", "summaries"),
}

#: GG3d2: each request a write sends, the file it is defined in, the file that builds it, and how a field it sends is written there.
SENT: dict[str, tuple[Path, Path, str]] = {
    "LinkChangeRequest": (CORE / "services" / "api" / "link_changes.py", CORE / "packages" / "glass-shared" / "src" / "inspector" / "linkChangeForm.ts", "input.{}"),
    "LinkNoteBody": (CORE / "services" / "api" / "link_notes.py", PAGES / "server" / "liveGraph.ts", "{{ {}: text }}"),
}

#: What the scenario must say in its own words.
PROSE: tuple[tuple[str, str], ...] = (
    ("what the page is", "**What the page is.**"),
    ("who may see it", "**Who may see it.**"),
    ("scripts off", "**Works with scripts off.**"),
    ("what it leaves out", "**Left out, by field name.**"),
    ("the refusal", "**the same 404 page, words and status, as a path nothing serves**"),
    ("the latest wins", "**the latest selection wins**"),
    ("not found said", '"This link is not in the case\'s graph."'),
    ("no author", "who made a change is left out for 0.7.0"),
    ("filters nothing", "The page filters nothing and keeps nothing between renders or readers."),
)


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def section_of(spec_08: str) -> str:
    start = spec_08.index(SECTION)
    end = spec_08.find("\n## ", start + 1)
    return spec_08[start : end if end != -1 else len(spec_08)]


def rows_of(section: str) -> dict[str, list[str]]:
    rows: dict[str, list[str]] = {}
    for line in section.splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if cells and re.fullmatch(r"IN\d+", cells[0]):
            rows[cells[0]] = cells
    return rows


def model_fields(source: str, name: str) -> list[str] | None:
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.ClassDef) and node.name == name:
            return [s.target.id for s in node.body if isinstance(s, ast.AnnAssign) and isinstance(s.target, ast.Name)]
    return None


def left_out_of(section: str) -> dict[str, list[str]]:
    """The "Left out, by field name." paragraph: each `Of `Model`:` sentence and the backticked names in it."""
    paragraph = section[section.index("**Left out, by field name.**") :].split("\n\n")[0]
    out: dict[str, list[str]] = {}
    for model, rest in re.findall(r"Of `(\w+)`(?:'s `\w+`)?: (.*?)(?=\. Of `|\. A link's strength|$)", paragraph, flags=re.S):
        out[model] = re.findall(r"`(\w+)`", rest)
    return out


def reader_source(view_model: str, reader: str) -> str:
    start = view_model.index(f"export function {reader}(")
    end = view_model.find("\nexport ", start + 1)
    return view_model[start:end]


def inputs() -> dict[str, Any]:
    return {
        "spec": read(SPEC_08),
        "functions": yaml.safe_load(read(FUNCTIONS)),
        "tests": {name: read(path) for name, path in TESTS.items()},
        "view_model": read(VIEW_MODEL),
        "reader_files": {name: read(path) for name, path in READER_FILES.items()},
        "models": {name: read(path) for name, (path, _) in MODELS.items()},
        "sent_models": {name: read(path) for name, (path, _, _) in SENT.items()},
        "builders": {name: read(builder) for name, (_, builder, _) in SENT.items()},
        "sources": {},
    }


def scenario_problems(data: dict[str, Any]) -> list[str]:
    rows = rows_of(section_of(data["spec"]))
    problems: list[str] = []
    if sorted(rows, key=lambda i: int(i[2:])) != EXPECTED_IDS:
        problems.append(f"the scenario's ids are {sorted(rows)}, not IN1 to IN45")
    titled: dict[str, set[str]] = {}
    for name, source in data["tests"].items():
        for title in TITLE.findall(source):
            for token in TOKEN.findall(title):
                titled.setdefault(token, set()).add(name)
    for row_id, cells in rows.items():
        test_file = cells[3].strip("`") if len(cells) > 3 else ""
        if test_file not in data["tests"]:
            problems.append(f"{row_id} names {test_file!r}, which is not one of the scenario's page tests")
        elif test_file not in titled.get(row_id, set()):
            problems.append(f"{row_id} has no case in {test_file}")
        if len(cells) < 5 or cells[4] != "GOV.UK":
            problems.append(f"{row_id} is not a GOV.UK row")
    for token in titled:
        if token not in rows:
            problems.append(f"a case names {token}, which is no row of the scenario")
    return problems


def citation_problems(data: dict[str, Any]) -> list[str]:
    problems: list[str] = []
    for row_id, cells in rows_of(section_of(data["spec"])).items():
        found = re.match(r'`([^`]+)` "(.*)"$', cells[2])
        if not found:
            problems.append(f"{row_id} cites no path and words")
            continue
        path, words = found.group(1), found.group(2).replace('\\"', '"')
        source = data["sources"].get(path)
        if source is None:
            file = CORE / path
            source = read(file) if file.is_file() else None
        if source is None:
            problems.append(f"{row_id} cites {path}, which is not a file")
        elif words not in source:
            problems.append(f"{row_id} cites words not in {path}: {words!r}")
    return problems


def prose_problems(data: dict[str, Any]) -> list[str]:
    section = section_of(data["spec"])
    return [f"the scenario does not say {what}" for what, words in PROSE if words not in section]


def function_problems(data: dict[str, Any]) -> list[str]:
    rows = [r for r in data["functions"]["functions"] if r["id"] == ROW]
    if len(rows) != 1:
        return [f"{len(rows)} rows named {ROW}"]
    row = rows[0]
    problems = []
    listed = [s.strip() for s in row["scenario"].split(",")]
    if listed != ["B11", *EXPECTED_IDS]:
        problems.append(f"the {ROW} row's scenario is {row['scenario']!r}")
    if row["route"]:
        problems.append(f"the {ROW} row has a route while the function is not complete")
    if row["slice"] != "GG3d1":
        problems.append(f"the {ROW} row's slice is {row['slice']!r}")
    return problems


def census_problems(data: dict[str, Any]) -> list[str]:
    section = section_of(data["spec"])
    left = left_out_of(section)
    problems: list[str] = []
    for model, (_, reader) in MODELS.items():
        fields = model_fields(data["models"][model], model)
        if fields is None:
            problems.append(f"{model} is not defined where the census looks")
            continue
        drawn = DRAWN[model]
        out = left.get(model, [])
        source = reader_source(data["reader_files"].get(model, data["view_model"]), reader)
        for field in fields:
            if field in drawn and field in out:
                problems.append(f"{model}.{field} is both drawn and left out")
            elif field not in drawn and field not in out:
                problems.append(f"{model}.{field} is neither drawn nor named as left out")
        for field in drawn:
            if field not in fields:
                problems.append(f"{model}.{field} is drawn but is no field of the model")
            elif f'"{field}"' not in source:
                problems.append(f"{model}.{field} is drawn but {reader} never reads it")
        for field in out:
            if field not in fields:
                problems.append(f"{model}: the scenario leaves out {field!r}, which is no field of the model")
    return problems


def sent_problems(data: dict[str, Any]) -> list[str]:
    """GG3d2: every field of a request a write sends is built by the file that sends it, and nothing else is sent."""
    problems: list[str] = []
    for model, (_, _, shape) in SENT.items():
        fields = model_fields(data["sent_models"][model], model)
        if fields is None:
            problems.append(f"{model} is not defined where the census looks")
            continue
        for field in fields:
            # A field is sent as `input.<field> = …`, or as the request's first, `{ <field> }` (`toChangeInput`'s reason).
            if shape.format(field) not in data["builders"][model] and f"{{ {field} }}" not in data["builders"][model]:
                problems.append(f"{model}.{field} is never sent by its builder")
    return problems


def problems(data: dict[str, Any]) -> list[str]:
    return [
        *scenario_problems(data),
        *citation_problems(data),
        *prose_problems(data),
        *function_problems(data),
        *census_problems(data),
        *sent_problems(data),
    ]


@pytest.fixture(scope="module")
def real() -> dict[str, Any]:
    return inputs()


def test_the_real_inputs_have_no_problem(real: dict[str, Any]) -> None:
    assert problems(real) == []


def test_every_scenario_has_a_page_test_and_back(real: dict[str, Any]) -> None:
    assert scenario_problems(real) == []


def test_every_row_cites_words_that_are_in_the_source(real: dict[str, Any]) -> None:
    assert citation_problems(real) == []


def test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off(real: dict[str, Any]) -> None:
    assert prose_problems(real) == []


def test_the_inspector_row_carries_the_scenario_and_no_route(real: dict[str, Any]) -> None:
    assert function_problems(real) == []


def test_the_field_census_is_the_models_fields(real: dict[str, Any]) -> None:
    assert census_problems(real) == []


# ------------------------------------------------------------------------------------------------ each check shown red (rule 15)


def _spec(old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        section = section_of(data["spec"])
        assert old in section, old
        data["spec"] = data["spec"].replace(section, section.replace(old, new, 1))

    return plant


def _test(name: str, old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        assert old in data["tests"][name], old
        data["tests"][name] = data["tests"][name].replace(old, new, 1)

    return plant


def _model(model: str, old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        assert old in data["models"][model], old
        data["models"][model] = data["models"][model].replace(old, new, 1)

    return plant


def _view(old: str, new: str) -> Callable[[dict[str, Any]], None]:
    """Every occurrence: the reader reads a field in its check and again in what it keeps."""

    def plant(data: dict[str, Any]) -> None:
        assert old in data["view_model"], old
        data["view_model"] = data["view_model"].replace(old, new)

    return plant


def _row(key: str, value: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        for row in data["functions"]["functions"]:
            if row["id"] == ROW:
                row[key] = value

    return plant


def _cited(path: str, old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        source = read(react_record.cited(CORE, path))
        assert old in source, old
        data["sources"][path] = source.replace(old, new)

    return plant


PLANTS: dict[str, tuple[Callable[[dict[str, Any]], None], str]] = {
    "a row removed": (_spec("| IN16 |", "| XX16 |"), "not IN1 to IN45"),
    "a case removed from its page test": (_test("live-inspector.spec.ts", '"IN8: two', '"two'), "IN8 has no case in live-inspector.spec.ts"),
    "a case naming no row": (_test("inspector.test.ts", '"IN3: a history', '"IN99: a history'), "names IN99"),
    "a row naming the wrong page test": (_spec("| `live-inspector.spec.ts` | GOV.UK |\n| IN9", "| `inspector.test.ts` | GOV.UK |\n| IN9"), "IN8 has no case in inspector.test.ts"),
    "a cited word changed in its source": (_cited("apps/pages/modules/graph/liveInspector.ts", "The latest selection wins", "The last one wins"), "IN8 cites words not in"),
    "the latest-wins sentence gone": (_spec("**the latest selection wins**", "the latest selection is shown"), "does not say the latest wins"),
    "the scripts-off paragraph gone": (_spec("**Works with scripts off.**", "With scripts off."), "does not say scripts off"),
    "the row given a route": (_row("route", "/cases/graph"), "has a route"),
    "the row missing an id": (_row("scenario", "B11, IN1"), "row's scenario"),
    "a model field added": (_model("LinkNote", "    mine: bool = False", "    mine: bool = False\n    pinned: bool = False"), "LinkNote.pinned is neither drawn nor named"),
    "a left-out name for no field": (_spec("`load_id`, ", "`load_id`, `loader_id`, "), "leaves out 'loader_id'"),
    "a drawn field the reader never reads": (_view('body["truncated"]', 'body["cut"]'), "LinkHistoryResponse.truncated is drawn but linkHistoryOf never reads it"),
    "a request field the builder never sends": (
        lambda data: data["sent_models"].__setitem__(
            "LinkChangeRequest", data["sent_models"]["LinkChangeRequest"].replace("    reason: str\n    type: str | None = None\n", "    reason: str\n    urgency: str | None = None\n    type: str | None = None\n", 1)
        ),
        "LinkChangeRequest.urgency is never sent",
    ),
    "a drawn field also named left out": (_spec("Of `LinkNote`: `id`,", "Of `LinkNote`: `body`, `id`,"), "LinkNote.body is both drawn and left out"),
}


@pytest.mark.parametrize("name", sorted(PLANTS))
def test_each_check_is_red_with_one_thing_changed(name: str, real: dict[str, Any]) -> None:
    plant, expected = PLANTS[name]
    data = copy.deepcopy(real)
    plant(data)
    found = problems(data)
    assert any(expected in p for p in found), found
