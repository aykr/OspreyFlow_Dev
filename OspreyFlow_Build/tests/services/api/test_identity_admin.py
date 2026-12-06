"""`IdentityAdmin` — the Admin area's calls to the identity provider (`06_DECISIONS.md` ADR-112
Amendment 1): people's roles, and dashboard identities.

The fixture is a small stateful Keycloak admin API that models the provider's **refusals**, not only
its grants (`process/CLAUDE.md` rule 15): no bearer, or another bearer, is 401; an unknown user or
client is 404; a second client of one `clientId` is 409; a second link to one provider on one
account is 409 ("User is already linked with provider"). **And what it does not refuse**, measured
on Keycloak 26.0 (step 33): a link for an unknown provider, a link on a service account, and one
organisation account linked to a second person are all accepted (204) — so what refuses those is
the Conduit's. Two narrowings are the Conduit's own and are
proved to refuse before any call: a role outside the known set, and a client not named
`osprey-dashboard-*`.
"""

from __future__ import annotations

import dataclasses
import json
import threading
import uuid
from collections.abc import Iterator
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlparse

import pytest
from fastapi.testclient import TestClient
from services.api.app import app, get_audit, get_handling_scheme, get_identity_admin, get_principal
from services.api.identity_admin import (
    CODE_ALPHABET,
    CONDUIT_ACCOUNTS,
    DashboardExistsError,
    IdentityAdmin,
    IdentityAdminRefused,
    PeopleQuery,
    PersonActionRefused,
    PersonExistsError,
    UnknownRoleError,
)

from ontology.handling import load_uk_le_scheme
from principal_auth import OidcResolverSettings
from schemas.admin import AccessInput, InviteInput
from schemas.domain import Principal


@pytest.fixture(autouse=True)
def _units_on_the_list() -> Iterator[None]:
    """R89 (ADR-145 Amendment 21): a person is given only a unit on the organisation's list; these
    are the units this file gives."""
    from services.api.org_units import InMemoryOrgUnitStore

    before = getattr(app.state, "org_units", None)
    app.state.org_units = InMemoryOrgUnitStore(
        ["unit-1", "unit-2", "unit-3", "u", "intel", "verify", "x"]
    )
    yield
    app.state.org_units = before


CLIENT_ID, CLIENT_SECRET, BEARER = "osprey-conduit", "conduit-secret", "fixture-issued-token"


class _Realm:
    def __init__(self) -> None:
        self.users: dict[str, dict[str, object]] = {
            "u-analyst": {"id": "u-analyst", "username": "osprey-demo-analyst", "firstName": "Demo",
                          "lastName": "Analyst", "enabled": True, "email": "analyst@example.org",
                          "attributes": {"roles": ["analyst"], "clearance": ["OFFICIAL"], "org_unit": ["verify"]}},
            # Keycloak 26 marks a client's service account with the client it belongs to.
            "u-sa": {"id": "u-sa", "username": "service-account-osprey-conduit", "enabled": True,
                     "attributes": {}, "serviceAccountClientId": "osprey-conduit"},
        }  # fmt: skip
        self.clients: dict[str, dict[str, object]] = {}
        self.calls: list[str] = []
        # ADR-114 Amendment 5, measured on Keycloak 26.0.8: with no mail server the realm refuses
        # an actions email (500, "No sender address configured"); with one it sends it.
        self.mail = False
        self.emails: list[tuple[str, list[str]]] = []
        self.passwords: dict[str, tuple[str, bool]] = {}
        self.logged_out: list[str] = []
        self.token_requests = 0
        # ADR-112 Amendment 3 (b): the realm's events (newest first, as Keycloak lists them) and
        # each account's links to identity providers.
        self.events: list[dict[str, object]] = []
        self.links: dict[str, list[dict[str, str]]] = {}


