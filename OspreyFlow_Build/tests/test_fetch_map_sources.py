"""The host fetches the basemap's sources and checks each as the licence register records it (item
1b of the 0.7.5 UX phase, defect 2; the owner's ruling R218; the conductor's 15:27 answer on M12).

`scripts.fetch_map_sources` downloads, on the deployment's machine, the region's Geofabrik extract
and planetiler's three auxiliary sources into the tiles folder's `sources/`, where the Conduit's
build reads them with no network of its own. Each is checked before it is written:
- the extract by today's PBF check (`_assert_is_osm_pbf`): Geofabrik answers a path it no longer
  serves with a 200 and its home page;
- M10 and M11 by their register pin, the SHA-256;
- M12 by what it is, since it is republished upstream every few days and has no stable hash: a zip
  holding `water-polygons-split-3857/water_polygons.{shp,shx,dbf,prj}`, within a size band; the
  hash actually fetched is recorded in `sources/sources.lock.json` and said.

The fake is a real HTTP server on this machine, answering through the real download helper
(`scripts.pinned_download.fetch`), and it refuses as the real servers can (rule 15): an HTML page
with a 200 under a `.zip` or `.pbf` name, a wrong file, a connection reset mid-body, a body cut
short of its length. Each is refused, and nothing is written.

What a mistake would do, and the case that catches it:
- a wrong M10/M11 file kept —
  `test_a_source_whose_hash_is_not_the_pin_is_refused_and_nothing_written`;
- an HTML page kept as a source or an extract —
  `test_an_html_page_saved_as_a_zip_is_refused_and_nothing_written`,
  `test_an_html_page_saved_as_the_extract_is_refused_and_nothing_written`;
- a wrong M12 kept — `test_a_water_polygons_zip_without_its_shp_is_refused`,
  `test_a_water_polygons_zip_far_outside_its_size_band_is_refused`;
- half a file kept — `test_a_reset_mid_body_is_refused_and_nothing_written`,
  `test_a_body_cut_short_of_its_length_is_refused_and_nothing_written`;
- the fetch not written, not recorded or not said —
  `test_every_source_is_written_checked_and_recorded`;
- a good file fetched again for nothing —
  `test_a_source_already_there_and_good_is_not_fetched_again`.
"""

from __future__ import annotations

import hashlib
import io
import json
import socket
import socketserver
import struct
import threading
import time
import zipfile
from collections.abc import Iterator
from pathlib import Path

import pytest
from scripts import fetch_map_sources as fetching

GOOD_PBF = b"\x00\x00\x00\x0d\x0a\x09OSMHeader" + b"\x00" * 200
LAKES = b"lake centrelines, a synthetic stand-in" * 100
EARTH = b"natural earth, a synthetic stand-in" * 100
HTML = b"<!DOCTYPE html><html><body>Geofabrik Download Server</body></html>"


def _zip(members: dict[str, bytes]) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as made:
        for name, data in members.items():
            made.writestr(name, data)
    return buffer.getvalue()


WATER = _zip({f"water-polygons-split-3857/water_polygons.{x}": b"synthetic" for x in
              ("shp", "shx", "dbf", "prj", "cpg")})  # fmt: skip
WATER_NO_SHP = _zip({f"water-polygons-split-3857/water_polygons.{x}": b"synthetic" for x in
                     ("shx", "dbf", "prj")})  # fmt: skip


