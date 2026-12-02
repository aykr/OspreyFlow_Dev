"""Scenario SP: the case's search panel on the GOV.UK tree, read-only and complete with scripts off (slice GG3a; ADR-152 decisions 1,
3, 4, 5, 6, 7 and 12; ADR-149; the owner's rulings of 26 November 2026 on GG3a's draft: every proposal (a) but question 2, and the
query-form address).

**There is no React-first proof** (decision 12 asks for one only "where one exists"): the React search is a box in the top bar and a
results view mounted over the graph, and the row's one journey (B4) is a step of a longer scenario. The scenario is written first,
from those screens, the Conduit's own route and the ADR's text, and the page test (`apps/pages/test/govuk/search.test.ts`) is the
proof.

This file holds the document, the page test, the `search` row, the route list, the page module, the field census and the page's
fixture Conduit in step:

* a scenario with no page test, or a page test with no scenario     -> `test_every_scenario_has_a_page_test_and_back`
* a row whose cited words are not in the file it cites               -> `test_every_row_cites_words_that_are_in_the_source`
* a scenario that does not say what the page shows, who may see it,
  that it works with scripts off, or what it leaves out             -> `test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off`
* the row without its scenario ids or its journey, given a route
  while the function is incomplete                                   -> `test_the_search_row_carries_the_scenario_and_no_route`
* the page's path not in the route list, or listed twice             -> `test_the_route_list_holds_the_search_path_once`
* the page module not the row's, at the path, for the GOV.UK tree
  alone, answering GET alone, or not in the one table of pages       -> `test_the_page_module_is_the_search_rows_at_its_path`
* a field of the route's models neither drawn by the page nor named
  as left out, a name for no field, or the page's required list not
  the fields the route sends                                         -> `test_the_field_census_is_the_models_fields`
* a match band or a source the model gains and the page would call
  unreadable                                                         -> `test_the_page_allows_exactly_the_models_values`
* PL8 gaining a `search` panel while the scenario says it has none,
  or SP12 not citing the list of PL8's panels                        -> `test_the_scenario_is_true_of_pl8s_panels`
* the page naming a record by another list of properties than the
  React canvas, its `nameOf` not trying that list and the others in
  the canvas's order, or paging by another size than the React
  results                                                          -> `test_the_page_names_and_pages_as_the_react_results_do`
* the fixture Conduit refusing other words, another depth, length or
  number of datasets than the real route, or the route changed in what
  it checks and audits                                                         -> `test_the_fixture_refuses_what_the_real_route_refuses`

The models and the route are read from their source by `ast` and by their own text, so a field added to the route's answer fails this
test until the page draws it or the scenario names it as left out. Nothing here imports the Conduit or touches a store.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path, and plants every fault in an
in-memory copy of what it read; it never writes into the repository. The files, from the repository's root:
`OspreyFlow_Build/spec/{08_ACCEPTANCE_SCENARIOS,03_CONDUIT_MIDDLEWARE,06_DECISIONS}.md`, and under `OspreyFlow_Core`:
`apps/pages/FUNCTIONS.yaml`, `apps/pages/tree-govuk/routes.yaml`, `apps/pages/test/govuk/{search.test.ts,searchConduit.ts}`,
`apps/pages/test/govuk/keyboard/search.spec.ts`, `apps/pages/test/govuk/scripts-off/search.spec.ts`,
`apps/pages/server/{search,pageList,pages,conduit}.ts`, `apps/pages/server/views/{searchWords,notFoundWords}.ts`,
`packages/schemas/{search,domain}.py`, `services/api/{app,search_service,search_index_query}.py`,
`packages/glass-shared/src/layout/{panelFrameAttach,panelOrder}.ts`, `apps/workspace/src/search/SearchResults.tsx`,
`packages/glass-shared/src/canvas/defaultLabel.ts`.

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
from tests import react_record

BUILD = Path(__file__).resolve().parents[2]
ROOT = BUILD.parent
CORE = ROOT / "OspreyFlow_Core"
PAGES = CORE / "apps" / "pages"
SPEC = BUILD / "spec"

SPEC_08 = SPEC / "08_ACCEPTANCE_SCENARIOS.md"
FUNCTIONS = PAGES / "FUNCTIONS.yaml"
ROUTES = PAGES / "tree-govuk" / "routes.yaml"
PAGE_TEST = PAGES / "test" / "govuk" / "search.test.ts"
FIXTURE = PAGES / "test" / "govuk" / "searchConduit.ts"
KEYBOARD_TEST = PAGES / "test" / "govuk" / "keyboard" / "search.spec.ts"
SCRIPTS_OFF_TEST = PAGES / "test" / "govuk" / "scripts-off" / "search.spec.ts"
PAGE_MODULE = PAGES / "server" / "search.ts"
WORDS = PAGES / "server" / "views" / "searchWords.ts"
PAGE_LIST = PAGES / "server" / "pageList.ts"
SEARCH_SCHEMA = CORE / "packages" / "schemas" / "search.py"
DOMAIN = CORE / "packages" / "schemas" / "domain.py"
APP = CORE / "services" / "api" / "app.py"
SEARCH_SERVICE = CORE / "services" / "api" / "search_service.py"
INDEX_QUERY = CORE / "services" / "api" / "search_index_query.py"
LABELS = CORE / "packages" / "glass-shared" / "src" / "canvas" / "defaultLabel.ts"
REACT_RESULTS = react_record.path("src/search/SearchResults.tsx")
PANEL_ORDER = CORE / "packages" / "glass-shared" / "src" / "layout" / "panelOrder.ts"

SECTION = "## Scenario SP "
ID = re.compile(r"^SP\d+$")
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(SP\d+): """)
PAGE_TEST_NAME = "search.test.ts"
PATH = "/cases/search"
EXPECTED_IDS = [f"SP{n}" for n in range(1, 19)]
JOURNEYS = ["B4"]
ROW = "search"
ROW_NAME = "Search and the results page"
ROW_WHERE = "apps/workspace/src/search/"

