"""Scenario GV: a case's saved view drawn read-only by the Sigma 4 graph module, with the same graph as paged tables, on the GOV.UK tree
(slice GG2b; ADR-152 decisions 1, 3, 5, 6, 7, 9 and 12; the owner's rulings of 26 November 2026 on the 25 November drafts, every
proposal (a), and of 28 November, O1 (a)).

**There is no React-first proof** (decision 12 asks for one only "where one exists"): the React workspace opens a saved view onto its live
canvas, so there is no read-only screen of one view. The scenario is written first, and the page test
(`apps/pages/test/govuk/saved-view.test.ts`) and its browser cases are the proof.

This file holds the document, the page test, the `saved-view` row, the route list, the page module and the field census in step:

* a scenario with no page test, or a page test with no scenario     -> `test_every_scenario_has_a_page_test_and_back`
* a row whose cited words are not in the file it cites               -> `test_every_row_cites_words_that_are_in_the_source`
* a scenario that does not say what the page shows, who may see it,
  that it works with scripts off, the cap, or what it leaves out     -> `test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off`
* the row without its scenario ids, given a route before I8          -> `test_the_saved_view_row_carries_the_scenario_and_no_route`
* the page's path not in the route list, or listed twice             -> `test_the_route_list_holds_the_page_s_path_once`
* the page module not the row's, at the path, for the GOV.UK tree
  alone, answering GET alone, or not in the one table of pages       -> `test_the_page_module_is_the_saved_view_rows_at_its_path`
* a field of the route's models neither drawn, checked nor named
  as left out, a name for no field, or a field never on the wire
  that the page's strict reader requires                             -> `test_the_field_census_is_the_models_fields`
* the page's closed values not the models'                           -> `test_the_page_allows_exactly_the_models_values`

The models are read from their source by `ast`, so a field added to a model the page reads fails this test until the page draws it or the
scenario names it as left out. It checks its own path once, never the whole route list or a count of pages (`test_route_pins.py`).

THE FOLDERS THIS TEST WALKS: none. It reads named files only, by path, and plants every fault in an in-memory copy of what it read.
Every planted fault is the real inputs with one thing changed (rule 15), run through the same `problems` the real inputs go through.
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
PAGE_TEST = PAGES / "test" / "govuk" / "saved-view.test.ts"
MATRIX_TEST = PAGES / "test" / "govuk" / "view-matrix.test.ts"
OVERCAP_TEST = PAGES / "test" / "govuk" / "view-over-cap.test.ts"
FIRST_SEEN_TEST = PAGES / "test" / "govuk" / "view-first-seen.test.ts"
RESOLVE_TEST = PAGES / "test" / "govuk" / "view-resolution.test.ts"
MATRIX_WORDS = PAGES / "server" / "views" / "matrixWords.ts"
BROWSER_TESTS = [
    PAGES / "test" / "govuk" / "saved-view.spec.ts",
    PAGES / "test" / "govuk" / "keyboard" / "saved-view.spec.ts",
    PAGES / "test" / "govuk" / "keyboard" / "view-matrix.spec.ts",
    PAGES / "test" / "govuk" / "scripts-off" / "saved-view.spec.ts",
    PAGES / "test" / "csp" / "saved-view.spec.ts",
    PAGES / "test" / "perf" / "saved-view.spec.ts",
]
PAGE_MODULE = PAGES / "server" / "savedView.ts"
WORDS = PAGES / "server" / "views" / "savedViewWords.ts"
PAGE_LIST = PAGES / "server" / "pageList.ts"
CASE_VIEWS = CORE / "packages" / "schemas" / "case_views.py"
DOMAIN = CORE / "packages" / "schemas" / "domain.py"
WORKING_SET = CORE / "services" / "api" / "working_set" / "models.py"

SECTION = "## Scenario GV"
ID = re.compile(r"^GV\d+$")
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(GV\d+): """)
PAGE_TEST_NAME = "saved-view.test.ts"
MATRIX_TEST_NAME = "view-matrix.test.ts"
OVERCAP_TEST_NAME = "view-over-cap.test.ts"
FIRST_SEEN_TEST_NAME = "view-first-seen.test.ts"
RESOLVE_TEST_NAME = "view-resolution.test.ts"
PATH = "/cases/views"
#: GG2b's rows, then GG2d's Matrix rows: each row names its slice's page test, and its own row of FUNCTIONS.yaml carries it.
PAGE_IDS = [f"GV{n}" for n in range(1, 17)]
MATRIX_IDS = [f"GV{n}" for n in range(17, 29)]
#: GG2f3's: the view past the cap, its *Save a smaller view* form and *Try again*; carried by the page's own row, as its POST is the page's.
OVERCAP_IDS = [f"GV{n}" for n in range(29, 38)]
#: GG3i's: the First seen table, with scripts off in place of playback (the owner's P1 (a)).
FIRST_SEEN_IDS = [f"GV{n}" for n in range(38, 42)]
#: GG2h3's: two of the view's items linked as the same or marked as not the same, scripts off; carried by the page's own row, as its POST is the page's.
RESOLVE_IDS = [f"GV{n}" for n in range(42, 48)]
EXPECTED_IDS = PAGE_IDS + MATRIX_IDS + OVERCAP_IDS + FIRST_SEEN_IDS + RESOLVE_IDS
ROW = "saved-view"
MATRIX_ROW = "matrix-ownership"
ROW_NAME = "A saved view, drawn read-only, and its graph as tables"

