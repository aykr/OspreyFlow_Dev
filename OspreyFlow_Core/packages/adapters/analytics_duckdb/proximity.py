"""Who was near an incident, and seen together (0.7.5 piece 6; the owner's rulings R30 and R33):
the matching both analytics adapters share, so DuckDB and ClickHouse cannot answer differently.

The split, and why access control stays in the query (rule 3):

- **In each adapter's SQL:** which incidents and which reads are read at all. Both are read through
  the adapter's own `_predicate` — the request's `EventFilter` and the reader's access predicate in
  one `WHERE` — so an event the reader may not see never reaches this module. The reads are
  narrowed there too, to the boundary's bounding box and to the incidents' times widened by the
  tolerance (`read_bounds`), so only reads the question could use are counted toward the bound or
  sent back.
- **Here:** the exact shape (a point inside the boundary or on its edge, `covers`), the pairing in
  time, and the ranking. Pure functions over what the reader may see.

The bound (rule 2): past `MAX_INCIDENTS` incidents or `MAX_SIGHTINGS` reads, counted in the query
from what the reader may see, the question is refused with `ProximityLimitExceeded`, never cut.
A boundary is taken as drawn on a flat map of longitude and latitude, as `ST_Covers` takes a polygon
of degrees; one that crosses the 180th meridian is not supported (no deployment's map does).
"""

from __future__ import annotations

import bisect
from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta

from ports.analytics import ProximityLimitExceeded
from schemas.analytics import (
    BoundaryCorner,
    NearIncidentsRequest,
    NearIncidentsResult,
    NearMatch,
    NearSubject,
    SeenTogetherRequest,
    SeenTogetherResult,
    TogetherSighting,
)

#: The most incidents one answer works through.
MAX_INCIDENTS = 10_000
#: The most reads one answer works through: the demo's two months hold 20,000 to 30,000 in all.
MAX_SIGHTINGS = 200_000
#: The most pairs "seen together" works through, counted before one is built.
MAX_PAIRS = 100_000

#: What would answer each refusal (rule 2: options that resolve it, and only those). Seen together
#: has no boundary and no incidents; a smaller tolerance answers too many pairs.
NEAR_INCIDENTS_OPTIONS = ("narrow_the_window", "choose_fewer_incidents")
NEAR_SIGHTINGS_OPTIONS = ("narrow_the_window", "draw_a_smaller_boundary", "choose_fewer_incidents")
TOGETHER_SIGHTINGS_OPTIONS = ("narrow_the_window",)
TOGETHER_PAIRS_OPTIONS = ("narrow_the_window", "choose_a_smaller_tolerance")


@dataclass(frozen=True)
class Incident:
    event_id: str
    node_id: str
    at: datetime


@dataclass(frozen=True)
class Read:
    subject: str
    place: str
    at: datetime
    lat: float
    lon: float


def refuse_past(cap_kind: str, would_be: int, options: Sequence[str]) -> None:
    """Raises `ProximityLimitExceeded`, offering `options`, when `would_be` is past the bound for
    `cap_kind`. The bound is read at the call, so a test can lower it."""
    cap = {"incidents": MAX_INCIDENTS, "sightings": MAX_SIGHTINGS, "pairs": MAX_PAIRS}[cap_kind]
    if would_be > cap:
        raise ProximityLimitExceeded(cap_kind, cap, would_be, options)


def read_bounds(
    req: NearIncidentsRequest, incidents: Sequence[Incident]
) -> tuple[str, list[object]]:
    """The reads' extra `WHERE`, `?`-bound, both engines alike: a position, inside the boundary's
    bounding box, and within the tolerance of the first and the last incident."""
    tolerance = timedelta(minutes=req.tolerance_minutes)
    lats = [c.lat for c in req.boundary]
    lons = [c.lon for c in req.boundary]
    times = [i.at for i in incidents]
    return (
        "lat IS NOT NULL AND lon IS NOT NULL AND lat >= ? AND lat <= ? AND lon >= ? AND lon <= ? "
        "AND occurred_at >= ? AND occurred_at <= ?",
        [
            min(lats),
            max(lats),
            min(lons),
            max(lons),
            min(times) - tolerance,
            max(times) + tolerance,
        ],
    )


def _on_segment(lat: float, lon: float, a: BoundaryCorner, b: BoundaryCorner) -> bool:
    """The point on the segment from `a` to `b`: collinear with it, within rounding, and between
    its ends (as the ClickHouse adapter's `_on_ring`). A segment of no length (a corner repeated)
    is no edge: every point would be "on" it."""
    dx, dy = b.lon - a.lon, b.lat - a.lat
    if dx == 0 and dy == 0:
        return False
    cross = dx * (lat - a.lat) - dy * (lon - a.lon)
    length2 = dx * dx + dy * dy
    dot = (lon - a.lon) * dx + (lat - a.lat) * dy
    return abs(cross) <= 1e-12 * max(1.0, length2) and 0 <= dot <= length2


