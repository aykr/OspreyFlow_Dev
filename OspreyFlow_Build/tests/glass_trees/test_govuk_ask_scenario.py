"""Scenario AC: a case's Ask & Chat as a GOV.UK page, read-only (slice GA1a; ADR-152 decisions 1, 4, 5, 6, 7 and 12; the owner's
rulings of 26 November 2026 on GA1a's draft: every proposal (a) but question 2 (b), and question 6: Editor).

**There is no React-first proof** (decision 12 asks for one only "where one exists"): `spec/08` had no scenario about asking a
question, and the `ask-chat` row named none. The scenario is written first, from the rulings, the workspace's panel, the Conduit's
own route and the ADR's text, and the page test (`apps/pages/test/govuk/ask.test.ts`) is the proof.

This file holds the document, the page test, the `ask-chat` row, the route list, the page module, the field census, the rights
comment and the fixture Conduit's answers in step:

* a scenario with no page test, or a page test with no scenario     -> `test_every_scenario_has_a_page_test_and_back`
* a row whose cited words are not in the file it cites               -> `test_every_row_cites_words_that_are_in_the_source`
* a scenario that does not say what the page shows, who may see it,
  the three kinds of answer, or what it leaves out                   -> `test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off`
* the row without its scenario ids, or given a route while the
  function is incomplete                                             -> `test_the_ask_row_carries_the_scenario_and_no_route`
* the page's path not in the route list, or listed twice             -> `test_the_route_list_has_the_trees_pages`
* the page module not the row's, at the path, for the GOV.UK tree
  alone, answering GET alone, or not in the one table of pages       -> `test_the_page_module_is_the_ask_rows_at_its_path`
* a field of the route's models neither drawn by the page nor named
  as left out, or a name for no field                                -> `test_the_field_census_is_the_models_fields`
* a value a closed field may take that the page does not allow       -> `test_the_page_allows_exactly_the_models_values`
* a field the models let be null that the page test does not hold
  the reader to take as null, or the other way round                 -> `test_the_page_test_takes_null_where_the_models_do`
* a sentence the page says in the workspace's words (who answered,
  what was read, the headings) that is not the workspace's, on
  either side                                                       -> `test_the_page_says_the_workspaces_words`
* routes that do not ask what the rights comment says they ask       -> `test_the_rights_comment_says_what_the_routes_enforce`
* **the fixture Conduit answering anything the real list route does
  not** (which answers each reader gets, every field of each, and
  each refusal)                                                      -> `test_the_fixtures_answers_are_the_real_routes`
* an answer drawn from graph facts outside the reader's view sent
  all the same (rules 3 and 4, the page's one read)                  -> `test_the_real_route_leaves_out_what_the_reader_may_not_see`
* (slice GA1d) the fixture answering anything with a saved view that
  the real routes do not (the views' list, a view's conversation,
  each refusal with a view's id, a reject in a view)                 -> `test_the_fixtures_view_answers_are_the_real_routes`
* the routes' order with a view, a view the reader may not see told
  apart from none, a view's proposal found without the view          -> `test_the_view_routes_refuse_in_the_fixtures_order`
* a view's conversation mixed with the case's                        -> `test_the_conversations_are_kept_apart`
* (slice GA1e) the fixture answering an add or a save of an answer's
  items that the real routes do not (`POST .../working-set/add-by-ids`
  and `POST .../views`, each refusal in their order, the cap, items the
  Vault no longer holds)                                             -> `test_the_fixtures_actions_are_the_real_routes`
* the two routes' order: the right before the case, the level before
  the body; a Viewer saving a view                                   -> `test_the_action_routes_refuse_in_the_fixtures_order`

**The last two run the real route** (`GET /v1/investigations/{id}/questions`, the real app, the real `QuestionsService.history`
and the real `WorkingSetService`) in this process over the synthetic world of `apps/pages/test/govuk/askWorld.json` (rule 9), with
the stores replaced by the fakes the questions tests use, which refuse what the real ones refuse. The page test's fixture Conduit
serves that file's `sent` and `refusals` and nothing of its own, so it hides as the route hides (rule 15's second worked example:
a fixture that only grants proves the page agrees with our hopes). Nothing here writes the file: it is changed on purpose, by hand,
when the route's answer is meant to change. No store, network or model is used.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none of its own. It reads named files only, by path, and plants every
fault in an in-memory copy of what it read; it never writes into the repository. The files, from the repository's root:
`OspreyFlow_Build/spec/{08_ACCEPTANCE_SCENARIOS,02_GLASS_FRONTEND,03_CONDUIT_MIDDLEWARE,06_DECISIONS}.md`, and under
`OspreyFlow_Core`: `apps/pages/FUNCTIONS.yaml`, `apps/pages/tree-govuk/routes.yaml`, `apps/pages/test/govuk/{ask.test.ts,
ask-post.test.ts,ask-review.test.ts,ask-view.test.ts,ask-actions.test.ts,askConduit.ts,askWorld.json,keyboard/ask.spec.ts,scripts-off/ask.spec.ts}`, `apps/pages/server/{ask,pageList,pages,conduit}.ts`,
`apps/pages/server/views/{askWords,notFoundWords}.ts`, `apps/workspace/src/questions/QuestionsPanel.tsx`,
`apps/workspace/src/models/engines.tsx`, `apps/workspace/src/questions/AnswerActions.tsx`, `apps/workspace/src/App.tsx`,
`packages/glass-shared/src/inspector/linkEventsApi.ts`, `packages/schemas/case_views.py`,
`packages/schemas/rights.py` and `services/api/{app,questions}.py`. It imports the real app and the test fakes
`tests/services/api/{test_email_extraction.py,working_set/fakes.py}`.

Every planted fault is the real inputs with one thing changed (rule 15), run through the same `problems` the real inputs go through,
which finds nothing in them.
"""

from __future__ import annotations

import ast
import asyncio
import copy
import json
import re
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any, get_args

import pytest
import yaml
from fastapi.testclient import TestClient
from services.api import app as conduit
from services.api.case_views import InMemoryCaseViewStore, StoredCaseView
from services.api.investigations import (
    AccessLevel,
    InsufficientAccessError,
    Investigation,
    InvestigationNotFoundError,
)
from services.api.questions import (
    AskRequest,
    Citation,
    GraphCitation,
    InMemoryQuestionStore,
    QuestionAnswer,
    QuestionEntry,
    QuestionsService,
    SearchCitation,
    WillReadRequest,
)
from services.api.review import CandidateStatus, ExtractionCandidateRecord
from services.api.working_set import service as service_module
from services.api.working_set.service import WorkingSetService

from ontology.handling import load_uk_le_scheme
from schemas.domain import (
    AuditStub,
    Edge,
    Handling,
    Node,
    Principal,
    Provenance,
    ProvenanceState,
    SourceRef,
    Subgraph,
)
from schemas.case_views import CaseViewInput
from schemas.questions import ReadSummary, UnusableEngine, WillRead
from tests.services.api.test_email_extraction import InMemoryCandidates
from tests.services.api.working_set.fakes import FakeGraphPort, FakeWorkingSetStore

BUILD = Path(__file__).resolve().parents[2]
ROOT = BUILD.parent
CORE = ROOT / "OspreyFlow_Core"
PAGES = CORE / "apps" / "pages"
SPEC = BUILD / "spec"

SPEC_08 = SPEC / "08_ACCEPTANCE_SCENARIOS.md"
FUNCTIONS = PAGES / "FUNCTIONS.yaml"
ROUTES = PAGES / "tree-govuk" / "routes.yaml"
PAGE_TEST = PAGES / "test" / "govuk" / "ask.test.ts"
WORLD = PAGES / "test" / "govuk" / "askWorld.json"
KEYBOARD_TEST = PAGES / "test" / "govuk" / "keyboard" / "ask.spec.ts"
SCRIPTS_OFF_TEST = PAGES / "test" / "govuk" / "scripts-off" / "ask.spec.ts"
PAGE_MODULE = PAGES / "server" / "ask.ts"
WORDS = PAGES / "server" / "views" / "askWords.ts"
PAGE_LIST = PAGES / "server" / "pageList.ts"
APP = CORE / "services" / "api" / "app.py"
RIGHTS = CORE / "packages" / "schemas" / "rights.py"
PANEL = CORE / "apps" / "workspace" / "src" / "questions" / "QuestionsPanel.tsx"
ENGINES = CORE / "apps" / "workspace" / "src" / "models" / "engines.tsx"
ANSWER_ACTIONS = CORE / "apps" / "workspace" / "src" / "questions" / "AnswerActions.tsx"
WORKSPACE_APP = CORE / "apps" / "workspace" / "src" / "App.tsx"

