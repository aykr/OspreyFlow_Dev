"""A person waiting on the object store is told in words that it did not answer: 503, never a bare
500, never "missing" (the owner's rulings R222 and R226; ADR-094 Amendment 4, draft).

Each case is the real route and, wherever the store is reached, the real client: the object-store
media adapter, or the real site-image and tile-cache calls, pointed at an address that refuses the
connection (`store_faults.DeadEndpoint`), so the failure is the one the client itself raises. The
words are `app.STORE_WORDS`; what each page then shows is in B-izi's report.

What a mistake would do, and the case that catches it:
- a picture or a document read told as missing, or as a bare 500:
  `test_a_board_picture_the_store_cannot_give_is_said_in_words_not_missing`,
  `test_an_entity_picture_the_store_cannot_give_is_said_in_words`,
  `test_a_document_file_the_store_cannot_give_is_said_in_words_not_missing`;
- a picture's upload failed for want of an answer, as a bare 500:
  `test_a_board_picture_the_store_cannot_keep_is_said_in_words`;
- a site plan's image, a plan's page or a map tile, as a bare 500:
  `test_a_site_image_the_store_cannot_give_is_said_in_words`,
  `test_a_plan_s_page_the_store_cannot_give_is_said_and_can_be_chosen_again`,
  `test_a_map_tile_the_cache_cannot_give_is_said_in_words`;
- a tile fetched but not kept refused to the person:
  `test_a_map_tile_fetched_but_not_kept_is_still_served`;
- the words chosen for the wrong request: `test_the_words_follow_what_the_request_was_doing`.
"""

from __future__ import annotations

import asyncio
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.testclient import TestClient
from services.api import app as app_module
from services.api import site_images, tile_cache
from services.api.app import STORE_WORDS, app
from services.ingest.staging import ObjectStorageConfig

from adapters.media_objectstore import MediaStoreConfig, ObjectStoreMediaStore
from ports.media import MediaUnavailableError
from tests.conformance.media_store.store_faults import DeadEndpoint
from tests.services.api.test_boards import K, _as, _board, _item, world  # noqa: F401
from tests.services.api.test_document_content import _file_url, served  # noqa: F401
from tests.services.api.test_entity_picture_routes import URL as ENTITY_PICTURE
from tests.services.api.test_entity_picture_routes import client  # noqa: F401
from tests.services.api.test_lookups_off_the_loop import ADDED, _add, maps  # noqa: F401
from tests.services.api.test_site_marking import _BASE, _png_bytes, _World  # noqa: F401
from tests.services.api.test_site_marking import world as site_world  # noqa: F401
from tests.services.api.test_site_plan_upload import TWO_SHEETS, _choose, _send


def _dead_media() -> ObjectStoreMediaStore:
    return ObjectStoreMediaStore(MediaStoreConfig(
        endpoint=DeadEndpoint().endpoint, access_key="synthetic", secret_key="synthetic",
        bucket="media-dead", profile="interactive",
    ))  # fmt: skip


def _dead_storage() -> ObjectStorageConfig:
    return ObjectStorageConfig(
        endpoint=DeadEndpoint().endpoint, access_key="synthetic", secret_key="synthetic",
        bucket="dead", profile="interactive",
    )  # fmt: skip


def _said(response: Any, words: str) -> None:
    assert response.status_code == 503, response.text
    assert response.json() == {"error": "file_store_unavailable", "message": words}


# --- pictures and documents (the media store) ----------------------------------------------------


def _drawn_with_a_picture(world: SimpleNamespace) -> str:  # noqa: F811
    board = _board()
    drawn = _item(board)["element_id"]
    kept = _as("alice").put(
        f"/v1/investigations/{K}/boards/{board}/nodes/{drawn}/picture",
        params={"name": "tall.png", "marking": "OFFICIAL", "source_note": "Gate camera"},
        content=b"\x89PNG drawn",
    )
    assert kept.status_code == 201, kept.text
    return f"/v1/investigations/{K}/boards/{board}/nodes/{drawn}/picture"


