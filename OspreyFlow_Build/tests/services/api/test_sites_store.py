"""`services/api/sites.py`'s `SiteStore` — direct, live-Postgres
correctness (the JSON-encoded `control_points` round trip and the
existence-leak discipline in particular deserve their own proof, rather
than only being exercised indirectly through route-level fakes the way
`InvestigationStore` is in `test_app.py`). `spec/00_ARCHITECTURE.md` §1.2,
`08_ACCEPTANCE_SCENARIOS.md` A1.
"""

from __future__ import annotations

import asyncpg
import pytest
from services.api.config import PostgresConfig
from services.api.sites import ControlPointRecord, Site, SiteNotFoundError, SiteStore

from conduit_common.identity import new_id
from schemas.domain import Principal

ANALYST = Principal(id="analyst-1", clearance="OFFICIAL", org_unit="unit-1")
OTHER_UNIT_ANALYST = Principal(id="analyst-2", clearance="OFFICIAL", org_unit="unit-2")

_CONTROL_POINTS = (
    ControlPointRecord(px=0, py=0, lon=-1.836, lat=52.409),
    ControlPointRecord(px=1000, py=0, lon=-1.834, lat=52.409),
    ControlPointRecord(px=1000, py=1000, lon=-1.834, lat=52.408),
    ControlPointRecord(px=0, py=1000, lon=-1.836, lat=52.408),
)


@pytest.fixture
async def store():
    s = await SiteStore.connect(PostgresConfig.from_env().dsn)
    yield s
    await s.close()


async def test_a_created_site_has_no_control_points_or_grid_yet(store: SiteStore) -> None:
    site = await store.create(
        ANALYST,
        investigation_id="case-1",
        label="HMP Hollywood aerial",
        image_object_key="sites/site-1/image",
        image_width_px=2000,
        image_height_px=1500,
        marking="OFFICIAL",
    )
    assert site.control_points is None
    assert site.grid_rows is None
    fetched = await store.get(site.id)
    assert fetched == site


async def test_control_points_round_trip_through_postgres_exactly(store: SiteStore) -> None:
    site = await store.create(
        ANALYST,
        investigation_id="case-1",
        label="HMP Hollywood aerial",
        image_object_key="sites/site-2/image",
        image_width_px=2000,
        image_height_px=1500,
        marking="OFFICIAL",
    )
    updated = await store.set_control_points(site.id, ANALYST, _CONTROL_POINTS)
    assert updated.control_points == _CONTROL_POINTS

    reloaded = await store.get(site.id)
    assert reloaded.control_points == _CONTROL_POINTS


async def test_a_grid_cannot_be_set_before_control_points(store: SiteStore) -> None:
    site = await store.create(
        ANALYST,
        investigation_id="case-1",
        label="HMP Hollywood aerial",
        image_object_key="sites/site-3/image",
        image_width_px=2000,
        image_height_px=1500,
        marking="OFFICIAL",
    )
    with pytest.raises(ValueError, match="control points"):
        await store.set_grid(site.id, ANALYST, rows=10, cols=10)


async def test_setting_the_grid_after_control_points_succeeds(store: SiteStore) -> None:
    site = await store.create(
        ANALYST,
        investigation_id="case-1",
        label="HMP Hollywood aerial",
        image_object_key="sites/site-4/image",
        image_width_px=2000,
        image_height_px=1500,
        marking="OFFICIAL",
    )
    await store.set_control_points(site.id, ANALYST, _CONTROL_POINTS)
    updated = await store.set_grid(site.id, ANALYST, rows=10, cols=10)
    assert (updated.grid_rows, updated.grid_cols) == (10, 10)


async def test_a_missing_site_id_raises_not_found(store: SiteStore) -> None:
    with pytest.raises(SiteNotFoundError):
        await store.get("no-such-site")


async def test_a_site_owned_by_a_different_unit_is_not_found_not_forbidden(
    store: SiteStore,
) -> None:
    """Existence-leak discipline, matching `InvestigationNotFoundError`'s
    own doc comment: wrong unit and no-such-site collapse to the same
    error rather than a distinguishable 403."""
    site = await store.create(
        ANALYST,
        investigation_id="case-1",
        label="HMP Hollywood aerial",
        image_object_key="sites/site-5/image",
        image_width_px=2000,
        image_height_px=1500,
        marking="OFFICIAL",
    )
    with pytest.raises(SiteNotFoundError):
        await store.get_authorized(site.id, OTHER_UNIT_ANALYST)