#: Each model the page reads, and the file it is defined in.
MODELS: dict[str, Path] = {
    "CaseViewOpened": CASE_VIEWS,
    "CaseView": CASE_VIEWS,
    "NodePosition": CASE_VIEWS,
    "Node": DOMAIN,
    "Edge": DOMAIN,
    "LimitExceeded": WORKING_SET,
}

#: Each closed value list of the page, and the `Literal` alias or field it must equal: (model source, alias name or `Class.field`).
VALUES: dict[str, tuple[Path, str]] = {
    "OPTIONS": (WORKING_SET, "LimitOption"),
    "CAP_KINDS": (WORKING_SET, "LimitExceeded.cap_kind"),
    "BASES": (DOMAIN, "Edge.basis"),
}

#: What each behaviour of the page is, by id: a behaviour with no scenario is one nobody will build or test.
BRIEF: dict[str, tuple[str, ...]] = {
    "scripts on: the module draws at the saved places, the tables below": ("GV1",),
    "scripts off: two tables, a link's ends from the route's own items": ("GV2",),
    "paged tables, the sentence, every row reachable": ("GV3",),
    "two readers, each only their own answer": ("GV4",),
    "past the cap: three options, nothing drawn": ("GV5",),
    "missing said only when sent": ("GV6",),
    "every refusal: one 404": ("GV7",),
    "a failed read, an ended session, in the server and the module": ("GV8",),
    "the strict reader": ("GV9",),
    "the budget at 50,000 / 250,000": ("GV10",),
    "the bundles": ("GV11",),
    "the policy": ("GV12",),
    "the keyboard, one case per offered id": ("GV13",),
    "no internal id": ("GV14",),
    "the page's own path": ("GV15",),
    "GG2a's never-served test, narrowed": ("GV16",),
    "the move: one home for the Matrix's rows and the default label": ("GV17",),
    "the Matrix's two tables, spec/02's columns, provenance in words": ("GV18",),
    "the Matrix paged, every row reachable": ("GV19",),
    "a column sorted by a link: the whole set, then paged": ("GV20",),
    "an item above the reader's clearance in no row and no count": ("GV21",),
    "the ARIA grid's keys": ("GV22",),
    "the Matrix's offered ids proved and checked": ("GV23",),
    "no strength sort on a saved view (O2 (a))": ("GV24",),
    "an item with no name said as its type": ("GV25",),
    "the reader's label choice, scripts on only": ("GV26",),
    "no internal id in the Matrix": ("GV27",),
    "I1 and I13 for the Matrix": ("GV28",),
    "past the cap: the form, Try again, the batch sentence, no 'None of these'": ("GV29",),
    "the save's body in the route's own names, then one open, then a 303": ("GV30",),
    "a window alone against an items cap, nothing sent": ("GV31",),
    "nothing chosen, or a bad window, nothing sent": ("GV32",),
    "still past the cap: deleted, said": ("GV33",),
    "holding nothing: deleted, said": ("GV34",),
    "every read and write as the person; the refusals (rule 4)": ("GV35",),
    "the types from the ontology, never the case; no internal id": ("GV36",),
    "the fixture refuses as the route does": ("GV37",),
    "the First seen table: one read of the view's own items, in order, undated last": ("GV38",),
    "the table's read as the person; an item no longer seen left out (rule 4)": ("GV39",),
    "the read failing said, the page standing": ("GV40",),
    "no internal id; the scripts-off table under the existing line": ("GV41",),
    "the two forms, to a holder of resolve_entities at Editor": ("GV42",),
    "a link sent as the person, 303, said once": ("GV43",),
    "the same item, no reason, too long: said, nothing sent": ("GV44",),
    "an item not the view's, a stray field, no token: nothing sent": ("GV45",),
    "no form without the right or the level; a hand post the 403 (rule 4, the write)": ("GV46",),
    "the manual fixture refuses as the routes do": ("GV47",),
}