def test_a_board_picture_the_store_cannot_give_is_said_in_words_not_missing(
    world: SimpleNamespace,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    picture = _drawn_with_a_picture(world)
    monkeypatch.setattr(app.state, "media", _dead_media())
    _said(_as("alice").get(picture), STORE_WORDS["picture"])


def test_a_board_picture_the_store_cannot_keep_is_said_in_words(
    world: SimpleNamespace,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    board = _board()
    drawn = _item(board)["element_id"]
    monkeypatch.setattr(app.state, "media", _dead_media())
    kept = _as("alice").put(
        f"/v1/investigations/{K}/boards/{board}/nodes/{drawn}/picture",
        params={"name": "tall.png", "marking": "OFFICIAL", "source_note": "Gate camera"},
        content=b"\x89PNG drawn",
    )
    _said(kept, STORE_WORDS["picture kept"])


def test_an_entity_picture_the_store_cannot_give_is_said_in_words(client: Any) -> None:  # noqa: F811
    """The service lets the port's error through (it catches only `MediaNotFoundError`)."""
    client.pictures.raise_ = MediaUnavailableError("the media store did not answer")
    _said(client.get(ENTITY_PICTURE), STORE_WORDS["picture"])


async def test_a_document_file_the_store_cannot_give_is_said_in_words_not_missing(
    served: tuple[TestClient, Any],  # noqa: F811
) -> None:
    reader, _ = served
    service = app.dependency_overrides[app_module.get_document_content]()
    service._media = _dead_media()
    response = await asyncio.to_thread(reader.get, _file_url("pdf-none"))
    _said(response, STORE_WORDS["document"])


# --- a site plan's image and page, and the map's tile cache ---------------------------------------


@pytest.fixture
def dead_sites(site_world: _World, monkeypatch: pytest.MonkeyPatch) -> _World:  # noqa: F811
    """The site routes' own store calls, real, against a store that cannot be reached (the world's
    in-memory images stand in only while the site is made)."""

    in_memory = (app_module.read_site_image, app_module.write_site_image)
    own_storage = app.dependency_overrides.get(app_module.get_site_image_storage)

    def dead() -> None:
        monkeypatch.setattr(app_module, "read_site_image", site_images.read_site_image)
        monkeypatch.setattr(app_module, "write_site_image", site_images.write_site_image)
        app.dependency_overrides[app_module.get_site_image_storage] = _dead_storage

    def back() -> None:
        monkeypatch.setattr(app_module, "read_site_image", in_memory[0])
        monkeypatch.setattr(app_module, "write_site_image", in_memory[1])
        if own_storage is not None:
            app.dependency_overrides[app_module.get_site_image_storage] = own_storage

    site_world.dead, site_world.back = dead, back  # type: ignore[attr-defined]
    yield site_world
    back()


def test_a_site_image_the_store_cannot_give_is_said_in_words(dead_sites: _World) -> None:
    site_id = _send(dead_sites, _png_bytes(2000, 1500)).json()["id"]
    dead_sites.dead()  # type: ignore[attr-defined]
    _said(dead_sites.client.get(f"{_BASE}/{site_id}/image"), STORE_WORDS["site image"])


def test_a_plan_s_page_the_store_cannot_give_is_said_and_can_be_chosen_again(
    dead_sites: _World,
) -> None:
    site_id = _send(dead_sites, TWO_SHEETS).json()["id"]
    dead_sites.dead()  # type: ignore[attr-defined]
    _said(_choose(dead_sites, site_id, 2), STORE_WORDS["site page"])
    dead_sites.back()  # type: ignore[attr-defined]
    again = _choose(dead_sites, site_id, 2)
    assert again.status_code == 200, f"the claim was not given back: {again.text}"


def test_a_site_the_store_cannot_keep_is_said_in_words(dead_sites: _World) -> None:
    dead_sites.dead()  # type: ignore[attr-defined]
    _said(_send(dead_sites, _png_bytes(2000, 1500)), STORE_WORDS["site kept"])


def _tiles(maps: SimpleNamespace, monkeypatch: pytest.MonkeyPatch, storage: Any) -> None:  # noqa: F811
    _add(maps, ADDED)

    async def fetch(url: str) -> bytes:
        return b"\x89PNG\r\n\x1a\n synthetic tile"

    monkeypatch.setattr(app_module, "fetch_tile", fetch)
    monkeypatch.setattr(app.state, "tile_cache_storage", storage, raising=False)


def test_a_map_tile_the_cache_cannot_give_is_said_in_words(
    maps: SimpleNamespace,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _tiles(maps, monkeypatch, _dead_storage())
    _said(maps.client.get("/v1/map/tiles/added-tiles/1/0/0"), STORE_WORDS["tile"])


def test_a_map_tile_fetched_but_not_kept_is_still_served(
    maps: SimpleNamespace,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _tiles(maps, monkeypatch, _dead_storage())
    monkeypatch.setattr(app_module, "read_cached_tile", lambda **_: None)  # not cached yet
    assert app_module.write_cached_tile is tile_cache.write_cached_tile  # the real write, failing
    served_tile = maps.client.get("/v1/map/tiles/added-tiles/1/0/0")
    assert served_tile.status_code == 200 and served_tile.content.startswith(b"\x89PNG")


# --- which words -------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("method", "path", "words"),
    [
        ("GET", "/v1/investigations/k/nodes/n/picture", "picture"),
        ("GET", "/v1/investigations/k/boards/b/nodes/n/picture", "picture"),
        ("PUT", "/v1/investigations/k/nodes/n/picture", "picture kept"),
        ("POST", "/v1/investigations/k/boards/b/nodes/n/picture", "picture kept"),
        ("GET", "/v1/investigations/k/documents/d/file", "document"),
        ("GET", "/v1/investigations/k/documents/d/reader", "document"),
        ("POST", "/v1/investigations/k/documents/d/extract", "document"),
        ("POST", "/v1/investigations/k/documents", "document kept"),
        ("POST", "/v1/investigations/k/questions", "file"),
    ],
)
async def test_the_words_follow_what_the_request_was_doing(
    method: str, path: str, words: str
) -> None:
    request = SimpleNamespace(method=method, url=SimpleNamespace(path=path))
    answer = await app_module._media_unavailable_handler(request, MediaUnavailableError("x"))  # type: ignore[arg-type]
    assert answer.status_code == 503
    assert answer.body == (
        b'{"error":"file_store_unavailable","message":"'
        + STORE_WORDS[words].encode() + b'"}'
    )  # fmt: skip
