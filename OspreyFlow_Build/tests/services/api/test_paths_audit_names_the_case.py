"""SE9l (security, Conduit; the gap paper's SE-PF; the owner's S1 of 29 November 2026): the
pathfinder's audit row names the case it was asked under, as every other case read does.

`POST /v1/investigations/{id}/paths` has been under the case since ADR-099 (its
`InvestigationViewerDep` gate, and the principal scoped to the case's datasets), but its row named
no case, so "what was read under this case" missed every path search made in it. **The sibling
copied is `connections_route`** (Find connections, ADR-116, "under the case, as the pathfinder is"):
`principal`, `action`, `investigation_id`, `resolved_query` and `result_cardinality`, and nothing
else. Every expected row here is read from that sibling run over the same stores, never written down
alone.

The real app, `require_right`, the case gate and the routes run. The stand-ins refuse as the real
ones do (rule 15):
- the case store reads another unit, no level and no such case all as missing, as `get_authorized`
  does;
- the audit writer takes exactly the real `AuditWriter.record`'s keywords, bound against its own
  signature, so a row with a keyword the real writer has no column for is refused here as there; and
  it can be down, raising the real `AuditWriteError`;
- the graph answers each reader only what the reader may see, as the adapter does (rule 3). **That
  filtering is the adapter's and is not proved here**: `PathBuilder` injects `has_access` on every
  hop (`graph_arcadedb/builders.py`), and the conformance suite's
  `test_unauthorised_path_length_matches_a_graph_without_the_hidden_hop` holds it on the real store.
  What this file proves of the read is the route's part: it passes the reader through and counts
  only what it answered.

Each case asserts the whole list of rows the one request wrote, so a second row fails it as a
missing one does."""

from __future__ import annotations

import inspect
from collections.abc import Iterator
from datetime import UTC, datetime
from typing import Any

import pytest
from fastapi.testclient import TestClient
from services.api.app import app, get_audit, get_graph, get_investigations, get_principal
from services.api.audit import AuditWriteError, AuditWriter
from services.api.investigations import AccessLevel, Investigation, InvestigationNotFoundError

from schemas.domain import (
    AuditStub,
    Edge,
    Node,
    Path,
    PathRequest,
    Principal,
    Provenance,
    ProvenanceState,
    RoutesAtLength,
    SourceRef,
)

CASE = "inv-1"
NO_SUCH_CASE = "inv-that-is-not"


def _person(
    name: str,
    *,
    unit: str = "unit-1",
    clearance: str = "SECRET",
    roles: tuple[str, ...] = ("analyst",),
) -> Principal:
    return Principal(id=name, clearance=clearance, org_unit=unit, roles=list(roles))


VIEWER = _person("bob")
LOW = _person("lin", clearance="OFFICIAL")
NO_LEVEL = _person("carol")
OTHER_UNIT = _person("eve", unit="unit-2")
NO_RIGHT = _person("dan", roles=())

GRANTS = {
    VIEWER.id: AccessLevel.VIEWER,
    LOW.id: AccessLevel.VIEWER,
    NO_RIGHT.id: AccessLevel.VIEWER,
}

REFUSED_AT_THE_LEVEL = {
    "no level on the case": (NO_LEVEL, CASE),
    "another unit": (OTHER_UNIT, CASE),
    "no such case": (VIEWER, NO_SUCH_CASE),
}

#: Synthetic routes from a supplier to a delivery: two pass a depot marked above the low reader's
#: clearance, and one passes only an order everyone may see.
CLASSIFICATION = {
    "supplier-1": "OFFICIAL",
    "depot-9": "SECRET",
    "order-4": "OFFICIAL",
    "delivery-7": "OFFICIAL",
}
ROUTES = [
    ["supplier-1", "depot-9", "delivery-7"],
    ["supplier-1", "order-4", "depot-9", "delivery-7"],
    ["supplier-1", "order-4", "delivery-7"],
]
RANK = {"OFFICIAL": 0, "SECRET": 1}


def _provenance() -> Provenance:
    return Provenance(
        state=ProvenanceState.ASSERTED,
        sources=[SourceRef(document_id="doc-1", locator="p.1", excerpt_hash="a" * 64)],
        first_seen=datetime(2026, 1, 1, tzinfo=UTC),
    )


def _handling(classification: str) -> Any:
    return {
        "classification": classification,
        "handling_code": "P",
        "originator": "unit-1",
        "owning_unit": "unit-1",
    }


def _stub() -> AuditStub:
    return AuditStub(created_at=datetime(2026, 1, 1, tzinfo=UTC), created_by="loader-1")


