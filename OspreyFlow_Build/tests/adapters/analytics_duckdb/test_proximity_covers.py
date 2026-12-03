"""`proximity.covers`, the exact shape both analytics adapters share for "who was near" (0.7.5
piece 6), on its own: the cases a request's schema also guards, held here too, so a caller that
reaches the function another way cannot widen the boundary to its bounding box.

What a mistake here would do: a repeated corner (a closed ring, a double press) is a segment of no
length, and a point "on" it was every point, so the boundary became its bounding box (found in the
lane's review, 3 December 2026) (`test_a_repeated_corner_is_no_edge`).
"""

from __future__ import annotations

import pytest

from adapters.analytics_duckdb.proximity import covers
from schemas.analytics import BoundaryCorner

#: An L: the square from (10.1, 20.1) to (10.2, 20.2) is in its bounding box and not in it.
ELL = [
    BoundaryCorner(lat=10.0, lon=20.0),
    BoundaryCorner(lat=10.0, lon=20.2),
    BoundaryCorner(lat=10.1, lon=20.2),
    BoundaryCorner(lat=10.1, lon=20.1),
    BoundaryCorner(lat=10.2, lon=20.1),
    BoundaryCorner(lat=10.2, lon=20.0),
]
NOTCH, ARM = (10.15, 20.15), (10.15, 20.05)


@pytest.mark.parametrize(
    "boundary",
    [ELL, [*ELL, ELL[0]], [ELL[0], ELL[1], ELL[1], *ELL[2:]], [ELL[0], *ELL[0:]]],
    ids=["open", "closed", "doubled-corner", "doubled-first"],
)
def test_a_repeated_corner_is_no_edge(boundary: list[BoundaryCorner]) -> None:
    assert covers(boundary, *ARM)
    assert not covers(boundary, *NOTCH)


def test_the_edge_and_the_corners_are_covered() -> None:
    assert covers(ELL, 10.0, 20.1)  # on an edge
    assert covers(ELL, 10.1, 20.1)  # the inner corner
    assert not covers(ELL, 10.0 - 1e-9, 20.1)
