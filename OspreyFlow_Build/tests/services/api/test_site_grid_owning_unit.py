"""SE9k: a site's grid cells take the site's owning unit and originator (the owner's ruling of 27
November 2026).

`recipes/site_grid.yaml` carries `originator: unit-1, owning_unit: unit-1` in its defaults, and
`POST .../sites/{id}/grid` drew every site's cells with them, whichever unit owned the site. Here
the route is run as it is served: the committed recipe loaded from its own path (rule 15, the
default at its real call site), the real recipe engine, and a real DuckDB geometry store. The graph
is the recipe tests' `MergingGraph`, which refuses what the ArcadeDB adapter refuses; it models no
access filtering. Raw and staged rows go to a temporary directory instead of the object store.

**What the unit decides in a read (`01_DOMAIN_MODEL.md` §2.2).** `owning_unit` and `originator`
filter a read only as the scope of a *restricted* handling code. A grid's cells are marked `P`,
which this slice does not change. So the access case is in two parts: as drawn, through the site's
own routes, where an account of another unit is refused and sent nothing; and the unit the stored
rows name, judged by the real access step over a copy of those rows under the restricted code `R`
(synthetic: no draw writes `R`). It does not show that `P` rows are withheld by unit; they are not.

**A grid already drawn as `unit-1`** stays so: a redraw matches a stored cell by `site_ref` and
leaves its marking (ADR-102: the unit stays the first write's), and a stored polygon is not loaded
again. Only what a redraw newly writes takes the site's unit. Nothing is backfilled.
"""

from __future__ import annotations

import asyncio
from collections.abc import Iterator, Sequence
from dataclasses import dataclass
from functools import reduce
from types import SimpleNamespace
from typing import Any

import duckdb
import pytest
from fastapi.testclient import TestClient
from services.api.app import (
    _SITE_GRID_RECIPE_PATH,
    app,
    get_analytics,
    get_audit,
    get_graph,
    get_handling_scheme,
    get_investigations,
    get_ontology,
    get_principal,
    get_sites,
)
from services.api.investigations import Investigation
from services.api.rule_evaluation import handling_readable
from services.ingest.connectors.geo.site_grid import site_grid_rows
from services.ingest.engine import run_recipe
from services.ingest.recipe_loader import load_recipe

from adapters.analytics_duckdb.adapter import AnalyticsDuckDBAdapter
from adapters.analytics_duckdb.schema import create_events_table, create_geometries_table
from geo.bilinear import ControlPoint
from geo.wkb import polygon_wkb
from ontology.handling import load_uk_le_scheme, merge_handling
from ontology.loader import load_default_ontology
from schemas.analytics import GeometryKind, GeometryRecord
from schemas.domain import Handling, NodeWrite, Principal
from tests.ingest.recipe_test_support import (
    MergingGraph,
    local_staging,  # noqa: F401 (the autouse fixture)
)
from tests.services.api.test_app import _FakeAudit, _FakeInvestigations
from tests.services.api.test_sites_routes import _CONTROL_POINTS, _FakeSites, _site

SCHEME = load_uk_le_scheme()

#: The site's unit: not the `unit-1` the recipe's defaults name.
SITE_UNIT = "unit-7"
GRID_URL = "/v1/investigations/inv-1/sites/site-1/grid"


def _principal(unit: str, **more: Any) -> Principal:
    return Principal(
        id=f"analyst-{unit}", clearance="OFFICIAL", org_unit=unit, roles=["analyst"], **more
    )


class _UnitInvestigations(_FakeInvestigations):
    """`inv-1`, owned by the site's unit: `get_authorized` refuses every other unit."""

    async def get(self, investigation_id: str) -> Investigation:
        found = await super().get(investigation_id)
        return found.model_copy(update={"owning_unit": SITE_UNIT})


class _CellGraph(MergingGraph):
    """`MergingGraph`, whose `find_node` answers with what the grid route reads off a stored cell:
    its latest properties, and the marking the adapter would hold, which is every write of the node
    merged by `merge_handling` (ADR-102: the owning unit and originator stay the first write's)."""

    def stored(self, node_id: str) -> SimpleNamespace:
        writes = [n for n in [*self.committed_nodes, *self.open_nodes] if n.id == node_id]
        return SimpleNamespace(
            id=node_id,
            type=writes[-1].type,
            properties=dict(writes[-1].properties),
            handling=reduce(
                lambda held, write: merge_handling(held, write.handling, SCHEME),
                writes[1:],
                writes[0].handling,
            ),
        )

    async def find_node(
        self, entity_type: str, field: str, value: str, principal: Any
    ) -> SimpleNamespace | None:
        found = await super().find_node(entity_type, field, value, principal)
        return None if found is None else self.stored(found.id)

    def cells(self) -> dict[str, SimpleNamespace]:
        """Every stored cell, by its `site_ref`."""
        stored = [self.stored(node_id) for node_id in self.nodes]
        return {node.properties["site_ref"]: node for node in stored}