#: Each model of the route's answer, and the file it is defined in.
MODELS: dict[str, Path] = {
    "SearchPageResponse": SEARCH_SCHEMA,
    "SearchResult": SEARCH_SCHEMA,
    "SearchMatch": SEARCH_SCHEMA,
    "PassagePart": SEARCH_SCHEMA,
    "SearchGroup": SEARCH_SCHEMA,
    "OfferedFilters": SEARCH_SCHEMA,
    "DatasetFilter": SEARCH_SCHEMA,
    "DateSpan": SEARCH_SCHEMA,
    "Node": DOMAIN,
}

#: Each closed field the page reads: its list in `searchWords.ts`, and the model and field that define its values.
VALUES: dict[str, tuple[str, str]] = {"BANDS": ("SearchMatch", "band"), "SOURCES": ("SearchPageResponse", "source")}

#: What each behaviour of the page is, by id: a behaviour with no scenario is one nobody will build or test. SP1 to SP14 are the
#: fourteen cases of GG3a's draft, in its order.
BRIEF: dict[str, tuple[str, ...]] = {
    "five results as a table in the route's order, the query kept": ("SP1",),
    "a second page, Next only while more": ("SP2",),
    "a limited result said above the table": ("SP3",),
    "an inexact count said as about N": ("SP4",),
    "two readers of different clearance": ("SP5",),
    "a refused query in the error summary": ("SP6",),
    "no level, other unit, no case, no right: one 404": ("SP7",),
    "one search, one POST": ("SP8",),
    "no answer, an ended session": ("SP9",),
    "the strict reader": ("SP10",),
    "no internal id on the page": ("SP11",),
    "the frame's markup": ("SP12",),
    "keyboard": ("SP13",),
    "scripts off": ("SP14",),
    "the field census": ("SP15",),
    "the trees, the lists and the words": ("SP16",),
    "each check red against the real page with one thing changed": ("SP17",),
    # GG2f1b: the form on each hit for an Editor.
    "Add to the case's graph on each hit, for an Editor": ("SP18",),
}


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def _find_file(name: str) -> Path | None:
    for base in (BUILD, CORE, ROOT):
        candidate = base / name
        if candidate.is_file():
            return candidate
    return react_record.find(name)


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
        if not line.startswith("| SP"):
            continue
        cells = [cell.strip() for cell in line.strip().strip("|").split(" | ")]
        if len(cells) == 5:
            rows[cells[0]] = cells[1:]
    return rows


