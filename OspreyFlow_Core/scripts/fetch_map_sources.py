"""The basemap's sources, fetched and checked on the deployment's machine (item 1b of the 0.7.5 UX
phase, the owner's ruling R218): the region's Geofabrik extract and planetiler's three auxiliary
sources (the licence register's M10 to M12), into the tiles folder's `sources/`, where the
Conduit's build reads them. **The Conduit never downloads them**: in lite it is on the internal
network only, and the ruling keeps it so (`services/api/map_admin.py`'s `build_basemap`, which
refuses a missing file in words, and `scripts.build_local_basemap.run_planetiler`, which runs
planetiler with its downloads off). `ospreyflow map build` runs this before it asks the Conduit.

    python -m scripts.fetch_map_sources --tiles-root <dir> --region <region>

Each file is checked as the register records it, before anything is written:
- the extract by `_assert_is_osm_pbf` (Geofabrik answers a path it no longer serves with a 200 and
  its home page; the extract is rebuilt daily, so it has no pin);
- M10 and M11 by their pin, the SHA-256 (`PLANETILER_SOURCES[...]["check"] == "sha256"`);
- M12 by what it is (`"shape"`): it is republished upstream every few days, so a fixed hash would
  refuse every fetch after the next one. A zip holding `WATER_POLYGONS_MEMBERS`, within
  `WATER_POLYGONS_BYTES` (the conductor's 15:27 answer, option 1).

All of them are downloaded into a staging folder, checked there, and only then moved into place
together: one refused leaves nothing written. A file already in place that passes its check is not
fetched again (the extract too: a re-run of the build does not fetch 2 GB again). The SHA-256 and
size of each file in place are recorded in `sources/sources.lock.json` and said, M12's above all,
since its pin cannot say which copy a deployment built from.

Exit code: 0 in place, 1 refused (not the file the register records, or an unknown region), 2 not
reached, not answering or too slow, 3 broke off before it was whole. Nothing is written but on 0.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import sys
import urllib.error
import zipfile
from collections.abc import Callable, Mapping
from functools import partial
from pathlib import Path

from scripts import pinned_download
from scripts.build_local_basemap import (
    GEOFABRIK_REGIONS,
    PLANETILER_SOURCES,
    SOURCES_FOLDER,
    NotAnOsmExtractError,
    _assert_is_osm_pbf,
    extract_in,
)
from scripts.pinned_download import DownloadBrokeOff, DownloadTooSlow

#: What M12's zip must hold: the shapefile planetiler's OpenMapTiles profile reads
#: (`water_polygons.shp` and the files a shapefile is not readable without).
WATER_POLYGONS_MEMBERS = tuple(
    f"water-polygons-split-3857/water_polygons.{part}" for part in ("shp", "shx", "dbf", "prj")
)
#: M12's size band, in bytes: 300 MB to 3 GB. **The register records no size for M12**, so this is
#: not read from it: the file was about 0.9 GB when last seen (recalled, not measured here), and the
#: band leaves generous room either way for its growth with OpenStreetMap's coastline. The first
#: real fetch records the true size in `sources.lock.json`; the band is to be checked against it.
WATER_POLYGONS_BYTES = (300 * 1024**2, 3 * 1024**3)
#: Where each fetch's hashes are recorded, in the sources folder.
LOCK_FILE = "sources.lock.json"
#: The staging folder, inside the tiles folder (so the move into place is a rename).
STAGING = ".sources-fetching"


class SourceRefused(Exception):
    """A file is not the one the register records; nothing was written."""


class SourceBrokeOff(Exception):
    """A download ended before it was whole; nothing was written."""


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def check_source(name: str, spec: Mapping[str, str], path: Path) -> str:
    """`path` is the source the register records, or `SourceRefused` in words. Returns its
    SHA-256."""
    actual = _sha256(path)
    shown = f"{name} ({spec['register']}, {spec['url']})"
    if spec["check"] == "sha256":
        if actual != spec["sha256"]:
            raise SourceRefused(
                f"{shown} is not the file the licence register pins: its SHA-256 is {actual}, "
                f"not {spec['sha256']}"
            )
        return actual
    if spec["check"] != "shape":
        raise SourceRefused(f"{shown} names a check this fetch does not know: {spec['check']}")
    if not zipfile.is_zipfile(path):
        with path.open("rb") as handle:
            start = handle.read(16)
        raise SourceRefused(f"{shown} is not a zip (it begins {start!r}); an error page, perhaps")
    with zipfile.ZipFile(path) as held:
        names = set(held.namelist())
    missing = [m for m in WATER_POLYGONS_MEMBERS if m not in names]
    if missing:
        raise SourceRefused(f"{shown} is a zip without {', '.join(missing)}")
    size = path.stat().st_size
    low, high = WATER_POLYGONS_BYTES
    if not low <= size <= high:
        raise SourceRefused(
            f"{shown} is {size} bytes, outside the size the real file has ({low} to {high} bytes)"
        )
    return actual


def check_extract(region: str, url: str, path: Path) -> str:
    """`path` is an OSM PBF (`_assert_is_osm_pbf`), or `SourceRefused`. Returns its SHA-256."""
    with path.open("rb") as handle:
        head = handle.read(64)
    try:
        _assert_is_osm_pbf(head, region=region, url=url)
    except NotAnOsmExtractError as not_one:
        raise SourceRefused(str(not_one)) from not_one
    return _sha256(path)


def _download(url: str, target: Path, fetch: Callable[[str, Path], Path]) -> None:
    try:
        fetch(url, target)
    except DownloadBrokeOff as broke:
        raise SourceBrokeOff(f"{url}: {broke}") from broke
    except ConnectionError as reset:  # a reset mid-body is a download that broke off, not a refusal
        raise SourceBrokeOff(f"{url}: the connection was reset ({reset})") from reset


def fetch_sources(
    region: str,
    tiles_root: Path,
    *,
    sources: Mapping[str, Mapping[str, str]] = PLANETILER_SOURCES,
    regions: Mapping[str, str] = GEOFABRIK_REGIONS,
    fetch: Callable[[str, Path], Path] = pinned_download.fetch,
    say: Callable[[str], None] = print,
    with_extract: bool = True,
) -> Path:
    """The region's extract (unless `with_extract` is false) and planetiler's sources, in place
    under `<tiles_root>/sources/`, each checked; returns the lock file. A refusal or a broken
    download writes nothing, and leaves no folder it made."""
    if with_extract and region not in regions:
        raise SourceRefused(
            f"{region!r} is not a region the map can be built for. Known regions: "
            f"{', '.join(sorted(regions))}."
        )
    folder = tiles_root / SOURCES_FOLDER
    wanted: list[tuple[str, str, Path, Callable[[Path], str], str]] = []
    if with_extract:
        url = regions[region]
        wanted.append((f"extract:{region}", url, extract_in(folder, region),
                       partial(check_extract, region, url), f"the {region} extract"))  # fmt: skip
    for name, spec in sources.items():
        wanted.append((name, spec["url"], folder / spec["file"], partial(check_source, name, spec),
                       f"{name} ({spec['register']})"))  # fmt: skip

    made = [f for f in (tiles_root, folder, folder / "extracts") if not f.exists()]
    staging = tiles_root / STAGING
    recorded: dict[str, dict[str, object]] = {}
    placed: list[tuple[Path, Path]] = []
    try:
        for key, url, target, check, shown in wanted:
            if target.is_file():
                try:
                    recorded[key] = {"url": url, "sha256": check(target),
                                     "bytes": target.stat().st_size, "kept": True}  # fmt: skip
                    continue
                except SourceRefused as stale:
                    say(f"{shown} in place is not right ({stale}); it is fetched again.")
            staging.mkdir(parents=True, exist_ok=True)
            staged = staging / target.name
            say(f"Downloading {shown} from {url} ...")
            _download(url, staged, fetch)
            recorded[key] = {"url": url, "sha256": check(staged), "bytes": staged.stat().st_size}
            placed.append((staged, target))
        for staged, target in placed:  # every one checked: now all of them, together
            target.parent.mkdir(parents=True, exist_ok=True)
            staged.replace(target)
    except BaseException:
        shutil.rmtree(staging, ignore_errors=True)
        for made_folder in reversed(made):
            try:
                made_folder.rmdir()
            except OSError:
                pass
        raise
    shutil.rmtree(staging, ignore_errors=True)
    lock = folder / LOCK_FILE
    previous = json.loads(lock.read_text(encoding="utf-8")) if lock.is_file() else {}
    lock.write_text(json.dumps({**previous, **recorded}, indent=2, sort_keys=True) + "\n",
                    encoding="utf-8")  # fmt: skip
    for key, entry in recorded.items():
        how = "kept" if entry.get("kept") else "fetched"
        spec = sources.get(key, {})
        register = f" {spec['register']}" if spec else ""
        checked = {"sha256": "its pin", "shape": "its shape and size; no fixed pin"}.get(
            spec.get("check", ""), "the PBF check"
        )
        say(f"{key}{register}: {how}, {entry['bytes']} bytes, sha256 {entry['sha256']} "
            f"(checked by {checked}).")  # fmt: skip
    return lock


def fetch_planetiler_sources(folder: Path, *, say: Callable[[str], None] = print) -> Path:
    """planetiler's three sources alone, into `folder` (the host's own build from a checkout, which
    fetches its extract itself)."""
    if folder.name != SOURCES_FOLDER:
        raise ValueError(f"{folder} is not a {SOURCES_FOLDER} folder")
    return fetch_sources("", folder.parent, say=say, with_extract=False)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--tiles-root", type=Path, required=True,
                        help="the deployment's tiles folder")  # fmt: skip
    parser.add_argument("--region", required=True, help="a named region (berkshire, rutland, …)")
    args = parser.parse_args(argv)
    try:
        fetch_sources(args.region, args.tiles_root, sources=PLANETILER_SOURCES,
                      regions=GEOFABRIK_REGIONS)  # fmt: skip
    except SourceRefused as refused:
        print(f"refused: {refused}. Nothing was written.", file=sys.stderr)
        return 1
    except SourceBrokeOff as broke:
        print(f"the download broke off before it was whole: {broke}. Nothing was written.",
              file=sys.stderr)  # fmt: skip
        return 3
    except DownloadTooSlow as slow:
        print(f"a source was too slow to download: {slow}. Nothing was written.", file=sys.stderr)
        return 2
    except urllib.error.URLError as unreachable:
        print(f"a source could not be reached ({unreachable.reason}). Nothing was written.",
              file=sys.stderr)  # fmt: skip
        return 2
    except TimeoutError:
        print(f"a source did not answer within {pinned_download.DOWNLOAD_TIMEOUT_SECONDS} seconds. "
              "Nothing was written.", file=sys.stderr)  # fmt: skip
        return 2
    except OSError as failed:
        print(f"a source could not be fetched or written ({failed}). Nothing was written.",
              file=sys.stderr)  # fmt: skip
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