#: The Matrix's offered ids (the brief's item 4), each a `MATRIX_ACTIONS` id, and those it leaves to GG2e2.
MATRIX_OFFERED = [
    "reach-the-matrix-view-by-keyboard",
    "move-between-cells-by-keyboard",
    "select-a-row-by-keyboard",
    "add-a-row-to-the-selection-by-keyboard",
    "sort-a-column-by-keyboard",
    "turn-the-page-by-keyboard",
    "select-a-link-row-by-keyboard",
]
MATRIX_NOT_OFFERED = [
    "selection-carried-to-the-canvas",
    "canvas-selection-carried-to-the-matrix",
    "expand-from-a-row-by-keyboard",
    "show-a-row-on-the-graph-by-keyboard",
    "sort-links-by-strength-and-rarity-by-keyboard",
]

#: The read-only canvas actions the page offers (the brief's item 5), each a `CANVAS_ACTIONS` id.
OFFERED = [
    "zoom-in-and-out-by-keyboard",
    "fit-to-view-by-keyboard",
    "focus-establishes-ring",
    "tab-leaves-the-canvas",
    "ctrl-arrow-cycles-ring",
    "ctrl-shift-arrow-walks-every-node",
    "arrow-walk-forward",
    "arrow-walk-backward",
    "focused-node-is-announced",
]
REGISTRY = CORE / "packages" / "glass-shared" / "src" / "keyboard" / "actionRegistry.ts"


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
        if not line.startswith("| GV"):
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
    r"^\s*(\w+): \{ drawn: \[([^\]]*)\], checked: \[([^\]]*)\], left: \[([^\]]*)\] \},?$", re.MULTILINE
)


def names(listed: str) -> list[str]:
    return re.findall(r'"([^"]+)"', listed)


def census_of(words: str) -> dict[str, tuple[list[str], list[str], list[str]]]:
    """`{model: (drawn, checked, left out)}` as the page's words module declares them (`CENSUS` in `savedViewWords.ts`)."""
    block = re.search(r"export const CENSUS = \{(.*?)\n\} as const;", words, flags=re.DOTALL)
    if block is None:
        return {}
    return {
        m.group(1): (names(m.group(2)), names(m.group(3)), names(m.group(4))) for m in CENSUS_LINE.finditer(block.group(1))
    }


