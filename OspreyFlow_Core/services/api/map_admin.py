"""*Admin › Maps*' service (`06_DECISIONS.md` ADR-147): the basemap providers, their keys, the local
basemap's state, and the prefetch areas run on a schedule. Behind `manage_geospatial` in every
route.

**Where things are kept** (ADR-147 decision 1). `osprey.yaml`'s `map:` is where a deployment starts.
The first change made in *Admin › Maps* writes the **maps file** (`maps.yaml`, in the Conduit's own
`map-settings` volume, `600`), which then replaces `osprey.yaml`'s `map:` whole, with the prefetch
areas, their schedule and each area's last run beside it. A provider's key typed in Admin goes to
the **map key file** beside it (`map-keys.yaml`, `600`), read by the tile proxy and by nothing else;
it is never in `osprey.yaml`, the maps file, a response, a log record, an audit row or a backup
(ADR-135 Amendment 2's rule, the owner's of 8 November: map keys follow the model keys' rule).

**One change at a time** across replicas and the command line (`_Exclusive`, an advisory lock on a
file beside the maps file), each change reading the file afresh under it, as *Models* does.

    python -m services.api.map_admin list                 # each provider, its tier and state
    python -m services.api.map_admin verify --by <who>
    python -m services.api.map_admin prefetch --by <who>
    python -m services.api.map_admin build <region> --unit <unit> --by <who>

These are what `ospreyflow map list|verify|prefetch|build` run inside the Conduit's container, so
the command line, the set-up console and *Admin › Maps* are one code. Every answer is in fixed
words; the exit status is 0 on success, 1 when refused.
"""

from __future__ import annotations

import argparse
import asyncio
import ipaddress
import json
import logging
import os
import re
import shutil
import struct
import sys
from collections.abc import Awaitable, Callable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import TYPE_CHECKING, Protocol

import asyncpg
import yaml
from pydantic import BaseModel, SecretStr, ValidationError

from schemas.deployment import TILES_CONTAINER_PATH
from schemas.map_admin import (
    MAX_AREA_TILES,
    AdminMapProvider,
    ApprovedServer,
    BasemapState,
    LocalBasemap,
    MapAdminAction,
    MapAdminEntry,
    MapFolderFile,
    MapKeyState,
    MapsAdminView,
    MapTier,
    PrefetchArea,
    PrefetchAreaView,
    PrefetchRun,
    PrefetchSchedule,
)
from schemas.mapconfig import MapConfig, MapProvider
from schemas.sources import address_is_inside

from .model_admin import _Exclusive
from .settings_file import write_private

if TYPE_CHECKING:
    from ontology.handling import HandlingScheme
    from ports.analytics import AnalyticsPort
from .tile_math import tile_range_for_bbox, tiles_in_range

log = logging.getLogger(__name__)

SETTINGS_FILE = "maps.yaml"
KEY_FILE = "map-keys.yaml"
DEFAULT_SETTINGS_DIR = "/run/osprey/map-settings"
#: The planetiler jar the build runs, in the deployment's tiles folder (placed there by
#: `ospreyflow map build --planetiler-jar`), so the Conduit image carries Java and no third-party
#: jar.
PLANETILER_JAR = "planetiler/planetiler.jar"
#: ADR-147 decision 3: the one writable folder in the Conduit's read-only tiles folder, where a
#: basemap built here and its extract are written (`harness/render.py`'s `TILES_BUILT_SUBDIR`).
BUILT_FOLDER = "built"
#: The settlements a tiles-only build saves beside its extract, for the places stage to load
#: (v0.6.0 item 10: the demo's rebuild window reads them, not the 2 GB extract again).
PLACES_FILE = "{region}.places.json"
#: The build's stages (`--stage`): the tiles alone, with the demo up; or the places alone, from what
#: the tiles stage left, with the Conduit stopped. Neither is the whole build, as before.
STAGES = ("tiles", "places")
#: The fonts the bundled style names (`scripts/fetch_basemap_glyphs.STYLE_FONTS`).
GLYPH_FONTS: tuple[str, ...] = ("Noto Sans Regular",)


class MapAdminRefused(Exception):
    """A change *Maps* will not make, in fixed words that name no key and no address."""

    def __init__(self, words: str, status: int = 409) -> None:
        self.words = words
        self.status = status
        super().__init__(words)


# --- the files ----------------------------------------------------------------------------------


class MapSettings(BaseModel):
    """The maps file. `map` is `None` until *Admin › Maps* changes a provider or the default."""

    map: MapConfig | None = None
    areas: list[PrefetchArea] = []
    schedule: PrefetchSchedule = PrefetchSchedule()
    runs: list[PrefetchRun] = []
    #: The providers whose key is set in Admin, by id alone, so a restore can name each key to
    #: enter again (the key file is in no backup).
    keys_held: list[str] = []


class MapSettingsFile:
    def __init__(self, folder: Path) -> None:
        self.path = folder / SETTINGS_FILE

    @classmethod
    def from_env(cls, environ: Mapping[str, str] = os.environ) -> MapSettingsFile:
        return cls(Path(environ.get("OSPREY_MAP_SETTINGS_DIR", DEFAULT_SETTINGS_DIR)))

    def stamp(self) -> float | None:
        try:
            return self.path.stat().st_mtime_ns / 1e9
        except FileNotFoundError:
            return None

    def load(self) -> MapSettings:
        if not self.path.is_file():
            return MapSettings()
        raw = yaml.safe_load(self.path.read_text(encoding="utf-8")) or {}
        return MapSettings.model_validate(raw)

    def save(self, settings: MapSettings) -> None:
        text = yaml.safe_dump(settings.model_dump(mode="json", exclude_none=True), sort_keys=False)
        write_private(self.path, text, ".maps-")


@dataclass(frozen=True)
class KeyRecord:
    key: SecretStr
    at: datetime
    by: str
    #: The address the key was entered for (`address_of`); a key is given to that address alone.
    address: str = ""


def address_of(provider: MapProvider) -> str:
    """Everything a tile URL is made from, so a key entered for one address is never given to
    another (ADR-147 decision 2): the source or endpoint, the service and layer, the variables the
    template is filled with and the WMTS key's parameter."""
    return json.dumps(
        [provider.source, provider.endpoint, provider.service, provider.layer,
         sorted(provider.variables.items()), provider.credential_param],
        sort_keys=True,
    )  # fmt: skip


class MapKeyFile:
    """Each provider's key, by its id. Read only by `MapAdmin.key_for` (the tile proxy's) and the
    view's `key_state`; never printed, logged or returned. Its `repr` is the provider ids alone."""

    def __init__(self, folder: Path) -> None:
        self.path = folder / KEY_FILE

    @classmethod
    def from_env(cls, environ: Mapping[str, str] = os.environ) -> MapKeyFile:
        return cls(Path(environ.get("OSPREY_MAP_SETTINGS_DIR", DEFAULT_SETTINGS_DIR)))

    def load(self) -> dict[str, KeyRecord]:
        if not self.path.is_file():
            return {}
        raw = yaml.safe_load(self.path.read_text(encoding="utf-8")) or {}
        return {
            str(pid): KeyRecord(
                key=SecretStr(str(r["key"])),
                at=datetime.fromisoformat(str(r["at"])),
                by=str(r["by"]),
                address=str(r.get("address", "")),
            )  # fmt: skip
            for pid, r in dict(raw).items()
        }

    def save(self, keys: Mapping[str, KeyRecord]) -> None:
        raw = {
            pid: {
                "key": r.key.get_secret_value(),
                "at": r.at.isoformat(),
                "by": r.by,
                "address": r.address,
            }  # fmt: skip
            for pid, r in keys.items()
        }
        write_private(self.path, yaml.safe_dump(raw, sort_keys=True), ".map-keys-")


# --- the tile cache, as prefetch sees it -------------------------------------------------------


class TileStore(Protocol):
    def read(self, object_key: str, ttl_days: int) -> bytes | None: ...

    def write(self, object_key: str, data: bytes) -> None: ...


class ObjectTileStore:
    """The tile proxy's own cache in object storage (`tile_cache.py`)."""

    def __init__(self) -> None:
        from .tile_cache import tile_cache_storage_config

        self._storage = tile_cache_storage_config(profile="background")  # the prefetch, a job

    def read(self, object_key: str, ttl_days: int) -> bytes | None:
        from .tile_cache import read_cached_tile

        return read_cached_tile(storage=self._storage, object_key=object_key, ttl_days=ttl_days)

    def write(self, object_key: str, data: bytes) -> None:
        from .tile_cache import write_cached_tile

        write_cached_tile(data, storage=self._storage, object_key=object_key)


