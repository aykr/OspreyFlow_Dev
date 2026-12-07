"""Scenario CS: the reader's cases and one case's page with its brief and its history, read-only, on the GOV.UK tree (slices GR1a and
GR1e; ADR-152 decisions 1, 4, 5, 6, 7 and 12; the owner's rulings of 25 November 2026 on GR1a's draft: every proposal (a), and GR1a
started before GG2b; and of 26 November 2026 on GR1e's draft: every proposal (a), the history a part of the case's page).

**There is no React-first proof** (decision 12 asks for one only "where one exists"): the React case list and brief are a menu and an
editor, and none of the `cases-and-views` row's journeys (A7, B14, B21) is about them. The scenario is written first, from those
screens, the Conduit's own routes and the ADR's text, and the page test (`apps/pages/test/govuk/cases.test.ts`) is the proof.

**Slice GR1d, the saved views** (the owner's rulings of 26 and 28 November 2026 on GR1d's draft: every proposal (a)): rows CS45 to
CS61, whose page test is `apps/pages/test/govuk/case-views.test.ts`.

**Slice GR1f1, a case's settings and access, read-only** (the owner's standing (a) on GR1f1's draft, and his answer to its question 8):
rows CS62 to CS73, whose page test is `apps/pages/test/govuk/case-settings.test.ts`.

**Slice GR1f3, changing what a case reads** (the owner's standing (a) on GR1f3's draft): rows CS74 to CS85, whose page test is
`apps/pages/test/govuk/case-datasets-change.test.ts`.

**Slice GR1b, New case** (the owner's rulings of 26 November 2026 on GR1b's draft: every proposal (a)): rows CS27 to CS44, whose
page test is `apps/pages/test/govuk/cases-new.test.ts`.

This file holds the document, the page test, the `cases-and-views` row, the route list, the page module and the field census in step:

* a scenario with no page test, a page test with no scenario, or a
  row's case in the other page test, a keyboard or scripts-off case
  of New case that names no scenario                                -> `test_every_scenario_has_a_page_test_and_back`
* a row whose cited words are not in the file it cites               -> `test_every_row_cites_words_that_are_in_the_source`
* a scenario that does not say what the page shows, who may see it,
  that it works with scripts off, or what it leaves out             -> `test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off`
* the row without its scenario ids or its journeys, or without its
  route `/cases` once GR1e2 completes it; the `case-history` row not
  GR1e2's, its ids not CS111 to CS122, or routed before I8           -> `test_the_cases_row_carries_the_scenario_and_its_route`
* either page's path not in the route list, or listed twice          -> `test_the_route_list_holds_the_page_once`
* the history page's module (slice GR1e2, rows CS111 to CS122) not the
  `case-history` row's, at `/cases/history`, the GOV.UK tree's alone,
  GET and POST, or not in the one table of pages                     -> `test_the_page_module_is_the_cases_rows_at_its_path`
* the page module not the row's, at the path, for the GOV.UK tree
  alone, answering GET and POST, or not in the one table of pages   -> `test_the_page_module_is_the_cases_rows_at_its_path`
* a field of the route's models neither drawn by the page nor named
  as left out, a name for no field, or the page's required list not
  the fields the route sends                                         -> `test_the_field_census_is_the_models_fields`
* a history label the route can send that the page or the fixture
  does not allow, or one they allow that the route cannot send       -> `test_the_page_and_the_fixture_allow_exactly_the_routes_labels`
* a field of `Dataset` neither drawn on the new case form nor named
  as left out, or a field of `CreateInvestigationInput` the page
  does not send, or one it sends that the route has not              -> `test_the_new_case_census_is_the_models_fields`
* the page's untitled name not the route's default, its refusal's
  code not the handler's, or its right not the route's               -> `test_the_new_case_speaks_the_routes_own_words`
* the settings page (slice GR1f1, rows CS62 to CS73): a field of `AccessView` or `Dataset` neither drawn nor named as left out, the
  census sentence not the words module's, or the domains' sentence written again in the workspace rather than imported
                                                                     -> `test_the_settings_census_is_the_models_fields`,
                                                                        `test_the_domains_sentence_is_written_once`
* changing what a case reads (slice GR1f3, rows CS74 to CS85): a field of `CaseDatasetsRequest` the page does not send, or one it
  sends that the model has not, or the scenario's sentence apart from both  -> `test_the_datasets_change_sends_the_models_fields`
* the saved views (slice GR1d, rows CS45 to CS61): a field of `CaseView` or `ViewFilter` neither drawn, used nor named as left out, a
  field of `CaseViewInput` or `ViewFilter` neither sent nor named as never sent, or the census sentence not the words module's
                                                                     -> `test_the_saved_views_census_is_the_models_fields`

The models are read from their source by `ast` (the classes' annotated fields, and `exclude=True` for a field never on the wire), so a
field added to a route's model fails this test until the page draws it or the scenario names it as left out.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path, and plants every fault in an
in-memory copy of what it read; it never writes into the repository. The files, from the repository's root:
`OspreyFlow_Build/spec/{08_ACCEPTANCE_SCENARIOS,03_CONDUIT_MIDDLEWARE,06_DECISIONS}.md`, and under `OspreyFlow_Core`:
`apps/pages/FUNCTIONS.yaml`, `apps/pages/tree-govuk/routes.yaml`, `apps/pages/test/govuk/cases.test.ts`,
`apps/pages/test/govuk/cases-new.test.ts`, `services/api/datasets.py`, `packages/schemas/rights.py`,
`apps/pages/test/govuk/keyboard/cases.spec.ts`, `apps/pages/test/govuk/scripts-off/cases.spec.ts`,
`apps/pages/server/{cases,pageList,pages,conduit}.ts`, `apps/pages/server/views/{casesWords,notFoundWords}.ts`,
`apps/pages/test/govuk/casesConduit.ts`, `services/api/{app,investigations,case_brief,history,history_labels}.py`,
`packages/glass-shared/src/investigation/cases.ts`, `packages/glass-shared/src/help/roles.ts`,
`apps/workspace/src/investigation/CaseBrief.tsx`, `apps/workspace/src/history/HistoryPanel.tsx`,
`packages/schemas/case_views.py`, `apps/pages/server/views/caseViewsWords.ts`, `apps/pages/test/govuk/case-views.test.ts` (slice GR1d),
`apps/pages/server/views/caseSettingsWords.ts`, `apps/pages/test/govuk/case-settings.test.ts`,
`apps/pages/test/govuk/case-datasets-change.test.ts` (slice GR1f3),
`apps/pages/server/caseHistory.ts`, `apps/pages/test/govuk/case-history.test.ts`, `apps/pages/test/govuk/keyboard/case-history.spec.ts`,
`apps/pages/test/govuk/scripts-off/case-history.spec.ts` (slice GR1e2).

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
PAGE_TEST = PAGES / "test" / "govuk" / "cases.test.ts"
VIEWS_TEST = PAGES / "test" / "govuk" / "case-views.test.ts"
VIEWS_WORDS = PAGES / "server" / "views" / "caseViewsWords.ts"
CASE_VIEWS = CORE / "packages" / "schemas" / "case_views.py"
KEYBOARD_TEST = PAGES / "test" / "govuk" / "keyboard" / "cases.spec.ts"
SCRIPTS_OFF_TEST = PAGES / "test" / "govuk" / "scripts-off" / "cases.spec.ts"
NEW_PAGE_TEST = PAGES / "test" / "govuk" / "cases-new.test.ts"
SHARED_CASES = CORE / "packages" / "glass-shared" / "src" / "investigation" / "cases.ts"
DATASETS = CORE / "services" / "api" / "datasets.py"
RIGHTS = CORE / "packages" / "schemas" / "rights.py"
PAGE_MODULE = PAGES / "server" / "cases.ts"
WORDS = PAGES / "server" / "views" / "casesWords.ts"
PAGE_LIST = PAGES / "server" / "pageList.ts"
APP = CORE / "services" / "api" / "app.py"
INVESTIGATIONS = CORE / "services" / "api" / "investigations.py"
CASE_BRIEF = CORE / "services" / "api" / "case_brief.py"
HISTORY = CORE / "services" / "api" / "history.py"
HISTORY_LABELS = CORE / "services" / "api" / "history_labels.py"
FIXTURE = PAGES / "test" / "govuk" / "casesConduit.ts"
DOMAIN = CORE / "packages" / "schemas" / "domain.py"
SETTINGS_TEST = PAGES / "test" / "govuk" / "case-settings.test.ts"
CHANGE_TEST = PAGES / "test" / "govuk" / "case-datasets-change.test.ts"
BRIEF_TEST = PAGES / "test" / "govuk" / "case-brief.test.ts"
ATTACH_TEST = PAGES / "test" / "govuk" / "case-brief-attach.test.ts"
BRIEF_KEYBOARD_TEST = PAGES / "test" / "govuk" / "keyboard" / "case-brief.spec.ts"
BRIEF_SCRIPTS_OFF_TEST = PAGES / "test" / "govuk" / "scripts-off" / "case-brief.spec.ts"
HISTORY_TEST = PAGES / "test" / "govuk" / "case-history.test.ts"
HISTORY_KEYBOARD_TEST = PAGES / "test" / "govuk" / "keyboard" / "case-history.spec.ts"
HISTORY_SCRIPTS_OFF_TEST = PAGES / "test" / "govuk" / "scripts-off" / "case-history.spec.ts"
HISTORY_MODULE = PAGES / "server" / "caseHistory.ts"
SETTINGS_WORDS = PAGES / "server" / "views" / "caseSettingsWords.ts"

#: Each closed field's allowed values: the page's list (in `casesWords.ts`) and where the model's own are defined (an enum's members'
#: values, or a `Literal` alias), so a value added to a model fails here and never reaches a reader's page as "could not be read".
VALUES: dict[str, tuple[str, Path, str]] = {
    "LEVELS": ("AccessLevel", INVESTIGATIONS, "enum"),
    "PACKS": ("DomainPack", DOMAIN, "literal"),
    "STATUSES": ("RequirementStatus", CASE_BRIEF, "literal"),
    "KINDS": ("AttachmentKind", CASE_BRIEF, "literal"),
    "DATASET_KINDS": ("DatasetKind", DATASETS, "literal"),
}

SECTION = "## Scenario CS"
ID = re.compile(r"^CS\d+$")
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(CS\d+): """)
PAGE_TEST_NAME = "cases.test.ts"
NEW_PAGE_TEST_NAME = "cases-new.test.ts"
PATH = "/cases"
READ_IDS = [f"CS{n}" for n in range(1, 27)]
NEW_IDS = [f"CS{n}" for n in range(27, 45)]
#: The saved views' rows (slice GR1d), proved by their own page test.
VIEWS_IDS = [f"CS{n}" for n in range(45, 62)]
# R90 (FS8, 5 December 2026): CS70 to CS72 were folded into CS62 to CS69 when the page was remade.
SETTINGS_IDS = [f"CS{n}" for n in (*range(62, 70), 73)]
CHANGE_IDS = [f"CS{n}" for n in range(74, 86)]
#: Changing the brief (slice GR1g1), proved by its own page test.
BRIEF_IDS = [f"CS{n}" for n in range(86, 101)]
#: A requirement's attachments (slice GR1g2), proved by their own page test.
ATTACH_IDS = [f"CS{n}" for n in range(101, 111)]
# Slice GR1e2: restoring a step, on the history's own page (`/cases/history`, the `case-history` row).
HISTORY_IDS = [f"CS{n}" for n in range(111, 123)]
EXPECTED_IDS = READ_IDS + NEW_IDS + VIEWS_IDS + SETTINGS_IDS + CHANGE_IDS + BRIEF_IDS + ATTACH_IDS + HISTORY_IDS
SETTINGS_TEST_NAME = "case-settings.test.ts"
CHANGE_TEST_NAME = "case-datasets-change.test.ts"
BRIEF_TEST_NAME = "case-brief.test.ts"
ATTACH_TEST_NAME = "case-brief-attach.test.ts"
HISTORY_TEST_NAME = "case-history.test.ts"
HISTORY_ROW = "case-history"
HISTORY_PATH = "/cases/history"
VIEWS_TEST_NAME = "case-views.test.ts"
LEFT_OUT = "**Left out, by field name.**"
NEW_LEFT_OUT = "**Left out of the new case form, by field name.**"
JOURNEYS = ["A7", "B14", "B21"]
ROW = "cases-and-views"
ROW_NAME = "Cases, case brief, saved views, history (also access, settings, datasets, domains, new case)"

