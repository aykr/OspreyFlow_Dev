"""The tier-1 "one-button local basemap build" — `spec/00_ARCHITECTURE.md`
§1.2 ("Tier 1 is the shipped default and it is complete. One button on the
harness's Geospatial screen downloads a Geofabrik extract, runs planetiler
to produce PMTiles, and loads the OSM-derived gazetteer") and
`spec/05_DEPLOYMENT.md` §2.2 ("Build local basemap").

There is no `osprey` CLI (`CLAUDE.md`'s own Conventions). This module is the
real functionality the eventual `osprey geo build` command wraps — a plain,
importable, directly-runnable script, the same correction already made for
`revert_load` in Phase 2. "With progress shown" here means a `progress`
callback each stage calls (default: `print`), since there is no progress
bar to draw it into yet.

**What is genuinely exercised in CI versus what cannot be.** `load_gazetteer`
need no external resource and is fully tested (`tests/test_build_local_basemap.py`)
against the synthetic OSM fixture the gazetteer connector's own tests already use.
`download_extract` and `run_planetiler` need a real network call and a real Java
process respectively — the standing rule that "CI never depends on a
third party's availability" means neither can run in CI, so both are
exercised only for their *argument-construction and error-handling* logic,
with the actual network/subprocess call injected out — the same shape
`test_websocket_auth.py` uses for a `WebSocket` it never really opens.
**Real planetiler CLI flags are unverified here** — this repo has no
network access to confirm them against the current release, and
`00_ARCHITECTURE.md` §1.2 already asks that OS Data Hub specifics be
"verified at implementation time rather than trusting this document"; the
same caution applies to planetiler's flag names below.

**`register_local_provider` moved to `scripts/geo_local_provider.py`** (26 September
2026, Stage 2 §6 part B) — that module's own docstring has the reason
(`harness/Dockerfile` doesn't copy `services/`/`adapters/` in, and this module's own
top-level imports both, which would make `register_local_provider` unreachable from
inside the harness image even though its own body needs neither). Re-imported here
unchanged; this module's own behaviour and tests are untouched by the move.
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import os
import subprocess
import sys
import warnings
from collections.abc import Callable
from dataclasses import dataclass
from itertools import islice
from pathlib import Path

import httpx
import yaml
from scripts.geo_local_provider import register_local_provider as register_local_provider
from services.ingest.connectors.geo.osm import read_osm_places
from services.ingest.engine import run_recipe
from services.ingest.recipe_loader import load_recipe

from adapters.graph_arcadedb.adapter import GraphArcadeDBAdapter
from adapters.graph_arcadedb.client import ArcadeDBClient, ArcadeDBConfig
from ontology.handling import HandlingScheme, load_uk_le_scheme, sources_in_full
from ontology.loader import load_default_ontology
from ports.analytics import AnalyticsPort
from ports.graph import GraphPort
from schemas.deployment import TILES_CONTAINER_PATH
from schemas.domain import OntologySchema, Principal, TxId
from schemas.ingest import LoadReport
from schemas.mapconfig import MapConfig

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

_OSM_GAZETTEER_RECIPE_PATH = Path(__file__).resolve().parents[1] / "recipes" / "osm_gazetteer.yaml"


class UnknownRegionError(ValueError):
    pass


class PlanetilerNotAvailableError(RuntimeError):
    pass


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


def _http_get(url: str) -> bytes:
    with httpx.Client(follow_redirects=True, timeout=300.0) as client:
        response = client.get(url)
        response.raise_for_status()
        return response.content


def download_extract(
    region: str, dest: Path, *, http_get: Callable[[str], bytes] = _http_get
) -> Path:
    """A named region only — never a guessed or computed URL. An unknown
    region name is rejected with the region named, not silently attempted
    against a pattern that may or may not resolve (the same "rejected,
    named and counted" discipline `01_DOMAIN_MODEL.md` §7 applies to an
    ambiguous date order or an undeclared CRS)."""
    if region not in GEOFABRIK_REGIONS:
        raise UnknownRegionError(
            f"{region!r} is not a known Geofabrik region — add it to GEOFABRIK_REGIONS "
            f"rather than guess its download URL. Known regions: {sorted(GEOFABRIK_REGIONS)}"
        )
    url = GEOFABRIK_REGIONS[region]
    payload = http_get(url)
    # Checked *before* the write, deliberately: a rejected download must leave no file behind at
    # all, so a later stage cannot pick up a half-plausible artefact from a failed run.
    _assert_is_osm_pbf(payload, region=region, url=url)
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(payload)
    return dest


#: planetiler's Java heap, given explicitly (v0.6.0 item 10, platform's finding): without `-Xmx`
#: the JVM takes a quarter of the machine's memory, which beside a running demo is neither bounded
#: nor what was measured. Great Britain's figure is the measured one
#: (`process/lanes/rules-b/v060-basemap/`).
PLANETILER_HEAP = "2g"

#: **The planetiler release the register pins** (PL11, the owner's word of 21 November 2026): its
#: version and the SHA-256 of its jar, read from the release's own digest at
#: https://github.com/onthegomap/planetiler/releases/tag/v0.10.2 and checked by hashing the jar
#: itself. The jar is the owner's (`ospreyflow map build --planetiler-jar`, never shipped) and any
#: planetiler is accepted: a different one is **warned about, not refused**, because the sources
#: below are what *this* release fetches (read from its classes, `com.onthegomap.planetiler.Main`
#: and `org.openmaptiles.OpenMapTilesMain`), and another release may fetch others.
PLANETILER_PIN = {
    "version": "v0.10.2",
    "sha256": "f310bd0413e2e4512b27f4046d418664e8e1d3bf31603c2a70e23de06c167e4d",
}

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


def missing_sources(sources_dir: Path) -> list[str]:
    """The auxiliary sources' files not in `sources_dir`, by file name."""
    files = [s["file"] for s in PLANETILER_SOURCES.values()]
    return [name for name in files if not (sources_dir / name).is_file()]


