"""Scenario BD: a case's drawing boards and one board's drawn items and links as tables on the GOV.UK tree (slice GG4a), and making,
sharing and deleting a board as scripts-off forms (slice GG4c, BD18 onward), drawing on a board by form (slice GG4d, BD32 to BD47), and a board drawn as a picture above its
tables (slice GG4e1, BD48 onward); ADR-143 C6 and decisions 3 to 5; ADR-152 decisions 1, 4, 5, 6, 7, 8 and 12; the owner's rulings of 25 November 2026 on GG4a's draft (every proposal (a), and, for question 2, his exception (b): GG4a starts
before GG3, since a board draws without Sigma) and of 26 November 2026 on GG4c's (every proposal (a); no unshare route); GG4d's every proposal (a) (the away round's instructions on
the owner's word D295, 28 November 2026).

**There is no React-first proof** (decision 12 asks for one only "where one exists"): the React boards are a place of buttons and a
drawing surface, and the `drawing-boards` row has no journey. The scenario is written first, from those screens, the Conduit's own routes
and the ADR's text, and the page tests (`apps/pages/test/govuk/boards.test.ts` for BD1 to BD17, `boards-write.test.ts` for BD18 to BD31,
`boards-draw.test.ts` for BD32 to BD47, `board-picture.test.ts` for BD48 to BD55, `boards-matches.test.ts` for BD56 to BD70, `boards-pictures.test.ts` for BD71 to BD85, `boards-promote.test.ts` for BD86 to BD101, `board-module.test.ts` for BD102 to BD115, with the browser's half in `apps/pages/test/csp/board-picture.spec.ts`) are the proof.

This file holds the document, the page test, the `drawing-boards` row, the route list, the page module and the field census in step:

* a scenario with no page test, or a page test with no scenario     -> `test_every_scenario_has_a_page_test_and_back`
* a row whose cited words are not in the file it cites               -> `test_every_row_cites_words_that_are_in_the_source`
* a scenario that does not say what the page shows, who may see it,
  that it works with scripts off, or what it leaves out             -> `test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off`
* the row without its scenario ids, given a route while the function
  is incomplete                                                      -> `test_the_boards_row_carries_the_scenario_and_no_route`
* the page's path not in the route list, or listed twice             -> `test_the_route_list_holds_the_page_once`
* the page module not the row's, at the path, for the GOV.UK tree
  alone, answering GET and POST alone, or not in the one table       -> `test_the_page_module_is_the_boards_rows_at_its_path`
* a write route whose rights, case gate, creator check or body
  refusal is no longer what the fixture Conduit copies (the drawing
  routes too: the board routes ask the board's creator, the item routes
  never do), an unshare
  route, a form passed through to the Conduit, the owner's words
  changed in the page or missing from the scenario                   -> `test_the_writes_are_the_routes_and_the_owners_words`
* a field of the routes' models neither drawn by the page nor named
  as left out, a name for no field, the page's never-sent or
  may-be-absent lists not the models' own                            -> `test_the_field_census_is_the_models_fields`
* a closed field's values not the models' own                        -> `test_the_page_allows_exactly_the_models_values`
* the checked fields not the scenario's "Checked, not drawn" sentence -> `test_the_field_census_is_the_models_fields`
* what the drawing forms read of the board's answer not the
  scenario's "Read by drawing, by field name" sentence, the reader's
  own items no longer compared by the two ids, or the ceiling read    -> `test_drawing_reads_what_the_scenario_says_and_never_the_ceiling`
* the layout left out again, the picture's surface not the React
  board's, its words, limit or grid changed, the partial given an
  inline style, an id or a tab stop, drawn below the tables, a drawn
  class off the drawn colour, the policy spec gone                   -> `test_the_picture_is_drawn_from_the_layout_as_the_scenario_says`
* a drawn item's source said until GG4b: either source field not left
  out, a table with a column for it, the words for a missing note, or
  a scenario that does not say why                                    -> `test_no_source_is_drawn_until_gg4b`

The models are read from their source by `ast` (the classes' annotated fields; `exclude=True` for a field never on the wire; and the keys a
`model_serializer` pops when unset, for a field that may be absent), so a field added to a route's model fails this test until the page
draws it or the scenario names it as left out.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path, and plants every fault in an
in-memory copy of what it read; it never writes into the repository. The files, from the repository's root:
`OspreyFlow_Build/spec/{08_ACCEPTANCE_SCENARIOS,03_CONDUIT_MIDDLEWARE,06_DECISIONS}.md`, and under `OspreyFlow_Core`:
`apps/pages/FUNCTIONS.yaml`, `apps/pages/tree-govuk/routes.yaml`, `apps/pages/test/govuk/boards.test.ts`,
`apps/pages/test/govuk/boards-write.test.ts`, `apps/pages/test/govuk/boards-draw.test.ts`, `apps/pages/test/govuk/keyboard/boards.spec.ts`,
`apps/pages/test/govuk/scripts-off/boards.spec.ts`,
`apps/pages/server/{boards,boardsDraw,pageList,pages,conduit}.ts`, `apps/pages/server/views/{boardsWords,notFoundWords}.ts`,
`apps/pages/tree-govuk/boards.njk`,
`services/api/{app,boards}.py`, `services/api/working_set/models.py`, `packages/schemas/{boards,domain}.py`, `packages/ontology/handling.py`,
`packages/glass-shared/src/canvas/capSentence.ts` (the cap sentence, moved there from `ViewOverCapDialog.tsx` by GG2f1a),
`apps/workspace/src/boards/{BoardsPlace,BoardEditor}.tsx`, and for the picture `apps/pages/test/govuk/board-picture.test.ts`,
`apps/pages/test/csp/{board-picture.spec,playwright.config}.ts`, `apps/pages/server/views/boardPicture.ts`,
`apps/pages/tree-govuk/{boards,board-picture}.njk`, `packages/design/primitives.css` and `apps/pages/scripts/assets.mjs`. (A row's
citation of the deleted React workspace is a record and is not read: 0.7.5 slice D3.)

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
PAGE_TEST = PAGES / "test" / "govuk" / "boards.test.ts"
WRITE_TEST = PAGES / "test" / "govuk" / "boards-write.test.ts"
DRAW_TEST = PAGES / "test" / "govuk" / "boards-draw.test.ts"
MATCHES_TEST = PAGES / "test" / "govuk" / "boards-matches.test.ts"
PICTURES_TEST = PAGES / "test" / "govuk" / "boards-pictures.test.ts"
PROMOTE_TEST = PAGES / "test" / "govuk" / "boards-promote.test.ts"
PROMOTIONS = CORE / "packages" / "schemas" / "promotions.py"
RIGHTS = CORE / "packages" / "schemas" / "rights.py"
APP = CORE / "services" / "api" / "app.py"
KEYBOARD_TEST = PAGES / "test" / "govuk" / "keyboard" / "boards.spec.ts"
SCRIPTS_OFF_TEST = PAGES / "test" / "govuk" / "scripts-off" / "boards.spec.ts"
PICTURE_TEST = PAGES / "test" / "govuk" / "board-picture.test.ts"
#: GG4e2: the board module, moving and the link handle (its keyboard cases are `keyboard/board-module.spec.ts`).
MODULE_TEST = PAGES / "test" / "govuk" / "board-module.test.ts"
#: The picture's files (slice GG4e1), by the name `inputs` gives each. One not there is read as empty, so the check says what is
#: missing of it.
PICTURE_FILES: dict[str, Path] = {
    "picture_test": PICTURE_TEST,
    "module_test": MODULE_TEST,
    "policy_spec": PAGES / "test" / "csp" / "board-picture.spec.ts",
    "policy_config": PAGES / "test" / "csp" / "playwright.config.ts",
    "picture_module": PAGES / "server" / "views" / "boardPicture.ts",
    # 0.7.5 batch 3 (slices M1 to M6): the boards page's templates are in `views/`; the board itself, which includes the picture, is
    # `views/boards/board.njk`.
    "template": PAGES / "views" / "boards" / "board.njk",
    "partial": PAGES / "views" / "board-picture.njk",
    "sheet": CORE / "packages" / "design" / "primitives.css",
    "assets_build": PAGES / "scripts" / "assets.mjs",
    "boards_service": CORE / "services" / "api" / "boards.py",
}
PAGE_MODULE = PAGES / "server" / "boards.ts"
DRAW_MODULE = PAGES / "server" / "boardsDraw.ts"
WORDS = PAGES / "server" / "views" / "boardsWords.ts"
#: The boards page's templates (0.7.5 batch 3, slices M1 to M6): the shell, each part it includes, the new-board form, and the
#: promotion sheet still in `tree-govuk/` (the pack's checkboxes take no `disabled`). Read as one text, the shell first.
TEMPLATES: tuple[Path, ...] = (
    PAGES / "views" / "boards.njk",
    PAGES / "views" / "boards" / "list.njk",
    PAGES / "views" / "boards" / "board.njk",
    PAGES / "views" / "boards" / "forms.njk",
    PAGES / "views" / "boards" / "pages.njk",
    PAGES / "views" / "boards-new.njk",
    PAGES / "tree-govuk" / "boards" / "promote.njk",
)
TEMPLATE = TEMPLATES[0]
PAGE_LIST = PAGES / "server" / "pageList.ts"
BOARDS = CORE / "packages" / "schemas" / "boards.py"
DOMAIN = CORE / "packages" / "schemas" / "domain.py"
WORKING_SET = CORE / "services" / "api" / "working_set" / "models.py"

#: Each closed field's allowed values: the page's list (in `boardsWords.ts`) and where the model's own are defined (an enum's members'
#: values, or a `Literal` alias), so a value added to a model fails here and never reaches a reader's page as "could not be read".
VALUES: dict[str, tuple[str, Path, str]] = {
    "STARTS": ("BoardStart", BOARDS, "literal"),
    "STATES": ("ProvenanceState", DOMAIN, "enum"),
    "OPTIONS": ("LimitOption", WORKING_SET, "literal"),
    # A field's own `Literal` (`Class.field`), not an alias: found missing by the review of 25 November.
    "BASES": ("Edge.basis", DOMAIN, "field"),
    "CAP_KINDS": ("LimitExceeded.cap_kind", WORKING_SET, "field"),
    "CLASSES": ("DrawnAssertion.provenance_class", DOMAIN, "field"),
}

SECTION = "## Scenario BD"
ID = re.compile(r"^BD\d+$")
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(BD\d+): """)
PATH = "/cases/boards"
EXPECTED_IDS = [f"BD{n}" for n in range(1, 116)]


