"""`GraphPort` conformance: `dataset_items_by_load`, a dataset's items the reader may read, counted by the load that wrote them (FC15,
Load data's provenance report per dataset: "Where the items come from"; the prototype of 5 December 2026, `provrep`: "Counts above a
reader's clearance are not shown"). As `dataset_footprints`: the dataset asked stands in place of the reader's own, and everything else
is the access step every read uses (classification, handling code and unit, reverted and superseded), in the store's own query (rule
3): no element, id, label or property leaves it, only each load's id and a number. Written before the adapter's method (rule 1).

What a mistake would do, and the case that catches it:

- items counted under the wrong load, or none counted for what no load wrote:
  `test_each_load_counts_its_own_items_and_none_is_what_no_load_wrote`;
- a SECRET item counted for a reader below SECRET; a restricted code's item counted for a reader outside its unit:
  `test_what_the_reader_may_not_read_is_in_no_count`;
- a load whose every item is hidden still answered (its existence said by a zero):
  `test_a_load_with_nothing_readable_is_not_answered`;
- another dataset's items counted, or links counted as items: `test_only_the_datasets_nodes_count`;
- a reverted item counted, or a superseded one beside its replacement: `test_only_live_items_count`;
- the read taking no reader, or answering more than numbers: `test_it_takes_the_reader_and_returns_numbers_only`.
"""

from __future__ import annotations

import inspect
from typing import Any

import pytest

from ports.graph import GraphPort
from schemas.domain import NodeWrite, Principal
from tests.conformance.graph_port.test_suite import _edge, _node, _write
from tests.conformance.registry import GRAPH_PORT_ADAPTERS, GraphAdapterFactory

#: Each `factory.context()` is a fresh database, so these need not be unique per test.
DATASET = "provenance-dataset"
OTHER = "provenance-other"

SECRET_ENGINEER = Principal(id="eng-s", clearance="SECRET", org_unit="unit-1", receivable_handling_codes=["R"])
OFFICIAL_ENGINEER = Principal(id="eng-o", clearance="OFFICIAL", org_unit="unit-1")
ELSEWHERE_ENGINEER = Principal(id="eng-e", clearance="SECRET", org_unit="unit-elsewhere", receivable_handling_codes=["R"])


def _each(test: Any) -> Any:
    """Against every adapter, after the sweep; the signature case below needs neither."""
    test = pytest.mark.usefixtures("_sweep_stale_conformance_databases")(test)
    return pytest.mark.parametrize("factory", GRAPH_PORT_ADAPTERS, ids=str)(test)


def _person(load: str | None, classification: str = "OFFICIAL", dataset: str = DATASET, **kwargs: Any) -> NodeWrite:
    return _node("Person", classification=classification, datasets=[dataset], load_id=load, **kwargs)


@_each
async def test_each_load_counts_its_own_items_and_none_is_what_no_load_wrote(factory: GraphAdapterFactory) -> None:
    async with factory.context() as adapter:
        await _write(adapter, [_person("load-1"), _person("load-1"), _person("load-1"), _person("load-2"), _person(None)], [])
        assert await adapter.dataset_items_by_load(DATASET, OFFICIAL_ENGINEER) == {"load-1": 3, "load-2": 1, None: 1}


@_each
async def test_what_the_reader_may_not_read_is_in_no_count(factory: GraphAdapterFactory) -> None:
    async with factory.context() as adapter:
        restricted = _node("Person", classification="OFFICIAL", handling_code="R", datasets=[DATASET], load_id="load-1")
        await _write(adapter, [_person("load-1"), _person("load-1", "SECRET"), restricted], [])
        assert await adapter.dataset_items_by_load(DATASET, SECRET_ENGINEER) == {"load-1": 3}
        assert await adapter.dataset_items_by_load(DATASET, OFFICIAL_ENGINEER) == {"load-1": 1}
        # The restricted code's item is its unit's: a reader of another unit who holds the code is still not told of it.
        assert await adapter.dataset_items_by_load(DATASET, ELSEWHERE_ENGINEER) == {"load-1": 2}


@_each
async def test_a_load_with_nothing_readable_is_not_answered(factory: GraphAdapterFactory) -> None:
    async with factory.context() as adapter:
        await _write(adapter, [_person("load-plain"), _person("load-secret", "SECRET"), _person("load-secret", "SECRET")], [])
        assert await adapter.dataset_items_by_load(DATASET, OFFICIAL_ENGINEER) == {"load-plain": 1}
        assert await adapter.dataset_items_by_load("never-made", OFFICIAL_ENGINEER) == {}


@_each
async def test_only_the_datasets_nodes_count(factory: GraphAdapterFactory) -> None:
    async with factory.context() as adapter:
        a, b = _person("load-1"), _person("load-1")
        link = _edge("ASSOCIATE_OF", a.id, b.id, classification="OFFICIAL", datasets=[DATASET], load_id="load-1")
        await _write(adapter, [a, b, _person("load-1", dataset=OTHER), _person("load-9", dataset=OTHER)], [link])
        assert await adapter.dataset_items_by_load(DATASET, OFFICIAL_ENGINEER) == {"load-1": 2}
        assert await adapter.dataset_items_by_load(OTHER, OFFICIAL_ENGINEER) == {"load-1": 1, "load-9": 1}


@_each
async def test_only_live_items_count(factory: GraphAdapterFactory) -> None:
    async with factory.context() as adapter:
        kept, gone = _person("load-1"), _person("load-1")
        await _write(adapter, [kept, gone], [])
        tx = await adapter.begin_transaction()
        await adapter.supersede_node(kept.id, _person("load-1", given_names="Corrected"), tx)
        await adapter.commit_transaction(tx)
        assert await adapter.dataset_items_by_load(DATASET, OFFICIAL_ENGINEER) == {"load-1": 2}
        tx = await adapter.begin_transaction()
        await adapter.revert_elements([gone.id], [], tx)
        await adapter.commit_transaction(tx)
        assert await adapter.dataset_items_by_load(DATASET, OFFICIAL_ENGINEER) == {"load-1": 1}


def test_it_takes_the_reader_and_returns_numbers_only() -> None:
    """Infra-free: the port's own signature and the answer's shape."""
    method = GraphPort.dataset_items_by_load
    assert list(inspect.signature(method).parameters) == ["self", "dataset_id", "principal"]
    assert inspect.signature(method).return_annotation == "dict[str | None, int]"
