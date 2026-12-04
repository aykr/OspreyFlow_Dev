"""`AnalyticsPort.near_incidents` and `seen_together` — who was near an incident, and seen
together (0.7.5 piece 6; the owner's rulings R30 and R33 of 3 December 2026; the brief's section 4
and the data design's sections 6 and 7 step 2).

Parametrised over `ANALYTICS_PORT_ADAPTERS`, as `test_suite.py` is, so DuckDB and ClickHouse give
the same answer to the same question.

What a mistake here would do, and the case that catches it:

- a read outside the boundary, or outside the tolerance, counted as near; or one exactly on the
  edge or the tolerance left out (`test_near_means_inside_the_boundary_and_within_the_tolerance`);
- the list in the wrong order, so a vehicle seen once outranks one seen fourteen times
  (`test_subjects_are_ranked_by_incidents_then_days`);
- a match that points at a read other than the nearest (`test_each_match_is_the_nearest_read`);
- a read or an incident the reader may not see matched, counted or ranked — either axis of the
  handling model (`test_a_read_the_reader_may_not_see_changes_nothing`,
  `test_an_incident_the_reader_may_not_see_changes_nothing`);
- a reader cleared for the incident log but not for the reads shown a read (the data design,
  section 6) (`test_a_reader_cleared_for_the_incidents_but_not_the_reads_sees_only_the_incidents`);
- a part answer past the bound, or a refusal whose count moves with what is hidden (rule 2)
  (`test_past_the_bound_the_answer_is_refused_never_cut`);
- another case's reads or incidents used (`test_another_cases_events_are_never_used`).

A vehicle, person, camera or incident item the reader may not see *as an item*, reached through a
read they may see, is security fix A1's (ADR-010 Amendment 3): these methods read through the
adapter's own `_predicate`, which carries A1's end rule; its cases are asked at the route, over both
adapters (`test_route_proximity.py`, the end of the file; S2).
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest

from adapters.analytics_duckdb import proximity
from ports.analytics import ProximityLimitExceeded
from schemas.analytics import (
    BoundaryCorner,
    EventRecord,
    NearIncidentsRequest,
    NearIncidentsResult,
    SeenTogetherRequest,
)
from schemas.domain import Principal
from tests.conformance.analytics_port.test_suite import (
    CLEARED,
    OFFICIAL,
    _event,
    _filter,
)
from tests.conformance.registry import ANALYTICS_PORT_ADAPTERS, AnalyticsAdapterFactory

pytestmark = pytest.mark.parametrize("factory", ANALYTICS_PORT_ADAPTERS, ids=str)

#: A square of arbitrary coordinates, a tenth of a degree a side: no real place is meant.
SQUARE = [
    BoundaryCorner(lat=10.0, lon=20.0),
    BoundaryCorner(lat=10.0, lon=20.1),
    BoundaryCorner(lat=10.1, lon=20.1),
    BoundaryCorner(lat=10.1, lon=20.0),
]
INSIDE = (10.05, 20.05)
OUTSIDE = (10.5, 20.5)
#: Sunday 8 March 2026, 07:48 UTC: the story morning's throw-over.
T0 = datetime(2026, 3, 8, 7, 48, tzinfo=UTC)


def _minutes(n: float) -> timedelta:
    return timedelta(minutes=n)


def _incident(at: datetime, node: str = "inc-1", **kwargs: object) -> EventRecord:
    return _event(
        occurred_at=at, edge_type="occurred_at", source_id=node, target_id="yard-04",
        edge_id=f"occ-{node}", **kwargs,  # type: ignore[arg-type]
    )  # fmt: skip


def _read(
    subject: str, at: datetime, where: tuple[float, float] = INSIDE, camera: str = "cam-east",
    **kwargs: object,
) -> EventRecord:  # fmt: skip
    return _event(
        occurred_at=at, edge_type="present_at", source_id=subject, target_id=camera,
        lat=where[0], lon=where[1], edge_id=f"pa-{subject}-{camera}", **kwargs,  # type: ignore[arg-type]
    )  # fmt: skip


def _near(**changes: object) -> NearIncidentsRequest:
    body: dict[str, object] = {
        "incidents": _filter(edge_types=["occurred_at"]),
        "sightings": _filter(edge_types=["present_at"]),
        "boundary": SQUARE,
    }
    body.update(changes)
    return NearIncidentsRequest.model_validate(body)


async def _ask(
    factory: AnalyticsAdapterFactory,
    events: list[EventRecord],
    principal: Principal = OFFICIAL,
    req: NearIncidentsRequest | None = None,
) -> NearIncidentsResult:
    async with factory.context(events) as adapter:
        return await adapter.near_incidents(req or _near(), principal)


def _ranked(result: NearIncidentsResult) -> list[tuple[str, int, int]]:
    return [(s.node_id, s.incidents, s.days) for s in result.subjects]


# --- what "near" means ----------------------------------------------------------------------------


async def test_near_means_inside_the_boundary_and_within_the_tolerance(
    factory: AnalyticsAdapterFactory,
) -> None:
    events = [
        _incident(T0),
        _read("van", T0 - _minutes(4)),  # inside, 4 minutes before
        _read("edge", T0 + _minutes(15)),  # inside, exactly 15 minutes after: ends included
        _read("rim", T0, where=(10.0, 20.05)),  # on the boundary's edge: covered
        _read("corner", T0, where=(10.1, 20.1)),  # on a corner: covered
        _read("far", T0, where=OUTSIDE),  # outside the boundary, at the very time
        _read("late", T0 + _minutes(15) + timedelta(seconds=1)),  # one second past the tolerance
        _read("early", T0 - _minutes(20)),  # 20 minutes before
    ]
    result = await _ask(factory, events)
    assert result.state == "inferred"
    assert result.tolerance_minutes == 15
    assert result.incidents == 1
    assert sorted(s.node_id for s in result.subjects) == ["corner", "edge", "rim", "van"]
    assert result.total == 4

    wider = await _ask(factory, events, req=_near(tolerance_minutes=25))
    assert wider.tolerance_minutes == 25
    assert sorted(s.node_id for s in wider.subjects) == [
        "corner", "early", "edge", "late", "rim", "van",
    ]  # fmt: skip


async def test_a_read_with_no_position_is_never_near(factory: AnalyticsAdapterFactory) -> None:
    unplaced = _event(occurred_at=T0, edge_type="present_at", source_id="ghost", target_id="cam")
    result = await _ask(factory, [_incident(T0), unplaced])
    assert result.subjects == [] and result.total == 0 and result.incidents == 1


async def test_a_concave_boundary_leaves_out_its_notch(factory: AnalyticsAdapterFactory) -> None:
    """An L-shaped boundary: a read in the square its bounding box holds but the shape does not."""
    ell = [
        BoundaryCorner(lat=10.0, lon=20.0), BoundaryCorner(lat=10.0, lon=20.2),
        BoundaryCorner(lat=10.1, lon=20.2), BoundaryCorner(lat=10.1, lon=20.1),
        BoundaryCorner(lat=10.2, lon=20.1), BoundaryCorner(lat=10.2, lon=20.0),
    ]  # fmt: skip
    events = [
        _incident(T0),
        _read("in-the-ell", T0, where=(10.15, 20.05)),
        _read("in-the-notch", T0, where=(10.15, 20.15)),
    ]
    result = await _ask(factory, events, req=_near(boundary=ell))
    assert [s.node_id for s in result.subjects] == ["in-the-ell"]


async def test_subjects_are_ranked_by_incidents_then_days(factory: AnalyticsAdapterFactory) -> None:
    day1, day2, day3 = T0, T0 + timedelta(days=7), T0 + timedelta(days=14)
    events = [
        _incident(day1, "inc-1"),
        _incident(day1 + timedelta(hours=3), "inc-2"),
        _incident(day2, "inc-3"),
        _incident(day3, "inc-4"),
        # The van: three incidents on two days.
        _read("van", day1), _read("van", day1 + timedelta(hours=3)), _read("van", day2),
        # The pickup: two incidents on two days.
        _read("pickup", day1), _read("pickup", day3),
        # The hatchback: two incidents on one day.
        _read("hatch", day1 + _minutes(1)), _read("hatch", day1 + timedelta(hours=3)),
        # A regular, read twice near one incident: still one incident.
        _read("bike", day2 - _minutes(5)), _read("bike", day2 + _minutes(5)),
    ]  # fmt: skip
    result = await _ask(factory, events)
    assert result.incidents == 4
    assert _ranked(result) == [("van", 3, 2), ("pickup", 2, 2), ("hatch", 2, 1), ("bike", 1, 1)]
    assert result.total == 4


async def test_subjects_with_the_same_counts_are_in_id_order(
    factory: AnalyticsAdapterFactory,
) -> None:
    events = [_incident(T0), _read("zulu", T0), _read("alpha", T0), _read("mike", T0)]
    result = await _ask(factory, events)
    assert [s.node_id for s in result.subjects] == ["alpha", "mike", "zulu"]


async def test_each_match_is_the_nearest_read(factory: AnalyticsAdapterFactory) -> None:
    later = T0 + timedelta(days=1)
    events = [
        _incident(later, "inc-2"),
        _incident(T0, "inc-1"),
        _read("van", T0 - _minutes(9), where=(10.01, 20.01)),
        _read("van", T0 + _minutes(2), where=(10.02, 20.02)),  # the nearest
        _read("van", T0 + _minutes(12), where=(10.03, 20.03)),
        # A tie, three minutes either side: the earlier read wins.
        _read("van", later - _minutes(3), where=(10.04, 20.04)),
        _read("van", later + _minutes(3), where=(10.06, 20.06)),
    ]
    result = await _ask(factory, events)
    (van,) = result.subjects
    assert (van.incidents, van.days) == (2, 2)
    first, second = van.matches  # in incident time order, whatever order they were loaded in
    assert first.incident_node_id == "inc-1" and first.incident_at == T0
    assert (first.read_at, first.lat, first.lon) == (T0 + _minutes(2), 10.02, 20.02)
    assert second.incident_node_id == "inc-2"
    assert (second.read_at, second.lat, second.lon) == (later - _minutes(3), 10.04, 20.04)
    assert first.incident_event_id != second.incident_event_id


async def test_a_page_of_subjects_keeps_the_total(factory: AnalyticsAdapterFactory) -> None:
    events = [_incident(T0), *(_read(f"car-{n:02d}", T0) for n in range(7))]
    page = await _ask(factory, events, req=_near(offset=2, limit=3))
    assert [s.node_id for s in page.subjects] == ["car-02", "car-03", "car-04"]
    assert page.total == 7
    past = await _ask(factory, events, req=_near(offset=10, limit=3))
    assert past.subjects == [] and past.total == 7


async def test_the_incident_filter_chooses_the_incidents(factory: AnalyticsAdapterFactory) -> None:
    """Any `EventFilter` field chooses them: here, one incident by its event id."""
    chosen, other = _incident(T0, "inc-1"), _incident(T0 + timedelta(days=1), "inc-2")
    events = [chosen, other, _read("van", T0), _read("van", T0 + timedelta(days=1))]
    req = _near(incidents=_filter(event_ids=[chosen.event_id]))
    result = await _ask(factory, events, req=req)
    assert result.incidents == 1
    assert _ranked(result) == [("van", 1, 1)]


async def test_no_incidents_means_no_one_was_near(factory: AnalyticsAdapterFactory) -> None:
    result = await _ask(factory, [_read("van", T0)])
    assert (result.incidents, result.total, result.subjects) == (0, 0, [])


async def test_another_cases_events_are_never_used(factory: AnalyticsAdapterFactory) -> None:
    events = [
        _incident(T0),
        _read("van", T0, investigation_scope="case-2"),
        _incident(T0 + timedelta(days=1), "inc-other", investigation_scope="case-2"),
        _read("pickup", T0 + timedelta(days=1)),
    ]
    result = await _ask(factory, events)
    assert result.incidents == 1
    assert result.subjects == []


# --- access: the reader's own, in the adapter's WHERE (rule 3) ----------------------------------

#: The handling model's two axes: a classification above the reader's clearance, and a restricted
#: handling code of another unit.
HIDDEN = [
    {"classification": "SECRET"},
    {"handling_code": "R", "owning_unit": "unit-2", "originator": "unit-2"},
]


def _story() -> list[EventRecord]:
    day2 = T0 + timedelta(days=7)
    return [
        _incident(T0, "inc-1"),
        _incident(day2, "inc-2"),
        _read("van", T0 - _minutes(4)),
        _read("van", day2 + _minutes(3)),
        _read("pickup", day2 - _minutes(6)),
    ]


@pytest.mark.parametrize("hidden", HIDDEN, ids=["above-clearance", "restricted-unit"])
async def test_a_read_the_reader_may_not_see_changes_nothing(
    factory: AnalyticsAdapterFactory, hidden: dict[str, str]
) -> None:
    """A hidden read nearer the incident than the visible one, one that would add a third
    incident to the van, and one that would put a new vehicle at the top: none moves the answer,
    which equals the answer over a store without them."""
    day2 = T0 + timedelta(days=7)
    secret_reads = [
        _read("van", T0 - _minutes(1), where=(10.09, 20.09), **hidden),  # nearer than the visible
        _incident(T0 + timedelta(days=14), "inc-3"),
        _read("van", T0 + timedelta(days=14), **hidden),
        _read("hidden-car", T0, **hidden), _read("hidden-car", day2, **hidden),
        _read("hidden-car", T0 + timedelta(days=14), **hidden),
    ]  # fmt: skip
    visible_only = [e for e in secret_reads if e.edge_type == "occurred_at"]
    story = _story()  # once: the same events, ids and all, in both stores
    with_hidden = await _ask(factory, [*story, *secret_reads])
    without = await _ask(factory, [*story, *visible_only])
    assert with_hidden == without
    assert _ranked(with_hidden) == [("van", 2, 2), ("pickup", 1, 1)]
    assert with_hidden.subjects[0].matches[0].read_at == T0 - _minutes(4)
    # The one with the right sees them: the case is not vacuous.
    cleared = await _ask(factory, [*story, *secret_reads], principal=_cleared_for(hidden))
    assert _ranked(cleared)[0] == ("hidden-car", 3, 3)
    assert cleared.subjects[1].node_id == "van"
    assert cleared.subjects[1].matches[0].read_at == T0 - _minutes(1)


@pytest.mark.parametrize("hidden", HIDDEN, ids=["above-clearance", "restricted-unit"])
async def test_an_incident_the_reader_may_not_see_changes_nothing(
    factory: AnalyticsAdapterFactory, hidden: dict[str, str]
) -> None:
    hidden_incident = _incident(T0 + timedelta(days=21), "inc-hidden", **hidden)
    reads_near_it = [
        _read("pickup", T0 + timedelta(days=21)),
        _read("bike", T0 + timedelta(days=21)),
    ]
    story = _story()  # once: the same events, ids and all, in both stores
    with_hidden = await _ask(factory, [*story, hidden_incident, *reads_near_it])
    without = await _ask(factory, [*story, *reads_near_it])
    assert with_hidden == without
    assert with_hidden.incidents == 2
    assert _ranked(with_hidden) == [("van", 2, 2), ("pickup", 1, 1)]
    cleared = await _ask(
        factory, [*story, hidden_incident, *reads_near_it], principal=_cleared_for(hidden)
    )
    assert cleared.incidents == 3
    assert _ranked(cleared) == [("pickup", 2, 2), ("van", 2, 2), ("bike", 1, 1)]


async def test_a_reader_cleared_for_the_incidents_but_not_the_reads_sees_only_the_incidents(
    factory: AnalyticsAdapterFactory,
) -> None:
    """The data design's section 6: the number-plate reads are marked higher than the incident
    log, so a reader without that clearance sees the incidents and not the reads."""
    day2 = T0 + timedelta(days=7)
    events = [
        _incident(T0, "inc-1"),
        _incident(day2, "inc-2"),
        _read("van", T0, classification="SECRET"),
        _read("van", day2, classification="SECRET"),
    ]
    log_only = await _ask(factory, events, principal=OFFICIAL)
    assert (log_only.incidents, log_only.total, log_only.subjects) == (2, 0, [])
    both = await _ask(factory, events, principal=CLEARED)
    assert both.incidents == 2 and _ranked(both) == [("van", 2, 2)]


def _cleared_for(hidden: dict[str, str]) -> Principal:
    if "classification" in hidden:
        return CLEARED
    return Principal(
        id="analyst-unit-2",
        clearance="OFFICIAL",
        org_unit="unit-2",
        receivable_handling_codes=["R"],
    )


# --- the bound: refused, never cut (rule 2) -------------------------------------------------------


async def test_past_the_bound_the_answer_is_refused_never_cut(
    factory: AnalyticsAdapterFactory, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(proximity, "MAX_INCIDENTS", 2)
    monkeypatch.setattr(proximity, "MAX_SIGHTINGS", 3)
    two = [_incident(T0, "inc-1"), _incident(T0 + _minutes(1), "inc-2")]
    three_reads = [_read("a", T0), _read("b", T0), _read("c", T0)]
    # At the bound: answered, whole.
    assert (await _ask(factory, [*two, *three_reads])).total == 3
    # A third incident: refused.
    with pytest.raises(ProximityLimitExceeded) as refused:
        await _ask(factory, [*two, _incident(T0 + _minutes(2), "inc-3"), *three_reads])
    assert (refused.value.cap_kind, refused.value.cap, refused.value.would_be) == (
        "incidents",
        2,
        3,
    )
    # A fourth read: refused.
    with pytest.raises(ProximityLimitExceeded) as refused:
        await _ask(factory, [*two, *three_reads, _read("d", T0)])
    assert (refused.value.cap_kind, refused.value.cap, refused.value.would_be) == (
        "sightings",
        3,
        4,
    )
    # What the reader may not see is not counted toward the bound.
    hidden = [
        _incident(T0, "inc-s", classification="SECRET"),
        _read("s", T0, classification="SECRET"),
    ]
    assert (await _ask(factory, [*two, *three_reads, *hidden])).total == 3


async def test_the_reads_counted_toward_the_bound_are_those_the_question_could_use(
    factory: AnalyticsAdapterFactory, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Reads far outside the boundary, or a day from any incident, do not count toward it."""
    monkeypatch.setattr(proximity, "MAX_SIGHTINGS", 1)
    events = [
        _incident(T0),
        _read("van", T0),
        _read("far", T0, where=OUTSIDE),
        _read("yesterday", T0 - timedelta(days=1)),
    ]
    assert [s.node_id for s in (await _ask(factory, events)).subjects] == ["van"]


