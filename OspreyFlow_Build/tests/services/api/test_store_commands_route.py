"""`GET /v1/datasets/{id}/pipelines/{pipeline}/store-commands`: the Studio's database commands view (ADR-003 Amendment 2;
the owner's rulings R6 and R22 of 1 and 2 December 2026). The write commands the graph adapter sends to load one row of a
pipeline's row template, every value a named parameter; read-only, for holders of `read_store_commands`, audited. Run through
the real app and the real `get_principal`; the same access cases on a real Postgres pipeline store are
`test_store_commands_route_store.py` (ruling R16).

The tests ADR-003 Amendment 2 names, each here (the last two of its seven are the pages' own):

- a person without the right reading them: `test_store_commands_are_refused_without_read_store_commands`;
- a person reading a pipeline of a dataset they cannot open, or telling it from one that does not exist:
  `test_store_commands_are_refused_for_a_pipeline_of_a_dataset_the_reader_cannot_open`, and, for a reader in the pipeline's
  own unit whose cases read another dataset (reached all the same, R90 and R102) and a case's layer of that unit (the
  dataset gate's own job, the review's M2),
  `test_store_commands_are_read_by_a_holder_of_the_datasets_unit_without_a_case_and_the_gate_alone_refuses_a_layer`;
- a row's value or a source's identifier in the text: `test_store_commands_carry_no_row_value_and_no_source_identifier`;
- a route that takes a command to send: `test_no_route_accepts_a_store_command` (shown red by
  `test_the_route_check_finds_a_planted_command_field`);
- a store that cannot describe its writes answered as if it had: `test_an_adapter_that_cannot_describe_its_writes_gives_none`.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none. It imports the app and reads no folder.
"""

from __future__ import annotations

import re
from collections.abc import Iterator
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any

import pytest
from adapters.graph_arcadedb.adapter import GraphArcadeDBAdapter
from fastapi import FastAPI
from fastapi.testclient import TestClient
from ontology.handling import load_uk_le_scheme
from ontology.packs import load_deployment_ontology
from pydantic import BaseModel
from schemas.domain import Principal
from schemas.ingest import FieldBinding, RecipeEdge, RecipeEntity, RowTemplate

from services.api.app import app
from services.api.datasets import InMemoryDatasetStore
from services.api.store_commands import describe_load_of, routes_taking_a_command
from tests.services.api.test_dataset_model_routes import _Audit, _dataset

DATASET = "ds-a"
SECRET_VALUE = "07ABC 123456"
SOURCE_ID = "custody-system-ref-881"
PEOPLE = {
    # The right granted singly (ADR-003 Amendment 2 point 3): no built-in role holds it.
    "holder": Principal(id="hol-1", clearance="SECRET", org_unit="unit-1", roles=["data_engineer", "right:read_store_commands"]),
    "engineer": Principal(id="eng-1", clearance="SECRET", org_unit="unit-1", roles=["data_engineer"]),
    "stranger": Principal(id="str-1", clearance="SECRET", org_unit="unit-2", roles=["data_engineer", "right:read_store_commands"]),
    # The holder's own unit and the right, and their cases read another of the unit's datasets: the unit's datasets are
    # theirs all the same (R90, R102); a case's layer of the unit is not, and only the dataset's gate refuses it.
    "neighbour": Principal(id="nbr-1", clearance="SECRET", org_unit="unit-1", roles=["data_engineer", "right:read_store_commands"]),
    # The right granted singly and nothing else: the dataset map is not theirs to open (its pipelines need `edit_pipelines`).
    "loner": Principal(id="lon-1", clearance="SECRET", org_unit="unit-1", roles=["right:read_store_commands"]),
}
CASES = {"hol-1": {"case-h": [DATASET]}, "eng-1": {"case-e": [DATASET]}, "str-1": {"case-s": ["ds-s"]}, "nbr-1": {"case-n": ["ds-b"]},
         "lon-1": {"case-l": [DATASET]}}


def _template() -> RowTemplate:
    return RowTemplate(
        entities=[
            RecipeEntity(ref="who", pole_class="person", type="Person", on_match="create",
                         properties={"family_name": FieldBinding(field="surname"), "note": FieldBinding(literal=SECRET_VALUE)}),
            RecipeEntity(ref="phone", pole_class="object", type="Endpoint", on_match="create",
                         properties={"value_normalised": FieldBinding(field="msisdn")}),
        ],
        edges=[RecipeEdge(type="USES", **{"from": "who", "to": "phone"})],
    )  # fmt: skip


