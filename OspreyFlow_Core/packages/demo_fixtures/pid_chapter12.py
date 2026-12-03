"""Chapter 12 of the Prison Intelligence demo: throw-overs tied to vehicles and people seen on
cameras (`THROW_OVER_DEMO_DATA_DESIGN.md` v0.2 section 3; the owner's rulings R34 to R38, R40
and R45 of 3 December 2026). Proved by `tests/scenarios/test_pid_chapter12.py`.

Chapter 12 is the demo's new last step, loaded after chapter 11 (R38), so it is derived from the
plan and never changes it, as chapter 9's monitoring batches are (`pid_monitoring.py`):
`build_chapter_12(plan)` reads the plan and adds, under the moment "chapter12",

- nine cameras, each a `Location` whose `camera_kind` says it is a camera and of which kind (R34):
  five number-plate cameras on the real roads the site report names (the A338 Salisbury Road,
  Priory Road, North Standen Road and the A4 Bath Road, R45), and four perimeter cameras on the
  invented wall, one of them on the east wall by the hotspot yards;
- 480 background vehicles and three story vehicles: a grey van (clear), a white pickup (weaker,
  kept by a man already in the cast, R35) and a blue hatchback (an innocent regular, read by the
  south wall on most weekdays; the data does not say who its keeper is beyond that), each plate in
  the owner's form from the DVLA's rules, with the area code "ZZ" (R36);
- about 25,000 number-plate reads, 1 March to 30 April 2026: `PRESENT_AT`, vehicle to camera, one
  plan link per pair counting its reads, and each read's minute in `Chapter12.reads`. The reads are
  marked PUBLIC, as all of chapter 12 is (R49), each in its vehicle's unit (the plan's unit rule);
- the keepers: the van's keeper (invented, with no address) uses a number a Wing F prisoner's PIN
  account already calls; the pickup's keeper is the man arrested outside the wall; the hatchback's
  is invented, with no address (R40).

The pattern (data design section 3): on 14 hotspot throw-overs, on 9 days, the van is read on an
approach road 8 to 15 minutes before, at the east wall 2 to 5 minutes before, and leaving 3 to 8
minutes after; on 6, on 5 days, the pickup does the same. Every other read is background traffic,
and no background vehicle is read inside the boundary round the perimeter road within 15 minutes of
more than one throw-over. The figures are `NEAR_FIGURES`, computed by `near_incidents` as the "near"
lane's route defines near.

Standard library only, deterministic from the plan's seed, no clock; no file but those
`write_chapter_12` writes under `incoming/`, beside chapter 9's.
"""

from __future__ import annotations

import csv
import hashlib
import math
import random
from collections import Counter
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from functools import cached_property
from pathlib import Path
from typing import Literal

from . import pid_plan
from .pid_names import FORENAMES, SURNAMES
from .pid_plan import REGIONAL_UNIT, Plan, PlanEntity, PlanHandling, PlanLink

Point = tuple[float, float]
CameraKind = Literal["number plate", "perimeter"]

#: Chapter 12's markings (R49, the owner, 3 December: "it's a demo so marking is not relevant, make
#: it public"): every camera, vehicle, keeper and read is PUBLIC, handling code P, with the unit
#: the plan's rule gives it; the rest of the dataset stays OFFICIAL (ADR-120 Amendment 16).
LOCAL = PlanHandling(classification="PUBLIC")
REGIONAL = PlanHandling(
    classification="PUBLIC", originator=REGIONAL_UNIT, owning_unit=REGIONAL_UNIT
)

READS_START = datetime(2026, 3, 1, tzinfo=UTC)
READS_END = datetime(2026, 5, 1, tzinfo=UTC)  # exclusive: to 30 April 23:59
#: The story morning (the sketch's step 3): Sunday 15 March 2026, with two hotspot throw-overs, at
#: 09:12 into yard 03 and at 11:13 into yard 04. The sketch's Sunday 8 March holds no morning
#: hotspot throw-over in the demo's data.
STORY_MORNING = date(2026, 3, 15)
STORY_THROW_OVERS = ("incident:to:0066", "incident:to:0067")

CLEAR = "vehicle:grey-van"
WEAKER = "vehicle:white-pickup"
REGULAR = "vehicle:blue-hatchback"
#: The van's keeper uses this number. One PIN account calls it, a background prisoner's on Wing F
#: (cell F1-24), 25 times from September 2025 to 19 March 2026, once at 09:46 on the story morning.
KEEPER_NUMBER = "number:0384"
CALLING_PRISONER = "prisoner:Z2729ZZ"
#: The pickup's keeper, already in the cast (R35): Jamie Pryce, arrested outside the wall.
WEAKER_KEEPER = "arrested_outside"
VAN_KEEPER = "keeper:grey-van"
REGULAR_KEEPER = "keeper:blue-hatchback"


