"""Lite over HTTPS with its own certificate authority, as rendered and staged (backlog B20; the
owner's ruling of 1 December 2026; `harness.local_ca`).

**What is asked, and which case fails if it is broken (rule 12).**

* **No private key reaches a container it is not for.** Every service of every rendered compose
  file of Lite over HTTPS (both brands, three origins) is read, mount
  by mount, short form and long: `root-key.pem` is mounted by none, and `site-key.pem` by the
  front proxy alone: `test_no_service_mounts_the_root_key_and_only_the_proxy_the_leafs`.
* **The page service is given the public root alone**, read-only, where node's trust variable
  names it: `test_the_page_service_mounts_root_pem_alone_and_node_is_told_where`.
* **The front proxy serves the leaf on this computer only**: every port it publishes is bound to
  `127.0.0.1`, the origin's port to its HTTPS listener, 8443, and each site is served with the
  leaf mounted read-only: `test_the_proxy_publishes_on_loopback_alone_and_serves_the_leaf`.
* **Keycloak publishes the https identity address** the page service is given:
  `test_keycloak_is_given_the_https_identity_address`.
* **Staged by `harness.apply`**: the authority made in the stage, the proxy's account written
  beside the secrets, the root kept across a second apply, moved into place with its modes and no
  key copied with the umask's: `test_an_apply_stages_the_authority_and_keeps_the_root`,
  `test_the_move_into_place_never_copies_a_key_with_the_umasks_mode`; a leaf made again restarts
  the proxy alone: `test_a_new_leaf_restarts_the_proxy_alone`. Lite over plain HTTP is refused
  before anything is staged: `test_lite_over_plain_http_is_refused_before_anything_is_staged`.
* **The tools on this computer trust the root** to reach the deployment by name:
  `test_the_host_tools_trust_the_deployments_root`.

It writes only to `tmp_path`, renders with the reference render's pinned resolver, and needs no
Docker and no Caddy: that the proxy image's own Caddy loads these Caddyfiles, and that a real
browser and node accept the leaf from it, are for the first real install.
"""

from __future__ import annotations

import os
import shutil
import stat
from collections.abc import Iterator
from pathlib import Path
from typing import Any
from unittest import mock

import pytest
import yaml
from harness import local_ca, page_addresses
from tools import reference_render as ref

from schemas.deployment import OspreyConfig
from tests.harness.page_addresses_fixtures import render_of

ORIGINS = (
    "https://ospreyflow.localhost",
    "https://alpha.localhost:8090",
    "https://alpha.localhost:8443",
)


def _config(origin: str, *, brand: str = "ospreyflow", **more: Any) -> OspreyConfig:
    raw = ref.raw_config("local-lite")
    raw["network"]["public_origin"] = origin
    if brand == "govuk":
        raw["appearance"] = dict(ref.GOVUK_APPEARANCE)
    raw.update(more)
    return OspreyConfig.model_validate(raw)


@pytest.fixture(autouse=True)
def _partial_tree() -> Iterator[None]:
    from scripts import tree_parity

    with mock.patch.object(tree_parity, "govuk_tree_state", lambda *a, **k: "partial"):
        yield


def _services(config: OspreyConfig) -> dict[str, Any]:
    return yaml.safe_load(render_of(config)["compose.yaml"])["services"]


def _mounts(service: dict[str, Any]) -> list[tuple[str, str, bool]]:
    """Each bind or volume mount as (source, target, read-only), short form or long."""
    found = []
    for volume in service.get("volumes") or []:
        if isinstance(volume, dict):
            found.append(
                (
                    str(volume.get("source")),
                    str(volume.get("target")),
                    bool(volume.get("read_only")),
                )
            )
        else:
            parts = str(volume).split(":")
            found.append((parts[0], parts[1], parts[2:] == ["ro"]))
    return found


EVERY = [(origin, brand) for origin in ORIGINS for brand in ref.BRANDS]


def _key_findings(compose_text: str) -> list[str]:
    """What is wrong with a rendered compose file's mounts of `pki/`: the root's key mounted by any
    service (or named anywhere in the file), the leaf's key by any service but the proxy."""
    found = []
    if local_ca.ROOT_KEY in compose_text:
        found.append(f"{local_ca.ROOT_KEY} is named in the compose file")
    for name, service in yaml.safe_load(compose_text)["services"].items():
        for source, _target, _ro in _mounts(service):
            if source.endswith(local_ca.ROOT_KEY):
                found.append(f"{name} mounts {source}")
            elif source.endswith(local_ca.SITE_KEY) and name != "proxy":
                found.append(f"{name} mounts {source}")
    return found


