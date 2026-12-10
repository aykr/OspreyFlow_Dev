"""A person's write waits longer than a person's read (the owner's ruling R228, item 1 of the 0.7.5
UX phase): `interactive_write`, 15 s × 2, where a person waits for something to be kept; a person's
read stays `interactive`, 5 s × 2; a job stays `background`, 30 s × 5.

Who waits is the caller's to say, as before (`test_s3_settings.py` holds each call site's profile).
Whether a call reads or writes is the store's own to say: each store's write path builds its client
for writing (`conduit_common.s3.for_writing`), so a caller that names `interactive` gets 15 s on a
write and 5 s on a read, and no caller can forget it.

Each case below calls a store's real function with a person's configuration, through a stand-in
client that records the limits it was built with and the first thing asked of it, then stops. So
what is checked is the client the function actually used for that call, not the profile written
near it.

What a mistake would do, and the case that catches it:
- a write site left on the read limits — its `test_a_person_s_write_waits_the_write_limit` case;
- a read site given the write limits — its `test_a_person_s_read_keeps_the_read_limit` case;
- a job's writes or reads moved off `background` — `test_a_job_keeps_the_background_limits`;
- the table changed — `test_the_profiles_are_the_ruling_s`.
"""

from __future__ import annotations

import asyncio
from collections.abc import Callable
from typing import Any

import pyarrow.fs as pa_fs
import pytest
from services.api import site_images, tile_cache
from services.api.list_connector import ParquetListRows
from services.ingest import reference_list_import, staging, staging_catalogue
from services.ingest.staging import ObjectStorageConfig
from services.ingest.staging_catalogue import StagedTable

from adapters.media_objectstore import MediaStoreConfig, ObjectStoreMediaStore
from conduit_common import s3
from schemas.dataset_model import ReferenceList

PERSON = ObjectStorageConfig(profile="interactive")
JOB = ObjectStorageConfig(profile="background")
LIST = ReferenceList(id="rl-a", dataset_id="ds-a", name="establishments", kind="reference",
                     key_column="estab_id", version=1)  # fmt: skip
PICTURE = "media/" + "0" * 64 + ".png"


class _Stop(Exception):
    pass


class _Used:
    """Every client built, by its request limit; and the limit of the client first asked to do
    anything, with what it was asked."""

    def __init__(self) -> None:
        self.first: tuple[float, str] | None = None

    def client(self, **settings: Any) -> Any:
        used = self
        limit = float(settings["request_timeout"])

        class Client:
            def __getattr__(self, name: str) -> Callable[..., Any]:
                def asked(*_args: Any, **_kwargs: Any) -> Any:
                    if used.first is None:
                        used.first = (limit, name)
                    raise _Stop(name)

                return asked

        return Client()


@pytest.fixture
def used(monkeypatch: pytest.MonkeyPatch) -> _Used:
    record = _Used()
    monkeypatch.setattr(pa_fs, "S3FileSystem", record.client)
    return record


def _run(call: Callable[[], Any]) -> None:
    try:
        result = call()
        if asyncio.iscoroutine(result):
            asyncio.run(result)
    except Exception:  # noqa: BLE001 - the stand-in stops every call; a store may word it its own way
        pass


def _media(config: MediaStoreConfig, *, bucket_made: bool = False) -> ObjectStoreMediaStore:
    """`bucket_made`: the store's bucket is already there, as it is after the first write, so the
    first thing a put asks is the write itself (the stand-in stops at the first call)."""
    store = ObjectStoreMediaStore(config)
    store._bucket_ready = bucket_made  # noqa: SLF001
    return store


PERSON_MEDIA = MediaStoreConfig(endpoint="store:9000", access_key=None, secret_key=None,
                                bucket="media", use_ssl=False, profile="interactive")  # fmt: skip

