"""A site plan carries a marking, and a reader below it is never sent the site: ADR-010
Amendment 2 (slice SE9j), `spec/03_CONDUIT_MIDDLEWARE.md` §3.9, `spec/01_DOMAIN_MODEL.md` §9.
`CLAUDE.md` rules 3 and 4: one access-control case for each site read path.

Pure: no live store. The routes, `SiteStore`, the shipped recipe, the recipe engine and the DuckDB
analytics adapter are the real ones. Postgres is stood in for by an in-memory DuckDB that **runs the
store's own SQL**, so the filter these cases see is the one the store's `WHERE` asks: a clause taken
out of the query lets the row through here too. The same cases against real Postgres are beside
`test_sites_store.py`. The graph is a recording stand-in: what it proves is what was written to it.
"""

from __future__ import annotations

import struct
from collections.abc import Iterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any

import duckdb
import pytest
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
from services.api.app import (
    app,
    get_analytics,
    get_audit,
    get_board_items,
    get_case_views,
    get_datasets,
    get_graph,
    get_handling_scheme,
    get_investigations,
    get_ontology,
    get_principal,
    get_site_image_storage,
    get_sites,
    get_target_models,
)
from services.api.sites import _BOOTSTRAP_SQL, SiteStore
from services.ingest.ceiling import DeploymentCeiling

from adapters.analytics_duckdb.adapter import AnalyticsDuckDBAdapter
from adapters.analytics_duckdb.schema import create_events_table, create_geometries_table
from ontology.handling import load_uk_le_scheme, load_us_criminal_intelligence_scheme
from ontology.loader import load_default_ontology
from schemas.domain import Principal
from tests.services.api.test_app import _FakeAudit, _FakeInvestigations

SCHEME = load_uk_le_scheme()
ONTOLOGY = load_default_ontology()


def _reader(clearance: str) -> Principal:
    return Principal(
        id=f"analyst-{clearance.lower()}", clearance=clearance, org_unit="unit-1", roles=["analyst"]
    )


PUBLIC = _reader("PUBLIC")
OFFICIAL = _reader("OFFICIAL")
SECRET = _reader("SECRET")
#: A clearance the scheme does not know: it clears nothing.
UNKNOWN = _reader("NOT-A-CLEARANCE")

#: TL, TR, BR, BL.
_CONTROL_POINTS = [
    {"px": 0, "py": 0, "lon": -1.836, "lat": 52.409},
    {"px": 1000, "py": 0, "lon": -1.834, "lat": 52.409},
    {"px": 1000, "py": 1000, "lon": -1.834, "lat": 52.408},
    {"px": 0, "py": 1000, "lon": -1.836, "lat": 52.408},
]
_BASE = "/v1/investigations/inv-1/sites"
_MISSING = "01SITETHATWASNEVERMADE00000"

#: Every route that reads a site: method, suffix, body.
_SITE_ROUTES: list[tuple[str, str, dict[str, Any] | None]] = [
    ("GET", "", None),
    ("GET", "/image", None),
    ("PATCH", "/control-points", {"control_points": _CONTROL_POINTS}),
    ("POST", "/grid", {"rows": 2, "cols": 2}),
    # C-0137b: the page of a held PDF plan chosen (a site that is not waiting answers 409, after the gate).
    ("PATCH", "/page", {"page": 1}),
]


def _png_bytes(width: int, height: int) -> bytes:
    signature = b"\x89PNG\r\n\x1a\n"
    ihdr = struct.pack(">I", 13) + b"IHDR" + struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    return signature + ihdr + b"\x00\x00\x00\x00"