def cited(cell: str) -> list[tuple[str, list[str]]]:
    """Each `path` of a read-from cell with the quoted words that go with it (the parts are split at `; `)."""
    out: list[tuple[str, list[str]]] = []
    for part in cell.split("; "):
        paths = re.findall(r"`([^`]+)`", part)
        words = re.findall(r'"([^"]+)"', part)
        if paths and words:
            out.append((paths[0], words))
    return out


def class_node(source: str, name: str) -> ast.ClassDef | None:
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.ClassDef) and node.name == name:
            return node
    return None


def model_fields(source: str, name: str) -> list[str] | None:
    """The annotated fields of the class `name` in `source`, in order, less any marked `exclude=True` (never on the wire)."""
    node = class_node(source, name)
    if node is None:
        return None
    fields: list[str] = []
    for item in node.body:
        if isinstance(item, ast.AnnAssign) and isinstance(item.target, ast.Name):
            value = item.value
            excluded = isinstance(value, ast.Call) and any(
                k.arg == "exclude" and isinstance(k.value, ast.Constant) and k.value.value is True for k in value.keywords
            )
            if item.target.id != "model_config" and not excluded:
                fields.append(item.target.id)
    return fields


def literal_of(source: str, model: str, field: str) -> list[str] | None:
    """The values of the `Literal[...]` that annotates `model.field`."""
    node = class_node(source, model)
    for item in node.body if node else []:
        if isinstance(item, ast.AnnAssign) and isinstance(item.target, ast.Name) and item.target.id == field:
            note = item.annotation
            if isinstance(note, ast.Subscript) and isinstance(note.value, ast.Name) and note.value.id == "Literal":
                items = note.slice.elts if isinstance(note.slice, ast.Tuple) else [note.slice]
                return [e.value for e in items if isinstance(e, ast.Constant)]
    return None


CENSUS_LINE = re.compile(r"^\s*(\w+): \{ drawn: \[([^\]]*)\], left: \[([^\]]*)\] \},?$", re.MULTILINE)


def names(listed: str) -> list[str]:
    return re.findall(r'"([^"]+)"', listed)


def census_of(words: str) -> dict[str, tuple[list[str], list[str]]]:
    """`{model: (drawn, left out)}` as the page's words module declares them (`CENSUS` in `searchWords.ts`)."""
    block = re.search(r"export const CENSUS = \{(.*?)\n\} as const;", words, flags=re.DOTALL)
    if block is None:
        return {}
    return {m.group(1): (names(m.group(2)), names(m.group(3))) for m in CENSUS_LINE.finditer(block.group(1))}


def left_out_sentence(section: str) -> dict[str, list[str]]:
    """`{model: [field, ...]}` from the scenario's "Left out, by field name" paragraph: each `Of `Model`:` part, its backticked fields."""
    para = next((p for p in section.split("\n\n") if p.startswith("**Left out, by field name.**")), "")
    para = para.split("Every other field")[0]
    out: dict[str, list[str]] = {}
    for part in re.split(r"(?=Of `)", para):
        head = re.match(r"Of `(\w+)`: (.*)", part, flags=re.DOTALL)
        if head:
            body = re.sub(r"\([^)]*\)", "", head.group(2))
            out[head.group(1)] = re.findall(r"`(\w+)`", body)
    return out


def function_source(source: str, name: str) -> str:
    """The text of the function `name`, with its decorators; empty when there is none."""
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.FunctionDef | ast.AsyncFunctionDef) and node.name == name:
            start = min([node.lineno, *[d.lineno for d in node.decorator_list]]) - 1
            return "\n".join(source.splitlines()[start : node.end_lineno])
    return ""