@dataclass
class _World:
    client: TestClient
    graph: _CellGraph
    sites: _FakeSites
    con: duckdb.DuckDBPyConnection
    analytics: AnalyticsDuckDBAdapter

    def sign_in(self, principal: Principal) -> None:
        app.dependency_overrides[get_principal] = lambda: principal

    def draw(self, size: int) -> None:
        response = self.client.post(GRID_URL, json={"rows": size, "cols": size})
        assert response.status_code == 200, response.text

    def polygon_units(self) -> dict[str, tuple[str, str]]:
        """Each stored polygon's (owning unit, originator), as the store holds it."""
        rows = self.con.execute(
            "SELECT geometry_ref, owning_unit, originator FROM geometries"
        ).fetchall()
        return {ref: (owner, originator) for ref, owner, originator in rows}


def _geometry_store() -> tuple[duckdb.DuckDBPyConnection, AnalyticsDuckDBAdapter]:
    con = duckdb.connect(":memory:")
    create_events_table(con)
    create_geometries_table(con)
    return con, AnalyticsDuckDBAdapter(con, SCHEME)


@pytest.fixture
def world() -> Iterator[_World]:
    ontology = load_default_ontology()
    graph = _CellGraph(ontology)
    sites = _FakeSites(_site(owning_unit=SITE_UNIT, control_points=_CONTROL_POINTS))
    con, analytics = _geometry_store()

    app.dependency_overrides[get_sites] = lambda: sites
    app.dependency_overrides[get_graph] = lambda: graph
    app.dependency_overrides[get_ontology] = lambda: ontology
    app.dependency_overrides[get_audit] = lambda: _FakeAudit()
    app.dependency_overrides[get_analytics] = lambda: analytics
    app.dependency_overrides[get_handling_scheme] = lambda: SCHEME
    app.dependency_overrides[get_investigations] = lambda: _UnitInvestigations()

    made = _World(TestClient(app), graph, sites, con, analytics)
    made.sign_in(_principal(SITE_UNIT))
    try:
        yield made
    finally:
        app.dependency_overrides.clear()


def _units(writes: Sequence[NodeWrite]) -> set[tuple[str, str]]:
    return {(w.handling.owning_unit, w.handling.originator) for w in writes}


def test_every_cell_and_polygon_a_draw_writes_carries_the_sites_unit(world: _World) -> None:
    world.draw(2)

    writes = world.graph.committed_nodes
    assert _units(writes) == {(SITE_UNIT, SITE_UNIT)}
    # One write for each cell, and nothing discarded: no cell is written under another unit and
    # changed afterwards.
    assert len(writes) == len({w.id for w in writes}) == 4
    assert world.graph.discarded_nodes == []
    # The classification and handling code are the recipe's, unchanged.
    assert {(w.handling.classification, w.handling.handling_code) for w in writes} == {
        ("OFFICIAL", "P")
    }

    polygons = world.polygon_units()
    assert set(polygons) == {w.properties["geometry_ref"] for w in writes}
    assert set(polygons.values()) == {(SITE_UNIT, SITE_UNIT)}
    marked = world.con.execute(
        "SELECT DISTINCT handling_classification, handling_code FROM geometries"
    ).fetchall()
    assert marked == [("OFFICIAL", "P")]


def test_a_redraw_writes_the_same_unit(world: _World) -> None:
    world.draw(2)
    first = len(world.graph.committed_nodes)

    world.draw(2)
    assert len(world.graph.committed_nodes) == first, "the same grid again writes no cell"

    # A finer grid: five new cells, four stored ones moved to their new polygons, nine new polygons.
    world.draw(3)
    later = world.graph.committed_nodes[first:]
    assert len(later) == 9
    assert _units(later) == {(SITE_UNIT, SITE_UNIT)}
    assert len(world.polygon_units()) == 13
    assert set(world.polygon_units().values()) == {(SITE_UNIT, SITE_UNIT)}


