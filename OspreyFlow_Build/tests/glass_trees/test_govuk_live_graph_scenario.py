"""Scenario GW: the case's live working set on a GOV.UK page, the graph module fed by the delta stream through the page service's proxy
(slice GG2e1; ADR-152 decisions 1, 5, 6, 9 and 12; the owner's rulings of 26 November 2026, every proposal (a), GG2e question 2 (a), and
of 28 November, O3 (a)).

This file holds the document, the page test, the `working-set` row, the route list and the page module in step:

* a scenario with no page test, or a page test with no scenario     -> `test_every_scenario_has_a_page_test_and_back`
* a row whose cited words are not in the file it cites               -> `test_every_row_cites_words_that_are_in_the_source`
* a scenario that does not say what the page is, who may see it,
  scripts off, or how the stream's ends are said                     -> `test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off`
* the row without its scenario ids or its slice, given a route       -> `test_the_working_set_row_carries_the_scenario_and_no_route`
* the page's path not in the route list, or listed twice             -> `test_the_route_list_holds_the_page_s_path_once`
* the page module not the row's, at the path, for the GOV.UK tree
  alone, answering GET and POST (GG3d2's note forms, GG4i3's strictness form), or not in
  the one table of pages                                             -> `test_the_page_module_is_the_working_set_rows_at_its_path`
* the owner's file written by the builder                            -> `test_the_parity_exceptions_are_left_to_the_owner`

GG2f1a's rows (GW27 to GW41) name `apps/pages/test/govuk/live-graph-expand.spec.ts`, a browser spec whose cases are titled by their id.

It checks its own path once, never the whole route list or a count of pages (`test_route_pins.py`). The page reads two models only in part
(the case's `id` and `name`; a saved view's `id`, `case_id` and `name`, the rest read strictly by the cases page's own census), so its
field census is the cases page's (`test_govuk_cases_scenario.py`), not repeated here.

THE FOLDERS THIS TEST WALKS: none. It reads named files only, by path, and plants every fault in an in-memory copy of what it read.
"""

from __future__ import annotations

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

SPEC_08 = BUILD / "spec" / "08_ACCEPTANCE_SCENARIOS.md"
FUNCTIONS = PAGES / "FUNCTIONS.yaml"
ROUTES = PAGES / "tree-govuk" / "routes.yaml"
EXCEPTIONS = PAGES / "PARITY_EXCEPTIONS.yaml"
PAGE_TEST = PAGES / "test" / "govuk" / "live-graph.test.ts"
ACTIONS_TEST = PAGES / "test" / "govuk" / "live-graph-actions.test.ts"
EXPAND_TEST = PAGES / "test" / "govuk" / "live-graph-expand.spec.ts"
BATCH_TEST = PAGES / "test" / "govuk" / "batch-expansion.test.ts"
ADD_TEST = PAGES / "test" / "govuk" / "add-by-list.test.ts"
BATCH_SPEC = PAGES / "test" / "govuk" / "batch-expansion.spec.ts"
SUPPRESS_SPEC = PAGES / "test" / "govuk" / "live-graph-suppression.spec.ts"
GROUPS_SPEC = PAGES / "test" / "govuk" / "live-graph-groups.spec.ts"
ARRANGE_SPEC = PAGES / "test" / "govuk" / "live-graph-arrange.spec.ts"
SELECT_SPEC = PAGES / "test" / "govuk" / "live-graph-select.spec.ts"
LABELS_SPEC = PAGES / "test" / "govuk" / "live-labels.spec.ts"
OVERCAP_SPEC = PAGES / "test" / "govuk" / "live-graph-over-cap.spec.ts"
LIT_SPEC = PAGES / "test" / "govuk" / "live-lit.spec.ts"
PLAY_SPEC = PAGES / "test" / "govuk" / "live-playback.spec.ts"
#: GG2f1b: Add to the case's graph on a search hit, the page's server half.
SEED_TEST = PAGES / "test" / "govuk" / "graph-seed.test.ts"
#: PL8c: the panel frame on the live page, its server half.
FRAME_TEST = PAGES / "test" / "govuk" / "live-frame.test.ts"
PICTURE_SPEC = PAGES / "test" / "govuk" / "live-pictures.spec.ts"
PICTURE_TEST = PAGES / "test" / "govuk" / "live-pictures.test.ts"
RESOLVE_SPEC = PAGES / "test" / "govuk" / "live-resolution.spec.ts"
BROWSER_TESTS = [
    PAGES / "test" / "govuk" / "live-graph.spec.ts",
    PAGES / "test" / "govuk" / "scripts-off" / "live-graph.spec.ts",
    PAGES / "test" / "govuk" / "keyboard" / "live-graph.spec.ts",
    PAGES / "test" / "govuk" / "live-graph-expand.spec.ts",
    PAGES / "test" / "govuk" / "batch-expansion.spec.ts",
    PAGES / "test" / "govuk" / "live-graph-suppression.spec.ts",
    PAGES / "test" / "govuk" / "live-graph-groups.spec.ts",
    PAGES / "test" / "govuk" / "live-graph-arrange.spec.ts",
    PAGES / "test" / "govuk" / "live-graph-select.spec.ts",
    PAGES / "test" / "govuk" / "live-labels.spec.ts",
    PAGES / "test" / "govuk" / "live-graph-over-cap.spec.ts",
    PAGES / "test" / "govuk" / "live-lit.spec.ts",
    PAGES / "test" / "govuk" / "live-playback.spec.ts",
    PAGES / "test" / "govuk" / "live-pictures.spec.ts",
    PAGES / "test" / "govuk" / "live-pictures.test.ts",
    PAGES / "test" / "govuk" / "live-resolution.spec.ts",
    PAGES / "test" / "csp" / "live-graph.spec.ts",
    PAGES / "test" / "perf" / "live-graph.spec.ts",
]
PAGE_MODULE = PAGES / "server" / "liveGraph.ts"
PAGE_LIST = PAGES / "server" / "pageList.ts"