SECTION = "## Scenario AC "
ID = re.compile(r"^AC\d+$")
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(AC\d+): """)
PAGE_TEST_NAME = "ask.test.ts"
#: GA1b's page test: the asking rows (AC19 on) name it, and GA1a's name `ask.test.ts`.
POST_TEST_NAME = "ask-post.test.ts"
POST_TEST = PAGES / "test" / "govuk" / POST_TEST_NAME
FIRST_ASKING_ROW = 19
#: GA1c's page test: the review rows (AC34 on) name it.
REVIEW_TEST_NAME = "ask-review.test.ts"
REVIEW_TEST = PAGES / "test" / "govuk" / REVIEW_TEST_NAME
FIRST_REVIEW_ROW = 34
#: GA1d's page test: a saved view's conversation (AC46 on) names it.
VIEW_TEST_NAME = "ask-view.test.ts"
VIEW_TEST = PAGES / "test" / "govuk" / VIEW_TEST_NAME
FIRST_VIEW_ROW = 46
#: GA1f's page test: the row pointing at *Ask to search* on the query builder's page (AC58) names it.
SEARCH_TEST_NAME = "patterns-ask.test.ts"
SEARCH_TEST = PAGES / "test" / "govuk" / SEARCH_TEST_NAME
FIRST_SEARCH_ROW = 58
#: Slice GA1e: the answer's actions, *Show all on graph* and *Save as a view*.
ACTION_TEST_NAME = "ask-actions.test.ts"
ACTION_TEST = PAGES / "test" / "govuk" / ACTION_TEST_NAME
FIRST_ACTION_ROW = 59
PATH = "/cases/ask"
EXPECTED_IDS = [f"AC{n}" for n in range(1, 73)]
ROW = "ask-chat"
ROW_NAME = "Ask & Chat"
ROW_WHERE = "apps/workspace/src/questions/ (also uses apps/workspace/src/models/engines.tsx, counted under Admin)"

#: Each model the page reads: the route's own, read as pydantic has them (an inherited field is a field).
MODELS = {
    "QuestionAnswer": QuestionAnswer,
    "Citation": Citation,
    "ExtractionCandidateRecord": ExtractionCandidateRecord,
    "GraphCitation": GraphCitation,
    "SearchCitation": SearchCitation,
    "ReadSummary": ReadSummary,
}

#: GA1b: each request model a post is a body of, and each model of the will-read's answer, read as pydantic has them.
SENT_MODELS = {"AskRequest": AskRequest, "WillReadRequest": WillReadRequest}
WILL_MODELS = {"WillRead": WillRead, "UnusableEngine": UnusableEngine}
#: What a post sends, and what it leaves out: the selection, the timeline window and a choice of engine. A view's id is sent in a
#: saved view's conversation alone (slice GA1d), and never on the case's own page.
SENT_FIELDS = ["question", "read_from", "view_id"]
LEFT_OUT_OF_A_POST = ["engine", "selected_link_ids", "selected_node_ids", "window"]
#: GA1e: what each of the answer's two writes sends of its request model, and what it leaves out (`ACTION_SENT` in askWords.ts).
ACTION_MODELS = {"AddByIdsRequest": conduit.AddByIdsRequest, "CaseViewInput": CaseViewInput}
ACTION_FIELDS: dict[str, tuple[list[str], list[str]]] = {
    "AddByIdsRequest": (["link_ids", "node_ids"], []),
    "CaseViewInput": (["name", "node_ids"], ["filter", "layout", "threshold", "window"]),
}

#: What each behaviour of the page is, by id: a behaviour with no scenario is one nobody will build or test.
BRIEF: dict[str, tuple[str, ...]] = {
    "the conversation, oldest first, each answer whole": ("AC1",),
    "a proposal in words with its state, never a fact": ("AC2",),
    "a hidden answer leaves no gap, count or sentence": ("AC3",),
    "unplaced claims in words": ("AC4",),
    "a citation with no title": ("AC5",),
    "no question": ("AC6",),
    "an engine not recorded": ("AC7",),
    "every refusal: one 404": ("AC8",),
    "a failed read, an ended session": ("AC9",),
    "the strict reader": ("AC10",),
    "one read per render, as the person": ("AC11",),
    "no internal id": ("AC12",),
    "structure and keyboard": ("AC13",),
    "scripts off": ("AC14",),
    "the field census": ("AC15",),
    "the three kinds of answer": ("AC16",),
    "the trees, the lists and the words": ("AC17",),
    "each check red against the real page with one thing changed": ("AC18",),
    # GA1b: asking a question.
    "an ask over the whole case, then a 303 to the answer": ("AC19",),
    "check what will be read, no model call": ("AC20",),
    "a question too long or empty, nothing sent": ("AC21",),
    "a Viewer: no form, a hand post refused": ("AC22",),
    "an Editor without ask_model: the same": ("AC23",),
    "a model's refusal in the Conduit's words": ("AC24",),
    "no answer in 16 minutes": ("AC25",),
    "the answer's proposals pending, never facts": ("AC26",),
    "anti-forgery": ("AC27",),
    "no answer or a 401 from the Conduit": ("AC28",),
    "one post per question": ("AC29",),
    "keyboard and scripts off with the form": ("AC30",),
    "the fixture refuses as the routes do": ("AC31",),
    "every other call on the upstream setting": ("AC32",),
    "the asker not shown": ("AC33",),
    # GA1c: reviewing a proposal.
    "accept as inferred, never confirmed": ("AC34",),
    "reject, nothing added": ("AC35",),
    "no buttons on a proposal reviewed": ("AC36",),
    "reviewed meanwhile, the state re-read": ("AC37",),
    "another unit's candidate, no oracle": ("AC38",),
    "a Viewer or an Editor without extract_files": ("AC39",),
    "a review's anti-forgery": ("AC40",),
    "no answer or a 401 to a review": ("AC41",),
    "one post per review, a 303": ("AC42",),
    "the candidate's id only in a hidden field": ("AC43",),
    "keyboard and scripts off with the review forms": ("AC44",),
    "the fixture refuses a review as the routes do": ("AC45",),
    # GA1d: a saved view's own conversation.
    "the view's conversation alone, never the case's": ("AC46",),
    "the view's name as the heading, and what it reads": ("AC47",),
    "an ask in the view sends its id": ("AC48",),
    "a review in the view sends its id": ("AC49",),
    "a view the reader may not see: one 404": ("AC50",),
    "a view deleted meanwhile: the same 404": ("AC51",),
    "a private view said in the workspace's words": ("AC52",),
    "one render, four reads": ("AC53",),
    "Ask about this view on each row of the views": ("AC54",),
    "the view's id in no words": ("AC55",),
    "keyboard and scripts off in a view": ("AC56",),
    "the fixture refuses with a view as the routes do": ("AC57",),
    # Slice GA1f: *Ask to search* is on the query builder's page (Scenario PQ's PQ24 to PQ37); this row points a reader of AC at it.
    "ask to search is the query builder's, not this page's": ("AC58",),
    # GA1e: Show all on graph and Save as a view under an answer.
    "who is offered which action, under which answer": ("AC59",),
    "show all: one add of answerIds, a 303 to the live graph": ("AC60",),
    "not shown said as a count, never which": ("AC61",),
    "past the cap: three choices, save first, nothing cut": ("AC62",),
    "save as a view: the name and the nodes alone": ("AC63",),
    "too many nodes or a wrong name, nothing sent": ("AC64",),
    "an answer not in the conversation, or a view named: one 404": ("AC65",),
    "a Viewer's show all, and the other refusals, in words": ("AC66",),
    "no node or link id on the page": ("AC67",),
    "the actions' anti-forgery": ("AC68",),
    "the two functions moved to the shared package (I11)": ("AC69",),
    "keyboard and scripts off with the actions": ("AC70",),
    "the live page selects the answer's nodes": ("AC71",),
    "the fixture refuses both writes as the routes do": ("AC72",),
}


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def read_if_there(path: Path) -> str:
    """A file the page adds: absent, it is empty, so each check says what is missing in its own words."""
    return read(path) if path.is_file() else ""


def _find_file(name: str) -> Path | None:
    for base in (BUILD, CORE, ROOT):
        candidate = base / name
        if candidate.is_file():
            return candidate
    return None


# ---------------------------------------------------------------------------------------------------- the real route


def world() -> dict[str, Any]:
    return json.loads(read(WORLD))


def _handling(unit: str, classification: str) -> Handling:
    return Handling(
        classification=classification, handling_code="P", originator=unit, owning_unit=unit
    )


def _provenance() -> Provenance:
    return Provenance(
        state=ProvenanceState.ASSERTED,
        sources=[SourceRef(document_id="doc-ledger", locator="p.1", excerpt_hash="a" * 64)],
        first_seen="2026-01-01T00:00:00Z",
    )


_AUDIT = AuditStub(created_at="2026-01-01T00:00:00Z", created_by="fixture")


def _node(unit: str, spec: dict[str, Any]) -> Node:
    return Node(
        id=spec["id"],
        type=spec["type"],
        properties=spec["properties"],
        provenance=_provenance(),
        handling=_handling(unit, spec["classification"]),
        audit=_AUDIT,
    )


def _link(unit: str, spec: dict[str, Any]) -> Edge:
    return Edge(
        id=spec["id"],
        type="ASSOCIATED_WITH",
        source=spec["source"],
        target=spec["target"],
        provenance=_provenance(),
        handling=_handling(unit, spec["classification"]),
        audit=_AUDIT,
    )


async def _service(data: dict[str, Any]) -> QuestionsService:
    """The real `QuestionsService` over the world: its history is the code under test."""
    unit = data["unit"]
    case = data["case_id"]
    in_view = [_node(unit, spec) for spec in data["view"]["nodes"]]
    outside = [_node(unit, spec) for spec in data["outside_the_view"]]
    links = [_link(unit, spec) for spec in data["view"]["links"]]
    working = FakeWorkingSetStore()
    await working.add_nodes(case, in_view)
    await working.add_edges(case, links)
    # The graph holds what the view holds and what it does not: "outside the view" is not "absent from the graph".
    graph = FakeGraphPort(Subgraph(nodes=[], edges=[]), graph_nodes=[*in_view, *outside])
    candidates = InMemoryCandidates()
    for spec in data["candidates"]:
        record = ExtractionCandidateRecord.model_validate(spec)
        candidates.records[record.id] = record
    store = InMemoryQuestionStore()
    for spec in data["entries"]:
        await store.add(QuestionEntry.model_validate(spec))
    return QuestionsService(
        WorkingSetService(graph, working, load_uk_le_scheme()),
        None,  # type: ignore[arg-type]  # reading the conversation opens no document
        graph,
        None,  # type: ignore[arg-type]  # and asks no model
        None,  # type: ignore[arg-type]
        candidates,  # type: ignore[arg-type]
        store,
        default_model="never-asked",
        analytics=None,  # type: ignore[arg-type]
        datasets=None,  # type: ignore[arg-type]
        investigations=None,
    )


class _Investigations:
    """The case's gate as the real store applies it: another unit, no level and no such case are one `NotFound`, a level too
    low is `Insufficient` (`PostgresInvestigationStore.get_authorized`)."""

    def __init__(self, data: dict[str, Any], held: str | None, unit: str) -> None:
        self.data, self.held, self.unit = data, held, unit

    async def get_authorized(
        self, investigation_id: str, principal: Principal, *, need: AccessLevel
    ) -> Investigation:
        if (
            investigation_id != self.data["case_id"]
            or principal.org_unit != self.unit
            or self.held is None
        ):
            raise InvestigationNotFoundError(investigation_id)
        if AccessLevel(self.held).rank < need.rank:
            raise InsufficientAccessError(f"{need.value} needed")
        return Investigation(
            id=investigation_id,
            name="Harbour watch",
            created_at="2026-08-01T09:00:00Z",
            created_by="acct-senior",
            owning_unit=self.unit,
        )


class _Audit:
    async def record(self, **kwargs: object) -> None:
        return None


class _Names:
    def __init__(self, names: dict[str, str]) -> None:
        self.names = names

    async def display_names(self, ids: Any) -> dict[str, str]:
        return {i: self.names[i] for i in ids if i in self.names}


def view_store(data: dict[str, Any]) -> InMemoryCaseViewStore:
    """The case's saved views (slice GA1d) in the real in-memory store, whose `get` is the views' gate: its creator always, anyone
    else once it is shared, and another case's or none at all alike (`ViewNotFound`)."""
    store = InMemoryCaseViewStore()
    for spec in data.get("saved_views", []):
        view = StoredCaseView.model_validate(spec)
        store.views[view.id] = view
    return store


def route_answer(
    data: dict[str, Any],
    service: QuestionsService,
    key: str,
    case: str | None = None,
    view: str | None = None,
) -> tuple[int, Any]:
    """What the real app answers the reader `key` for the case's conversation, or with `view` that saved view's (slice GA1d): the
    route's right, its case gate, the view store's gate, its filter and its serialisation."""
    who = data["readers"][key]
    principal = Principal(
        id=who["id"], clearance=who["clearance"], org_unit=who["unit"], roles=who["roles"]
    )
    views = view_store(data)
    overrides: dict[Callable[..., Any], Callable[[], Any]] = {
        conduit.get_principal: lambda: principal,
        conduit.get_investigations: lambda: _Investigations(data, who["level"], data["unit"]),
        conduit.get_audit: lambda: _Audit(),
        conduit.get_questions: lambda: service,
        conduit.get_principal_names: lambda: _Names(data["names"]),
        conduit.get_case_views: lambda: views,
    }
    before = dict(conduit.app.dependency_overrides)
    conduit.app.dependency_overrides.update(overrides)
    try:
        response = TestClient(conduit.app, raise_server_exceptions=False).get(
            f"/v1/investigations/{case or data['case_id']}/questions",
            params={} if view is None else {"view_id": view},
        )
    finally:
        conduit.app.dependency_overrides.clear()
        conduit.app.dependency_overrides.update(before)
    return response.status_code, response.json()


#: The readers the route sends the conversation to, and those it refuses.
READERS = ("senior", "junior")
REFUSED = {
    "unshared": ("unshared", None),
    "elsewhere": ("elsewhere", None),
    "no_case": ("senior", "c-no-such-case"),
    "no_right": ("no-right", None),
}


