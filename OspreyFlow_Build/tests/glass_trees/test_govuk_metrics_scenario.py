"""Scenario MT: metrics on the case's live graph page (slice GG4i2; ADR-029, ADR-139 decisions 6 and 7 and Amendment 2; ADR-152
decisions 1, 5, 6, 9 and 12; the owner's standing (a) on GG4i2's brief, and his word of 29 November 2026 that a part drawing on the
live graph merges after WS4b).

The React-first proof is the metrics panel (`apps/workspace/src/metrics/MetricsPanel.tsx`): the page's panel offers what the React
panel's ranking offers, rows named as the canvas names them, and the strength legend in the words the React legend says, which moved to
the shared package (`packages/glass-shared/src/strength/words.ts`). The page's proofs are the pages' Vitest file
(`apps/pages/test/govuk/live-metrics.test.ts`), its browser cases (`live-metrics.spec.ts`, `keyboard/live-metrics.spec.ts`,
`scripts-off/live-metrics.spec.ts`) and the shared ranking's tests (`packages/glass-shared/src/metrics/ranking.test.ts`); this file holds
the rest in step:

* a row with no case titled by its id in a file it names, or such a case with no row  -> `test_every_row_has_its_cases_and_back`
* a row whose cited words are not in the file it cites                               -> `test_every_row_cites_words_that_are_in_the_source`
* a scenario that does not say what the panel shows, who may see it, what it does
  with scripts off, that a job's result is the owner's, or that its merge waits     -> `test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off`
* a `METRICS_PANEL_ACTIONS` id offered with no keyboard case, or neither offered
  nor named as GG4i4's                                                              -> `test_the_offered_keyboard_ids_are_the_registry_s`
* the parity file written by this part (it is the owner's), or the proposed line
  not left beside the report                                                         -> `test_the_parity_line_is_left_to_the_owner`
* the strength words written again in the workspace, or not the package's            -> `test_the_moved_words_are_the_package_s_alone`
* the fixture Conduit's answers and refusals not the real routes'                    -> `test_mt17_the_world_s_answers_are_the_real_routes`,
                                                                                        `test_mt17_the_world_s_refusals_are_the_real_routes`
* A12 and A8 not holding over the real answers                                        -> `test_mt20_a12_...`, `test_mt21_a8_...`

**The real routes, in process.** `POST .../compute/{metric}`, `POST .../connection-strength`, `POST .../rarity` and
`GET /v1/me/rights` are run through the real app (`services/api/app.py`: each route's right, the case's Viewer gate, the route's own
body and path checks, its exception handlers and its serialisation) over the world in `apps/pages/test/govuk/metricsWorld.json`, with
the real compute adapter (`ComputeRustworkxAdapter`), the real narrowing (`narrow_to_visible`, through the stand-in graph's `expand`),
the real working set service over the working set's in-memory store, the real shipped strength defaults and the real resolution of the
case's influencers and composition (`InfluencerStore.active_for_case` and `settings_for_case`, over a stand-in of its two Postgres reads).
The graph is a small stand-in (`_Graph`) that judges each element for the reader with the adapters' own predicate (`handling_readable`)
and answers `expand`, `connection_strengths` (each link's world `strength`, unchanged by the influencers) and `shared_attribute_rarity`
(each readable node's world `rarity`). **What this stand-in cannot prove** is ArcadeDB's own arithmetic for strength and rarity: that is
the graph port's conformance suite's. The world's `answers` and `refusals` must equal what those routes answer, so the fixture Conduit
(`apps/pages/test/govuk/metricsConduit.ts`), which sends them, hides and refuses as the routes do; the pages' Vitest file holds the fixture
to the world's refusals, each asked as it was asked here.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It reads named files only, by path, and plants every fault in an
in-memory copy of what it read; it never writes into the repository. It imports the real app.
"""

# The planted lines below are the real call-site shapes, kept on one line as the code writes them (rule 15).
# ruff: noqa: E501

from __future__ import annotations

import asyncio
import copy
import json
import re
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from services.api import app as conduit
from services.api.investigations import (
    AccessLevel,
    InsufficientAccessError,
    Investigation,
    InvestigationNotFoundError,
)
from services.api.rule_evaluation import handling_readable
from services.api.strength_influencers import CaseOverride, InfluencerStore
from services.api.working_set.service import WorkingSetService

from adapters.compute_rustworkx.adapter import ComputeRustworkxAdapter
from ontology.handling import load_uk_le_scheme
from ontology.influencers import load_strength_defaults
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
from schemas.strength import CaseInfluencersInput, LinkStrength, RarityResult
from tests.services.api.working_set.fakes import FakeWorkingSetStore
from tests import react_record

