"""`ospreyflow start --build --name <name>` registers the sign-in from that deployment's settings.

The owner's report, 9 December 2026: a Lite deployment installed by name ("sweep", ADR-138), at its
own address (`https://sweep.localhost:8090`) and under its own service name ("Analyse crime
intelligence"), was brought from dc56bafe1 to f0bdcb72d with `ospreyflow start --name sweep
--build`. The refresh said the clients `osprey-glass` and `osprey-pages` were "brought up to date",
named the realm with the product's own name, and Keycloak then refused the deployment's own
`redirect_uri`: everyone was locked out.

The cause: `start --build` hands the deployment's folder to `scripts.refresh`
(`OSPREYFLOW_DEPLOYMENT_DIR`), which finds it, but its sign-in step calls
`harness.register_sign_in.main` with `--out-root`, `--profile` and `--keycloak-url` and no
`--config`, so the registration renders the clients and the realm's name from the checkout's
`osprey.yaml` (`DEFAULT_CONFIG_PATH`): the **default** deployment's address and look, written onto
the named deployment's own Keycloak. `tests/cli/test_named_deployments.py` proves `start --build
--name` reaches only the named deployment's folder, from the outside; it could not see what the
refresh did inside with it (rule 12).

So this drives the real refresh (`scripts.refresh.refresh`, its compose commands recorded, nothing
reaching Docker) on a rendered named deployment beside a checkout whose own `osprey.yaml` says
otherwise, with the real `register_sign_in.main` as its sign-in step, against a Keycloak stand-in
that **refuses** what Keycloak refuses (rule 15): the admin API's refusals as
`test_register_sign_in.FakeKeycloak` models them, and the authorisation endpoint's refusal of a
`redirect_uri` the client does not register — Keycloak 26 answers 400, "Invalid parameter:
redirect_uri", on its own error page, and nobody can sign in.
"""

from __future__ import annotations

import re
import urllib.parse
from collections.abc import Iterator, Sequence
from pathlib import Path
from typing import Any

import pytest
import yaml
from harness import keycloak_admin, register_sign_in
from harness.keycloak_theme import THEME_NAME, login_theme_options, write_login_theme
from harness.realm import GLASS_CLIENT_ID, PAGES_CLIENT_ID, glass_client, pages_client
from harness.render import render, render_litellm_config
from scripts import refresh
from tools import reference_render as ref

from schemas.deployment import OspreyConfig
from tests.harness.test_register_sign_in import ADMIN_PASSWORD, ISSUER, FakeKeycloak

TOKENS = ":root { --brass: #c08a34; }\n"
#: The named deployment, as the owner's: its own address and its own service name.
SWEEP_ADDRESS = "https://sweep.localhost:8090"
SWEEP_NAME = "Analyse crime intelligence"
SWEEP = {
    "deployment": {"name": "sweep", "graph_port": 2500},
    "network": {"public_origin": SWEEP_ADDRESS},
    "appearance": {"service_name": SWEEP_NAME},
}
#: The checkout's own deployment (`default`): another address, and no service name of its own, so
#: its realm is named with the product's name.
DEFAULT_ADDRESS = "https://ospreyflow.localhost"
DEFAULT_SETTINGS = "network:\n  public_origin: https://ospreyflow.localhost\n"
#: The name the default deployment's rendered copy of its settings holds, and its checkout's not.
RENDERED_NAME = "Rendered copy's service"


