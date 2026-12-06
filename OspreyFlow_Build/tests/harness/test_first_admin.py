"""A cloud deployment's first administrator, by one-time code (ADR-114 Amendment 10 point 4).

The account and its code are checked against a real Keycloak — the deployment's own image, a
throwaway container named by `OSPREY_TEST_KEYCLOAK_CONTAINER`, reached at `OSPREY_TEST_KEYCLOAK`
with its bootstrap admin `admin` / `OSPREY_TEST_KEYCLOAK_PASSWORD` — through the same `kcadm.sh`
inside the container the install uses: Keycloak keeps only the attributes its user profile allows,
and only it can say whether the code is the account's password.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import urllib.parse
import urllib.request
import uuid
from typing import Any

import pytest
from harness import first_admin
from harness.keycloak_admin import _call, admin_token, ensure_unmanaged_attributes
from ontology.handling import load_uk_le_scheme
from schemas.rights import ADMIN, ANALYST, ROLE_RIGHTS, Right, rights_for
from services.api import identity_admin


def test_the_code_has_an_invitations_shape() -> None:
    assert first_admin.CODE_ALPHABET == identity_admin.CODE_ALPHABET
    assert re.fullmatch(r"([A-HJ-NP-Z2-9]{4}-){3}[A-HJ-NP-Z2-9]{4}", first_admin.one_time_code())


def test_the_first_administrator_holds_the_top_clearance_and_must_choose_a_password() -> None:
    user = first_admin.first_administrator("admin", code="ABCD", scheme=load_uk_le_scheme())
    assert sorted(user["attributes"]["roles"]) == ["analyst", "osprey-admin", "right:manage_organisation"]
    assert user["attributes"]["clearance"] == ["SECRET"]
    assert user["requiredActions"] == ["UPDATE_PASSWORD"]
    assert user["credentials"] == [{"type": "password", "value": "ABCD", "temporary": True}]


def test_the_first_administrator_can_open_the_cases_they_author() -> None:
    """The owner's ruling of 4 November 2026 (ADR-114 Amendment 33): the first administrator holds
    the Admin and the Analyst roles from the start, demo packs or none. The Admin role alone has no
    right to investigate, so a demo case they author was listed but would not open."""
    user = first_admin.first_administrator("admin", code="ABCD", scheme=load_uk_le_scheme())
    held = rights_for(user["attributes"]["roles"])
    assert Right.INVESTIGATE in held
    assert ADMIN | ANALYST <= held


def test_the_first_administrator_manages_the_organisation() -> None:
    """C3 (the owner's ruling R101): removing a unit and seeing every unit's counts are Manage the
    organisation's. No built-in role holds it, and an administration right is given only by its
    holder (`ADMINISTRATION_RIGHTS`), so the installer's first administrator holds it from the start,
    as a single grant: without one holder nobody could ever be given it."""
    user = first_admin.first_administrator("admin", code="ABCD", scheme=load_uk_le_scheme())
    # The string form first (the C3 review's M6): it fails on the roles themselves, never on the
    # right's name being missing from `Right`.
    assert "right:manage_organisation" in user["attributes"]["roles"]
    assert Right.MANAGE_ORGANISATION in rights_for(user["attributes"]["roles"])
    assert not any(Right.MANAGE_ORGANISATION in rights for rights in ROLE_RIGHTS.values())


class _Kcadm:
    """`create_first_administrator`'s container exec, answering as `kcadm.sh create users` against
    Keycloak 26 does: the account is kept as sent, and a second of the same username is refused
    "Conflict detected" with exit 1."""

    def __init__(self) -> None:
        self.users: dict[str, dict[str, Any]] = {}

    def __call__(self, argv: list[str], *, env: dict[str, str], **_: Any) -> Any:
        assert argv[-3:-1] == ["sh", "-c"] and argv[-1] == first_admin.KCADM_CREATE
        user = json.loads(env["OSPREY_FIRST_ADMIN"])
        if user["username"] in self.users:
            return subprocess.CompletedProcess(
                argv, 1, "", "Conflict detected. See logs for details\n"
            )
        self.users[user["username"]] = user
        return subprocess.CompletedProcess(
            argv, 0, f"Created new user with id '{uuid.uuid4()}'\n", ""
        )


def test_the_account_the_install_makes_holds_admin_and_analyst(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    kcadm = _Kcadm()
    monkeypatch.setattr(first_admin.subprocess, "run", kcadm)
    first_admin.create_first_administrator(["docker", "compose", "exec", "-T"])
    roles = kcadm.users["admin"]["attributes"]["roles"]
    assert sorted(roles) == ["analyst", "osprey-admin", "right:manage_organisation"]
    assert Right.INVESTIGATE in rights_for(roles)
    with pytest.raises(first_admin.FirstAdministratorRefused, match="was not changed"):
        first_admin.create_first_administrator(["docker", "compose", "exec", "-T"])


KEYCLOAK = os.environ.get("OSPREY_TEST_KEYCLOAK")
CONTAINER = os.environ.get("OSPREY_TEST_KEYCLOAK_CONTAINER", "")
live = pytest.mark.skipif(not KEYCLOAK, reason="needs OSPREY_TEST_KEYCLOAK, a throwaway Keycloak")


def _create(realm: str) -> str:
    return first_admin.create_first_administrator(["docker", "exec"], keycloak=CONTAINER,
                                                  realm=realm)  # fmt: skip


@pytest.fixture
def realm() -> Any:
    assert KEYCLOAK is not None
    token = admin_token(issuer=KEYCLOAK, admin_user="admin",
                        admin_password=os.environ["OSPREY_TEST_KEYCLOAK_PASSWORD"])  # fmt: skip
    name = f"first-admin-{uuid.uuid4().hex[:8]}"
    status, _ = _call(f"{KEYCLOAK}/admin/realms", token=token,
                      data={"realm": name, "enabled": True})  # fmt: skip
    assert status == 201
    ensure_unmanaged_attributes(issuer=KEYCLOAK, realm=name, token=token)
    _call(f"{KEYCLOAK}/admin/realms/{name}/clients", token=token,
          data={"clientId": "probe", "publicClient": True,
                "directAccessGrantsEnabled": True})  # fmt: skip
    yield name, token
    _call(f"{KEYCLOAK}/admin/realms/{name}", token=token, method="DELETE")


def _sign_in(realm: str, username: str, password: str) -> dict[str, Any]:
    data = urllib.parse.urlencode({"client_id": "probe", "grant_type": "password",
                                   "username": username, "password": password}).encode()  # fmt: skip
    request = urllib.request.Request(
        f"{KEYCLOAK}/realms/{realm}/protocol/openid-connect/token", data=data
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return json.loads(response.read())  # type: ignore[no-any-return]
    except urllib.error.HTTPError as error:
        return json.loads(error.read())  # type: ignore[no-any-return]


@live
def test_the_code_is_the_accounts_password_until_it_chooses_its_own(realm: Any) -> None:
    name, token = realm
    code = _create(name)
    status, users = _call(f"{KEYCLOAK}/admin/realms/{name}/users?username=admin&exact=true",
                          token=token)  # fmt: skip
    (user,) = users
    assert sorted(user["attributes"]["roles"]) == ["analyst", "osprey-admin", "right:manage_organisation"]
    assert user["attributes"]["clearance"] == ["SECRET"]
    assert user["requiredActions"] == ["UPDATE_PASSWORD"]
    # The right code reaches the update-password step; a wrong one is refused as a wrong password.
    assert _sign_in(name, "admin", code)["error_description"] == "Account is not fully set up"
    assert _sign_in(name, "admin", "WRONG-CODE")["error_description"] == "Invalid user credentials"


@live
def test_an_existing_account_is_never_replaced(realm: Any) -> None:
    name, _ = realm
    _create(name)
    with pytest.raises(first_admin.FirstAdministratorRefused, match="was not changed"):
        _create(name)
