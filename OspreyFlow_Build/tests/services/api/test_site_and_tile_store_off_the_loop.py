"""A site plan's image and a cached map tile are read and written off the event loop (the owner's
ruling R222 (c), item 1 of the 0.7.5 UX phase).

`read_site_image`, `write_site_image`, `delete_site_image`, `read_cached_tile` and
`write_cached_tile` are synchronous pyarrow calls to the object store. Called straight from an
`async` route, a store that does not answer stalls every request the Conduit is serving, for as
long as the S3 client waits (B-izi's 13:05 report: about 9.5 s a read before item 1's limits, about
150 s with the background budget). So the three routes that call them, `get_site_image`,
`choose_site_plan_page` and `get_map_tile_route`, hand each call to a worker thread
(`asyncio.to_thread`), as the picture and document reads already do.

As `test_lookups_off_the_loop.py` does, each case stands a recorder in for the store call at the
route's own module (`services.api.app`), wrapping the in-memory store the route's own tests use, and
asserts both that the call happened (so the case cannot pass by never reaching it) and that it did
not happen on the loop. One more case holds the property itself: while a site image's read is held,
the Conduit still answers `/healthz`.
"""

from __future__ import annotations

import asyncio
import threading
from collections.abc import Callable
from types import SimpleNamespace
from typing import Any

import httpx
import pytest

from services.api import app as app_module
from services.api.app import app
from tests.services.api.test_lookups_off_the_loop import ADDED, _add, maps  # noqa: F401
from tests.services.api.test_site_marking import _BASE, _World, world  # noqa: F401
from tests.services.api.test_site_plan_upload import TWO_SHEETS, _choose, _send

SITE_CALLS = ("read_site_image", "write_site_image", "delete_site_image")
TILE_CALLS = ("read_cached_tile", "write_cached_tile")


class Recorder:
    """Wraps each named store call of `services.api.app`, noting where it ran."""

    def __init__(self, monkeypatch: pytest.MonkeyPatch, names: tuple[str, ...]) -> None:
        self.on_loop: list[str] = []
        self.off_loop: list[str] = []
        for name in names:
            monkeypatch.setattr(app_module, name, self._wrap(name, getattr(app_module, name)))

    def _wrap(self, name: str, call: Callable[..., Any]) -> Callable[..., Any]:
        def recorded(*args: Any, **kwargs: Any) -> Any:
            try:
                asyncio.get_running_loop()
            except RuntimeError:
                self.off_loop.append(name)
            else:
                self.on_loop.append(name)
            return call(*args, **kwargs)

        return recorded

    def clear(self) -> None:
        self.on_loop.clear()
        self.off_loop.clear()

    def held_off_the_loop(self, *expected: str) -> None:
        assert self.on_loop == [], f"called on the event loop: {self.on_loop}"
        for name in expected:
            assert name in self.off_loop, f"the route never called {name}, so this proves nothing"


def test_a_site_s_image_is_read_off_the_loop(
    world: _World,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    site_id = _send(world, _png()).json()["id"]
    calls = Recorder(monkeypatch, SITE_CALLS)
    answer = world.client.get(f"{_BASE}/{site_id}/image")
    assert answer.status_code == 200, answer.text
    calls.held_off_the_loop("read_site_image")


def test_choosing_a_plan_s_page_reads_writes_and_deletes_off_the_loop(
    world: _World,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    site_id = _send(world, TWO_SHEETS).json()["id"]
    calls = Recorder(monkeypatch, SITE_CALLS)
    chosen = _choose(world, site_id, 2)
    assert chosen.status_code == 200, chosen.text
    calls.held_off_the_loop("read_site_image", "write_site_image", "delete_site_image")


def test_a_cached_tile_is_read_and_written_off_the_loop(
    maps: SimpleNamespace,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _add(maps, ADDED)  # a proxied provider with a tile cache
    kept: dict[str, bytes] = {}

    def read_cached_tile(*, storage: object, object_key: str, ttl_days: int) -> bytes | None:
        return kept.get(object_key)

    def write_cached_tile(data: bytes, *, storage: object, object_key: str) -> None:
        kept[object_key] = data

    async def fetch(url: str) -> bytes:
        return b"\x89PNG\r\n\x1a\n synthetic tile"

    monkeypatch.setattr(app_module, "read_cached_tile", read_cached_tile)
    monkeypatch.setattr(app_module, "write_cached_tile", write_cached_tile)
    monkeypatch.setattr(app_module, "fetch_tile", fetch)
    monkeypatch.setattr(app.state, "tile_cache_storage", object(), raising=False)
    calls = Recorder(monkeypatch, TILE_CALLS)
    assert maps.client.get("/v1/map/tiles/added-tiles/1/0/0").status_code == 200  # fetched, kept
    assert maps.client.get("/v1/map/tiles/added-tiles/1/0/0").status_code == 200  # from the cache
    calls.held_off_the_loop("read_cached_tile", "write_cached_tile")


async def test_the_conduit_answers_while_a_site_image_s_read_is_held(
    world: _World,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The property itself, on one event loop: a store that does not answer holds the read, and
    `/healthz` is still answered before the read ends. On a route that reads on the loop, the read
    ends first (the loop runs nothing else until it does)."""
    site_id = _send(world, _png()).json()["id"]
    real_read = app_module.read_site_image
    entered, release, finished = threading.Event(), threading.Event(), threading.Event()

    def held_read(**kwargs: Any) -> bytes:
        entered.set()
        release.wait(timeout=5.0)  # a store that does not answer, for at most 5 s here
        finished.set()
        return real_read(**kwargs)  # type: ignore[no-any-return]

    monkeypatch.setattr(app_module, "read_site_image", held_read)
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://conduit") as client:
        image = asyncio.create_task(client.get(f"{_BASE}/{site_id}/image"))
        while not entered.is_set() and not image.done():
            await asyncio.sleep(0.01)
        alive = await client.get("/healthz")
        answered_while_held = not finished.is_set()
        release.set()
        held = await image
    assert alive.status_code == 200
    assert answered_while_held, "the Conduit answered nothing until the store's read had ended"
    assert held.status_code == 200, held.text


def _png() -> bytes:
    from tests.services.api.test_site_marking import _png_bytes

    return _png_bytes(2000, 1500)
