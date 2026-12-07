"""Scenario AS: a case's assessment on the GOV.UK tree, its judgements, gaps and assumptions read, then recorded by form with evidence
chosen from one of the case's saved views (slice AE1; ADR-152 decisions 1, 4, 5, 6, 7 and 12; the owner's answer E-1 (a) of
29 November 2026: the evidence comes from one saved view of the case, chosen on the page, with no change below the Glass).

**There is no React-first proof of the page** (decision 12 asks for one only "where one exists"): Scenario A's A13 and A14 prove the
React tab, which picks its evidence from the live working set, which no HTTP read gives the page service. The scenario is written
first, from that screen, the Conduit's own routes and the rulings, and the page test (`apps/pages/test/govuk/assessment.test.ts`) is the
proof.

This file holds the document, the page test, the `assessment-export` row, the route list, the page module and the field census in step:

* a scenario with no page test, or a page test with no scenario     -> `test_every_scenario_has_a_page_test_and_back`
* a row whose cited words are not in the file it cites               -> `test_every_row_cites_words_that_are_in_the_source`
* a scenario that does not say what the page shows, who may see it,
  that it works with scripts off, or what it leaves out             -> `test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off`
* the row without its scenario ids or its journeys, or without its
  route now AE3's chart makes the function whole                     -> `test_the_assessment_row_carries_the_scenario_and_its_route`
* the page's path not in the route list, or listed twice            -> `test_the_route_list_holds_the_page_s_path_once`
* the page module not the row's, at the path, for the GOV.UK tree
  alone, answering GET and POST alone, or not in the one table       -> `test_the_page_module_is_the_rows_at_its_path`
* a field of the routes' models neither drawn, used nor named as
  left out, a name for no field, or a field never on the wire that
  the page's strict reader requires                                  -> `test_the_field_census_is_the_models_fields`
* the page's gap statuses not the model's                            -> `test_the_page_allows_exactly_the_models_values`

The models are read from their source by `ast`, so a field added to a route's model fails this test until the page draws it, uses it or
the scenario names it as left out.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path, and plants every fault in an
in-memory copy of what it read; it never writes into the repository. The files, from the repository's root:
`OspreyFlow_Build/spec/{08_ACCEPTANCE_SCENARIOS,06_DECISIONS}.md`, `OspreyFlow_Build/process/lanes/v062/RULINGS.md`, and under
`OspreyFlow_Core`: `apps/pages/FUNCTIONS.yaml`, `apps/pages/tree-govuk/routes.yaml`, `apps/pages/test/govuk/assessment.test.ts`,
`apps/pages/test/govuk/keyboard/assessment.spec.ts`, `apps/pages/test/govuk/{chart-export.test,chart-export.spec}.ts` and
`apps/pages/test/govuk/keyboard/live-graph.spec.ts` (slice AE3), `apps/pages/server/{assessment,pageList,cases,csrf,app}.ts`,
`apps/pages/server/views/{assessmentWords,notFoundWords}.ts`, `services/api/{app,assessments}.py`,
`services/api/working_set/models.py`, `packages/schemas/domain.py`, `packages/ontology/yardstick.py`,
`apps/workspace/src/assessment/JudgementsPanel.tsx`.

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
PAGE_TEST = PAGES / "test" / "govuk" / "assessment.test.ts"
EXPORT_TEST = PAGES / "test" / "govuk" / "assessment-export.test.ts"
KEYBOARD_TEST = PAGES / "test" / "govuk" / "keyboard" / "assessment.spec.ts"
CHART_TEST = PAGES / "test" / "govuk" / "chart-export.test.ts"
CHART_SPEC = PAGES / "test" / "govuk" / "chart-export.spec.ts"
LIVE_KEYBOARD_TEST = PAGES / "test" / "govuk" / "keyboard" / "live-graph.spec.ts"
PAGE_MODULE = PAGES / "server" / "assessment.ts"
WORDS = PAGES / "server" / "views" / "assessmentWords.ts"
PAGE_LIST = PAGES / "server" / "pageList.ts"
DOMAIN = CORE / "packages" / "schemas" / "domain.py"
YARDSTICK = CORE / "packages" / "ontology" / "yardstick.py"
EXPORT = CORE / "services" / "api" / "export.py"
RESOLUTION = CORE / "services" / "api" / "resolution.py"

SECTION = "## Scenario AS"
ID = re.compile(r"^AS\d+$")
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(AS\d+): """)
PAGE_TEST_NAME = "assessment.test.ts"
#: AE2's rows (AS20 on) are proved by the export's own page test.
EXPORT_TEST_NAME = "assessment-export.test.ts"
FIRST_EXPORT_ROW = 20
#: AE3's rows (AS33 on) are proved by the chart's own page test, with its browser spec.
CHART_TEST_NAME = "chart-export.test.ts"
FIRST_CHART_ROW = 33
PATH = "/cases/assessment"
#: AE1's rows (AS1 to AS19), then AE2's (AS20 to AS32), then AE3's chart (AS33 to AS42).
EXPECTED_IDS = [f"AS{n}" for n in range(1, 43)]
JOURNEYS = ["A13", "A14", "A15"]
ROW = "assessment-export"
ROW_NAME = "Assessment and export"

