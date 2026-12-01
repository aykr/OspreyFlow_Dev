"""`profile: cluster` renders the chart's values from the same services as compose —
`spec/05_DEPLOYMENT.md` §3b, `spec/06_DECISIONS.md` ADR-114 Amendment 12.

The chart's own promises (the manifests valid, nothing but the proxy published, no Secret in them)
are checked against the chart itself in `test_helm_chart.py`; these are the values' promises.
"""

from __future__ import annotations

import hashlib
import re
from pathlib import Path
from typing import Any

import pytest
import yaml
from harness.cluster import REPLICAS, ClusterNotRenderable
from harness.render import render

from schemas.deployment import OspreyConfig

MANAGED = {
    "postgres": {"host": "db.example.internal"},
    "valkey": {"host": "cache.example.internal", "port": 6380, "tls": True},
}
AWS = {**MANAGED, "object_store": {"endpoint": "s3.eu-west-2.amazonaws.com", "region": "eu-west-2"},
       "search": {"url": "https://search-osprey.eu-west-2.es.amazonaws.com"}}  # fmt: skip
AZURE = {**MANAGED, "media": {"blob_account": "ospreymedia1a2b"}}


def _resolver(ref: str) -> str:
    return "sha256:" + hashlib.sha256(ref.encode()).hexdigest()


def cluster_config(external: dict[str, Any] = AWS, **more: Any) -> OspreyConfig:
    return OspreyConfig.model_validate(
        {
            "profile": "cluster",
            "components": {"analytics_engine": "clickhouse"},
            "network": {"public_origin": "https://osprey.example.org"},
            "reporting": {"sync": True, "superset": True},
            "external": external,
            "cluster": {"shared_storage_class": "efs-sc"},
            **more,
        }
    )


def values_for(config: OspreyConfig) -> dict[str, Any]:
    return yaml.safe_load(render(config, resolver=_resolver).artefacts["values.yaml"])


