"""The prison-intelligence seed writes a picture the object store refused twice (the owner's ruling
R221, item 1 of the 0.7.5 UX phase).

A fresh lite install stopped at the pack's 667th picture of 1,633 when the object store gave no
answer (CI run 48489267558). The seed now tries each picture's write up to three times in all, on
top of the S3 client's own five tries (`scripts/seed_pid.py`, `PICTURE_BACKOFF_S`). Here the real
store at `MINIO_ENDPOINT` refuses the first two whole writes: a proxy in front of it closes the
connection of each of their ten CreateMultipartUpload requests, as a restarting store does, and
never answers for it (`tests/conformance/media_store/store_faults.py`). The write is the media
store's put, the call `EntityPictureService._attach` makes, with the plan's own first picture.

Red without the seed's retry: the first write's `OSError` ends the seed. The pure cases beside it,
including the refusals that are never tried again, are in `tests/test_seed_pid.py`.
"""

from __future__ import annotations

import dataclasses
from types import SimpleNamespace
from typing import Any

from scripts import seed_pid

from adapters.media_objectstore import ObjectStoreMediaStore, reference_for
from adapters.media_objectstore.testing import object_store_media_store
from demo_fixtures import pid_plan, pid_writes
from tests.conformance.media_store.store_faults import QuietStore, through

#: The client's own tries for each write (`conduit_common.s3.ATTEMPTS`), all refused, twice.
REFUSED = 2 * 5


async def test_the_seed_writes_a_picture_the_store_refused_twice() -> None:
    full = pid_plan.build_plan("demo")
    plan = dataclasses.replace(full, picture_subjects=full.picture_subjects[:1])
    (_, _, data) = pid_writes.picture_writes(plan)[0]
    async with object_store_media_store() as store:
        assert isinstance(store, ObjectStoreMediaStore)
        async with QuietStore(store._config.endpoint, drops=REFUSED) as refusing:
            media = through(store, refusing)

            async def find(entity_type: str, identifier: str, value: str) -> Any:
                return SimpleNamespace(id=f"stored-{entity_type}-{value}")

            async def attach(node_id: str, *, name: str, data: bytes, legal_basis: str) -> bool:
                await media.put(data, "image/png")
                return True

            summary = await seed_pid.seed_pictures(plan, find=find, attach=attach)
        assert summary.attached == 1 and summary.ok
        assert refusing.seen == REFUSED + 1, (
            "two writes' tries refused, the third write's first kept"
        )
        assert await store.get(reference_for(data, "image/png")) == data