BUILD = Path(__file__).resolve().parents[2]
ROOT = BUILD.parent
CORE = ROOT / "OspreyFlow_Core"
PAGES = CORE / "apps" / "pages"
SPEC_08 = BUILD / "spec" / "08_ACCEPTANCE_SCENARIOS.md"
WORLD = PAGES / "test" / "govuk" / "metricsWorld.json"
PAGE_TEST = PAGES / "test" / "govuk" / "live-metrics.test.ts"
BROWSER_TEST = PAGES / "test" / "govuk" / "live-metrics.spec.ts"
KEYBOARD_TEST = PAGES / "test" / "govuk" / "keyboard" / "live-metrics.spec.ts"
SCRIPTS_OFF_TEST = PAGES / "test" / "govuk" / "scripts-off" / "live-metrics.spec.ts"
MODULE = PAGES / "modules" / "graph" / "liveMetrics.ts"
PARITY = PAGES / "PARITY_EXCEPTIONS.yaml"
PARITY_DIFF = BUILD / "process" / "lanes" / "v062" / "away" / "GG4i2_PARITY_EXCEPTIONS.diff"
SHARED = CORE / "packages" / "glass-shared" / "src"
RANKING_TEST = SHARED / "metrics" / "ranking.test.ts"
SHARED_WORDS = SHARED / "strength" / "words.ts"
SHARED_INDEX = SHARED / "index.ts"
REGISTRY = CORE / "packages" / "glass-shared" / "src" / "keyboard" / "actionRegistry.ts"
OLD_WORDS = CORE / "apps" / "workspace" / "src" / "strength" / "words.ts"
WORDS_IMPORTERS = [
    CORE / "apps" / "workspace" / "src" / part
    for part in ("canvas/CanvasLegend.tsx", "metrics/MetricsPanel.tsx", "inspector/StrengthExplained.tsx", "strength/StrengthPanel.tsx")
]

SECTION = "## Scenario MT"
ID = re.compile(r"^MT\d+$")
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(MT\d+)[:a-z]""")
PY_TITLE = re.compile(r"^def test_(mt\d+)_", re.MULTILINE)
EXPECTED_IDS = [f"MT{n}" for n in range(1, 22)]
#: The files a row may name as its proof, by the name the row writes.
PROOFS: dict[str, Path] = {
    "live-metrics.test.ts": PAGE_TEST,
    "live-metrics.spec.ts": BROWSER_TEST,
    "keyboard/live-metrics.spec.ts": KEYBOARD_TEST,
    "scripts-off/live-metrics.spec.ts": SCRIPTS_OFF_TEST,
    "ranking.test.ts": RANKING_TEST,
    "test_govuk_metrics_scenario.py": Path(__file__),
}
#: The filter ids of the panel, which GG4i4's dimming offers and proves (the brief's question 7 (a)).
LATER = {
    "filter-section-sets-a-strength-floor-by-keyboard": "GG4i4",
    "filter-section-dims-below-a-metric-value-by-keyboard": "GG4i4",
    "filter-section-dims-below-connection-strength-by-keyboard": "GG4i4",
    "filter-section-dims-below-shared-attribute-rarity-by-keyboard": "GG4i4",
}
#: The seven network measures the compute route answers that the ranking offers (`communities` is a label, not a number: Q7 (a)).
SEVEN = ("degree", "weighted_degree", "betweenness", "eigenvector", "pagerank", "clustering_coefficient", "clique_metric")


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
_AT = "2026-01-01T00:00:00Z"
_AUDIT_STUB = AuditStub(created_at=_AT, created_by="loader")


def _handling(classification: str) -> Handling:
    return Handling(classification=classification, handling_code="P", originator="u", owning_unit="u")


def _provenance() -> Provenance:
    return Provenance(state=ProvenanceState.ASSERTED, sources=[SourceRef(document_id="doc-delivery-book", locator="p.1", excerpt_hash="a" * 64)], first_seen=_AT)


def _line(prefix: str, count: int) -> tuple[list[Node], list[Edge]]:
    """`liveGraphServer.ts`'s `snapshotOf(1, count, prefix)`: items `<prefix>0…` called `Item <id>`, each linked to the next (`KNOWS`)."""
    nodes = [Node(id=f"{prefix}{i}", type="Person", properties={"name": f"Item {prefix}{i}"}, provenance=_provenance(), handling=_handling("OFFICIAL"), audit=_AUDIT_STUB) for i in range(count)]
    edges = [Edge(id=f"{prefix}e{i}", type="KNOWS", source=f"{prefix}{i}", target=f"{prefix}{i + 1}", properties={}, provenance=_provenance(), handling=_handling("OFFICIAL"), audit=_AUDIT_STUB) for i in range(count - 1)]
    return nodes, edges


def graph_of(data: dict[str, Any], membership: str) -> tuple[list[Node], list[Edge]]:
    """The world's graph for one membership: `main` (the world's own), `sprawl` (1,204 items) or `huge` (20,000)."""
    if membership in ("sprawl", "huge"):
        return _line(data[membership]["prefix"], data[membership]["count"])
    nodes = [Node(id=n["id"], type=n["type"], properties=n["properties"], provenance=_provenance(), handling=_handling(n["classification"]), audit=_AUDIT_STUB) for n in data["nodes"]]
    edges = [Edge(id=e["id"], type=e["type"], source=e["source"], target=e["target"], properties={}, provenance=_provenance(), handling=_handling(e["classification"]), audit=_AUDIT_STUB) for e in data["links"]]
    return nodes, edges


def members_of(data: dict[str, Any], membership: str) -> set[str]:
    """What the case's working set holds (unfiltered, as the store holds it): the seeded set, the world after A12's expansion, a line."""
    nodes, _ = graph_of(data, membership)
    if membership == "seeded":
        return set(data["seeded"])
    return {n.id for n in nodes}


