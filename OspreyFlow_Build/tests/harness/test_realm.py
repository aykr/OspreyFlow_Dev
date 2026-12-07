"""`harness/realm.py` — `06_DECISIONS.md` ADR-050's own additions to the rendered realm: the
Glass's public client and the optional demo-analyst subject.

`test_the_rendered_realm_carries_only_fields_keycloak_defines` (`tests/harness/test_render.py`)
already proves the realm document as a whole carries no field Keycloak would refuse; these tests
are about what ADR-050 specifically requires of the new client and the new subject.
"""

from __future__ import annotations

import yaml
from harness.realm import (
    RETIRED_CLIENT_IDS,
    ADMIN_ROLE,
    CONDUIT_CLIENT_ID,
    DEMO_ADMIN_SUBJECT,
    DEMO_ANALYST_SUBJECT,
    GLASS_CLIENT_ID,
    HARNESS_PORT,
    VERIFY_SUBJECT,
    render_realm,
)

from schemas.deployment import OspreyConfig

FIXTURE_CONFIG = """
network:
  public_origin: http://localhost:9999
"""


def _config() -> OspreyConfig:
    return OspreyConfig.model_validate(yaml.safe_load(FIXTURE_CONFIG))


def _glass_client(realm: dict) -> dict:
    (client,) = [c for c in realm["clients"] if c["clientId"] == GLASS_CLIENT_ID]
    return client


def test_the_glass_client_is_public_with_pkce_and_the_standard_flow() -> None:
    """`06_DECISIONS.md` ADR-050's Decision section: "the Glass registered as a public client — no
    secret in the browser", authorization code with PKCE (S256)."""
    client = _glass_client(render_realm(_config()))

    assert client["publicClient"] is True
    assert client["standardFlowEnabled"] is True
    assert client.get("serviceAccountsEnabled") is False, (
        "a public client has no service account to hold a grant with"
    )
    assert client["attributes"]["pkce.code.challenge.method"] == "S256"


def test_the_glass_clients_redirect_and_post_logout_uris_are_exact_not_wildcards() -> None:
    """Objection 2's resolution: "an exact redirect URI and post-logout URI, no wildcards" — a
    planted `*` here is exactly the looseness ADR-050 rejected, so this is the case that goes red
    if it recurs.

    `post.logout.redirect.uris` is a client **attribute**, not a top-level field — measured against
    a real Keycloak 26 import (`_glass_client`'s own docstring has the failure this test would
    otherwise have missed entirely, since a top-level `postLogoutRedirectUris` field round-trips
    through this function's own return value just as readably as the correct shape does)."""
    client = _glass_client(render_realm(_config()))

    assert client["redirectUris"] == ["http://localhost:9999/"]
    assert client["webOrigins"] == ["http://localhost:9999"]
    assert client["attributes"]["post.logout.redirect.uris"] == "http://localhost:9999"
    for uri in [*client["redirectUris"], client["attributes"]["post.logout.redirect.uris"]]:
        assert "*" not in uri, f"{uri} contains a wildcard — objection 2 rejected exactly this"


def test_the_glass_client_carries_the_four_principal_claim_mappers() -> None:
    """Without these, a token that verifies perfectly fails as a `Principal`
    (`05_DEPLOYMENT.md` §2.1.1) — the same requirement the Conduit's own client already meets,
    extended to the new client rather than assumed to be inherited."""
    client = _glass_client(render_realm(_config()))
    names = {m["name"] for m in client["protocolMappers"]}

    assert {"clearance", "org_unit", "receivable_handling_codes", "roles"} <= names


def test_the_glass_client_carries_an_audience_mapper_naming_the_conduit() -> None:
    """Objection 1's resolution. Removing this mapper (or pointing it at the wrong client) is
    exactly the regression `services/api/tests/test_auth.py`'s own audience test would need to
    catch on the Conduit side — this is the realm-side half of the same guarantee.

    A custom string audience, not `included.client.audience` — measured against a real Keycloak 26
    (`_audience_mapper`'s own docstring): `included.client.audience` on the Glass alone left every
    token the Conduit's *own* client mints (client-credentials, token exchange) without an `aud`
    claim, and the seed step failed with `token rejected: Token is missing the "aud" claim` the
    moment the Conduit started verifying it unconditionally."""
    client = _glass_client(render_realm(_config()))
    (audience_mapper,) = [
        m for m in client["protocolMappers"] if m["protocolMapper"] == "oidc-audience-mapper"
    ]

    assert audience_mapper["config"]["included.custom.audience"] == CONDUIT_CLIENT_ID


