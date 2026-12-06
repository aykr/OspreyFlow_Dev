"""What a request reads and writes into (`06_DECISIONS.md` ADR-099 decisions 4 to 6).

What a mistake here would do, and the case that catches it:

- a request outside a case reading unlimited would search every dataset again, as the owner
  reported (`test_outside_a_case_a_request_reads_no_dataset`);
- a case's request reading another case's datasets
  (`test_a_case_request_reads_that_cases_datasets`);
- something the Conduit writes for a case vanishing from it as it is written
  (`test_a_write_made_for_a_case_belongs_to_its_dataset`);
- a write that names its datasets being restamped
  (`test_a_write_that_names_its_datasets_keeps_them`);
- a stored body of another dataset reaching a case through the working set's own projection,
  which is not a graph read
  (`test_the_working_sets_projection_leaves_out_another_datasets_node_and_link`).

These run the real `get_principal` through FastAPI, with only the token resolver and the dataset
store standing in, because the case's datasets reach the write through a context variable set in
that dependency: a test of the parts alone could not show it arrives.
"""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from services.api.app import PrincipalDep
from services.api.dataset_scope import (
    CompositeReadOnlyError,
    DatasetStampingGraph,
    UnknownDatasetError,
    case_datasets,
)
from services.api.datasets import Dataset, InMemoryDatasetStore
from services.api.working_set.models import DeltaAdd
from services.api.working_set.service import WorkingSetService
from services.ingest.ceiling import AboveTheDeploymentCeiling

from schemas.domain import (
    AuditStub,
    Edge,
    EdgeWrite,
    Handling,
    Node,
    NodeWrite,
    Principal,
    Provenance,
    ProvenanceState,
    SourceRef,
)

from .working_set.fakes import FakeWorkingSetStore
from .working_set.test_visible_link import SCHEME

ANALYST = Principal(id="analyst-1", clearance="OFFICIAL", org_unit="unit-1")
HANDLING = {
    "classification": "OFFICIAL",
    "handling_code": "P",
    "originator": "u",
    "owning_unit": "u",
}
PROVENANCE = Provenance(
    state=ProvenanceState.ASSERTED,
    sources=[SourceRef(document_id="d", locator="p.1", excerpt_hash="a" * 64)],
    first_seen=datetime(2026, 1, 1, tzinfo=UTC),
)


class _Resolver:
    async def resolve_principal(self, token: str) -> Principal:
        return self.resolve(token)

    def resolve(self, token: str) -> Principal:
        return ANALYST


class _RecordingGraph:
    def __init__(self) -> None:
        self.nodes: list[NodeWrite] = []
        self.edges: list[EdgeWrite] = []

    async def upsert_nodes(self, nodes: list[NodeWrite], tx: Any) -> list[str]:
        self.nodes.extend(nodes)
        return [n.id for n in nodes]

    async def upsert_edges(self, edges: list[EdgeWrite], tx: Any) -> list[str]:
        self.edges.extend(edges)
        return [e.id for e in edges]


def _write(node_id: str, datasets: list[str] | None = None) -> NodeWrite:
    return NodeWrite(
        id=node_id,
        type="Person",
        properties={"family_name": "X"},
        provenance=PROVENANCE,
        handling=HANDLING,  # type: ignore[arg-type]
        created_by="analyst-1",
        created_at=datetime(2026, 1, 1, tzinfo=UTC),
        datasets=datasets or [],
    )


@pytest.fixture
def probe() -> tuple[TestClient, _RecordingGraph]:
    store = InMemoryDatasetStore()
    for dataset_id in ("fixture", "enron"):
        store.add(
            Dataset(
                id=dataset_id,
                name=dataset_id,
                owning_unit="unit-1",
                created_at=datetime(2026, 1, 1, tzinfo=UTC),
                created_by="seed",
            )
        )
    store.cases["case-f"] = ["fixture"]
    store.cases["case-both"] = ["enron", "fixture"]
    inner = _RecordingGraph()
    graph = DatasetStampingGraph(inner)  # type: ignore[arg-type]

    app = FastAPI()
    app.state.principal_resolver = _Resolver()
    app.state.datasets = store

    @app.get("/v1/investigations/{investigation_id}/probe")
    async def in_a_case(investigation_id: str, principal: PrincipalDep) -> dict[str, Any]:
        return {"datasets": principal.datasets, "writes_into": case_datasets()}

    @app.post("/v1/investigations/{investigation_id}/probe")
    async def write_in_a_case(investigation_id: str, principal: PrincipalDep) -> dict[str, Any]:
        await graph.upsert_nodes([_write("plain"), _write("named", ["enron"])], "tx")
        return {}

    @app.get("/v1/probe")
    async def outside(principal: PrincipalDep) -> dict[str, Any]:
        return {"datasets": principal.datasets, "writes_into": case_datasets()}

    @app.post("/v1/probe")
    async def write_outside(principal: PrincipalDep) -> dict[str, Any]:
        await graph.upsert_nodes([_write("outside")], "tx")
        return {}

    client = TestClient(app, headers={"Authorization": "Bearer token"})
    return client, inner