def _path(ids: list[str]) -> Path:
    nodes = [
        Node(
            id=i,
            type="Supplier",
            provenance=_provenance(),
            handling=_handling(CLASSIFICATION[i]),
            audit=_stub(),
        )
        for i in ids
    ]
    edges = [
        Edge(
            id=f"{a}>{b}",
            type="SUPPLIES",
            source=a,
            target=b,
            provenance=_provenance(),
            handling=_handling("OFFICIAL"),
            audit=_stub(),
        )
        for a, b in zip(ids, ids[1:], strict=False)
    ]
    return Path(nodes=nodes, edges=edges, length=len(edges))


class _Graph:
    """Answers each reader only the routes every node of which the reader may see, as the adapter's
    `has_access` on every hop does; `unfiltered` is what a store that did not filter would hold."""

    def __init__(self) -> None:
        self.asked_for: list[Principal] = []

    def _visible(self, principal: Principal, wanted: list[list[str]]) -> list[Path]:
        allowed = RANK[principal.clearance]
        return [_path(r) for r in wanted if all(RANK[CLASSIFICATION[n]] <= allowed for n in r)]

    async def paths(self, req: PathRequest, principal: Principal) -> list[Path]:
        self.asked_for.append(principal)
        wanted = [
            r
            for r in ROUTES
            if r[0] == req.source and r[-1] == req.target and len(r) - 1 <= req.max_hops
        ]
        return self._visible(principal, wanted)[: req.k]

    async def paths_at_length(
        self,
        source: str,
        target: str,
        length: int,
        limit: int,
        principal: Principal,
        *,
        edge_types: list[str] | None = None,
    ) -> RoutesAtLength:
        self.asked_for.append(principal)
        wanted = [r for r in ROUTES if r[0] == source and r[-1] == target and len(r) - 1 == length]
        found = self._visible(principal, wanted)
        return RoutesAtLength(length=length, paths=found[:limit], more=len(found) > limit)


_RECORD = inspect.signature(AuditWriter.record)


class _Audit:
    """The real writer's keywords and no others (bound against `AuditWriter.record`'s own signature,
    so a keyword it has no column for is a `TypeError` here as there), and the real writer's failure
    when the stream is down."""

    def __init__(self) -> None:
        self.rows: list[dict[str, Any]] = []
        self.down = False

    async def record(self, **kwargs: Any) -> None:
        _RECORD.bind(self, **kwargs)
        if self.down:
            raise AuditWriteError("the audit stream is down")
        self.rows.append(kwargs)


class _Cases:
    """`get_authorized` as the real store reads it: another unit, no level and no such case are all
    missing."""

    def __init__(self) -> None:
        self.asked: list[str] = []

    async def get_authorized(
        self, investigation_id: str, principal: Principal, *, need: AccessLevel
    ) -> Investigation:
        self.asked.append(investigation_id)
        level = GRANTS.get(principal.id)
        if (
            investigation_id != CASE
            or principal.org_unit != "unit-1"
            or level is None
            or level.rank < need.rank
        ):
            raise InvestigationNotFoundError(investigation_id)
        return Investigation(
            id=CASE,
            name="Deliveries for a supplier",
            created_at=datetime(2026, 1, 1, tzinfo=UTC),
            created_by="alice",
            owning_unit="unit-1",
        )


class _World:
    def __init__(self) -> None:
        self.graph = _Graph()
        self.audit = _Audit()
        self.cases = _Cases()
        self.who = VIEWER
        app.dependency_overrides[get_graph] = lambda: self.graph
        app.dependency_overrides[get_audit] = lambda: self.audit
        app.dependency_overrides[get_investigations] = lambda: self.cases
        app.dependency_overrides[get_principal] = lambda: self.who
        self.client = TestClient(app)

    def post(
        self, who: Principal, case: str, route: str, body: dict[str, Any]
    ) -> tuple[Any, list[dict[str, Any]]]:
        """The answer, and every audit row this one request wrote."""
        self.who = who
        self.audit.rows.clear()
        response = self.client.post(f"/v1/investigations/{case}/{route}", json=body)
        return response, list(self.audit.rows)

    def paths(
        self, who: Principal, case: str = CASE, **over: Any
    ) -> tuple[Any, list[dict[str, Any]]]:
        return self.post(
            who,
            case,
            "paths",
            {"source": "supplier-1", "target": "delivery-7", "max_hops": 3, "k": 3, **over},
        )

    def connections(self, who: Principal, case: str = CASE) -> tuple[Any, list[dict[str, Any]]]:
        return self.post(
            who, case, "connections", {"source": "supplier-1", "target": "delivery-7", "degree": 2}
        )


@pytest.fixture
def world() -> Iterator[_World]:
    before = dict(app.dependency_overrides)
    yield _World()
    app.dependency_overrides.clear()
    app.dependency_overrides.update(before)


