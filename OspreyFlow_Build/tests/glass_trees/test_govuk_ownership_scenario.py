"""Scenario OW: who owns or controls an entity, and its due diligence, as a GOV.UK page, read-only (slice GG4h; ADR-109 phases C
and F; ADR-152 decisions 1, 4, 5, 6, 7 and 12; the owner's standing (a) on GG4h's draft, D274, and his word of 29 November 2026
that its merge waits for WS4b, question 0b).

The React-first proof is the Ownership place (`apps/workspace/src/ownership/OwnershipPlace.tsx`): the page says what it says, in
its words, and the two functions that write its chains and its notes (`describeChain`, `ownerNotes`) moved to the shared package
so the page imports them and never writes them again. The page test (`apps/pages/test/govuk/ownership.test.ts`) is the proof of
the page; this file holds the rest in step:

* a scenario with no page test, or a page test with no scenario     -> `test_every_scenario_has_a_page_test_and_back`
* a row whose cited words are not in the file it cites               -> `test_every_row_cites_words_that_are_in_the_source`
* a scenario that does not say what the page shows, who may see it,
  that it works with scripts off, or what it leaves out             -> `test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off`
* the new `ownership` row without its scenario ids, given a route,
  or the `matrix-ownership` row not narrowed to the Matrix           -> `test_the_ownership_row_carries_the_scenario_and_the_matrix_row_is_narrowed`
* the page's path not in the route list, or listed twice            -> `test_the_route_list_holds_the_page_s_path_once`
* the page module not the row's, at the path, for the GOV.UK tree
  alone, answering GET alone, or not in the one table of pages       -> `test_the_page_module_is_the_ownership_rows_at_its_path`
* a field of the routes' models neither drawn, checked nor named as
  left out, a name for no field, a field never on the wire required  -> `test_the_field_census_is_the_models_fields`
* the page's closed values not the models' own                       -> `test_the_page_allows_exactly_the_models_values`
* the two moved functions written again in the workspace, or not
  exported by the package                                           -> `test_the_moved_words_are_the_package_s_alone`
* a sentence the page takes from the React place not in that place   -> `test_the_page_s_workspace_words_are_the_workspace_s`
* the fixture Conduit's answers and refusals not the real routes'    -> `test_the_fixture_s_answers_are_the_real_routes`,
                                                                        `test_the_fixture_refuses_as_the_real_routes_refuse`

**The real routes, in process.** `GET .../ownership/{node_id}`, `GET .../kyc/{node_id}` and `POST .../suggest` are run through the
real app (`services/api/app.py`: each route's right, the case's gate, the route's own reads, its exception handlers and its
serialisation) over the world in `apps/pages/test/govuk/ownershipWorld.json`, with the real ownership trace
(`services/api/ownership.py`), the real KYC assessment (`services/api/kyc.py`), the real compute adapter
(`adapters.compute_rustworkx`) and the real search service. The graph is a small stand-in (`_Graph`) that answers the three reads
those routes make (`get_node`, `expand`, `suggest_nodes`), each element judged for the reader by the adapters' own access predicate
in Python (`services/api/rule_evaluation.py`'s `handling_readable`): what it refuses (a node or link above the reader's clearance)
is what the real one refuses. The world's `answers` and `refusals` must equal what those routes answer, so the fixture Conduit, which
sends them, hides and refuses as the routes do.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path, and plants every fault in an
in-memory copy of what it read; it never writes into the repository. The files, from the repository's root:
`OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md`, and under `OspreyFlow_Core`: `apps/pages/FUNCTIONS.yaml`,
`apps/pages/tree-govuk/routes.yaml`, `apps/pages/test/govuk/{ownership.test.ts,ownershipConduit.ts,ownershipWorld.json}`,
`apps/pages/test/govuk/{keyboard,scripts-off}/ownership.spec.ts`, `apps/pages/server/{ownership,pageList}.ts`,
`apps/pages/server/views/ownershipWords.ts`, `apps/workspace/src/ownership/OwnershipPlace.tsx`,
`packages/glass-shared/src/index.ts`, `packages/glass-shared/src/ownership/api.ts`,
`packages/glass-shared/src/ownership/words.ts`, `packages/schemas/{compute,domain,rights}.py`,
`services/api/search.py`, and the sources the scenario's rows cite. It imports the real app.

Every planted fault is the real inputs with one thing changed (rule 15), run through the same `problems` the real inputs go
through, which finds nothing in them.
"""

# The planted lines below are the real call-site shapes, kept on one line as the code writes them (rule 15).
# ruff: noqa: E501

from __future__ import annotations

import ast
import copy
import json
import re
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest
import yaml
from fastapi.testclient import TestClient
from services.api import app as conduit
from services.api.investigations import (
    AccessLevel,
    InsufficientAccessError,
    Investigation,
    InvestigationNotFoundError,
)
from services.api.rule_evaluation import handling_readable

from ontology.handling import load_uk_le_scheme
from ports.graph import NodeSuggestions
from schemas.domain import (
    AuditStub,
    Edge,
    ExpandRequest,
    Handling,
    Node,
    Principal,
    Provenance,
    ProvenanceState,
    SourceRef,
    Subgraph,
)
from tests import react_record

BUILD = Path(__file__).resolve().parents[2]
ROOT = BUILD.parent
CORE = ROOT / "OspreyFlow_Core"
PAGES = CORE / "apps" / "pages"
SPEC = BUILD / "spec"