def _test_file(row_id: str) -> str:
    n = int(row_id[2:])
    if n <= 31:
        return "boards.test.ts" if n <= 17 else "boards-write.test.ts"
    if n >= 102:
        return "board-module.test.ts"
    if n <= 47:
        return "boards-draw.test.ts"
    if n <= 55:
        return "board-picture.test.ts"
    if n <= 70:
        return "boards-matches.test.ts"
    return "boards-pictures.test.ts" if n <= 85 else "boards-promote.test.ts"


#: Which page test proves each row: GG4a's rows in its file, GG4c's (the writes) in theirs, GG4d's (drawing) in theirs, GG4e1's (the picture) in theirs.
TEST_FILES: dict[str, str] = {row_id: _test_file(row_id) for row_id in EXPECTED_IDS}
ROW = "drawing-boards"
ROW_NAME = "Drawing boards (and a watch or alert drawn from them)"

#: Each model the page reads, and the file it is defined in.
MODELS: dict[str, Path] = {
    "Board": BOARDS,
    "BoardOpened": BOARDS,
    "Node": DOMAIN,
    "Edge": DOMAIN,
    "Provenance": DOMAIN,
    "DrawnAssertion": DOMAIN,
    "Grading": DOMAIN,
    "Handling": DOMAIN,
    "LimitExceeded": WORKING_SET,
    # Slice GG4f1: the matches, the drawn watches and the person's own id (`MATCH_CENSUS` in `boardsWords.ts`).
    "MatchSuggestions": BOARDS,
    "MatchSuggestion": BOARDS,
    "DrawnWatch": BOARDS,
    "MeResponse": RIGHTS,
    # Slice GG4f3: the promotion sheet and the board's promotions (`PROMOTION_CENSUS` in `boardsWords.ts`).
    "PromotionSheet": PROMOTIONS,
    "SheetItem": PROMOTIONS,
    "PromotionCheck": PROMOTIONS,
    "Promotion": PROMOTIONS,
    "LeftOut": PROMOTIONS,
}

#: What each behaviour of the page is, by id: a behaviour with no scenario is one nobody will build or test.
BRIEF: dict[str, tuple[str, ...]] = {
    "the boards as a table in the Conduit's order, each name a link, the route's count": ("BD1",),
    "no board: a sentence, never an empty table": ("BD2",),
    "one board: drawn items, loaded items, links": ("BD3", "BD4"),
    "every refusal: one 404": ("BD5",),
    "the withdrawn count, the creator's alone, above zero": ("BD6",),
    "an item hidden by its marking: nowhere": ("BD7",),
    "past the cap: the three options in words": ("BD8",),
    "one read per render, as the person, no write": ("BD9",),
    "a failed read, an ended session": ("BD10",),
    "the strict reader": ("BD11",),
    "the field census": ("BD12",),
    "an empty board said in words": ("BD13",),
    "structure and keyboard": ("BD14",),
    "scripts off": ("BD15",),
    "the trees, the lists and the words": ("BD16",),
    "each check red against the real page with one thing changed": ("BD17",),
    "the new board, offered on both rights": ("BD18",),
    "a blank board made: one post, then 303": ("BD19",),
    "a wrong name: the error summary, the words kept, nothing sent": ("BD20",),
    "a refusal for the right or the level, in the page's words": ("BD21",),
    "a share, told it cannot be undone": ("BD22",),
    "share and delete only on may_draw; a non-creator: a missing board": ("BD23",),
    "a delete asked first, then the banner once": ("BD24",),
    "the anti-forgery token": ("BD25",),
    "a failed write and an ended session": ("BD26",),
    "one call per write, so one audit row": ("BD27",),
    "the writes by keyboard": ("BD28",),
    "the writes with scripts off": ("BD29",),
    "the fixture refuses a write as the route does": ("BD30",),
    "each write check red against the real page with one thing changed": ("BD31",),
    "drawing offered on may_draw alone; the reader's own items by the React rule": ("BD32",),
    "an item's type, then its form, from the board's own lists": ("BD33",),
    "an item added: one post, then 303, the banner once": ("BD34",),
    "a new item's place: the first free one": ("BD35",),
    "the page's own checks before anything is sent": ("BD36",),
    "each refusal in the page's own sentence": ("BD37",),
    "a link drawn by form": ("BD38",),
    "an item changed: only what changed, never a lower marking": ("BD39",),
    "an item withdrawn after asking, the banner naming what went": ("BD40",),
    "another's board or item: a missing board": ("BD41",),
    "drawing's anti-forgery token": ("BD42",),
    "a failed drawing write": ("BD43",),
    "one call per drawing write": ("BD44",),
    "drawing by keyboard and with scripts off": ("BD45",),
    "the fixture refuses drawing as the routes do": ("BD46",),
    "each drawing check red with one thing changed": ("BD47",),
    "the picture: items at their places, links as lines, drawn ones dashed by class": ("BD48",),
    "the picture holds only what the route sent this reader": ("BD49",),
    "the picture's labels as escaped text, no internal id": ("BD50",),
    "no inline style, every colour by class on a token, under the page's policy": ("BD51",),
    "unplaced references on a grid, nothing written": ("BD52",),
    "past 500 items: a sentence, no picture, the tables whole": ("BD53",),
    "the picture with scripts off, its name, no tab stop": ("BD54",),
    "each picture check red against the real page with one thing changed": ("BD55",),
    "a suggestion said with its tag, the loaded item by its name alone": ("BD56",),
    "more than are shown, said": ("BD57",),
    "no suggestion, said": ("BD58",),
    "Same, asked first, one post": ("BD59",),
    "Not the same, a boolean": ("BD60",),
    "the decisions on may_draw alone": ("BD61",),
    "a decision by hand: a missing board": ("BD62",),
    "a decision's marking refused in words": ("BD63",),
    "a decision's anti-forgery token": ("BD64",),
    "the watched column, the owner by the reader's own id": ("BD65",),
    "one read of each per render; a part that fails says so": ("BD66",),
    "the matches' strict reader and census": ("BD67",),
    "the decisions by keyboard and with scripts off": ("BD68",),
    "the fixture refuses the matches as the routes do": ("BD69",),
    "each match check red with one thing changed": ("BD70",),
    "the pictures shown through the forwarder, by node": ("BD71",),
    "no picture: no sign of one": ("BD72",),
    "an upload: one PUT of the bytes raw": ("BD73",),
    "the upload's anti-forgery token first": ("BD74",),
    "the page's own checks before an upload or a choice": ("BD75",),
    "the route's upload refusals in words": ("BD76",),
    "a choice of the board's own image Documents": ("BD77",),
    "another's board or item: a missing board": ("BD78",),
    "no picture read on the server": ("BD79",),
    "the pictures' strict reader": ("BD80",),
    "the Conduit client's raw body": ("BD81",),
    "the pictures by keyboard and with scripts off": ("BD82",),
    "the fixture refuses the pictures as the routes do": ("BD83",),
    "a failed picture write": ("BD84",),
    "each picture check red with one thing changed": ("BD85",),
    "Promote offered on may_promote alone": ("BD86",),
    "the sheet: ticks, problems, what follows, the checks": ("BD87",),
    "a promotion: one post of the ticked ids": ("BD88",),
    "sent for review, by the answer's status": ("BD89",),
    "what was left out, every one": ("BD90",),
    "a refused sheet: the route's words, no button": ("BD91",),
    "a failed check on the post: the route's words, the ticks kept": ("BD92",),
    "the warnings, and a Same going": ("BD93",),
    "more than 500 said before sending": ("BD94",),
    "the board's promotions, with no name or command": ("BD95",),
    "the deployment's highest marking never named": ("BD96",),
    "another's sheet, or a level too low: a missing board": ("BD97",),
    "promotion's anti-forgery token and strict reader": ("BD98",),
    "the sheet by keyboard and with scripts off": ("BD99",),
    "the fixture refuses promotion as the routes do": ("BD100",),
    "each promotion check red with one thing changed": ("BD101",),
    # GG4e2's table (BD56 to BD69 when it was built; renumbered after BRD1's in the GRAPH bundle).
    "1 move by the arrow keys, one PUT after the pause": ("BD102",),
    "2 move by pointer, sent on drop": ("BD103",),
    "3 the PUT's body, that item alone": ("BD104",),
    "4 a refused or failed move put back and said": ("BD105",),
    "5 one PUT in flight, the last move stored": ("BD106",),
    "6 no token: refused by the page service": ("BD107",),
    "7 the handle opens the link form, both ends filled": ("BD108",),
    "8 not the creator: no handle, no move, no stop": ("BD109",),
    "9 scripts off unchanged": ("BD110",),
    "10 no inline style": ("BD111",),
    "11 a creator now a Viewer": ("BD112",),
    "12 I7's coverage": ("BD113",),
    "13 the not-yet-offered list": ("BD114",),
    "14 no internal id": ("BD115",),
}