SECTION = "## Scenario GW"
ID = re.compile(r"^GW\d+$")
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|'|`)(GW\d+): """)
PAGE_TEST_NAME = "live-graph.test.ts"
ACTIONS_TEST_NAME = "live-graph-actions.test.ts"
EXPAND_TEST_NAME = "live-graph-expand.spec.ts"
BATCH_TEST_NAME = "batch-expansion.test.ts"
ADD_TEST_NAME = "add-by-list.test.ts"
BATCH_SPEC_NAME = "batch-expansion.spec.ts"
SUPPRESS_NAME = "live-graph-suppression.spec.ts"
GROUPS_NAME = "live-graph-groups.spec.ts"
ARRANGE_NAME = "live-graph-arrange.spec.ts"
SELECT_NAME = "live-graph-select.spec.ts"
LABELS_NAME = "live-labels.spec.ts"
OVERCAP_NAME = "live-graph-over-cap.spec.ts"
LIT_NAME = "live-lit.spec.ts"
PLAY_NAME = "live-playback.spec.ts"
SEED_NAME = "graph-seed.test.ts"
FRAME_NAME = "live-frame.test.ts"
PICTURE_SPEC_NAME = "live-pictures.spec.ts"
PICTURE_TEST_NAME = "live-pictures.test.ts"
RESOLVE_SPEC_NAME = "live-resolution.spec.ts"
PATH = "/cases/graph"
#: GG2e1's rows, then GG2e2's (the read-only actions and the live Matrix), then GG2f1a's (the expansion), each naming its own slice's
#: page test.
#: GW13, the parity class's page case, is retired (GRAPH1b): the page tests may name nothing in this folder.
PAGE_IDS = [f"GW{n}" for n in range(1, 15) if n != 13]
ACTION_IDS = [f"GW{n}" for n in range(15, 27)]
EXPAND_IDS = [f"GW{n}" for n in range(27, 42)]
#: GG2f2's: the batch page's server cases, the add-by-list page's, and the batch page in a browser.
BATCH_IDS = [f"GW{n}" for n in range(42, 54)]
ADD_IDS = [f"GW{n}" for n in range(54, 60)]
BATCH_SPEC_IDS = [f"GW{n}" for n in range(60, 63)]
SELECT_IDS = [f"GW{n}" for n in range(63, 74)]
ARRANGE_IDS = [f"GW{n}" for n in range(74, 82)]
GROUPS_IDS = [f"GW{n}" for n in range(82, 90)]
SUPPRESS_IDS = [f"GW{n}" for n in range(90, 99)]
#: GG2h2's: the Labels menu and the value icons named in the legend.
LABELS_IDS = [f"GW{n}" for n in range(99, 109)]
#: GG2f3's: the case past the cap, Save a smaller view and Try again.
OVERCAP_IDS = [f"GW{n}" for n in range(109, 112)]
#: GG3h's: what is lit, from the timeline's window.
LIT_IDS = [f"GW{n}" for n in range(112, 119)]
#: GG3i's: playback.
PLAY_IDS = [f"GW{n}" for n in range(119, 126)]
#: GG2f1b's: seeding from a search hit.
SEED_IDS = [f"GW{n}" for n in range(126, 137)]
#: PL8c's: the panel frame on the live page (the `panel-frames` row's, the owner's F2 (a)).
FRAME_IDS = [f"GW{n}" for n in range(137, 146)]
#: GG2h1's: an item's own picture and the Icons menu in a browser, then the picture fixture's refusals (vitest).
PICTURE_SPEC_IDS = [f"GW{n}" for n in range(146, 159)]
PICTURE_TEST_IDS = ["GW159"]
#: GG2h3's: a person's own same-as decisions, from the selection and a same-as link's menu.
RESOLVE_SPEC_IDS = [f"GW{n}" for n in range(160, 170)]
#: The visual sweep's F02 (9 December 2026): nothing to play said of what is known, in GG3i's browser spec.
PLAY_F02_IDS = [f"GW{n}" for n in range(170, 173)]
EXPECTED_IDS = PAGE_IDS + ACTION_IDS + EXPAND_IDS + BATCH_IDS + ADD_IDS + BATCH_SPEC_IDS + SELECT_IDS + ARRANGE_IDS + GROUPS_IDS + SUPPRESS_IDS + LABELS_IDS + OVERCAP_IDS + LIT_IDS + PLAY_IDS + SEED_IDS + FRAME_IDS + PICTURE_SPEC_IDS + PICTURE_TEST_IDS + RESOLVE_SPEC_IDS + PLAY_F02_IDS
#: The ids each row of FUNCTIONS.yaml carries: one page, one row (GG2f2's two pages have rows of their own).
ROW_IDS = {"working-set": PAGE_IDS + ACTION_IDS + EXPAND_IDS + SELECT_IDS + ARRANGE_IDS + GROUPS_IDS + SUPPRESS_IDS + LABELS_IDS + OVERCAP_IDS + LIT_IDS + PLAY_IDS + SEED_IDS + PICTURE_SPEC_IDS + PICTURE_TEST_IDS + RESOLVE_SPEC_IDS + PLAY_F02_IDS, "working-set-batch": BATCH_IDS + BATCH_SPEC_IDS, "working-set-add": ADD_IDS, "panel-frames": FRAME_IDS}
#: GG2f2's two pages: their paths and their modules.
GG2F2_PAGES = {"/cases/graph/batch": ("working-set-batch", "batchExpansion.ts", "batchExpansionPage", '["GET", "POST"]'), "/cases/graph/add": ("working-set-add", "addByList.ts", "addByListPage", '["GET", "POST"]')}
ROW = "working-set"
ROW_NAME = 'Working set, delta stream, cap refusal, batch expansion ("large sets")'