async def _draw_as_before_se9k(world: _World, size: int) -> None:
    """A grid as the route drew it before this slice: the committed recipe's own defaults, which
    name `unit-1`, for the cells and for their polygons."""
    recipe = load_recipe(_SITE_GRID_RECIPE_PATH)
    points = tuple(ControlPoint(**cp.model_dump()) for cp in _CONTROL_POINTS)
    rows = list(site_grid_rows(site_id="site-1", control_points=points, rows=size, cols=size))
    tx = await world.graph.begin_transaction()
    report, _events = await run_recipe(
        recipe,
        rows,
        graph=world.graph,  # type: ignore[arg-type]
        ontology=load_default_ontology(),
        tx=tx,
        principal=_principal(SITE_UNIT),
        load_id="site-grid-site-1",
        investigation_scope="inv-1",
        source="site:site-1",
    )
    await world.graph.commit_transaction(tx)
    assert report.rejections == []
    old = Handling(
        classification="OFFICIAL", handling_code="P", owning_unit="unit-1", originator="unit-1"
    )
    await world.analytics.load_geometries(
        [
            GeometryRecord(
                geometry_ref=node.properties["geometry_ref"],
                version=1,
                kind=GeometryKind.POLYGON,
                source_crs="EPSG:4326",
                # The store only has to hold a polygon here: nothing reads its shape.
                geometry_wkb=polygon_wkb([(cp.lon, cp.lat) for cp in _CONTROL_POINTS]),
                handling=old,
            )
            for node in world.graph.cells().values()
        ]
    )


def test_a_grid_drawn_as_unit_1_is_not_backfilled(world: _World) -> None:
    asyncio.run(_draw_as_before_se9k(world, 2))
    old_cells = world.graph.cells()
    old_polygons = world.polygon_units()
    assert {c.handling.owning_unit for c in old_cells.values()} == {"unit-1"}
    assert set(old_polygons.values()) == {("unit-1", "unit-1")}
    written = len(world.graph.committed_nodes)

    # The same grid again: every cell is matched, so nothing is written, and it still says unit-1.
    world.draw(2)
    assert len(world.graph.committed_nodes) == written
    assert world.polygon_units() == old_polygons

    # A finer grid: what is newly written takes the site's unit; what was stored keeps unit-1.
    world.draw(3)
    cells = world.graph.cells()
    for site_ref, cell in cells.items():
        expected = "unit-1" if site_ref in old_cells else SITE_UNIT
        assert (cell.handling.owning_unit, cell.handling.originator) == (expected, expected), (
            site_ref
        )
    assert len(cells) == 9
    polygons = world.polygon_units()
    assert {ref: polygons[ref] for ref in old_polygons} == old_polygons
    new_polygons = {units for ref, units in polygons.items() if ref not in old_polygons}
    assert new_polygons == {(SITE_UNIT, SITE_UNIT)}


# --- access control (rule 4) --------------------------------------------------------------------


@pytest.mark.parametrize("other_unit", ["unit-1", "unit-8"])
def test_an_account_of_another_unit_is_sent_nothing_by_the_sites_routes(
    world: _World, other_unit: str
) -> None:
    """As drawn. `unit-1` is the unit the recipe used to name, and has no more claim on the site
    than any other: it can neither read the site nor draw it, and nothing is written."""
    world.sign_in(_principal(other_unit))

    for response in (
        world.client.get("/v1/investigations/inv-1/sites/site-1"),
        world.client.post(GRID_URL, json={"rows": 2, "cols": 2}),
    ):
        assert response.status_code == 404
        assert "geometry_ref" not in response.text
        assert "site-1-r0-c0" not in response.text
    assert world.graph.committed_nodes == []
    assert world.polygon_units() == {}
    assert world.sites.set_grid_calls == []


async def _sent(
    records: Sequence[GeometryRecord], reader: Principal, store: AnalyticsDuckDBAdapter
) -> set[str]:
    found = await store.get_geometries([r.geometry_ref for r in records], reader, version=1)
    return {record.geometry_ref for record in found}


def test_a_reader_of_another_unit_is_not_sent_cells_restricted_to_the_unit_they_name(
    world: _World,
) -> None:
    """The unit the stored rows name, judged by the access step: the stored polygons and cells,
    copied under the restricted code `R` with their units as the draw wrote them. A reader of
    another unit who may receive `R` is sent none; the site's unit is sent all of them."""
    world.draw(2)
    stored = asyncio.run(
        world.analytics.get_geometries(
            list(world.polygon_units()), _principal(SITE_UNIT), version=1
        )
    )
    assert len(stored) == 4
    restricted = [
        r.model_copy(update={"handling": r.handling.model_copy(update={"handling_code": "R"})})
        for r in stored
    ]
    _con, store = _geometry_store()
    asyncio.run(store.load_geometries(restricted))
    cells = [
        c.handling.model_copy(update={"handling_code": "R"}) for c in world.graph.cells().values()
    ]

    for other_unit in ("unit-1", "unit-8"):
        reader = _principal(other_unit, receivable_handling_codes=["R"])
        assert asyncio.run(_sent(restricted, reader, store)) == set(), other_unit
        assert [h for h in cells if handling_readable(SCHEME, reader, h)] == [], other_unit

    own = _principal(SITE_UNIT, receivable_handling_codes=["R"])
    assert asyncio.run(_sent(restricted, own, store)) == {r.geometry_ref for r in restricted}
    assert all(handling_readable(SCHEME, own, h) for h in cells)