#: How a missing file is answered: the host fetches it, the Conduit never does.
FETCH_ON_THE_HOST = (
    "They are fetched on the host, never by the Conduit: run `ospreyflow map [--name <deployment>] "
    "build {region}` on the deployment's machine, which downloads and checks them before it asks "
    "the Conduit to build."
)


class MissingMapSourceError(RuntimeError):
    """A file the build reads is not in the tiles folder; nothing was run or fetched."""


def jar_is_the_pinned_release(jar_path: Path) -> bool:
    """Is `jar_path` the planetiler release `PLANETILER_PIN` names, byte for byte?"""
    digest = hashlib.sha256()
    with jar_path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest() == PLANETILER_PIN["sha256"]


def run_planetiler(
    osm_pbf_path: Path,
    output_pmtiles_path: Path,
    *,
    jar_path: Path,
    sources_dir: Path,
    subprocess_run: Callable[..., subprocess.CompletedProcess[bytes]] = subprocess.run,
    heap: str = PLANETILER_HEAP,
) -> Path:
    """Shells out to a real `planetiler.jar` — this is a Java tool, not a
    Python or npm dependency, so it is never resolved by `pip`/`npm` and
    never appears in the licence-check gate the way a package dependency
    would; confirm its own licence (Apache-2.0, per planetiler's own
    repository, at the time a real jar is pinned) separately from
    `spec/00_ARCHITECTURE.md` §7's allowlist, which only governs installed
    package dependencies.

    **`--download` and `--download_dir` added 26 September 2026, running this against a real
    planetiler for the first time.** This module's own docstring had already disclosed that
    "real planetiler CLI flags are unverified here"; they were wrong, and only a real run could
    say so. Two separate faults, both fatal to a first build:

    1. The OpenMapTiles profile planetiler runs by default needs three auxiliary sources beyond
       the OSM extract (lake centrelines, water polygons, Natural Earth). Without `--download` it
       exits non-zero before reading a single node —
       `java.lang.IllegalArgumentException: data/sources/lake_centerline.shp.zip does not exist.
       Run with --download to fetch it` — so the previous flag list could never have produced
       tiles on a machine that had not already fetched them by some other route.
    2. `download_dir` defaults to the *relative* path `data/sources`, resolved against the
       working directory. Run from a checkout, as `05_DEPLOYMENT.md` §2.2 has a reader do, that
       is this repository's own `data/` — several hundred megabytes of third-party source data
       deposited inside the tree. Pinned beside the output instead, which is where the rest of
       this pipeline's artefacts already go.

    `--osm-path`, `--output` and `--force` were right as they stood, confirmed against the same
    real `--help` output; planetiler accepts either `-` or `_` in a flag name.

    **`--download` taken away again, 10 December 2026** (item 1b, R218): in lite the Conduit, where
    this runs, has no route to the internet, and the ruling keeps it so. The three sources are
    fetched and checked on the host into `sources_dir` (`scripts.fetch_map_sources`), and each is
    given to planetiler as `--<argument>_path`; with no `--download`, planetiler refuses a missing
    file itself, and this refuses it first, in words, before anything runs."""
    missing = missing_sources(sources_dir)
    if missing:
        region = osm_pbf_path.name.removesuffix(".osm.pbf")
        raise MissingMapSourceError(
            f"planetiler's sources are not in {sources_dir}: {', '.join(missing)}. "
            + FETCH_ON_THE_HOST.format(region=region)
        )
    if jar_path.suffix.lower() != ".jar" and jar_path.is_file():
        raise PlanetilerNotAvailableError(
            f"{jar_path} is not a .jar. `--planetiler-jar` wants the planetiler release jar "
            "(a Java program); a `.osm.pbf` file is the map extract, which is a different thing "
            "and is given with `--extract`."
        )
    if not jar_path.is_file():
        raise PlanetilerNotAvailableError(
            f"planetiler jar not found at {jar_path} — download a release jar and pass its "
            "path, or set it up before calling this function. Never silently skipped: a "
            "missing tile output is a build failure, not a degraded basemap."
        )
    try:
        subprocess_run(["java", "-version"], check=True)
    except (FileNotFoundError, subprocess.CalledProcessError) as error:
        raise PlanetilerNotAvailableError(
            "Java is needed to run planetiler and none was found. Install Java 21 or later "
            "(a JDK, for example Temurin 21) and run this again. On macOS `/usr/bin/java` is only "
            "a stub until a JDK is installed."
        ) from error
    if not jar_is_the_pinned_release(jar_path):
        warnings.warn(
            f"{jar_path} is not planetiler {PLANETILER_PIN['version']}, the release the licence "
            "register pins: the auxiliary sources it downloads may differ from the register's list "
            "(spec/LICENCE_REGISTER.yaml). The build goes on.",
            stacklevel=2,
        )
    output_pmtiles_path.parent.mkdir(parents=True, exist_ok=True)
    subprocess_run(
        [
            "java",
            f"-Xmx{heap}",
            "-jar",
            str(jar_path),
            f"--osm-path={osm_pbf_path}",
            f"--output={output_pmtiles_path}",
            *(
                f"--{s['argument']}_path={sources_dir / s['file']}"
                for s in PLANETILER_SOURCES.values()
            ),
            "--force",
        ],
        check=True,
    )
    return output_pmtiles_path


