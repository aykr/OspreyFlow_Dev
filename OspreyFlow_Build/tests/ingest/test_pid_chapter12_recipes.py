"""Chapter 12's three loads, held to their files (`demo_fixtures.pid_chapter12`; the owner's rulings
R34 to R38 of 3 December 2026): the cameras, the vehicles with their keepers, and the number-plate
reads, each through its committed recipe on the golden tests' graph stand-in, against the
deployment's ontology, whose core version 18 carries a vehicle's plate, a camera's kind, a read's
position and "keeper of" (R48). Every expectation is
derived from `build_chapter_12`, never typed. What a mistake would do, and the case that catches it:

- a camera without its kind or its point, or a vehicle without its plate —
  `test_every_camera_and_vehicle_is_one_item_with_its_properties`;
- a read without its time or position, so the trail and "who was near" never see it, or a pair's
  reads not one link counting them — `test_every_read_is_an_event_with_its_time_and_position`;
- a keeper made anew instead of found (Pryce, from the reports), the keeper's number made anew
  instead of the one the Wing F prisoner calls —
  `test_the_keepers_are_found_or_made_as_the_plan_says`;
- an element not PUBLIC, or the person chapter 12 finds re-marked (R49) —
  `test_chapter_12_loads_public_and_leaves_pryces_own_marking`;
- a read of the pickup loaded in the local unit while the pickup is regional (the review's M1) —
  `test_the_pickups_reads_load_in_its_regional_unit`;
- a recipe the seed's own checks would refuse — `test_each_recipe_passes_the_seeds_checks`.
"""

from __future__ import annotations

from collections import Counter
from typing import Any

import pytest
from services.api.studio_publish import load_with_rules
from services.api.studio_recipes import check_seeded_recipe
from services.ingest import staging

from adapters.media_objectstore.testing import InMemoryMediaStore
from demo_fixtures import pid_chapter12 as c12
from ontology.handling import load_uk_le_scheme
from tests.ingest.pid_golden_support import (
    CASE,
    LOADER,
    ONTOLOGY,
    PLAN,
    msisdn,
    recipe_for,
    rows_of,
)
from tests.ingest.recipe_test_support import (  # noqa: F401 (the autouse fixture)
    LocalStore,
    MergingGraph,
    local_staging,
)
from tests.ingest.test_row_keys import KeyStore, Sink

SCHEME = load_uk_le_scheme()
CH = c12.build_chapter_12(PLAN)
DATASET_ONTOLOGY = ONTOLOGY
CAMERAS, VEHICLES, READS = c12.CHAPTER_12_FILES


async def _load(graph: MergingGraph, file: str, rows: list[dict[str, str]], store: KeyStore) -> Any:
    report, events, _held = await load_with_rules(
        recipe_for(file),
        rows,
        LOADER,
        graph=graph,  # type: ignore[arg-type]
        ontology=DATASET_ONTOLOGY,
        load_id=f"load-{file}",
        investigation_scope=CASE,
        source=file,
        media=InMemoryMediaStore(),
        rules=None,
        scheme=SCHEME,
        sink=Sink(store, CASE),  # type: ignore[arg-type]
    )
    assert report.rejections == [], (file, report.rejections[:3])
    return report, events


@pytest.fixture(scope="module")
async def world(tmp_path_factory: pytest.TempPathFactory) -> Any:
    """The seed's own loads that chapter 12 finds by reference, in the seed's order: the estate,
    the prisoners, Pryce's report row, and the calls to the keeper's number (which make the number
    and the PIN account that calls it); then chapter 12's three files. Loaded once for the module
    (25,000 reads), so it stages in a folder of its own, as `local_staging` does for each test."""
    root = tmp_path_factory.mktemp("staging")
    patch = pytest.MonkeyPatch()
    patch.setattr(staging, "filesystem", lambda config, **_: LocalStore(root))
    try:
        return await _world()
    finally:
        patch.undo()


async def _world() -> Any:
    graph, store = MergingGraph(DATASET_ONTOLOGY), KeyStore()
    pryce = [r for r in rows_of("pid_intel_reports.csv") if "QQ240404C" in r.values()]
    assert pryce, "Pryce's report row"
    number = PLAN.entity(c12.KEEPER_NUMBER).properties["value_normalised"]
    calls = [r for r in rows_of("pid_pin_calls.csv") if msisdn(r["called_number"]) == number]
    for file in ("pid_establishment_plan.csv", "pid_nomis_prisoners.csv"):
        await _load(graph, file, list(rows_of(file)), store)
    await _load(graph, "pid_intel_reports.csv", pryce, store)
    await _load(graph, "pid_pin_calls.csv", calls, store)
    before = {n.id for n in graph.live_nodes.values()}
    out = {}
    for file in c12.CHAPTER_12_FILES:
        out[file] = await _load(graph, file, list(rows_of(file)), store)
    return graph, before, out


def _nodes(graph: MergingGraph, kind: str) -> list[Any]:
    return [n for n in graph.live_nodes.values() if n.type == kind]


