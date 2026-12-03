"""Chapter 12 of the Prison Intelligence demo: throw-overs tied to vehicles and people seen on
cameras (`THROW_OVER_DEMO_DATA_DESIGN.md` v0.2 section 3; the owner's rulings R34 to R38, R40
and R45 of 3 December 2026). Proved from `pid_chapter12.build_chapter_12(plan)` alone, without
a store.

What each test guards, and what a mistake would do:
- the cameras: a camera off the four named roads, a perimeter camera off the wall, a number-plate
  camera inside the boundary round the perimeter road (it would put background traffic "near" every
  throw-over) — `test_the_cameras_stand_on_the_named_roads_and_on_the_wall`;
- the vehicles and their plates: a plate of a real shape outside "ZZ", or a duplicate —
  `test_the_vehicles_are_400_to_600_and_three_story_vehicles_with_zz_plates`;
- the reads: too many or too few, outside the two months, a read with no position, or a link whose
  count is not its reads — `test_the_reads_are_20000_to_30000_in_the_window_each_at_its_camera`;
- the pattern the analyst finds (step 2): the clear vehicle not first, a background vehicle near
  more than once — `test_who_was_near_finds_the_clear_vehicle_then_the_weaker_then_the_regular`;
- the story morning (step 3) and the tie (step 4) —
  `test_the_story_morning_and_the_call_before_the_van_appears`, `test_the_keepers_and_the_tie`;
- the marking (R49: chapter 12's data is PUBLIC, the plan's stays OFFICIAL) —
  `test_chapter_12s_data_is_public_and_the_plan_keeps_its_own_marking`;
- a read or link of the pickup left in the local unit while the pickup is regional —
  `test_every_link_and_read_takes_the_regional_unit_when_either_end_has_it`;
- a plate out of the owner's form (R36), in an item or either file —
  `test_every_plate_made_is_in_the_owners_form_in_every_file`;
- R38: chapter 12 loads after chapter 11 and moves nothing before it —
  `test_chapter_12_adds_and_changes_nothing_of_the_plan`.
"""

from __future__ import annotations

import dataclasses
import math
import re
from collections import Counter
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import pytest

from demo_fixtures import pid_chapter12 as c12
from demo_fixtures import pid_plan

ROADS = {"A338 Salisbury Road", "Priory Road", "North Standen Road", "A4 Bath Road"}
#: Every demo plate, as the owner set it on 3 December 2026 from the adviser's reading of the DVLA's
#: published rules (leaflet INF104: I, Q and Z are never used in a memory tag, Z only as a random
#: letter; the three random letters never use I or Q): "ZZ", a real age identifier (02 to 26, or
#: 51 to 76), a space, then three letters with no I and no Q (R36).
PLATE = re.compile(r"^ZZ(0[2-9]|1\d|2[0-6]|5[1-9]|6\d|7[0-6]) [A-HJ-PR-Z]{3}$")
START = datetime(2026, 3, 1, tzinfo=UTC)
END = datetime(2026, 5, 1, tzinfo=UTC)


@pytest.fixture(scope="module")
def plan() -> pid_plan.Plan:
    return pid_plan.build_plan("demo")


@pytest.fixture(scope="module")
def ch(plan: pid_plan.Plan) -> c12.Chapter12:
    return c12.build_chapter_12(plan)


def _metres(a: tuple[float, float], b: tuple[float, float]) -> float:
    k = math.cos(math.radians((a[0] + b[0]) / 2)) * 111_320
    return math.hypot((a[1] - b[1]) * k, (a[0] - b[0]) * 111_320)


def _to_segment(p: tuple[float, float], a: tuple[float, float], b: tuple[float, float]) -> float:
    k = math.cos(math.radians(p[0])) * 111_320
    ax, ay = (a[1] - p[1]) * k, (a[0] - p[0]) * 111_320
    bx, by = (b[1] - p[1]) * k, (b[0] - p[0]) * 111_320
    dx, dy = bx - ax, by - ay
    t = max(0.0, min(1.0, -(ax * dx + ay * dy) / (dx * dx + dy * dy)))
    return math.hypot(ax + t * dx, ay + t * dy)