async def load_gazetteer(
    osm_pbf_path: Path,
    *,
    graph: GraphPort,
    ontology: OntologySchema,
    principal: Principal,
    load_id: str,
    dataset: str,
    tx: TxId | None = None,
    analytics: AnalyticsPort | None = None,
    unit: str | None = None,
) -> LoadReport:
    """The connector + recipe-engine path — `services/ingest/connectors/
    geo/osm.py`, needing no network or external process, so this is what
    `tests/test_build_local_basemap.py` actually exercises end to end.

    **Into `dataset`, always** (ADR-147 Amendment 1): every place is written with it, and the
    load's `on_match: reference` lookup reads it alone, so a rebuild finds the places the last one
    wrote. The caller registers the dataset (`services.api.map_places.register_gazetteer_dataset`).
    Before P4 the places were in no dataset, which no case reads (ADR-099 decision 5).

    **Their points too, given `analytics`**: each place's point goes into the analytics store's
    geometry partition under its `geometry_ref`, as a Studio load's do (`services/ingest/
    geometries.py`). Until P4 no gazetteer build wrote them, so a loaded place had a ref that
    resolved to nothing and could not be found on the map. Points already held are not written
    again (a rebuild). The command-line builds pass none: the analytics store is the Conduit's,
    which a second process cannot open while the Conduit runs.

    **A batch at a time, given no `tx`** (v0.6.0 item 10): the places are loaded `GAZETTEER_BATCH`
    rows to a transaction, each committed before the next begins, and a batch that fails is rolled
    back alone and stops the load. A rebuild finds what an earlier, stopped one committed
    (`on_match: reference`), and the caller registers the dataset only after the whole load, so a
    stopped build's places are in no registered dataset. Given a `tx`, every place goes in it."""
    from services.api.dataset_scope import stamping
    from services.ingest.geometries import POINT_GEOMETRY_VERSION, point_geometries

    recipe = load_recipe(_OSM_GAZETTEER_RECIPE_PATH)
    if unit is not None:
        # ADR-147 Amendment 2 (the owner's ruling 8): the places, and their points, are the
        # build's unit's, as their dataset is; the recipe's own `unit-1` is a default no build uses.
        handling = {**recipe.defaults.handling, "owning_unit": unit, "originator": unit}
        recipe = recipe.model_copy(
            update={"defaults": recipe.defaults.model_copy(update={"handling": handling})}
        )
    # A load reads its places whole (`sources_in_full`): its lookups are the Conduit's, never the
    # Glass's, and a gazetteer's identifiers are withheld only from what is sent to a reader.
    scoped = principal.model_copy(update={"datasets": [dataset]})

    async def run(rows: list[dict[str, str]], on: TxId, first: int) -> LoadReport:
        with sources_in_full():
            batch_report, _events = await run_recipe(
                recipe, rows, graph=stamping(graph, dataset=dataset), ontology=ontology, tx=on,
                principal=scoped, load_id=load_id, investigation_scope="reference-data",
                source=str(osm_pbf_path), row_numbers=range(first, first + len(rows)),
            )  # fmt: skip
        return batch_report

    # Read once, for the load and the points alike: a region's settlements are tens of thousands of
    # rows, but reading the extract is a pass over every node in it (some 2 GB for Great Britain).
    places = read_places(osm_pbf_path)
    if tx is not None:
        report = await run(places, tx, 0)
    else:
        report = LoadReport(load_id=load_id, recipe_id=recipe.id,
                            recipe_version=recipe.version)  # fmt: skip
        first = 0
        left = iter(places)
        while rows := list(islice(left, GAZETTEER_BATCH)):
            batch_tx = await graph.begin_transaction()
            try:
                part = await run(rows, batch_tx, first)
            except BaseException:
                await graph.rollback_transaction(batch_tx)
                raise
            await graph.commit_transaction(batch_tx)
            report = _summed(report, part)
            first += len(rows)
    if analytics is not None:
        points = point_geometries(recipe, places)
        for start in range(0, len(points), _POINT_BATCH):
            batch = points[start : start + _POINT_BATCH]
            held = {
                record.geometry_ref
                for record in await analytics.get_geometries(
                    [p.geometry_ref for p in batch], principal, version=POINT_GEOMETRY_VERSION
                )
            }
            fresh = [p for p in batch if p.geometry_ref not in held]
            if fresh:
                await analytics.load_geometries(fresh)
    return report