def inputs() -> dict[str, Any]:
    """Everything `problems` reads, as text or parsed data: a plant changes one entry."""
    return {
        "spec_08": read(SPEC_08),
        "functions": yaml.safe_load(read(FUNCTIONS))["functions"],
        "routes": yaml.safe_load(read(ROUTES))["routes"],
        "page_test": read(PAGE_TEST),
        "page_module": read(PAGE_MODULE),
        "page_list": read(PAGE_LIST),
        "words": read(WORDS),
        "fixture": read(FIXTURE),
        "keyboard": read(KEYBOARD_TEST) if KEYBOARD_TEST.is_file() else "",
        "scripts_off": read(SCRIPTS_OFF_TEST) if SCRIPTS_OFF_TEST.is_file() else "",
        "models": {name: read(path) for name, path in MODELS.items()},
        "app": read(APP),
        "service": read(SEARCH_SERVICE),
        "index_query": read(INDEX_QUERY),
        "schema": read(SEARCH_SCHEMA),
        "labels": read(LABELS),
        "react_results": read(REACT_RESULTS),
        "panel_order": read(PANEL_ORDER),
    }


# ---------------------------------------------------------------------------------------------------- the checks


def scenario_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    section = section_of(data["spec_08"])
    if not section:
        return [f"spec/08 has no section headed {SECTION!r}"]
    rows = rows_of(section)
    if not rows:
        return ["the scenario SP section has no table row"]
    for row_id, cells in rows.items():
        if not ID.match(row_id):
            found.append(f"{row_id} is not an id of the form SP<number>")
        behaviour, read_from, page_test, tree = cells
        if not behaviour:
            found.append(f"{row_id} says no behaviour")
        if tree != "GOV.UK":
            found.append(f"{row_id} runs on {tree!r}: the search page is the GOV.UK tree's")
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
    for row_id, key, spec_name in (("SP13", "keyboard", "keyboard/search.spec.ts"), ("SP14", "scripts_off", "scripts-off/search.spec.ts")):
        if spec_name not in section:
            found.append(f"the scenario does not name {spec_name}")
        if row_id not in set(TITLE.findall(data[key])):
            found.append(f"{spec_name} has no case titled {row_id}")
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
        ("the address", "`/cases/search?case=<id>`"),
        ("the one search", "calls `POST /v1/investigations/{id}/search` once"),
        ("the first visit", "asks the Conduit nothing"),
        ("the refusal", "**the same 404 page, words and status, as a path nothing serves**"),
        ("the words in the address", "the words searched for are in the address"),
        ("adding is not this page's", "Adding a result to the working set is GG2b's"),
        ("read-only", "read-only"),
        ("the filtering rule", "filters nothing after the answer comes"),
        ("where ids may be", "only in addresses"),
        ("the frame", "no frame is mounted"),
        ("that PL8 has no search panel", "PL8 has no `search` panel"),
        ("that the mount's aim is not shown", "adds controls and changes no markup, is **not shown** to hold"),
        ("that the panel's place is open", "Whether `search` becomes one of PL8's panels is open"),
        ("what the owner may rule on", "**What the page does that the owner may want to rule on**"),
    ):
        if text not in section:
            found.append(f"the scenario does not say {label}: {text!r}")
    return found


def citation_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for row_id, cells in rows_of(section_of(data["spec_08"])).items():
        for path, words in cited(cells[1]):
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
        found.append(f"the {ROW} row's scenario is {row['scenario']!r}, not its journey and the section's ids")
    if row["route"] != "":
        found.append(f"the {ROW} row has the route {row['route']!r}: the function is not complete, so its route stays empty")
    if row["status"] != "planned":
        found.append(f"the {ROW} row's status is {row['status']!r}, not planned")
    if row["name"] != ROW_NAME or row["where"] != ROW_WHERE:
        found.append(f"the {ROW} row's name or where has moved: only its scenario is this slice's to fill")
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
        # GG2f1b: GET, and POST for each hit's Add to the case's graph (`graphSeed.ts`).
        ("GET and POST", 'methods: ["GET", "POST"]'),
    ):
        if needle not in text:
            found.append(f"the page module does not name {label}: {needle!r}")
    if not re.search(r"\bcaseSearchPage\b", data["page_list"]):
        found.append("the one table of pages (pageList.ts) does not hold the search page")
    return found


