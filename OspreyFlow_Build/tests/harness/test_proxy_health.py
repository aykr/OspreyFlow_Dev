"""The front proxy's own health check passes against the real Caddy, on HTTPS — ADR-114
Amendment 4, `spec/05_DEPLOYMENT.md` §3b.

Found 14 October 2026 installing the chart in a real cluster: on an HTTPS address the check asked
`http://127.0.0.1:80/healthz`, Caddy redirected it to HTTPS, and HTTPS to a bare address has no
certificate, so the proxy never became healthy — in a cluster, or in Lite or Small on HTTPS. Nothing
had run the check against Caddy itself. This does: the pinned image, the rendered Caddyfile, and the
exact command the compose file and the chart run.

Since the owner's ruling P4 of 1 December 2026 (commit 68971d636), Lite over `https://` is served
with the leaf of the deployment's own authority (`harness.local_ca`), mounted where the compose file
mounts it, and the proxy runs as the account that owns the key (`OSPREY_PROXY_UID`/`_GID`, which
`apply` writes into `deployment.env` and Compose fills in). So the container is started here the way
Compose starts it: the authority made by `local_ca.ensure`, the compose file's own mounts, and its
`user` with the two variables filled from the key's owner, as `local_ca.owner_lines` reads it.

The plain-HTTP listener is health only: no port 80 is published without `network.redirect_http`
(ADR-114 Amendment 33, decision "443 only"; `spec/05_DEPLOYMENT.md` §3b "What it publishes"), so a
name's plain-HTTP request on it is answered 404 and never proxied. The redirect itself, with
`redirect_http`, is `test_proxy_tls_caddy.py::test_port_80_only_redirects_against_caddy`.
"""

from __future__ import annotations

import subprocess
import time
import uuid
from pathlib import Path
from typing import Any

import pytest
from harness import local_ca
from harness.render import compose_services, service_images
from harness.site import PROXY_IMAGE, render_caddyfile

from schemas.deployment import OspreyConfig


def _docker(*args: str, check: bool = True) -> subprocess.CompletedProcess[str]:
    done = subprocess.run(
        ["docker", *args], capture_output=True, text=True, timeout=120, check=False
    )
    if check:
        assert done.returncode == 0, done.stderr or done.stdout
    return done


def _user(proxy: dict[str, Any], folder: Path) -> list[str]:
    """`--user` as Compose gives it: the compose file's `user`, its two variables filled from the
    owner of the mounted key, as `apply` writes them."""
    if "user" not in proxy:
        return []
    held = (folder / local_ca.FOLDER / local_ca.SITE_KEY).stat()
    # Its ids as the proxy's container sees them (`local_ca.proxy_ids`: 0 on rootless Docker, as on the
    # self-hosted runner; group 1's CI run 47330105077).
    uid, gid = local_ca.proxy_ids(held, local_ca.docker_is_rootless())
    user = str(proxy["user"]).replace("${OSPREY_PROXY_UID:?}", str(uid)).replace("${OSPREY_PROXY_GID:?}", str(gid))
    assert "$" not in user, f"a variable the test does not fill: {user}"
    return ["--user", user]


def _mounts(proxy: dict[str, Any], folder: Path) -> list[str]:
    """The compose file's own mounts, each `./` source under `folder`, read-only as it says."""
    out: list[str] = []
    for volume in proxy.get("volumes", []):
        if isinstance(volume, str):
            source, target, *mode = volume.split(":")
            read_only = mode == ["ro"]
        else:
            source, target = volume["source"], volume["target"]
            read_only = bool(volume.get("read_only"))
        assert source.startswith("./"), f"a mount the test does not place: {volume}"
        out += ["-v", f"{folder / source[2:]}:{target}{':ro' if read_only else ''}"]
    return out


@pytest.mark.parametrize("origin", ["https://osprey.localhost"])
def test_the_proxys_health_check_passes_against_caddy(origin: str, tmp_path: Path) -> None:
    config = OspreyConfig.model_validate({"network": {"public_origin": origin}})
    proxy = compose_services(config, service_images(config))["proxy"]
    check = proxy["healthcheck"]["test"]
    assert check[0] == "CMD"
    (tmp_path / "Caddyfile").write_text(render_caddyfile(config), encoding="utf-8")
    if local_ca.applies(config):
        local_ca.ensure(tmp_path / local_ca.FOLDER, local_ca.names(config))
    name = f"osprey-test-proxy-{uuid.uuid4().hex[:8]}"
    env = [f"--env={k}={v}" for k, v in proxy.get("environment", {}).items()]
    _docker("run", "-d", "--name", name, *_user(proxy, tmp_path), *env,
            *_mounts(proxy, tmp_path), PROXY_IMAGE)  # fmt: skip
    try:
        for _ in range(30):
            done = _docker("exec", name, *check[1:], check=False)
            if done.returncode == 0:
                break
            time.sleep(1)
        logs = _docker("logs", name, check=False).stderr[-1500:]
        assert done.returncode == 0, (done.stdout + done.stderr)[-400:] + logs
        health_port = check[-1].split("://", 1)[1].split("/", 1)[0].rsplit(":", 1)[1]
        host = origin.split("://", 1)[1]
        head = f"GET / HTTP/1.0\\r\\nHost: {host}\\r\\n\\r\\n"
        request = f"printf '{head}' | nc 127.0.0.1 {health_port}"
        answer = _docker("exec", name, "sh", "-c", request).stdout
        assert answer.startswith("HTTP/1.0 404"), answer[:200]
    finally:
        _docker("rm", "-f", name, check=False)