class _Graph:
    """The reads the three routes make, over the world's graph. Each element is judged for the reader by the adapters' access predicate
    (`handling_readable`): a node or link the reader may not read is not returned, and a link only with both its ends readable. Nothing
    else of `GraphPort` is here: a route that reached for more would fail, not be answered."""

    def __init__(self, data: dict[str, Any], membership: str) -> None:
        nodes, edges = graph_of(data, "main" if membership == "seeded" else membership)
        self.nodes = {n.id: n for n in nodes}
        self.links = edges
        self.strength = {e["id"]: e["strength"] for e in data["links"]}
        self.rarity = data["rarity"]

    def readable(self, principal: Principal, element: Node | Edge) -> bool:
        return handling_readable(_SCHEME, principal, element.handling)

    def _link_seen(self, principal: Principal, e: Edge) -> bool:
        return (
            self.readable(principal, e)
            and e.source in self.nodes and e.target in self.nodes
            and self.readable(principal, self.nodes[e.source]) and self.readable(principal, self.nodes[e.target])
        )  # fmt: skip

    async def expand(self, req: Any, principal: Principal) -> Subgraph:
        seeds = [self.nodes[i] for i in req.node_ids if i in self.nodes and self.readable(principal, self.nodes[i])]
        seed_ids = {n.id for n in seeds}
        types = set(req.edge_types) if req.edge_types else None
        edges = [e for e in self.links if (types is None or e.type in types) and (e.source in seed_ids or e.target in seed_ids) and self._link_seen(principal, e)]
        ends = {i for e in edges for i in (e.source, e.target)} - seed_ids
        return Subgraph(nodes=seeds + [self.nodes[i] for i in sorted(ends)], edges=edges)

    async def connection_strengths(self, edge_ids: list[str], principal: Principal, *, influencers: Any, composition: str = "standard") -> list[LinkStrength]:
        by_id = {e.id: e for e in self.links}
        out = []
        for edge_id in sorted(edge_ids):
            e = by_id.get(edge_id)
            if e is None or not self._link_seen(principal, e):
                continue
            weight = self.strength.get(e.id, 0.5)
            out.append(LinkStrength(edge_id=e.id, edge_type=e.type, base_weight=weight, strength=weight))
        return out

    async def shared_attribute_rarity(self, node_ids: list[str], principal: Principal, *, scope: str = "dataset", pairs: Any = (), measure: str = "share", composition: str = "standard", **_: Any) -> RarityResult:
        values = {i: self.rarity[i] for i in node_ids if i in self.rarity and i in self.nodes and self.readable(principal, self.nodes[i])}
        return RarityResult(scope=scope, node_values=values, pairs=[], measure=measure, composition=composition)  # type: ignore[arg-type]


class _Investigations:
    """The case's gate as the real store applies it: another unit, no level and no such case are one `NotFound`, a level too low is
    `Insufficient` (`PostgresInvestigationStore.get_authorized`)."""

    def __init__(self, data: dict[str, Any], held: str | None) -> None:
        self.data, self.held = data, held

    async def get_authorized(self, investigation_id: str, principal: Principal, *, need: AccessLevel) -> Investigation:
        if investigation_id != self.data["case_id"] or principal.org_unit != self.data["unit"] or self.held is None:
            raise InvestigationNotFoundError(investigation_id)
        if AccessLevel(self.held).rank < need.rank:
            raise InsufficientAccessError(f"{need.value} needed")
        return Investigation(id=self.data["case_id"], name=self.data["case_name"], created_at="2026-11-01T09:00:00Z", created_by="acct-analyst", owning_unit=self.data["unit"])


class _Audit:
    async def record(self, **kwargs: object) -> None:
        return None


class _Jobs:
    async def submit(self, job_type: str, payload: dict[str, Any]) -> str:
        return "job-1"


class _Influencers(InfluencerStore):
    """`InfluencerStore` with its two Postgres reads stood in: no installation set approved, and the world's case override. Its
    resolution (`active_for_case`, `settings_for_case`) is the real one."""

    def __init__(self, data: dict[str, Any]) -> None:
        self.data = data

    async def in_force(self) -> None:
        return None

    async def case_override(self, investigation_id: str) -> CaseOverride | None:
        o = self.data["override"]
        if investigation_id != self.data["case_id"]:
            return None
        override = CaseInfluencersInput.model_validate({k: o[k] for k in ("added", "switched_off", "composition", "words")})
        return CaseOverride(version=o["version"], override=override, set_by=o["set_by"], set_at=datetime(2026, 11, 20, 9, 0, tzinfo=UTC))


def principal_of(data: dict[str, Any], key: str) -> Principal:
    who = data["readers"][key]
    return Principal(id=who["id"], clearance=who["clearance"], org_unit=who["unit"], roles=who["roles"])


