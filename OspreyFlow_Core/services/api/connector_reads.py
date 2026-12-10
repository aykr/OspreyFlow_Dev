"""Reading a SQL, API or JSON source into its one file in the dataset's folder (`06_DECISIONS.md`
ADR-140 Amendment 13; the redesign's phase 9).

A non-file source's `location` is its own file, `<ingest root>/uploaded/<dataset>/<name>.csv`. Each
read (at registration, then each *Refresh now*) writes that file whole with the rows it found, so
the source's pipelines run on it exactly as on any file: by its folder watch, by *Run now*, with the
run's raw rows, watermark and rule gate as built. An incremental SQL source's read takes only rows
past its cursor, so the file then holds only what is new.

**Secrets** are the deployment's: a connection names one, and its value is read here from
`OSPREY_CONNECTION_SECRET_<NAME>` (set in `deployment.env` by an operator), never stored, logged,
audited or sent back. **Egress**: an API connection reaches only hosts on `OSPREY_CONNECTOR_EGRESS`.
"""

from __future__ import annotations

import asyncio
import fnmatch
import ipaddress
import os
import re
import socket
import threading
import time
from collections.abc import Callable, Collection, Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

import asyncpg
import botocore.session
import httpx
import pyarrow.fs as pa_fs
from botocore.config import Config as BotoConfig
from botocore.exceptions import BotoCoreError, ClientError
from services.ingest.connectors import reads
from services.ingest.connectors.athena_connector import read_athena
from services.ingest.connectors.athena_connector import refused_request as athena_refused
from services.ingest.connectors.reads import (
    ConnectorRefused,
    ReadOverCap,
    ReadRows,
    check_egress,
    egress_allow_list,
    read_api,
    read_json,
    write_snapshot,
)
from services.ingest.connectors.s3_connector import ObjectStore, list_folder, read_s3
from services.ingest.connectors.sql_connector import (
    Connect,
    Reach,
    check_sql_connection,
    read_sql,
    tcp_reaches,
)

from conduit_common.s3 import S3Profile, s3_timeouts
from schemas.deployment import ConnectorSources, DeclaredAthenaSource
from schemas.sources import (
    ApiConnectionSettings,
    ApiRead,
    AthenaConnectionSettings,
    AthenaRead,
    Connection,
    ConnectionTest,
    IpAddress,
    JsonRead,
    Network,
    S3ConnectionSettings,
    S3Read,
    SourceTable,
    SqlConnectionSettings,
    SqlRead,
    address_is_inside,
    admitted_privately,
    carried_address,
    literal_ip,
    refuse_inside_host,
)

from .ingest_sources import UPLOAD_SUBDIR, ingest_root, is_inside

#: A non-file source's own name for its file: plain, lower case, no path.
SOURCE_NAME = re.compile(r"^[a-z0-9][a-z0-9_-]{0,62}$")


def declared_secrets() -> set[str]:
    """The connection secrets the operator declares in `osprey.yaml`'s `connectors.secrets`, as
    `apply` renders them (`OSPREY_CONNECTOR_SECRETS`): the names the Conduit alone is given, every
    other service having each blanked (the orchestrator's review of Amendment 15, item 9)."""
    raw = os.environ.get("OSPREY_CONNECTOR_SECRETS", "")
    return {name.strip() for name in raw.split(",") if name.strip()}


def secret_of(name: str | None) -> str | None:
    """A connection's secret, by its name, from the deployment's environment; only a name the
    operator declared, since only those are kept from every service but the Conduit."""
    if not name or name not in declared_secrets():
        return None
    return os.environ.get(f"OSPREY_CONNECTION_SECRET_{name}") or None


def resolve_host(host: str) -> list[str]:
    """What `host` resolves to now, in the resolver's own order, each address once: the order a
    client would try them in, IPv4 first where this machine has no IPv6 route (`AI_ADDRCONFIG`
    leaves out a family it cannot reach). Nothing when it does not resolve."""
    try:
        infos = socket.getaddrinfo(host, None, type=socket.SOCK_STREAM, flags=socket.AI_ADDRCONFIG)
    except (OSError, UnicodeError):
        return []
    found: list[str] = []
    for info in infos:
        address = str(info[4][0]).split("%", 1)[0]
        if address not in found:
            found.append(address)
    return found