#: The words the owner ruled for the writes (26 November 2026): each in the page's words module and in the scenario. "New whiteboard"
#: was "New drawing board" until the owner's R50 (3 December 2026): the boards are "Whiteboards", and the glossary replaces the old word.
RULED_WORDS = (
    "New whiteboard",
    "Share with the case",
    "You cannot make boards in this case",
    "Delete this board?",
    "What was drawn on it stays in the case.",
    "The board was deleted. What was drawn on it stays in the case.",
)
#: The words of drawing (slice GG4d, every proposal (a)): each in the page's words module and in the scenario.
DRAWING_WORDS = (
    "Draw on this board",
    "Links and pictures drawn to it are withdrawn with it. Nothing is deleted.",
    "The board could not take that. Nothing was changed.",
    "above the highest marking this deployment holds",
    "You cannot draw on this board",
    "added to the board, with a watch for it.",
    "That type is not in this case's model",
    "You cannot mark it higher than your own clearance",
    # The watches and the matches (slice GG4f1).
    "Suggested, not yet decided",
    # 0.7.5 batch 3, REQ-055: what a loaded item is, and that each is a suggestion.
    "More drawn items may match than are shown here.",
    "No drawn item on this board looks like an item already in the case's data.",
    "Yes: you are alerted when a load looks like it",
    "Nothing is merged and neither item is changed.",
    # The pictures (slice GG4f2).
    "Picture added to",
    "That file is larger than the upload limit.",
    "No pictures on this board to choose from.",
    "It is marked at least as the picture already is.",
    "Pictures cannot be stored here.",
    # Promotion (slice GG4f3); the deployment's highest marking named nowhere (the owner's ruling on GG4f3's question 8b).
    "above the highest marking this deployment holds",
    "Goes with its items",
    "Nothing has been promoted from this board yet.",
    "You can promote up to 500 items at once. Untick some and promote the rest after.",
    "A Same that goes into the dataset is read by every case that reads it.",
)
#: The write routes, each with whether it asks `own_board` (the board's creator): what the fixture's order of refusals copies.
WRITE_ROUTES: dict[str, bool] = {"make_board": False, "share_board": True, "delete_board": True}
#: The drawing routes (slice GG4d): the board routes ask the board's creator first; the item routes never do (`_own_item` asks the
#: item's author), which is the order the fixture copies. Each body model forbids a field it has not, as the fixture refuses one.
DRAW_ROUTES: dict[str, bool] = {"declare_drawn_item": True, "draw_link": True, "edit_drawn_item": False, "withdraw_drawn_item": False}
DRAW_MODELS = ("_Asserted", "DrawnItemEdit")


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
        if not line.startswith("| BD"):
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


CENSUS_LINE = re.compile(r"^\s*(\w+): \{ drawn: \[([^\]]*)\], checked: \[([^\]]*)\], left: \[([^\]]*)\] \},?$", re.MULTILINE)
NOT_SENT = re.compile(r"export const NOT_SENT[^=]*= \[([^\]]*)\]")


def names(listed: str) -> list[str]:
    return re.findall(r'"([^"]+)"', listed)


def census_of(words: str) -> dict[str, tuple[list[str], list[str], list[str]]]:
    """`{model: (drawn, checked, left out)}` as the page's words module declares them (`CENSUS` in `boardsWords.ts`, and the matches'
    `MATCH_CENSUS`, slice GG4f1)."""
    out: dict[str, tuple[list[str], list[str], list[str]]] = {}
    for name in ("CENSUS", "MATCH_CENSUS", "PROMOTION_CENSUS"):
        block = re.search(rf"export const {name} = \{{(.*?)\n\}} as const;", words, flags=re.DOTALL)
        if block is not None:
            out |= {m.group(1): (names(m.group(2)), names(m.group(3)), names(m.group(4))) for m in CENSUS_LINE.finditer(block.group(1))}
    return out


def checked_sentence(section: str) -> dict[str, list[str]]:
    """`{model: [field, ...]}` from the scenario's "Checked, not drawn" paragraph: each `of `Model`, `field` (why)` clause."""
    para = next((p for p in section.split("\n\n") if p.startswith("**Checked, not drawn, by field name.**")), "")
    body = para.split(":", 1)[1] if ":" in para else ""
    body = re.sub(r"\([^)]*\)", "", body)
    out: dict[str, list[str]] = {}
    for clause in body.split(";"):
        head = re.match(r"\s*of `(\w+)`, (.*)", clause, flags=re.DOTALL)
        if head:
            out[head.group(1)] = re.findall(r"`(\w+)`", head.group(2))
    return out


def left_out_sentence(section: str) -> dict[str, list[str]]:
    """`{model: [field, ...]}` from the scenario's "Left out, by field name" paragraph: each `Of `Model`:` part, its backticked fields."""
    para = next((p for p in section.split("\n\n") if p.startswith("**Left out, by field name.**")), "")
    # The clause after the last model ("Every other field ...") names what is drawn, not what is left out.
    para = para.split("Every other field")[0]
    out: dict[str, list[str]] = {}
    for part in re.split(r"(?=Of `)", para):
        head = re.match(r"Of `(\w+)`: (.*)", part, flags=re.DOTALL)
        if head:
            # The backticked names at the head of each clause (`a` (why), `b` (why)): a clause's parenthesis may itself hold none.
            body = re.sub(r"\([^)]*\)", "", head.group(2))
            out[head.group(1)] = re.findall(r"`(\w+)`", body)
    return out


MAY_BE_ABSENT = re.compile(r"export const MAY_BE_ABSENT[^=]*= \[([^\]]*)\]")


def popped_fields(source: str, name: str) -> set[str]:
    """The keys the class `name`'s own `model_serializer` pops from what it sends when they are unset (`data.pop("drawn", None)`):
    fields that may be absent from a body."""
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.ClassDef) and node.name == name:
            out: set[str] = set()
            for item in node.body:
                if isinstance(item, ast.FunctionDef) and any(
                    (isinstance(d, ast.Call) and getattr(d.func, "id", None) == "model_serializer") or getattr(d, "id", None) == "model_serializer"
                    for d in item.decorator_list
                ):
                    for call in ast.walk(item):
                        if (
                            isinstance(call, ast.Call)
                            and isinstance(call.func, ast.Attribute)
                            and call.func.attr == "pop"
                            and call.args
                            and isinstance(call.args[0], ast.Constant)
                        ):
                            out.add(call.args[0].value)
            return out
    return set()


def inputs() -> dict[str, Any]:
    """Everything `problems` reads, as text or parsed data: a plant changes one entry."""
    return {
        **{name: read(path) if path.is_file() else "" for name, path in PICTURE_FILES.items()},
        "spec_08": read(SPEC_08),
        "functions": yaml.safe_load(read(FUNCTIONS))["functions"],
        "routes": tree_parity.govuk_tree_routes(),
        "page_test": read(PAGE_TEST),
        "write_test": read(WRITE_TEST),
        "draw_test": read(DRAW_TEST) if DRAW_TEST.is_file() else "",
        "matches_test": read(MATCHES_TEST) if MATCHES_TEST.is_file() else "",
        "pictures_test": read(PICTURES_TEST) if PICTURES_TEST.is_file() else "",
        "promote_test": read(PROMOTE_TEST) if PROMOTE_TEST.is_file() else "",
        "draw_module": read(DRAW_MODULE) if DRAW_MODULE.is_file() else "",
        "app": read(APP),
        "page_module": read(PAGE_MODULE),
        "page_list": read(PAGE_LIST),
        "words": read(WORDS),
        "template": "\n".join(read(path) for path in TEMPLATES),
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
        return ["the scenario BD section has no table row"]
    for row_id, cells in rows.items():
        if not ID.match(row_id):
            found.append(f"{row_id} is not an id of the form BD<number>")
        behaviour, read_from, page_test, tree = cells
        if not behaviour:
            found.append(f"{row_id} says no behaviour")
        if tree != "GOV.UK":
            found.append(f"{row_id} runs on {tree!r}: the boards page is the GOV.UK tree's")
        if not read_from:
            found.append(f"{row_id} says nothing of what it was read from")
        wanted = TEST_FILES.get(row_id, "boards-write.test.ts")
        if f"`{wanted}`" not in page_test:
            found.append(f"{row_id} names no page test: {wanted}")
    if list(rows) != EXPECTED_IDS:
        found.append(f"the scenario's ids are {list(rows)}, not {EXPECTED_IDS}")
    for behaviour, ids in BRIEF.items():
        for row_id in ids:
            if row_id not in rows:
                found.append(f"the behaviour {behaviour!r} has no scenario {row_id}")
    for key, name in (("page_test", "boards.test.ts"), ("write_test", "boards-write.test.ts"), ("draw_test", "boards-draw.test.ts"), ("picture_test", "board-picture.test.ts"), ("matches_test", "boards-matches.test.ts"), ("pictures_test", "boards-pictures.test.ts"), ("promote_test", "boards-promote.test.ts"), ("module_test", "board-module.test.ts")):
        titled = set(TITLE.findall(data[key]))
        proved = {r for r in rows if TEST_FILES.get(r) == name}
        for row_id in sorted(proved - titled):
            found.append(f"{row_id} names {name} but no case of it is titled {row_id}")
        for row_id in sorted(titled - proved):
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
        ("no 'not shared' sentence", "never a sentence that the board is not shared with them"),
        ("the hidden item", "absent from every table and every count, with no gap"),
        ("the withdrawn count", "which it does to the board's creator alone"),
        ("the writes", "It writes three things and no others"),
        ("post, then a redirect", "post, then `303` to a `GET`"),
        ("no unshare", "there is no unshare route, and none is asked for here"),
        ("nothing passed through", "the form's fields are never passed through"),
        ("no maker named", "names who made a board"),
        ("no source on a write's page", "none shows a drawn item's source or a document's identifier"),
        ("the Default tree", "answers `/cases/boards` as a path nothing serves"),
        ("the filtering rule", "filters nothing after the answer comes"),
        ("the route's own count", "never one the page makes"),
        ("the owner's exception", "his exception (b): GG4a starts now, before GG3"),
        ("drawing", "**Drawing on a board**"),
        ("whose item it is", "two ids the route sent and the page compares, never shows"),
        ("ids never in text", "an id travels only in a link's query, a hidden field or an option's value, never in text"),
        ("no source document or note", "No source document is offered and no source note is shown"),
        ("the deployment's highest marking", "the deployment's highest marking is never named"),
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
    if ids != EXPECTED_IDS or ids != list(rows_of(section_of(data["spec_08"]))):
        found.append(f"the {ROW} row's scenario is {row['scenario']!r}, not the section's ids")
    if row["route"] != "":
        found.append(f"the {ROW} row has the route {row['route']!r}: the function is not complete, so its route stays empty")
    if row["status"] != "planned":
        found.append(f"the {ROW} row's status is {row['status']!r}, not planned")
    if row["name"] != ROW_NAME or row["slice"] != "GG4":
        found.append(f"the {ROW} row's name or slice has moved: only its scenario is this slice's to fill")
    # A row carries a route once its function is complete, and that route is a path of the GOV.UK route list. Which rows are
    # complete is each page's own test's to hold, so a row that closes edits nothing here (slice GS3 closed `studio-releases`;
    # this check had named the routed rows).
    listed = data.get("routes")
    for routed_row in data["functions"]:
        # `/` is the service's own route, never in the list (`routes.yaml`): the frame's Home rows (HM1, NY1) carry it.
        if routed_row.get("route") and routed_row["route"] != "/" and listed is not None and routed_row["route"] not in listed:
            found.append(f"the row {routed_row['id']} has the route {routed_row['route']!r}, which is not in the route list (I8)")
    if not any(r.get("id") == "help" and r.get("route") == "/help" for r in data["functions"]):
        found.append("the help row does not carry the route /help")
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
        ("GET and POST alone", 'methods: ["GET", "POST"]'),
    ):
        if needle not in text:
            found.append(f"the page module does not name {label}: {needle!r}")
    if not re.search(r"\bboardsPage\b", data["page_list"]):
        found.append("the one table of pages (pageList.ts) does not hold the boards page")
    return found