# --- the audit ----------------------------------------------------------------------------------


class MapAdminAudit(Protocol):
    async def record(self, entry: MapAdminEntry) -> None: ...

    async def recent(self, limit: int = 200) -> list[MapAdminEntry]: ...


@dataclass
class InMemoryMapAdminAudit:
    entries: list[MapAdminEntry] = field(default_factory=list)

    async def record(self, entry: MapAdminEntry) -> None:
        self.entries.append(entry)

    async def recent(self, limit: int = 200) -> list[MapAdminEntry]:
        return list(reversed(self.entries))[:limit]


_AUDIT_SQL = """
CREATE TABLE IF NOT EXISTS map_admin_audit (
    id BIGSERIAL PRIMARY KEY,
    at TIMESTAMPTZ NOT NULL,
    by TEXT NOT NULL,
    action TEXT NOT NULL,
    provider TEXT,
    changes JSONB NOT NULL DEFAULT '{}'::jsonb,
    outcome TEXT NOT NULL
);
"""


class PostgresMapAdminAudit:
    def __init__(self, pool: asyncpg.Pool) -> None:
        self._pool = pool

    @classmethod
    async def connect(cls, dsn: str) -> PostgresMapAdminAudit:
        pool = await asyncpg.create_pool(dsn=dsn, min_size=1, max_size=2)
        async with pool.acquire() as conn:
            await conn.execute(_AUDIT_SQL)
        return cls(pool)

    async def close(self) -> None:
        await self._pool.close()

    async def record(self, entry: MapAdminEntry) -> None:
        async with self._pool.acquire() as conn:
            await conn.execute(
                "INSERT INTO map_admin_audit (at, by, action, provider, changes, outcome) "
                "VALUES ($1, $2, $3, $4, $5::jsonb, $6)",
                entry.at, entry.by, entry.action, entry.provider, json.dumps(entry.changes),
                entry.outcome,
            )  # fmt: skip

    async def recent(self, limit: int = 200) -> list[MapAdminEntry]:
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT at, by, action, provider, changes, outcome FROM map_admin_audit "
                "ORDER BY id DESC LIMIT $1",
                limit,
            )
        return [
            MapAdminEntry(
                at=r["at"],
                by=r["by"],
                action=r["action"],
                provider=r["provider"],
                changes=json.loads(r["changes"]),
                outcome=r["outcome"],
            )  # fmt: skip
            for r in rows
        ]


# --- words that never carry what was sent -------------------------------------------------------

#: A value that may be named in a refusal: shaped like a provider id, never like a key.
_NAMEABLE = re.compile(r"[a-z][a-z0-9_-]{0,47}")


def sent_values(value: object) -> set[str]:
    if isinstance(value, str):
        return {value}
    if isinstance(value, Mapping):
        return set().union(*(sent_values(v) for v in value.values()), set())
    if isinstance(value, (list, tuple, set)):
        return set().union(*(sent_values(v) for v in value), set())
    if isinstance(value, BaseModel):
        return sent_values(value.model_dump(mode="json"))
    return set()


def redacted(words: str, values: set[str]) -> str:
    """`words` with every sent value not shaped like an id replaced by "…", longest first."""
    for value in sorted(values, key=len, reverse=True):
        if value and not _NAMEABLE.fullmatch(value):
            words = words.replace(value, "…")
    return words


def refusal_words(invalid: ValidationError, sent: set[str]) -> str:
    words = "; ".join(
        f"{'.'.join(str(p) for p in e['loc'])}: "
        + str(e.get("msg", "")).removeprefix("Value error, ")
        for e in invalid.errors(include_input=False, include_context=False, include_url=False)
    )
    return redacted(words, sent)


# --- what a provider is -------------------------------------------------------------------------


def tier_of(provider: MapProvider) -> MapTier:
    """`00_ARCHITECTURE.md` §1.2's tiers, read off the provider: an OGC service is 4; a local file
    under the OSM licence is 1, any other local file 2; anything hosted (a provider's address or a
    profile) 3."""
    if provider.service is not None:
        return 4
    source = provider.source or ""
    if source.startswith("file://"):
        return 1 if provider.licence.id.upper().startswith("ODBL") else 2
    return 3


def area_tiles(area: PrefetchArea) -> int:
    """Every tile the area covers, every zoom counted."""
    total = 0
    for zoom in range(area.zoom_min, area.zoom_max + 1):
        x_min, x_max, y_min, y_max = tile_range_for_bbox(
            area.west, area.south, area.east, area.north, zoom
        )
        total += (x_max - x_min + 1) * (y_max - y_min + 1)
    return total


def _refused(words: str) -> MapAdminRefused:
    return MapAdminRefused(words, status=422)


def resolve_host(host: str) -> list[str]:
    """Every address `host` resolves to now, or none where it does not resolve (a test stands
    in)."""
    import socket

    try:
        return sorted({str(info[4][0]) for info in socket.getaddrinfo(host, None)})
    except (OSError, UnicodeError):
        return []


def _literal_ip(host: str) -> ipaddress.IPv4Address | ipaddress.IPv6Address | None:
    """`host` read as an IP address in any form a resolver takes: dotted, IPv6, and the short,
    hexadecimal and whole-number IPv4 forms (`127.1`, `0x7f.1`, `2130706433`)."""
    import socket

    try:
        return ipaddress.ip_address(host.strip("[]"))
    except ValueError:
        pass
    try:
        return ipaddress.IPv4Address(socket.inet_aton(host))
    except OSError:
        return None