def test_outside_a_case_a_request_reads_no_dataset(probe) -> None:  # type: ignore[no-untyped-def]
    client, _ = probe
    assert client.get("/v1/probe").json() == {"datasets": [], "writes_into": None}


def test_a_case_request_reads_that_cases_datasets(probe) -> None:  # type: ignore[no-untyped-def]
    """Scoping writes nothing: these cases were recorded with no layer, and none is made for a
    read (it comes before the route's level check; the second review's must-fix 3)."""
    client, _ = probe
    store = client.app.state.datasets
    assert client.get("/v1/investigations/case-f/probe").json()["datasets"] == ["fixture"]
    both = client.get("/v1/investigations/case-both/probe").json()
    assert both == {"datasets": ["enron", "fixture"], "writes_into": ["enron", "fixture"]}
    assert asyncio.run(store.layer_of_case("case-f")) is None
    # A case with no datasets recorded reads nothing, not everything.
    assert client.get("/v1/investigations/case-unknown/probe").json()["datasets"] == []


def test_a_write_made_for_a_case_belongs_to_its_dataset(probe) -> None:  # type: ignore[no-untyped-def]
    client, inner = probe
    client.post("/v1/investigations/case-f/probe")
    assert {n.id: n.datasets for n in inner.nodes}["plain"] == ["fixture"]


def test_a_write_that_names_its_datasets_keeps_them(probe) -> None:  # type: ignore[no-untyped-def]
    client, inner = probe
    client.post("/v1/investigations/case-f/probe")
    assert {n.id: n.datasets for n in inner.nodes}["named"] == ["enron"]


def test_a_write_outside_any_case_is_not_stamped(probe) -> None:  # type: ignore[no-untyped-def]
    client, inner = probe
    client.post("/v1/probe")
    assert {n.id: n.datasets for n in inner.nodes}["outside"] == []


def _node(node_id: str, datasets: list[str]) -> Node:
    return Node(
        id=node_id,
        type="Person",
        provenance=PROVENANCE,
        handling=HANDLING,  # type: ignore[arg-type]
        audit=AuditStub(created_at=datetime(2026, 1, 1, tzinfo=UTC), created_by="loader"),
        datasets=datasets,
    )


def _edge(edge_id: str, source: str, target: str, datasets: list[str]) -> Edge:
    return Edge(
        id=edge_id,
        type="ASSOCIATE_OF",
        source=source,
        target=target,
        provenance=PROVENANCE,
        handling=HANDLING,  # type: ignore[arg-type]
        audit=AuditStub(created_at=datetime(2026, 1, 1, tzinfo=UTC), created_by="loader"),
        datasets=datasets,
    )


def test_the_working_sets_projection_leaves_out_another_datasets_node_and_link() -> None:
    """The delta stream and a reconnect re-project stored bodies without a graph read, so the
    third axis is applied there too (`ontology.handling.principal_may_read`)."""
    service = WorkingSetService(None, FakeWorkingSetStore(), SCHEME)  # type: ignore[arg-type]
    both = ["enron", "fixture"]
    delta = DeltaAdd(
        seq=1,
        nodes=[_node("shared", both), _node("mine", ["fixture"]), _node("theirs", ["enron"])],
        edges=[
            _edge("e-mine", "shared", "mine", ["fixture"]),
            _edge("e-to-theirs", "shared", "theirs", ["fixture"]),
            _edge("e-theirs", "shared", "mine", ["enron"]),
        ],
    )
    in_fixture = ANALYST.model_copy(update={"datasets": ["fixture"]})
    projected = service.project_delta(delta, in_fixture)
    assert isinstance(projected, DeltaAdd)
    assert {n.id for n in projected.nodes} == {"shared", "mine"}
    assert {e.id for e in projected.edges} == {"e-mine"}
    unlimited = service.project_delta(delta, ANALYST)
    assert isinstance(unlimited, DeltaAdd) and len(unlimited.nodes) == 3


