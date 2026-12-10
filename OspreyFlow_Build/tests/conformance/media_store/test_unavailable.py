"""`MediaStore`: a store that does not answer is unavailable, never a missing file (ADR-094
Amendment 4, draft; the owner's ruling R226, item 3). Written before the adapters' change (rule 1).

Before it, the object-store adapter turned every `OSError` from its client into
`MediaNotFoundError`, so a hung or unreachable store told a person there was no picture, that the
document was missing, or gave a blank reader. Now:

- a file the store does not hold is `MediaNotFoundError`, as before;
- a store that cannot be reached, or does not answer, is `MediaUnavailableError`, on a read and on
  a write; it is an `OSError`, so a caller that tries a store's failure again (the seed's pictures,
  R221) still does;
- a hung store ends a read in the `interactive` profile in about 10 s (5 s with no byte back, two
  tries), not two and a half minutes.

Every case here needs no store: an address that refuses the connection, a socket that takes the
request and never answers, and an endpoint answering as S3 refuses a key it does not hold. The same
two outcomes against the real store, through the proxy, are `test_suite.py`'s live cases.
"""

from __future__ import annotations

import asyncio
import contextlib
import time
from collections.abc import AsyncIterator

import pytest

from adapters.media_blob import BlobMediaStore, BlobStoreConfig
from adapters.media_objectstore import MediaStoreConfig, ObjectStoreMediaStore
from ports.media import MediaNotFoundError, MediaStore, MediaUnavailableError
from tests.conformance.media_store.store_faults import (
    DeadEndpoint,
    NoSuchKeyEndpoint,
    SilentEndpoint,
)

PICTURE = b"\x89PNG\r\n\x1a\n" + bytes(974)
NEVER_PUT = "media/" + "0" * 64 + ".png"
#: A synthetic Shared Key (base64 of a fixed text): the requests are refused before any signature
#: is checked.
SYNTHETIC_KEY = "c3ludGhldGljLWtleS1ub3QtYS1zZWNyZXQ="


def _object_store(endpoint: str) -> ObjectStoreMediaStore:
    return ObjectStoreMediaStore(MediaStoreConfig(
        endpoint=endpoint, access_key="synthetic", secret_key="synthetic",
        bucket="media-unavailable", profile="interactive",
    ))  # fmt: skip


def _blob(endpoint: str) -> BlobMediaStore:
    return BlobMediaStore(BlobStoreConfig(account="synthetic", key=SYNTHETIC_KEY,
                                          endpoint=f"http://{endpoint}/synthetic"))  # fmt: skip


ADAPTERS = {"media_objectstore": _object_store, "media_blob": _blob}


@pytest.mark.parametrize("adapter", sorted(ADAPTERS))
async def test_a_store_that_cannot_be_reached_is_unavailable_never_missing(adapter: str) -> None:
    store: MediaStore = ADAPTERS[adapter](DeadEndpoint().endpoint)
    with pytest.raises(MediaUnavailableError) as read:
        await store.get(NEVER_PUT)
    assert not isinstance(read.value, MediaNotFoundError)
    with pytest.raises(MediaUnavailableError):
        await store.put(PICTURE, "image/png")


class _Busy:
    """A Blob service answering every request `503 Server Busy`, as Azure does under load."""

    async def __aenter__(self) -> _Busy:
        async def handle(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
            with contextlib.suppress(ConnectionError, OSError, asyncio.IncompleteReadError):
                while True:
                    head = await reader.readuntil(b"\r\n\r\n")
                    length = next((int(line.split(b":")[1]) for line in head.split(b"\r\n")
                                   if line.lower().startswith(b"content-length:")), 0)  # fmt: skip
                    await reader.readexactly(length)
                    writer.write(b"HTTP/1.1 503 Server Busy\r\nContent-Length: 0\r\n\r\n")
                    await writer.drain()

        self._server = await asyncio.start_server(handle, "127.0.0.1", 0)
        self.endpoint = f"127.0.0.1:{self._server.sockets[0].getsockname()[1]}"
        return self

    async def __aexit__(self, *_: object) -> None:
        self._server.close()


async def test_a_blob_service_too_busy_to_answer_is_unavailable() -> None:
    async with _Busy() as busy:
        store = _blob(busy.endpoint)
        with pytest.raises(MediaUnavailableError):
            await store.get(NEVER_PUT)
        with pytest.raises(MediaUnavailableError):
            await store.put(PICTURE, "image/png")


@contextlib.asynccontextmanager
async def _timed() -> AsyncIterator[list[float]]:
    took: list[float] = []
    started = time.monotonic()
    try:
        yield took
    finally:
        took.append(time.monotonic() - started)


async def test_a_hung_store_ends_a_person_s_read_in_about_ten_seconds_as_unavailable() -> None:
    """The `interactive` profile: no byte back for 5 s, two tries. Not `MediaNotFoundError`, and not
    two and a half minutes (the `background` profile's 30 s by five)."""
    async with SilentEndpoint() as silent, _timed() as took:
        with pytest.raises(MediaUnavailableError):
            await _object_store(silent.endpoint).get(NEVER_PUT)
    assert 4.0 < took[0] < 20.0, took


async def test_a_file_the_store_does_not_hold_is_still_missing() -> None:
    """The refusal S3 and SeaweedFS give a key they do not hold (`404`, `NoSuchKey`) stays
    `MediaNotFoundError`: unavailable is only a store that did not answer."""
    async with NoSuchKeyEndpoint() as empty:
        with pytest.raises(MediaNotFoundError) as missing:
            await _object_store(empty.endpoint).get(NEVER_PUT)
    assert not isinstance(missing.value, MediaUnavailableError)


def test_unavailable_is_an_os_error_so_a_store_s_failure_is_still_tried_again() -> None:
    """The seed's pictures try a write the store failed again (R221: `except OSError`)."""
    assert issubclass(MediaUnavailableError, OSError)
    assert not issubclass(MediaNotFoundError, MediaUnavailableError)