# --- seen together -------------------------------------------------------------------------------


def _together(**changes: object) -> SeenTogetherRequest:
    body: dict[str, object] = {
        "sightings": _filter(edge_types=["present_at"]),
        "subjects": ["van", "pickup"],
    }
    body.update(changes)
    return SeenTogetherRequest.model_validate(body)


async def _ask_together(
    factory: AnalyticsAdapterFactory,
    events: list[EventRecord],
    principal: Principal = OFFICIAL,
    req: SeenTogetherRequest | None = None,
):  # type: ignore[no-untyped-def]
    async with factory.context(events) as adapter:
        return await adapter.seen_together(req or _together(), principal)


def _pairs(result) -> list[tuple[datetime, datetime]]:  # type: ignore[no-untyped-def]
    return [(t.first_at, t.second_at) for t in result.together]


async def test_seen_together_means_the_same_camera_within_the_tolerance(
    factory: AnalyticsAdapterFactory,
) -> None:
    events = [
        _read("van", T0, camera="cam-east", where=(10.01, 20.01)),
        _read("pickup", T0 + _minutes(3), camera="cam-east", where=(10.01, 20.01)),  # together
        _read("pickup", T0 + _minutes(15), camera="cam-east"),  # exactly the tolerance: together
        _read("pickup", T0 + _minutes(16), camera="cam-east"),  # past it
        _read("pickup", T0, camera="cam-north"),  # the same time at another camera
        _read("bike", T0, camera="cam-east"),  # a third subject
    ]
    result = await _ask_together(factory, events)
    assert result.state == "inferred" and result.tolerance_minutes == 15
    assert result.subjects == ["van", "pickup"]
    assert _pairs(result) == [(T0, T0 + _minutes(3)), (T0, T0 + _minutes(15))]
    assert result.total == 2
    assert (result.together[0].lat, result.together[0].lon) == (10.01, 20.01)
    wider = await _ask_together(factory, events, req=_together(tolerance_minutes=16))
    assert wider.total == 3 and wider.tolerance_minutes == 16