#: How many points one read of the geometry partition asks after at once.
_POINT_BATCH = 1000

#: How many places one gazetteer transaction holds (v0.6.0 item 10): every place of Great Britain
#: in one transaction was platform's finding.
GAZETTEER_BATCH = 5000


#: The suffix of the settlements a tiles-only build saves beside its extract (`map_admin`'s
#: `PLACES_FILE`), so the load in the rebuild window reads them and not the extract again.
PLACES_SUFFIX = ".places.json"


def read_places(source: Path) -> list[dict[str, str]]:
    """The settlements to load: a saved `<region>.places.json` as it was written, or else the
    extract's own, read in one pass (`read_osm_places`)."""
    if source.name.endswith(PLACES_SUFFIX):
        rows = json.loads(source.read_text(encoding="utf-8"))
        return [{str(k): str(v) for k, v in row.items()} for row in rows]
    return list(read_osm_places(str(source)))


def _summed(total: LoadReport, part: LoadReport) -> LoadReport:
    """The load's report across its batches: each count added, each rejection kept."""
    return total.model_copy(update={
        "rows_read": total.rows_read + part.rows_read,
        "rows_deduplicated": total.rows_deduplicated + part.rows_deduplicated,
        "rows_already_loaded": total.rows_already_loaded + part.rows_already_loaded,
        "nodes_created": total.nodes_created + part.nodes_created,
        "nodes_referenced": total.nodes_referenced + part.nodes_referenced,
        "edges_created": total.edges_created + part.edges_created,
        "rejections": [*total.rejections, *part.rejections],
    })  # fmt: skip