def real_call(data: dict[str, Any], key: str, method: str, path: str, *, body: Any = None, membership: str = "main") -> tuple[int, Any]:
    """What the real app answers the reader `key` for `method path`, over the working set `membership` holds."""
    principal = principal_of(data, key)
    graph = _Graph(data, membership)
    store = FakeWorkingSetStore()
    nodes, edges = graph_of(data, "main" if membership == "seeded" else membership)
    held = members_of(data, membership)
    asyncio.run(store.add_nodes(data["case_id"], [n for n in nodes if n.id in held]))
    asyncio.run(store.add_edges(data["case_id"], [e for e in edges if e.source in held and e.target in held]))
    working_set = WorkingSetService(graph, store, _SCHEME)  # type: ignore[arg-type]
    influencers = _Influencers(data)
    overrides: dict[Callable[..., Any], Callable[[], Any]] = {
        conduit.get_principal: lambda: principal,
        conduit.get_investigations: lambda: _Investigations(data, data["readers"][key]["level"]),
        conduit.get_audit: lambda: _Audit(),
        conduit.get_graph: lambda: graph,
        conduit.get_working_set: lambda: working_set,
        conduit.get_compute: lambda: ComputeRustworkxAdapter(),
        conduit.get_jobs: lambda: _Jobs(),
        conduit.get_strength_influencers: lambda: influencers,
        conduit.get_optional_strength_influencers: lambda: influencers,
        conduit.get_strength_defaults: lambda: load_strength_defaults(),
    }
    before = dict(conduit.app.dependency_overrides)
    conduit.app.dependency_overrides.update(overrides)
    try:
        response = TestClient(conduit.app, raise_server_exceptions=False).request(method, path, json=body)
    finally:
        conduit.app.dependency_overrides.clear()
        conduit.app.dependency_overrides.update(before)
    try:
        return response.status_code, response.json()
    except ValueError:
        return response.status_code, response.text


def _case(data: dict[str, Any], case: str | None = None) -> str:
    return f"/v1/investigations/{case or data['case_id']}"


def real_view(data: dict[str, Any], key: str, membership: str = "main") -> dict[str, list[str]]:
    """What the stream sends the reader of the working set (`narrow_to_visible` over the membership): the snapshot the fixture draws."""
    from services.api.access import narrow_to_visible

    graph = _Graph(data, membership)
    result = asyncio.run(narrow_to_visible(graph, sorted(members_of(data, membership)), principal_of(data, key)))  # type: ignore[arg-type]
    return {"nodes": sorted(result.nodes), "edges": sorted(e.id for e in result.edges)}


#: Who is asked what, in the answers the fixture sends (`<reader>|<metric>` for compute).
COMPUTE_ASKED = [*(f"{reader}|{metric}" for reader in ("analyst", "cleared") for metric in SEVEN), "viewer|degree"]
STRENGTH_ASKED = ["analyst", "cleared", "investigator"]
VIEWS_ASKED = ["analyst", "cleared", "viewer", "investigator"]
#: Every reader the fixture may be asked as: it reads each one's right from these real answers.
RIGHTS_ASKED = ["analyst", "cleared", "viewer", "investigator", "no-right", "unshared", "elsewhere"]


def real_answers(data: dict[str, Any]) -> dict[str, dict[str, Any]]:
    out: dict[str, dict[str, Any]] = {k: {} for k in ("rights", "view", "seeded_view", "compute", "seeded", "strength", "rarity", "sprawl", "huge")}
    for key in RIGHTS_ASKED:
        status, body = real_call(data, key, "GET", "/v1/me/rights")
        assert status == 200, (key, status, body)
        out["rights"][key] = body
    for key in VIEWS_ASKED:
        out["view"][key] = real_view(data, key)
        out["seeded_view"][key] = real_view(data, key, "seeded")
    for asked in COMPUTE_ASKED:
        key, metric = asked.split("|")
        status, body = real_call(data, key, "POST", f"{_case(data)}/compute/{metric}", body={})
        assert status == 200, (asked, status, body)
        out["compute"][asked] = body
    status, body = real_call(data, "analyst", "POST", f"{_case(data)}/compute/degree", body={}, membership="seeded")
    assert status == 200, (status, body)
    out["seeded"]["analyst|degree"] = body
    for key in STRENGTH_ASKED:
        status, body = real_call(data, key, "POST", f"{_case(data)}/connection-strength", body={"edge_ids": None})
        assert status == 200, (key, status, body)
        out["strength"][key] = body
        status, body = real_call(data, key, "POST", f"{_case(data)}/rarity", body={"scope": "dataset", "pairs": []})
        assert status == 200, (key, status, body)
        out["rarity"][key] = body
    for membership in ("sprawl", "huge"):
        status, body = real_call(data, "analyst", "POST", f"{_case(data)}/compute/degree", body={}, membership=membership)
        assert status == 200, (membership, status, body)
        out[membership]["analyst|degree"] = body
    return out