SPEC_08 = SPEC / "08_ACCEPTANCE_SCENARIOS.md"
FUNCTIONS = PAGES / "FUNCTIONS.yaml"
ROUTES = PAGES / "tree-govuk" / "routes.yaml"
PAGE_TEST = PAGES / "test" / "govuk" / "ownership.test.ts"
FIXTURE = PAGES / "test" / "govuk" / "ownershipConduit.ts"
WORLD = PAGES / "test" / "govuk" / "ownershipWorld.json"
KEYBOARD_TEST = PAGES / "test" / "govuk" / "keyboard" / "ownership.spec.ts"
SCRIPTS_OFF_TEST = PAGES / "test" / "govuk" / "scripts-off" / "ownership.spec.ts"
PAGE_MODULE = PAGES / "server" / "ownership.ts"
WORDS = PAGES / "server" / "views" / "ownershipWords.ts"
PAGE_LIST = PAGES / "server" / "pageList.ts"
PLACE = react_record.path("src/ownership/OwnershipPlace.tsx")
SHARED = CORE / "packages" / "glass-shared" / "src"
SHARED_WORDS = SHARED / "ownership" / "words.ts"
SHARED_API = SHARED_WORDS.with_name("api.ts")
SHARED_INDEX = SHARED / "index.ts"
COMPUTE = CORE / "packages" / "schemas" / "compute.py"
DOMAIN = CORE / "packages" / "schemas" / "domain.py"
SEARCH = CORE / "services" / "api" / "search.py"