async def test_seen_together_is_in_time_order_and_pages(factory: AnalyticsAdapterFactory) -> None:
    days = [T0 + timedelta(days=n) for n in (3, 0, 2, 1)]
    events = [e for d in days for e in (_read("van", d), _read("pickup", d + _minutes(1)))]
    result = await _ask_together(factory, events)
    assert [first for first, _ in _pairs(result)] == sorted(days)
    page = await _ask_together(factory, events, req=_together(offset=1, limit=2))
    assert [first for first, _ in _pairs(page)] == sorted(days)[1:3]
    assert page.total == 4


async def test_seen_together_puts_the_subjects_in_the_order_sent(
    factory: AnalyticsAdapterFactory,
) -> None:
    events = [_read("van", T0), _read("pickup", T0 + _minutes(2))]
    swapped = await _ask_together(factory, events, req=_together(subjects=["pickup", "van"]))
    assert _pairs(swapped) == [(T0 + _minutes(2), T0)]


@pytest.mark.parametrize("hidden", HIDDEN, ids=["above-clearance", "restricted-unit"])
async def test_seen_together_a_read_the_reader_may_not_see_changes_nothing(
    factory: AnalyticsAdapterFactory, hidden: dict[str, str]
) -> None:
    visible = [_read("van", T0), _read("pickup", T0 + _minutes(2))]
    hidden_reads = [
        _read("van", T0 + timedelta(days=1), **hidden),
        _read("pickup", T0 + timedelta(days=1), **hidden),
        _read("pickup", T0 + _minutes(1), **hidden),
    ]
    with_hidden = await _ask_together(factory, [*visible, *hidden_reads])
    without = await _ask_together(factory, visible)
    assert with_hidden == without and with_hidden.total == 1
    cleared = await _ask_together(
        factory, [*visible, *hidden_reads], principal=_cleared_for(hidden)
    )
    assert cleared.total == 3