class CloudS3Store:
    """A bucket as the S3 reader asks of it (`s3_connector.ObjectStore`): pyarrow's S3 filesystem
    opens objects and asks for the bucket; botocore's S3 client lists a folder a page at a time
    (`list_objects`), so a listing stops once it holds more than the cap (rule 2; the orchestrator's
    review of L1.9, round 1, item 8: pyarrow's listing has no limit and took a folder of any size
    whole before it was counted). Read-only: nothing here writes, copies or deletes."""

    def __init__(self, fs: pa_fs.FileSystem, client: Any) -> None:
        self.fs, self.client = fs, client

    def get_file_info(self, selector_or_path: Any, /) -> Any:
        return self.fs.get_file_info(selector_or_path)

    def open_input_stream(self, path: str, /) -> Any:
        return self.fs.open_input_stream(path)

    def list_objects(self, base: str, *, recursive: bool, limit: int) -> list[pa_fs.FileInfo]:
        """The objects under `base` (`<bucket>/<folder>`), no more than `limit` + 1: each page asks
        for no more than are still wanted, and the listing stops past `limit`. A folder marker (a
        zero-byte key ending `/`) is an object too and counts, so no listing of markers alone runs
        on unbounded (the lane's own reviewer, round 1); it is never read, having no file's name.
        One level (`recursive=False`) gives its folders as directories. A listing S3 says is cut
        short but gives no new token to go on from is refused, never looped on or read as whole.
        S3's refusals are botocore's errors, worded by `s3_connector.refused_by_s3`."""
        bucket, _, key = base.partition("/")
        ask: dict[str, Any] = {"Bucket": bucket, "Prefix": f"{key}/" if key else ""}
        if not recursive:
            ask["Delimiter"] = "/"
        found: list[pa_fs.FileInfo] = []
        while True:
            page = self.client.list_objects_v2(**ask, MaxKeys=min(1_000, limit + 1 - len(found)))
            for item in page.get("Contents", []):
                found.append(pa_fs.FileInfo(f"{bucket}/{item['Key']}", pa_fs.FileType.File,
                                            size=int(item["Size"])))  # fmt: skip
            for item in page.get("CommonPrefixes", []):
                found.append(pa_fs.FileInfo(f"{bucket}/{str(item['Prefix']).rstrip('/')}",
                                            pa_fs.FileType.Directory))  # fmt: skip
            if len(found) > limit or not page.get("IsTruncated"):
                return found
            token = page.get("NextContinuationToken")
            if not token or token == ask.get("ContinuationToken"):
                raise ConnectorRefused(
                    "the bucket's listing could not be followed past its first pages (S3 gave no "
                    "new place to go on from); nothing was read"
                )
            ask["ContinuationToken"] = token


def only_to(client: Any, service: str, host: str) -> Any:
    """`client` refuses to send any request to a host other than `host`, the one the egress check
    names (ADR-148 decision 7): whatever an endpoint resolver, a region redirect (S3 answers a
    bucket in another region with `PermanentRedirect`, which botocore may follow) or the
    environment would make of it (the orchestrator's review of L1.9, round 1). Refused before the
    request is sent; nothing is read."""

    def _refuse_elsewhere(request: Any, **_: Any) -> None:
        reached = (urlsplit(str(request.url)).hostname or "").lower()
        if reached != host:
            raise ConnectorRefused(
                f"the {service} client was about to reach {reached}, not {host}, the host the "
                "egress allow-list names (the bucket may be in another region than the connection "
                "names); nothing was read"
            )

    client.meta.events.register_first(f"before-send.{service}", _refuse_elsewhere)
    return client


def _cloud_config(**extra: Any) -> BotoConfig:
    return BotoConfig(connect_timeout=10, read_timeout=30,
                      retries={"max_attempts": 3, "mode": "standard"}, **extra)  # fmt: skip


def cloud_s3_store(
    settings: S3ConnectionSettings, *, profile: S3Profile = "background"
) -> CloudS3Store:
    """The bucket, signed in as the deployment's own cloud identity (L1.9; ADR-148): given no key,
    each SDK's own chain finds it (on the `cloud-platform` profile, the namespace's IAM role for
    service accounts). Never given one: no connection holds a key. Both the filesystem and the
    listing client have the endpoint named, never taken from the environment (`AWS_ENDPOINT_URL`),
    and address the bucket virtual-hosted, so the one host they reach is `settings.host()`, the one
    the egress check names (the lane review of L1.9). The botocore listing client is also held to it
    on every request (`only_to`); pyarrow's filesystem, which opens objects and asks for the bucket,
    by its arguments alone, since its requests are made in its C++ SDK where no Python hook reaches
    (whether that SDK follows a region redirect is part 2's check, against S3 itself). Unlike
    SQL and API, the checked addresses are not pinned: the SDK resolves the name itself, and the
    name is AWS's own, made from a checked region and bucket, never typed, so no one but AWS answers
    for it. `test_cloud_clients.py` proves each of these on the objects this builds. A source's
    read is ingest, `background`; *Test connection* is a person's, `interactive`
    (`conduit_common.s3`)."""
    endpoint = f"s3.{settings.region}.amazonaws.com"
    fs = pa_fs.S3FileSystem(
        region=settings.region, scheme="https", access_key=None, secret_key=None,
        endpoint_override=endpoint, force_virtual_addressing=True,
        allow_bucket_creation=False, allow_bucket_deletion=False,
        **s3_timeouts(profile),
    )  # fmt: skip
    client = botocore.session.get_session().create_client(
        "s3", region_name=settings.region, endpoint_url=f"https://{endpoint}",
        config=_cloud_config(s3={"addressing_style": "virtual"}),
    )  # fmt: skip
    return CloudS3Store(fs, only_to(client, "s3", settings.host()))