def census_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    census = census_of(data["words"])
    sentence = left_out_sentence(section_of(data["spec_08"]))
    for model, source in data["models"].items():
        fields = model_fields(source, model)
        if fields is None:
            found.append(f"the model {model} is not in its source")
            continue
        if model not in census:
            found.append(f"the page's census has no line for {model}")
            continue
        drawn, left = census[model]
        for field in sorted(set(fields) - set(drawn) - set(left)):
            found.append(f"{model}.{field} is neither drawn by the page nor named as left out")
        for field in sorted((set(drawn) | set(left)) - set(fields)):
            found.append(f"the census names {model}.{field}, which the model does not send")
        for field in sorted(set(drawn) & set(left)):
            found.append(f"the census has {model}.{field} both drawn and left out")
        if sorted(sentence.get(model, [])) != sorted(left):
            found.append(f"the scenario's left-out sentence names {sentence.get(model, [])} of {model}, the page leaves out {left}")
    for model in sorted((set(sentence) | set(census)) - set(data["models"])):
        found.append(f"{model} is named, which the page does not read")
    return found


def values_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for listed, (model, field) in VALUES.items():
        page = re.search(rf"export const {listed}(?::[^=]*)? = \[([^\]]*)\]", data["words"])
        if page is None:
            found.append(f"searchWords.ts declares no {listed} list")
            continue
        values = literal_of(data["models"][model], model, field)
        if values is None:
            found.append(f"{model}.{field} is not a Literal in its source")
        elif sorted(names(page.group(1))) != sorted(values):
            found.append(f"the page's {listed} are {names(page.group(1))}, but {model}.{field} holds {values}")
    return found


IDENTIFYING = re.compile(r"const IDENTIFYING = \[([^\]]*)\]")


def function_body(source: str, header: str) -> str:
    """The text of the TypeScript function that begins `header`, to the brace that closes it at the margin; empty when there is none."""
    found = re.search(rf"^{re.escape(header)}.*?^\}}", source, flags=re.MULTILINE | re.DOTALL)
    return found.group(0) if found else ""


def react_chain(labels: str) -> list[str]:
    """The properties `namedLabel` (all of `defaultLabel` but its id) falls back through after the family name, in its order; the
    list of identifiers is one step."""
    steps = re.findall(r'asLabelText\(properties\["(\w+)"\]\) \?\?|(IDENTIFYING)\.map\(', function_body(labels, "export function namedLabel("))
    return [key or f"...{spread}" for key, spread in steps]


def page_chain(words: str) -> list[str]:
    """The properties the loop in the page's `nameOf` tries, as it is written there; empty when it has no such loop."""
    loop = re.search(r"for \(const key of \[([^\]]*)\]\) \{", function_body(words, "function nameOf("))
    return [step.strip().strip('"') for step in loop.group(1).split(",") if step.strip()] if loop else []


def react_problems(data: dict[str, Any]) -> list[str]:
    """The page names a record by the React canvas's default (the React results use `nodeLabel`), but never by its id, and asks the
    React results' page size."""
    found: list[str] = []
    theirs, ours = IDENTIFYING.search(data["labels"]), IDENTIFYING.search(data["words"])
    if theirs is None or ours is None or names(theirs.group(1)) != names(ours.group(1)):
        found.append("the identifiers a nameless record is known by are not defaultLabel.ts's, in its order")
    # The chain is `namedLabel`'s: it speaks for the canvas only while `defaultLabel` is that chain and then the id.
    if "return namedLabel(node) ?? node.id;" not in function_body(data["labels"], "export function defaultLabel("):
        found.append("the canvas's defaultLabel is no longer namedLabel and then the id")
    # The list being the same says nothing unless `nameOf` tries it, where the canvas does.
    react, page = react_chain(data["labels"]), page_chain(data["words"])
    if "...IDENTIFYING" not in react or page != react:
        found.append(f"the page's nameOf tries {page}, not defaultLabel.ts's namedLabel's {react}")
    size = re.search(r"export const RESULTS_PAGE_SIZE = (\d+);", data["react_results"])
    mine = re.search(r"export const PAGE_SIZE = (\d+);", data["words"])
    if size is None or mine is None or size.group(1) != mine.group(1):
        found.append("the page's size is not the React results page's")
    return found