#: Each model the page reads, and the file it is defined in.
MODELS: dict[str, Path] = {
    "Judgement": DOMAIN,
    "IntelligenceGap": DOMAIN,
    "Assumption": DOMAIN,
    "Yardstick": YARDSTICK,
    "YardstickBand": YARDSTICK,
    "ExportResult": EXPORT,
    "ThresholdResponse": RESOLUTION,
}

#: Each behaviour of the page (the brief's), by id: a behaviour with no scenario is one nobody will build or test.
BRIEF: dict[str, tuple[str, ...]] = {
    "the reads, two readers (access control)": ("AS1",),
    "a gap's hidden entity (access control)": ("AS2",),
    "an assumption's hidden judgement (access control)": ("AS3",),
    "no right or no case: one 404 (access control)": ("AS4",),
    "the address's values": ("AS5",),
    "the flag and the replaced evidence": ("AS6",),
    "three empty lists": ("AS7",),
    "no author": ("AS8",),
    "the yardstick's bands as sent": ("AS9",),
    "a write without record_assessment (access control)": ("AS10",),
    "the editor gate (access control)": ("AS11",),
    "record a judgement": ("AS12",),
    "a judgement with no supporting node": ("AS13",),
    "the Conduit refusing a citation or a link": ("AS14",),
    "record a gap and an assumption": ("AS15",),
    "a view past the cap": ("AS16",),
    "no anti-forgery token": ("AS17",),
    "markup as text, no script": ("AS18",),
    "keyboard and scripts off": ("AS19",),
    "the export read, two exporters (access control)": ("AS20",),
    "no right, below the editor gate (access control)": ("AS21",),
    "handling as sent (access control)": ("AS22",),
    "export a subgraph": ("AS23",),
    "export the report": ("AS24",),
    "the ledger": ("AS25",),
    "export_blocked": ("AS26",),
    "override_required, a holder of export_override": ("AS27",),
    "override_required, anyone else": ("AS28",),
    "the override's fields checked": ("AS29",),
    "the file kept nowhere": ("AS30",),
    "no anti-forgery token on the export": ("AS31",),
    "the export by keyboard and scripts off": ("AS32",),
    "the chart's items, two readers (access control)": ("AS33",),
    "the chart's handling as received (access control)": ("AS34",),
    "the chart with no right or below the gate (access control)": ("AS35",),
    "the chart blocked, nothing captured": ("AS36",),
    "the chart's override": ("AS37",),
    "the chart's mark": ("AS38",),
    "the real capture": ("AS39",),
    "the capture library's version (I20)": ("AS40",),
    "the chart by keyboard": ("AS41",),
    "the row closed at its route": ("AS42",),
}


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
        if not line.startswith("| AS"):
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


CENSUS_LINE = re.compile(
    r"^\s*(\w+): \{ drawn: \[([^\]]*)\],(?: used: \[([^\]]*)\],)? left: \[([^\]]*)\] \},?$", re.MULTILINE
)


def names(listed: str | None) -> list[str]:
    return re.findall(r'"([^"]+)"', listed or "")


