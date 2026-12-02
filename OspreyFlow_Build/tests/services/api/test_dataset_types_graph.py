"""The graph store holds every dataset's live types (ADR-140 Amendment 24, draft, decision 6; backlog B1;
the owner's ruling R8 of 1 December 2026: a type added on screen works end to end, the load included).

The graph adapter checks every write against the one schema applied to it, and the link-type service
applies the deployment's ontology again at each refresh. `DatasetTypesGraph` wraps the graph so that
whatever schema is applied through it carries every dataset's live types too; it is told them at start
(`TargetModelStore.all_live`), at *Make live*, and at each run's start (a worker started before a
*Make live* learns the new type at its next run).

What a mistake would do, and the case that catches it:

- a new type written by a load and refused by the store: `test_a_schema_applied_through_it_carries_each_datasets_live_types`;
- the link-type service's refresh dropping them again: `test_a_later_apply_keeps_the_dataset_types`;
- a type learned again re-applying the schema each run for nothing: `test_learning_the_same_types_twice_applies_nothing`;
- two datasets' types of one name and another class both taken: `test_a_name_another_dataset_holds_with_another_class_is_refused`;
- the live models not all read at start: `test_all_live_answers_every_datasets_live_version_and_no_draft`.
"""

from __future__ import annotations

from typing import Any

import pytest

from ontology.loader import load_default_ontology
from schemas.dataset_model import ModelExtension, TargetModelDraftInput
from schemas.domain import OntologySchema, Principal
from services.api.dataset_types_graph import DatasetTypeClash, DatasetTypesGraph
from services.api.target_models import CORE_TYPES_FOR_TESTS, InMemoryTargetModelStore

ENGINEER = Principal(id="d.engineer", clearance="OFFICIAL", org_unit="unit-1")
BERTH = ModelExtension(name="Berth", kind="entity_type", added_in=1, pole_class="location")
BERTH_AS_OBJECT = ModelExtension(name="Berth", kind="entity_type", added_in=1, pole_class="object")
QUAY = ModelExtension(name="Quay", kind="entity_type", added_in=1, pole_class="location")


class _Graph:
    """The one method the wrapper adds to: each schema applied, in order."""

    def __init__(self) -> None:
        self.applied: list[OntologySchema] = []

    async def apply_schema(self, schema: OntologySchema) -> str:
        self.applied.append(schema)
        return "applied"

    async def find_node(self, *args: Any) -> None:
        return None


def _names(schema: OntologySchema) -> set[str]:
    return {t.name for t in schema.entity_types}


async def test_a_schema_applied_through_it_carries_each_datasets_live_types() -> None:
    inner = _Graph()
    graph = DatasetTypesGraph(inner)
    await graph.learn("ds-a", [BERTH])
    await graph.learn("ds-b", [QUAY])
    await graph.apply_schema(load_default_ontology())
    assert {"Berth", "Quay", "Person"} <= _names(inner.applied[-1])
    # Anything else the graph does is the graph's own.
    assert await graph.find_node("Person", "id", "x", ENGINEER) is None


async def test_a_later_apply_keeps_the_dataset_types() -> None:
    inner = _Graph()
    graph = DatasetTypesGraph(inner)
    await graph.apply_schema(load_default_ontology())
    await graph.learn("ds-a", [BERTH])
    assert "Berth" in _names(inner.applied[-1])  # learnt after a schema was applied: applied again
    await graph.apply_schema(load_default_ontology())  # the link-type service's refresh
    assert "Berth" in _names(inner.applied[-1])


async def test_learning_the_same_types_twice_applies_nothing() -> None:
    inner = _Graph()
    graph = DatasetTypesGraph(inner)
    await graph.apply_schema(load_default_ontology())
    await graph.learn("ds-a", [BERTH])
    before = len(inner.applied)
    await graph.learn("ds-a", [BERTH])
    assert len(inner.applied) == before


async def test_a_name_another_dataset_holds_with_another_class_is_refused() -> None:
    graph = DatasetTypesGraph(_Graph())
    await graph.learn("ds-a", [BERTH])
    with pytest.raises(DatasetTypeClash, match="Berth is already a type of another dataset"):
        graph.refuse_a_clash("ds-b", [BERTH_AS_OBJECT])
    graph.refuse_a_clash("ds-b", [BERTH])  # the same class: one type, in the store as one
    graph.refuse_a_clash("ds-a", [BERTH_AS_OBJECT])  # the dataset's own type, its own to change


async def test_all_live_answers_every_datasets_live_version_and_no_draft() -> None:
    store = InMemoryTargetModelStore(core_types=CORE_TYPES_FOR_TESTS)
    for dataset, ext in (("ds-a", BERTH), ("ds-b", QUAY)):
        await store.open_draft(dataset, ENGINEER)
        await store.save_draft(dataset, TargetModelDraftInput(extensions=[ext]), ENGINEER)
        await store.make_live(dataset, 1, ENGINEER)
    await store.open_draft("ds-c", ENGINEER)  # a draft alone: not live
    live = await store.all_live()
    assert sorted((m.dataset_id, [e.name for e in m.extensions]) for m in live) == [
        ("ds-a", ["Berth"]),
        ("ds-b", ["Quay"]),
    ]


# ruff: noqa: F811 - `world` is the fixture, taken by name

# --- Make live tells the graph (through the model routes' own harness) ---------------------------

from types import SimpleNamespace  # noqa: E402

from services.api.app import app  # noqa: E402
from tests.services.api.test_model_draft_expected_version import (  # noqa: E402, F401
    DATASET,
    PEOPLE,
    _headers,
    world,
)


async def _draft_with(world: SimpleNamespace, *extensions: ModelExtension) -> int:
    alice = PEOPLE["alice"]
    draft = await world.models.open_draft(DATASET, alice)
    await world.models.save_draft(
        DATASET, TargetModelDraftInput(extensions=list(extensions)), alice
    )
    return draft.version


async def test_make_live_applies_the_new_type_to_the_graph_schema(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    inner = _Graph()
    types = DatasetTypesGraph(inner)
    await types.apply_schema(load_default_ontology())
    monkeypatch.setattr(app.state, "dataset_types", types, raising=False)
    version = await _draft_with(world, BERTH)
    made = world.client.post(
        f"/v1/datasets/{DATASET}/model/make-live", json={"version": version}, headers=_headers("alice")
    )
    assert made.status_code == 200, made.text
    assert "Berth" in _names(inner.applied[-1])


async def test_make_live_refuses_a_type_name_another_dataset_holds_with_another_class(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    types = DatasetTypesGraph(_Graph())
    await types.learn("ds-other", [BERTH_AS_OBJECT])
    monkeypatch.setattr(app.state, "dataset_types", types, raising=False)
    version = await _draft_with(world, BERTH)
    made = world.client.post(
        f"/v1/datasets/{DATASET}/model/make-live", json={"version": version}, headers=_headers("alice")
    )
    assert made.status_code == 409
    assert made.json()["error"] == "model_refused"
    assert "Berth is already a type of another dataset" in made.text
    assert "ds-other" not in made.text
    assert await world.models.live(DATASET) is None  # nothing made live