class SignInKeycloak(FakeKeycloak):
    """`FakeKeycloak` reached at the named deployment's own identity origin, with the browser's
    first request too: the authorisation endpoint, which refuses as Keycloak 26 does.

    - an unknown `client_id`: 400, "Client not found.";
    - a `redirect_uri` the client does not register: 400, "Invalid parameter: redirect_uri".
      Keycloak matches a registered URI exactly, or as a prefix where it ends in `*`
      (`RedirectUtils.verifyRedirectUri`); this deployment registers exact ones only
      (`harness.realm._glass_client`).

    Otherwise 200 with the sign-in page, titled with the realm's display name as Keycloak's own
    login theme titles it ("Sign in to <display name>")."""

    def __init__(self, identity_origin: str) -> None:
        super().__init__()
        self.identity_origin = identity_origin.rstrip("/")
        # The look's theme is mounted (refresh wrote it), so Keycloak lists it.
        self.themes = [*self.themes, THEME_NAME]

    def call(self, url: str, **kwargs: Any) -> tuple[int, Any]:
        if not url.startswith(self.identity_origin):
            raise keycloak_admin.RealmConfigurationFailed(f"{url} unreachable: wrong Keycloak")
        return super().call(ISSUER + url.removeprefix(self.identity_origin), **kwargs)

    def client(self, client_id: str) -> dict[str, Any]:
        (found,) = [
            c for c in [*self.clients.values(), *self.system_clients] if c["clientId"] == client_id
        ]
        return found

    def authorise(self, client_id: str, redirect_uri: str) -> tuple[int, str]:
        """GET /realms/osprey/protocol/openid-connect/auth, as the browser sends it."""
        query = urllib.parse.urlencode(
            {"client_id": client_id, "redirect_uri": redirect_uri, "response_type": "code",
             "scope": "openid", "code_challenge_method": "S256"}
        )  # fmt: skip
        self.calls.append(("GET", f"/realms/osprey/protocol/openid-connect/auth?{query}"))
        found = [
            c for c in [*self.clients.values(), *self.system_clients] if c["clientId"] == client_id
        ]
        if not found:
            return 400, "We are sorry... Client not found."
        registered = found[0].get("redirectUris") or []
        if not any(
            redirect_uri == r or (r.endswith("*") and redirect_uri.startswith(r[:-1]))
            for r in registered
        ):
            return 400, "We are sorry... Invalid parameter: redirect_uri"
        title = self.realm.get("displayName") or self.realm["realm"]
        return 200, f"<title>Sign in to {title}</title>"


def _sweep_rendered(folder: Path) -> OspreyConfig:
    """The named deployment's folder as `ospreyflow install --name sweep` leaves it: its
    `osprey.yaml`, this checkout's render of it, the secrets `apply` adds, and its look."""
    config = OspreyConfig.model_validate(SWEEP)
    artefacts = render(config, allow_unpinned=True).artefacts
    compose = artefacts["compose.yaml"]
    env = artefacts["deployment.env"] + f"OSPREY_KEYCLOAK_ADMIN_PASSWORD={ADMIN_PASSWORD}\n"
    held = {line.partition("=")[0] for line in env.splitlines()}
    for name in sorted(set(re.findall(r"\$\{([A-Za-z_][A-Za-z0-9_]*):\?", compose)) - held):
        env += f"{name}=held-{name.lower()}\n"
    folder.mkdir(parents=True)
    (folder / "osprey.yaml").write_text(yaml.safe_dump(SWEEP, sort_keys=False), encoding="utf-8")
    (folder / "compose.yaml").write_text(compose, encoding="utf-8")
    (folder / "deployment.env").write_text(env, encoding="utf-8")
    (folder / "deployment.env").chmod(0o600)
    (folder / "litellm.yaml").write_text(render_litellm_config(config), encoding="utf-8")
    (folder / "Caddyfile").write_text(artefacts["Caddyfile"], encoding="utf-8")
    write_login_theme(folder, tokens_css=TOKENS, **login_theme_options(config))
    return config


class Recorder:
    """The compose commands a refresh would run, recorded; nothing reaches Docker."""

    def __init__(self) -> None:
        self.calls: list[list[str]] = []

    def __call__(self, argv: Sequence[str]) -> None:
        self.calls.append(list(argv))