def census_of(words: str) -> dict[str, tuple[list[str], list[str], list[str]]]:
    """`{model: (drawn, used, left out)}` as the page's words module declares them (`CENSUS` in `assessmentWords.ts`)."""
    block = re.search(r"export const CENSUS = \{(.*?)\n\} as const;", words, flags=re.DOTALL)
    if block is None:
        return {}
    return {
        m.group(1): (names(m.group(2)), names(m.group(3)), names(m.group(4))) for m in CENSUS_LINE.finditer(block.group(1))
    }


def left_out_sentence(section: str) -> dict[str, list[str]]:
    """`{model: [field, ...]}` from the scenario's "Left out, by field name" paragraph: each `Of `Model`:` part, its backticked fields."""
    para = next((p for p in section.split("\n\n") if p.startswith("**Left out, by field name.**")), "")
    # The clause after the last model ("A judgement's `id` is used ...") names what is used, not what is left out.
    para = para.split("A judgement's `id` is used")[0]
    out: dict[str, list[str]] = {}
    for part in re.split(r"(?=Of `)", para):
        head = re.match(r"Of `(\w+)`: (.*)", part, flags=re.DOTALL)
        if head:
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
        "export_test": read(EXPORT_TEST),
        "chart_test": read(CHART_TEST),
        "page_module": read(PAGE_MODULE),
        "page_list": read(PAGE_LIST),
        "words": read(WORDS),
        "models": {name: read(path) for name, path in MODELS.items()},
        "domain": read(DOMAIN),
    }


# ---------------------------------------------------------------------------------------------------- the checks


def scenario_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    section = section_of(data["spec_08"])
    if not section:
        return [f"spec/08 has no section headed {SECTION!r}"]
    rows = rows_of(section)
    if not rows:
        return ["the scenario AS section has no table row"]
    for row_id, cells in rows.items():
        if not ID.match(row_id):
            found.append(f"{row_id} is not an id of the form AS<number>")
        behaviour, read_from, page_test, tree = cells
        if not behaviour:
            found.append(f"{row_id} says no behaviour")
        if tree != "GOV.UK":
            found.append(f"{row_id} runs on {tree!r}: the assessment page is the GOV.UK tree's")
        if not read_from:
            found.append(f"{row_id} says nothing of what it was read from")
        number = int(row_id[2:]) if ID.match(row_id) else 0
        expected = CHART_TEST_NAME if number >= FIRST_CHART_ROW else EXPORT_TEST_NAME if number >= FIRST_EXPORT_ROW else PAGE_TEST_NAME
        if f"`{expected}`" not in page_test:
            found.append(f"{row_id} names no page test {expected}")
    if list(rows)[: len(EXPECTED_IDS)] != EXPECTED_IDS:
        found.append(f"the scenario's first ids are {list(rows)[: len(EXPECTED_IDS)]}, not {EXPECTED_IDS}")
    for behaviour, ids in BRIEF.items():
        for row_id in ids:
            if row_id not in rows:
                found.append(f"the behaviour {behaviour!r} has no scenario {row_id}")
    for name, key, own in (
        (PAGE_TEST_NAME, "page_test", lambda n: n < FIRST_EXPORT_ROW),
        (EXPORT_TEST_NAME, "export_test", lambda n: FIRST_EXPORT_ROW <= n < FIRST_CHART_ROW),
        (CHART_TEST_NAME, "chart_test", lambda n: n >= FIRST_CHART_ROW),
    ):
        named_in_tests = set(TITLE.findall(data[key]))
        mine = {row_id for row_id in set(EXPECTED_IDS) & set(rows) if own(int(row_id[2:]))}
        for row_id in sorted(mine - named_in_tests):
            found.append(f"{row_id} names {name} but no case of it is titled {row_id}")
        for row_id in sorted(named_in_tests - mine):
            found.append(f"{name} has a case titled {row_id}, which is no scenario of its own")
    return found