def census_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    census = census_of(data["words"])
    sentence = left_out_sentence(section_of(data["spec_08"]))
    checks = checked_sentence(section_of(data["spec_08"]))
    not_sent_block = NOT_SENT.search(data["words"])
    not_sent = set(names(not_sent_block.group(1))) if not_sent_block else None
    absent_block = MAY_BE_ABSENT.search(data["words"])
    may_be_absent = set(names(absent_block.group(1))) if absent_block else None
    if not_sent is None:
        found.append("boardsWords.ts declares no NOT_SENT list")
    if may_be_absent is None:
        found.append("boardsWords.ts declares no MAY_BE_ABSENT list")
    all_excluded: set[str] = set()
    all_popped: set[str] = set()
    for model, source in data["models"].items():
        parsed = model_fields(source, model)
        if parsed is None:
            found.append(f"the model {model} is not in its source")
            continue
        fields, excluded = parsed
        all_excluded |= {f"{model}.{field}" for field in excluded}
        all_popped |= {f"{model}.{field}" for field in popped_fields(source, model) & set(fields)}
        if model not in census:
            found.append(f"the page's census has no line for {model}")
            continue
        drawn, checked, left = census[model]
        for field in sorted(set(fields) - set(drawn) - set(checked) - set(left)):
            found.append(f"{model}.{field} is neither drawn nor checked by the page nor named as left out")
        for field in sorted((set(drawn) | set(checked) | set(left)) - set(fields)):
            found.append(f"the census names {model}.{field}, which the model does not have")
        for field in sorted((set(drawn) & set(left)) | (set(drawn) & set(checked)) | (set(checked) & set(left))):
            found.append(f"the census has {model}.{field} in two of its lists")
        if sorted(checks.get(model, [])) != sorted(checked):
            found.append(f"the scenario's checked sentence names {checks.get(model, [])} of {model}, the page checks {checked}")
        if sorted(sentence.get(model, [])) != sorted(left):
            found.append(
                f"the scenario's left-out sentence names {sentence.get(model, [])} of {model}, the page leaves out {left}"
            )
    if not_sent is not None and not_sent != all_excluded:
        found.append(f"NOT_SENT is {sorted(not_sent)}, but the fields never on the wire are {sorted(all_excluded)}")
    if may_be_absent is not None and may_be_absent != all_popped:
        found.append(f"MAY_BE_ABSENT is {sorted(may_be_absent)}, but the fields a model leaves out when unset are {sorted(all_popped)}")
    for model in sorted((set(sentence) | set(checks)) - set(data["models"])):
        found.append(f"the scenario's census sentences name {model}, which the page does not read")
    return found


def field_literal(source: str, name: str) -> list[str] | None:
    """The values of the `Literal` in the annotation of `Class.field` (`name`), in order, from `source` (`None` is not one)."""
    cls, field = name.split(".")
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.ClassDef) and node.name == cls:
            for item in node.body:
                if isinstance(item, ast.AnnAssign) and isinstance(item.target, ast.Name) and item.target.id == field:
                    for sub_node in ast.walk(item.annotation):
                        if isinstance(sub_node, ast.Subscript) and isinstance(sub_node.value, ast.Name) and sub_node.value.id == "Literal":
                            items = sub_node.slice.elts if isinstance(sub_node.slice, ast.Tuple) else [sub_node.slice]
                            return [e.value for e in items if isinstance(e, ast.Constant)]
    return None


def model_values(source: str, name: str, how: str) -> list[str] | None:
    """The values of the enum `name` (its members' string values) or of the `Literal` alias `name`, in order, from `source`."""
    for node in ast.walk(ast.parse(source)):
        if how == "enum" and isinstance(node, ast.ClassDef) and node.name == name:
            return [
                item.value.value
                for item in node.body
                if isinstance(item, ast.Assign) and isinstance(item.value, ast.Constant) and isinstance(item.value.value, str)
            ]
        if how == "literal" and isinstance(node, ast.Assign) and any(isinstance(t, ast.Name) and t.id == name for t in node.targets):
            value = node.value
            if isinstance(value, ast.Subscript) and isinstance(value.value, ast.Name) and value.value.id == "Literal":
                items = value.slice.elts if isinstance(value.slice, ast.Tuple) else [value.slice]
                return [e.value for e in items if isinstance(e, ast.Constant)]
    return None



def values_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for listed, (name, path, how) in VALUES.items():
        page = re.search(rf"export const {listed}(?::[^=]*)? = \[([^\]]*)\]", data["words"])
        if page is None:
            found.append(f"boardsWords.ts declares no {listed} list")
            continue
        source = data["value_sources"][path]
        model = field_literal(source, name) if how == "field" else model_values(source, name, how)
        if model is None:
            found.append(f"{name} is not in {path.name}")
        elif sorted(names(page.group(1))) != sorted(model):
            found.append(f"the page's {listed} are {names(page.group(1))}, but {name} holds {model}")
    return found


READ_BY_DRAWING = "**Read by drawing, by field name.**"
#: What ends the list of what drawing reads in that paragraph: what follows names what it does not.
NEVER_READ = "Nothing of drawing reads"
#: The strict reader's only uses of `ceiling`: it takes the field from the body and checks its kind. Any other use reads it.
CEILING_TYPE_CHECK = "!isTextOrNull(ceiling)"
DESTRUCTURE = re.compile(r"const \{ ([\w, ]+) \} = body;")


def strip_comments(code: str) -> str:
    """TypeScript or Nunjucks with its comments taken out: a comment may name what the code never reads."""
    code = re.sub(r"/\*.*?\*/|\{#.*?#\}", "", code, flags=re.DOTALL)
    return re.sub(r"(?<![:\\])//[^\n]*", "", code)


def board_view_of(words: str) -> str:
    """The code of `boardView`, the one function that takes the opened board's body."""
    code = strip_comments(words)
    start = code.find("export function boardView(")
    end = code.find("\n}\n", start)
    return code[start:end] if start != -1 and end != -1 else ""


def draw_block_of(words: str) -> str:
    """The `draw` view `boardView` makes, which is all the drawing forms are given of the board: its last property."""
    view = board_view_of(words)
    start = view.find("draw: may_draw")
    return view[start + len("draw:") :] if start != -1 else ""


def identifiers(expression: str) -> set[str]:
    """The names an expression reads: not its strings, not an object's keys, not a member's name (`a.b` reads `a`)."""
    expression = re.sub(r'"[^"\n]*"', '""', expression)
    expression = re.sub(r"([{,]\s*)[A-Za-z_]\w*\s*:", r"\1", expression)
    expression = re.sub(r"(?<!\.)\.(?!\.)\s*[A-Za-z_]\w*", "", expression)
    return set(re.findall(r"\b[A-Za-z_]\w*\b", expression))


def read_by_draw(words: str) -> set[str]:
    """The fields of the opened board that reach the `draw` view: named in it, or through a `const` of `boardView` it names."""
    view = board_view_of(words)
    taken = DESTRUCTURE.search(view)
    if taken is None:
        return set()
    fields = set(names_in(taken.group(1)))
    aliases = {m.group(1): m.group(2) for m in re.finditer(r"^\s*const (\w+)(?::[^=\n]+)? = (.+);$", view, flags=re.MULTILINE)}
    reached: set[str] = set()
    seen: set[str] = set()
    waiting = list(identifiers(draw_block_of(words)))
    while waiting:
        name = waiting.pop()
        if name in fields:
            reached.add(name)
        elif name in aliases and name not in seen:
            seen.add(name)
            waiting += identifiers(aliases[name])
    return reached


def names_in(listed: str) -> list[str]:
    return [name.strip() for name in listed.split(",") if name.strip()]


def read_by_drawing_sentence(section: str) -> dict[str, list[str]]:
    """`{model: [field, ...]}` from the scenario's "Read by drawing, by field name" paragraph, up to what it says is never read."""
    para = next((p for p in section.split("\n\n") if p.startswith(READ_BY_DRAWING)), "").split(NEVER_READ)[0]
    out: dict[str, list[str]] = {}
    for part in re.split(r"(?=Of `)", para):
        head = re.match(r"Of `(\w+)`: (.*)", part, flags=re.DOTALL)
        if head:
            out[head.group(1)] = re.findall(r"`(\w+)`", re.sub(r"\([^)]*\)", "", head.group(2)))
    return out


