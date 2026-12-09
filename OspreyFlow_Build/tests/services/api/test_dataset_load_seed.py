"""A demo seed's load, recorded in the dataset's loads (the owner's R208, B5 option (a), 9 December 2026; the visual
sweep's F09b: Load data said "0 sources · 0 pipelines · no run yet" over a dataset the demo seed had loaded;
`spec/09_INGEST_STUDIO.md` section 1.2, "A demo seed's load").

The HMP and Ledger seeds write the graph directly, with no pipeline, so nothing recorded that they had loaded anything. Now
each writes one `dataset_loads` row when it adds something: finished, no steps, the seed by its dataset's name, and the
items and links it wrote. It goes through the store's own `start`, the call a Studio load's record goes through. The
routes are the Studio loads' own (`edit_pipelines`, the dataset's gate), so a reader without that right sees nothing more
than before.

What a mistake would do, and the case that catches it:
- the seed's load not listed, or listed without what the seed wrote                                       -> SD1
- a reader without `edit_pipelines`, or of another unit, shown it                                          -> SD2
- its report read as pipelines run ("No run order was stored") rather than as the seed's                   -> SD3
- a seed run again that added nothing writes a second record                                               -> SD4
- the counts are not the distinct items and links the seed wrote (a node written twice counted twice; a
  bulk load's links missed)                                                                                 -> SD5
- the counting graph claims a bulk loader its store does not have                                          -> SD6

**What stands in** (rule 15): the load store is the real in-memory one, the app and `get_principal` are real, and the
recipe store answers as the real one does; the graph under the counting wrapper is a fake that returns ids as the port
does (a repeated write returns the id it already has).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from collections.abc import Iterator, Sequence
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.testclient import TestClient
from ontology.handling import load_uk_le_scheme
from ontology.packs import load_deployment_ontology
from schemas.domain import Principal
from scripts.case_seed import CountingGraph
from services.api.app import app
from services.api.dataset_loads import (
    InMemoryDatasetLoadStore,
    SeedRecord,
    record_a_seed,
)
from services.api.datasets import Dataset, InMemoryDatasetStore

DATASET = "hmp"
AT = datetime(2026, 12, 9, 7, 30, tzinfo=UTC)
SEEDER = Principal(id="hmp-seed-worker", clearance="OFFICIAL", org_unit="north")
PEOPLE = {
    "bea": Principal(
        id="bea", clearance="OFFICIAL", org_unit="north", roles=["data_engineer"]
    ),
    "ana": Principal(id="ana", clearance="SECRET", org_unit="north", roles=["analyst"]),
    "cy": Principal(
        id="cy", clearance="SECRET", org_unit="south", roles=["data_engineer"]
    ),
}
CASES = {
    "bea": {"case-b": [DATASET]},
    "ana": {"case-n": [DATASET]},
    "cy": {"case-c": [DATASET]},
}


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
        Dataset(
            id=DATASET,
            name="HMP fixture",
            owning_unit="north",
            created_at=AT,
            created_by=SEEDER.id,
        )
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
        f"/v1/datasets/{DATASET}/loads{path}",
        headers={"Authorization": f"Bearer {person}"},
    )


async def _seeded(world: SimpleNamespace, items: int = 1203, links: int = 2210) -> Any:
    return await record_a_seed(
        world.loads, dataset_id=DATASET, investigation_id="case-hmp", seeder=SEEDER,
        seed=SeedRecord(name="HMP fixture", items=items, links=links), at=AT,
    )  # fmt: skip


async def test_sd1_the_seeds_load_is_listed_with_what_it_wrote(
    world: SimpleNamespace,
) -> None:
    """SD1. Red with no seed on the load's line."""
    await _seeded(world)
    answer = _get(world)
    assert answer.status_code == 200, answer.text
    (line,) = answer.json()["loads"]
    assert line["seed"] == {"name": "HMP fixture", "items": 1203, "links": 2210}
    assert line["started_at"].startswith("2026-12-09T07:30")
    assert (line["status"], line["ran"], line["failed"], line["not_run"]) == (
        "finished",
        0,
        0,
        0,
    )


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


async def test_sd3_its_report_says_the_seed_loaded_it_not_pipelines(
    world: SimpleNamespace,
) -> None:
    """SD3. Red with the report's words the pipelines' ("No run order was stored ...")."""
    load = await _seeded(world)
    report = _get(world, f"/{load.load_id}").json()
    assert report["seed"] == {"name": "HMP fixture", "items": 1203, "links": 2210}
    assert report["order_words"] == "Loaded by the demo seed, not by a pipeline."
    assert report["steps"] == []


async def test_sd4_a_seed_that_added_nothing_writes_no_record(
    world: SimpleNamespace,
) -> None:
    """SD4: a seed run again over a store that already holds its data ("already here") adds nothing, and records
    nothing. Red with a record written for nothing."""
    await _seeded(world)
    assert await _seeded(world, items=0, links=0) is None
    assert len(_get(world).json()["loads"]) == 1


class _Graph:
    """The port's write calls as the store answers them: an id for each write, the same id for one already held."""

    def __init__(self, *, bulk: bool) -> None:
        self.ids: dict[str, str] = {}
        if bulk:
            self.bulk_load_edges = self._bulk

    def _id(self, key: str) -> str:
        return self.ids.setdefault(key, f"id-{len(self.ids)}")

    async def upsert_nodes(self, nodes: Sequence[str], tx: object) -> list[str]:
        return [self._id(f"n:{n}") for n in nodes]

    async def upsert_edges(self, edges: Sequence[str], tx: object) -> list[str]:
        return [self._id(f"e:{e}") for e in edges]

    async def _bulk(self, edges: Sequence[str], **_: object) -> SimpleNamespace:
        return SimpleNamespace(
            written=[self._id(f"e:{e}") for e in edges], collisions=[]
        )

    async def find_node(self, *_: object) -> None:
        return None


async def test_sd5_the_counts_are_the_distinct_items_and_links_written() -> None:
    """SD5. Red when a node written twice counts twice, or when a bulk load's links are missed."""
    graph = CountingGraph(_Graph(bulk=True))
    await graph.upsert_nodes(["a", "b"], None)
    await graph.upsert_nodes(["a", "c"], None)  # a again: the same item
    await graph.upsert_edges(["ab"], None)
    await graph.bulk_load_edges(["bc", "ca", "ab"])  # ab again
    assert (graph.items, graph.links) == (3, 3)
    assert (
        await graph.find_node("Person", "x", "y") is None
    )  # anything else is the store's own


def test_sd6_the_counting_graph_is_a_bulk_loader_only_where_its_store_is_one() -> None:
    """SD6: the stamping graph picks the bulk path by whether its inner graph has `bulk_load_edges`; the counter must
    not claim one its store lacks. Red with `bulk_load_edges` defined on the counter itself."""
    assert hasattr(CountingGraph(_Graph(bulk=True)), "bulk_load_edges")
    assert not hasattr(CountingGraph(_Graph(bulk=False)), "bulk_load_edges")
