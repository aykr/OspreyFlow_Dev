"""The Prison Intelligence seed's site-plan step (SITE-STEP2 step 8, ADR-010 Amendment 3), against a
live Postgres through the real `SiteStore`: the demo case gets Fenwick Moor's PDF, pinned by the
seed from the plan's own frame, and Harwood Grange's GeoTIFF, placed from its own tags, each read
through `read_plan` as an upload is and its image written as the route writes it
(`write_site_image`, here onto a local filesystem). A second seed adds nothing; a plan that neither
places itself nor is pinned is refused before anything is stored.
"""

from __future__ import annotations

from pathlib import Path

import pyarrow.fs as pa_fs
import pytest
from scripts import seed_pid
from services.api.config import PostgresConfig
from services.api.site_images import object_key_for, read_site_image, write_site_image
from services.api.sites import Site, SiteStore
from services.ingest.staging import ObjectStorageConfig

from conduit_common.identity import new_id
from demo_fixtures import pid_site_plan_files
from geo.geotiff import Placed
from geo.site_plan_file import read_plan
from ontology.handling import load_uk_le_scheme
from schemas.domain import Principal

AUTHOR = Principal(id="osprey-demo-admin", clearance="OFFICIAL", org_unit="fenwick-moor-security")
OTHER_UNIT = Principal(id="someone-else", clearance="OFFICIAL", org_unit="another-unit")
_STORAGE = ObjectStorageConfig.named("MINIO_SITE_IMAGES_BUCKET", "site-images")

pytestmark = pytest.mark.store


@pytest.fixture
async def store():
    s = await SiteStore.connect(PostgresConfig.from_env().dsn, load_uk_le_scheme())
    yield s
    await s.close()


@pytest.fixture
def media(tmp_path: Path) -> pa_fs.FileSystem:
    return pa_fs.SubTreeFileSystem(str(tmp_path), pa_fs.LocalFileSystem())


class _Seeding:
    def __init__(self, store: SiteStore, media: pa_fs.FileSystem) -> None:
        self.store, self.media = store, media
        self.written: list[str] = []
        self.recorded: list[tuple[str, bool]] = []

    def write_image(self, object_key: str, data: bytes) -> None:
        # A local filesystem, unlike the object store, makes no folder on writing a file.
        self.media.create_dir(f"{_STORAGE.bucket}/{object_key.rsplit('/', 1)[0]}")
        write_site_image(data, storage=_STORAGE, object_key=object_key, fs=self.media)
        self.written.append(object_key)

    async def record(self, site: Site, placed_from_file: bool) -> None:
        self.recorded.append((site.label, placed_from_file))

    async def seed(
        self,
        case_id: str,
        plans: tuple[pid_site_plan_files.SeedPlan, ...] = pid_site_plan_files.SEED_PLANS,
    ) -> seed_pid.SitesSummary:
        return await seed_pid.seed_sites(
            self.store,
            case_id,
            AUTHOR,
            write_image=self.write_image,
            record=self.record,
            plans=plans,
        )


async def test_the_seed_adds_both_plans_to_the_case_each_on_the_map(
    store: SiteStore, media: pa_fs.FileSystem
) -> None:
    case_id, seeding = f"case-{new_id()}", _Seeding(store, media)
    summary = await seeding.seed(case_id)
    assert summary.ok and summary.written == [p.label for p in pid_site_plan_files.SEED_PLANS]
    held = {s.label: s for s in await store.list_of_case(case_id, AUTHOR)}
    assert set(held) == {p.label for p in pid_site_plan_files.SEED_PLANS}
    for plan in pid_site_plan_files.SEED_PLANS:
        site, read = held[plan.label], read_plan(plan.file.read_bytes(), page=plan.page)
        assert (site.image_width_px, site.image_height_px) == (read.width, read.height)
        assert site.marking == seed_pid.SITE_MARKING
        assert site.image_object_key == object_key_for(site.id)
        assert read_site_image(storage=_STORAGE, object_key=site.image_object_key, fs=media) == (
            read.image
        )
        expected = read.placement.corners if isinstance(read.placement, Placed) else plan.corners
        assert expected is not None and site.control_points is not None
        assert [(c.px, c.py, c.lon, c.lat) for c in site.control_points] == [
            (c.px, c.py, c.lon, c.lat) for c in expected
        ]
    assert seeding.recorded == [
        (p.label, p.corners is None) for p in pid_site_plan_files.SEED_PLANS
    ]


async def test_a_second_seed_adds_nothing_and_audits_nothing(
    store: SiteStore, media: pa_fs.FileSystem
) -> None:
    case_id, seeding = f"case-{new_id()}", _Seeding(store, media)
    await seeding.seed(case_id)
    first = sorted(s.id for s in await store.list_of_case(case_id, AUTHOR))
    seeding.written.clear()
    seeding.recorded.clear()
    again = await seeding.seed(case_id)
    assert (
        again.ok
        and again.written == []
        and again.kept == [p.label for p in pid_site_plan_files.SEED_PLANS]
    )
    assert sorted(s.id for s in await store.list_of_case(case_id, AUTHOR)) == first
    assert seeding.written == [] and seeding.recorded == []


async def test_a_plan_of_the_same_name_in_another_case_does_not_stop_the_seed(
    store: SiteStore, media: pa_fs.FileSystem
) -> None:
    seeding = _Seeding(store, media)
    await seeding.seed(f"case-{new_id()}")
    case_id = f"case-{new_id()}"
    summary = await seeding.seed(case_id)
    assert summary.written == [p.label for p in pid_site_plan_files.SEED_PLANS]
    assert len(await store.list_of_case(case_id, AUTHOR)) == len(pid_site_plan_files.SEED_PLANS)


async def test_the_seeded_plans_are_the_seeding_units_and_no_other_unit_reads_them(
    store: SiteStore, media: pa_fs.FileSystem
) -> None:
    """Rule 4 for what the seed writes: the plans are stored as the author's unit's, so a reader of
    another unit lists none of them."""
    case_id = f"case-{new_id()}"
    await _Seeding(store, media).seed(case_id)
    assert await store.list_of_case(case_id, OTHER_UNIT) == []


async def test_a_plan_neither_placed_by_its_file_nor_pinned_is_refused_before_anything_is_stored(
    store: SiteStore, media: pa_fs.FileSystem
) -> None:
    case_id, seeding = f"case-{new_id()}", _Seeding(store, media)
    unpinned = pid_site_plan_files.SeedPlan(
        label="An unpinned plan", file=pid_site_plan_files.FENWICK_FILE, page=1, corners=None
    )
    with pytest.raises(seed_pid.SeedRefusal, match="An unpinned plan"):
        await seeding.seed(case_id, (unpinned,))
    assert await store.list_of_case(case_id, AUTHOR) == []
    assert seeding.written == [] and seeding.recorded == []
