"""`GET /v1/datasets/{id}/ontology`: a dataset's own ontology, read by its pipeline editor and its map
(ADR-140 Amendment 24, draft, decision 4; backlog B1; the owner's rulings R8, R9 and R16 of 1 and 2
December 2026). Run through the real app and the real `get_principal`, with the in-memory model store;
the same cases on a real Postgres store are `test_dataset_ontology_route_store.py` (R16).

What a mistake would do, and the case that catches it (rules 3, 4 and 12):

- a person without `edit_pipelines` reading the dataset's types: `test_the_route_is_refused_without_edit_pipelines`;
- a person reading the types of a dataset none of their cases reads, or telling it from one that does
  not exist: `test_the_route_is_refused_for_a_dataset_the_reader_cannot_open`;
- the dataset's own type missing, or a draft's type served: `test_the_route_answers_the_live_types_and_not_the_draft`;
- a proposal's storage label served (ADR-090): `test_the_route_serves_no_storage_label`.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It imports the app and the stores and reads no folder.
"""

from __future__ import annotations

# ruff: noqa: F811 - `world` is the fixture, taken by name

from types import SimpleNamespace

from schemas.dataset_model import ModelExtension, TargetModelDraftInput
from tests.services.api.test_model_draft_expected_version import (  # noqa: F401 (the fixture)
    DATASET,
    PEOPLE,
    _headers,
    world,
)

URL = f"/v1/datasets/{DATASET}/ontology"
BERTH = ModelExtension(
    name="Berth", kind="entity_type", added_in=1, pole_class="location", identifiers=["berth_code"]
)
BERTHED_AT = ModelExtension(
    name="BERTHED_AT", kind="link_type", added_in=1, from_type="Vehicle", to_type="Berth"
)


async def _seed(world: SimpleNamespace) -> None:
    alice = PEOPLE["alice"]
    await world.models.open_draft(DATASET, alice)
    await world.models.save_draft(
        DATASET, TargetModelDraftInput(extensions=[BERTH, BERTHED_AT]), alice
    )
    await world.models.make_live(DATASET, 1, alice)
    await world.models.open_draft(DATASET, alice)
    quay = ModelExtension(name="Quay", kind="entity_type", added_in=2, pole_class="location")
    await world.models.save_draft(
        DATASET, TargetModelDraftInput(extensions=[BERTH, BERTHED_AT, quay]), alice
    )


def _names(body: dict) -> tuple[set[str], set[str]]:
    return {t["name"] for t in body["entity_types"]}, {t["name"] for t in body["edge_types"]}


async def test_the_route_answers_the_live_types_and_not_the_draft(world: SimpleNamespace) -> None:
    await _seed(world)
    answer = world.client.get(URL, headers=_headers("bob"))
    assert answer.status_code == 200, answer.text
    entities, links = _names(answer.json())
    assert "Berth" in entities and "BERTHED_AT" in links
    assert "Quay" not in entities
    assert "Person" in entities


async def test_the_route_is_refused_without_edit_pipelines(world: SimpleNamespace) -> None:
    await _seed(world)
    answer = world.client.get(URL, headers=_headers("analyst"))
    assert answer.status_code == 403
    assert "edit_pipelines" in answer.text
    assert "Berth" not in answer.text


async def test_the_route_is_refused_for_a_dataset_the_reader_cannot_open(
    world: SimpleNamespace,
) -> None:
    await _seed(world)
    mine_not = world.client.get(URL, headers=_headers("stranger"))
    nowhere = world.client.get("/v1/datasets/ds-none/ontology", headers=_headers("stranger"))
    assert mine_not.status_code == 404
    assert (nowhere.status_code, nowhere.json()) == (mine_not.status_code, mine_not.json())
    assert "Berth" not in mine_not.text


async def test_the_route_serves_no_storage_label(world: SimpleNamespace) -> None:
    await _seed(world)
    body = world.client.get(URL, headers=_headers("alice")).json()
    assert body["storage_aliases"] == {}
    assert not any(t.get("hidden") for t in body["edge_types"])