def constant(source: str, pattern: str) -> str | None:
    match = re.search(pattern, source, flags=re.MULTILINE)
    return match.group(1) if match else None


def fixture_problems(data: dict[str, Any]) -> list[str]:
    """The fixture Conduit refuses what the real route refuses (rule 15): its words and bounds are the route's own."""
    found: list[str] = []
    fixture = data["fixture"]
    for label, real, ours in (
        ("depth", constant(data["index_query"], r"^MAX_DEPTH = (\d+)$"), constant(fixture, r"^export const MAX_DEPTH = (\d+);$")),
        ("longest query", constant(data["schema"], r"^MAX_QUERY_CHARS = (\d+)$"), constant(fixture, r"^export const MAX_QUERY_CHARS = (\d+);$")),
        (
            "most datasets",
            constant(data["schema"], r"^    datasets: list\[str\] \| None = Field\(default=None, max_length=(\d+)\)$"),
            constant(fixture, r"^export const MAX_DATASETS = (\d+);$"),
        ),
    ):
        if real is None or real != ours:
            found.append(f"the fixture's {label} is {ours}, the route's is {real}")
    check = function_source(data["service"], "_check")
    for words in ("not a dataset of this case: ", "deep at most; narrow the search to see further", "the date filter ends before it starts"):
        if words not in check:
            found.append(f"the service's refusals no longer say {words!r}")
        if words not in fixture:
            found.append(f"the fixture does not refuse with {words!r}")
    if len(re.findall(r"raise ValueError\(", check)) != 3:
        found.append("the service refuses another number of things than the fixture's three")
    route = function_source(data["app"], "search_route")
    for words in (
        '"/v1/investigations/{investigation_id}/search"',
        "Depends(require_right(Right.INVESTIGATE))",
        "investigation: InvestigationViewerDep",
        "raise HTTPException(status_code=422, detail=str(exc))",
    ):
        if words not in route:
            found.append(f"the search route no longer holds {words!r}")
    if route.count("await audit.record(") != 1:
        found.append("the search route does not write one audit row for one search")
    return found


def panel_problems(data: dict[str, Any]) -> list[str]:
    """The scenario says PL8 has no `search` panel: held to the list of PL8's panels, which SP12 cites."""
    found: list[str] = []
    listed = re.search(r"^export const SIDE_PANEL_IDS = \[([^\]]*)\] as const;$", data["panel_order"], flags=re.MULTILINE)
    if listed is None:
        return ["panelOrder.ts declares no SIDE_PANEL_IDS list"]
    if ROW in names(listed.group(1)):
        found.append("PL8 now has a search panel: read SP12 and the scenario's open question again")
    cells = rows_of(section_of(data["spec_08"])).get("SP12")
    if cells is None or not any(path.endswith("panelOrder.ts") for path, _ in cited(cells[1])):
        found.append("SP12 does not cite the list of PL8's panels (panelOrder.ts)")
    return found


CHECKS = (
    panel_problems,
    scenario_problems,
    prose_problems,
    citation_problems,
    function_problems,
    route_problems,
    module_problems,
    census_problems,
    values_problems,
    react_problems,
    fixture_problems,
)


# ---------------------------------------------------------------------------------------------------- the real inputs


def test_the_real_inputs_have_no_problem() -> None:
    data = inputs()
    for check in CHECKS:
        assert check(data) == [], check.__name__


def test_the_scenario_is_true_of_pl8s_panels() -> None:
    assert panel_problems(inputs()) == []


def test_every_scenario_has_a_page_test_and_back() -> None:
    assert scenario_problems(inputs()) == []
    section = section_of(read(SPEC_08))
    assert "test_govuk_search_scenario.py" in section
    # Every GOV.UK scenario stands before Scenario S (the Studio's, of the Default tree).
    spec = read(SPEC_08)
    assert spec.find(SECTION) < spec.find("## Scenario S ")


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(inputs()) == []