def cloud_athena_client(settings: AthenaConnectionSettings) -> Any:
    """botocore's Athena client, signed in as the deployment's own cloud identity (no key given,
    so botocore's own chain finds it) and sent to `settings.host()` alone, the host the egress check
    names, whatever an environment variable says (`only_to`)."""
    client = botocore.session.get_session().create_client(
        "athena", region_name=settings.region, endpoint_url=f"https://{settings.host()}",
        config=_cloud_config(),
    )  # fmt: skip
    return only_to(client, "athena", settings.host())


@dataclass
class Readers:
    """What a read reaches, so a test can stand a fixture in for each (rule 15: each refuses what
    the real one refuses)."""

    sql_connect: Connect = asyncpg.connect
    #: Whether a checked address answers over plain TCP, before asyncpg is given it.
    sql_reach: Reach = tcp_reaches
    http_transport: httpx.AsyncBaseTransport | None = None
    allowed_hosts: Collection[str] | None = None
    #: Where a connection may reach (`refuse_host`). A fixture on this machine (the leased stack's
    #: Postgres) stands one in that admits it; that is named wherever it is used.
    host_check: Callable[[str, str, Collection[str]], object] | None = None
    #: A bucket and an Athena client for a cloud connection (L1.9). A test stands in SeaweedFS with
    #: its own test credentials, or the recorded Athena; a deployment's sign in as its own identity.
    s3_store: Callable[[S3ConnectionSettings], ObjectStore] = cloud_s3_store
    #: The bucket for *Test connection*, a person's request (`conduit_common.s3`'s `interactive`).
    #: Left `None`, it is the deployment's own client in that profile, or `s3_store` where a test
    #: stands one in.
    s3_test_store: Callable[[S3ConnectionSettings], ObjectStore] | None = None
    athena_client: Callable[[AthenaConnectionSettings], Any] = cloud_athena_client

    def hosts(self) -> Collection[str]:
        return egress_allow_list() if self.allowed_hosts is None else self.allowed_hosts

    def check(self, kind: str, host: str) -> list[str] | None:
        """The host refused, or the addresses it was checked at; `None` from a fixture's check."""
        if self.host_check is not None:
            self.host_check(kind, host, self.hosts())
            return None
        return refuse_host(kind, host, allowed_hosts=self.hosts())

    def sql_addresses(self, host: str) -> list[str] | None:
        """The addresses a SQL connection may go to, looked up and checked now, in the resolver's
        order; asyncpg is sent to them in turn, the name kept for TLS's name check, so DNS cannot
        change between the check and the connection (the lane review of ADR-140 Amendment 15, item
        3), and a host with an IPv6 address this machine cannot reach is still reached by its IPv4
        one (the orchestrator's review, item 4). A name that does not resolve is refused. A
        fixture's own check pins nothing."""
        addresses = self.check("sql", host)
        if addresses is None:
            return None
        if not addresses:
            raise ConnectorRefused(f"{host} does not resolve; nothing was read")
        return addresses

    def pin(self, url: str) -> list[str] | None:
        """The address an API request goes to, looked up and checked now; the request is sent to
        that address, the name kept for its Host header and TLS, so DNS cannot change between the
        check and the connection (the orchestrator's second review of L1.6). A fixture's own check
        pins nothing."""
        host = urlsplit(url).hostname or ""
        if self.host_check is not None:
            self.host_check("api", host, self.hosts())
            return None
        addresses = refuse_host("api", host, allowed_hosts=self.hosts())
        if not addresses:
            raise ConnectorRefused(f"{host} does not resolve; nothing was read")
        return addresses


#: The deployment's own names, each resolved to find an address the list must never admit
#: (ADR-140 Amendment 15 decision 2): its compose services (a cluster's resolve too, through the
#: pod's search domain), Docker's names for this machine and the cluster's API.
SELF_NAMES = (
    "postgres", "keycloak", "arcadedb", "valkey", "api", "worker", "workspace", "proxy",
    "superset", "opensearch", "litellm", "ner", "objectstore", "minio", "clickhouse",
    "report-sync", "harness", "host.docker.internal", "gateway.docker.internal",
    "kubernetes.default.svc",
)  # fmt: skip
_OWN_FOR_SECONDS = 60.0
_own_cache: tuple[float, list[Network]] | None = None
#: One lookup at a time when the cache expires, so concurrent reads (each on a worker thread) do not
#: each resolve every name and tie up the executor all `to_thread` work shares (the lane review of
#: L1.8).
_own_lock = threading.Lock()