def _handler(realm: _Realm) -> type[BaseHTTPRequestHandler]:
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: object) -> None:  # noqa: A002
            pass

        def _send(self, status: int, payload: object = None, headers: dict[str, str] | None = None) -> None:
            body = b"" if payload is None else json.dumps(payload).encode()
            self.send_response(status)
            for k, v in (headers or {}).items():
                self.send_header(k, v)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def _body(self) -> object:
            raw = self.rfile.read(int(self.headers.get("Content-Length", "0"))).decode()
            return json.loads(raw) if raw.startswith(("{", "[")) else raw

        def _authorised(self) -> bool:
            if self.headers.get("Authorization") != f"Bearer {BEARER}":
                self._send(401, {"error": "HTTP 401 Unauthorized"})
                return False
            return True

        def do_POST(self) -> None:  # noqa: N802
            url = urlparse(self.path)
            if url.path.endswith("/token"):
                body = str(self._body())
                realm.token_requests += 1
                if f"client_id={CLIENT_ID}" in body and f"client_secret={CLIENT_SECRET}" in body:
                    return self._send(200, {"access_token": BEARER})
                # Keycloak 26.0's answers: a client it holds with another secret (the realm wiped
                # and imported again, step 18a's D2) is 401 `unauthorized_client`; a client it does
                # not hold is 401 `invalid_client`. Neither repeats the secret sent.
                said = "Invalid client or Invalid client credentials"
                if f"client_id={CLIENT_ID}" in body:
                    refused = {"error": "unauthorized_client", "error_description": said}
                    return self._send(401, refused)
                return self._send(401, {"error": "invalid_client", "error_description": said})
            if not self._authorised():
                return
            realm.calls.append(f"POST {url.path}")
            if url.path.endswith("/users"):
                user = self._body()
                assert isinstance(user, dict)
                name = str(user.get("username", ""))
                if not name or any(ch in name for ch in " !@#$%^&*()"):
                    return self._send(400, {"field": "username", "errorMessage": "error-username-invalid-character"})
                taken = {str(u["username"]) for u in realm.users.values()}
                emails = {str(u.get("email")) for u in realm.users.values() if u.get("email")}
                if name in taken or (user.get("email") and user["email"] in emails):
                    return self._send(409, {"errorMessage": "User exists with same email"})
                uid = f"u-{uuid.uuid4()}"
                for credential in user.pop("credentials", []) or []:
                    realm.passwords[uid] = (credential["value"], bool(credential.get("temporary")))
                realm.users[uid] = {**user, "id": uid}
                return self._send(201, None, {"Location": f"/users/{uid}"})
            if "federated-identity" in url.path:
                parts = url.path.split("/")
                uid, alias = parts[-3], parts[-1]
                if uid not in realm.users:
                    return self._send(404, {"error": "User not found"})
                if any(link["identityProvider"] == alias for link in realm.links.get(uid, [])):
                    return self._send(409, {"errorMessage": "User is already linked with provider"})
                body = self._body()
                assert isinstance(body, dict)
                realm.links.setdefault(uid, []).append({
                    "identityProvider": alias, "userId": str(body["userId"]),
                    "userName": str(body["userName"])})  # fmt: skip
                return self._send(204)
            if url.path.endswith("/logout"):
                parts = url.path.split("/")
                if parts[-2] not in realm.users:
                    return self._send(404, {"error": "User not found"})
                realm.logged_out.append(parts[-2])
                return self._send(204)
            if url.path.endswith("/clients"):
                client = self._body()
                assert isinstance(client, dict)
                if any(c["clientId"] == client["clientId"] for c in realm.clients.values()):
                    return self._send(409, {"errorMessage": "Client already exists"})
                cid = str(uuid.uuid4())
                sa = f"sa-{cid}"
                realm.users[sa] = {"id": sa, "username": f"service-account-{client['clientId']}",
                                   "enabled": True, "attributes": {}}  # fmt: skip
                realm.clients[cid] = {**client, "id": cid, "secret": f"secret-{cid}", "_sa": sa}
                return self._send(201, None, {"Location": f"/clients/{cid}"})
            self._send(404, {"error": "not found"})

        def do_GET(self) -> None:  # noqa: N802
            if not self._authorised():
                return
            url = urlparse(self.path)
            parts = url.path.split("/")
            realm.calls.append(f"GET {url.path}")
            if url.path.endswith("/events"):
                kind = parse_qs(url.query).get("type", [None])[0]
                events = [e for e in realm.events if kind is None or e["type"] == kind]
                return self._send(200, events)
            if url.path.endswith("/users"):
                query = parse_qs(url.query)
                wanted = query.get("username", [None])[0]
                users = list(realm.users.values())
                if wanted is not None:
                    users = [u for u in users if u["username"] == wanted]
                alias, subject = query.get("idpAlias", [None])[0], query.get("idpUserId", [None])[0]
                if alias is not None:
                    users = [u for u in users if any(
                        link["identityProvider"] == alias and subject in (None, link["userId"])
                        for link in realm.links.get(str(u["id"]), []))]  # fmt: skip
                return self._send(200, users)
            if parts[-1] == "federated-identity":
                if parts[-2] not in realm.users:
                    return self._send(404, {"error": "User not found"})
                return self._send(200, realm.links.get(parts[-2], []))
            if parts[-1] == "credentials":
                held = realm.passwords.get(parts[-2])
                listed = [{"id": f"c-{parts[-2]}", "type": "password"}] if held else []
                return self._send(200, listed)
            if "users" in parts:
                user = realm.users.get(parts[-1])
                return self._send(200, user) if user else self._send(404, {"error": "User not found"})
            if url.path.endswith("/clients"):
                wanted = parse_qs(url.query).get("clientId", [""])[0]
                found = [c for c in realm.clients.values() if wanted in str(c["clientId"])]
                return self._send(200, [{k: v for k, v in c.items() if k not in ("secret", "_sa")} for c in found])
            if parts[-1] == "client-secret":
                client = realm.clients.get(parts[-2])
                return self._send(200, {"value": client["secret"]}) if client else self._send(404, {})
            if parts[-1] == "service-account-user":
                client = realm.clients.get(parts[-2])
                return self._send(200, realm.users[str(client["_sa"])]) if client else self._send(404, {})
            self._send(404, {"error": "not found"})

        def do_PUT(self) -> None:  # noqa: N802
            if not self._authorised():
                return
            parts = urlparse(self.path).path.split("/")
            realm.calls.append(f"PUT {self.path}")
            if parts[-1] in ("reset-password", "execute-actions-email"):
                if parts[-2] not in realm.users:
                    return self._send(404, {"error": "User not found"})
                body = self._body()
                if parts[-1] == "reset-password":
                    assert isinstance(body, dict)
                    realm.passwords[parts[-2]] = (str(body["value"]), bool(body.get("temporary")))
                    return self._send(204)
                if not realm.mail:
                    return self._send(500, {"errorMessage": "Failed to send execute actions email: "
                                            "No sender address configured in the realm settings for emails"})  # fmt: skip
                assert isinstance(body, list)
                realm.emails.append((parts[-2], [str(a) for a in body]))
                return self._send(204)
            user = realm.users.get(parts[-1])
            if "users" not in parts or user is None:
                return self._send(404, {"error": "User not found"})
            body = self._body()
            assert isinstance(body, dict)
            # Measured on Keycloak 26.0.8: a PUT replaces `attributes` whole, and one that leaves out
            # the email, or a name, erases it — only a whole representation keeps the person intact.
            for field in ("email", "firstName", "lastName", "attributes"):
                if field not in body:
                    user.pop(field, None)
            user.update(body)
            self._send(204)

        def do_DELETE(self) -> None:  # noqa: N802
            if not self._authorised():
                return
            parts = urlparse(self.path).path.split("/")
            realm.calls.append(f"DELETE {self.path}")
            if "credentials" in parts:
                gone = realm.passwords.pop(parts[-3], None)
                return self._send(204) if gone else self._send(404, {})
            if "users" in parts:
                return self._send(204) if realm.users.pop(parts[-1], None) else self._send(404, {})
            client = realm.clients.pop(parts[-1], None)
            if client is None:
                return self._send(404, {"error": "Could not find client"})
            realm.users.pop(str(client["_sa"]), None)
            self._send(204)

    return Handler


