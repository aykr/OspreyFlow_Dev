"""The Conduit builds the basemap from files the host fetched, and never reaches the network
(item 1b
of the 0.7.5 UX phase, defect 2; the owner's ruling R218).

In lite the Conduit is on the internal network only, so `ospreyflow map --name sweep build
berkshire` failed inside it at "Downloading the 'berkshire' Geofabrik extract..." with a name
resolution error. The ruling: the Conduit stays off the internet. `ospreyflow` on the host fetches
the extract and planetiler's three auxiliary sources (the register's M10 to M12) into the tiles
folder's `sources/`; the Conduit runs planetiler with its downloads off, pointed at those files.

The flags are planetiler v0.10.2's own, read from the pinned jar's classes (`com.onthegomap.
planetiler.Main`, `org.openmaptiles.OpenMapTilesMain`; B-izi's 15:23 report): each source's file is
`--<source>_path`, the sources are named `lake_centerlines`, `water_polygons` and `natural_earth`,
and with no `--download` a missing file is refused by planetiler itself.

What a mistake would do, and the case that catches it:
- planetiler run with its own downloads on, or a source not pointed at the host's file —
  `test_planetiler_runs_with_downloads_off_and_each_source_a_local_file` (shown red with today's
  command planted, which downloads);
- a source missing, and planetiler started anyway, or the Conduit reaching out for it —
  `test_a_missing_source_is_refused_before_planetiler_starts`,
  `test_the_conduit_s_build_refuses_a_missing_source_in_words_and_never_reaches_the_network`,
  `test_the_conduit_s_build_refuses_a_missing_extract_in_words_and_never_reaches_the_network`.
"""

from __future__ import annotations

import socket
import subprocess
from pathlib import Path
from typing import Any

import pytest
from scripts import build_local_basemap as basemap
from services.api import map_admin

#: Read from planetiler v0.10.2's own classes: the source's name, and the file name it looks for.
PLANETILER_OWN = {
    "lake_centerlines": "lake_centerline.shp.zip",
    "water_polygons": "water-polygons-split-3857.zip",
    "natural_earth": "natural_earth_vector.sqlite.zip",
}


def _sources(folder: Path, *, leave_out: str | None = None) -> Path:
    folder.mkdir(parents=True, exist_ok=True)
    for file in PLANETILER_OWN.values():
        if file != leave_out:
            (folder / file).write_bytes(b"a source")
    return folder


@pytest.fixture
def no_network(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    """Any attempt to resolve a name or open a connection is recorded and refused."""
    tried: list[str] = []

    def refuse(*args: Any, **_: Any) -> Any:
        tried.append(repr(args[:2]))
        raise AssertionError(f"the build reached for the network: {args[:2]!r}")

    monkeypatch.setattr(socket, "getaddrinfo", refuse)
    monkeypatch.setattr(socket, "create_connection", refuse)
    monkeypatch.setattr(socket.socket, "connect", refuse)
    return tried


def test_the_register_s_sources_are_planetiler_s_own() -> None:
    """The fetch writes the files planetiler looks for, under the names it is told them by."""
    assert {s["argument"]: s["file"] for s in basemap.PLANETILER_SOURCES.values()} == PLANETILER_OWN


def test_planetiler_runs_with_downloads_off_and_each_source_a_local_file(tmp_path: Path) -> None:
    jar = tmp_path / "planetiler.jar"
    jar.write_bytes(b"")
    sources = _sources(tmp_path / "sources")
    ran: list[list[str]] = []

    def fake_run(argv: list[str], *, check: bool) -> subprocess.CompletedProcess[bytes]:
        ran.append(argv)
        return subprocess.CompletedProcess(argv, 0)

    with pytest.warns(UserWarning):  # not the pinned jar: warned about, as before
        basemap.run_planetiler(
            tmp_path / "x.osm.pbf", tmp_path / "out" / "x.pmtiles", jar_path=jar,
            sources_dir=sources, subprocess_run=fake_run,
        )  # fmt: skip
    command = ran[-1]
    assert not [a for a in command if a.startswith("--download")], command
    for argument, file in PLANETILER_OWN.items():
        assert f"--{argument}_path={sources / file}" in command, command
    assert f"--osm-path={tmp_path / 'x.osm.pbf'}" in command


def test_a_missing_source_is_refused_before_planetiler_starts(tmp_path: Path) -> None:
    jar = tmp_path / "planetiler.jar"
    jar.write_bytes(b"")
    sources = _sources(tmp_path / "sources", leave_out="water-polygons-split-3857.zip")
    ran: list[list[str]] = []
    with pytest.raises(basemap.MissingMapSourceError) as refused:
        basemap.run_planetiler(
            tmp_path / "x.osm.pbf", tmp_path / "out" / "x.pmtiles", jar_path=jar,
            sources_dir=sources, subprocess_run=lambda argv, **_: ran.append(argv),
        )  # fmt: skip
    assert ran == [], "nothing ran, not even `java -version`"
    words = str(refused.value)
    assert "water-polygons-split-3857.zip" in words and "ospreyflow map" in words


def _tiles(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    tiles = tmp_path / "tiles"
    (tiles / "planetiler").mkdir(parents=True)
    (tiles / "planetiler" / "planetiler.jar").write_bytes(b"")
    (tiles / "built").mkdir()
    monkeypatch.setattr(map_admin.shutil, "which", lambda name: f"/usr/bin/{name}")
    return tiles


async def _build(tiles: Path, ran: list[Any]) -> None:
    await map_admin.build_basemap(
        None, by="cli:test", region="berkshire", load_places=None,  # type: ignore[arg-type]
        progress=lambda _: None, tiles_root=tiles, stage="tiles",
        planetiler_runner=lambda *a, **k: ran.append((a, k)),
    )  # fmt: skip


async def test_the_conduit_s_build_refuses_a_missing_source_in_words_and_never_reaches_the_network(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, no_network: list[str]
) -> None:
    tiles = _tiles(tmp_path, monkeypatch)
    extracts = tiles / "sources" / "extracts"
    extracts.mkdir(parents=True)
    (extracts / "berkshire.osm.pbf").write_bytes(b"\x00\x00\x00\x0dOSMHeader")
    _sources(tiles / "sources", leave_out="natural_earth_vector.sqlite.zip")
    ran: list[Any] = []
    with pytest.raises(map_admin.MapAdminRefused) as refused:
        await _build(tiles, ran)
    words = str(refused.value)
    assert "natural_earth_vector.sqlite.zip" in words
    assert "ospreyflow map" in words and "build berkshire" in words
    assert ran == [] and no_network == []


async def test_the_conduit_s_build_refuses_a_missing_extract_in_words_and_never_reaches_the_network(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, no_network: list[str]
) -> None:
    tiles = _tiles(tmp_path, monkeypatch)
    _sources(tiles / "sources")
    ran: list[Any] = []
    with pytest.raises(map_admin.MapAdminRefused) as refused:
        await _build(tiles, ran)
    words = str(refused.value)
    assert "berkshire" in words and "extract" in words
    assert "ospreyflow map" in words and "build berkshire" in words
    assert ran == [] and no_network == []