def test_the_cameras_stand_on_the_named_roads_and_on_the_wall(ch: c12.Chapter12) -> None:
    plates = [c for c in c12.CAMERAS if c.kind == "number plate"]
    walls = [c for c in c12.CAMERAS if c.kind == "perimeter"]
    assert 4 <= len(plates) <= 6 and 3 <= len(walls) <= 4
    assert {c.road for c in plates} == ROADS
    lat_lo, lat_hi, lon_lo, lon_hi = pid_plan.BASEMAP_EXTENT
    wall = next(p for p in pid_plan.SITE_PLAN if p.kind == "wall").ring
    edges = list(zip(wall, [*wall[1:], wall[0]], strict=True))
    for cam in c12.CAMERAS:
        assert lat_lo <= cam.point[0] <= lat_hi and lon_lo <= cam.point[1] <= lon_hi
        inside = c12.inside(cam.point, c12.GUIDE_BOUNDARY)
        if cam.kind == "perimeter":
            assert min(_to_segment(cam.point, a, b) for a, b in edges) < 1, cam.ref
            assert inside, cam.ref
        else:
            assert not inside, f"{cam.ref} is inside the boundary round the perimeter road"
            assert _metres(cam.point, pid_plan.PLACE_POINTS["wing:F"]) < 2_600, cam.ref
    east = [c for c in walls if _to_segment(c.point, *pid_plan.EAST_WALL) < 1]
    assert len(east) == 1, "one perimeter camera covers the east wall by the hotspot yards"
    # R34: each camera is a Location with a property saying it is one and of which kind.
    for cam in c12.CAMERAS:
        ent = ch.entity(cam.key)
        assert ent.entity_type == "Location"
        assert ent.properties["camera_kind"] == cam.kind
        assert ent.properties["site_ref"] == cam.ref and cam.ref.startswith("pid:")


def test_the_vehicles_are_400_to_600_and_three_story_vehicles_with_zz_plates(
    ch: c12.Chapter12,
) -> None:
    vehicles = [e for e in ch.entities if e.entity_type == "Vehicle"]
    story = {c12.CLEAR, c12.WEAKER, c12.REGULAR}
    assert story <= {v.key for v in vehicles}
    assert 400 <= len(vehicles) - 3 <= 600
    plates = [str(v.properties["vrm"]) for v in vehicles]
    assert len(set(plates)) == len(plates), "every plate once"
    assert len(set(plates)) == len(plates)


def _plates_breaking_the_form(plan: pid_plan.Plan, ch: c12.Chapter12) -> set[tuple[str, str]]:
    """Every plate chapter 12 makes, wherever it goes (the vehicle items, the vehicles file and
    the reads file), that is not in the owner's form, with where it was found."""
    found = {("item", str(e.properties["vrm"])) for e in ch.entities if e.entity_type == "Vehicle"}
    for file in (c12.VEHICLES_FILE, c12.READS_FILE):
        found |= {(file, row["vrm"]) for row in c12.rows_of(plan, ch, file)}
    return {(where, plate) for where, plate in found if not PLATE.match(plate)}


def _with_plate(ch: c12.Chapter12, key: str, plate: str) -> c12.Chapter12:
    entities = tuple(
        dataclasses.replace(e, properties={**e.properties, "vrm": plate}) if e.key == key else e
        for e in ch.entities
    )
    return dataclasses.replace(ch, entities=entities)


def test_every_plate_made_is_in_the_owners_form_in_every_file(
    plan: pid_plan.Plan, ch: c12.Chapter12
) -> None:
    """R36, as the owner set it on 3 December from the DVLA's rules (`PLATE`): every plate the
    generator makes, in the vehicle items, `pid_vehicles.csv` and `pid_anpr_reads.csv`, and every
    plate the guide quotes, is "ZZ", an age identifier of 02 to 26 or 51 to 76, a space, and three
    letters without I or Q."""
    assert _plates_breaking_the_form(plan, ch) == set()
    made = {str(e.properties["vrm"]) for e in ch.entities if e.entity_type == "Vehicle"}
    guide = (Path(__file__).parents[3] / "OspreyFlow_Core" / "DEMO_GUIDE.md").read_text()
    quoted = set(re.findall(r"\bZZ\d\d ?[A-Z]{3}\b", guide))
    assert quoted and quoted <= made, quoted - made
    # Shown able to fail: a plate breaking each part of the form, planted on the pickup (a vehicle
    # with reads) as the generator's own property, found in the item and in both files.
    for bad in (
        "AB22 TXS",  # a memory tag other than ZZ
        "ZY22 TXS",
        "ZZ01 TXS",  # an age outside both ranges
        "ZZ27 TXS",
        "ZZ50 TXS",
        "ZZ77 TXS",
        "ZZ22 TIS",  # an I among the three letters
        "ZZ22 QXS",  # a Q among them
        "ZZ22TXS",  # no space
    ):
        planted = _with_plate(ch, c12.WEAKER, bad)
        assert _plates_breaking_the_form(plan, planted) == {
            ("item", bad), (c12.VEHICLES_FILE, bad), (c12.READS_FILE, bad),
        }, bad  # fmt: skip
    # The form's edges are in it: Z among the letters, and the ages 02, 26, 51 and 76.
    for good in ("ZZ02 ZZZ", "ZZ26 ABC", "ZZ51 XYZ", "ZZ76 HJK"):
        assert PLATE.match(good), good