def prose_problems(data: dict[str, Any]) -> list[str]:
    """The scenario says, in its own words, what the page shows, who may see it, that it works with scripts off and what it leaves out."""
    section = section_of(data["spec_08"])
    found: list[str] = []
    for label, text in (
        ("what the page is", "**What the page is.**"),
        ("who may see it", "**Who may see it.**"),
        ("scripts off", "**Works with scripts off.**"),
        ("what it leaves out", "**Left out, by field name.**"),
        ("the refusal", "**the same 404 page, words and status, as a path nothing serves**"),
        ("the Default tree", "answers `/cases/assessment` as a path nothing serves"),
        ("the filtering rule", "filters nothing after the answer comes"),
        ("the offer", "**an offer, never the control**"),
        # C-0413 (FC1) adapts the owner's E-1 (a) to R96: the case's graph now, no longer a saved view.
        ("the evidence's source", "**The evidence is the items on the case's graph**"),
        ("the ruling that adapts E-1 (a)", "**adapted to R96 by the conductor's ruling C-0413**"),
        ("the cap", "draws no checkbox (rule 2)"),
        ("no edit", "There is no edit and no delete"),
        ("the export", "**The export**"),
        ("the handling as sent", "**the page never alters a handling it was sent**"),
        ("the file as the answer", "**The answer is the file itself**"),
        ("never a 303", "never a `303`"),
        ("the manifest (E-2)", "**The manifest is the working set's**"),
        ("the chart", "**The chart**"),
        ("the gate before the picture", "**the gate first, then the picture**"),
        ("the chart's scripts-off form", "With scripts off there is no chart"),
    ):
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
    if ids[: len(JOURNEYS)] != JOURNEYS or ids[len(JOURNEYS) :] != list(rows_of(section_of(data["spec_08"]))):
        found.append(f"the {ROW} row's scenario is {row['scenario']!r}, not its journeys and the section's ids")
    # AE3's chart makes the function whole: the row names its page's route, as every page's row does.
    if row["route"] != PATH:
        found.append(f"the {ROW} row has the route {row['route']!r}, not {PATH}: AE3's chart makes the function whole")
    if row["status"] != "planned":
        found.append(f"the {ROW} row's status is {row['status']!r}, not planned")
    if row["name"] != ROW_NAME:
        found.append(f"the {ROW} row's name has moved: only its scenario is this slice's to fill")
    return found


def route_problems(data: dict[str, Any]) -> list[str]:
    # The page's own path is in the tree's route list, once. Whether the list and the pages that name the GOV.UK tree agree is
    # checked in one place, `apps/pages/test/govuk/help.test.ts` (HP9).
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
        ("GET and POST alone", 'methods: ["GET", "POST"]'),
    ):
        if needle not in text:
            found.append(f"the page module does not name {label}: {needle!r}")
    if not re.search(r"\bassessmentPage\b", data["page_list"]):
        found.append("the one table of pages (pageList.ts) does not hold the assessment page")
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
        drawn, used, left = census[model]
        named = set(drawn) | set(used) | set(left)
        for field in sorted(set(fields) - named):
            found.append(f"{model}.{field} is neither drawn, used nor named as left out")
        for field in sorted(named - set(fields)):
            found.append(f"the census names {model}.{field}, which the model does not have")
        if len(drawn) + len(used) + len(left) != len(named):
            found.append(f"the census names a field of {model} twice")
        for field in sorted(excluded & named):
            found.append(f"{model}.{field} is never on the wire, but the page's strict reader requires it")
        if sorted(sentence.get(model, [])) != sorted(left):
            found.append(
                f"the scenario's left-out sentence names {sentence.get(model, [])} of {model}, the page leaves out {left}"
            )
    for model in sorted(set(sentence) - set(data["models"])):
        found.append(f"the scenario's left-out sentence names {model}, which the page does not read")
    return found


def gap_statuses(domain: str) -> list[str] | None:
    """The `Literal[...]` values of `IntelligenceGap.status`, in order."""
    for node in ast.walk(ast.parse(domain)):
        if isinstance(node, ast.ClassDef) and node.name == "IntelligenceGap":
            for item in node.body:
                if isinstance(item, ast.AnnAssign) and isinstance(item.target, ast.Name) and item.target.id == "status":
                    return [c.value for c in ast.walk(item.annotation) if isinstance(c, ast.Constant) and isinstance(c.value, str)]
    return None


