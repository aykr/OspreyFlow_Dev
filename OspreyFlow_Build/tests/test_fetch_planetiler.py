"""`scripts.fetch_planetiler` (R207): the install downloads planetiler v0.10.2 into the tiles
folder, checks its SHA-256 against the licence register's M9 pin, and refuses a jar whose hash
differs, writing nothing. Never in an image. CI never reaches the network, so the download is
injected out, as `test_fetch_basemap_glyphs.py` does.

What a mistake would do, and the case that catches it:
- a jar that is not the pinned release kept — `test_a_jar_whose_hash_differs_is_refused_and_nothing_is_written`;
- the good jar not where `map build` reads it — `test_the_pinned_jar_is_placed_where_the_conduit_reads_it`;
- the owner's own jar overwritten — `test_a_jar_already_in_place_is_left_alone`;
- the pin drifting from the register's or the build's — `test_the_pin_is_the_registers_and_the_builds`.
"""

from __future__ import annotations

import hashlib
import re
import urllib.error
from pathlib import Path

import pytest

from scripts import fetch_planetiler as script

JAR = b"PK\x03\x04 a stand-in for planetiler.jar"


def _jar(tmp_path: Path, body: bytes = JAR) -> Path:
    path = tmp_path / "downloaded.jar"
    path.write_bytes(body)
    return path


def test_the_pinned_jar_is_placed_where_the_conduit_reads_it(tmp_path: Path) -> None:
    digest = hashlib.sha256(JAR).hexdigest()
    placed = script.install_jar(_jar(tmp_path), tmp_path / "tiles", expected_sha256=digest)
    assert placed == tmp_path / "tiles" / "planetiler" / "planetiler.jar"
    assert placed.read_bytes() == JAR


def test_a_jar_whose_hash_differs_is_refused_and_nothing_is_written(tmp_path: Path) -> None:
    with pytest.raises(script.PlanetilerFetchError, match="checksum"):
        script.install_jar(_jar(tmp_path, b"another file"), tmp_path / "tiles")
    assert not (tmp_path / "tiles").exists()


def test_a_jar_already_in_place_is_left_alone(tmp_path: Path) -> None:
    ours = tmp_path / "tiles" / "planetiler" / "planetiler.jar"
    ours.parent.mkdir(parents=True)
    ours.write_bytes(b"the owner's own jar")
    called: list[Path] = []
    assert script.main(["--tiles-root", str(tmp_path / "tiles")], download=called.append) == 0
    assert called == [] and ours.read_bytes() == b"the owner's own jar"


def test_main_downloads_checks_and_places_the_jar(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(script, "JAR_SHA256", hashlib.sha256(JAR).hexdigest())
    assert script.main(["--tiles-root", str(tmp_path / "tiles")], download=lambda d: _jar(d)) == 0
    assert (tmp_path / "tiles" / "planetiler" / "planetiler.jar").read_bytes() == JAR
    assert "planetiler" in capsys.readouterr().out


def test_main_exits_1_on_a_bad_hash_and_2_when_unreachable(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    tiles = ["--tiles-root", str(tmp_path / "tiles")]
    assert script.main(tiles, download=lambda d: _jar(d, b"not planetiler")) == 1
    assert "refused" in capsys.readouterr().err
    assert not (tmp_path / "tiles").exists()

    def unreachable(_directory: Path) -> Path:
        raise urllib.error.URLError("Name or service not known")

    assert script.main(tiles, download=unreachable) == 2
    assert "could not be reached" in capsys.readouterr().err
    assert not (tmp_path / "tiles").exists()


def test_the_pin_is_the_registers_and_the_builds() -> None:
    from scripts.build_local_basemap import PLANETILER_PIN

    register = (
        Path(__file__).resolve().parents[1] / "spec" / "LICENCE_REGISTER.yaml"
    ).read_text(encoding="utf-8")
    m9 = register[register.index("id: M9") :]
    pinned = re.search(r'pin: "(v[0-9.]+) sha256:([0-9a-f]{64})"', m9)
    assert pinned is not None
    assert (script.VERSION, script.JAR_SHA256) == (pinned[1], pinned[2])
    assert (script.VERSION, script.JAR_SHA256) == (
        PLANETILER_PIN["version"],
        PLANETILER_PIN["sha256"],
    )
    assert script.JAR_URL == (
        f"https://github.com/onthegomap/planetiler/releases/download/{script.VERSION}/planetiler.jar"
    )


def test_the_jar_goes_where_the_conduit_reads_it() -> None:
    from ospreyflow.maps import PLANETILER_JAR as host_side
    from services.api.map_admin import PLANETILER_JAR as conduit_side

    assert script.JAR_RELATIVE == host_side == Path(conduit_side)


def test_the_download_gives_up_on_a_network_that_never_answers(monkeypatch, tmp_path) -> None:  # type: ignore[no-untyped-def]
    """The coordinator's review of R207: a download that is reached and never answers must not hang the install. `download_jar` asks
    `urlopen` with a timeout, which turns that into an error the install says and goes past (exit 2). Red with no timeout given."""
    import urllib.request

    from scripts import fetch_planetiler

    asked: dict[str, object] = {}

    def opened(url: str, *args: object, **kwargs: object) -> object:
        asked.update(kwargs, url=url)
        raise TimeoutError("timed out")

    monkeypatch.setattr(urllib.request, "urlopen", opened)
    assert fetch_planetiler.main(["--tiles-root", str(tmp_path)]) == 2
    assert isinstance(asked.get("timeout"), (int, float)) and 0 < float(asked["timeout"]) <= 120  # type: ignore[arg-type]
    assert not (tmp_path / "planetiler").exists()