def test_the_conduits_own_client_also_carries_the_audience_mapper() -> None:
    """The regression this test exists to catch, named directly: the Conduit's own
    client-credentials and token-exchange grants (`harness/apply.py`'s `create_investigation`,
    `grant_service_account_roles`, and every ADR-043 token exchange) are presented to the Conduit
    exactly like the Glass's tokens, and are refused the same way if this mapper is only on the
    Glass — measured directly against a real Keycloak, not assumed."""
    realm = render_realm(_config())
    (conduit_client,) = [c for c in realm["clients"] if c["clientId"] == CONDUIT_CLIENT_ID]
    (audience_mapper,) = [
        m
        for m in conduit_client["protocolMappers"]
        if m["protocolMapper"] == "oidc-audience-mapper"
    ]

    assert audience_mapper["config"]["included.custom.audience"] == CONDUIT_CLIENT_ID


def test_demo_analyst_is_absent_by_default() -> None:
    """`06_DECISIONS.md` ADR-050's own resolution of objection 3: "Apply gains --demo-analyst…
    absent by default." A plain render must not grow a new sign-in-capable subject nobody asked
    for."""
    realm = render_realm(_config())

    usernames = {u["username"] for u in realm["users"]}
    assert DEMO_ANALYST_SUBJECT not in usernames


def test_demo_analyst_is_rendered_enabled_with_no_credentials_when_asked() -> None:
    """No `credentials` block — the module docstring's own reasoning: a plaintext password in the
    realm document would defeat the "safe to write into generated output and diff" property
    `render_realm` states of itself, the same reason the client secret is never in here either.
    `harness/keycloak_admin.py` sets the password after import."""
    realm = render_realm(_config(), demo_analyst=True)
    (demo_analyst,) = [u for u in realm["users"] if u["username"] == DEMO_ANALYST_SUBJECT]

    assert demo_analyst["enabled"] is True
    assert "credentials" not in demo_analyst
    assert demo_analyst["attributes"]["clearance"] == ["OFFICIAL"]


def test_demo_analyst_can_receive_the_handling_code_the_seed_fixtures_actually_write() -> None:
    """Measured directly, running the real exit test end to end: both `scripts/seed_hmp_fixture.py`
    and `scripts/seed_fixture_corp.py` write every node with `handling_code="P"`. Reusing
    `_SUBJECT_ATTRIBUTES`'s verify-scoped `receivable_handling_codes: ["R"]` for the demo analyst
    passed every realm-shape test above and still opened the seeded investigation to a working set
    of exactly zero nodes — `CLAUDE.md` rule 3's own access-control filter doing precisely what it
    is for, on a subject nobody had actually granted the seeded data's own handling code."""
    realm = render_realm(_config(), demo_analyst=True)
    (demo_analyst,) = [u for u in realm["users"] if u["username"] == DEMO_ANALYST_SUBJECT]

    assert "P" in demo_analyst["attributes"]["receivable_handling_codes"]


def test_demo_analyst_shares_the_verify_subjects_org_unit_so_the_seeded_investigation_is_visible() -> None:  # noqa: E501
    """Measured directly, running the real exit test end to end: `harness/apply.py`'s
    `create_investigation` creates the seeded investigation by exchanging for `VERIFY_SUBJECT`, so
    the investigation's own `owning_unit` is `VERIFY_SUBJECT`'s `org_unit` —
    `services/api/investigations.py`'s `principal.org_unit == investigation.owning_unit` boundary
    then hides that investigation from any principal whose `org_unit` differs, a 403 on the delta
    WebSocket and a 404 on every investigation-scoped route. Handling codes and `org_unit` gate
    different things (content within a visible investigation vs. the investigation's own
    existence) and this subject needs both, not just the one that happens to change per demo."""
    realm = render_realm(_config(), demo_analyst=True)
    (demo_analyst,) = [u for u in realm["users"] if u["username"] == DEMO_ANALYST_SUBJECT]
    (verify_probe,) = [u for u in realm["users"] if u["username"] == VERIFY_SUBJECT]

    assert demo_analyst["attributes"]["org_unit"] == verify_probe["attributes"]["org_unit"]


