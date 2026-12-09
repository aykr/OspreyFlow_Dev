"""A demo seed's load, recorded in the dataset's loads (the owner's R208, B5 option (a), 9 December 2026; the visual
sweep's F09b: Load data said "0 sources · 0 pipelines · no run yet" over a dataset the demo seed had loaded;
`spec/09_INGEST_STUDIO.md` section 1.2, "A demo seed's load").

The HMP and Ledger seeds write the graph directly, with no pipeline, so nothing recorded that they had loaded anything. Now
each writes one `dataset_loads` row when it adds something: finished, no steps, the seed by its dataset's name, the items
and links it wrote, and the markings it wrote them at. It goes through the store's own `start`, the call a Studio load's
record goes through. The routes are the Studio loads' own (`edit_pipelines`, the dataset's gate), so a reader without that
right sees nothing more than before. **The counts are withheld as a person's load's are** (the review of 21e545aea, S1;
rules 3 and 7; `load_records.may_see_counts`): a count includes every element the seed wrote, so it is shown only to a
reader who may view every marking the seed wrote at.

What a mistake would do, and the case that catches it:
- the seed's load not listed, or listed without what the seed wrote                                       -> SD1
- a reader without `edit_pipelines`, or of another unit, shown it                                          -> SD2
- its report read as pipelines run ("No run order was stored") rather than as the seed's                   -> SD3
- a seed run again that added nothing writes a second record                                               -> SD4
- the counts are not the distinct items and links the seed wrote, through the stamping graph the seeds
  build (a node written twice counted twice; `insert_nodes` or a bulk load's links missed), or its
  markings not recorded                                                                                     -> SD5
- the counting graph not a `BulkGraphLoader` where its store is one, so `stamping` takes the slow path; or
  one where its store is not                                                                                -> SD6
- a reader below a marking the seed wrote at shown the counts, which count what they may not see (S1)     -> SD7
- a seed's record with counts and no markings shown, though nothing says they are viewable                 -> SD8

**What stands in** (rule 15): the load store is the real in-memory one, the app and `get_principal` are real, and the
recipe store answers as the real one does. Under the counting graph is a store that answers the port's writes with their
ids (a repeated write returns the id it already has); SD5 and SD6 go through the real `stamping`, whose choice of class is
the one the seeds get (`isinstance(inner, BulkGraphLoader)`, a static lookup on Python 3.12). The Postgres store is
`test_recipe_runs.py`'s live case SD9 (marked `store`).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

import inspect
from collections.abc import Iterator, Sequence
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.testclient import TestClient
from ontology.handling import load_uk_le_scheme
from ontology.packs import load_deployment_ontology
from ports.graph import BulkEdgeResult, BulkGraphLoader
from schemas.domain import (
    EdgeWrite,
    Handling,
    NodeWrite,
    Principal,
    Provenance,
    ProvenanceState,
    SourceRef,
)
from scripts.case_seed import BulkCountingGraph, CountingGraph, counting
from services.api.app import app
from services.api.dataset_loads import (
    InMemoryDatasetLoadStore,
    SeedRecord,
    record_a_seed,
)
from services.api.dataset_scope import (
    BulkDatasetStampingGraph,
    DatasetStampingGraph,
    stamping,
)
from services.api.datasets import Dataset, InMemoryDatasetStore

DATASET = "hmp"
AT = datetime(2026, 12, 9, 7, 30, tzinfo=UTC)
SEEDER = Principal(id="hmp-seed-worker", clearance="SECRET", org_unit="north")
OFFICIAL = Handling(classification="OFFICIAL", handling_code="P", originator="north", owning_unit="north")
SENSITIVE = Handling(classification="OFFICIAL-SENSITIVE", handling_code="P", originator="north", owning_unit="north")
SECRET = Handling(classification="SECRET", handling_code="P", originator="north", owning_unit="north")
PEOPLE = {
    # North, Edit pipelines, cleared OFFICIAL: below the HMP seed's one SECRET link (the review's S1).
    "bea": Principal(id="bea", clearance="OFFICIAL", org_unit="north", roles=["data_engineer"]),
    # North, Edit pipelines, cleared SECRET.
    "sam": Principal(id="sam", clearance="SECRET", org_unit="north", roles=["data_engineer"]),
    "ana": Principal(id="ana", clearance="SECRET", org_unit="north", roles=["analyst"]),
    "cy": Principal(id="cy", clearance="SECRET", org_unit="south", roles=["data_engineer"]),
}
CASES = {
    "bea": {"case-b": [DATASET]},
    "sam": {"case-s": [DATASET]},
    "ana": {"case-n": [DATASET]},
    "cy": {"case-c": [DATASET]},
}
SHOWN = {"name": "HMP fixture", "items": 1203, "links": 2210, "withheld": False}
WITHHELD = {"name": "HMP fixture", "items": None, "links": None, "withheld": True}


class _Recipes:
    async def list_all(self, principal: Principal) -> list[Any]:
        return []


class _Ledger:
    """`RecipeRunStore.get`: a seed's load has no run, so nothing is ever read."""

    async def get(self, run_id: str) -> None:
        return None


