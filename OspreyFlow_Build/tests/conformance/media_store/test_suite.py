"""`MediaStore` conformance suite (ADR-094 step 2). Written before the adapters (rule 1).

Parametrised over `MEDIA_STORE_ADAPTERS`. The object-store adapter needs an S3-compatible store
(MinIO) at `MINIO_ENDPOINT`, as the ingest staging tests do.
"""

from __future__ import annotations

import time

import pytest

from adapters.media_objectstore import ObjectStoreMediaStore
from ports.media import MediaNotFoundError, MediaUnavailableError
from tests.conformance.media_store.store_faults import QuietStore, through
from tests.conformance.registry import MEDIA_STORE_ADAPTERS, MediaStoreFactory

pytestmark = pytest.mark.parametrize("factory", MEDIA_STORE_ADAPTERS, ids=str)

PNG = b"\x89PNG\r\n\x1a\n" + b"synthetic image bytes"


async def test_a_file_put_comes_back_whole(factory: MediaStoreFactory) -> None:
    async with factory.context() as store:
        ref = await store.put(PNG, "image/png")
        assert await store.get(ref) == PNG


async def test_the_same_bytes_get_the_same_reference_and_different_bytes_another(
    factory: MediaStoreFactory,
) -> None:
    async with factory.context() as store:
        first = await store.put(PNG, "image/png")
        again = await store.put(PNG, "image/png")
        other = await store.put(PNG + b"!", "image/png")
        assert first == again != other


async def test_a_reference_says_what_kind_of_file_it_names(factory: MediaStoreFactory) -> None:
    async with factory.context() as store:
        assert (await store.put(PNG, "image/png")).endswith(".png")
        assert (await store.put(b"text", "text/plain")).endswith(".txt")
        assert (await store.put(b"\x00\x00\x00\x18ftypmp42", "video/mp4")).endswith(".mp4")


async def test_a_reference_never_put_is_not_found(factory: MediaStoreFactory) -> None:
    async with factory.context() as store:
        with pytest.raises(MediaNotFoundError):
            await store.get("media/" + "0" * 64 + ".png")


@pytest.mark.parametrize(
    "ref", ["../etc/passwd", "/etc/passwd", "media/../../x.png", "", "other/a.png"]
)
async def test_a_reference_this_store_does_not_make_is_not_found(
    factory: MediaStoreFactory, ref: str
) -> None:
    """Not a path: a reference that would reach outside the store's own names is refused as
    missing, before anything is read."""
    async with factory.context() as store:
        with pytest.raises(MediaNotFoundError):
            await store.get(ref)


# --- a quiet store (item 1 of the 0.7.5 UX phase) -------------------------------------------------
#
# A fresh lite install stopped at the prison-intelligence pack's 667th picture of 1,633: the object
# store gave no answer for about 10 s, and the client gave each try 3 s, three tries in all (CI run
# 48489267558, `curlCode: 28 ... during CreateMultipartUpload`). The store here is the real one; the
# proxy between it and the adapter only holds bytes back or drops a connection, as a store on a
# loaded machine or a restarting one does, and never answers for it. The put is the call
# `EntityPictureService._attach` makes, with a picture of the seed's own size.

PICTURE = b"\x89PNG\r\n\x1a\n" + bytes(974)  # 982 bytes, as the 667th picture


async def test_a_put_waits_out_a_store_quiet_for_ten_seconds(factory: MediaStoreFactory) -> None:
    """A regression check, not a discriminating one everywhere (the owner's ruling R221): it is red
    without the fix on macOS and on CI's x86_64 Linux, where the SDK's default gives a try 3 s, but
    on Linux arm64 it passes even without the fix (B-izi's 12:15 run in `osprey/api:local`: that
    default did not fire within 10 s). The fix's own 30 s is honoured on Linux arm64 (12:29 run: a
    second try at 31 s in a 40 s silence)."""
    if factory.label != "media_objectstore":
        pytest.skip("only the object-store adapter speaks to an object store")
    async with factory.context() as store:
        assert isinstance(store, ObjectStoreMediaStore)
        async with QuietStore(store._config.endpoint, quiet_for=10.0) as quiet:
            ref = await through(store, quiet).put(PICTURE, "image/png")
        assert await store.get(ref) == PICTURE


async def test_a_put_is_tried_again_when_the_store_drops_it_four_times(
    factory: MediaStoreFactory,
) -> None:
    if factory.label != "media_objectstore":
        pytest.skip("only the object-store adapter speaks to an object store")
    async with factory.context() as store:
        assert isinstance(store, ObjectStoreMediaStore)
        async with QuietStore(store._config.endpoint, drops=4) as dropping:
            ref = await through(store, dropping).put(PICTURE, "image/png")
        assert dropping.seen == 5
        assert await store.get(ref) == PICTURE


async def test_a_hung_store_ends_a_person_s_read_in_about_ten_seconds_as_unavailable(
    factory: MediaStoreFactory,
) -> None:
    """ADR-094 Amendment 4 (draft), R226: the real store, its reads held by the proxy for a minute.
    A read in the `interactive` profile (5 s with no byte back, two tries) ends in about 10 s as
    `MediaUnavailableError`: never `MediaNotFoundError`, and never two and a half minutes. Before
    it, every failure of the client read as a missing file."""
    if factory.label != "media_objectstore":
        pytest.skip("only the object-store adapter speaks to an object store")
    async with factory.context() as store:
        assert isinstance(store, ObjectStoreMediaStore)
        ref = await store.put(PICTURE, "image/png")
        async with QuietStore(store._config.endpoint, quiet_for=60.0, reads=True) as hung:
            started = time.monotonic()
            with pytest.raises(MediaUnavailableError):
                await through(store, hung, profile="interactive").get(ref)
            took = time.monotonic() - started
        assert hung.seen >= 1  # the read reached the proxy, and was held there
        assert 4.0 < took < 20.0, took
        assert await store.get(ref) == PICTURE  # the file was there all along


async def test_a_file_the_real_store_does_not_hold_is_still_missing_through_the_proxy(
    factory: MediaStoreFactory,
) -> None:
    """The other half: the real store's own refusal of a key it does not hold, through the same
    proxy, holding nothing, stays `MediaNotFoundError`."""
    if factory.label != "media_objectstore":
        pytest.skip("only the object-store adapter speaks to an object store")
    async with factory.context() as store:
        assert isinstance(store, ObjectStoreMediaStore)
        await store.put(PICTURE, "image/png")  # the bucket is there
        async with QuietStore(store._config.endpoint) as passing:
            with pytest.raises(MediaNotFoundError) as missing:
                await through(store, passing, profile="interactive").get(
                    "media/" + "0" * 64 + ".png"
                )
        assert not isinstance(missing.value, MediaUnavailableError)