@dataclass(frozen=True)
class BasemapBuildResult:
    pmtiles_path: Path
    gazetteer_report: LoadReport
    map_config: MapConfig


def resolve_extract(
    region: str,
    output_dir: Path,
    *,
    existing: Path | None,
    downloader: Callable[[str, Path], Path] = download_extract,
    progress: Callable[[str], None] = print,
) -> Path:
    """The OSM extract to build from: the one the owner already has when `existing` is given,
    otherwise the region's Geofabrik download beside the output. A given path that is not there is
    refused by name, never replaced by a download the owner did not ask for (a Great Britain
    extract is about 2 GB)."""
    if existing is not None:
        if not existing.is_file():
            raise NotAnOsmExtractError(f"extract not found at {existing}")
        progress(f"Using the extract you already have: {existing}")
        return existing
    pbf_path = output_dir / f"{region}.osm.pbf"
    progress(f"Downloading the {region!r} Geofabrik extract...")
    downloader(region, pbf_path)
    return pbf_path


def set_tiles_root(config_path: Path, host_dir: Path) -> None:
    """Records `components.storage.tiles` (the host folder mounted at `/data/tiles`) as `host_dir`,
    resolved to an absolute path, leaving every other key as it was."""
    raw: dict[str, object] = {}
    if config_path.exists():
        raw = yaml.safe_load(config_path.read_text()) or {}
    components = raw.setdefault("components", {})
    assert isinstance(components, dict)
    storage = components.setdefault("storage", {})
    assert isinstance(storage, dict)
    storage["tiles"] = str(host_dir.resolve())
    config_path.write_text(yaml.safe_dump(raw, sort_keys=False))


def fetch_sources_here(sources_dir: Path) -> None:
    """The three auxiliary sources, fetched and checked into `sources_dir` from this machine: the
    host's own build path (`--tiles-only` and the whole build run from a checkout), never the
    Conduit's (`scripts.fetch_map_sources`)."""
    from scripts.fetch_map_sources import fetch_planetiler_sources

    fetch_planetiler_sources(sources_dir)


def build_tiles_only(
    *,
    region: str,
    output_dir: Path,
    planetiler_jar_path: Path,
    osprey_config_path: Path,
    existing_extract: Path | None = None,
    downloader: Callable[[str, Path], Path] = download_extract,
    planetiler_runner: Callable[..., Path] = run_planetiler,
    source_fetcher: Callable[[Path], object] = fetch_sources_here,
    progress: Callable[[str], None] = print,
) -> Path:
    """The map without the database: the tiles, the deployment's tiles folder and the provider
    registration, and none of the place-name loading. It takes no graph, so it cannot fail because a
    database is not reachable, and the gazetteer can be loaded later from where the database is."""
    output_dir.mkdir(parents=True, exist_ok=True)
    pmtiles_path = output_dir / f"{region}.pmtiles"
    pbf_path = resolve_extract(
        region, output_dir, existing=existing_extract, downloader=downloader, progress=progress
    )
    progress("Fetching planetiler's sources...")
    source_fetcher(output_dir / SOURCES_FOLDER)
    progress("Running planetiler...")
    planetiler_runner(
        pbf_path, pmtiles_path, jar_path=planetiler_jar_path,
        sources_dir=output_dir / SOURCES_FOLDER,
    )
    progress(f"Registering provider osm-local-{region} and the tiles folder...")
    register_local_provider(
        osprey_config_path,
        provider_id=f"osm-local-{region}",
        label=f"OpenStreetMap ({region})",
        pmtiles_path=pmtiles_path,
        served_path=f"{TILES_CONTAINER_PATH}/{pmtiles_path.name}",
    )
    set_tiles_root(osprey_config_path, output_dir)
    return pmtiles_path