class _Resolver:
    async def resolve_principal(self, token: str) -> Principal:
        return PEOPLE[token]


class _Cases:
    async def list_for(self, principal: Principal) -> list[tuple[Any, str]]:
        return [(SimpleNamespace(id=c, name=c), "editor") for c in CASES[principal.id]]


@pytest.fixture
def world(monkeypatch: pytest.MonkeyPatch) -> Iterator[SimpleNamespace]:
    datasets = InMemoryDatasetStore()
    datasets.add(
        Dataset(id=DATASET, name="HMP fixture", owning_unit="north", created_at=AT, created_by=SEEDER.id)
    )
    for reads in CASES.values():
        for case, ids in reads.items():
            datasets.cases[case] = list(ids)
    loads = InMemoryDatasetLoadStore()
    state = {
        "principal_resolver": _Resolver(), "investigations": _Cases(), "datasets": datasets,
        "studio_recipes": _Recipes(), "dataset_loads": loads, "recipe_runs": _Ledger(),
        "handling_scheme": load_uk_le_scheme(), "ontology": load_deployment_ontology(),
    }  # fmt: skip
    for name, value in state.items():
        monkeypatch.setattr(app.state, name, value, raising=False)
    yield SimpleNamespace(client=TestClient(app), loads=loads)


def _get(world: SimpleNamespace, path: str = "", person: str = "bea") -> Any:
    return world.client.get(
        f"/v1/datasets/{DATASET}/loads{path}", headers={"Authorization": f"Bearer {person}"}
    )


async def _seeded(
    world: SimpleNamespace,
    items: int = 1203,
    links: int = 2210,
    markings: Sequence[Handling] = (OFFICIAL,),
) -> Any:
    return await record_a_seed(
        world.loads, dataset_id=DATASET, investigation_id="case-hmp", seeder=SEEDER,
        seed=SeedRecord(name="HMP fixture", items=items, links=links, markings=list(markings)), at=AT,
    )  # fmt: skip


async def test_sd1_the_seeds_load_is_listed_with_what_it_wrote(world: SimpleNamespace) -> None:
    """SD1. Red with no seed on the load's line."""
    await _seeded(world)
    answer = _get(world)
    assert answer.status_code == 200, answer.text
    (line,) = answer.json()["loads"]
    assert line["seed"] == SHOWN
    assert line["started_at"].startswith("2026-12-09T07:30")
    assert (line["status"], line["ran"], line["failed"], line["not_run"]) == ("finished", 0, 0, 0)


async def test_sd2_a_reader_without_edit_pipelines_or_of_another_unit_is_not_shown_it(
    world: SimpleNamespace,
) -> None:
    """SD2 (rules 3 and 4). Red if the seed's load were listed to another unit."""
    await _seeded(world)
    assert _get(world, person="ana").status_code == 403
    # Another unit's reader: the dataset's own gate refuses it as a dataset not found, before the load's own
    # unit filter is reached; either way the seed's load is not shown.
    other = _get(world, person="cy")
    assert other.status_code in (200, 404), other.text
    assert other.status_code == 404 or other.json()["loads"] == []


async def test_sd3_its_report_says_the_seed_loaded_it_not_pipelines(world: SimpleNamespace) -> None:
    """SD3. Red with the report's words the pipelines' ("No run order was stored ...")."""
    load = await _seeded(world)
    report = _get(world, f"/{load.load_id}").json()
    assert report["seed"] == SHOWN
    assert report["order_words"] == "Loaded by the demo seed, not by a pipeline."
    assert report["steps"] == []


async def test_sd4_a_seed_that_added_nothing_writes_no_record(world: SimpleNamespace) -> None:
    """SD4: a seed run again over a store that already holds its data ("already here") adds nothing, and records
    nothing. Red with a record written for nothing."""
    await _seeded(world)
    assert await _seeded(world, items=0, links=0) is None
    assert len(_get(world).json()["loads"]) == 1


async def test_sd7_a_reader_below_a_marking_the_seed_wrote_at_is_given_no_counts(world: SimpleNamespace) -> None:
    """SD7 (the review's S1; rules 3 and 7): the HMP seed writes one SECRET link among OFFICIAL elements. A reader
    cleared OFFICIAL, with Edit pipelines in the seeder's unit, is shown the load but not its counts, in the list and
    the report; a reader cleared SECRET is shown them. Red with the counts shown to every reader of the load."""
    load = await _seeded(world, markings=[OFFICIAL, SECRET])
    (line,) = _get(world, person="bea").json()["loads"]
    assert line["seed"] == WITHHELD
    assert _get(world, f"/{load.load_id}", person="bea").json()["seed"] == WITHHELD
    (cleared,) = _get(world, person="sam").json()["loads"]
    assert cleared["seed"] == SHOWN
    assert _get(world, f"/{load.load_id}", person="sam").json()["seed"] == SHOWN


