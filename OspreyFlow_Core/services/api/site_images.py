"""Site image storage — `spec/00_ARCHITECTURE.md` §1.2's site-plan case,
`spec/02_GLASS_FRONTEND.md` §3.5, `08_ACCEPTANCE_SCENARIOS.md` A1.

Reuses `services/ingest/staging.py`'s `ObjectStorageConfig`/`filesystem`
directly rather than a second, near-identical dataclass — that class was
already fully generic (endpoint/credentials/bucket/TLS), so the only thing
this module needs of its own is a different bucket and the read/write
shape for one whole image file rather than a Parquet dataset. First
`UploadFile` caller in the Conduit; the browser never talks to the object
store directly, mirroring the tile proxy's own reasoning
(`00_ARCHITECTURE.md` §1.2 "The tile proxy") — credentials stay
server-side and every image read is a request the Conduit can audit.
"""

from __future__ import annotations

import pyarrow.fs as pa_fs
from services.ingest.staging import ObjectStorageConfig, filesystem

from conduit_common.s3 import S3Profile


def site_image_storage_config(*, profile: S3Profile = "background") -> ObjectStorageConfig:
    return ObjectStorageConfig.named("MINIO_SITE_IMAGES_BUCKET", "site-images", profile=profile)


def object_key_for(site_id: str) -> str:
    """One image per site, keyed on the site's own id — a re-upload
    (not offered by this checkpoint's UI, but not forbidden either)
    would simply overwrite it."""
    return f"sites/{site_id}/image"


def held_plan_key_for(site_id: str) -> str:
    """C-0137b (ADR-010 Amendment 3 decision 7): where a PDF of more than one page, sent with no
    page, is held under the site's own key until its page is chosen; deleted once it is drawn."""
    return f"sites/{site_id}/plan.pdf"


def write_site_image(
    data: bytes,
    *,
    storage: ObjectStorageConfig,
    object_key: str,
    fs: pa_fs.FileSystem | None = None,
) -> None:
    fs = fs or filesystem(storage, writing=True)
    fs.create_dir(storage.bucket)
    path = f"{storage.bucket}/{object_key}"
    with fs.open_output_stream(path) as sink:
        sink.write(data)


def read_site_image(
    *, storage: ObjectStorageConfig, object_key: str, fs: pa_fs.FileSystem | None = None
) -> bytes:
    fs = fs or filesystem(storage)
    path = f"{storage.bucket}/{object_key}"
    with fs.open_input_file(path) as source:
        data: bytes = source.read()
    return data


def delete_site_image(
    *, storage: ObjectStorageConfig, object_key: str, fs: pa_fs.FileSystem | None = None
) -> bool:
    """A removed plan's file deleted for good (`site_purge`): one object of the site's own,
    which nothing else holds. Idempotent: a file already gone is no error, answered `False`.
    `fs` is the tests' (the same `FileSystem` calls on another filesystem)."""
    fs = fs or filesystem(storage, writing=True)
    path = f"{storage.bucket}/{object_key}"
    if fs.get_file_info(path).type == pa_fs.FileType.NotFound:
        return False
    try:
        fs.delete_file(path)
    except FileNotFoundError:
        return False
    return True