async def real_answers(data: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
    """`(sent, refusals)`: what the real route answers each reader of `data`."""
    service = await _service(data)
    sent: dict[str, Any] = {}
    for key in READERS:
        status, body = route_answer(data, service, key)
        assert status == 200, (key, status, body)
        sent[key] = body
    refusals: dict[str, Any] = {}
    for name, (key, case) in REFUSED.items():
        status, body = route_answer(data, service, key, case)
        refusals[name] = {"status": status, "body": body}
    return sent, refusals


async def fixture_problems(data: dict[str, Any]) -> list[str]:
    """Where the world file's `sent` and `refusals`, which the fixture Conduit serves, differ from the real route's answers."""
    sent, refusals = await real_answers(data)
    found: list[str] = []
    for key in READERS:
        if data.get("sent", {}).get(key) != sent[key]:
            found.append(f"the fixture's answer to {key} is not the route's")
    for name in REFUSED:
        if data.get("refusals", {}).get(name) != refusals[name]:
            found.append(f"the fixture's refusal {name} is not the route's: {refusals[name]}")
    return found


def asked(body: list[dict[str, Any]]) -> list[str]:
    return [item["id"] for item in body]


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
        if not line.startswith("| AC"):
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


CENSUS_LINE = re.compile(
    r"^\s*(\w+): \{ drawn: \[([^\]]*)\], left: \[([^\]]*)\] \},?$", re.MULTILINE
)


def names(listed: str) -> list[str]:
    return re.findall(r'"([^"]+)"', listed)


def census_of(words: str) -> dict[str, tuple[list[str], list[str]]]:
    """`{model: (drawn, left out)}` as the page's words module declares them (`CENSUS` in `askWords.ts`)."""
    block = re.search(r"export const CENSUS = \{(.*?)\n\} as const;", words, flags=re.DOTALL)
    if block is None:
        return {}
    return {
        m.group(1): (names(m.group(2)), names(m.group(3)))
        for m in CENSUS_LINE.finditer(block.group(1))
    }


def left_out_sentence(section: str) -> dict[str, list[str]]:
    """`{model: [field, ...]}` from the scenario's "Left out, by field name" paragraph: each `Of `Model`:` part, its backticked fields."""
    para = next(
        (p for p in section.split("\n\n") if p.startswith("**Left out, by field name.**")), ""
    )
    # The clause after the last model ("Every other field ...") names what is drawn, not what is left out.
    para = para.split("Every other field")[0]
    out: dict[str, list[str]] = {}
    for part in re.split(r"(?=Of `)", para):
        head = re.match(r"Of `(\w+)`: (.*)", part, flags=re.DOTALL)
        if head:
            # The backticked names at the head of each clause (`a` (why), `b` (why)).
            body = re.sub(r"\([^)]*\)", "", head.group(2))
            out[head.group(1)] = re.findall(r"`(\w+)`", body)
    return out


def inputs() -> dict[str, Any]:
    """Everything `problems` reads, as text or parsed data: a plant changes one entry."""
    return {
        "spec_08": read(SPEC_08),
        "functions": yaml.safe_load(read(FUNCTIONS))["functions"],
        "routes": yaml.safe_load(read(ROUTES))["routes"],
        "page_test": read_if_there(PAGE_TEST),
        "post_test": read_if_there(POST_TEST),
        "review_test": read_if_there(REVIEW_TEST),
        "view_test": read_if_there(VIEW_TEST),
        "search_test": read_if_there(SEARCH_TEST),
        "action_test": read_if_there(ACTION_TEST),
        "page_module": read_if_there(PAGE_MODULE),
        "page_list": read_if_there(PAGE_LIST),
        "words": read_if_there(WORDS),
        "models": {name: list(model.model_fields) for name, model in MODELS.items()},
        "sent_models": {name: list(model.model_fields) for name, model in SENT_MODELS.items()},
        "action_models": {name: list(model.model_fields) for name, model in ACTION_MODELS.items()},
        "will_models": {name: list(model.model_fields) for name, model in WILL_MODELS.items()},
        "excluded": sorted(
            f"{name}.{field}"
            for name, model in MODELS.items()
            for field, info in model.model_fields.items()
            if info.exclude
        ),
        "values": {
            "STATUSES": [status.value for status in CandidateStatus],
            "READ_FROM": list(get_args(ReadSummary.model_fields["read_from"].annotation)),
        },
        "nullable": {
            name: sorted(
                field
                for field, info in model.model_fields.items()
                if type(None) in get_args(info.annotation)
            )
            for name, model in MODELS.items()
        },
        "app": read(APP),
        "rights": read(RIGHTS),
        "panel": read(PANEL),
        "engines": read(ENGINES),
        "answer_actions": read(ANSWER_ACTIONS),
        "workspace_app": read(WORKSPACE_APP),
    }


# ---------------------------------------------------------------------------------------------------- the checks


def scenario_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    section = section_of(data["spec_08"])
    if not section:
        return [f"spec/08 has no section headed {SECTION!r}"]
    rows = rows_of(section)
    if not rows:
        return ["the scenario AC section has no table row"]
    for row_id, cells in rows.items():
        if not ID.match(row_id):
            found.append(f"{row_id} is not an id of the form AC<number>")
        behaviour, read_from, page_test, tree = cells
        if not behaviour:
            found.append(f"{row_id} says no behaviour")
        if tree != "GOV.UK":
            found.append(f"{row_id} runs on {tree!r}: the Ask & Chat page is the GOV.UK tree's")
        if not read_from:
            found.append(f"{row_id} says nothing of what it was read from")
        number = int(row_id[2:] or 0)
        named = (
            ACTION_TEST_NAME if number >= FIRST_ACTION_ROW
            else SEARCH_TEST_NAME if number >= FIRST_SEARCH_ROW
            else VIEW_TEST_NAME if number >= FIRST_VIEW_ROW
            else REVIEW_TEST_NAME if number >= FIRST_REVIEW_ROW
            else POST_TEST_NAME if number >= FIRST_ASKING_ROW
            else PAGE_TEST_NAME
        )  # fmt: skip
        if not re.search(rf"`{re.escape(named)}`", page_test):
            found.append(f"{row_id} names no page test (it should name {named})")
    if list(rows) != EXPECTED_IDS:
        found.append(f"the scenario's ids are {list(rows)}, not {EXPECTED_IDS}")
    for behaviour, ids in BRIEF.items():
        for row_id in ids:
            if row_id not in rows:
                found.append(f"the behaviour {behaviour!r} has no scenario {row_id}")
    named_in_tests = (
        set(TITLE.findall(data["page_test"]))
        | set(TITLE.findall(data["post_test"]))
        | set(TITLE.findall(data["review_test"]))
        | set(TITLE.findall(data["view_test"]))
        | set(TITLE.findall(data["search_test"]))
        | set(TITLE.findall(data["action_test"]))
    )
    for row_id in sorted(set(rows) - named_in_tests):
        found.append(f"{row_id} names {PAGE_TEST_NAME} but no case of it is titled {row_id}")
    for row_id in sorted(named_in_tests - set(rows)):
        found.append(f"{PAGE_TEST_NAME} has a case titled {row_id}, which is no scenario")
    return found


#: What the scenario must say in its own words.
PROSE = (
    ("what the page is", "**What the page is.**"),
    ("who may see it", "**Who may see it.**"),
    ("scripts off", "**Works with scripts off.**"),
    ("what it leaves out", "**Left out, by field name.**"),
    ("the three kinds of answer", "**Three kinds of answer.**"),
    ("an answer from documents only", "an answer drawn from documents only"),
    ("graph facts in the view", "an answer drawn from graph facts in the reader's view"),
    ("graph facts outside the view", "an answer drawn from graph facts outside the reader's view"),
    ("left out as in the workspace", "left out by the route, as in the workspace"),
    ("the refusal", "**the same 404 page, words and status, as a path nothing serves**"),
    ("nothing about left-out answers", "no count, no gap and no sentence"),
    ("a proposal is not a fact", "never drawn as a fact"),
    ("the case's own conversation", "the case's own conversation only"),
    ("read-only", "read-only"),
    ("the Default tree", "answers `/cases/ask` as a path nothing serves"),
    ("the filtering rule", "filters nothing after the answer comes"),
    ("the address", "`/cases/ask?case=<id>`"),
    ("the asker", "who asked is left out for 0.7.0"),
    # GA1b: asking a question.
    ("what asking is", "**What asking is.**"),
    ("the whole case only", "**The whole case only:**"),
    ("who may ask", "**Who may ask.**"),
    ("waiting for the model", "**Waiting for the model.**"),
    ("when it does not work", "**What is said when it does not work.**"),
    ("what a post sends", "**Sent and read, by field name.**"),
    ("the proxies' timeouts recorded", "none cuts a request under 16 minutes"),
    ("press Ask once", "Keep this page open, and press Ask once."),
    # GA1c: reviewing a proposal.
    ("what reviewing is", "**What reviewing is.**"),
    ("who may review", "**Who may review.**"),
    ("accept says inferred", "Accept as inferred: it is added to the case marked as the model's, until a person confirms it"),
    ("reject says nothing is added", "Reject: nothing is added"),
    ("reviewed meanwhile", "Someone has already reviewed this proposal"),
    # GA1d: a saved view's own conversation.
    ("what a view's conversation is", "**A saved view's conversation.**"),
    ("who may see a view's conversation", "**Who may see it in a view.**"),
    ("the view's address", "`/cases/ask?case=<id>&view=<id>`"),
    ("the view's line", "the model reads only this view's documents"),
    ("the private view in the workspace's words", "private to you until you share it"),
    ("the conversations kept apart", "never the case's, and the case's page never the view's"),
    ("one 404 for a view", "**the same 404 page as a path nothing serves**"),
    # GA1e: Show all on graph and Save as a view under an answer.
    ("what the actions are", "**What the actions are.**"),
    ("who is offered which action", "**Who is offered what.**"),
    ("what the actions send", "**Sent, by field name.**"),
    ("the answer's id alone", "the answer's own id in a hidden field"),
    ("no node or link id on the page", "no node's or link's id is ever on the page (rule 7)"),
    ("save keeps them all", "*Save as a view* first, \"the way to keep them all\" (rule 2)"),
    ("never cut", "refused on the page with its figure, never cut (rule 2)"),
    ("the merge order", "**It merges after GG2e**"),
    ("not in a view", "A saved view's own conversation (slice GA1d) offers neither"),
)


def prose_problems(data: dict[str, Any]) -> list[str]:
    section = section_of(data["spec_08"])
    return [
        f"the scenario does not say {label}: {text!r}"
        for label, text in PROSE
        if text not in section
    ]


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
    if ids != EXPECTED_IDS or ids != list(rows_of(section_of(data["spec_08"]))):
        found.append(f"the {ROW} row's scenario is {row['scenario']!r}, not the section's ids")
    if row["route"] != "":
        found.append(
            f"the {ROW} row has the route {row['route']!r}: the function is not complete, so its route stays empty"
        )
    if row["status"] != "planned":
        found.append(f"the {ROW} row's status is {row['status']!r}, not planned")
    if row["name"] != ROW_NAME or row["where"] != ROW_WHERE:
        found.append(f"the {ROW} row's name or where has moved: only its scenario is this slice's to fill")
    return found


def route_problems(data: dict[str, Any]) -> list[str]:
    # The page's own path is in the tree's route list, once. Whether the list and the pages that name the GOV.UK tree agree is
    # checked in one place, `apps/pages/test/govuk/help.test.ts` (HP9), from the files themselves, so a page added to the tree
    # edits no other page's test (`test_route_pins.py`).
    if data["routes"].count(PATH) != 1:
        return [f"the route list {data['routes']!r} holds {PATH} {data['routes'].count(PATH)} times, not once"]
    return []


def module_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    text = data["page_module"]
    for label, needle in (
        ("its id", f'id: "{ROW}"'),
        ("its path", f'path: "{PATH}"'),
        ("the GOV.UK tree alone", 'trees: ["govuk"]'),
        ("GET and POST alone (POST is the question's form, slice GA1b)", 'methods: ["GET", "POST"]'),
    ):
        if needle not in text:
            found.append(f"the page module does not name {label}: {needle!r}")
    if not re.search(r"\baskPage\b", data["page_list"]):
        found.append("the one table of pages (pageList.ts) does not hold the Ask & Chat page")
    return found


def census_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    census = census_of(data["words"])
    sentence = left_out_sentence(section_of(data["spec_08"]))
    for model, fields in data["models"].items():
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
    for model in sorted((set(sentence) | set(census)) - set(data["models"])):
        found.append(f"the scenario or the census names {model}, which the page does not read")
    for field in ("author", "author_name"):
        if field not in census.get("QuestionAnswer", ([], []))[1]:
            found.append(f"who asked is not named as left out: QuestionAnswer.{field}")
    # A field never on the wire would make the page's strict reader ask for what is never sent.
    if data["excluded"]:
        found.append(f"fields never on the wire, which the page's reader does not allow for: {data['excluded']}")
    return found


SENT_LINE = re.compile(r"^\s*(\w+): \{ sent: \[([^\]]*)\], left: \[([^\]]*)\] \},?$", re.MULTILINE)


def _block(words: str, name: str) -> str:
    found = re.search(rf"export const {name} = \{{(.*?)\n\}} as const;", words, flags=re.DOTALL)
    return found.group(1) if found else ""


def _sentence_of(section: str, head: str) -> str:
    return next((p for p in section.split("\n\n") if p.startswith(head)), "")


def sent_census_problems(data: dict[str, Any]) -> list[str]:
    """GA1b: what a post sends of `AskRequest` and `WillReadRequest` (`SENT` in askWords.ts) is exactly `question` and
    `read_from`, the rest named as left out; what the will-read draws of `WillRead` and `UnusableEngine` (`WILL_CENSUS`) is
    every field drawn or left out; and the scenario's "Sent and read" sentence names each left-out field."""
    found: list[str] = []
    sentence = _sentence_of(section_of(data["spec_08"]), "**Sent and read, by field name.**")
    sent = {m.group(1): (names(m.group(2)), names(m.group(3))) for m in SENT_LINE.finditer(_block(data["words"], "SENT"))}
    for model, fields in data["sent_models"].items():
        if model not in sent:
            found.append(f"the page's SENT has no line for {model}")
            continue
        posted, left = sent[model]
        if sorted(posted) != SENT_FIELDS:
            found.append(f"the page sends {posted} of {model}, not {SENT_FIELDS}")
        if sorted(left) != LEFT_OUT_OF_A_POST:
            found.append(f"the page leaves out {left} of {model}, not the selection, window and engine")
        if sorted(posted + left) != sorted(fields):
            found.append(f"{model}'s fields are {sorted(fields)}, the page names {sorted(posted + left)}")
        if f"`{model}`" not in sentence or any(f"`{field}`" not in sentence for field in left):
            found.append(f"the scenario's sent sentence does not name {model} and what it leaves out of it")
        # GA1d: what is sent is named too (a view's id, sent in a view alone).
        if any(f"`{field}`" not in sentence for field in posted):
            found.append(f"the scenario's sent sentence does not name what the page sends of {model}")
    will = {m.group(1): (names(m.group(2)), names(m.group(3))) for m in CENSUS_LINE.finditer(_block(data["words"], "WILL_CENSUS"))}
    for model, fields in data["will_models"].items():
        if model not in will:
            found.append(f"the page's WILL_CENSUS has no line for {model}")
            continue
        drawn, left = will[model]
        for field in sorted(set(fields) - set(drawn) - set(left)):
            found.append(f"{model}.{field} is neither drawn by the page nor named as left out")
        for field in sorted((set(drawn) | set(left)) - set(fields)):
            found.append(f"the census names {model}.{field}, which the model does not have")
        if f"`{model}`" not in sentence or any(f"`{field}`" not in sentence for field in left):
            found.append(f"the scenario's sent sentence does not name {model} and what it leaves out of it")
    return found


def action_sent_problems(data: dict[str, Any]) -> list[str]:
    """GA1e: what the answer's two writes send of `AddByIdsRequest` and `CaseViewInput` (`ACTION_SENT` in askWords.ts) is exactly
    `ACTION_FIELDS`' sent fields, the rest named as left out, and the scenario's "Sent, by field name" sentence names each."""
    found: list[str] = []
    sentence = _sentence_of(section_of(data["spec_08"]), "**Sent, by field name.**")
    sent = {m.group(1): (names(m.group(2)), names(m.group(3))) for m in SENT_LINE.finditer(_block(data["words"], "ACTION_SENT"))}
    for model, fields in data["action_models"].items():
        if model not in sent:
            found.append(f"the page's ACTION_SENT has no line for {model}")
            continue
        posted, left = sent[model]
        want_sent, want_left = ACTION_FIELDS[model]
        if sorted(posted) != want_sent:
            found.append(f"the page sends {posted} of {model}, not {want_sent}")
        if sorted(left) != want_left:
            found.append(f"the page leaves out {left} of {model}, not {want_left}")
        if sorted(posted + left) != sorted(fields):
            found.append(f"{model}'s fields are {sorted(fields)}, the page names {sorted(posted + left)}")
        if f"`{model}`" not in sentence or any(f"`{field}`" not in sentence for field in posted + left):
            found.append(f"the scenario's sent sentence does not name {model} and each of its fields")
    return found


def values_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for listed, model_values in data["values"].items():
        page = re.search(rf"export const {listed}(?::[^=]*)? = \[([^\]]*)\]", data["words"])
        if page is None:
            found.append(f"askWords.ts declares no {listed} list")
        elif sorted(names(page.group(1))) != sorted(model_values):
            found.append(f"the page's {listed} are {names(page.group(1))}, but the model holds {model_values}")
    return found


#: Each route of a case's questions: its function, the level its case dependency needs and the right it asks.
QUESTION_ROUTES = {
    "ask_question_route": ("InvestigationEditorDep", "ASK_MODEL"),
    "will_read_route": ("InvestigationEditorDep", "ASK_MODEL"),
    "list_questions_route": ("InvestigationViewerDep", "INVESTIGATE"),
    "ask_to_search_route": ("InvestigationViewerDep", "ASK_MODEL"),
}


def _rights_comment(source: str) -> str:
    """The comment on `ASK_MODEL`: the `#` lines directly above it and the rest of its own line."""
    lines = source.splitlines()
    at = next((i for i, line in enumerate(lines) if line.strip().startswith("ASK_MODEL = ")), None)
    if at is None:
        return ""
    said = [lines[at].partition("#")[2].strip()]
    above = at - 1
    while above >= 0 and lines[above].strip().startswith("#"):
        said.insert(0, lines[above].strip().lstrip("#").strip())
        above -= 1
    return " ".join(said)


def rights_problems(data: dict[str, Any]) -> list[str]:
    """The comment on `ASK_MODEL` says what the routes enforce (the owner's question 6), and they enforce it."""
    found: list[str] = []
    comment = _rights_comment(data["rights"])
    for needle in (
        "I7",
        "Editor on the case to ask a question and for will read",
        "Viewer to read a case's conversation, which needs INVESTIGATE, not this right",
        "patterns/ask is at Viewer",
    ):
        if needle not in comment:
            found.append(f"the comment on ASK_MODEL does not say {needle!r}: it says {comment!r}")
    functions = {
        node.name: node
        for node in ast.walk(ast.parse(data["app"]))
        if isinstance(node, ast.AsyncFunctionDef) and node.name in QUESTION_ROUTES
    }
    for name, (level, right) in QUESTION_ROUTES.items():
        node = functions.get(name)
        if node is None:
            found.append(f"app.py has no {name}")
            continue
        gate = next(
            (ast.unparse(a.annotation) for a in node.args.args if a.arg == "investigation" and a.annotation),
            "",
        )
        if gate != level:
            found.append(f"{name} asks the case at {gate}, not {level}")
        decorators = " ".join(ast.unparse(d) for d in node.decorator_list)
        if f"require_right(Right.{right})" not in decorators:
            found.append(f"{name} does not ask the right {right}")
    return found


NULLABLE_LINE = re.compile(r"^\s*(\w+): \[([^\]]*)\],?$", re.MULTILINE)


def nullable_problems(data: dict[str, Any]) -> list[str]:
    """The page test's `NULLABLE`, which holds the strict reader to take a null there and nowhere else, is the models'."""
    block = re.search(r"const NULLABLE[^=]*= \{(.*?)\n\};", data["page_test"], flags=re.DOTALL)
    if block is None:
        return ["the page test declares no NULLABLE list"]
    held = {m.group(1): sorted(names(m.group(2))) for m in NULLABLE_LINE.finditer(block.group(1))}
    return [
        f"the models let {fields} of {model} be null, the page test holds {held.get(model)}"
        for model, fields in data["nullable"].items()
        if held.get(model) != fields
    ]


#: Each sentence the page says in the workspace's words: which workspace file says it, the words as that file writes them, and the
#: words as the page's words module writes them. The workspace's are React files the shared package does not hold, so the page writes
#: them again; a change on either side fails here. Who answered is `answeredBy`'s (the local engine's label in lower case inside the
#: sentence: the owner, 15 November 2026); a hosted engine is named as the answer gives it, as `answeredBy` names an engine its list
#: does not hold, since this page reads no list of engines.
WORKSPACE_WORDS: tuple[tuple[str, str, str], ...] = (
    ("engines", """const LOCAL_LABEL = "This deployment's own model";""", """localEngine: "this deployment's own model","""),
    ("engines", "const label = offered === LOCAL_LABEL ? `t${LOCAL_LABEL.slice(1)}` : offered;", """answeredBy(engine === "local" ? ASK_WORDS.localEngine : engine"""),
    ("engines", "(engine === LOCAL_ENGINE ? LOCAL_LABEL : engine)", """engine === "local" ? ASK_WORDS.localEngine : engine"""),
    ("engines", "return model ? `Answered by ${label} (${model})` : `Answered by ${label}`;", """(model === "" ? `Answered by ${engine}` : `Answered by ${engine} (${model})`)"""),
    ("panel", '{entry.answer === "" && "The model gave no answer."}', 'noAnswer: "The model gave no answer."'),
    ("panel", ">Graph facts</span>", 'graphFacts: "Graph facts"'),
    ("panel", 'aria-label="Sources found in the case"', 'sources: "Sources found in the case"'),
    ("panel", ">Draws on</span>", 'drawsOn: "Draws on"'),
    ("panel", 'aria-label="Proposed by the model"', 'proposed: "Proposed by the model"'),
    ("panel", ": `Read: ${readWords(read)}.`}", "`Read: ${what}.`"),
    ("panel", "`No documents were read: the answer comes from the links and events (read: ${readWords(read)}).`", "`No documents were read: the answer comes from the links and events (read: ${what}).`"),
    ("panel", "`Read from the whole case: ${readWords(read)}. ${WHOLE_CASE_LINE}`", "`Read from the whole case: ${what}. ${ASK_WORDS.wholeCaseLine}`"),
    ("panel", '"Whole case finds things by their names and words, not by what they mean.";', 'wholeCaseLine: "Whole case finds things by their names and words, not by what they mean.",'),
    ("panel", '"The search\'s counts may be incomplete."', 'countsIncomplete: "The search\'s counts may be incomplete."'),
    ("panel", "`Only the first ${read.found} matches are read; there are more.`", "`Only the first ${found} matches are read; there are more.`"),
    ("panel", '    counted(read.documents, "document", "documents"),', 'const parts = [counted(read.documents, "document", "documents"),'),
    ("panel", '    counted(read.items, "item", "items"),', 'counted(read.items, "item", "items"),'),
    ("panel", '    counted(read.links, "link", "links"),', 'counted(read.links, "link", "links")]'),
    ("panel", 'counted(read.events, "event", "events")', 'counted(read.events, "event", "events")'),
    ("panel", '`${counted(read.documents, "document", "documents")} whole`', '`${counted(read.documents, "document", "documents")} whole`'),
    ("panel", '`${counted(read.passages, "document", "documents")} by the passage found`', '`${counted(read.passages, "document", "documents")} by the passage found`'),
    ("panel", 'counted(read.items, "other record", "other records")', 'counted(read.items, "other record", "other records")'),
    ("panel", '`${counted(read.found, "match", "matches")} found in the case: ${listed(parts.length ? parts : ["nothing to read"])}', '`${counted(read.found, "match", "matches")} found in the case: ${listed(parts.length ? parts : ["nothing to read"])}'),
    ("panel", '`; ${counted(read.documents_without_text, "document has", "documents have")} no text to read`', '`; ${counted(read.documents_without_text, "document has", "documents have")} no text to read`'),
    # GA1b: the question's form and what a check says, in the workspace's words.
    ("panel", '"About: the whole case, searched with your question\'s words"', 'about: "About: the whole case, searched with your question\'s words",'),
    ("panel", "Your question", 'label: "Your question",'),
    ("panel", ">Will read: {readWords(will.read)}</p>", "`Will read: ${what}`"),
    ("panel", '"No document will be read whole: the answer will come from what the search found."', 'noDocumentWhole: "No document will be read whole: the answer will come from what the search found.",'),
    ("panel", "Will be answered by {will.engine_label}", "`Will be answered by ${label}${model ? ` (${model})` : \"\"}`"),
    ("panel", '{will.refused ?? "No engine may answer this question."}', 'noEngine: "No engine may answer this question.",'),
    ("panel", "{`${engine.label}: ${engine.reason}`}", "`${label}: ${reason}`"),
    # GA1d: a private view is said in the workspace's words.
    ("panel", ", private to you until you share it.", 'privateView: "This view is private to you until you share it.",'),
    # GA1e: the two actions and the saved sentence, in the workspace's words.
    ("answer_actions", "            Show all on graph\n", 'showAll: "Show all on graph",'),
    ("answer_actions", "            Save as a view\n", 'saveAsView: "Save as a view",'),
    ("answer_actions", 'aria-label="This answer\'s items"', 'items: "This answer\'s items",'),
    ("workspace_app", "`Saved as a view: ${saved.view.name}.", "`Saved as a view: ${name}.`"),
)


def workspace_words_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for source, theirs, ours in WORKSPACE_WORDS:
        if theirs not in data[source]:
            found.append(f"the workspace ({source}) no longer says {theirs!r}")
        if ours not in data["words"]:
            found.append(f"the page does not say the workspace's words: askWords.ts does not hold {ours!r}")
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
    sent_census_problems,
    action_sent_problems,
    nullable_problems,
    workspace_words_problems,
    rights_problems,
)