class _DuckPool:
    """asyncpg's pool and connection, as far as `SiteStore` uses them, over DuckDB. It runs the
    SQL it is given and keeps each statement. DuckDB needs `pytz` to read a `TIMESTAMPTZ`, so the
    one column of that type is made a `TIMESTAMP` here; nothing these cases ask rests on it."""

    def __init__(self) -> None:
        self.con = duckdb.connect(":memory:")
        self.con.execute(_BOOTSTRAP_SQL.replace("TIMESTAMPTZ", "TIMESTAMP"))
        self.statements: list[tuple[str, tuple[Any, ...]]] = []

    @asynccontextmanager
    async def acquire(self) -> Any:
        yield self

    async def execute(self, sql: str, *args: Any) -> None:
        self.statements.append((sql, args))
        self.con.execute(sql, list(args))

    async def fetchrow(self, sql: str, *args: Any) -> dict[str, Any] | None:
        self.statements.append((sql, args))
        cursor = self.con.execute(sql, list(args))
        row = cursor.fetchone()
        if row is None:
            return None
        return dict(zip([c[0] for c in cursor.description], row, strict=True))

    async def fetch(self, sql: str, *args: Any) -> list[dict[str, Any]]:
        self.statements.append((sql, args))
        cursor = self.con.execute(sql, list(args))
        names = [c[0] for c in cursor.description]
        return [dict(zip(names, row, strict=True)) for row in cursor.fetchall()]

    def rows(self) -> list[dict[str, Any]]:
        cursor = self.con.execute("SELECT * FROM sites ORDER BY id")
        names = [c[0] for c in cursor.description]
        return [dict(zip(names, row, strict=True)) for row in cursor.fetchall()]


class _RecordingGraph:
    """What the real recipe engine and the grid route ask of a graph, kept in memory. Every node
    and link write is kept as it arrived, so a cell's first marking can be told from a later one."""

    def __init__(self) -> None:
        self.nodes: dict[str, SimpleNamespace] = {}
        self.node_writes: list[Any] = []
        self.edge_writes: list[Any] = []
        self.transactions = 0

    async def find_node(self, entity_type: str, key: str, value: str, principal: object) -> Any:
        return self.nodes.get(value)

    async def upsert_nodes(self, writes: list[Any], tx: str) -> list[str]:
        for write in writes:
            self.node_writes.append(write)
            self.nodes[write.properties["site_ref"]] = SimpleNamespace(
                id=write.id,
                type=write.type,
                properties=dict(write.properties),
                handling=write.handling,
            )
        return [write.id for write in writes]

    async def upsert_edges(self, writes: list[Any], tx: str) -> list[str]:
        self.edge_writes.extend(writes)
        return [write.id for write in writes]

    async def existing_node_ids(self, ids: list[str]) -> set[str]:
        return {n.id for n in self.nodes.values()} & set(ids)

    async def begin_transaction(self) -> str:
        self.transactions += 1
        return "tx-1"

    async def commit_transaction(self, tx: str) -> None:
        return None

    async def rollback_transaction(self, tx: str) -> None:
        return None


class _Datasets:
    """The case reads one source dataset; `highest_marking` is the case's ceiling."""

    def __init__(self) -> None:
        self.highest_marking: str | None = None

    async def chosen_of_case(self, investigation_id: str) -> list[Any]:
        return [
            SimpleNamespace(
                id="dataset-1", kind="source", members=[], highest_marking=self.highest_marking
            )
        ]

    async def egress_of(self, dataset_ids: list[str]) -> dict[str, Any]:
        return {}


class _NoModels:
    """The case's dataset has no model yet, so the case's own stored packs stand."""

    async def live(self, dataset_id: str) -> None:
        return None


#: ADR-010 Amendment 3: each end of an incident at the incident's own marking (an end not known is
#: read by no one), set on the row as written.
ENDS_AT_OWN_MARKING = (
    "UPDATE events SET source_handling_classification = handling_classification, "
    "source_handling_code = handling_code, source_owning_unit = owning_unit, "
    "source_originator = originator, target_handling_classification = handling_classification, "
    "target_handling_code = handling_code, target_owning_unit = owning_unit, "
    "target_originator = originator WHERE event_id = ?"
)


