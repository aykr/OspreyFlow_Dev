"""MAP-SEED (the owner's task, 9 December 2026; the dashboard's row, from B9's handover): on the
demo map, Fenwick Moor Prison had no position, and its places sat apart from it. The seed places
the prison and every one of its places together on its site.

**Read where the seed writes it**: the establishment plan's rows (`pid_plan.rows_for`, the file the
seed loads, `pid_establishment_plan.csv`), each place's `lat` and `lon`. **Its site** is the shape
the case map draws for it (`pid_plan.SITE_PLAN`): the wall for the prison and everything in it; a
yard's own square for a yard; a wing's own rectangle for the wing and its landings and cells.

What a mistake would do, and the case that catches it:
- the prison with no position (`test_the_prison_has_a_position_within_its_wall`);
- a place of the prison with none, or outside its wall, or outside the yard or wing it belongs to
  (`test_every_place_of_fenwick_moor_lies_within_its_site`);
- the site's point or the visits hall on a wing, or the hall outside the wall
  (`test_the_site_and_the_visits_hall_lie_inside_the_wall_and_clear_of_every_wing`);
- Wing F's rectangle moved away from the point `PLACE_POINTS` pins for it
  (`test_wing_f_s_pinned_point_lies_inside_wing_f`);
- every cell of a landing on one spot, so the map draws one pin for thirty
  (`test_no_two_cells_share_a_position`).
"""

from __future__ import annotations

import pytest

from demo_fixtures import pid_plan

ESTABLISHMENT = "pid:est:fenwick-moor"
PREFIX = "pid:est1:"


def _inside(point: tuple[float, float], ring: tuple[tuple[float, float], ...]) -> bool:
    """Whether (latitude, longitude) lies inside the ring (ray casting; the ring not closed)."""
    lat, lon = point
    inside = False
    for (a_lat, a_lon), (b_lat, b_lon) in zip(ring, (*ring[1:], ring[0]), strict=True):
        if (a_lat > lat) != (b_lat > lat):
            crossing = a_lon + (lat - a_lat) * (b_lon - a_lon) / (b_lat - a_lat)
            if lon < crossing:
                inside = not inside
    return inside


@pytest.fixture(scope="module")
def positions() -> dict[str, tuple[float, float] | None]:
    """Each place of Fenwick Moor as the seed writes it: its reference -> (lat, lon), or None."""
    plan = pid_plan.build_plan()
    found: dict[str, tuple[float, float] | None] = {}
    for row in pid_plan.rows_for(plan, "pid_establishment_plan.csv"):
        ref = row.values.get("place_ref", "")
        if ref == ESTABLISHMENT or ref.startswith(PREFIX):
            lat, lon = row.values.get("lat", ""), row.values.get("lon", "")
            found[ref] = (float(lat), float(lon)) if lat and lon else None
    return found


def _ring(ref: str) -> tuple[tuple[float, float], ...]:
    return next(part.ring for part in pid_plan.SITE_PLAN if part.ref == ref)


def _own_site(ref: str) -> str:
    """The shape a place must lie in: a yard its own square; a wing, landing or cell its wing's
    rectangle (`cell:F1-11` and `landing:F1` are Wing F's); anything else the wall."""
    kind, _, name = ref.removeprefix(PREFIX).partition(":")
    if kind == "yard":
        return f"{PREFIX}yard:{name}"
    if kind in ("wing", "landing", "cell"):
        return f"{PREFIX}wing:{name[0]}"
    return ESTABLISHMENT


#: The owner's ruling (b), 9 December 2026: the prison is shown on the map by a Location standing
#: for its site, seeded as the other places are, with no change to the data model (an Establishment
#: has no `geometry_ref`).
SITE = f"{PREFIX}zone:site"


def test_the_prison_has_a_position_within_its_wall(
    positions: dict[str, tuple[float, float] | None],
) -> None:
    assert SITE in positions, f"no Location stands for the prison's site ({SITE})"
    point = positions[SITE]
    assert point is not None, f"{SITE} is seeded with no position"
    assert _inside(point, _ring(ESTABLISHMENT)), point


def test_every_place_of_fenwick_moor_lies_within_its_site(
    positions: dict[str, tuple[float, float] | None],
) -> None:
    assert any(ref.startswith(f"{PREFIX}cell:") for ref in positions), "the pattern reads no cell"
    wall = _ring(ESTABLISHMENT)
    # The prison itself is the case above: an Establishment, not one of its places.
    positions = {ref: point for ref, point in positions.items() if ref != ESTABLISHMENT}
    unplaced = sorted(ref for ref, point in positions.items() if point is None)
    assert unplaced == [], f"{len(unplaced)} places with no position, among them {unplaced[:5]}"
    astray = sorted(
        ref
        for ref, point in positions.items()
        if point is not None
        and not (_inside(point, wall) and _inside(point, _ring(_own_site(ref))))
    )
    assert astray == [], f"{len(astray)} places outside their site, among them {astray[:5]}"


def _wing_rings() -> dict[str, tuple[tuple[float, float], ...]]:
    return {part.ref: part.ring for part in pid_plan.SITE_PLAN if part.kind == "wing"}


#: The visits hall: a place of the prison, not of any wing.
VISITS_HALL = f"{PREFIX}hall:visits"


@pytest.mark.parametrize("ref", [SITE, VISITS_HALL])
def test_the_site_and_the_visits_hall_lie_inside_the_wall_and_clear_of_every_wing(
    positions: dict[str, tuple[float, float] | None], ref: str
) -> None:
    point = positions.get(ref)
    assert point is not None, f"{ref} is seeded with no position"
    assert _inside(point, _ring(ESTABLISHMENT)), f"{ref} lies outside the wall: {point}"
    within = sorted(wing for wing, ring in _wing_rings().items() if _inside(point, ring))
    assert within == [], f"{ref} lies inside {within}: {point}"


def test_wing_f_s_pinned_point_lies_inside_wing_f() -> None:
    """`PLACE_POINTS["wing:F"]` is `_WING_F_POINT`, not the centre `_wing_places()` computes, so
    nothing else holds that point inside Wing F's rectangle if the rectangle moves."""
    assert pid_plan.PLACE_POINTS["wing:F"] == pid_plan._WING_F_POINT
    assert _inside(pid_plan._WING_F_POINT, _ring(f"{PREFIX}wing:F")), pid_plan._WING_F_POINT


def test_no_two_cells_share_a_position(
    positions: dict[str, tuple[float, float] | None],
) -> None:
    cells = {ref: p for ref, p in positions.items() if ref.startswith(f"{PREFIX}cell:") and p}
    assert len(set(cells.values())) == len(cells), "cells share a position"
