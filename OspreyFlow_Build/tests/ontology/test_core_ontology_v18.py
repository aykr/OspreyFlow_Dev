"""Core ontology version 18 (the owner's ruling R48 of 3 December 2026, for the prison demo's
chapter 12): a vehicle carries its plate, colour and body type, a place its camera kind, a
presence its position, and a person may be the keeper of a vehicle. What a mistake would do, and
the case that catches it:

- a vehicle with no identifier, so a second file cannot find it by its plate, or a plate not
  indexed, so a reference reads every vehicle — `test_a_vehicle_is_found_by_its_plate`;
- a camera that cannot say its kind (R34) — `test_a_place_may_say_it_is_a_camera_and_of_which_kind`;
- a read with no position, so the trail and "who was near" never see it —
  `test_a_presence_may_carry_its_position`;
- "keeper of" missing, undirected, or open to any ends —
  `test_keeper_of_runs_from_a_person_to_a_vehicle`;
- an addition made required, so a file written before version 18 is refused after it —
  `test_every_addition_is_optional_so_nothing_loaded_before_is_refused`.
"""

from __future__ import annotations

import pytest

from ontology.errors import OntologyError
from ontology.loader import load_default_ontology
from ontology.validation import validate_edge_endpoints, validate_properties

ONTOLOGY = load_default_ontology()


def _props(defn: object) -> dict[str, object]:
    return {p.name: p for p in defn.properties}  # type: ignore[attr-defined]


def test_the_core_is_version_18() -> None:
    assert ONTOLOGY.version == 18


def test_a_vehicle_is_found_by_its_plate() -> None:
    vehicle = ONTOLOGY.entity_type("Vehicle")
    assert vehicle is not None
    assert "vrm" in vehicle.identifiers
    props = _props(vehicle)
    assert props["vrm"].type == "string" and props["vrm"].indexed  # type: ignore[attr-defined]
    assert {"colour", "body_type"} <= set(props)
    validate_properties(vehicle, {"vrm": "ZZ26 ABC", "colour": "grey", "body_type": "van"})
    with pytest.raises(OntologyError):
        validate_properties(vehicle, {"vrm": "ZZ26 ABC", "wheels": "4"})


def test_a_place_may_say_it_is_a_camera_and_of_which_kind() -> None:
    location = ONTOLOGY.entity_type("Location")
    assert location is not None
    assert "camera_kind" in _props(location)
    validate_properties(location, {"name": "Perimeter camera", "camera_kind": "perimeter"})


def test_a_presence_may_carry_its_position() -> None:
    present_at = ONTOLOGY.edge_type("PRESENT_AT")
    assert present_at is not None
    props = _props(present_at)
    assert props["lat"].type == "float" and props["lon"].type == "float"  # type: ignore[attr-defined]
    validate_properties(present_at, {"lat": 51.40355, "lon": -1.52363})


def test_keeper_of_runs_from_a_person_to_a_vehicle() -> None:
    keeper = ONTOLOGY.edge_type("KEEPER_OF")
    assert keeper is not None
    assert keeper.from_types == ["Person"] and keeper.to_types == ["Vehicle"]
    assert keeper.directed and keeper.basis == "direct"
    validate_edge_endpoints(keeper, source_type="Person", target_type="Vehicle")
    with pytest.raises(OntologyError):
        validate_edge_endpoints(keeper, source_type="Vehicle", target_type="Person")


def test_every_addition_is_optional_so_nothing_loaded_before_is_refused() -> None:
    for type_name, names in (
        ("Vehicle", ("vrm", "colour", "body_type")),
        ("Location", ("camera_kind",)),
    ):
        defn = ONTOLOGY.entity_type(type_name)
        assert defn is not None
        for name in names:
            assert not _props(defn)[name].required, (type_name, name)  # type: ignore[attr-defined]
    present_at = ONTOLOGY.edge_type("PRESENT_AT")
    assert present_at is not None
    assert not any(p.required for p in present_at.properties)
    validate_properties(present_at, {})
    validate_properties(ONTOLOGY.entity_type("Vehicle"), {})  # type: ignore[arg-type]