async def build_local_basemap(
    *,
    region: str,
    output_dir: Path,
    planetiler_jar_path: Path,
    osprey_config_path: Path,
    graph: GraphPort,
    ontology: OntologySchema,
    tx: TxId,
    principal: Principal,
    progress: Callable[[str], None] = print,
    downloader: Callable[[str, Path], Path] = download_extract,
    planetiler_runner: Callable[..., Path] = run_planetiler,
    source_fetcher: Callable[[Path], object] = fetch_sources_here,
    existing_extract: Path | None = None,
    gazetteer_dataset: str,
    gazetteer_unit: str | None = None,
) -> BasemapBuildResult:
    """The full tier-1 pipeline in one call — `00_ARCHITECTURE.md` §1.2's
    "one button." Each stage's own function is independently callable and
    independently tested; this is only the ordering. `output_dir` is
    created here, once, rather than left to each injectable stage — a
    caller substituting its own `downloader`/`planetiler_runner` (as the
    tests do) should not also have to reimplement that."""
    output_dir.mkdir(parents=True, exist_ok=True)
    pmtiles_path = output_dir / f"{region}.pmtiles"
    pbf_path = resolve_extract(
        region, output_dir, existing=existing_extract, downloader=downloader, progress=progress
    )

    progress("Fetching planetiler's sources...")
    source_fetcher(output_dir / SOURCES_FOLDER)
    progress("Running planetiler...")
    planetiler_runner(
        pbf_path, pmtiles_path, jar_path=planetiler_jar_path,
        sources_dir=output_dir / SOURCES_FOLDER,
    )

    progress("Loading the OSM-derived gazetteer...")
    report = await load_gazetteer(
        pbf_path,
        graph=graph,
        ontology=ontology,
        tx=tx,
        principal=principal,
        load_id=f"load-osm-gazetteer-{region}",
        dataset=gazetteer_dataset,
        unit=gazetteer_unit,
    )
    progress(
        f"Gazetteer load: {report.nodes_created} places created, "
        f"{report.nodes_referenced} already known, {len(report.rejections)} rejected."
    )

    progress(f"Registering provider osm-local-{region}...")
    config = register_local_provider(
        osprey_config_path,
        provider_id=f"osm-local-{region}",
        label=f"OpenStreetMap ({region})",
        pmtiles_path=pmtiles_path,
    )

    return BasemapBuildResult(pmtiles_path=pmtiles_path, gazetteer_report=report, map_config=config)


# --- CLI entrypoint, mirroring services/ingest/__main__.py's shape -----------
#
# Not an `osprey geo build` command — there is no unified `osprey` CLI
# (`CLAUDE.md`'s own Conventions), and this module's own docstring records
# that as deliberate for now. `python -m scripts.build_local_basemap` is
# what that eventual command wraps.


def _parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="python -m scripts.build_local_basemap",
        description="Tier-1 one-button local basemap build: download, planetiler, gazetteer load.",
    )
    parser.add_argument("--region", required=True, choices=sorted(GEOFABRIK_REGIONS))
    parser.add_argument("--output-dir", required=True)
    parser.add_argument("--planetiler-jar", required=True)
    parser.add_argument(
        "--extract",
        help="An OSM extract (.osm.pbf) you already have; skips the Geofabrik download.",
    )
    parser.add_argument("--osprey-config", default="osprey.yaml")
    parser.add_argument(
        "--tiles-only",
        action="store_true",
        help="Build the tiles and register the layer only; skip the place-name (gazetteer) load, "
        "so no database is needed.",
    )
    parser.add_argument(
        "--principal-id", default=os.environ.get("OSPREY_PRINCIPAL_ID", "geo-build-worker")
    )
    parser.add_argument("--clearance", default=os.environ.get("OSPREY_CLEARANCE", "OFFICIAL"))
    parser.add_argument("--org-unit", default=os.environ.get("OSPREY_ORG_UNIT", "unit-1"))
    parser.add_argument(
        "--unit",
        help="The unit the gazetteer's places and dataset are held by (ADR-147 Amendment 2): one "
        "that holds a case or a dataset here. Needed unless --tiles-only.",
    )
    return parser.parse_args(argv)


#: What the full build says when ArcadeDB cannot be reached, in place of a raw connection traceback.
UNREACHABLE_DATABASE = (
    "Cannot reach ArcadeDB at {url}, so the place names cannot be loaded. A Lite deployment "
    "publishes it to this computer only, on 127.0.0.1:2480, while it runs: start it with "
    "`ospreyflow start`. To build the map itself without the database, add --tiles-only."
)