def _is_inside(ip: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    """Inside as the connector reads judge it (`schemas.sources.address_is_inside`: shared space
    (100.64.0.0/10), NAT64 and 6to4 addresses judged by the IPv4 address they carry, and so on),
    and also as this check has always judged it, so that no address it refused before is taken
    now: an address carrying a public IPv4 one (NAT64, 6to4) stays refused, failing closed."""
    if address_is_inside(ip):
        return True
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
    return any((ip.is_loopback, ip.is_link_local, ip.is_private, ip.is_reserved,
                ip.is_unspecified, ip.is_multicast))  # fmt: skip


def host_inside(host: str) -> bool:
    """Whether `host` is, or now resolves to, an address inside the deployment or its network."""
    ip = _literal_ip(host)
    if ip is not None:
        return _is_inside(ip)
    resolved = [_literal_ip(a) for a in resolve_host(host)]
    return any(_is_inside(r) for r in resolved if r is not None)


def _checked_address(provider_id: str, address: str, *, resolve: bool = True) -> None:
    """An address *Admin › Maps* may give the Conduit (ADR-147 decision 2a): `file://` under the
    tiles folder, or `http(s)` to a host name outside the deployment — never a host or port the
    template fills in, `localhost`, an IP address in any form that is loopback, link-local (a
    cloud's metadata service), private or reserved, a name with no dot once a trailing one is
    dropped (a service of the deployment's own: `postgres.`, `keycloak`), a name that resolves to
    any of those now, credentials in the address, or a key typed into it. The host is looked up
    again before every fetch of a provider not exactly as `osprey.yaml` gives it (`host_inside`),
    since DNS can change in between."""
    from urllib.parse import parse_qsl, urlsplit

    where = f"The provider {_shown(provider_id)}'s address"
    if address.startswith("file://"):
        path = address.removeprefix("file://")
        if ".." in Path(path).parts or not path.startswith(f"{TILES_CONTAINER_PATH}/"):
            raise _refused(
                f"{where} is a local file outside the tiles folder ({TILES_CONTAINER_PATH})."
            )
        return
    raw = urlsplit(address)
    if raw.scheme not in ("http", "https"):
        raise _refused(f"{where} must be an https or http address, or a file in the tiles folder.")
    if "{" in raw.netloc or "}" in raw.netloc:
        raise _refused(f"{where} fills its host or port from the template; write them out.")
    if "{credential}" in raw.path or "{credential}" in raw.fragment:
        raise _refused(
            f"{where} carries its key outside the query; put {{credential}} in the query."
        )
    if raw.username or raw.password:
        raise _refused(
            f"{where} carries a user name or password; set a key in Admin › Maps instead."
        )
    for name, value in parse_qsl(raw.query, keep_blank_values=True):
        if re.search(r"key|token|secret|sig|password|auth", name, re.I) and value != "{credential}":
            raise _refused(
                f"{where} has a key typed into it ({_shown(name)}); write {{credential}} there and "
                "set the key with Enter key, so it is kept out of the address."
            )
    host = (raw.hostname or "").rstrip(".")
    try:
        raw.port
    except ValueError:
        raise _refused(f"{where} has a port that is not a number.") from None
    if host == "localhost" or host.endswith(".localhost"):
        raise _refused(f"{where} names this machine; name the provider's host in full.")
    if _literal_ip(host) is not None:
        if host_inside(host):
            raise _refused(
                f"{where} is inside this deployment or its network; name a host outside it."
            )
        return
    if "." not in host:
        raise _refused(
            f"{where} names a host inside this deployment (a name with no dot); name the "
            "provider's host in full."
        )
    if resolve and host_inside(host):
        raise _refused(
            f"{where} names a host that resolves inside this deployment or its network; name a "
            "host outside it."
        )


def admissible(provider: MapProvider, before: MapProvider | None) -> None:
    """What *Admin › Maps* may set (ADR-147 decision 2a). **An `env:` reference is the installer's
    alone**: one added or changed here would let a holder of `manage_geospatial` send any of the
    Conduit's own secrets (its database password, its token-exchange secret) to an address of their
    choosing, so a provider added here has none, and an edit keeps the one `osprey.yaml` gave. Its
    addresses are held to `_checked_address`. A key goes only to a provider the Conduit fetches."""
    kept = before.credential if before is not None else None
    if provider.credential != kept:
        raise _refused(
            "A provider's key is set in Admin › Maps with Enter key, never by naming one of the "
            "Conduit's settings here; an installer's reference in osprey.yaml stays as it is."
        )
    if kept is not None and before is not None and address_of(provider) != address_of(before):
        # The independent review's blocker: the installer's key is bound to the installer's
        # address as an Admin key is to its own (decision 2), so the edit is refused.
        raise _refused(
            "This provider's key comes from the installer's settings, so its address is changed "
            "in osprey.yaml, not here; or add a provider of your own and enter its key."
        )
    for address in (provider.source, provider.endpoint):
        if address is not None:
            _checked_address(provider.id, address)
    if provider.profile is not None:
        raise _refused("A ready-made provider profile is set in osprey.yaml, not here.")
    if provider.needs_key and provider.proxy == "none":
        raise _refused(
            "A provider that takes a key must be fetched by the Conduit: fetched by the browser, "
            "its key would be in every analyst's browser."
        )


#: A PMTiles v3 header (github.com/protomaps/PMTiles, spec/v3): 127 bytes, little-endian.
_PMTILES_HEADER = 127


def check_tile_file(path: Path, shown: str) -> tuple[int, int]:
    """WP part A, M1b ("Check it and add it", for a tile file on this server): the file reads
    as tiles, or the words why not. Its PMTiles v3 header is read: the magic and version, tiles
    addressed, a level range the right way round, and the tile data the header says is there
    present in the file. Answers the file's lowest and highest levels."""
    try:
        with path.open("rb") as f:
            header = f.read(_PMTILES_HEADER)
        size = path.stat().st_size
    except OSError as error:
        why = error.strerror or "it is not there"
        raise _refused(f"The tile file {shown} could not be read: {why}.") from None
    unreadable = f"The file {shown} is not a tile file this service can read"
    if len(header) < _PMTILES_HEADER or header[:7] != b"PMTiles" or header[7] != 3:
        raise _refused(f"{unreadable} (a PMTiles file, version 3).")
    data_offset, data_length = struct.unpack_from("<QQ", header, 56)
    (addressed,) = struct.unpack_from("<Q", header, 72)
    low, high = header[100], header[101]
    if low > high or high > 24:
        raise _refused(f"{unreadable}: its levels run from {low} to {high}.")
    if addressed == 0:
        raise _refused(f"The tile file {shown} holds no tiles.")
    if data_offset + data_length > size:
        raise _refused(
            f"The tile file {shown} is cut short: it has less tile data than it says it holds."
        )
    return low, high


def _container_file(source: str | None) -> Path | None:
    if source is None or not source.startswith("file://"):
        return None
    return Path(source.removeprefix("file://"))


def _now() -> datetime:
    return datetime.now(UTC)


# --- the service --------------------------------------------------------------------------------


class MapAdmin:
    def __init__(
        self,
        *,
        installed: MapConfig,
        approved: Sequence[MapProvider] = (),
        settings_file: MapSettingsFile,
        key_file: MapKeyFile,
        audit: MapAdminAudit,
        tiles_root: Path = Path(TILES_CONTAINER_PATH),
        tile_store: Callable[[], TileStore] = ObjectTileStore,
        http_get: Callable[[str], Awaitable[bytes]] | None = None,
        now: Callable[[], datetime] = _now,
        java: Callable[[str], str | None] = shutil.which,
        tiles_per_second: float = 10.0,
    ) -> None:
        self._installed = installed
        #: R105 (ADR-147 Amendment 7): the only hosted addresses *Admin › Maps* may add.
        self._approved = list(approved)
        self._file = settings_file
        self._keys = key_file
        self._audit = audit
        self._tiles_root = tiles_root
        self._tile_store = tile_store
        self._http_get = http_get
        self._now = now
        self._java = java
        #: ADR-147 decision 5: a run fetches at most this many tiles a second from a provider.
        self._pause = 1 / tiles_per_second
        self._sleep: Callable[[float], Awaitable[None]] = asyncio.sleep
        self._stamp: float | None = None
        self._settings = MapSettings()
        self._exclusive = _Exclusive(settings_file.path.parent, ".maps.lock")
        self._running = asyncio.Lock()
        self._fresh()

    # --- reading --------------------------------------------------------------------------

    @property
    def tiles_root(self) -> Path:
        return self._tiles_root

    def _fresh(self) -> None:
        stamp = self._file.stamp()
        if stamp != self._stamp or stamp is None:
            try:
                self._settings = self._file.load()
            except (ValidationError, ValueError, OSError) as unreadable:
                # A restored or hand-edited maps file that does not validate must not take the map
                # away from every analyst: `osprey.yaml`'s is served, and the log says why.
                log.warning(
                    "the maps file %s cannot be read (%s); serving osprey.yaml's map",
                    self._file.path,
                    type(unreadable).__name__,
                )
                self._settings = MapSettings()
            self._stamp = stamp

    @property
    def settings(self) -> MapSettings:
        self._fresh()
        return self._settings

    def config(self) -> MapConfig:
        """What the map serves: the maps file's once *Admin › Maps* has changed it, else
        `osprey.yaml`'s; the maps file vetted as it is read (`_vetted`), whoever wrote it."""
        held = self.settings.map
        return self._vetted(held) if held is not None else self._installed

    def _vetted(self, held: MapConfig) -> MapConfig:
        """A maps file held to what *Admin › Maps* may name (ADR-147 decision 2a), since one
        restored or edited by hand never passed `admissible`. A provider exactly as `osprey.yaml`
        gives it is the installer's and stands. Any other: an `env:` reference stands only where
        `osprey.yaml` gives the same provider the same reference at the same address, and is
        otherwise removed; an address `admissible` would refuse leaves the provider out. Each is
        logged by its id."""
        installed = {p.id: p for p in self._installed.providers}
        kept: list[MapProvider] = []
        for provider in held.providers:
            theirs = installed.get(provider.id)
            if theirs is not None and theirs == provider:
                kept.append(provider)
                continue
            if not self.listed(provider):
                log.warning(
                    "maps file: provider %s left out, its address not approved", provider.id
                )
                continue
            if provider.credential is not None and not (
                theirs is not None
                and theirs.credential == provider.credential
                and address_of(theirs) == address_of(provider)
            ):
                log.warning("maps file: provider %s's env: reference removed", provider.id)
                provider = provider.model_copy(update={"credential": None})
            try:
                for address in (provider.source, provider.endpoint):
                    if address is not None:
                        # No lookup here (every request reads the map); the fetch looks it up.
                        _checked_address(provider.id, address, resolve=False)
            except MapAdminRefused:
                log.warning("maps file: provider %s left out, its address refused", provider.id)
                continue
            kept.append(provider)
        if not kept:
            return self._installed
        ids = {p.id for p in kept}
        default = held.default if held.default in ids else kept[0].id
        return MapConfig(default=default, providers=kept)

    def listed(self, provider: MapProvider) -> bool:
        """R105 (ADR-147 Amendment 7): whether a provider's address may be served from what *Admin
        › Maps* holds: a tile file on this server, or exactly an approved entry's address. Never an
        address typed in."""
        hosted = [
            a
            for a in (provider.source, provider.endpoint)
            if a is not None and not a.startswith("file://")
        ]
        return not hosted or any(address_of(p) == address_of(provider) for p in self._approved)

    def _refuse_unlisted(self, provider: MapProvider) -> None:
        if not self.listed(provider) and not self.installers(provider):
            raise _refused(
                "A tile server is added only from this deployment's approved list, never by its "
                "address; the list is kept in osprey.yaml by the deployment's owner."
            )

    def installers(self, provider: MapProvider) -> bool:
        """Whether a provider is exactly as `osprey.yaml` gives it: the installer's choice, which
        may name an address inside its own network (a corporate WMTS), and is not looked up
        again."""
        return any(p == provider for p in self._installed.providers)

    def refuse_inside(self, provider: MapProvider) -> None:
        """Before a fetch for a provider *Admin › Maps* gave: its host looked up again, and refused
        in words if it now resolves inside the deployment (ADR-147 decision 2a)."""
        from urllib.parse import urlsplit

        if self.installers(provider):
            return
        for address in (provider.source, provider.endpoint):
            if address is None or address.startswith("file://"):
                continue
            host = (urlsplit(address).hostname or "").rstrip(".")
            if host_inside(host):
                raise MapAdminRefused(
                    f"The map provider {_shown(provider.id)}'s host is inside this deployment or "
                    "its network now, so its tiles are not fetched.",
                    status=502,
                )

    def provider(self, provider_id: str) -> MapProvider:
        found = next((p for p in self.config().providers if p.id == provider_id), None)
        if found is None:
            raise MapAdminRefused(f"There is no map provider {_shown(provider_id)}.", status=404)
        return found

    def key_for(self, provider_id: str) -> str | None:
        """The key set in *Admin › Maps* for a provider, for the tile proxy alone, and only while
        the provider's address is the one it was entered for."""
        record = self._keys.load().get(provider_id)
        if record is None:
            return None
        provider = next((p for p in self.config().providers if p.id == provider_id), None)
        if provider is None or record.address != address_of(provider):
            return None
        return record.key.get_secret_value()

    def _key_state(self, provider: MapProvider, keys: Mapping[str, KeyRecord]) -> MapKeyState:
        record = keys.get(provider.id)
        if record is not None and record.address == address_of(provider):
            return "set"
        if provider.credential is not None:
            return "env" if os.environ.get(provider.credential.removeprefix("env:")) else "none"
        return "none"

    def _state(
        self, provider: MapProvider, key_state: MapKeyState, moved: bool = False
    ) -> tuple[str, bool]:
        if provider.profile is not None:
            return (
                "A ready-made provider profile: the tile proxy does not serve profiles yet.",
                False,
            )
        local = _container_file(provider.source)
        if local is not None and provider.proxy == "none":
            if not local.is_file():
                return "Its local file is not built yet.", False
            return "Ready: a local file on this deployment.", True
        if provider.needs_key and key_state == "none":
            if moved:
                return "Its key was entered for another address: enter it again.", False
            return "Needs a key: none is set.", False
        if provider.proxy != "none":
            cached = " and cached" if provider.cache is not None else ""
            return f"Ready: fetched through the Conduit{cached}.", True
        return "Ready: fetched by the browser.", True

    def _folder(self) -> Path:
        return self._tiles_root / BUILT_FOLDER

    def _checked_file(self, provider: MapProvider) -> MapProvider:
        """A base map from a tile file (WP part A, M1b): its file is one of the map folder's and
        reads as tiles, and its levels are the file's own. Any other source is as it was."""
        local = _container_file(provider.source)
        if local is None:
            return provider
        name = local.name
        in_folder = str(local).startswith(f"{TILES_CONTAINER_PATH}/{BUILT_FOLDER}/")
        if not in_folder or not name.endswith(".pmtiles") or not (self._folder() / name).is_file():
            raise _refused(f"The tile file {_shown(name)} is not in the service's map folder.")
        low, high = check_tile_file(self._folder() / name, _shown(name))
        return provider.model_copy(update={"zoom_min": low, "zoom_max": high})

    def map_files(self) -> list[MapFolderFile]:
        """The map folder's tile files, by name, each with the base map whose source it is."""
        users: dict[str, str] = {}
        for p in self.config().providers:
            local = _container_file(p.source)
            if local is not None:
                users[local.name] = p.id
        try:
            found = self._folder().iterdir()
            names = sorted(f.name for f in found if f.is_file() and f.suffix == ".pmtiles")
        except OSError:
            return []
        prefix = f"file://{TILES_CONTAINER_PATH}/{BUILT_FOLDER}/"
        return [MapFolderFile(name=n, source=prefix + n, used_by=users.get(n)) for n in names]

    def basemap(self) -> BasemapState:
        from scripts.build_local_basemap import GEOFABRIK_REGIONS

        basemaps: list[LocalBasemap] = []
        for provider in self.config().providers:
            local = _container_file(provider.source)
            if local is None:
                continue
            try:
                info = local.stat()
                basemaps.append(LocalBasemap(
                    provider_id=provider.id, file=local.name, built=True,
                    size_bytes=info.st_size,
                    built_at=datetime.fromtimestamp(info.st_mtime, UTC),
                ))  # fmt: skip
            except OSError:
                basemaps.append(LocalBasemap(provider_id=provider.id, file=local.name, built=False))
        fonts = [f for f in GLYPH_FONTS if (self._tiles_root / "fonts" / f / "0-255.pbf").is_file()]
        builder, ready = builder_state(self._tiles_root, self._java)
        return BasemapState(
            files=self.map_files(),
            basemaps=basemaps, glyphs_installed=len(fonts) == len(GLYPH_FONTS),
            glyph_fonts=list(GLYPH_FONTS), builder_ready=ready, builder_state=builder,
            regions=sorted(GEOFABRIK_REGIONS),
        )  # fmt: skip

    def next_run_at(self) -> datetime | None:
        settings = self.settings
        every = settings.schedule.every_hours
        if every is None or not settings.areas:
            return None
        last = max((r.at for r in settings.runs), default=None)
        return self._now() if last is None else last + timedelta(hours=every)

    def due(self) -> bool:
        at = self.next_run_at()
        return at is not None and at <= self._now()

    def view(self) -> MapsAdminView:
        config = self.config()
        keys = self._keys.load()
        providers = []
        for p in config.providers:
            key_state = self._key_state(p, keys)
            record = keys.get(p.id)
            words, ready = self._state(
                p, key_state, moved=record is not None and key_state != "set"
            )
            record = record if key_state == "set" else None
            providers.append(AdminMapProvider(
                provider=p, tier=tier_of(p), key_state=key_state, needs_key=p.needs_key,
                key_set_at=record.at if record else None, key_set_by=record.by if record else None,
                state=words, ready=ready,
            ))  # fmt: skip
        settings = self.settings
        runs = {r.area: r for r in settings.runs}
        return MapsAdminView(
            default=config.default,
            providers=providers,
            changed_in_admin=settings.map is not None,
            approved=[
                ApprovedServer(
                    id=p.id, label=p.label, attribution=p.attribution, licence_id=p.licence.id
                )
                for p in self._approved
            ],
            basemap=self.basemap(),
            areas=[
                PrefetchAreaView(area=a, tiles=area_tiles(a), last_run=runs.get(a.name))
                for a in settings.areas
            ],
            schedule=settings.schedule,
            next_run_at=self.next_run_at(),
        )

    async def history(self) -> list[MapAdminEntry]:
        return await self._audit.recent()

    # --- changing -------------------------------------------------------------------------

    async def _record(
        self, by: str, action: MapAdminAction, provider: str | None,
        changes: dict[str, dict[str, object]] | None = None, outcome: str = "done",
    ) -> None:  # fmt: skip
        await self._audit.record(MapAdminEntry(
            at=self._now(), by=by, action=action, provider=provider, changes=changes or {},
            outcome=outcome,
        ))  # fmt: skip

    def _note_keys(self, keys: Mapping[str, KeyRecord]) -> None:
        settings = self._file.load()
        self._file.save(settings.model_copy(update={"keys_held": sorted(keys)}))
        self._fresh()

    def _save_map(self, config: MapConfig) -> None:
        settings = self._file.load()
        self._file.save(settings.model_copy(update={"map": config}))
        self._fresh()

    def _validated(self, default: str, providers: list[MapProvider]) -> MapConfig:
        try:
            return MapConfig(default=default, providers=providers)
        except ValidationError as invalid:
            raise MapAdminRefused(refusal_words(invalid, set()), status=422) from None

    async def add_provider(self, by: str, provider: MapProvider) -> MapsAdminView:
        async with self._exclusive:
            self._fresh()
            config = self.config()
            if any(p.id == provider.id for p in config.providers):
                raise MapAdminRefused(f"There is already a map provider {_shown(provider.id)}.")
            await asyncio.to_thread(admissible, provider, None)  # looks hosts up: off the loop
            self._refuse_unlisted(provider)
            provider = await asyncio.to_thread(self._checked_file, provider)
            self._save_map(self._validated(config.default, [*config.providers, provider]))
            fields = provider.model_dump(mode="json", exclude_none=True)
            await self._record(by, "provider_added", provider.id, {
                "tier": {"old": None, "new": tier_of(provider)},
                **{k: {"old": None, "new": v} for k, v in sorted(fields.items())},
            })  # fmt: skip
        return self.view()

    async def add_approved(self, by: str, server_id: str) -> MapsAdminView:
        """R105: a tile server added from the approved list by its entry's id, exactly as the list
        gives it; an id the list does not hold is a 404."""
        entry = next((p for p in self._approved if p.id == server_id), None)
        if entry is None:
            raise MapAdminRefused(
                f"There is no approved tile server {_shown(server_id)}.", status=404
            )
        return await self.add_provider(by, entry)

    async def edit_provider(
        self, by: str, provider_id: str, provider: MapProvider
    ) -> MapsAdminView:
        async with self._exclusive:
            self._fresh()
            config = self.config()
            old = self.provider(provider_id)
            if provider.id != provider_id:
                raise MapAdminRefused("A provider's id cannot be changed; add a new provider.")
            await asyncio.to_thread(admissible, provider, old)  # looks hosts up: off the loop
            self._refuse_unlisted(provider)
            providers = [provider if p.id == provider_id else p for p in config.providers]
            self._save_map(self._validated(config.default, providers))
            before, after = old.model_dump(mode="json"), provider.model_dump(mode="json")
            changes = {
                k: {"old": before.get(k), "new": after.get(k)}
                for k in sorted(set(before) | set(after)) if before.get(k) != after.get(k)
            }  # fmt: skip
            # A changed address never receives the key held for the old one (as *Models* does).
            moved = address_of(old) != address_of(provider)
            keys = self._keys.load()
            if moved and provider_id in keys:
                del keys[provider_id]
                self._keys.save(keys)
                self._note_keys(keys)
                changes["key"] = {"old": "set", "new": "removed: the address changed"}
            await self._record(by, "provider_edited", provider_id, changes)
        return self.view()

    async def remove_provider(self, by: str, provider_id: str) -> MapsAdminView:
        async with self._exclusive:
            self._fresh()
            config = self.config()
            self.provider(provider_id)
            if provider_id == config.default:
                raise MapAdminRefused(
                    "The map opens on this provider. Choose another default before removing it."
                )
            if any(a.provider_id == provider_id for a in self.settings.areas):
                raise MapAdminRefused(
                    "A prefetch area uses this provider. Remove the area before the provider."
                )
            keys = self._keys.load()
            if provider_id in keys:
                del keys[provider_id]
                self._keys.save(keys)
                self._note_keys(keys)
            self._save_map(
                self._validated(
                    config.default, [p for p in config.providers if p.id != provider_id]
                )
            )
            await self._record(by, "provider_removed", provider_id)
        return self.view()

    async def set_default(self, by: str, default: str) -> MapsAdminView:
        async with self._exclusive:
            self._fresh()
            config = self.config()
            self.provider(default)
            self._save_map(self._validated(default, list(config.providers)))
            await self._record(by, "default_changed", default, {
                "default": {"old": config.default, "new": default},
            })  # fmt: skip
        return self.view()

    async def set_key(self, by: str, provider_id: str, key: SecretStr) -> MapsAdminView:
        async with self._exclusive:
            self._fresh()
            provider = self.provider(provider_id)
            if not provider.needs_key:
                raise MapAdminRefused(
                    "This provider takes no key: its address has no {credential}, and it names "
                    "no credential or credential_param. Edit it first if it should."
                )
            if provider.profile is not None or provider.proxy == "none":
                raise MapAdminRefused(
                    "Only a provider the Conduit fetches takes a key here: this one is fetched by "
                    "the browser, or comes from a ready-made profile, so a key would never be used."
                )
            keys = self._keys.load()
            replaced = provider_id in keys
            keys[provider_id] = KeyRecord(
                key=key, at=self._now(), by=by, address=address_of(provider)
            )
            self._keys.save(keys)
            self._note_keys(keys)
            await self._record(by, "key_set", provider_id, {
                "key": {"old": "set" if replaced else "none", "new": "set"},
            })  # fmt: skip
        return self.view()

    async def remove_key(self, by: str, provider_id: str) -> MapsAdminView:
        async with self._exclusive:
            self._fresh()
            self.provider(provider_id)
            keys = self._keys.load()
            if provider_id not in keys:
                raise MapAdminRefused("No key is set for this provider in Admin.", status=404)
            del keys[provider_id]
            self._keys.save(keys)
            self._note_keys(keys)
            await self._record(by, "key_removed", provider_id, {
                "key": {"old": "set", "new": "none"},
            })  # fmt: skip
        return self.view()

    def _checked_area(self, area: PrefetchArea) -> None:
        provider = self.provider(area.provider_id)
        if provider.proxy == "none" or provider.cache is None:
            raise MapAdminRefused(
                f"The area {_shown(area.name)} names a provider whose tiles are not fetched and "
                "cached by the Conduit, so there is nothing to fetch ahead for it."
            )
        tiles = area_tiles(area)
        if tiles > MAX_AREA_TILES:
            raise MapAdminRefused(
                f"The area {_shown(area.name)} covers {tiles:,} tiles over its zooms; at most "
                f"{MAX_AREA_TILES:,} are fetched for one area. Make it smaller or lower its "
                "highest zoom.",
                status=422,
            )

    async def set_areas(self, by: str, areas: Sequence[PrefetchArea]) -> MapsAdminView:
        async with self._exclusive:
            self._fresh()
            names = [a.name for a in areas]
            if len(set(names)) != len(names):
                raise MapAdminRefused("Two prefetch areas have the same name.", status=422)
            for area in areas:
                self._checked_area(area)
            settings = self._file.load()
            old = {a.name for a in settings.areas}
            kept = [r for r in settings.runs if r.area in names]
            self._file.save(settings.model_copy(update={"areas": list(areas), "runs": kept}))
            self._fresh()
            await self._record(by, "areas_changed", None, {
                "areas": {"old": sorted(old), "new": sorted(names)},
            })  # fmt: skip
        return self.view()

    async def set_schedule(self, by: str, schedule: PrefetchSchedule) -> MapsAdminView:
        async with self._exclusive:
            self._fresh()
            settings = self._file.load()
            old = settings.schedule.every_hours
            self._file.save(settings.model_copy(update={"schedule": schedule}))
            self._fresh()
            await self._record(by, "schedule_changed", None, {
                "every_hours": {"old": old, "new": schedule.every_hours},
            })  # fmt: skip
        return self.view()

    async def register_local(self, by: str, provider_id: str, label: str, file: str) -> None:
        """A built basemap's provider, in the maps file (`osprey.yaml` is read-only in the Conduit):
        added, or its source pointed at the new file."""
        source = f"file://{TILES_CONTAINER_PATH}/{BUILT_FOLDER}/{file}"
        async with self._exclusive:
            self._fresh()
            config = self.config()
            existing = next((p for p in config.providers if p.id == provider_id), None)
            if existing is not None:
                provider = existing.model_copy(update={"source": source})
                providers = [provider if p.id == provider_id else p for p in config.providers]
            else:
                provider = MapProvider.model_validate({
                    "id": provider_id, "label": label, "kind": "vector", "source": source,
                    "style": "bundled:osprey-dark", "attribution": "© OpenStreetMap contributors",
                    "licence": {"id": "ODbL-1.0", "redistributable": True, "client_scope": "open"},
                })  # fmt: skip
                providers = [*config.providers, provider]
            self._save_map(self._validated(config.default, providers))
            await self._record(
                by, "basemap_built", provider_id, {"file": {"old": None, "new": file}}
            )

    async def record_verify(self, by: str, issues: int) -> None:
        await self._record(by, "basemap_verified", None, outcome=f"{issues} issues")

    # --- prefetch -------------------------------------------------------------------------

    async def run_prefetch(self, by: str) -> list[PrefetchRun]:
        """Every area once, one run at a time in this process. A failure is said in fixed words on
        its own area's run and the next area goes on; the provider's own words and address are
        never kept (a tile URL may carry a key)."""
        from .tile_cache import cache_key_for
        from .tile_proxy import build_upstream_url, fetch_tile

        if self._running.locked():
            raise MapAdminRefused("Prefetch is already running.")
        async with self._running:
            areas = list(self.settings.areas)
            store = self._tile_store()
            runs: list[PrefetchRun] = []
            for area in areas:
                fetched = cached = 0
                failed: str | None = None
                try:
                    self._checked_area(area)
                    provider = self.provider(area.provider_id)
                    assert provider.cache is not None  # `_checked_area`
                    await asyncio.to_thread(self.refuse_inside, provider)  # off the loop
                    key = self.key_for(provider.id)
                    for zoom in range(area.zoom_min, area.zoom_max + 1):
                        x0, x1, y0, y1 = tile_range_for_bbox(
                            area.west, area.south, area.east, area.north, zoom
                        )
                        for x, y in tiles_in_range(x0, x1, y0, y1):
                            object_key = cache_key_for(provider.id, zoom, x, y)
                            # The object store is called synchronously: off the event loop.
                            held = await asyncio.to_thread(
                                store.read, object_key, provider.cache.ttl_days
                            )
                            if held is not None:
                                cached += 1
                                continue
                            if fetched:
                                await self._sleep(self._pause)
                            url = build_upstream_url(provider, zoom, x, y, key=key)
                            data = (
                                await fetch_tile(url) if self._http_get is None
                                else await fetch_tile(url, http_get=self._http_get)
                            )  # fmt: skip
                            await asyncio.to_thread(store.write, object_key, data)
                            fetched += 1
                except MapAdminRefused as refused:
                    failed = refused.words
                except Exception as error:  # noqa: BLE001 - said in fixed words, next area goes on
                    failed = _failure_words(error)
                    log.warning("prefetch of an area stopped: %s", type(error).__name__)
                runs.append(PrefetchRun(
                    area=area.name, provider_id=area.provider_id, at=self._now(),
                    tiles_fetched=fetched, tiles_already_cached=cached, failed=failed,
                ))  # fmt: skip
            async with self._exclusive:
                settings = self._file.load()
                done = {r.area for r in runs}
                kept = [r for r in settings.runs if r.area not in done]
                self._file.save(settings.model_copy(update={"runs": [*kept, *runs]}))
                self._fresh()
            await self._record(by, "prefetch_run", None, {
                "tiles_fetched": {"old": None, "new": sum(r.tiles_fetched for r in runs)},
            }, outcome="done" if all(r.failed is None for r in runs)
               else "some areas failed")  # fmt: skip
            return runs


def _failure_words(error: BaseException) -> str:
    from .credentials import MissingCredentialError
    from .tile_proxy import MissingMapKeyError, TileFetchFailed

    if isinstance(error, (MissingMapKeyError, MissingCredentialError)):
        return "The provider needs a key and none is set."
    if isinstance(error, TileFetchFailed):
        if error.too_large:
            return "The provider answered with something larger than any tile; nothing was kept."
        if error.status:
            return f"The provider refused a tile (HTTP {error.status})."
        return "The provider could not be reached."
    if isinstance(error, OSError):
        return "The provider could not be reached."
    import httpx

    if isinstance(error, httpx.HTTPStatusError):
        return f"The provider refused a tile (HTTP {error.response.status_code})."
    if isinstance(error, httpx.HTTPError):
        return "The provider could not be reached."
    return "The prefetch stopped on an unexpected answer; the Conduit's log names its kind."


def _shown(value: str) -> str:
    return repr(value) if _NAMEABLE.fullmatch(value) else "(that name)"


class PrefetchScheduler:
    """Runs every area when the schedule says it is due, checked once a minute, in the Conduit
    (ADR-147 decision 5). Two replicas may both run an area: the cache makes the second's fetches
    hits, so nothing is fetched twice for long."""

    def __init__(self, admin: MapAdmin, check_seconds: float = 60.0) -> None:
        self._admin = admin
        self._check = check_seconds
        self._task: asyncio.Task[None] | None = None

    def start(self) -> None:
        self._task = asyncio.create_task(self._loop())

    async def _loop(self) -> None:
        while True:
            await asyncio.sleep(self._check)
            try:
                if self._admin.due():
                    await self._admin.run_prefetch("schedule")
            except MapAdminRefused:
                pass  # already running
            except Exception as error:  # noqa: BLE001 - the schedule never stops unsaid
                log.warning("scheduled prefetch failed: %s", type(error).__name__)

    async def close(self) -> None:
        if self._task is not None:
            self._task.cancel()
            try:
                await self._task
            except (asyncio.CancelledError, Exception):  # noqa: BLE001 - shutdown goes on
                pass
            self._task = None


# --- the build, in the Conduit ------------------------------------------------------------------


def builder_state(
    tiles_root: Path, java_lookup: Callable[[str], str | None] | None = None
) -> tuple[str, bool]:
    """Whether the basemap can be built here, in words: Java and the planetiler jar in the tiles
    folder. Read from the tiles folder alone, so the tiles stage can ask it with no settings.
    `shutil.which` is looked up when called, not bound at import, so a test can stand in for it."""
    java = (java_lookup or shutil.which)("java") is not None
    jar = (tiles_root / PLANETILER_JAR).is_file()
    if java and jar:
        builder = "Ready: Java and the map builder are installed."
    elif not java and os.environ.get("OSPREY_PROFILE") == "cloud-platform":
        # ADR-148 decision 12: this profile's Conduit is built without Java. `ospreyflow map
        # build` runs in a local deployment's Conduit and the tiles bucket and its upload do
        # not exist yet (ADR-148 Amendment 1, "Left"), so neither is offered as a route.
        builder = (
            "On this platform the Conduit has no Java, so the basemap cannot be built here, "
            "and a basemap built elsewhere cannot yet be brought onto the platform. Until it "
            "can, the map uses its providers alone."
        )
    elif not java:
        builder = "Java is not installed in the Conduit, so the map cannot be built here."
    else:
        builder = (
            "The map builder (planetiler) is not in the tiles folder. Run `ospreyflow map "
            "build <region> --unit <unit> --planetiler-jar <path>` once to place it."
        )
    return builder, java and jar


async def build_basemap(
    admin: MapAdmin | None,
    *,
    by: str,
    region: str,
    load_places: Callable[[Path], Awaitable[tuple[int, int, int]]],
    progress: Callable[[str], None] = print,
    planetiler_runner: Callable[..., Path] | None = None,
    tiles_root: Path = Path(TILES_CONTAINER_PATH),
    settle: Callable[[], Awaitable[None]] | None = None,
    stage: str | None = None,
) -> tuple[str, int, int, int]:
    """The tier-1 build (`00_ARCHITECTURE.md` §1.2's one button): the region's extract, planetiler
    into the tiles folder, the OSM gazetteer loaded (`load_places`, which the caller runs in a
    graph transaction), and the provider registered in the maps file. Returns the file's name and
    the gazetteer's created, referenced and rejected counts. A region not in the list is refused
    by name; the jar is the tiles folder's own.

    **`stage`** (v0.6.0 item 10, for the demo's rebuild window): `"tiles"` downloads the extract,
    runs planetiler and saves the extract's settlements beside it (`PLACES_FILE`), loading and
    registering nothing, so a running deployment's map is unchanged; `"places"` loads that file's
    settlements and registers the provider, downloading and running nothing, and is refused in words
    when the tiles stage's files are not there. `None` is the whole build.

    **The build never reaches the network** (item 1b of the 0.7.5 UX phase, the owner's ruling
    R218): in lite the Conduit is on the internal network only, and stays so. The region's extract
    and planetiler's three sources are fetched and checked on the host, by `ospreyflow map build`
    (`scripts.fetch_map_sources`), into the tiles folder's `sources/`; one that is not there is
    refused here in words naming that command, before anything runs, and never downloaded."""
    import json

    from scripts.build_local_basemap import (
        FETCH_ON_THE_HOST,
        GEOFABRIK_REGIONS,
        SOURCES_FOLDER,
        MissingMapSourceError,
        extract_in,
        missing_sources,
        read_places,
        run_planetiler,
    )

    if region not in GEOFABRIK_REGIONS:
        raise MapAdminRefused(
            f"{_shown(region)} is not a region the map can be built for. "
            f"Known regions: {', '.join(sorted(GEOFABRIK_REGIONS))}.",
            status=422,
        )
    if admin is None and stage != "tiles":
        raise ValueError("only the tiles stage builds with no maps admin: it registers nothing")
    # Said before anything is fetched: Java is in the Conduit image (ADR-147 Amendment 2), but a
    # deployment built without it, or with no jar placed by the command line, says so here.
    if admin is not None:
        state = admin.basemap()  # read once, so the words and the readiness cannot disagree
        words, ready = state.builder_state, state.builder_ready
    else:
        words, ready = builder_state(tiles_root)
    if not ready:
        raise MapAdminRefused(words, status=409)
    if stage is not None and stage not in STAGES:
        raise MapAdminRefused(f"{_shown(stage)} is not a stage of the build: tiles or places.")
    jar = tiles_root / PLANETILER_JAR
    built = tiles_root / BUILT_FOLDER
    pmtiles = built / f"{region}.pmtiles"
    saved = built / "extracts" / PLACES_FILE.format(region=region)
    if stage == "places":
        if not (pmtiles.is_file() and saved.is_file()):
            raise MapAdminRefused(
                f"The {region} tiles and settlements are not built yet ({pmtiles.name} and "
                f"{saved.name} in the tiles folder's {BUILT_FOLDER} folder). Run the build with "
                "--stage tiles first.",
                status=409,
            )
        progress(f"Loading the settlements saved by the tiles stage ({saved.name})...")
        source = saved
    else:
        sources = tiles_root / SOURCES_FOLDER
        extract = extract_in(sources, region)
        missing = ([f"the {region} extract ({extract.name})"] if not extract.is_file() else [])
        missing += missing_sources(sources)
        if missing:
            raise MapAdminRefused(
                f"The {region} map cannot be built yet: {', '.join(missing)} "
                f"{'is' if len(missing) == 1 else 'are'} not in the tiles folder's "
                f"{SOURCES_FOLDER} folder. " + FETCH_ON_THE_HOST.format(region=region),
                status=409,
            )
        progress(f"Using the {region} extract and planetiler's sources the host fetched...")
        # The settlements file goes beside the tiles. The download made this folder until item 1b;
        # the build makes it now, inside `built/`, which is the Conduit's own to write.
        saved.parent.mkdir(parents=True, exist_ok=True)
        progress("Running planetiler...")
        # planetiler is blocking and long: it runs in a worker thread, so the Conduit goes on
        # answering, and the progress lines reach the stream as they are said.
        try:
            await asyncio.to_thread(
                planetiler_runner or run_planetiler, extract, pmtiles, jar_path=jar,
                sources_dir=sources,
            )  # fmt: skip
        except MissingMapSourceError as gone:  # taken away between the check and the run
            raise MapAdminRefused(str(gone), status=409) from gone
        if stage == "tiles":
            progress("Saving the extract's settlements for the places stage...")
            rows = await asyncio.to_thread(read_places, extract)
            saved.write_text(json.dumps(rows), encoding="utf-8")
            progress(f"Tiles built and {len(rows)} settlements saved; nothing is registered yet.")
            return pmtiles.name, 0, 0, 0
        source = extract
    progress("Loading the OSM-derived gazetteer...")
    created, referenced, rejected = await load_places(source)
    if settle is not None:
        # The places committed before the provider is registered, so the map never points at a
        # basemap whose gazetteer a failed commit lost (the independent review's minor 9).
        await settle()
    progress(
        f"Gazetteer: {created} places created, {referenced} already known, {rejected} rejected."
    )
    provider_id = f"osm-local-{region}"
    progress(f"Registering provider {provider_id}...")
    assert admin is not None  # the tiles stage returned above
    await admin.register_local(by, provider_id, f"OpenStreetMap ({region})", pmtiles.name)
    return pmtiles.name, created, referenced, rejected


# --- the command line, inside the Conduit's container -------------------------------------------


async def open_admin(
    environ: Mapping[str, str] = os.environ,
) -> tuple[MapAdmin, Callable[[], Awaitable[None]]]:
    """The admin as the Conduit makes it, for the command line: `osprey.yaml`'s map, the maps and
    key files, the Postgres audit."""
    from .config import PostgresConfig
    from .mapconfig_loader import load_approved_servers, load_map_config

    path = environ.get("OSPREY_CONFIG_PATH", "/app/osprey.yaml")
    installed = load_map_config(path)
    audit = await PostgresMapAdminAudit.connect(PostgresConfig.from_env().dsn)
    admin = MapAdmin(
        installed=installed, approved=load_approved_servers(path),
        settings_file=MapSettingsFile.from_env(environ),
        key_file=MapKeyFile.from_env(environ), audit=audit,
    )  # fmt: skip
    return admin, audit.close


def list_lines(view: MapsAdminView) -> list[str]:
    """`list`'s lines: each provider's id, tier, key state and state, the default marked; the local
    basemaps and glyphs; the areas. Never a key, never an address."""
    lines = []
    for p in view.providers:
        mark = " (default)" if p.provider.id == view.default else ""
        lines.append(f"{p.provider.id}{mark}  tier {p.tier}  key: {p.key_state}  {p.state}")
    for b in view.basemap.basemaps:
        lines.append(f"basemap {b.file}: {'built' if b.built else 'not built'}")
    lines.append(f"glyphs: {'installed' if view.basemap.glyphs_installed else 'not installed'}")
    lines.append(f"builder: {view.basemap.builder_state}")
    for a in view.areas:
        last = a.last_run
        ran = "never run" if last is None else (
            f"last run {last.at:%Y-%m-%d %H:%M} UTC, {last.tiles_fetched} fetched"
            + (f", {last.failed}" if last.failed else "")
        )  # fmt: skip
        lines.append(f"area {a.area.name}: {a.tiles} tiles, {ran}")
    return lines


def command_parser() -> argparse.ArgumentParser:
    """The command line every caller's argv meets (`ospreyflow map`, the set-up console): a build
    without `--unit` is refused here (ruling 8), so a test standing in for the container parses
    with this parser and refuses what it refuses (rule 15)."""
    parser = argparse.ArgumentParser(prog="python -m services.api.map_admin")
    sub = parser.add_subparsers(dest="verb", required=True)
    sub.add_parser("list")
    for verb in ("verify", "prefetch"):
        sub.add_parser(verb).add_argument("--by", required=True)
    build = sub.add_parser("build")
    build.add_argument("region")
    build.add_argument("--by", required=True)
    build.add_argument(
        "--unit", required=True,
        help="the unit that holds the gazetteer; checked by the places stage and a whole build, "
        "not by --stage tiles, which registers nothing and reaches no database",
    )  # fmt: skip
    build.add_argument("--stage", choices=STAGES, default=None)
    # WP part A, M1c: Admin › Maps' second routes. A key comes from `KEY_GIVEN` in the environment,
    # never an argument (where `ps` and a shell's history would keep it).
    key = sub.add_parser("key")
    key.add_argument("provider")
    key.add_argument("--by", required=True)
    remove_key = sub.add_parser("remove-key")
    remove_key.add_argument("provider")
    remove_key.add_argument("--by", required=True)
    add = sub.add_parser("add")
    add.add_argument("file", help="a tile file in the service's map folder")
    for flag in ("--label", "--credit", "--licence", "--by"):
        add.add_argument(flag, required=True)
    return parser


#: The environment variable a tile server's key is handed over in (`ospreyflow map key`).
KEY_GIVEN = "OSPREY_MAP_KEY_GIVEN"


async def _main(argv: Sequence[str]) -> int:
    args = command_parser().parse_args(argv)
    if args.verb == "build" and args.stage == "tiles":
        # Before the settings and the audit are opened: the tiles stage reads neither (P3).
        return await _tiles_here(args.region)
    admin, close = await open_admin()
    try:
        if args.verb == "list":
            print("\n".join(list_lines(admin.view())))
            return 0
        if args.verb == "prefetch":
            runs = await admin.run_prefetch(args.by)
            for run in runs:
                print(f"{run.area}: {run.tiles_fetched} fetched, {run.tiles_already_cached} "
                      f"already cached" + (f"; {run.failed}" if run.failed else ""))  # fmt: skip
            return 0 if all(r.failed is None for r in runs) else 1
        if args.verb == "verify":
            from scripts.verify_map import verify_map

            report = await verify_map(admin.config())
            await admin.record_verify(args.by, len(report.issues))
            for issue in report.issues:
                print(f"{issue.provider_id}: {issue.check}: {issue.detail}")
            print("Verify passed." if report.passed else "Verify found issues.")
            return 0 if report.passed else 1
        if args.verb == "build":
            return await _build_here(admin, args.by, args.region, args.unit, args.stage)
        if args.verb == "key":
            given = os.environ.get(KEY_GIVEN, "")
            if not given:
                print(f"No key was given ({KEY_GIVEN} is empty); nothing was set.", file=sys.stderr)
                return 1
            await admin.set_key(args.by, args.provider, SecretStr(given))
            print(f"The key for {args.provider} is set. It is never shown again.")
            return 0
        if args.verb == "remove-key":
            await admin.remove_key(args.by, args.provider)
            print(f"The key for {args.provider} is removed.")
            return 0
        if args.verb == "add":
            name = Path(args.file).name
            ident = re.sub(r"[^a-z0-9]+", "-", args.label.lower()).strip("-")[:100] or "map"
            provider = MapProvider.model_validate({
                "id": ident, "label": args.label, "kind": "vector", "style": "bundled:osprey-dark",
                "source": f"file://{TILES_CONTAINER_PATH}/{BUILT_FOLDER}/{name}",
                "attribution": args.credit, "proxy": "none",
                "licence": {"id": args.licence, "redistributable": False,
                            "client_scope": "per-deployment"},
            })  # fmt: skip
            await admin.add_provider(args.by, provider)
            print(f"{args.label} is checked and added, from {name}.")
            return 0
    except MapAdminRefused as refused:
        print(refused.words, file=sys.stderr)
        return 1
    finally:
        await close()
    return 1


async def _tiles_here(region: str) -> int:
    """`build --stage tiles` from the command line (v0.6.0 item 10; P3, the rebuild's rehearsal):
    the extract, planetiler and the saved settlements, into the tiles folder alone. It reads no
    `osprey.yaml`, maps settings or audit, checks no unit and opens no graph or store, so it runs
    as a bare `docker run` of the Conduit's image beside a running deployment, with only the
    tiles folder mounted. The places stage checks the unit, loads and registers."""

    async def never(_source: Path) -> tuple[int, int, int]:
        raise AssertionError("the tiles stage loads no places")

    try:
        name, _created, _referenced, _rejected = await build_basemap(
            None, by="", region=region, load_places=never, stage="tiles",
            tiles_root=Path(TILES_CONTAINER_PATH),
        )  # fmt: skip
    except MapAdminRefused as refused:
        print(refused.words, file=sys.stderr)
        return 1
    except Exception as error:  # noqa: BLE001 - said in words, exit 1
        print(f"The build stopped ({type(error).__name__}): {error}", file=sys.stderr)
        return 1
    print(f"Built {name} and saved its settlements; run --stage places to load them.")
    return 0


async def _analytics_if_free(
    scheme: HandlingScheme,
) -> tuple[AnalyticsPort | None, Callable[[], Awaitable[None]]]:
    """The Conduit's analytics store, opened as the Conduit opens it (`analytics_store`), so a
    build writes the places' points (v0.6.0 item 10). DuckDB is one process's at a time: while the
    Conduit runs it holds the file and the open is refused, and the build goes on without the
    points and says so (`NO_POINTS_HERE`); run with the Conduit stopped, as the demo's install step
    does, it writes them. ClickHouse is open to both."""
    import duckdb
    from services.api import analytics_store
    from services.api.config import DEFAULT_ANALYTICS_DB_PATH

    async def nothing() -> None:
        return None

    try:
        return await analytics_store.open_analytics(
            os.environ.get("OSPREY_ANALYTICS_ENGINE", "duckdb"),
            duckdb_path=os.environ.get("ANALYTICS_DB_PATH", DEFAULT_ANALYTICS_DB_PATH),
            handling_scheme=scheme,
        )
    except duckdb.IOException:
        return None, nothing


async def _build_here(
    admin: MapAdmin, by: str, region: str, unit: str, stage: str | None = None
) -> int:
    """`build` from the command line: the gazetteer loaded through the Conduit's own graph, held by
    `unit` (ADR-147 Amendment 2, the owner's ruling 8), which is checked before anything runs."""
    from services.api.map_places import DatasetsUnreachable, UnknownUnit, check_unit_from_env

    try:
        await check_unit_from_env(unit, region=region)
    except (UnknownUnit, DatasetsUnreachable) as refused:
        print(str(refused), file=sys.stderr)
        return 1
    from scripts.build_local_basemap import load_gazetteer
    from services.resolve.trigger import service_principal

    from adapters.graph_arcadedb.adapter import GraphArcadeDBAdapter
    from adapters.graph_arcadedb.client import ArcadeDBClient, ArcadeDBConfig
    from ontology.handling import load_uk_le_scheme
    from ontology.loader import load_default_ontology

    scheme = load_uk_le_scheme()
    # The Conduit's own system principal, as its other reference-data loads use; the person is the
    # maps' history's `by`.
    principal = service_principal(scheme)
    client = ArcadeDBClient(
        ArcadeDBConfig.from_env(os.environ.get("ARCADEDB_DATABASE", "ospreyflow"))
    )
    graph = GraphArcadeDBAdapter(client, scheme)
    ontology = load_default_ontology()
    await graph.apply_schema(ontology)
    analytics, close_analytics = await _analytics_if_free(scheme)

    async def load_places(extract: Path) -> tuple[int, int, int]:
        # ADR-147 Amendment 1: into the region's gazetteer dataset, as the Admin route's build; a
        # batch to a transaction, each committed by the load (v0.6.0 item 10).
        from services.api.map_places import gazetteer_dataset_id

        report = await load_gazetteer(
            extract, graph=graph, ontology=ontology, principal=principal,
            load_id=f"load-osm-gazetteer-{region}", dataset=gazetteer_dataset_id(region),
            unit=unit, analytics=analytics,
        )  # fmt: skip
        return report.nodes_created, report.nodes_referenced, len(report.rejections)

    async def settle() -> None:
        # ADR-147 Amendment 1, decision 2: the dataset registered once the places are committed (a
        # failed build leaves none), and the words about the points said after the load.
        from services.api.map_places import (
            NO_POINTS_HERE,
            DatasetsUnreachable,
            gazetteer_dataset_id,
            refresh_case_copies_from_env,
            register_gazetteer_dataset_from_env,
        )

        if analytics is None:
            print(NO_POINTS_HERE)
        try:
            await register_gazetteer_dataset_from_env(region, by=by, unit=unit)
            # ADR-147 Amendment 2: every case that added the gazetteer given its places again.
            cases = await refresh_case_copies_from_env(graph, scheme, gazetteer_dataset_id(region))
            print(f"Datasets given the places again: {cases}.")
        except DatasetsUnreachable as unreachable:
            # The places are committed; the build goes on, and says how to register them.
            print(str(unreachable), file=sys.stderr)

    try:
        name, created, referenced, rejected = await build_basemap(
            admin, by=by, region=region, load_places=load_places, settle=settle, stage=stage
        )
    except Exception as error:  # noqa: BLE001 - said in words, exit 1
        print(f"The build stopped ({type(error).__name__}): {error}", file=sys.stderr)
        return 1
    finally:
        await client.aclose()
        await close_analytics()
    print(
        f"Built {name}: {created} places created, {referenced} already known, {rejected} rejected."
    )
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    return asyncio.run(_main(list(argv if argv is not None else sys.argv[1:])))


if __name__ == "__main__":
    raise SystemExit(main())


__all__: list[str] = [
    "MapAdmin",
    "MapAdminRefused",
    "MapSettingsFile",
    "MapKeyFile",
    "InMemoryMapAdminAudit",
    "PostgresMapAdminAudit",
    "PrefetchScheduler",
    "build_basemap",
    "tier_of",
    "area_tiles",
]