def test_the_reads_are_20000_to_30000_in_the_window_each_at_its_camera(ch: c12.Chapter12) -> None:
    assert 20_000 <= len(ch.reads) <= 30_000
    points = {c.key: c.point for c in c12.CAMERAS}
    by_pair: Counter[tuple[str, str]] = Counter()
    for read in ch.reads:
        assert START <= read.at < END, read
        assert read.camera in points and (read.lat, read.lon) == points[read.camera]
        by_pair[(read.vehicle, read.camera)] += 1
    links = [lk for lk in ch.links if lk.link_type == "PRESENT_AT"]
    assert {(lk.source, lk.target): lk.occurrences for lk in links} == dict(by_pair)
    for lk in links:
        times = sorted(r.at for r in ch.reads if (r.vehicle, r.camera) == (lk.source, lk.target))
        assert (lk.first_seen, lk.last_seen) == (times[0], times[-1])
    # Reads are distinct: no vehicle read twice at one camera at the same minute.
    assert len({(r.vehicle, r.camera, r.at) for r in ch.reads}) == len(ch.reads)


def test_who_was_near_finds_the_clear_vehicle_then_the_weaker_then_the_regular(
    plan: pid_plan.Plan, ch: c12.Chapter12
) -> None:
    near = c12.near_incidents(plan, ch, c12.GUIDE_BOUNDARY, tolerance_minutes=15)
    assert near[c12.CLEAR] == (14, 9)
    assert near[c12.WEAKER] == (6, 5)
    assert 2 <= near[c12.REGULAR][0] < 6
    ranked = sorted(near.items(), key=lambda kv: (-kv[1][0], -kv[1][1], kv[0]))
    assert [k for k, _ in ranked[:3]] == [c12.CLEAR, c12.WEAKER, c12.REGULAR]
    background = {k: v for k, v in near.items() if k not in (c12.CLEAR, c12.WEAKER, c12.REGULAR)}
    assert all(n <= 1 for n, _ in background.values()), "a background vehicle is near once at most"
    assert near == c12.NEAR_FIGURES  # the figures the guide quotes, computed and pinned
    # Every one of the clear vehicle's fourteen is a hotspot throw-over.
    yard_of = {
        lk.source: lk.properties.get("yard") for lk in plan.links if lk.link_type == "OCCURRED_AT"
    }
    assert all(yard_of[i] in pid_plan.HOTSPOT_YARDS for i in c12.STORY_INCIDENTS[c12.CLEAR])
    # Shown able to fail: a boundary that leaves out the east wall finds the van nowhere.
    away = c12.near_incidents(plan, ch, c12.WEST_HALF_BOUNDARY, tolerance_minutes=15)
    assert c12.CLEAR not in away


def test_the_story_morning_and_the_call_before_the_van_appears(
    plan: pid_plan.Plan, ch: c12.Chapter12
) -> None:
    morning = c12.STORY_MORNING
    assert morning.weekday() == 6 and pid_plan.WINDOW_START <= morning <= pid_plan.WINDOW_END
    first, second = c12.STORY_THROW_OVERS
    at = {lk.source: lk.first_seen for lk in plan.links if lk.link_type == "OCCURRED_AT"}
    assert at[first].date() == morning == at[second].date() and at[first] < at[second]
    vans = sorted((r.at, r.camera) for r in ch.reads if r.vehicle == c12.CLEAR)
    east = next(c.key for c in c12.CAMERAS if _to_segment(c.point, *pid_plan.EAST_WALL) < 1)
    for inc in (first, second):
        t = at[inc]
        assert any(cam == east and timedelta(minutes=2) <= t - r <= timedelta(minutes=5)
                   for r, cam in vans), inc  # fmt: skip
        assert any(cam != east and timedelta(minutes=8) <= t - r <= timedelta(minutes=15)
                   for r, cam in vans), inc  # fmt: skip
        assert any(cam != east and timedelta(minutes=3) <= r - t <= timedelta(minutes=8)
                   for r, cam in vans), inc  # fmt: skip
    # The call: the Wing F prisoner's PIN account calls the keeper's number that morning, before
    # the van appears for the second throw-over.
    call = next(
        lk for lk in plan.links
        if lk.link_type == "COMMUNICATED_WITH" and lk.target == c12.KEEPER_NUMBER
    )  # fmt: skip
    calls = [t for t in pid_plan.link_instants(plan, call) if t.date() == morning]
    van_at_wall = max(r for r, cam in vans if cam == east and r < at[second])
    assert calls and min(calls) < van_at_wall