def _pki_holders(compose_text: str) -> dict[str, list[str]]:
    services = yaml.safe_load(compose_text)["services"]
    holders = {
        name: [source for source, _t, _ro in _mounts(service) if "pki" in source]
        for name, service in services.items()
    }
    return {name: sources for name, sources in holders.items() if sources}


@pytest.mark.parametrize(("origin", "brand"), EVERY)
def test_no_service_mounts_the_root_key_and_only_the_proxy_the_leafs(origin: str, brand: str) -> None:
    compose = render_of(_config(origin, brand=brand))["compose.yaml"]
    assert _key_findings(compose) == []
    holders = _pki_holders(compose)
    assert holders.pop("proxy") == ["./pki/site.pem", "./pki/site-key.pem"]
    assert holders == {"pages": ["./pki/root.pem"]}


@pytest.mark.parametrize(
    ("service", "key", "says"),
    [
        ("api", local_ca.ROOT_KEY, "api mounts ./pki/root-key.pem"),
        ("proxy", local_ca.ROOT_KEY, "proxy mounts ./pki/root-key.pem"),
        ("pages", local_ca.SITE_KEY, "pages mounts ./pki/site-key.pem"),
    ],
)
def test_the_key_scan_is_red_for_a_planted_mount(service: str, key: str, says: str) -> None:
    """Rule 15: the scan above at the shape the render writes (a real rendered file, a key's
    mount added to a real service in the long form the render uses for `pki/`): clean first, red
    naming the service, clean again."""
    compose = render_of(_config(ORIGINS[0]))["compose.yaml"]
    assert _key_findings(compose) == []
    document = yaml.safe_load(compose)
    document["services"][service].setdefault("volumes", []).append(
        {"type": "bind", "source": f"./pki/{key}", "target": "/k.pem", "read_only": True}
    )
    assert says in _key_findings(yaml.safe_dump(document))
    assert _key_findings(compose) == []


@pytest.mark.parametrize("brand", ref.BRANDS)
@pytest.mark.parametrize("origin", ORIGINS)
def test_the_page_service_mounts_root_pem_alone_and_node_is_told_where(
    origin: str, brand: str
) -> None:
    pages = _services(_config(origin, brand=brand))["pages"]
    from_pki = [m for m in _mounts(pages) if "pki" in m[0]]
    assert from_pki == [("./pki/root.pem", page_addresses.CA_IN_SERVICE, True)]
    assert pages["environment"][page_addresses.TRUST_VARIABLE] == page_addresses.CA_IN_SERVICE
    # The long form, so a missing root stops the start rather than Docker making a folder there.
    [long] = [v for v in pages["volumes"] if isinstance(v, dict)]
    assert long["bind"] == {"create_host_path": False}


@pytest.mark.parametrize("origin", ORIGINS)
def test_the_proxy_publishes_on_loopback_alone_and_serves_the_leaf(origin: str) -> None:
    from harness.site import CERT_IN_PROXY, KEY_IN_PROXY, PROXY_HTTPS_PORT, PROXY_USER

    config = _config(origin)
    artefacts = render_of(config)
    proxy = yaml.safe_load(artefacts["compose.yaml"])["services"]["proxy"]
    port = page_addresses.parse_origin(config)[2]
    assert proxy["ports"][0] == f"127.0.0.1:{port}:{PROXY_HTTPS_PORT}"
    assert all(str(mapping).startswith("127.0.0.1:") for mapping in proxy["ports"]), proxy["ports"]
    assert ("./pki/site.pem", CERT_IN_PROXY, True) in _mounts(proxy)
    assert ("./pki/site-key.pem", KEY_IN_PROXY, True) in _mounts(proxy)
    assert proxy["user"] == PROXY_USER
    assert "proxy-data:/data" not in proxy.get("volumes", [])
    caddyfile = artefacts["Caddyfile"]
    assert "\tauto_https off\n" in caddyfile
    assert f"\thttps_port {PROXY_HTTPS_PORT}\n" in caddyfile
    sites = [line for line in caddyfile.splitlines() if line.startswith("https://")]
    assert sites, caddyfile
    assert caddyfile.count(f"\ttls {CERT_IN_PROXY} {KEY_IN_PROXY}\n") == len(sites)