#: Each refusal the fixture models, in the routes' order (the right, the case's gate, then the route's own path and body): the reader,
#: the case (None: the world's), the route's last part, the method and the body sent.
REFUSED: dict[str, dict[str, tuple[str, str | None, str, str, Any]]] = {
    "compute": {
        "no_right": ("investigator", None, "compute/degree", "POST", {}),
        "no_right_no_case": ("investigator", "c-no-such-case", "compute/degree", "POST", {}),
        "no_right_bad_metric": ("investigator", None, "compute/appearances", "POST", {}),
        "reports_only": ("no-right", None, "compute/degree", "POST", {}),
        "unshared": ("unshared", None, "compute/degree", "POST", {}),
        "elsewhere": ("elsewhere", None, "compute/degree", "POST", {}),
        "no_case": ("analyst", "c-no-such-case", "compute/degree", "POST", {}),
        "no_case_bad_metric": ("analyst", "c-no-such-case", "compute/appearances", "POST", {}),
        "bad_metric": ("analyst", None, "compute/appearances", "POST", {}),
        "wrong_method": ("analyst", None, "compute/degree", "GET", None),
        "bad_body": ("analyst", None, "compute/degree", "POST", {"k_min": "four"}),
    },
    "strength": {
        "no_right": ("no-right", None, "connection-strength", "POST", {"edge_ids": None}),
        "no_right_no_case": ("no-right", "c-no-such-case", "connection-strength", "POST", {"edge_ids": None}),
        "unshared": ("unshared", None, "connection-strength", "POST", {"edge_ids": None}),
        "no_case": ("analyst", "c-no-such-case", "connection-strength", "POST", {"edge_ids": None}),
        "bad_body": ("analyst", None, "connection-strength", "POST", {"edge_ids": "m-hale-1"}),
        "no_case_bad_body": ("analyst", "c-no-such-case", "connection-strength", "POST", {"edge_ids": "m-hale-1"}),
    },
    "rarity": {
        "no_right": ("no-right", None, "rarity", "POST", {"scope": "dataset", "pairs": []}),
        "unshared": ("unshared", None, "rarity", "POST", {"scope": "dataset", "pairs": []}),
        "no_case": ("analyst", "c-no-such-case", "rarity", "POST", {"scope": "dataset", "pairs": []}),
        "bad_scope": ("analyst", None, "rarity", "POST", {"scope": "everywhere", "pairs": []}),
    },
}


def real_refusals(data: dict[str, Any]) -> dict[str, dict[str, Any]]:
    out: dict[str, dict[str, Any]] = {route: {} for route in REFUSED}
    for route, cases in REFUSED.items():
        for name, (key, case, tail, method, body) in cases.items():
            status, said = real_call(data, key, method, f"{_case(data, case)}/{tail}", body=body)
            out[route][name] = {"asked": {"reader": key, "case": case or data["case_id"], "path": tail, "method": method, "body": body}, "status": status, "body": said}
    return out


def world_problems(data: dict[str, Any], real: dict[str, Any], refused: dict[str, Any]) -> list[str]:
    found: list[str] = []
    held = data.get("answers", {})
    for kind, answers in real.items():
        for key, body in answers.items():
            if held.get(kind, {}).get(key) != body:
                found.append(f"the world's {kind} answer for {key} is not the route's")
        for key in sorted(set(held.get(kind, {})) - set(answers)):
            found.append(f"the world holds a {kind} answer for {key} that no real call was asked for")
    for route, refusals in refused.items():
        for name, said in refusals.items():
            if data.get("refusals", {}).get(route, {}).get(name) != said:
                found.append(f"the world's refusal {name} of {route} is not the route's: {said}")
        for name in sorted(set(data.get("refusals", {}).get(route, {})) - set(refusals)):
            found.append(f"the world holds a refusal {name} of {route} that no real call made")
    return found


@pytest.fixture(scope="module")
def routes_run() -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
    data = world()
    return data, real_answers(data), real_refusals(data)


def test_mt17_the_world_s_answers_are_the_real_routes(routes_run: tuple[dict[str, Any], dict[str, Any], dict[str, Any]]) -> None:
    data, real, refused = routes_run
    assert [p for p in world_problems(data, real, refused) if "refusal" not in p] == []


def test_mt17_the_world_s_refusals_are_the_real_routes(routes_run: tuple[dict[str, Any], dict[str, Any], dict[str, Any]]) -> None:
    data, real, refused = routes_run
    assert [p for p in world_problems(data, real, refused) if "refusal" in p] == []


def test_mt17_the_routes_refuse_in_this_order(routes_run: tuple[dict[str, Any], dict[str, Any], dict[str, Any]]) -> None:
    """The order the fixture keeps: the right before the case's gate, both before the path's and the body's own 422."""
    _, _, refused = routes_run
    compute = refused["compute"]
    assert compute["no_right"]["status"] == compute["no_right_no_case"]["status"] == compute["no_right_bad_metric"]["status"] == 403
    assert compute["no_right"]["body"] == {"detail": {"error": "right_required", "right": "run_analysis"}}
    assert compute["reports_only"]["status"] == 403
    assert compute["unshared"]["status"] == compute["elsewhere"]["status"] == compute["no_case"]["status"] == compute["no_case_bad_metric"]["status"] == 404
    assert compute["bad_metric"]["status"] == compute["bad_body"]["status"] == 422
    assert compute["wrong_method"]["status"] == 405
    assert refused["strength"]["no_right"]["body"] == {"detail": {"error": "right_required", "right": "investigate"}}
    assert refused["strength"]["no_right_no_case"]["status"] == 403
    assert refused["strength"]["no_case_bad_body"]["status"] == 404
    assert refused["strength"]["bad_body"]["status"] == refused["rarity"]["bad_scope"]["status"] == 422