def test_the_keepers_and_the_tie(plan: pid_plan.Plan, ch: c12.Chapter12) -> None:
    keeper = {lk.target: lk.source for lk in ch.links if lk.link_type == "KEEPER_OF"}
    assert set(keeper) == {c12.CLEAR, c12.WEAKER, c12.REGULAR}, "only the story vehicles"
    # The weaker vehicle belongs to someone already in the cast (R35): the man arrested outside
    # the wall, and every one of its reads is before his arrest was reported.
    assert keeper[c12.WEAKER] == "arrested_outside"
    reported = plan.entity("report:pryce").properties["sent_at"]
    assert all(r.at < reported for r in ch.reads if r.vehicle == c12.WEAKER)
    # The clear vehicle's keeper uses a number a Wing F prisoner's PIN account already calls.
    van_keeper = keeper[c12.CLEAR]
    uses = [lk for lk in ch.links if lk.link_type == "USES" and lk.source == van_keeper]
    assert [lk.target for lk in uses] == [c12.KEEPER_NUMBER]
    callers = {
        lk.source for lk in plan.links
        if lk.link_type == "COMMUNICATED_WITH" and lk.target == c12.KEEPER_NUMBER
    }  # fmt: skip
    assert callers == {f"pin:{c12.CALLING_PRISONER}"}
    cells = {
        lk.target for lk in plan.links
        if lk.link_type == "PRESENT_AT" and lk.source == c12.CALLING_PRISONER
        and (lk.last_seen is None or lk.last_seen >= c12.STORY_MORNING)
    }  # fmt: skip
    assert cells and all(c.startswith("cell:F") for c in cells), "a Wing F prisoner"
    # R40: no invented person is placed anywhere, so at no real address.
    new_people = {e.key for e in ch.entities if e.entity_type == "Person"}
    assert new_people == {van_keeper, keeper[c12.REGULAR]}
    for lk in ch.links:
        if lk.source in new_people or lk.target in new_people:
            assert lk.link_type in ("KEEPER_OF", "USES"), lk
    for e in ch.entities:
        assert "address" not in e.properties and "lat" not in e.properties
    # Their names are the PID's own, unused by anyone else in the plan.
    taken = {
        (e.properties.get("given_names"), e.properties.get("family_name"))
        for e in plan.entities if e.entity_type == "Person"
    }  # fmt: skip
    for key in new_people:
        props = ch.entity(key).properties
        assert (props["given_names"], props["family_name"]) not in taken
        assert props["family_name"] in pid_plan.SURNAMES
        assert str(props["nino"]).startswith("QQ")
    assert len({ch.entity(k).properties["nino"] for k in new_people}) == 2


def test_chapter_12s_data_is_public_and_the_plan_keeps_its_own_marking(
    plan: pid_plan.Plan, ch: c12.Chapter12
) -> None:
    """R49 (the owner, 3 December: "it's a demo so marking is not relevant, make it public"):
    every camera, vehicle, keeper and read of chapter 12 is marked PUBLIC, with handling code P and
    its unit; the rest of the prison dataset stays OFFICIAL, as ADR-120 Amendment 16 has it."""
    marks = {e.handling.classification for e in ch.entities}
    marks |= {lk.handling.classification for lk in ch.links}
    assert marks == {"PUBLIC"}
    assert {e.handling.handling_code for e in ch.entities} == {"P"}
    units = {e.handling.owning_unit for e in ch.entities} | {
        lk.handling.owning_unit for lk in ch.links
    }
    assert units <= {pid_plan.LOCAL_UNIT, pid_plan.REGIONAL_UNIT}
    assert {e.handling.classification for e in plan.entities} == {"OFFICIAL"}
    assert {lk.handling.classification for lk in plan.links} == {"OFFICIAL"}


