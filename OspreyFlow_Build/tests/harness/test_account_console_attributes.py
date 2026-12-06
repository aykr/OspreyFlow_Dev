"""X1 (the C3 recheck, 6 December 2026): may a signed-in person change their own `roles`, clearance,
unit or handling codes through Keycloak's Account Console REST API? Those attributes are mapped
into every token the Conduit trusts (`harness.realm.PRINCIPAL_CLAIMS`), so a person who could edit
them could give themselves `osprey-admin` or a higher clearance.

Measured, not assumed, against a real Keycloak (`quay.io/keycloak/keycloak:26.0`, the deployment's
pinned image) that this test starts on a free port of 127.0.0.1 and removes afterwards
(`run_owned`: labelled with its run, removed on TERM and at exit too). Never another container.
The realm is the product's own, rendered by `harness.realm.render_realm_json` with the demo
analyst, imported as the rendered compose file imports it, then configured as registration
configures it (`keycloak_admin.ensure_unmanaged_attributes`, the demo analyst's password).

One client is added for the measurement alone: public, with the password grant, the realm's own
principal claim mappers (`harness.realm._claim_mappers`) and the `account` audience the Account
Console's own token carries, so the demo analyst can sign in from a test, reach the Account REST API
as the console would, and the token shows the claims the Conduit reads. It changes nothing a person
may edit.

Each invariant and the case that fails without it:
- a person's own `POST /realms/osprey/account` with `roles` and `clearance` changed leaves their
  stored attributes and their next token as they were, for a person invited through Admin › People
  (made by the admin API, so holding the realm's default `manage-account`) and for the demo analyst
  (imported with the realm) (`test_a_person_cannot_change_their_own_roles_or_clearance`). Measured
  red on 6 December 2026 with `unmanagedAttributePolicy: ENABLED`: the invited person's write was
  answered 204 and their next token carried `osprey-admin` and `SECRET`
  (`~/v075-reports/2026-12-06_0419_b3-x1-measured.md`).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

import base64
import json
import secrets
import socket
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import pytest
from harness import keycloak_admin
from harness.realm import DEMO_ANALYST_SUBJECT, _claim_mappers, render_realm_json

from schemas.deployment import OspreyConfig

from .run_owned import Owned, run_labels
from .tls_fixtures import docker

KEYCLOAK_IMAGE = "quay.io/keycloak/keycloak:26.0"
REALM = "osprey"
MEASURE_CLIENT = "x1-measure"
INVITED = "pat.invited"
OWNED = Owned(docker)
#: The audience the Account Console's own token carries (its client, `account-console`, signs a
#: person in with it by the browser): without it the Account REST API answers 401. Any person of
#: the realm can get such a token by signing in to the console, so this is their reach, not more.
ACCOUNT_AUDIENCE = {
    "name": "account audience",
    "protocol": "openid-connect",
    "protocolMapper": "oidc-audience-mapper",
    "config": {"included.client.audience": "account", "access.token.claim": "true"},
}
#: What a person who could edit their own attributes would write.
WANTED = {"roles": ["osprey-admin"], "clearance": ["SECRET"]}


@dataclass
class Keycloak:
    name: str
    origin: str
    admin_password: str
    analyst_password: str

    def logs(self) -> str:
        done = docker("logs", self.name, check=False)
        return done.stdout + done.stderr


def _free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return int(probe.getsockname()[1])


def _wait_ready(keycloak: Keycloak, seconds: int = 240) -> None:
    deadline = time.monotonic() + seconds
    url = f"{keycloak.origin}/realms/{REALM}/.well-known/openid-configuration"
    last: BaseException | None = None
    while time.monotonic() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=5) as answer:
                if answer.status == 200:
                    return
        except (OSError, urllib.error.URLError) as refused:
            last = refused
        time.sleep(2)
    raise AssertionError(f"{keycloak.name} never became ready ({last!r}):\n{keycloak.logs()[-3000:]}")


def _request(
    url: str, *, token: str | None = None, data: Any = None, form: dict[str, str] | None = None
) -> tuple[int, Any]:
    headers = {"Accept": "application/json"}
    body: bytes | None = None
    if token is not None:
        headers["Authorization"] = f"Bearer {token}"
    if form is not None:
        body = urllib.parse.urlencode(form).encode()
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    elif data is not None:
        body = json.dumps(data).encode()
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(url, data=body, headers=headers)
    try:
        with urllib.request.urlopen(request, timeout=30) as answer:
            raw = answer.read()
            return answer.status, json.loads(raw) if raw else None
    except urllib.error.HTTPError as refused:
        raw = refused.read()
        try:
            return refused.code, json.loads(raw) if raw else None
        except ValueError:
            return refused.code, raw.decode(errors="replace")


def _sign_in(keycloak: Keycloak, username: str) -> str:
    status, body = _request(
        f"{keycloak.origin}/realms/{REALM}/protocol/openid-connect/token",
        form={"grant_type": "password", "client_id": MEASURE_CLIENT, "scope": "openid",
              "username": username, "password": keycloak.analyst_password},
    )  # fmt: skip
    assert status == 200, (status, body)
    return str(body["access_token"])


def _claims(token: str) -> dict[str, Any]:
    payload = token.split(".")[1]
    return dict(json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4))))


def _stored(keycloak: Keycloak, username: str) -> dict[str, Any]:
    token = keycloak_admin.admin_token(
        issuer=keycloak.origin, admin_user="admin", admin_password=keycloak.admin_password
    )
    status, found = _request(
        f"{keycloak.origin}/admin/realms/{REALM}/users?exact=true&username={username}",
        token=token,
    )
    assert status == 200 and len(found) == 1, (status, found)
    return dict(found[0].get("attributes") or {})


@pytest.fixture(scope="module")
def keycloak(tmp_path_factory: pytest.TempPathFactory) -> Iterator[Keycloak]:
    folder: Path = tmp_path_factory.mktemp("x1")
    config = OspreyConfig.model_validate(
        {"profile": "small", "network": {"public_origin": "https://osprey.example.internal:8443"}}
    )
    realm_file = folder / "realm.json"
    realm_file.write_text(render_realm_json(config, demo_analyst=True), encoding="utf-8")
    realm_file.chmod(0o644)
    folder.chmod(0o755)
    name = f"osprey-test-idp-{uuid.uuid4().hex[:8]}"
    port = _free_port()
    started = Keycloak(name, f"http://127.0.0.1:{port}", secrets.token_urlsafe(16),
                       "a-throwaway-password-" + secrets.token_hex(4))  # fmt: skip
    docker("run", "-d", "--name", OWNED.container(name), *run_labels(),
           "-p", f"127.0.0.1:{port}:8080",
           "-e", "KC_BOOTSTRAP_ADMIN_USERNAME=admin",
           "-e", f"KC_BOOTSTRAP_ADMIN_PASSWORD={started.admin_password}",
           "-v", f"{realm_file}:/opt/keycloak/data/import/realm.json:ro",
           KEYCLOAK_IMAGE, "start-dev", "--import-realm")  # fmt: skip
    try:
        _wait_ready(started)
        token = keycloak_admin.admin_token(
            issuer=started.origin, admin_user="admin", admin_password=started.admin_password
        )
        # As registration configures the realm (`register_sign_in.ensure_identity`).
        keycloak_admin.ensure_unmanaged_attributes(issuer=started.origin, realm=REALM, token=token)
        keycloak_admin.set_user_password(issuer=started.origin, realm=REALM, token=token,
                                         username=DEMO_ANALYST_SUBJECT,
                                         password=started.analyst_password)  # fmt: skip
        status, body = _request(
            f"{started.origin}/admin/realms/{REALM}/clients", token=token,
            data={"clientId": MEASURE_CLIENT, "enabled": True, "publicClient": True,
                  "standardFlowEnabled": False, "directAccessGrantsEnabled": True,
                  "protocolMappers": [*_claim_mappers(), ACCOUNT_AUDIENCE]},
        )  # fmt: skip
        assert status == 201, (status, body)
        # A person invited through Admin › People, made as `identity_admin.invite` makes one (the
        # admin API, so the realm's default roles are theirs), after setting their password.
        status, body = _request(
            f"{started.origin}/admin/realms/{REALM}/users", token=token,
            data={"username": INVITED, "firstName": "Pat", "lastName": "Invited", "enabled": True,
                  "emailVerified": True, "email": "pat.invited@ospreyflow.invalid",
                  "attributes": {"clearance": ["OFFICIAL"], "org_unit": ["verify"],
                                 "receivable_handling_codes": ["P"], "roles": ["analyst"]},
                  "credentials": [{"type": "password", "value": started.analyst_password,
                                   "temporary": False}]},
        )  # fmt: skip
        assert status == 201, (status, body)
        yield started
    finally:
        OWNED.remove_container(name)


@pytest.mark.parametrize("username", [INVITED, DEMO_ANALYST_SUBJECT])
def test_a_person_cannot_change_their_own_roles_or_clearance(
    keycloak: Keycloak, username: str
) -> None:
    before = _stored(keycloak, username)
    assert before.get("roles") == ["analyst"] and before.get("clearance") == ["OFFICIAL"], before
    token = _sign_in(keycloak, username)
    first = _claims(token)
    assert first.get("roles") == ["analyst"], first
    print(f"\nX1 {username}: token aud={first.get('aud')!r} "
          f"resource_access={first.get('resource_access')!r}")
    account = f"{keycloak.origin}/realms/{REALM}/account"
    read_status, shown = _request(account, token=token)
    print(f"X1 {username}: GET /realms/{REALM}/account -> {read_status}: {json.dumps(shown)}")
    if read_status == 200:
        changed = dict(shown)
        changed["attributes"] = {**dict(shown.get("attributes") or {}), **WANTED}
        write_status, answer = _request(account, token=token, data=changed)
        print(f"X1 {username}: POST /realms/{REALM}/account with {json.dumps(WANTED)} -> "
              f"{write_status}: {answer!r}")
    after = _stored(keycloak, username)
    claims = _claims(_sign_in(keycloak, username))
    print(f"X1 {username}: stored after {json.dumps(after)}; next token roles="
          f"{claims.get('roles')!r} clearance={claims.get('clearance')!r}")
    assert after.get("roles") == before.get("roles"), after
    assert after.get("clearance") == before.get("clearance"), after
    assert claims.get("roles") == ["analyst"], claims
    assert claims.get("clearance") == "OFFICIAL", claims