def test_the_sibling_writes_the_shape_this_file_copies(world: _World) -> None:
    """The reference itself, so a change to `connections_route` is seen here as that, not as a fault
    in the pathfinder."""
    response, rows = world.connections(VIEWER)
    assert response.status_code == 200, response.text
    assert rows == [
        {
            "principal": VIEWER,
            "action": "connections",
            "investigation_id": CASE,
            "resolved_query": {
                "source": "supplier-1",
                "target": "delivery-7",
                "degree": 2,
                "edge_types": None,
            },
            "result_cardinality": 2,
        }
    ]


def test_1_a_granted_path_search_writes_one_row_naming_the_case(world: _World) -> None:
    response, rows = world.paths(VIEWER)
    assert response.status_code == 200, response.text
    assert len(rows) == 1
    assert rows[0]["action"] == "paths"
    assert rows[0]["investigation_id"] == CASE


def test_2_the_row_is_the_siblings_shape_and_no_more(world: _World) -> None:
    _, sibling = world.connections(VIEWER)
    response, rows = world.paths(VIEWER)
    assert response.status_code == 200, response.text
    assert rows == [
        {
            **sibling[0],
            "action": "paths",
            "resolved_query": {
                "source": "supplier-1",
                "target": "delivery-7",
                "max_hops": 3,
                "k": 3,
                "edge_types": None,
            },
            "result_cardinality": 3,
        }
    ]
    assert set(rows[0]) == set(sibling[0])


@pytest.mark.parametrize("refusal", sorted(REFUSED_AT_THE_LEVEL))
def test_3_a_search_the_case_gate_refuses_writes_the_gates_one_row_and_no_paths_row(
    world: _World, refusal: str
) -> None:
    """As for every case route: the gate's `access_denied` row, the same answer the sibling gives,
    and the graph never asked."""
    who, case = REFUSED_AT_THE_LEVEL[refusal]
    sibling_response, sibling = world.connections(who, case)
    response, rows = world.paths(who, case)
    assert response.status_code == 404
    assert response.content == sibling_response.content
    assert len(sibling) == 1 and sibling[0]["action"] == "access_denied"
    assert rows == sibling
    assert world.graph.asked_for == []


def test_4_without_the_investigate_right_it_is_refused_and_no_paths_row_is_written(
    world: _World,
) -> None:
    response, rows = world.paths(NO_RIGHT)
    assert response.status_code == 403
    assert response.json() == {"detail": {"error": "right_required", "right": "investigate"}}
    assert [r for r in rows if r["action"] == "paths"] == []
    assert world.graph.asked_for == []
    assert world.cases.asked == []


def test_5_access_control_a_low_reader_is_answered_and_counted_only_what_they_may_see(
    world: _World,
) -> None:
    """Rule 4, the read. The low reader is answered the one route through the order, never a route
    through the depot, and the row counts the one route they were answered, not the three the store
    holds. The route passes the reader it was given, not another."""
    high, high_rows = world.paths(VIEWER)
    low, low_rows = world.paths(LOW)
    assert (high.status_code, low.status_code) == (200, 200)
    assert len(high.json()) == 3
    assert [[n["id"] for n in p["nodes"]] for p in low.json()] == [
        ["supplier-1", "order-4", "delivery-7"]
    ]
    assert "depot-9" not in low.text
    assert low_rows == [{**high_rows[0], "principal": LOW, "result_cardinality": 1}]
    assert world.graph.asked_for == [VIEWER, LOW]
    assert "depot-9" not in repr(low_rows)


def test_6_with_the_audit_stream_down_the_search_is_not_answered(world: _World) -> None:
    """`spec/03` §8: the audit stream unavailable, reads are rejected; no route of the case reaches
    the answer."""
    world.audit.down = True
    response, _ = world.paths(VIEWER)
    assert response.status_code == 503, response.text
    assert response.json()["error"] == "audit_unavailable"
    assert "supplier-1" not in response.text


def test_the_stand_in_writer_refuses_a_keyword_the_real_writer_has_no_column_for(
    world: _World,
) -> None:
    """Rule 15: the fake refuses what the real one refuses, so a row carrying an extra field could
    not pass case 2 here by being accepted by a more permissive fake."""
    import asyncio

    with pytest.raises(TypeError):
        asyncio.run(
            world.audit.record(
                principal=VIEWER,
                action="paths",
                resolved_query={},
                result_cardinality=0,
                node_ids=["x"],
            )
        )
    asyncio.run(
        world.audit.record(
            principal=VIEWER,
            action="paths",
            resolved_query={},
            result_cardinality=0,
            investigation_id=CASE,
        )
    )