async def _run(args: argparse.Namespace) -> int:
    if args.tiles_only:
        pmtiles = build_tiles_only(
            region=args.region,
            output_dir=Path(args.output_dir),
            planetiler_jar_path=Path(args.planetiler_jar),
            osprey_config_path=Path(args.osprey_config),
            existing_extract=Path(args.extract) if args.extract else None,
        )
        print(f"Tiles written to {pmtiles}. Restart the deployment to mount them.")
        return 0
    from services.api.map_places import (
        DatasetsUnreachable,
        UnknownUnit,
        check_unit_from_env,
        gazetteer_dataset_id,
    )

    # ADR-147 Amendment 2 (the owner's ruling 8): the unit is the build's setting, checked before
    # anything is built.
    if not args.unit:
        print(
            "Name the unit the gazetteer is held by with --unit (one that holds a case or a "
            "dataset here), or add --tiles-only to build the map alone.",
            file=sys.stderr,
        )
        return 2
    try:
        await check_unit_from_env(args.unit, region=args.region)
    except (UnknownUnit, DatasetsUnreachable) as refused:
        print(str(refused), file=sys.stderr)
        return 1
    ontology = load_default_ontology()
    scheme = load_uk_le_scheme()

    database = os.environ.get("ARCADEDB_DATABASE", "ospreyflow")
    config = ArcadeDBConfig.from_env(database)
    client = ArcadeDBClient(config)
    try:
        await client.create_database_if_absent()
    except httpx.ConnectError:
        await client.aclose()
        print(UNREACHABLE_DATABASE.format(url=config.base_url), file=sys.stderr)
        return 1
    graph = GraphArcadeDBAdapter(client, scheme)
    await graph.apply_schema(ontology)

    principal = Principal(id=args.principal_id, clearance=args.clearance, org_unit=args.org_unit)

    tx = await graph.begin_transaction()
    try:
        result = await build_local_basemap(
            region=args.region,
            output_dir=Path(args.output_dir),
            planetiler_jar_path=Path(args.planetiler_jar),
            existing_extract=Path(args.extract) if args.extract else None,
            osprey_config_path=Path(args.osprey_config),
            graph=graph,
            ontology=ontology,
            tx=tx,
            principal=principal,
            gazetteer_dataset=gazetteer_dataset_id(args.region),
            gazetteer_unit=args.unit,
        )
        await graph.commit_transaction(tx)
    except Exception:
        await graph.rollback_transaction(tx)
        await client.aclose()
        raise
    try:
        return await _after_the_commit(args, result, graph=graph, scheme=scheme, by=principal.id)
    finally:
        await client.aclose()


async def _after_the_commit(
    args: argparse.Namespace,
    result: BasemapBuildResult,
    *,
    graph: GraphArcadeDBAdapter,
    scheme: HandlingScheme,
    by: str,
) -> int:
    """What follows the places' commit: the dataset registered, then every case that added the
    gazetteer given its places again (ADR-147 Amendments 1 and 2)."""
    from services.api.map_places import (
        NO_POINTS_HERE,
        DatasetsUnreachable,
        gazetteer_dataset_id,
        refresh_case_copies_from_env,
        register_gazetteer_dataset_from_env,
    )

    print(f"PMTiles written to {result.pmtiles_path}")
    print(
        f"Gazetteer: {result.gazetteer_report.nodes_created} places created, "
        f"{result.gazetteer_report.nodes_referenced} already known, "
        f"{len(result.gazetteer_report.rejections)} rejected."
    )
    print(NO_POINTS_HERE)
    # ADR-147 Amendment 1, decision 2: the dataset registered once the places are committed, so a
    # failed build leaves none. Its places are stamped already; registering again later is harmless.
    try:
        await register_gazetteer_dataset_from_env(args.region, by=by, unit=args.unit)
        cases = await refresh_case_copies_from_env(graph, scheme, gazetteer_dataset_id(args.region))
    except DatasetsUnreachable as unreachable:
        print(str(unreachable), file=sys.stderr)
        return 1
    print(f"Datasets given the places again: {cases}.")
    return 1 if result.gazetteer_report.rejections else 0


def main(argv: list[str] | None = None) -> int:
    args = _parse_args(argv if argv is not None else sys.argv[1:])
    try:
        return asyncio.run(_run(args))
    except PlanetilerNotAvailableError as error:
        print(error, file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