class _World:
    def __init__(self) -> None:
        self.reader = SECRET
        self.pool = _DuckPool()
        self.sites = SiteStore(self.pool)  # type: ignore[arg-type]
        self.graph = _RecordingGraph()
        self.audit = _FakeAudit()
        self.datasets = _Datasets()
        self.images: dict[str, bytes] = {}
        self.image_reads: list[str] = []
        self.analytics_con = duckdb.connect(":memory:")
        create_events_table(self.analytics_con)
        create_geometries_table(self.analytics_con)
        self.analytics = AnalyticsDuckDBAdapter(self.analytics_con, SCHEME)
        self.client = TestClient(app)

    def upload(self, marking: str | None, reader: Principal = SECRET) -> Any:
        self.reader = reader
        data = {"label": "North wing plan"}
        if marking is not None:
            data["marking"] = marking
        return self.client.post(
            _BASE, data=data, files={"image": ("plan.png", _png_bytes(2000, 1500), "image/png")}
        )

    def site(self, marking: str, *, calibrated: bool = True) -> str:
        response = self.upload(marking)
        assert response.status_code == 201, response.text
        site_id = response.json()["id"]
        if calibrated:
            done = self.call("PATCH", f"/{site_id}/control-points", _SITE_ROUTES[2][2], SECRET)
            assert done.status_code == 200, done.text
        return str(site_id)

    def waiting_site(self, marking: str) -> str:
        """C-0137b: a site whose plan, a PDF of two pages sent with no page, waits for its page."""
        from tests.geo.test_site_plan_file import titled_pdf

        self.reader = SECRET
        response = self.client.post(
            _BASE,
            data={"label": "North wing plan", "marking": marking},
            files={"image": ("plan.pdf", titled_pdf([("Site layout", None), ("Wing F", None)]), "application/pdf")},
        )
        assert response.status_code == 201 and response.json()["plan_pages"], response.text
        return str(response.json()["id"])

    def stored_before_the_marking(self, site_id: str = "site-old") -> str:
        """A record as it was written before the marking: the insert names no `marking`."""
        self.pool.con.execute(
            "INSERT INTO sites (id, investigation_id, owning_unit, created_at, created_by, label, "
            "image_object_key, image_width_px, image_height_px) VALUES (?, 'inv-1', 'unit-1', ?, "
            "'analyst-old', 'Old plan', ?, 2000, 1500)",
            [site_id, datetime(2026, 1, 1, tzinfo=UTC).replace(tzinfo=None), f"sites/{site_id}"],
        )
        self.images[f"sites/{site_id}"] = _png_bytes(2000, 1500)
        return site_id

    def call(self, method: str, path: str, body: object, reader: Principal) -> Any:
        self.reader = reader
        return self.client.request(method, _BASE + path, json=body)

    def draw(self, site_id: str, reader: Principal = SECRET) -> Any:
        return self.call("POST", f"/{site_id}/grid", {"rows": 2, "cols": 2}, reader)

    def polygons(self) -> list[tuple[str, str, str, str, str]]:
        return self.analytics_con.execute(
            "SELECT geometry_ref, handling_classification, handling_code, owning_unit, originator "
            "FROM geometries ORDER BY geometry_ref"
        ).fetchall()

    def cells_of(self, site_id: str) -> dict[str, Any]:
        return {
            ref: node for ref, node in self.graph.nodes.items() if ref.startswith(f"{site_id}-")
        }

    def add_event(self, event_id: str, classification: str, lon: float, lat: float) -> None:
        self.analytics_con.execute(
            "INSERT INTO events (event_id, edge_id, edge_type, source_id, target_id, "
            "occurred_at, lat, lon, properties, investigation_scope, handling_classification, "
            "handling_code, owning_unit, originator) VALUES (?, ?, 'PRESENT_AT', ?, 'yard-a', "
            "TIMESTAMP '2026-01-05 10:00:00', ?, ?, '{}', 'inv-1', ?, 'P', 'unit-1', 'unit-1')",
            [event_id, f"edge-{event_id}", f"person-{event_id}", lat, lon, classification],
        )
        self.analytics_con.execute(ENDS_AT_OWN_MARKING, [event_id])

    def cell_recorded_on(self) -> dict[str, str | None]:
        return dict(
            self.analytics_con.execute(
                "SELECT event_id, json_extract_string(properties, '$.site_cell') FROM events"
            ).fetchall()
        )


