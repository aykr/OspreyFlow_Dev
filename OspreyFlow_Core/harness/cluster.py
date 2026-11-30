"""`profile: cluster`: the values for the chart `deploy/helm/ospreyflow` (`05_DEPLOYMENT.md` §3b,
ADR-114 decision 9, Amendment 12).

**Translated, not written again.** Every workload is the compose stanza `harness.render` writes for
Lite and Small (`compose_services`), translated: its image pinned by digest, its environment, its
command, its health check, its files and its volumes. A cluster then changes only what a cluster
changes — the replica counts, the stores' clustering (ArcadeDB's Raft, ClickHouse's replicas and
Keepers, Keycloak's caches), the job workers, and what the cloud runs instead of a container. So a
service cannot be one thing on a laptop and another on Kubernetes.

The chart is generic: it turns `workloads` into Deployments, StatefulSets, Jobs, Services and
NetworkPolicies, `environment` into the ConfigMap every owned service reads (Lite's
`deployment.env`), and `files` into the ConfigMap the configuration files are mounted from. Secrets
are never here: every workload reads them from one Kubernetes Secret the install creates, and
`secrets.keys` lists every key a workload names.

    compose `${VAR}` in a value     → read from the Secret, or from `environment` if rendered there
    compose `entrypoint` / `command` → `command` / `args`
    compose healthcheck              → readiness probe
    `./<file>` mount                 → the files ConfigMap
    a named volume                   → the shared volume (ReadWriteMany) on a Deployment or Job, a
                                       claim of its own on a StatefulSet
    a host folder (ingest, tiles)    → the shared volume
    a one-shot step                  → a Job (it reaches out; the server it feeds does not), or an
                                       init container of the service that needs it first
"""

from __future__ import annotations

import re
from collections.abc import Mapping, Sequence
from typing import Any

import yaml

from harness import pages_service
from harness.images import DigestResolver, ServiceImage
from harness.keycloak_theme import login_theme_options, read_tokens, render_login_theme
from harness.realm import render_realm_json
from schemas.deployment import AnalyticsEngine, GraphStore, OspreyConfig

#: The Kubernetes Secret every workload reads (05 §3b), created by the install, never rendered.
SECRET_NAME = "ospreyflow-secrets"

#: 05 §3b's table.
REPLICAS: dict[str, int] = {
    "workspace": 2,
    "api": 2,
    "report-sync": 2,
    "superset": 2,
    "worker": 3,
    "proxy": 2,
    "keycloak": 2,
    "arcadedb": 3,
    "clickhouse": 2,
    "clickhouse-keeper": 3,
}

#: What keeps a name and, for the stores, a volume of its own per replica.
STATEFUL = frozenset({"keycloak", "arcadedb", "clickhouse", "clickhouse-keeper", "opensearch",
                      "objectstore"})  # fmt: skip

#: The ports each service answers on inside the cluster, which its Service publishes. Compose needs
#: none (the network reaches every port); a Kubernetes Service names them.
PORTS: dict[str, list[int]] = {
    "workspace": [8080],
    "pages": [pages_service.PAGES_PORT],
    "api": [8000],
    "superset": [8088],
    "laurium": [8000],
    "keycloak": [8080, 9000, 7800],
    "arcadedb": [2480, 2434],
    "clickhouse": [8123, 9000, 9009],
    "clickhouse-keeper": [9181, 9234],
    "opensearch": [9200],
    "objectstore": [8333],
    "ollama": [11434],
    "litellm": [4000],
    "ner": [8000],
    "whisper": [8000],
}

#: A StatefulSet's own volumes: `(name, mount path, size)`. ArcadeDB keeps its Raft log inside
#: `databases/` (`.raft`, `.raft-storage`; measured on 26.10.1).
CLAIMS: dict[str, list[tuple[str, str, str]]] = {
    "arcadedb": [
        ("databases", "/home/arcadedb/databases", "100Gi"),
        ("config", "/home/arcadedb/config", "1Gi"),
    ],
    "clickhouse": [("data", "/var/lib/clickhouse", "200Gi")],
    "clickhouse-keeper": [("coordination", "/var/lib/clickhouse/coordination", "10Gi")],
    "objectstore": [("data", "/data", "200Gi")],
    "opensearch": [("data", "/usr/share/opensearch/data", "50Gi")],
}