BRIEF: dict[str, tuple[str, ...]] = {
    "a snapshot drawn, the ready mark": ("GW1",),
    "a change through the stream drawn without a reload": ("GW2",),
    "a gap asks for a resync": ("GW3",),
    "two readers, each their own projection": ("GW4",),
    "another origin refused by the proxy": ("GW5",),
    "the socket's end said truly, one retry": ("GW6",),
    "the cap frame: three options, nothing cleared": ("GW7",),
    "scripts off: the sentence and the saved views": ("GW8",),
    "every refusal: one 404, no stream": ("GW9",),
    "no internal id": ("GW10",),
    "the policy": ("GW11",),
    "the budget": ("GW12",),
    "the page's own path": ("GW14",),
    "each read-only canvas action, one case per id": ("GW15",),
    "the offered ids proved and checked": ("GW16",),
    "a selected item said by label and type": ("GW17",),
    "the live Matrix from the store": ("GW18",),
    "two readers' Matrices": ("GW19",),
    "the selection carried both ways, by the item": ("GW20",),
    "show a row on the graph": ("GW21",),
    "the strength sort, no figure last": ("GW22",),
    "the sort refused": ("GW23",),
    "rarity past its cap": ("GW24",),
    "one call per sort asked": ("GW25",),
    "the registry's comment": ("GW26",),
    "Enter: one preview, then one expansion, drawn from the stream": ("GW27",),
    "the 500 gate: asked first, nothing sent": ("GW28",),
    "an uncounted preview asks first": ("GW29",),
    "would_breach: the refusal, nothing sent": ("GW30",),
    "the cap's refusal word for word, three choices and Cancel": ("GW31",),
    "no one relationship instead for one type": ("GW32",),
    "edges said as links, the one sentence": ("GW33",),
    "a 409 not the cap's": ("GW34",),
    "Show links among past the cap; view_full": ("GW35",),
    "the Viewer: counts only; a 403 in words": ("GW36",),
    "the item taken out closes the refusal": ("GW37",),
    "no internal id in the menu or the prompts": ("GW38",),
    "the nine keyboard ids": ("GW39",),
    "the menu's counts, unavailable, folded": ("GW40",),
    "the fixture refuses as the routes do": ("GW41",),
    "Run as a batch job: the request exactly, 303": ("GW42",),
    "the name sent; 201 characters refused": ("GW43",),
    "one already running: its page, its words once": ("GW44",),
    "queued and running: the route's words, Check again": ("GW45",),
    "done: Open the view, what it holds": ("GW46",),
    "refused: the figures, Nothing was saved once": ("GW47",),
    "failed: ADR-151's words, Start it again": ("GW48",),
    "another's job: the 404 page": ("GW49",),
    "a job body missing a field: could not be read": ("GW50",),
    "the module only while not final, no reload": ("GW51",),
    "a Viewer's start: the 403 in words": ("GW52",),
    "no anti-forgery token: nothing sent": ("GW53",),
    "the add form": ("GW54",),
    "counted: countSentence's words": ("GW55",),
    "added: the session's copy, no identifier in the HTML": ("GW56",),
    "5,001: refused with the figure, nothing kept": ("GW57",),
    "the add past the cap": ("GW58",),
    "the add's 403 and 404": ("GW59",),
    "from the refusal to the job, by keys": ("GW60",),
    "followed in place, reads stop": ("GW61",),
    "scripts off: whole, Check again, no reload": ("GW62",),
    "Space selects, the bar counts": ("GW63",),
    "Ctrl and an arrow cycle the selection": ("GW64",),
    "the menu by three keys": ("GW65",),
    "the menu in the bar's words": ("GW66",),
    "the empty types folded": ("GW67",),
    "a link hidden and shown, nothing sent": ("GW68",),
    "no Save as a view in the bar, no save form": ("GW69",),
    "the menu: Remove from the case, no Save as a view": ("GW70",),
    "no id in the bar": ("GW71",),
    "the Viewer's actions": ("GW72",),
    "the selection's keyboard ids": ("GW73",),
    "a drag and Shift with the arrows, nothing sent": ("GW74",),
    "previous positions and the grid": ("GW75",),
    "the layouts, settled items kept": ("GW76",),
    "remove selected": ("GW77",),
    "clear the graph, asked first": ("GW78",),
    "the Viewer offered neither": ("GW79",),
    "a drawn item never removed": ("GW80",),
    "the arranging keyboard ids": ("GW81",),
    "Communities in a worker": ("GW82",),
    "g folds and opens": ("GW83",),
    "fold buttons, collapse and expand all": ("GW84",),
    "the worker under the policy": ("GW85",),
    "two readers' groups": ("GW86",),
    "bubbles by community": ("GW87",),
    "groups send nothing": ("GW88",),
    "the group keyboard ids": ("GW89",),
    "the mark with a reason": ("GW90",),
    "Escape sends nothing": ("GW91",),
    "the mark read back, removed": ("GW92",),
    "no edit_graph, no mark": ("GW93",),
    "node_not_found said": ("GW94",),
    "drawn items read-only": ("GW95",),
    "Edit on board for the author": ("GW96",),
    "another reader: no link": ("GW97",),
    "the mark's keyboard id": ("GW98",),
    "nothing chosen: Family, Given everywhere": ("GW99",),
    "Set picture: one form, one raw PUT of exactly three fields, drawn": ("GW146",),
    "no legal basis: said, nothing sent": ("GW147",),
    "an SVG: the route's own words": ("GW148",),
    "the ceiling before any byte": ("GW149",),
    "over the upload limit: the 413's words": ("GW150",),
    "a Viewer offered nothing; a hand-made post the 403 (rule 4, the write)": ("GW151",),
    "a picture above the reader never drawn or said (rule 4, the read)": ("GW152",),
    "Remove picture: one DELETE, the type drawn again": ("GW153",),
    "Icons: a drawing kept in this browser, never sent": ("GW154",),
    "Icons: a picture from a file in the canvas's pixels; an SVG refused": ("GW155",),
    "the item's own picture wins": ("GW156",),
    "no internal id in the picture's words": ("GW157",),
    "the three keyboard ids offered and proved": ("GW158",),
    "the picture fixture refuses as the routes do": ("GW159",),
    "Link as the same: exactly the pair and the reason; the fresh sync": ("GW160",),
    "no reason: said, nothing sent": ("GW161",),
    "1,001 characters: said, nothing sent": ("GW162",),
    "Confirm as the same is a link of the two ends": ("GW163",),
    "Mark as not the same is a split": ("GW164",),
    "Escape sends nothing": ("GW165",),
    "a Viewer or a reader without the right offered nothing (rule 4, the write)": ("GW166",),
    "a hidden end is the route's one 404, nothing written (rule 3)": ("GW167",),
    "no internal id in the resolution's words": ("GW168",),
    "the manual and link-menu ids offered and proved; the rest owned": ("GW169",),
    "a type named by the property chosen; a missing one keeps the default": ("GW100",),
    "the picker: Default, identifiers, others; never sensitive, never a list": ("GW101",),
    "kept after a reload, never sent": ("GW102",),
    "storage refused: the page only, nothing fails": ("GW103",),
    "the legend names each value icon shown": ("GW104",),
    "the reader's own icon comes first": ("GW105",),
    "the pickers are the reader's canvas's types (rule 4)": ("GW106",),
    "no internal id in the labels' words": ("GW107",),
    "the two keyboard ids offered and proved": ("GW108",),
    "past the cap: the form, Try again, the batch sentence": ("GW109",),
    "Try again: one resync with no last sequence": ("GW110",),
    "the form by keys: saved as the person and opened; focus on a refusal": ("GW111",),
    "a window: one first-seen read as the person; the rest quiet; the sentence": ("GW112",),
    "Select what is lit: the store's lit items; Remove from the case sends those": ("GW113",),
    "Undo, once": ("GW114",),
    "a late answer dropped and said": ("GW115",),
    "nothing lit said; the selection unchanged": ("GW116",),
    "the address's window read strictly; no internal id": ("GW117",),
    "the three ids offered and proved": ("GW118",),
    "Play: drawn when the clock passes first seen; one read": ("GW119",),
    "speed 8 is eight times as fast": ("GW120",),
    "Pause and Back to the start": ("GW121",),
    "reduced motion steps a day": ("GW122",),
    "the day said at most once a second": ("GW123",),
    "no dated events: said, no playback": ("GW124",),
    "the playback ids offered and proved; the others listed": ("GW125",),
    "F02: an empty graph said as the graph's, not the case's": ("GW170",),
    "F02: undated drawn items said as the graph's": ("GW171",),
    "F02: items drawn later bring Play from the one read": ("GW172",),
    # GG2f1b's table.
    "seed 1 an Editor adds a hit, scripts off": ("GW126",),
    "seed 2 scripts on, the node from the stream once": ("GW127",),
    "seed 3 not_shown said": ("GW128",),
    "seed 4 a Viewer: no form, the 403 said": ("GW129",),
    "seed 5 the case's refusals": ("GW130",),
    "seed 6 a hand-made id sent as given": ("GW131",),
    "seed 7 the cap's refusal for an add": ("GW132",),
    "seed 8 a 409 not the cap's": ("GW133",),
    "seed 9 no internal id": ("GW134",),
    "seed 10 the fixture refuses as the route": ("GW135",),
    "seed 11 keyboard": ("GW136",),
    # PL8c's table.
    "frame 1 four named slots, scripts on": ("GW137",),
    "frame 2 scripts off, no control": ("GW138",),
    "frame 3 a slot filled through the list": ("GW139",),
    "frame 4 two fillers refused": ("GW140",),
    "frame 5 frame-scroll": ("GW141",),
    "frame 6 the panel actions by keys": ("GW142",),
    "frame 7 a stored order read as the store reads it": ("GW143",),
    "frame 8 no request of its own": ("GW144",),
    "frame 9 no style attribute": ("GW145",),
}


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def _find_file(name: str) -> Path | None:
    for base in (BUILD, CORE, ROOT):
        candidate = base / name
        if candidate.is_file():
            return candidate
    return None