def _v4(column: str) -> ipaddress.IPv4Address:
    """One of `/proc/net/route`'s columns: an IPv4 address in hexadecimal, little-endian."""
    return ipaddress.IPv4Address(int(column, 16).to_bytes(4, "little"))


def _proc_routes(
    ipv4: str = "/proc/net/route", ipv6: str = "/proc/net/ipv6_route"
) -> list[Network]:
    """The networks this container's interfaces reach directly, and each gateway (on Docker, the
    host itself), from the kernel's route tables; none where there are no such files (not Linux)."""
    found: list[Network] = []
    try:
        lines = Path(ipv4).read_text().splitlines()[1:]
    except OSError:
        lines = []
    for line in lines:
        cols = line.split()
        if len(cols) < 8:
            continue
        dest, gateway, mask = (_v4(cols[i]) for i in (1, 2, 7))
        if int(dest):
            found.append(ipaddress.ip_network(f"{dest}/{mask}", strict=False))
        if int(gateway):
            found.append(ipaddress.ip_network(f"{gateway}/32"))
    try:
        lines6 = Path(ipv6).read_text().splitlines()
    except OSError:
        lines6 = []
    for line in lines6:
        cols = line.split()
        if len(cols) < 10:
            continue
        net6 = ipaddress.IPv6Address(int(cols[0], 16))
        length, hop = int(cols[1], 16), ipaddress.IPv6Address(int(cols[4], 16))
        if length and not net6.is_link_local and not net6.is_multicast:
            found.append(ipaddress.ip_network(f"{net6}/{length}", strict=False))
        if int(hop) and not hop.is_link_local:
            found.append(ipaddress.ip_network(f"{hop}/128"))
    return found


def own_networks() -> list[Network]:
    """Where the deployment itself lives, which no operator's list admits (ADR-140 Amendment 15
    decision 2): this container's own networks and gateways, the addresses its own service names
    and Docker's names for this machine resolve to, and the cluster's API. Looked up at most once
    a minute; asked only when a listed entry would admit a private address."""
    global _own_cache
    cached = _own_cache
    if cached is not None and time.monotonic() - cached[0] < _OWN_FOR_SECONDS:
        return cached[1]
    with _own_lock:
        cached = _own_cache  # another thread may have looked them up while this one waited
        now = time.monotonic()
        if cached is not None and now - cached[0] < _OWN_FOR_SECONDS:
            return cached[1]
        found = _proc_routes()
        for name in SELF_NAMES:
            for address in resolve_host(name):
                ip = literal_ip(address)
                if ip is not None:
                    found.append(ipaddress.ip_network(ip))
        cluster = literal_ip(os.environ.get("KUBERNETES_SERVICE_HOST", ""))
        if cluster is not None:
            found.append(ipaddress.ip_network(cluster))
        _own_cache = (now, found)
        return found


def is_own(ip: IpAddress, networks: Collection[Network]) -> bool:
    """Whether `ip` (or the IPv4 address it carries) is in one of the deployment's own networks."""
    carried = carried_address(ip)
    return any(n.version == carried.version and carried in n for n in networks)


def private_allow_list() -> list[str]:
    """The private hosts and networks the operator admits the connectors to (ADR-140 Amendment 15),
    as `apply` renders them from `osprey.yaml`'s `connectors.private_hosts`."""
    raw = os.environ.get("OSPREY_CONNECTOR_PRIVATE", "")
    return [entry.strip() for entry in raw.split(",") if entry.strip()]