#: Each model the page reads, and the file it is defined in.
MODELS: dict[str, Path] = {
    "InvestigationListing": APP,
    "Investigation": INVESTIGATIONS,
    "CaseBrief": CASE_BRIEF,
    "BriefRequirement": CASE_BRIEF,
    "BriefAttachment": CASE_BRIEF,
    "HistoryStepSummary": HISTORY,
}

#: What each behaviour of the page is, by id: a behaviour with no scenario is one nobody will build or test.
BRIEF: dict[str, tuple[str, ...]] = {
    "the list as a table in the Conduit's order, each name a link": ("CS1",),
    "no case: a sentence, never an empty table": ("CS2",),
    "a closed tab listed, in the reader's own words": ("CS3",),
    "one case's page: its facts and its brief, attachments by kind": ("CS4",),
    "an empty brief said in words": ("CS5",),
    "no level, other unit, no such case: one 404": ("CS6",),
    "the brief's 403: the same 404": ("CS7",),
    "one read of the case per render, as the person, no write": ("CS8",),
    "a failed read, an ended session": ("CS9",),
    "the strict reader": ("CS10",),
    "the field census": ("CS11",),
    "structure and keyboard": ("CS12",),
    "scripts off": ("CS13",),
    "the trees, the lists and the words": ("CS14",),
    "each check red against the real page with one thing changed": ("CS15",),
    "the history: each step's label, time and restorability, in the route's order": ("CS16",),
    "a label as sent, never the page's own words": ("CS17",),
    "no step: a sentence, never an empty table": ("CS18",),
    "no size, no count": ("CS19",),
    "no step identifier": ("CS20",),
    "the history's refusal: the same 404": ("CS21",),
    "one read of the history per render": ("CS22",),
    "the history's strict reader and census": ("CS23",),
    "a failed history read, an ended session": ("CS24",),
    "the history part by keyboard and scripts off": ("CS25",),
    "each history check red with one thing changed": ("CS26",),
    "a dataset chosen: one POST, a 303 and the banner": ("CS27",),
    "no new dataset offered or sent (R86)": ("CS28",),
    "an empty case name is Untitled case": ("CS29",),
    "the name trimmed, nothing refused": ("CS30",),
    "the packs sent as ticked, by id": ("CS31",),
    "none ticked: an empty list sent and the core model said": ("CS32",),
    "no dataset chosen said against the choice": ("CS33",),
    "a dataset not of the unit said against the choice": ("CS34",),
    "offered by create_case alone": ("CS35",),
    "no dataset: a data engineer loads data, no form": ("CS36",),
    "no anti-forgery token: nothing sent": ("CS37",),
    "no answer, a failure, an ended session": ("CS38",),
    "one case, one POST, one banner": ("CS39",),
    "the form by keyboard": ("CS40",),
    "the form with scripts off": ("CS41",),
    "no dataset id outside a value": ("CS42",),
    "the new case's census, addresses and trees": ("CS43",),
    "New case's checks red, and the fixture refusing as the route does": ("CS44",),
    # FC1 (the owner's R96; the conductor's ruling C-0154, Q1 (a)): the list went; these rows prove it gone, the save form kept.
    "no saved view read, listed or linked on a case's page; the save form at #saved-views": ("CS45",),
    "the case's views as a page of their own: a path nothing serves": ("CS46",),
    "a view saved: said once, by name, with a link to its page": ("CS47",),
    "a save's answer not read: said saved, unlinked; neither a retired case's nor a load's id drawn": ("CS48",),
    "no whiteboards sentence; the case's whiteboards a part of the case": ("CS49",),
    "saving a filtered view, and its errors": ("CS50", "CS51", "CS52"),
    "no share and no delete: each posted, the 404 page and nothing sent": ("CS53", "CS54"),
    "the views' refusals": ("CS55",),
    "the views' strict reader and census": ("CS56", "CS57"),
    "the anti-forgery token on every write": ("CS58",),
    "the views' reads per render": ("CS59",),
    "the views by keyboard and with scripts off": ("CS60",),
    "each views check red with one thing changed": ("CS61",),
    "the Author holding work_cases: name, dataset, unit, Author, who works it, history": ("CS62",),
    "an Editor, a Reports viewer, an Author without work_cases: no Change, no Hand over": ("CS63",),
    "Change name: one PATCH, a 303, said once; refusals said": ("CS64",),
    "Hand over: the candidates by name, one PUT, a 303, said once": ("CS65",),
    "the edits offered to the Author holding work_cases alone": ("CS66",),
    "the settings page's reads, once each, the case's first": ("CS67",),
    "the settings census": ("CS68",),
    "the settings page whole with scripts off, by keyboard, no account id": ("CS69",),
    "each settings check red, the fixture refusing a Hand over as the route does": ("CS73",),
    "a change of what the case reads: one PUT of one id, a 303, the route's name in the banner": ("CS74",),
    "the radios by datasetLabel, in the route's order, the current one checked": ("CS75",),
    "no choice or two: said, nothing sent": ("CS76",),
    "the home case's 409 in the page's words": ("CS77",),
    "the dataset refusal and any other in the page's words": ("CS78",),
    "the domain models never offered, never sent": ("CS79",),
    "the form offered to the Author holding share_case alone": ("CS80",),
    "the anti-forgery token on the change": ("CS81",),
    "the fixture refusing as the datasets route does": ("CS82",),
    "the settings page's reads with the change offered": ("CS83",),
    "the change by keyboard and with scripts off": ("CS84",),
    "each change check red with one thing changed": ("CS85",),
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
        if not line.startswith("| CS"):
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
NOT_SENT = re.compile(r"export const NOT_SENT[^=]*= \[([^\]]*)\]")


def names(listed: str) -> list[str]:
    return re.findall(r'"([^"]+)"', listed)


def census_of(words: str) -> dict[str, tuple[list[str], list[str]]]:
    """`{model: (drawn, left out)}` as the page's words module declares them (`CENSUS` in `casesWords.ts`)."""
    block = re.search(r"export const CENSUS = \{(.*?)\n\} as const;", words, flags=re.DOTALL)
    if block is None:
        return {}
    return {m.group(1): (names(m.group(2)), names(m.group(3))) for m in CENSUS_LINE.finditer(block.group(1))}


def left_out_sentence(section: str, heading: str = LEFT_OUT) -> dict[str, list[str]]:
    """`{model: [field, ...]}` from the scenario's paragraph under `heading`: each `Of `Model`:` part, its backticked fields."""
    para = next((p for p in section.split("\n\n") if p.startswith(heading)), "")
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


def inputs() -> dict[str, Any]:
    """Everything `problems` reads, as text or parsed data: a plant changes one entry."""
    return {
        "spec_08": read(SPEC_08),
        "functions": yaml.safe_load(read(FUNCTIONS))["functions"],
        "routes": tree_parity.govuk_tree_routes(),
        "page_test": read(PAGE_TEST),
        "new_page_test": read(NEW_PAGE_TEST),
        "keyboard": read(KEYBOARD_TEST),
        "scripts_off": read(SCRIPTS_OFF_TEST),
        "app": read(APP),
        "datasets": read(DATASETS),
        "rights": read(RIGHTS),
        "shared_cases": read(SHARED_CASES),
        "views_test": read(VIEWS_TEST) if VIEWS_TEST.is_file() else "",
        "settings_test": read(SETTINGS_TEST) if SETTINGS_TEST.is_file() else "",
        "change_test": read(CHANGE_TEST) if CHANGE_TEST.is_file() else "",
        "brief_test": read(BRIEF_TEST),
        "attach_test": read(ATTACH_TEST),
        "brief_keyboard": read(BRIEF_KEYBOARD_TEST),
        "brief_scripts_off": read(BRIEF_SCRIPTS_OFF_TEST),
        "history_test": read(HISTORY_TEST),
        "history_keyboard": read(HISTORY_KEYBOARD_TEST),
        "history_scripts_off": read(HISTORY_SCRIPTS_OFF_TEST),
        "history_module": read(HISTORY_MODULE),
        "settings_words": read(SETTINGS_WORDS) if SETTINGS_WORDS.is_file() else "",
        "views_words": read(VIEWS_WORDS) if VIEWS_WORDS.is_file() else "",
        "view_models": read(CASE_VIEWS),
        "page_module": read(PAGE_MODULE),
        "page_list": read(PAGE_LIST),
        "words": read(WORDS),
        "models": {name: read(path) for name, path in MODELS.items()},
        "value_sources": {path: read(path) for _, path, _ in VALUES.values()},
        "history": read(HISTORY),
        "history_labels": read(HISTORY_LABELS),
        "fixture": read(FIXTURE),
    }


# ---------------------------------------------------------------------------------------------------- the checks


def scenario_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    section = section_of(data["spec_08"])
    if not section:
        return [f"spec/08 has no section headed {SECTION!r}"]
    rows = rows_of(section)
    if not rows:
        return ["the scenario CS section has no table row"]
    for row_id, cells in rows.items():
        if not ID.match(row_id):
            found.append(f"{row_id} is not an id of the form CS<number>")
        behaviour, read_from, page_test, tree = cells
        if not behaviour:
            found.append(f"{row_id} says no behaviour")
        if tree != "GOV.UK":
            found.append(f"{row_id} runs on {tree!r}: the cases page is the GOV.UK tree's")
        if not read_from:
            found.append(f"{row_id} says nothing of what it was read from")
        wanted = (
            NEW_PAGE_TEST_NAME
            if row_id in NEW_IDS
            else VIEWS_TEST_NAME
            if row_id in VIEWS_IDS
            else SETTINGS_TEST_NAME
            if row_id in SETTINGS_IDS
            else CHANGE_TEST_NAME
            if row_id in CHANGE_IDS
            else BRIEF_TEST_NAME
            if row_id in BRIEF_IDS
            else ATTACH_TEST_NAME
            if row_id in ATTACH_IDS
            else HISTORY_TEST_NAME
            if row_id in HISTORY_IDS
            else PAGE_TEST_NAME
        )
        if wanted not in page_test:
            found.append(f"{row_id} names no page test: {wanted}")
    if list(rows) != EXPECTED_IDS:
        found.append(f"the scenario's ids are {list(rows)}, not {EXPECTED_IDS}")
    for behaviour, ids in BRIEF.items():
        for row_id in ids:
            if row_id not in rows:
                found.append(f"the behaviour {behaviour!r} has no scenario {row_id}")
    for key, file, ids in (
        ("page_test", PAGE_TEST_NAME, READ_IDS),
        ("new_page_test", NEW_PAGE_TEST_NAME, NEW_IDS),
        ("views_test", VIEWS_TEST_NAME, VIEWS_IDS),
        ("settings_test", SETTINGS_TEST_NAME, SETTINGS_IDS),
        ("change_test", CHANGE_TEST_NAME, CHANGE_IDS),
        ("brief_test", BRIEF_TEST_NAME, BRIEF_IDS),
        ("attach_test", ATTACH_TEST_NAME, ATTACH_IDS),
        ("history_test", HISTORY_TEST_NAME, HISTORY_IDS),
    ):
        named_in_test = set(TITLE.findall(data[key]))
        for row_id in sorted((set(rows) & set(ids)) - named_in_test):
            found.append(f"{row_id} names {file} but no case of it is titled {row_id}")
        for row_id in sorted(named_in_test - (set(rows) & set(ids))):
            found.append(f"{file} has a case titled {row_id}, which is no scenario of its own")
    # New case's walk by keyboard and with scripts off, each in a case that names its scenario (rule 13).
    for key, row_id, file in (
        ("keyboard", "CS40", "keyboard/cases.spec.ts"),
        ("scripts_off", "CS41", "scripts-off/cases.spec.ts"),
        # The settings page's link, followed by keyboard with scripts on and off (slice GR1f1, rule 13).
        ("keyboard", "CS69", "keyboard/cases.spec.ts"),
        ("scripts_off", "CS69", "scripts-off/cases.spec.ts"),
        # Changing what a case reads, by keyboard with scripts on and off (slice GR1f3, rule 13).
        ("keyboard", "CS84", "keyboard/cases.spec.ts"),
        ("scripts_off", "CS84", "scripts-off/cases.spec.ts"),
        # Changing the brief, by keyboard with scripts on and off (slice GR1g1, rule 13).
        ("brief_keyboard", "CS99", "keyboard/case-brief.spec.ts"),
        ("brief_scripts_off", "CS98", "scripts-off/case-brief.spec.ts"),
        # A requirement's attachments, by keyboard with scripts on and off (slice GR1g2, rule 13).
        ("brief_keyboard", "CS110", "keyboard/case-brief.spec.ts"),
        ("brief_scripts_off", "CS110", "scripts-off/case-brief.spec.ts"),
        # Restoring a step, by keyboard with scripts on and off (slice GR1e2, rule 13).
        ("history_keyboard", "CS121", "keyboard/case-history.spec.ts"),
        ("history_scripts_off", "CS121", "scripts-off/case-history.spec.ts"),
    ):
        if not re.search(rf'\btest\("[^"\n]*\b{row_id}\b', data[key]):
            found.append(f"{file} has no case naming {row_id}")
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
        ("the brief's refusal", "gets the very same 404 page"),
        ("the closed tab", 'with the words "You closed this case\'s tab" after its name'),
        ("read-only", "read-only"),
        ("the Default tree", "answers `/cases` as a path nothing serves"),
        ("the filtering rule", "filters nothing after the answer comes"),
        ("attachments by kind", "an attachment said by its kind alone"),
        ("the history", "**its history**"),
        ("no restore", "It restores nothing"),
        ("the history's refusal", "and so does a refusal of the history's read"),
        ("no size or count", "The history says no size and no count of anything"),
        ("what New case is", "**New case (slice GR1b; R86, 5 December 2026).**"),
        ("who is offered it", "**when `GET /v1/me/rights` holds `create_case`**"),
        ("that it makes no dataset", "**It makes no dataset**"),
        ("the write pattern", "**A write is post, then a `303` to a `GET`**"),
        ("the refusal against the choice", "**said against the choice**"),
        ("that no route says which datasets have a live model", "**No route says to whoever may make a case which datasets have a live domain model**"),
        ("that the boxes are always sent", "**always sends the boxes**"),
        ("that the maker is not named", "names no maker"),
        ("the saved views", "**The saved views (slice GR1d).**"),
        ("who may see the saved views", "**Who may see the saved views.**"),
        ("the saved views' census", "**The saved views' census, by field name.**"),
        ("that FC1 took the list away", "**FC1 took the list away**"),
        ("no entity types", "so the form offers the date window alone and says so"),
        ("who made a view", "who made a view is never shown"),
        ("that a converted or merged view's id is never drawn", "**the page never draws either id**"),
        ("the settings page", "**A case's settings and access (slice GR1f1).**"),
        ("that the settings page reads before it writes", "**The settings page reads before it writes.**"),
        ("changing what a case reads", "**Changing what a case reads (slice GR1f3).**"),
        ("who may change what a case reads", "**Who may change what a case reads.**"),
        ("the change's one call", "**The form sends exactly one `PUT /v1/investigations/{id}/datasets`"),
        ("who is offered the change", "**to the case's Author who holds the right to share cases**"),
        ("the datasets change's census", "**The datasets change's census, by field name.**"),
        ("who may see the settings page", "**Who may see the settings page.**"),
        ("the settings census", "**The settings census, by field name.**"),
        ("that a 403 of the access read is no failure", "the refusal is never said as a failure"),
        ("that the access history is left out", "The access history is left out"),
        ("restoring a step", "**Restoring a step of the history (slice GR1e2).**"),
        ("the history's own page", "**The history's own page is `/cases/history?case=<id>`**"),
        ("who is offered Restore", "**For a reader at the Editor level or above, each step the route sends as `restorable` has a *Restore* link**"),
        ("the restore's one call", "**one `POST /v1/investigations/{id}/history/{step}` with no body**"),
        ("who may restore", "**Who may restore.**"),
        ("the history page's census", "**The history page's census, by field name.**"),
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
    if ids != JOURNEYS + EXPECTED_IDS or ids[len(JOURNEYS) :] != list(rows_of(section_of(data["spec_08"]))):
        found.append(f"the {ROW} row's scenario is {row['scenario']!r}, not its journeys and the section's ids")
    # Slice GR1e2, the row's last part, writes its route (its draft: "it writes `/cases` as that row's route").
    if row["route"] != PATH:
        found.append(f"the {ROW} row has the route {row['route']!r}, not {PATH}: slice GR1e2 completes the function")
    if row["status"] != "planned":
        found.append(f"the {ROW} row's status is {row['status']!r}, not planned")
    if row["name"] != ROW_NAME:
        found.append(f"the {ROW} row's name has moved: only its scenario is this slice's to fill")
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
    # The history's own page is a row of its own (one id is one page in a tree), whose route stays empty until I8.
    history = rows.get(HISTORY_ROW)
    if history is None:
        return [*found, f"the {HISTORY_ROW} row is missing"]
    history_ids = [item.strip() for item in history["scenario"].split(",") if item.strip()]
    if history_ids != HISTORY_IDS:
        found.append(f"the {HISTORY_ROW} row's scenario is {history['scenario']!r}, not {', '.join(HISTORY_IDS)}")
    if history["route"] != "" or history["status"] != "planned" or history["slice"] != "GR1e2":
        found.append(f"the {HISTORY_ROW} row is not GR1e2's, planned, with its route empty until I8")
    return found


def route_problems(data: dict[str, Any]) -> list[str]:
    # The page's own path is in the tree's route list, once. Whether the list and the pages that name the GOV.UK tree agree is
    # checked in one place, `apps/pages/test/govuk/help.test.ts` (HP9), from the files themselves, so a page added to the tree
    # edits no other page's test (`test_route_pins.py`).
    found: list[str] = []
    for path in (PATH, HISTORY_PATH):
        if data["routes"].count(path) != 1:
            found.append(f"the route list {data['routes']!r} holds {path} {data['routes'].count(path)} times, not once")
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
    if not re.search(r"\bcasesPage\b", data["page_list"]):
        found.append("the one table of pages (pageList.ts) does not hold the cases page")
    # The history's own page (slice GR1e2): its row's id, its path, the GOV.UK tree alone, GET and POST alone, in the table.
    for label, needle in (
        ("its id", f'id: "{HISTORY_ROW}"'),
        ("its path", f'path: "{HISTORY_PATH}"'),
        ("the GOV.UK tree alone", 'trees: ["govuk"]'),
        ("GET and POST alone", 'methods: ["GET", "POST"]'),
    ):
        if needle not in data["history_module"]:
            found.append(f"the history page's module does not name {label}: {needle!r}")
    # In the list itself, not only imported: an import with no entry in `PAGES` serves nothing.
    if not re.search(r"PAGES[^=]*=\s*\[[^\]]*\bcaseHistoryPage\b", data["page_list"]):
        found.append("the one table of pages (pageList.ts) does not hold the history page")
    return found


def census_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    census = census_of(data["words"])
    sentence = left_out_sentence(section_of(data["spec_08"]))
    not_sent_block = NOT_SENT.search(data["words"])
    not_sent = set(names(not_sent_block.group(1))) if not_sent_block else None
    if not_sent is None:
        found.append("casesWords.ts declares no NOT_SENT list")
    all_excluded: set[str] = set()
    for model, source in data["models"].items():
        parsed = model_fields(source, model)
        if parsed is None:
            found.append(f"the model {model} is not in its source")
            continue
        fields, excluded = parsed
        all_excluded |= excluded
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
        if sorted(sentence.get(model, [])) != sorted(left):
            found.append(
                f"the scenario's left-out sentence names {sentence.get(model, [])} of {model}, the page leaves out {left}"
            )
    if not_sent is not None and not_sent != all_excluded:
        found.append(f"NOT_SENT is {sorted(not_sent)}, but the fields never on the wire are {sorted(all_excluded)}")
    for model in sorted(set(sentence) - set(data["models"])):
        found.append(f"the scenario's left-out sentence names {model}, which the page does not read")
    return found


VIEWS_READ_LINE = re.compile(
    r"^\s*(\w+): \{ drawn: \[([^\]]*)\], used: \[([^\]]*)\], left: \[([^\]]*)\] \},?$", re.MULTILINE
)
VIEWS_SENT_LINE = re.compile(r"^\s*(\w+): \{ sent: \[([^\]]*)\], unsent: \[([^\]]*)\] \},?$", re.MULTILINE)
#: The models the saved views read and the ones the save form sends, all in `packages/schemas/case_views.py`.
VIEWS_READ = ("CaseView", "ViewFilter")
VIEWS_SENT = ("CaseViewInput", "ViewFilter")


def views_census_of(words: str) -> tuple[dict[str, dict[str, list[str]]], dict[str, dict[str, list[str]]]]:
    """`VIEWS_CENSUS` (read: drawn, used, left) and `INPUT_CENSUS` (sent: sent, unsent) as `caseViewsWords.ts` declares them."""
    read_block = re.search(r"export const VIEWS_CENSUS = \{(.*?)\n\} as const;", words, flags=re.DOTALL)
    sent_block = re.search(r"export const INPUT_CENSUS = \{(.*?)\n\} as const;", words, flags=re.DOTALL)
    read_census = {
        m.group(1): {"drawn": names(m.group(2)), "used": names(m.group(3)), "left out": names(m.group(4))}
        for m in VIEWS_READ_LINE.finditer(read_block.group(1) if read_block else "")
    }
    sent_census = {
        m.group(1): {"sent": names(m.group(2)), "never sent": names(m.group(3))}
        for m in VIEWS_SENT_LINE.finditer(sent_block.group(1) if sent_block else "")
    }
    return read_census, sent_census


def views_sentence(section: str) -> dict[tuple[str, str], dict[str, list[str]]]:
    """`{("Read" | "Sent", model): {clause: [field, ...]}}` from the scenario's saved views' census paragraph."""
    para = next((p for p in section.split("\n\n") if p.startswith("**The saved views' census, by field name.**")), "")
    out: dict[tuple[str, str], dict[str, list[str]]] = {}
    for m in re.finditer(r"(Read|Sent), of `(\w+)`: (.*?)(?=(?:Read|Sent), of `|$)", para, flags=re.DOTALL):
        clauses: dict[str, list[str]] = {}
        for clause in re.sub(r"\([^)]*\)", "", m.group(3)).split(";"):
            head = re.match(r"\s*(drawn|used|left out|never sent|sent)\b(.*)", clause, flags=re.DOTALL)
            if head:
                clauses[head.group(1)] = re.findall(r"`(\w+)`", head.group(2))
        out[(m.group(1), m.group(2))] = clauses
    return out


def views_census_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    if not data["views_words"]:
        return ["the saved views' words module (caseViewsWords.ts) is not a file"]
    read_census, sent_census = views_census_of(data["views_words"])
    sentence = views_sentence(section_of(data["spec_08"]))
    for how, models, census in (("Read", VIEWS_READ, read_census), ("Sent", VIEWS_SENT, sent_census)):
        for model in models:
            parsed = model_fields(data["view_models"], model)
            if parsed is None:
                found.append(f"the model {model} is not in case_views.py")
                continue
            fields = set(parsed[0])
            declared = census.get(model)
            if declared is None:
                found.append(f"the saved views' census has no {how.lower()} line for {model}")
                continue
            named = [field for clause in declared.values() for field in clause]
            for field in sorted(fields - set(named)):
                found.append(f"{how}: {model}.{field} is in no clause of the saved views' census")
            for field in sorted(set(named) - fields):
                found.append(f"{how}: the saved views' census names {model}.{field}, which the model does not have")
            for field in sorted({f for f in named if named.count(f) > 1}):
                found.append(f"{how}: the saved views' census has {model}.{field} in two clauses")
            said = sentence.get((how, model))
            if said is None:
                found.append(f"the scenario's saved views' census does not say what of {model} is {how.lower()}")
            elif {k: sorted(v) for k, v in said.items()} != {k: sorted(v) for k, v in declared.items()}:
                found.append(f"{how}: the scenario's census of {model} is {said}, the page's is {declared}")
    return found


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
            found.append(f"casesWords.ts declares no {listed} list")
            continue
        model = model_values(data["value_sources"][path], name, how)
        if model is None:
            found.append(f"{name} is not in {path.name}")
        elif sorted(names(page.group(1))) != sorted(model):
            found.append(f"the page's {listed} are {names(page.group(1))}, but {name} holds {model}")
    return found


def shown_labels(source: str) -> list[str] | None:
    """The labels `GET /history` can send, from `history_labels.py`: the strings the names in `FIXED_LABELS` stand for, and `CHANGED`."""
    tree = ast.parse(source)
    strings: dict[str, str] = {}
    fixed: list[str] | None = None
    for node in tree.body:
        if not (isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name)):
            continue
        name, value = node.targets[0].id, node.value
        if isinstance(value, ast.Constant) and isinstance(value.value, str):
            strings[name] = value.value
        if name == "FIXED_LABELS" and isinstance(value, ast.Call) and value.args and isinstance(value.args[0], ast.Set):
            fixed = [e.id for e in value.args[0].elts if isinstance(e, ast.Name)]
    if fixed is None or "CHANGED" not in strings or any(n not in strings for n in fixed):
        return None
    return [strings[n] for n in fixed] + [strings["CHANGED"]]


