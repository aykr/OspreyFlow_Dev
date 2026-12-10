"""Faults an object store really shows, put between a media store and the real store at
`MINIO_ENDPOINT` (item 1 of the 0.7.5 UX phase). The proxy only holds bytes back or drops a
connection, as a store on a loaded machine or a restarting one does; it never answers for the store,
so every answer and every refusal a test sees is the real store's (`CLAUDE.md` rule 15)."""

from __future__ import annotations

import asyncio
import contextlib
import dataclasses

from adapters.media_objectstore import ObjectStoreMediaStore


def _is_create_multipart_upload(chunk: bytes) -> bool:
    line = chunk.split(b"\r\n", 1)[0]
    return line.startswith(b"POST ") and b"?uploads" in line


class QuietStore:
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


def through(store: ObjectStoreMediaStore, proxy: QuietStore) -> ObjectStoreMediaStore:
    """The same adapter, with the settings `MediaStoreConfig.from_env()` gives it, sent through the
    proxy."""
    return ObjectStoreMediaStore(dataclasses.replace(store._config, endpoint=proxy.endpoint))