def drawing_read_problems(data: dict[str, Any]) -> list[str]:
    """What drawing reads of the board's answer, read from the code (GG4d's brief): of the fields the tables leave out, exactly those
    the scenario says; the reader's own items by the two ids compared; and the case's ceiling by nothing, so the page applies no level
    of its own to the markings it offers (rule 3; ADR-152 decision 5)."""
    found: list[str] = []
    words = data["words"]
    section = section_of(data["spec_08"])
    said = read_by_drawing_sentence(section)
    if not said:
        found.append(f"the scenario has no paragraph {READ_BY_DRAWING!r}")
    if set(said) - {"BoardOpened", "Board", "DrawnAssertion"}:
        found.append(f"the read-by-drawing sentence names {sorted(said)}, of which drawing reads three models alone")
    left = census_of(words).get("BoardOpened", ([], [], []))[2]
    reads = read_by_draw(words) & set(left)
    if sorted(reads) != sorted(said.get("BoardOpened", [])):
        found.append(f"of what the tables leave out, drawing reads {sorted(reads)} of BoardOpened; the scenario says {sorted(said.get('BoardOpened', []))}")
    if said.get("Board") != ["created_by"] or said.get("DrawnAssertion") != ["asserted_by"]:
        found.append("the read-by-drawing sentence does not say the two ids compared: Board's created_by and DrawnAssertion's asserted_by")
    if not (
        re.search(r"\.assertedBy\s*[!=]==\s*read\.createdBy\b", draw_block_of(words))
        and "assertedBy: asserted_by" in words
        and "createdBy: created_by" in words
    ):
        found.append("drawing does not compare an item's asserted_by with the board's created_by to offer the reader their own")
    if not re.search(re.escape(NEVER_READ) + r" `ceiling`", section):
        found.append(f"the scenario does not say {NEVER_READ} `ceiling`")
    for key, name in (("words", "boardsWords.ts"), ("draw_module", "boardsDraw.ts"), ("page_module", "boards.ts"), ("template", "boards.njk")):
        code = strip_comments(data[key])
        if key == "words":
            # The census names every field; the strict reader takes the field from the body and checks its kind, once each.
            code = re.sub(r"export const CENSUS = \{.*?\n\} as const;", "", code, flags=re.DOTALL)
            taken = DESTRUCTURE.search(board_view_of(data["words"]))
            if taken is not None:
                code = code.replace(taken.group(0), "", 1)
            code = code.replace(CEILING_TYPE_CHECK, "", 1)
        if re.search(r"\bceiling\b", code):
            found.append(f"{name} reads the ceiling: the forms offer the board's own markings and apply no ceiling of the page's")
    return found


#: The two tables that held a source on the away branch, each with the columns it has until GG4b (the owner's ruling of 26 November
#: 2026): the page's list in `boardsWords.ts`, and the scenario row that names them.
NO_SOURCE_COLUMNS: dict[str, tuple[str, list[str]]] = {
    # Slice GG4f1 adds whether an item is watched: a fact of the watch, never a source.
    "drawnColumns": ("BD3", ["Item", "Type", "Marking", "Grading", "Watched"]),
    "linkColumns": ("BD4", ["Link", "Type", "From", "To", "Drawn or loaded", "Marking", "Grading"]),
}
SOURCE_FIELDS = ("source_note", "source_document")


def source_problems(data: dict[str, Any]) -> list[str]:
    """No drawn item's source is said until GG4b: the route sends the document to every reader of the board, and a drawn item needs a
    note or a document, so either field, or a note's absence, would tell a reader a document is there."""
    found: list[str] = []
    section = section_of(data["spec_08"])
    census = census_of(data["words"])
    _, _, left = census.get("DrawnAssertion", ([], [], []))
    for field in SOURCE_FIELDS:
        if field not in left:
            found.append(f"DrawnAssertion.{field} is not left out by the page")
    rows = rows_of(section)
    for listed, (row_id, columns) in NO_SOURCE_COLUMNS.items():
        page = re.search(rf"^\s*{listed}: \[([^\]]*)\],", data["words"], flags=re.MULTILINE)
        if page is None or names(page.group(1)) != columns:
            found.append(f"the page's {listed} are {names(page.group(1)) if page else None}, not {columns}")
        said = f"columns {', '.join(columns)}"
        behaviour = rows.get(row_id, [""])[0]
        if not re.search(re.escape(said) + r"(?=[);.])", behaviour):
            found.append(f"{row_id} does not say its {said!r} and no other")
    for word in ("noNote", "loadedSource"):
        if re.search(rf"\b{word}\b", data["words"]):
            found.append(f"boardsWords.ts still holds the words {word}")
    paragraph = next((p for p in section.split("\n\n") if p.startswith("**Left out, by field name.**")), "")
    if "`source_note` and `source_document` (left out until GG4b" not in paragraph:
        found.append("the left-out sentence does not say the two source fields are left out until GG4b, and why")
    return found


def route_facts(source: str, name: str) -> tuple[str, dict[str, str], set[str]] | None:
    """Of the route function `name`: its decorators as text, its parameters' annotations, and the methods it calls."""
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.AsyncFunctionDef) and node.name == name:
            decorators = "\n".join(ast.unparse(d) for d in node.decorator_list)
            params = {a.arg: ast.unparse(a.annotation) for a in node.args.args if a.annotation is not None}
            called = {
                c.func.attr for c in ast.walk(node) if isinstance(c, ast.Call) and isinstance(c.func, ast.Attribute)
            }
            return decorators, params, called
    return None


def write_problems(data: dict[str, Any]) -> list[str]:
    """The writes: the routes' gates the fixture copies, no unshare route, the page's own body, and the owner's words."""
    found: list[str] = []
    app = data["app"]
    for name, owns in WRITE_ROUTES.items():
        facts = route_facts(app, name)
        if facts is None:
            found.append(f"the route {name} is not in app.py")
            continue
        decorators, params, called = facts
        if "dependencies=_DRAWS" not in decorators:
            found.append(f"{name} no longer asks the drawing rights before anything else (the fixture's first refusal)")
        if params.get("investigation") != "InvestigationEditorDep":
            found.append(f"{name} no longer stands behind the case's Editor gate (the fixture's second refusal)")
        if owns and "own_board" not in called:
            found.append(f"{name} no longer asks for the board's creator")
    if "_DRAWS = [Depends(require_right(Right.DRAW_ON_BOARDS)), Depends(require_right(Right.INVESTIGATE))]" not in app:
        found.append("the drawing rights are not draw_on_boards then investigate, as the fixture asks them")
    for name, owns in DRAW_ROUTES.items():
        facts = route_facts(app, name)
        if facts is None:
            found.append(f"the drawing route {name} is not in app.py")
            continue
        decorators, params, called = facts
        if "dependencies=_DRAWS" not in decorators:
            found.append(f"{name} no longer asks the drawing rights before anything else (the fixture's first refusal)")
        if params.get("investigation") != "InvestigationEditorDep":
            found.append(f"{name} no longer stands behind the case's Editor gate (the fixture's second refusal)")
        if owns and "own_board" not in called:
            found.append(f"{name} no longer asks for the board's creator")
        if not owns and "own_board" in called:
            found.append(f"{name} now asks for the board's creator, which the fixture's item routes do not")
    for model in DRAW_MODELS:
        body = re.search(rf"class {model}\(BaseModel\):.*?(?=\nclass )", data["models"]["Board"], flags=re.DOTALL)
        if body is None or 'ConfigDict(extra="forbid")' not in body.group(0):
            found.append(f"{model} no longer forbids an extra field, which the fixture refuses")
    draw = data["draw_module"]
    if re.search(r"json:\s*(?:req\.body|fields|body)\b", draw):
        found.append("the drawing module passes a form through to the Conduit")
    for built in ("json: itemBody(", "json: linkBody(", "json: changed"):
        if built not in draw:
            found.append(f"the drawing module does not build its own body ({built!r})")
    if re.search(r"/boards/\{board_id\}/(?:unshare|private)|def unshare_board", app):
        found.append("the Conduit has an unshare route: the page and the scenario say there is none")
    body = re.search(r"class BoardInput\(BaseModel\):.*?(?=\nclass )", data["models"]["Board"], flags=re.DOTALL)
    if body is None or 'ConfigDict(extra="forbid")' not in body.group(0):
        found.append("BoardInput no longer forbids an extra field, which the fixture refuses")
    # 0.7.5 batch 3 built REQ-071's start from a view; FC1 (C-0154, Q1 (a)) took it away: the name and a blank start alone.
    if 'json: { name, start: "blank" }' not in data["page_module"]:
        found.append("the page does not build a new board's body itself, from the name and a blank start")
    if "view_id" in data["page_module"]:
        found.append("the page sends a saved view's id with a new board: a board starts blank since FC1")
    if re.search(r"json:\s*(?:req\.body|fields|body)\b", data["page_module"]):
        found.append("the page passes a form through to the Conduit")
    section = section_of(data["spec_08"])
    for words in DRAWING_WORDS:
        if words not in data["words"]:
            found.append(f"boardsWords.ts does not hold the drawing words {words!r}")
        if words not in section:
            found.append(f"the scenario does not say the drawing words {words!r}")
    for words in RULED_WORDS:
        if f'"{words}"' not in data["words"]:
            found.append(f"boardsWords.ts does not hold the ruled words {words!r}")
        if words not in section:
            found.append(f"the scenario does not say the ruled words {words!r}")
    return found