@pytest.fixture
def idp() -> Iterator[tuple[IdentityAdmin, _Realm]]:
    realm = _Realm()
    server = HTTPServer(("127.0.0.1", 0), _handler(realm))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_address[1]}"
    settings = OidcResolverSettings(
        oidc_jwks_url=f"{base}/certs", oidc_issuer=base, oidc_audience="osprey-conduit",
        oidc_token_exchange_url=f"{base}/token", oidc_token_exchange_client_id=CLIENT_ID,
        oidc_token_exchange_client_secret=CLIENT_SECRET,
        oidc_admin_users_url=f"{base}/admin/realms/osprey/users",
    )  # fmt: skip
    yield IdentityAdmin(settings), realm
    server.shutdown()


@pytest.fixture
def idp_org(idp: tuple[IdentityAdmin, _Realm]) -> tuple[IdentityAdmin, _Realm]:
    """The Admin area on a deployment with sign-in through the organisation `org`."""
    admin, realm = idp
    return IdentityAdmin(admin._settings, organisation="org"), realm  # noqa: SLF001


@pytest.fixture
def idp_by_email(idp: tuple[IdentityAdmin, _Realm]) -> tuple[IdentityAdmin, _Realm]:
    admin, realm = idp
    return IdentityAdmin(admin._settings, by_email=True), realm


async def test_people_are_listed_without_service_accounts(idp: tuple[IdentityAdmin, _Realm]) -> None:
    admin, _ = idp
    (person,) = await admin.list_people()
    assert (person.username, person.name, person.roles, person.clearance, person.org_unit) == (
        "osprey-demo-analyst", "Demo Analyst", ["analyst"], "OFFICIAL", "verify")  # fmt: skip
    await admin.aclose()


async def test_find_people_narrows_the_realms_own_read(idp: tuple[IdentityAdmin, _Realm]) -> None:
    """Admin › People's Filter (the conductor's 11:07 ruling): the adapter narrows its own read of the realm, read whole as the
    lock-out needs it, so a filter never names an account the list leaves out (a service account)."""
    admin, realm = idp
    assert [p.username for p in await admin.find_people(PeopleQuery(unit="verify"))] == ["osprey-demo-analyst"]
    assert await admin.find_people(PeopleQuery(unit="nowhere")) == []
    assert await admin.find_people(PeopleQuery(name="service-account")) == [], "never a service account"
    assert [p.username for p in await admin.find_people(PeopleQuery(status="active", order="name"))] == [
        "osprey-demo-analyst"
    ]
    await admin.aclose()


async def test_setting_roles_writes_only_the_roles_attribute(idp: tuple[IdentityAdmin, _Realm]) -> None:
    admin, realm = idp
    person = await admin.set_roles("u-analyst", ["analyst", "data_engineer", "right:read_export_ledger"])
    assert person.roles == ["analyst", "data_engineer", "right:read_export_ledger"]
    attributes = realm.users["u-analyst"]["attributes"]
    assert attributes == {"roles": ["analyst", "data_engineer", "right:read_export_ledger"],  # type: ignore[comparison-overlap]
                          "clearance": ["OFFICIAL"], "org_unit": ["verify"]}  # fmt: skip
    await admin.aclose()