WRITES: dict[str, Callable[[ObjectStorageConfig], Any]] = {
    "a picture or a document kept (the media store)": lambda c: _media(
        PERSON_MEDIA if c.profile == "interactive" else MediaStoreConfig(
            endpoint="store:9000", access_key=None, secret_key=None, bucket="media",
            use_ssl=False, profile=c.profile)
    ).put(b"picture", "image/png"),  # fmt: skip
    "a picture or a document kept, its bucket made": lambda c: _media(
        PERSON_MEDIA if c.profile == "interactive" else MediaStoreConfig(
            endpoint="store:9000", access_key=None, secret_key=None, bucket="media",
            use_ssl=False, profile=c.profile), bucket_made=True,
    ).put(b"picture", "image/png"),  # fmt: skip
    "a site plan written": lambda c: site_images.write_site_image(
        b"plan", storage=c, object_key="sites/s-1/plan"),  # fmt: skip
    "a site plan deleted": lambda c: site_images.delete_site_image(
        storage=c, object_key="sites/s-1/plan"),  # fmt: skip
    "a map tile cached": lambda c: tile_cache.write_cached_tile(
        b"tile", storage=c, object_key="osm/1/2/3"),  # fmt: skip
    "a list's rows kept": lambda c: ParquetListRows(c).write(LIST, []),
    "a source's and a list's rows staged": lambda c: staging_catalogue.stage_sources_and_lists(
        {}, {}, storage=c),  # fmt: skip
    "a staged table written": lambda c: staging_catalogue.stage_table_counted(
        StagedTable(name="t", columns=[], rows=[]), storage=c, load_id="l-1"),  # fmt: skip
    "raw rows staged": lambda c: staging.stage_raw_rows([], storage=c, load_id="l-1", source="s"),
    "rows staged": lambda c: staging.stage_rows([], storage=c, load_id="l-1"),
}
READS: dict[str, Callable[[ObjectStorageConfig], Any]] = {
    "a picture or a document read (the media store)": lambda c: _media(PERSON_MEDIA).get(PICTURE),
    "a site plan read": lambda c: site_images.read_site_image(
        storage=c, object_key="sites/s-1/plan"),  # fmt: skip
    "a map tile read from the cache": lambda c: tile_cache.read_cached_tile(
        storage=c, object_key="osm/1/2/3", ttl_days=30),  # fmt: skip
    "a list's rows read": lambda c: ParquetListRows(c).read(LIST),
    "a list's rows counted": lambda c: ParquetListRows(c).summary(LIST),
    "the lists kept": lambda c: ParquetListRows(c).kept("ds-a"),
    "a list's rows read for an import": lambda c: reference_list_import.read_list_rows(
        LIST, storage=c),  # fmt: skip
    "the lists kept, for an import": lambda c: reference_list_import.kept_lists("ds-a", storage=c),
    "a staged table read": lambda c: staging_catalogue.read_staged_table(
        "b/loads/l-1/staged/t.parquet", storage=c),  # fmt: skip
    "raw rows read": lambda c: staging.read_raw_rows("b/loads/l-1/raw.parquet", storage=c),
    "rows read": lambda c: staging.read_staged_rows("b/loads/l-1/staged.parquet", storage=c),
}


def test_the_profiles_are_the_ruling_s() -> None:
    assert s3.PROFILES == {
        "interactive": (5.0, 3.0, 2),
        "interactive_write": (15.0, 3.0, 2),
        "background": (30.0, 10.0, 5),
    }
    assert s3.for_writing("interactive") == "interactive_write"
    assert s3.for_writing("background") == "background"
    assert s3.for_writing("interactive_write") == "interactive_write"


@pytest.mark.parametrize("site", sorted(WRITES))
def test_a_person_s_write_waits_the_write_limit(site: str, used: _Used) -> None:
    _run(lambda: WRITES[site](PERSON))
    assert used.first is not None, f"{site}: no client was asked anything"
    assert used.first[0] == 15.0, f"{site}: {used.first[1]} on a {used.first[0]} s client"


@pytest.mark.parametrize("site", sorted(READS))
def test_a_person_s_read_keeps_the_read_limit(site: str, used: _Used) -> None:
    _run(lambda: READS[site](PERSON))
    assert used.first is not None, f"{site}: no client was asked anything"
    assert used.first[0] == 5.0, f"{site}: {used.first[1]} on a {used.first[0]} s client"


@pytest.mark.parametrize("site", sorted(WRITES))
def test_a_job_keeps_the_background_limits(site: str, used: _Used) -> None:
    _run(lambda: WRITES[site](JOB))
    assert used.first is not None and used.first[0] == 30.0, (site, used.first)
