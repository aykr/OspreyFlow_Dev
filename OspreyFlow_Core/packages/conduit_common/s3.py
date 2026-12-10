"""How every S3 client in the deployment reads its connection (`05_DEPLOYMENT.md` §3a).

One place, so the media store, ingest staging, site images, the tile cache and the backup transfer
cannot disagree about it:

- `MINIO_CREDENTIALS` is `keys` (the default: `MINIO_ACCESS_KEY`/`MINIO_SECRET_KEY`, as Lite's
  SeaweedFS takes) or `instance` — the server's own cloud identity, an EC2 instance role. pyarrow
  uses the cloud's credential chain only when it is given no key at all (an empty string is sent as
  a key), so `instance` gives `None`, whatever else is in the environment.
- `MINIO_REGION`, the region the buckets live in, when set.
- `MINIO_BUCKET_PREFIX`: a cloud's bucket names are global, so a deployment's are `<prefix><name>`,
  as OpenTofu made them; `ospreyflow-` by default. A bucket's own variable still wins.
- How long a call waits and how often it is tried (`s3_timeouts`).
"""

from __future__ import annotations

import os
from typing import Any

_DEFAULT_KEY = "minioadmin"


def s3_keys() -> tuple[str | None, str | None]:
    credentials = os.environ.get("MINIO_CREDENTIALS", "keys")
    if credentials == "instance":
        return None, None
    if credentials != "keys":
        raise ValueError(
            f"MINIO_CREDENTIALS is `keys` or `instance` (the server's own cloud identity), "
            f"not {credentials!r}"
        )
    return (
        os.environ.get("MINIO_ACCESS_KEY", _DEFAULT_KEY),
        os.environ.get("MINIO_SECRET_KEY", _DEFAULT_KEY),
    )


def s3_region() -> str | None:
    return os.environ.get("MINIO_REGION") or None


def s3_bucket(variable: str, name: str) -> str:
    prefix = os.environ.get("MINIO_BUCKET_PREFIX", "ospreyflow-")
    return os.environ.get(variable) or f"{prefix}{name}"


#: Item 1 of the 0.7.5 UX phase. With the SDK's own limits a call gave up after 3 s with no byte
#: back, three tries in all, so an object store quiet for about 10 s on a loaded machine stopped a
#: whole install: the prison-intelligence pack, at picture 667 of 1,633 (CI run 48489267558). A call
#: now waits 30 s for an answer and 10 s for a connection, as the cloud S3 connector's already did,
#: and is tried five times: a store quiet for about two and a half minutes. The owner's condition:
#: no readiness or health check uses these, and none does today (the object store's is its own HTTP
#: health check, `tests/harness/test_render_objectstore.py`).
REQUEST_TIMEOUT_S = 30.0
CONNECT_TIMEOUT_S = 10.0
ATTEMPTS = 5


def s3_timeouts() -> dict[str, Any]:
    """The keyword arguments every `pyarrow.fs.S3FileSystem` in the deployment is built with."""
    import pyarrow.fs as pa_fs  # here, so a caller with no pyarrow can read the rest of this module

    return {
        "request_timeout": REQUEST_TIMEOUT_S,
        "connect_timeout": CONNECT_TIMEOUT_S,
        "retry_strategy": pa_fs.AwsStandardS3RetryStrategy(max_attempts=ATTEMPTS),
    }