#: A compose named volume on a Deployment or Job: its folder on the shared volume.
SHARED_VOLUMES: dict[str, str] = {
    "osprey-data": "data",
    "osprey-staging": "staging",
    "ollama-models": "models/ollama",
    "whisper-models": "models/whisper",
    "proxy-data": "proxy",
    # ADR-135 Amendment 2 decision 2: the models file, shared by every Conduit replica, each of
    # which reads it again when it changes (`services/api/model_admin.py`).
    "model-settings": "model-settings",
    # ADR-147 decision 1: the maps file and the map key file, shared by every Conduit replica.
    "map-settings": "map-settings",
    # ADR-152 Amendment 6 point 3: the appearance file, shared by every Conduit replica, each of
    # which reads it again when it changes (`services/api/appearance_admin.py`).
    "appearance-settings": "appearance-settings",
}

#: The release's own images for the job workers (ADR-114 Amendment 10 point 6).
WORKER_IMAGES = ("worker", "report-sync")

KEEPER_IMAGE = "clickhouse/clickhouse-keeper:25.8.33.6"

#: The ClickHouse cluster's name in `remote_servers`, and so `CLICKHOUSE_CLUSTER`.
CLICKHOUSE_CLUSTER = "osprey"

_BANNER = (
    "# Generated by harness.render from osprey.yaml (profile: cluster) — do not edit by hand.\n"
    "# helm install ospreyflow <chart> -f values.yaml (05_DEPLOYMENT.md §3b); no secret is here:\n"
    "# the workloads read the Kubernetes Secret named under secrets.name.\n"
)

#: Not after a `$`: Compose's `$${` is a literal `${` (a deployment's own text, escaped by its
#: renderer), never a reference (slice GF1: a banner's words must not be read as a Secret's name).
_REF = re.compile(r"(?<!\$)\$\{(?P<name>[A-Za-z_][A-Za-z0-9_]*)(?P<rest>[^}]*)\}")


class ClusterNotRenderable(ValueError):
    """The configuration names something a cluster cannot run; the message says what."""