async def test_sd8_a_seed_record_with_counts_and_no_markings_is_withheld(world: SimpleNamespace) -> None:
    """SD8: counts with no marking recorded cannot be shown to be viewable, so they are withheld, as a run's are for a
    marking the scheme does not know. Red with an empty markings list read as nothing to judge."""
    await _seeded(world, markings=[])
    (line,) = _get(world, person="sam").json()["loads"]
    assert line["seed"] == WITHHELD


WHEN = datetime(2026, 12, 9, 7, 0, tzinfo=UTC)
PROVENANCE = Provenance(
    state=ProvenanceState.ASSERTED,
    sources=[SourceRef(document_id="hmp-fixture", locator="x", excerpt_hash="")],
    first_seen=WHEN,
)


def _node(node_id: str, handling: Handling = OFFICIAL) -> NodeWrite:
    return NodeWrite(
        id=node_id, type="Person", properties={"family_name": "Test"}, provenance=PROVENANCE,
        handling=handling, created_by="hmp-seed-worker", created_at=WHEN,
    )  # fmt: skip


def _edge(edge_id: str, source: str, target: str, handling: Handling = OFFICIAL) -> EdgeWrite:
    return EdgeWrite(
        id=edge_id, type="ASSOCIATE_OF", source=source, target=target, properties={}, provenance=PROVENANCE,
        handling=handling, created_by="hmp-seed-worker", created_at=WHEN,
    )  # fmt: skip


class _Store:
    """The adapter's writes as the store answers them: each element's id, the id it already has for one held
    (keyed by the pair for a link, as the store merges a pair). No bulk capability."""

    def __init__(self) -> None:
        self.ids: dict[str, str] = {}

    def _id(self, key: str, wanted: str) -> str:
        return self.ids.setdefault(key, wanted)

    async def upsert_nodes(self, nodes: Sequence[NodeWrite], tx: Any) -> list[str]:
        return [self._id(f"n:{n.properties['family_name']}:{n.id}", n.id) for n in nodes]

    async def insert_nodes(self, nodes: Sequence[NodeWrite], tx: Any) -> list[str]:
        return [self._id(f"n:{n.properties['family_name']}:{n.id}", n.id) for n in nodes]

    async def upsert_edges(self, edges: Sequence[EdgeWrite], tx: Any) -> list[str]:
        return [self._id(f"e:{e.source}:{e.target}", e.id) for e in edges]

    async def find_node(self, *_: object) -> None:
        return None


class _BulkStore(_Store):
    """The same store, a `BulkGraphLoader` (as the ArcadeDB adapter is): `bulk_load_edges` declared on the class."""

    async def bulk_load_edges(self, edges: Sequence[EdgeWrite], **_: Any) -> BulkEdgeResult:
        return BulkEdgeResult(written=[self._id(f"e:{e.source}:{e.target}", e.id) for e in edges])


async def test_sd5_the_counts_and_markings_are_the_distinct_writes_through_the_seeds_stamping_graph() -> None:
    """SD5 (the review's S2): the graph as the seeds build it, `stamping(counting(store))`. Red when a node written
    twice counts twice, when `insert_nodes` or a bulk load's links are missed, or when a marking is not recorded."""
    counted = counting(_BulkStore())
    graph = stamping(counted, dataset=DATASET)  # type: ignore[arg-type]
    assert isinstance(graph, BulkDatasetStampingGraph)
    await graph.upsert_nodes([_node("a"), _node("b")], "tx")
    await graph.insert_nodes([_node("c", SENSITIVE)], "tx")
    await graph.upsert_nodes([_node("a")], "tx")  # a again: the same item
    await graph.upsert_edges([_edge("e1", "a", "b")], "tx")
    await graph.bulk_load_edges([_edge("e2", "b", "c"), _edge("e3", "a", "b")])  # a-b again: the same link
    assert (counted.items, counted.links) == (3, 2)
    assert sorted(m.classification for m in counted.markings) == ["OFFICIAL", "OFFICIAL-SENSITIVE"]
    assert await graph.find_node("Person", "x", "y") is None  # anything else is the store's own


def test_sd6_the_seeds_stamping_graph_is_bulk_exactly_when_its_store_is() -> None:
    """SD6 (the review's S2): `stamping` asks `isinstance(inner, BulkGraphLoader)`, which looks the method up
    statically, so a method passed on by `__getattr__` does not count. Red with `bulk_load_edges` only forwarded (the
    bulk store's seeds would take the slow path), or declared on the plain counter (a store with none would be asked)."""
    bulk = counting(_BulkStore())
    plain = counting(_Store())
    assert isinstance(bulk, BulkCountingGraph)
    assert isinstance(bulk, BulkGraphLoader)
    assert type(stamping(bulk, dataset=DATASET)) is BulkDatasetStampingGraph  # type: ignore[arg-type]
    assert type(plain) is CountingGraph
    assert not isinstance(plain, BulkGraphLoader)
    assert type(stamping(plain, dataset=DATASET)) is DatasetStampingGraph  # type: ignore[arg-type]
    with pytest.raises(AttributeError):
        inspect.getattr_static(plain, "bulk_load_edges")