@pytest.fixture
def machine(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[tuple[Path, Path]]:
    """A checkout whose own `osprey.yaml` is the default deployment's, and "sweep" installed by
    name beside it, signed in correctly before the upgrade."""
    checkout = tmp_path / "checkout"
    (checkout / "packages" / "design").mkdir(parents=True)
    (checkout / "packages" / "design" / "tokens.css").write_text(TOKENS, encoding="utf-8")
    (checkout / "osprey.yaml").write_text(DEFAULT_SETTINGS, encoding="utf-8")
    sweep = tmp_path / "home" / ".ospreyflow" / "deployments" / "sweep"
    with ref.pinned_inputs():
        _sweep_rendered(sweep)
        # The checkout's settings are where an unnamed registration reads them from.
        monkeypatch.setattr(register_sign_in, "DEFAULT_CONFIG_PATH", checkout / "osprey.yaml")
        # `start --build --name sweep` runs the refresh with the deployment's folder named.
        monkeypatch.setenv(refresh.DEPLOYMENT_DIR_VARIABLE, str(sweep))
        # Host-name answering changes this process's resolver; nothing here resolves a name.
        monkeypatch.setattr(register_sign_in, "answer_localhost_with_loopback", lambda: None)
        yield checkout, sweep


def _signed_in_before_the_upgrade(keycloak: SignInKeycloak, config: OspreyConfig) -> None:
    """Sweep's realm as its install left it: both clients at its own address, its own name."""
    glass = glass_client(config)
    (existing,) = [c for c in keycloak.system_clients if c["clientId"] == GLASS_CLIENT_ID]
    existing.update(redirectUris=glass["redirectUris"], webOrigins=glass["webOrigins"],
                    attributes=glass["attributes"])  # fmt: skip
    keycloak.system_clients.append(
        {**pages_client(config), "id": "cid-pages", "secret": "held-osprey_pages_client_secret"}
    )
    keycloak.realm["displayName"] = SWEEP_NAME


def test_start_build_on_a_named_deployment_keeps_its_own_sign_in_addresses_and_look(
    machine: tuple[Path, Path], monkeypatch: pytest.MonkeyPatch
) -> None:
    checkout, sweep = machine
    config = OspreyConfig.model_validate(SWEEP)
    identity = refresh._identity_origin(sweep / "deployment.env")
    assert identity == "https://id.sweep.localhost:8090", "sweep's own Keycloak"
    keycloak = SignInKeycloak(identity)
    monkeypatch.setattr(keycloak_admin, "_call", keycloak.call)
    _signed_in_before_the_upgrade(keycloak, config)
    glass_redirect = glass_client(config)["redirectUris"][0]
    pages_redirect = pages_client(config)["redirectUris"][0]
    assert glass_redirect.startswith(SWEEP_ADDRESS) and pages_redirect.startswith(SWEEP_ADDRESS)
    # The stand-in refuses as Keycloak does: the default deployment's address is not sweep's.
    assert keycloak.authorise(GLASS_CLIENT_ID, glass_redirect)[0] == 200
    refused = keycloak.authorise(GLASS_CLIENT_ID, f"{DEFAULT_ADDRESS}/")
    assert refused == (400, "We are sorry... Invalid parameter: redirect_uri")

    with ref.pinned_inputs():
        # The real refresh, with the real registration as its sign-in step (`refresh._register`).
        refresh.refresh(checkout, run=Recorder(), docker=lambda *_a, **_k: (0, ""))

    glass, pages = keycloak.client(GLASS_CLIENT_ID), keycloak.client(PAGES_CLIENT_ID)
    assert glass["redirectUris"] == [glass_redirect], "the Glass's client moved off sweep's address"
    assert glass["webOrigins"] == [SWEEP_ADDRESS]
    assert pages["redirectUris"] == [pages_redirect], "the pages' client moved off sweep's address"
    assert keycloak.realm["displayName"] == SWEEP_NAME, "the realm took another deployment's name"
    assert keycloak.realm["loginTheme"] == THEME_NAME
    # Everyone signs in again, at sweep's own address, on a page with sweep's own name.
    for client_id, redirect in (
        (GLASS_CLIENT_ID, glass_redirect),
        (PAGES_CLIENT_ID, pages_redirect),
    ):
        status, page = keycloak.authorise(client_id, redirect)
        assert status == 200, f"{client_id} refused {redirect}: {page}"
        assert f"Sign in to {SWEEP_NAME}" in page


def test_a_restore_into_a_named_deployment_registers_its_own_sign_in_too(
    machine: tuple[Path, Path], monkeypatch: pytest.MonkeyPatch
) -> None:
    """The same call, the same omission, in `ospreyflow restore --name sweep`: after the people are
    restored, `restore_identity` registers the sign-in again (`restore._register_sign_in`) with
    `--out-root`, `--profile` and `--keycloak-url` and no `--config`."""
    from harness import restore

    _checkout, sweep = machine
    config = OspreyConfig.model_validate(SWEEP)
    keycloak = SignInKeycloak(refresh._identity_origin(sweep / "deployment.env"))
    monkeypatch.setattr(keycloak_admin, "_call", keycloak.call)
    _signed_in_before_the_upgrade(keycloak, config)
    glass_redirect = glass_client(config)["redirectUris"][0]

    restore._register_sign_in(sweep / "deployment.env")

    assert keycloak.client(GLASS_CLIENT_ID)["redirectUris"] == [glass_redirect]
    assert keycloak.client(PAGES_CLIENT_ID)["redirectUris"] == pages_client(config)["redirectUris"]
    assert keycloak.realm["displayName"] == SWEEP_NAME
    status, page = keycloak.authorise(GLASS_CLIENT_ID, glass_redirect)
    assert status == 200, page


def test_start_build_on_the_default_deployment_reads_its_rendered_copy_of_the_settings(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The other side of the fix: `default`, rendered under `deploy/generated/<profile>/` with a
    copy of its `osprey.yaml` beside its compose file, is registered from that rendered copy, the
    file every other refresh step reads. Here the copy names a service the checkout's own file does
    not (an edit to the checkout not yet applied), so the realm's name says which was read."""
    settings = {"network": {"public_origin": DEFAULT_ADDRESS}}
    config = OspreyConfig.model_validate(settings)
    checkout = tmp_path / "checkout"
    (checkout / "packages" / "design").mkdir(parents=True)
    (checkout / "packages" / "design" / "tokens.css").write_text(TOKENS, encoding="utf-8")
    (checkout / "osprey.yaml").write_text(DEFAULT_SETTINGS, encoding="utf-8")
    monkeypatch.delenv(refresh.DEPLOYMENT_DIR_VARIABLE, raising=False)
    monkeypatch.setattr(register_sign_in, "DEFAULT_CONFIG_PATH", checkout / "osprey.yaml")
    monkeypatch.setattr(register_sign_in, "answer_localhost_with_loopback", lambda: None)
    with ref.pinned_inputs():
        folder = checkout / "deploy" / "generated" / "local-lite"
        artefacts = render(config, allow_unpinned=True).artefacts
        compose = artefacts["compose.yaml"]
        env = artefacts["deployment.env"] + f"OSPREY_KEYCLOAK_ADMIN_PASSWORD={ADMIN_PASSWORD}\n"
        held = {line.partition("=")[0] for line in env.splitlines()}
        for name in sorted(set(re.findall(r"\$\{([A-Za-z_][A-Za-z0-9_]*):\?", compose)) - held):
            env += f"{name}=held-{name.lower()}\n"
        folder.mkdir(parents=True)
        rendered_copy = DEFAULT_SETTINGS + f"appearance:\n  service_name: {RENDERED_NAME}\n"
        (folder / "osprey.yaml").write_text(rendered_copy, encoding="utf-8")
        (folder / "compose.yaml").write_text(compose, encoding="utf-8")
        (folder / "deployment.env").write_text(env, encoding="utf-8")
        (folder / "litellm.yaml").write_text(render_litellm_config(config), encoding="utf-8")
        (folder / "Caddyfile").write_text(artefacts["Caddyfile"], encoding="utf-8")
        write_login_theme(folder, tokens_css=TOKENS, **login_theme_options(config))
        keycloak = SignInKeycloak(refresh._identity_origin(folder / "deployment.env"))
        monkeypatch.setattr(keycloak_admin, "_call", keycloak.call)
        refresh.refresh(checkout, run=Recorder(), docker=lambda *_a, **_k: (0, ""))
    redirect = glass_client(config)["redirectUris"][0]
    assert redirect.startswith(DEFAULT_ADDRESS)
    assert keycloak.client(GLASS_CLIENT_ID)["redirectUris"] == [redirect]
    assert keycloak.authorise(GLASS_CLIENT_ID, redirect)[0] == 200
    assert keycloak.realm["displayName"] == RENDERED_NAME, "the rendered copy, not the checkout's"