async def test_seen_together_never_uses_another_cases_reads(
    factory: AnalyticsAdapterFactory,
) -> None:
    events = [_read("van", T0), _read("pickup", T0, investigation_scope="case-2")]
    assert (await _ask_together(factory, events)).total == 0


async def test_seen_together_past_the_bound_is_refused(
    factory: AnalyticsAdapterFactory, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(proximity, "MAX_SIGHTINGS", 2)
    events = [_read("van", T0), _read("pickup", T0)]
    assert (await _ask_together(factory, events)).total == 1
    with pytest.raises(ProximityLimitExceeded) as refused:
        await _ask_together(factory, [*events, _read("van", T0 + _minutes(1))])
    assert (refused.value.cap_kind, refused.value.would_be) == ("sightings", 3)
    hidden = _read("van", T0 + _minutes(2), classification="SECRET")
    assert (await _ask_together(factory, [*events, hidden])).total == 1


# --- found in the lane's review, 3 December 2026 ------------------------------------------------


async def test_a_closed_boundary_leaves_out_the_notch_as_the_open_one_does(
    factory: AnalyticsAdapterFactory,
) -> None:
    """The page sends its boundary closed. A closing corner must not turn the boundary into its
    bounding box."""
    ell = [
        BoundaryCorner(lat=10.0, lon=20.0), BoundaryCorner(lat=10.0, lon=20.2),
        BoundaryCorner(lat=10.1, lon=20.2), BoundaryCorner(lat=10.1, lon=20.1),
        BoundaryCorner(lat=10.2, lon=20.1), BoundaryCorner(lat=10.2, lon=20.0),
    ]  # fmt: skip
    events = [
        _incident(T0),
        _read("in-the-ell", T0, where=(10.15, 20.05)),
        _read("in-the-notch", T0, where=(10.15, 20.15)),
    ]
    for boundary in ([*ell, ell[0]], [ell[0], ell[1], ell[1], *ell[2:]]):
        result = await _ask(factory, events, req=_near(boundary=boundary))
        assert [s.node_id for s in result.subjects] == ["in-the-ell"]


async def test_more_than_once_is_answered_by_the_store(factory: AnalyticsAdapterFactory) -> None:
    day2 = T0 + timedelta(days=7)
    events = [
        _incident(T0, "inc-1"), _incident(day2, "inc-2"),
        _read("van", T0), _read("van", day2), _read("pickup", T0),
    ]  # fmt: skip
    twice = await _ask(factory, events, req=_near(min_incidents=2))
    assert _ranked(twice) == [("van", 2, 2)]
    assert twice.total == 1
    assert (await _ask(factory, events)).total == 2


async def test_an_incident_is_an_event_so_one_with_two_events_counts_twice(
    factory: AnalyticsAdapterFactory,
) -> None:
    """The contract written in `NearIncidentsRequest`: each event `incidents` admits is one
    incident. An incident node linked to two yards at one time is two; the page narrows the filter
    (one `edge_type`, chosen `event_ids`) when it means otherwise."""
    second_yard = _event(
        occurred_at=T0, edge_type="occurred_at", source_id="inc-1", target_id="yard-05",
        edge_id="occ-inc-1-b",
    )  # fmt: skip
    result = await _ask(factory, [_incident(T0, "inc-1"), second_yard, _read("van", T0)])
    assert result.incidents == 2
    assert _ranked(result) == [("van", 2, 1)]


@pytest.mark.parametrize(
    "cap_kind,options",
    [
        ("incidents", ["narrow_the_window", "choose_fewer_incidents"]),
        ("sightings", ["narrow_the_window", "draw_a_smaller_boundary", "choose_fewer_incidents"]),
    ],
)
async def test_a_near_refusal_offers_only_what_would_answer_it(
    factory: AnalyticsAdapterFactory,
    monkeypatch: pytest.MonkeyPatch,
    cap_kind: str,
    options: list[str],
) -> None:
    monkeypatch.setattr(
        proximity, "MAX_INCIDENTS" if cap_kind == "incidents" else "MAX_SIGHTINGS", 0
    )
    with pytest.raises(ProximityLimitExceeded) as refused:
        await _ask(factory, [_incident(T0), _read("van", T0)])
    assert (refused.value.cap_kind, refused.value.options) == (cap_kind, options)


async def test_seen_together_refusals_offer_only_what_would_answer_them(
    factory: AnalyticsAdapterFactory, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Seen together has no boundary and no incidents: only the window, and for too many pairs the
    tolerance, can answer it."""
    events = [_read("van", T0), _read("van", T0 + _minutes(1)), _read("pickup", T0)]
    monkeypatch.setattr(proximity, "MAX_SIGHTINGS", 2)
    with pytest.raises(ProximityLimitExceeded) as refused:
        await _ask_together(factory, events)
    assert (refused.value.cap_kind, refused.value.options) == ("sightings", ["narrow_the_window"])
    monkeypatch.setattr(proximity, "MAX_SIGHTINGS", 200_000)
    monkeypatch.setattr(proximity, "MAX_PAIRS", 1)
    with pytest.raises(ProximityLimitExceeded) as refused:
        await _ask_together(factory, events)
    assert (refused.value.cap_kind, refused.value.cap, refused.value.would_be) == ("pairs", 1, 2)
    assert refused.value.options == ["narrow_the_window", "choose_a_smaller_tolerance"]
    monkeypatch.setattr(proximity, "MAX_PAIRS", 2)
    assert (await _ask_together(factory, events)).total == 2