def _pipeline(recipe_id: str, dataset_id: str, unit: str = "unit-1") -> SimpleNamespace:
    return SimpleNamespace(recipe_id=recipe_id, label=f"Pipeline {recipe_id}", dataset_id=dataset_id, owning_unit=unit,
                           status="published", row_template=_template(), source_location=f"{SOURCE_ID}.csv")  # fmt: skip


class _Registry:
    """The pipeline store's listing as the registry route reads it: the reader's own unit's pipelines.

    Unit only, on purpose: the real `StudioRecipeStore.list_all` also keeps to the reader's datasets (`reach_clause`), a
    second refusal, so a double that modelled it would leave the dataset gate with no case that fails without it (the
    review's M2). The store's own refusal is proved in `test_store_commands_route_store.py`."""

    def __init__(self) -> None:
        self.held = [_pipeline("r-calls", DATASET), _pipeline("r-other", "ds-s", unit="unit-2"), _pipeline("r-b", "ds-b"),
                     _pipeline("r-layer", "ds-layer")]

    async def list_all(self, principal: Principal) -> list[Any]:
        return [p for p in self.held if p.owning_unit == principal.org_unit]


class _Resolver:
    async def resolve_principal(self, token: str) -> Principal:
        return PEOPLE[token]


class _Cases:
    async def list_for(self, principal: Principal) -> list[tuple[Any, str]]:
        return [(SimpleNamespace(id=c, name=f"Case {c}"), "editor") for c in CASES[principal.id]]


class _NoDescription:
    """A graph whose adapter cannot describe its writes (ADR-003 Amendment 2 point 6)."""


@pytest.fixture
def world(monkeypatch: pytest.MonkeyPatch) -> Iterator[SimpleNamespace]:
    datasets = InMemoryDatasetStore()
    for ds, unit in ((DATASET, "unit-1"), ("ds-s", "unit-2"), ("ds-b", "unit-1")):
        datasets.add(_dataset(ds, unit))
    # Of unit-1, but never Load data's: a case's own layer (none of the neighbour's cases).
    datasets.add(_dataset("ds-layer", "unit-1", kind="analyst_layer"))
    for reads in CASES.values():
        for case, ids in reads.items():
            datasets.cases[case] = list(ids)
    audit = _Audit()
    graph = GraphArcadeDBAdapter(None, load_uk_le_scheme())  # type: ignore[arg-type]
    state = {"principal_resolver": _Resolver(), "investigations": _Cases(), "datasets": datasets,
             "studio_recipes": _Registry(), "audit": audit, "graph": graph,
             "handling_scheme": load_uk_le_scheme(), "ontology": load_deployment_ontology()}  # fmt: skip
    for name, value in state.items():
        monkeypatch.setattr(app.state, name, value, raising=False)
    yield SimpleNamespace(client=TestClient(app), audit=audit, at=datetime.now(UTC))


def _get(world: SimpleNamespace, person: str, pipeline: str = "r-calls", dataset: str = DATASET) -> Any:
    return world.client.get(f"/v1/datasets/{dataset}/pipelines/{pipeline}/store-commands", headers={"Authorization": f"Bearer {person}"})


def test_a_holder_reads_the_commands_of_one_row_each_value_a_parameter_and_the_read_is_audited(world: SimpleNamespace) -> None:
    answer = _get(world, "holder")
    assert answer.status_code == 200, answer.text
    body = answer.json()
    assert body["described"] is True
    assert "SQL" in body["language"] and "Gremlin" in body["language"]
    # The store's own type name (`physical_type_name`), as the adapter sends it.
    assert "INSERT INTO mx_Person SET" in body["text"] and "family_name = :family_name" in body["text"]
    assert re.search(r'addE\("[A-Za-z_]*USES"\)', body["text"])
    assert [e["action"] for e in world.audit.entries if e["action"] == "read_store_commands"] == ["read_store_commands"]


def test_store_commands_are_refused_without_read_store_commands(world: SimpleNamespace) -> None:
    answer = _get(world, "engineer")
    assert answer.status_code == 403
    assert "read_store_commands" in answer.text
    assert "INSERT" not in answer.text and "addE" not in answer.text


