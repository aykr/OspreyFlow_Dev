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
- How long a call waits and how often it is tried: the profile its use needs (`s3_timeouts`).
"""

from __future__ import annotations

import os
from typing import Any, Literal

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


#: Item 1 of the 0.7.5 UX phase (the owner's rulings R221, R222 and R226). How long a call waits
#: and how often it is tried follows who waits for it, never the client's type: where one client
#: serves both, each use builds its own instance with its own profile.
#:
#: - `background`: install, ingest, backup, seed, schedules and jobs. With the SDK's own limits a
#:   call gave up after 3 s with no byte back, three tries in all, so an object store quiet for
#:   about 10 s on a loaded machine stopped a whole install: the prison-intelligence pack, at
#:   picture 667 of 1,633 (CI run 48489267558). A call waits 30 s for an answer and 10 s for a
#:   connection, as the cloud S3 connector's already did, and is tried five times: a store quiet
#:   for about two and a half minutes.
#: - `interactive`: a person's request. 5 s for an answer, 3 s for a connection, two tries: a hung
#:   store ends the request in about 10 s, said in words, rather than holding the person for two and
#:   a half minutes. The request limit is a window of silence (curl's low-speed limit), not a limit
#:   on the whole request: a large upload that keeps moving is not cut off (B-izi's 14:50 report).
#:
#: A builder left to its default gives `background`, as a job's; every call site in the product
#: names its profile all the same, and `tests/conduit_common/test_s3_settings.py` holds each.
#:
#: No readiness or health check uses either (the object store's is its own HTTP health check,
#: `tests/harness/test_render_objectstore.py`).
S3Profile = Literal["interactive", "background"]

#: (request timeout s, connect timeout s, attempts) of each profile.
PROFILES: dict[str, tuple[float, float, int]] = {
    "interactive": (5.0, 3.0, 2),
    "background": (30.0, 10.0, 5),
}


def s3_timeouts(profile: S3Profile) -> dict[str, Any]:
    """The keyword arguments a `pyarrow.fs.S3FileSystem` is built with, for the profile its use
    needs: `interactive` where a person waits, `background` everywhere else."""
    import pyarrow.fs as pa_fs  # here, so a caller with no pyarrow can read the rest of this module

    request, connect, attempts = PROFILES[profile]
    return {
        "request_timeout": request,
        "connect_timeout": connect,
        "retry_strategy": pa_fs.AwsStandardS3RetryStrategy(max_attempts=attempts),
    }