def not_restorable(source: str) -> list[str] | None:
    """The labels whose steps the route sends as `restorable: false` (`history_labels.py`'s `NOT_RESTORABLE`)."""
    strings: dict[str, str] = {}
    for node in ast.parse(source).body:
        if isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name):
            name, value = node.targets[0].id, node.value
            if isinstance(value, ast.Constant) and isinstance(value.value, str):
                strings[name] = value.value
            if name == "NOT_RESTORABLE" and isinstance(value, ast.Call) and value.args and isinstance(value.args[0], ast.Set):
                names_ = [e.id for e in value.args[0].elts if isinstance(e, ast.Name)]
                return [strings[n] for n in names_ if n in strings] if all(n in strings for n in names_) else None
    return None


SHOWN = "_SHOWN_LABELS = FIXED_LABELS | {CHANGED}"


def labels_problems(data: dict[str, Any]) -> list[str]:
    """The page (`HISTORY_LABELS`) and the fixture (`SHOWN_LABELS`) allow exactly the labels the route can send, and the fixture's
    `NOT_RESTORABLE` is the route's (the page reads `restorable` itself and holds no such list)."""
    found: list[str] = []
    route = shown_labels(data["history_labels"])
    if route is None:
        return ["history_labels.py has no FIXED_LABELS of named strings, or no CHANGED"]
    if SHOWN not in data["history"]:
        found.append(f"history.py no longer shows {SHOWN!r}: the labels the route can send are not read from here")
    for key, listed, where in (("words", "HISTORY_LABELS", "casesWords.ts"), ("fixture", "SHOWN_LABELS", "casesConduit.ts")):
        page = re.search(rf"export const {listed}(?::[^=]*)? = \[([^\]]*)\]", data[key])
        if page is None:
            found.append(f"{where} declares no {listed} list")
        elif sorted(names(page.group(1))) != sorted(route):
            found.append(f"{where}'s {listed} are {sorted(names(page.group(1)))}, but the route can send {sorted(route)}")
    route_fixed = not_restorable(data["history_labels"])
    fixture_fixed = re.search(r"export const NOT_RESTORABLE(?::[^=]*)? = \[([^\]]*)\]", data["fixture"])
    if route_fixed is None:
        found.append("history_labels.py has no NOT_RESTORABLE of named strings")
    elif fixture_fixed is None:
        found.append("casesConduit.ts declares no NOT_RESTORABLE list")
    elif sorted(names(fixture_fixed.group(1))) != sorted(route_fixed):
        found.append(f"casesConduit.ts's NOT_RESTORABLE is {sorted(names(fixture_fixed.group(1)))}, but the route's is {sorted(route_fixed)}")
    return found