async def test_an_unknown_role_is_refused_before_any_call(idp: tuple[IdentityAdmin, _Realm]) -> None:
    admin, realm = idp
    with pytest.raises(UnknownRoleError):
        await admin.set_roles("u-analyst", ["analyst", "realm-admin"])
    assert not [c for c in realm.calls if c.startswith("PUT")]
    await admin.aclose()


async def test_a_dashboard_identity_is_registered_listed_and_removed(idp: tuple[IdentityAdmin, _Realm]) -> None:
    admin, realm = idp
    made = await admin.create_dashboard("Compliance board", clearance="OFFICIAL", org_unit="verify")
    assert made.dashboard.client_id == "osprey-dashboard-compliance-board"
    assert made.secret.startswith("secret-"), "the secret is handed over once, at registration"
    client = next(iter(realm.clients.values()))
    mappers = {m["name"] for m in client["protocolMappers"]}  # type: ignore[union-attr, index]
    assert {"clearance", "org_unit", "roles", "receivable_handling_codes", "audience-conduit"} <= mappers
    assert client["serviceAccountsEnabled"] is True and client["publicClient"] is False
    sa = realm.users[str(client["_sa"])]
    assert sa["attributes"]["roles"] == ["reports_viewer"]  # type: ignore[index]
    (listed,) = await admin.list_dashboards()
    assert (listed.client_id, listed.account_id, listed.clearance) == (made.dashboard.client_id, client["_sa"], "OFFICIAL")
    with pytest.raises(DashboardExistsError):
        await admin.create_dashboard("Compliance board", clearance="OFFICIAL", org_unit="verify")
    await admin.delete_dashboard("osprey-dashboard-compliance-board")
    assert realm.clients == {} and await admin.list_dashboards() == []
    await admin.aclose()


async def test_only_a_dashboard_client_can_be_removed(idp: tuple[IdentityAdmin, _Realm]) -> None:
    admin, realm = idp
    with pytest.raises(UnknownRoleError):
        await admin.delete_dashboard("osprey-conduit")
    assert not [c for c in realm.calls if c.startswith("DELETE")]
    await admin.aclose()


async def test_a_refused_token_is_said_not_swallowed(idp: tuple[IdentityAdmin, _Realm]) -> None:
    admin, _ = idp
    admin._settings = dataclasses.replace(admin._settings, oidc_token_exchange_client_secret="wrong")  # type: ignore[type-var]  # noqa: SLF001
    with pytest.raises(IdentityAdminRefused):
        await admin.list_people()
    await admin.aclose()



# --- ADR-114 Amendment 36 (build order step 28 (d)): can the Conduit act for people? -------------


async def test_the_conduits_credential_is_said_accepted_refused_or_not_known(
    idp: tuple[IdentityAdmin, _Realm],
) -> None:
    admin, _ = idp
    accepted = await admin.credential_check()
    assert (accepted.state, accepted.detail) == ("accepted", None)
    await admin.aclose()

    # D2: the realm imported afresh holds a secret Keycloak made, so the deployment's is refused.
    wrong = "the-deployments-own-secret-that-keycloak-no-longer-holds"
    settings = admin._settings  # noqa: SLF001
    refused_admin = IdentityAdmin(
        dataclasses.replace(settings, oidc_token_exchange_client_secret=wrong)  # type: ignore[type-var]
    )
    refused = await refused_admin.credential_check()
    assert refused.state == "refused"
    said = json.dumps(dataclasses.asdict(refused))
    assert wrong not in said and CLIENT_SECRET not in said
    await refused_admin.aclose()

    # Nothing answering at the address: an outage, not a refusal (ADR-044's distinction).
    gone = IdentityAdmin(
        dataclasses.replace(settings, oidc_token_exchange_url="http://127.0.0.1:9/token")  # type: ignore[type-var]
    )
    assert (await gone.credential_check()).state == "unreachable"
    await gone.aclose()


async def test_the_credential_check_is_asked_at_most_once_in_thirty_seconds(
    idp: tuple[IdentityAdmin, _Realm],
) -> None:
    """Admin -> System is asked as the screen opens and on each *Ask again*: one token request per
    half minute at most, whatever the answer."""
    admin, realm = idp
    now = [1000.0]
    admin._clock = lambda: now[0]  # noqa: SLF001
    first = await admin.credential_check()
    await admin.credential_check()
    assert realm.token_requests == 1
    now[0] += 29.0
    assert await admin.credential_check() == first
    assert realm.token_requests == 1
    now[0] += 2.0
    await admin.credential_check()
    assert realm.token_requests == 2
    await admin.aclose()


# --- ADR-114 Amendment 5 (stage B4b): invite, access, disable, enable, reset sign-in ---------------

INVITE = InviteInput(username="new.person", first_name="New", last_name="Person", email="new@example.org",
                     clearance="OFFICIAL", org_unit="verify", receivable_handling_codes=["P"],
                     roles=["analyst"])  # fmt: skip