#: The picture's two sentences: in the page's words module and in the scenario.
PICTURE_NAME = "A picture of the board; the same items and links are in the tables below"
PICTURE_TOO_LARGE = "This board is too large to draw here. Its items and links are all in the tables below."
#: The picture's figures, as the view model declares them: the surface (the React board's 480 height, 960 wide by the conductor's
#: answer of 28 November 2026), the grid for items with no stored place, and the most items drawn.
PICTURE_FIGURES: dict[str, str] = {
    "SURFACE_WIDTH": "960",
    "SURFACE_HEIGHT": "480",
    "GRID_COLUMN": "160",
    "GRID_ROW": "120",
    "PICTURE_LIMIT": "500",
}
#: What the picture's template may never hold.
NEVER_IN_THE_PARTIAL: dict[str, str] = {
    "an inline style": r"\bstyle\s*=|<style\b",
    "a colour or a dash as an attribute": r"\s(?:fill|stroke|stroke-width|stroke-dasharray|color)\s*=",
    "a tab stop": r"\btabindex\b|<a\b|<button\b",
    "an id": r"\sid=|\sdata-[a-z-]+=|<title\b|<desc\b",
    "markup left unescaped": r"\|\s*safe\b|autoescape",
    "a script": r"<script\b|\son[a-z]+=",
}


def picture_problems(data: dict[str, Any]) -> list[str]:
    """Slice GG4e1: the layout is drawn, as the scenario says, from the files that draw it."""
    found: list[str] = []
    section = section_of(data["spec_08"])
    drawn, _, left = census_of(data["words"]).get("BoardOpened", ([], [], []))
    if "layout" not in drawn or "layout" in left:
        found.append("BoardOpened.layout is not drawn by the page's census")
    for label, text in (
        ("what the picture is", "**The picture.**"),
        ("its name", PICTURE_NAME),
        ("the sentence past the limit", PICTURE_TOO_LARGE),
        ("the surface", "960 by 480"),
        ("the grid", "columns 160 units apart and rows 120 apart"),
        ("the taller surface", "grows taller"),
        ("the limit", "past 500 items"),
        ("that nothing is written", "nothing is written to its layout"),
        ("the policy spec", "csp/board-picture.spec.ts"),
        ("this file", "test_govuk_boards_scenario.py"),
    ):
        if text not in section:
            found.append(f"the scenario does not say {label}: {text!r}")
    for words in (PICTURE_NAME, PICTURE_TOO_LARGE):
        if f'"{words}"' not in data["words"]:
            found.append(f"boardsWords.ts does not hold the picture's words {words!r}")
    for name, figure in PICTURE_FIGURES.items():
        if not re.search(rf"\bconst {name} = {figure};", data["picture_module"]):
            found.append(f"the view model's {name} is not {figure}")
    if "Math.min(0.95, Math.max(0.05, " not in data["picture_module"]:
        found.append("the view model does not keep a place within 0.05 and 0.95")
    if "if k in set(shown)" not in data["boards_service"]:
        found.append("the route no longer sends the places of the items shown alone")
    if not data["partial"]:
        found.append("the picture's partial is missing")
    partial = re.sub(r"\{#.*?#\}", "", data["partial"], flags=re.DOTALL)
    for label, pattern in NEVER_IN_THE_PARTIAL.items():
        if re.search(pattern, partial):
            found.append(f"the picture's partial holds {label}")
    if 'role="img"' not in partial or 'aria-label="{{ words.pictureName }}"' not in partial:
        found.append("the picture's partial is not an image with the words' name")
    included = data["template"].find('{% include "board-picture.njk" %}')
    tables = data["template"].find("<h2>{{ words.drawnCaption }}</h2>")
    if included == -1 or tables == -1 or included > tables:
        found.append("the picture is not included above the tables")
    # The picture's rules alone, each a line of its own in the design package's stylesheet.
    sheet = "\n".join(line for line in data["sheet"].splitlines() if line.startswith(".board-picture"))
    for part in ("line", "item"):
        rule = re.search(rf"\.board-picture__{part}--drawn \{{([^}}]*)\}}", sheet)
        body = rule.group(1) if rule else ""
        if "stroke: var(--warning);" not in body or "stroke-dasharray: 6 4;" not in body:
            found.append(f"a drawn {part} is not dashed on var(--warning)")
    if re.search(r"#[0-9a-fA-F]{3,8}\b|\b(?:rgb|hsl)a?\(", sheet):
        found.append("the picture's stylesheet holds a literal colour")
    # The sheet is named alone (`join(DESIGN, "primitives.css")`) or, since PL8b, in the list of the design files the bundle imports, each
    # joined to DESIGN (`["tokens.css", "primitives.css", "panelFrame.css"].map((name) => … join(DESIGN, name) …)`).
    built = data["assets_build"]
    listed = re.search(r'\[([^\]]*)\]\.map\(\(name\) => [^\n]*join\(DESIGN, name\)', built)
    if 'join(DESIGN, "primitives.css")' not in built and not (listed and '"primitives.css"' in listed.group(1)):
        found.append("the pages' stylesheet is no longer built from the file that holds the picture's classes")
    if "securitypolicyviolation" not in data["policy_spec"] or "withBoards(" not in data["policy_spec"]:
        found.append("the policy spec does not run the boards page and record its refusals")
    for browser in ("chromium", "webkit"):
        if f'browserName: "{browser}"' not in data["policy_config"]:
            found.append(f"the policy specs do not run in {browser}")
    return found


CHECKS = (
    picture_problems,
    write_problems,
    source_problems,
    scenario_problems,
    prose_problems,
    citation_problems,
    function_problems,
    route_problems,
    module_problems,
    census_problems,
    values_problems,
    drawing_read_problems,
)


# ---------------------------------------------------------------------------------------------------- the real inputs


def test_the_real_inputs_have_no_problem() -> None:
    data = inputs()
    for check in CHECKS:
        assert check(data) == [], check.__name__


def test_every_scenario_has_a_page_test_and_back() -> None:
    assert scenario_problems(inputs()) == []
    assert KEYBOARD_TEST.is_file(), "BD14 names keyboard/boards.spec.ts, which is not a file"
    assert SCRIPTS_OFF_TEST.is_file(), "BD15 names scripts-off/boards.spec.ts, which is not a file"
    section = section_of(read(SPEC_08))
    assert PICTURE_FILES["policy_spec"].is_file(), "BD51 names csp/board-picture.spec.ts, which is not a file"
    for name in ("keyboard/boards.spec.ts", "scripts-off/boards.spec.ts", "csp/board-picture.spec.ts", "test_govuk_boards_scenario.py"):
        assert name in section, name


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(inputs()) == []


def test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off() -> None:
    assert prose_problems(inputs()) == []


def test_the_boards_row_carries_the_scenario_and_no_route() -> None:
    assert function_problems(inputs()) == []


def test_the_route_list_holds_the_page_once() -> None:
    assert route_problems(inputs()) == []


def test_the_page_module_is_the_boards_rows_at_its_path() -> None:
    assert module_problems(inputs()) == []


def test_the_field_census_is_the_models_fields() -> None:
    assert census_problems(inputs()) == []


def test_the_picture_is_drawn_from_the_layout_as_the_scenario_says() -> None:
    assert picture_problems(inputs()) == []


def test_the_page_allows_exactly_the_models_values() -> None:
    assert values_problems(inputs()) == []


def test_drawing_reads_what_the_scenario_says_and_never_the_ceiling() -> None:
    assert drawing_read_problems(inputs()) == []


def test_no_source_is_drawn_until_gg4b() -> None:
    assert source_problems(inputs()) == []


def test_the_writes_are_the_routes_and_the_owners_words() -> None:
    assert write_problems(inputs()) == []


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
    """A change inside Scenario BD's own section: other scenarios carry some of the same sentences."""

    def plant(data: dict[str, Any]) -> None:
        section = section_of(data["spec_08"])
        assert old in section, f"the plant's anchor {old!r} is not in Scenario BD"
        data["spec_08"] = data["spec_08"].replace(section, section.replace(old, new, 1), 1)

    return plant