@pytest.fixture
def world(monkeypatch: pytest.MonkeyPatch) -> Iterator[_World]:
    made = _World()

    def write_image(data: bytes, *, storage: object, object_key: str) -> None:
        made.images[object_key] = data

    def read_image(*, storage: object, object_key: str) -> bytes:
        made.image_reads.append(object_key)
        return made.images[object_key]

    # The engine's Parquet staging is MinIO; the rows pass through memory instead.
    staged: dict[str, list[Any]] = {}

    def stage_rows(rows: list[Any], *, storage: object, load_id: str) -> str:
        staged[load_id] = list(rows)
        return load_id

    monkeypatch.setattr("services.ingest.engine._stage_raw_rows", lambda *a, **k: None)
    monkeypatch.setattr("services.ingest.engine._stage_rows", stage_rows)
    monkeypatch.setattr("services.ingest.engine._read_staged_rows", lambda path, **k: staged[path])
    monkeypatch.setattr("services.api.app.write_site_image", write_image)
    monkeypatch.setattr("services.api.app.read_site_image", read_image)
    monkeypatch.setattr(
        "services.api.app.delete_site_image",
        lambda *, storage, object_key: made.images.pop(object_key, None) is not None,
    )
    monkeypatch.delenv("OSPREY_HIGHEST_MARKING", raising=False)
    monkeypatch.delenv("OSPREY_PROFILE", raising=False)
    monkeypatch.setattr(app.state, "deployment_ceiling", None, raising=False)
    app.dependency_overrides.update(
        {
            get_principal: lambda: made.reader,
            get_sites: lambda: made.sites,
            get_graph: lambda: made.graph,
            get_ontology: lambda: ONTOLOGY,
            get_handling_scheme: lambda: SCHEME,
            get_site_image_storage: lambda: object(),
            get_audit: lambda: made.audit,
            get_analytics: lambda: made.analytics,
            get_investigations: lambda: _FakeInvestigations(),
            # `Boards.ceiling`, the case's ceiling, is the real one over this registry.
            get_datasets: lambda: made.datasets,
            get_case_views: lambda: object(),
            get_board_items: lambda: object(),
            get_target_models: lambda: _NoModels(),
        }
    )
    try:
        yield made
    finally:
        app.dependency_overrides.clear()


def _as_for_a_missing_site(records: list[dict[str, object]], site_id: str) -> list[str]:
    """The audit records with the asked id replaced, so two refusals can be compared whole."""
    return [repr(record).replace(site_id, "<site>") for record in records]


# --- who is sent a site (decision 4) -------------------------------------------------------------


@pytest.mark.parametrize(
    ("method", "suffix", "body"), _SITE_ROUTES, ids=[f"{m} {s or '/'}" for m, s, _ in _SITE_ROUTES]
)
@pytest.mark.parametrize("reader", [PUBLIC, OFFICIAL, UNKNOWN], ids=lambda p: p.clearance)
def test_each_site_route_answers_a_reader_below_the_marking_as_for_a_missing_site(
    world: _World, method: str, suffix: str, body: dict[str, Any] | None, reader: Principal
) -> None:
    # C-0137b: choosing a page is a waiting site's, so the cleared reader's answer below is the draw.
    site_id = world.waiting_site("SECRET") if suffix == "/page" else world.site("SECRET")
    before = world.pool.rows()
    moved = (list(world.graph.node_writes), list(world.graph.edge_writes), world.polygons())

    world.audit.records.clear()
    hidden = world.call(method, f"/{site_id}{suffix}", body, reader)
    hidden_audit = _as_for_a_missing_site(world.audit.records, site_id)
    world.audit.records.clear()
    missing = world.call(method, f"/{_MISSING}{suffix}", body, reader)
    missing_audit = _as_for_a_missing_site(world.audit.records, _MISSING)

    assert missing.status_code == 404
    assert hidden.status_code == 404
    assert hidden.json() == {"error": "site_not_found"}
    assert (hidden.status_code, hidden.content) == (missing.status_code, missing.content)
    assert hidden.headers["content-type"] == missing.headers["content-type"]
    assert hidden_audit == missing_audit
    # No image was fetched, and nothing was written: no record, no cell, no link, no polygon.
    assert world.image_reads == []
    assert world.pool.rows() == before
    assert (world.graph.node_writes, world.graph.edge_writes, world.polygons()) == moved

    # The filter is the reader's clearance, not a refusal of everyone.
    cleared = world.call(method, f"/{site_id}{suffix}", body, SECRET)
    assert cleared.status_code == 200, cleared.text