async def test_an_invitation_without_email_hands_over_a_one_time_code_once(idp: tuple[IdentityAdmin, _Realm]) -> None:
    admin, realm = idp
    made = await admin.invite(INVITE)
    assert made.delivery == "one_time_code" and made.one_time_code
    code = made.one_time_code
    assert len(code.replace("-", "")) >= 16 and set(code.replace("-", "")) <= set(CODE_ALPHABET)
    stored = next(u for u in realm.users.values() if u["username"] == "new.person")
    assert realm.passwords[str(stored["id"])] == (code, True), "temporary: changed at first sign-in"
    assert stored["requiredActions"] == ["UPDATE_PASSWORD"] and stored["enabled"] is True
    assert stored["attributes"] == {"clearance": ["OFFICIAL"], "org_unit": ["verify"],
                                    "receivable_handling_codes": ["P"], "roles": ["analyst"]}  # fmt: skip
    assert (made.person.username, made.person.must_set_password) == ("new.person", True)
    assert (await admin.invite(INVITE.model_copy(update={"username": "second", "email": None}))).one_time_code != code
    await admin.aclose()


async def test_an_invitation_by_email_sends_the_identity_providers_own_link(idp_by_email: tuple[IdentityAdmin, _Realm]) -> None:
    admin, realm = idp_by_email
    realm.mail = True
    made = await admin.invite(INVITE)
    assert (made.delivery, made.one_time_code) == ("email", None)
    stored = next(u for u in realm.users.values() if u["username"] == "new.person")
    assert realm.emails == [(stored["id"], ["UPDATE_PASSWORD"])]
    assert str(stored["id"]) not in realm.passwords, "no password at all until the person sets one"
    await admin.aclose()


async def test_an_email_that_cannot_be_sent_leaves_no_half_made_account(idp_by_email: tuple[IdentityAdmin, _Realm]) -> None:
    admin, realm = idp_by_email
    with pytest.raises(IdentityAdminRefused, match="email"):
        await admin.invite(INVITE)
    assert not [u for u in realm.users.values() if u["username"] == "new.person"]
    await admin.aclose()


async def test_a_name_or_email_already_held_is_said_as_such(idp: tuple[IdentityAdmin, _Realm]) -> None:
    admin, _ = idp
    await admin.invite(INVITE)
    with pytest.raises(PersonExistsError):
        await admin.invite(INVITE)
    with pytest.raises(PersonExistsError):
        await admin.invite(INVITE.model_copy(update={"username": "someone.else"}))
    await admin.aclose()


async def test_a_role_outside_the_known_set_is_refused_before_any_account_is_made(idp: tuple[IdentityAdmin, _Realm]) -> None:
    admin, realm = idp
    with pytest.raises(UnknownRoleError):
        await admin.invite(INVITE.model_copy(update={"roles": ["realm-admin"]}))
    assert not [c for c in realm.calls if c.startswith("POST") and c.endswith("/users")]
    await admin.aclose()


async def test_setting_access_keeps_everything_else_the_person_holds(idp: tuple[IdentityAdmin, _Realm]) -> None:
    """Measured on Keycloak 26.0.8: a PUT naming `attributes` replaces them whole — setting
    clearance alone wiped the unit and the roles."""
    admin, realm = idp
    person = await admin.set_access("u-analyst", AccessInput(clearance="SECRET", org_unit="intel",
                                                             receivable_handling_codes=["P", "C"]))  # fmt: skip
    assert (person.clearance, person.org_unit, person.roles) == ("SECRET", "intel", ["analyst"])
    assert realm.users["u-analyst"]["attributes"] == {"roles": ["analyst"], "clearance": ["SECRET"],  # type: ignore[comparison-overlap]
                                                      "org_unit": ["intel"], "receivable_handling_codes": ["P", "C"]}  # fmt: skip
    assert realm.users["u-analyst"]["username"] == "osprey-demo-analyst"
    assert (realm.users["u-analyst"]["firstName"], realm.users["u-analyst"]["email"]) == ("Demo", "analyst@example.org")
    await admin.aclose()


class _Audit:
    def __init__(self) -> None:
        self.records: list[dict[str, object]] = []

    async def record(self, **kwargs: object) -> None:
        self.records.append(kwargs)


def _access_route(idp: tuple[IdentityAdmin, _Realm], giver_codes: list[str]) -> tuple[TestClient, _Audit]:
    """Admin › a person's access through the real route and the real `IdentityAdmin`, the giver an
    administrator at OFFICIAL-SENSITIVE holding `giver_codes`."""
    admin, _ = idp
    audit = _Audit()
    giver = Principal(id="admin-1", clearance="OFFICIAL-SENSITIVE", org_unit="verify",
                      roles=["osprey-admin"], receivable_handling_codes=giver_codes)  # fmt: skip
    fresh = IdentityAdmin(admin._settings)  # noqa: SLF001 - one per event loop, as the Conduit's
    app.dependency_overrides.update({get_identity_admin: lambda: fresh, get_principal: lambda: giver,
                                     get_audit: lambda: audit, get_handling_scheme: load_uk_le_scheme})  # fmt: skip
    return TestClient(app), audit