def covers(boundary: Sequence[BoundaryCorner], lat: float, lon: float) -> bool:
    """The point inside the boundary or on its edge (`ST_Covers`); the boundary closes itself."""
    corners = list(boundary)
    if any(_on_segment(lat, lon, corners[i - 1], corners[i]) for i in range(len(corners))):
        return True
    inside = False
    for i in range(len(corners)):
        a, b = corners[i - 1], corners[i]
        if (a.lat > lat) != (b.lat > lat):
            crossing = a.lon + (lat - a.lat) * (b.lon - a.lon) / (b.lat - a.lat)
            if lon < crossing:
                inside = not inside
    return inside


def near(
    req: NearIncidentsRequest, incidents: Sequence[Incident], reads: Sequence[Read]
) -> NearIncidentsResult:
    """Every subject read inside the boundary within the tolerance of an incident; for each pair of
    subject and incident, the read nearest in time (the earlier on a tie, then the lower position,
    so the answer never depends on the order the store returned rows)."""
    tolerance = timedelta(minutes=req.tolerance_minutes)
    ordered = sorted(incidents, key=lambda i: (i.at, i.event_id))
    times = [i.at for i in ordered]
    best: dict[tuple[str, str], tuple[tuple[timedelta, datetime, float, float], Read]] = {}
    # The time first, then the shape, and the shape once per position: reads come from a few
    # cameras, and most reads are near no incident (measured: 200,000 reads in random places, a
    # 500-corner boundary, 49 s testing every read's shape; the lane's ready report has the rest).
    inside: dict[tuple[float, float], bool] = {}
    for read in reads:
        first = bisect.bisect_left(times, read.at - tolerance)
        last = bisect.bisect_right(times, read.at + tolerance)
        if first == last:
            continue
        where = (read.lat, read.lon)
        if where not in inside:
            inside[where] = covers(req.boundary, read.lat, read.lon)
        if not inside[where]:
            continue
        for incident in ordered[first:last]:
            rank = (abs(read.at - incident.at), read.at, read.lat, read.lon)
            key = (read.subject, incident.event_id)
            if key not in best or rank < best[key][0]:
                best[key] = (rank, read)
    by_id = {i.event_id: i for i in ordered}
    matches: dict[str, list[NearMatch]] = defaultdict(list)
    for (subject, event_id), (_, read) in best.items():
        incident = by_id[event_id]
        matches[subject].append(
            NearMatch(
                incident_event_id=event_id,
                incident_node_id=incident.node_id,
                incident_at=incident.at,
                read_at=read.at,
                lat=read.lat,
                lon=read.lon,
            )
        )
    subjects = [
        NearSubject(
            node_id=subject,
            incidents=len(found),
            days=len({m.incident_at.date() for m in found}),
            matches=sorted(found, key=lambda m: (m.incident_at, m.incident_event_id)),
        )
        for subject, found in matches.items()
        if len(found) >= req.min_incidents
    ]
    subjects.sort(key=lambda s: (-s.incidents, -s.days, s.node_id))
    return NearIncidentsResult(
        tolerance_minutes=req.tolerance_minutes,
        incidents=len(ordered),
        total=len(subjects),
        subjects=subjects[req.offset : req.offset + req.limit],
    )


def together(req: SeenTogetherRequest, reads: Sequence[Read]) -> SeenTogetherResult:
    """Every pair of a first-subject read and a second-subject read at the same place within the
    tolerance of each other, earliest first."""
    tolerance = timedelta(minutes=req.tolerance_minutes)
    first_id, second_id = req.subjects
    seconds: dict[str, list[Read]] = defaultdict(list)
    for read in reads:
        if read.subject == second_id:
            seconds[read.place].append(read)
    for found in seconds.values():
        found.sort(key=lambda r: (r.at, r.lat, r.lon))
    times = {place: [r.at for r in found] for place, found in seconds.items()}
    spans: list[tuple[Read, int, int]] = []
    for read in reads:
        if read.subject != first_id or read.place not in times:
            continue
        when = times[read.place]
        lo = bisect.bisect_left(when, read.at - tolerance)
        hi = bisect.bisect_right(when, read.at + tolerance)
        if hi > lo:
            spans.append((read, lo, hi))
    # Counted before any pair is built, so the bound holds memory too, not only the answer.
    refuse_past("pairs", sum(hi - lo for _, lo, hi in spans), TOGETHER_PAIRS_OPTIONS)
    pairs: list[TogetherSighting] = []
    for read, lo, hi in spans:
        there = seconds[read.place]
        pairs.extend(
            TogetherSighting(first_at=read.at, second_at=other.at, lat=read.lat, lon=read.lon)
            for other in there[lo:hi]
        )
    pairs.sort(key=lambda p: (min(p.first_at, p.second_at), p.first_at, p.second_at, p.lat, p.lon))
    return SeenTogetherResult(
        tolerance_minutes=req.tolerance_minutes,
        subjects=list(req.subjects),
        total=len(pairs),
        together=pairs[req.offset : req.offset + req.limit],
    )


def empty_near(req: NearIncidentsRequest) -> NearIncidentsResult:
    """No incident the reader may see: no one was near."""
    return NearIncidentsResult(tolerance_minutes=req.tolerance_minutes, incidents=0, total=0)