def test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off() -> None:
    assert prose_problems(inputs()) == []


def test_the_search_row_carries_the_scenario_and_no_route() -> None:
    assert function_problems(inputs()) == []


def test_the_route_list_holds_the_search_path_once() -> None:
    assert route_problems(inputs()) == []


def test_the_page_module_is_the_search_rows_at_its_path() -> None:
    assert module_problems(inputs()) == []


def test_the_field_census_is_the_models_fields() -> None:
    assert census_problems(inputs()) == []


def test_the_page_allows_exactly_the_models_values() -> None:
    assert values_problems(inputs()) == []


def test_the_page_names_and_pages_as_the_react_results_do() -> None:
    assert react_problems(inputs()) == []


def test_the_fixture_refuses_what_the_real_route_refuses() -> None:
    assert fixture_problems(inputs()) == []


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
    """A change inside Scenario SP's own section: other scenarios carry some of the same sentences."""

    def plant(data: dict[str, Any]) -> None:
        section = section_of(data["spec_08"])
        assert old in section, f"the plant's anchor {old!r} is not in Scenario SP"
        data["spec_08"] = data["spec_08"].replace(section, section.replace(old, new), 1)

    return plant


def _model(model: str, old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        assert old in data["models"][model], f"the plant's anchor {old!r} is not in {model}'s source"
        data["models"][model] = data["models"][model].replace(old, new, 1)

    return plant


def _row(row_id: str, **changes: Any) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        next(r for r in data["functions"] if r.get("id") == row_id).update(changes)

    return plant


PLANTS: list[tuple[str, Callable[[dict[str, Any]], None], Callable[[dict[str, Any]], list[str]], str]] = [
    ("a scenario row removed", _without_row("SP5"), scenario_problems, "no scenario SP5"),
    ("a page test case with no scenario row", _without_row("SP17"), scenario_problems, "titled SP17"),
    ("a case retitled so the page test names no SP4", _replace("page_test", 'it("SP4: ', 'it("SP44: '), scenario_problems, "titled SP4"),
    # Every one of its cases retitled: one left would still be a case of SP13.
    ("the keyboard spec without its case", lambda d: d.update(keyboard=d["keyboard"].replace('test("SP13: ', 'test("K1: ')), scenario_problems, "no case titled SP13"),
    ("the refusal sentence left out", _in_section("**the same 404 page, words and status, as a path nothing serves**", "a refusal"), prose_problems, "the refusal"),
    ("scripts off left out", _in_section("**Works with scripts off.**", "**Works.**"), prose_problems, "scripts off"),
    ("the one search left out", _in_section("calls `POST /v1/investigations/{id}/search` once", "searches"), prose_problems, "the one search"),
    ("words a source does not hold", _in_section('.py` "a level too low is a 403"', '.py` "a level too low is a 404"'), citation_problems, "does not hold"),
    ("the row without its scenario", _row(ROW, scenario="B4"), function_problems, "scenario"),
    ("the row without its journey", _row(ROW, scenario=", ".join(EXPECTED_IDS)), function_problems, "scenario"),
    ("the row routed while incomplete", _row(ROW, route=PATH), function_problems, "stays empty"),
    ("the row's where moved", _row(ROW, where="apps/pages/"), function_problems, "has moved"),
    ("the search path listed twice", lambda d: d["routes"].append(PATH), route_problems, "not once"),
    ("the search path left out of the list", lambda d: d["routes"].remove(PATH), route_problems, "not once"),
    ("the page at another path", _replace("page_module", f'path: "{PATH}"', 'path: "/search"'), module_problems, "its path"),
    ("the page for both trees", _replace("page_module", 'trees: ["govuk"]', 'trees: ["default", "govuk"]'), module_problems, "GOV.UK tree alone"),
    ("the page answering PUT too", _replace("page_module", 'methods: ["GET", "POST"]', 'methods: ["GET", "POST", "PUT"]'), module_problems, "GET and POST"),
    ("the page under another row", _replace("page_module", f'id: "{ROW}"', 'id: "cases-and-views"'), module_problems, "its id"),
    (
        "the page left out of the table of pages",
        lambda d: d.update(page_list=d["page_list"].replace("caseSearchPage", "somethingElse")),
        module_problems,
        "does not hold the search page",
    ),
    (
        "a field added to the response",
        _model("SearchPageResponse", "    more: bool\n", "    more: bool\n    scores: list[float]\n"),
        census_problems,
        "SearchPageResponse.scores is neither drawn",
    ),
    (
        "a field added to a result",
        _model("SearchResult", "    is_document: bool\n", "    is_document: bool\n    marking: str\n"),
        census_problems,
        "SearchResult.marking is neither drawn",
    ),
    ("a census name for no field", _replace("words", 'left: ["band"]', 'left: ["band", "score"]'), census_problems, "SearchMatch.score, which the model does not send"),
    ("a left-out field dropped from the scenario's sentence", _in_section("`page_size`", "the size"), census_problems, "left-out sentence names"),
    (
        "a band added to the model",
        _model("SearchMatch", '        "mention_some",\n', '        "mention_some",\n        "semantic",\n'),
        values_problems,
        "SearchMatch.band holds",
    ),
    ("a source dropped from the page", _replace("words", 'export const SOURCES = ["index", "fallback"] as const;', 'export const SOURCES = ["index"] as const;'), values_problems, "the page's SOURCES"),
    ("the canvas naming by another list", _replace("labels", '"account_number", "imei"', '"account_number", "iban", "imei"'), react_problems, "defaultLabel.ts"),
    ("the canvas naming past its named label", _replace("labels", "return namedLabel(node) ?? node.id;", "return node.id;"), react_problems, "no longer namedLabel"),
    ("nameOf no longer trying the identifiers", _replace("words", '"value_normalised", ...IDENTIFYING]', '"value_normalised"]'), react_problems, "nameOf tries"),
    ("nameOf no longer trying the normalised value", _replace("words", '"title", "value_normalised", ', '"title", '), react_problems, "nameOf tries"),
    (
        "nameOf trying the identifiers before the normalised value",
        _replace("words", '"value_normalised", ...IDENTIFYING]', '...IDENTIFYING, "value_normalised"]'),
        react_problems,
        "nameOf tries",
    ),
    ("another page size", _replace("react_results", "export const RESULTS_PAGE_SIZE = 20;", "export const RESULTS_PAGE_SIZE = 25;"), react_problems, "page's size"),
    ("PL8 gaining a search panel", _replace("panel_order", '"connections"] as const;', '"connections", "search"] as const;'), panel_problems, "PL8 now has a search panel"),
    ("SP12 without the list of panels", _in_section("`packages/glass-shared/src/layout/panelOrder.ts`", "the list"), panel_problems, "does not cite"),
    ("the missing panel left unsaid", _in_section("PL8 has no `search` panel", "PL8 has a panel"), prose_problems, "no search panel"),
    ("the route's depth changed", _replace("index_query", "MAX_DEPTH = 1000", "MAX_DEPTH = 500"), fixture_problems, "fixture's depth"),
    ("the route's longest query changed", _replace("schema", "MAX_QUERY_CHARS = 200", "MAX_QUERY_CHARS = 400"), fixture_problems, "longest query"),
    ("the route's most datasets changed", _replace("schema", "Field(default=None, max_length=200)", "Field(default=None, max_length=500)"), fixture_problems, "most datasets"),
    ("the service's words changed", _replace("service", '"the date filter ends before it starts"', '"the dates are the wrong way round"'), fixture_problems, "no longer say"),
    (
        "a fourth refusal in the service",
        _replace("service", '        raise ValueError("the date filter ends before it starts")\n', '        raise ValueError("the date filter ends before it starts")\n    if not case:\n        raise ValueError("no dataset")\n'),
        fixture_problems,
        "another number of things",
    ),
    (
        "the search route without its right",
        _replace(
            "app",
            '    "/v1/investigations/{investigation_id}/search",\n    dependencies=[Depends(require_right(Right.INVESTIGATE))],\n',
            '    "/v1/investigations/{investigation_id}/search",\n',
        ),
        fixture_problems,
        "Right.INVESTIGATE",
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