def refuse_host(
    kind: str,
    host: str,
    *,
    allowed_hosts: Collection[str] | None,
    private_hosts: Collection[str] | None = None,
) -> list[str]:
    """Where a SQL or API connection may reach (ADR-147 decision 2a's rule, with `map_admin`'s own
    lookups; the orchestrator's review of L1.6): never this machine, a dotless name of the
    deployment's own (`postgres`, `keycloak`), or an address that is loopback, private, link-local
    (a cloud's metadata service), reserved, unspecified or multicast, written in any form or
    resolved to now; and, with `allowed_hosts`, only a host the operator's egress allow-list names.
    A name resolving to a private address is admitted only where the operator's list
    (`private_hosts`, else `OSPREY_CONNECTOR_PRIVATE`) names it or a network it resolves into, and
    never to this machine or the metadata service (ADR-140 Amendment 15). Called when a connection
    is named and again before every connection or request, since DNS can change in between.
    Refused in words; nothing is read."""
    private = private_allow_list() if private_hosts is None else private_hosts
    try:
        refuse_inside_host(host)
    except ValueError as refused:
        raise ConnectorRefused(f"{refused}; nothing was read") from refused
    bare = host.strip().strip("[]").rstrip(".").lower()
    if allowed_hosts is not None:
        allowed = {h.strip().strip("[]").rstrip(".").lower() for h in allowed_hosts if h.strip()}
        if bare not in allowed:
            raise ConnectorRefused(
                f"{bare} is not on this deployment's egress allow-list: ask an operator to add it "
                f"(OSPREY_CONNECTOR_EGRESS); nothing was read ({kind} connection)"
            )
    if literal_ip(bare) is not None:
        return [bare]
    addresses = resolve_host(bare)
    for address in addresses:
        ip = literal_ip(address)
        if ip is None or (
            address_is_inside(ip)
            and not (admitted_privately(bare, ip, private) and not is_own(ip, own_networks()))
        ):
            raise ConnectorRefused(
                f"{bare} resolves inside this deployment or its network, and the operator has not "
                f"admitted it (osprey.yaml's connectors.private_hosts); nothing was read"
            )
    return addresses


def connection_host(settings: object) -> tuple[str, str] | None:
    """A connection's kind and the host it reaches, or `None` for files."""
    if isinstance(settings, SqlConnectionSettings):
        return "sql", settings.host
    if isinstance(settings, ApiConnectionSettings):
        return "api", urlsplit(settings.base_url).hostname or ""
    if isinstance(settings, S3ConnectionSettings | AthenaConnectionSettings):
        return settings.kind, settings.host()
    return None


def refuse_connection_hosts(settings: object) -> None:
    """At save: the host refused if it is, or resolves, inside the deployment. The allow-list is
    not asked yet: an operator may add the host after the administrator names it. On the
    cloud-platform profile an S3 or Athena connection is refused unless the render made its way
    out (`refuse_undeclared`)."""
    refuse_undeclared(settings)
    found = connection_host(settings)
    if found is not None:
        refuse_host(found[0], found[1], allowed_hosts=None)


#: ADR-140 Amendment 21: the words for an S3 or Athena connection the cloud-platform render made no
#: way out (nor IAM read) for, as Admin › Models words an engine the render did not make (ADR-135
#: Amendment 8).
NOT_DECLARED = (
    "The render made no way out or read for {what}. Declare it in osprey.yaml's "
    "cloud_platform.connector_sources, re-render, run helm upgrade and have the platform team "
    "apply the Terraform."
)


UNREADABLE_DECLARATION = (
    "This deployment's rendered connector settings (OSPREY_CONNECTOR_SOURCES) cannot be read, so "
    "no connection reaches out until they are: re-render from osprey.yaml and run helm upgrade; "
    "nothing was read"
)
#: Test's refusal when the workgroup enforces its own results location, not the declared one.
WORKGROUP_ELSEWHERE = (
    "The workgroup {workgroup} enforces its own results location, not the declared one "
    "({declared}), so every query would be refused writing its results: declare the "
    "workgroup's location in osprey.yaml's cloud_platform.connector_sources, re-render, run "
    "helm upgrade and have the platform team apply the Terraform; nothing was read"
)
#: A SQL or API connection to a declared S3 or Athena host, which would pass the allow-list and the
#: egress row while skipping the declaration's bucket and folder rule (the lane review).
SOURCE_HOST_BY_ANOTHER_KIND = (
    "{host} is a declared S3 or Athena source's host: it is read through an S3 or Athena "
    "connection, held to its declared bucket, folder and databases, never through a {kind} "
    "connection; nothing was read"
)


def declared_sources(environ: Mapping[str, str] | None = None) -> ConnectorSources | None:
    """What the cloud-platform render declared (`OSPREY_CONNECTOR_SOURCES`), none declared when it
    is not set; `None` on every other profile, which renders no namespace egress (part 1's
    allow-list alone holds there)."""
    environ = os.environ if environ is None else environ
    if environ.get("OSPREY_PROFILE", "") != "cloud-platform":
        return None
    text = environ.get("OSPREY_CONNECTOR_SOURCES", "").strip()
    if not text:
        return ConnectorSources()
    try:
        return ConnectorSources.model_validate_json(text)
    except ValueError as unreadable:  # pydantic's ValidationError is one
        # Fails closed, in words, never a 500 (the lane review): the render writes it, so an
        # unreadable one is a hand edit; nothing is read until it is rendered again.
        raise ConnectorRefused(UNREADABLE_DECLARATION) from unreadable


def _s3_declared(settings: S3ConnectionSettings, made: ConnectorSources) -> bool:
    return any(
        d.bucket == settings.bucket and d.region == settings.region
        and settings.prefix.startswith(d.prefix)  # each ends in `/`, so a sibling never matches
        for d in made.s3
    )  # fmt: skip


