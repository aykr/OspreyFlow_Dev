"""The basemap's sources: where each comes from and how it is told apart from something else (item
1b of the 0.7.5 UX phase, R218). Kept apart from `scripts.build_local_basemap`, and importing only
the standard library, because the host runs `scripts.fetch_map_sources` with the checkout's own
Python and none of the test path (`ospreyflow map build`; `cli/ospreyflow/main.py`), and the build
script imports the graph, the schemas and the ingest engine. `scripts.build_local_basemap` imports
every name here back, so its callers are unchanged.
"""

from __future__ import annotations

from pathlib import Path

#: A deliberately small, named set — the harness's own choices
#: ("Great Britain, a US state or region, or a custom bounding box",
#: `05_DEPLOYMENT.md` §2.2). Add an entry rather than guess a URL pattern:
#: Geofabrik's own directory structure is not perfectly regular across
#: regions, so a computed URL is exactly the kind of "plausible but wrong"
#: default `01_DOMAIN_MODEL.md` §7 warns against for CRS/date guessing.
#:
#: **`rutland` added 26 September 2026, and it is the entry a first run should use.** Stage 3a's
#: own residual asked for a real basemap built on a real machine, and the three regions below it
#: are all far too large for that to be a routine step: `great-britain` is ~1.9GB of PBF and tens
#: of minutes of planetiler. Rutland is England's smallest county — 1.9MB of PBF — so the whole
#: tier-1 pipeline (download, planetiler, gazetteer, register, verify) completes in minutes on a
#: laptop while exercising every stage against genuinely real OSM data, not a fixture.
#:
#: **Its URL is under `europe/united-kingdom/`, not `europe/great-britain/`** — confirmed live, not
#: assumed. Geofabrik has renamed that region: the top-level `great-britain-latest.osm.pbf` above
#: still resolves as a legacy alias (checked directly, 26 September 2026 — 206, octet-stream), but
#: the *sub*-extract path under `great-britain/` does not. It answers 302 to Geofabrik's own home
#: page, which `httpx`'s `follow_redirects=True` would have followed to a 200 carrying HTML, so
#: `download_extract` would have written an HTML error page to disk under a `.osm.pbf` name and
#: handed it to planetiler. That is exactly the "plausible but wrong" failure this dict exists to
#: prevent, and it is why the entry below is a checked URL rather than one composed from the
#: region name.
#:
#: **`berkshire` is the one to build for the demo, and `rutland` is the one to build to prove the
#: pipeline works.** They are not interchangeable, and choosing wrongly produces a failure that
#: looks exactly like a broken basemap: the HMP fixture's ten yards sit at roughly 51.5°N,
#: -0.6°E (`packages/demo_fixtures/hmp.py`), which is in Berkshire. Rutland is 130km north of
#: them. A Rutland basemap is a perfectly good PMTiles file that the Glass loads, reads and draws
#: nothing from, because the viewport — which `@sigma/layer-maplibre` centres on the graph's own
#: coordinates, not on the basemap's — is over an area the extract does not cover. Found
#: precisely that way on 26 September 2026: every other check passed (no "basemap not built"
#: alert, real ranged reads answered 206, attribution rendered) and the canvas was still empty.
#:
#: **So the rule this dict now encodes: the extract must cover the data you are going to look
#: at.** It is not "pick a small region"; it is "pick the smallest region that contains your
#: fixture", and they only coincide by luck.
GEOFABRIK_REGIONS: dict[str, str] = {
    "berkshire": (
        "https://download.geofabrik.de/europe/united-kingdom/england/berkshire-latest.osm.pbf"
    ),
    "rutland": (
        "https://download.geofabrik.de/europe/united-kingdom/england/rutland-latest.osm.pbf"
    ),
    "great-britain": "https://download.geofabrik.de/europe/great-britain-latest.osm.pbf",
    "california": "https://download.geofabrik.de/north-america/us/california-latest.osm.pbf",
    "texas": "https://download.geofabrik.de/north-america/us/texas-latest.osm.pbf",
}


class NotAnOsmExtractError(RuntimeError):
    """What came back down the wire was not an OSM PBF — see `_assert_is_osm_pbf`."""


#: The first bytes of every OSM PBF: a 4-byte big-endian `BlobHeader` length, then a protobuf
#: whose `type` field is the literal `OSMHeader`. Checking for that string in the first 64 bytes
#: is the cheapest real discrimination between a PBF and anything else; it is not a full format
#: parse and does not try to be.
_OSM_PBF_MAGIC = b"OSMHeader"