def test_mt9_the_world_hides_what_the_reader_may_not_see(routes_run: tuple[dict[str, Any], dict[str, Any], dict[str, Any]]) -> None:
    """Rule 3 is the route's: the SECRET note is in the store (the membership is unfiltered) and in no answer to the analyst, and the
    mention that reaches it counts in the cleared reader's degree alone."""
    data, real, _ = routes_run
    assert "d-secret" in members_of(data, "main")
    assert "d-secret" not in real["view"]["analyst"]["nodes"] and "d-secret" in real["view"]["cleared"]["nodes"]
    for metric in SEVEN:
        assert "d-secret" not in real["compute"][f"analyst|{metric}"]["values"]
        assert "d-secret" in real["compute"][f"cleared|{metric}"]["values"]
    assert real["compute"]["cleared|degree"]["values"]["r-3"] == real["compute"]["analyst|degree"]["values"]["r-3"] + 1
    assert "d-secret" not in real["rarity"]["analyst"]["node_values"] and "d-secret" in real["rarity"]["cleared"]["node_values"]
    assert all(link["edge_id"] != "m-r3-secret" for link in real["strength"]["analyst"]["links"])
    assert any(link["edge_id"] == "m-r3-secret" for link in real["strength"]["cleared"]["links"])
    assert "run_analysis" not in real["rights"]["investigator"]["rights"] and "investigate" in real["rights"]["investigator"]["rights"]
    assert "investigate" not in real["rights"]["no-right"]["rights"]
    assert real["huge"]["analyst|degree"] == {"mode": "job", "values": None, "communities": None, "job_id": "job-1"}


def test_mt20_the_members_are_the_seeded_set_expanded_once() -> None:
    """A12's setup (`test_phase8_exit_over_the_wire.py`): the relay group and the principal subject expanded to depth 1. The world's
    working set is the seeded set and that expansion, as the cleared reader (who expanded it) is sent it."""
    data = world()
    graph = _Graph(data, "main")

    class _Req:
        node_ids = [*data["relay"], data["principal"], *data["seeded"]]
        edge_types: list[str] = []

    found = asyncio.run(graph.expand(_Req(), principal_of(data, "cleared")))
    assert {n.id for n in found.nodes} | set(data["seeded"]) == members_of(data, "main")


def test_mt20_a12_the_relay_group_ranks_top_by_clique_and_low_by_degree(routes_run: tuple[dict[str, Any], dict[str, Any], dict[str, Any]]) -> None:
    data, real, _ = routes_run
    clique = real["compute"]["analyst|clique_metric"]["values"]
    degree = real["compute"]["analyst|degree"]["values"]
    ranked = sorted(clique, key=lambda i: -clique[i])
    assert set(ranked[: len(data["relay"])]) == set(data["relay"]), ranked
    assert max(degree[r] for r in data["relay"]) < degree[data["principal"]]
    # On the bare seeded set, degree ranks a relay member first (the over-the-wire test's own note): why A12 needs the expansion.
    seeded = real["seeded"]["analyst|degree"]["values"]
    assert max(seeded, key=lambda i: seeded[i]) in data["relay"]


def test_mt21_a8_the_principal_ranks_first_by_mentions(routes_run: tuple[dict[str, Any], dict[str, Any], dict[str, Any]]) -> None:
    data, real, _ = routes_run
    seen = set(real["view"]["analyst"]["edges"])
    mentions: dict[str, int] = {}
    for link in data["links"]:
        if link["id"] in seen and link["type"] == "MENTIONED_IN":
            for end in (link["source"], link["target"]):
                mentions[end] = mentions.get(end, 0) + 1
    first = max(mentions, key=lambda i: mentions[i])
    assert first == data["principal"] and sorted(mentions.values())[-2] < mentions[first]
    types = {n["id"]: n["type"] for n in data["nodes"]}
    affiliated = {link["source"] for link in data["links"] if link["id"] in seen and link["type"] == "MEMBER_OF" and types[link["target"]] == "Organisation"}
    assert affiliated and affiliated <= set(data["relay"])


# ---------------------------------------------------------------------------------------------------- reading the inputs


def names(listed: str) -> list[str]:
    return re.findall(r'"([^"]+)"', listed)


def section_of(spec_08: str) -> str:
    start = spec_08.find(SECTION)
    if start == -1:
        return ""
    end = spec_08.find("\n## ", start + 1)
    return spec_08[start : end if end != -1 else len(spec_08)]


def rows_of(section: str) -> dict[str, list[str]]:
    rows: dict[str, list[str]] = {}
    for line in section.splitlines():
        if not line.startswith("| MT"):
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
    def maybe(path: Path) -> str:
        return read(path) if path.is_file() else ""

    return {
        "spec_08": read(SPEC_08),
        "proofs": {name: maybe(path) for name, path in PROOFS.items()},
        "module": maybe(MODULE),
        "registry": read(REGISTRY),
        "parity": read(PARITY),
        "parity_diff": maybe(PARITY_DIFF),
        "old_words": OLD_WORDS.is_file(),
        "shared_words": maybe(SHARED_WORDS),
        "shared_index": read(SHARED_INDEX),
        "importers": {str(p.relative_to(CORE)): maybe(p) for p in WORDS_IMPORTERS},
    }


# ---------------------------------------------------------------------------------------------------- the checks


