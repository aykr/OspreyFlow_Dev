"""`MediaStore` conformance suite (ADR-094 step 2). Written before the adapters (rule 1).

Parametrised over `MEDIA_STORE_ADAPTERS`. The object-store adapter needs an S3-compatible store
(MinIO) at `MINIO_ENDPOINT`, as the ingest staging tests do.
"""

from __future__ import annotations

import asyncio
import contextlib
import dataclasses

import pytest

from adapters.media_objectstore import ObjectStoreMediaStore
from ports.media import MediaNotFoundError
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


def _is_create_multipart_upload(chunk: bytes) -> bool:
    line = chunk.split(b"\r\n", 1)[0]
    return line.startswith(b"POST ") and b"?uploads" in line


class _QuietStore:
    """A TCP proxy to the real store. `quiet_for`: from the first CreateMultipartUpload it sees,
    every one is held until that many seconds have passed. `drops`: that many CreateMultipartUpload
    connections are closed before the store sees them. `seen` counts the requests that reached
    it."""

    def __init__(self, upstream: str, *, quiet_for: float = 0.0, drops: int = 0) -> None:
        host, _, port = upstream.rpartition(":")
        self._upstream = (host, int(port))
        self._quiet_for, self._drops = quiet_for, drops
        self._quiet_until: float | None = None
        self.seen = 0
        self.endpoint = ""

    async def __aenter__(self) -> _QuietStore:
        self._server = await asyncio.start_server(self._handle, "127.0.0.1", 0)
        self.endpoint = f"127.0.0.1:{self._server.sockets[0].getsockname()[1]}"
        return self

    async def __aexit__(self, *_: object) -> None:
        self._server.close()

    async def _handle(self, client: asyncio.StreamReader, to_client: asyncio.StreamWriter) -> None:
        store, to_store = await asyncio.open_connection(*self._upstream)

        async def requests() -> None:
            while chunk := await client.read(65536):
                if _is_create_multipart_upload(chunk):
                    self.seen += 1
                    if self._drops > 0:
                        self._drops -= 1
                        to_client.close()
                        to_store.close()
                        return
                    now = asyncio.get_running_loop().time()
                    if self._quiet_until is None:
                        self._quiet_until = now + self._quiet_for
                    await asyncio.sleep(max(0.0, self._quiet_until - now))
                to_store.write(chunk)
                await to_store.drain()
            to_store.close()

        async def replies() -> None:
            while chunk := await store.read(65536):
                to_client.write(chunk)
                await to_client.drain()
            to_client.close()

        with contextlib.suppress(ConnectionError, OSError):
            await asyncio.gather(requests(), replies())


def _through(store: ObjectStoreMediaStore, proxy: _QuietStore) -> ObjectStoreMediaStore:
    """The same adapter, with the settings `MediaStoreConfig.from_env()` gives it, sent through the
    proxy."""
    return ObjectStoreMediaStore(dataclasses.replace(store._config, endpoint=proxy.endpoint))


async def test_a_put_waits_out_a_store_quiet_for_ten_seconds(factory: MediaStoreFactory) -> None:
    if factory.label != "media_objectstore":
        pytest.skip("only the object-store adapter speaks to an object store")
    async with factory.context() as store:
        assert isinstance(store, ObjectStoreMediaStore)
        async with _QuietStore(store._config.endpoint, quiet_for=10.0) as quiet:
            ref = await _through(store, quiet).put(PICTURE, "image/png")
        assert await store.get(ref) == PICTURE


async def test_a_put_is_tried_again_when_the_store_drops_it_four_times(
    factory: MediaStoreFactory,
) -> None:
    if factory.label != "media_objectstore":
        pytest.skip("only the object-store adapter speaks to an object store")
    async with factory.context() as store:
        assert isinstance(store, ObjectStoreMediaStore)
        async with _QuietStore(store._config.endpoint, drops=4) as dropping:
            ref = await _through(store, dropping).put(PICTURE, "image/png")
        assert dropping.seen == 5
        assert await store.get(ref) == PICTURE
