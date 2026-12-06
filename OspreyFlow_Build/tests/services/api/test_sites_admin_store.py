"""Admin › Maps' site plans (the 6 December prototype; WP part A, M2): every site plan of the reader's units, a plan removed, and the
file kept 30 days. On the real Postgres store, each test in units of its own so the shared table's other rows never count.

Each invariant and the case that fails without it (rules 3, 4 and 12):
- the list holds the reader's own units' plans at or below their clearance alone, the unit and the marking in the query's own WHERE:
  `test_the_list_holds_the_readers_units_plans_at_their_clearance_alone`;
- a removed plan leaves every read, the list, its case's and the one by id: `test_a_removed_plan_leaves_every_read`;
- a plan of another unit, or marked above the reader, is not removed, and its absence is the same answer as a plan that does not exist:
  `test_a_plan_the_reader_may_not_see_is_not_removed`;
- the purge takes only plans removed more than 30 days ago, answering their files' keys:
  `test_the_purge_takes_plans_removed_more_than_30_days_ago_alone`.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta

import pytest
from services.api.config import PostgresConfig
from services.api.sites import Site, SiteNotFoundError, SiteStore

from conduit_common.identity import new_id
from schemas.domain import Principal

pytestmark = pytest.mark.store

NOW = datetime(2026, 12, 6, 10, 0, tzinfo=UTC)


@pytest.fixture
async def store() -> AsyncIterator[SiteStore]:
    s = await SiteStore.connect(PostgresConfig.from_env().dsn)
    yield s
    await s.close()


def _units() -> tuple[str, str]:
    return f"unit-a-{new_id().lower()}", f"unit-b-{new_id().lower()}"


async def _plan(store: SiteStore, unit: str, label: str, marking: str = "OFFICIAL", case: str = "case-1") -> Site:
    owner = Principal(id=f"maker-{unit}", clearance="SECRET", org_unit=unit)
    return await store.create(
        owner, investigation_id=case, label=label, image_object_key=f"sites/{new_id()}/image",
        image_width_px=800, image_height_px=600, marking=marking,
    )  # fmt: skip


async def test_the_list_holds_the_readers_units_plans_at_their_clearance_alone(store: SiteStore) -> None:
    a, b = _units()
    seen = await _plan(store, a, "Fenwick Moor: the site plan")
    above = await _plan(store, a, "Fenwick Moor: the wing plan", marking="SECRET")
    other = await _plan(store, b, "Harwood Grange: the site plan")
    official = Principal(id="admin-a", clearance="OFFICIAL", org_unit=a)
    assert [s.id for s in await store.list_of_units(official)] == [seen.id]
    secret = Principal(id="admin-a2", clearance="SECRET", org_unit=a)
    assert [s.id for s in await store.list_of_units(secret)] == [seen.id, above.id]
    assert other.id not in [s.id for s in await store.list_of_units(secret)]


async def test_a_removed_plan_leaves_every_read(store: SiteStore) -> None:
    a, _ = _units()
    plan = await _plan(store, a, "Fenwick Moor: the site plan", case="case-removed")
    admin = Principal(id="admin-a", clearance="OFFICIAL", org_unit=a)
    removed = await store.remove(plan.id, admin, now=NOW)
    assert removed.id == plan.id
    assert await store.list_of_units(admin) == []
    assert await store.list_of_case("case-removed", admin) == []
    with pytest.raises(SiteNotFoundError):
        await store.get_authorized(plan.id, admin)
    # A second removal is the plan that is not there.
    with pytest.raises(SiteNotFoundError):
        await store.remove(plan.id, admin, now=NOW)


async def test_a_plan_the_reader_may_not_see_is_not_removed(store: SiteStore) -> None:
    a, b = _units()
    others = await _plan(store, b, "Harwood Grange: the site plan")
    above = await _plan(store, a, "Fenwick Moor: the wing plan", marking="SECRET")
    admin = Principal(id="admin-a", clearance="OFFICIAL", org_unit=a)
    for site_id in (others.id, above.id, "no-such-site"):
        with pytest.raises(SiteNotFoundError):
            await store.remove(site_id, admin, now=NOW)
    assert [s.id for s in await store.list_of_units(Principal(id="admin-b", clearance="OFFICIAL", org_unit=b))] == [others.id]
    assert [s.id for s in await store.list_of_units(Principal(id="admin-a2", clearance="SECRET", org_unit=a))] == [above.id]


async def test_the_purge_takes_plans_removed_more_than_30_days_ago_alone(store: SiteStore) -> None:
    a, _ = _units()
    old = await _plan(store, a, "Old plan")
    recent = await _plan(store, a, "Recent plan")
    standing = await _plan(store, a, "Standing plan")
    admin = Principal(id="admin-a", clearance="OFFICIAL", org_unit=a)
    await store.remove(old.id, admin, now=NOW - timedelta(days=31))
    await store.remove(recent.id, admin, now=NOW - timedelta(days=1))
    purged = await store.purge_removed(now=NOW)
    assert old.image_object_key in purged
    assert recent.image_object_key not in purged and standing.image_object_key not in purged
    # The old plan is gone for good; the recent one is still kept, removed; the standing one is untouched.
    assert old.image_object_key not in await store.purge_removed(now=NOW)
    assert [s.id for s in await store.list_of_units(admin)] == [standing.id]
    assert recent.image_object_key in await store.purge_removed(now=NOW + timedelta(days=30))
