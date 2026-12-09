"""The install's two pinned downloads (R207), as the network can actually behave.

The review of 246b75b2a, S2 and S7. Each case runs a script's own `main` against a real HTTP server
on the loopback, so the bytes go through the same `urllib` path a deployment's install takes (rule
15: a stand-in that cannot refuse proves nothing about refusals).

Which test fails if it is broken (rule 12):

- the fonts' download waits for ever on a server that never answers (no timeout):
  `test_the_fonts_give_up_on_a_server_that_never_answers`;
- a download that trickles is waited on for ever, read by read (no overall limit):
  `test_a_trickling_download_is_given_up_on_in_words`;
- a download that ends short is reported as a checksum refusal (exit 1):
  `test_a_download_that_breaks_off_is_its_own_exit_and_words`;
- a copy that fails after the hash check leaves a `.part` or empty folders:
  `test_a_failed_copy_leaves_nothing_behind_*`, and
  `test_a_failed_copy_into_a_tiles_folder_that_was_there_leaves_it_as_it_was`.
"""

from __future__ import annotations

import errno
import hashlib
import http.server
import shutil
import threading
import time
import zipfile
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from pathlib import Path

import pytest
from scripts import fetch_basemap_glyphs as glyphs
from scripts import fetch_planetiler as planetiler
from scripts import pinned_download

Behaviour = Callable[[http.server.BaseHTTPRequestHandler], None]


@contextmanager
def _serving(behaviour: Behaviour) -> Iterator[str]:
    """A one-route HTTP server on the loopback answering every GET with `behaviour`; its URL."""

    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self) -> None:  # noqa: N802
            try:
                behaviour(self)
            except (BrokenPipeError, ConnectionResetError):
                pass

        def log_message(self, *_args: object) -> None:
            return None

    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    server.daemon_threads = True
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{server.server_address[1]}/release"
    finally:
        server.shutdown()
        server.server_close()


def _never_answers(handler: http.server.BaseHTTPRequestHandler) -> None:
    time.sleep(30)


def _trickles(handler: http.server.BaseHTTPRequestHandler) -> None:
    """A whole length promised, then a byte every tenth of a second: each read is answered well
    inside any per-read timeout."""
    handler.send_response(200)
    handler.send_header("Content-Length", "100000")
    handler.end_headers()
    for _ in range(100000):
        handler.wfile.write(b"x")
        handler.wfile.flush()
        time.sleep(0.1)


def _breaks_off(handler: http.server.BaseHTTPRequestHandler) -> None:
    """5000 bytes promised and 10 sent, then the connection closed: what a dropped link gives
    `urllib`, which does not raise for it."""
    handler.send_response(200)
    handler.send_header("Content-Length", "5000")
    handler.end_headers()
    handler.wfile.write(b"0123456789")
    handler.wfile.flush()
    handler.close_connection = True


def _main_within(run: Callable[[], int], seconds: float) -> int | None:
    """`run()`'s exit code, or None if it is still running after `seconds` (the red of a download
    that waits for ever)."""
    outcome: dict[str, int] = {}
    worker = threading.Thread(target=lambda: outcome.setdefault("code", run()), daemon=True)
    worker.start()
    worker.join(timeout=seconds)
    return outcome.get("code")


def _run_main(script: object, tiles: Path) -> Callable[[], int]:
    return lambda: script.main(["--tiles-root", str(tiles)])  # type: ignore[attr-defined,no-any-return]


SCRIPTS = [
    pytest.param(glyphs, "RELEASE_URL", id="fonts"),
    pytest.param(planetiler, "JAR_URL", id="planetiler"),
]