async def test_what_the_conduit_writes_onto_a_canvas_is_in_the_cases_dataset_there_too() -> None:
    """Seen on the owner's deployment: emails put on the canvas were in the Enron dataset in the
    graph but in none in the working set's copy, which the canvas is drawn from, so a reload or a
    live push held them back as hidden. `add_written` is the one way a Conduit write reaches a
    canvas, so it stamps the copy as `DatasetStampingGraph` stamps the write."""
    from services.api.dataset_scope import set_case_datasets

    store = FakeWorkingSetStore()
    service = WorkingSetService(None, store, SCHEME)  # type: ignore[arg-type]
    set_case_datasets(["enron", "fixture"])
    try:
        await service.add_written(
            "case-e",
            [_node("email:1", []), _node("named", ["fixture"])],
            [_edge("m1", "email:1", "named", [])],
            ANALYST,
        )
    finally:
        set_case_datasets(None)
    nodes = await store.source_fidelity_nodes("case-e")
    assert {n.id: n.datasets for n in nodes.values()} == {
        "email:1": ["enron"],
        "named": ["fixture"],
    }
    (link,) = (await store.source_fidelity_edges("case-e")).values()
    assert link.datasets == ["enron"]
    in_enron = ANALYST.model_copy(update={"datasets": ["enron"]})
    visible, _ = await service.visible_membership("case-e", in_enron)
    assert "email:1" in {n.id for n in visible}


async def test_the_stamping_graph_is_a_bulk_loader_exactly_when_what_it_wraps_is() -> None:
    """Seen on the owner's deployment: the Enron seed deleted its links to rewrite them and then
    refused, "this graph adapter does not offer bulk loading", because a wrapper passing the method
    on dynamically is not a `BulkGraphLoader` to Python's protocol check, which looks attributes up
    statically. Checked with that same `isinstance`, as `seed_support.write_graph` asks it."""
    from services.api.dataset_scope import stamping

    from ports.graph import BulkGraphLoader

    class _Bulk(_RecordingGraph):
        def __init__(self) -> None:
            super().__init__()
            self.bulk: list[EdgeWrite] = []

        async def bulk_load_edges(self, edges: list[EdgeWrite], **kwargs: Any) -> str:
            self.bulk.extend(edges)
            return "loaded"

    plain = stamping(_RecordingGraph(), dataset="enron")  # type: ignore[arg-type]
    assert not isinstance(plain, BulkGraphLoader)
    inner = _Bulk()
    bulky = stamping(inner, dataset="enron")  # type: ignore[arg-type]
    assert isinstance(bulky, BulkGraphLoader)
    link = EdgeWrite(
        id="l1",
        type="ASSOCIATE_OF",
        source="a",
        target="b",
        provenance=PROVENANCE,
        handling=HANDLING,  # type: ignore[arg-type]
        created_by="x",
        created_at=datetime(2026, 1, 1, tzinfo=UTC),
    )
    assert await bulky.bulk_load_edges([link], chunk_size=10) == "loaded"
    assert inner.bulk[0].datasets == ["enron"]