def not_sent_of(words: str) -> list[str]:
    found = re.search(r"export const NOT_SENT: readonly string\[\] = \[([^\]]*)\];", words)
    return names(found.group(1)) if found else []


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


def inputs() -> dict[str, Any]:
    """Everything `problems` reads, as text or parsed data: a plant changes one entry."""
    return {
        "spec_08": read(SPEC_08),
        "functions": yaml.safe_load(read(FUNCTIONS))["functions"],
        "routes": tree_parity.govuk_tree_routes(),
        "page_test": read(PAGE_TEST),
        "matrix_test": read(MATRIX_TEST),
        "overcap_test": read(OVERCAP_TEST),
        "first_seen_test": read(FIRST_SEEN_TEST),
        "resolve_test": read(RESOLVE_TEST),
        "matrix_words": read(MATRIX_WORDS),
        "page_module": read(PAGE_MODULE),
        "page_list": read(PAGE_LIST),
        "words": read(WORDS),
        "registry": read(REGISTRY),
        "models": {name: read(path) for name, path in MODELS.items()},
        "value_sources": {path: read(path) for path, _ in VALUES.values()},
    }


# ---------------------------------------------------------------------------------------------------- the checks


def scenario_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    section = section_of(data["spec_08"])
    if not section:
        return [f"spec/08 has no section headed {SECTION!r}"]
    rows = rows_of(section)
    if not rows:
        return ["the scenario GV section has no table row"]
    for row_id, cells in rows.items():
        if not ID.match(row_id):
            found.append(f"{row_id} is not an id of the form GV<number>")
        behaviour, read_from, page_test, tree = cells
        if not behaviour:
            found.append(f"{row_id} says no behaviour")
        if tree != "GOV.UK":
            found.append(f"{row_id} runs on {tree!r}: the saved view page is the GOV.UK tree's")
        if not read_from:
            found.append(f"{row_id} says nothing of what it was read from")
        own_test = MATRIX_TEST_NAME if row_id in MATRIX_IDS else OVERCAP_TEST_NAME if row_id in OVERCAP_IDS else FIRST_SEEN_TEST_NAME if row_id in FIRST_SEEN_IDS else RESOLVE_TEST_NAME if row_id in RESOLVE_IDS else PAGE_TEST_NAME
        if own_test not in page_test:
            found.append(f"{row_id} names no page test ({own_test})")
    if list(rows) != EXPECTED_IDS:
        found.append(f"the scenario's ids are {list(rows)}, not {EXPECTED_IDS}")
    for behaviour, ids in BRIEF.items():
        for row_id in ids:
            if row_id not in rows:
                found.append(f"the behaviour {behaviour!r} has no scenario {row_id}")
    for name, key, ids in ((PAGE_TEST_NAME, "page_test", PAGE_IDS), (MATRIX_TEST_NAME, "matrix_test", MATRIX_IDS), (OVERCAP_TEST_NAME, "overcap_test", OVERCAP_IDS), (FIRST_SEEN_TEST_NAME, "first_seen_test", FIRST_SEEN_IDS), (RESOLVE_TEST_NAME, "resolve_test", RESOLVE_IDS)):
        named_in_tests = set(TITLE.findall(data[key]))
        for row_id in sorted(set(ids) & set(rows) - named_in_tests):
            found.append(f"{row_id} names {name} but no case of it is titled {row_id}")
        for row_id in sorted(named_in_tests - (set(ids) & set(rows))):
            found.append(f"{name} has a case titled {row_id}, which is no scenario of its own")
    return found