def section_of(spec_08: str) -> str:
    start = spec_08.find(SECTION)
    if start == -1:
        return ""
    end = spec_08.find("\n## ", start + 1)
    return spec_08[start : end if end != -1 else len(spec_08)]


def rows_of(section: str) -> dict[str, list[str]]:
    rows: dict[str, list[str]] = {}
    for line in section.splitlines():
        if not line.startswith("| GW"):
            continue
        cells = [cell.strip() for cell in line.strip().strip("|").split(" | ")]
        if len(cells) == 5:
            rows[cells[0]] = cells[1:]
    return rows


def cited(cell: str) -> list[tuple[str, list[str]]]:
    out: list[tuple[str, list[str]]] = []
    for part in cell.split(";"):
        paths = re.findall(r"`([^`]+)`", part)
        words = re.findall(r'"([^"]+)"', part)
        if paths and words:
            out.append((paths[0], words))
    return out


def inputs() -> dict[str, Any]:
    return {
        "spec_08": read(SPEC_08),
        "functions": yaml.safe_load(read(FUNCTIONS))["functions"],
        "routes": tree_parity.govuk_tree_routes(),
        "exceptions": yaml.safe_load(read(EXCEPTIONS))["exceptions"],
        "page_test": read(PAGE_TEST),
        "actions_test": read(ACTIONS_TEST),
        "expand_test": read(EXPAND_TEST),
        "batch_test": read(BATCH_TEST),
        "add_test": read(ADD_TEST),
        "batch_spec": read(BATCH_SPEC),
        "suppress_spec": read(SUPPRESS_SPEC),
        "groups_spec": read(GROUPS_SPEC),
        "arrange_spec": read(ARRANGE_SPEC),
        "select_spec": read(SELECT_SPEC),
        "labels_spec": read(LABELS_SPEC),
        "overcap_spec": read(OVERCAP_SPEC),
        "lit_spec": read(LIT_SPEC),
        "play_spec": read(PLAY_SPEC),
        "seed_test": read(SEED_TEST) if SEED_TEST.is_file() else "",
        "frame_test": read(FRAME_TEST) if FRAME_TEST.is_file() else "",
        "picture_spec": read(PICTURE_SPEC),
        "picture_test": read(PICTURE_TEST),
        "resolve_spec": read(RESOLVE_SPEC),
        "pages": {path: read(PAGES / "server" / module) for path, (_, module, _, _) in GG2F2_PAGES.items()},
        "page_module": read(PAGE_MODULE),
        "page_list": read(PAGE_LIST),
    }