async def test_the_stamping_graph_passes_who_and_when_to_every_deletion_write() -> None:
    """SE9, rule 12 at the wrapper's call site: the revert, the withdrawal, a drawn item's
    withdrawal and a layer's withdrawal each reach the adapter with the `by` (and `at`) the caller
    gave. The plant: a pass-through that drops either (as the wrapper did before the slice) leaves
    the inner graph with None, and this fails for that write."""
    seen: list[tuple[str, Any, Any]] = []

    class _Deleting(_RecordingGraph):
        async def revert_elements(self, nodes: Any, edges: Any, tx: Any, **kw: Any) -> None:
            seen.append(("revert", kw.get("by"), kw.get("at")))

        async def withdraw_elements(
            self, nodes: Any, edges: Any, load_id: str, tx: Any, **kw: Any
        ) -> None:
            seen.append(("withdraw", kw.get("by"), kw.get("at")))

        async def withdraw_layer(self, dataset_id: str, withdrawal: str, tx: Any, **kw: Any) -> Any:
            seen.append(("layer", kw.get("by"), kw.get("at")))
            return None

    when = datetime(2026, 11, 22, 12, 0, tzinfo=UTC)
    from services.api.dataset_scope import stamping

    graph = stamping(_Deleting(), dataset="enron")  # type: ignore[arg-type]
    await graph.revert_elements(["n"], [], "tx", by="alice", at=when)
    await graph.withdraw_elements(["n"], [], "load-1", "tx", by="bob", at=when)
    await graph.withdraw_drawn(["n"], [], "w-1", "tx", by="carol")  # type: ignore[attr-defined]
    await graph.withdraw_layer("enron", "w-2", "tx", by="dana", at=when)
    assert seen == [
        ("revert", "alice", when),
        ("withdraw", "bob", when),
        ("withdraw", "carol", None),  # a drawn item's withdrawal names who; the store times it
        ("layer", "dana", when),
    ]


class _InsertingGraph(_RecordingGraph):
    def __init__(self) -> None:
        super().__init__()
        self.inserted: list[NodeWrite] = []

    async def insert_nodes(self, nodes: list[NodeWrite], tx: Any) -> list[str]:
        self.inserted.extend(nodes)
        return [n.id for n in nodes]


async def test_the_create_only_write_is_stamped_and_reaches_the_adapters_insert() -> None:
    """`DatasetStampingGraph.insert_nodes` (the owner's A12 ruling, 5 December 2026): stamped as
    `upsert_nodes` is, a write naming its own dataset kept, and sent to the adapter's create-only
    write, never to its upsert, which would merge into a node already holding the id."""
    inner = _InsertingGraph()
    graph = DatasetStampingGraph(inner, dataset="fixture")  # type: ignore[arg-type]
    assert await graph.insert_nodes([_write("plain"), _write("named", ["enron"])], "tx") == [
        "plain", "named",
    ]  # fmt: skip
    assert {n.id: n.datasets for n in inner.inserted} == {"plain": ["fixture"], "named": ["enron"]}
    assert inner.nodes == []


class _Registry:
    """The dataset store as the stamping graph asks it: which ids it knows, which are composites."""

    def __init__(self, known: set[str], composites: set[str] = frozenset()) -> None:  # type: ignore[assignment]
        self._known, self._composites = known, set(composites)

    async def known(self, dataset_ids: list[str]) -> set[str]:
        return self._known & set(dataset_ids)

    async def composites_among(self, dataset_ids: list[str]) -> set[str]:
        return self._composites & set(dataset_ids)


async def test_the_create_only_write_is_refused_into_a_composite_and_writes_nothing() -> None:
    """A write naming a composite's id is refused before the adapter's insert, as for an upsert
    (ADR-099 Amendment 15)."""
    inner = _InsertingGraph()
    graph = DatasetStampingGraph(inner, registry=_Registry({"blend"}, {"blend"}))  # type: ignore[arg-type]
    with pytest.raises(CompositeReadOnlyError):
        await graph.insert_nodes([_write("into-blend", ["blend"])], "tx")
    assert inner.inserted == []


async def test_the_create_only_write_is_refused_for_a_dataset_the_registry_does_not_know() -> None:
    inner = _InsertingGraph()
    graph = DatasetStampingGraph(inner, registry=_Registry({"enron"}))  # type: ignore[arg-type]
    with pytest.raises(UnknownDatasetError):
        await graph.insert_nodes([_write("into-nowhere", ["no-such-dataset"])], "tx")
    assert inner.inserted == []


async def test_the_create_only_write_is_refused_above_the_deployment_ceiling(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """ADR-148 decision 10's backstop, as for an upsert."""
    monkeypatch.setenv("OSPREY_HIGHEST_MARKING", "OFFICIAL")
    inner = _InsertingGraph()
    graph = DatasetStampingGraph(inner, dataset="fixture")  # type: ignore[arg-type]
    secret = _write("secret").model_copy(update={"handling": Handling(
        classification="SECRET", handling_code="P", originator="u", owning_unit="u")})  # fmt: skip
    with pytest.raises(AboveTheDeploymentCeiling):
        await graph.insert_nodes([secret], "tx")
    assert inner.inserted == []