#: R86 (5 December 2026): a field of `CreateInvestigationInput` the route reads only to refuse, which the page never sends.
REFUSED_ONLY = {"new_dataset_name"}
#: R97 (FS5): New case's purpose and questions, which the route takes and checks; the page's form adds
#: them in FE11 (Case settings and New case: the purpose and questions form). Named here, not left
#: silent: each must still be a field of the route's body, or this exception is stale.
FE11_ADDS = {"purpose", "questions"}


def new_case_census_problems(data: dict[str, Any]) -> list[str]:
    """The new case form's census: `Dataset` drawn or left out as the scenario says, and the page sending exactly the fields of
    `CreateInvestigationInput`."""
    found: list[str] = []
    block = re.search(r"export const NEW_CASE_CENSUS = \{(.*?)\n\} as const;", data["words"], flags=re.DOTALL)
    census = {m.group(1): (names(m.group(2)), names(m.group(3))) for m in CENSUS_LINE.finditer(block.group(1))} if block else {}
    parsed = model_fields(data["datasets"], "Dataset")
    if parsed is None or "Dataset" not in census:
        return ["the Dataset model or the page's census of it is missing"]
    fields, excluded = parsed
    if excluded:
        found.append(f"Dataset has fields never on the wire ({sorted(excluded)}), which the page's reader would require")
    drawn, left = census["Dataset"]
    for field in sorted(set(fields) - set(drawn) - set(left)):
        found.append(f"Dataset.{field} is neither drawn by the form nor named as left out")
    for field in sorted((set(drawn) | set(left)) - set(fields)):
        found.append(f"the census names Dataset.{field}, which the model does not have")
    for field in sorted(set(drawn) & set(left)):
        found.append(f"the census has Dataset.{field} both drawn and left out")
    sentence = left_out_sentence(section_of(data["spec_08"]), NEW_LEFT_OUT)
    if sorted(sentence.get("Dataset", [])) != sorted(left):
        found.append(f"the scenario's left-out sentence names {sentence.get('Dataset', [])} of Dataset, the form leaves out {left}")
    sent = re.search(r"export const CREATE_FIELDS = \[([^\]]*)\]", data["words"])
    body = model_fields(data["app"], "CreateInvestigationInput")
    if sent is None or body is None:
        found.append("the page's CREATE_FIELDS or the route's CreateInvestigationInput is missing")
    elif sorted(names(sent.group(1))) != sorted(set(body[0]) - REFUSED_ONLY - FE11_ADDS):
        found.append(f"the page sends {names(sent.group(1))}, but CreateInvestigationInput holds {body[0]}")
    for field in sorted(FE11_ADDS - set(body[0] if body else [])):
        found.append(f"FE11_ADDS names {field}, which CreateInvestigationInput no longer holds")
    # R86: the field the route reads only to refuse is still there, and still said so; once it goes, so does this exception.
    for field in sorted(REFUSED_ONLY & set(body[0] if body else [])):
        if f"`{field}` is still read only to refuse it" not in data["app"]:
            found.append(f"CreateInvestigationInput holds {field}, which the route no longer says it reads only to refuse")
    return found