SECTION = "## Scenario OW"
ID = re.compile(r"^OW\d+$")
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(OW\d+): """)
PAGE_TEST_NAME = "ownership.test.ts"
PATH = "/cases/ownership"
EXPECTED_IDS = [f"OW{n}" for n in range(1, 22)]
ROW = "ownership"
ROW_NAME = "Ownership view: who owns or controls an entity, and its due diligence"
ROW_WHERE = "apps/workspace/src/ownership/"
MATRIX_ROW = "matrix-ownership"
MATRIX_NAME = "Matrix view"
MATRIX_WHERE = "apps/workspace/src/matrix/"

#: Each model the page reads, and the file it is defined in.
MODELS: dict[str, Path] = {
    "OwnershipView": COMPUTE,
    "OwnershipTrace": COMPUTE,
    "OwnerTrace": COMPUTE,
    "OwnershipPath": COMPUTE,
    "Node": DOMAIN,
    "Edge": DOMAIN,
    "KycStatus": DOMAIN,
    "KycDocument": DOMAIN,
    "RiskFactor": DOMAIN,
    "SuggestResponse": SEARCH,
}

#: Each closed field's allowed values: the page's list (in `ownershipWords.ts`), the model and the field whose `Literal` holds them.
VALUES: dict[str, tuple[str, str, Path]] = {
    "PATH_KINDS": ("OwnershipPath", "kind", COMPUTE),
    "KYC_STATUSES": ("KycStatus", "status", DOMAIN),
    "BANDS": ("KycStatus", "risk_band", DOMAIN),
    "DOCUMENT_STATES": ("KycDocument", "state", DOMAIN),
    "SOURCES": ("SuggestResponse", "source", SEARCH),
    "LIMITED_WHY": ("SuggestResponse", "limited_why", SEARCH),
}

#: What each behaviour of the page is, by id (the draft's table of cases, 1 to 17, and the duties beside them).
BRIEF: dict[str, tuple[str, ...]] = {
    "find by name": ("OW1",),
    "an organisation owned through a trust": ("OW2",),
    "a link with no stated percentage": ("OW3",),
    "a control link": ("OW4",),
    "a circle of cross-holdings": ("OW5",),
    "a party the reader may not see": ("OW6",),
    "the threshold": ("OW7",),
    "a threshold out of bounds": ("OW8",),
    "too complex": ("OW9",),
    "a person": ("OW10",),
    "due diligence": ("OW11",),
    "offered to whom": ("OW12",),
    "a target the reader cannot see": ("OW13",),
    "one render": ("OW14",),
    "the strict reader": ("OW15",),
    "the moved words": ("OW16",),
    "keyboard and scripts off": ("OW17",),
    "a failed read, an ended session": ("OW18",),
    "the field census": ("OW19",),
    "the trees, the lists and the words": ("OW20",),
    "each check red against the real page with one thing changed": ("OW21",),
}

#: The sentences the page takes from the React place or its client, each with the file it must still be in (I11: never written
#: again in other words). A sentence the place changes fails here until the page follows it.
WORKSPACE_WORDS: dict[str, Path] = {
    "Nothing by that name in this case.": PLACE,
    "The threshold is a percentage above 0 and at most 100.": PLACE,
    "Organisation, account or person": PLACE,
    "Beneficial owner at (%)": PLACE,
    "Trace again": PLACE,
    "Who stands behind": PLACE,
    "Beneficial owners at": PLACE,
    "or holds control, in what you can see.": PLACE,
    "A circle of cross-holdings:": PLACE,
    "traced once, not round and round.": PLACE,
    "Every owner and controller": PLACE,
    "Cumulative share": PLACE,
    ", possibly more": PLACE,
    "at least ": PLACE,
    " — control": PLACE,
    " — share unknown": PLACE,
    "none you can see": PLACE,
    "Verifying documents:": PLACE,
    "Due diligence: ": PLACE,
    "This structure is not traced: ": SHARED_API,
}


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
        sources=[SourceRef(document_id="doc-register", locator="p.1", excerpt_hash="a" * 64)],
        first_seen="2026-01-01T00:00:00Z",
    )


def _nodes(data: dict[str, Any]) -> list[Node]:
    unit = data["unit"]
    nodes = [
        Node(
            id=spec["id"],
            type=spec["type"],
            properties=spec["properties"],
            provenance=_provenance(),
            handling=_handling(unit, spec["classification"]),
            audit=_AUDIT_STUB,
        )
        for spec in data["nodes"]
    ]
    sprawl = data["sprawl"]
    nodes += [
        Node(
            id=f"n-sprawl-owner-{i:03d}",
            type="Person",
            properties={"given_names": "Owner", "family_name": f"Number {i}"},
            provenance=_provenance(),
            handling=_handling(unit, "OFFICIAL"),
            audit=_AUDIT_STUB,
        )
        for i in range(sprawl["owners"])
    ]
    return nodes


def _links(data: dict[str, Any]) -> list[Edge]:
    unit = data["unit"]
    links = [
        Edge(
            id=spec["id"],
            type=spec["type"],
            source=spec["source"],
            target=spec["target"],
            properties={} if spec.get("percent") is None else {"percent": spec["percent"]},
            provenance=_provenance(),
            handling=_handling(unit, spec["classification"]),
            audit=_AUDIT_STUB,
        )
        for spec in data["links"]
    ]
    sprawl = data["sprawl"]
    links += [
        Edge(
            id=f"l-sprawl-{i:03d}",
            type="BENEFICIAL_OWNER_OF",
            source=f"n-sprawl-owner-{i:03d}",
            target=sprawl["target"],
            properties={"percent": 0.1},
            provenance=_provenance(),
            handling=_handling(unit, "OFFICIAL"),
            audit=_AUDIT_STUB,
        )
        for i in range(sprawl["owners"])
    ]
    return links


#: The properties a suggestion matches on, as the graph's suggest reads a party's names (the ones the page's world sets).
_SUGGESTED = ("name", "given_names", "family_name", "account_number")


class _Graph:
    """The three reads the ownership, KYC and suggest routes make, over the world's graph. Each element is judged for the reader
    by the adapters' access predicate (`handling_readable`): a node or a link the reader may not read is not returned, and a link
    is returned only with both its ends readable, as the adapter's traversal returns one. Nothing else of `GraphPort` is here:
    a route that reached for more would fail, not be answered."""

    def __init__(self, data: dict[str, Any]) -> None:
        self.nodes = {n.id: n for n in _nodes(data)}
        self.links = _links(data)

    def _readable(self, principal: Principal, element: Node | Edge) -> bool:
        return handling_readable(_SCHEME, principal, element.handling)

    async def get_node(self, node_id: str, principal: Principal, *, include_superseded: bool = False) -> Node | None:
        node = self.nodes.get(node_id)
        return node if node is not None and self._readable(principal, node) else None

    async def expand(self, req: ExpandRequest, principal: Principal) -> Subgraph:
        assert req.depth == 1, "the routes this world serves expand one layer at a time"
        seeds = set(req.node_ids)
        nodes: dict[str, Node] = {}
        edges: list[Edge] = []
        for link in self.links:
            if req.edge_types is not None and link.type not in req.edge_types:
                continue
            ends = []
            if req.direction in ("in", "both") and link.target in seeds:
                ends.append(link.source)
            if req.direction in ("out", "both") and link.source in seeds:
                ends.append(link.target)
            if not ends or not self._readable(principal, link):
                continue
            source, target = self.nodes.get(link.source), self.nodes.get(link.target)
            if source is None or target is None or not self._readable(principal, source) or not self._readable(principal, target):
                continue
            edges.append(link)
            for end in ends:
                nodes.setdefault(end, self.nodes[end])
        return Subgraph(nodes=list(nodes.values()), edges=edges)

    async def suggest_nodes(self, prefix: str, principal: Principal, *, limit: int = 10, options: Any = None) -> NodeSuggestions:
        assert options is not None and options.mode == "contains" and options.ignore_case, "the page asks contains, ignoring case"
        wanted = prefix.lower()
        found = [
            n
            for n in self.nodes.values()
            if (options.types is None or n.type in options.types)
            and self._readable(principal, n)
            and any(isinstance(n.properties.get(k), str) and wanted in str(n.properties[k]).lower() for k in _SUGGESTED)
        ]
        return NodeSuggestions(nodes=found[:limit], more=len(found) > limit)


class _Investigations:
    """The case's gate as the real store applies it: another unit, no level and no such case are one `NotFound`, a level too
    low is `Insufficient` (`PostgresInvestigationStore.get_authorized`)."""

    def __init__(self, data: dict[str, Any], held: str | None, unit: str) -> None:
        self.data, self.held, self.unit = data, held, unit

    async def get_authorized(self, investigation_id: str, principal: Principal, *, need: AccessLevel) -> Investigation:
        if investigation_id != self.data["case_id"] or principal.org_unit != self.unit or self.held is None:
            raise InvestigationNotFoundError(investigation_id)
        if AccessLevel(self.held).rank < need.rank:
            raise InsufficientAccessError(f"{need.value} needed")
        return Investigation(
            id=investigation_id,
            name="Harbour watch",
            created_at="2026-08-01T09:00:00Z",
            created_by="acct-analyst",
            owning_unit=self.unit,
        )


class _Audit:
    async def record(self, **kwargs: object) -> None:
        return None


def _compute() -> Any:
    from adapters.compute_rustworkx.adapter import ComputeRustworkxAdapter

    return ComputeRustworkxAdapter()


def real_call(data: dict[str, Any], key: str, method: str, path: str, *, params: dict[str, Any] | None = None, body: Any = None) -> tuple[int, Any]:
    """What the real app answers the reader `key` for `method path`: the route's right, the case's gate, its reads over the world's
    graph, its exception handlers and its serialisation."""
    who = data["readers"][key]
    principal = Principal(id=who["id"], clearance=who["clearance"], org_unit=who["unit"], roles=who["roles"])
    graph = _Graph(data)
    compute = _compute()
    overrides: dict[Callable[..., Any], Callable[[], Any]] = {
        conduit.get_principal: lambda: principal,
        conduit.get_investigations: lambda: _Investigations(data, who["level"], data["unit"]),
        conduit.get_audit: lambda: _Audit(),
        conduit.get_graph: lambda: graph,
        conduit.get_compute: lambda: compute,
        conduit.get_search_index: lambda: None,
    }
    before = dict(conduit.app.dependency_overrides)
    conduit.app.dependency_overrides.update(overrides)
    try:
        client = TestClient(conduit.app, raise_server_exceptions=False)
        response = client.request(method, path, params=params, json=body)
    finally:
        conduit.app.dependency_overrides.clear()
        conduit.app.dependency_overrides.update(before)
    try:
        return response.status_code, response.json()
    except ValueError:
        return response.status_code, response.text


def _case(data: dict[str, Any], case: str | None = None) -> str:
    return f"/v1/investigations/{case or data['case_id']}"


def trace_key(node: str, threshold: float) -> str:
    return f"{node}|{threshold:g}"


def real_answers(data: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """`{"case": {"analyst": body}, "traces": {"node|threshold": body}, "kyc": {node: body}, "suggest": {query: body}}`: what the
    routes send the analyst."""
    out: dict[str, dict[str, Any]] = {"case": {}, "traces": {}, "kyc": {}, "suggest": {}}
    # The case's own read, which the find form asks for its gate alone.
    status, body = real_call(data, "analyst", "GET", _case(data))
    assert status == 200, (status, body)
    out["case"]["analyst"] = body
    for node, threshold in data["asked"]["traces"]:
        status, body = real_call(data, "analyst", "GET", f"{_case(data)}/ownership/{node}", params={"threshold": threshold})
        assert status == 200, (node, threshold, status, body)
        out["traces"][trace_key(node, threshold)] = body
    for node in data["asked"]["kyc"]:
        status, body = real_call(data, "analyst", "GET", f"{_case(data)}/kyc/{node}")
        assert status == 200, (node, status, body)
        out["kyc"][node] = body
    for query in data["asked"]["suggest"]:
        status, body = real_call(data, "analyst", "POST", f"{_case(data)}/suggest", body={"query": query, **data["suggest_body"]})
        assert status == 200, (query, status, body)
        out["suggest"][query] = body
    return out


#: Each refusal the fixture models, by route, in the routes' order (the right, the case's gate, then the route's own): the reader,
#: the case (None: the world's) and the node (for a trace or a KYC read), the threshold (a trace's), or the query (a suggestion's).
TRACE_REFUSED: dict[str, tuple[str, str | None, str, float]] = {
    "no_right": ("no-right", None, "n-halcyon", 25),
    "no_right_no_case": ("no-right", "c-no-such-case", "n-halcyon", 25),
    "engineer": ("engineer", None, "n-halcyon", 25),
    "unshared": ("unshared", None, "n-halcyon", 25),
    "elsewhere": ("elsewhere", None, "n-halcyon", 25),
    "no_case": ("analyst", "c-no-such-case", "n-halcyon", 25),
    "hidden": ("analyst", None, "n-sealed", 25),
    "missing": ("analyst", None, "n-no-such-node", 25),
    "too_complex": ("analyst", None, "n-sprawl", 25),
    "threshold_zero": ("analyst", None, "n-halcyon", 0),
    # The right before the query's own validation: a threshold out of bounds asked without the right is the right's 403.
    "no_right_threshold_zero": ("no-right", None, "n-halcyon", 0),
    "threshold_over": ("analyst", None, "n-halcyon", 150),
}
KYC_REFUSED: dict[str, tuple[str, str | None, str]] = {
    "no_right": ("no-right", None, "n-halcyon"),
    "no_right_no_case": ("no-right", "c-no-such-case", "n-halcyon"),
    "engineer": ("engineer", None, "n-halcyon"),
    "unshared": ("unshared", None, "n-halcyon"),
    "elsewhere": ("elsewhere", None, "n-halcyon"),
    "no_case": ("analyst", "c-no-such-case", "n-halcyon"),
    "hidden": ("analyst", None, "n-sealed"),
    "missing": ("analyst", None, "n-no-such-node"),
    "not_applicable": ("analyst", None, "n-account"),
    # An organisation's assessment traces its owners (`kyc.assess`, the beneficial owners' listings): too large, it is the trace's 409.
    "too_complex": ("analyst", None, "n-sprawl"),
}
CASE_REFUSED: dict[str, tuple[str, str | None]] = {
    "unshared": ("unshared", None),
    "elsewhere": ("elsewhere", None),
    "no_case": ("analyst", "c-no-such-case"),
}
SUGGEST_REFUSED: dict[str, tuple[str, str | None, str]] = {
    "no_right": ("no-right", None, "Aegean"),
    "no_right_no_case": ("no-right", "c-no-such-case", "Aegean"),
    "unshared": ("unshared", None, "Aegean"),
    "elsewhere": ("elsewhere", None, "Aegean"),
    "no_case": ("analyst", "c-no-such-case", "Aegean"),
    "too_short": ("analyst", None, "A"),
}


def real_refusals(data: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """`{route: {refusal: {status, body}}}`: what the real routes answer each refused read."""
    out: dict[str, dict[str, Any]] = {"case": {}, "trace": {}, "kyc": {}, "suggest": {}}
    for name, (key, case) in CASE_REFUSED.items():
        status, body = real_call(data, key, "GET", _case(data, case))
        out["case"][name] = {"status": status, "body": body}
    for name, (key, case, node, threshold) in TRACE_REFUSED.items():
        status, body = real_call(data, key, "GET", f"{_case(data, case)}/ownership/{node}", params={"threshold": threshold})
        out["trace"][name] = {"status": status, "body": body}
    for name, (key, case, node) in KYC_REFUSED.items():
        status, body = real_call(data, key, "GET", f"{_case(data, case)}/kyc/{node}")
        out["kyc"][name] = {"status": status, "body": body}
    for name, (key, case, query) in SUGGEST_REFUSED.items():
        status, body = real_call(data, key, "POST", f"{_case(data, case)}/suggest", body={"query": query, **data["suggest_body"]})
        out["suggest"][name] = {"status": status, "body": body}
    return out


#: The rights the page and the routes ask about: the fixture's `ROLE_RIGHTS` holds these of each role, as `rights_for` gives them.
ASKED_RIGHTS = {"investigate", "trace_ownership"}


def _undated(body: Any) -> Any:
    """A KYC body with its `assessed_on` taken out: the real route writes today's date, the world the day it was made."""
    return {k: v for k, v in body.items() if k != "assessed_on"} if isinstance(body, dict) else body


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
            sent = held.get(kind, {}).get(key)
            if kind == "kyc":
                if sent is None or _undated(sent) != _undated(body) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(sent.get("assessed_on"))):
                    found.append(f"the fixture's {kind} answer for {key} is not the route's")
            elif sent != body:
                found.append(f"the fixture's {kind} answer for {key} is not the route's")
        for key in sorted(set(held.get(kind, {})) - set(answers)):
            found.append(f"the fixture holds a {kind} answer for {key} that no real read was asked for")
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
        if not line.startswith("| OW"):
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
                        k.arg == "exclude" and isinstance(k.value, ast.Constant) and k.value.value is True for k in value.keywords
                    ):
                        excluded.add(item.target.id)
            return fields, excluded
    return None


