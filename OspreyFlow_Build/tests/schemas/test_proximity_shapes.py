"""The shapes of "who was near" and "seen together" (0.7.5 piece 6; rulings R30 and R33 of
3 December 2026).

What a mistake here would do, and the case that catches it:

- a tolerance the person did not set, or none echoed, so the page cannot show the value used (R33)
  (`test_the_tolerance_is_fifteen_minutes_unless_the_person_sets_it`,
  `test_a_tolerance_outside_a_minute_to_a_day_is_refused`);
- an answer that could be read as fact rather than inference (the brief, section 4)
  (`test_every_answer_is_marked_inferred_and_cannot_be_marked_otherwise`);
- a boundary that is not a shape (`test_a_boundary_needs_three_corners_and_at_most_five_hundred`);
- one answer that mixes two cases' events (`test_the_incidents_and_the_reads_must_be_of_one_case`);
- "seen together" whose filter names other nodes beside the two subjects, or not two subjects
  (`test_seen_together_takes_exactly_two_different_subjects_and_no_node_ids`).
"""

from __future__ import annotations

from datetime import UTC, datetime

import pytest
from pydantic import ValidationError

from schemas.analytics import (
    ALL_MODELS,
    BoundaryCorner,
    NearIncidentsRequest,
    NearIncidentsResult,
    SeenTogetherRequest,
    SeenTogetherResult,
)

CASE = {"investigation_scope": "case-1"}
SQUARE = [{"lat": 0, "lon": 0}, {"lat": 0, "lon": 1}, {"lat": 1, "lon": 1}, {"lat": 1, "lon": 0}]


def _near(**changes: object) -> NearIncidentsRequest:
    body: dict[str, object] = {"incidents": CASE, "sightings": CASE, "boundary": SQUARE}
    body.update(changes)
    return NearIncidentsRequest.model_validate(body)


def _together(**changes: object) -> SeenTogetherRequest:
    body: dict[str, object] = {"sightings": CASE, "subjects": ["a", "b"]}
    body.update(changes)
    return SeenTogetherRequest.model_validate(body)


def test_the_tolerance_is_fifteen_minutes_unless_the_person_sets_it() -> None:
    assert _near().tolerance_minutes == 15
    assert _together().tolerance_minutes == 15
    assert _near(tolerance_minutes=40).tolerance_minutes == 40
    assert _together(tolerance_minutes=1).tolerance_minutes == 1


@pytest.mark.parametrize("minutes", [0, -5, 1441])
def test_a_tolerance_outside_a_minute_to_a_day_is_refused(minutes: int) -> None:
    with pytest.raises(ValidationError):
        _near(tolerance_minutes=minutes)
    with pytest.raises(ValidationError):
        _together(tolerance_minutes=minutes)


def test_every_answer_is_marked_inferred_and_cannot_be_marked_otherwise() -> None:
    near = NearIncidentsResult(tolerance_minutes=15, incidents=0, total=0, subjects=[])
    together = SeenTogetherResult(tolerance_minutes=15, subjects=["a", "b"], total=0, together=[])
    assert near.state == "inferred" and together.state == "inferred"
    assert near.model_dump(mode="json")["state"] == "inferred"
    with pytest.raises(ValidationError):
        NearIncidentsResult(state="confirmed", tolerance_minutes=15, incidents=0, total=0)  # type: ignore[arg-type]
    with pytest.raises(ValidationError):
        SeenTogetherResult(state="confirmed", tolerance_minutes=15, subjects=["a", "b"], total=0)  # type: ignore[arg-type]


def test_a_boundary_needs_three_corners_and_at_most_five_hundred() -> None:
    assert len(_near(boundary=SQUARE[:3]).boundary) == 3
    with pytest.raises(ValidationError):
        _near(boundary=SQUARE[:2])
    with pytest.raises(ValidationError):
        _near(boundary=[{"lat": i / 1000, "lon": 0} for i in range(501)])
    with pytest.raises(ValidationError):
        BoundaryCorner(lat=91, lon=0)
    with pytest.raises(ValidationError):
        BoundaryCorner(lat=0, lon=181)


def test_the_incidents_and_the_reads_must_be_of_one_case() -> None:
    with pytest.raises(ValidationError, match="one case"):
        _near(sightings={"investigation_scope": "case-2"})


def test_seen_together_takes_exactly_two_different_subjects_and_no_node_ids() -> None:
    for subjects in (["a"], ["a", "a"], ["a", "b", "c"], []):
        with pytest.raises(ValidationError):
            _together(subjects=subjects)
    with pytest.raises(ValidationError, match="node_ids"):
        _together(sightings={**CASE, "node_ids": ["c"]})


def test_a_page_of_subjects_is_fifty_by_default_and_at_most_two_hundred() -> None:
    assert (_near().offset, _near().limit) == (0, 50)
    assert (_together().offset, _together().limit) == (0, 50)
    for bad in ({"limit": 0}, {"limit": 201}, {"offset": -1}):
        with pytest.raises(ValidationError):
            _near(**bad)
        with pytest.raises(ValidationError):
            _together(**bad)


def test_the_answers_round_trip_through_json() -> None:
    at = datetime(2026, 3, 8, 7, 48, tzinfo=UTC)
    near = NearIncidentsResult.model_validate(
        {
            "tolerance_minutes": 15,
            "incidents": 1,
            "total": 1,
            "subjects": [
                {
                    "node_id": "van",
                    "incidents": 1,
                    "days": 1,
                    "matches": [
                        {
                            "incident_event_id": "ev-1",
                            "incident_node_id": "inc-1",
                            "incident_at": at,
                            "read_at": at,
                            "lat": 0.5,
                            "lon": 0.5,
                        }
                    ],
                }
            ],
        }
    )
    assert NearIncidentsResult.model_validate_json(near.model_dump_json()) == near
    together = SeenTogetherResult.model_validate(
        {
            "tolerance_minutes": 15,
            "subjects": ["a", "b"],
            "total": 1,
            "together": [{"first_at": at, "second_at": at, "lat": 0.5, "lon": 0.5}],
        }
    )
    assert SeenTogetherResult.model_validate_json(together.model_dump_json()) == together


def test_the_shapes_are_generated_for_typescript() -> None:
    for model in (
        NearIncidentsRequest,
        NearIncidentsResult,
        SeenTogetherRequest,
        SeenTogetherResult,
    ):
        assert model in ALL_MODELS