@pytest.mark.parametrize("origin", ORIGINS)
def test_keycloak_is_given_the_https_identity_address(origin: str) -> None:
    config = _config(origin)
    hostname = _services(config)["keycloak"]["environment"]["KC_HOSTNAME"]
    derived = page_addresses.require(config)
    assert derived is not None
    assert hostname == derived.identity
    assert hostname.startswith("https://id.")


# ---- staged by harness.apply -------------------------------------------------------------------


def _named(home: Path, origin: str) -> tuple[OspreyConfig, Path, Path]:
    from harness.render import REPO_ROOT, load_config

    folder = home / ".ospreyflow" / "deployments" / "alpha"
    folder.mkdir(parents=True)
    raw = {
        "profile": "local-lite",
        "deployment": {"name": "alpha", "graph_port": 2503},
        "network": {"public_origin": origin},
        "components": {"source_path": str(REPO_ROOT),
                       "storage": {"ingest": str(home / "in"), "tiles": str(home / "tiles")}},
    }  # fmt: skip
    path = folder / "osprey.yaml"
    path.write_text(yaml.safe_dump(raw), encoding="utf-8")
    out_dir = home / ".ospreyflow" / "deployments" / "alpha" / "rendered"
    return load_config(path), path, out_dir


def _stage(config: OspreyConfig, path: Path, out_dir: Path) -> Path:
    from harness.apply import stage_deployment

    stage = out_dir.parent / f".{out_dir.name}.staging"
    env = out_dir / "deployment.env"
    stage_deployment(
        config, path, stage, realm="osprey", demo_analyst=False, images_from=None,
        previous_env=env.read_text(encoding="utf-8") if env.is_file() else "", environ={},
        installed=out_dir,
    )  # fmt: skip
    return stage


def _pki(folder: Path) -> dict[str, bytes]:
    return {p.name: p.read_bytes() for p in sorted((folder / local_ca.FOLDER).iterdir())}