# ---------------------------------------------------------------------------------------------------- the real inputs


def test_the_real_inputs_have_no_problem() -> None:
    data = inputs()
    for check in CHECKS:
        assert check(data) == [], check.__name__


def test_every_scenario_has_a_page_test_and_back() -> None:
    assert scenario_problems(inputs()) == []
    assert KEYBOARD_TEST.is_file(), "AC13 names keyboard/ask.spec.ts, which is not a file"
    assert SCRIPTS_OFF_TEST.is_file(), "AC14 names scripts-off/ask.spec.ts, which is not a file"
    section = section_of(read(SPEC_08))
    for name in ("keyboard/ask.spec.ts", "scripts-off/ask.spec.ts", "test_govuk_ask_scenario.py"):
        assert name in section, name


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(inputs()) == []


def test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off() -> None:
    assert prose_problems(inputs()) == []


def test_the_ask_row_carries_the_scenario_and_no_route() -> None:
    assert function_problems(inputs()) == []


def test_the_route_list_has_the_trees_pages() -> None:
    assert route_problems(inputs()) == []


def test_the_page_module_is_the_ask_rows_at_its_path() -> None:
    assert module_problems(inputs()) == []


def test_the_field_census_is_the_models_fields() -> None:
    assert census_problems(inputs()) == []


def test_a_post_sends_the_question_and_the_whole_case_alone() -> None:
    assert sent_census_problems(inputs()) == []


def test_the_page_allows_exactly_the_models_values() -> None:
    assert values_problems(inputs()) == []


def test_the_page_test_takes_null_where_the_models_do() -> None:
    assert nullable_problems(inputs()) == []


def test_the_page_says_the_workspaces_words() -> None:
    assert workspace_words_problems(inputs()) == []


def test_the_rights_comment_says_what_the_routes_enforce() -> None:
    assert rights_problems(inputs()) == []


# ---------------------------------------------------------------------------------------------------- the real route


async def test_the_fixtures_answers_are_the_real_routes() -> None:
    data = world()
    assert await fixture_problems(data) == []
    # Every field of the model is in what the route sends, so the page's strict reader may require each one.
    for answer in data["sent"]["senior"]:
        assert set(answer) == set(QuestionAnswer.model_fields), answer["id"]
        for key, model in (
            ("citations", Citation),
            ("candidates", ExtractionCandidateRecord),
            ("graph_citations", GraphCitation),
            ("search_citations", SearchCitation),
        ):
            for item in answer[key]:
                assert set(item) == set(model.model_fields), (answer["id"], key)
        if answer["read"] is not None:
            assert set(answer["read"]) == set(ReadSummary.model_fields), answer["id"]


async def test_the_real_route_leaves_out_what_the_reader_may_not_see() -> None:
    """Rules 3 and 4, for the page's one read: the owner's three kinds of answer (question 2 (b)), a document above the
    lower reader, and a proposal of another unit."""
    data = world()
    sent, refusals = await real_answers(data)
    # Documents only, and graph facts in the view: sent. Graph facts outside the view: sent to nobody, its asker included,
    # since the page has no working set of its own and the route reads the case's view as the reader may see it.
    assert asked(sent["senior"]) == ["q-old", "q-documents", "q-graph-in", "q-secret", "q-case"]
    assert asked(sent["junior"]) == ["q-old", "q-documents", "q-graph-in", "q-case"]
    out = next(entry for entry in data["entries"] if entry["id"] == "q-graph-out")
    assert out["author"] == data["readers"]["senior"]["id"]
    for key in READERS:
        text = json.dumps(sent[key])
        assert "q-graph-out" not in text and "QUILL" not in text, key
        assert "FOREIGNER" not in text and "cand-foreign" not in text, key
    assert "debrief" not in json.dumps(sent["junior"]).lower()
    assert {name: r["status"] for name, r in refusals.items()} == {
        "unshared": 404,
        "elsewhere": 404,
        "no_case": 404,
        "no_right": 403,
    }
    assert refusals["unshared"] == refusals["elsewhere"] == refusals["no_case"]


async def test_the_route_check_fails_for_each_planted_fault() -> None:
    """Rule 15: the world changed one way at a time, as a hand-edited fixture would be."""
    real = world()
    assert await fixture_problems(real) == []

    def hidden_answer_sent(data: dict[str, Any]) -> None:
        secret = next(a for a in data["sent"]["senior"] if a["id"] == "q-secret")
        data["sent"]["junior"].append(secret)

    def field_dropped(data: dict[str, Any]) -> None:
        del data["sent"]["junior"][0]["engine"]

    def foreign_proposal_sent(data: dict[str, Any]) -> None:
        foreign = next(c for c in data["candidates"] if c["id"] == "cand-foreign")
        data["sent"]["junior"][1]["candidates"].append(foreign)

    def refusal_softened(data: dict[str, Any]) -> None:
        data["refusals"]["unshared"] = {"status": 403, "body": {"detail": "viewer needed"}}

    for plant, expected in (
        (hidden_answer_sent, "answer to junior"),
        (field_dropped, "answer to junior"),
        (foreign_proposal_sent, "answer to junior"),
        (refusal_softened, "refusal unshared"),
    ):
        data = copy.deepcopy(real)
        plant(data)
        found = await fixture_problems(data)
        assert any(expected in message for message in found), (plant.__name__, found)

    # The route's filter is what hides: put the outside node in the view, and the answer about it is sent.
    data = copy.deepcopy(real)
    data["view"]["nodes"] += data["outside_the_view"]
    data["outside_the_view"] = []
    sent, _ = await real_answers(data)
    assert "q-graph-out" in asked(sent["senior"])
    # And the lower reader's missing answer is the clearance's doing, not the file's.
    data = copy.deepcopy(real)
    data["readers"]["junior"]["clearance"] = "SECRET"
    sent, _ = await real_answers(data)
    assert "q-secret" in asked(sent["junior"])


# ---------------------------------------------------------------------------------------------------- asking (slice GA1b)

#: The two routes the page posts to, by the fixture's name for them.
ASK_ROUTES = {"ask": "questions", "will_read": "questions/will-read"}

#: Each refusal the fixture models for a post, before anything is asked of a model, in the routes' order (the right, the
#: case's gate and level, the body): the reader who meets it, the case (None: the world's) and the body posted.
ASK_REFUSED: dict[str, tuple[str, str | None, dict[str, Any]]] = {
    "no_right": ("no-right", None, {"question": "Which orders were late?", "read_from": "case"}),
    "no_right_no_case": ("no-right", "c-no-such-case", {"question": "Which orders were late?", "read_from": "case"}),
    "engineer": ("engineer", None, {"question": "Which orders were late?", "read_from": "case"}),
    "unshared": ("unshared", None, {"question": "Which orders were late?", "read_from": "case"}),
    "elsewhere": ("elsewhere", None, {"question": "Which orders were late?", "read_from": "case"}),
    "no_case": ("senior", "c-no-such-case", {"question": "Which orders were late?", "read_from": "case"}),
    "viewer": ("junior", None, {"question": "Which orders were late?", "read_from": "case"}),
    # The level before the body: a Viewer's bad body is the level's refusal, not the body's.
    "viewer_bad_body": ("junior", None, {"question": "", "read_from": "case"}),
    "too_short": ("senior", None, {"question": "", "read_from": "case"}),
    "too_long": ("senior", None, {"question": "x" * 2001, "read_from": "case"}),
    "bad_read_from": ("senior", None, {"question": "Which orders were late?", "read_from": "board"}),
}

#: A refusal's body holds the question as posted where the route echoes it; the world file holds this mark in its place.
AS_SENT = "<as sent>"


class _NoModel:
    """Stands in for every store a post's route depends on past its gates: reached, it fails the test (nothing here asks a
    model, reads a view or searches)."""

    def __getattr__(self, name: str) -> Any:
        raise AssertionError(f"a refused post reached {name}: the route's order is not the fixture's")