def _assert_is_osm_pbf(payload: bytes, *, region: str, url: str) -> None:
    """**Added 26 September 2026, after this exact failure happened for real.** `_http_get` sets
    `follow_redirects=True`, and Geofabrik answers an extract path it no longer serves with a 302
    to its own home page rather than a 404 — so `raise_for_status()` sees a 200 and hands back a
    page of HTML. Without this check `download_extract` wrote that HTML to disk under a
    `.osm.pbf` name and returned it as a success, and the failure surfaced minutes later inside
    planetiler as an unintelligible parse error naming neither the region nor the URL.

    A wrong answer that arrives with a 200 is the case `CLAUDE.md` rule 15 names: the remote
    dependency's own *refusal* did not look like a refusal, so nothing downstream could tell. The
    check belongs here, where the region and the URL are both still in hand to name."""
    if not payload.startswith(b"\x00\x00\x00") or _OSM_PBF_MAGIC not in payload[:64]:
        raise NotAnOsmExtractError(
            f"{url} did not return an OSM PBF for region {region!r} — got {len(payload)} bytes "
            f"beginning {payload[:16]!r}. Geofabrik answers a path it no longer serves with a "
            "redirect to its own home page, not a 404, so a 200 here does not mean the extract "
            "exists; check the URL in GEOFABRIK_REGIONS against Geofabrik's own current directory "
            "listing rather than assuming the region name still maps to the same path."
        )


#: The three auxiliary sources that release's OpenMapTiles profile needs beside the OSM extract
#: (the licence register's M10 to M12), with the SHA-256 of each file as read on 21 November 2026.
#:
#: **Fetched by `ospreyflow` on the host, never by the Conduit** (item 1b of the 0.7.5 UX phase,
#: the owner's ruling R218): in lite the Conduit is on the internal network only, so the host's
#: `scripts.fetch_map_sources` downloads each into the tiles folder's `sources/` and checks it
#: (`check`), and planetiler runs with its own downloads off, told each file by `--<argument>_path`.
#: `argument` and `file` are planetiler v0.10.2's own names, read from the pinned jar's classes
#: (`org.openmaptiles.OpenMapTilesMain`: `lake_centerlines` is plural there); `url` is the address
#: that jar's `com.onthegomap.planetiler.Main` passes (the register's `ships:`).
#:
#: `check`: `sha256`, the file's hash equals the pin (M10 and M11 have not changed since 2022);
#: `shape`, for M12 only, which is republished upstream every few days (its Last-Modified was 20
#: November 2026), so its hash is a snapshot no later download will match: it is checked by what it
#: is (`scripts.fetch_map_sources.WATER_POLYGONS_MEMBERS` and its size band), and the hash actually
#: fetched is recorded in the tiles folder (the conductor's 15:27 answer, option 1).
PLANETILER_SOURCES: dict[str, dict[str, str]] = {
    "lake_centerline": {
        "url": "https://github.com/acalcutt/osm-lakelines/releases/download/v12/lake_centerline.shp.zip",
        "sha256": "6c900507c88fc9f5b5a386f90fd0a42d0495e8755a03d075538fb9a6801a3192",
        "argument": "lake_centerlines",
        "file": "lake_centerline.shp.zip",
        "check": "sha256",
        "register": "M10",
    },
    "natural_earth": {
        "url": "https://naciscdn.org/naturalearth/packages/natural_earth_vector.sqlite.zip",
        "sha256": "375da61836d4779dffa8b87887bc4faa94dac77745ba0ee3914bd7cbedf40a02",
        "argument": "natural_earth",
        "file": "natural_earth_vector.sqlite.zip",
        "check": "sha256",
        "register": "M11",
    },
    "water_polygons": {
        "url": "https://osmdata.openstreetmap.de/download/water-polygons-split-3857.zip",
        "sha256": "6194ad9ae31741a5ce8db71635f5d41053329b236aa13bb4eece9d8e5aff2737",
        "argument": "water_polygons",
        "file": "water-polygons-split-3857.zip",
        "check": "shape",
        "register": "M12",
    },
}

#: Where the host puts what the build reads, under the deployment's tiles folder: the three sources
#: above, and each region's extract in `extracts/` (`extract_in`). The Conduit reads it read-only.
SOURCES_FOLDER = "sources"


def extract_in(sources_dir: Path, region: str) -> Path:
    """Where the host's fetch puts a region's OSM extract, and the Conduit's build reads it."""
    return sources_dir / "extracts" / f"{region}.osm.pbf"