def values_problems(data: dict[str, Any]) -> list[str]:
    page = re.search(r"export const GAP_STATUSES = \[([^\]]*)\] as const;", data["words"])
    if page is None:
        return ["assessmentWords.ts declares no GAP_STATUSES list"]
    model = gap_statuses(data["domain"])
    if model is None:
        return ["IntelligenceGap.status is not in domain.py"]
    if names(page.group(1)) != model:
        return [f"the page's GAP_STATUSES are {names(page.group(1))}, but IntelligenceGap.status holds {model}"]
    return []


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
    assert KEYBOARD_TEST.is_file(), "AS19 names keyboard/assessment.spec.ts, which is not a file"
    assert CHART_SPEC.is_file(), "AS39 names chart-export.spec.ts, which is not a file"
    assert re.search(r"""\btest\(\s*"AS39: """, read(CHART_SPEC)), "chart-export.spec.ts has no case titled AS39"
    assert re.search(r"""\btest\(\s*"AS41: """, read(LIVE_KEYBOARD_TEST)), "keyboard/live-graph.spec.ts has no case titled AS41"
    section = section_of(read(SPEC_08))
    for name in ("keyboard/assessment.spec.ts", "keyboard/live-graph.spec.ts", "chart-export.spec.ts", "test_govuk_assessment_scenario.py"):
        assert name in section, name


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(inputs()) == []


def test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off() -> None:
    assert prose_problems(inputs()) == []


def test_the_assessment_row_carries_the_scenario_and_its_route() -> None:
    assert function_problems(inputs()) == []


def test_the_route_list_holds_the_page_s_path_once() -> None:
    assert route_problems(inputs()) == []


def test_the_page_module_is_the_rows_at_its_path() -> None:
    assert module_problems(inputs()) == []


def test_the_field_census_is_the_models_fields() -> None:
    assert census_problems(inputs()) == []


def test_the_page_allows_exactly_the_models_values() -> None:
    assert values_problems(inputs()) == []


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
    """A change inside Scenario AS's own section: other scenarios carry some of the same sentences."""

    def plant(data: dict[str, Any]) -> None:
        section = section_of(data["spec_08"])
        assert old in section, f"the plant's anchor {old!r} is not in Scenario AS"
        data["spec_08"] = data["spec_08"].replace(section, section.replace(old, new, 1), 1)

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