def scenario_problems(data: dict[str, Any]) -> list[str]:
    section = section_of(data["spec_08"])
    if not section:
        return [f"spec/08 has no section headed {SECTION!r}"]
    rows = rows_of(section)
    found: list[str] = []
    if list(rows) != EXPECTED_IDS:
        found.append(f"the scenario's ids are {list(rows)}, not {EXPECTED_IDS}")
    titled: dict[str, set[str]] = {name: {t.upper() for t in (PY_TITLE if name.endswith(".py") else TITLE).findall(text)} for name, text in data["proofs"].items()}
    for row_id, (behaviour, read_from, proof, tree) in rows.items():
        if not behaviour or not read_from:
            found.append(f"{row_id} says no behaviour or nothing of what it was read from")
        if tree != "GOV.UK":
            found.append(f"{row_id} runs on {tree!r}: the live graph page is the GOV.UK tree's")
        named = [name for name in PROOFS if re.search(rf"`{re.escape(name)}`", proof)]
        if not named:
            found.append(f"{row_id} names no proof")
        for name in named:
            if row_id not in titled[name]:
                found.append(f"{row_id} names {name} but no case of it is titled {row_id}")
    for name, ids in titled.items():
        for row_id in sorted(ids):
            if row_id not in rows:
                found.append(f"{name} has a case titled {row_id}, which is no scenario")
            elif not re.search(rf"`{re.escape(name)}`", rows[row_id][2]):
                found.append(f"{name} has a case titled {row_id}, whose row does not name it")
    if rows and not rows.get("MT20", [""])[0].startswith("A12 on the GOV.UK tree"):
        found.append("MT20 is not A12's")
    if rows and not rows.get("MT21", [""])[0].startswith("A8 on the GOV.UK tree"):
        found.append("MT21, the last row, is not A8's")
    return found