def _one_of(source: str, pattern: str) -> str | None:
    found = re.search(pattern, source, flags=re.DOTALL)
    return None if found is None else found.group(1)


def route_word_problems(data: dict[str, Any]) -> list[str]:
    """What the page says or asks for in the route's place is the route's own: its default name, its refusal's code, its right."""
    pairs = (
        (
            "the untitled name",
            _one_of(data["shared_cases"], r'export const UNTITLED_CASE = "([^"]+)"'),
            _one_of(data["app"], r'\nDEFAULT_CASE_NAME = "([^"]+)"'),
        ),
        (
            "the dataset refusal's code",
            _one_of(data["words"], r'export const DATASET_REFUSED = "([^"]+)"'),
            _one_of(data["app"], r'async def _dataset_refused_handler\(.*?content=\{"error": "([^"]+)"\}'),
        ),
        (
            "the right to make a case",
            _one_of(data["words"], r'export const CREATE_CASE = "([^"]+)"'),
            _one_of(data["rights"], r'\n    CREATE_CASE = "([^"]+)"'),
        ),
    )
    found = [f"{label}: the page has {ours!r}, the route {theirs!r}" for label, ours, theirs in pairs if ours is None or ours != theirs]
    gate = r'@app\.post\(\s*"/v1/investigations",[^@]*?dependencies=\[Depends\(require_right\(Right\.CREATE_CASE\)\)\]'
    if not re.search(gate, data["app"]):
        found.append("POST /v1/investigations is not behind require_right(Right.CREATE_CASE)")
    return found