def scenario_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    section = section_of(data["spec_08"])
    if not section:
        return [f"spec/08 has no section headed {SECTION!r}"]
    rows = rows_of(section)
    for row_id, (behaviour, read_from, page_test, tree) in rows.items():
        if not ID.match(row_id):
            found.append(f"{row_id} is not an id of the form GW<number>")
        if not behaviour or not read_from:
            found.append(f"{row_id} says no behaviour, or nothing of what it was read from")
        if tree != "GOV.UK":
            found.append(f"{row_id} runs on {tree!r}: the live graph page is the GOV.UK tree's")
        own = (
            ACTIONS_TEST_NAME if row_id in ACTION_IDS
            else EXPAND_TEST_NAME if row_id in EXPAND_IDS
            else BATCH_TEST_NAME if row_id in BATCH_IDS
            else ADD_TEST_NAME if row_id in ADD_IDS
            else BATCH_SPEC_NAME if row_id in BATCH_SPEC_IDS
            else SUPPRESS_NAME if row_id in SUPPRESS_IDS
            else GROUPS_NAME if row_id in GROUPS_IDS
            else ARRANGE_NAME if row_id in ARRANGE_IDS
            else SELECT_NAME if row_id in SELECT_IDS
            else LABELS_NAME if row_id in LABELS_IDS
            else OVERCAP_NAME if row_id in OVERCAP_IDS
            else LIT_NAME if row_id in LIT_IDS
            else PLAY_NAME if row_id in PLAY_IDS + PLAY_F02_IDS
            else SEED_NAME if row_id in SEED_IDS
            else FRAME_NAME if row_id in FRAME_IDS
            else PICTURE_SPEC_NAME if row_id in PICTURE_SPEC_IDS
            else PICTURE_TEST_NAME if row_id in PICTURE_TEST_IDS
            else RESOLVE_SPEC_NAME if row_id in RESOLVE_SPEC_IDS
            else PAGE_TEST_NAME
        )
        if own not in page_test:
            found.append(f"{row_id} names no page test ({own})")
    if list(rows) != EXPECTED_IDS:
        found.append(f"the scenario's ids are {list(rows)}, not {EXPECTED_IDS}")
    for behaviour, ids in BRIEF.items():
        for row_id in ids:
            if row_id not in rows:
                found.append(f"the behaviour {behaviour!r} has no scenario {row_id}")
    for name, key, ids in (
        (PAGE_TEST_NAME, "page_test", PAGE_IDS),
        (ACTIONS_TEST_NAME, "actions_test", ACTION_IDS),
        (EXPAND_TEST_NAME, "expand_test", EXPAND_IDS),
        (BATCH_TEST_NAME, "batch_test", BATCH_IDS),
        (ADD_TEST_NAME, "add_test", ADD_IDS),
        (BATCH_SPEC_NAME, "batch_spec", BATCH_SPEC_IDS),
        (SUPPRESS_NAME, "suppress_spec", SUPPRESS_IDS),
        (GROUPS_NAME, "groups_spec", GROUPS_IDS),
        (ARRANGE_NAME, "arrange_spec", ARRANGE_IDS),
        (SELECT_NAME, "select_spec", SELECT_IDS),
        (LABELS_NAME, "labels_spec", LABELS_IDS),
        (OVERCAP_NAME, "overcap_spec", OVERCAP_IDS),
        (LIT_NAME, "lit_spec", LIT_IDS),
        (PLAY_NAME, "play_spec", PLAY_IDS + PLAY_F02_IDS),
        (SEED_NAME, "seed_test", SEED_IDS),
        (FRAME_NAME, "frame_test", FRAME_IDS),
        (PICTURE_SPEC_NAME, "picture_spec", PICTURE_SPEC_IDS),
        (PICTURE_TEST_NAME, "picture_test", PICTURE_TEST_IDS),
        (RESOLVE_SPEC_NAME, "resolve_spec", RESOLVE_SPEC_IDS),
    ):
        named = set(TITLE.findall(data[key]))
        for row_id in sorted(set(ids) & set(rows) - named):
            found.append(f"{row_id} names {name} but no case of it is titled {row_id}")
        for row_id in sorted(named - (set(ids) & set(rows))):
            found.append(f"{name} has a case titled {row_id}, which is no scenario of its own")
    return found