def _athena_declaration(
    settings: AthenaConnectionSettings, made: ConnectorSources
) -> DeclaredAthenaSource | None:
    """The declaration covering it: its workgroup and region, every database among the declared
    ones, the default catalog (the one whose Glue entries the role may read), and its results
    location the declared one or left empty (the declared one is then sent: `as_declared`)."""
    return next(
        (d for d in made.athena
         if d.workgroup == settings.workgroup and d.region == settings.region
         and set(settings.databases) <= set(d.databases)
         and settings.catalog == "AwsDataCatalog"
         and settings.results_location in (None, d.results_location)),
        None,
    )  # fmt: skip


def as_declared(settings: AthenaConnectionSettings) -> AthenaConnectionSettings:
    """On the cloud-platform profile, an Athena connection that leaves its results location to the
    workgroup sends the declared one, the only one the role may write (the orchestrator's review:
    left empty, Test passed while every read failed on the workgroup's own location)."""
    made = declared_sources()
    declaration = None if made is None else _athena_declaration(settings, made)
    if declaration is None or settings.results_location is not None:
        return settings
    return settings.model_copy(update={"results_location": declaration.results_location})


def refuse_undeclared(settings: object, environ: Mapping[str, str] | None = None) -> None:
    """An S3 or Athena connection the cloud-platform render did not declare refused in words, at
    save, at *Test connection* and before every read (ADR-140 Amendment 21). Fails closed: nothing
    declared refuses every one."""
    if not isinstance(settings, S3ConnectionSettings | AthenaConnectionSettings):
        found = connection_host(settings)
        if found is None:
            return
        made = declared_sources(environ)
        bare = found[1].strip().strip("[]").rstrip(".").lower()
        if made is not None and bare in made.hosts():
            raise ConnectorRefused(SOURCE_HOST_BY_ANOTHER_KIND.format(host=bare, kind=found[0]))
        return
    made = declared_sources(environ)
    if made is None:
        return
    if isinstance(settings, S3ConnectionSettings):
        if _s3_declared(settings, made):
            return
        what = (f"the bucket {settings.bucket} in {settings.region}"
                + (f" under {settings.prefix}" if settings.prefix else ""))  # fmt: skip
        raise ConnectorRefused(NOT_DECLARED.format(kind="S3", what=what))
    if _athena_declaration(settings, made) is not None:
        return
    what = (f"the workgroup {settings.workgroup} in {settings.region} with the databases "
            f"{', '.join(settings.databases)}")  # fmt: skip
    raise ConnectorRefused(NOT_DECLARED.format(kind="Athena", what=what))


def source_file(dataset_id: str, name: str, root: Path | None = None) -> Path:
    """Where a non-file source's reads land: its one file in the dataset's uploaded folder."""
    if not SOURCE_NAME.match(name):
        raise ConnectorRefused(
            "a source read through a connection is named in lower-case letters, digits, '-' and "
            "'_' only, so its file can be found"
        )
    root = root if root is not None else ingest_root()
    return root / UPLOAD_SUBDIR / dataset_id / f"{name}.csv"


#: A file that changed between listing and reading (removed, or replaced by a link).
_CHANGED = "a file changed while it was being read; nothing was read, so read again"


def _json_files(dataset_id: str, pattern: str, root: Path) -> list[tuple[str, bytes]]:
    """The dataset's files matching `pattern`, in name order. A dot-name is never read (`*`
    matches one in `fnmatch`, and a read's half-written `.read-*.tmp` is one), and a link is never
    followed, wherever it points (the orchestrator's review of Amendment 15, item 10: a link named
    `a.json` could reach a dot-file or another folder). The files' sizes are added up before any is
    opened, so a read past the byte cap opens none, and each is read against what room is left, so
    a file that grows after it was sized is stopped while it is read, never read whole (rule 2)."""
    matched: list[tuple[str, Path]] = []
    for folder in (root / dataset_id, root / UPLOAD_SUBDIR / dataset_id):
        if not folder.is_dir() or folder.is_symlink():
            continue
        for candidate in sorted(folder.iterdir(), key=lambda p: p.name):
            if candidate.name.startswith(".") or candidate.is_symlink():
                continue
            if (
                fnmatch.fnmatchcase(candidate.name, pattern)
                and is_inside(folder, candidate.resolve())
                and candidate.is_file()
            ):
                matched.append((candidate.name, candidate))
    over = ReadOverCap(
        f"the JSON files come to more than {reads.MAX_BYTES} bytes, more than one read may "
        "take; nothing was read (rule 2)"
    )
    try:
        sizes = sum(path.stat().st_size for _name, path in matched)
    except OSError as exc:
        raise ConnectorRefused(_CHANGED) from exc
    if sizes > reads.MAX_BYTES:
        raise over
    found: list[tuple[str, bytes]] = []
    room = reads.MAX_BYTES
    for name, path in matched:
        try:
            with open(path, "rb", opener=_no_follow) as handle:
                body = handle.read(room + 1)
        except OSError as exc:
            raise ConnectorRefused(_CHANGED) from exc
        if len(body) > room:
            raise over
        room -= len(body)
        found.append((name, body))
    if not found:
        raise ConnectorRefused(
            f"no file in the dataset's folder matches {pattern!r}; nothing was written"
        )
    return found