def literal_values(source: str, model: str, field: str) -> list[str] | None:
    """The string values of the `Literal[...]` in `model.field`'s annotation (beside a `None`, if any)."""
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.ClassDef) and node.name == model:
            for item in node.body:
                if isinstance(item, ast.AnnAssign) and isinstance(item.target, ast.Name) and item.target.id == field:
                    for sub in ast.walk(item.annotation):
                        if isinstance(sub, ast.Subscript) and isinstance(sub.value, ast.Name) and sub.value.id == "Literal":
                            return [c.value for c in ast.walk(sub.slice) if isinstance(c, ast.Constant) and isinstance(c.value, str)]
    return None


CENSUS_LINE = re.compile(r"^\s*(\w+): \{ drawn: \[([^\]]*)\], checked: \[([^\]]*)\], left: \[([^\]]*)\] \},?$", re.MULTILINE)


def names(listed: str) -> list[str]:
    return re.findall(r'"([^"]+)"', listed)


def census_of(words: str) -> dict[str, tuple[list[str], list[str], list[str]]]:
    """`{model: (drawn, checked, left out)}` as the page's words module declares them (`CENSUS` in `ownershipWords.ts`)."""
    block = re.search(r"export const CENSUS = \{(.*?)\n\} as const;", words, flags=re.DOTALL)
    if block is None:
        return {}
    return {m.group(1): (names(m.group(2)), names(m.group(3)), names(m.group(4))) for m in CENSUS_LINE.finditer(block.group(1))}