def test_every_link_and_read_takes_the_regional_unit_when_either_end_has_it(
    plan: pid_plan.Plan, ch: c12.Chapter12
) -> None:
    """The plan's own unit rule (ADR-127 Amendment 8, decision 11; `pid_plan`'s `finish`), which
    R49's PUBLIC marking does not set aside: a link takes the regional unit when either of its ends
    has it, and a read takes its vehicle's. Otherwise a reader of the local unit alone is given the
    pickup's reads, a vehicle they may not see (rule 3; the review's M1)."""
    handling = {e.key: e.handling for e in (*plan.entities, *ch.entities)}
    assert handling[c12.WEAKER].owning_unit == pid_plan.REGIONAL_UNIT, "the pickup is regional"
    for lk in ch.links:
        regional = any(
            handling[end].owning_unit == pid_plan.REGIONAL_UNIT for end in (lk.source, lk.target)
        )
        assert lk.handling == (c12.REGIONAL if regional else c12.LOCAL), lk
    assert any(lk.link_type == "PRESENT_AT" and lk.source == c12.WEAKER for lk in ch.links)
    vehicle = {
        str(e.properties["vrm"]): e.handling for e in ch.entities if e.entity_type == "Vehicle"
    }
    rows = c12.rows_of(plan, ch, c12.READS_FILE)
    for row in rows:
        mark = vehicle[row["vrm"]]
        assert (row["owning_unit"], row["originator"]) == (mark.owning_unit, mark.originator), row
    pickup = str(next(e for e in ch.entities if e.key == c12.WEAKER).properties["vrm"])
    in_file = sum(r["vrm"] == pickup for r in rows)
    assert in_file == sum(r.vehicle == c12.WEAKER for r in ch.reads) > 0


def test_chapter_12_adds_and_changes_nothing_of_the_plan(
    plan: pid_plan.Plan, ch: c12.Chapter12
) -> None:
    again = pid_plan.build_plan("demo")
    assert again == plan, "building chapter 12 changes nothing the plan holds"
    assert c12.build_chapter_12(again) == ch, "deterministic"
    held = {e.key for e in plan.entities}
    assert not held & {e.key for e in ch.entities}, "every entity new"
    plan_pairs = {(lk.link_type, lk.source, lk.target) for lk in plan.links}
    for lk in ch.links:
        assert (lk.link_type, lk.source, lk.target) not in plan_pairs
        for end in (lk.source, lk.target):
            assert end in held or any(e.key == end for e in ch.entities), lk
        assert lk.key.startswith("c12-")
    assert set(ch.moment_of.values()) == {"chapter12"}
    assert date(2026, 3, 1) <= c12.STORY_MORNING <= date(2026, 4, 30)


def _paths(links: list[pid_plan.PlanLink], source: str) -> dict[str, tuple[int, int]]:
    """Node -> (shortest distance, how many shortest routes) from `source`, every link counted."""
    adj: dict[str, set[str]] = {}
    for lk in links:
        if lk.source != lk.target:
            adj.setdefault(lk.source, set()).add(lk.target)
            adj.setdefault(lk.target, set()).add(lk.source)
    dist, count, queue = {source: 0}, {source: 1}, [source]
    for here in queue:
        for there in sorted(adj.get(here, ())):
            if there not in dist:
                dist[there], count[there] = dist[here] + 1, count[here]
                queue.append(there)
            elif dist[there] == dist[here] + 1:
                count[there] += count[here]
    return {k: (dist[k], count[k]) for k in dist}


def test_no_path_between_two_cast_members_changes_after_chapter_12(
    plan: pid_plan.Plan, ch: c12.Chapter12
) -> None:
    """OQ1 (parked for the owner): cameras join vehicles to each other, so path answers can change
    after chapter 12. Between any two people of the cast, none does, in length or in number of
    routes; the new routes reach only the new keepers and the vehicles (the lane's report lists
    them). The guide asks no path question through a camera."""
    before = list(pid_plan.links_at(plan, "chapter9", secret_cleared=False))
    after = [*before, *ch.links]
    cast = sorted(pid_plan.CAST)

    def changed(extra: list[pid_plan.PlanLink]) -> list[tuple[str, str]]:
        out = []
        for s in cast:
            a, b = _paths(before, s), _paths([*after, *extra], s)
            out += [(s, t) for t in cast if t > s and a.get(t) != b.get(t)]
        return out

    assert changed([]) == []
    # Shown able to fail: were the unconnected prisoner (Brindle Heath's, joined to nobody) the
    # van's keeper, he and Pryce would gain a route through a camera where they had none.
    planted = dataclasses.replace(
        ch.links[-1], link_type="KEEPER_OF", source="unconnected", target=c12.CLEAR
    )
    assert ("arrested_outside", "unconnected") in changed([planted])