def prose_problems(data: dict[str, Any]) -> list[str]:
    section = section_of(data["spec_08"])
    found: list[str] = []
    for label, text in (
        ("what the page is", "**What the page is.**"),
        ("who may see it", "**Who may see it.**"),
        ("scripts off", "**Works with scripts off.**"),
        ("the cap", "**Past the cap, nothing.**"),
        ("what it leaves out", "**Left out, by field name.**"),
        ("the refusal", "**the same 404 page, words and status, as a path nothing serves**"),
        ("read-only", "read-only"),
        ("the address", "`/cases/views?case=<case id>&view=<view id>`"),
        ("one read", "reads `GET /v1/investigations/{case}/views/{view}` once per render"),
        ("the filtering rule", "filters nothing after the answer comes"),
        ("the paged sentence", '"Nodes 1 to 100 of 4,213"'),
        ("the details element", '"The graph as tables"'),
        ("who saved it", "Who saved the view is not said"),
        ("decision 9", "It merges only after WS4b"),
        ("the Matrix", "**The Matrix (slice GG2d;"),
        ("O2 (a)", '"Sorting links by connection strength is offered on the live graph."'),
        ("no request beyond GG2b's read", "The page asks nothing beyond GG2b's one read."),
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
    section_ids = list(rows_of(section_of(data["spec_08"])))
    ids = [item.strip() for item in str(row.get("scenario", "")).split(",") if item.strip()]
    if ids != PAGE_IDS + OVERCAP_IDS + FIRST_SEEN_IDS + RESOLVE_IDS or ids != section_ids[: len(PAGE_IDS)] + section_ids[len(PAGE_IDS) + len(MATRIX_IDS) :]:
        found.append(f"the {ROW} row's scenario is {row.get('scenario')!r}, not GG2b's ids and GG2f3's")
    matrix = rows.get(MATRIX_ROW)
    if matrix is None:
        found.append(f"the {MATRIX_ROW} row is missing")
    else:
        matrix_ids = [item.strip() for item in str(matrix.get("scenario", "")).split(",") if item.strip()]
        if matrix_ids != MATRIX_IDS or matrix_ids != section_ids[len(PAGE_IDS) : len(PAGE_IDS) + len(MATRIX_IDS)]:
            found.append(f"the {MATRIX_ROW} row's scenario is {matrix.get('scenario')!r}, not GG2d's ids")
        if str(matrix.get("slice")) != "GG2d" or matrix.get("route") != "":
            found.append(f"the {MATRIX_ROW} row's slice is not GG2d, or it has a route")
    if row.get("route") != "":
        found.append(f"the {ROW} row has the route {row.get('route')!r}: its route stays empty until I8")
    if row.get("status") != "planned":
        found.append(f"the {ROW} row's status is {row.get('status')!r}, not planned")
    if row.get("name") != ROW_NAME or str(row.get("slice")) != "GG2b":
        found.append(f"the {ROW} row's name or slice is not the brief's")
    return found


def route_problems(data: dict[str, Any]) -> list[str]:
    # The page's own path is in the tree's route list, once. Nothing else about the list is this page's to check.
    count = data["routes"].count(PATH)
    return [] if count == 1 else [f"the route list holds {PATH} {count} times, not once"]


def module_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    text = data["page_module"]
    for label, needle in (
        ("its id", f'id: "{ROW}"'),
        ("its path", f'path: "{PATH}"'),
        ("the GOV.UK tree alone", 'trees: ["govuk"]'),
        ("GET and the form's POST alone (GG2f3)", 'methods: ["GET", "POST"]'),
    ):
        if needle not in text:
            found.append(f"the page module does not name {label}: {needle!r}")
    if not re.search(r"\bsavedViewPage\b", data["page_list"]):
        found.append("the one table of pages (pageList.ts) does not hold the saved view page")
    offered = re.search(r"export const OFFERED_ACTIONS = \[([^\]]*)\] as const;", data["words"])
    if offered is None or names(offered.group(1)) != OFFERED:
        found.append(f"the page's OFFERED_ACTIONS are not the brief's nine read-only actions {OFFERED}")
    for action in OFFERED:
        if f'"{action}"' not in data["registry"]:
            found.append(f"{action} is not an id of CANVAS_ACTIONS")
    matrix_offered = re.search(r"export const OFFERED_MATRIX_ACTIONS = \[([^\]]*)\] as const;", data["matrix_words"])
    if matrix_offered is None or names(matrix_offered.group(1)) != MATRIX_OFFERED:
        found.append(f"the Matrix's OFFERED_MATRIX_ACTIONS are not the brief's seven {MATRIX_OFFERED}")
    not_offered = re.search(r"export const NOT_OFFERED_MATRIX_ACTIONS = \{(.*?)\} as const;", data["matrix_words"], flags=re.DOTALL)
    left = dict(re.findall(r'"([a-z-]+)": "([A-Za-z0-9]+)"', not_offered.group(1))) if not_offered else {}
    if sorted(left) != sorted(MATRIX_NOT_OFFERED) or any(slice_ != "GG2e2" for slice_ in left.values()):
        found.append(f"the Matrix's NOT_OFFERED_MATRIX_ACTIONS do not name {MATRIX_NOT_OFFERED}, each GG2e2's")
    for action in MATRIX_OFFERED + MATRIX_NOT_OFFERED:
        if f'"{action}"' not in data["registry"]:
            found.append(f"{action} is not an id of MATRIX_ACTIONS")
    return found


def census_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    census = census_of(data["words"])
    not_sent = not_sent_of(data["words"])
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
        drawn, checked, left = census[model]
        named = set(drawn) | set(checked) | set(left)
        for field in sorted(set(fields) - named):
            found.append(f"{model}.{field} is neither drawn, checked nor named as left out by the page")
        for field in sorted(named - set(fields)):
            found.append(f"the census names {model}.{field}, which the model does not have")
        if len(drawn) + len(checked) + len(left) != len(named):
            found.append(f"the census names a field of {model} twice")
        # The strict reader requires every field the census names but those it lists as never sent.
        for field in sorted(excluded & named):
            if f"{model}.{field}" not in not_sent:
                found.append(f"{model}.{field} is never on the wire, but the page's strict reader requires it")
        for entry in not_sent:
            owner, _, field = entry.partition(".")
            if owner == model and field not in excluded:
                found.append(f"{entry} is listed as never sent, but the model sends it")
        if sorted(sentence.get(model, [])) != sorted(left):
            found.append(f"the scenario's left-out sentence names {sentence.get(model, [])} of {model}, the page leaves out {left}")
    for model in sorted(set(sentence) - set(data["models"])):
        found.append(f"the scenario's left-out sentence names {model}, which the page does not read")
    return found


def literal_values(source: str, where: str) -> list[str] | None:
    """The string values of a `Literal[...]`: a module-level alias (`LimitOption = Literal[...]`) or a field (`Class.field`)."""

    def strings(node: ast.AST) -> list[str]:
        return [n.value for n in ast.walk(node) if isinstance(n, ast.Constant) and isinstance(n.value, str)]

    tree = ast.parse(source)
    if "." not in where:
        for node in tree.body:
            if isinstance(node, ast.Assign) and any(isinstance(t, ast.Name) and t.id == where for t in node.targets):
                return strings(node.value)
        return None
    cls, field = where.split(".")
    for node in ast.walk(tree):
        if isinstance(node, ast.ClassDef) and node.name == cls:
            for item in node.body:
                if isinstance(item, ast.AnnAssign) and isinstance(item.target, ast.Name) and item.target.id == field:
                    return strings(item.annotation)
    return None


def values_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for listed, (path, where) in VALUES.items():
        page = re.search(rf"export const {listed}(?::[^=]*)? = \[([^\]]*)\]", data["words"])
        if page is None:
            found.append(f"savedViewWords.ts declares no {listed} list")
            continue
        model = literal_values(data["value_sources"][path], where)
        if model is None:
            found.append(f"{where} is not in {path.name}")
        elif sorted(names(page.group(1))) != sorted(model):
            found.append(f"the page's {listed} are {names(page.group(1))}, but {where} holds {model}")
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
    section = section_of(read(SPEC_08))
    for path in BROWSER_TESTS:
        assert path.is_file(), f"Scenario GV names {path.relative_to(PAGES)}, which is not a file"
        assert path.relative_to(PAGES).as_posix() in section, path.name
    assert "test_govuk_saved_view_scenario.py" in section


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(inputs()) == []


def test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off() -> None:
    assert prose_problems(inputs()) == []


def test_the_saved_view_row_carries_the_scenario_and_no_route() -> None:
    assert function_problems(inputs()) == []


def test_the_route_list_holds_the_page_s_path_once() -> None:
    assert route_problems(inputs()) == []


def test_the_page_module_is_the_saved_view_rows_at_its_path() -> None:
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
    def plant(data: dict[str, Any]) -> None:
        section = section_of(data["spec_08"])
        assert old in section, f"the plant's anchor {old!r} is not in Scenario GV"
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


def _source(path: Path, old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        assert old in data["value_sources"][path], f"the plant's anchor {old!r} is not in {path.name}"
        data["value_sources"][path] = data["value_sources"][path].replace(old, new, 1)

    return plant


PLANTS: list[tuple[str, Callable[[dict[str, Any]], None], Callable[[dict[str, Any]], list[str]], str]] = [
    ("a scenario row removed", _without_row("GV7"), scenario_problems, "no scenario GV7"),
    ("a page test case with no scenario row", _without_row("GV16"), scenario_problems, "titled GV16"),
    ("a row run on the other tree", _tree_of_row("GV3", "Default"), scenario_problems, "GV3 runs on"),
    ("a Matrix case retitled so the Matrix test names no GV18", _replace("matrix_test", 'it("GV18: ', 'it("GV81: '), scenario_problems, "titled GV18"),
    ("a Matrix row naming GG2b's test", _in_section("| `view-matrix.test.ts` | GOV.UK |\n| GV19", "| `saved-view.test.ts` | GOV.UK |\n| GV19"), scenario_problems, "GV18 names no page test"),
    ("the Matrix row without its scenario", _row(MATRIX_ROW, scenario=""), function_problems, MATRIX_ROW),
    ("the Matrix row of another slice", _row(MATRIX_ROW, slice="R6"), function_problems, "not GG2d"),
    ("O2's sentence left out", _in_section('"Sorting links by connection strength is offered on the live graph."', '"Sorting is offered."'), prose_problems, "O2 (a)"),
    (
        "a canvas-bound id offered on the view's Matrix",
        _replace("matrix_words", '"select-a-link-row-by-keyboard"] as const;', '"select-a-link-row-by-keyboard", "selection-carried-to-the-canvas"] as const;'),
        module_problems,
        "OFFERED_MATRIX_ACTIONS",
    ),
    ("a case retitled so the page test names no GV4", _replace("page_test", 'it("GV4: ', 'it("GV44: '), scenario_problems, "titled GV4"),
    (
        "the refusal sentence left out",
        _in_section("**the same 404 page, words and status, as a path nothing serves**", "a refusal"),
        prose_problems,
        "the refusal",
    ),
    ("scripts off left out", _in_section("**Works with scripts off.**", "**Works.**"), prose_problems, "scripts off"),
    ("the cap left out", _in_section("**Past the cap, nothing.**", "**Past the cap.**"), prose_problems, "the cap"),
    ("decision 9 left out", _in_section("It merges only after WS4b", "It merges"), prose_problems, "decision 9"),
    (
        "words a source does not hold",
        _in_section('"ADR-144 decision 2: the view re-read now"', '"ADR-144 decision 2: the view as saved"'),
        citation_problems,
        "does not hold",
    ),
    (
        "a path that is not a file",
        _in_section("`packages/schemas/case_views.py` \"class CaseView(BaseModel):\"", "`packages/schemas/views.py` \"class CaseView(BaseModel):\""),
        citation_problems,
        "which is not a file",
    ),
    ("the row without its scenario", _row(ROW, scenario=""), function_problems, "scenario"),
    ("the row routed before I8", _row(ROW, route=PATH), function_problems, "stays empty"),
    ("the row of another slice", _row(ROW, slice="GG2"), function_problems, "name or slice"),
    ("the page's path listed twice", lambda d: d["routes"].append(PATH), route_problems, "not once"),
    ("the page's path left out of the list", lambda d: d["routes"].remove(PATH), route_problems, "not once"),
    ("the page at another path", _replace("page_module", f'path: "{PATH}"', 'path: "/views"'), module_problems, "its path"),
    ("the page for both trees", _replace("page_module", 'trees: ["govuk"]', 'trees: ["default", "govuk"]'), module_problems, "GOV.UK tree alone"),
    ("the page answering DELETE as well", _replace("page_module", 'methods: ["GET", "POST"]', 'methods: ["GET", "POST", "DELETE"]'), module_problems, "GET and the form's POST alone"),
    ("the page under another row", _replace("page_module", f'id: "{ROW}"', 'id: "cases-and-views"'), module_problems, "its id"),
    (
        "the page left out of the table of pages",
        lambda d: d.update(page_list=d["page_list"].replace("savedViewPage", "somethingElse")),
        module_problems,
        "does not hold the saved view page",
    ),
    (
        "an editing action offered",
        _replace("words", '"focused-node-is-announced"]', '"focused-node-is-announced", "enter-expand"]'),
        module_problems,
        "OFFERED_ACTIONS",
    ),
    (
        "a field added to the opened view",
        _model("CaseViewOpened", "    missing: int = Field(ge=0)\n", "    missing: int = Field(ge=0)\n    saved_by: str\n"),
        census_problems,
        "CaseViewOpened.saved_by is neither drawn",
    ),
    (
        "a field added to a node",
        _model("Node", "    type: str\n", "    type: str\n    label: str\n"),
        census_problems,
        "Node.label is neither drawn",
    ),
    (
        "a census name for no field",
        _replace("words", 'NodePosition: { drawn: ["x", "y"], checked: [], left: [] }', 'NodePosition: { drawn: ["x", "y", "z"], checked: [], left: [] }'),
        census_problems,
        "NodePosition.z, which the model does not have",
    ),
    (
        "a left-out field dropped from the scenario's sentence",
        _in_section("Of `CaseViewOpened`: `annotations`", "Of `CaseViewOpened`: nothing"),
        census_problems,
        "left-out sentence names",
    ),
    (
        "a field named twice",
        _replace("words", 'LimitExceeded: { drawn: ["cap_kind", "cap", "would_be", "options"], checked: ["error"]', 'LimitExceeded: { drawn: ["cap_kind", "cap", "would_be", "options"], checked: ["error", "cap"]'),
        census_problems,
        "twice",
    ),
    (
        "a field taken off the wire that the reader still requires",
        _model("CaseViewOpened", "    missing: int = Field(ge=0)\n", "    missing: int = Field(ge=0, exclude=True)\n"),
        census_problems,
        "never on the wire",
    ),
    (
        "a cap option added to the model",
        _source(WORKING_SET, 'LimitOption = Literal["save_as_view", "filter", "promote_to_batch"]', 'LimitOption = Literal["save_as_view", "filter", "promote_to_batch", "split"]'),
        values_problems,
        "LimitOption holds",
    ),
    (
        "a basis dropped from the page",
        _replace("words", 'export const BASES: readonly string[] = ["direct", "probabilistic"];', 'export const BASES: readonly string[] = ["direct"];'),
        values_problems,
        "the page's BASES",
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