def post_answer(
    data: dict[str, Any], key: str, route: str, body: dict[str, Any], case: str | None = None
) -> tuple[int, Any]:
    """What the real app answers the reader `key` posting `body` to one of the case's two asking routes: the route's right, its
    case gate and level, and its body's validation, in the real order. A post that would pass reaches `_NoModel`."""
    who = data["readers"][key]
    principal = Principal(
        id=who["id"], clearance=who["clearance"], org_unit=who["unit"], roles=who["roles"]
    )
    views = view_store(data)
    overrides: dict[Callable[..., Any], Callable[[], Any]] = {
        conduit.get_principal: lambda: principal,
        conduit.get_investigations: lambda: _Investigations(data, who["level"], data["unit"]),
        conduit.get_audit: lambda: _Audit(),
        conduit.get_questions: lambda: _NoModel(),
        conduit.get_principal_names: lambda: _Names(data["names"]),
        # The real store: a post with a view's id is let past it only for a view the reader may see (slice GA1d); one without
        # never reaches it.
        conduit.get_case_views: lambda: views,
        conduit.get_working_set: lambda: _NoModel(),
        conduit.get_search_index: lambda: None,
        conduit.get_search_working_set: lambda: None,
    }
    before = dict(conduit.app.dependency_overrides)
    conduit.app.dependency_overrides.update(overrides)
    try:
        response = TestClient(conduit.app, raise_server_exceptions=False).post(
            f"/v1/investigations/{case or data['case_id']}/{route}", json=body
        )
    finally:
        conduit.app.dependency_overrides.clear()
        conduit.app.dependency_overrides.update(before)
    # A 500 (a post that reached `_NoModel`, or anything else unforeseen) is text: said as text, never a fixture's body.
    try:
        return response.status_code, response.json()
    except ValueError:
        return response.status_code, response.text


def _as_sent(value: Any, question: Any) -> Any:
    """A refusal's body with the posted question put back where the world file holds `AS_SENT`."""
    if isinstance(value, dict):
        return {k: _as_sent(v, question) for k, v in value.items()}
    if isinstance(value, list):
        return [_as_sent(v, question) for v in value]
    return question if value == AS_SENT else value


