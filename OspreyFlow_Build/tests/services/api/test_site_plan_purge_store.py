"""A removed site plan is kept 30 days, then deleted, row and file (Admin › Maps; WP part A, M2's follow-up; the owner's R107 as
corrected at 12:01 on 6 December 2026: site plan files are one object per site in their own bucket, `site_images.py`, never the
content-addressed media store, so nothing else can hold one). On the real Postgres store for the rows; the files through the same
pyarrow `FileSystem` calls the deployment's S3 filesystem takes, on a local filesystem here (and on MinIO where `MINIO_ENDPOINT` is
set: `test_delete_site_image_on_the_object_store`).

Each invariant and the case that fails without it (rule 12):
- a file's delete is idempotent: one already gone is no error, said as not deleted: `test_delete_site_image_is_idempotent`;
- a plan removed more than 30 days ago loses its row and its file: `test_an_old_removed_plan_loses_its_row_and_its_file`;
- one removed less than 30 days ago keeps both: `test_a_recently_removed_plan_keeps_its_row_and_its_file`;
- another site's file survives the purge (the shared-file test in the only form it takes here):
  `test_another_sites_file_survives_the_purge`;
- the row goes first, then the file, so no reader can reach a plan whose file is gone; a file that cannot be deleted is said, and its
  row stays gone: `test_the_row_goes_before_the_file_and_a_failed_delete_is_said`;
- the purge runs once a day across the replicas (a Valkey claim, as the daily sweep's): `test_the_daily_purge_runs_once_a_day`.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): pytest's own temporary folder.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

import pyarrow.fs as pa_fs
import pytest
from services.api.config import PostgresConfig
from services.api.site_images import delete_site_image, object_key_for, read_site_image, write_site_image
from services.api.site_purge import purge_site_plans, run_daily_purge
from services.api.sites import Site, SiteStore
from services.ingest.staging import ObjectStorageConfig

from conduit_common.identity import new_id
from schemas.domain import Principal

NOW = datetime(2026, 12, 6, 12, 0, tzinfo=UTC)
PNG = b"\x89PNG\r\n\x1a\nsynthetic site plan"


def _local(tmp_path: Path) -> tuple[ObjectStorageConfig, pa_fs.FileSystem]:
    folder = tmp_path / "site-images"
    folder.mkdir()
    return ObjectStorageConfig(bucket=str(folder)), pa_fs.LocalFileSystem()


def _room(storage: ObjectStorageConfig, fs: pa_fs.FileSystem, key: str) -> str:
    """A local filesystem needs the key's folder, which an object store does not: made here, never by the code under test."""
    fs.create_dir(f"{storage.bucket}/{key.rsplit('/', 1)[0]}", recursive=True)
    return key


def test_delete_site_image_is_idempotent(tmp_path: Path) -> None:
    storage, fs = _local(tmp_path)
    key = _room(storage, fs, object_key_for("site-one"))
    write_site_image(PNG, storage=storage, object_key=key, fs=fs)
    assert read_site_image(storage=storage, object_key=key, fs=fs) == PNG
    assert delete_site_image(storage=storage, object_key=key, fs=fs) is True
    with pytest.raises(FileNotFoundError):
        read_site_image(storage=storage, object_key=key, fs=fs)
    assert delete_site_image(storage=storage, object_key=key, fs=fs) is False, "already gone: no error"


def test_delete_site_image_on_the_object_store() -> None:
    """The same on the deployment's own S3 filesystem at `MINIO_ENDPOINT` (as `test_staging.py` and the media conformance suite reach
    it): the refusal a local filesystem could miss (rule 15) is a missing key's."""
    base = ObjectStorageConfig.named("MINIO_SITE_IMAGES_BUCKET", "site-images")
    storage = ObjectStorageConfig(endpoint=base.endpoint, access_key=base.access_key, secret_key=base.secret_key,
                                  bucket=f"site-images-test-{new_id().lower()[:12]}", use_ssl=base.use_ssl, region=base.region)  # fmt: skip
    key = object_key_for("site-one")
    write_site_image(PNG, storage=storage, object_key=key)
    assert delete_site_image(storage=storage, object_key=key) is True
    assert delete_site_image(storage=storage, object_key=key) is False