def test_demo_analyst_has_a_complete_profile_so_keycloak_does_not_demand_one_at_first_sign_in() -> (
    None
):
    """Measured directly against a real Keycloak 26, running the exit test end to end: a subject
    with no mapped email/first/last name hits Keycloak's own default `VERIFY_PROFILE` required
    action on its very first interactive login — an unexpected "Update Account Information" form
    in the middle of what ADR-050's own exit test describes as a plain sign-in."""
    realm = render_realm(_config(), demo_analyst=True)
    (demo_analyst,) = [u for u in realm["users"] if u["username"] == DEMO_ANALYST_SUBJECT]

    assert demo_analyst["email"]
    assert demo_analyst["emailVerified"] is True
    assert demo_analyst["firstName"]
    assert demo_analyst["lastName"]


def test_demo_analyst_is_a_separate_subject_from_the_verify_probe() -> None:
    """Objection 4: reusing `VERIFY_SUBJECT` for interactive sign-in would let a demonstration's own
    clearance/handling tweaks silently change what the three-sided verify asserts."""
    assert DEMO_ANALYST_SUBJECT != VERIFY_SUBJECT

    realm = render_realm(_config(), demo_analyst=True)
    usernames = [u["username"] for u in realm["users"]]
    assert usernames.count(VERIFY_SUBJECT) == 1
    assert usernames.count(DEMO_ANALYST_SUBJECT) == 1


def test_the_realm_still_carries_only_fields_keycloak_defines_with_demo_analyst_on() -> None:
    """The same guarantee `tests/harness/test_render.py`'s own realm test states, re-checked with
    the flag on — a realm import refuses any field it does not recognise outright."""
    realm = render_realm(_config(), demo_analyst=True)

    # `displayName` and `loginTheme` are `RealmRepresentation` fields: the sign-in page's
    # name and look.
    known_top_level = {"realm", "displayName", "loginTheme", "enabled", "clients", "users"}
    # ADR-115 decisions 5 and 6: the sign-in rules, each a `RealmRepresentation` field that Keycloak
    # 26.0.8 accepted and read back when measured.
    known_top_level |= {
        "bruteForceProtected", "failureFactor", "waitIncrementSeconds", "maxFailureWaitSeconds",
        "permanentLockout", "actionTokenGeneratedByUserLifespan", "resetPasswordAllowed",
    }  # fmt: skip
    assert set(realm) <= known_top_level

    known_client_fields = {
        "clientId",
        "enabled",
        "publicClient",
        "serviceAccountsEnabled",
        "standardFlowEnabled",
        "directAccessGrantsEnabled",
        "attributes",
        "redirectUris",
        "webOrigins",
        "protocolMappers",
    }
    for client in realm["clients"]:
        assert set(client) <= known_client_fields, (
            f"{client['clientId']}: unexpected field(s) {sorted(set(client) - known_client_fields)}"
        )

    known_user_fields = {
        "username",
        "enabled",
        "attributes",
        "email",
        "emailVerified",
        "firstName",
        "lastName",
    }
    for user in realm["users"]:
        assert set(user) <= known_user_fields, (
            f"{user['username']}: unexpected field(s) {sorted(set(user) - known_user_fields)}"
        )


# --- The launcher's client and the demo admin (friction log, 29 September 2026, third item;
# 06_DECISIONS.md ADR-051, the owner's ruling of that date) ---
#
# ADR-114 Amendment 5: the launcher was removed in stage B2d, and with Keycloak's realm now kept
# across restarts a client nothing uses would be a loopback redirect left open for good.
def test_the_realm_registers_no_launcher_client() -> None:
    realm = render_realm(_config(), demo_analyst=True)
    assert "osprey-launcher" not in {c["clientId"] for c in realm["clients"]}
    assert "osprey-launcher" in RETIRED_CLIENT_IDS


def test_the_demo_admin_is_absent_by_default() -> None:
    usernames = [u["username"] for u in render_realm(_config())["users"]]
    assert DEMO_ADMIN_SUBJECT not in usernames


