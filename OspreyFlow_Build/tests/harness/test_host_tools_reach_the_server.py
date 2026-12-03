"""Every host tool that reaches a running deployment answers a server's own names on this server
(ADR-114 Amendment 33 decision 2; drop 2, unit 6). Drop 1 gave it to `apply` and `register_sign_in`;
`backup` (its identity export), `restore`, `start --build` (`scripts.refresh`) and the seeds
(`scripts.seed_internal`, through `scripts.refresh`'s deployment finder) reach the deployment's
identity provider too, and on a server with the organisation's certificate the names neither
resolve before the organisation's DNS does nor verify without the organisation's CA.

`answer_the_deployment_here` itself is proved against a real Caddy and a real TLS client in
`test_proxy_tls_caddy.py`; these cases prove each tool calls it, recorded without changing this
process's resolver or trust store.
"""

from __future__ import annotations

from pathlib import Path

import pytest
import yaml
from harness import restore, site

from schemas.deployment import OspreyConfig

HOST = "osprey.example.internal"


def _config() -> OspreyConfig:
    return OspreyConfig.model_validate({
        "profile": "small",
        "network": {"public_origin": f"https://{HOST}",
                    "tls": {"certificate": "/etc/ospreyflow/tls/osprey.crt",
                            "key": "/etc/ospreyflow/tls/osprey.key",
                            "ca": "/etc/ospreyflow/tls/org-root.pem"}},
    })  # fmt: skip


@pytest.fixture
def answered(monkeypatch: pytest.MonkeyPatch) -> dict[str, str]:
    here: dict[str, str] = {}
    monkeypatch.setattr(site, "_HERE", here)
    monkeypatch.setattr(site, "_answer_here", lambda: None)
    monkeypatch.setattr(site, "_trust", lambda files: None)
    return here


def _deployment(root: Path) -> Path:
    """A rendered deployment under `root/deploy/generated/small`, with its `osprey.yaml` copy."""
    folder = root / "deploy" / "generated" / "small"
    folder.mkdir(parents=True)
    (folder / "compose.yaml").write_text("services: {}\n")
    text = yaml.safe_dump(_config().model_dump(mode="json", exclude_defaults=True))
    (folder / "osprey.yaml").write_text(text)
    (root / "osprey.yaml").write_text(text)
    return folder


def test_restore_answers_the_servers_names(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, answered: dict[str, str]
) -> None:
    folder = _deployment(tmp_path)
    seen: dict[str, str | None] = {}

    def run_restore(**_kwargs: object) -> object:
        seen["id"] = site._HERE.get(f"id.{HOST}")
        raise restore.RestoreRefused("stopped by the test", "")

    monkeypatch.setattr(restore, "run_restore", run_restore)
    code = restore.main([str(tmp_path / "set"), "--config", str(tmp_path / "osprey.yaml"),
                         "--generated-root", str(folder.parent)])  # fmt: skip
    assert code == 2
    assert seen["id"] == "127.0.0.1"


def test_start_build_and_the_seeds_answer_the_servers_names(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, answered: dict[str, str]
) -> None:
    """`scripts.refresh` finds the deployment for `start --build`, for `update`'s files and for
    every seed (`scripts.seed_internal`); finding it answers its names."""
    from scripts import refresh

    folder = _deployment(tmp_path)
    monkeypatch.delenv(refresh.DEPLOYMENT_DIR_VARIABLE, raising=False)
    assert refresh._deployment_dir(tmp_path) == folder
    assert answered == {HOST: "127.0.0.1", f"id.{HOST}": "127.0.0.1", f"bi.{HOST}": "127.0.0.1"}
    answered.clear()
    monkeypatch.setattr(refresh, "refresh", lambda repo_root: None)
    assert refresh.main([], repo_root=tmp_path) == 0
    assert answered.get(f"id.{HOST}") == "127.0.0.1"


def test_a_lite_deployment_is_answered_as_before(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, answered: dict[str, str]
) -> None:
    from scripts import refresh

    folder = tmp_path / "deploy" / "generated" / "local-lite"
    folder.mkdir(parents=True)
    (folder / "compose.yaml").write_text("services: {}\n")
    (folder / "osprey.yaml").write_text("map: null\n")
    (tmp_path / "osprey.yaml").write_text("map: null\n")
    monkeypatch.delenv(refresh.DEPLOYMENT_DIR_VARIABLE, raising=False)
    assert refresh._deployment_dir(tmp_path) == folder
    assert answered == {}


def test_a_certificate_trusted_after_a_request_is_trusted_by_the_next(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """`urllib`'s default opener keeps the TLS context it was built with (Python 3.12's
    `HTTPSHandler` makes it at construction), so a certificate trusted after a request in the same
    process must drop that opener, every time and not only the first: found in CI on 3 December
    2026, where `test_proxy_tls_caddy.py`'s host-tools case ran after another test had already
    trusted a file in the same process, and the name it had just trusted failed verification.

    Measured with a real TLS server on loopback and `urllib` as the tools use it: a deployment's
    certificate is answered, a request made, a second deployment's answered, and the second
    deployment's name must verify."""
    import socket
    import ssl
    import threading
    import urllib.error
    import urllib.request
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

    from .tls_fixtures import write_set

    monkeypatch.setattr(socket, "getaddrinfo", socket.getaddrinfo)
    monkeypatch.setattr(ssl, "create_default_context", ssl.create_default_context)
    monkeypatch.setattr(ssl, "_create_default_https_context", ssl._create_default_https_context)
    monkeypatch.setattr(urllib.request, "_opener", None)
    monkeypatch.setattr(site, "_HERE", {})
    monkeypatch.setattr(site, "_TRUSTED", [])

    def small(files: object, host: str) -> OspreyConfig:
        return OspreyConfig.model_validate({
            "profile": "small",
            "network": {"public_origin": f"https://{host}",
                        "tls": {"certificate": str(files.certificate),  # type: ignore[attr-defined]
                                "key": str(files.key), "ca": str(files.ca)}},  # type: ignore[attr-defined]
        })  # fmt: skip

    first_host, second_host = "alpha.example.internal", "beta.example.internal"
    first = write_set(
        tmp_path / "first", names=(first_host, f"id.{first_host}", f"bi.{first_host}")
    )
    second = write_set(
        tmp_path / "second", names=(second_host, f"id.{second_host}", f"bi.{second_host}")
    )

    class Answer(BaseHTTPRequestHandler):
        def do_GET(self) -> None:  # noqa: N802
            self.send_response(204)
            self.end_headers()

        def log_message(self, *_args: object) -> None:
            return

    server = ThreadingHTTPServer(("127.0.0.1", 0), Answer)
    served = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    served.load_cert_chain(str(second.certificate), str(second.key))
    server.socket = served.wrap_socket(server.socket, server_side=True)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        port = server.server_address[1]
        url = f"https://id.{second_host}:{port}/realms/osprey"
        # An earlier tool in this process answered another deployment, and made a request.
        site.answer_the_deployment_here(small(first, first_host))
        site._HERE[f"id.{second_host}"] = "127.0.0.1"
        with pytest.raises(urllib.error.URLError) as before:
            urllib.request.urlopen(url, timeout=10)
        assert "CERTIFICATE_VERIFY_FAILED" in str(before.value)
        # Now this deployment is answered: its certificate is trusted for the next request.
        site.answer_the_deployment_here(small(second, second_host))
        with urllib.request.urlopen(url, timeout=10) as reached:
            assert reached.status == 204
    finally:
        server.shutdown()
        server.server_close()