def test_a_reader_at_the_marking_is_sent_the_site(world: _World) -> None:
    site_id = world.site("OFFICIAL")

    response = world.call("GET", f"/{site_id}", None, OFFICIAL)

    assert response.status_code == 200, response.text
    assert response.json()["marking"] == "OFFICIAL"
    assert world.call("GET", f"/{site_id}", None, PUBLIC).status_code == 404


def test_the_marking_is_asked_in_the_stores_own_query(world: _World) -> None:
    """Rule 3: one query, with the marking in its `WHERE` beside the owning unit, and the
    classifications at or below the reader's clearance as its values. Nothing is fetched and then
    compared."""
    site_id = world.site("SECRET")

    for reader, cleared in (
        (PUBLIC, ["PUBLIC"]),
        (OFFICIAL, ["PUBLIC", "OFFICIAL"]),
        (UNKNOWN, []),
    ):
        world.pool.statements.clear()
        assert world.call("GET", f"/{site_id}", None, reader).status_code == 404
        ((sql, args),) = world.pool.statements
        where = sql.split("WHERE", 1)[1]
        assert "owning_unit = ANY($2::text[])" in where  # the person's units (R89's one helper)
        assert "COALESCE(marking, $3) = ANY($4::text[])" in where
        assert args == (site_id, ["unit-1"], "OFFICIAL", cleared)


def test_the_cases_list_leaves_out_a_site_above_the_reader_as_for_one_never_made(
    world: _World,
) -> None:
    """`GET …/sites`, a case's sites (security batch S7, slice A11). A list has no site id to read
    through `_authorized_site_at`; its gate is the store's own query (`SiteStore.list_of_case`),
    the marking in its `WHERE` beside the owning unit, as `get_authorized` asks them (rule 3). A
    reader below the marking is answered byte for byte as before the site was made, its audit
    record too, so nothing says the site is there; a cleared reader is sent it."""
    shown = world.site("PUBLIC")
    before: dict[str, tuple[int, bytes, list[dict[str, object]]]] = {}
    for reader in (PUBLIC, OFFICIAL, UNKNOWN):
        world.audit.records.clear()
        answer = world.call("GET", "", None, reader)
        before[reader.clearance] = (answer.status_code, answer.content, list(world.audit.records))
    hidden = world.site("SECRET")

    for reader in (PUBLIC, OFFICIAL, UNKNOWN):
        world.audit.records.clear()
        world.pool.statements.clear()
        answer = world.call("GET", "", None, reader)
        assert answer.status_code == 200, answer.text
        assert (answer.status_code, answer.content, world.audit.records) == before[reader.clearance]
        assert hidden not in answer.text
        ((sql, args),) = world.pool.statements
        where = sql.split("WHERE", 1)[1]
        assert "owning_unit = ANY($2::text[])" in where  # the person's units (R89's one helper)
        assert "COALESCE(marking, $3) = ANY($4::text[])" in where
        assert args[1:] == (["unit-1"], "OFFICIAL", SCHEME.cleared_by(reader.clearance))
    assert [s["id"] for s in world.call("GET", "", None, PUBLIC).json()] == [shown]
    assert [s["id"] for s in world.call("GET", "", None, SECRET).json()] == [shown, hidden]