def sentence_of(section: str, head: str) -> dict[str, list[str]]:
    """`{model: [field, ...]}` from one of the scenario's census paragraphs: each `Of `Model`:` part, its backticked fields."""
    para = next((p for p in section.split("\n\n") if p.startswith(head)), "")
    para = para.split("Every other field")[0]
    out: dict[str, list[str]] = {}
    for part in re.split(r"(?=Of `)", para):
        found = re.match(r"Of `(\w+)`: (.*)", part, flags=re.DOTALL)
        if found:
            body = re.sub(r"\([^)]*\)", "", found.group(2))
            out[found.group(1)] = re.findall(r"`(\w+)`", body)
    return out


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
        "place": read(PLACE),
        "shared_words": read(SHARED_WORDS),
        "shared_index": read(SHARED_INDEX),
        "workspace": {path: read(path) for path in set(WORKSPACE_WORDS.values())},
        "models": {name: read(path) for name, path in MODELS.items()},
        "value_sources": {path: read(path) for _, _, path in VALUES.values()},
        "world": world(),
    }


# ---------------------------------------------------------------------------------------------------- the checks


def scenario_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    section = section_of(data["spec_08"])
    if not section:
        return [f"spec/08 has no section headed {SECTION!r}"]
    rows = rows_of(section)
    if not rows:
        return ["the scenario OW section has no table row"]
    for row_id, cells in rows.items():
        if not ID.match(row_id):
            found.append(f"{row_id} is not an id of the form OW<number>")
        behaviour, read_from, page_test, tree = cells
        if not behaviour:
            found.append(f"{row_id} says no behaviour")
        if tree != "GOV.UK":
            found.append(f"{row_id} runs on {tree!r}: the Ownership page is the GOV.UK tree's")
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
    for label, text in (
        ("what the page is", "**What the page is.**"),
        ("who may see it", "**Who may see it.**"),
        ("scripts off", "**Works with scripts off.**"),
        ("what it leaves out", "**Left out, by field name.**"),
        ("what it only checks", "**Checked, not drawn.**"),
        ("the refusal", "**the same 404 page, words and status, as a path nothing serves**"),
        ("read-only", "**Nothing it shows is written to the graph.**"),
        ("the canvas action's absence", "*Show the structure on the canvas* is not on this page"),
        ("the Default tree", "answers `/cases/ownership` as a path nothing serves"),
        ("the filtering rule", "filters nothing after an answer comes"),
        ("rule 2", "never a first part of the structure"),
        ("the right", "`trace_ownership`"),
        ("the merge", "WS4b"),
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
    if ids != ["C5", *EXPECTED_IDS] or ids[1:] != list(rows_of(section_of(data["spec_08"]))):
        found.append(f"the {ROW} row's scenario is {row['scenario']!r}, not C5 and the section's ids")
    if row["route"] != "":
        found.append(f"the {ROW} row has the route {row['route']!r}: the function is not complete (the canvas action is GG2f's), so its route stays empty")
    if row["status"] != "planned":
        found.append(f"the {ROW} row's status is {row['status']!r}, not planned")
    if row["name"] != ROW_NAME or row["where"] != ROW_WHERE:
        found.append(f"the {ROW} row's name or where is not the Ownership view's")
    matrix = rows.get(MATRIX_ROW)
    if matrix is None:
        found.append(f"the {MATRIX_ROW} row is missing: it stays, narrowed to the Matrix (GG2d's)")
    elif matrix["name"] != MATRIX_NAME or matrix["where"] != MATRIX_WHERE:
        found.append(f"the {MATRIX_ROW} row is not narrowed to the Matrix: {matrix['name']!r}, {matrix['where']!r}")
    # Which other rows carry a route is each of those pages' own scenario test's to say (main's convention since RULES1: pinning the
    # whole list broke this file each time another page's function closed or opened); what holds for every row is that Help keeps its.
    if "/help" not in {r["route"] for r in data["functions"] if r.get("route")}:
        found.append("no row has the route /help")
    return found


def route_problems(data: dict[str, Any]) -> list[str]:
    # The page's own path is in the tree's route list, once (`test_route_pins.py`: no page pins the whole list).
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
    if "canvas" in re.sub(r"/\*[\s\S]*?\*/|//.*", "", text):
        found.append("the page module asks the canvas route: *Show the structure on the canvas* is GG2f's")
    if not re.search(r"\bownershipPage\b", data["page_list"]):
        found.append("the one table of pages (pageList.ts) does not hold the Ownership page")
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


def values_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for listed, (model, field, path) in VALUES.items():
        page = re.search(rf"export const {listed}(?::[^=]*)? = \[([^\]]*)\]", data["words"])
        if page is None:
            found.append(f"ownershipWords.ts declares no {listed} list")
            continue
        values = literal_values(data["value_sources"][path], model, field)
        if values is None:
            found.append(f"{model}.{field} has no Literal in {path.name}")
        elif sorted(names(page.group(1))) != sorted(values):
            found.append(f"the page's {listed} are {names(page.group(1))}, but {model}.{field} holds {values}")
    return found


MOVED = ("describeChain", "ownerNotes")


def move_problems(data: dict[str, Any]) -> list[str]:
    """`describeChain` and `ownerNotes` are the package's alone (the brief's question 6, I11): defined there, exported by its index,
    imported from it by the React place and by the page's words, and written again in neither."""
    found: list[str] = []
    for name in MOVED:
        if not re.search(rf"^export function {name}\(", data["shared_words"], flags=re.MULTILINE):
            found.append(f"packages/glass-shared/src/ownership/words.ts does not define {name}")
        if re.search(rf"function {name}\(", data["place"]):
            found.append(f"the React place still defines {name}: it is the package's")
        if re.search(rf"function {name}\(", data["words"]):
            found.append(f"the page's words define {name} again: it is the package's")
        imports = re.findall(r'import \{([^}]*)\} from "@ospreyflow/glass-shared";', data["place"])
        if not any(re.search(rf"\b{name}\b", line) for line in imports):
            found.append(f"the React place does not import {name} from the package")
        page_imports = re.findall(r'import \{([^}]*)\} from "@ospreyflow/glass-shared";', data["words"])
        if not any(re.search(rf"\b{name}\b", line) for line in page_imports):
            found.append(f"the page's words do not import {name} from the package")
    if 'export * from "./ownership/words";' not in data["shared_index"]:
        found.append("the package's index does not export ownership/words")
    return found


def workspace_words_problems(data: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for words, path in WORKSPACE_WORDS.items():
        if words not in data["workspace"][path]:
            found.append(f"{path.name} no longer holds {words!r}: the page's sentence is not the workspace's")
        if words not in data["words"]:
            found.append(f"the page's words do not hold the workspace's {words!r}")
    return found


#: The React client's suggestion body, as `findEntities` writes it (`packages/glass-shared/src/ownership/api.ts`).
REACT_BODY = re.compile(r"JSON\.stringify\(\{ query, limit: (\d+), mode: \"(\w+)\", types: \[([^\]]*)\], ignore_case: (true|false) \}\)")


def suggest_body_problems(data: dict[str, Any]) -> list[str]:
    """The find sends the React place's body: the world's `suggest_body` (which the fixture accepts alone, and the page test holds the
    page's `suggestBody` to) is `findEntities`' own."""
    found = REACT_BODY.search(data["workspace"][SHARED_API])
    if found is None:
        return ["findEntities no longer writes its body as the page's check reads it"]
    react = {"limit": int(found.group(1)), "mode": found.group(2), "types": names(found.group(3)), "ignore_case": found.group(4) == "true"}
    return [] if data["world"]["suggest_body"] == react else [f"the world's suggestion body is {data['world']['suggest_body']}, the React client's {react}"]


CHECKS = (
    suggest_body_problems,
    scenario_problems,
    prose_problems,
    citation_problems,
    function_problems,
    route_problems,
    module_problems,
    census_problems,
    values_problems,
    move_problems,
    workspace_words_problems,
)


# ---------------------------------------------------------------------------------------------------- the real inputs


def test_the_real_inputs_have_no_problem() -> None:
    data = inputs()
    for check in CHECKS:
        assert check(data) == [], check.__name__


def test_every_scenario_has_a_page_test_and_back() -> None:
    assert scenario_problems(inputs()) == []
    assert KEYBOARD_TEST.is_file(), "OW17 names keyboard/ownership.spec.ts, which is not a file"
    assert SCRIPTS_OFF_TEST.is_file(), "OW17 names scripts-off/ownership.spec.ts, which is not a file"
    section = section_of(read(SPEC_08))
    for name in ("keyboard/ownership.spec.ts", "scripts-off/ownership.spec.ts", "test_govuk_ownership_scenario.py", "OwnershipPlace.test.tsx"):
        assert name in section, name


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(inputs()) == []


def test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off() -> None:
    assert prose_problems(inputs()) == []


def test_the_ownership_row_carries_the_scenario_and_the_matrix_row_is_narrowed() -> None:
    assert function_problems(inputs()) == []


def test_the_route_list_holds_the_page_s_path_once() -> None:
    assert route_problems(inputs()) == []


def test_the_page_module_is_the_ownership_rows_at_its_path() -> None:
    assert module_problems(inputs()) == []


def test_the_field_census_is_the_models_fields() -> None:
    assert census_problems(inputs()) == []


def test_the_page_allows_exactly_the_models_values() -> None:
    assert values_problems(inputs()) == []


def test_the_moved_words_are_the_package_s_alone() -> None:
    assert move_problems(inputs()) == []


def test_the_page_s_workspace_words_are_the_workspace_s() -> None:
    assert workspace_words_problems(inputs()) == []


def test_the_find_sends_the_react_place_s_body() -> None:
    assert suggest_body_problems(inputs()) == []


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
    """Rule 3, as the routes apply it: the party above the analyst's clearance is in no answer they are sent (no node, no link, no
    owner, no suggestion), while a reader cleared for it is sent it, so the world exercises the filter rather than lacking the party."""
    data, real, _ = routes_run
    hidden = {"n-sealed", "l-sealed-halcyon", "n-hidden-org"}
    assert not hidden & set(re.findall(r'"([nl]-[\w-]+)"', json.dumps(real))), "a hidden party reached the analyst"
    cleared = copy.deepcopy(data)
    cleared["readers"]["analyst"]["clearance"] = "SECRET"
    status, body = real_call(cleared, "analyst", "GET", f"{_case(cleared)}/ownership/n-halcyon", params={"threshold": 25})
    assert status == 200 and "n-sealed" in {o["node_id"] for o in body["trace"]["owners"]}, "the world's hidden party is not in the structure"
    status, body = real_call(cleared, "analyst", "POST", f"{_case(cleared)}/suggest", body={"query": "Aegean", **cleared["suggest_body"]})
    assert status == 200 and "n-hidden-org" in {n["id"] for n in body["nodes"]}, "the world's hidden suggestion is not in the graph"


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
    """A change inside Scenario OW's own section: other scenarios carry some of the same sentences."""

    def plant(data: dict[str, Any]) -> None:
        section = section_of(data["spec_08"])
        assert old in section, f"the plant's anchor {old!r} is not in Scenario OW"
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


def _workspace(path: Path, old: str, new: str) -> Callable[[dict[str, Any]], None]:
    def plant(data: dict[str, Any]) -> None:
        assert old in data["workspace"][path], f"the plant's anchor {old!r} is not in {path.name}"
        data["workspace"][path] = data["workspace"][path].replace(old, new, 1)

    return plant


PLANTS: list[tuple[str, Callable[[dict[str, Any]], None], Callable[[dict[str, Any]], list[str]], str]] = [
    ("a scenario row removed", _without_row("OW9"), scenario_problems, "no scenario OW9"),
    ("a page test case with no scenario row", _without_row("OW21"), scenario_problems, "titled OW21"),
    ("a row run on the other tree", _tree_of_row("OW3", "Default"), scenario_problems, "OW3 runs on"),
    ("a case retitled so the page test names no OW4", _replace("page_test", 'it("OW4: ', 'it("OW44: '), scenario_problems, "titled OW4"),
    ("the refusal sentence left out", _in_section("**the same 404 page, words and status, as a path nothing serves**", "a refusal"), prose_problems, "the refusal"),
    ("scripts off left out", _in_section("**Works with scripts off.**", "**Works.**"), prose_problems, "scripts off"),
    ("the read-only sentence left out", _in_section("**Nothing it shows is written to the graph.**", "Nothing is written."), prose_problems, "read-only"),
    ("words a source does not hold", _in_section('`services/api/ownership.py` "the structure is "', '`services/api/ownership.py` "the structure is partly "'), citation_problems, "does not hold"),
    ("a path that is not a file", _in_section('`services/api/ownership.py` "the structure is "', '`services/api/owners.py` "the structure is "'), citation_problems, "which is not a file"),
    ("the row without its scenario", _row(ROW, scenario="C5"), function_problems, "scenario"),
    ("the row routed while incomplete", _row(ROW, route=PATH), function_problems, "stays empty"),
    ("the matrix row not narrowed", _row(MATRIX_ROW, name="Matrix and Ownership views"), function_problems, "not narrowed"),
    ("the matrix row gone", lambda d: d.update(functions=[r for r in d["functions"] if r["id"] != MATRIX_ROW]), function_problems, "is missing"),
    ("the page's path listed twice", lambda d: d["routes"].append(PATH), route_problems, "not once"),
    ("the page's path left out of the list", lambda d: d["routes"].remove(PATH), route_problems, "not once"),
    ("the page at another path", _replace("page_module", f'path: "{PATH}"', 'path: "/ownership"'), module_problems, "its path"),
    ("the page for both trees", _replace("page_module", 'trees: ["govuk"]', 'trees: ["default", "govuk"]'), module_problems, "GOV.UK tree alone"),
    ("the page answering POST", _replace("page_module", 'methods: ["GET"]', 'methods: ["GET", "POST"]'), module_problems, "GET alone"),
    ("the page under the matrix row", _replace("page_module", f'id: "{ROW}"', f'id: "{MATRIX_ROW}"'), module_problems, "its id"),
    ("the page left out of the table of pages", lambda d: d.update(page_list=d["page_list"].replace("ownershipPage", "somethingElse")), module_problems, "does not hold the Ownership page"),
    ("a field added to an owner's trace", _model("OwnerTrace", "    controls: bool = False\n", "    controls: bool = False\n    nominee: bool = False\n"), census_problems, "OwnerTrace.nominee is neither"),
    ("a field added to a document", _model("KycDocument", '    expires_on: date | None = None\n    state: Literal["valid", "expired", "fraudulent"]', '    expires_on: date | None = None\n    issuer: str | None = None\n    state: Literal["valid", "expired", "fraudulent"]'), census_problems, "KycDocument.issuer is neither"),
    ("a census name for no field", _replace("words", 'RiskFactor: { drawn: ["weight", "words"], checked: [], left: ["factor"] }', 'RiskFactor: { drawn: ["weight", "words"], checked: [], left: ["factor", "source"] }'), census_problems, "RiskFactor.source, which the model does not have"),
    ("a left-out field dropped from the scenario's sentence", _in_section("Of `RiskFactor`: `factor`", "Of `RiskFactor`: "), census_problems, "left-out sentence names"),
    ("a checked field dropped from the scenario's sentence", _in_section("Of `OwnershipTrace`: `target`", "Of `OwnershipTrace`: "), census_problems, "checked sentence names"),
    ("a field both drawn and left out", _replace("words", 'left: ["factor"] }', 'left: ["factor", "words"] }'), census_problems, "in two of its lists"),
    ("a field taken off the wire that the reader still requires", _model("KycStatus", "    risk_score: int = 0\n", "    risk_score: int = Field(default=0, exclude=True)\n"), census_problems, "never on the wire"),
    ("a path kind added to the model", _source(COMPUTE, 'kind: Literal["ownership", "unknown", "control"]', 'kind: Literal["ownership", "unknown", "control", "nominee"]'), values_problems, "OwnershipPath.kind holds"),
    ("a band dropped from the page", _replace("words", 'export const BANDS = ["low", "medium", "high"] as const;', 'export const BANDS = ["low", "high"] as const;'), values_problems, "the page's BANDS"),
    ("describeChain written again in the place", _replace("place", "import { useState }", "export function describeChain(a: string[]) { return a.join(); }\nimport { useState }"), move_problems, "still defines describeChain"),
    ("ownerNotes left out of the package", _replace("shared_words", "export function ownerNotes(", "function ownerNotes("), move_problems, "does not define ownerNotes"),
    ("the index without the words", _replace("shared_index", 'export * from "./ownership/words";', ""), move_problems, "does not export ownership/words"),
    ("the page asking the canvas's write", _replace("page_module", 'path: v1("investigations", caseId, "ownership", node)', 'path: v1("investigations", caseId, "ownership", node, "canvas")'), module_problems, "asks the canvas route"),
    ("the React client's body changed", _workspace(SHARED_API, 'limit: 10, mode: "contains"', 'limit: 25, mode: "contains"'), suggest_body_problems, "the React client's"),
    ("the world's body not the React client's", lambda d: d["world"]["suggest_body"].update(ignore_case=False), suggest_body_problems, "the world's suggestion body"),
    ("a workspace sentence changed", _workspace(PLACE, "Nothing by that name in this case.", "No match in this case."), workspace_words_problems, "no longer holds"),
    ("the page's own words for a workspace sentence", _replace("words", "traced once, not round and round.", "traced only once."), workspace_words_problems, "do not hold the workspace's"),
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


def _drop_owner(data: dict[str, Any]) -> None:
    data["answers"]["traces"]["n-halcyon|25"]["trace"]["owners"].pop()


def _hidden_owner(data: dict[str, Any]) -> None:
    """The fixture sends a party the route hides: the shape a fixture that forgot the filter would send."""
    trace = data["answers"]["traces"]["n-halcyon|25"]
    trace["trace"]["owners"].append({**trace["trace"]["owners"][0], "node_id": "n-sealed", "paths": [{"link_ids": ["l-sealed-halcyon"], "kind": "ownership", "share": 5.0}]})


def _soft_refusal(data: dict[str, Any]) -> None:
    data["refusals"]["trace"]["engineer"] = {"status": 200, "body": data["answers"]["traces"]["n-halcyon|25"]}


def _order(data: dict[str, Any]) -> None:
    """The case's gate before the right: a reader without the right is told the case is not there."""
    data["refusals"]["kyc"]["no_right_no_case"] = data["refusals"]["kyc"]["no_case"]


def _kyc_other(data: dict[str, Any]) -> None:
    data["answers"]["kyc"]["n-halcyon"]["risk_band"] = "high"


WORLD_PLANTS: list[tuple[str, Callable[[dict[str, Any]], None], str]] = [
    ("an owner dropped from the fixture's trace", _drop_owner, "answer for n-halcyon|25"),
    ("a hidden party in the fixture's trace", _hidden_owner, "answer for n-halcyon|25"),
    ("the engineer granted the trace", _soft_refusal, "refusal engineer of trace"),
    ("the case's gate before the right", _order, "refusal no_right_no_case of kyc"),
    ("a band the route does not send", _kyc_other, "kyc answer for n-halcyon"),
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
    anchor = 'data_engineer: ["investigate"]'
    assert anchor in fixture
    found = fixture_problems(data, fixture.replace(anchor, 'data_engineer: ["investigate", "trace_ownership"]'), real, refused)
    assert any("data_engineer" in message for message in found), found

