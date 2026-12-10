"""Faults an object store really shows, put between a media store and the real store at
`MINIO_ENDPOINT` (item 1 of the 0.7.5 UX phase). The proxy only holds bytes back or drops a
connection, as a store on a loaded machine or a restarting one does; it never answers for the store,
so every answer and every refusal a test sees is the real store's (`CLAUDE.md` rule 15)."""

from __future__ import annotations

import asyncio
import contextlib
import dataclasses

from adapters.media_objectstore import ObjectStoreMediaStore
from conduit_common.s3 import S3Profile


def _is_create_multipart_upload(chunk: bytes) -> bool:
    line = chunk.split(b"\r\n", 1)[0]
    return line.startswith(b"POST ") and b"?uploads" in line


def _is_a_read_of_media(chunk: bytes) -> bool:
    """A HEAD or GET of a file the media store keeps (`<bucket>/media/...`), as `get` makes them."""
    line = chunk.split(b"\r\n", 1)[0]
    return line.startswith((b"GET ", b"HEAD ")) and b"/media/" in line


class QuietStore:
    """A TCP proxy to the real store. `quiet_for`: from the first CreateMultipartUpload it sees,
    every one is held until that many seconds have passed. `drops`: that many CreateMultipartUpload
    connections are closed before the store sees them. `seen` counts the requests that reached
    it. `reads`: the reads of a media file are held instead (a HEAD or GET of `media/...`), and
    counted, so a hung store's read can be shown, the writes passing as they are."""

    def __init__(
        self, upstream: str, *, quiet_for: float = 0.0, drops: int = 0, reads: bool = False
    ) -> None:
        host, _, port = upstream.rpartition(":")
        self._upstream = (host, int(port))
        self._quiet_for, self._drops = quiet_for, drops
        self._held = _is_a_read_of_media if reads else _is_create_multipart_upload
        self._quiet_until: float | None = None
        self.seen = 0
        self.endpoint = ""

    async def __aenter__(self) -> QuietStore:
        self._server = await asyncio.start_server(self._handle, "127.0.0.1", 0)
        self.endpoint = f"127.0.0.1:{self._server.sockets[0].getsockname()[1]}"
        return self

    async def __aexit__(self, *_: object) -> None:
        self._server.close()

    async def _handle(self, client: asyncio.StreamReader, to_client: asyncio.StreamWriter) -> None:
        store, to_store = await asyncio.open_connection(*self._upstream)

        async def requests() -> None:
            while chunk := await client.read(65536):
                if self._held(chunk):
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


def through(
    store: ObjectStoreMediaStore, proxy: QuietStore, *, profile: S3Profile | None = None
) -> ObjectStoreMediaStore:
    """The same adapter, with the settings `MediaStoreConfig.from_env()` gives it, sent through the
    proxy; in another profile (`conduit_common.s3`) where one is named."""
    config = dataclasses.replace(store._config, endpoint=proxy.endpoint)
    if profile is not None:
        config = dataclasses.replace(config, profile=profile)
    return ObjectStoreMediaStore(config)


class DeadEndpoint:
    """An address no store answers at, for a store that cannot be reached: a listening socket
    that is closed again at once, so a connection to it is refused (`ECONNREFUSED`)."""

    def __init__(self) -> None:
        import socket

        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            self.endpoint = f"127.0.0.1:{probe.getsockname()[1]}"


class SilentEndpoint:
    """A store that takes the connection and the request, and never answers: a hung store with
    no real store behind it, for the cases that need none (a real store held by `QuietStore` is the
    live suite's)."""

    async def __aenter__(self) -> SilentEndpoint:
        self._held: list[asyncio.StreamWriter] = []
        self._server = await asyncio.start_server(self._handle, "127.0.0.1", 0)
        self.endpoint = f"127.0.0.1:{self._server.sockets[0].getsockname()[1]}"
        return self

    async def __aexit__(self, *_: object) -> None:
        for writer in self._held:
            writer.close()
        self._server.close()

    async def _handle(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        self._held.append(writer)
        with contextlib.suppress(ConnectionError, OSError):
            while await reader.read(65536):
                pass


class NoSuchKeyEndpoint:
    """An S3 endpoint holding no file at all, answering as SeaweedFS and S3 refuse a key they do not
    hold: a HEAD with `404` and no body, a GET with `404` and the `NoSuchKey` error document. Every
    other request (the bucket's own) is answered `200`. The real store's own refusal is held by the
    live suite (`test_suite.py`); this is the shape it has, for a case with no store."""

    NO_SUCH_KEY = (b'<?xml version="1.0" encoding="UTF-8"?>\n<Error><Code>NoSuchKey</Code>'
                   b"<Message>The specified key does not exist.</Message></Error>")  # fmt: skip

    async def __aenter__(self) -> NoSuchKeyEndpoint:
        self._server = await asyncio.start_server(self._handle, "127.0.0.1", 0)
        self.endpoint = f"127.0.0.1:{self._server.sockets[0].getsockname()[1]}"
        return self

    async def __aexit__(self, *_: object) -> None:
        self._server.close()

    async def _handle(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        with contextlib.suppress(ConnectionError, OSError, asyncio.IncompleteReadError):
            while True:
                head = await reader.readuntil(b"\r\n\r\n")
                line = head.split(b"\r\n", 1)[0]
                if b"/media/" not in line:
                    writer.write(b"HTTP/1.1 200 OK\r\nContent-Length: 0\r\n\r\n")
                elif line.startswith(b"HEAD "):
                    writer.write(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n")
                else:
                    writer.write(b"HTTP/1.1 404 Not Found\r\nContent-Type: application/xml\r\n"
                                 b"Content-Length: " + str(len(self.NO_SUCH_KEY)).encode()
                                 + b"\r\n\r\n" + self.NO_SUCH_KEY)  # fmt: skip
                await writer.drain()