def test_every_site_route_reads_its_site_through_the_gate(world: _World) -> None:
    """Every route under `/sites` is one of these, each read through `_authorized_site_at`; a new
    one (a list of a case's sites) fails here until it has its own access case. Run by a cleared
    reader, none of them reads the table without the marking in its `WHERE`."""
    routes = {
        (method, route.path.split("/sites", 1)[1]): route
        for route in app.routes
        if isinstance(route, APIRoute) and "/sites" in route.path
        for method in route.methods
    }
    # `("GET", "")` is the case's list, with no site id for the gate: its access case is
    # `test_the_cases_list_leaves_out_a_site_above_the_reader_as_for_one_never_made`.
    assert set(routes) == {("POST", ""), ("GET", "")} | {
        (method, "/{site_id}" + suffix) for method, suffix, _ in _SITE_ROUTES
    }
    assert routes[("GET", "")].endpoint.__name__ == "list_sites"
    for (_method, path), route in routes.items():
        if not path:
            continue
        gates = [
            d.call
            for d in route.dependant.dependencies
            if getattr(d.call, "__qualname__", "").startswith("_authorized_site_at")
        ]
        assert len(gates) == 1, f"{route.path} does not read its site through the gate"

    site_id = world.site("SECRET", calibrated=False)
    world.pool.statements.clear()
    for method, suffix, body in [_SITE_ROUTES[2], *_SITE_ROUTES[:2], _SITE_ROUTES[3]]:
        response = world.call(method, f"/{site_id}{suffix}", body, SECRET)
        assert response.status_code == 200, response.text
    assert world.call("GET", "", None, SECRET).status_code == 200
    reads =[sql for sql, _ in world.pool.statements if sql.lstrip().startswith("SELECT")]
    assert reads
    for sql in reads:
        assert "COALESCE(marking, $3) = ANY($4::text[])" in sql, sql


# --- at upload (decisions 2 and 3) ---------------------------------------------------------------

_REFUSALS: list[tuple[str, str | None, Principal, str | None, str | None, int, str]] = [
    # name, marking, reader, deployment's highest, case's ceiling, status, error
    ("none given", None, SECRET, None, None, 422, "not_a_marking"),
    ("empty", "", SECRET, None, None, 422, "not_a_marking"),
    ("not in the scheme", "TOP-DRAWER", SECRET, None, None, 422, "not_a_marking"),
    ("not in the scheme, first", "TOP-DRAWER", UNKNOWN, "PUBLIC", "PUBLIC", 422, "not_a_marking"),
    ("above the clearance", "SECRET", OFFICIAL, None, None, 409, "above_your_clearance"),
    ("clearance before ceilings", "SECRET", OFFICIAL, "PUBLIC", "PUBLIC", 409,
     "above_your_clearance"),
    ("a clearance the scheme does not know", "PUBLIC", UNKNOWN, None, None, 409,
     "above_your_clearance"),
    ("above the deployment's highest", "SECRET", SECRET, "OFFICIAL", None, 422,
     "above_the_deployments_highest_marking"),
    ("the deployment before the case", "SECRET", SECRET, "OFFICIAL", "PUBLIC", 422,
     "above_the_deployments_highest_marking"),
    ("above the case's ceiling", "SECRET", SECRET, None, "OFFICIAL", 409, "above_the_ceiling"),
]  # fmt: skip


@pytest.mark.parametrize(
    ("marking", "reader", "deployment", "case", "status", "error"),
    [row[1:] for row in _REFUSALS],
    ids=[row[0] for row in _REFUSALS],
)
def test_an_upload_the_marking_rules_refuse_stores_nothing(
    world: _World,
    monkeypatch: pytest.MonkeyPatch,
    marking: str | None,
    reader: Principal,
    deployment: str | None,
    case: str | None,
    status: int,
    error: str,
) -> None:
    if deployment is not None:
        monkeypatch.setattr(
            app.state, "deployment_ceiling", DeploymentCeiling.of(deployment, SCHEME)
        )
    world.datasets.highest_marking = case

    response = world.upload(marking, reader)

    assert response.status_code == status, response.text
    assert response.json()["error"] == error
    words = response.json()["detail"]
    assert isinstance(words, str) and words
    assert world.images == {}
    assert world.pool.rows() == []
    if error == "above_your_clearance":
        # No ceiling is named to a reader who is not cleared for the marking they gave.
        world.datasets.highest_marking = None
        monkeypatch.setattr(app.state, "deployment_ceiling", None)
        assert world.upload(marking, reader).json() == response.json()