def test_the_demo_admin_holds_the_admin_role_and_every_role_the_demo_analyst_holds() -> None:
    """The owner's ruling of 29 September 2026 (superseding the same day's first one, which kept the
    admin to `osprey-admin` alone): the disposable demo admin can also open the Glass and the Ingest
    Studio, so one demo login does everything. The Conduit still enforces each role itself; the
    analyst account stays without `osprey-admin`."""
    realm = render_realm(_config(), demo_analyst=True)
    (admin,) = [u for u in realm["users"] if u["username"] == DEMO_ADMIN_SUBJECT]
    (analyst,) = [u for u in realm["users"] if u["username"] == DEMO_ANALYST_SUBJECT]

    # ADR-112; batch 4; ADR-145 Amendment 25 (R126): and Manage the organisation, as a single grant.
    assert admin["attributes"]["roles"] == [ADMIN_ROLE, "analyst", "data_engineer", "rule_author", "right:manage_organisation"]
    assert set(analyst["attributes"]["roles"]) <= set(admin["attributes"]["roles"])
    assert ADMIN_ROLE not in analyst["attributes"]["roles"]
    assert admin["enabled"] is True
    assert "credentials" not in admin, "the password travels beside the realm, never inside it"


def test_the_demo_admin_holds_manage_the_organisation_and_no_demo_visitor_holds_admin() -> None:
    """ADR-145 Amendment 25 decision 2 (the owner's ruling R126, M2(b)): Lite's demo administrator
    holds Manage the organisation, so the demo can add and remove a unit; the demo visitors (the
    analyst, the engineer and the reports viewer) hold neither the Admin role nor that right."""
    from harness.realm import DEMO_ENGINEER_SUBJECT, DEMO_REPORT_VIEWER_SUBJECT
    from schemas.rights import Right, rights_for

    users = {u["username"]: u for u in render_realm(_config(), demo_analyst=True)["users"]}
    assert Right.MANAGE_ORGANISATION in rights_for(users[DEMO_ADMIN_SUBJECT]["attributes"]["roles"])
    for visitor in (DEMO_ANALYST_SUBJECT, DEMO_ENGINEER_SUBJECT, DEMO_REPORT_VIEWER_SUBJECT):
        roles = users[visitor]["attributes"]["roles"]
        assert ADMIN_ROLE not in roles, visitor
        assert Right.MANAGE_ORGANISATION not in rights_for(roles), visitor


def test_the_demo_admin_has_a_complete_profile_so_keycloak_does_not_demand_one() -> None:
    realm = render_realm(_config(), demo_analyst=True)
    (admin,) = [u for u in realm["users"] if u["username"] == DEMO_ADMIN_SUBJECT]
    assert admin["email"].endswith(".invalid")
    assert admin["emailVerified"] is True
    assert admin["firstName"] and admin["lastName"]


def test_the_admin_role_has_one_name_across_the_realm_and_the_conduit() -> None:
    """Two modules each name the same role; a rename in one leaves an admin the realm grants and
    the Conduit refuses (or the reverse) with every test still green. (The set-up console was the
    third reader; it went with the guided install page, R12.)"""
    from services.api.app import ADMIN_ROLE as CONDUIT_ADMIN_ROLE

    assert ADMIN_ROLE == CONDUIT_ADMIN_ROLE == "osprey-admin"


# --- The Admin console's own client, retired (0.7.5, R12: the guided set-up is removed) ---


def test_the_realm_registers_no_harness_client() -> None:
    """`osprey-harness` was the guided set-up's and the Admin console's (ADR-051), both removed by
    the owner's ruling R12 of 2 December 2026. Nothing signs in through it, so a new realm has none
    and registration removes a running deployment's (a loopback redirect nothing uses)."""
    for demo in (False, True):
        realm = render_realm(_config(), demo_analyst=demo)
        assert "osprey-harness" not in {c["clientId"] for c in realm["clients"]}
    assert "osprey-harness" in RETIRED_CLIENT_IDS


def test_the_consoles_port_is_not_one_that_macos_itself_listens_on() -> None:
    """Seen on the owner's Mac: the Admin console exited at once because 7000 is macOS's own AirPlay
    Receiver (`ControlCenter`), and 5000 is the same service on older releases. Every Mac with that
    switched on, which is the default, would meet the same wall."""
    assert HARNESS_PORT not in {5000, 7000}