def _model(model: str, old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        assert old in data["models"][model], f"the plant's anchor {old!r} is not in {model}'s source"
        data["models"][model] = data["models"][model].replace(old, new, 1)

    return plant


def _app(old: str, new: str, after: str) -> Callable[[dict[str, Any]], None]:
    """A change to app.py at the first `old` after the words `after` (the same gate is written on many routes)."""

    def plant(data: dict[str, Any]) -> None:
        start = data["app"].index(after)
        at = data["app"].index(old, start)
        data["app"] = data["app"][:at] + new + data["app"][at + len(old) :]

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


def _in_class(path: Path, cls: str, old: str, new: str) -> Callable[[dict[str, Any]], None]:
    """A change in the class `cls`'s own body: the same annotation is written in other classes of the file (`domain.py` has three
    `basis` fields), and a change to the first one in the file would plant in another model (found when this plant first passed)."""

    def plant(data: dict[str, Any]) -> None:
        source = data["value_sources"][path]
        start = source.index(f"class {cls}(")
        end = source.find("\nclass ", start + 1)
        body = source[start : end if end != -1 else len(source)]
        assert old in body, f"the plant's anchor {old!r} is not in {cls}"
        data["value_sources"][path] = source[:start] + body.replace(old, new, 1) + source[start + len(body) :]

    return plant


PLANTS: list[tuple[str, Callable[[dict[str, Any]], None], Callable[[dict[str, Any]], list[str]], str]] = [
    ("a scenario row removed", _without_row("BD6"), scenario_problems, "no scenario BD6"),
    ("a page test case with no scenario row", _without_row("BD17"), scenario_problems, "titled BD17"),
    ("a row run on the other tree", _tree_of_row("BD3", "Default"), scenario_problems, "BD3 runs on"),
    ("a case retitled so the page test names no BD4", _replace("page_test", 'it("BD4: ', 'it("BD44: '), scenario_problems, "titled BD4"),
    (
        "the refusal sentence left out",
        _in_section("**the same 404 page, words and status, as a path nothing serves**", "a refusal"),
        prose_problems,
        "the refusal",
    ),
    ("scripts off left out", _in_section("**Works with scripts off.**", "**Works.**"), prose_problems, "scripts off"),
    (
        "the hidden item's rule left out",
        _in_section("absent from every table and every count, with no gap", "left out"),
        prose_problems,
        "the hidden item",
    ),
    (
        "the creator's alone left out",
        _in_section("which it does to the board's creator alone", "which it does"),
        prose_problems,
        "the withdrawn count",
    ),
    (
        "words a source does not hold",
        _in_section('"someone else\'s private board, another case\'s, and none at all alike"', '"a board the reader may not see"'),
        citation_problems,
        "does not hold",
    ),
    ("the row without its scenario", _row(ROW, scenario=""), function_problems, "scenario"),
    ("the row with one id short", _row(ROW, scenario=", ".join(EXPECTED_IDS[:-1])), function_problems, "scenario"),
    ("the row routed while incomplete", _row(ROW, route=PATH), function_problems, "stays empty"),
    ("the row's slice moved", _row(ROW, slice="GG4a"), function_problems, "has moved"),
    ("the page's path listed twice", lambda d: d["routes"].append(PATH), route_problems, "not once"),
    ("the boards path left out of the list", lambda d: d["routes"].remove(PATH), route_problems, "not once"),
    ("the page at another path", _replace("page_module", f'path: "{PATH}"', 'path: "/boards"'), module_problems, "its path"),
    ("the page for both trees", _replace("page_module", 'trees: ["govuk"]', 'trees: ["default", "govuk"]'), module_problems, "GOV.UK tree alone"),
    (
        "the page answering DELETE",
        _replace("page_module", 'methods: ["GET", "POST"]', 'methods: ["GET", "POST", "DELETE"]'),
        module_problems,
        "GET and POST alone",
    ),
    ("a write's test retitled", _replace("write_test", 'it("BD24: ', 'it("BD42: '), scenario_problems, "titled BD24"),
    (
        "a write row naming the read's test",
        _in_section("| `boards-write.test.ts`, `keyboard/boards.spec.ts` |", "| `boards.test.ts`, `keyboard/boards.spec.ts` |"),
        scenario_problems,
        "BD28 names no page test",
    ),
    (
        "no unshare left unsaid",
        _in_section("there is no unshare route, and none is asked for here", "sharing is for good"),
        prose_problems,
        "no unshare",
    ),
    (
        "the share route without the drawing rights",
        _app("dependencies=_DRAWS)", "dependencies=_READS_BOARDS)", '/boards/{board_id}/share", '),
        write_problems,
        "share_board no longer asks the drawing rights",
    ),
    (
        "the delete route at the Viewer level",
        _app("InvestigationEditorDep", "InvestigationViewerDep", "async def delete_board("),
        write_problems,
        "delete_board no longer stands behind",
    ),
    (
        "the edit route asking for the board's creator",
        # The call sits in a `try` since ADR-010 Amendment 3 decision 7 (lane a1), so the planted line
        # takes its indentation (rule 15: the shape at the real call site).
        _app("made = await boards.edit(", "await boards.own_board(investigation.id, item_id, principal.id)\n        made = await boards.edit(", "async def edit_drawn_item("),
        write_problems,
        "edit_drawn_item now asks for the board's creator",
    ),
    (
        "the add route not asking for the creator",
        _app("board = await boards.own_board(", "board = await boards.board(", "async def declare_drawn_item("),
        write_problems,
        "declare_drawn_item no longer asks for the board's creator",
    ),
    (
        "the drawing body without its forbid",
        _model("Board", 'model_config = ConfigDict(extra="forbid")', "model_config = ConfigDict()"),
        write_problems,
        "_Asserted no longer forbids an extra field",
    ),
    ("a drawing test retitled", _replace("draw_test", 'it("BD40: ', 'it("BD99: '), scenario_problems, "titled BD40"),
    ("a match test retitled", _replace("matches_test", 'it("BD59: ', 'it("BD99: '), scenario_problems, "titled BD59"),
    ("a picture test retitled", _replace("pictures_test", 'it("BD73: ', 'it("BD99: '), scenario_problems, "titled BD73"),
    ("a promotion test retitled", _replace("promote_test", 'it("BD88: ', 'it("BD99: '), scenario_problems, "titled BD88"),
    ("the promotions' census without a proposer's name", _replace("words", '"proposed_by_name", ', ""), census_problems, "Promotion.proposed_by_name is neither drawn"),
    (
        "the deployment's words changed",
        # Every place the words are, so none is left to pass the check.
        lambda d: d.__setitem__("words", d["words"].replace("above the highest marking this deployment holds", "above OFFICIAL")),
        write_problems,
        "above the highest marking this deployment holds",
    ),
    ("the size's words changed", _replace("words", "That file is larger than the upload limit.", "Too big."), write_problems, "larger than the upload limit"),
    ("the matches' census without a watch's owner", _replace("words", 'DrawnWatch: { drawn: ["element_id", "owner"]', 'DrawnWatch: { drawn: ["element_id"]'), census_problems, "DrawnWatch.owner is neither drawn"),
    ("the tag's words changed", _replace("words", "Suggested, not yet decided", "Suggested"), write_problems, "Suggested, not yet decided"),
    ("the drawing module passing the form", _replace("draw_module", "json: itemBody(", "json: req.body, x: itemBody("), write_problems, "passes a form through"),
    ("the withdrawal's words changed", _replace("words", "Nothing is deleted.", "Nothing is kept."), write_problems, "drawing words"),
    ("the drawing paragraph left out", _in_section("**Drawing on a board**", "Drawing"), prose_problems, "drawing"),
    (
        "the delete route not asking for the creator",
        _app("boards.own_board(", "boards.board(", "async def delete_board("),
        write_problems,
        "delete_board no longer asks for the board's creator",
    ),
    (
        "the rights asked the other way round",
        _app(
            "Right.DRAW_ON_BOARDS)), Depends(require_right(Right.INVESTIGATE))]",
            "Right.INVESTIGATE)), Depends(require_right(Right.DRAW_ON_BOARDS))]",
            "_DRAWS = [",
        ),
        write_problems,
        "draw_on_boards then investigate",
    ),
    (
        "an unshare route added",
        _app(
            "@app.delete(",
            '@app.post("/v1/investigations/{investigation_id}/boards/{board_id}/unshare")\n'
            "async def unshare_board() -> None: ...\n\n\n@app.delete(",
            "async def share_board(",
        ),
        write_problems,
        "has an unshare route",
    ),
    (
        "the new board's model taking extra fields",
        _model(
            "Board",
            'or from a selection on the canvas."""\n\n    model_config = ConfigDict(extra="forbid")\n',
            'or from a selection on the canvas."""\n\n    model_config = ConfigDict()\n',
        ),
        write_problems,
        "forbids an extra field",
    ),
    ("the form passed through", _replace("page_module", 'json: { name, start: "blank" }', "json: req.body"), write_problems, "passes a form through"),
    ("a view sent with a new board", _replace("page_module", 'json: { name, start: "blank" }', 'json: { name, start: "view", view_id: field(req.body, "view") }'), write_problems, "a board starts blank since FC1"),
    (
        "the refusal's words changed",
        _replace("words", '"You cannot make boards in this case"', '"You are not allowed to make boards"'),
        write_problems,
        "does not hold the ruled words",
    ),
    (
        "the banner's words changed",
        _replace("words", '"The board was deleted. What was drawn on it stays in the case."', '"The board was deleted."'),
        write_problems,
        "does not hold the ruled words",
    ),
    ("the page under another row", _replace("page_module", f'id: "{ROW}"', 'id: "cases-and-views"'), module_problems, "its id"),
    (
        "the page left out of the table of pages",
        lambda d: d.update(page_list=d["page_list"].replace("boardsPage", "somethingElse")),
        module_problems,
        "does not hold the boards page",
    ),
    # The census: a field added to a route's model, a name the page lists that the model lacks, a left-out name dropped from the
    # scenario, a field drawn and left out at once, the wire lists not the models' own.
    (
        "a field added to the board's model",
        _model("Board", "    shared: bool = False\n", "    shared: bool = False\n    pinned: bool = False\n"),
        census_problems,
        "Board.pinned is neither drawn",
    ),
    (
        "a field added to the drawn assertion",
        _model("DrawnAssertion", '    icon: str | None = Field(default=None, title="DrawnIcon")\n', '    icon: str | None = Field(default=None, title="DrawnIcon")\n    colour: str | None = None\n'),
        census_problems,
        "DrawnAssertion.colour is neither drawn",
    ),
    (
        "a census name for no field",
        _replace("words", '"may_draw", "may_promote"]', '"may_draw", "may_promote", "may_share"]'),
        census_problems,
        "BoardOpened.may_share, which the model does not have",
    ),
    (
        "a left-out field dropped from the scenario's sentence",
        _in_section("`node_types`, `link_types`", "`link_types`"),
        census_problems,
        "left-out sentence names",
    ),
    (
        "a field both drawn and left out",
        _replace("words", 'Grading: { drawn: ["scheme", "source", "intelligence", "handling"], checked: [], left: [] }', 'Grading: { drawn: ["scheme", "source", "intelligence", "handling"], checked: [], left: ["scheme"] }'),
        census_problems,
        "in two of its lists",
    ),
    (
        "a field never on the wire read as required",
        _replace("words", 'export const NOT_SENT: readonly string[] = ["Edge.weight_components"]', "export const NOT_SENT: readonly string[] = []"),
        census_problems,
        "never on the wire",
    ),
    (
        "the model's exclude taken away",
        _model("Edge", "weight_components: WeightComponents | None = Field(default=None, exclude=True)", "weight_components: WeightComponents | None = Field(default=None)"),
        census_problems,
        "never on the wire",
    ),
    (
        "a field that may be absent read as required",
        _replace("words", 'export const MAY_BE_ABSENT: readonly string[] = ["Provenance.drawn", "Provenance.gazetteer"]', 'export const MAY_BE_ABSENT: readonly string[] = ["Provenance.gazetteer"]'),
        census_problems,
        "MAY_BE_ABSENT",
    ),
    (
        "the model's serializer no longer leaving out the drawn assertion",
        _model("Provenance", 'data.pop("drawn", None)', "pass"),
        census_problems,
        "MAY_BE_ABSENT",
    ),
    (
        "a start added to the model",
        _source(BOARDS, 'BoardStart = Literal["blank", "view", "selection"]', 'BoardStart = Literal["blank", "view", "selection", "drawing"]'),
        values_problems,
        "BoardStart holds",
    ),
    (
        "a provenance state added to the model",
        _source(DOMAIN, '    UNRESOLVED = "unresolved"\n', '    UNRESOLVED = "unresolved"\n    WITHDRAWN = "withdrawn"\n'),
        values_problems,
        "ProvenanceState holds",
    ),
    (
        "a checked field dropped from the scenario's sentence",
        _in_section("of `Edge`, `id` (named once, and as drawn when it carries an assertion); ", ""),
        census_problems,
        "checked sentence names",
    ),
    (
        "a field added to the cap's refusal",
        _model("LimitExceeded", "    would_be: int\n", "    would_be: int\n    hint: str = \"\"\n"),
        census_problems,
        "LimitExceeded.hint is neither drawn",
    ),
    (
        "a basis added to the model's links",
        _in_class(DOMAIN, "Edge", 'basis: Literal["direct", "probabilistic"] | None = None', 'basis: Literal["direct", "probabilistic", "asserted"] | None = None'),
        values_problems,
        "Edge.basis holds",
    ),
    (
        "a cap kind added to the model",
        _source(WORKING_SET, 'cap_kind: Literal["nodes", "edges", "pairs"]', 'cap_kind: Literal["nodes", "edges", "pairs", "hops"]'),
        values_problems,
        "LimitExceeded.cap_kind holds",
    ),
    (
        "a cap option dropped from the page",
        _replace("words", 'export const OPTIONS = ["save_as_view", "filter", "promote_to_batch"] as const;', 'export const OPTIONS = ["save_as_view", "filter"] as const;'),
        values_problems,
        "the page's OPTIONS",
    ),
    # No source until GG4b.
    (
        "the source note claimed as drawn again",
        _replace("words", '"original_grading", "source_note", "source_document"', '"original_grading", "source_document"'),
        source_problems,
        "DrawnAssertion.source_note is not left out",
    ),
    (
        "the drawn table's source column back",
        _replace("words", 'drawnColumns: ["Item", "Type", "Marking", "Grading", "Watched"],', 'drawnColumns: ["Item", "Type", "Marking", "Grading", "Watched", "Source note"],'),
        source_problems,
        "the page's drawnColumns",
    ),
    (
        "the links table's source column back",
        _replace("words", '"Drawn or loaded", "Marking", "Grading"],', '"Drawn or loaded", "Marking", "Grading", "Source note"],'),
        source_problems,
        "the page's linkColumns",
    ),
    (
        "the words for a missing note back",
        _replace("words", "  drawnNote:", '  noNote: "No note given",\n  drawnNote:'),
        source_problems,
        "still holds the words noNote",
    ),
    (
        "the loaded link's source words back",
        _replace("words", "  drawnNote:", '  loadedSource: "A dataset this case reads",\n  drawnNote:'),
        source_problems,
        "still holds the words loadedSource",
    ),
    (
        "the scenario's drawn columns ending in a source",
        _in_section("columns Item, Type, Marking, Grading, Watched;", "columns Item, Type, Marking, Grading, Watched, Source note;"),
        source_problems,
        "BD3 does not say",
    ),
    (
        "the scenario's link columns ending in a source",
        _in_section("Drawn or loaded, Marking, Grading)", "Drawn or loaded, Marking, Grading, Source note)"),
        source_problems,
        "BD4 does not say",
    ),
    # The picture (slice GG4e1).
    ("a picture row removed", _without_row("BD49"), scenario_problems, "no scenario BD49"),
    ("a picture test retitled", _replace("picture_test", 'it("BD52: ', 'it("BD68: '), scenario_problems, "titled BD52"),
    (
        "the layout drawn and still listed as left out",
        _replace("words", '"items", "node_types"', '"items", "layout", "node_types"'),
        census_problems,
        "in two of its lists",
    ),
    (
        "the layout still in the scenario's left-out sentence",
        _in_section("`node_types`, `link_types`", "`layout` (the board's positions), `node_types`, `link_types`"),
        census_problems,
        "left-out sentence names",
    ),
    (
        "the layout left out again",
        _replace("words", '"items", "node_types"', '"items", "layout", "node_types"'),
        picture_problems,
        "layout is not drawn",
    ),
    ("the limit raised", _replace("picture_module", "const PICTURE_LIMIT = 500;", "const PICTURE_LIMIT = 5000;"), picture_problems, "PICTURE_LIMIT is not 500"),
    ("the surface changed", _replace("picture_module", "const SURFACE_WIDTH = 960;", "const SURFACE_WIDTH = 1200;"), picture_problems, "SURFACE_WIDTH is not 960"),
    ("the clamp changed", _replace("picture_module", "Math.min(0.95, Math.max(0.05, ", "Math.min(1, Math.max(0, "), picture_problems, "keep a place within 0.05 and 0.95"),
    ("the route sending every place", _replace("boards_service", "if k in set(shown)", "if k"), picture_problems, "items shown alone"),
    ("a style on a line", _replace("partial", "<line ", '<line style="stroke-width: 9" '), picture_problems, "holds an inline style"),
    ("an item in the tab order", _replace("partial", "<rect ", '<rect tabindex="0" '), picture_problems, "holds a tab stop"),
    ("an id on an item", _replace("partial", "<rect ", '<rect id="{{ item.id }}" '), picture_problems, "holds an id"),
    ("a label unescaped", _replace("partial", "{{ item.label }}", "{{ item.label | safe }}"), picture_problems, "left unescaped"),
    ("the picture's name dropped", _replace("partial", 'role="img"', 'role="presentation"'), picture_problems, "not an image"),
    (
        "the picture left out of the page",
        _replace("template", '{% include "board-picture.njk" %}', ""),
        picture_problems,
        "not included above the tables",
    ),
    (
        "a hex in the picture's stylesheet",
        _replace("sheet", ".board-picture__line--drawn { stroke: var(--warning);", ".board-picture__line--drawn { stroke: #d9a63f;"),
        picture_problems,
        "literal colour",
    ),
    (
        "the stylesheet not built",
        # Planted at the build's own line as main's PL8b writes it (`[join(DESIGN, "tokens.css"), join(DESIGN, "primitives.css"), …]`).
        _replace("assets_build", 'join(DESIGN, "primitives.css")', 'join(DESIGN, "other.css")'),
        picture_problems,
        "no longer built from",
    ),
    ("the name's words changed", _replace("words", f'"{PICTURE_NAME}"', '"A picture of the board"'), picture_problems, "picture's words"),
    (
        "nothing written left unsaid",
        _in_section("nothing is written to its layout", "no place is saved"),
        picture_problems,
        "that nothing is written",
    ),
    ("the policy run in one browser", _replace("policy_config", 'browserName: "webkit"', 'browserName: "chromium"'), picture_problems, "do not run in webkit"),
    (
        "the reason for leaving the source out dropped",
        _in_section("(left out until GG4b", "(left out"),
        source_problems,
        "left out until GG4b",
    ),
    # What drawing reads, planted where the code reads it (the verifier's finding of round 1).
    (
        "the markings offered cut by the ceiling",
        _replace("words", "markings: markings as string[],", "markings: (markings as string[]).filter((m) => m !== ceiling),"),
        drawing_read_problems,
        "boardsWords.ts reads the ceiling",
    ),
    (
        "the ceiling carried to the forms under another name",
        _replace("words", "  const itemIds = items as", "  const top = ceiling;\n  const itemIds = items as"),
        drawing_read_problems,
        "boardsWords.ts reads the ceiling",
    ),
    (
        "the change form cut by a ceiling",
        _replace("draw_module", "const from = draw.markings.indexOf(own.marking);", "const from = draw.markings.indexOf(own.marking ?? draw.ceiling);"),
        drawing_read_problems,
        "boardsDraw.ts reads the ceiling",
    ),
    (
        "the ceiling read from the body by its name",
        _replace("page_module", "async function boardsGet(", 'const topOf = (body: Record<string, unknown>) => body["ceiling"];\nasync function boardsGet('),
        drawing_read_problems,
        "boards.ts reads the ceiling",
    ),
    (
        "the ceiling written by the template",
        _replace("template", "{% block content %}", "{% block content %}{{ view.ceiling }}"),
        drawing_read_problems,
        "boards.njk reads the ceiling",
    ),
    (
        "drawing no longer reading the board's markings",
        _replace("words", "markings: markings as string[],", "markings: [],"),
        drawing_read_problems,
        "drawing reads",
    ),
    (
        "drawing reading a field the scenario does not name",
        _replace("words", "taken: placesOf(layout as Json),", "taken: placesOf(layout as Json), ceiling: ceiling,"),
        drawing_read_problems,
        "drawing reads",
    ),
    (
        "every drawn item offered as the reader's own",
        _replace("words", " || d.assertedBy !== read.createdBy", ""),
        drawing_read_problems,
        "does not compare",
    ),
    (
        "a field dropped from what the scenario says drawing reads",
        _in_section("Of `BoardOpened`: `items` (whose item ids", "Of `BoardOpened`: (whose item ids"),
        drawing_read_problems,
        "the scenario says",
    ),
    (
        "the ceiling no longer said as never read",
        _in_section("Nothing of drawing reads `ceiling`", "Nothing of drawing reads `may_promote`"),
        drawing_read_problems,
        "does not say Nothing of drawing reads",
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