async def test_a_site_above_the_readers_clearance_is_not_found(store: SiteStore) -> None:
    """ADR-010 Amendment 2 (rules 3 and 4): the marking, asked by Postgres in the store's own
    `WHERE`. To a reader below it the site is not found, by any method a route uses, and nothing
    is written. A clearance the scheme does not know reads no site."""
    cleared = Principal(id="analyst-3", clearance="SECRET", org_unit="unit-1")
    unknown = Principal(id="analyst-4", clearance="NOT-A-CLEARANCE", org_unit="unit-1")
    site = await store.create(
        cleared,
        investigation_id="case-1",
        label="HMP Hollywood aerial",
        image_object_key="sites/site-6/image",
        image_width_px=2000,
        image_height_px=1500,
        marking="SECRET",
    )

    for reader in (ANALYST, unknown):
        with pytest.raises(SiteNotFoundError):
            await store.get_authorized(site.id, reader)
        with pytest.raises(SiteNotFoundError):
            await store.set_control_points(site.id, reader, _CONTROL_POINTS)
        with pytest.raises(SiteNotFoundError):
            await store.set_grid(site.id, reader, rows=2, cols=2)

    assert await store.get_authorized(site.id, cleared) == site
    assert (await store.set_control_points(site.id, cleared, _CONTROL_POINTS)).marking == "SECRET"
    assert (await store.set_grid(site.id, cleared, rows=2, cols=2)).marking == "SECRET"


async def test_a_site_table_from_before_the_marking_gains_an_empty_column() -> None:
    """Decision 7: the column is added empty and no row is rewritten. Such a row is read as
    `OFFICIAL`, by Postgres's own `COALESCE`. In a schema of its own, so the shared table is
    left alone."""
    dsn = PostgresConfig.from_env().dsn
    schema = f"se9j_{new_id().lower()}"
    admin = await asyncpg.connect(dsn)
    try:
        await admin.execute(f"CREATE SCHEMA {schema}")
        await admin.execute(
            f"CREATE TABLE {schema}.sites (id TEXT PRIMARY KEY, investigation_id TEXT NOT NULL, "
            "owning_unit TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL, "
            "created_by TEXT NOT NULL, label TEXT NOT NULL, image_object_key TEXT NOT NULL, "
            "image_width_px INTEGER NOT NULL, image_height_px INTEGER NOT NULL, "
            "control_points TEXT, grid_rows INTEGER, grid_cols INTEGER)"
        )
        await admin.execute(
            f"INSERT INTO {schema}.sites (id, investigation_id, owning_unit, created_at, "
            "created_by, label, image_object_key, image_width_px, image_height_px) VALUES "
            "('site-old', 'case-1', 'unit-1', now(), 'analyst-1', 'Old plan', 'k', 1, 1)"
        )
        separator = "&" if "?" in dsn else "?"
        old = await SiteStore.connect(f"{dsn}{separator}search_path={schema}")
        try:
            assert (await old.get_authorized("site-old", ANALYST)).marking is None
            public = Principal(id="analyst-5", clearance="PUBLIC", org_unit="unit-1")
            with pytest.raises(SiteNotFoundError):
                await old.get_authorized("site-old", public)
        finally:
            await old.close()
        assert await admin.fetchval(f"SELECT marking FROM {schema}.sites") is None
    finally:
        await admin.execute(f"DROP SCHEMA IF EXISTS {schema} CASCADE")
        await admin.close()


def test_a_grid_field_cannot_be_set_on_a_site_with_no_control_points() -> None:
    """The model-level guard `Site` itself enforces, independent of the
    store — belt-and-braces alongside `SiteStore.set_grid`'s own check."""
    with pytest.raises(ValueError, match="control points"):
        Site(
            id="s1",
            investigation_id="case-1",
            owning_unit="unit-1",
            created_at="2026-01-01T00:00:00Z",
            created_by="analyst-1",
            label="x",
            image_object_key="k",
            image_width_px=1,
            image_height_px=1,
            grid_rows=10,
            grid_cols=10,
        )