@pytest.fixture
def _no_overrides() -> Iterator[None]:
    yield
    app.dependency_overrides.clear()


@pytest.mark.usefixtures("_no_overrides")
def test_an_access_save_keeps_the_codes_the_giver_cannot_give(idp: tuple[IdentityAdmin, _Realm]) -> None:
    """AD3e1 point 1, the owner's ruling (a) of 5 December 2026: Admin › a person's access draws only
    the codes the giver holds, so a giver holding P who changes only the unit sends `["P"]`. The
    person's R, which the giver cannot give, is kept as they hold it — never dropped."""
    _, realm = idp
    realm.users["u-analyst"]["attributes"]["receivable_handling_codes"] = ["P", "R"]  # type: ignore[index]
    client, audit = _access_route(idp, ["P"])
    saved = client.put("/v1/admin/people/u-analyst/access",
                       json={"clearance": "OFFICIAL", "org_unit": "intel", "receivable_handling_codes": ["P"]})  # fmt: skip
    assert saved.status_code == 200, saved.text
    held = realm.users["u-analyst"]["attributes"]
    assert (held["org_unit"], sorted(held["receivable_handling_codes"])) == (["intel"], ["P", "R"])  # type: ignore[index]
    assert sorted(saved.json()["receivable_handling_codes"]) == ["P", "R"]
    assert sorted(audit.records[-1]["resolved_query"]["receivable_handling_codes"]) == ["P", "R"]  # type: ignore[index]
    # The giver still changes the codes they hold: P unticked is P removed, and R still kept.
    unticked = client.put("/v1/admin/people/u-analyst/access",
                          json={"clearance": "OFFICIAL", "org_unit": "intel", "receivable_handling_codes": []})  # fmt: skip
    assert unticked.status_code == 200, unticked.text
    assert realm.users["u-analyst"]["attributes"]["receivable_handling_codes"] == ["R"]  # type: ignore[index]


@pytest.mark.usefixtures("_no_overrides")
def test_an_access_save_still_refuses_a_code_the_giver_does_not_hold(idp: tuple[IdentityAdmin, _Realm]) -> None:
    """The refusal stands (ADR-114 Amendment 5): a giver holding P cannot add C, which neither they
    nor the person hold, alone or beside P; nothing is written and nothing audited."""
    _, realm = idp
    realm.users["u-analyst"]["attributes"]["receivable_handling_codes"] = ["P", "R"]  # type: ignore[index]
    client, audit = _access_route(idp, ["P"])
    for codes in (["P", "C"], ["C"]):
        added = client.put("/v1/admin/people/u-analyst/access",
                           json={"clearance": "OFFICIAL", "org_unit": "intel", "receivable_handling_codes": codes})  # fmt: skip
        assert added.status_code == 403, added.text
        assert added.json()["detail"] == {"error": "handling_code_you_do_not_hold", "codes": ["C"]}
    assert realm.users["u-analyst"]["attributes"]["org_unit"] == ["verify"]  # type: ignore[index]
    assert realm.users["u-analyst"]["attributes"]["receivable_handling_codes"] == ["P", "R"]  # type: ignore[index]
    assert not [c for c in realm.calls if c.startswith("PUT")] and audit.records == []


async def test_disabling_ends_the_persons_sessions_and_enabling_brings_them_back(idp: tuple[IdentityAdmin, _Realm]) -> None:
    admin, realm = idp
    off = await admin.set_enabled("u-analyst", False)
    assert off.enabled is False and realm.users["u-analyst"]["enabled"] is False
    assert realm.logged_out == ["u-analyst"]
    assert realm.users["u-analyst"]["attributes"]["roles"] == ["analyst"]  # type: ignore[index]
    on = await admin.set_enabled("u-analyst", True)
    assert on.enabled is True and realm.users["u-analyst"]["enabled"] is True
    await admin.aclose()


async def test_resetting_sign_in_ends_sessions_and_hands_over_a_new_code(idp: tuple[IdentityAdmin, _Realm]) -> None:
    admin, realm = idp
    reset = await admin.reset_sign_in("u-analyst")
    assert reset.delivery == "one_time_code" and reset.one_time_code
    assert realm.passwords["u-analyst"] == (reset.one_time_code, True)
    assert realm.users["u-analyst"]["requiredActions"] == ["UPDATE_PASSWORD"]
    assert realm.logged_out == ["u-analyst"]
    await admin.aclose()


async def test_a_service_account_is_no_person_to_manage(idp: tuple[IdentityAdmin, _Realm]) -> None:
    admin, realm = idp
    for act in (admin.set_enabled("u-sa", False), admin.reset_sign_in("u-sa"),
                admin.set_access("u-sa", AccessInput(clearance="OFFICIAL", org_unit="x", receivable_handling_codes=[]))):  # fmt: skip
        with pytest.raises(IdentityAdminRefused, match="no such person"):
            await act
    assert realm.users["u-sa"]["enabled"] is True
    await admin.aclose()