#: The models the settings page reads (slice GR1f1), and the file each is defined in.
SETTINGS_MODELS: dict[str, Path] = {"AccessView": APP, "Dataset": DATASETS}
SETTINGS_SENTENCE = "**The settings census, by field name.**"


def settings_sentence(section: str) -> dict[str, dict[str, list[str]]]:
    """`{model: {"drawn" | "left out": [field, ...]}}` from the scenario's settings census paragraph."""
    para = next((p for p in section.split("\n\n") if p.startswith(SETTINGS_SENTENCE)), "")
    out: dict[str, dict[str, list[str]]] = {}
    for m in re.finditer(r"Read, of `(\w+)`: (.*?)(?=Read, of `|$)", para, flags=re.DOTALL):
        clauses: dict[str, list[str]] = {}
        for clause in re.sub(r"\([^)]*\)", "", m.group(2)).split(";"):
            head = re.match(r"\s*(drawn|left out)\b(.*)", clause, flags=re.DOTALL)
            if head:
                clauses[head.group(1)] = re.findall(r"`(\w+)`", head.group(2))
        out[m.group(1)] = clauses
    return out


def settings_census_problems(data: dict[str, Any]) -> list[str]:
    """`SETTINGS_CENSUS` in `caseSettingsWords.ts` against `AccessView` (app.py) and `Dataset` (datasets.py), and the scenario's
    settings census sentence against both."""
    if not data["settings_words"]:
        return ["the settings page's words module (caseSettingsWords.ts) is not a file"]
    block = re.search(r"export const SETTINGS_CENSUS = \{(.*?)\n\} as const;", data["settings_words"], flags=re.DOTALL)
    census = {m.group(1): (names(m.group(2)), names(m.group(3))) for m in CENSUS_LINE.finditer(block.group(1) if block else "")}
    sentence = settings_sentence(section_of(data["spec_08"]))
    found: list[str] = []
    for model, source in (("AccessView", data["app"]), ("Dataset", data["datasets"])):
        parsed = model_fields(source, model)
        if parsed is None:
            found.append(f"the model {model} is not in its source")
            continue
        fields, excluded = parsed
        if excluded:
            found.append(f"{model} has fields never on the wire ({sorted(excluded)}), which the page's reader would require")
        if model not in census:
            found.append(f"the settings census has no line for {model}")
            continue
        drawn, left = census[model]
        for field in sorted(set(fields) - set(drawn) - set(left)):
            found.append(f"{model}.{field} is neither drawn by the settings page nor named as left out")
        for field in sorted((set(drawn) | set(left)) - set(fields)):
            found.append(f"the settings census names {model}.{field}, which the model does not have")
        for field in sorted(set(drawn) & set(left)):
            found.append(f"the settings census has {model}.{field} both drawn and left out")
        said = sentence.get(model)
        if said is None:
            found.append(f"the scenario's settings census does not say what of {model} is drawn")
        elif sorted(said.get("drawn", [])) != sorted(drawn) or sorted(said.get("left out", [])) != sorted(left):
            found.append(f"the scenario's settings census of {model} is {said}, the page's is drawn {drawn}, left {left}")
    for model in sorted(set(sentence) - set(SETTINGS_MODELS)):
        found.append(f"the scenario's settings census names {model}, which the settings page does not read")
    return found


FROM_THE_DATASET_WORDS = "These come from the dataset's domain model, and change there, in the Ingest Studio."


def shared_sentence_problems(data: dict[str, Any]) -> list[str]:
    """The domains' sentence is the shared package's, written once (slice GR1f1): the settings page imports it. (The React panel that
    imported it too went with the workspace in 0.7.5 slice D3.)"""
    found: list[str] = []
    if f'export const FROM_THE_DATASET = "{FROM_THE_DATASET_WORDS}"' not in data["shared_cases"]:
        found.append("the shared package does not define FROM_THE_DATASET")
    if FROM_THE_DATASET_WORDS in data["settings_words"]:
        found.append("caseSettingsWords.ts writes the domains' sentence again rather than importing it")
    return found


CHANGE_SENTENCE = "**The datasets change's census, by field name.**"


def change_census_problems(data: dict[str, Any]) -> list[str]:
    """What the datasets change sends (`DATASETS_CHANGE_FIELDS` in `caseSettingsWords.ts`) is exactly `CaseDatasetsRequest`'s fields,
    and the scenario's sentence names the same (slice GR1f3)."""
    found: list[str] = []
    sent = re.search(r"export const DATASETS_CHANGE_FIELDS = \[([^\]]*)\]", data["settings_words"])
    body = model_fields(data["datasets"], "CaseDatasetsRequest")
    if sent is None or body is None:
        return ["the page's DATASETS_CHANGE_FIELDS or the route's CaseDatasetsRequest is missing"]
    if sorted(names(sent.group(1))) != sorted(body[0]):
        found.append(f"the change sends {names(sent.group(1))}, but CaseDatasetsRequest holds {body[0]}")
    para = next((p for p in section_of(data["spec_08"]).split("\n\n") if p.startswith(CHANGE_SENTENCE)), "")
    said = re.search(r"Sent, of `CaseDatasetsRequest`: (.*?)(?:\.|$)", re.sub(r"\([^)]*\)", "", para))
    if said is None or sorted(re.findall(r"`(\w+)`", said.group(1))) != sorted(body[0]):
        found.append(f"the scenario's datasets change census does not name exactly {body[0]}")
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
    labels_problems,
    new_case_census_problems,
    route_word_problems,
    views_census_problems,
    settings_census_problems,
    shared_sentence_problems,
    change_census_problems,
)


# ---------------------------------------------------------------------------------------------------- the real inputs


def test_the_real_inputs_have_no_problem() -> None:
    data = inputs()
    for check in CHECKS:
        assert check(data) == [], check.__name__


def test_every_scenario_has_a_page_test_and_back() -> None:
    assert scenario_problems(inputs()) == []
    assert KEYBOARD_TEST.is_file(), "CS12 names keyboard/cases.spec.ts, which is not a file"
    assert SCRIPTS_OFF_TEST.is_file(), "CS13 names scripts-off/cases.spec.ts, which is not a file"
    section = section_of(read(SPEC_08))
    for name in ("keyboard/cases.spec.ts", "scripts-off/cases.spec.ts", "test_govuk_cases_scenario.py"):
        assert name in section, name


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(inputs()) == []


def test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off() -> None:
    assert prose_problems(inputs()) == []


def test_the_cases_row_carries_the_scenario_and_its_route() -> None:
    assert function_problems(inputs()) == []


def test_the_route_list_holds_the_page_once() -> None:
    assert route_problems(inputs()) == []


def test_the_page_module_is_the_cases_rows_at_its_path() -> None:
    assert module_problems(inputs()) == []


def test_the_field_census_is_the_models_fields() -> None:
    assert census_problems(inputs()) == []


def test_the_page_allows_exactly_the_models_values() -> None:
    assert values_problems(inputs()) == []


def test_the_page_and_the_fixture_allow_exactly_the_routes_labels() -> None:
    assert labels_problems(inputs()) == []


def test_the_new_case_census_is_the_models_fields() -> None:
    assert new_case_census_problems(inputs()) == []


def test_the_new_case_speaks_the_routes_own_words() -> None:
    assert route_word_problems(inputs()) == []


def test_the_saved_views_census_is_the_models_fields() -> None:
    assert views_census_problems(inputs()) == []


def test_the_settings_census_is_the_models_fields() -> None:
    assert settings_census_problems(inputs()) == []


def test_the_domains_sentence_is_written_once() -> None:
    assert shared_sentence_problems(inputs()) == []


