"""Admin › Maps' "Add a base map" from a tile file on this server (the 6 December prototype; WP part A, M1b): the service's map folder
lists its tile files, each with the base map that uses it, and a base map is added from one only after its file reads as tiles. On a
temporary tiles folder, with synthetic PMTiles v3 headers; no network.

Each invariant and the case that fails without it (rule 12):
- the map folder's tile files are listed, each with the base map using it, and nothing that is not a tile file:
  `test_the_map_folders_tile_files_are_listed_with_the_map_using_each`;
- a base map from a tile file is added once its file reads as tiles, its detail levels the file's own:
  `test_a_base_map_from_a_tile_file_takes_its_levels_from_the_file`;
- a file that is not a tile file, one with no tiles, one shorter than its header says, a level range turned round, or a name not in the
  map folder is refused in words, and nothing is added: `test_a_file_that_does_not_read_as_tiles_is_refused_and_nothing_is_added`.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): pytest's own temporary folder.
"""

from __future__ import annotations

import struct
from datetime import UTC, datetime
from pathlib import Path

import pytest
from services.api.map_admin import (
    BUILT_FOLDER,
    InMemoryMapAdminAudit,
    MapAdmin,
    MapAdminRefused,
    MapKeyFile,
    MapSettingsFile,
)

from schemas.deployment import TILES_CONTAINER_PATH
from schemas.mapconfig import MapConfig, MapProvider

LOCAL = {
    "id": "osm-local", "label": "OpenStreetMap", "kind": "vector",
    "source": f"file://{TILES_CONTAINER_PATH}/{BUILT_FOLDER}/region.pmtiles", "style": "bundled:osprey-dark",
    "attribution": "© OpenStreetMap contributors",
    "licence": {"id": "ODbL-1.0", "redistributable": True, "client_scope": "open"},
}  # fmt: skip


def pmtiles(*, min_zoom: int = 3, max_zoom: int = 12, tiles: int = 100, data: bytes = b"t" * 64, short: bool = False) -> bytes:
    """A PMTiles v3 header (127 bytes, little-endian), then its tile data; `short` leaves the data out its header says is there."""
    data_offset = 127
    header = b"PMTiles" + bytes([3])
    header += struct.pack("<QQQQQQQQ", 127, 0, 127, 0, 127, 0, data_offset, len(data))
    header += struct.pack("<QQQ", tiles, tiles, tiles)
    header += bytes([1, 1, 1, 1, min_zoom, max_zoom])
    header += struct.pack("<iiii", -20_000_000, 500_000_000, 20_000_000, 560_000_000)
    header += bytes([min_zoom]) + struct.pack("<ii", 0, 530_000_000)
    assert len(header) == 127
    return header if short else header + data


def _admin(tmp_path: Path) -> tuple[MapAdmin, Path]:
    tiles_root = tmp_path / "tiles"
    folder = tiles_root / BUILT_FOLDER
    folder.mkdir(parents=True)
    installed = MapConfig.model_validate({"default": "osm-local", "providers": [LOCAL]})
    admin = MapAdmin(
        installed=installed,
        settings_file=MapSettingsFile(tmp_path / "map-settings"),
        key_file=MapKeyFile(tmp_path / "map-settings"),
        audit=InMemoryMapAdminAudit(),
        tiles_root=tiles_root,
        now=lambda: datetime(2026, 12, 6, 10, 0, tzinfo=UTC),
        java=lambda _name: None,
    )
    return admin, folder


def _from_file(name: str, **over: object) -> MapProvider:
    return MapProvider.model_validate({
        "id": "local-detail", "label": "Local map, detailed", "kind": "vector", "style": "bundled:osprey-dark",
        "source": f"file://{TILES_CONTAINER_PATH}/{BUILT_FOLDER}/{name}", "attribution": "© OpenStreetMap contributors",
        "licence": {"id": "ODbL-1.0", "redistributable": True, "client_scope": "open"}, **over,
    })  # fmt: skip


def test_the_map_folders_tile_files_are_listed_with_the_map_using_each(tmp_path: Path) -> None:
    admin, folder = _admin(tmp_path)
    (folder / "region.pmtiles").write_bytes(pmtiles())
    (folder / "detail.pmtiles").write_bytes(pmtiles())
    (folder / "notes.txt").write_text("not a tile file", encoding="utf-8")
    files = admin.view().basemap.files
    assert [(f.name, f.used_by) for f in files] == [("detail.pmtiles", None), ("region.pmtiles", "osm-local")]
    assert files[0].source == f"file://{TILES_CONTAINER_PATH}/{BUILT_FOLDER}/detail.pmtiles"


async def test_a_base_map_from_a_tile_file_takes_its_levels_from_the_file(tmp_path: Path) -> None:
    admin, folder = _admin(tmp_path)
    (folder / "detail.pmtiles").write_bytes(pmtiles(min_zoom=3, max_zoom=12))
    view = await admin.add_provider("admin-1", _from_file("detail.pmtiles"))
    added = next(p.provider for p in view.providers if p.provider.id == "local-detail")
    assert (added.zoom_min, added.zoom_max) == (3, 12)


@pytest.mark.parametrize(
    ("label", "content", "name", "words"),
    [
        ("not a tile file", b"just some bytes, not a tile file at all" * 4, "detail.pmtiles", "is not a tile file this service can read"),
        ("no tiles", pmtiles(tiles=0), "detail.pmtiles", "holds no tiles"),
        ("cut short", pmtiles(short=True), "detail.pmtiles", "is cut short"),
        ("levels turned round", pmtiles(min_zoom=12, max_zoom=3), "detail.pmtiles", "is not a tile file this service can read"),
        ("not in the folder", pmtiles(), "elsewhere.pmtiles", "is not in the service's map folder"),
    ],
)
async def test_a_file_that_does_not_read_as_tiles_is_refused_and_nothing_is_added(
    tmp_path: Path, label: str, content: bytes, name: str, words: str
) -> None:
    admin, folder = _admin(tmp_path)
    (folder / "detail.pmtiles").write_bytes(content)
    with pytest.raises(MapAdminRefused) as refused:
        await admin.add_provider("admin-1", _from_file(name))
    assert words in str(refused.value), label
    assert [p.provider.id for p in admin.view().providers] == ["osm-local"]