# --- ADR-112 Amendment 3 (build order step 33 (a)): remove a person -----------------------------


Idp = tuple[IdentityAdmin, _Realm]


def _admin_user(
    realm: _Realm, uid: str, *, enabled: bool = True, roles: list[str] | None = None
) -> None:
    realm.users[uid] = {"id": uid, "username": f"admin.{uid}", "firstName": "Ada", "lastName": uid,
                        "enabled": enabled, "email": f"{uid}@example.org",
                        "attributes": {"roles": roles or ["osprey-admin"]}}  # fmt: skip


async def test_removing_a_person_deletes_their_account_and_says_who_they_were(idp: Idp) -> None:
    admin, realm = idp
    removed = await admin.remove_person("u-analyst")
    assert (removed.username, removed.name, removed.email) == (
        "osprey-demo-analyst", "Demo Analyst", "analyst@example.org")  # fmt: skip
    assert "u-analyst" not in realm.users
    assert "DELETE /admin/realms/osprey/users/u-analyst" in realm.calls
    with pytest.raises(IdentityAdminRefused, match="no such person"):
        await admin.remove_person("u-analyst")
    await admin.aclose()


async def test_an_account_ospreyflow_itself_uses_is_never_removed(idp: Idp) -> None:
    """A client's service account (Keycloak marks it `serviceAccountClientId`) and the deploy's
    verify probes: refused in words, and nothing is deleted."""
    admin, realm = idp
    realm.users["u-probe"] = {"id": "u-probe", "username": "osprey-verify-probe",
                              "enabled": True, "attributes": {}}  # fmt: skip
    for uid in ("u-sa", "u-probe"):
        with pytest.raises(PersonActionRefused) as refused:
            await admin.remove_person(uid)
        assert refused.value.error == "not_a_person"
        assert "the service itself uses" in refused.value.words
    assert not [c for c in realm.calls if c.startswith("DELETE")]
    people = {p.username: p for p in await admin.list_people()}
    assert people["osprey-verify-probe"].system_account is True
    assert people["osprey-demo-analyst"].system_account is False
    await admin.aclose()


async def test_the_last_person_who_can_manage_people_is_not_removed(idp: Idp) -> None:
    """Another administrator who is disabled, or who holds only another role, does not count; an
    enabled one — by the Admin role or by the single right — does."""
    admin, realm = idp
    _admin_user(realm, "a1")
    _admin_user(realm, "a2", enabled=False)
    _admin_user(realm, "a3", roles=["analyst", "right:manage_dashboards"])
    with pytest.raises(PersonActionRefused) as refused:
        await admin.remove_person("a1")
    assert refused.value.error == "last_administrator" and "Admin role" in refused.value.words
    assert "a1" in realm.users and not [c for c in realm.calls if c.startswith("DELETE")]
    _admin_user(realm, "a4", roles=["right:manage_people"])
    assert (await admin.remove_person("a1")).username == "admin.a1"
    assert "a1" not in realm.users
    await admin.aclose()


def test_the_conduits_own_accounts_are_the_realms_verify_probes() -> None:
    from harness.realm import REVOKED_SUBJECT, VERIFY_SUBJECT

    assert {VERIFY_SUBJECT, REVOKED_SUBJECT} == CONDUIT_ACCOUNTS


# --- ADR-112 Amendment 3 (build order step 33 (b)): join a refused organisation arrival -----------

SUBJECT = "3514e934-1a5a-4d27-9330-60cb8686abeb"


def _refused(realm: _Realm, millis: int, identity: str, *, alias: str = "org",
             error: str = "access_denied") -> None:  # fmt: skip
    """A refusal as Keycloak 26.0 records it (measured, step 33): newest first."""
    realm.events.append({"time": millis, "type": "IDENTITY_PROVIDER_FIRST_LOGIN_ERROR",
                         "clientId": "osprey-glass", "ipAddress": "172.25.0.1", "error": error,
                         "details": {"identity_provider": alias, "auth_method": "openid-connect",
                                     "identity_provider_identity": identity,
                                     "code_id": "x"}})  # fmt: skip
    realm.events.sort(key=lambda e: -int(str(e["time"])))


def _invited(realm: _Realm) -> None:
    realm.users["u-local"] = {"id": "u-local", "username": "pat.local", "firstName": "Pat",
                              "lastName": "Local", "enabled": True, "email": "pat@example.org",
                              "requiredActions": ["UPDATE_PASSWORD"],
                              "attributes": {"roles": ["analyst"],
                                             "clearance": ["OFFICIAL"]}}  # fmt: skip
    realm.passwords["u-local"] = ("ABCD-EFGH-JKLM-NPQR", True)