def real_ask_refusals(data: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """`{route: {refusal: {status, body}}}`: what the real routes answer each refused post."""
    out: dict[str, dict[str, Any]] = {}
    for name, route in ASK_ROUTES.items():
        out[name] = {}
        for refusal, (key, case, body) in ASK_REFUSED.items():
            status, answer = post_answer(data, key, route, body, case)
            out[name][refusal] = {"status": status, "body": answer}
    return out


#: The rights of the world's roles that the page and the routes ask about: the fixture's `ROLE_RIGHTS`, held to `rights_for`.
ASKED_RIGHTS = {"ask_model", "extract_files", "investigate"}


def ask_fixture_problems(data: dict[str, Any], fixture: str) -> list[str]:
    """Where what the fixture Conduit answers a post (the world's `asking`, and its `ROLE_RIGHTS`) differs from the real
    routes, or is not a body of the routes' models."""
    from services.api.app import _model_engine_refused_handler
    from adapters.model_litellm.errors import ModelEngineRefused
    from schemas.questions import WillRead
    from schemas.rights import rights_for

    found: list[str] = []
    asking = data.get("asking", {})
    real = real_ask_refusals(data)
    for route, refusals in real.items():
        for refusal, said in refusals.items():
            if route == "will_read" and refusal == "too_short":
                continue  # will read takes an empty question (the next test shows it): no refusal to model
            held = asking.get("refusals", {}).get(route, {}).get(refusal)
            question = ASK_REFUSED[refusal][2]["question"]
            if held is None or _as_sent(held, question) != said:
                found.append(f"the fixture's refusal {refusal} of {route} is not the route's: {said}")
    # The answer the fixture gives a question asked: a body of the route's model, read over the whole case, every proposal
    # pending (rule 5: nothing a model proposes is accepted on the asker's behalf).
    answer = asking.get("answer", {})
    try:
        model = QuestionAnswer.model_validate(answer)
    except ValueError as error:
        found.append(f"the fixture's answer to a question is not a QuestionAnswer: {error}")
    else:
        if set(answer) != set(QuestionAnswer.model_fields):
            found.append("the fixture's answer to a question does not send every field")
        if model.read is None or model.read.read_from != "case":
            found.append("the fixture's answer to a question did not read the whole case")
        if any(c.status != CandidateStatus.PENDING for c in model.candidates):
            found.append("the fixture's answer to a question holds a proposal that is not pending")
    will = asking.get("will_read", {})
    try:
        read = WillRead.model_validate(will)
    except ValueError as error:
        found.append(f"the fixture's will-read is not a WillRead: {error}")
    else:
        if set(will) != set(WillRead.model_fields) or read.read.read_from != "case":
            found.append("the fixture's will-read does not send every field, or not of the whole case")
    # The engine's bound, in the Conduit's own words, as its handler writes them.
    bound = asking.get("bound", {})
    made = asyncio.run(
        _model_engine_refused_handler(
            None,  # type: ignore[arg-type]
            ModelEngineRefused("timed_out", engine_label="This deployment's own model", timeout_seconds=900),
        )
    )
    if bound != {"status": made.status_code, "body": json.loads(made.body)}:
        found.append(f"the fixture's bound is not the Conduit's: {made.status_code} {made.body!r}")
    # The roles' rights the fixture reads, as the real table gives them.
    block = re.search(r"export const ROLE_RIGHTS[^=]*= \{(.*?)\};", fixture, flags=re.DOTALL)
    held_rights = {m.group(1): sorted(names(m.group(2))) for m in re.finditer(r"(\w+): \[([^\]]*)\]", block.group(1) if block else "")}
    for role in sorted({r for reader in data["readers"].values() for r in reader["roles"]}):
        wanted = sorted(ASKED_RIGHTS & {r.value for r in rights_for([role])})
        if held_rights.get(role) != wanted:
            found.append(f"the fixture gives {role} {held_rights.get(role)} of the asked rights, the real table {wanted}")
    return found


ASK_FIXTURE = PAGES / "test" / "govuk" / "askConduit.ts"


# ---------------------------------------------------------------------------------------------------- reviewing (slice GA1c)

#: Each refusal of a review the fixture models, in the routes' order (the right, the case's gate and level, the candidate, then
#: not pending): the reader, the case (None: the world's) and the candidate.
REVIEW_REFUSED: dict[str, tuple[str, str | None, str]] = {
    "no_right": ("no-right", None, "cand-pending"),
    "no_right_no_case": ("no-right", "c-no-such-case", "cand-pending"),
    "engineer": ("engineer", None, "cand-pending"),
    "unshared": ("unshared", None, "cand-pending"),
    "elsewhere": ("elsewhere", None, "cand-pending"),
    "no_case": ("senior", "c-no-such-case", "cand-pending"),
    "viewer": ("junior", None, "cand-pending"),
    # The level before the candidate: a Viewer's post of another unit's candidate is the level's refusal.
    "viewer_foreign": ("junior", None, "cand-foreign"),
    "foreign": ("senior", None, "cand-foreign"),
    "missing": ("senior", None, "cand-missing"),
    "not_pending": ("senior", None, "cand-accepted"),
    "rejected_not_pending": ("senior", None, "cand-rejected"),
}
REVIEW_VERBS = ("accept", "reject")


class _Valkey:
    """The case's stream, as accept publishes to it: kept, never sent."""

    def __init__(self) -> None:
        self.published: list[tuple[str, str]] = []

    async def publish(self, channel: str, message: str) -> int:
        self.published.append((channel, message))
        return 0


def review_answer(
    data: dict[str, Any],
    key: str,
    verb: str,
    candidate: str,
    case: str | None = None,
    view: str | None = None,
) -> tuple[int, Any]:
    """What the real app answers the reader `key` accepting or rejecting `candidate` in the case's own conversation, or with
    `view` in that saved view's (slice GA1d): the route's right, its case gate and level, the view store's gate, the real
    `QuestionsService` over the world (the candidate, kept with a view or none, its document, its state), in the real order."""
    who = data["readers"][key]
    principal = Principal(
        id=who["id"], clearance=who["clearance"], org_unit=who["unit"], roles=who["roles"]
    )
    service = asyncio.run(_service(data))
    views = view_store(data)
    overrides: dict[Callable[..., Any], Callable[[], Any]] = {
        conduit.get_principal: lambda: principal,
        conduit.get_investigations: lambda: _Investigations(data, who["level"], data["unit"]),
        conduit.get_audit: lambda: _Audit(),
        conduit.get_questions: lambda: service,
        conduit.get_case_views: lambda: views,
        conduit.get_valkey: lambda: _Valkey(),
    }
    before = dict(conduit.app.dependency_overrides)
    conduit.app.dependency_overrides.update(overrides)
    try:
        response = TestClient(conduit.app, raise_server_exceptions=False).post(
            f"/v1/investigations/{case or data['case_id']}/questions/candidates/{candidate}/{verb}",
            params={} if view is None else {"view_id": view},
        )
    finally:
        conduit.app.dependency_overrides.clear()
        conduit.app.dependency_overrides.update(before)
    try:
        return response.status_code, response.json()
    except ValueError:
        return response.status_code, response.text


def real_review_refusals(data: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """`{verb: {refusal: {status, body}}}`: what the real routes answer each refused review."""
    return {
        verb: {
            name: dict(zip(("status", "body"), review_answer(data, key, verb, candidate, case), strict=True))
            for name, (key, case, candidate) in REVIEW_REFUSED.items()
        }
        for verb in REVIEW_VERBS
    }


def review_fixture_problems(data: dict[str, Any]) -> list[str]:
    """Where what the fixture answers a review (the world's `reviewing`) differs from the real routes."""
    found: list[str] = []
    reviewing = data.get("reviewing", {})
    for verb, refusals in real_review_refusals(data).items():
        for name, said in refusals.items():
            if reviewing.get("refusals", {}).get(verb, {}).get(name) != said:
                found.append(f"the fixture's refusal {name} of {verb} is not the route's: {said}")
    # What passes. A reject is the real route's answer to the senior's pending proposal. An accept passes every gate of the real
    # route and then writes a node, which the questions tests' graph fake cannot (it has no `upsert_nodes`): its answer is held
    # to the route's own model, `QuestionAccepted`, instead.
    from services.api.questions import QuestionAccepted

    status, body = review_answer(copy.deepcopy(data), "senior", "reject", "cand-pending")
    if reviewing.get("done", {}).get("reject") != {"status": status, "body": body}:
        found.append(f"the fixture's reject of a pending proposal is not the route's: {status} {body}")
    accepted = reviewing.get("done", {}).get("accept", {})
    try:
        QuestionAccepted.model_validate(accepted.get("body"))
    except ValueError as error:
        found.append(f"the fixture's accept answers what is not a QuestionAccepted: {error}")
    if accepted.get("status") != 200 or set(accepted.get("body") or {}) != set(QuestionAccepted.model_fields):
        found.append("the fixture's accept does not answer 200 with every field of QuestionAccepted")
    return found


def test_the_fixtures_reviews_are_the_real_routes() -> None:
    """GA1c: the fixture refuses a review as the two routes do, in their order, and answers one done as they answer it."""
    assert review_fixture_problems(world()) == []


def test_the_review_routes_refuse_in_the_fixtures_order() -> None:
    """The order itself, read from the real routes: the right before the case, the level before the candidate, another unit's
    candidate the same as a missing one (no oracle that it exists), and a second review a 409."""
    for verb, said in real_review_refusals(world()).items():
        assert said["no_right"] == said["no_right_no_case"] == said["engineer"], verb
        assert said["no_right"]["status"] == 403, verb
        assert said["unshared"] == said["elsewhere"] == said["no_case"], verb
        assert said["viewer"]["status"] == 403 and said["viewer_foreign"] == said["viewer"], verb
        assert said["foreign"] == said["missing"] and said["foreign"]["status"] == 404, verb
        assert said["not_pending"] == said["rejected_not_pending"] == {"status": 409, "body": {"error": "candidate_not_pending"}}, verb


def test_the_review_fixture_check_fails_for_each_planted_fault() -> None:
    """Rule 15: the world's `reviewing` changed one way at a time."""
    real = world()
    assert review_fixture_problems(real) == []

    def second_review_let_through(data: dict[str, Any]) -> None:
        data["reviewing"]["refusals"]["accept"]["not_pending"] = data["reviewing"]["done"]["accept"]

    def foreign_said_apart(data: dict[str, Any]) -> None:
        data["reviewing"]["refusals"]["accept"]["foreign"] = {"status": 403, "body": {"detail": "You cannot review this"}}

    def candidate_before_level(data: dict[str, Any]) -> None:
        data["reviewing"]["refusals"]["reject"]["viewer_foreign"] = data["reviewing"]["refusals"]["reject"]["foreign"]

    for plant, expected in (
        (second_review_let_through, "refusal not_pending of accept"),
        (foreign_said_apart, "refusal foreign of accept"),
        (candidate_before_level, "refusal viewer_foreign of reject"),
    ):
        data = copy.deepcopy(real)
        plant(data)
        assert any(expected in m for m in review_fixture_problems(data)), plant.__name__


def test_the_fixtures_posts_are_the_real_routes() -> None:
    """Case 13: the fixture refuses as the two routes do, in their order (the right, the level, the body), answers a question
    with a body of the route's model whose proposals are all pending, and says the engine's bound in the Conduit's words."""
    assert ask_fixture_problems(world(), read(ASK_FIXTURE)) == []


def test_the_routes_refuse_in_the_fixtures_order() -> None:
    """The order itself, read from the real routes: the right before the case (no such case is told apart from nothing without
    the right), the level before the body (a Viewer's empty question is the level's refusal)."""
    real = real_ask_refusals(world())
    for route in ASK_ROUTES:
        said = real[route]
        assert said["no_right"] == said["no_right_no_case"], route
        assert said["no_right"]["status"] == 403 and said["engineer"] == said["no_right"], route
        assert said["unshared"] == said["elsewhere"] == said["no_case"], route
        assert said["no_case"]["status"] == 404, route
        assert said["viewer"]["status"] == 403 and said["viewer_bad_body"] == said["viewer"], route
        assert {said[k]["status"] for k in ("too_long", "bad_read_from")} == {422}, route
    assert real["ask"]["too_short"]["status"] == 422
    # Will read takes an empty question: only asking needs one.
    assert real["will_read"]["too_short"]["status"] != 422


def test_the_ask_fixture_check_fails_for_each_planted_fault() -> None:
    """Rule 15: the world's `asking` and the fixture's rights changed one way at a time, as a hand edit would change them."""
    real = world()
    fixture = read(ASK_FIXTURE)
    assert ask_fixture_problems(real, fixture) == []

    def viewer_answered(data: dict[str, Any]) -> None:
        data["asking"]["refusals"]["ask"]["viewer"] = {"status": 200, "body": data["asking"]["answer"]}

    def body_before_level(data: dict[str, Any]) -> None:
        data["asking"]["refusals"]["ask"]["viewer_bad_body"] = data["asking"]["refusals"]["ask"]["too_short"]

    def accepted_proposal(data: dict[str, Any]) -> None:
        data["asking"]["answer"]["candidates"][0]["status"] = "accepted"

    def generic_bound(data: dict[str, Any]) -> None:
        data["asking"]["bound"] = {"status": 500, "body": {"detail": "Internal Server Error"}}

    def answer_from_the_graph(data: dict[str, Any]) -> None:
        data["asking"]["answer"]["read"]["read_from"] = "graph"

    for plant, expected in (
        (viewer_answered, "refusal viewer of ask"),
        (body_before_level, "refusal viewer_bad_body of ask"),
        (accepted_proposal, "not pending"),
        (generic_bound, "bound is not the Conduit's"),
        (answer_from_the_graph, "did not read the whole case"),
    ):
        data = copy.deepcopy(real)
        plant(data)
        found = ask_fixture_problems(data, fixture)
        assert any(expected in message for message in found), (plant.__name__, found)
    engineer_asks = fixture.replace('data_engineer: ["investigate"]', 'data_engineer: ["ask_model", "investigate"]')
    assert engineer_asks != fixture, "the plant's anchor is not in the fixture"
    found = ask_fixture_problems(real, engineer_asks)
    assert any("the fixture gives data_engineer" in message for message in found), found


# ---------------------------------------------------------------------------------------------------- a saved view (slice GA1d)

#: The world's saved views, by what each is to the senior reader (an Editor): their own private view, the junior's view shared with
#: the case, and the junior's own private one, which the senior may not see.
OWN_VIEW, SHARED_VIEW, HIDDEN_VIEW = "v-berths", "v-crossings", "v-notes"
GONE_VIEW = "v-gone"
#: A view's id longer than the routes take (`max_length=64`): the page sends a `view` it is given as it is, and the route refuses it.
TOO_LONG_VIEW = "v" * 65
#: Where a refusal's body echoes the view's id as sent, the world file holds this mark in its place.
VIEW_AS_SENT = "<view as sent>"
#: Each reader's views whose conversation the real route sends them, and the readers the views' list is held for.
IN_VIEW = {"senior": (OWN_VIEW, SHARED_VIEW), "junior": (SHARED_VIEW, HIDDEN_VIEW)}
LISTED = ("senior", "junior", "no-right")
#: Each refusal of a view's conversation (`GET .../questions?view_id=`), in the route's order: the reader, the case, the view.
VIEW_READ_REFUSED: dict[str, tuple[str, str | None, str]] = {
    "no_right": ("no-right", None, HIDDEN_VIEW),
    "unshared": ("unshared", None, OWN_VIEW),
    "no_case": ("senior", "c-no-such-case", OWN_VIEW),
    "hidden": ("senior", None, HIDDEN_VIEW),
    "gone": ("senior", None, GONE_VIEW),
    "too_long": ("senior", None, TOO_LONG_VIEW),
}
#: Each refusal of the views' list (`GET .../views`, the Viewer's level alone, no right).
VIEWS_LIST_REFUSED: dict[str, tuple[str, str | None]] = {
    "unshared": ("unshared", None),
    "elsewhere": ("elsewhere", None),
    "no_case": ("senior", "c-no-such-case"),
}
ASKED_IN_VIEW = "Which berths does this view hold?"
#: Each refusal of a post in a view, for both asking routes: the reader, the body. The level before the body, the body before the view.
ASK_VIEW_REFUSED: dict[str, tuple[str, dict[str, Any]]] = {
    "unshared": ("unshared", {"question": ASKED_IN_VIEW, "read_from": "case", "view_id": OWN_VIEW}),
    "viewer_hidden": ("junior", {"question": ASKED_IN_VIEW, "read_from": "case", "view_id": HIDDEN_VIEW}),
    "hidden_too_long": ("senior", {"question": "x" * 2001, "read_from": "case", "view_id": HIDDEN_VIEW}),
    "too_long_view": ("senior", {"question": ASKED_IN_VIEW, "read_from": "case", "view_id": TOO_LONG_VIEW}),
    "hidden": ("senior", {"question": ASKED_IN_VIEW, "read_from": "case", "view_id": HIDDEN_VIEW}),
    "gone": ("senior", {"question": ASKED_IN_VIEW, "read_from": "case", "view_id": GONE_VIEW}),
}
VIEW_CANDIDATE = "cand-view-pending"
#: Each refusal of a review with a view (or of a view's proposal without one): the reader, the candidate, the view.
REVIEW_VIEW_REFUSED: dict[str, tuple[str, str, str | None]] = {
    "unshared": ("unshared", VIEW_CANDIDATE, OWN_VIEW),
    "viewer_hidden": ("junior", VIEW_CANDIDATE, HIDDEN_VIEW),
    "too_long_view": ("senior", VIEW_CANDIDATE, TOO_LONG_VIEW),
    "hidden": ("senior", VIEW_CANDIDATE, HIDDEN_VIEW),
    "gone": ("senior", VIEW_CANDIDATE, GONE_VIEW),
    "without_view": ("senior", VIEW_CANDIDATE, None),
    "other_view": ("senior", VIEW_CANDIDATE, SHARED_VIEW),
}


def views_answer(data: dict[str, Any], key: str, case: str | None = None) -> tuple[int, Any]:
    """What the real app answers the reader `key` for the case's saved views (`GET .../views`, `list_case_views`): the Viewer's
    level, the store's own list of what the reader may see, and each view as `CaseView`. The world's views are filtered ones, so
    nothing of the graph is read (`_NoModel` fails the test if it is)."""
    who = data["readers"][key]
    principal = Principal(
        id=who["id"], clearance=who["clearance"], org_unit=who["unit"], roles=who["roles"]
    )
    views = view_store(data)
    overrides: dict[Callable[..., Any], Callable[[], Any]] = {
        conduit.get_principal: lambda: principal,
        conduit.get_investigations: lambda: _Investigations(data, who["level"], data["unit"]),
        conduit.get_audit: lambda: _Audit(),
        conduit.get_case_views: lambda: views,
        conduit.get_graph: lambda: _NoModel(),
    }
    before = dict(conduit.app.dependency_overrides)
    conduit.app.dependency_overrides.update(overrides)
    try:
        response = TestClient(conduit.app, raise_server_exceptions=False).get(
            f"/v1/investigations/{case or data['case_id']}/views"
        )
    finally:
        conduit.app.dependency_overrides.clear()
        conduit.app.dependency_overrides.update(before)
    return response.status_code, response.json()


def _mark(value: Any, sent: Any, marker: str) -> Any:
    """A real body with what was sent (`sent`) put back as `marker` wherever it is echoed, as the world file holds it."""
    if isinstance(value, dict):
        return {k: _mark(v, sent, marker) for k, v in value.items()}
    if isinstance(value, list):
        return [_mark(v, sent, marker) for v in value]
    return marker if value == sent else value


def _marked(value: Any, view: str | None) -> Any:
    """The too-long view's id echoed in a refusal, as `VIEW_AS_SENT`: only it, since a short id is also a store's key."""
    return _mark(value, TOO_LONG_VIEW, VIEW_AS_SENT) if view == TOO_LONG_VIEW else value


def real_view_answers(data: dict[str, Any]) -> dict[str, Any]:
    """Everything the real routes answer with a saved view, in the shape the world file holds it: each reader's views' list and
    its refusals; each view's conversation and its refusals; each refusal of a post and of a review in a view; and a reject in a
    view done. A body that echoes the too-long view's id holds `VIEW_AS_SENT` in its place."""
    service = asyncio.run(_service(data))
    out: dict[str, Any] = {"views_sent": {}, "views_refusals": {}, "sent_in_view": {}, "view_refusals": {}}
    for key in LISTED:
        status, body = views_answer(data, key)
        assert status == 200, (key, status, body)
        out["views_sent"][key] = body
    for name, (key, case) in VIEWS_LIST_REFUSED.items():
        status, body = views_answer(data, key, case)
        out["views_refusals"][name] = {"status": status, "body": body}
    for key, views in IN_VIEW.items():
        out["sent_in_view"][key] = {}
        for view in views:
            status, body = route_answer(data, service, key, view=view)
            assert status == 200, (key, view, status, body)
            out["sent_in_view"][key][view] = body
    for name, (key, case, view) in VIEW_READ_REFUSED.items():
        status, body = route_answer(data, service, key, case, view=view)
        out["view_refusals"][name] = {"status": status, "body": _marked(body, view)}
    out["ask_view_refusals"] = {}
    for route, path in ASK_ROUTES.items():
        out["ask_view_refusals"][route] = {}
        for name, (key, body) in ASK_VIEW_REFUSED.items():
            status, said = post_answer(data, key, path, body)
            # The question too long is echoed as GA1b's refusals hold it: `AS_SENT`.
            said = _marked(_mark(said, body["question"], AS_SENT) if len(body["question"]) > 2000 else said, body["view_id"])
            out["ask_view_refusals"][route][name] = {"status": status, "body": said}
    out["review_view_refusals"] = {}
    for verb in REVIEW_VERBS:
        out["review_view_refusals"][verb] = {}
        for name, (key, candidate, view) in REVIEW_VIEW_REFUSED.items():
            status, said = review_answer(data, key, verb, candidate, view=view)
            out["review_view_refusals"][verb][name] = {"status": status, "body": _marked(said, view)}
    status, body = review_answer(copy.deepcopy(data), "senior", "reject", VIEW_CANDIDATE, view=OWN_VIEW)
    out["review_done_in_view"] = {"status": status, "body": body}
    return out


def _held_view_answers(data: dict[str, Any]) -> dict[str, Any]:
    """What the world file holds of the same, read from where the fixture Conduit reads it."""
    return {
        "views_sent": data.get("views_sent"),
        "views_refusals": data.get("views_refusals"),
        "sent_in_view": data.get("sent_in_view"),
        "view_refusals": data.get("view_refusals"),
        "ask_view_refusals": data.get("asking", {}).get("view_refusals"),
        "review_view_refusals": data.get("reviewing", {}).get("view_refusals"),
        "review_done_in_view": data.get("reviewing", {}).get("done_in_view"),
    }


def view_fixture_problems(data: dict[str, Any]) -> list[str]:
    """Where what the world file holds for a saved view, which the fixture Conduit serves, differs from the real routes."""
    real = real_view_answers(data)
    held = _held_view_answers(data)
    found: list[str] = []
    for part, said in real.items():
        if not isinstance(said, dict) or part == "review_done_in_view":
            if held[part] != said:
                found.append(f"the fixture's {part} is not the route's: {said}")
            continue
        for name, value in said.items():
            if (held[part] or {}).get(name) != value:
                found.append(f"the fixture's {part} {name} is not the route's: {value}")
    return found


def test_the_fixtures_view_answers_are_the_real_routes() -> None:
    """GA1d (AC57): the fixture serves a view's list, a view's conversation and every refusal with a view as the real routes
    answer them over the same world."""
    assert view_fixture_problems(world()) == []


def test_the_view_routes_refuse_in_the_fixtures_order() -> None:
    """The order itself, read from the real routes: the right and the case before the view, the level before the body and the
    body before the view; a view the reader may not see the same 404 as none at all, on every route that takes a view; a view's
    proposal not found without that view named, nor through another."""
    real = real_view_answers(world())
    read = real["view_refusals"]
    assert read["no_right"]["status"] == 403 and read["unshared"] == read["no_case"]
    assert read["unshared"]["body"] == {"error": "investigation_not_found"}
    assert read["hidden"] == read["gone"] == {"status": 404, "body": {"error": "view_not_found"}}
    assert read["too_long"]["status"] == 422
    for route, said in real["ask_view_refusals"].items():
        assert said["hidden"] == said["gone"] == read["hidden"], route
        assert said["viewer_hidden"]["status"] == 403, route
        assert said["hidden_too_long"]["status"] == 422 and said["too_long_view"]["status"] == 422, route
        assert said["unshared"] == read["unshared"], route
    for verb, said in real["review_view_refusals"].items():
        assert said["hidden"] == said["gone"] == read["hidden"], verb
        assert said["viewer_hidden"]["status"] == 403 and said["too_long_view"]["status"] == 422, verb
        assert said["without_view"] == said["other_view"] == {"status": 404, "body": {"error": "extraction_candidate_not_found"}}, verb
    assert real["review_done_in_view"] == {"status": 200, "body": {"status": "rejected"}}
    # The list needs the level alone: a reader without the right to investigate is listed what they may see.
    assert [v["id"] for v in real["views_sent"]["no-right"]] == [SHARED_VIEW]
    assert real["views_refusals"]["unshared"] == real["views_refusals"]["elsewhere"] == real["views_refusals"]["no_case"]


def test_the_conversations_are_kept_apart() -> None:
    """ADR-144 decision 4: a view's conversation is kept with it, and never mixed with the case's (rule 3: the view's proposals
    are read only through the view). The route's filter is what keeps them apart: an entry moved to the case's own conversation
    is sent there."""
    data = world()
    service = asyncio.run(_service(data))
    case_ids = {a["id"] for a in route_answer(data, service, "senior")[1]}
    sent = real_view_answers(data)["sent_in_view"]
    own = [a["id"] for a in sent["senior"][OWN_VIEW]]
    shared = [a["id"] for a in sent["senior"][SHARED_VIEW]]
    assert own == ["q-view-quay", "q-view-tug"] and shared == ["q-view-crossing"]
    assert not case_ids & set(own) and not case_ids & set(shared) and not set(own) & set(shared)
    every = json.dumps([route_answer(data, service, "senior")[1], sent["senior"]])
    assert "q-view-notes" not in every and "Which notes are mine alone?" not in every
    assert VIEW_CANDIDATE not in json.dumps(route_answer(data, service, "senior")[1])
    assert VIEW_CANDIDATE in json.dumps(sent["senior"][OWN_VIEW])
    moved = copy.deepcopy(data)
    next(e for e in moved["entries"] if e["id"] == "q-view-tug")["view_id"] = None
    assert "q-view-tug" in asked(route_answer(moved, asyncio.run(_service(moved)), "senior")[1])


def test_the_view_fixture_check_fails_for_each_planted_fault() -> None:
    """Rule 15: the world's view answers changed one way at a time, as a hand edit would change them."""
    real = world()
    assert view_fixture_problems(real) == []

    def case_answer_in_view(data: dict[str, Any]) -> None:
        data["sent_in_view"]["senior"][OWN_VIEW].append(data["sent"]["senior"][0])

    def hidden_view_said(data: dict[str, Any]) -> None:
        data["view_refusals"]["hidden"] = {"status": 403, "body": {"error": "view_private"}}

    def proposal_found_without_view(data: dict[str, Any]) -> None:
        data["reviewing"]["view_refusals"]["accept"]["without_view"] = data["reviewing"]["done"]["accept"]

    def view_before_body(data: dict[str, Any]) -> None:
        data["asking"]["view_refusals"]["ask"]["hidden_too_long"] = data["asking"]["view_refusals"]["ask"]["hidden"]

    def hidden_view_listed(data: dict[str, Any]) -> None:
        data["views_sent"]["senior"].append(data["views_sent"]["junior"][-1])

    for plant, expected in (
        (case_answer_in_view, "sent_in_view senior"),
        (hidden_view_said, "view_refusals hidden"),
        (proposal_found_without_view, "review_view_refusals accept"),
        (view_before_body, "ask_view_refusals ask"),
        (hidden_view_listed, "views_sent senior"),
    ):
        data = copy.deepcopy(real)
        plant(data)
        found = view_fixture_problems(data)
        assert any(expected in message for message in found), (plant.__name__, found)
    # And the store is what refuses: share the junior's private view, and the senior is sent its conversation.
    data = copy.deepcopy(real)
    next(v for v in data["saved_views"] if v["id"] == HIDDEN_VIEW)["shared"] = True
    assert real_view_answers(data)["view_refusals"]["hidden"]["status"] == 200


# ---------------------------------------------------------------------------------------------------- an answer's actions (slice GA1e)

#: The answers whose items the page puts on the graph and saves as a view: a graph fact's two nodes and its link, and one record
#: the search found. Both are on the senior's and the junior's conversation (`sent`).
SHOWN, FOUND = "q-graph-in", "q-case"
#: Where a real answer holds what the store made (a view's id, when it was saved), the world file holds this mark in its place.
MADE = "<made>"
#: What the Vault no longer holds when the add is made, for the route's `not_shown`: one of the fact's nodes and its link.
GONE = ("n-marchbank", "l-assoc")
#: A working set's cap the world's five items are over, for the route's `limit_exceeded`.
SMALL_CAP = 4
#: More than each route takes, by one: `AddByIdsRequest.node_ids` (50,000) and `CaseViewInput.node_ids` (10,000).
TOO_MANY_TO_ADD = [f"n-many-{i}" for i in range(50_001)]
TOO_MANY_TO_SAVE = [f"n-many-{i}" for i in range(10_001)]


def answer_ids(data: dict[str, Any], answer_id: str) -> tuple[list[str], list[str]]:
    """`answerIds` as the shared package works it out (its graph facts' nodes and links, then its search's records' nodes, each
    once, in that order), from the answer as the real route sends it to the senior."""
    entry = next(a for a in data["sent"]["senior"] if a["id"] == answer_id)
    nodes: dict[str, None] = {}
    links: dict[str, None] = {}
    for fact in entry["graph_citations"]:
        nodes.update(dict.fromkeys(fact["node_ids"]))
        links.update(dict.fromkeys(fact["link_ids"]))
    for source in entry["search_citations"]:
        nodes.update(dict.fromkeys(source["node_ids"]))
    return list(nodes), list(links)


def _add_body(data: dict[str, Any], answer_id: str) -> dict[str, Any]:
    nodes, links = answer_ids(data, answer_id)
    return {"node_ids": nodes, "link_ids": links}


def _save_body(data: dict[str, Any], answer_id: str, name: str = "Answer: Who is Vance linked to?") -> dict[str, Any]:
    return {"name": name, "node_ids": answer_ids(data, answer_id)[0]}


class _History:
    """The case's history, as an add records a step in it: kept nowhere."""

    async def record_step(self, *args: object, **kwargs: object) -> None:
        return None


def write_answer(
    data: dict[str, Any],
    key: str,
    route: str,
    body: Any,
    *,
    case: str | None = None,
    gone: tuple[str, ...] = (),
    cap: int | None = None,
) -> tuple[int, Any]:
    """What the real app answers the reader `key` posting `body` to `route` of the case (`working-set/add-by-ids` or `views`): the
    route's right, the case's gate and level, the body's validation, then the real `WorkingSetService.add_by_ids` over the world's
    working set and graph (the access step reading each id for this reader, the cap), or the real view store's save and `wired`'s
    count of what this reader may see. `gone` are items the Vault no longer holds; `cap` the working set's cap."""
    who = data["readers"][key]
    principal = Principal(
        id=who["id"], clearance=who["clearance"], org_unit=who["unit"], roles=who["roles"]
    )
    unit = data["unit"]
    in_view = [_node(unit, spec) for spec in data["view"]["nodes"]]
    outside = [_node(unit, spec) for spec in data["outside_the_view"]]
    links = [_link(unit, spec) for spec in data["view"]["links"]]
    graph = FakeGraphPort(
        Subgraph(nodes=[], edges=[]),
        graph_nodes=[n for n in [*in_view, *outside] if n.id not in gone],
        graph_edges=[e for e in links if e.id not in gone],
    )
    working = FakeWorkingSetStore()
    asyncio.run(working.add_nodes(data["case_id"], in_view))
    asyncio.run(working.add_edges(data["case_id"], links))
    working_set = WorkingSetService(graph, working, load_uk_le_scheme())
    views = view_store(data)
    overrides: dict[Callable[..., Any], Callable[[], Any]] = {
        conduit.get_principal: lambda: principal,
        conduit.get_investigations: lambda: _Investigations(data, who["level"], unit),
        conduit.get_audit: lambda: _Audit(),
        conduit.get_working_set: lambda: working_set,
        conduit.get_history: lambda: _History(),
        conduit.get_valkey: lambda: _Valkey(),
        conduit.get_graph: lambda: graph,
        conduit.get_case_views: lambda: views,
    }
    before = dict(conduit.app.dependency_overrides)
    cap_before = service_module.MAX_NODES
    conduit.app.dependency_overrides.update(overrides)
    if cap is not None:
        service_module.MAX_NODES = cap
    try:
        response = TestClient(conduit.app, raise_server_exceptions=False).post(
            f"/v1/investigations/{case or data['case_id']}/{route}", json=body
        )
    finally:
        service_module.MAX_NODES = cap_before
        conduit.app.dependency_overrides.clear()
        conduit.app.dependency_overrides.update(before)
    try:
        return response.status_code, response.json()
    except ValueError:
        return response.status_code, response.text


def _as_sent_whole(value: Any, sent: Any) -> Any:
    """A real body with what was sent put back as `AS_SENT` wherever it is echoed whole (a list of ids, a name), as the world file
    holds it; compared before it is walked, so a list echoed whole is one mark."""
    if value == sent:
        return AS_SENT
    if isinstance(value, dict):
        return {k: _as_sent_whole(v, sent) for k, v in value.items()}
    if isinstance(value, list):
        return [_as_sent_whole(v, sent) for v in value]
    return value


#: Each refusal of an add the fixture models, in the route's order (the right, the case's gate and level, then the body): the reader,
#: the case (None: the world's) and what is posted (`SHOWN`'s ids, or a body of its own).
ADD_REFUSED: dict[str, tuple[str, str | None, Any]] = {
    "no_right": ("no-right", None, SHOWN),
    "no_right_no_case": ("no-right", "c-no-such-case", SHOWN),
    "unshared": ("unshared", None, SHOWN),
    "elsewhere": ("elsewhere", None, SHOWN),
    "no_case": ("senior", "c-no-such-case", SHOWN),
    "viewer": ("junior", None, SHOWN),
    # The level before the body: a Viewer's body of too many ids is the level's refusal.
    "viewer_bad_body": ("junior", None, {"node_ids": TOO_MANY_TO_ADD, "link_ids": []}),
    "too_many": ("senior", None, {"node_ids": TOO_MANY_TO_ADD, "link_ids": []}),
}
#: Each refusal of a save, in the route's order (the right, the case's gate at the Viewer's level, then the body).
SAVE_REFUSED: dict[str, tuple[str, str | None, Any]] = {
    "no_right": ("no-right", None, SHOWN),
    "no_right_no_case": ("no-right", "c-no-such-case", SHOWN),
    "unshared": ("unshared", None, SHOWN),
    "elsewhere": ("elsewhere", None, SHOWN),
    "no_case": ("senior", "c-no-such-case", SHOWN),
    "empty_name": ("senior", None, {"name": "", "node_ids": ["n-vance"]}),
    "long_name": ("senior", None, {"name": "x" * 201, "node_ids": ["n-vance"]}),
    "too_many": ("senior", None, {"name": "Answer: Who is Vance linked to?", "node_ids": TOO_MANY_TO_SAVE}),
}
#: Each add and save that passes, by reader and answer: the senior adds (an Editor); both readers save (the Viewer's gate).
ADDED = (("senior", SHOWN), ("senior", FOUND))
SAVED = (("senior", SHOWN), ("senior", FOUND), ("junior", SHOWN), ("junior", FOUND))


def _posted(data: dict[str, Any], given: Any, body: Callable[[dict[str, Any], str], dict[str, Any]]) -> Any:
    return body(data, given) if isinstance(given, str) else given


def _held_refusal(status: int, body: Any, posted: Any) -> dict[str, Any]:
    """A refusal as the world file holds it: an echo of the ids or the name posted, whole, as `AS_SENT`."""
    if status == 422 and isinstance(posted, dict):
        for field in ("node_ids", "name"):
            if field in posted and (field == "name" or len(posted[field]) > 10_000):
                body = _as_sent_whole(body, posted[field])
    return {"status": status, "body": body}


def _made(body: Any) -> Any:
    """A saved view's answer with what the store made (`id`, `created_at`) as `MADE`, and its name as `AS_SENT`."""
    if not isinstance(body, dict):
        return body
    return {**body, "id": MADE, "created_at": MADE, "name": AS_SENT}


def real_action_answers(data: dict[str, Any]) -> dict[str, Any]:
    """Everything the real routes answer the page's two writes, in the shape the world file holds it (`adding`, `saving`)."""
    adding: dict[str, Any] = {"answers": [], "refusals": {}}
    for key, answer in ADDED:
        body = _add_body(data, answer)
        status, said = write_answer(data, key, "working-set/add-by-ids", body)
        adding["answers"].append({"reader": key, **body, "status": status, "body": said})
    status, said = write_answer(data, "senior", "working-set/add-by-ids", _add_body(data, SHOWN), gone=GONE)
    adding["gone"] = {"status": status, "body": said}
    status, said = write_answer(data, "senior", "working-set/add-by-ids", _add_body(data, SHOWN), cap=SMALL_CAP)
    adding["cap"] = {"status": status, "body": said}
    for name, (key, case, given) in ADD_REFUSED.items():
        posted = _posted(data, given, _add_body)
        status, said = write_answer(data, key, "working-set/add-by-ids", posted, case=case)
        adding["refusals"][name] = _held_refusal(status, said, posted)
    saving: dict[str, Any] = {"answers": [], "refusals": {}}
    for key, answer in SAVED:
        body = _save_body(data, answer)
        status, said = write_answer(data, key, "views", body)
        saving["answers"].append({"reader": key, "node_ids": body["node_ids"], "status": status, "body": _made(said)})
    for name, (key, case, given) in SAVE_REFUSED.items():
        posted = _posted(data, given, _save_body)
        status, said = write_answer(data, key, "views", posted, case=case)
        saving["refusals"][name] = _held_refusal(status, said, posted)
    return {"adding": adding, "saving": saving}


def action_fixture_problems(data: dict[str, Any]) -> list[str]:
    """Where what the world file holds for the two writes, which the fixture Conduit serves, differs from the real routes."""
    real = real_action_answers(data)
    found: list[str] = []
    for part, said in real.items():
        held = data.get(part, {})
        for name, value in said.items():
            if name == "refusals":
                for refusal, answer in value.items():
                    if held.get("refusals", {}).get(refusal) != answer:
                        found.append(f"the fixture's {part} refusal {refusal} is not the route's: {answer}")
            elif held.get(name) != value:
                found.append(f"the fixture's {part} {name} is not the route's: {value}")
    return found


def test_the_fixtures_actions_are_the_real_routes() -> None:
    """GA1e (AC72): the fixture answers an add of an answer's items and a save of its nodes as the real routes do over the same
    world, the cap's refusal and items the Vault no longer holds included, and refuses each as they do, in their order."""
    assert action_fixture_problems(world()) == []


def test_the_action_routes_refuse_in_the_fixtures_order() -> None:
    """The order itself, read from the real routes: the right before the case, the case's gate before the level, the level before
    the body; a Viewer may save a view but not add to the graph; past the cap nothing is added and the three choices are named,
    *Save as a view* first; an item the Vault no longer holds is counted, never named."""
    data = world()
    real = real_action_answers(data)
    add = real["adding"]["refusals"]
    assert add["no_right"] == add["no_right_no_case"] and add["no_right"]["status"] == 403
    assert add["no_right"]["body"]["detail"]["error"] == "right_required"
    assert add["unshared"] == add["elsewhere"] == add["no_case"] and add["no_case"]["status"] == 404
    assert add["viewer"]["status"] == 403 and add["viewer_bad_body"] == add["viewer"]
    assert add["too_many"]["status"] == 422
    save = real["saving"]["refusals"]
    assert save["no_right"] == save["no_right_no_case"] == add["no_right"]
    assert save["unshared"] == save["elsewhere"] == save["no_case"] == add["no_case"]
    assert {save[k]["status"] for k in ("empty_name", "long_name", "too_many")} == {422}
    assert [a["status"] for a in real["saving"]["answers"]] == [201, 201, 201, 201]
    assert [(a["reader"], a["body"]["chosen"]) for a in real["saving"]["answers"]] == [("senior", 2), ("senior", 1), ("junior", 2), ("junior", 1)]
    assert [a["status"] for a in real["adding"]["answers"]] == [200, 200]
    assert [a["body"]["not_shown"] for a in real["adding"]["answers"]] == [0, 0]
    gone = real["adding"]["gone"]
    assert gone["status"] == 200 and gone["body"]["not_shown"] == 2
    assert not set(GONE) & set(json.dumps(gone["body"]).split('"'))
    cap = real["adding"]["cap"]
    assert cap["status"] == 409 and cap["body"]["error"] == "limit_exceeded"
    assert cap["body"]["options"][0] == "save_as_view" and len(cap["body"]["options"]) == 3
    # The store is what refuses: with the cap lifted the same add passes.
    assert write_answer(data, "senior", "working-set/add-by-ids", _add_body(data, SHOWN), cap=50)[0] == 200


def test_the_action_fixture_check_fails_for_each_planted_fault() -> None:
    """Rule 15: the world's `adding` and `saving` changed one way at a time, as a hand edit would change them."""
    real = world()
    assert action_fixture_problems(real) == []

    def viewer_added(data: dict[str, Any]) -> None:
        data["adding"]["refusals"]["viewer"] = {"status": 200, "body": data["adding"]["answers"][0]["body"]}

    def body_before_level(data: dict[str, Any]) -> None:
        data["adding"]["refusals"]["viewer_bad_body"] = data["adding"]["refusals"]["too_many"]

    def gone_said_shown(data: dict[str, Any]) -> None:
        data["adding"]["gone"]["body"]["not_shown"] = 0

    def cap_let_through(data: dict[str, Any]) -> None:
        data["adding"]["cap"] = {"status": 200, "body": data["adding"]["answers"][0]["body"]}

    def viewer_save_refused(data: dict[str, Any]) -> None:
        data["saving"]["answers"][2] = {**data["saving"]["answers"][2], "status": 403, "body": data["adding"]["refusals"]["viewer"]["body"]}

    def hidden_counted(data: dict[str, Any]) -> None:
        data["saving"]["answers"][0]["body"]["chosen"] = 5

    for plant, expected in (
        (viewer_added, "adding refusal viewer"),
        (body_before_level, "adding refusal viewer_bad_body"),
        (gone_said_shown, "adding gone"),
        (cap_let_through, "adding cap"),
        (viewer_save_refused, "saving answers"),
        (hidden_counted, "saving answers"),
    ):
        data = copy.deepcopy(real)
        plant(data)
        found = action_fixture_problems(data)
        assert any(expected in message for message in found), (plant.__name__, found)


# ---------------------------------------------------------------------------------------------------- planted faults (rule 15)


def _without_row(row_id: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        data["spec_08"] = "\n".join(
            line for line in data["spec_08"].splitlines() if not line.startswith(f"| {row_id} |")
        )

    return plant


def _replace(key: str, old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        assert old in data[key], f"the plant's anchor {old!r} is not in {key}"
        data[key] = data[key].replace(old, new, 1)

    return plant


def _in_section(old: str, new: str) -> Callable[[dict[str, Any]], None]:
    """A change inside Scenario AC's own section: other scenarios carry some of the same sentences."""

    def plant(data: dict[str, Any]) -> None:
        section = section_of(data["spec_08"])
        assert old in section, f"the plant's anchor {old!r} is not in Scenario AC"
        data["spec_08"] = data["spec_08"].replace(section, section.replace(old, new), 1)

    return plant


def _tree_of_row(row_id: str, tree: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        lines = data["spec_08"].splitlines()
        index = next(i for i, line in enumerate(lines) if line.startswith(f"| {row_id} |"))
        assert lines[index].endswith("| GOV.UK |")
        lines[index] = lines[index][: -len("| GOV.UK |")] + f"| {tree} |"
        data["spec_08"] = "\n".join(lines)

    return plant


def _page_test_of_row(row_id: str, named: str) -> Callable[[dict[str, Any]], None]:
    """A row's page-test cell changed to `named` (the fourth of its five cells)."""

    def plant(data: dict[str, Any]) -> None:
        lines = data["spec_08"].splitlines()
        index = next(i for i, line in enumerate(lines) if line.startswith(f"| {row_id} |"))
        cells = lines[index].split(" | ")
        assert len(cells) == 5, cells
        cells[3] = named
        lines[index] = " | ".join(cells)
        data["spec_08"] = "\n".join(lines)

    return plant


def _row(**changes: Any) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        next(r for r in data["functions"] if r.get("id") == ROW).update(changes)

    return plant


def _field(model: str, field: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        data["models"][model] = [*data["models"][model], field]

    return plant


def _value(listed: str, value: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        data["values"][listed] = [*data["values"][listed], value]

    return plant


def _plants() -> Iterator[tuple[str, Callable[[dict[str, Any]], None], Callable[..., list[str]], str]]:
    yield "a scenario row removed", _without_row("AC3"), scenario_problems, "no scenario AC3"
    yield "a page test case with no scenario row", _without_row("AC18"), scenario_problems, "titled AC18"
    yield "a row run on the other tree", _tree_of_row("AC4", "Default"), scenario_problems, "AC4 runs on"
    yield (
        "a case retitled so the page test names no AC5",
        _replace("page_test", 'it("AC5: ', 'it("AC55: '),
        scenario_problems,
        "titled AC5",
    )
    yield (
        "the three kinds left out",
        _in_section("**Three kinds of answer.**", "**Answers.**"),
        prose_problems,
        "three kinds",
    )
    yield (
        "the outside-the-view answer not said",
        _in_section("left out by the route, as in the workspace", "left out"),
        prose_problems,
        "as in the workspace",
    )
    yield (
        "words a source does not hold",
        _in_section('"No questions asked in this"', '"Some questions asked in this"'),
        citation_problems,
        "does not hold",
    )
    yield "the row without its scenario", _row(scenario=""), function_problems, "scenario"
    yield "the row routed while incomplete", _row(route=PATH), function_problems, "stays empty"
    yield "the row called built", _row(status="built"), function_problems, "not planned"
    yield "the ask path left out of the list", lambda d: d["routes"].remove(PATH), route_problems, "not once"
    yield "the ask path listed twice", lambda d: d["routes"].append(PATH), route_problems, "not once"
    yield (
        "the page at the draft's other address",
        _replace("page_module", f'path: "{PATH}"', 'path: "/ask"'),
        module_problems,
        "its path",
    )
    yield (
        "the page answering PUT",
        _replace("page_module", 'methods: ["GET", "POST"]', 'methods: ["GET", "POST", "PUT"]'),
        module_problems,
        "GET and POST alone",
    )
    yield (
        "the page for both trees",
        _replace("page_module", 'trees: ["govuk"]', 'trees: ["default", "govuk"]'),
        module_problems,
        "GOV.UK tree alone",
    )
    yield (
        "the page left out of the table of pages",
        lambda d: d.update(page_list=d["page_list"].replace("askPage", "somethingElse")),
        module_problems,
        "does not hold",
    )
    yield "a field added to an answer", _field("QuestionAnswer", "rating"), census_problems, "rating is neither"
    yield (
        "a field added to a proposal",
        _field("ExtractionCandidateRecord", "score"),
        census_problems,
        "score is neither",
    )
    yield (
        "a census name for no field",
        _replace("words", 'left: ["document_id"]', 'left: ["document_id", "page"]'),
        census_problems,
        "Citation.page, which the model does not have",
    )
    yield (
        "a left-out field dropped from the scenario's sentence",
        _in_section("`first_selected`", "the first item's name"),
        census_problems,
        "left-out sentence names",
    )
    yield (
        "a field never on the wire",
        lambda d: d["excluded"].append("QuestionAnswer.engine"),
        census_problems,
        "never on the wire",
    )
    yield "a state added to a proposal", _value("STATUSES", "withdrawn"), values_problems, "STATUSES"
    yield "a way of reading added", _value("READ_FROM", "board"), values_problems, "READ_FROM"
    yield (
        "a field the model comes to let be null",
        lambda d: d["nullable"]["SearchCitation"].append("why"),
        nullable_problems,
        "of SearchCitation be null",
    )
    yield (
        "the asker's name no longer held as nullable",
        _replace("page_test", '["author_name", "engine",', '["engine",'),
        nullable_problems,
        "of QuestionAnswer be null",
    )
    yield (
        "the workspace's name for the local engine changed",
        _replace("engines", """const LOCAL_LABEL = "This deployment's own model";""", 'const LOCAL_LABEL = "The local model";'),
        workspace_words_problems,
        "no longer says",
    )
    yield (
        "the page's own name for the local engine",
        _replace("words", """localEngine: "this deployment's own model",""", 'localEngine: "the local model",'),
        workspace_words_problems,
        "does not say the workspace's words",
    )
    yield (
        "the workspace's words for what was read changed",
        _replace("panel", ": `Read: ${readWords(read)}.`}", ": `It read ${readWords(read)}.`}"),
        workspace_words_problems,
        "no longer says",
    )
    yield (
        "the comment as it was",
        lambda d: d.update(
            rights='class Right:\n    ASK_MODEL = "ask_model"  # I7, Viewer\n'
        ),
        rights_problems,
        "Editor on the case to ask",
    )
    yield (
        "the conversation's route asking Editor",
        lambda d: d.update(
            app=re.sub(
                r"(async def list_questions_route\(\s*investigation: )InvestigationViewerDep",
                r"\1InvestigationEditorDep",
                d["app"],
            )
        ),
        rights_problems,
        "list_questions_route asks the case at InvestigationEditorDep",
    )
    yield (
        "asking at Viewer",
        lambda d: d.update(
            app=re.sub(
                r"(async def ask_question_route\(\s*investigation: )InvestigationEditorDep",
                r"\1InvestigationViewerDep",
                d["app"],
            )
        ),
        rights_problems,
        "ask_question_route asks the case at InvestigationViewerDep",
    )

    yield (
        "a post that sends the engine",
        _replace("words", 'AskRequest: { sent: ["question", "read_from", "view_id"], left: ["selected_node_ids", "selected_link_ids", "window", "engine"] }', 'AskRequest: { sent: ["question", "read_from", "view_id", "engine"], left: ["selected_node_ids", "selected_link_ids", "window"] }'),
        sent_census_problems,
        "the page sends",
    )
    yield (
        "a field added to the will-read",
        lambda d: d["will_models"]["WillRead"].append("cost"),
        sent_census_problems,
        "WillRead.cost is neither",
    )
    # GA1d: the view's id is sent in a view, so the sentence must name it as sent (it named it as left out before).
    yield (
        "the view's id dropped from the sent sentence",
        _in_section("and in a saved view's conversation `view_id` too", "and in a saved view's conversation its id too"),
        sent_census_problems,
        "does not name what the page sends",
    )
    yield (
        "the proxies' timeouts not said",
        _in_section("none cuts a request under 16 minutes", "they were read"),
        prose_problems,
        "timeouts recorded",
    )
    yield (
        "an asking row naming the read-only page's test",
        _page_test_of_row("AC24", "`ask.test.ts`"),
        scenario_problems,
        "AC24 names no page test",
    )
    # GA1d: a saved view's own conversation.
    yield (
        "a view row naming the review page's test",
        _page_test_of_row("AC50", "`ask-review.test.ts`"),
        scenario_problems,
        "AC50 names no page test",
    )
    yield (
        "the private view said in the page's own words",
        _replace("words", 'privateView: "This view is private to you until you share it.",', 'privateView: "Only you can see this view.",'),
        workspace_words_problems,
        "does not say the workspace's words",
    )
    yield (
        "a view the reader may not see said apart",
        _in_section("**the same 404 page as a path nothing serves**", "a page that says the view is private"),
        prose_problems,
        "one 404 for a view",
    )
    yield (
        "the conversations not said to be kept apart",
        _in_section("never the case's, and the case's page never the view's", "with the case's"),
        prose_problems,
        "the conversations kept apart",
    )
    # GA1e: Show all on graph and Save as a view under an answer.
    yield (
        "an action row naming the view page's test",
        _page_test_of_row("AC63", "`ask-view.test.ts`"),
        scenario_problems,
        "AC63 names no page test",
    )
    yield (
        "a save that sends a layout",
        _replace("words", 'CaseViewInput: { sent: ["name", "node_ids"], left: ["filter", "layout", "threshold", "window"] }', 'CaseViewInput: { sent: ["name", "node_ids", "layout"], left: ["filter", "threshold", "window"] }'),
        action_sent_problems,
        "the page sends",
    )
    yield (
        "a field the save sends not said",
        _in_section("it sends `name` and `node_ids`", "it sends the name and the nodes"),
        action_sent_problems,
        "does not name CaseViewInput",
    )
    yield (
        "the cap's three choices without save first",
        _in_section('*Save as a view* first, "the way to keep them all" (rule 2)', "a choice of what to do"),
        prose_problems,
        "save keeps them all",
    )
    yield (
        "the merge order not said",
        _in_section("**It merges after GG2e**", "It merges when ready"),
        prose_problems,
        "the merge order",
    )
    yield (
        "the workspace's action word changed on the page",
        _replace("words", 'showAll: "Show all on graph",', 'showAll: "Show everything on the graph",'),
        workspace_words_problems,
        "does not say the workspace's words",
    )


PLANT_NAMES = [
    "a scenario row removed",
    "a page test case with no scenario row",
    "a row run on the other tree",
    "a case retitled so the page test names no AC5",
    "the three kinds left out",
    "the outside-the-view answer not said",
    "words a source does not hold",
    "the row without its scenario",
    "the row routed while incomplete",
    "the row called built",
    "the ask path left out of the list",
    "the ask path listed twice",
    "the page at the draft's other address",
    "the page answering PUT",
    "the page for both trees",
    "the page left out of the table of pages",
    "a field added to an answer",
    "a field added to a proposal",
    "a census name for no field",
    "a left-out field dropped from the scenario's sentence",
    "a field never on the wire",
    "a state added to a proposal",
    "a way of reading added",
    "a field the model comes to let be null",
    "the asker's name no longer held as nullable",
    "the workspace's name for the local engine changed",
    "the page's own name for the local engine",
    "the workspace's words for what was read changed",
    "the comment as it was",
    "the conversation's route asking Editor",
    "asking at Viewer",
    "a post that sends the engine",
    "a field added to the will-read",
    "the view's id dropped from the sent sentence",
    "the proxies' timeouts not said",
    "an asking row naming the read-only page's test",
    "a view row naming the review page's test",
    "the private view said in the page's own words",
    "a view the reader may not see said apart",
    "the conversations not said to be kept apart",
    "an action row naming the view page's test",
    "a save that sends a layout",
    "a field the save sends not said",
    "the cap's three choices without save first",
    "the merge order not said",
    "the workspace's action word changed on the page",
]


def test_every_plant_is_run() -> None:
    assert [plant[0] for plant in _plants()] == PLANT_NAMES


@pytest.mark.parametrize("label", PLANT_NAMES)
def test_the_check_fails_for_each_planted_fault(label: str) -> None:
    _, plant, check, expected = next(p for p in _plants() if p[0] == label)
    data = inputs()
    assert check(data) == []
    plant(data)
    found = check(data)
    assert found, f"{label}: the check found nothing"
    assert any(expected in message for message in found), (label, found)