def test_the_datasets_change_sends_the_models_fields() -> None:
    assert change_census_problems(inputs()) == []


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
    """A change inside Scenario CS's own section: other scenarios carry some of the same sentences."""

    def plant(data: dict[str, Any]) -> None:
        section = section_of(data["spec_08"])
        assert old in section, f"the plant's anchor {old!r} is not in Scenario CS"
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
    ("a scenario row removed", _without_row("CS6"), scenario_problems, "no scenario CS6"),
    ("a page test case with no scenario row", _without_row("CS15"), scenario_problems, "titled CS15"),
    ("a New case row removed", _without_row("CS33"), scenario_problems, "no scenario CS33"),
    ("a New case test case with no scenario row", _without_row("CS44"), scenario_problems, "titled CS44"),
    (
        "a New case retitled so its page test names no CS27",
        _replace("new_page_test", 'it("CS27: ', 'it("CS99: '),
        scenario_problems,
        "titled CS27",
    ),
    (
        "the keyboard walk naming no scenario",
        lambda d: d.update(keyboard=d["keyboard"].replace("CS40", "CS12")),
        scenario_problems,
        "no case naming CS40",
    ),
    (
        "the scripts-off walk naming no scenario",
        lambda d: d.update(scripts_off=d["scripts_off"].replace("CS41", "CS13")),
        scenario_problems,
        "no case naming CS41",
    ),
    (
        "the boxes' rule left out",
        _in_section("**always sends the boxes**", "sends the boxes"),
        prose_problems,
        "always sent",
    ),
    (
        "a field added to the dataset's model",
        _replace("datasets", '    egress: DatasetEgress = "none"\n', '    egress: DatasetEgress = "none"\n    pinned: bool = False\n'),
        new_case_census_problems,
        "Dataset.pinned is neither drawn",
    ),
    (
        "a left-out dataset field dropped from the scenario's sentence",
        _in_section("`highest_marking`, ", ""),
        new_case_census_problems,
        "left-out sentence names",
    ),
    (
        "a field added to the create's body",
        _replace("app", "    new_dataset_name: str | None = Field(", "    member_ids: list[str] | None = None\n    new_dataset_name: str | None = Field("),
        new_case_census_problems,
        "CreateInvestigationInput holds",
    ),
    (
        "the route's default name changed",
        _replace("app", 'DEFAULT_CASE_NAME = "Untitled case"', 'DEFAULT_CASE_NAME = "New case"'),
        route_word_problems,
        "the untitled name",
    ),
    (
        "the handler's code changed",
        _replace("app", 'content={"error": "dataset_refused"}', 'content={"error": "dataset_taken"}'),
        route_word_problems,
        "the dataset refusal's code",
    ),
    (
        "the route behind another right",
        _replace(
            "app",
            '''    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_right(Right.CREATE_CASE))],
)
async def create_investigation(''',
            '''    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_right(Right.SHARE_CASE))],
)
async def create_investigation(''',
        ),
        route_word_problems,
        "is not behind",
    ),
    ("a row run on the other tree", _tree_of_row("CS3", "Default"), scenario_problems, "CS3 runs on"),
    ("a case retitled so the page test names no CS4", _replace("page_test", 'it("CS4: ', 'it("CS44: '), scenario_problems, "titled CS4"),
    (
        "the refusal sentence left out",
        _in_section("**the same 404 page, words and status, as a path nothing serves**", "a refusal"),
        prose_problems,
        "the refusal",
    ),
    ("scripts off left out", _in_section("**Works with scripts off.**", "**Works.**"), prose_problems, "scripts off"),
    (
        "the closed tab's words left out",
        _in_section('with the words "You closed this case\'s tab" after its name', "marked"),
        prose_problems,
        "the closed tab",
    ),
    (
        "words a source does not hold",
        _in_section('.py` "this account has closed the case\'s tab"', '.py` "this account has hidden the case"'),
        citation_problems,
        "does not hold",
    ),
    ("the row without its scenario", _row(ROW, scenario="A7, B14, B21"), function_problems, "scenario"),
    ("the row without its journeys", _row(ROW, scenario=", ".join(EXPECTED_IDS)), function_problems, "scenario"),
    ("the cases row's route left empty", _row(ROW, route=""), function_problems, "completes the function"),
    ("the history row given a route before I8", _row(HISTORY_ROW, route=HISTORY_PATH), function_problems, "route empty until I8"),
    ("the history row missing a row's id", _row(HISTORY_ROW, scenario=", ".join(HISTORY_IDS[:-1])), function_problems, "case-history row's scenario"),
    ("a history row removed", _without_row("CS117"), scenario_problems, "no scenario"),
    ("a history page test case with no row", _without_row("CS122"), scenario_problems, "titled CS122"),
    (
        "the history's keyboard walk naming no scenario",
        lambda d: d.update(history_keyboard=d["history_keyboard"].replace("CS121", "CS12")),
        scenario_problems,
        "keyboard/case-history.spec.ts has no case naming CS121",
    ),
    ("the history path left out of the list", lambda d: d["routes"].remove(HISTORY_PATH), route_problems, "/cases/history"),
    ("the history page under another row", _replace("history_module", f'id: "{HISTORY_ROW}"', f'id: "{ROW}"'), module_problems, "history page's module does not name its id"),
    ("the history page not in the table", _replace("page_list", "  caseHistoryPage,\n", ""), module_problems, "does not hold the history page"),
    ("the restore's one call left out", _in_section("**one `POST /v1/investigations/{id}/history/{step}` with no body**", "a `POST`"), prose_problems, "the restore's one call"),
    ("the row's name moved", _row(ROW, name="Another function"), function_problems, "has moved"),
    ("the page's path listed twice", lambda d: d["routes"].append(PATH), route_problems, "not once"),
    ("the cases path left out of the list", lambda d: d["routes"].remove(PATH), route_problems, "not once"),
    ("the page at another path", _replace("page_module", f'path: "{PATH}"', 'path: "/case"'), module_problems, "its path"),
    ("the page for both trees", _replace("page_module", 'trees: ["govuk"]', 'trees: ["default", "govuk"]'), module_problems, "GOV.UK tree alone"),
    ("the page answering a PUT too", _replace("page_module", 'methods: ["GET", "POST"]', 'methods: ["GET", "POST", "PUT"]'), module_problems, "GET and POST alone"),
    ("the page not answering the form", _replace("page_module", 'methods: ["GET", "POST"]', 'methods: ["GET"]'), module_problems, "GET and POST alone"),
    ("the page under another row", _replace("page_module", f'id: "{ROW}"', 'id: "admin"'), module_problems, "its id"),
    (
        "the page left out of the table of pages",
        lambda d: d.update(page_list=d["page_list"].replace("casesPage", "somethingElse")),
        module_problems,
        "does not hold the cases page",
    ),
    # The census: a field added to the route's model, a name the page lists that the model lacks, a left-out name dropped from the
    # scenario, a field drawn and left out at once, the wire list not the model's excluded fields.
    (
        "a field added to the listing's model",
        _model("InvestigationListing", "    tab_hidden: bool = False\n", "    tab_hidden: bool = False\n    pinned: bool = False\n"),
        census_problems,
        "InvestigationListing.pinned is neither drawn",
    ),
    (
        "a field added to an attachment",
        _model("BriefAttachment", "class BriefAttachment(BaseModel):\n    kind: AttachmentKind\n", "class BriefAttachment(BaseModel):\n    kind: AttachmentKind\n    added_by: str\n"),
        census_problems,
        "BriefAttachment.added_by is neither drawn",
    ),
    (
        "a census name for no field",
        _replace("words", 'left: ["id", "created_by", "owning_unit", "domains_chosen"]', 'left: ["id", "created_by", "owning_unit", "domains_chosen", "unit"]'),
        census_problems,
        "Investigation.unit, which the model does not have",
    ),
    (
        "a left-out field dropped from the scenario's sentence",
        _in_section("`owning_unit` (a unit's identifier), ", ""),
        census_problems,
        "left-out sentence names",
    ),
    (
        "a field both drawn and left out",
        _replace("words", 'BriefAttachment: { drawn: ["kind"], left: ["id", "title"] }', 'BriefAttachment: { drawn: ["kind", "title"], left: ["id", "title"] }'),
        census_problems,
        "both drawn and left out",
    ),
    (
        "a field never on the wire read as required",
        _replace("words", 'export const NOT_SENT: readonly string[] = ["domains_chosen"]', "export const NOT_SENT: readonly string[] = []"),
        census_problems,
        "never on the wire",
    ),
    (
        "the model's exclude taken away",
        _model("Investigation", "domains_chosen: bool = Field(default=False, exclude=True)", "domains_chosen: bool = Field(default=False)"),
        census_problems,
        "never on the wire",
    ),
]