async def test_every_camera_and_vehicle_is_one_item_with_its_properties(world: Any) -> None:
    graph, _before, _out = world
    cameras = {n.properties.get("site_ref"): n for n in _nodes(graph, "Location")}
    for cam in c12.CAMERAS:
        node = cameras[cam.ref]
        assert node.properties["camera_kind"] == cam.kind and node.properties["name"] == cam.name
        assert node.properties.get("geometry_ref"), cam.ref
    plates = Counter(n.properties["vrm"] for n in _nodes(graph, "Vehicle"))
    expected = Counter(e.properties["vrm"] for e in CH.entities if e.entity_type == "Vehicle")
    assert plates == expected


async def test_every_read_is_an_event_with_its_time_and_position(world: Any) -> None:
    graph, _before, out = world
    _report, events = out[READS]
    assert len(events) == len(CH.reads)
    seen = Counter((e.occurred_at, e.lat, e.lon) for e in events)
    assert seen == Counter((r.at, r.lat, r.lon) for r in CH.reads)
    links = [e for e in graph.committed_edges if e.type == "PRESENT_AT"]
    assert sorted(lk.occurrences for lk in links) == sorted(
        lk.occurrences for lk in CH.links if lk.link_type == "PRESENT_AT"
    )


async def test_the_keepers_are_found_or_made_as_the_plan_says(world: Any) -> None:
    graph, before, _out = world
    people = {n.properties.get("nino"): n for n in _nodes(graph, "Person")}
    pryce = people["QQ240404C"]
    assert pryce.id in before, "Pryce is found, not made anew"
    keeps = {(e.source, e.target) for e in graph.committed_edges if e.type == "KEEPER_OF"}
    plates = {n.id: n.properties["vrm"] for n in _nodes(graph, "Vehicle")}
    by_key = {e.key: e for e in CH.entities}
    expected = set()
    for lk in CH.links:
        if lk.link_type == "KEEPER_OF":
            nino = (by_key.get(lk.source) or PLAN.entity(lk.source)).properties["nino"]
            expected.add((nino, by_key[lk.target].properties["vrm"]))
    assert {
        (next(p for p, n in people.items() if n.id == s), plates[t]) for s, t in keeps
    } == expected
    number = PLAN.entity(c12.KEEPER_NUMBER).properties["value_normalised"]
    (endpoint,) = [
        n for n in graph.live_nodes.values() if n.properties.get("value_normalised") == number
    ]
    assert endpoint.id in before, "the keeper's number is the one the PIN account already calls"
    van_keeper = by_key[c12.VAN_KEEPER].properties["nino"]
    uses = {(e.source, e.target) for e in graph.committed_edges if e.type == "USES"}
    assert (people[van_keeper].id, endpoint.id) in uses


async def test_chapter_12_loads_public_and_leaves_pryces_own_marking(world: Any) -> None:
    """R49: every element chapter 12 writes is PUBLIC; the person it finds (Pryce, from his report)
    keeps the marking his own load gave him."""
    graph, before, out = world
    for e in graph.committed_edges:
        if e.type in ("PRESENT_AT", "KEEPER_OF"):
            assert e.handling.classification == "PUBLIC", e.type
    _report, events = out[READS]
    assert {e.handling.classification for e in events} == {"PUBLIC"}
    assert {n.handling.classification for n in _nodes(graph, "Vehicle")} == {"PUBLIC"}
    cameras = {c.ref for c in c12.CAMERAS}
    marks = {
        n.properties.get("site_ref"): n.handling.classification for n in _nodes(graph, "Location")
    }
    assert {marks[ref] for ref in cameras} == {"PUBLIC"}
    assert "OFFICIAL" in {m for ref, m in marks.items() if ref not in cameras}, "the estate's own"
    (pryce,) = [n for n in _nodes(graph, "Person") if n.properties.get("nino") == "QQ240404C"]
    assert pryce.id in before and pryce.handling.classification == "OFFICIAL"


async def test_the_pickups_reads_load_in_its_regional_unit(world: Any) -> None:
    """A read takes its vehicle's unit, as every link of the plan takes the regional unit when
    either end has it: the pickup's links and read events load regional, every other read local."""
    graph, _before, out = world
    (pickup,) = [n for n in _nodes(graph, "Vehicle") if n.handling.owning_unit == c12.REGIONAL_UNIT]
    units = Counter(
        (e.source == pickup.id, e.handling.owning_unit)
        for e in graph.committed_edges
        if e.type == "PRESENT_AT"
    )
    assert set(units) == {(True, c12.REGIONAL_UNIT), (False, c12.LOCAL.owning_unit)}, units
    _report, events = out[READS]
    regional = sum(e.handling.owning_unit == c12.REGIONAL_UNIT for e in events)
    assert regional == sum(r.vehicle == c12.WEAKER for r in CH.reads) > 0


def test_each_recipe_passes_the_seeds_checks() -> None:
    for file in c12.CHAPTER_12_FILES:
        check_seeded_recipe(recipe_for(file), ONTOLOGY, SCHEME)
    # Shown able to fail: against a core without version 18's plate the vehicles are refused.
    vehicle = ONTOLOGY.entity_type("Vehicle")
    assert vehicle is not None
    bare = vehicle.model_copy(update={"identifiers": [], "properties": []})
    older = ONTOLOGY.model_copy(
        update={"entity_types": [bare if t.name == "Vehicle" else t for t in ONTOLOGY.entity_types]}
    )
    with pytest.raises(Exception, match="vrm"):
        check_seeded_recipe(recipe_for(VEHICLES), older, SCHEME)