def _no_follow(path: str, flags: int) -> int:
    """Opens `path` without following a link put there after it was listed."""
    return os.open(path, flags | getattr(os, "O_NOFOLLOW", 0))


async def read_rows(
    source: SourceTable | Any,
    connection: Connection,
    *,
    dataset_id: str,
    cursor: str | None,
    readers: Readers,
    root: Path,
) -> ReadRows:
    """The rows one read of `source` finds, through its connection."""
    settings, read = connection.settings, source.read
    # Before anything is asked of anyone: an S3 or Athena source the render declared, and no other
    # kind to a declared source's host (ADR-140 Amendment 21).
    refuse_undeclared(settings)
    if isinstance(settings, SqlConnectionSettings) and isinstance(read, SqlRead):
        # Off the event loop: getaddrinfo blocks (the independent review of L1.6, in L1.8).
        addresses = await asyncio.to_thread(readers.sql_addresses, settings.host)
        if read.table.split(".")[0] not in settings.schemas:
            raise ConnectorRefused(
                f"the table {read.table} is not in a schema this connection may read "
                f"({', '.join(settings.schemas)}); nothing was read"
            )
        refresh = getattr(source, "refresh", None)
        watermark = (
            refresh.watermark_column
            if refresh is not None and refresh.mode == "incremental"
            else None
        )
        return await read_sql(
            settings, read, secret=secret_of(settings.secret), watermark=watermark,
            cursor=cursor if watermark else None, connect=readers.sql_connect,
            addresses=addresses, reach=readers.sql_reach,
        )  # fmt: skip
    if isinstance(settings, ApiConnectionSettings) and isinstance(read, ApiRead):
        return await read_api(
            settings, read, secret=secret_of(settings.secret), allowed_hosts=readers.hosts(),
            transport=readers.http_transport,
            before_request=readers.pin,
        )  # fmt: skip
    if connection.kind == "json" and isinstance(read, JsonRead):
        return read_json(_json_files(dataset_id, read.pattern, root), read)
    if isinstance(settings, S3ConnectionSettings) and isinstance(read, S3Read):
        # The host on the egress allow-list first (ADR-148 decision 7), then the read, each off the
        # event loop: both block.
        await asyncio.to_thread(readers.check, "s3", settings.host())
        store = await asyncio.to_thread(_s3_store, readers, settings)
        return await asyncio.to_thread(read_s3, store, settings, read)
    if isinstance(settings, AthenaConnectionSettings) and isinstance(read, AthenaRead):
        settings = as_declared(settings)
        await asyncio.to_thread(readers.check, "athena", settings.host())
        client = await asyncio.to_thread(readers.athena_client, settings)  # loads its model
        return await asyncio.to_thread(read_athena, client, settings, read)
    raise ConnectorRefused(
        f"the source's read is not one a {connection.kind} connection takes; nothing was read"
    )


async def read_into_file(
    source: SourceTable | Any,
    connection: Connection,
    *,
    dataset_id: str,
    name: str,
    cursor: str | None,
    readers: Readers,
    root: Path | None = None,
) -> tuple[ReadRows, Path]:
    """One read, landed as the source's file; returns the rows and the file. An incremental read
    adds its rows to the rows the file holds (none of which may have been loaded yet) and leaves the
    file as it was when it finds nothing; any other read is the file, whole (the lane review of
    L1.6)."""
    refuse_unbound(connection, dataset_id)
    root = root if root is not None else ingest_root()
    target = source_file(dataset_id, name, root)
    rows = await read_rows(source, connection, dataset_id=dataset_id, cursor=cursor,
                           readers=readers, root=root)  # fmt: skip
    return rows, write_snapshot(rows, target.parent, name, keep_earlier=incremental(source))


NOT_BOUND = (
    "this connection is not bound to this dataset: an administrator binds a connection to the "
    "datasets whose sources may read through it (Admin › Connections); nothing was read"
)


def refuse_unbound(connection: Connection, dataset_id: str) -> None:
    """A source reads only through a connection bound to its own dataset (the orchestrator's ruling
    on L1.6, rule 3). Every connector read passes here, in `read_into_file`."""
    if connection.kind != "files" and dataset_id not in connection.datasets:
        raise ConnectorRefused(NOT_BOUND)


