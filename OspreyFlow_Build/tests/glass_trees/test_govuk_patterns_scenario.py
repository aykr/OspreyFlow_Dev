"""Scenario PQ: the query builder as a GOV.UK page, scripts off (slice GG4i1; ADR-030, ADR-121, ADR-032/036/040; ADR-152 decisions 1,
4, 5, 6, 7 and 12; the owner's standing (a) on GG4i1's brief, and his word of 29 November 2026 that a part drawing on the live graph
merges after WS4b).

The React-first proof is the query builder panel (`apps/workspace/src/patterns/QueryBuilderPanel.tsx`): the page offers what the panel
offers, and the panel's pattern logic (`patterns/store.ts`) moved to the shared package, so the page runs the same checks and never
writes them again. The page test (`apps/pages/test/govuk/patterns.test.ts`) is the proof of the page; this file holds the rest in step:

* a scenario with no page test, or a page test with no scenario     -> `test_every_scenario_has_a_page_test_and_back`
* a row whose cited words are not in the file it cites               -> `test_every_row_cites_words_that_are_in_the_source`
* a scenario that does not say what the page shows, who may see it,
  that it works with scripts off, or that its merge waits for WS4b   -> `test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off`
* the `query-builder` row given a route, or its scenarios changed     -> `test_the_query_builder_row_keeps_an_empty_route`
* the page's path not in the route list, or listed twice            -> `test_the_route_list_holds_the_page_s_path_once`
* the page module not the row's, at the path, for the GOV.UK tree
  alone, answering GET and POST, or not in the one table of pages    -> `test_the_page_module_is_the_query_builder_rows_at_its_path`
* a field of the routes' models neither drawn, checked nor named as
  left out, a name for no field, a field never on the wire required  -> `test_the_field_census_is_the_models_fields`
* `store.ts` written again in the workspace, not exported by the
  package, or not imported from it by the panel and the page         -> `test_the_moved_logic_is_the_package_s_alone`
* a keyboard id offered with no case, an ask id not GA1f's           -> `test_the_offered_keyboard_ids_are_the_registry_s`
* the fixture Conduit's answers and refusals not the real routes'    -> `test_the_fixture_s_answers_are_the_real_routes`,
                                                                        `test_the_fixture_refuses_as_the_real_routes_refuse`
* the ask (slice GA1f): a field of `AskToSearchRequest` sent that the
  scenario leaves out, a reason of `could_not_express` the page words
  otherwise than the route, the ask sent without GA1b's own signal or
  from the builder's own module                                      -> `test_the_ask_sends_its_question_alone_and_says_the_route_s_reasons`
* the real `POST .../patterns/ask` refusing in another order than the
  fixture's, or a proposal of this page pinning a node               -> `test_the_ask_route_refuses_in_the_fixture_s_order`,
                                                                        `test_a_proposal_of_this_page_pins_nothing`

**The ask (slice GA1f; the part GG4i1's brief called GG4i1b, retired).** `POST .../patterns/ask` is run through the real app as the other
routes are: its right (`ask_model`), the case's gate at Viewer, the body's validation (`AskToSearchRequest`, `extra="forbid"`), the real
`PatternAskService` (the reader's own working set, the real `parse_proposal` and the preview's own count over the world's graph) and its
exception handler for `could_not_express`. The model is the route's own tests' stand-in, `RecordingModel`
(`tests/services/api/test_pattern_ask.py`), answering the world's fixed model answer for each question (`asks`), behind the real routing
(`RoutedModel`, with the deployment's own model alone, so the proposal names the engine the routing chose); a post refused before the model
reaches `_NoModel`, which fails. What a real model would propose is the golden set's, not this file's.

**The real routes, in process.** `POST .../patterns/preview`, `POST .../patterns/run`, `POST .../patterns/save`, `GET .../patterns`,
`GET .../patterns/{id}`, `POST .../search`, `POST .../working-set/add-by-ids`, `GET /v1/investigations/{id}`, `GET /v1/investigations`
and `GET /v1/ontology` are run through the real app (`services/api/app.py`: each route's right, the case's gate, the route's own checks,
its exception handlers and its serialisation) over the world in `apps/pages/test/govuk/patternsWorld.json`, with the real pattern
service (`services/api/patterns.py`), the real condition check (`packages/ontology/pattern_where.py`), the real search service's
fallback and the real working set service (`WorkingSetService.add_by_ids`, over the working set's in-memory store). The graph is a small
stand-in (`_Graph`) that answers the reads those routes make (`match_count`, `match`, `search_nodes`, `get_nodes`, `get_edges`), each
element judged for the reader by the adapters' own access predicate in Python (`handling_readable`), and that counts and returns as the
adapter's compiled match does for these patterns: the distinct union of the primary chain's variables, a pinned secondary root never
returned, and an open second root a bare `ValueError` (the route's 500). **What this stand-in cannot prove** is that the ArcadeDB
compiler agrees with it: that is the graph port's conformance suite's (`tests/conformance/graph_port/test_suite.py`) and B19's own over
the wire. The saved patterns are a stand-in of `PatternStore` (owner-filtered, latest version, `PatternNotFoundError` for another's),
since the real one is Postgres. The world's `answers` and `refusals` must equal what those routes answer, so the fixture Conduit, which
sends them, hides and refuses as the routes do.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path, and plants every fault in an
in-memory copy of what it read; it never writes into the repository. The files, from the repository's root:
`OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md`, and under `OspreyFlow_Core`: `apps/pages/FUNCTIONS.yaml`,
`apps/pages/tree-govuk/routes.yaml`, `apps/pages/test/govuk/{patterns.test.ts,patternsConduit.ts,patternsWorld.json}`,
`apps/pages/test/govuk/{keyboard,scripts-off}/patterns.spec.ts`, `apps/pages/server/{patterns,pageList}.ts`,
`apps/pages/server/views/patternsWords.ts`, `apps/workspace/src/patterns/QueryBuilderPanel.tsx`,
`packages/glass-shared/src/{index.ts,patterns/store.ts,patterns/store.test.ts}`, `packages/glass-shared/src/keyboard/actionRegistry.ts`,
`packages/schemas/{domain,search}.py`, `services/api/{patterns,pattern_ask}.py`, `services/api/working_set/models.py`,
`apps/pages/server/patternsAsk.ts`, `apps/pages/test/govuk/patterns-ask.test.ts`, and the sources the scenario's
rows cite. It imports the real app.

Every planted fault is the real inputs with one thing changed (rule 15), run through the same `problems` the real inputs go through,
which finds nothing in them.
"""

# The planted lines below are the real call-site shapes, kept on one line as the code writes them (rule 15).
# ruff: noqa: E501

from __future__ import annotations

import ast
import copy
import json
import re
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest
import yaml
from fastapi.testclient import TestClient
from services.api import app as conduit
from services.api.model_routing import ModelRoutes, RoutedModel
from services.api.pattern_ask import PatternAskService
from services.api.investigations import (
    AccessLevel,
    InsufficientAccessError,
    Investigation,
    InvestigationNotFoundError,
)
from services.api.pattern_store import PatternNotFoundError
from services.api.rule_evaluation import handling_readable
from services.api.working_set import service as service_module
from services.api.working_set.service import WorkingSetService

from ontology.handling import load_uk_le_scheme
from schemas.domain import (
    AuditStub,
    Edge,
    Handling,
    Node,
    OntologySchema,
    PatternQuery,
    Principal,
    Provenance,
    ProvenanceState,
    SavedPattern,
    SourceRef,
    Subgraph,
)
from tests.services.api.test_pattern_ask import RecordingModel
from tests.services.api.working_set.fakes import FakeWorkingSetStore
from tests import react_record

BUILD = Path(__file__).resolve().parents[2]
ROOT = BUILD.parent
CORE = ROOT / "OspreyFlow_Core"
PAGES = CORE / "apps" / "pages"
SPEC = BUILD / "spec"

SPEC_08 = SPEC / "08_ACCEPTANCE_SCENARIOS.md"
FUNCTIONS = PAGES / "FUNCTIONS.yaml"
ROUTES = PAGES / "tree-govuk" / "routes.yaml"
PAGE_TEST = PAGES / "test" / "govuk" / "patterns.test.ts"
FIXTURE = PAGES / "test" / "govuk" / "patternsConduit.ts"
WORLD = PAGES / "test" / "govuk" / "patternsWorld.json"
KEYBOARD_TEST = PAGES / "test" / "govuk" / "keyboard" / "patterns.spec.ts"
SCRIPTS_OFF_TEST = PAGES / "test" / "govuk" / "scripts-off" / "patterns.spec.ts"
PAGE_MODULE = PAGES / "server" / "patterns.ts"
WORDS = PAGES / "server" / "views" / "patternsWords.ts"
PAGE_LIST = PAGES / "server" / "pageList.ts"
PANEL = react_record.path("src/patterns/QueryBuilderPanel.tsx")
OLD_STORE = PANEL.with_name("store.ts")
OLD_STORE_TEST = PANEL.with_name("store.test.ts")
SHARED = CORE / "packages" / "glass-shared" / "src"
SHARED_STORE = SHARED / "patterns" / "store.ts"
SHARED_STORE_TEST = SHARED / "patterns" / "store.test.ts"
SHARED_INDEX = SHARED / "index.ts"
REGISTRY = CORE / "packages" / "glass-shared" / "src" / "keyboard" / "actionRegistry.ts"
DOMAIN = CORE / "packages" / "schemas" / "domain.py"
SEARCH_SCHEMA = CORE / "packages" / "schemas" / "search.py"
PATTERNS = CORE / "services" / "api" / "patterns.py"
WS_MODELS = CORE / "services" / "api" / "working_set" / "models.py"
PATTERN_ASK = CORE / "services" / "api" / "pattern_ask.py"
#: GA1f's page test and module: the ask's rows (PQ24 on) name the test.
ASK_TEST_NAME = "patterns-ask.test.ts"
ASK_TEST = PAGES / "test" / "govuk" / ASK_TEST_NAME
ASK_MODULE = PAGES / "server" / "patternsAsk.ts"
FIRST_ASK_ROW = 24
#: B19's row, the last of the builder's own table (GG4i1's); the ask's rows follow it in their own part.
B19_ROW = "PQ23"