def prose_problems(data: dict[str, Any]) -> list[str]:
    section = section_of(data["spec_08"])
    found: list[str] = []
    for label, text in (
        ("what the page is", "**What the page is.**"),
        ("who may see it", "**Who may see it.**"),
        ("scripts off", "**Works with scripts off.**"),
        ("the stream's ends", "**The stream's ends, said truly.**"),
        ("the refusal", "**the same 404 page, words and status, as a path nothing serves**"),
        ("the address", "`/cases/graph?case=<case id>`"),
        ("the two reads", "the person's rights (`GET /v1/me/rights`, R103's gate: the right to investigate) once each per render"),
        ("the proxy", "through the page service's own proxy"),
        ("no saved views", "the graph lists, links and reads none"),
        ("one retry", "one retry and never a loop"),
        ("decision 9", "It merges only after WS4b"),
        ("the owner's line", "which is his file"),
        ("GG2e2's paragraph", "**The read-only actions and the live Matrix (slice GG2e2).**"),
        ("one call per sort", "one call when a sort is asked, never one for each delta"),
        ("GG2f1a's paragraph", "**Expanding the live graph (slice GG2f1a).**"),
        ("the 500 gate", "previews its size first"),
        ("the stream draws it", "never from the answer's own delta"),
        ("GG2f2's paragraph", "**The cap's third choice and adding many (slice GG2f2).**"),
        ("GG2g4's paragraph", "**The suppression mark and drawn items (slice GG2g4).**"),
        ("GG2g3's paragraph", "**Groups (slice GG2g3).**"),
        ("GG2g2's paragraph", "**Arranging and clearing (slice GG2g2).**"),
        ("GG2g1's paragraph", "**The selection (slice GG2g1).**"),
        ("GG2h2's paragraph", "**Labels and value icons (slice GG2h2).**"),
        ("no icon drawn on the canvas before GG2h1", "**The canvas itself drew no icon until GG2h1**"),
        ("GG2h1's paragraph", "**An item's own picture and the Icons menu (slice GG2h1).**"),
        ("nothing says a hidden picture exists", "nothing on the page says one exists"),
        ("the Icons kept in this browser", "**kept in this browser only**"),
        ("GG2h3's paragraph", "**A person's own same-as decisions (slice GG2h3).**"),
        ("nothing merged in storage", "**Nothing is merged in storage** (rule 6)"),
        ("a hidden end said as nothing more", "said as \"It could not be done.\" and nothing more**"),
        ("GG2f3's paragraph", "**The case past the cap (slice GG2f3).**"),
        ("GG3h's paragraph", "**What is lit (slice GG3h).**"),
        ("GG3i's paragraph", "**Playback (slice GG3i).**"),
        ("no automatic reload", "no automatic reload with scripts off"),
        ("the list never in the page", "never in the page"),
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
    row = next((r for r in data["functions"] if r.get("id") == ROW), None)
    if row is None:
        return [f"the {ROW} row is missing"]
    found: list[str] = []
    ids = [item.strip() for item in str(row.get("scenario", "")).split(",") if item.strip()]
    section_ids = list(rows_of(section_of(data["spec_08"])))
    if ids != ROW_IDS[ROW] or section_ids != EXPECTED_IDS:  # GG2e1's, GG2e2's and GG2f1a's: one row, one page
        found.append(f"the {ROW} row's scenario is {row.get('scenario')!r}, not the section's ids")
    # GG2f2's two pages: a row each, carrying its own ids, with no route until I8.
    for path, (row_id, _, _, _) in GG2F2_PAGES.items():
        own = next((r for r in data["functions"] if r.get("id") == row_id), None)
        if own is None:
            found.append(f"the {row_id} row is missing")
            continue
        own_ids = [item.strip() for item in str(own.get("scenario", "")).split(",") if item.strip()]
        if own_ids != ROW_IDS[row_id]:
            found.append(f"the {row_id} row's scenario is {own.get('scenario')!r}, not {ROW_IDS[row_id]}")
        if str(own.get("slice")) != "GG2f2" or own.get("route") != "":
            found.append(f"the {row_id} row is not GG2f2's, or has a route before I8")
    if str(row.get("slice")) != "GG2e1":
        found.append(f"the {ROW} row's slice is {row.get('slice')!r}, not GG2e1")
    if row.get("route") != "":
        found.append(f"the {ROW} row has the route {row.get('route')!r}: its route stays empty until I8")
    if row.get("name") != ROW_NAME:
        found.append(f"the {ROW} row's name has moved: only its slice and scenario are this slice's to fill")
    return found


def route_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for path in (PATH, *GG2F2_PAGES):
        count = data["routes"].count(path)
        if count != 1:
            found.append(f"the route list holds {path} {count} times, not once")
    return found


def module_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for label, needle in (
        ("its id", f'id: "{ROW}"'),
        ("its path", f'path: "{PATH}"'),
        ("the GOV.UK tree alone", 'trees: ["govuk"]'),
        # GG3d2: the inspector's note forms, and GG4i3: the Match strictness form (scenario RS), post to the page's own path.
        ("GET, and POST for the note forms and the strictness form", 'methods: ["GET", "POST"]'),
    ):
        if needle not in data["page_module"]:
            found.append(f"the page module does not name {label}: {needle!r}")
    if not re.search(r"\bliveGraphPage\b", data["page_list"]):
        found.append("the one table of pages (pageList.ts) does not hold the live graph page")
    for path, (row_id, _, name, methods) in GG2F2_PAGES.items():
        source = data["pages"][path]
        for label, needle in (("its id", f'id: "{row_id}"'), ("its path", f'PATH = "{path}"'), ("the GOV.UK tree alone", 'trees: ["govuk"]'), ("its methods", f"methods: {methods}")):
            if needle not in source:
                found.append(f"the page at {path} does not name {label}: {needle!r}")
        if not re.search(rf"\b{name}\b", data["page_list"]):
            found.append(f"the one table of pages (pageList.ts) does not hold {name}")
    return found


def exception_problems(data: dict[str, Any]) -> list[str]:
    """The parity line is the owner's to apply (O3 (a)): this slice writes none. Once he has, it is his words, `scripts off only`."""
    found: list[str] = []
    for line in data["exceptions"]:
        if line.get("id") == "scripts-off-live-working-set":
            if line.get("scope") != "scripts off only" or "the owner" not in str(line.get("agreed", "")):
                found.append("the live working set's parity line is not the owner's scripts-off line")
    return found


CHECKS = (scenario_problems, prose_problems, citation_problems, function_problems, route_problems, module_problems, exception_problems)


def test_the_real_inputs_have_no_problem() -> None:
    data = inputs()
    for check in CHECKS:
        assert check(data) == [], check.__name__


def test_every_scenario_has_a_page_test_and_back() -> None:
    assert scenario_problems(inputs()) == []
    section = section_of(read(SPEC_08))
    for path in BROWSER_TESTS:
        assert path.is_file(), f"Scenario GW names {path.relative_to(PAGES)}, which is not a file"
        assert path.relative_to(PAGES).as_posix() in section, path.name
    assert "test_govuk_live_graph_scenario.py" in section


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(inputs()) == []


def test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off() -> None:
    assert prose_problems(inputs()) == []


def test_the_working_set_row_carries_the_scenario_and_no_route() -> None:
    assert function_problems(inputs()) == []


def test_the_route_list_holds_the_page_s_path_once() -> None:
    assert route_problems(inputs()) == []


def test_the_page_module_is_the_working_set_rows_at_its_path() -> None:
    assert module_problems(inputs()) == []


def test_the_parity_exceptions_are_left_to_the_owner() -> None:
    assert exception_problems(inputs()) == []


def _replace(key: str, old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        assert old in data[key], f"the plant's anchor {old!r} is not in {key}"
        data[key] = data[key].replace(old, new, 1)

    return plant


def _in_section(old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        section = section_of(data["spec_08"])
        assert old in section, f"the plant's anchor {old!r} is not in Scenario GW"
        data["spec_08"] = data["spec_08"].replace(section, section.replace(old, new, 1), 1)

    return plant


def _row(**changes: Any) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        next(r for r in data["functions"] if r.get("id") == ROW).update(changes)

    return plant


def _without_row(row_id: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        data["spec_08"] = "\n".join(line for line in data["spec_08"].splitlines() if not line.startswith(f"| {row_id} |"))

    return plant


PLANTS: list[tuple[str, Callable[[dict[str, Any]], None], Callable[[dict[str, Any]], list[str]], str]] = [
    ("a scenario row removed", _without_row("GW9"), scenario_problems, "no scenario GW9"),
    ("a page test case with no scenario row", _without_row("GW14"), scenario_problems, "titled GW14"),
    ("a case retitled", _replace("page_test", 'it("GW3: ', 'it("GW33: '), scenario_problems, "titled GW3"),
    ("an actions case retitled", _replace("actions_test", 'it("GW22: ', 'it("GW222: '), scenario_problems, "titled GW22"),
    ("an expansion case retitled", _replace("expand_test", 'test("GW30: ', 'test("GW300: '), scenario_problems, "titled GW30"),
    ("a GG2g1 case retitled", _replace("select_spec", 'test("GW66: ', 'test("GW660: '), scenario_problems, "titled GW66"),
    ("a GG2g2 case retitled", _replace("arrange_spec", 'test("GW77: ', 'test("GW770: '), scenario_problems, "titled GW77"),
    ("a GG2g3 case retitled", _replace("groups_spec", 'test("GW83: ', 'test("GW830: '), scenario_problems, "titled GW83"),
    ("a GG2g4 case retitled", _replace("suppress_spec", 'test("GW90: ', 'test("GW900: '), scenario_problems, "titled GW90"),
    ("a GG2h1 browser case retitled", _replace("picture_spec", 'test("GW152: ', 'test("GW1520: '), scenario_problems, "titled GW152"),
    ("a GG2h3 case retitled", _replace("resolve_spec", 'test("GW163: ', 'test("GW1630: '), scenario_problems, "titled GW163"),
    ("GG2h3's hidden-end sentence left out", _in_section("said as \"It could not be done.\" and nothing more**", "said in words**"), prose_problems, "a hidden end said as nothing more"),
    ("an F02 playback case retitled", _replace("play_spec", 'test("GW171: ', 'test("GW1710: '), scenario_problems, "titled GW171"),
    ("a GG2h1 fixture case retitled", _replace("picture_test", 'it("GW159: ', 'it("GW1590: '), scenario_problems, "titled GW159"),
    ("GG2h1's paragraph left out", _in_section("**An item's own picture and the Icons menu (slice GG2h1).**", "**Pictures.**"), prose_problems, "GG2h1's paragraph"),
    ("the hidden picture's sentence left out", _in_section("nothing on the page says one exists", "nothing is drawn"), prose_problems, "nothing says a hidden picture exists"),
    ("a batch case retitled", _replace("batch_test", 'it("GW45: ', 'it("GW450: '), scenario_problems, "titled GW45"),
    ("an add case retitled", _replace("add_test", 'it("GW55: ', 'it("GW550: '), scenario_problems, "titled GW55"),
    ("the batch row without its ids", lambda d: next(r for r in d["functions"] if r.get("id") == "working-set-batch").update(scenario="GW42"), function_problems, "working-set-batch row's scenario"),
    ("the add page's path listed twice", lambda d: d["routes"].append("/cases/graph/add"), route_problems, "/cases/graph/add 2 times"),
    ("the batch page for both trees", lambda d: d["pages"].update({"/cases/graph/batch": d["pages"]["/cases/graph/batch"].replace('trees: ["govuk"]', 'trees: ["default", "govuk"]')}), module_problems, "GOV.UK tree alone"),
    ("GG2f1a's paragraph left out", _in_section("**Expanding the live graph (slice GG2f1a).**", "**Expanding.**"), prose_problems, "GG2f1a's paragraph"),
    ("GG2e2's paragraph left out", _in_section("**The read-only actions and the live Matrix (slice GG2e2).**", "**Actions.**"), prose_problems, "GG2e2's paragraph"),
    ("the refusal left out", _in_section("**the same 404 page, words and status, as a path nothing serves**", "a refusal"), prose_problems, "the refusal"),
    ("the stream's ends left out", _in_section("**The stream's ends, said truly.**", "**The stream.**"), prose_problems, "the stream's ends"),
    ("words a source does not hold", _in_section('"drop the out-of-order delta"', '"apply the out-of-order delta"'), citation_problems, "does not hold"),
    ("the row without its scenario", _row(scenario=""), function_problems, "scenario"),
    ("the row of another slice", _row(slice="GG2"), function_problems, "not GG2e1"),
    ("the row routed before I8", _row(route=PATH), function_problems, "stays empty"),
    ("the page's path listed twice", lambda d: d["routes"].append(PATH), route_problems, "not once"),
    ("the page at another path", _replace("page_module", f'path: "{PATH}"', 'path: "/graph"'), module_problems, "its path"),
    ("the page for both trees", _replace("page_module", 'trees: ["govuk"]', 'trees: ["default", "govuk"]'), module_problems, "GOV.UK tree alone"),
    ("the page left out of the table", lambda d: d.update(page_list=d["page_list"].replace("liveGraphPage", "other")), module_problems, "does not hold"),
    (
        "a parity line written that is not the owner's",
        lambda d: d["exceptions"].append({"id": "scripts-off-live-working-set", "reason": "r", "scope": "whole function", "agreed": "the builder"}),
        exception_problems,
        "not the owner's",
    ),
]


@pytest.mark.parametrize(("label", "plant", "check", "expected"), PLANTS, ids=[p[0] for p in PLANTS])
def test_the_check_fails_for_each_planted_fault(
    label: str, plant: Callable[[dict[str, Any]], None], check: Callable[[dict[str, Any]], list[str]], expected: str
) -> None:
    data = inputs()
    assert check(data) == []
    plant(data)
    found = check(data)
    assert found, f"{label}: the check found nothing"
    assert any(expected in message for message in found), (label, found)