def _seconds(value: object) -> int:
    text = str(value)
    if text.endswith("ms"):
        return max(1, int(text[:-2]) // 1000)
    if text.endswith("m"):
        return int(text[:-1]) * 60
    return int(text.rstrip("s"))


def _no_compose_escapes(text: str) -> str:
    """Compose's `$$` is one `$`; a `$(` the chart would read as a variable is escaped for it."""
    return text.replace("$$", "$").replace("$(", "$$(")


def _present(ref: re.Match[str]) -> str:
    """The replacement of Compose's `${VAR:+replacement}` (empty when the reference is another
    form): what the variable stands for when it is set, which never reads its value."""
    rest = ref["rest"]
    for marker in (":+", "+"):
        if rest.startswith(marker):
            return rest[len(marker) :]
    return ""


class _Translator:
    def __init__(self, environment: dict[str, str]) -> None:
        self.environment = environment
        self.secret_keys: set[str] = set()
        self.secret_defaults: dict[str, str] = {}

    def _source(self, name: str, rest: str) -> dict[str, str]:
        if name in self.environment:
            return {"name": name, "config": name}
        self.secret_keys.add(name)
        if rest.startswith(":-") or rest.startswith("-"):
            self.secret_defaults.setdefault(name, rest.split("-", 1)[1])
        return {"name": name, "secret": name}

    def env(self, given: object) -> list[dict[str, str]]:
        """Compose's environment as the chart's: a whole `${VAR}` read from where it lives; one
        inside a longer value defined first, then named as `$(VAR)`."""
        if not isinstance(given, dict):
            return []
        first: list[dict[str, str]] = []
        entries: list[dict[str, str]] = []
        for name, raw in given.items():
            value = str(raw)
            refs = list(_REF.finditer(value))
            if not refs:
                entries.append({"name": name, "value": _no_compose_escapes(value)})
            elif len(refs) == 1 and refs[0].span() == (0, len(value)) and _present(refs[0]):
                # ADR-135: `${KEY:+yes}` is whether a model key is present, never the key. A
                # cluster install stops without every enabled provider's key, so it is present.
                entries.append({"name": name, "value": _present(refs[0])})
            elif len(refs) == 1 and refs[0].span() == (0, len(value)):
                entries.append({**self._source(refs[0]["name"], refs[0]["rest"]), "name": name})
            else:
                for ref in refs:
                    if all(e["name"] != ref["name"] for e in first):
                        first.append(self._source(ref["name"], ref["rest"]))
                entries.append({"name": name, "value": _REF.sub(r"$(\g<name>)", value)})
        return first + entries


#: A readiness check for a service that serves a port with no compose healthcheck to translate
#: (R1 on kind, finding 14): without one a pod is ready the moment its container starts, so
#: `rollout status` and `helm --wait` pass before it listens, and the door answers 503 meanwhile.
#: The Conduit by its own `/healthz`; the Glass by its own page (its `/healthz` is the Conduit's).
READY_WITHOUT_HEALTHCHECK: dict[str, list[str]] = {
    "api": [
        "python",
        "-c",
        "import urllib.request as u; u.urlopen('http://127.0.0.1:8000/healthz', timeout=5)",
    ],
    "workspace": ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/"],
}


def _probe(check: object) -> dict[str, Any] | None:
    if not isinstance(check, dict):
        return None
    test = list(check["test"])
    if any("${" in str(part) for part in test):
        raise ClusterNotRenderable(f"a health check reads a compose variable: {test!r}")
    command = test[1:] if test[0] == "CMD" else ["/bin/sh", "-c", test[1]]
    probe: dict[str, Any] = {
        "exec": command,
        "periodSeconds": _seconds(check.get("interval", "10s")),
        "timeoutSeconds": _seconds(check.get("timeout", "5s")),
        "failureThreshold": int(check.get("retries", 3)),
    }
    if "start_period" in check:
        probe["initialDelaySeconds"] = _seconds(check["start_period"])
    return probe


def _theme_key(path: str) -> str:
    return "theme--" + path.replace("/", "--")


def _host_folders(config: OspreyConfig) -> list[tuple[str, str]]:
    storage = config.components.storage
    return sorted(
        [(str(storage.ingest), "ingest"), (str(storage.tiles), "tiles")],
        key=lambda pair: -len(pair[0]),
    )


def _volumes(
    service: str, mounts: list[str], config: OspreyConfig, theme_files: list[str]
) -> dict[str, Any]:
    stateful = service in STATEFUL
    out: dict[str, Any] = {"files": [], "fileDirs": [], "shared": [], "scratch": []}
    for mount in mounts:
        source, target, *mode = mount.split(":")
        read_only = mode == ["ro"]
        if source == "./state":
            # The update notice is written on a Lite host by `update --check`; a cluster's is not.
            out["scratch"].append({"mountPath": target})
        elif source.startswith("./keycloak-theme/"):
            out["fileDirs"].append(
                {"mountPath": target,
                 "items": [{"key": _theme_key(path), "path": path} for path in theme_files]}
            )  # fmt: skip
        elif source.startswith("./"):
            out["files"].append({"key": source[2:], "mountPath": target})
        elif source.startswith("/"):
            for folder, shared in _host_folders(config):
                if source == folder or source.startswith(folder + "/"):
                    sub = shared + source[len(folder) :]
                    out["shared"].append(
                        {"subPath": sub, "mountPath": target, "readOnly": read_only}
                    )
                    break
            else:
                raise ClusterNotRenderable(f"{service} mounts a host folder {source!r}")
        elif stateful:
            continue  # its claims (CLAIMS) hold what its named volume held
        elif source in SHARED_VOLUMES:
            out["shared"].append(
                {"subPath": SHARED_VOLUMES[source], "mountPath": target, "readOnly": read_only}
            )
        else:
            raise ClusterNotRenderable(
                f"{service} mounts a volume {source!r} the chart has no place for"
            )
    return {key: value for key, value in out.items() if value}


def _cmd(value: object) -> list[str] | None:
    if value is None:
        return None
    parts = [value] if isinstance(value, str) else list(value)  # type: ignore[call-overload]
    return [_no_compose_escapes(str(part)) for part in parts]


class _Pins:
    """Each image pinned by the digest its registry holds, and remembered for the lock."""

    def __init__(self, resolver: DigestResolver) -> None:
        self.resolver = resolver
        self.unresolved: list[str] = []
        self.ran: dict[str, ServiceImage] = {}

    def __call__(self, service: str, image: str) -> str:
        self.ran.setdefault(service, ServiceImage(service, image))
        if "@sha256:" in image:
            # Already pinned (the gateway, the local models): its own digest is the pin; another
            # would make `ref@sha256:…@sha256:…`, which no registry pulls.
            return image
        digest = self.resolver(image)
        if digest is None:
            self.unresolved.append(image)
            return image
        return f"{image}@{digest}"


#: The load balancer's two published ports with HTTPS: 80, which Caddy serves as plain HTTP (its
#: redirect to HTTPS), and 443. **The cluster publishes no other HTTPS port**, whatever port the
#: public origin names: the Glass and the identity address are reached on 443 or not at all.
PLAIN_HTTP_PUBLISHED = 80
HTTPS_PUBLISHED = 443


def proxy_ports(config: OspreyConfig) -> list[dict[str, int]]:
    """The ports the load balancer publishes, and the port Caddy listens on behind each: 80 and 443
    for HTTPS (whatever port the address names: a cluster origin on another port reaches nothing
    here); on plain HTTP, the address's own port to Caddy's unprivileged `PROXY_HTTP_PORT`. The one
    place that lists the cluster's published ports: `harness.page_addresses` derives a page-service
    origin only on the HTTPS one and refuses any other (PL7f rounds 4 and 9)."""
    from harness.site import PROXY_HTTP_PORT, sites

    names = sites(config)
    if names.scheme == "https":
        return [
            {"port": PLAIN_HTTP_PUBLISHED, "target": PLAIN_HTTP_PUBLISHED},
            {"port": HTTPS_PUBLISHED, "target": HTTPS_PUBLISHED},
        ]
    return [{"port": names.port, "target": PROXY_HTTP_PORT}]


def _owned(api_image: str, service: str) -> str:
    repository, _, tag = api_image.rpartition(":")
    return f"{repository.rpartition('/')[0]}/{service}:{tag}"


def _arcadedb_java_opts(replicas: int) -> str:
    servers = ",".join(f"arcadedb-{n}.arcadedb-headless:2434:2480" for n in range(replicas))
    return (
        "-Darcadedb.server.rootPassword=$(OSPREY_ARCADEDB_PASSWORD) "
        "-Darcadedb.gremlin.engine=groovy "
        "-Darcadedb.ha.enabled=true "
        "-Darcadedb.server.name=$(POD_NAME) "
        f"-Darcadedb.ha.serverList={servers} "
        "-Darcadedb.ha.clusterToken=$(OSPREY_ARCADEDB_CLUSTER_TOKEN)"
    )


def clickhouse_config(replicas: int, keepers: int) -> str:
    """Each server's macros (its replica is its pod's name), the cluster, and the Keepers. A
    replica fetches parts from another by the name that one advertises, so each advertises its name
    on the headless Service, which resolves, rather than its bare pod name, which does not."""
    shards = "\n".join(
        f"        <replica><host>clickhouse-{n}.clickhouse-headless</host><port>9000</port>"
        '<user>osprey</user><password from_env="CLICKHOUSE_PASSWORD"/></replica>'
        for n in range(replicas)
    )
    nodes = "\n".join(
        f"    <node><host>clickhouse-keeper-{n}.clickhouse-keeper-headless</host>"
        "<port>9181</port></node>"
        for n in range(keepers)
    )
    return f"""<clickhouse>
  <macros><shard>01</shard><replica from_env="POD_NAME"/></macros>
  <interserver_http_host from_env="POD_ADDRESS"/>
  <zookeeper>
{nodes}
  </zookeeper>
  <remote_servers>
    <{CLICKHOUSE_CLUSTER}>
      <shard>
        <internal_replication>true</internal_replication>
{shards}
      </shard>
    </{CLICKHOUSE_CLUSTER}>
  </remote_servers>
  <distributed_ddl><path>/clickhouse/task_queue/ddl</path></distributed_ddl>
</clickhouse>
"""


#: A plain `MergeTree` in the `Replicated` database keeps its rows on one server (ADR-114
#: Amendment 12): the servers refuse one.
CLICKHOUSE_USERS = """<clickhouse>
  <profiles>
    <default>
      <database_replicated_allow_only_replicated_engine>1</database_replicated_allow_only_replicated_engine>
    </default>
  </profiles>
</clickhouse>
"""


def keeper_config(keepers: int) -> str:
    """Raft between the Keepers; each one's id is its pod's ordinal plus one (`KEEPER_ID`, set by
    the workload's command)."""
    servers = "\n".join(
        f"      <server><id>{n + 1}</id>"
        f"<hostname>clickhouse-keeper-{n}.clickhouse-keeper-headless</hostname>"
        "<port>9234</port></server>"
        for n in range(keepers)
    )
    return f"""<clickhouse>
  <listen_host>0.0.0.0</listen_host>
  <keeper_server>
    <tcp_port>9181</tcp_port>
    <server_id from_env="KEEPER_ID"/>
    <log_storage_path>/var/lib/clickhouse/coordination/log</log_storage_path>
    <snapshot_storage_path>/var/lib/clickhouse/coordination/snapshots</snapshot_storage_path>
    <raft_configuration>
{servers}
    </raft_configuration>
  </keeper_server>
</clickhouse>
"""


def _environment(config: OspreyConfig) -> dict[str, str]:
    """Lite's `deployment.env`, as the cluster's ConfigMap, with what a cluster adds."""
    from harness.render import MODEL_TIMEOUTS, _render_env

    environment: dict[str, str] = {}
    for line in _render_env(config).splitlines():
        if line and not line.startswith("#") and "=" in line:
            name, _, value = line.partition("=")
            environment[name] = value
    valkey = config.external.valkey
    assert valkey is not None
    environment.update(
        {
            # Written by `apply` into Lite's env file; the addresses are not secrets.
            "ARCADEDB_HOST": "arcadedb",
            # ADR-101 Amendment 2: written through the Raft leader.
            "ARCADEDB_HA": "true",
            # ADR-114 Amendment 12: a Replicated database, ReplicatedMergeTree tables.
            "CLICKHOUSE_CLUSTER": CLICKHOUSE_CLUSTER,
            "VALKEY_HOST": valkey.host,
            "VALKEY_PORT": str(valkey.port),
            "VALKEY_TLS": "true" if valkey.tls else "false",
        }
    )
    # ADR-135 Amendment 13's model timeouts: compose reads them as `${VAR:-default}`, which the
    # translation below reads as a secret with a default when the environment does not hold the
    # name. They are tunables, so the environment holds each at its default, for the operator to
    # change there (found by chart-check on main, 14 November 2026, after 47824b7).
    for name, seconds in MODEL_TIMEOUTS.items():
        environment.setdefault(name, seconds)
    for port_variable in ("OSPREY_API_PORT", "OSPREY_ARCADEDB_PORT"):
        # Published ports are Lite's; a cluster's one door is the proxy's load balancer.
        environment.pop(port_variable, None)
    return environment


def _refuse_what_a_cluster_cannot_run(config: OspreyConfig) -> None:
    if config.components.analytics_engine is not AnalyticsEngine.CLICKHOUSE:
        raise ClusterNotRenderable(
            "a cluster's Conduits share ClickHouse (ADR-114 decision 9); "
            "components.analytics_engine is "
            f"{config.components.analytics_engine.value!r} — DuckDB would give each replica "
            "its own events"
        )
    if config.components.graph_store is not GraphStore.ARCADEDB:
        raise ClusterNotRenderable(
            "a cluster runs ArcadeDB's Raft replicas (ADR-114 decision 9); components.graph_store "
            f"is {config.components.graph_store.value!r}"
        )
    if config.components.source_path is not None:
        raise ClusterNotRenderable(
            "a cluster pulls the release's images; components.source_path asks to build them here"
        )


def render_cluster(
    config: OspreyConfig,
    images: Sequence[ServiceImage],
    *,
    resolver: DigestResolver,
    allow_unpinned: bool,
    resolved_source_label: str,
    replicas: Mapping[str, int] | None = None,
) -> dict[str, str]:
    """`values.yaml` for the chart, and the `versions.lock` of every image it runs. `replicas`
    changes 05 §3b's counts (the `cloud-platform` profile's development namespace runs one of
    each, ADR-148 decision 5); a cluster passes none."""
    from harness.render import (
        GATEWAY_DB_PASSWORD,
        GATEWAY_MASTER,
        GATEWAY_SALT,
        GATEWAY_TOKENS_READ_PASSWORD,
        UnpinnedImagesError,
        _render_versions_lock,
        compose_services,
        connection_secret_variables,
        keyless_model_key_variables,
        model_key_variables,
        render_litellm_config,
    )
    from harness.site import render_caddyfile, render_glass_settings

    _refuse_what_a_cluster_cannot_run(config)
    counts = {**REPLICAS, **(replicas or {})}
    services = compose_services(config, images)
    environment = _environment(config)
    translate = _Translator(environment)
    theme = render_login_theme(read_tokens(), **login_theme_options(config))
    files: dict[str, str] = {
        "Caddyfile": render_caddyfile(config, doors=False),
        "glass.json": render_glass_settings(config),
        "osprey.yaml": yaml.safe_dump(
            config.model_dump(mode="json", exclude_none=True), sort_keys=False
        ),
        "litellm.yaml": render_litellm_config(config),
        "realm.json": render_realm_json(config, demo_analyst=False),
        "clickhouse.xml": clickhouse_config(counts["clickhouse"], counts["clickhouse-keeper"]),
        "clickhouse-users.xml": CLICKHOUSE_USERS,
        "keeper.xml": keeper_config(counts["clickhouse-keeper"]),
        **{_theme_key(path): content for path, content in theme.items()},
    }
    pin = _Pins(resolver)
    api_image = next(entry.image for entry in images if entry.service == "api")
    managed = {"postgres", "valkey"}
    if config.external.search is not None:
        managed.add("opensearch")

    workloads: list[dict[str, Any]] = []
    jobs: list[dict[str, Any]] = []
    waits: dict[str, list[dict[str, Any]]] = {}
    for name, service in services.items():
        if name in managed or "batch" in service.get("profiles", []):
            continue  # what the cloud runs; the on-demand loader
        one_shot = service.get("restart") == "no"
        if name in WORKER_IMAGES:
            image, service = _owned(api_image, name), {**service, "entrypoint": None}
        else:
            image = str(service["image"])
        workload: dict[str, Any] = {
            "name": name,
            "image": pin(name, image),
            "egress": "egress" in service.get("networks", []),
        }
        if (command := _cmd(service.get("entrypoint"))) is not None:
            workload["command"] = command
        if (args := _cmd(service.get("command"))) is not None:
            workload["args"] = args
        if env := translate.env(service.get("environment")):
            workload["env"] = env
        if "env_file" in service:
            workload["envFrom"] = True
        if (probe := _probe(service.get("healthcheck"))) is not None:
            workload["probe"] = probe
        elif name in READY_WITHOUT_HEALTHCHECK:
            workload["probe"] = {"exec": READY_WITHOUT_HEALTHCHECK[name], "periodSeconds": 5,
                                 "timeoutSeconds": 5, "failureThreshold": 3}  # fmt: skip
        if user := service.get("user"):
            uid, _, gid = str(user).partition(":")
            workload["runAs"] = {"user": int(uid), "group": int(gid or uid)}
        workload.update(_volumes(name, list(service.get("volumes", [])), config, sorted(theme)))
        if one_shot and name in ("keycloak-db", "litellm-db"):
            # Run before Keycloak (and the gateway, ADR-135 Amendment 2) at every start, as compose
            # runs it at every `up`.
            waits.setdefault(name.removesuffix("-db"), []).append(workload)
            continue
        if one_shot:
            jobs.append(_job(workload, services, name, waits))
            continue
        workload["kind"] = "StatefulSet" if name in STATEFUL else "Deployment"
        workload["replicas"] = counts.get(name, 1)
        if name == "proxy":
            workload["ports"] = proxy_ports(config)
        elif name in PORTS:
            workload["ports"] = [{"port": port, "target": port} for port in PORTS[name]]
        if name in CLAIMS:
            workload["claims"] = [
                {"name": claim, "mountPath": path, "size": size}
                for claim, path, size in CLAIMS[name]
            ]
        workloads.append(workload)

    workers = {
        "name": "worker",
        "kind": "Deployment",
        "replicas": counts["worker"],
        "image": pin("worker", _owned(api_image, "worker")),
        "envFrom": True,
        # The managed Valkey is outside the cluster's network.
        "egress": True,
    }
    workloads.append(workers)
    workloads.append(_keeper(pin, counts["clickhouse-keeper"]))
    # ADR-135 decision 2: a workload that reads the whole Secret (`envFrom`) has every model key
    # blanked above it; only the gateway reads one, by name.
    blanks = [{"name": key, "value": ""} for key in model_key_variables(config).values()]
    # ADR-135 Amendments 4 and 7: an IAM-role engine's held key (an earlier engine of its name) is
    # read by no workload that reads the Secret whole.
    keyless_blanks = [
        {"name": key, "value": ""} for key in keyless_model_key_variables(config).values()
    ]
    blanks = [*blanks, *keyless_blanks]
    # ADR-140 Amendment 15 (the orchestrator's review, item 9): a connection's secret reaches the
    # Conduit alone.
    connection_blanks = [{"name": key, "value": ""} for key in connection_secret_variables(config)]
    # ADR-135 Amendment 2 decision 3: and the gateway's encryption key and database password; its
    # master key reaches the Conduit too, which calls the admin API with it.
    gateway_blanks = [
        {"name": GATEWAY_SALT, "value": ""},
        {"name": GATEWAY_DB_PASSWORD, "value": ""},
    ]
    master_blank = {"name": GATEWAY_MASTER, "value": ""}
    # ADR-135 Amendment 15: the read-only role's password reaches the Conduit alone.
    reader_blank = {"name": GATEWAY_TOKENS_READ_PASSWORD, "value": ""}
    for workload in [*workloads, *jobs]:
        # The gateway reads no Secret whole (no `envFrom`): each key it reads is named, and an
        # IAM-role engine's is not among them (`model_key_variables`), so it needs no blank.
        if workload.get("envFrom") and workload["name"] != "litellm":
            given = {e["name"] for e in workload.get("env", [])}
            hidden = [
                *blanks,
                *gateway_blanks,
                *([master_blank, reader_blank] if workload["name"] != "api" else []),
                *(connection_blanks if workload["name"] != "api" else []),
            ]
            workload["env"] = [
                *workload.get("env", []),
                *(b for b in hidden if b["name"] not in given),
            ]
    for workload in workloads:
        _cluster_changes(workload)
        if workload["name"] in waits:
            workload["initContainers"] = waits[workload["name"]]
    if pin.unresolved and not allow_unpinned:
        raise UnpinnedImagesError(pin.unresolved)

    values = {
        "secrets": {
            "name": SECRET_NAME,
            "keys": sorted(translate.secret_keys | {"OSPREY_ARCADEDB_CLUSTER_TOKEN"}),
            "defaults": dict(sorted(translate.secret_defaults.items())),
        },
        "storage": {
            "className": config.cluster.storage_class or "",
            "sharedClassName": config.cluster.shared_storage_class or "",
            "sharedSize": "200Gi",
        },
        "imagePullSecrets": [],
        "environment": environment,
        "files": files,
        # ADR-152 Amendment 3 item 3: the chart's own record that the page service runs here.
        # Written only with the setting on; with it off the values hold no such key.
        **({"pages": {"enabled": True}} if pages_service.enabled(config) else {}),
        "workloads": workloads,
        "jobs": jobs,
    }
    return {
        "values.yaml": _BANNER
        + yaml.safe_dump(values, sort_keys=False, default_flow_style=False, width=4096),
        "versions.lock": _render_versions_lock(
            list(pin.ran.values()),
            resolver,
            allow_unpinned=allow_unpinned,
            resolved_source_label=resolved_source_label,
        ),
    }


def _job(
    workload: dict[str, Any],
    services: dict[str, Any],
    name: str,
    waits: dict[str, list[dict[str, Any]]],
) -> dict[str, Any]:
    """A one-shot step as a Job. A service compose starts only once the step has finished waits
    for the step's mark on the volume they share."""
    dependants = [
        other
        for other, stanza in services.items()
        if (stanza.get("depends_on") or {}).get(name, {}).get("condition")
        == "service_completed_successfully"
    ]
    if dependants:
        command, args = workload.get("command"), workload.get("args")
        shared = workload.get("shared", [])
        if command != ["/bin/sh", "-c"] or not args or len(args) != 1 or len(shared) != 1:
            raise ClusterNotRenderable(f"{name}'s finish cannot be marked for {dependants}")
        mark = f"{shared[0]['mountPath']}/.ospreyflow-{name}-done"
        workload["args"] = [f"({args[0]}) && touch {mark}"]
        for dependant in dependants:
            waits.setdefault(dependant, []).append(
                {
                    "name": f"wait-for-{name}",
                    "image": workload["image"],
                    "command": ["/bin/sh", "-c"],
                    "args": [f"until [ -e {mark} ]; do sleep 5; done"],
                    "shared": shared,
                }
            )
    workload["kind"] = "Job"
    return workload


def _keeper(pin: _Pins, replicas: int) -> dict[str, Any]:
    """ClickHouse's coordination (05 §3b), which compose does not run: one server needs none."""
    return {
        "name": "clickhouse-keeper",
        "kind": "StatefulSet",
        "replicas": replicas,
        "image": pin("clickhouse-keeper", KEEPER_IMAGE),
        "command": ["/bin/sh", "-c"],
        # The id is the pod's ordinal plus one: the Keepers' Raft numbers its servers from one.
        # `$$(` is the chart's escape for a `$(` the shell reads.
        "args": ["export KEEPER_ID=$$((${HOSTNAME##*-} + 1)); exec /entrypoint.sh"],
        "egress": False,
        "ports": [{"port": port, "target": port} for port in PORTS["clickhouse-keeper"]],
        "files": [
            {"key": "keeper.xml", "mountPath": "/etc/clickhouse-keeper/keeper_config.d/raft.xml"}
        ],
        "claims": [
            {"name": claim, "mountPath": path, "size": size}
            for claim, path, size in CLAIMS["clickhouse-keeper"]
        ],
        "probe": {
            "exec": ["/bin/sh", "-c", "echo ruok | nc -w 2 127.0.0.1 9181 | grep -q imok"],
            "periodSeconds": 10,
            "timeoutSeconds": 5,
            "failureThreshold": 12,
        },
    }


def _cluster_changes(workload: dict[str, Any]) -> None:
    """What a cluster changes of a service beyond its replica count (05 §3b)."""
    name = workload["name"]
    if workload.get("kind") == "StatefulSet":
        workload.setdefault("env", []).insert(0, {"name": "POD_NAME", "field": "metadata.name"})
    if name == "arcadedb":
        env = [e for e in workload["env"] if e["name"] != "JAVA_OPTS"]
        for key in ("OSPREY_ARCADEDB_PASSWORD", "OSPREY_ARCADEDB_CLUSTER_TOKEN"):
            if all(e["name"] != key for e in env):
                env.insert(1, {"name": key, "secret": key})
        env.append({"name": "JAVA_OPTS", "value": _arcadedb_java_opts(workload["replicas"])})
        workload["env"] = env
    if name == "clickhouse":
        workload["env"].insert(
            1, {"name": "POD_ADDRESS", "value": "$(POD_NAME).clickhouse-headless"}
        )
        workload["files"] = [
            *workload.get("files", []),
            {"key": "clickhouse.xml",
             "mountPath": "/etc/clickhouse-server/config.d/replication.xml"},
            {"key": "clickhouse-users.xml",
             "mountPath": "/etc/clickhouse-server/users.d/replicated-only.xml"},
        ]  # fmt: skip
        # The adapter reads `CLICKHOUSE_PASSWORD`; the server's own config reads it too.
        if all(e["name"] != "CLICKHOUSE_PASSWORD" for e in workload["env"]):
            workload["env"].append(
                {"name": "CLICKHOUSE_PASSWORD", "secret": "OSPREY_CLICKHOUSE_PASSWORD"}
            )
    if name == "keycloak":
        workload["env"] += [
            {"name": "KC_CACHE", "value": "ispn"},
            {"name": "KC_CACHE_STACK", "value": "kubernetes"},
        ]
        workload["jgroups"] = True
    if name == "proxy":
        workload["public"] = True
    if name == "workspace":
        # Its nginx resolves the Conduit with no search domain: the Service's full name.
        workload["env"] = [
            *workload.get("env", []),
            {"name": "POD_NAMESPACE", "field": "metadata.namespace"},
            {"name": "OSPREY_CONDUIT_HOST", "value": "api.$(POD_NAMESPACE).svc.cluster.local"},
        ]