@dataclass(frozen=True)
class Camera:
    key: str
    ref: str
    name: str
    kind: CameraKind
    road: str
    point: Point


def _on_wall(a: Point, b: Point) -> Point:
    """The middle of a wall edge given in the site plan's frame (metres north and east of
    Wing F)."""
    return pid_plan._offset((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)


_W = pid_plan._WALL_CORNERS
#: The number-plate cameras stand on the roads' own lines in the preview's tiles of 3 December,
#: each at a point at least 90 m from any building and 120 m from any housing area, but Priory
#: Road's, which runs along Hungerford's edge: its clearest point, 95 m from a building and 35 m
#: from a housing area's edge. The perimeter cameras stand on the wall, at the middle of an edge.
CAMERAS: tuple[Camera, ...] = (
    Camera("camera:anpr-a338-north", "pid:out:camera:anpr-01",
           "Number-plate camera, A338 Salisbury Road (north)", "number plate",
           "A338 Salisbury Road", (51.40355, -1.52363)),
    Camera("camera:anpr-a338-south", "pid:out:camera:anpr-02",
           "Number-plate camera, A338 Salisbury Road (south)", "number plate",
           "A338 Salisbury Road", (51.39878, -1.52572)),
    Camera("camera:anpr-priory-road", "pid:out:camera:anpr-03",
           "Number-plate camera, Priory Road", "number plate", "Priory Road",
           (51.40281, -1.51207)),
    Camera("camera:anpr-north-standen", "pid:out:camera:anpr-04",
           "Number-plate camera, North Standen Road", "number plate", "North Standen Road",
           (51.40912, -1.53706)),
    Camera("camera:anpr-a4-bath-road", "pid:out:camera:anpr-05",
           "Number-plate camera, A4 Bath Road", "number plate", "A4 Bath Road",
           (51.41382, -1.54454)),
    Camera("camera:wall-east", "pid:est1:camera:wall-east", "Perimeter camera, east wall",
           "perimeter", "Fenwick Moor perimeter road", _on_wall(_W[5], _W[6])),
    Camera("camera:wall-north", "pid:est1:camera:wall-north", "Perimeter camera, north wall",
           "perimeter", "Fenwick Moor perimeter road", _on_wall(_W[3], _W[4])),
    Camera("camera:wall-south", "pid:est1:camera:wall-south", "Perimeter camera, south wall",
           "perimeter", "Fenwick Moor perimeter road", _on_wall(_W[7], _W[0])),
    Camera("camera:wall-west", "pid:est1:camera:wall-west", "Perimeter camera, west wall",
           "perimeter", "Fenwick Moor perimeter road", _on_wall(_W[1], _W[2])),
)  # fmt: skip
_CAMERA = {c.key: c for c in CAMERAS}
_EAST = "camera:wall-east"
_ANPR = tuple(c.key for c in CAMERAS if c.kind == "number plate")
_PERIMETER = tuple(c.key for c in CAMERAS if c.kind == "perimeter")


def _grown(corners: Sequence[Point], by: float) -> tuple[Point, ...]:
    """A convex ring given in the site plan's frame, every edge moved `by` metres outward."""
    n = len(corners)
    cn = sum(c[0] for c in corners) / n
    ce = sum(c[1] for c in corners) / n
    lines = []
    for i in range(n):
        (an, ae), (bn, be) = corners[i], corners[(i + 1) % n]
        dn, de = bn - an, be - ae
        length = math.hypot(dn, de)
        nn, ne = -de / length, dn / length
        if (an - cn) * nn + (ae - ce) * ne < 0:
            nn, ne = -nn, -ne
        lines.append(((an + by * nn, ae + by * ne), (dn, de)))
    out = []
    for i in range(n):
        (p, d), (q, e) = lines[i - 1], lines[i]
        det = d[0] * -e[1] - d[1] * -e[0]
        t = ((q[0] - p[0]) * -e[1] - (q[1] - p[1]) * -e[0]) / det
        out.append(pid_plan._offset(p[0] + t * d[0], p[1] + t * d[1]))
    return tuple(out)


#: The boundary step 2 draws "round the perimeter road" (the sketch): the wall, every edge 60 m out.
#: It holds the four perimeter cameras and no number-plate camera.
GUIDE_BOUNDARY: tuple[Point, ...] = _grown(_W, 60)
#: A boundary round the prison's west half alone, away from the east wall: for the tests.
WEST_HALF_BOUNDARY: tuple[Point, ...] = tuple(
    pid_plan._offset(n, e) for n, e in ((-460, -780), (480, -780), (480, -300), (-460, -300))
)


def inside(point: Point, ring: Sequence[Point]) -> bool:
    """Even-odd: is (lat, lon) inside the ring, or on it, near enough."""
    lat, lon = point
    hit = False
    for (a_lat, a_lon), (b_lat, b_lon) in zip(ring, [*ring[1:], ring[0]], strict=True):
        if (a_lat > lat) != (b_lat > lat) and lon < a_lon + (lat - a_lat) * (b_lon - a_lon) / (
            b_lat - a_lat
        ):
            hit = not hit
    return hit


@dataclass(frozen=True, order=True)
class Read:
    """One number-plate read: a vehicle at a camera at a minute, at the camera's position."""

    at: datetime
    vehicle: str
    camera: str
    lat: float
    lon: float


@dataclass(frozen=True)
class Chapter12:
    entities: tuple[PlanEntity, ...]
    links: tuple[PlanLink, ...]
    reads: tuple[Read, ...]
    moment_of: Mapping[str, Literal["chapter12"]]

    @cached_property
    def _index(self) -> dict[str, PlanEntity]:
        return {e.key: e for e in self.entities}

    def entity(self, key: str) -> PlanEntity:
        return self._index[key]


# --- The story incidents ---------------------------------------------------------------------

#: The throw-overs each story vehicle is read near, pinned so the guide can quote them; each is a
#: hotspot throw-over with no other throw-over within 40 minutes of it (`_check_story`). The van's
#: are 14 on 9 days, the story morning's two among them; the pickup's are 6 on 5 days, every one
#: before Pryce's arrest was reported (2 April).
STORY_INCIDENTS: Mapping[str, tuple[str, ...]] = {
    CLEAR: tuple(f"incident:to:{n:04d}" for n in (
        19, 62, 63, 66, 67, 83, 87, 89, 97, 101, 165, 179, 198, 199,
    )),
    WEAKER: tuple(f"incident:to:{n:04d}" for n in (1, 2, 7, 12, 15, 47)),
}  # fmt: skip

#: vehicle -> (incidents near, days), inside `GUIDE_BOUNDARY` within 15 minutes, for every vehicle
#: near at least one throw-over: the figures step 2 shows.
NEAR_FIGURES: Mapping[str, tuple[int, int]] = {
    CLEAR: (14, 9), WEAKER: (6, 5), REGULAR: (3, 3),
    **{f"vehicle:{n:04d}": (1, 1) for n in (
        4, 11, 12, 29, 94, 104, 129, 199, 212, 220,
        248, 249, 258, 277, 282, 305, 339, 349, 415, 447,
    )},
}  # fmt: skip


def throw_overs(plan: Plan) -> dict[str, datetime]:
    """Incident key -> its time, for the 262 throw-overs."""
    out = {}
    for lk in plan.links:
        if lk.link_type == "OCCURRED_AT" and lk.source.startswith("incident:to:"):
            assert isinstance(lk.first_seen, datetime)
            out[lk.source] = lk.first_seen
    return out


def _isolated(times: Mapping[str, datetime], key: str, minutes: int = 40) -> bool:
    t = times[key]
    return all(abs((u - t).total_seconds()) > minutes * 60 for k, u in times.items() if k != key)


def choose_story_incidents(plan: Plan, rng: random.Random) -> dict[str, tuple[str, ...]]:
    """How `STORY_INCIDENTS` was chosen (run once, then pinned): the van's 14 on 9 days, the story
    morning's two first, then days of two and of one; the pickup's 6 on 5 other days before 2
    April."""
    times = throw_overs(plan)
    yard = {
        lk.source: lk.properties.get("yard") for lk in plan.links if lk.link_type == "OCCURRED_AT"
    }
    by_day: dict[date, list[str]] = {}
    for key in sorted(times, key=lambda k: times[k]):
        if yard[key] in pid_plan.HOTSPOT_YARDS and _isolated(times, key):
            by_day.setdefault(times[key].date(), []).append(key)
    assert by_day.get(STORY_MORNING, [])[:2] == list(STORY_THROW_OVERS), by_day.get(STORY_MORNING)
    twos = [d for d in sorted(by_day) if len(by_day[d]) >= 2 and d != STORY_MORNING]
    van_twos = sorted(rng.sample(twos, 4))
    ones = [d for d in sorted(by_day) if d not in van_twos and d != STORY_MORNING]
    van_ones = sorted(rng.sample(ones, 4))
    van = [*STORY_THROW_OVERS]
    for d in van_twos:
        van += by_day[d][:2]
    for d in van_ones:
        van.append(by_day[d][0])
    used = {STORY_MORNING, *van_twos, *van_ones}
    early = [d for d in sorted(by_day) if d not in used and d < date(2026, 4, 1)]
    pickup_two = rng.choice([d for d in early if len(by_day[d]) >= 2])
    pickup_ones = sorted(rng.sample([d for d in early if d != pickup_two], 4))
    pickup = [*by_day[pickup_two][:2], *(by_day[d][0] for d in pickup_ones)]
    return {CLEAR: tuple(sorted(van)), WEAKER: tuple(sorted(pickup))}


# --- Plates, names ------------------------------------------------------------------------------

# Every plate is in the owner's form of 3 December 2026 (R36), set from the adviser's reading of the
# DVLA's published rules, leaflet INF104: "ZZ" (I, Q and Z are never used in a memory tag), a real
# age identifier (02 to 26, or 51 to 76), a space, then three letters with no I and no Q (Z is used
# only as a random letter). The generator draws from a part of that form, and the test holds every
# plate it makes to the whole form (`test_every_plate_made_is_in_the_owners_form_in_every_file`).
#: The three letters: no I and no Q, as the form says. Z is allowed but not drawn, so the plates
#: the guide quotes stay as they are.
_PLATE_LETTERS = "ABCDEFGHJKLMNOPRSTUVWXY"
#: Age identifiers in use by 30 April 2026, the reads' last day: March 2002 to March 2026, and
#: September 2001 to September 2025. The form's 76 is September 2026's, after the reads, so no car
#: read in March or April could carry it.
_AGES = (*range(2, 27), *range(51, 76))
_COLOURS = ("silver", "black", "white", "grey", "blue", "red", "green", "bronze")
_BODIES = ("hatchback", "saloon", "estate", "SUV", "van", "pickup", "MPV", "coupe")


def _plate(rng: random.Random, used: set[str]) -> str:
    while True:
        plate = f"ZZ{rng.choice(_AGES):02d} " + "".join(
            rng.choice(_PLATE_LETTERS) for _ in range(3)
        )
        if plate not in used:
            used.add(plate)
            return plate


def _person(
    rng: random.Random, plan: Plan, taken: set[tuple[str, str]], ninos: set[str]
) -> dict[str, object]:
    while True:
        pair = (rng.choice(FORENAMES), rng.choice(SURNAMES))
        if pair not in taken:
            taken.add(pair)
            break
    while True:
        nino = f"QQ{rng.randrange(1_000_000):06d}{rng.choice('ABCD')}"
        if nino not in ninos:
            ninos.add(nino)
            break
    born = date(1965, 1, 1) + timedelta(days=rng.randrange(30 * 365))
    return {"given_names": pair[0], "family_name": pair[1], "date_of_birth": born, "nino": nino}


# --- The reads -------------------------------------------------------------------------------

_DAYS = tuple(READS_START.date() + timedelta(days=i) for i in range(61))


def _at(day: date, minute_of_day: int) -> datetime:
    return datetime(day.year, day.month, day.day, tzinfo=UTC) + timedelta(minutes=minute_of_day)


class _Reads:
    def __init__(self) -> None:
        self.rows: set[tuple[datetime, str, str]] = set()

    def add(self, vehicle: str, camera: str, at: datetime) -> None:
        if READS_START <= at < READS_END:
            self.rows.add((at.replace(second=0, microsecond=0), vehicle, camera))

    def trip(self, rng: random.Random, vehicle: str, cams: Sequence[str], start: datetime) -> None:
        at = start
        for cam in cams:
            self.add(vehicle, cam, at)
            at += timedelta(minutes=rng.randint(2, 7))


def _background(rng: random.Random, vehicles: Sequence[str], reads: _Reads) -> None:
    """Commuters, regulars and occasional drivers on the number-plate cameras; and service
    vehicles (contractors, deliveries) at the perimeter cameras on weekdays."""
    for v in vehicles:
        kind = rng.choices(("commuter", "regular", "occasional"), (25, 40, 35))[0]
        cams = rng.sample(_ANPR, rng.randint(1, 2))
        for day in _DAYS:
            weekday = day.weekday() < 5
            if kind == "commuter":
                if weekday and rng.random() < 0.9:
                    reads.trip(rng, v, cams, _at(day, rng.randint(390, 539)))
                    reads.trip(rng, v, cams[::-1], _at(day, rng.randint(960, 1139)))
            elif kind == "regular":
                if rng.random() < 0.35:
                    out = rng.randint(420, 1260)
                    reads.trip(rng, v, cams, _at(day, out))
                    if rng.random() < 0.7:
                        reads.trip(
                            rng, v, cams[::-1], _at(day, min(out + rng.randint(30, 240), 1435))
                        )
            elif rng.random() < 0.08:
                reads.trip(rng, v, cams, _at(day, rng.randint(420, 1260)))
    for v in rng.sample(list(vehicles), 24):
        for day in rng.sample([d for d in _DAYS if d.weekday() < 5], rng.randint(3, 12)):
            cam = _EAST if rng.random() < 0.15 else rng.choice(_PERIMETER[1:])
            arrive = rng.randint(480, 959)
            reads.add(v, cam, _at(day, arrive))
            reads.add(v, cam, _at(day, arrive + rng.randint(20, 120)))


def _story(
    rng: random.Random, reads: _Reads, times: Mapping[str, datetime], incidents: Sequence[str],
    vehicle: str, approach: Sequence[str], leaving: Sequence[str],
) -> None:  # fmt: skip
    for key in incidents:
        t = times[key]
        cam = approach[0] if t.date() == STORY_MORNING else rng.choice(approach)
        reads.add(vehicle, cam, t - timedelta(minutes=rng.randint(8, 15)))
        reads.add(vehicle, _EAST, t - timedelta(minutes=rng.randint(2, 5)))
        reads.add(vehicle, rng.choice(leaving), t + timedelta(minutes=rng.randint(3, 8)))


def _ordinary(
    rng: random.Random, reads: _Reads, vehicle: str, cams: Sequence[str], per_week: float,
    before: date, avoid: Mapping[str, datetime],
) -> None:  # fmt: skip
    """A story vehicle's other driving, on the number-plate cameras only, and never within an hour
    of one of its own throw-overs (its pattern stays exactly the design's)."""
    for day in _DAYS:
        if day >= before or rng.random() >= per_week / 7:
            continue
        start = _at(day, rng.randint(420, 1200))
        if any(abs((start - t).total_seconds()) < 3600 for t in avoid.values()):
            continue
        reads.trip(rng, vehicle, rng.sample(list(cams), len(cams)), start)


def _regular(rng: random.Random, reads: _Reads) -> None:
    """The innocent regular's hatchback: in by the A338 south and past the south wall before 07:15,
    out the same way after 19:00, four or five weekdays a week. Its reason is the pattern; the data
    does not say its keeper works at the prison."""
    for day in _DAYS:
        if day.weekday() >= 5 or rng.random() < 0.12:
            continue
        arrive = rng.randint(400, 430)
        reads.add(REGULAR, "camera:anpr-a338-south", _at(day, arrive))
        reads.add(REGULAR, "camera:wall-south", _at(day, arrive + rng.randint(2, 4)))
        leave = rng.randint(1145, 1175)
        reads.add(REGULAR, "camera:wall-south", _at(day, leave))
        reads.add(REGULAR, "camera:anpr-a338-south", _at(day, leave + rng.randint(2, 4)))


def near_incidents(
    plan: Plan,
    ch: Chapter12,
    boundary: Sequence[Point],
    *,
    tolerance_minutes: int = 15,
    incidents: Mapping[str, datetime] | None = None,
) -> dict[str, tuple[int, int]]:
    """Vehicle -> (how many distinct incidents it was read near, on how many days), for every
    vehicle near at least one: a read inside the boundary within the tolerance of the incident's
    time, before or after, ends included (the "near" lane's route, `POST
    /v1/analytics/near-incidents`, as published 3 December). The incidents are the throw-overs."""
    times = throw_overs(plan) if incidents is None else incidents
    tol = timedelta(minutes=tolerance_minutes)
    by_vehicle: dict[str, set[str]] = {}
    ordered = sorted(times.items(), key=lambda kv: kv[1])
    stamps = [t for _, t in ordered]
    from bisect import bisect_left, bisect_right

    for read in ch.reads:
        if not inside((read.lat, read.lon), boundary):
            continue
        lo, hi = bisect_left(stamps, read.at - tol), bisect_right(stamps, read.at + tol)
        for key, _ in ordered[lo:hi]:
            by_vehicle.setdefault(read.vehicle, set()).add(key)
    return {v: (len(keys), len({times[k].date() for k in keys})) for v, keys in by_vehicle.items()}


def _one_near_at_most(
    plan: Plan, reads: _Reads, background: set[str], times: Mapping[str, datetime]
) -> None:
    """Drop a background vehicle's reads inside the boundary that would put it near a second
    throw-over, so the list step 2 shows holds only the story vehicles more than once."""
    tol = timedelta(minutes=15)
    seen: dict[str, str] = {}
    for at, vehicle, camera in sorted(reads.rows):
        if vehicle not in background or camera not in _PERIMETER:
            continue
        near = {k for k, t in times.items() if abs(t - at) <= tol}
        if not near:
            continue
        first = seen.setdefault(vehicle, min(near))
        if near != {first}:
            reads.rows.discard((at, vehicle, camera))


def build_chapter_12(plan: Plan) -> Chapter12:
    """Chapter 12's cameras, vehicles, reads and keepers, derived from the plan (the module's
    docstring)."""
    assert plan.profile == "demo", "chapter 12 is the demo's"
    rng = random.Random(plan.seed * 1_009 + 12)
    times = throw_overs(plan)
    _check_story(plan, times)
    ents: list[PlanEntity] = []
    for cam in CAMERAS:
        ents.append(PlanEntity(
            cam.key, "Location",
            {"name": cam.name, "site_ref": cam.ref, "camera_kind": cam.kind}, LOCAL,
        ))  # fmt: skip
    plates: set[str] = set()
    story = (
        (CLEAR, "grey", "van"), (WEAKER, "white", "pickup"), (REGULAR, "blue", "hatchback"),
    )  # fmt: skip
    # The pickup's row names Pryce, of the regional unit, so it takes that unit (a row takes the
    # regional unit when any element it names does, as the plan's rows do).
    pryce_unit = plan.entity(WEAKER_KEEPER).handling.owning_unit
    for key, colour, body in story:
        mark = REGIONAL if key == WEAKER and pryce_unit == REGIONAL_UNIT else LOCAL
        ents.append(PlanEntity(
            key, "Vehicle", {"vrm": _plate(rng, plates), "colour": colour, "body_type": body},
            mark,
        ))  # fmt: skip
    background = [f"vehicle:{i:04d}" for i in range(1, 481)]
    for key in background:
        ents.append(PlanEntity(
            key, "Vehicle",
            {"vrm": _plate(rng, plates), "colour": rng.choice(_COLOURS),
             "body_type": rng.choice(_BODIES)},
            LOCAL,
        ))  # fmt: skip
    taken = {
        (str(e.properties.get("given_names")), str(e.properties.get("family_name")))
        for e in plan.entities if e.entity_type == "Person"
    }  # fmt: skip
    ninos = {str(e.properties["nino"]) for e in plan.entities if "nino" in e.properties}
    for key in (VAN_KEEPER, REGULAR_KEEPER):
        ents.append(PlanEntity(key, "Person", _person(rng, plan, taken, ninos), LOCAL))

    reads = _Reads()
    _background(rng, background, reads)
    _one_near_at_most(plan, reads, set(background), times)
    _story(rng, reads, times, STORY_INCIDENTS[CLEAR], CLEAR,
           ("camera:anpr-a338-north", "camera:anpr-north-standen"),
           ("camera:anpr-a338-south", "camera:anpr-priory-road"))  # fmt: skip
    pryce = plan.entity("report:pryce").properties["sent_at"]
    assert isinstance(pryce, datetime)
    _story(rng, reads, times, STORY_INCIDENTS[WEAKER], WEAKER,
           ("camera:anpr-a4-bath-road", "camera:anpr-north-standen"),
           ("camera:anpr-a338-south",))  # fmt: skip
    van_times = {k: times[k] for k in STORY_INCIDENTS[CLEAR]}
    pickup_times = {k: times[k] for k in STORY_INCIDENTS[WEAKER]}
    _ordinary(rng, reads, CLEAR, ("camera:anpr-a338-north", "camera:anpr-a4-bath-road"), 3,
              date(2026, 5, 1), van_times)  # fmt: skip
    _ordinary(rng, reads, WEAKER, ("camera:anpr-a4-bath-road",), 2, pryce.date(), pickup_times)
    _regular(rng, reads)

    rows = tuple(Read(at, v, c, *_CAMERA[c].point) for at, v, c in sorted(reads.rows))
    links: list[PlanLink] = []
    unit = {e.key: e.handling.owning_unit for e in (*plan.entities, *ents)}

    def link(link_type: str, source: str, target: str, **kw: object) -> None:
        # The plan's unit rule (ADR-127 Amendment 8, decision 11, as `pid_plan`'s `finish` applies
        # it): a link takes the regional unit when either of its ends has it, so a reader of the
        # local unit alone is never given a link to an item they may not see.
        regional = REGIONAL_UNIT in (unit[source], unit[target])
        handling = REGIONAL if regional else LOCAL
        links.append(PlanLink(
            key=f"c12-{len(links) + 1:06d}", link_type=link_type, source=source, target=target,
            occurrences=int(kw.get("occ", 1)),  # type: ignore[call-overload]
            first_seen=kw.get("first"), last_seen=kw.get("last"),  # type: ignore[arg-type]
            properties={}, handling=handling,
        ))  # fmt: skip

    pairs: dict[tuple[str, str], list[datetime]] = {}
    for r in rows:
        pairs.setdefault((r.vehicle, r.camera), []).append(r.at)
    for (vehicle, camera), ats in sorted(pairs.items()):
        link("PRESENT_AT", vehicle, camera, occ=len(ats), first=ats[0], last=ats[-1])
    link("KEEPER_OF", VAN_KEEPER, CLEAR)
    link("KEEPER_OF", WEAKER_KEEPER, WEAKER)
    link("KEEPER_OF", REGULAR_KEEPER, REGULAR)
    link("USES", VAN_KEEPER, KEEPER_NUMBER)
    return Chapter12(
        entities=tuple(ents), links=tuple(links), reads=rows,
        moment_of=dict.fromkeys((lk.key for lk in links), "chapter12"),
    )  # fmt: skip


def _check_story(plan: Plan, times: Mapping[str, datetime]) -> None:
    """The pinned story holds in the plan: the story morning's throw-overs, the story incidents
    hotspot and isolated, the keeper's number called by the Wing F prisoner alone."""
    yard = {
        lk.source: lk.properties.get("yard") for lk in plan.links if lk.link_type == "OCCURRED_AT"
    }
    for key in (*STORY_INCIDENTS[CLEAR], *STORY_INCIDENTS[WEAKER]):
        assert yard[key] in pid_plan.HOTSPOT_YARDS and _isolated(times, key), key
    assert set(STORY_THROW_OVERS) <= set(STORY_INCIDENTS[CLEAR])
    callers = Counter(
        lk.source for lk in plan.links
        if lk.link_type == "COMMUNICATED_WITH" and lk.target == KEEPER_NUMBER
    )  # fmt: skip
    assert set(callers) == {f"pin:{CALLING_PRISONER}"}, callers


# --- The files (chapter 12's three loads) ------------------------------------------------------

CAMERAS_FILE = "pid_anpr_cameras.csv"
VEHICLES_FILE = "pid_vehicles.csv"
READS_FILE = "pid_anpr_reads.csv"
#: In the order they load: the reads find the cameras and the vehicles by reference.
CHAPTER_12_FILES = (CAMERAS_FILE, VEHICLES_FILE, READS_FILE)
RECIPE_OF: Mapping[str, str] = {
    CAMERAS_FILE: "pid_anpr_cameras_recipe.yaml",
    VEHICLES_FILE: "pid_vehicles_recipe.yaml",
    READS_FILE: "pid_anpr_reads_recipe.yaml",
}
INCOMING = "incoming"


@dataclass(frozen=True)
class Chapter12Stage:
    """One of chapter 12's loads, as the seed enters its pipeline and sets its folder watch."""

    file: str
    recipe: str
    moment: Literal["chapter12"] = "chapter12"


#: Chapter 12's loads in their order: the cameras, the vehicles, the reads.
STAGES: tuple[Chapter12Stage, ...] = tuple(
    Chapter12Stage(file, RECIPE_OF[file]) for file in CHAPTER_12_FILES
)
_HANDLING = (
    "classification", "handling_code", "action_code", "sanitisation_code", "originator",
    "owning_unit",
)  # fmt: skip
HEADERS: Mapping[str, tuple[str, ...]] = {
    CAMERAS_FILE: ("camera_ref", "name", "camera_kind", "road", "lat", "lon", *_HANDLING),
    VEHICLES_FILE: (
        "vrm", "colour", "body_type", "keeper_nino", "keeper_given_names", "keeper_family_name",
        "keeper_date_of_birth", "keeper_phone", *_HANDLING,
    ),
    READS_FILE: ("vrm", "camera_ref", "read_at", "lat", "lon", *_HANDLING),
}  # fmt: skip


def _marking(handling: PlanHandling) -> dict[str, str]:
    return {
        "classification": handling.classification,
        "handling_code": handling.handling_code,
        "action_code": handling.action_code or "",
        "sanitisation_code": handling.sanitisation_code or "",
        "originator": handling.originator,
        "owning_unit": handling.owning_unit,
    }


def _cell(value: object) -> str:
    if isinstance(value, datetime):
        return value.isoformat()
    return "" if value is None else str(value)


def rows_of(plan: Plan, ch: Chapter12, file: str) -> list[dict[str, str]]:
    """The file's rows, as the writer writes them: a camera per row; a vehicle per row with its
    keeper and the keeper's number where it has them; a read per row, in time order."""
    if file == CAMERAS_FILE:
        return [
            {
                "camera_ref": c.ref, "name": c.name, "camera_kind": c.kind, "road": c.road,
                "lat": repr(c.point[0]), "lon": repr(c.point[1]),
                **_marking(ch.entity(c.key).handling),
            }
            for c in CAMERAS
        ]  # fmt: skip
    if file == VEHICLES_FILE:
        keeper = {lk.target: lk.source for lk in ch.links if lk.link_type == "KEEPER_OF"}
        phone = {lk.source: lk.target for lk in ch.links if lk.link_type == "USES"}
        out = []
        for v in (e for e in ch.entities if e.entity_type == "Vehicle"):
            row = {"vrm": str(v.properties["vrm"]), "colour": str(v.properties["colour"]),
                   "body_type": str(v.properties["body_type"])}  # fmt: skip
            who = keeper.get(v.key)
            person = None
            if who is not None:
                person = ch.entity(who) if who in ch._index else plan.entity(who)
            number = phone.get(who or "")
            row.update({
                "keeper_nino": _cell(person and person.properties["nino"]),
                "keeper_given_names": _cell(person and person.properties.get("given_names")),
                "keeper_family_name": _cell(person and person.properties.get("family_name")),
                "keeper_date_of_birth": _cell(person and person.properties.get("date_of_birth")),
                "keeper_phone": _cell(number and plan.entity(number).properties["value_raw"]),
            })  # fmt: skip
            row.update(_marking(v.handling))
            out.append(row)
        return out
    if file == READS_FILE:
        vehicles = {e.key: e for e in ch.entities if e.entity_type == "Vehicle"}
        # A read takes its vehicle's marking: the camera is the local unit's, so by the plan's
        # unit rule the vehicle's unit decides (the pickup's reads are the regional unit's).
        return [
            {
                "vrm": str(vehicles[r.vehicle].properties["vrm"]),
                "camera_ref": _CAMERA[r.camera].ref,
                "read_at": r.at.isoformat(), "lat": repr(r.lat), "lon": repr(r.lon),
                **_marking(vehicles[r.vehicle].handling),
            }
            for r in ch.reads
        ]  # fmt: skip
    raise ValueError(f"{file!r} is not one of chapter 12's files: {CHAPTER_12_FILES}")


def output_name(file: str) -> str:
    return f"{INCOMING}/{file}"


def write_chapter_12(plan: Plan, out_dir: Path) -> list[tuple[str, int, int, str]]:
    """Writes the three files under `out_dir/incoming/` (the demo profile only), and answers each
    as (name, rows, bytes, SHA-256). A second call rewrites them byte for byte."""
    if plan.profile != "demo":
        return []
    ch = build_chapter_12(plan)
    out = []
    for file in CHAPTER_12_FILES:
        rows = rows_of(plan, ch, file)
        path = out_dir / output_name(file)
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("w", newline="", encoding="utf-8") as handle:
            writer = csv.DictWriter(handle, fieldnames=HEADERS[file], lineterminator="\n")
            writer.writeheader()
            writer.writerows(rows)
        data = path.read_bytes()
        out.append((output_name(file), len(rows), len(data), hashlib.sha256(data).hexdigest()))
    return out


__all__ = [
    "CAMERAS",
    "CHAPTER_12_FILES",
    "STAGES",
    "CLEAR",
    "GUIDE_BOUNDARY",
    "NEAR_FIGURES",
    "REGULAR",
    "STORY_INCIDENTS",
    "STORY_MORNING",
    "WEAKER",
    "Camera",
    "Chapter12",
    "Read",
    "build_chapter_12",
    "inside",
    "near_incidents",
    "rows_of",
    "write_chapter_12",
]
