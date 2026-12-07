"""`GET /v1/investigations/{id}/sites` at the route, on the real Postgres site store (security batch
S7; slice A11; batch 6's ready report, "For the security batch" 1; GG5e1's
`GG5E1_SITES_ROUTE.diff` as a start, with the marking it lacked; rules 3 and 4; ruling R16): a
case's site plans for the sites list page (`apps/pages/server/sites*.ts`, `sites-list*.json`).

Each invariant and the case that fails without it:
- the marking is asked in the store's own `WHERE`, as `SiteStore.get_authorized` asks it: a plan
  above the reader's clearance, or an unmarked plan read above it, is left out, and the answer is
  byte for byte the answer for a case that never held it
  (`test_a_plan_above_the_reader_is_left_out_byte_for_byte`);
- a plan of another unit, or of another case, is not listed (`test_another_units_or_cases_plan`);
- a reader who may not open the case is answered as a case that does not exist; `investigate` is
  refused (403 `right_required`) before the case is looked for (`test_the_case_gate_and_the_right`);
- the list sends a summary alone, never the image's object key or the control points
  (`test_each_plan_is_a_summary`).

Run where a Postgres is given: the Conduit's store-backed job, once `ci.yml` lists it (the security
batch's diff for the owner).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from types import SimpleNamespace
from typing import Any

import asyncpg
import httpx
import pytest
from services.api.app import app, get_audit, get_investigations, get_principal, get_sites
from services.api.config import PostgresConfig
from services.api.sites import ControlPointRecord, SiteStore

from conduit_common.identity import new_id
from ontology.handling import load_uk_le_scheme
from schemas.domain import Principal

from .test_link_ends_route import Audit, Cases

pytestmark = pytest.mark.store

CASE = "c-harbour"
READER = Principal(
    id="analyst-1", clearance="OFFICIAL-SENSITIVE", org_unit="unit-1", roles=["analyst"]
)
CLEARED = READER.model_copy(update={"id": "analyst-2", "clearance": "SECRET"})
NO_RIGHT = READER.model_copy(update={"id": "viewer-1", "roles": ["reports_viewer"]})
#: `Cases` refuses this id: they hold no level in the case.
STRANGER = READER.model_copy(update={"id": "analyst-9"})
OTHER_UNIT = READER.model_copy(update={"id": "analyst-5", "org_unit": "unit-2"})
CORNERS = (
    ControlPointRecord(px=0, py=0, lon=-0.1, lat=51.6),
    ControlPointRecord(px=800, py=0, lon=-0.08, lat=51.6),
    ControlPointRecord(px=800, py=600, lon=-0.08, lat=51.58),
    ControlPointRecord(px=0, py=600, lon=-0.1, lat=51.58),
)


@pytest.fixture
async def world() -> AsyncIterator[SimpleNamespace]:
    base = PostgresConfig.from_env().dsn
    schemas: list[str] = []
    admin = await asyncpg.connect(base)
    stores: list[SiteStore] = []

    async def fresh(*, secret: bool = False, unmarked_secret_scheme: bool = False) -> SiteStore:
        """A case with an OFFICIAL plan, calibrated and gridded, and an OFFICIAL-SENSITIVE one,
        neither; with `secret`, a SECRET plan between them. Always beside them: another unit's
        plan and another case's, each OFFICIAL."""
        schema = f"sites_list_{new_id().lower()}"
        schemas.append(schema)
        await admin.execute(f'CREATE SCHEMA "{schema}"')
        dsn = f"{base}{'&' if '?' in base else '?'}search_path={schema}"
        store = await SiteStore.connect(dsn, load_uk_le_scheme())
        stores.append(store)
        made = {
            "north": (CASE, READER, "North depot yard", "OFFICIAL"),
            "annex": (CASE, CLEARED, "Annex store", "SECRET"),
            "quay": (CASE, READER, "Quay sheds", "OFFICIAL-SENSITIVE"),
            "theirs": (CASE, OTHER_UNIT, "Another unit's yard", "OFFICIAL"),
            "elsewhere": ("c-other", READER, "Another case's yard", "OFFICIAL"),
        }
        for key, (case, maker, label, marking) in made.items():
            if key == "annex" and not secret:
                continue
            await store.create(
                investigation_id=case,
                principal=maker,
                label=label,
                image_object_key=f"sites/site-{key}/image",
                image_width_px=800,
                image_height_px=600,
                marking=marking,
                site_id=f"site-{key}",
            )
        await store.set_control_points("site-north", READER, CORNERS)
        await store.set_grid("site-north", READER, rows=4, cols=6)
        return store

    yield SimpleNamespace(fresh=fresh, admin=admin)
    for store in stores:
        await store.close()
    for schema in schemas:
        await admin.execute(f'DROP SCHEMA "{schema}" CASCADE')
    await admin.close()