def _source(path: Path, old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        assert old in data["value_sources"][path], f"the plant's anchor {old!r} is not in {path.name}"
        data["value_sources"][path] = data["value_sources"][path].replace(old, new, 1)

    return plant


def _view_model(old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        assert old in data["view_models"], f"the plant's anchor {old!r} is not in case_views.py"
        data["view_models"] = data["view_models"].replace(old, new, 1)

    return plant


PLANTS += [
    # The saved views' census (CS57): a field added to each model, a census name for no field, a field in two clauses, the sentence
    # and the module apart, a field moved from used to left out in the module alone.
    (
        "a field added to CaseView",
        _view_model("    drawing: bool = False\n", "    drawing: bool = False\n    pinned: bool = False\n"),
        views_census_problems,
        "CaseView.pinned is in no clause",
    ),
    (
        "a field added to the input",
        _view_model("    threshold: float | None = Field(default=None, ge=0.0, le=1.0)\n", "    threshold: float | None = Field(default=None, ge=0.0, le=1.0)\n    colour: str | None = None\n"),
        views_census_problems,
        "CaseViewInput.colour is in no clause",
    ),
    (
        "a field added to the filter",
        _view_model("    valid_to: datetime | None = None\n\n    @model_validator(mode=\"after\")\n    def _a_choice_is_made", "    valid_to: datetime | None = None\n    places: list[str] | None = None\n\n    @model_validator(mode=\"after\")\n    def _a_choice_is_made"),
        views_census_problems,
        "ViewFilter.places is in no clause",
    ),
    (
        "a used field moved to left out in the module alone",
        _replace("views_words", 'used: ["created_by", "converted_from_case", "merged_load"], left: ["case_id"', 'used: ["converted_from_case", "merged_load"], left: ["created_by", "case_id"'),
        views_census_problems,
        "the scenario's census of CaseView",
    ),
    (
        "node_ids claimed as sent",
        _replace("views_words", 'sent: ["name", "filter"], unsent: ["node_ids", ', 'sent: ["name", "filter", "node_ids"], unsent: ["node_ids", '),
        views_census_problems,
        "CaseViewInput.node_ids in two clauses",
    ),
    (
        "a views left-out field dropped from the scenario's sentence",
        _in_section("`drawing` (the route sends no board)", "the board flag"),
        views_census_problems,
        "the scenario's census of CaseView",
    ),
    (
        "the views' rows proved by GR1a's test",
        _replace("views_test", 'it("CS50: ', 'it("CS500: '),
        scenario_problems,
        "CS50 names case-views.test.ts but no case of it is titled CS50",
    ),
    (
        "a dataset kind added to the model",
        _source(DATASETS, 'DatasetKind = Literal["source", "composite", "analyst_layer", "drawn"]', 'DatasetKind = Literal["source", "composite", "analyst_layer", "drawn", "shared"]'),
        values_problems,
        "DatasetKind holds",
    ),
    (
        "a kind added to the model's attachments",
        _source(CASE_BRIEF, 'AttachmentKind = Literal["trend", "pattern", "assessment", "view"]', 'AttachmentKind = Literal["trend", "pattern", "assessment", "view", "document"]'),
        values_problems,
        "AttachmentKind holds",
    ),
    (
        "a level added to the model",
        _source(INVESTIGATIONS, '    AUTHOR = "author"\n', '    AUTHOR = "author"\n    OWNER = "owner"\n'),
        values_problems,
        "AccessLevel holds",
    ),
    (
        "a pack added to the model",
        _source(DOMAIN, 'DomainPack = Literal["fibo", "niem", "stix"]', 'DomainPack = Literal["fibo", "niem", "stix", "pole"]'),
        values_problems,
        "DomainPack holds",
    ),
    (
        "a status dropped from the page",
        _replace("words", 'export const STATUSES = ["open", "answered"] as const;', 'export const STATUSES = ["open"] as const;'),
        values_problems,
        "the page's STATUSES",
    ),
    (
        "an FE11 field gone from the create's body, its exception left standing",
        _replace("app", "    purpose: str | None = None\n", ""),
        new_case_census_problems,
        "FE11_ADDS names purpose",
    ),
    (
        "a label added to the route's fixed labels",
        lambda d: d.update(history_labels=d["history_labels"].replace("        PURPOSE_EDITED,\n    }", "        PURPOSE_EDITED,\n        BRANCHED,\n    }").replace('CHANGED = "Changed"', 'CHANGED = "Changed"\nBRANCHED = "Branched"')),
        labels_problems,
        "casesWords.ts's HISTORY_LABELS",
    ),
    ("a label dropped from the page", _replace("words", '"Edited the brief", ', ""), labels_problems, "casesWords.ts's HISTORY_LABELS"),
    ("a label dropped from the fixture", _replace("fixture", '"Edited the brief", ', ""), labels_problems, "casesConduit.ts's SHOWN_LABELS"),
    (
        "a label added to the route's not-restorable set",
        _replace("history_labels", "NOT_RESTORABLE = frozenset({BRIEF_EDITED, PURPOSE_EDITED})", "NOT_RESTORABLE = frozenset({BRIEF_EDITED, PURPOSE_EDITED, REMOVED})"),
        labels_problems,
        "casesConduit.ts's NOT_RESTORABLE",
    ),
    ("the route showing labels by another rule", _replace("history", SHOWN, "_SHOWN_LABELS = FIXED_LABELS"), labels_problems, "no longer shows"),
    (
        "a field added to a history step",
        _model("HistoryStepSummary", "    restorable: bool = True\n", "    restorable: bool = True\n    size: int = 0\n"),
        census_problems,
        "HistoryStepSummary.size is neither drawn",
    ),
]


PLANTS += [
    # The settings page (slice GR1f1): its rows, its census and the shared sentence, each check shown red.
    ("a settings row removed", _without_row("CS65"), scenario_problems, "no scenario CS65"),
    (
        "a settings case retitled so its page test names no CS62",
        _replace("settings_test", 'it("CS62: ', 'it("CS620: '),
        scenario_problems,
        "CS62 names case-settings.test.ts but no case of it is titled CS62",
    ),
    (
        "the settings page's keyboard walk naming no scenario",
        lambda d: d.update(keyboard=d["keyboard"].replace("CS69", "CS12")),
        scenario_problems,
        "keyboard/cases.spec.ts has no case naming CS69",
    ),
    (
        "the settings page's scripts-off walk naming no scenario",
        lambda d: d.update(scripts_off=d["scripts_off"].replace("CS69", "CS13")),
        scenario_problems,
        "scripts-off/cases.spec.ts has no case naming CS69",
    ),
    ("the reads-first sentence left out", _in_section("**The settings page reads before it writes.**", "It is read."), prose_problems, "reads before it writes"),
    (
        "a field added to the access answer",
        _replace("app", "    names: dict[str, str] = Field(default_factory=dict)\n", "    names: dict[str, str] = Field(default_factory=dict)\n    teams: dict[str, str] | None = None\n"),
        settings_census_problems,
        "AccessView.teams is neither drawn",
    ),
    (
        "a field added to the dataset",
        _replace("datasets", '    egress: DatasetEgress = "none"\n', '    egress: DatasetEgress = "none"\n    pinned: bool = False\n'),
        settings_census_problems,
        "Dataset.pinned is neither drawn",
    ),
    (
        "a drawn access field moved to left out in the module alone",
        _replace("settings_words", 'drawn: ["unit", "authors", "names"], left: ["your_level", "dashboards"]', 'drawn: ["unit", "authors"], left: ["your_level", "dashboards", "names"]'),
        settings_census_problems,
        "the scenario's settings census of AccessView",
    ),
    (
        "a left-out dataset field dropped from the settings sentence",
        _in_section("`promotion_policy` (the Admin area's settings", "the policy (the Admin area's settings"),
        settings_census_problems,
        "the scenario's settings census of Dataset",
    ),
    (
        "the domains' sentence no longer the shared package's",
        _replace("shared_cases", "export const FROM_THE_DATASET = ", "const FROM_THE_DATASET = "),
        shared_sentence_problems,
        "does not define FROM_THE_DATASET",
    ),
]


PLANTS += [
    # Changing what a case reads (slice GR1f3): its rows, its walks and what it sends, each check shown red.
    ("a change row removed", _without_row("CS77"), scenario_problems, "no scenario CS77"),
    (
        "a change case retitled so its page test names no CS74",
        _replace("change_test", 'it("CS74: ', 'it("CS740: '),
        scenario_problems,
        "CS74 names case-datasets-change.test.ts but no case of it is titled CS74",
    ),
    (
        "the change's keyboard walk naming no scenario",
        lambda d: d.update(keyboard=d["keyboard"].replace("CS84", "CS12")),
        scenario_problems,
        "keyboard/cases.spec.ts has no case naming CS84",
    ),
    (
        "the change's scripts-off walk naming no scenario",
        lambda d: d.update(scripts_off=d["scripts_off"].replace("CS84", "CS13")),
        scenario_problems,
        "scripts-off/cases.spec.ts has no case naming CS84",
    ),
    (
        "a field added to the change's body",
        _replace("datasets", "    dataset_ids: list[str] = Field(min_length=1, max_length=100)\n", "    dataset_ids: list[str] = Field(min_length=1, max_length=100)\n    reason: str | None = None\n"),
        change_census_problems,
        "CaseDatasetsRequest holds",
    ),
    (
        "the page sending a field the model has not",
        _replace("settings_words", 'export const DATASETS_CHANGE_FIELDS = ["dataset_ids"]', 'export const DATASETS_CHANGE_FIELDS = ["dataset_ids", "domains"]'),
        change_census_problems,
        "the change sends",
    ),
    (
        "the change's census sentence naming another field",
        _in_section("Sent, of `CaseDatasetsRequest`: `dataset_ids`", "Sent, of `CaseDatasetsRequest`: `dataset_id`"),
        change_census_problems,
        "does not name exactly",
    ),
    ("the change's one-call rule left out", _in_section("**The form sends exactly one `PUT /v1/investigations/{id}/datasets`", "The form sends a `PUT"), prose_problems, "the change's one call"),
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