def test_the_four_demo_personas_are_distinct_and_see_the_same_cases() -> None:
    """ADR-113 decision 8: each persona one role, so each seat shows exactly its own rail; the same
    clearance, unit and handling codes, so all four open the seeded cases."""
    from harness.realm import (
        DEMO_ADMIN_SUBJECT,
        DEMO_ANALYST_SUBJECT,
        DEMO_ENGINEER_SUBJECT,
        DEMO_REPORT_VIEWER_SUBJECT,
        render_realm,
    )

    config = OspreyConfig.model_validate({"network": {"public_origin": "http://localhost:8080"}})
    users = {u["username"]: u for u in render_realm(config, demo_analyst=True)["users"]}
    roles = {name: users[name]["attributes"]["roles"] for name in
             (DEMO_ANALYST_SUBJECT, DEMO_ENGINEER_SUBJECT, DEMO_REPORT_VIEWER_SUBJECT, DEMO_ADMIN_SUBJECT)}  # fmt: skip
    assert roles == {DEMO_ANALYST_SUBJECT: ["analyst"], DEMO_ENGINEER_SUBJECT: ["data_engineer"],
                     DEMO_REPORT_VIEWER_SUBJECT: ["reports_viewer"],
                     DEMO_ADMIN_SUBJECT: ["osprey-admin", "analyst", "data_engineer", "rule_author", "right:manage_organisation"]}  # fmt: skip
    for name in roles:
        attrs = users[name]["attributes"]
        assert (attrs["clearance"], attrs["org_unit"], attrs["receivable_handling_codes"]) == (["OFFICIAL"], ["verify"], ["P"])
        assert users[name]["email"].endswith("@ospreyflow.invalid") and users[name]["firstName"] == "Demo"


def test_the_demo_has_a_rule_author_who_is_the_author_of_its_cases() -> None:
    """0.7.5 batch 4 (the owner's brief of 2 December 2026; the F1 look's finding 5): no demo account
    could open the rules editor, whose first read (`GET …/rules/datasets`) asks `author_rules` and the
    case's Author level. The demo admin, already every demo case's Author (`scripts/seed_internal.py`'s
    `_sharing`), holds `rule_author` too, so one demo account can write a rule; the analyst stays
    Analyst only (ADR-113 decision 8), and the admin's roles still hold no forbidden pair."""
    from harness.realm import DEMO_ADMIN_SUBJECT, DEMO_ANALYST_SUBJECT, render_realm
    from schemas.rights import FORBIDDEN_PAIRS, Right, rights_for

    config = OspreyConfig.model_validate({"network": {"public_origin": "http://localhost:8080"}})
    users = {u["username"]: u for u in render_realm(config, demo_analyst=True)["users"]}
    admin = rights_for(users[DEMO_ADMIN_SUBJECT]["attributes"]["roles"])
    assert Right.AUTHOR_RULES in admin
    assert Right.AUTHOR_RULES not in rights_for(users[DEMO_ANALYST_SUBJECT]["attributes"]["roles"])
    roles = users[DEMO_ADMIN_SUBJECT]["attributes"]["roles"]
    for pair in FORBIDDEN_PAIRS:
        assert not any(set(pair) <= rights_for([role]) for role in roles)


# ---- ADR-114 Amendment 33 decision 4 (drop 2, unit 7): the organisation's identity provider -------

_ORGANISATION = {
    "profile": "small",
    "network": {"public_origin": "https://osprey.example.internal",
                "tls": {"certificate": "/etc/ospreyflow/tls/osprey.crt",
                        "key": "/etc/ospreyflow/tls/osprey.key"}},
    "governance": {"organisation_sign_in": "org",
                   "organisation_provider": {"label": "Example Organisation account",
                                             "issuer": "https://login.example.internal/realms/org",
                                             "client_id": "osprey-broker"}},
}  # fmt: skip