def incremental(source: SourceTable | Any) -> bool:
    """Whether the source is a SQL table read past a watermark."""
    refresh = getattr(source, "refresh", None)
    return (
        isinstance(getattr(source, "read", None), SqlRead)
        and refresh is not None
        and refresh.mode == "incremental"
        and bool(refresh.watermark_column)
    )


async def check_connection(connection: Connection, readers: Readers) -> ConnectionTest:
    """*Test connection*: a SQL login signed in over TLS and found read-only; an API's host on the
    allow-list and its secret set. Nothing is read."""
    settings = connection.settings
    try:
        # First: on the cloud-platform profile its allow-list is rendered from the same
        # declaration, so this is the refusal whose words say what to do (ADR-140 Amendment 21).
        refuse_undeclared(settings)
    except ConnectorRefused as refused:
        return ConnectionTest(ok=False, words=str(refused))
    found = connection_host(settings)
    addresses: list[str] | None = None
    if found is not None:
        try:
            if found[0] == "sql":
                addresses = await asyncio.to_thread(readers.sql_addresses, found[1])
            else:
                await asyncio.to_thread(readers.check, *found)
        except ConnectorRefused as refused:
            return ConnectionTest(ok=False, words=str(refused))
    if isinstance(settings, SqlConnectionSettings):
        return await check_sql_connection(
            settings, secret=secret_of(settings.secret), connect=readers.sql_connect,
            addresses=addresses, reach=readers.sql_reach,
        )  # fmt: skip
    if isinstance(settings, ApiConnectionSettings):
        try:
            check_egress(settings.base_url, readers.hosts())
        except ConnectorRefused as refused:
            return ConnectionTest(ok=False, words=str(refused))
        if settings.auth == "bearer" and not secret_of(settings.secret):
            return ConnectionTest(
                ok=False,
                words=f"the secret {settings.secret} is not set in this deployment, or not "
                "declared in osprey.yaml's connectors.secrets",
            )
        return ConnectionTest(ok=True, words="The host is allowed and the secret is set.")
    if isinstance(settings, S3ConnectionSettings | AthenaConnectionSettings):
        try:
            return await asyncio.to_thread(_check_cloud, settings, readers)
        except ConnectorRefused as refused:
            return ConnectionTest(ok=False, words=str(refused))
    return ConnectionTest(ok=True, words="Files in the ingest folder: nothing to sign in to.")


def _s3_store(
    readers: Readers, settings: S3ConnectionSettings, *, for_a_person: bool = False
) -> ObjectStore:
    """The bucket's store, a failure to make it (pyarrow's own `OSError`) refused in words at a read
    and at *Test connection* alike, never a 500 (the lane's own reviewer, round 1)."""
    make = readers.s3_store
    if for_a_person:
        make = readers.s3_test_store or (
            _interactive_s3_store if readers.s3_store is cloud_s3_store else readers.s3_store
        )
    try:
        return make(settings)
    except OSError as error:
        raise ConnectorRefused(
            f"the bucket's client could not be made ({type(error).__name__}); nothing was read"
        ) from error


def _interactive_s3_store(settings: S3ConnectionSettings) -> ObjectStore:
    return cloud_s3_store(settings, profile="interactive")


def _check_cloud(
    settings: S3ConnectionSettings | AthenaConnectionSettings, readers: Readers
) -> ConnectionTest:
    """*Test connection* for S3 (the prefix listed, one level, nothing opened) and Athena (the
    workgroup asked for), signed in as the deployment's own identity (L1.9)."""
    if isinstance(settings, S3ConnectionSettings):
        # The read's own listing, so a missing bucket is told here as at a read (the lane review:
        # the sibling path that did not have the read's fix).
        base = f"{settings.bucket}/{settings.prefix}".rstrip("/")
        list_folder(
            _s3_store(readers, settings, for_a_person=True), settings.bucket, base,
            recursive=False, limit=1,
        )  # fmt: skip
        return ConnectionTest(ok=True, words="The bucket answered, and its folder can be listed.")
    try:
        found = readers.athena_client(settings).get_work_group(WorkGroup=settings.workgroup)
    except (ClientError, BotoCoreError) as error:
        raise athena_refused(error) from error
    declared = as_declared(settings).results_location
    if declared is not None and declared_sources() is not None:
        configuration = found.get("WorkGroup", {}).get("Configuration", {})
        own = (configuration.get("ResultConfiguration") or {}).get("OutputLocation")
        if configuration.get("EnforceWorkGroupConfiguration") and own != declared:
            raise ConnectorRefused(
                WORKGROUP_ELSEWHERE.format(workgroup=settings.workgroup, declared=declared)
            )
    return ConnectionTest(ok=True, words="Athena answered, and the workgroup is there.")