def test_an_apply_stages_the_authority_and_keeps_the_root(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from harness.apply import move_into_place

    # Rootful Docker, pinned: the proxy runs as the key's own host ids. A rootless runner's Docker would
    # answer 0 (`local_ca.proxy_ids`, held in `test_local_ca.py`), which is not what this test is about.
    monkeypatch.setattr(local_ca, "docker_is_rootless", lambda: False)
    config, path, out_dir = _named(tmp_path, "https://alpha.localhost:8090")
    stage = _stage(config, path, out_dir)
    for name, mode in local_ca.MODES.items():
        assert stat.S_IMODE((stage / local_ca.FOLDER / name).stat().st_mode) == mode, name
    env = (stage / "deployment.env").read_text(encoding="utf-8")
    assert f"OSPREY_PROXY_UID={os.getuid()}\n" in env
    assert f"OSPREY_PROXY_GID={os.getgid()}\n" in env
    leaf = (stage / local_ca.FOLDER / local_ca.SITE).read_bytes()
    from cryptography import x509

    assert local_ca.leaf_names(x509.load_pem_x509_certificate(leaf)) == {
        "alpha.localhost", "id.alpha.localhost", "bi.alpha.localhost"
    }  # fmt: skip
    out_dir.mkdir(parents=True)
    move_into_place(stage, out_dir)
    first = _pki(out_dir)
    shutil.rmtree(stage)
    # A second apply (the same settings): the authority carried, nothing made again.
    again = _stage(config, path, out_dir)
    assert _pki(again) == first


def test_lite_over_plain_http_is_refused_before_anything_is_staged(tmp_path: Path) -> None:
    """Lite over plain HTTP has no authority and no page service that can sign anyone in, and the
    page service runs on every install (0.7.5, slice P1): `apply`'s staging is refused, in words,
    and leaves no authority, no compose file and no env file behind."""
    from harness.apply import stage_deployment
    from harness.render import REPO_ROOT

    raw = {
        "profile": "local-lite",
        "network": {"public_origin": "http://alpha.localhost:8090"},
        "components": {"source_path": str(REPO_ROOT),
                       "storage": {"ingest": str(tmp_path / "in"), "tiles": str(tmp_path / "t")}},
    }  # fmt: skip
    path = tmp_path / "osprey.yaml"
    path.write_text(yaml.safe_dump(raw), encoding="utf-8")
    stage = tmp_path / ".x.staging"
    with pytest.raises(page_addresses.PageServiceNeedsHttps, match="over plain HTTP"):
        stage_deployment(
            OspreyConfig.model_validate(raw), path, stage, realm="osprey", demo_analyst=False,
            images_from=None, previous_env="", environ={}, installed=tmp_path / "x",
        )  # fmt: skip
    assert not (stage / local_ca.FOLDER).exists()
    assert not (stage / "compose.yaml").exists()


def test_the_move_into_place_never_copies_a_key_with_the_umasks_mode(tmp_path: Path) -> None:
    """`copytree` makes each file with the umask's mode and narrows it after: never for the
    authority's files, which reach the deployment's folder `600` from their first byte."""
    from harness import apply

    stage = tmp_path / ".d.staging"
    local_ca.ensure(stage / local_ca.FOLDER, ("a.localhost", "id.a.localhost", "bi.a.localhost"))
    (stage / "compose.yaml").write_text("services: {}\n", encoding="utf-8")
    out_dir = tmp_path / "d"
    out_dir.mkdir()
    copied: list[str] = []
    real_copy, real_tree = shutil.copy2, shutil.copytree

    def recording(source: Any, target: Any, **kwargs: Any) -> Any:
        copied.append(str(source))
        return real_copy(source, target, **kwargs)

    def tree(*args: Any, **kwargs: Any) -> Any:
        return real_tree(*args, **{**kwargs, "copy_function": recording})

    with mock.patch.object(shutil, "copytree", tree):
        apply.move_into_place(stage, out_dir)
    assert not [c for c in copied if f"/{local_ca.FOLDER}/" in c], copied
    assert any(c.endswith("compose.yaml") for c in copied)
    for name, mode in local_ca.MODES.items():
        held = out_dir / local_ca.FOLDER / name
        assert stat.S_IMODE(held.stat().st_mode) == mode, name
        assert held.read_bytes() == (stage / local_ca.FOLDER / name).read_bytes()


def test_a_new_leaf_restarts_the_proxy_alone(tmp_path: Path) -> None:
    from harness.apply import move_into_place, services_to_restart

    config, path, out_dir = _named(tmp_path, "https://alpha.localhost:8090")
    stage = _stage(config, path, out_dir)
    out_dir.mkdir(parents=True)
    move_into_place(stage, out_dir)
    shutil.rmtree(stage)
    again = _stage(config, path, out_dir)
    assert services_to_restart(out_dir, again) == set()
    names = local_ca.names(config)
    leaf = (again / local_ca.FOLDER / local_ca.SITE).read_bytes()
    from cryptography import x509

    end = x509.load_pem_x509_certificate(leaf).not_valid_after_utc
    import datetime as dt

    assert local_ca.ensure(
        again / local_ca.FOLDER, names, now=end - dt.timedelta(days=10)
    ).leaf_made
    assert services_to_restart(out_dir, again) == {"proxy"}


def test_the_host_tools_trust_the_deployments_root(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from harness import site

    trusted: list[list[str]] = []
    monkeypatch.setattr(site, "_trust", lambda files: trusted.append(list(files)))
    site.trust_the_local_ca_in(tmp_path)
    assert trusted == []
    local_ca.ensure(tmp_path / local_ca.FOLDER, ("a.localhost", "id.a.localhost", "bi.a.localhost"))
    site.trust_the_local_ca_in(tmp_path)
    assert trusted == [[str(tmp_path / local_ca.FOLDER / local_ca.ROOT)]]
    # And every tool that finds the deployment by its address file (backup, restore, sign-in).
    (tmp_path / "deployment.env").write_text(
        "OSPREY_GLASS_ORIGIN=https://a.localhost\nOSPREY_IDENTITY_ORIGIN=https://id.a.localhost\n",
        encoding="utf-8",
    )
    trusted.clear()
    site.deployment_origins(tmp_path / "deployment.env")
    assert trusted == [[str(tmp_path / local_ca.FOLDER / local_ca.ROOT)]]