@pytest.mark.parametrize(
    ("deployment", "case"), [("OFFICIAL", None), (None, "OFFICIAL")], ids=["deployment", "case"]
)
def test_a_refusal_at_a_ceiling_names_that_ceiling_and_no_higher_one(
    world: _World, monkeypatch: pytest.MonkeyPatch, deployment: str | None, case: str | None
) -> None:
    if deployment is not None:
        monkeypatch.setattr(
            app.state, "deployment_ceiling", DeploymentCeiling.of(deployment, SCHEME)
        )
    world.datasets.highest_marking = case

    words = world.upload("SECRET", SECRET).json()["detail"]

    assert "OFFICIAL" in words


def test_an_upload_keeps_its_marking_and_is_audited_with_it(world: _World) -> None:
    world.datasets.highest_marking = "OFFICIAL"

    response = world.upload("OFFICIAL", OFFICIAL)

    assert response.status_code == 201, response.text
    assert response.json()["marking"] == "OFFICIAL"
    assert [row["marking"] for row in world.pool.rows()] == ["OFFICIAL"]
    (record,) = [r for r in world.audit.records if r["action"] == "create_site"]
    # ADR-010 Amendment 3: whether the plan was placed from the file's own coordinates (a PNG: no).
    assert record["resolved_query"] == {
        "site_id": response.json()["id"],
        "marking": "OFFICIAL",
        "placed_from_file": False,
    }


# --- sites stored before this (decision 7) -------------------------------------------------------


def test_a_site_stored_with_no_marking_is_read_as_the_recipes_own(world: _World) -> None:
    site_id = world.stored_before_the_marking()

    for method, suffix, body in _SITE_ROUTES[:3]:
        below = world.call(method, f"/{site_id}{suffix}", body, PUBLIC)
        assert (below.status_code, below.json()) == (404, {"error": "site_not_found"})
    read = world.call("GET", f"/{site_id}", None, OFFICIAL)
    assert read.status_code == 200, read.text
    assert "marking" in read.json() and read.json()["marking"] is None
    changed = world.call("PATCH", f"/{site_id}/control-points", _SITE_ROUTES[2][2], OFFICIAL)
    assert changed.status_code == 200, changed.text
    assert world.draw(site_id, OFFICIAL).status_code == 200
    # Read as OFFICIAL, never written: no marking is made up.
    assert [row["marking"] for row in world.pool.rows()] == [None]
    assert {node.handling.classification for node in world.cells_of(site_id).values()} == {
        "OFFICIAL"
    }


def test_a_site_with_no_marking_in_a_scheme_without_the_recipes_word_is_read_as_the_highest(
    world: _World,
) -> None:
    us = load_us_criminal_intelligence_scheme()
    assert "OFFICIAL" not in us.classification
    world.sites = SiteStore(world.pool, us)  # type: ignore[arg-type]
    site_id = world.stored_before_the_marking()

    below = world.call("GET", f"/{site_id}", None, _reader(us.classification[-2]))
    top = world.call("GET", f"/{site_id}", None, _reader(us.classification[-1]))

    assert below.status_code == 404
    assert top.status_code == 200, top.text


# --- what the grid writes (decisions 5 and 6) ----------------------------------------------------


@pytest.mark.parametrize(
    ("site_marking", "cell_marking"),
    [("PUBLIC", "OFFICIAL"), ("OFFICIAL", "OFFICIAL"), ("SECRET", "SECRET")],
)
def test_the_grid_marks_its_cells_and_polygons_at_the_sites_marking(
    world: _World, site_marking: str, cell_marking: str
) -> None:
    site_id = world.site(site_marking)

    response = world.draw(site_id)

    assert response.status_code == 200, response.text
    cells = [w for w in world.graph.node_writes if w.type == "Location"]
    assert len(world.cells_of(site_id)) == 4
    # Every write, the first included: no cell is written lower and raised afterwards.
    assert {w.handling.classification for w in cells} == {cell_marking}
    assert {
        (w.handling.handling_code, w.handling.owning_unit, w.handling.originator) for w in cells
    } == {("P", "unit-1", "unit-1")}
    assert {row[1:] for row in world.polygons()} == {(cell_marking, "P", "unit-1", "unit-1")}
    assert len(world.polygons()) == 4


def _refs(world: _World, site_id: str) -> set[str]:
    return {node.properties["geometry_ref"] for node in world.cells_of(site_id).values()}