class _Server:
    """Each path answers as written in `routes`: `("ok", body)`, `("html", body)` with a 200,
    `("reset", body)` closing with an RST half way through, `("short", body)` closing cleanly half
    way through a longer Content-Length."""

    def __init__(self) -> None:
        self.routes: dict[str, tuple[str, bytes]] = {}
        self.asked: list[str] = []
        routes, asked = self.routes, self.asked

        class Handler(socketserver.BaseRequestHandler):
            def handle(self) -> None:
                head = b""
                while b"\r\n\r\n" not in head:
                    got = self.request.recv(4096)
                    if not got:
                        return
                    head += got
                path = head.split(b" ", 2)[1].decode()
                asked.append(path)
                how, body = routes.get(path, ("missing", b""))
                if how == "missing":
                    self.request.sendall(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n")
                    return
                kind = b"text/html" if how == "html" else b"application/octet-stream"
                self.request.sendall(
                    b"HTTP/1.1 200 OK\r\nContent-Type: " + kind + b"\r\nContent-Length: "
                    + str(len(body)).encode() + b"\r\nConnection: close\r\n\r\n"
                )  # fmt: skip
                if how in ("ok", "html"):
                    self.request.sendall(body)
                    return
                self.request.sendall(body[: len(body) // 2])
                if how == "reset":
                    # The half sent is let leave the server's buffer first: a zero-linger close
                    # with data still in it left the client waiting out its read timeout, with no
                    # reset seen, in 11 to 13 of 20 tries on macOS (B-izi's probe, 10 December);
                    # 0.2 s first gave the reset 20 times in 20.
                    time.sleep(0.2)
                    self.request.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER,
                                            struct.pack("ii", 1, 0))  # fmt: skip
                self.request.close()

        self._server = socketserver.ThreadingTCPServer(("127.0.0.1", 0), Handler)
        self._server.daemon_threads = True
        self.base = f"http://127.0.0.1:{self._server.server_address[1]}"
        threading.Thread(target=self._server.serve_forever, daemon=True).start()

    def close(self) -> None:
        self._server.shutdown()
        self._server.server_close()


@pytest.fixture
def server() -> Iterator[_Server]:
    running = _Server()
    yield running
    running.close()


def _tables(server: _Server, **override: tuple[str, bytes]) -> tuple[dict, dict]:
    served = {
        "/berkshire-latest.osm.pbf": ("ok", GOOD_PBF),
        "/lake_centerline.shp.zip": ("ok", LAKES),
        "/natural_earth_vector.sqlite.zip": ("ok", EARTH),
        "/water-polygons-split-3857.zip": ("ok", WATER),
    }
    for path, answer in override.items():
        served[path] = answer
    server.routes.update(served)
    sources = {
        "lake_centerline": {"url": f"{server.base}/lake_centerline.shp.zip",
                            "sha256": hashlib.sha256(LAKES).hexdigest(),
                            "file": "lake_centerline.shp.zip", "check": "sha256",
                            "register": "M10", "argument": "lake_centerlines"},
        "natural_earth": {"url": f"{server.base}/natural_earth_vector.sqlite.zip",
                          "sha256": hashlib.sha256(EARTH).hexdigest(),
                          "file": "natural_earth_vector.sqlite.zip", "check": "sha256",
                          "register": "M11", "argument": "natural_earth"},
        "water_polygons": {"url": f"{server.base}/water-polygons-split-3857.zip",
                           "sha256": "0" * 64, "file": "water-polygons-split-3857.zip",
                           "check": "shape", "register": "M12", "argument": "water_polygons"},
    }  # fmt: skip
    regions = {"berkshire": f"{server.base}/berkshire-latest.osm.pbf"}
    return sources, regions


@pytest.fixture
def band(monkeypatch: pytest.MonkeyPatch) -> None:
    """The synthetic water polygons are a few hundred bytes: the band around them, for the cases
    that are not about the band."""
    monkeypatch.setattr(fetching, "WATER_POLYGONS_BYTES", (100, 10_000))


def _fetch(tmp_path: Path, sources: dict, regions: dict, said: list[str] | None = None) -> Path:
    return fetching.fetch_sources(
        "berkshire", tmp_path / "tiles", sources=sources, regions=regions,
        say=(said if said is not None else []).append,
    )  # fmt: skip


def _nothing_written(tmp_path: Path) -> None:
    tiles = tmp_path / "tiles"
    if not tiles.exists():
        return
    left = sorted(p.relative_to(tiles).as_posix() for p in tiles.rglob("*"))
    assert left == [], f"something was written: {left}"


def test_every_source_is_written_checked_and_recorded(
    tmp_path: Path, server: _Server, band: None
) -> None:
    said: list[str] = []
    lock = _fetch(tmp_path, *_tables(server), said=said)
    sources = tmp_path / "tiles" / "sources"
    assert (sources / "lake_centerline.shp.zip").read_bytes() == LAKES
    assert (sources / "natural_earth_vector.sqlite.zip").read_bytes() == EARTH
    assert (sources / "water-polygons-split-3857.zip").read_bytes() == WATER
    assert (sources / "extracts" / "berkshire.osm.pbf").read_bytes() == GOOD_PBF
    recorded = json.loads(lock.read_text(encoding="utf-8"))
    water = hashlib.sha256(WATER).hexdigest()
    assert recorded["water_polygons"]["sha256"] == water
    assert recorded["water_polygons"]["bytes"] == len(WATER)
    assert recorded["lake_centerline"]["sha256"] == hashlib.sha256(LAKES).hexdigest()
    assert recorded["extract:berkshire"]["sha256"] == hashlib.sha256(GOOD_PBF).hexdigest()
    assert any(water in line and "M12" in line for line in said), said


def test_a_source_already_there_and_good_is_not_fetched_again(
    tmp_path: Path, server: _Server, band: None
) -> None:
    _fetch(tmp_path, *_tables(server))
    server.asked.clear()
    _fetch(tmp_path, *_tables(server))
    assert server.asked == []


def test_a_source_whose_hash_is_not_the_pin_is_refused_and_nothing_written(
    tmp_path: Path, server: _Server, band: None
) -> None:
    tables = _tables(server, **{"/natural_earth_vector.sqlite.zip": ("ok", b"another file")})
    with pytest.raises(fetching.SourceRefused, match="natural_earth.*M11.*SHA-256"):
        _fetch(tmp_path, *tables)
    # The extract and M10 before it were good, and are not written either: all or nothing.
    _nothing_written(tmp_path)


def test_an_html_page_saved_as_a_zip_is_refused_and_nothing_written(
    tmp_path: Path, server: _Server, band: None
) -> None:
    tables = _tables(server, **{"/water-polygons-split-3857.zip": ("html", HTML)})
    # Fetched first, so nothing at all is written before it: no other source, no lock.
    tables[0].pop("lake_centerline"), tables[0].pop("natural_earth")
    with pytest.raises(fetching.SourceRefused, match="not a zip"):
        _fetch(tmp_path, *tables)
    _nothing_written(tmp_path)


def test_an_html_page_saved_as_the_extract_is_refused_and_nothing_written(
    tmp_path: Path, server: _Server, band: None
) -> None:
    tables = _tables(server, **{"/berkshire-latest.osm.pbf": ("html", HTML)})
    with pytest.raises(fetching.SourceRefused, match="did not return an OSM PBF"):
        _fetch(tmp_path, *tables)
    _nothing_written(tmp_path)


def test_a_water_polygons_zip_without_its_shp_is_refused(
    tmp_path: Path, server: _Server, band: None
) -> None:
    tables = _tables(server, **{"/water-polygons-split-3857.zip": ("ok", WATER_NO_SHP)})
    tables[0].pop("lake_centerline"), tables[0].pop("natural_earth")
    with pytest.raises(fetching.SourceRefused, match=r"water_polygons\.shp"):
        _fetch(tmp_path, *tables)
    _nothing_written(tmp_path)


def test_a_water_polygons_zip_far_outside_its_size_band_is_refused(
    tmp_path: Path, server: _Server
) -> None:
    """The real band: a zip of the right shape but a few hundred bytes is not the real file."""
    tables = _tables(server)
    tables[0].pop("lake_centerline"), tables[0].pop("natural_earth")
    with pytest.raises(fetching.SourceRefused, match="size"):
        _fetch(tmp_path, *tables)
    _nothing_written(tmp_path)


def test_a_reset_mid_body_is_refused_and_nothing_written(
    tmp_path: Path, server: _Server, band: None
) -> None:
    tables = _tables(server, **{"/berkshire-latest.osm.pbf": ("reset", GOOD_PBF * 2000)})
    with pytest.raises(fetching.SourceBrokeOff):
        _fetch(tmp_path, *tables)
    _nothing_written(tmp_path)


def test_a_body_cut_short_of_its_length_is_refused_and_nothing_written(
    tmp_path: Path, server: _Server, band: None
) -> None:
    tables = _tables(server, **{"/berkshire-latest.osm.pbf": ("short", GOOD_PBF * 2000)})
    with pytest.raises(fetching.SourceBrokeOff):
        _fetch(tmp_path, *tables)
    _nothing_written(tmp_path)


@pytest.mark.parametrize(
    ("override", "code"),
    [
        ({"/natural_earth_vector.sqlite.zip": ("ok", b"another file")}, 1),
        ({"/berkshire-latest.osm.pbf": ("reset", GOOD_PBF * 2000)}, 3),
    ],
)
def test_the_command_line_says_each_refusal_by_its_exit_code(
    tmp_path: Path,
    server: _Server,
    band: None,
    monkeypatch: pytest.MonkeyPatch,
    override: dict[str, tuple[str, bytes]],
    code: int,
) -> None:
    sources, regions = _tables(server, **override)
    monkeypatch.setattr(fetching, "PLANETILER_SOURCES", sources)
    monkeypatch.setattr(fetching, "GEOFABRIK_REGIONS", regions)
    args = ["--tiles-root", str(tmp_path / "tiles"), "--region", "berkshire"]
    assert fetching.main(args) == code


def test_an_unknown_region_is_refused_by_name_and_nothing_fetched(
    tmp_path: Path, server: _Server
) -> None:
    sources, regions = _tables(server)
    with pytest.raises(fetching.SourceRefused, match="atlantis"):
        fetching.fetch_sources("atlantis", tmp_path / "tiles", sources=sources, regions=regions,
                               say=lambda _: None)  # fmt: skip
    assert server.asked == []


def test_the_fetch_runs_as_the_command_line_runs_it_with_no_test_path() -> None:
    """`ospreyflow map build` runs `<checkout>/.venv/bin/python -m scripts.fetch_map_sources` from
    the checkout (`cli/ospreyflow/main.py`), with none of pytest's `pythonpath`. The fetch must
    import there: found in the first live fetch (10 December), where it died importing `schemas`
    through the build script, while every case above passed with pytest's path."""
    import os
    import subprocess
    import sys

    core = Path(fetching.__file__).resolve().parents[1]
    env = {k: v for k, v in os.environ.items() if k != "PYTHONPATH"}
    ran = subprocess.run([sys.executable, "-I", "-c",
                          "import runpy, sys; sys.path.insert(0, '.'); sys.argv = "
                          "['fetch_map_sources', '--help']; "
                          "runpy.run_module('scripts.fetch_map_sources', run_name='__main__')"],
                         cwd=core, env=env, capture_output=True, text=True, timeout=60)  # fmt: skip
    assert ran.returncode == 0, ran.stderr[-600:]
    assert "--tiles-root" in ran.stdout