def _workloads(values: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {w["name"]: w for w in values["workloads"]}


def _containers(values: dict[str, Any]) -> list[dict[str, Any]]:
    pods = [*values["workloads"], *values["jobs"]]
    return [*pods, *(c for p in pods for c in p.get("initContainers", []))]


def test_a_cluster_renders_the_charts_values_and_its_lock() -> None:
    result = render(cluster_config(), resolver=_resolver)
    assert set(result.artefacts) == {"values.yaml", "versions.lock"}
    lock = yaml.safe_load(result.artefacts["versions.lock"])["images"]
    values = values_for(cluster_config())
    ran = {c["name"] for c in [*values["workloads"], *values["jobs"]]} | {
        "keycloak-db",
        "litellm-db",  # ADR-135 Amendment 2: the gateway's database, made before it starts
    }
    assert {entry["service"] for entry in lock} == ran


def test_no_workload_runs_what_the_cloud_runs() -> None:
    aws = _workloads(values_for(cluster_config(AWS)))
    assert not {"postgres", "valkey", "objectstore", "opensearch"} & set(aws)
    azure = _workloads(values_for(cluster_config(AZURE)))
    # Azure has no managed S3 or OpenSearch: SeaweedFS beside Blob media, OpenSearch in the cluster.
    assert azure["objectstore"]["kind"] == azure["opensearch"]["kind"] == "StatefulSet"
    assert not {"postgres", "valkey"} & set(azure)


def test_the_replicas_are_the_specifications() -> None:
    workloads = _workloads(values_for(cluster_config()))
    assert {name: workloads[name]["replicas"] for name in REPLICAS} == {
        "workspace": 2, "api": 2, "report-sync": 2, "superset": 2, "worker": 3, "proxy": 2,
        "keycloak": 2, "arcadedb": 3, "clickhouse": 2, "clickhouse-keeper": 3,
    }  # fmt: skip


def test_every_store_keeps_its_data_on_a_volume_of_its_own() -> None:
    workloads = _workloads(values_for(cluster_config(AZURE)))
    for store in ("arcadedb", "clickhouse", "clickhouse-keeper", "objectstore", "opensearch"):
        assert workloads[store]["kind"] == "StatefulSet" and workloads[store]["claims"], store
    assert [c["mountPath"] for c in workloads["arcadedb"]["claims"]] == [
        "/home/arcadedb/databases",
        "/home/arcadedb/config",
    ]
    assert not [w for w in workloads.values() if w["kind"] == "Deployment" and "claims" in w]


#: One reference and one digest, anchored at both ends: an image already given by its digest
#: (the gateway, the local models) once came out `ref@sha256:…@sha256:…`, which the end-anchored
#: pattern passed and no registry pulls.
PINNED = re.compile(r"^[^@\s]+@sha256:[0-9a-f]{64}$")


def test_every_image_is_pinned_by_digest() -> None:
    for container in _containers(values_for(cluster_config())):
        assert PINNED.fullmatch(container["image"]), (container["name"], container["image"])


def test_the_pin_pattern_refuses_a_second_digest() -> None:
    digest = "sha256:" + "a" * 64
    assert PINNED.fullmatch(f"ghcr.io/berriai/litellm@{digest}")
    assert not PINNED.fullmatch(f"ghcr.io/berriai/litellm@{digest}@{digest}")


def test_the_job_workers_are_the_releases_own_images() -> None:
    workloads = _workloads(values_for(cluster_config()))
    api = workloads["api"]["image"].split("@")[0]
    registry, tag = api.rsplit("/", 1)[0], api.rsplit(":", 1)[1]
    for worker in ("worker", "report-sync", "superset"):
        assert workloads[worker]["image"].startswith(f"{registry}/{worker}:{tag}@"), worker
    # The report sync's own image starts the sync; the Conduit's entrypoint is not carried over.
    assert "command" not in workloads["report-sync"]


def test_only_the_proxy_is_public() -> None:
    assert [w["name"] for w in values_for(cluster_config())["workloads"] if w.get("public")] == [
        "proxy"
    ]


def test_no_compose_variable_survives_the_translation() -> None:
    text = render(cluster_config(), resolver=_resolver).artefacts["values.yaml"]
    assert not re.findall(r"\$\{[A-Z][A-Z0-9_]*(?::?[-?][^}]*)?\}", text)


def test_every_secret_a_workload_reads_is_listed_for_the_install() -> None:
    values = values_for(cluster_config())
    named = {e["secret"] for c in _containers(values) for e in c.get("env", []) if "secret" in e}
    assert named and named <= set(values["secrets"]["keys"])
    # `OSPREY_POSTGRES_DB` (AD1c round 10): the database steps are told the Conduit's database, to take
    # PUBLIC's defaults off it; defaulted to the configured one, as the login is.
    # `VALKEY_PASSWORD` (0.7.5, slice P1): the page service, on every install, reads its session
    # store's password, none unless the managed cache has one.
    assert values["secrets"]["defaults"] == {"OSPREY_KEYCLOAK_ADMIN": "admin",
                                             "OSPREY_POSTGRES_DB": "ospreyflow",
                                             "OSPREY_POSTGRES_USER": "osprey",
                                             "VALKEY_PASSWORD": ""}  # fmt: skip


def test_the_model_timeouts_reach_the_conduit_from_the_environment_at_their_defaults() -> None:
    """ADR-135 Amendment 13's two timeouts, rendered for compose as `${VAR:-default}` (D2's
    render-timeouts.diff, merged 47824b7): read as secrets with a default, they stopped
    chart-check (the orchestrator, 14 November 2026). They are not secrets: the cluster's
    environment holds each at its default, for the operator to change there, and the Conduit
    reads it from there; no secret is named for either."""
    values = values_for(cluster_config())
    timeouts = {"OSPREY_MODEL_TIMEOUT_SECONDS": "900", "OSPREY_HOSTED_MODEL_TIMEOUT_SECONDS": "120"}
    assert {k: values["environment"].get(k) for k in timeouts} == timeouts
    api = {e["name"]: e for e in _workloads(values)["api"]["env"]}
    for name in timeouts:
        assert api[name] == {"name": name, "config": name}, api[name]
        assert name not in values["secrets"]["keys"] and name not in values["secrets"]["defaults"]


def test_the_rendered_model_timeouts_are_the_adapters_own_defaults() -> None:
    """The render's defaults (`harness.render.MODEL_TIMEOUTS`) are what the model adapters fall back
    to when the variable is unset, so a deployment that sets neither waits as long either way."""
    from harness.render import MODEL_TIMEOUTS

    core = Path(__file__).resolve().parents[3] / "OspreyFlow_Core/packages/adapters"
    source = "".join(
        (core / f).read_text(encoding="utf-8")
        for f in ("model_litellm/client.py", "extract_laurium/adapter.py")
    )
    fallbacks = dict(
        re.findall(r'os\.environ\.get\(\s*"(OSPREY_\w*MODEL_TIMEOUT_SECONDS)",\s*"(\d+)"', source)
    )
    assert fallbacks == MODEL_TIMEOUTS


def test_no_secret_is_in_the_values() -> None:
    values = values_for(cluster_config())
    assert not [k for k in values["environment"] if re.search("(PASSWORD|SECRET|_TOKEN|_KEY)$", k)]
    for container in _containers(values):
        for entry in container.get("env", []):
            if re.search("(PASSWORD|SECRET|_TOKEN)$", entry["name"]):
                # An empty value is the blank that keeps a secret from a workload reading the
                # whole Secret (ADR-135 decision 2, Amendment 2 decision 3), never a secret.
                assert "value" not in entry or entry["value"] == "" or "$(" in entry["value"], entry


def test_the_stores_are_clustered() -> None:
    values = values_for(cluster_config())
    workloads = _workloads(values)
    java = next(e["value"] for e in workloads["arcadedb"]["env"] if e["name"] == "JAVA_OPTS")
    assert "-Darcadedb.ha.enabled=true" in java and "-Darcadedb.gremlin.engine=groovy" in java
    assert "-Darcadedb.server.name=$(POD_NAME)" in java
    assert "arcadedb-2.arcadedb-headless:2434:2480" in java
    environment = values["environment"]
    assert environment["ARCADEDB_HA"] == "true"  # ADR-101 Amendment 2
    assert environment["CLICKHOUSE_CLUSTER"] == "osprey"  # ADR-114 Amendment 12
    assert (environment["VALKEY_HOST"], environment["VALKEY_PORT"], environment["VALKEY_TLS"]) == (
        "cache.example.internal", "6380", "true",
    )  # fmt: skip
    clickhouse_files = {f["key"] for f in workloads["clickhouse"]["files"]}
    assert clickhouse_files == {"clickhouse.xml", "clickhouse-users.xml"}
    assert (
        "<database_replicated_allow_only_replicated_engine>1<"
        in values["files"]["clickhouse-users.xml"]
    )
    assert "clickhouse-1.clickhouse-headless" in values["files"]["clickhouse.xml"]
    keycloak = {e["name"]: e.get("value") for e in workloads["keycloak"]["env"]}
    assert keycloak["KC_CACHE_STACK"] == "kubernetes" and workloads["keycloak"]["jgroups"]


def test_keycloaks_database_is_made_before_it_starts() -> None:
    keycloak = _workloads(values_for(cluster_config()))["keycloak"]
    assert [c["name"] for c in keycloak["initContainers"]] == ["keycloak-db"]
    assert "-h db.example.internal" in keycloak["initContainers"][0]["args"][0]


def test_a_model_server_has_no_route_out_and_its_download_has() -> None:
    values = values_for(cluster_config())
    workloads = _workloads(values)
    assert workloads["ollama"]["egress"] is False and workloads["whisper"]["egress"] is False
    assert {j["name"]: j["egress"] for j in values["jobs"]} == {
        "ollama-models": True,
        "whisper-models": True,
    }


def test_the_speech_server_waits_for_its_download_to_be_marked_done() -> None:
    values = values_for(cluster_config())
    job = next(j for j in values["jobs"] if j["name"] == "whisper-models")
    mark = "/home/ubuntu/.cache/huggingface/.ospreyflow-whisper-models-done"
    assert job["args"][0].endswith(f"&& touch {mark}")
    wait = _workloads(values)["whisper"]["initContainers"][0]
    assert wait["args"] == [f"until [ -e {mark} ]; do sleep 5; done"]
    assert wait["shared"] == job["shared"]


def test_the_proxy_opens_no_loopback_door_on_a_cluster() -> None:
    caddyfile = values_for(cluster_config())["files"]["Caddyfile"]
    assert "arcadedb:2480" not in caddyfile and "http://:2480" not in caddyfile
    assert "reverse_proxy workspace:8080" in caddyfile


def test_the_evidence_folder_is_read_only_but_its_upload_folder() -> None:
    api = _workloads(values_for(cluster_config()))["api"]
    shared = {s["mountPath"]: (s["subPath"], s["readOnly"]) for s in api["shared"]}
    assert shared["/var/lib/osprey/ingest"] == ("ingest", True)
    assert shared["/var/lib/osprey/ingest/uploaded"] == ("ingest/uploaded", False)


@pytest.mark.parametrize(
    ("components", "said"),
    [
        ({"analytics_engine": "duckdb"}, "DuckDB would give each replica its own events"),
        ({"analytics_engine": "clickhouse", "graph_store": "janusgraph"}, "ArcadeDB's Raft"),
        ({"analytics_engine": "clickhouse", "source_path": "/src"}, "pulls the release's images"),
    ],
)
def test_what_a_cluster_cannot_run_is_refused_in_words(
    components: dict[str, str], said: str
) -> None:
    config = OspreyConfig.model_validate(
        {"profile": "cluster", "components": components, "external": AWS,
         "cluster": {"shared_storage_class": "efs-sc"},
         "network": {"public_origin": "https://osprey.example.org"}}
    )  # fmt: skip
    with pytest.raises(ClusterNotRenderable, match=re.escape(said)):
        render(config, resolver=_resolver)


def test_the_compose_profiles_still_render_compose() -> None:
    assert "compose.yaml" in render(OspreyConfig(), resolver=_resolver).artefacts


def test_a_variable_inside_a_value_is_defined_before_the_value_that_names_it() -> None:
    """Kubernetes expands `$(NAME)` only from earlier entries; compose's `${NAME}` inside a longer
    value becomes the variable first, then the value naming it."""
    from harness.cluster import _Translator

    translate = _Translator({"HEAP": "-Xmx1G"})
    env = translate.env({"OPTS": "-p=${PASS:?set} ${HEAP:-x}", "PLAIN": "a$$b", "WHOLE": "${PASS}"})
    assert env == [
        {"name": "PASS", "secret": "PASS"},
        {"name": "HEAP", "config": "HEAP"},
        {"name": "OPTS", "value": "-p=$(PASS) $(HEAP)"},
        {"name": "PLAIN", "value": "a$b"},
        {"name": "WHOLE", "secret": "PASS"},
    ]
    assert translate.secret_keys == {"PASS"}


@pytest.mark.parametrize(
    ("origin", "ports"),
    [
        ("https://osprey.example.org", [{"port": 80, "target": 80}, {"port": 443, "target": 443}]),
        # A plain-HTTP address is refused for Enterprise at validation (S11, the owner's ruling of
        # 2 November 2026; `test_deployment_schema.py`), so the balancer never answers one.
    ],
)
def test_the_load_balancer_reaches_the_port_caddy_listens_on(
    origin: str, ports: list[dict[str, int]]
) -> None:
    proxy = _workloads(values_for(cluster_config(network={"public_origin": origin})))["proxy"]
    assert proxy["ports"] == ports
    probed = re.search(r"127\.0\.0\.1:(\d+)/healthz", proxy["probe"]["exec"][-1])
    assert probed is not None and int(probed[1]) in {p["target"] for p in ports}


def test_the_workspace_names_the_conduit_by_its_full_service_name() -> None:
    """nginx's resolver applies no search domain, so `api` alone resolves nowhere on a cluster
    (`test_workspace_proxy.py`); the namespace is the pod's own."""
    workspace = _workloads(values_for(cluster_config()))["workspace"]
    # Beside the gateway's secrets, blanked (ADR-135 Amendment 2 decision 3).
    assert [e for e in workspace["env"] if e.get("value") != ""] == [
        {"name": "POD_NAMESPACE", "field": "metadata.namespace"},
        {"name": "OSPREY_CONDUIT_HOST", "value": "api.$(POD_NAMESPACE).svc.cluster.local"},
    ]


def test_no_workload_but_the_gateway_reads_its_encryption_key_or_database_password() -> None:
    """ADR-135 Amendment 2 decision 3: every workload reading the whole Secret has the gateway's
    encryption key and database password blanked above it; the master key reaches the Conduit too,
    which calls the admin API with it."""
    values = values_for(cluster_config())
    for container in _containers(values):
        if not container.get("envFrom") or container["name"] == "litellm":
            continue
        env = {e["name"]: e for e in container.get("env", [])}
        for secret in ("OSPREY_LITELLM_SALT_SECRET", "OSPREY_LITELLM_DB_PASSWORD"):
            assert env.get(secret) == {"name": secret, "value": ""}, (container["name"], secret)
        master = env.get("OSPREY_LITELLM_MASTER_SECRET")
        if container["name"] != "api":
            assert master == {"name": "OSPREY_LITELLM_MASTER_SECRET", "value": ""}, container[
                "name"
            ]


def test_the_storage_classes_are_the_clusters_own() -> None:
    storage = values_for(
        cluster_config(cluster={"storage_class": "gp3", "shared_storage_class": "efs-sc"})
    )["storage"]
    assert (storage["className"], storage["sharedClassName"]) == ("gp3", "efs-sc")
    default = values_for(cluster_config())["storage"]
    assert (default["className"], default["sharedClassName"]) == ("", "efs-sc")


def test_a_valkey_workload_in_the_chart_would_never_evict_a_key_on_its_own() -> None:
    """ADR-124 Amendment 4. The cluster profile runs no Valkey of its own (a managed one is
    configured under `external:`, and its eviction policy is the operator's to set: the install
    runbook says `noeviction`), so there is nothing in the chart to carry the argument today. If a
    template ever adds a Valkey workload, it must carry it."""
    from harness.render import REPO_ROOT

    templates = "\n".join(
        path.read_text()
        for path in (REPO_ROOT / "deploy" / "helm" / "ospreyflow" / "templates").glob("*.yaml")
    )
    if "valkey" in templates.lower():
        assert "--maxmemory-policy" in templates and "noeviction" in templates


def test_a_cluster_gives_no_workload_but_the_gateway_a_model_key() -> None:
    """ADR-135 decision 2. Lite's Conduit is told whether a key is present by Compose
    (`${KEY:+yes}`); read as a plain reference here it would hand the Conduit the key itself. A
    cluster install stops without every enabled provider's key (`provider_secret_lines`), so the
    presence is "yes"; and every `envFrom` reader blanks the key above the Secret."""
    values = values_for(
        cluster_config(
            models={"local_only": False, "sendable_handling_codes": ["P"],
                    "providers": [{"name": "gemini", "roles": {"extraction": "gemini-2.5-flash"}}]}
        )
    )  # fmt: skip
    workloads = _workloads(values)
    api = {e["name"]: e for e in workloads["api"]["env"]}
    assert api["OSPREY_MODEL_KEY_PRESENT_GEMINI"] == {
        "name": "OSPREY_MODEL_KEY_PRESENT_GEMINI",
        "value": "yes",
    }
    assert api["OSPREY_MODEL_KEY_GEMINI"] == {"name": "OSPREY_MODEL_KEY_GEMINI", "value": ""}
    for container in _containers(values):
        for entry in container.get("env", []):
            if entry.get("secret") == "OSPREY_MODEL_KEY_GEMINI":
                assert container["name"] == "litellm", container["name"]
        if container.get("envFrom") and container["name"] != "litellm":
            blanked = {e["name"]: e.get("value") for e in container.get("env", [])}
            assert blanked.get("OSPREY_MODEL_KEY_GEMINI") == "", container["name"]
    assert "OSPREY_MODEL_KEY_GEMINI" in values["secrets"]["keys"]