@pytest.fixture
async def store() -> AsyncIterator[SiteStore]:
    s = await SiteStore.connect(PostgresConfig.from_env().dsn)
    yield s
    await s.close()


async def _plan(store: SiteStore, storage: ObjectStorageConfig, fs: pa_fs.FileSystem, unit: str, label: str) -> Site:
    owner = Principal(id=f"maker-{unit}", clearance="SECRET", org_unit=unit)
    site_id = new_id()
    write_site_image(PNG + label.encode(), storage=storage, object_key=_room(storage, fs, object_key_for(site_id)), fs=fs)
    return await store.create(
        owner, investigation_id="case-purge", label=label, image_object_key=object_key_for(site_id),
        image_width_px=800, image_height_px=600, marking="OFFICIAL", site_id=site_id,
    )  # fmt: skip


def _exists(storage: ObjectStorageConfig, fs: pa_fs.FileSystem, site: Site) -> bool:
    return fs.get_file_info(f"{storage.bucket}/{site.image_object_key}").type != pa_fs.FileType.NotFound


@pytest.mark.store
async def test_an_old_removed_plan_loses_its_row_and_its_file(store: SiteStore, tmp_path: Path) -> None:
    storage, fs = _local(tmp_path)
    unit = f"unit-{new_id().lower()}"
    old = await _plan(store, storage, fs, unit, "Old plan")
    await store.remove(old.id, Principal(id="admin", clearance="OFFICIAL", org_unit=unit), now=NOW - timedelta(days=31))
    said = await purge_site_plans(store, storage, now=NOW, fs=fs)
    assert old.image_object_key in said.deleted
    assert not _exists(storage, fs, old)
    assert old.image_object_key not in await store.purge_removed(now=NOW), "the row is gone too"


@pytest.mark.store
async def test_a_recently_removed_plan_keeps_its_row_and_its_file(store: SiteStore, tmp_path: Path) -> None:
    storage, fs = _local(tmp_path)
    unit = f"unit-{new_id().lower()}"
    recent = await _plan(store, storage, fs, unit, "Recent plan")
    await store.remove(recent.id, Principal(id="admin", clearance="OFFICIAL", org_unit=unit), now=NOW - timedelta(days=1))
    said = await purge_site_plans(store, storage, now=NOW, fs=fs)
    assert recent.image_object_key not in said.deleted
    assert _exists(storage, fs, recent)
    later = await purge_site_plans(store, storage, now=NOW + timedelta(days=30), fs=fs)
    assert recent.image_object_key in later.deleted and not _exists(storage, fs, recent)


@pytest.mark.store
async def test_a_removed_plan_still_waiting_for_its_page_loses_its_held_pdf(store: SiteStore, tmp_path: Path) -> None:
    """C-0137b: a PDF held while its page is chosen goes with the site's row, as its image would."""
    from services.api.site_images import held_plan_key_for

    storage, fs = _local(tmp_path)
    unit = f"unit-{new_id().lower()}"
    waiting = await _plan(store, storage, fs, unit, "Waiting plan")
    held = _room(storage, fs, held_plan_key_for(waiting.id))
    write_site_image(b"%PDF-1.4 held", storage=storage, object_key=held, fs=fs)
    await store.remove(waiting.id, Principal(id="admin", clearance="OFFICIAL", org_unit=unit), now=NOW - timedelta(days=31))
    said = await purge_site_plans(store, storage, now=NOW, fs=fs)
    assert held in said.deleted
    assert fs.get_file_info(f"{storage.bucket}/{held}").type == pa_fs.FileType.NotFound