async def test_a_refused_arrival_is_listed_once_by_the_organisations_id(idp_org: Idp) -> None:
    """One line a person, however often refused; never one of another provider, another error,
    or a refusal recorded before the provider carried the mapper (the username alone)."""
    admin, realm = idp_org
    _refused(realm, 1_793_860_000_000, f"pat.example {SUBJECT}")
    _refused(realm, 1_793_860_100_000, f"pat.example {SUBJECT}")
    _refused(realm, 1_793_860_050_000, "sam.example other-subject", alias="elsewhere")
    _refused(realm, 1_793_860_060_000, "lee.example lee-subject", error="invalid_user_credentials")
    _refused(realm, 1_793_860_070_000, "old.format")
    (arrival,) = await admin.list_arrivals()
    assert (arrival.subject, arrival.provider_username, arrival.attempts) == (
        SUBJECT, "pat.example", 2)  # fmt: skip
    assert arrival.last_refused.timestamp() == 1_793_860_100
    await admin.aclose()


async def test_joining_links_the_arrival_by_its_id_and_withdraws_an_unused_code(
    idp_org: Idp,
) -> None:
    admin, realm = idp_org
    _invited(realm)
    _refused(realm, 1_793_860_000_000, f"pat.example {SUBJECT}")
    person, arrival = await admin.link_organisation("u-local", SUBJECT)
    assert realm.links["u-local"] == [{"identityProvider": "org", "userId": SUBJECT,
                                       "userName": f"pat.example {SUBJECT}"}]  # fmt: skip
    assert (person.username, person.organisation_linked, person.must_set_password) == (
        "pat.local", True, False)  # fmt: skip
    assert arrival.provider_username == "pat.example"
    assert "u-local" not in realm.passwords, "the one-time code no longer opens the account"
    assert realm.users["u-local"]["requiredActions"] == []
    assert realm.users["u-local"]["attributes"]["roles"] == ["analyst"]  # type: ignore[index]
    assert await admin.list_arrivals() == [], "a joined arrival is no longer waiting"
    assert {p.username: p.organisation_linked for p in await admin.list_people()} == {
        "osprey-demo-analyst": False, "pat.local": True}  # fmt: skip
    await admin.aclose()


async def test_a_person_who_chose_their_own_password_keeps_it_when_joined(idp_org: Idp) -> None:
    admin, realm = idp_org
    realm.passwords["u-analyst"] = ("their-own", False)
    _refused(realm, 1_793_860_000_000, f"pat.example {SUBJECT}")
    await admin.link_organisation("u-analyst", SUBJECT)
    assert realm.passwords["u-analyst"] == ("their-own", False)
    await admin.aclose()


async def test_each_refused_join_is_said_in_words_and_links_nothing(idp_org: Idp) -> None:
    """What Keycloak 26.0 accepts and the Conduit refuses: an account already joined (Keycloak's
    own 409 is never reached), a service account or verify probe, an id no refused arrival holds,
    and an organisation account already joined to another person."""
    admin, realm = idp_org
    realm.users["u-probe"] = {"id": "u-probe", "username": "osprey-verify-probe",
                              "enabled": True, "attributes": {}}  # fmt: skip
    _invited(realm)
    _refused(realm, 1_793_860_000_000, f"pat.example {SUBJECT}")
    realm.links["u-analyst"] = [{"identityProvider": "org", "userId": "someone", "userName": "x"}]
    refusals = {}
    for uid, subject in (("u-analyst", SUBJECT), ("u-sa", SUBJECT), ("u-probe", SUBJECT),
                         ("u-local", "not-a-refused-arrival")):  # fmt: skip
        with pytest.raises(PersonActionRefused) as refused:
            await admin.link_organisation(uid, subject)
        refusals[uid] = refused.value.error
    assert refusals == {"u-analyst": "already_linked", "u-sa": "not_a_person",
                        "u-probe": "not_a_person", "u-local": "no_such_arrival"}  # fmt: skip
    assert not [c for c in realm.calls if "federated-identity/org" in c and c.startswith("POST")]
    # Joined to one person, the organisation account is no longer offered to a second.
    await admin.link_organisation("u-local", SUBJECT)
    realm.users["u-other"] = {"id": "u-other", "username": "other", "enabled": True,
                              "attributes": {}}  # fmt: skip
    with pytest.raises(PersonActionRefused) as refused:
        await admin.link_organisation("u-other", SUBJECT)
    assert refused.value.error == "no_such_arrival" and "u-other" not in realm.links
    await admin.aclose()


async def test_without_an_organisation_nothing_is_offered_and_nothing_joined(idp: Idp) -> None:
    admin, realm = idp
    _refused(realm, 1_793_860_000_000, f"pat.example {SUBJECT}")
    assert await admin.list_arrivals() == []
    with pytest.raises(PersonActionRefused) as refused:
        await admin.link_organisation("u-analyst", SUBJECT)
    assert refused.value.error == "no_organisation_sign_in"
    assert not [c for c in realm.calls if "events" in c or "federated-identity" in c]
    await admin.aclose()


def test_the_refusal_read_is_the_one_the_realm_records() -> None:
    from harness.realm import ARRIVAL_EVENT as RECORDED
    from services.api.identity_admin import ARRIVAL_EVENT

    assert ARRIVAL_EVENT == RECORDED