def test_the_organisations_provider_is_rendered_with_no_secret() -> None:
    """Decision 4: OIDC, PKCE, imported once (`syncMode: IMPORT`), the email not trusted, and no
    client secret anywhere in what is rendered — it is set through Keycloak's admin API from the
    deployment's own settings (as Amendment 32 does for the Conduit's)."""
    import json

    from harness.realm import organisation_provider, render_realm_json

    config = OspreyConfig.model_validate(_ORGANISATION)
    provider = organisation_provider(config)
    assert provider is not None
    assert provider["alias"] == "org" and provider["providerId"] == "oidc"
    assert provider["displayName"] == "Example Organisation account"
    assert provider["trustEmail"] is False and provider["enabled"] is True
    settings = provider["config"]
    assert settings["clientId"] == "osprey-broker"
    assert settings["issuer"] == "https://login.example.internal/realms/org"
    assert (settings["pkceEnabled"], settings["pkceMethod"]) == ("true", "S256")
    assert settings["syncMode"] == "IMPORT"
    assert settings["validateSignature"] == "true"
    # The client is authenticated by a secret posted in the form, and that secret is in none of it.
    assert settings["clientAuthMethod"] == "client_secret_post"
    rendered = json.dumps(provider) + render_realm_json(config)
    assert "clientSecret" not in rendered
    assert "identityProviders" not in render_realm_json(config)
    # Without a provider there is nothing to render.
    assert organisation_provider(_config()) is None


def test_a_person_from_the_organisation_arrives_with_no_role_and_no_clearance() -> None:
    """The owner's answer 6: no group-to-role mapping. A person arriving through the organisation
    is given, once, a clearance and a unit no handling scheme knows (default-deny, `01_DOMAIN_MODEL`
    §2.2) and no role and no handling code, until an administrator grants them. The Conduit needs a
    clearance and a unit in every token (`principal_auth`), so these are what it is given; nothing
    is taken from the organisation's directory."""
    from harness.realm import (
        ORGANISATION_ARRIVAL_ATTRIBUTES,
        organisation_provider_mappers,
    )

    every = organisation_provider_mappers("org")
    mappers = [m for m in every if m["identityProviderMapper"] == "hardcoded-attribute-idp-mapper"]
    # ADR-112 Amendment 3 (b): the two username-template mappers set no attribute at all.
    assert {m["identityProviderMapper"] for m in every} == {
        "hardcoded-attribute-idp-mapper", "oidc-username-idp-mapper"}  # fmt: skip
    assert {m["config"]["attribute"]: m["config"]["attribute.value"] for m in mappers} == (
        ORGANISATION_ARRIVAL_ATTRIBUTES
    )
    assert set(ORGANISATION_ARRIVAL_ATTRIBUTES) == {"clearance", "org_unit"}
    for mapper in mappers:
        assert mapper["identityProviderMapper"] == "hardcoded-attribute-idp-mapper"
        assert mapper["identityProviderAlias"] == "org"
        # Applied when the person first arrives, never again: an administrator's grant stays.
        assert mapper["config"]["syncMode"] == "IMPORT"
    assert not any(m["config"]["attribute"] in ("roles", "receivable_handling_codes")
                   for m in mappers)  # fmt: skip


def test_the_addresses_the_organisation_registers_follow_the_identity_address() -> None:
    from harness.realm import organisation_redirect_uris

    config = OspreyConfig.model_validate(_ORGANISATION)
    assert organisation_redirect_uris(config) == (
        "https://id.osprey.example.internal/realms/osprey/broker/org/endpoint",
        "https://id.osprey.example.internal/realms/osprey/broker/org/endpoint/logout_response",
    )


def test_a_refused_arrivals_record_carries_the_organisations_id_not_the_accounts_name() -> None:
    """ADR-112 Amendment 3 (b): the brokered username — what Keycloak records of a refused first
    sign-in, measured on 26.0 — is "<preferred_username> <sub>"; the new account's own username is
    `preferred_username` alone, as before the mapper. Both are read every sign-in from the token."""
    from harness.realm import organisation_provider_mappers

    templates = {m["config"]["target"]: m["config"]["template"]
                 for m in organisation_provider_mappers("org")
                 if m["identityProviderMapper"] == "oidc-username-idp-mapper"}  # fmt: skip
    assert templates == {"BROKER_USERNAME": "${CLAIM.preferred_username} ${CLAIM.sub}",
                         "LOCAL": "${CLAIM.preferred_username}"}  # fmt: skip