@pytest.mark.store
async def test_a_live_sites_held_pdf_left_after_its_draw_is_purged(store: SiteStore, tmp_path: Path) -> None:
    """The race re-check's S2: a held PDF whose delete failed after its page was drawn does not stay
    with the live site for good: the purge takes it, and leaves the site and its image."""
    from services.api.site_images import held_plan_key_for
    from services.api.sites import PlanPageRecord

    storage, fs = _local(tmp_path)
    unit = f"unit-{new_id().lower()}"
    owner = Principal(id=f"maker-{unit}", clearance="SECRET", org_unit=unit)
    site_id = new_id()
    await store.create(
        owner, investigation_id="case-purge", label="Drawn plan", image_object_key=object_key_for(site_id),
        image_width_px=0, image_height_px=0, marking="OFFICIAL", site_id=site_id,
        plan_pages=[PlanPageRecord(page=1, title=None), PlanPageRecord(page=2, title=None)],
    )  # fmt: skip
    claim = await store.claim_plan_page(site_id, owner)
    image_key = _room(storage, fs, f"sites/{site_id}/image-drawn")
    write_site_image(PNG, storage=storage, object_key=image_key, fs=fs)
    await store.finish_plan(site_id, owner, claim, image_object_key=image_key, width=800, height=600)
    held = _room(storage, fs, held_plan_key_for(site_id))
    write_site_image(b"%PDF-1.4 left", storage=storage, object_key=held, fs=fs)  # its delete failed
    said = await purge_site_plans(store, storage, now=NOW, fs=fs)
    assert held in said.deleted
    assert fs.get_file_info(f"{storage.bucket}/{held}").type == pa_fs.FileType.NotFound
    assert read_site_image(storage=storage, object_key=image_key, fs=fs) == PNG
    again = await purge_site_plans(store, storage, now=NOW, fs=fs)
    assert held not in again.deleted, "taken once, and the site no longer waits on it"


@pytest.mark.store
async def test_another_sites_file_survives_the_purge(store: SiteStore, tmp_path: Path) -> None:
    storage, fs = _local(tmp_path)
    unit = f"unit-{new_id().lower()}"
    old = await _plan(store, storage, fs, unit, "Old plan")
    standing = await _plan(store, storage, fs, unit, "Standing plan")
    await store.remove(old.id, Principal(id="admin", clearance="OFFICIAL", org_unit=unit), now=NOW - timedelta(days=31))
    await purge_site_plans(store, storage, now=NOW, fs=fs)
    assert not _exists(storage, fs, old)
    assert read_site_image(storage=storage, object_key=standing.image_object_key, fs=fs) == PNG + b"Standing plan"
    assert [s.id for s in await store.list_of_units(Principal(id="admin", clearance="OFFICIAL", org_unit=unit))] == [standing.id]


async def test_the_row_goes_before_the_file_and_a_failed_delete_is_said() -> None:
    events: list[str] = []

    class _Rows:
        async def purge_removed(self, *, now: datetime) -> list[str]:
            events.append("rows")
            return ["sites/a/image", "sites/b/image"]

        async def held_plans_left(self) -> list[str]:
            return []

        async def held_plan_deleted(self, site_id: str) -> None:
            return None

    def delete(*, storage: Any, object_key: str, fs: Any = None) -> bool:
        events.append(f"file {object_key}")
        if object_key == "sites/b/image":
            raise OSError("the object store refused")
        # C-0137b: neither site waited for its page, so neither has a held PDF to delete.
        return object_key.endswith("/image")

    said = await purge_site_plans(_Rows(), ObjectStorageConfig(bucket="x"), now=NOW, delete=delete)  # type: ignore[arg-type]
    assert events == ["rows", "file sites/a/image", "file sites/a/plan.pdf", "file sites/b/image", "file sites/b/plan.pdf"]
    assert said.deleted == ["sites/a/image"]
    assert said.failed == ["sites/b/image"]


async def test_the_daily_purge_runs_once_a_day() -> None:
    class _Claims:
        def __init__(self) -> None:
            self.held: set[str] = set()

        async def set(self, key: str, value: str, *, nx: bool, ex: int) -> bool | None:
            if key in self.held:
                return None
            self.held.add(key)
            return True

    claims = _Claims()
    ran: list[date] = []

    async def run(day: date) -> None:
        ran.append(day)

    today = date(2026, 12, 6)
    for _replica in range(3):
        await run_daily_purge(claims, run, today=today, once=True)  # type: ignore[arg-type]
    await run_daily_purge(claims, run, today=today + timedelta(days=1), once=True)  # type: ignore[arg-type]
    assert ran == [today, today + timedelta(days=1)]