def prose_problems(data: dict[str, Any]) -> list[str]:
    section = section_of(data["spec_08"])
    found: list[str] = []
    for label, text in (
        ("what the panel is", "**What the panel is.**"),
        ("who may see it", "**Who may see it.**"),
        ("scripts off", "**With scripts off.**"),
        ("the merge", "**Its merge waits for WS4b**"),
        ("a job's result raised", "a job's result (question 5 (b), the owner's"),
        ("the filtering rule", "filters nothing after an answer comes"),
        ("the parity word", "`GG4i2_PARITY_EXCEPTIONS.diff`"),
        ("the drop", "dropped, never shown with its id"),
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


def registry_ids(registry: str) -> list[str]:
    block = re.search(r'export const METRICS_PANEL_ACTIONS = defineActionRegistry\("METRICS_PANEL_ACTIONS", \[(.*?)\] as const\);', registry, flags=re.DOTALL)
    return names(re.sub(r"//.*", "", block.group(1))) if block else []


def keyboard_problems(data: dict[str, Any]) -> list[str]:
    """Rule 13: every `METRICS_PANEL_ACTIONS` id is offered and proved once in the keyboard folder, or named as GG4i4's."""
    found: list[str] = []
    ids = registry_ids(data["registry"])
    if not ids:
        return ["actionRegistry.ts no longer declares METRICS_PANEL_ACTIONS as the check reads it"]
    offered_block = re.search(r"export const OFFERED_METRICS_ACTIONS = \[(.*?)\] as const;", data["module"], flags=re.DOTALL)
    later_block = re.search(r"export const NOT_OFFERED_METRICS_ACTIONS[^=]*= \{(.*?)\};", data["module"], flags=re.DOTALL)
    offered = names(offered_block.group(1)) if offered_block else []
    later = dict(re.findall(r'"([^"]+)": "([^"]+)"', later_block.group(1))) if later_block else {}
    if sorted(offered + list(later)) != sorted(ids) or len(offered) + len(later) != len(ids):
        found.append(f"the page's offered and not-offered ids {sorted(offered + list(later))} are not METRICS_PANEL_ACTIONS {sorted(ids)}")
    if later != LATER:
        found.append(f"the ids not offered are {later}, not the four filters as GG4i4's")
    keyboard = data["proofs"]["keyboard/live-metrics.spec.ts"]
    for action in offered:
        count = len(re.findall(rf'registerCovered\("METRICS_PANEL_ACTIONS", "{re.escape(action)}"\)', keyboard))
        if count != 1:
            found.append(f"keyboard/live-metrics.spec.ts proves {action} {count} times, not once")
    if 'assertAllCovered("METRICS_PANEL_ACTIONS", OFFERED_METRICS_ACTIONS)' not in keyboard:
        found.append("keyboard/live-metrics.spec.ts does not assert every offered id was proved")
    return found


def parity_problems(data: dict[str, Any]) -> list[str]:
    """`PARITY_EXCEPTIONS.yaml` is the owner's: this part writes no line in it, and leaves its proposed word as a diff beside its report."""
    found: list[str] = []
    if re.search(r"metric|ranking", data["parity"], flags=re.IGNORECASE):
        found.append("PARITY_EXCEPTIONS.yaml names the metrics panel: the owner's file was written by the builder")
    diff = data["parity_diff"]
    if "PARITY_EXCEPTIONS.yaml" not in diff or not re.search(r"^\+.*metrics panel", diff, flags=re.MULTILINE | re.IGNORECASE):
        found.append("the proposed parity word for the metrics panel is not left beside the report as a diff")
    return found


def move_problems(data: dict[str, Any]) -> list[str]:
    """The strength words moved to the package: not in the workspace again, exported by the index, imported from the package."""
    found: list[str] = []
    if data["old_words"]:
        found.append("apps/workspace/src/strength/words.ts is back in the workspace")
    if "export function compositionWords" not in data["shared_words"] or "export function strengthValues" not in data["shared_words"]:
        found.append("packages/glass-shared/src/strength/words.ts does not hold the legend's words and strengthValues")
    if 'export * from "./strength/words";' not in data["shared_index"]:
        found.append("the package's index does not export strength/words")
    for path, text in data["importers"].items():
        if re.search(r"""from "(\.\./strength|\.)/words";""", text):
            found.append(f"{path} imports the strength words from the workspace, not the package")
    return found


CHECKS = (scenario_problems, prose_problems, citation_problems, keyboard_problems, parity_problems, move_problems)


def test_the_real_inputs_have_no_problem() -> None:
    data = inputs()
    for check in CHECKS:
        assert check(data) == [], check.__name__


def test_every_row_has_its_cases_and_back() -> None:
    assert scenario_problems(inputs()) == []


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(inputs()) == []


def test_the_scenario_says_what_it_shows_who_sees_it_and_scripts_off() -> None:
    assert prose_problems(inputs()) == []


def test_the_offered_keyboard_ids_are_the_registry_s() -> None:
    assert keyboard_problems(inputs()) == []


def test_the_parity_line_is_left_to_the_owner() -> None:
    assert parity_problems(inputs()) == []


def test_the_moved_words_are_the_package_s_alone() -> None:
    assert move_problems(inputs()) == []


def test_mt19_each_check_is_red_for_its_planted_fault() -> None:
    """MT19's own half here: each check above finds its fault planted in an in-memory copy of the real inputs (rule 15)."""
    base = inputs()

    def planted(change: Callable[[dict[str, Any]], None]) -> dict[str, Any]:
        data = copy.deepcopy(base)
        change(data)
        return data

    def proof(name: str, old: str, new: str) -> Callable[[dict[str, Any]], None]:
        def change(data: dict[str, Any]) -> None:
            assert old in data["proofs"][name], (name, old)
            data["proofs"][name] = data["proofs"][name].replace(old, new, 1)

        return change

    def spec(old: str, new: str) -> Callable[[dict[str, Any]], None]:
        def change(data: dict[str, Any]) -> None:
            # In scenario MT's own section: another section may hold the same words.
            section = section_of(data["spec_08"])
            assert old in section, old
            data["spec_08"] = data["spec_08"].replace(section, section.replace(old, new, 1), 1)

        return change

    def put(key: str, value: Any) -> Callable[[dict[str, Any]], None]:
        return lambda data: data.__setitem__(key, value)

    plants: list[tuple[Callable[[dict[str, Any]], list[str]], Callable[[dict[str, Any]], None]]] = [
        (scenario_problems, spec("| MT9 |", "| MT90 |")),
        (scenario_problems, proof("live-metrics.spec.ts", "MT20:", "MT2O:")),
        (scenario_problems, spec("| A12 on the GOV.UK tree", "| A12 on the Default tree")),
        (prose_problems, spec("**Its merge waits for WS4b**", "**It merges now**")),
        (citation_problems, spec('"Ranked "', '"Ranked in full "')),
        (keyboard_problems, proof("keyboard/live-metrics.spec.ts", 'registerCovered("METRICS_PANEL_ACTIONS", "row-select-and-centre")', "void 0")),
        (keyboard_problems, lambda data: data.__setitem__("module", data["module"].replace('"filter-section-sets-a-strength-floor-by-keyboard": "GG4i4",', ""))),
        (parity_problems, put("parity", base["parity"] + "  - id: scripts-off-metrics-panel\n")),
        (parity_problems, put("parity_diff", "")),
        (move_problems, put("old_words", True)),
        (move_problems, lambda data: data["importers"].__setitem__("apps/workspace/src/canvas/CanvasLegend.tsx", 'import { andList } from "../strength/words";')),
    ]
    for check, change in plants:
        assert check(base) == [], check.__name__
        assert check(planted(change)) != [], (check.__name__, change)


def test_mt19_the_world_check_is_red_for_a_planted_fault(routes_run: tuple[dict[str, Any], dict[str, Any], dict[str, Any]]) -> None:
    """The fixture's world with one thing changed is found: a hidden item's figure sent to the analyst, a refusal made soft, the right
    and the gate's order swapped, a job answered as values."""
    data, real, refused = routes_run
    assert world_problems(data, real, refused) == []

    def plant(change: Callable[[dict[str, Any]], None]) -> list[str]:
        copied = copy.deepcopy(data)
        change(copied)
        return world_problems(copied, real, refused)

    assert plant(lambda d: d["answers"]["compute"]["analyst|degree"]["values"].__setitem__("d-secret", 1.0))
    assert plant(lambda d: d["refusals"]["compute"]["no_right"].__setitem__("status", 200))
    assert plant(lambda d: d["refusals"]["compute"].__setitem__("no_right_no_case", d["refusals"]["compute"]["no_case"]))
    assert plant(lambda d: d["answers"]["huge"].__setitem__("analyst|degree", {"mode": "sync", "values": {}, "communities": None, "job_id": None}))