def test_store_commands_are_refused_to_a_holder_who_cannot_open_the_dataset_map(world: SimpleNamespace) -> None:
    """ADR-003 Amendment 2 point 3: the reader must also be able to open the dataset map, whose pipelines are read with
    `edit_pipelines`. The loner holds `read_store_commands` alone, and a case that reads the dataset."""
    answer = _get(world, "loner")
    assert answer.status_code == 403, answer.text
    assert "edit_pipelines" in answer.text
    assert "INSERT" not in answer.text and "addE" not in answer.text
    assert [e for e in world.audit.entries if e["action"] == "read_store_commands"] == []


def test_store_commands_are_refused_for_a_pipeline_of_a_dataset_the_reader_cannot_open(world: SimpleNamespace) -> None:
    # Another unit's dataset, and one that does not exist: answered alike.
    other, nowhere = _get(world, "stranger"), _get(world, "stranger", dataset="ds-none")
    assert other.status_code == 404
    assert (nowhere.status_code, nowhere.json()) == (other.status_code, other.json())
    # A pipeline of another dataset through this dataset's route, and one that does not exist: answered alike.
    elsewhere, missing = _get(world, "holder", pipeline="r-b"), _get(world, "holder", pipeline="r-none")
    assert elsewhere.status_code == 404
    assert (missing.status_code, missing.json()) == (elsewhere.status_code, elsewhere.json())


def test_store_commands_are_read_by_a_holder_of_the_datasets_unit_without_a_case_and_the_gate_alone_refuses_a_layer(
    world: SimpleNamespace,
) -> None:
    """Load data opens on a dataset of the person's unit, never through a case (R90, R102; ADR-140 Amendment 25 draft,
    decision 1): the neighbour, of the pipeline's unit and holding the right, none of whose cases reads the dataset, reads
    its commands. The dataset gate's own job (the review's M2; rule 15: the shape the route receives) is still shown: a
    pipeline of a case's layer, of the neighbour's own unit, is in the unit's listing, so only the gate refuses it, as a
    dataset that does not exist. Red with `StudioDatasetDep` taken off the route, or with the reach back to cases alone."""
    theirs = _get(world, "neighbour")
    assert theirs.status_code == 200, theirs.text
    assert "INSERT INTO mx_Person SET" in theirs.json()["text"]
    layer, nowhere = _get(world, "neighbour", pipeline="r-layer", dataset="ds-layer"), _get(world, "neighbour", dataset="ds-none")
    assert layer.status_code == 404
    assert "INSERT" not in layer.text and "addE" not in layer.text
    assert (nowhere.status_code, nowhere.json()) == (layer.status_code, layer.json())
    # Only the read they were let make is audited.
    assert len([e for e in world.audit.entries if e["action"] == "read_store_commands"]) == 1


def test_store_commands_carry_no_row_value_and_no_source_identifier(world: SimpleNamespace) -> None:
    text = _get(world, "holder").json()["text"]
    assert SECRET_VALUE not in text
    assert SOURCE_ID not in text
    # A column of the source is a binding, not a value the store is sent: it is not in the text either.
    assert "surname" not in text and "msisdn" not in text


def test_an_adapter_that_cannot_describe_its_writes_gives_none(world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch) -> None:
    assert describe_load_of(_NoDescription(), _template()) is None
    # Through the wrappers the Conduit puts round the adapter, the adapter's own description is found.
    wrapped = SimpleNamespace(_inner=SimpleNamespace(_inner=GraphArcadeDBAdapter(None, load_uk_le_scheme())))  # type: ignore[arg-type]
    assert describe_load_of(wrapped, _template()) is not None
    monkeypatch.setattr(app.state, "graph", _NoDescription(), raising=False)
    answer = _get(world, "holder")
    assert answer.status_code == 200
    assert answer.json() == {"described": False, "language": None, "text": None}


def test_no_route_accepts_a_store_command() -> None:
    assert routes_taking_a_command(app) == []


class _PlantedStep(BaseModel):
    gremlin: str


class _PlantedBody(BaseModel):
    label: str
    step: _PlantedStep


_PLANTED = FastAPI()


@_PLANTED.post("/v1/planted")
async def _planted_route(body: _PlantedBody) -> None: ...


def test_the_route_check_finds_a_planted_command_field() -> None:
    """Rule 15, red: a route whose body carries a command to send is found, nested in a step as a
    pipeline's own steps are."""
    assert routes_taking_a_command(_PLANTED) == ["POST /v1/planted: gremlin"]