def test_a_marked_sites_polygons_have_refs_of_their_own(world: _World) -> None:
    """Three sites with the same four corners. The marked ones share a ref with nothing, so a lower
    reader's draw never meets a row of the partition they cannot see."""
    first, second = world.site("SECRET"), world.site("SECRET")
    low, also_low = world.site("OFFICIAL"), world.site("PUBLIC")
    for site_id in (first, second):
        assert world.draw(site_id, SECRET).status_code == 200

    for site_id in (low, also_low):
        drawn = world.draw(site_id, OFFICIAL)
        assert drawn.status_code == 200, drawn.text

    assert len(_refs(world, first)) == len(_refs(world, second)) == 4
    assert not _refs(world, first) & _refs(world, second)
    assert not (_refs(world, first) | _refs(world, second)) & _refs(world, low)
    # At the recipe's own marking the ref is the polygon's alone, as before.
    assert _refs(world, low) == _refs(world, also_low)
    # Each Location's ref names a polygon at its own marking.
    stored = {row[0]: row[1] for row in world.polygons()}
    for site_id, marking in ((first, "SECRET"), (second, "SECRET"), (low, "OFFICIAL")):
        assert {stored[ref] for ref in _refs(world, site_id)} == {marking}

    # A redraw of a marked site loads and moves nothing more.
    counted = (len(world.polygons()), len(world.graph.node_writes))
    assert world.draw(first, SECRET).status_code == 200
    assert (len(world.polygons()), len(world.graph.node_writes)) == counted


#: One point in each quarter of the quad.
_QUARTERS = {
    "nw": (-1.8355, 52.40875),
    "ne": (-1.8345, 52.40875),
    "sw": (-1.8355, 52.40825),
    "se": (-1.8345, 52.40825),
}


@pytest.mark.parametrize(
    ("site_marking", "placed"),
    [("SECRET", {"inc-secret"}), ("OFFICIAL", {"inc-official", "inc-secret"})],
)
def test_the_grid_places_no_incident_marked_below_its_cells(
    world: _World, site_marking: str, placed: set[str]
) -> None:
    """Rule 3: `site_cell` on an event is read at the event's marking, so on a lower one it would
    give a hidden cell's id, and a bucket for it, to a reader who cannot see the cell."""
    world.add_event("inc-public", "PUBLIC", *_QUARTERS["nw"])
    world.add_event("inc-official", "OFFICIAL", *_QUARTERS["ne"])
    world.add_event("inc-secret", "SECRET", *_QUARTERS["se"])
    site_id = world.site(site_marking)

    response = world.draw(site_id, SECRET)

    assert response.status_code == 200, response.text
    assert {event for event, cell in world.cell_recorded_on().items() if cell} == placed
    assert {edge.source for edge in world.graph.edge_writes} == {f"person-{e}" for e in placed}
    # The answer is the site: nothing of how many incidents were left out.
    assert response.json() == world.call("GET", f"/{site_id}", None, SECRET).json()


def test_a_lower_incident_keeps_the_cell_a_lower_grid_recorded_on_it(world: _World) -> None:
    """Not returned, written or cleared. An old grid placed a PUBLIC incident in one of its cells;
    a redraw no longer covers it, and leaves what was recorded on it as it stands."""
    site_id = world.stored_before_the_marking()
    done = world.call("PATCH", f"/{site_id}/control-points", _SITE_ROUTES[2][2], OFFICIAL)
    assert done.status_code == 200, done.text
    assert world.draw(site_id, OFFICIAL).status_code == 200
    cell = sorted(node.id for node in world.cells_of(site_id).values())[0]
    world.add_event("inc-low", "PUBLIC", -1.8, 52.5)
    world.add_event("inc-visible", "OFFICIAL", -1.8, 52.5)
    world.analytics_con.execute(
        "UPDATE events SET properties = json_object('site_cell', ?)", [cell]
    )

    assert world.draw(site_id, OFFICIAL).status_code == 200

    # The OFFICIAL incident shows the redraw does clear what this grid no longer covers.
    assert world.cell_recorded_on() == {"inc-low": cell, "inc-visible": None}
