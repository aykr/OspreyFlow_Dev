"""Scenario RS: match strictness and its explanation on the case's live graph page (slice GG4i3; `spec/01_DOMAIN_MODEL.md` §4, ADR-006,
ADR-124 decision 1 and Amendment 19; ADR-152 decisions 1, 5, 6, 9 and 12; the owner's standing (a) on GG4i3's brief, and his word of 29
November 2026 that a part drawing on the live graph merges after WS4b).

The React-first proof is the threshold control and the cluster's explanation overlay (`apps/workspace/src/resolution/ThresholdControl.tsx`,
`apps/workspace/src/canvas/ClusterExplainOverlay.tsx`): the page offers the control's three stops, by form, and explains a group with the
overlay's two pure functions, which moved to the shared package for it (`packages/glass-shared/src/resolution/explainView.ts`, behaviour
unchanged, I11). The page's proofs are the pages' Vitest file (`apps/pages/test/govuk/match-strictness.test.ts`), its browser cases
(`live-explain.spec.ts`, the three keyboard cases in `keyboard/live-graph.spec.ts`, `scripts-off/match-strictness.spec.ts`) and the moved
functions' tests (`packages/glass-shared/src/resolution/explainView.test.ts`); this file holds the rest in step:

* a row with no case titled by its id in a file it names, or such a case with no row  -> `test_every_row_has_its_cases_and_back`
* a row whose cited words are not in the file it cites                               -> `test_every_row_cites_words_that_are_in_the_source`
* a scenario that does not say what the part shows, who may change it, rules 5 and 6,
  what it does with scripts off, or that its merge waits for WS4b                    -> `test_the_scenario_says_what_it_shows_who_changes_it_and_scripts_off`
* the three stops not the projection's                                              -> `test_the_page_s_stops_are_the_projection_s`
* a `CANVAS_ACTIONS` id of this part not offered, or offered with no keyboard case   -> `test_the_offered_keyboard_ids_are_this_part_s`
* the parity file written by this part (it is the owner's), or its proposed word
  not left beside the report                                                         -> `test_the_parity_line_is_left_to_the_owner`
* the explanation's functions written again in the workspace, or not the package's   -> `test_the_moved_functions_are_the_package_s_alone`
* the fixture Conduit's answers and refusals not the real routes'                    -> `test_rs18_the_world_s_answers_are_the_real_routes`,
                                                                                        `test_rs18_the_world_s_refusals_are_the_real_routes`
* B9 and B10 not holding over the real answers                                        -> `test_rs20_b9_...`, `test_rs21_b10_...`

**The real routes, in process.** `GET` and `PUT .../resolution/threshold`, `GET .../resolution/explain/{cluster_id}` and
`GET /v1/me/rights` are run through the real app (`services/api/app.py`: each route's right, the case's Viewer or Editor gate, the body's
model, the exception handlers and the serialisation) over the world in `apps/pages/test/govuk/resolutionWorld.json`, with the real working
set service (`WorkingSetService`: `get_resolution_threshold`, `set_resolution_threshold`, `explain_cluster`, `sync` and `project_live`, and
through them the real projection, `compute_clusters` and `diff_clusters`, and the real narrowing, `narrow_to_visible`) over the working
set's in-memory store. The graph is a small stand-in (`_Graph`) that judges each element for the reader with the adapters' own predicate
(`handling_readable`) and answers `expand` and `get_nodes`; what it cannot prove is ArcadeDB's own filtering, which is the graph port's
conformance suite's (and `test_explain_cluster_access_control.py`'s, over the real adapter). The world's `answers` and `refusals` must equal
what those routes answer, so the fixture Conduit (`apps/pages/test/govuk/resolutionConduit.ts`), which sends them, hides and refuses as
the routes do; the pages' Vitest file holds the fixture to the world's refusals, each asked as it was asked here.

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
from services.api.working_set.models import DeltaReproject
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
from tests.services.api.working_set.fakes import FakeWorkingSetStore
from tests import react_record

BUILD = Path(__file__).resolve().parents[2]
ROOT = BUILD.parent
CORE = ROOT / "OspreyFlow_Core"
PAGES = CORE / "apps" / "pages"
SPEC_08 = BUILD / "spec" / "08_ACCEPTANCE_SCENARIOS.md"
WORLD = PAGES / "test" / "govuk" / "resolutionWorld.json"
PAGE_TEST = PAGES / "test" / "govuk" / "match-strictness.test.ts"
BROWSER_TEST = PAGES / "test" / "govuk" / "live-explain.spec.ts"
KEYBOARD_TEST = PAGES / "test" / "govuk" / "keyboard" / "live-graph.spec.ts"
SCRIPTS_OFF_TEST = PAGES / "test" / "govuk" / "scripts-off" / "match-strictness.spec.ts"
ACTIONS = PAGES / "modules" / "graph" / "liveActions.ts"
WORDS = PAGES / "server" / "views" / "matchStrictnessWords.ts"
PARITY = PAGES / "PARITY_EXCEPTIONS.yaml"
PARITY_DIFF = BUILD / "process" / "lanes" / "v062" / "away" / "GG4i3_PARITY_EXCEPTIONS.diff"
PROJECTION = CORE / "services" / "resolve" / "projection.py"
SHARED = CORE / "packages" / "glass-shared" / "src"
EXPLAIN_VIEW = SHARED / "resolution" / "explainView.ts"
EXPLAIN_TEST = SHARED / "resolution" / "explainView.test.ts"
SHARED_INDEX = SHARED / "index.ts"
OLD_VIEW = CORE / "apps" / "workspace" / "src" / "resolution" / "explainView.ts"
OVERLAY = react_record.path("src/canvas/ClusterExplainOverlay.tsx")

SECTION = "## Scenario RS"
TITLE = re.compile(r"""\b(?:it|test)\(\s*(?:"|')(RS\d+)[:a-z]""")
PY_TITLE = re.compile(r"^def test_(rs\d+)_", re.MULTILINE)
EXPECTED_IDS = [f"RS{n}" for n in range(1, 22)]
#: The files a row may name as its proof, by the name the row writes.
PROOFS: dict[str, Path] = {
    "match-strictness.test.ts": PAGE_TEST,
    "live-explain.spec.ts": BROWSER_TEST,
    "keyboard/live-graph.spec.ts": KEYBOARD_TEST,
    "scripts-off/match-strictness.spec.ts": SCRIPTS_OFF_TEST,
    "explainView.test.ts": EXPLAIN_TEST,
    "test_govuk_resolution_scenario.py": Path(__file__),
}
#: The `CANVAS_ACTIONS` ids this part offers (the brief's table, case 14): each proved once in `keyboard/live-graph.spec.ts`.
OFFERED = ["match-strictness-by-keyboard", "menu-item-explain-cluster", "overlay-dismiss-cluster-explain"]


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


def _provenance(state: str = "asserted") -> Provenance:
    return Provenance(state=ProvenanceState(state), sources=[SourceRef(document_id="doc-order-book", locator="p.1", excerpt_hash="a" * 64)], first_seen=_AT)


def nodes_of(data: dict[str, Any]) -> list[Node]:
    return [Node(id=n["id"], type=n["type"], properties=n["properties"], provenance=_provenance(), handling=_handling(n["classification"]), audit=_AUDIT_STUB) for n in data["nodes"]]


def links_of(data: dict[str, Any]) -> list[Edge]:
    return [Edge(id=e["id"], type=e["type"], source=e["source"], target=e["target"], properties={}, provenance=_provenance(), handling=_handling(e["classification"]), audit=_AUDIT_STUB) for e in data["links"]]


def matches_of(data: dict[str, Any]) -> list[Edge]:
    """The resolution links, as the Vault holds them (`01_DOMAIN_MODEL.md` §4): a model's `SAME_AS` is `inferred` with its score, its model
    and its comparison vector (stored as JSON text, which `explain_cluster` decodes); a person's is `asserted` with a score of 1.0."""
    out = []
    for m in data["matches"]:
        properties: dict[str, Any] = {"score": m["score"]}
        if "model_version" in m:
            properties["model_version"] = m["model_version"]
        if "comparison_vector" in m:
            properties["comparison_vector"] = json.dumps(m["comparison_vector"])
        out.append(Edge(id=m["id"], type=m["type"], source=m["source"], target=m["target"], properties=properties, provenance=_provenance(m["state"]), handling=_handling(m["classification"]), audit=_AUDIT_STUB))
    return out


class _Graph:
    """The reads the routes make, over the world's graph and its resolution links. Each element is judged for the reader by the adapters'
    access predicate (`handling_readable`): a node or link the reader may not read is not returned, and a link only with both its ends
    readable. Nothing else of `GraphPort` is here: a route that reached for more would fail, not be answered."""

    def __init__(self, data: dict[str, Any]) -> None:
        self.nodes = {n.id: n for n in nodes_of(data)}
        self.links = [*links_of(data), *matches_of(data)]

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

    async def get_nodes(self, node_ids: list[str], principal: Principal) -> list[Node]:
        return [self.nodes[i] for i in node_ids if i in self.nodes and self.readable(principal, self.nodes[i])]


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


class _Valkey:
    """What the PUT publishes to every reader's stream (`publish_delta`): kept, to be projected for each reader as the live push is."""

    def __init__(self) -> None:
        self.published: list[str] = []

    async def publish(self, channel: str, message: str) -> int:
        self.published.append(message)
        return 1


def principal_of(data: dict[str, Any], key: str) -> Principal:
    who = data["readers"][key]
    return Principal(id=who["id"], clearance=who["clearance"], org_unit=who["unit"], roles=who["roles"])


def _service(data: dict[str, Any], stored: float | None) -> tuple[WorkingSetService, FakeWorkingSetStore]:
    """The case's working set: every node of the world and its ordinary links (the resolution links are the Vault's, read through
    `expand`), at the threshold `stored` (None: never set, so Balanced, the default)."""
    store = FakeWorkingSetStore()
    asyncio.run(store.add_nodes(data["case_id"], nodes_of(data)))
    asyncio.run(store.add_edges(data["case_id"], links_of(data)))
    if stored is not None:
        asyncio.run(store.set_threshold(data["case_id"], stored))
    return WorkingSetService(_Graph(data), store, _SCHEME), store  # type: ignore[arg-type]


def real_call(data: dict[str, Any], key: str, method: str, path: str, *, body: Any = None, stored: float | None = None) -> tuple[int, Any, list[str]]:
    """What the real app answers the reader `key` for `method path`, with the case's threshold at `stored`; and what it published."""
    principal = principal_of(data, key)
    working_set, _ = _service(data, stored)
    valkey = _Valkey()
    overrides: dict[Callable[..., Any], Callable[[], Any]] = {
        conduit.get_principal: lambda: principal,
        conduit.get_investigations: lambda: _Investigations(data, data["readers"][key]["level"]),
        conduit.get_audit: lambda: _Audit(),
        conduit.get_graph: lambda: _Graph(data),
        conduit.get_working_set: lambda: working_set,
        conduit.get_valkey: lambda: valkey,
    }
    before = dict(conduit.app.dependency_overrides)
    conduit.app.dependency_overrides.update(overrides)
    try:
        response = TestClient(conduit.app, raise_server_exceptions=False).request(method, path, json=body)
    finally:
        conduit.app.dependency_overrides.clear()
        conduit.app.dependency_overrides.update(before)
    try:
        return response.status_code, response.json(), valkey.published
    except ValueError:
        return response.status_code, response.text, valkey.published


def real_sync(data: dict[str, Any], key: str, stored: float | None) -> Any:
    """The snapshot the stream sends the reader on a resync with no last sequence (`WorkingSetService.sync`): their own clusters set."""
    working_set, _ = _service(data, stored)
    sent = asyncio.run(working_set.sync(data["case_id"], principal_of(data, key), last_acknowledged_seq=None))
    assert len(sent) == 1
    return sent[0].model_dump(mode="json")


def real_push(data: dict[str, Any], key: str, published: str, stored: float) -> Any:
    """What a reader's open stream is sent of a published delta (`WorkingSetService.project_live`, the live push's projection)."""
    working_set, _ = _service(data, stored)
    delta = DeltaReproject.model_validate_json(published)
    return asyncio.run(working_set.project_live(data["case_id"], delta, principal_of(data, key))).model_dump(mode="json")


def _case(data: dict[str, Any], case: str | None = None) -> str:
    return f"/v1/investigations/{case or data['case_id']}"


def _tau(stored: float | None) -> str:
    """The world's key for a threshold: the one in force, so never set and Balanced are one (`DEFAULT_THRESHOLD`, 0.95)."""
    return repr(0.95 if stored is None else stored)


#: Who is asked what, in the answers the fixture sends. The thresholds: never set (Balanced), Strict, Broad and a custom 0.9.
RIGHTS_ASKED = ["analyst", "cleared", "viewer", "no-right", "unshared", "elsewhere"]
THRESHOLD_ASKED = [(reader, stored) for reader in ("analyst", "cleared", "viewer") for stored in (None, 0.99, 0.8, 0.9)]
#: (reader, from, to): each change a browser or a Vitest case makes.
PUT_ASKED = [("analyst", 0.99, 0.95), ("cleared", 0.99, 0.95), ("analyst", 0.99, 0.8), ("analyst", None, 0.99), ("analyst", 0.9, 0.95), ("analyst", 0.8, 0.99)]
SYNC_ASKED = [(reader, stored) for reader in ("analyst", "cleared", "viewer") for stored in (None, 0.99, 0.8, 0.9)]
#: (reader, threshold, cluster): a group's explanation, at the threshold its reader's canvas was given it.
EXPLAIN_ASKED = [("analyst", None, "p-dana-1"), ("cleared", None, "p-dana-1"), ("viewer", None, "p-dana-1"), ("analyst", 0.99, "p-dana-2"), ("cleared", 0.99, "p-dana-2"), ("analyst", 0.8, "p-dana-1")]


def real_answers(data: dict[str, Any]) -> dict[str, dict[str, Any]]:
    out: dict[str, dict[str, Any]] = {k: {} for k in ("rights", "threshold", "put", "pushed", "sync", "explain")}
    for key in RIGHTS_ASKED:
        status, body, _ = real_call(data, key, "GET", "/v1/me/rights")
        assert status == 200, (key, status, body)
        out["rights"][key] = body
    for key, stored in THRESHOLD_ASKED:
        status, body, _ = real_call(data, key, "GET", f"{_case(data)}/resolution/threshold", stored=stored)
        assert status == 200, (key, stored, status, body)
        out["threshold"][f"{key}|{_tau(stored)}"] = body
    for key, stored, to in PUT_ASKED:
        status, body, published = real_call(data, key, "PUT", f"{_case(data)}/resolution/threshold", body={"threshold": to}, stored=stored)
        assert status == 200 and len(published) == 1, (key, stored, to, status, body)
        asked = f"{key}|{_tau(stored)}|{_tau(to)}"
        out["put"][asked] = body
        # What every reader's open stream is sent of it, the actor's included.
        for reader in ("analyst", "cleared", "viewer"):
            out["pushed"][f"{asked}|{reader}"] = real_push(data, reader, published[0], to)
    for key, stored in SYNC_ASKED:
        out["sync"][f"{key}|{_tau(stored)}"] = real_sync(data, key, stored)
    for key, stored, cluster in EXPLAIN_ASKED:
        status, body, _ = real_call(data, key, "GET", f"{_case(data)}/resolution/explain/{cluster}", stored=stored)
        assert status == 200, (key, stored, cluster, status, body)
        out["explain"][f"{key}|{_tau(stored)}|{cluster}"] = body
    return out


#: Each refusal the fixture models, in the routes' order (the right, the case's gate and its level, then the body or the cluster): the
#: reader, the case (None: the world's), the route's last part, the method, the body sent and the stored threshold.
REFUSED: dict[str, dict[str, tuple[str, str | None, str, str, Any, float | None]]] = {
    "threshold": {
        "no_right": ("no-right", None, "resolution/threshold", "GET", None, None),
        "no_right_no_case": ("no-right", "c-no-such-case", "resolution/threshold", "GET", None, None),
        "unshared": ("unshared", None, "resolution/threshold", "GET", None, None),
        "elsewhere": ("elsewhere", None, "resolution/threshold", "GET", None, None),
        "no_case": ("analyst", "c-no-such-case", "resolution/threshold", "GET", None, None),
        "wrong_method": ("analyst", None, "resolution/threshold", "POST", {"threshold": 0.95}, None),
    },
    "put": {
        "no_right": ("no-right", None, "resolution/threshold", "PUT", {"threshold": 0.95}, 0.99),
        "no_right_bad_body": ("no-right", None, "resolution/threshold", "PUT", {"threshold": 1.5}, 0.99),
        "viewer": ("viewer", None, "resolution/threshold", "PUT", {"threshold": 0.95}, 0.99),
        "viewer_bad_body": ("viewer", None, "resolution/threshold", "PUT", {"threshold": 1.5}, 0.99),
        "unshared": ("unshared", None, "resolution/threshold", "PUT", {"threshold": 0.95}, 0.99),
        "elsewhere": ("elsewhere", None, "resolution/threshold", "PUT", {"threshold": 0.95}, 0.99),
        "no_case": ("analyst", "c-no-such-case", "resolution/threshold", "PUT", {"threshold": 0.95}, 0.99),
        "no_case_bad_body": ("analyst", "c-no-such-case", "resolution/threshold", "PUT", {"threshold": 1.5}, 0.99),
        "too_high": ("analyst", None, "resolution/threshold", "PUT", {"threshold": 1.5}, 0.99),
        "below_nothing": ("analyst", None, "resolution/threshold", "PUT", {"threshold": -0.1}, 0.99),
        "words": ("analyst", None, "resolution/threshold", "PUT", {"threshold": "balanced"}, 0.99),
        "missing": ("analyst", None, "resolution/threshold", "PUT", {}, 0.99),
    },
    "explain": {
        "no_right": ("no-right", None, "resolution/explain/p-dana-1", "GET", None, None),
        "unshared": ("unshared", None, "resolution/explain/p-dana-1", "GET", None, None),
        "elsewhere": ("elsewhere", None, "resolution/explain/p-dana-1", "GET", None, None),
        "no_case": ("analyst", "c-no-such-case", "resolution/explain/p-dana-1", "GET", None, None),
        "stale": ("analyst", None, "resolution/explain/p-dana-1", "GET", None, 0.99),
        "not_theirs": ("analyst", None, "resolution/explain/p-dana-s", "GET", None, None),
        "never": ("analyst", None, "resolution/explain/p-no-such-item", "GET", None, None),
        "wrong_method": ("analyst", None, "resolution/explain/p-dana-1", "POST", None, None),
    },
}


def real_refusals(data: dict[str, Any]) -> dict[str, dict[str, Any]]:
    out: dict[str, dict[str, Any]] = {route: {} for route in REFUSED}
    for route, cases in REFUSED.items():
        for name, (key, case, tail, method, body, stored) in cases.items():
            status, said, published = real_call(data, key, method, f"{_case(data, case)}/{tail}", body=body, stored=stored)
            assert published == [], (route, name, "a refusal published a delta")
            out[route][name] = {"asked": {"reader": key, "case": case or data["case_id"], "path": tail, "method": method, "body": body, "stored": stored}, "status": status, "body": said}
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


def test_rs18_the_world_s_answers_are_the_real_routes(routes_run: tuple[dict[str, Any], dict[str, Any], dict[str, Any]]) -> None:
    data, real, refused = routes_run
    assert [p for p in world_problems(data, real, refused) if "refusal" not in p] == []


def test_rs18_the_world_s_refusals_are_the_real_routes(routes_run: tuple[dict[str, Any], dict[str, Any], dict[str, Any]]) -> None:
    data, real, refused = routes_run
    assert [p for p in world_problems(data, real, refused) if "refusal" in p] == []


def test_rs18_the_routes_refuse_in_this_order(routes_run: tuple[dict[str, Any], dict[str, Any], dict[str, Any]]) -> None:
    """The order the fixture keeps: the right before the case's gate, the gate (its level too) before the body's own 422."""
    _, _, refused = routes_run
    t, p, e = refused["threshold"], refused["put"], refused["explain"]
    right = {"detail": {"error": "right_required", "right": "investigate"}}
    for route in (t, p, e):
        assert route["no_right"]["status"] == 403 and route["no_right"]["body"] == right
    assert t["no_right_no_case"]["status"] == p["no_right_bad_body"]["status"] == 403
    for route in (t, p, e):
        assert route["unshared"]["status"] == route["elsewhere"]["status"] == route["no_case"]["status"] == 404
        assert route["unshared"]["body"] == {"error": "investigation_not_found"}
    assert p["viewer"]["status"] == p["viewer_bad_body"]["status"] == 403
    assert p["no_case_bad_body"]["status"] == 404
    assert p["too_high"]["status"] == p["below_nothing"]["status"] == p["words"]["status"] == p["missing"]["status"] == 422
    assert e["stale"]["status"] == e["not_theirs"]["status"] == e["never"]["status"] == 404
    assert e["stale"]["body"] == e["not_theirs"]["body"] == e["never"]["body"] == {"error": "cluster_not_found"}
    assert t["wrong_method"]["status"] == e["wrong_method"]["status"] == 405


def test_rs5_the_figures_are_the_actor_s_alone(routes_run: tuple[dict[str, Any], dict[str, Any], dict[str, Any]]) -> None:
    """ADR-124 decision 1: the figures ride on the actor's own answer; what every open stream is sent is a marker with no figure and no
    cluster id, the actor's own stream included, and each reader learns their own clusters from their own snapshot."""
    data, real, _ = routes_run
    for asked, outcome in real["put"].items():
        for reader in ("analyst", "cleared", "viewer"):
            pushed = real["pushed"][f"{asked}|{reader}"]
            assert pushed == {"seq": outcome["delta"]["seq"], "op": "reproject", "reason": "resolution_threshold", "affected_cluster_ids": {}}, (asked, reader)
            assert not {"merged", "split", "affected"} & set(pushed)
    # The two readers' figures for the same change differ: each is counted over what that reader may see (rule 3).
    analyst, cleared = real["put"]["analyst|0.99|0.95"], real["put"]["cleared|0.99|0.95"]
    assert (analyst["merged"], analyst["affected"]) != (cleared["merged"], cleared["affected"]) or analyst["delta"] != cleared["delta"]
    assert "p-dana-s" not in analyst["delta"]["affected_cluster_ids"] and "p-dana-s" in cleared["delta"]["affected_cluster_ids"]


def test_rs14_each_reader_s_group_is_their_own(routes_run: tuple[dict[str, Any], dict[str, Any], dict[str, Any]]) -> None:
    """The SECRET record is in the case's working set, in the cleared reader's group and explanation, and in no answer to the analyst; the
    analyst's group is the same id, with no pair to it and no gap where it was."""
    data, real, refused = routes_run

    def clusters(snapshot: dict[str, Any]) -> dict[str, str]:
        return {n["id"]: n["resolution"]["cluster_id"] for n in snapshot["nodes"] if n["resolution"].get("cluster_id")}

    analyst, cleared = real["explain"]["analyst|0.95|p-dana-1"], real["explain"]["cleared|0.95|p-dana-1"]
    assert analyst["member_node_ids"] == ["p-dana-1", "p-dana-2", "p-dana-3"]
    assert "p-dana-s" in cleared["member_node_ids"]
    assert all("p-dana-s" not in (pair["node_a"], pair["node_b"]) for pair in analyst["pairs"])
    assert any("p-dana-s" in (pair["node_a"], pair["node_b"]) for pair in cleared["pairs"])
    assert "p-dana-s" not in {n["id"] for n in real["sync"]["analyst|0.95"]["nodes"]}
    assert clusters(real["sync"]["analyst|0.95"]) == {"p-dana-1": "p-dana-1", "p-dana-2": "p-dana-1", "p-dana-3": "p-dana-1"}
    assert clusters(real["sync"]["cleared|0.95"])["p-dana-s"] == "p-dana-1"
    assert refused["explain"]["not_theirs"]["body"] == refused["explain"]["never"]["body"]


def test_rs20_b9_strict_to_balanced_merges_the_close_pair(routes_run: tuple[dict[str, Any], dict[str, Any], dict[str, Any]]) -> None:
    """B9: on the close-but-not-exact pair (Dana Whitlock and Dana Whitlok, a model's 0.97), Strict leaves them apart and Balanced shows
    them as one; the change's figures report the groups merged and the items affected. Nothing is merged in storage (rule 6): the store's
    nodes are the same before and after."""
    data, real, _ = routes_run

    def group(snapshot: dict[str, Any], node: str) -> str | None:
        return next((n["resolution"].get("cluster_id") for n in snapshot["nodes"] if n["id"] == node), None)

    strict, balanced = real["sync"]["analyst|0.99"], real["sync"]["analyst|0.95"]
    assert group(strict, "p-dana-1") is None and group(strict, "p-dana-2") == "p-dana-2"
    assert group(balanced, "p-dana-1") == group(balanced, "p-dana-2") == "p-dana-1"
    outcome = real["put"]["analyst|0.99|0.95"]
    assert outcome["merged"] >= 1 and outcome["split"] == 0 and outcome["affected"] >= 2
    assert {n["id"] for n in strict["nodes"]} == {n["id"] for n in balanced["nodes"]}
    assert real["threshold"]["analyst|0.99"] == {"threshold": 0.99} and real["threshold"]["analyst|0.95"] == {"threshold": 0.95}


def test_rs21_b10_the_explanation_carries_each_comparison_s_weight(routes_run: tuple[dict[str, Any], dict[str, Any], dict[str, Any]]) -> None:
    """B10: the merged group's explanation gives each pair's comparison vector, comparison by comparison, not only the total; the person's
    pair is asserted, with no model and no vector."""
    data, real, _ = routes_run
    pairs = {frozenset((p["node_a"], p["node_b"])): p for p in real["explain"]["analyst|0.95|p-dana-1"]["pairs"]}
    model = pairs[frozenset(("p-dana-1", "p-dana-2"))]
    assert model["comparison_vector"] == {"given_name": 4.2, "family_name": 2.9, "postcode": 3.1}
    assert model["score"] == 0.97 and model["model_version"] == "supplier-match-v3" and not model["manually_asserted"] and model["meets_threshold"]
    person = pairs[frozenset(("p-dana-2", "p-dana-3"))]
    assert person["manually_asserted"] and person["model_version"] is None and person["comparison_vector"] is None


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
        if not line.startswith("| RS"):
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
        "actions": read(ACTIONS),
        "words": maybe(WORDS),
        "projection": read(PROJECTION),
        "parity": read(PARITY),
        "parity_diff": maybe(PARITY_DIFF),
        "old_view": OLD_VIEW.is_file(),
        "explain_view": maybe(EXPLAIN_VIEW),
        "shared_index": read(SHARED_INDEX),
        "overlay": read(OVERLAY),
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
    if rows and not rows.get("RS20", [""])[0].startswith("B9 on the GOV.UK tree"):
        found.append("RS20 is not B9's")
    if rows and not rows.get("RS21", [""])[0].startswith("B10 on the GOV.UK tree"):
        found.append("RS21, the last row, is not B10's")
    return found


def prose_problems(data: dict[str, Any]) -> list[str]:
    section = section_of(data["spec_08"])
    found: list[str] = []
    for label, text in (
        ("what the part is", "**What the part is.**"),
        ("who may change it", "**Who may change it.**"),
        ("scripts off", "**With scripts off.**"),
        ("the merge", "**Its merge waits for WS4b**"),
        ("rule 5", "inferred until a person confirms them"),
        ("rule 6", "Nothing was merged in storage"),
        ("the filtering rule", "filters nothing after an answer comes"),
        ("the parity word", "`GG4i3_PARITY_EXCEPTIONS.diff`"),
        ("the drop", "left out, never shown redacted"),
        ("manual same-as and split", "Manual same-as and split are not here"),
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


def stop_problems(data: dict[str, Any]) -> list[str]:
    """The page's three stops are the projection's three detents, and Balanced is where a case starts (`DEFAULT_THRESHOLD`)."""
    found: list[str] = []
    for name in ("strict", "balanced", "broad"):
        value = re.search(rf"^THRESHOLD_{name.upper()} = ([0-9.]+)$", data["projection"], flags=re.MULTILINE)
        if value is None:
            found.append(f"projection.py no longer declares THRESHOLD_{name.upper()} as the check reads it")
            continue
        if not re.search(rf'\{{ stop: "{name}", threshold: {re.escape(str(float(value.group(1))).rstrip("0").rstrip("."))}\b', data["words"]):
            found.append(f"the page's {name} stop is not the projection's {value.group(1)}")
    if "DEFAULT_THRESHOLD = THRESHOLD_BALANCED" not in data["projection"]:
        found.append("the projection's default is no longer Balanced")
    return found


def keyboard_problems(data: dict[str, Any]) -> list[str]:
    """Rule 13: each id this part offers is in the live page's offered list, not in the not-offered one, and proved once by keyboard."""
    found: list[str] = []
    block = re.search(r"export const RESOLUTION_LIVE_ACTIONS = \[(.*?)\] as const;", data["actions"], flags=re.DOTALL)
    offered = names(block.group(1)) if block else []
    if offered != OFFERED:
        found.append(f"the live page's resolution ids are {offered}, not {OFFERED}")
    if "...RESOLUTION_LIVE_ACTIONS" not in data["actions"]:
        found.append("the resolution ids are not among OFFERED_LIVE_ACTIONS")
    not_offered = re.search(r"export const NOT_OFFERED_LIVE_ACTIONS[^=]*= \{(.*?)\};", data["actions"], flags=re.DOTALL)
    for action in OFFERED:
        if not_offered and f'"{action}"' in not_offered.group(1):
            found.append(f"{action} is still listed as not offered")
    keyboard = data["proofs"]["keyboard/live-graph.spec.ts"]
    for action in OFFERED:
        count = len(re.findall(rf'registerCovered\("CANVAS_ACTIONS", "{re.escape(action)}"\)', keyboard))
        if count != 1:
            found.append(f"keyboard/live-graph.spec.ts proves {action} {count} times, not once")
    return found


def parity_problems(data: dict[str, Any]) -> list[str]:
    """`PARITY_EXCEPTIONS.yaml` is the owner's: this part writes no line in it, and leaves its proposed word as a diff beside its report."""
    found: list[str] = []
    if re.search(r"explanation|strictness|shown as one", data["parity"], flags=re.IGNORECASE):
        found.append("PARITY_EXCEPTIONS.yaml names the explanation panel: the owner's file was written by the builder")
    diff = data["parity_diff"]
    if "PARITY_EXCEPTIONS.yaml" not in diff or not re.search(r"^\+.*shown as one", diff, flags=re.MULTILINE | re.IGNORECASE):
        found.append("the proposed parity word for the explanation panel is not left beside the report as a diff")
    return found


def move_problems(data: dict[str, Any]) -> list[str]:
    """The explanation's two pure functions moved to the package: not in the workspace again, exported by the index, imported from it."""
    found: list[str] = []
    if data["old_view"]:
        found.append("apps/workspace/src/resolution/explainView.ts is back in the workspace")
    if "export function visiblePairs" not in data["explain_view"] or "export function explanationBasis" not in data["explain_view"]:
        found.append("packages/glass-shared/src/resolution/explainView.ts does not hold visiblePairs and explanationBasis")
    if 'export * from "./resolution/explainView";' not in data["shared_index"]:
        found.append("the package's index does not export resolution/explainView")
    if re.search(r"""from "\.\./resolution/explainView";""", data["overlay"]) or "@ospreyflow/glass-shared" not in data["overlay"]:
        found.append("ClusterExplainOverlay.tsx imports the explanation's functions from the workspace, not the package")
    return found


CHECKS = (scenario_problems, prose_problems, citation_problems, stop_problems, keyboard_problems, parity_problems, move_problems)


def test_the_real_inputs_have_no_problem() -> None:
    data = inputs()
    for check in CHECKS:
        assert check(data) == [], check.__name__


def test_every_row_has_its_cases_and_back() -> None:
    assert scenario_problems(inputs()) == []


def test_every_row_cites_words_that_are_in_the_source() -> None:
    assert citation_problems(inputs()) == []


def test_the_scenario_says_what_it_shows_who_changes_it_and_scripts_off() -> None:
    assert prose_problems(inputs()) == []


def test_the_page_s_stops_are_the_projection_s() -> None:
    assert stop_problems(inputs()) == []


def test_the_offered_keyboard_ids_are_this_part_s() -> None:
    assert keyboard_problems(inputs()) == []


def test_the_parity_line_is_left_to_the_owner() -> None:
    assert parity_problems(inputs()) == []


def test_the_moved_functions_are_the_package_s_alone() -> None:
    assert move_problems(inputs()) == []


def test_rs19_each_check_is_red_for_its_planted_fault() -> None:
    """RS19's own half here: each check above finds its fault planted in an in-memory copy of the real inputs (rule 15)."""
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
            section = section_of(data["spec_08"])
            assert old in section, old
            data["spec_08"] = data["spec_08"].replace(section, section.replace(old, new, 1), 1)

        return change

    def text(key: str, old: str, new: str) -> Callable[[dict[str, Any]], None]:
        def change(data: dict[str, Any]) -> None:
            assert old in data[key], (key, old)
            data[key] = data[key].replace(old, new, 1)

        return change

    def put(key: str, value: Any) -> Callable[[dict[str, Any]], None]:
        return lambda data: data.__setitem__(key, value)

    plants: list[tuple[Callable[[dict[str, Any]], list[str]], Callable[[dict[str, Any]], None]]] = [
        (scenario_problems, spec("| RS9 |", "| RS90 |")),
        (scenario_problems, proof("live-explain.spec.ts", "RS21:", "RS2I:")),
        (scenario_problems, spec("| B9 on the GOV.UK tree", "| B9 on the Default tree")),
        (prose_problems, spec("**Its merge waits for WS4b**", "**It merges now**")),
        (prose_problems, spec("inferred until a person confirms them", "confirmed")),
        (citation_problems, spec('"Match strictness: "', '"Match strictness, "')),
        (stop_problems, text("words", '{ stop: "balanced", threshold: 0.95,', '{ stop: "balanced", threshold: 0.9,')),
        (keyboard_problems, proof("keyboard/live-graph.spec.ts", 'registerCovered("CANVAS_ACTIONS", "overlay-dismiss-cluster-explain")', "void 0")),
        # Anchored on a line of the list that stays (GG2h3 offers the manual link and split, so their lines left it).
        (keyboard_problems, text("actions", '"menu-item-view-messages": "GG3d1",', '"menu-item-view-messages": "GG3d1",\n  "menu-item-explain-cluster": "GG2g2",')),
        (parity_problems, put("parity", base["parity"] + "  - id: scripts-off-cluster-explanation\n")),
        (parity_problems, put("parity_diff", "")),
        (move_problems, put("old_view", True)),
        (move_problems, put("overlay", 'import { explanationBasis, visiblePairs } from "../resolution/explainView";')),
    ]
    for check, change in plants:
        assert check(base) == [], check.__name__
        assert check(planted(change)) != [], (check.__name__, change)


def test_rs19_the_world_check_is_red_for_a_planted_fault(routes_run: tuple[dict[str, Any], dict[str, Any], dict[str, Any]]) -> None:
    """The fixture's world with one thing changed is found: a hidden record's pair sent to the analyst, the actor's figures on every
    reader's stream, a refusal made soft, the right and the gate's order swapped, a stale group answered."""
    data, real, refused = routes_run
    assert world_problems(data, real, refused) == []

    def plant(change: Callable[[dict[str, Any]], None]) -> list[str]:
        copied = copy.deepcopy(data)
        change(copied)
        return world_problems(copied, real, refused)

    hidden = next(p for p in data["answers"]["explain"]["cleared|0.95|p-dana-1"]["pairs"] if "p-dana-s" in (p["node_a"], p["node_b"]))
    assert plant(lambda d: d["answers"]["explain"]["analyst|0.95|p-dana-1"]["pairs"].append(hidden))
    assert plant(lambda d: d["answers"]["pushed"]["analyst|0.99|0.95|viewer"].update(merged=1, affected=3))
    assert plant(lambda d: d["refusals"]["put"]["viewer"].__setitem__("status", 200))
    assert plant(lambda d: d["refusals"]["threshold"].__setitem__("no_right_no_case", d["refusals"]["threshold"]["no_case"]))
    assert plant(lambda d: d["refusals"]["explain"].__setitem__("stale", {**d["refusals"]["explain"]["stale"], "status": 200, "body": d["answers"]["explain"]["analyst|0.95|p-dana-1"]}))