def test_the_fonts_give_up_on_a_server_that_never_answers(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """S2: the fonts' download waits as long as planetiler's for an answer, and then says it could
    not be reached (exit 2)."""
    monkeypatch.setattr(pinned_download, "DOWNLOAD_TIMEOUT_SECONDS", 1)
    with _serving(_never_answers) as url:
        monkeypatch.setattr(glyphs, "RELEASE_URL", url)
        code = _main_within(_run_main(glyphs, tmp_path / "tiles"), 10)
    assert code == 2, "the fonts' download waited on past any timeout"
    assert "could not be reached" in capsys.readouterr().err
    assert not (tmp_path / "tiles").exists()


@pytest.mark.parametrize(("script", "url_name"), SCRIPTS)
def test_a_trickling_download_is_given_up_on_in_words(
    script: object,
    url_name: str,
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
) -> None:
    """S2: a download that never stops answering but never ends is given up on at the overall
    limit, said as too slow (exit 2, which the install says and goes on from, as for a server it
    cannot reach), with nothing written."""
    monkeypatch.setattr(pinned_download, "DOWNLOAD_LIMIT_SECONDS", 1)
    with _serving(_trickles) as url:
        monkeypatch.setattr(script, url_name, url)
        code = _main_within(_run_main(script, tmp_path / "tiles"), 10)
    assert code == 2, "a trickling download was waited on past the limit"
    assert "too slow" in capsys.readouterr().err
    assert not (tmp_path / "tiles").exists()


@pytest.mark.parametrize(("script", "url_name"), SCRIPTS)
def test_a_download_that_breaks_off_is_its_own_exit_and_words(
    script: object,
    url_name: str,
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
) -> None:
    """S7: a download that ends before its whole length is not "the release this version pins (its
    checksum differs)": it broke off, exit 3, said so, and nothing is written."""
    with _serving(_breaks_off) as url:
        monkeypatch.setattr(script, url_name, url)
        code = _main_within(_run_main(script, tmp_path / "tiles"), 20)
    err = capsys.readouterr().err
    assert code == 3, err
    assert "broke off" in err and "10 of 5000 bytes" in err
    assert "checksum" not in err and "refused" not in err
    assert not (tmp_path / "tiles").exists()


def _disk_full_after(writes: int, real: Callable[..., object]) -> Callable[..., object]:
    """A write that fails as a full disk does (ENOSPC), after `writes` writes went through."""
    count = {"n": 0}

    def write(self: Path, data: bytes) -> int:
        count["n"] += 1
        if count["n"] > writes:
            raise OSError(errno.ENOSPC, "No space left on device")
        return real(self, data)  # type: ignore[return-value]

    return write


def _left(tiles: Path) -> list[str]:
    return sorted(str(p.relative_to(tiles.parent)) for p in tiles.rglob("*"))


def test_a_failed_copy_leaves_nothing_behind_planetiler(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """S7: a jar that passed its hash check and then could not be copied (a full disk part way)
    leaves no `.part` and no folders the install made: the tiles folder is as it was."""
    jar = tmp_path / "planetiler.jar"
    jar.write_bytes(b"jar" * 1000)
    tiles = tmp_path / "tiles"

    def copy_half(src: Path, dst: Path) -> None:
        Path(dst).write_bytes(Path(src).read_bytes()[:100])
        raise OSError(errno.ENOSPC, "No space left on device")

    monkeypatch.setattr(planetiler.shutil, "copyfile", copy_half)
    digest = hashlib.sha256(jar.read_bytes()).hexdigest()
    with pytest.raises(OSError):
        planetiler.install_jar(jar, tiles, expected_sha256=digest)
    assert not tiles.exists(), _left(tiles)


def test_a_failed_copy_leaves_nothing_behind_fonts(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """S7: a release that passed its hash check and then could not be written leaves no staging
    folder, no `fonts/` and no tiles folder the install made."""
    archive = tmp_path / "release.zip"
    with zipfile.ZipFile(archive, "w") as zf:
        for font in glyphs.STYLE_FONTS:
            for start in range(0, 2560, 256):
                zf.writestr(f"{font}/{start}-{start + 255}.pbf", b"pbf")
    tiles = tmp_path / "tiles"
    digest = hashlib.sha256(archive.read_bytes()).hexdigest()
    monkeypatch.setattr(Path, "write_bytes", _disk_full_after(3, Path.write_bytes))
    with pytest.raises(OSError):
        glyphs.install_glyphs(archive, tiles, expected_sha256=digest)
    assert not tiles.exists(), _left(tiles)


def test_a_failed_copy_into_a_tiles_folder_that_was_there_leaves_it_as_it_was(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """S7: where the tiles folder was already there (a basemap in it), a failed copy takes away only
    what it made."""
    tiles = tmp_path / "tiles"
    tiles.mkdir()
    (tiles / "basemap.pmtiles").write_bytes(b"map")
    jar = tmp_path / "planetiler.jar"
    jar.write_bytes(b"jar")

    def copy_fails(src: Path, dst: Path) -> None:
        Path(dst).write_bytes(b"j")
        raise OSError(errno.ENOSPC, "No space left on device")

    monkeypatch.setattr(planetiler.shutil, "copyfile", copy_fails)
    with pytest.raises(OSError):
        planetiler.install_jar(jar, tiles, expected_sha256=hashlib.sha256(b"jar").hexdigest())
    assert sorted(p.name for p in tiles.iterdir()) == ["basemap.pmtiles"]
    shutil.rmtree(tiles)