async def ask(store: SiteStore, principal: Principal = READER, case: str = CASE) -> httpx.Response:
    app.dependency_overrides[get_principal] = lambda: principal
    app.dependency_overrides[get_investigations] = lambda: Cases(CASE)
    app.dependency_overrides[get_audit] = Audit
    app.dependency_overrides[get_sites] = lambda: store
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://t"
        ) as client:
            return await client.get(f"/v1/investigations/{case}/sites")
    finally:
        app.dependency_overrides.clear()


NORTH = {
    "id": "site-north",
    "label": "North depot yard",
    "marking": "OFFICIAL",
    "calibrated": True,
    "grid_drawn": True,
    # C-0137b: its plan's page is not waiting to be chosen.
    "page_to_choose": False,
}
QUAY = {
    "id": "site-quay",
    "label": "Quay sheds",
    "marking": "OFFICIAL-SENSITIVE",
    "calibrated": False,
    "grid_drawn": False,
    # C-0137b: its plan's page is not waiting to be chosen.
    "page_to_choose": False,
}


async def test_each_plan_is_a_summary(world: SimpleNamespace) -> None:
    got = await ask(await world.fresh())
    assert (got.status_code, got.json()) == (200, [NORTH, QUAY])
    for withheld in ("sites/site-north/image", "lon", "control_points", "unit-1"):
        assert withheld not in got.text


async def test_a_plan_above_the_reader_is_left_out_byte_for_byte(world: SimpleNamespace) -> None:
    never = await ask(await world.fresh())
    held = await world.fresh(secret=True)
    above = await ask(held)
    assert above.status_code == 200, above.text
    assert (above.status_code, above.content) == (never.status_code, never.content)
    assert "Annex" not in above.text and "site-annex" not in above.text
    # The cleared reader is given it, in its place.
    cleared = await ask(held, CLEARED)
    assert [s["id"] for s in cleared.json()] == ["site-north", "site-annex", "site-quay"]


async def test_an_unmarked_plan_is_read_as_the_shipped_recipes_marking(
    world: SimpleNamespace,
) -> None:
    """A plan stored before the marking reads as `unmarked_reads_as` (OFFICIAL here): listed with
    that marking to a reader cleared for it, and left out for one below it (the `COALESCE` in the
    `WHERE`, as `get_authorized` asks it)."""
    store = await world.fresh()
    async with store._pool.acquire() as conn:  # the one row a plan from before the marking has
        await conn.execute("UPDATE sites SET marking = NULL WHERE id = 'site-north'")
    got = await ask(store)
    assert got.json()[0] == NORTH
    public = READER.model_copy(update={"clearance": "PUBLIC"})
    assert (await ask(store, public)).json() == []


async def test_another_units_or_cases_plan_is_not_listed(world: SimpleNamespace) -> None:
    store = await world.fresh()
    mine = await ask(store)
    assert "site-theirs" not in mine.text and "site-elsewhere" not in mine.text
    theirs = await ask(store, OTHER_UNIT)
    assert [s["id"] for s in theirs.json()] == ["site-theirs"]


async def test_the_case_gate_and_the_right(world: SimpleNamespace) -> None:
    store = await world.fresh(secret=True)
    refused = await ask(store, STRANGER)
    nowhere = await ask(store, case="no-such-case")
    assert refused.status_code == 404
    assert (refused.status_code, refused.content) == (nowhere.status_code, nowhere.content)
    no_right = await ask(store, NO_RIGHT)
    assert no_right.status_code == 403
    assert no_right.json()["detail"] == {"error": "right_required", "right": "investigate"}
    elsewhere: Any = await ask(store, NO_RIGHT, case="no-such-case")
    assert (elsewhere.status_code, elsewhere.content) == (403, no_right.content)


async def test_a_reader_with_no_unit_is_listed_no_plan(world: SimpleNamespace) -> None:
    """The security batch's review, S7 "can wait": a reader with no unit asks `owning_unit = NULL`,
    which holds no plan. The plant: the unit asked only when there is one (AD3h's shape)."""
    store = await world.fresh()
    no_unit = READER.model_copy(update={"id": "analyst-0", "org_unit": None})
    got = await ask(store, no_unit)
    assert (got.status_code, got.json()) == (200, [])
