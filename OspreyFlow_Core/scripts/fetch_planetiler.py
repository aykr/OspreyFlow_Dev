"""The planetiler release the basemap build runs, fetched at install (R207) into the tiles folder,
where the Conduit's build reads it (`services/api/map_admin.py`, `PLANETILER_JAR`).

The licence register's M9 pins planetiler v0.10.2 by the SHA-256 of its jar. The install downloads
the release's own asset and **refuses a jar whose hash differs, writing nothing**. The jar is never
put in an image: the Conduit's image carries Java and no third-party jar (`PLANETILER_JAR`'s own
comment). A jar already in place is left alone: the owner's own (`ospreyflow map build
--planetiler-jar`) is kept, and a different release is warned about by the build, not refused.

    python -m scripts.fetch_planetiler --tiles-root <dir>

Exit code: 0 placed (or already there), 1 refused (the whole download arrived and is not the pinned
release), 2 the download could not be reached, did not answer, or was too slow (an offline or slow
install: fetch it later, or give the jar yourself), 3 the download broke off before it was whole.
Nothing is written but on 0 (`scripts.pinned_download`).
"""

from __future__ import annotations

import argparse
import hashlib
import shutil
import sys
import tempfile
import urllib.error
from collections.abc import Callable
from pathlib import Path

from scripts import pinned_download
from scripts.pinned_download import DownloadBrokeOff, DownloadTooSlow

#: The release, pinned as the register's M9 and `scripts.build_local_basemap.PLANETILER_PIN` pin it
#: (`tests/test_fetch_planetiler.py` holds the three equal).
VERSION = "v0.10.2"
JAR_SHA256 = "f310bd0413e2e4512b27f4046d418664e8e1d3bf31603c2a70e23de06c167e4d"
#: The release asset the register's `where_read` names (`planetiler.jar`, read 21 November 2026).
JAR_URL = f"https://github.com/onthegomap/planetiler/releases/download/{VERSION}/planetiler.jar"
#: How long the download waits for the network, at connecting and at each read: one that is reached
#: and never answers is given up on and said, so the install goes on (the coordinator's review). The
#: fonts' download waits the same (`scripts.pinned_download`, which also limits a whole download).
DOWNLOAD_TIMEOUT_SECONDS = pinned_download.DOWNLOAD_TIMEOUT_SECONDS
#: Where the Conduit's build reads it, under the tiles folder.
JAR_RELATIVE = Path("planetiler") / "planetiler.jar"


class PlanetilerFetchError(Exception):
    """The jar is not the pinned release; nothing was written."""


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def install_jar(jar: Path, tiles_root: Path, *, expected_sha256: str | None = None) -> Path:
    """`jar` into `<tiles_root>/planetiler/planetiler.jar`, its checksum checked first; a jar that
    is not the pinned release leaves nothing behind (not even the folders)."""
    if _sha256(jar) != (expected_sha256 or JAR_SHA256):
        raise PlanetilerFetchError(f"{jar.name}: checksum does not match the pinned {VERSION}")
    target = tiles_root / JAR_RELATIVE
    # The folders this makes, outermost first, so a copy that fails (a full disk) takes them away
    # again with its `.part`: the tiles folder is left as it was (the review of 246b75b2a, S7).
    made = [folder for folder in (tiles_root, target.parent) if not folder.exists()]
    staged = target.with_name(f".{target.name}.part")
    try:
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(jar, staged)
        staged.replace(target)
    except BaseException:
        staged.unlink(missing_ok=True)
        for folder in reversed(made):
            try:
                folder.rmdir()
            except OSError:
                pass
        raise
    return target


def download_jar(directory: Path) -> Path:
    """The pinned release's jar, downloaded into `directory`."""
    return pinned_download.fetch(JAR_URL, directory / "planetiler.jar")


def main(argv: list[str] | None = None, *, download: Callable[[Path], Path] = download_jar) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument(
        "--tiles-root",
        type=Path,
        required=True,
        help="the deployment's tiles folder (components.storage.tiles)",
    )
    args = parser.parse_args(argv)
    target = args.tiles_root / JAR_RELATIVE
    if target.is_file():
        print(f"planetiler is already in {target}; left as it is.")
        return 0
    try:
        with tempfile.TemporaryDirectory() as tmp:
            placed = install_jar(download(Path(tmp)), args.tiles_root)
    except PlanetilerFetchError as refused:
        print(f"refused: {refused}. Nothing was written.", file=sys.stderr)
        return 1
    except DownloadTooSlow as slow:
        print(f"planetiler was too slow to download: {slow}. Nothing was written.", file=sys.stderr)
        return 2
    except DownloadBrokeOff as broke:
        print(
            f"planetiler's download broke off before it was whole: {broke}. Nothing was written.",
            file=sys.stderr,
        )
        return 3
    except urllib.error.URLError as unreachable:
        print(f"planetiler could not be reached ({unreachable.reason}).", file=sys.stderr)
        return 2
    except TimeoutError:
        print(
            f"planetiler could not be reached (the server did not answer within "
            f"{pinned_download.DOWNLOAD_TIMEOUT_SECONDS} seconds).",
            file=sys.stderr,
        )
        return 2
    except OSError as failed:
        print(f"planetiler could not be fetched or written ({failed}).", file=sys.stderr)
        return 2
    print(f"planetiler {VERSION} is in {placed}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