PLANTS: list[tuple[str, Callable[[dict[str, Any]], None], Callable[[dict[str, Any]], list[str]], str]] = [
    ("a scenario row removed", _without_row("AS10"), scenario_problems, "no scenario AS10"),
    ("a page test case with no scenario row", _without_row("AS18"), scenario_problems, "titled AS18"),
    ("an export test case with no scenario row", _without_row("AS27"), scenario_problems, "titled AS27"),
    ("an export case retitled", _replace("export_test", 'it("AS23: ', 'it("AS33: '), scenario_problems, "titled AS23"),
    ("an export row naming the reads' test", _in_section("| `assessment-export.test.ts` | GOV.UK |\n| AS26", "| `assessment.test.ts` | GOV.UK |\n| AS26"), scenario_problems, "AS25 names no page test"),
    ("the manifest's ruling left out", _in_section("**The manifest is the working set's**", "The manifest"), prose_problems, "the manifest"),
    ("the handling sentence left out", _in_section("**the page never alters a handling it was sent**", "the page sends a handling"), prose_problems, "the handling as sent"),
    ("a row run on the other tree", _tree_of_row("AS3", "Default"), scenario_problems, "AS3 runs on"),
    ("a case retitled so the page test names no AS4", _replace("page_test", 'it("AS4: ', 'it("AS44: '), scenario_problems, "titled AS4"),
    (
        "the refusal sentence left out",
        _in_section("**the same 404 page, words and status, as a path nothing serves**", "a refusal"),
        prose_problems,
        "the refusal",
    ),
    ("scripts off left out", _in_section("**Works with scripts off.**", "**Works.**"), prose_problems, "scripts off"),
    ("the offer said as the control", _in_section("**an offer, never the control**", "the control"), prose_problems, "the offer"),
    (
        "words a source does not hold",
        _in_section('"with no count and no placeholder"', '"with a count of the hidden"'),
        citation_problems,
        "does not hold",
    ),
    (
        "a path that is not a file",
        _in_section('`services/api/working_set/models.py` "Encode', '`services/api/working_set/limits.py` "Encode'),
        citation_problems,
        "which is not a file",
    ),
    ("the row without its scenario", _row(ROW, scenario="A13, A14, A15"), function_problems, "scenario"),
    ("the row without its journeys", _row(ROW, scenario=", ".join(EXPECTED_IDS)), function_problems, "scenario"),
    ("the row left unrouted", _row(ROW, route=""), function_problems, "makes the function whole"),
    ("the row routed to the live page", _row(ROW, route="/cases/graph"), function_problems, "makes the function whole"),
    ("a chart row removed", _without_row("AS36"), scenario_problems, "no scenario AS36"),
    ("a chart case retitled", _replace("chart_test", 'it("AS38: ', 'it("AS83: '), scenario_problems, "titled AS38"),
    ("a chart row naming the export's test", _in_section("| `chart-export.test.ts` | GOV.UK |\n| AS35", "| `assessment-export.test.ts` | GOV.UK |\n| AS35"), scenario_problems, "AS34 names no page test"),
    ("the gate-first sentence left out", _in_section("**the gate first, then the picture**", "the picture, then the gate"), prose_problems, "the gate before the picture"),
    ("the row's name moved", _row(ROW, name="Another function"), function_problems, "has moved"),
    ("the page's path listed twice", lambda d: d["routes"].append(PATH), route_problems, "not once"),
    ("the page's path left out of the list", lambda d: d["routes"].remove(PATH), route_problems, "not once"),
    ("the page at another path", _replace("page_module", f'path: "{PATH}"', 'path: "/assessment"'), module_problems, "its path"),
    ("the page for both trees", _replace("page_module", 'trees: ["govuk"]', 'trees: ["default", "govuk"]'), module_problems, "GOV.UK tree alone"),
    ("the page answering PUT", _replace("page_module", 'methods: ["GET", "POST"]', 'methods: ["GET", "POST", "PUT"]'), module_problems, "GET and POST"),
    ("the page under another row", _replace("page_module", f'id: "{ROW}"', 'id: "cases-and-views"'), module_problems, "its id"),
    (
        "the page left out of the table of pages",
        lambda d: d.update(page_list=d["page_list"].replace("assessmentPage", "somethingElse")),
        module_problems,
        "does not hold the assessment page",
    ),
    (
        "a field added to the judgement's model",
        _model("Judgement", "    flag_reason: str | None = None\n", "    flag_reason: str | None = None\n    confidence: float = 0.0\n"),
        census_problems,
        "Judgement.confidence is neither drawn",
    ),
    (
        "a field added to a band",
        _model("YardstickBand", "    upper: float\n", "    upper: float\n    colour: str\n"),
        census_problems,
        "YardstickBand.colour is neither drawn",
    ),
    (
        "a census name for no field",
        _replace("words", 'Yardstick: { drawn: ["bands"], left: ["name"] }', 'Yardstick: { drawn: ["bands"], left: ["name", "scale"] }'),
        census_problems,
        "Yardstick.scale, which the model does not have",
    ),
    (
        "a left-out field dropped from the scenario's sentence",
        _in_section("`raised_by` and `raised_by_name`", "`raised_by`"),
        census_problems,
        "left-out sentence names",
    ),
    (
        "a field both drawn and left out",
        _replace("words", 'Assumption: { drawn: ["statement", "if_false_impact", "linked_judgements"], left: ["id",', 'Assumption: { drawn: ["statement", "if_false_impact", "linked_judgements"], left: ["statement", "id",'),
        census_problems,
        "twice",
    ),
    (
        "a field taken off the wire that the reader still requires",
        _model("Assumption", "    if_false_impact: str\n", "    if_false_impact: str = Field(default='', exclude=True)\n"),
        census_problems,
        "never on the wire",
    ),
    (
        "a field added to the export's answer",
        _model("ExportResult", "    ledger_entry_id: str\n", "    ledger_entry_id: str\n    artefact_url: str\n"),
        census_problems,
        "ExportResult.artefact_url is neither drawn",
    ),
    (
        "a gap status added to the model",
        lambda d: d.update(domain=d["domain"].replace('status: Literal["open", "tasked", "answered", "closed"] = "open"\n    created_at', 'status: Literal["open", "tasked", "answered", "closed", "parked"] = "open"\n    created_at', 1)),
        values_problems,
        "IntelligenceGap.status holds",
    ),
    (
        "a gap status dropped from the page",
        _replace("words", 'export const GAP_STATUSES = ["open", "tasked", "answered", "closed"] as const;', 'export const GAP_STATUSES = ["open", "tasked", "answered"] as const;'),
        values_problems,
        "the page's GAP_STATUSES",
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