SECTION = "## Scenario PQ"
ID = re.compile(r"^PQ\d+$")
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(PQ\d+): """)
PAGE_TEST_NAME = "patterns.test.ts"
PATH = "/cases/patterns"
EXPECTED_IDS = [f"PQ{n}" for n in range(1, 38)]
ROW = "query-builder"
ROW_SCENARIO = "A3, A7, A8, A12, B9, B10, B19"

#: Each model the page reads, and the file it is defined in.
MODELS: dict[str, Path] = {
    "PatternPreview": PATTERNS,
    "PatternRunAccepted": PATTERNS,
    "Subgraph": DOMAIN,
    "Node": DOMAIN,
    "SavedPattern": DOMAIN,
    "SavedPatternList": PATTERNS,
    "AddedByIds": WS_MODELS,
    "SearchPageResponse": SEARCH_SCHEMA,
    "SearchResult": SEARCH_SCHEMA,
    "PatternProposal": PATTERN_ASK,
    "CouldNotExpressBody": PATTERN_ASK,
}

#: What each behaviour of the page is, by id (the brief's table of cases, 1 to 18, and the duties beside them).
BRIEF: dict[str, tuple[str, ...]] = {
    "the builder and its steps": ("PQ1", "PQ2"),
    "pinning by a find": ("PQ3",),
    "the second root": ("PQ4",),
    "count first, then run": ("PQ5",),
    "a large run": ("PQ6",),
    "a floor": ("PQ7",),
    "two readers": ("PQ8",),
    "conditions": ("PQ9",),
    "the add": ("PQ10",),
    "the add past the cap": ("PQ11",),
    "a viewer": ("PQ12",),
    "save, load, save again": ("PQ13",),
    "another's pattern": ("PQ14",),
    "no id in text": ("PQ15",),
    "no _csrf": ("PQ16",),
    "keyboard and scripts off": ("PQ17",),
    "the moved store": ("PQ18",),
    "failures": ("PQ19",),
    "the census": ("PQ20",),
    "the trees and the lists": ("PQ21",),
    "each check red": ("PQ22",),
    "B19, last": ("PQ23",),
    # The ask (slice GA1f): its brief's twelve cases, and the restore beside them.
    "ask: one post of the question alone, the proposal drawn": ("PQ24",),
    "ask: nothing runs": ("PQ25",),
    "ask: a new pattern, and the restore": ("PQ26",),
    "ask: the count, a floor at least": ("PQ27",),
    "ask: could_not_express and the model's refusals": ("PQ28",),
    "ask: a blank or too long question": ("PQ29",),
    "ask: access control by right": ("PQ30",),
    "ask: access control by the case": ("PQ31",),
    "ask: access control by the proposal": ("PQ32",),
    "ask: the long call": ("PQ33",),
    "ask: no id, no key, no prompt": ("PQ34",),
    "ask: keyboard and scripts off": ("PQ35",),
    "ask: the fixture": ("PQ36",),
    "ask: each check red": ("PQ37",),
}

#: The keyboard ids of the panel that are a later part's, and why: *Ask to search*'s own two are GA1f's and offered (the brief's GG4i1b,
#: retired); choosing an engine is a later part's, as GA1b's question 4.
LATER = {
    "choose-the-ask-to-search-engine-by-keyboard": "a later part: choosing the engine",
}
#: The ask's ids this page offers (slice GA1f), each proved in the keyboard folder.
ASK_OFFERED = ("ask-to-search-propose-pattern", "restore-the-previous-pattern-after-ask")
#: The panel's ids the page has no counterpart for at all, and why.
NONE_HERE = {"open-a-folded-part-by-keyboard": "no part of this page folds"}


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def _find_file(name: str) -> Path | None:
    for base in (BUILD, CORE, ROOT):
        candidate = base / name
        if candidate.is_file():
            return candidate
    return react_record.find(name)


def world() -> dict[str, Any]:
    return json.loads(read(WORLD))


# ---------------------------------------------------------------------------------------------------- the real routes, in process

_SCHEME = load_uk_le_scheme()
_AUDIT_STUB = AuditStub(created_at="2026-01-01T00:00:00Z", created_by="fixture")


def _handling(unit: str, classification: str) -> Handling:
    return Handling(classification=classification, handling_code="P", originator=unit, owning_unit=unit)


def _provenance() -> Provenance:
    return Provenance(
        state=ProvenanceState.ASSERTED,
        sources=[SourceRef(document_id="doc-order-book", locator="p.1", excerpt_hash="a" * 64)],
        first_seen="2026-01-01T00:00:00Z",
    )


def sprawl_ids(data: dict[str, Any]) -> list[str]:
    return [f"n-order-{i + 1:05d}" for i in range(data["sprawl"]["count"])]


def _nodes(data: dict[str, Any], gone: tuple[str, ...] = ()) -> list[Node]:
    unit = data["unit"]
    nodes = [
        Node(id=spec["id"], type=spec["type"], properties=spec["properties"], provenance=_provenance(), handling=_handling(unit, spec["classification"]), audit=_AUDIT_STUB)
        for spec in data["nodes"]
    ]
    sprawl = data["sprawl"]
    nodes += [
        Node(
            id=node_id,
            type=sprawl["type"],
            properties={"name": f"Order {i + 1:05d}", "status": "open" if i < sprawl["open"] else "closed"},
            provenance=_provenance(),
            handling=_handling(unit, "OFFICIAL"),
            audit=_AUDIT_STUB,
        )
        for i, node_id in enumerate(sprawl_ids(data))
    ]
    return [n for n in nodes if n.id not in gone]


def _links(data: dict[str, Any]) -> list[Edge]:
    unit = data["unit"]
    return [
        Edge(id=spec["id"], type=spec["type"], source=spec["source"], target=spec["target"], properties={}, provenance=_provenance(), handling=_handling(unit, spec["classification"]), audit=_AUDIT_STUB)
        for spec in data["links"]
    ]


def _roots(pattern: PatternQuery) -> list[str]:
    to_vars = {e.to_var for e in pattern.edges}
    return [n.var for n in pattern.nodes if n.var not in to_vars]


def _walks_from_the_first(pattern: PatternQuery) -> bool:
    """`MatchBuilder._render_single_chain`'s walk, as `store.ts`'s `walksFromTheFirst` mirrors it."""
    if not pattern.nodes:
        return False
    pinned = {n.var for n in pattern.nodes if n.node_id is not None}
    reached = {pattern.nodes[0].var}
    pending = list(pattern.edges)
    while True:
        index = next((i for i, e in enumerate(pending) if e.from_var in reached or (e.to_var in reached and e.from_var not in pinned)), None)
        if index is None:
            break
        edge = pending.pop(index)
        reached |= {edge.from_var, edge.to_var}
    return not pending and all(n.var in reached for n in pattern.nodes)


class _Graph:
    """The reads the pattern, search and add routes make, over the world's graph. Each element is judged for the reader by the
    adapters' access predicate (`handling_readable`): a node or a link the reader may not read is not matched, counted, found or
    returned, and a link is matched only with both its ends readable. Nothing else of `GraphPort` is here: a route that reached for
    more would fail, not be answered."""

    def __init__(self, data: dict[str, Any], gone: tuple[str, ...] = ()) -> None:
        self.nodes = {n.id: n for n in _nodes(data, gone)}
        self.links = _links(data)

    def _readable(self, principal: Principal, element: Node | Edge) -> bool:
        return handling_readable(_SCHEME, principal, element.handling)

    def _linked(self, principal: Principal, edge_type: str, source: str, target: str) -> bool:
        return any(
            link.type == edge_type and link.source == source and link.target == target and self._readable(principal, link)
            for link in self.links
        )

    def _matched(self, pattern: PatternQuery, principal: Principal) -> list[Node]:
        roots = _roots(pattern)
        if not _walks_from_the_first(pattern) and len(roots) > 1:
            pinned = {n.var for n in pattern.nodes if n.node_id is not None}
            primary = next((r for r in roots if r not in pinned), roots[0])
            if any(r != primary and r not in pinned for r in roots):
                raise ValueError("MatchBuilder: no node_id — an open second root has no general join on this adapter (Gremlin match())")
        returned = [n.var for n in pattern.nodes]
        if not _walks_from_the_first(pattern) and len(roots) > 1:
            pinned = {n.var for n in pattern.nodes if n.node_id is not None}
            primary = next((r for r in roots if r not in pinned), roots[0])
            chain = {primary}
            grew = True
            while grew:
                grew = False
                for e in pattern.edges:
                    if e.from_var in chain and e.to_var not in chain:
                        chain.add(e.to_var)
                        grew = True
            returned = [v for v in returned if v in chain]
        candidates: dict[str, list[Node]] = {}
        for p in pattern.nodes:
            pool = [self.nodes[p.node_id]] if p.node_id is not None and p.node_id in self.nodes else ([] if p.node_id is not None else list(self.nodes.values()))
            candidates[p.var] = [
                n for n in pool
                if self._readable(principal, n) and (p.entity_type is None or n.type == p.entity_type) and all(n.properties.get(k) == v for k, v in p.where.items())
            ]
        found: dict[str, Node] = {}

        def bind(index: int, bound: dict[str, Node]) -> None:
            if index == len(pattern.nodes):
                for var in returned:
                    found.setdefault(bound[var].id, bound[var])
                return
            var = pattern.nodes[index].var
            for node in candidates[var]:
                trial = {**bound, var: node}
                if all(
                    self._linked(principal, e.edge_type, trial[e.from_var].id, trial[e.to_var].id)
                    for e in pattern.edges
                    if e.from_var in trial and e.to_var in trial
                ):
                    bind(index + 1, trial)

        bind(0, {})
        return list(found.values())

    async def match_count(self, pattern: PatternQuery, principal: Principal, *, ceiling: int) -> int:
        return min(len(self._matched(pattern, principal)), ceiling)

    async def match(self, pattern: PatternQuery, principal: Principal) -> Subgraph:
        return Subgraph(nodes=self._matched(pattern, principal)[: pattern.limit], edges=[])

    async def search_nodes(self, query: str, principal: Principal, *, limit: int = 20) -> list[Node]:
        wanted = query.lower()
        found = [n for n in self.nodes.values() if self._readable(principal, n) and wanted in str(n.properties.get("name", "")).lower() and n.type != "Order"]
        return found[:limit]

    async def get_nodes(self, node_ids: list[str], principal: Principal, **_: Any) -> list[Node]:
        return [self.nodes[i] for i in node_ids if i in self.nodes and self._readable(principal, self.nodes[i])]

    async def get_edges(self, edge_ids: list[str], principal: Principal, **_: Any) -> list[Edge]:
        return [e for e in self.links if e.id in edge_ids and self._readable(principal, e)]

    async def expand(self, req: Any, principal: Principal) -> Subgraph:
        """One layer out from the seeds (the add's resolution step asks `SAME_AS` and `NOT_SAME_AS`, which this world has none of):
        the seeds the reader may read, and each link of the asked types with both ends readable."""
        seeds = [self.nodes[i] for i in req.node_ids if i in self.nodes and self._readable(principal, self.nodes[i])]
        types = set(req.edge_types) if req.edge_types else None
        seed_ids = {n.id for n in seeds}
        edges = [
            e for e in self.links
            if (types is None or e.type in types) and (e.source in seed_ids or e.target in seed_ids) and self._readable(principal, e)
            and e.source in self.nodes and e.target in self.nodes
            and self._readable(principal, self.nodes[e.source]) and self._readable(principal, self.nodes[e.target])
        ]
        ends = {i for e in edges for i in (e.source, e.target)} - seed_ids
        return Subgraph(nodes=seeds + [self.nodes[i] for i in sorted(ends)], edges=edges)


class _Investigations:
    """The case's gate as the real store applies it: another unit, no level and no such case are one `NotFound`, a level too
    low is `Insufficient` (`PostgresInvestigationStore.get_authorized`); `list_for` the reader's cases with their level."""

    def __init__(self, data: dict[str, Any], held: str | None, unit: str) -> None:
        self.data, self.held, self.unit = data, held, unit

    def _case(self) -> Investigation:
        return Investigation(id=self.data["case_id"], name=self.data["case_name"], created_at="2026-11-01T09:00:00Z", created_by="acct-analyst", owning_unit=self.data["unit"])

    async def get_authorized(self, investigation_id: str, principal: Principal, *, need: AccessLevel) -> Investigation:
        if investigation_id != self.data["case_id"] or principal.org_unit != self.data["unit"] or self.held is None:
            raise InvestigationNotFoundError(investigation_id)
        if AccessLevel(self.held).rank < need.rank:
            raise InsufficientAccessError(f"{need.value} needed")
        return self._case()

    async def list_for(self, principal: Principal) -> list[tuple[Investigation, AccessLevel]]:
        if principal.org_unit != self.data["unit"] or self.held is None:
            return []
        return [(self._case(), AccessLevel(self.held))]

    async def hidden_tab_ids(self, principal: Principal) -> set[str]:
        return set()


class _Audit:
    async def record(self, **kwargs: object) -> None:
        return None


class _Patterns:
    """`PatternStore`'s three reads and its save, as the Postgres store answers them: owner-filtered in the lookup, the latest version
    of each, `PatternNotFoundError` for another's id and a missing one alike, a save of a given id the next version of the caller's."""

    def __init__(self, data: dict[str, Any]) -> None:
        readers = data["readers"]
        self.rows = [
            SavedPattern(
                id=s["id"], pattern_id=s["pattern_id"], version=s["version"], name=s["name"], owner_id=readers[s["owner"]]["id"],
                created_at=s["created_at"], definition=PatternQuery.model_validate(data["patterns"][s["definition"]]),
            )
            for s in data["saved"]
        ]

    async def get_authorized(self, pattern_id: str, principal: Principal, *, version: int | None = None) -> SavedPattern:
        mine = [r for r in self.rows if r.pattern_id == pattern_id and r.owner_id == principal.id and (version is None or r.version == version)]
        if not mine:
            raise PatternNotFoundError(pattern_id)
        return max(mine, key=lambda r: r.version)

    async def list_authorized(self, principal: Principal) -> list[SavedPattern]:
        latest: dict[str, SavedPattern] = {}
        for r in self.rows:
            if r.owner_id == principal.id and (r.pattern_id not in latest or r.version > latest[r.pattern_id].version):
                latest[r.pattern_id] = r
        return sorted(latest.values(), key=lambda r: r.created_at, reverse=True)

    async def save(self, principal: Principal, *, pattern_id: str | None, name: str, definition: PatternQuery) -> SavedPattern:
        if pattern_id is None:
            new_pattern_id, version = "pat-new", 1
        else:
            existing = await self.get_authorized(pattern_id, principal)
            new_pattern_id, version = existing.pattern_id, existing.version + 1
        saved = SavedPattern(id="sp-new", pattern_id=new_pattern_id, version=version, name=name, owner_id=principal.id, created_at=datetime.now(UTC), definition=definition)
        self.rows.append(saved)
        return saved


class _Jobs:
    async def submit(self, job_type: str, payload: dict[str, Any]) -> str:
        return "job-1"


class _History:
    async def record_step(self, *args: object, **kwargs: object) -> None:
        return None


class _Valkey:
    async def publish(self, channel: str, message: str) -> int:
        return 1


class _Datasets:
    async def list_for(self, principal: Principal) -> list[Any]:
        return []

    async def of_case(self, case_id: str, principal: Principal) -> list[Any]:
        return []

    async def chosen_of_case(self, case_id: str) -> list[Any]:
        return []


def real_call(
    data: dict[str, Any],
    key: str,
    method: str,
    path: str,
    *,
    body: Any = None,
    gone: tuple[str, ...] = (),
    cap: int | None = None,
) -> tuple[int, Any]:
    """What the real app answers the reader `key` for `method path`: the route's right, the case's gate, its reads over the world's
    graph, its exception handlers and its serialisation. `gone` are nodes the Vault no longer holds; `cap` the working set's cap."""
    who = data["readers"][key]
    principal = Principal(id=who["id"], clearance=who["clearance"], org_unit=who["unit"], roles=who["roles"])
    graph = _Graph(data, gone)
    ontology = OntologySchema.model_validate(data["ontology"])
    working_set = WorkingSetService(graph, FakeWorkingSetStore(), _SCHEME)  # type: ignore[arg-type]
    overrides: dict[Callable[..., Any], Callable[[], Any]] = {
        conduit.get_principal: lambda: principal,
        conduit.get_investigations: lambda: _Investigations(data, who["level"], data["unit"]),
        conduit.get_audit: lambda: _Audit(),
        conduit.get_graph: lambda: graph,
        conduit.get_ontology: lambda: ontology,
        conduit.get_patterns_store: lambda: _Patterns(data),
        conduit.get_jobs: lambda: _Jobs(),
        conduit.get_search_index: lambda: None,
        conduit.get_search_working_set: lambda: None,
        conduit.get_datasets: lambda: _Datasets(),
        conduit.get_working_set: lambda: working_set,
        conduit.get_history: lambda: _History(),
        conduit.get_valkey: lambda: _Valkey(),
    }
    before = dict(conduit.app.dependency_overrides)
    cap_before = service_module.MAX_NODES
    conduit.app.dependency_overrides.update(overrides)
    if cap is not None:
        service_module.MAX_NODES = cap
    try:
        client = TestClient(conduit.app, raise_server_exceptions=False)
        response = client.request(method, path, json=body)
    finally:
        service_module.MAX_NODES = cap_before
        conduit.app.dependency_overrides.clear()
        conduit.app.dependency_overrides.update(before)
    try:
        return response.status_code, response.json()
    except ValueError:
        return response.status_code, response.text


def _case(data: dict[str, Any], case: str | None = None) -> str:
    return f"/v1/investigations/{case or data['case_id']}"


class _NoModel:
    """Stands in for the model a refused ask must never reach: reached, it fails the test (the route's order is not the fixture's)."""

    async def extract(self, req: Any) -> Any:
        raise AssertionError("a refused ask reached the model: the route's order is not the fixture's")


def _model_for(data: dict[str, Any], body: Any) -> Any:
    """The route's own tests' stand-in, answering the world's fixed model answer for the question posted, behind the real routing
    with the deployment's own model alone; `_NoModel` for a question the world gives no model answer."""
    question = body.get("question") if isinstance(body, dict) else None
    named = next((a for a in data.get("asks", {}).values() if a["question"] == question), None)
    if named is None:
        return _NoModel()
    return RoutedModel(RecordingModel(copy.deepcopy(named["model"])), routes=ModelRoutes(locals={"extraction": "local-model"}))  # type: ignore[arg-type]


def real_ask_call(data: dict[str, Any], key: str, body: Any, case: str | None = None) -> tuple[int, Any]:
    """What the real app answers the reader `key` posting `body` to `POST .../patterns/ask` (slice GA1f): the route's right, the
    case's gate at Viewer, the body's validation, the real service (the reader's working set, `parse_proposal`, the preview's own
    count over the world's graph) and the handler of `could_not_express`."""
    who = data["readers"][key]
    principal = Principal(id=who["id"], clearance=who["clearance"], org_unit=who["unit"], roles=who["roles"])
    graph = _Graph(data)
    ontology = OntologySchema.model_validate(data["ontology"])
    working_set = WorkingSetService(graph, FakeWorkingSetStore(), _SCHEME)  # type: ignore[arg-type]
    service = PatternAskService(working_set, graph, _model_for(data, body), default_model="local-model")  # type: ignore[arg-type]
    overrides: dict[Callable[..., Any], Callable[[], Any]] = {
        conduit.get_principal: lambda: principal,
        conduit.get_investigations: lambda: _Investigations(data, who["level"], data["unit"]),
        conduit.get_audit: lambda: _Audit(),
        conduit.get_graph: lambda: graph,
        conduit.get_ontology: lambda: ontology,
        conduit.get_working_set: lambda: working_set,
        conduit.get_pattern_ask: lambda: service,
    }
    before = dict(conduit.app.dependency_overrides)
    conduit.app.dependency_overrides.update(overrides)
    try:
        response = TestClient(conduit.app, raise_server_exceptions=False).post(f"{_case(data, case)}/patterns/ask", json=body)
    finally:
        conduit.app.dependency_overrides.clear()
        conduit.app.dependency_overrides.update(before)
    try:
        return response.status_code, response.json()
    except ValueError:
        return response.status_code, response.text


def ask_body(data: dict[str, Any], name: str) -> dict[str, Any]:
    return {"question": data["asks"][name]["question"]}


#: A question of exactly 1,000 characters, the most the route takes: the world's `long` ask is it.
LONG_QUESTION = ("Which orders are open? " * 50)[:1000]


def real_ask_answers(data: dict[str, Any]) -> dict[str, Any]:
    """What the real route sends each reader the world names, for each question it asks (`asked.ask`), by `reader|ask`."""
    out: dict[str, Any] = {}
    for reader, name in data["asked"]["ask"]:
        status, body = real_ask_call(data, reader, ask_body(data, name))
        assert status == 200, (reader, name, status, body)
        out[f"{reader}|{name}"] = body
    return out


#: Each refusal of an ask the fixture models, in the route's order (the right, the case's gate, the body, then the model's answer): the
#: reader, the case (None: the world's) and the body posted (a name of the world's `asks`, or the body itself).
ASK_REFUSED: dict[str, tuple[str, str | None, str | dict[str, Any]]] = {
    "no_right": ("no-right", None, "lines"),
    "no_right_no_case": ("no-right", "c-no-such-case", "lines"),
    "engineer": ("engineer", None, "lines"),
    # The right before the body: a reader without it posting a blank question is refused for the right.
    "engineer_blank": ("engineer", None, {"question": ""}),
    "unshared": ("unshared", None, "lines"),
    "elsewhere": ("elsewhere", None, "lines"),
    "no_case": ("analyst", "c-no-such-case", "lines"),
    # The case before the body.
    "no_case_blank": ("analyst", "c-no-such-case", {"question": ""}),
    "blank": ("analyst", None, {"question": ""}),
    "spaces": ("analyst", None, {"question": "   "}),
    "too_long": ("analyst", None, {"question": "x" * 1001}),
    "unknown_key": ("analyst", None, {"question": "Which lines called both the Northgate depot desk and the Harbour supplies desk?", "_csrf": "t"}),
    "declined": ("analyst", None, "declined"),
    "selected": ("analyst", None, "selected"),
    "sensitive": ("analyst", None, "sensitive"),
}


def real_ask_refusals(data: dict[str, Any]) -> dict[str, Any]:
    """`{refusal: {status, body}}`: what the real route answers each refused ask."""
    out: dict[str, Any] = {}
    for name, (key, case, posted) in ASK_REFUSED.items():
        body = ask_body(data, posted) if isinstance(posted, str) else posted
        status, answer = real_ask_call(data, key, body, case)
        out[name] = {"status": status, "body": answer}
    return out


def add_key(reader: str, ids: list[str], gone: list[str]) -> str:
    return f"{reader}|{','.join(ids)}|{','.join(gone)}"


#: What a save's answer holds that the store makes afresh each time: the fixture makes its own, of the same shape.
FRESH = ("id", "pattern_id", "created_at")


def _unfresh(body: Any) -> Any:
    return {k: v for k, v in body.items() if k not in FRESH} if isinstance(body, dict) else body


def real_answers(data: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """What the routes send each reader the world names, by route and key."""
    out: dict[str, dict[str, Any]] = {k: {} for k in ("case", "listing", "ontology", "preview", "run", "search", "add", "list", "load", "save")}
    status, body = real_call(data, "analyst", "GET", _case(data))
    assert status == 200, (status, body)
    out["case"]["analyst"] = body
    for key in data["readers"]:
        status, body = real_call(data, key, "GET", "/v1/investigations")
        assert status == 200, (key, status, body)
        out["listing"][key] = body
    status, body = real_call(data, "analyst", "GET", "/v1/ontology")
    assert status == 200, (status, body)
    out["ontology"]["analyst"] = body
    for route in ("preview", "run"):
        for reader, pattern in data["asked"][route]:
            status, body = real_call(data, reader, "POST", f"{_case(data)}/patterns/{route}", body=data["patterns"][pattern])
            assert status == 200, (route, reader, pattern, status, body)
            out[route][f"{reader}|{pattern}"] = body
    for reader, query in data["asked"]["search"]:
        status, body = real_call(data, reader, "POST", f"{_case(data)}/search", body={"query": query})
        assert status == 200, (reader, query, status, body)
        out["search"][f"{reader}|{query}"] = body
    for reader, ids, gone in data["asked"]["add"]:
        status, body = real_call(data, reader, "POST", f"{_case(data)}/working-set/add-by-ids", body={"node_ids": ids, "link_ids": []}, gone=tuple(gone))
        assert status == 200, (reader, ids, status, body)
        out["add"][add_key(reader, ids, gone)] = body
    for key in ("analyst", "cleared", "viewer"):
        status, body = real_call(data, key, "GET", f"{_case(data)}/patterns")
        assert status == 200, (key, status, body)
        out["list"][key] = body
    for saved in data["saved"]:
        status, body = real_call(data, saved["owner"], "GET", f"{_case(data)}/patterns/{saved['pattern_id']}")
        assert status == 200, (saved, status, body)
        out["load"][f"{saved['owner']}|{saved['pattern_id']}"] = body
    for reader, pattern in data["asked"]["save"]:
        status, body = real_call(data, reader, "POST", f"{_case(data)}/patterns/save", body={"pattern_id": None, "name": "Common contacts", "definition": data["patterns"][pattern]})
        assert status == 201, (reader, pattern, status, body)
        out["save"][f"{reader}|{pattern}"] = _unfresh(body)
    out["ask"] = real_ask_answers(data)
    return out


#: Each refusal the fixture models, by route, in the routes' order (the right, the case's gate, the level, then the route's own): the
#: reader, the case (None: the world's) and what was asked.
PATTERN_REFUSED: dict[str, tuple[str, str | None, str]] = {
    "no_right": ("no-right", None, "b19"),
    "no_right_no_case": ("no-right", "c-no-such-case", "b19"),
    "no_right_four_conditions": ("no-right", None, "four-conditions"),
    "unshared": ("unshared", None, "b19"),
    "elsewhere": ("elsewhere", None, "b19"),
    "no_case": ("analyst", "c-no-such-case", "b19"),
    "sensitive": ("analyst", None, "sensitive"),
    "not_indexed": ("analyst", None, "not-indexed"),
    "four_conditions": ("analyst", None, "four-conditions"),
    "unpinned_root": ("analyst", None, "unpinned-root"),
}
SEARCH_REFUSED: dict[str, tuple[str, str | None, str]] = {
    "no_right": ("no-right", None, "desk"),
    "no_case": ("analyst", "c-no-such-case", "desk"),
    "unshared": ("unshared", None, "desk"),
    "too_long": ("analyst", None, "d" * 201),
    "empty": ("analyst", None, ""),
}
SAVE_REFUSED: dict[str, tuple[str, str | None, str | None, str]] = {
    "no_right": ("no-right", None, None, "b19"),
    "viewer": ("viewer", None, None, "b19"),
    "no_case": ("analyst", "c-no-such-case", None, "b19"),
    "others": ("analyst", None, "pat-bonded", "b19"),
    "missing": ("analyst", None, "pat-no-such-pattern", "b19"),
    "sensitive": ("analyst", None, None, "sensitive"),
}
LOAD_REFUSED: dict[str, tuple[str, str | None, str]] = {
    "no_right": ("no-right", None, "pat-common"),
    "no_case": ("analyst", "c-no-such-case", "pat-common"),
    "others": ("analyst", None, "pat-bonded"),
    "missing": ("analyst", None, "pat-no-such-pattern"),
}
LIST_REFUSED: dict[str, tuple[str, str | None]] = {
    "no_right": ("no-right", None),
    "no_case": ("analyst", "c-no-such-case"),
}
ADD_REFUSED: dict[str, tuple[str, str | None, int | None]] = {
    "no_right": ("no-right", None, None),
    "viewer": ("viewer", None, None),
    "no_case": ("analyst", "c-no-such-case", None),
    "cap": ("analyst", None, 3),
}
CASE_REFUSED: dict[str, tuple[str, str | None]] = {
    "unshared": ("unshared", None),
    "elsewhere": ("elsewhere", None),
    "no_case": ("analyst", "c-no-such-case"),
}
ADD_IDS = ["n-desk-a", "n-dock", "n-haulage", "n-pallet"]


def real_refusals(data: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """`{route: {refusal: {status, body}}}`: what the real routes answer each refused call."""
    out: dict[str, dict[str, Any]] = {k: {} for k in ("case", "preview", "run", "search", "save", "load", "list", "add")}
    for name, (key, case) in CASE_REFUSED.items():
        status, body = real_call(data, key, "GET", _case(data, case))
        out["case"][name] = {"status": status, "body": body}
    for route in ("preview", "run"):
        for name, (key, case, pattern) in PATTERN_REFUSED.items():
            status, body = real_call(data, key, "POST", f"{_case(data, case)}/patterns/{route}", body=data["patterns"][pattern])
            out[route][name] = {"status": status, "body": body}
    for name, (key, case, query) in SEARCH_REFUSED.items():
        status, body = real_call(data, key, "POST", f"{_case(data, case)}/search", body={"query": query})
        out["search"][name] = {"status": status, "body": body}
    for name, (key, case, pattern_id, pattern) in SAVE_REFUSED.items():
        status, body = real_call(data, key, "POST", f"{_case(data, case)}/patterns/save", body={"pattern_id": pattern_id, "name": "Common contacts", "definition": data["patterns"][pattern]})
        out["save"][name] = {"status": status, "body": body}
    for name, (key, case, pattern_id) in LOAD_REFUSED.items():
        status, body = real_call(data, key, "GET", f"{_case(data, case)}/patterns/{pattern_id}")
        out["load"][name] = {"status": status, "body": body}
    for name, (key, case) in LIST_REFUSED.items():
        status, body = real_call(data, key, "GET", f"{_case(data, case)}/patterns")
        out["list"][name] = {"status": status, "body": body}
    for name, (key, case, cap) in ADD_REFUSED.items():
        status, body = real_call(data, key, "POST", f"{_case(data, case)}/working-set/add-by-ids", body={"node_ids": ADD_IDS, "link_ids": []}, cap=cap)
        out["add"][name] = {"status": status, "body": body}
    out["ask"] = real_ask_refusals(data)
    return out


#: The rights the page and the routes ask about: the fixture's `ROLE_RIGHTS` holds these of each role, as `rights_for` gives them.
ASKED_RIGHTS = {"ask_model", "investigate"}


def names(listed: str) -> list[str]:
    return re.findall(r'"([^"]+)"', listed)


def fixture_problems(data: dict[str, Any], fixture: str, real: dict[str, Any] | None = None, refused: dict[str, Any] | None = None) -> list[str]:
    """Where what the fixture Conduit sends (the world's `answers` and `refusals`, and its `ROLE_RIGHTS`) differs from the real
    routes run over the same world."""
    from schemas.rights import rights_for

    found: list[str] = []
    real = real if real is not None else real_answers(data)
    refused = refused if refused is not None else real_refusals(data)
    held = data.get("answers", {})
    for kind, answers in real.items():
        for key, body in answers.items():
            if held.get(kind, {}).get(key) != body:
                found.append(f"the fixture's {kind} answer for {key} is not the route's")
        for key in sorted(set(held.get(kind, {})) - set(answers)):
            found.append(f"the fixture holds a {kind} answer for {key} that no real call was asked for")
    for route, refusals in refused.items():
        for name, said in refusals.items():
            if data.get("refusals", {}).get(route, {}).get(name) != said:
                found.append(f"the fixture's refusal {name} of {route} is not the route's: {said}")
    block = re.search(r"export const ROLE_RIGHTS[^=]*= \{(.*?)\};", fixture, flags=re.DOTALL)
    held_rights = {m.group(1): sorted(names(m.group(2))) for m in re.finditer(r"(\w+): \[([^\]]*)\]", block.group(1) if block else "")}
    for role in sorted({r for reader in data["readers"].values() for r in reader["roles"]}):
        wanted = sorted(ASKED_RIGHTS & {r.value for r in rights_for([role])})
        if held_rights.get(role) != wanted:
            found.append(f"the fixture gives {role} {held_rights.get(role)} of the asked rights, the real table {wanted}")
    return found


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
        if not line.startswith("| PQ"):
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
                    if isinstance(value, ast.Call) and any(k.arg == "exclude" and isinstance(k.value, ast.Constant) and k.value.value is True for k in value.keywords):
                        excluded.add(item.target.id)
            return fields, excluded
    return None


CENSUS_LINE = re.compile(r"^\s*(\w+): \{ drawn: \[([^\]]*)\], checked: \[([^\]]*)\], left: \[([^\]]*)\] \},?$", re.MULTILINE)


def census_of(words: str) -> dict[str, tuple[list[str], list[str], list[str]]]:
    """`{model: (drawn, checked, left out)}` as the page's words module declares them (`CENSUS` in `patternsWords.ts`)."""
    block = re.search(r"export const CENSUS = \{(.*?)\n\} as const;", words, flags=re.DOTALL)
    if block is None:
        return {}
    return {m.group(1): (names(m.group(2)), names(m.group(3)), names(m.group(4))) for m in CENSUS_LINE.finditer(block.group(1))}


def sentence_of(section: str, head: str) -> dict[str, list[str]]:
    """`{model: [field, ...]}` from one of the scenario's census paragraphs: each `Of `Model`:` part, its backticked fields."""
    para = next((p for p in section.split("\n\n") if p.startswith(head)), "")
    para = para.split("Every other field")[0].split("No id of an item")[0]
    out: dict[str, list[str]] = {}
    for part in re.split(r"(?=Of `)", para):
        found = re.match(r"Of `(\w+)`: (.*)", part, flags=re.DOTALL)
        if found:
            body = re.sub(r"\([^)]*\)", "", found.group(2))
            out[found.group(1)] = re.findall(r"`(\w+)`", body)
    return out


def registry_ids(registry: str) -> list[str]:
    block = re.search(r'export const QUERY_BUILDER_ACTIONS = defineActionRegistry\("QUERY_BUILDER_ACTIONS", \[(.*?)\] as const\);', registry, flags=re.DOTALL)
    return names(re.sub(r"//.*", "", block.group(1))) if block else []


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
        "panel": read(PANEL),
        "old_store": OLD_STORE.is_file(),
        "old_store_test": OLD_STORE_TEST.is_file(),
        "shared_store": read(SHARED_STORE) if SHARED_STORE.is_file() else "",
        "shared_store_test": read(SHARED_STORE_TEST) if SHARED_STORE_TEST.is_file() else "",
        "shared_index": read(SHARED_INDEX),
        "registry": read(REGISTRY),
        "keyboard": read(KEYBOARD_TEST) if KEYBOARD_TEST.is_file() else "",
        "models": {name: read(path) for name, path in MODELS.items()},
        "ask_test": read(ASK_TEST) if ASK_TEST.is_file() else "",
        "ask_module": read(ASK_MODULE) if ASK_MODULE.is_file() else "",
        "pattern_ask": read(PATTERN_ASK),
    }


# ---------------------------------------------------------------------------------------------------- the checks


def scenario_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    section = section_of(data["spec_08"])
    if not section:
        return [f"spec/08 has no section headed {SECTION!r}"]
    rows = rows_of(section)
    if not rows:
        return ["the scenario PQ section has no table row"]
    for row_id, cells in rows.items():
        if not ID.match(row_id):
            found.append(f"{row_id} is not an id of the form PQ<number>")
        behaviour, read_from, page_test, tree = cells
        if not behaviour:
            found.append(f"{row_id} says no behaviour")
        if tree != "GOV.UK":
            found.append(f"{row_id} runs on {tree!r}: the query builder page is the GOV.UK tree's")
        if not read_from:
            found.append(f"{row_id} says nothing of what it was read from")
        named = ASK_TEST_NAME if int(row_id[2:] or 0) >= FIRST_ASK_ROW else PAGE_TEST_NAME
        if not re.search(rf"`{re.escape(named)}`", page_test):
            found.append(f"{row_id} names no page test (it should name {named})")
    if list(rows) != EXPECTED_IDS:
        found.append(f"the scenario's ids are {list(rows)}, not {EXPECTED_IDS}")
    if rows and not rows.get(B19_ROW, [""])[0].startswith("B19 on the GOV.UK tree"):
        found.append(f"{B19_ROW}, the last row of the builder's own table, is not B19's")
    ask_part = section.split("### Ask to search, scripts off (slice GA1f)")
    if len(ask_part) != 2 or any(f"| {row_id} |" in ask_part[0] for row_id in EXPECTED_IDS[FIRST_ASK_ROW - 1 :]):
        found.append("the ask's rows are not in their own part after B19's")
    for behaviour, ids in BRIEF.items():
        for row_id in ids:
            if row_id not in rows:
                found.append(f"the behaviour {behaviour!r} has no scenario {row_id}")
    named_in_tests = set(TITLE.findall(data["page_test"])) | set(TITLE.findall(data["ask_test"]))
    for row_id in sorted(set(rows) - named_in_tests):
        found.append(f"{row_id} names {PAGE_TEST_NAME} but no case of it is titled {row_id}")
    for row_id in sorted(named_in_tests - set(rows)):
        found.append(f"{PAGE_TEST_NAME} has a case titled {row_id}, which is no scenario")
    return found


def prose_problems(data: dict[str, Any]) -> list[str]:
    section = section_of(data["spec_08"])
    found: list[str] = []
    for label, text in (
        ("what the page is", "**What the page is.**"),
        ("who may see it", "**Who may see it.**"),
        ("scripts off", "**Works with scripts off.**"),
        ("what it leaves out", "**Left out, by field name.**"),
        ("what it only checks", "**Checked, not drawn.**"),
        ("the refusal", "**the same 404 page, words and status, as a path nothing serves**"),
        ("a step writes nothing", "**Each step posts the whole pattern back in a hidden field and the page answers with the next state, a `200`: nothing is written by a step**"),
        ("count first", "**no run is sent**"),
        ("the ask's part", "*Ask to search* is GA1f's, in its own part below (PQ24 to PQ37)"),
        ("what asking is", "**What asking is.**"),
        ("waiting for the model", "**Waiting for the model.**"),
        ("who may ask", "**Who may ask.**"),
        ("what is sent", "**Sent, by field name.**"),
        ("the proposal drawn into the forms", "**The proposal is drawn into this page's own forms as if the person had drawn it**"),
        ("nothing runs", "**Nothing runs** (rule 5: a proposal is the model's and is never confirmed)"),
        ("the ask's merge", "**Its merge waits for WS4b, through GG4i1**"),
        ("one id, GG4i1b retired", "the id GG4i1b is retired"),
        ("the Default tree", "answers `/cases/patterns` as a path nothing serves"),
        ("the filtering rule", "filters nothing after an answer comes"),
        ("the merge", "**Its merge waits for WS4b**"),
        ("the job's result raised", "a job's result (question 4 (b), the owner's"),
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
    if row["route"] != "":
        found.append(f"the {ROW} row has the route {row['route']!r}: the row is GG4i's four functions, routed when GG4i4 merges")
    if row["scenario"] != ROW_SCENARIO:
        found.append(f"the {ROW} row's scenario is {row['scenario']!r}, not {ROW_SCENARIO!r}: this part changes no row")
    if row["status"] != "planned":
        found.append(f"the {ROW} row's status is {row['status']!r}, not planned")
    if len(data["functions"]) != 66:  # GG4h ownership, and since: GG5e1 site-plans, GG4g find-connections, GG4g2 pathfinder, GR1e2 case-history, and the eight main added (GG2b to GR4d1)
        found.append(f"FUNCTIONS.yaml has {len(data['functions'])} rows, not 66: this part adds none")
    return found


def route_problems(data: dict[str, Any]) -> list[str]:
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
        ("GET and POST", 'methods: ["GET", "POST"]'),
    ):
        if needle not in text:
            found.append(f"the page module does not name {label}: {needle!r}")
    code = re.sub(r"/\*[\s\S]*?\*/|//.*", "", text)
    if re.search(r'"patterns", "ask"|patterns/ask', code):
        found.append("the page module asks the ask route itself: *Ask to search* is patternsAsk.ts's (slice GA1f)")
    ask = re.sub(r"/\*[\s\S]*?\*/|//.*", "", data["ask_module"])
    if len(re.findall(r'v1\("investigations", caseId, "patterns", "ask"\)', ask)) != 1:
        found.append("patternsAsk.ts does not ask the ask route once")
    if not re.search(r"deadline: deadline\(ASK_DEADLINE_MS\)", ask):
        found.append("patternsAsk.ts does not send the ask with GA1b's own signal (`deadline(ASK_DEADLINE_MS)`)")
    if re.search(r'"patterns", "(?:preview|run)"', ask):
        found.append("patternsAsk.ts counts or runs: nothing runs until the person presses Count or Run (rule 5)")
    if not re.search(r"\bpatternsAsk\b|from \"\./patternsAsk\.js\"", text):
        found.append("the page module does not hand the ask to patternsAsk.ts")
    if re.search(r"\bjobs\b", code):
        found.append("the page module reads a job: a job's result is the owner's question 4 (b)")
    if not re.search(r"\bpatternsPage\b", data["page_list"]):
        found.append("the one table of pages (pageList.ts) does not hold the query builder page")
    return found


def census_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    census = census_of(data["words"])
    section = section_of(data["spec_08"])
    left_sentence = sentence_of(section, "**Left out, by field name.**")
    checked_sentence = sentence_of(section, "**Checked, not drawn.**")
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
        for field in sorted(set(fields) - named - excluded):
            found.append(f"{model}.{field} is neither drawn, checked nor named as left out")
        for field in sorted(named - set(fields)):
            found.append(f"the census names {model}.{field}, which the model does not have")
        for field in sorted((set(drawn) & set(checked)) | (set(drawn) & set(left)) | (set(checked) & set(left))):
            found.append(f"the census has {model}.{field} in two of its lists")
        for field in sorted(excluded & named):
            found.append(f"{model}.{field} is never on the wire, but the page's strict reader requires it")
        if sorted(left_sentence.get(model, [])) != sorted(left):
            found.append(f"the scenario's left-out sentence names {left_sentence.get(model, [])} of {model}, the page leaves out {left}")
        if sorted(checked_sentence.get(model, [])) != sorted(checked):
            found.append(f"the scenario's checked sentence names {checked_sentence.get(model, [])} of {model}, the page checks {checked}")
    for model in sorted((set(left_sentence) | set(checked_sentence)) - set(data["models"])):
        found.append(f"the scenario's census sentences name {model}, which the page does not read")
    return found


def _sent_sentence(section: str) -> tuple[list[str], list[str]]:
    """What the scenario says is sent of `AskToSearchRequest`, and what it leaves out."""
    para = next((p for p in section.split("\n\n") if p.startswith("**Sent, by field name.**")), "")
    body = re.sub(r"\([^)]*\)", "", para)
    sent_part, _, left_part = body.partition("it leaves out")
    return re.findall(r"`(\w+)`", sent_part.split("the page sends", 1)[-1]), re.findall(r"`(\w+)`", left_part)


def _route_reasons(source: str) -> tuple[list[str], dict[str, str]]:
    """The `Reason` literal of `pattern_ask.py`, and its `_DETAIL` words, as written."""
    tree = ast.parse(source)
    reasons: list[str] = []
    details: dict[str, str] = {}
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign) and any(isinstance(t, ast.Name) and t.id == "Reason" for t in node.targets):
            value = node.value
            if isinstance(value, ast.Subscript) and isinstance(value.slice, ast.Tuple):
                reasons = [e.value for e in value.slice.elts if isinstance(e, ast.Constant)]
        if isinstance(node, ast.AnnAssign) and isinstance(node.target, ast.Name) and node.target.id == "_DETAIL" and node.value is not None:
            details = ast.literal_eval(node.value)
    return reasons, details


def ask_problems(data: dict[str, Any]) -> list[str]:
    """Slice GA1f: what the page sends of `AskToSearchRequest` is the scenario's sentence and the model's fields; each reason of
    `could_not_express` has the page's words, the route's own fixed words where it has them."""
    found: list[str] = []
    words = data["words"]
    block = re.search(r"export const ASK_SENT = \{\s*AskToSearchRequest: \{ sent: \[([^\]]*)\], left: \[([^\]]*)\] \},?\s*\} as const;", words)
    if block is None:
        return ["patternsWords.ts declares no ASK_SENT for AskToSearchRequest"]
    sent, left = names(block.group(1)), names(block.group(2))
    parsed = model_fields(data["pattern_ask"], "AskToSearchRequest")
    fields = parsed[0] if parsed else []
    if sorted(sent + left) != sorted(fields) or set(sent) & set(left):
        found.append(f"ASK_SENT {sent} and {left} are not AskToSearchRequest's fields {fields}")
    said_sent, said_left = _sent_sentence(section_of(data["spec_08"]))
    if sorted(said_sent) != sorted(sent) or sorted(said_left) != sorted(left):
        found.append(f"the scenario's sent sentence says {said_sent} sent and {said_left} left out, the page sends {sent} and leaves out {left}")
    reasons, details = _route_reasons(data["pattern_ask"])
    if not reasons:
        return [*found, "pattern_ask.py declares no Reason as the check reads it"]
    table = re.search(r"export const COULD_NOT_EXPRESS = \{(.*?)\n\} as const;", words, flags=re.DOTALL)
    held = dict(re.findall(r'^\s*(\w+): "([^"]*)",?$', table.group(1), flags=re.MULTILINE)) if table else {}
    if sorted(held) != sorted(reasons):
        found.append(f"the page words the reasons {sorted(held)}, the route has {sorted(reasons)}")
    for reason, detail in details.items():
        if reason in held and held[reason] != detail:
            found.append(f"the page's words for {reason} are not the route's: {held[reason]!r}")
    return found


#: What `store.ts` exports: each moved unchanged, and each the package's alone.
MOVED = (
    "createEmptyPattern", "nextVarName", "addVariableNode", "pinNode", "addEdge", "removeElement", "conditionableProperties",
    "addCondition", "removeCondition", "unpinnedSecondaryRoots", "isPatternRunnable", "toPatternQuery", "fromPatternQuery",
)


def move_problems(data: dict[str, Any]) -> list[str]:
    """`patterns/store.ts` is the package's alone (the brief's question 5 (a), I11): defined there with its tests, exported by the
    index, imported from the package by the React panel and by the page, and left in the workspace in neither form."""
    found: list[str] = []
    if data["old_store"] or data["old_store_test"]:
        found.append("apps/workspace/src/patterns/store.ts (or its test) is still in the workspace: it moved to the package")
    if not data["shared_store_test"]:
        found.append("packages/glass-shared/src/patterns/store.test.ts is missing: the tests move with the logic")
    for name in MOVED:
        if not re.search(rf"^export function {name}\(", data["shared_store"], flags=re.MULTILINE):
            found.append(f"packages/glass-shared/src/patterns/store.ts does not define {name}")
        if re.search(rf"function {name}\(", data["panel"]):
            found.append(f"the React panel defines {name}: it is the package's")
        if re.search(rf"function {name}\(", data["page_module"] + data["words"]):
            found.append(f"the page defines {name} again: it is the package's")
    if 'export * from "./patterns/store";' not in data["shared_index"]:
        found.append("the package's index does not export patterns/store")
    if re.search(r'from "\./store"', data["panel"]):
        found.append("the React panel still imports ./store")
    panel_imports = " ".join(re.findall(r'import \{([^}]*)\} from "@ospreyflow/glass-shared";', data["panel"]))
    if not re.search(r"\bunpinnedSecondaryRoots\b", panel_imports):
        found.append("the React panel does not import unpinnedSecondaryRoots from the package")
    page_imports = " ".join(re.findall(r'import \{([^}]*)\} from "@ospreyflow/glass-shared";', data["page_module"] + data["words"]))
    if not re.search(r"\bunpinnedSecondaryRoots\b", page_imports):
        found.append("the page does not import unpinnedSecondaryRoots from the package")
    return found


def keyboard_problems(data: dict[str, Any]) -> list[str]:
    """Rule 13: every `QUERY_BUILDER_ACTIONS` id is offered and proved in the keyboard folder, or named as a later part's (the ask's,
    GA1f's) or as one the page has no counterpart for; each offered id has one `registerCovered` and the spec asserts them all."""
    found: list[str] = []
    ids = registry_ids(data["registry"])
    if not ids:
        return ["actionRegistry.ts no longer declares QUERY_BUILDER_ACTIONS as the check reads it"]
    offered_block = re.search(r"export const OFFERED_PATTERN_ACTIONS = \[(.*?)\] as const;", data["words"], flags=re.DOTALL)
    later_block = re.search(r"export const NOT_OFFERED_PATTERN_ACTIONS = \{(.*?)\} as const;", data["words"], flags=re.DOTALL)
    offered = names(offered_block.group(1)) if offered_block else []
    later = dict(re.findall(r'"([^"]+)": "([^"]+)"', later_block.group(1))) if later_block else {}
    for action in ASK_OFFERED:
        if action not in offered:
            found.append(f"the ask's {action} is not offered: it is GA1f's own")
    if sorted(offered + list(later)) != sorted(ids) or len(offered) + len(later) != len(ids):
        found.append(f"the page's offered and not-offered ids {sorted(offered + list(later))} are not QUERY_BUILDER_ACTIONS {sorted(ids)}")
    if later != {**LATER, **NONE_HERE}:
        found.append(f"the ids not offered are {later}, not the engine's choice as a later part's and the fold as none here")
    for action in offered:
        count = len(re.findall(rf'registerCovered\("QUERY_BUILDER_ACTIONS", "{re.escape(action)}"\)', data["keyboard"]))
        if count != 1:
            found.append(f"keyboard/patterns.spec.ts proves {action} {count} times, not once")
    if 'assertAllCovered("QUERY_BUILDER_ACTIONS", OFFERED_PATTERN_ACTIONS)' not in data["keyboard"]:
        found.append("keyboard/patterns.spec.ts does not assert every offered id was proved")
    return found


CHECKS = (
    scenario_problems,
    prose_problems,
    citation_problems,
    function_problems,
    route_problems,
    module_problems,
    census_problems,
    move_problems,
    keyboard_problems,
    ask_problems,
)


# ---------------------------------------------------------------------------------------------------- the real inputs


def test_the_real_inputs_have_no_problem() -> None:
    data = inputs()
    for check in CHECKS:
        assert check(data) == [], check.__name__


def test_every_scenario_has_a_page_test_and_back() -> None:
    assert scenario_problems(inputs()) == []
    assert KEYBOARD_TEST.is_file(), "PQ17 names keyboard/patterns.spec.ts, which is not a file"
    assert SCRIPTS_OFF_TEST.is_file(), "PQ17 names scripts-off/patterns.spec.ts, which is not a file"
    section = section_of(read(SPEC_08))
    for name in ("keyboard/patterns.spec.ts", "scripts-off/patterns.spec.ts", "test_govuk_patterns_scenario.py", "QueryBuilderPanel.tsx", ASK_TEST_NAME, "RecordingModel"):
        assert name in section, name
    assert ASK_TEST.is_file(), f"PQ24 on name {ASK_TEST_NAME}, which is not a file"


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(inputs()) == []


def test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off() -> None:
    assert prose_problems(inputs()) == []


def test_the_query_builder_row_keeps_an_empty_route() -> None:
    assert function_problems(inputs()) == []


def test_the_route_list_holds_the_page_s_path_once() -> None:
    assert route_problems(inputs()) == []


def test_the_page_module_is_the_query_builder_rows_at_its_path() -> None:
    assert module_problems(inputs()) == []


def test_the_field_census_is_the_models_fields() -> None:
    assert census_problems(inputs()) == []


def test_the_moved_logic_is_the_package_s_alone() -> None:
    assert move_problems(inputs()) == []


def test_the_offered_keyboard_ids_are_the_registry_s() -> None:
    assert keyboard_problems(inputs()) == []


def test_the_ask_sends_its_question_alone_and_says_the_route_s_reasons() -> None:
    assert ask_problems(inputs()) == []


@pytest.fixture(scope="module")
def routes_run() -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
    """The real routes over the world, once for the module: their answers and their refusals."""
    data = world()
    return data, real_answers(data), real_refusals(data)


def test_the_fixture_s_answers_are_the_real_routes(routes_run: tuple[dict[str, Any], dict[str, Any], dict[str, Any]]) -> None:
    data, real, refused = routes_run
    assert [p for p in fixture_problems(data, read(FIXTURE), real, refused) if "answer" in p] == []


def test_the_fixture_refuses_as_the_real_routes_refuse(routes_run: tuple[dict[str, Any], dict[str, Any], dict[str, Any]]) -> None:
    data, real, refused = routes_run
    assert fixture_problems(data, read(FIXTURE), real, refused) == []


def test_the_world_hides_what_the_reader_may_not_see(routes_run: tuple[dict[str, Any], dict[str, Any], dict[str, Any]]) -> None:
    """Rule 3, as the routes apply it: the contact above the analyst's clearance is in no answer they are sent (no count, no run, no
    find), while the reader cleared for it is sent it, so the world exercises the filter rather than lacking the item."""
    _, real, _ = routes_run
    analyst = {k: v for kind in ("preview", "run", "search") for k, v in real[kind].items() if k.startswith("analyst|")}
    assert "n-bonded" not in json.dumps(analyst), "a hidden item reached the analyst"
    assert real["preview"]["analyst|b19"] == {"estimated_count": 4, "is_floor": False}
    assert real["preview"]["cleared|b19"] == {"estimated_count": 5, "is_floor": False}
    assert "n-bonded" in {n["id"] for n in real["run"]["cleared|b19"]["subgraph"]["nodes"]}
    assert real["add"][add_key("analyst", ADD_IDS, ["n-pallet"])]["not_shown"] == 1


def test_b19_s_count_is_the_first_pinned_endpoint_and_the_common_contacts(routes_run: tuple[dict[str, Any], dict[str, Any], dict[str, Any]]) -> None:
    """The brief's reading of what a run counts (`_count_tail`'s union of the primary chain): for B19's shape, `a` and the contacts
    common to both, never `b` and never a contact of one alone."""
    _, real, _ = routes_run
    run = real["run"]["analyst|b19"]
    assert run["mode"] == "sync" and run["matched_count"] == 4
    assert [n["id"] for n in run["subgraph"]["nodes"]] == ["n-desk-a", "n-dock", "n-haulage", "n-pallet"]
    assert real["run"]["analyst|open-orders"]["mode"] == "job"
    assert real["preview"]["analyst|orders"] == {"estimated_count": 10_000, "is_floor": True}


def test_the_ask_route_refuses_in_the_fixture_s_order(routes_run: tuple[dict[str, Any], dict[str, Any], dict[str, Any]]) -> None:
    """GA1f (PQ36): the real route's order, which the fixture keeps. The right before the case (no right and no such case is the
    right's 403, naming `ask_model`), the right before the body, the case before the body; a Viewer may ask; a blank question, spaces
    alone, 1,001 characters and an unknown key are each a 422; the model's answers the world refuses are each a typed
    `could_not_express`, for its reason."""
    _, real, refused = routes_run
    ask = refused["ask"]
    for name in ("no_right", "no_right_no_case", "engineer", "engineer_blank"):
        assert ask[name]["status"] == 403, (name, ask[name])
        assert ask[name]["body"]["detail"] == {"error": "right_required", "right": "ask_model"}, (name, ask[name])
    for name in ("unshared", "elsewhere", "no_case", "no_case_blank"):
        assert ask[name]["status"] == 404, (name, ask[name])
    for name in ("blank", "spaces", "too_long", "unknown_key"):
        assert ask[name]["status"] == 422, (name, ask[name])
        assert "error" not in ask[name]["body"], (name, ask[name])
    for name, reason in (("declined", "model_declined"), ("selected", "unresolved_reference"), ("sensitive", "condition_refused")):
        assert ask[name]["status"] == 422 and ask[name]["body"]["error"] == "could_not_express" and ask[name]["body"]["reason"] == reason, (name, ask[name])
    assert "viewer|lines" in real["ask"]


def test_a_proposal_of_this_page_pins_nothing(routes_run: tuple[dict[str, Any], dict[str, Any], dict[str, Any]]) -> None:
    """GA1f (PQ32, rule 3): the page sends no selection, so no proposal the real route makes for it pins a node; the count is the
    preview's own, as the reader (the cleared reader's is one more: the hidden contact), and a floor at the preview's ceiling."""
    _, real, _ = routes_run
    for key, proposal in real["ask"].items():
        assert all(n["node_id"] is None for n in proposal["pattern"]["nodes"]), key
        assert (proposal["engine"], proposal["model"]) == ("local", "local-model"), key
    assert real["ask"]["analyst|lines"]["estimated_count"] + 1 == real["ask"]["cleared|lines"]["estimated_count"]
    assert (real["ask"]["analyst|orders"]["estimated_count"], real["ask"]["analyst|orders"]["is_floor"]) == (10_000, True)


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
        assert old in section, f"the plant's anchor {old!r} is not in Scenario PQ"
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
    ("a scenario row removed", _without_row("PQ6"), scenario_problems, "no scenario PQ6"),
    ("a page test case with no scenario row", _without_row("PQ22"), scenario_problems, "titled PQ22"),
    ("a row run on the other tree", _tree_of_row("PQ3", "Default"), scenario_problems, "PQ3 runs on"),
    ("a case retitled so the page test names no PQ4", _replace("page_test", 'it("PQ4: ', 'it("PQ44: '), scenario_problems, "titled PQ4"),
    ("B19 not the last row", _in_section("| PQ23 | B19 on the GOV.UK tree:", "| PQ23 | The journey on the GOV.UK tree:"), scenario_problems, "is not B19's"),
    ("the refusal sentence left out", _in_section("**the same 404 page, words and status, as a path nothing serves**", "a refusal"), prose_problems, "the refusal"),
    ("scripts off left out", _in_section("**Works with scripts off.**", "**Works.**"), prose_problems, "scripts off"),
    ("the merge's wait left out", _in_section("**Its merge waits for WS4b**: the add", "The add"), prose_problems, "the merge"),
    ("words a source does not hold", _in_section('`services/api/patterns.py` "the honest difference"', '`services/api/patterns.py` "the honest gap"'), citation_problems, "does not hold"),
    ("a path that is not a file", _in_section('`services/api/patterns.py` "the honest difference"', '`services/api/pattern.py` "the honest difference"'), citation_problems, "which is not a file"),
    ("the row routed while GG4i is not whole", _row(ROW, route=PATH), function_problems, "routed when GG4i4 merges"),
    ("the row's scenarios changed", _row(ROW, scenario=ROW_SCENARIO + ", PQ1"), function_problems, "changes no row"),
    ("a row added", lambda d: d["functions"].append({**d["functions"][0], "id": "query-builder-page"}), function_problems, "not 66"),
    ("the page's path listed twice", lambda d: d["routes"].append(PATH), route_problems, "not once"),
    ("the page's path left out of the list", lambda d: d["routes"].remove(PATH), route_problems, "not once"),
    ("the page at another path", _replace("page_module", f'path: "{PATH}"', 'path: "/patterns"'), module_problems, "its path"),
    ("the page for both trees", _replace("page_module", 'trees: ["govuk"]', 'trees: ["default", "govuk"]'), module_problems, "GOV.UK tree alone"),
    ("the page answering GET alone", _replace("page_module", 'methods: ["GET", "POST"]', 'methods: ["GET"]'), module_problems, "GET and POST"),
    ("the page left out of the table of pages", lambda d: d.update(page_list=d["page_list"].replace("patternsPage", "somethingElse")), module_problems, "does not hold the query builder page"),
    ("a field added to the preview", _model("PatternPreview", "    is_floor: bool\n", "    is_floor: bool\n    took_ms: int = 0\n"), census_problems, "PatternPreview.took_ms is neither"),
    ("a field added to a saved pattern", _model("SavedPattern", "    dataset_id: str | None = None\n", "    dataset_id: str | None = None\n    shared_with: list[str] = []\n"), census_problems, "SavedPattern.shared_with is neither"),
    ("a census name for no field", _replace("words", 'PatternPreview: { drawn: ["estimated_count", "is_floor"], checked: [], left: [] }', 'PatternPreview: { drawn: ["estimated_count", "is_floor"], checked: [], left: ["ceiling"] }'), census_problems, "PatternPreview.ceiling, which the model does not have"),
    ("a left-out field dropped from the scenario's sentence", _in_section("Of `PatternRunAccepted`: `job_id`", "Of `PatternRunAccepted`: "), census_problems, "left-out sentence names"),
    ("a checked field dropped from the scenario's sentence", _in_section("Of `SavedPattern`: `pattern_id`", "Of `SavedPattern`: "), census_problems, "checked sentence names"),
    ("a field both drawn and left out", _replace("words", 'SavedPatternList: { drawn: ["patterns"], checked: [], left: [] }', 'SavedPatternList: { drawn: ["patterns"], checked: [], left: ["patterns"] }'), census_problems, "in two of its lists"),
    ("a field taken off the wire that the reader still requires", _model("AddedByIds", "    not_shown: int\n", "    not_shown: int = Field(default=0, exclude=True)\n"), census_problems, "never on the wire"),
    ("store.ts left in the workspace", lambda d: d.update(old_store=True), move_problems, "still in the workspace"),
    ("its tests not moved", lambda d: d.update(shared_store_test=""), move_problems, "the tests move with the logic"),
    ("a function written again in the panel", _replace("panel", "export function QueryBuilderPanel(", "function removeElement(s: unknown) { return s; }\nexport function QueryBuilderPanel("), move_problems, "the React panel defines removeElement"),
    ("a function left out of the package", _replace("shared_store", "export function removeElement(", "function removeElement("), move_problems, "does not define removeElement"),
    ("the index without the store", _replace("shared_index", 'export * from "./patterns/store";', ""), move_problems, "does not export patterns/store"),
    ("the panel importing the old path", _replace("panel", '} from "@ospreyflow/glass-shared";\n\nexport interface QueryBuilderPanelProps', '} from "@ospreyflow/glass-shared";\nimport { isPatternRunnable } from "./store";\n\nexport interface QueryBuilderPanelProps'), move_problems, "still imports ./store"),
    ("an offered id with no keyboard case", _replace("keyboard", 'registerCovered("QUERY_BUILDER_ACTIONS", "run-preview")', 'void ("run-preview")'), keyboard_problems, "proves run-preview 0 times"),
    ("the engine's choice offered", _replace("words", '  "choose-the-ask-to-search-engine-by-keyboard": "a later part: choosing the engine",\n', ""), keyboard_problems, "not QUERY_BUILDER_ACTIONS"),
    ("the engine's choice given to this part", _replace("words", '"choose-the-ask-to-search-engine-by-keyboard": "a later part: choosing the engine"', '"choose-the-ask-to-search-engine-by-keyboard": "GA1f"'), keyboard_problems, "the engine's choice as a later part's"),
    ("the ask's propose not offered", _replace("words", '  "ask-to-search-propose-pattern",\n', ""), keyboard_problems, "ask-to-search-propose-pattern is not offered"),
    ("the ask's propose with no keyboard case", _replace("keyboard", 'registerCovered("QUERY_BUILDER_ACTIONS", "ask-to-search-propose-pattern")', 'void ("ask-to-search-propose-pattern")'), keyboard_problems, "proves ask-to-search-propose-pattern 0 times"),
    ("the restore with no keyboard case", _replace("keyboard", 'registerCovered("QUERY_BUILDER_ACTIONS", "restore-the-previous-pattern-after-ask")', 'void ("restore-the-previous-pattern-after-ask")'), keyboard_problems, "proves restore-the-previous-pattern-after-ask 0 times"),
    ("an ask row naming the builder's page test", _in_section("| `patterns-ask.test.ts` | GOV.UK |\n| PQ25 |", "| `patterns.test.ts` | GOV.UK |\n| PQ25 |"), scenario_problems, "PQ24 names no page test"),
    ("an ask row put before B19's", lambda d: d.update(spec_08=d["spec_08"].replace("### Ask to search, scripts off (slice GA1f)", "Ask to search, scripts off (slice GA1f)", 1)), scenario_problems, "not in their own part"),
    ("a page test case titled for no ask row", _replace("ask_test", 'it("PQ27: ', 'it("PQ77: '), scenario_problems, "titled PQ77, which is no scenario"),
    ("the ask's merge left out", _in_section("**Its merge waits for WS4b, through GG4i1**: it is", "It is"), prose_problems, "the ask's merge"),
    ("GG4i1b not retired", _in_section("the id GG4i1b is retired", "the id GG4i1b is kept"), prose_problems, "GG4i1b retired"),
    ("the selection sent", _replace("words", 'AskToSearchRequest: { sent: ["question"], left: ["selected_node_ids", "engine"] }', 'AskToSearchRequest: { sent: ["question", "selected_node_ids"], left: ["engine"] }'), ask_problems, "the scenario's sent sentence"),
    ("a field added to the request the page sends", lambda d: d.update(pattern_ask=d["pattern_ask"].replace("    question: str = Field(min_length=1, max_length=MAX_QUESTION_CHARS)\n", "    question: str = Field(min_length=1, max_length=MAX_QUESTION_CHARS)\n    window: str | None = None\n", 1)), ask_problems, "are not AskToSearchRequest's fields"),
    ("a reason worded otherwise than the route", _replace("words", '  no_pattern: "The model proposed no pattern.",', '  no_pattern: "Nothing came back.",'), ask_problems, "the page's words for no_pattern are not the route's"),
    ("a reason the route added", lambda d: d.update(pattern_ask=d["pattern_ask"].replace('    "not_runnable",\n]', '    "not_runnable",\n    "too_vague",\n]', 1)), ask_problems, "the route has"),
    ("a field added to the proposal", _model("PatternProposal", "    is_floor: bool\n    #: ADR-135 decision 4", "    is_floor: bool\n    prompt: str = \"\"\n    #: ADR-135 decision 4"), census_problems, "PatternProposal.prompt is neither"),
    ("the ask sent from the builder's module", _replace("page_module", 'v1("investigations", caseId, "patterns", "preview")', 'v1("investigations", caseId, "patterns", "ask")'), module_problems, "asks the ask route itself"),
    ("the ask sent without its own signal", _replace("ask_module", "deadline: deadline(ASK_DEADLINE_MS)", "deadline: undefined"), module_problems, "GA1b's own signal"),
    ("the proposal counted on arrival", _replace("ask_module", 'v1("investigations", caseId, "patterns", "ask")', 'v1("investigations", caseId, "patterns", "ask"), v1("investigations", caseId, "patterns", "preview")'), module_problems, "counts or runs"),
    ("an id added to the registry", _replace("registry", '"save-pattern",\n', '"save-pattern",\n  "share-pattern",\n'), keyboard_problems, "not QUERY_BUILDER_ACTIONS"),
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


def _world_plant(change: Callable[[dict[str, Any]], None]) -> dict[str, Any]:
    data = world()
    change(data)
    return data


def _hidden_in_count(data: dict[str, Any]) -> None:
    """The fixture counts the contact the route hides: the shape a fixture that forgot the filter would send."""
    data["answers"]["preview"]["analyst|b19"]["estimated_count"] = 5


def _hidden_in_run(data: dict[str, Any]) -> None:
    run = data["answers"]["run"]["analyst|b19"]
    run["subgraph"]["nodes"].append({**run["subgraph"]["nodes"][1], "id": "n-bonded"})
    run["matched_count"] = 5


def _soft_refusal(data: dict[str, Any]) -> None:
    data["refusals"]["save"]["viewer"] = {"status": 201, "body": data["answers"]["save"]["analyst|b19"]}


def _order(data: dict[str, Any]) -> None:
    """The case's gate before the right: a reader without the right is told the case is not there."""
    data["refusals"]["preview"]["no_right_no_case"] = data["refusals"]["preview"]["no_case"]


def _others_said(data: dict[str, Any]) -> None:
    data["refusals"]["load"]["others"] = {"status": 403, "body": {"error": "not_the_patterns_owner"}}


def _job_as_sync(data: dict[str, Any]) -> None:
    data["answers"]["run"]["analyst|open-orders"] = {"mode": "sync", "subgraph": {"nodes": [], "edges": []}, "matched_count": 0, "job_id": None}


def _long_question_taken(data: dict[str, Any]) -> None:
    """GA1f (PQ36, the brief's case 12): a fixture that accepts a question of 1,001 characters, as the route does not."""
    data["refusals"]["ask"]["too_long"] = {"status": 200, "body": data["answers"]["ask"]["analyst|lines"]}


def _ask_case_before_right(data: dict[str, Any]) -> None:
    data["refusals"]["ask"]["no_right_no_case"] = data["refusals"]["ask"]["no_case"]


def _could_not_express_softened(data: dict[str, Any]) -> None:
    data["refusals"]["ask"]["declined"] = {"status": 500, "body": "Internal Server Error"}


def _hidden_counted_in_a_proposal(data: dict[str, Any]) -> None:
    data["answers"]["ask"]["analyst|lines"]["estimated_count"] += 1


def _proposal_pinned(data: dict[str, Any]) -> None:
    data["answers"]["ask"]["analyst|lines"]["pattern"]["nodes"][0]["node_id"] = "n-bonded"


WORLD_PLANTS: list[tuple[str, Callable[[dict[str, Any]], None], str]] = [
    ("a hidden contact counted by the fixture", _hidden_in_count, "preview answer for analyst|b19"),
    ("a hidden contact run by the fixture", _hidden_in_run, "run answer for analyst|b19"),
    ("the viewer granted the save", _soft_refusal, "refusal viewer of save"),
    ("the case's gate before the right", _order, "refusal no_right_no_case of preview"),
    ("another's pattern told apart", _others_said, "refusal others of load"),
    ("a job answered as an empty result", _job_as_sync, "run answer for analyst|open-orders"),
    ("a question of 1,001 characters taken", _long_question_taken, "refusal too_long of ask"),
    ("the ask's case before its right", _ask_case_before_right, "refusal no_right_no_case of ask"),
    ("could_not_express answered as a fault", _could_not_express_softened, "refusal declined of ask"),
    ("a hidden contact counted in a proposal", _hidden_counted_in_a_proposal, "ask answer for analyst|lines"),
    ("a proposal pinning a hidden node", _proposal_pinned, "ask answer for analyst|lines"),
]


@pytest.mark.parametrize(("label", "change", "expected"), WORLD_PLANTS, ids=[p[0] for p in WORLD_PLANTS])
def test_the_fixture_check_fails_for_each_planted_fault(
    label: str, change: Callable[[dict[str, Any]], None], expected: str, routes_run: tuple[dict[str, Any], dict[str, Any], dict[str, Any]]
) -> None:
    data, real, refused = routes_run
    fixture = read(FIXTURE)
    assert fixture_problems(data, fixture, real, refused) == []
    found = fixture_problems(_world_plant(change), fixture, real, refused)
    assert any(expected in message for message in found), (label, found)


def test_the_fixture_check_fails_when_a_role_is_given_another_s_rights(routes_run: tuple[dict[str, Any], dict[str, Any], dict[str, Any]]) -> None:
    data, real, refused = routes_run
    fixture = read(FIXTURE)
    anchor = "reports_viewer: []"
    assert anchor in fixture
    found = fixture_problems(data, fixture.replace(anchor, 'reports_viewer: ["investigate"]'), real, refused)
    assert any("reports_viewer" in message for message in found), found


def test_the_stand_in_refuses_an_open_second_root_as_the_adapter_does() -> None:
    """The route's 500 for an unpinned second root is the adapter's bare `ValueError`, which the stand-in raises for the same shape the
    shared `unpinnedSecondaryRoots` flags; a pattern it walks from the first part is not refused (rule 15: the stand-in refuses)."""
    data = world()
    status, _ = real_call(data, "analyst", "POST", f"{_case(data)}/patterns/preview", body=data["patterns"]["unpinned-root"])
    assert status == 500
    fine = copy.deepcopy(data["patterns"]["unpinned-root"])
    fine["edges"].append({"edge_type": "COMMUNICATED_WITH", "from_var": "a", "to_var": "b"})
    status, body = real_call(data, "analyst", "POST", f"{_case(data)}/patterns/preview", body=fine)
    assert status == 200, body
