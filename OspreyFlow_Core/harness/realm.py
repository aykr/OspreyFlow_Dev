"""The identity-provider realm, rendered from `osprey.yaml`'s governance section.

`05_DEPLOYMENT.md` §2.1.1 states what a rendered realm must carry and why each item is written down:
every one of them fails **silently** when missing. This module produces that realm as a Keycloak
realm-import document, plus the client secret that must never be in the repository.

## What is in here and what is deliberately not

**In:** the Conduit's confidential client; the impersonation grant it exchanges with; a **separate**
view-users grant for the pre-check; protocol mappers for the four custom claims a `Principal` is
built from; `unmanagedAttributePolicy: ADMIN_EDIT`; a disposable verify-only subject; a deliberately
disabled subject; an unprivileged client that holds neither grant; and, since `06_DECISIONS.md`
ADR-050, the Glass's own **public** client (authorization code with PKCE, no secret) carrying an
audience mapper that names the Conduit as its token's audience, plus an optional disposable
demo-analyst subject rendered only when `apply --demo-analyst` asks for one.

**Not in:** the client secret, and — the same reasoning, ADR-050's objection 3's resolution — the
demo-analyst's password. `05_DEPLOYMENT.md` §2.5 — "It never sees a secret. Credentials are
entered as references" — and §7, "Secrets from the environment or a secret manager, never in
`osprey.yaml`, never in an image". `generate_client_secret()` mints one at apply time and
`harness/apply.py` writes it into the deployment's own environment file, which is generated output
and gitignored. The realm document references the client and the demo-analyst subject by id; the
secret and the password travel beside the document, never inside it — the demo-analyst is rendered
with no `credentials` block, exactly like `VERIFY_SUBJECT`/`REVOKED_SUBJECT` below, and
`harness/keycloak_admin.py` sets its password after import the same way it sets the client secret.

## Why the two verify subjects are in a *dev* realm and what that means

`06_DECISIONS.md` ADR-043's amendment requires a three-sided verify, and two of its three sides need
subjects that exist: one enabled and disposable, one disabled. They are rendered for `local-lite`
and `small` — profiles whose whole purpose is a machine you own — and a `cluster` realm is not
rendered by this module at all. A production realm is the operator's, and these subjects have no
place in it. The optional demo-analyst subject (below) is rendered for the same two profiles and
for the same reason, and is a **separate** subject from `VERIFY_SUBJECT` — ADR-050's objection 4:
reusing the verify subject for interactive sign-in would mean any change to its clearance or
handling codes for a demonstration silently changes what the three-sided verify itself asserts.
"""

from __future__ import annotations

import secrets
from typing import Any

from harness import page_addresses
from schemas.deployment import OspreyConfig

#: The Conduit's own confidential client.
CONDUIT_CLIENT_ID = "osprey-conduit"
#: Holds neither grant. Verify assertion 2 is that Keycloak refuses it — the one refusal the realm
#: actually enforces (ADR-043's amendment; measured, not assumed).
UNPRIVILEGED_CLIENT_ID = "osprey-unprivileged"
#: Enabled. Verify assertion 1 exchanges for this one.
VERIFY_SUBJECT = "osprey-verify-probe"
#: Disabled. Verify assertion 3 is that the Conduit's own pre-check refuses it — the realm will not.
REVOKED_SUBJECT = "osprey-verify-revoked"

#: `06_DECISIONS.md` ADR-050 — the Glass, registered as a **public** client (no secret in the
#: browser): authorization code with PKCE, `standardFlowEnabled`, an exact redirect URI and
#: post-logout URI derived from `osprey.yaml`'s `network.public_origin`, no wildcards
#: (objection 2's resolution), and an audience mapper naming `CONDUIT_CLIENT_ID` so the Conduit's
#: own unconditional-when-configured `verify_aud` refuses a token minted for anything else
#: (objection 1's resolution).
GLASS_CLIENT_ID = "osprey-glass"

#: `06_DECISIONS.md` ADR-050 objection 3/4's resolution — a disposable analyst subject that can
#: actually sign in interactively, rendered only when `apply --demo-analyst` asks for one. Distinct
#: from `VERIFY_SUBJECT`: reusing that subject would let a demonstration's own clearance/handling
#: tweaks silently change what the three-sided verify asserts.
DEMO_ANALYST_SUBJECT = "osprey-demo-analyst"

#: Clients a deployment once registered that nothing uses any more. Keycloak keeps its realm across
#: restarts (ADR-114 Amendment 5), so `register_sign_in` removes them: `osprey-launcher` was the
#: launcher's (ADR-051), removed with the launcher in stage B2d; `osprey-harness` was the guided
#: set-up's and the Admin console's (ADR-051), removed with them in 0.7.5 (the owner's ruling R12).
RETIRED_CLIENT_IDS = ("osprey-launcher", "osprey-harness")

#: The harness's own port — where `python -m harness` served the setup screens and, in console
#: mode, `/admin` (`05_DEPLOYMENT.md` §2 and §2.5), both removed in 0.7.5 (R12) with their sign-in
#: client; kept so a test can hold that the runbook no longer names it. Not 7000: that is macOS's
#: own AirPlay Receiver, on by default, and the console then exited at start-up (found on a Mac).
HARNESS_PORT = 7100

#: The role that opens the Admin console, and the Conduit's admin routes. One definition:
#: `harness/webapp_auth.py` imports it and `services/api/app.py` names the same string, a test
#: holds the three equal (a rename in one would otherwise admit and refuse the same person).
ADMIN_ROLE = "osprey-admin"

#: ADR-051 — a second disposable demo subject holding `ADMIN_ROLE` and nothing else, so the
#: analyst account stays unprivileged. Rendered only with `demo_analyst=True`, beside the analyst.
DEMO_ADMIN_SUBJECT = "osprey-demo-admin"

#: ADR-113 decision 8: the four demo personas are distinct, so each seat shows exactly its own
#: rail — the data engineer's (pipelines, rules, schedules) and the reports viewer's (figures,
#: published packs and dashboards, no graph). Rendered only with `demo_analyst=True`.
DEMO_ENGINEER_SUBJECT = "osprey-demo-engineer"
DEMO_REPORT_VIEWER_SUBJECT = "osprey-demo-report-viewer"

#: Granted to the Conduit's service account *after* import, by `harness/keycloak_admin.py`: a realm
#: import cannot express a service-account role mapping onto `realm-management` without ids that do
#: not exist until the import has run.
#:
#: **Kept out of the rendered document.** It was briefly written into the realm JSON as a note, and
#: Keycloak's import refuses any field it does not recognise — `Unrecognized field
#: "ospreyRequiredServiceAccountRoles"` — so the whole realm failed to import and Keycloak never
#: became healthy. A realm document carries only what Keycloak defines; anything this harness needs
#: to remember lives here.
REQUIRED_SERVICE_ACCOUNT_ROLES = ("impersonation", "view-users", "manage-users", "manage-clients")

#: Keycloak 26 discards unrecognised user attributes by default and reports nothing — the write
#: succeeds, the attribute is stored nowhere, and the token arrives without it, so a realm that
#: looks correct produces principals with no clearance (`05_DEPLOYMENT.md` §2.1.1).
#:
#: **`ADMIN_EDIT`, never `ENABLED`** (X1, measured 6 December 2026 on Keycloak 26.0.8). Both keep
#: the attributes; `ENABLED` also lets each person edit their own through the Account Console's REST
#: API, and a person invited through Admin › People wrote `roles: osprey-admin` and `clearance:
#: SECRET` for themselves (204) and their next token carried both. `ADMIN_EDIT` keeps them, shows
#: them to administrators alone, and lets only administrators change them
#: (`tests/harness/test_account_console_attributes.py`).
#:
#: **Set after import, not in the realm document.** It belongs to the *user profile* configuration
#: (`/admin/realms/{realm}/users/profile`), not to `RealmRepresentation`; putting it in the realm
#: JSON makes the whole import fail with `Unrecognized field "unmanagedAttributePolicy"` and
#: Keycloak never becomes healthy. Found running the golden path — twice, once for this field and
#: once for a note-to-self left in the same document.
UNMANAGED_ATTRIBUTE_POLICY = "ADMIN_EDIT"

#: The sign-in page's look (`harness/keycloak_theme.py` renders the theme these name). Held here,
#: not imported from there: that module imports the renderer, and this one must not.
LOGIN_THEME_NAME = "osprey"
#: The product's own name: the realm's display name when the deployment names no service.
REALM_DISPLAY_NAME = "OspreyFlow"


def realm_display_name(config: OspreyConfig, themes_name: str | None = None) -> str:
    """The realm's display name (FC17 part 3; R102: the service name is "used for every name a
    person sees", and Keycloak names the realm's display name in its emails and the sign-in page's
    title): the name *Admin › Themes* keeps, when given, else the deployment's
    `appearance.service_name`, else the product's own."""
    return themes_name or config.appearance.service_name or REALM_DISPLAY_NAME


#: The claims `services/api/auth.py` builds a `Principal` from. A mapper is rendered for each:
#: without one, an exchanged token verifies as a token and then fails as a principal, and the error
#: names a missing claim rather than a missing mapper.
PRINCIPAL_CLAIMS: tuple[tuple[str, bool], ...] = (
    ("clearance", False),
    ("org_unit", False),
    ("receivable_handling_codes", True),
    ("roles", True),
)

#: The verify subject's roles (C2, R101: the Analyst's, and `edit_pipelines`, since the seed
#: makes its case's dataset first), named once so the seed's test stand-in holds what the realm
#: gives (`tests/harness/test_seed_case_names_a_dataset.py`).
SUBJECT_ROLES: tuple[str, ...] = ("analyst", "right:edit_pipelines")

_SUBJECT_ATTRIBUTES = {
    "clearance": ["OFFICIAL"],
    "org_unit": ["verify"],
    "receivable_handling_codes": ["R"],
    # C2 (R101): the seed makes its case's dataset first, which is Load data's right alone, so the
    # verify subject holds `edit_pipelines` beside the Analyst's role.
    "roles": list(SUBJECT_ROLES),
}

#: `06_DECISIONS.md` ADR-050 objection 4's own reasoning, applied literally: the demo analyst is a
#: separate subject *because* its clearance/handling codes must be free to differ from
#: `_SUBJECT_ATTRIBUTES`'s verify-scoped values without touching what the three-sided verify
#: asserts. `receivable_handling_codes: ["R"]` above cannot see anything in either seed fixture —
#: measured directly, running the real exit test end to end: `scripts/seed_hmp_fixture.py` and
#: `scripts/seed_fixture_corp.py` both write `handling_code="P"`, so a subject that can only receive
#: `"R"` opens the seeded investigation to an empty working set, indistinguishable from a broken
#: sign-in unless someone reads the access-control filter's own reasoning for why it is doing
#: exactly what rule 3 asks of it. `clearance: OFFICIAL` is deliberately kept (not raised to
#: `SECRET`): `fixture_corp.py`'s own single `SECRET` shortcut node stays correctly invisible to
#: this subject, which is the access-control floor demonstrating itself rather than a gap.
#:
#: **`org_unit` stays `"verify"`, and this is not a copy-paste leftover.** Also measured directly:
#: changing it to anything else made the seeded investigation itself invisible — a 403 on the
#: delta WebSocket handshake and a 404 on every investigation-scoped route, both from
#: `services/api/investigations.py`'s own `principal.org_unit == investigation.owning_unit`
#: boundary. `harness/apply.py`'s `create_investigation` creates the seeded investigation by
#: exchanging for `VERIFY_SUBJECT` — `owning_unit` becomes `VERIFY_SUBJECT`'s own `org_unit`, so any
#: principal that is to see that investigation must share it. Handling codes gate *content* within
#: an investigation the principal can already open; `org_unit` gates whether the investigation
#: exists for them at all, and the two are not interchangeable.
#: **The three Studio roles joined `analyst` on 27 September 2026 (owner ruling R6).** Without
#: them this subject could not perform the flow that ruling describes at all: `GET
#: /v1/ingest/source-files` needs `source_author`, publish needs `source_approver`, and running a
#: recipe needs `loader`, so a demonstration of "the analyst picks a file from the ingest folder
#: and maps it" 403'd at the first step. Found building R6's own over-the-wire coverage, not by
#: reading — the route was built, and the deployment's only sign-in-able subject could not call it.
#:
#: **One subject holding author *and* approver is deliberate here and permitted by the spec.**
#: `09_INGEST_STUDIO.md` §8 states it directly — "a principal may hold more than one role; nothing
#: here implies exclusivity" — and no route anywhere enforces that an approver is not the author;
#: the gate is the role, not the identity. In a real deployment those are normally two people, and
#: an operator provisions them that way through their own IdP. This is a **disposable demo
#: subject, created only when `--demo-analyst` is passed**, whose entire purpose is that one person
#: can walk the whole product in front of an audience.
_DEMO_ANALYST_ATTRIBUTES = {
    "clearance": ["OFFICIAL"],
    "org_unit": ["verify"],
    "receivable_handling_codes": ["P"],
    # ADR-113 decision 8: the Analyst role only — the Studio is the demo engineer's seat now.
    "roles": ["analyst"],
}

_DEMO_ENGINEER_ATTRIBUTES = {**_DEMO_ANALYST_ATTRIBUTES, "roles": ["data_engineer"]}
_DEMO_REPORT_VIEWER_ATTRIBUTES = {**_DEMO_ANALYST_ATTRIBUTES, "roles": ["reports_viewer"]}

#: Roles a demo account no longer receives, removed by `make register-sign-in`, which otherwise only
#: adds (so an administrator's changes in the Admin area survive a refresh). Each entry is a ruling.
WITHDRAWN_DEMO_ROLES: dict[str, list[str]] = {
    # ADR-113 decision 8: the demo analyst's Data Engineer role.
    DEMO_ANALYST_SUBJECT: ["data_engineer"],
}


#: **The demo admin also holds every role the demo analyst holds** (owner ruling of 29 September
#: 2026, superseding the first one the same day, which kept it to `osprey-admin` alone): one
#: disposable login that can open the Glass and the Ingest Studio as well as the Admin console. The
#: Conduit still enforces each role itself (ADR-050); this changes what this one demo account holds,
#: not what any role permits. The clearance and handling attributes match the analyst's so the
#: seeded investigation is visible to it.
_DEMO_ADMIN_ATTRIBUTES = {
    **_DEMO_ANALYST_ATTRIBUTES,
    # Written out since ADR-113 slimmed the analyst: the admin keeps the Analyst and Data Engineer
    # roles it held, so one login still opens every surface.
    # 0.7.5 batch 4 (the owner's brief of 2 December 2026; ADR-051 Amendment 6): and Rule
    # author, so the demo has someone who may write a rule. The admin is already every demo case's
    # Author, the rules editor's case level; the analyst stays Analyst only (ADR-113 decision 8).
    # ADR-145 Amendment 25 (the owner's ruling R126, M2(b)): and Manage the organisation, as a
    # single grant, as the installer's first administrator holds it, so the demo can add and remove
    # a unit.
    "roles": [ADMIN_ROLE, "analyst", "data_engineer", "rule_author", "right:manage_organisation"],
}


def generate_client_secret() -> str:
    """A fresh secret per apply. Never derived from anything in the repository, never written into
    the realm document, never logged."""
    return secrets.token_urlsafe(32)


def _claim_mappers() -> list[dict[str, Any]]:
    return [
        {
            "name": claim,
            "protocol": "openid-connect",
            "protocolMapper": "oidc-usermodel-attribute-mapper",
            "config": {
                "user.attribute": claim,
                "claim.name": claim,
                "jsonType.label": "String",
                "multivalued": "true" if multivalued else "false",
                "access.token.claim": "true",
                "id.token.claim": "true",
            },
        }
        for claim, multivalued in PRINCIPAL_CLAIMS
    ]


def _audience_mapper() -> dict[str, Any]:
    """`06_DECISIONS.md` ADR-050 objection 1's resolution: without this, a token this mapper is
    attached to carries no `aud` claim naming the Conduit at all, and the Conduit's own
    `verify_aud` — unconditional whenever `OIDC_AUDIENCE` is configured, which every rendered
    deployment now does (`harness/render.py`'s `_render_env`) — refuses it, real sign-in or not.

    **A custom string audience, not `included.client.audience`.** The first version of this mapper
    used `included.client.audience` (naming the Conduit *as another client*) and attached it only to
    the Glass — measured directly against a real Keycloak: `harness/apply.py`'s own seed step then
    failed with `token rejected: Token is missing the "aud" claim`, because the Conduit's **own**
    client-credentials and token-exchange grants (used by the seed, and by
    `create_investigation`/`grant_service_account_roles`) carry no such mapper on the Conduit's own
    client, and every one of those tokens is presented to the Conduit exactly like the Glass's.
    This mapper is attached to *every* client whose tokens the Conduit must accept — the
    Conduit's own and the Glass's — with a plain literal audience string, not a client-to-client
    reference, which needs no self-reference special case for the Conduit's own client to name
    itself.
    """
    return {
        "name": "audience-conduit",
        "protocol": "openid-connect",
        "protocolMapper": "oidc-audience-mapper",
        "config": {
            "included.custom.audience": CONDUIT_CLIENT_ID,
            "access.token.claim": "true",
            "id.token.claim": "false",
        },
    }


def _glass_client(config: OspreyConfig) -> dict[str, Any]:
    """The Glass's public client — `06_DECISIONS.md` ADR-050's Decision section: "OIDC authorization
    code with PKCE… the Glass registered as a public client — no secret in the browser." Redirect
    and post-logout URIs are **exact**, derived from `network.public_origin`, never a wildcard
    (objection 2's resolution): a loose redirect URI is how authorization codes get stolen, and
    `05_DEPLOYMENT.md` §2.1.1's own client-secret note applies here too — this client has none to
    leak, being public, but the redirect URI is the equivalent surface for a public client.

    **`post.logout.redirect.uris` is a client *attribute*, not the top-level
    `postLogoutRedirectUris` field a hand-written realm document reaches for by analogy with
    `redirectUris`.** Measured
    directly, not assumed: a real Keycloak 26 realm import of the first version of this function
    refused the whole import — `Unrecognized field "postLogoutRedirectUris" (class
    org.keycloak.representations.idm.ClientRepresentation)` — and the Conduit's own confidential
    client never became healthy, the same class of silent-until-run failure `05_DEPLOYMENT.md`
    §2.1.1 already names for `unmanagedAttributePolicy`. `ClientRepresentation` has no post-logout
    field at all; Keycloak stores it as `attributes["post.logout.redirect.uris"]`, alongside the
    PKCE attribute already here.
    """
    origin = page_addresses.client_origin(config)
    redirect_uri = f"{origin}/"
    return {
        "clientId": GLASS_CLIENT_ID,
        "enabled": True,
        "publicClient": True,
        "serviceAccountsEnabled": False,
        "standardFlowEnabled": True,
        "directAccessGrantsEnabled": False,
        "attributes": {
            "pkce.code.challenge.method": "S256",
            "post.logout.redirect.uris": origin,
            # ADR-050 Amendment 2 (build order step 28 (c)): ADR-050's "no refresh token", made
            # literal. Keycloak otherwise puts one in every code exchange's answer, which the
            # Glass never used: its renewal is the `prompt=none` round (Amendment 1), not a
            # refresh grant. An existing realm is given it by `register_sign_in.ensure_identity`.
            "use.refresh.tokens": "false",
        },
        "redirectUris": [redirect_uri],
        "webOrigins": [origin],
        "protocolMappers": [*_claim_mappers(), _audience_mapper()],
    }


def glass_client(config: OspreyConfig) -> dict[str, Any]:
    """The Glass's client as the realm renders it, for registration on a realm already running."""
    return _glass_client(config)


#: ADR-111 Amendment 2: Superset's sign-in client.
SUPERSET_CLIENT_ID = "osprey-superset"


def superset_client(origin: str) -> dict[str, Any]:
    """Superset signs people in through this realm (ADR-111 Amendment 2): a confidential client —
    its secret set at registration from the env file, never in the realm document — whose only
    redirect is Superset's own sign-in callback, carrying the principal claims (`roles` among them)
    so Superset maps OspreyFlow's roles onto its own."""
    origin = origin.rstrip("/")
    return {
        "clientId": SUPERSET_CLIENT_ID,
        "name": "Superset (reference dashboard)",
        "enabled": True,
        "protocol": "openid-connect",
        "publicClient": False,
        "standardFlowEnabled": True,
        "directAccessGrantsEnabled": False,
        "serviceAccountsEnabled": False,
        "redirectUris": [f"{origin}/oauth-authorized/keycloak"],
        "webOrigins": [origin],
        "attributes": {"post.logout.redirect.uris": f"{origin}/"},
        "protocolMappers": _claim_mappers(),
    }


#: ADR-152 decision 4 and ADR-050 Amendment 4: the page service's own client.
PAGES_CLIENT_ID = "osprey-pages"
#: The names `apps/pages` reads (`server/config.ts`) and `deployment.env` holds. Minted once by
#: `apply` (`harness/apply.py`), kept across a re-apply by `keep_existing_secrets`, set on this
#: client by `register_sign_in.ensure_identity`; never in the realm document.
PAGES_CLIENT_SECRET_KEY = "OSPREY_PAGES_CLIENT_SECRET"
PAGES_SESSION_SECRET_KEY = "OSPREY_PAGES_SESSION_SECRET"
#: Where Keycloak sends the page service its back-channel logout token: the service's own route
#: (`BACKCHANNEL_LOGOUT_PATH` in `apps/pages/server/oidc.ts`; `test_realm_pages_client` pins both).
PAGES_BACKCHANNEL_LOGOUT_PATH = "/session/back-channel-logout"


def pages_backchannel_logout_url() -> str:
    """The address Keycloak posts its logout token to: **the page service's own, on the
    deployment's internal network** (its compose service name, the chart's Service of the same name,
    and the port it listens on, plain HTTP), never the public origin. Keycloak makes this call from
    its own container, server to server; the `osprey` network has no route out and its proxy
    answers there only to `id.<host>`, so the public name resolves to nothing Keycloak can reach
    (round 3 of PL9b).

    Reaching the route inside the network adds no trust: it takes only the provider's logout
    token, verified in full (signature against the provider's keys, issuer, audience, the logout
    event, no nonce, `sid` or `sub`, age, replay), and refuses anything else in plain words with
    nothing ended."""
    from harness import pages_service

    return (
        f"http://{pages_service.SERVICE}:{pages_service.PAGES_PORT}{PAGES_BACKCHANNEL_LOGOUT_PATH}"
    )


def pages_client(config: OspreyConfig) -> dict[str, Any]:
    """The page service signs people in on the server as a **confidential** client
    (`06_DECISIONS.md` ADR-152 decision 4, ADR-050 Amendment 4): authorisation code with PKCE
    (S256), the standard flow and no other, the client secret sent at the token endpoint (set after
    registration from `deployment.env`, never in this document), and a refresh token kept on the
    server, which the Glass's own client does not have (`use.refresh.tokens` is on here alone).

    Its one redirect is exact: `<origin>/session/callback`, the deployment's own origin. Sign-out
    ends the person's session at the provider too (slice PL9b): the one registered return address
    is `<origin>/` (matched exactly), from the one public origin the redirect above is: both are
    the browser's. The provider's own logout reaches the service at its address on the internal
    network (`pages_backchannel_logout_url`: Keycloak calls it from its own container) with a
    logout token that names the session (`sid`). Front-channel logout is off: it is named for
    Entra ID only (ADR-152 decision 4), which is a later part's. The same
    claim mappers as the Glass's client, and the **audience mapper for the Conduit**:
    `_audience_mapper`'s own docstring says every client whose tokens the Conduit accepts needs it,
    and the service forwards this client's access token as the person's bearer.

    Deliberately **not** in `render_realm`: the realm every deployment imports is mounted into
    Keycloak's container, so a new client there would change a file an existing deployment holds
    and restart its identity provider. It is registered through the admin API instead
    (`register_sign_in.ensure_identity`), as Superset's is, when `deployment.env` holds its
    secret.

    **The origin is `harness.page_addresses`'s**: `derive`'s `public_origin` where the page service
    is on (the string the service builds its callback from and sends the provider, matched
    exactly), and `page_addresses.client_origin` where it is off (the origin as written, as it was
    before PL7f), so with the service on the two can never differ (PL7f round 2: a default port
    written, or a different letter case, would have registered an address the service never
    sends) and with it off nothing changes (round 4)."""
    derived = page_addresses.derive(config)
    origin = (
        derived.public_origin
        if isinstance(derived, page_addresses.PageAddresses)
        else page_addresses.client_origin(config)
    )
    return {
        "clientId": PAGES_CLIENT_ID,
        "name": "Pages (server-rendered tree)",
        "enabled": True,
        "protocol": "openid-connect",
        "clientAuthenticatorType": "client-secret",
        "publicClient": False,
        "standardFlowEnabled": True,
        "implicitFlowEnabled": False,
        "directAccessGrantsEnabled": False,
        "serviceAccountsEnabled": False,
        "redirectUris": [f"{origin}/session/callback"],
        "webOrigins": [origin],
        "frontchannelLogout": False,
        "attributes": {
            "pkce.code.challenge.method": "S256",
            "post.logout.redirect.uris": f"{origin}/",
            "use.refresh.tokens": "true",
            "backchannel.logout.url": pages_backchannel_logout_url(),
            "backchannel.logout.session.required": "true",
            "backchannel.logout.revoke.offline.tokens": "false",
        },
        "protocolMappers": [*_claim_mappers(), _audience_mapper()],
    }


def sign_in_rules(config: OspreyConfig) -> dict[str, Any]:
    """The realm's sign-in rules (ADR-115 decisions 5 and 6), which the sign-in page's words name.
    Measured on Keycloak 26.0.8: four wrong passwords then the right one sign in; five wrong then
    the right one is refused, the account locked for exactly 900 seconds (attempts under a second
    apart trip Keycloak's own quick-login lock of 60 seconds as well); a reset asked for with no
    mail server ends on Keycloak's error page, so reset is offered only where mail can carry the
    link."""
    return {
        "bruteForceProtected": True,
        "failureFactor": 5,
        "waitIncrementSeconds": 900,
        "maxFailureWaitSeconds": 900,
        "permanentLockout": False,
        "actionTokenGeneratedByUserLifespan": 1800,
        "resetPasswordAllowed": config.mail is not None,
    }


def session_lifetime_rules(config: OspreyConfig) -> dict[str, Any]:
    """The identity provider's own session lifetimes, from `governance.session_hours` (R261): the
    maximum and the idle limit of an SSO session, in seconds, so Keycloak's session lasts as long as
    the page service's (`apps/pages/server/sessionPolicy.ts`: no TTL may pass the provider's own
    session, and the provider's must not end first). **Empty at the default, 8**: nothing is
    written and Keycloak's own defaults stand, as they did before this setting (the realm document
    and every existing deployment are unchanged). A realm already imported is brought to it by
    `keycloak_admin.ensure_realm_session_lifetimes`, since an import runs once."""
    hours = config.governance.session_hours or 8
    if hours == 8:
        return {}
    return {"ssoSessionMaxLifespan": hours * 3600, "ssoSessionIdleTimeout": hours * 3600}


#: ADR-114 Amendment 33 decision 4 and the owner's answer 6: what a person arriving through the
#: organisation's identity provider is given, once, at their first sign-in — a clearance and a unit
#: no handling scheme knows, so they see nothing (an unrecognised clearance is default-deny,
#: `01_DOMAIN_MODEL.md` §2.2), and **no role and no handling code**. The Conduit refuses a token
#: without a clearance and a unit outright (`principal_auth`: "token is missing required claim"),
#: which would leave the person signed in to nothing at all rather than on Home with every place
#: dimmed (ADR-115 decision 7); these two values are what make them a signed-in person with no
#: access. Nothing is taken from the organisation's directory: an administrator grants roles,
#: clearance, unit and handling codes in the Admin area, and the mapper never runs again for that
#: person (`syncMode: IMPORT`), so the grant stays.
ORGANISATION_ARRIVAL_ATTRIBUTES: dict[str, str] = {
    "clearance": "unassigned",
    "org_unit": "unassigned",
}

#: The units a fresh install declares (R89; the conductor's ruling of 5 December 2026, 20:43): the
#: units its own accounts are given, the verify and demo subjects' (`_SUBJECT_ATTRIBUTES` and the
#: demo analyst's and engineer's) and the first administrator's (`harness.first_admin`), so each
#: opens its unit's data from the first start. Never the arrivals' unit
#: (`ORGANISATION_ARRIVAL_ATTRIBUTES`): a person arriving opens nothing until given a unit.
#: `tests/harness/test_starting_units_render.py` holds this to those accounts.
STARTING_UNITS: tuple[str, ...] = ("administration", "verify")

#: The realm every deployment's people sign in to (`harness.site.REALM`, held here too: that
#: module imports the renderer).
_REALM = "osprey"

#: ADR-114 Amendment 33, "Step 28 (e)": what Keycloak runs the first time a person arrives through
#: the organisation's provider, in place of its own *first broker login*. That one stops a person
#: whose email an OspreyFlow account already holds at its raw "Account already exists" page, which
#: offers to join the two. This one makes a new account when the email is not held, and otherwise
#: refuses, in OspreyFlow's words (`ACCOUNT_EXISTS_MESSAGE`, in the login theme). It never joins
#: accounts by email, and the provider's email is not trusted (`trustEmail: false`): joining by
#: email hands the OspreyFlow account to whoever the organisation's directory gives that address.
ORGANISATION_FIRST_SIGN_IN_FLOW = "osprey organisation first sign-in"
#: The login theme's message key for the refusal (`harness/keycloak_theme.py`).
ACCOUNT_EXISTS_MESSAGE = "ospreyAccountExistsMessage"
#: ADR-114 Amendment 33, "Step 33": the first sign-in a deployment that opted in to joining by email
#: runs instead (`governance.organisation_provider.trust_email`, off by default) — a person whose
#: email an account holds is joined to that account, automatically. Made only while the setting is
#: on, and removed when it is turned off.
#: (Measured on Keycloak 26.0: a flow's alias may not hold `,`, `(`, `:` or `;` — refused, 400.)
ORGANISATION_JOIN_BY_EMAIL_FLOW = "osprey organisation first sign-in joined by email"


def organisation_first_sign_in_flow() -> dict[str, Any]:
    """The flow, as `keycloak_admin.ensure_first_sign_in_flow` makes it: each step's authenticator
    or sub-flow, its requirement and its settings. Keycloak ignores the ALTERNATIVE steps of a level
    that holds a REQUIRED one, so the choice sits in a sub-flow of its own, as in Keycloak's flow;
    *Deny Access* may only be REQUIRED, so it sits in a sub-flow too.

    - *Review Profile*, as Keycloak's own flow has it: asks only for what the provider did not give.
    - *Create User If Unique*: a new account, joined to the organisation, unless the email (or the
      user name) is already held — then it steps aside.
    - *Deny Access*, with the theme's words: nothing is made and nothing joined."""
    return {
        "alias": ORGANISATION_FIRST_SIGN_IN_FLOW,
        "description": "OspreyFlow: a person's first sign-in through the organisation's provider. "
        "A new account unless the email is already held; then refused, in words. Never joins "
        "accounts by email.",
        "steps": [
            {
                "provider": "idp-review-profile",
                "requirement": "REQUIRED",
                "config": {
                    "alias": "osprey organisation review profile",
                    "config": {"update.profile.on.first.login": "missing"},
                },
            },
            {
                "flow": "osprey organisation new account",
                "requirement": "REQUIRED",
                "steps": [
                    {"provider": "idp-create-user-if-unique", "requirement": "ALTERNATIVE"},
                    {
                        "flow": "osprey organisation account exists",
                        "requirement": "ALTERNATIVE",
                        "steps": [
                            {
                                "provider": "deny-access-authenticator",
                                "requirement": "REQUIRED",
                                "config": {
                                    "alias": "osprey organisation account exists",
                                    "config": {"denyErrorMessage": ACCOUNT_EXISTS_MESSAGE},
                                },
                            }
                        ],
                    },
                ],
            },
        ],
    }


def organisation_join_by_email_flow() -> dict[str, Any]:
    """The opt-in's flow (`ORGANISATION_JOIN_BY_EMAIL_FLOW`), as Keycloak 26's own "automatically
    link existing first login" flow has it: *Create User If Unique*, and when the email is held,
    *Automatically Set Existing User*, as alternatives in a sub-flow of their own.

    *Review Profile* is **off**, not *missing*: with it on, a person whose provider gave no email
    would be asked to type one, and the account holding what they typed would be joined to them.
    With it off only the provider's own address is ever compared. (A person the provider gave no
    email gets a new account with none, and Keycloak's own profile check asks for one at sign-in,
    where an address another account holds is refused.)"""
    return {
        "alias": ORGANISATION_JOIN_BY_EMAIL_FLOW,
        "description": "OspreyFlow: a person's first sign-in through the organisation's provider, "
        "on a deployment that trusts the organisation's email (trust_email). A new account, or the "
        "account holding the same email, joined automatically.",
        "steps": [
            {
                "provider": "idp-review-profile",
                "requirement": "REQUIRED",
                "config": {
                    "alias": "osprey organisation join review profile",
                    "config": {"update.profile.on.first.login": "off"},
                },
            },
            {
                "flow": "osprey organisation join by email",
                "requirement": "REQUIRED",
                "steps": [
                    {"provider": "idp-create-user-if-unique", "requirement": "ALTERNATIVE"},
                    {"provider": "idp-auto-link", "requirement": "ALTERNATIVE"},
                ],
            },
        ],
    }


def organisation_sign_in_flows(config: OspreyConfig) -> tuple[dict[str, Any], str | None]:
    """The first-sign-in flow the provider names, by the deployment's setting, and the alias of the
    flow the other setting would use when it must not be left in the realm (the join flow, while
    joining by email is off) — None when the other may stay (the refusal, harmless while unused)."""
    provider = config.governance.organisation_provider
    if provider is not None and provider.trust_email:
        return organisation_join_by_email_flow(), None
    return organisation_first_sign_in_flow(), ORGANISATION_JOIN_BY_EMAIL_FLOW


def organisation_redirect_uris(
    config: OspreyConfig, *, realm_name: str = _REALM
) -> tuple[str, str]:
    """What the organisation registers for OspreyFlow's application (Amendment 33 decision 4): the
    redirect URI Keycloak sends to the organisation's provider, and the post-logout redirect URI,
    both at the deployment's identity address (`id.<host>`). Measured against Keycloak 26.0 in
    `tests/harness/test_organisation_sign_in.py`."""
    identity = page_addresses.broker_identity(config)
    alias = config.governance.organisation_sign_in or ""
    endpoint = f"{identity}/realms/{realm_name}/broker/{alias}/endpoint"
    return endpoint, f"{endpoint}/logout_response"


def organisation_provider(config: OspreyConfig) -> dict[str, Any] | None:
    """The organisation's identity provider as Keycloak's admin API takes it (Amendment 33 decision
    4): OpenID Connect, PKCE (S256), the client authenticated by a secret posted in the form, the
    person's account imported once (`syncMode: IMPORT`), the organisation's email not trusted as
    verified, and a first sign-in that never joins accounts by email
    (`ORGANISATION_FIRST_SIGN_IN_FLOW`, which must exist before the provider names it).
    **No secret and no endpoints:** `harness/keycloak_admin.py`'s
    `ensure_identity_provider` reads the endpoints from the provider's own discovery document —
    Keycloak fetches it, through its truststore (`network.tls.ca`) — and sets the client secret
    from the deployment's settings. None without `governance.organisation_provider`.

    Not in the realm import (`render_realm`): an import is read only on Keycloak's first start, and
    the endpoints are not known until the discovery document is read. `ospreyflow install` and
    `ospreyflow repair-sign-in` register it through the admin API instead, each time.

    **Joining by email** (ADR-114 Amendment 33, "Step 33"): with `trust_email` on, the provider
    trusts the organisation's email and names `ORGANISATION_JOIN_BY_EMAIL_FLOW`; off (the default),
    neither — step 28 (e)'s refusal."""
    governance = config.governance
    provider = governance.organisation_provider
    if provider is None or not governance.organisation_sign_in:
        return None
    return {
        "alias": governance.organisation_sign_in,
        "displayName": provider.label,
        "providerId": "oidc",
        "enabled": True,
        "trustEmail": provider.trust_email,
        "storeToken": False,
        "addReadTokenRoleOnCreate": False,
        "linkOnly": False,
        "firstBrokerLoginFlowAlias": (
            ORGANISATION_JOIN_BY_EMAIL_FLOW
            if provider.trust_email
            else ORGANISATION_FIRST_SIGN_IN_FLOW
        ),
        "config": {
            "clientId": provider.client_id,
            "clientAuthMethod": "client_secret_post",
            "issuer": provider.issuer,
            "pkceEnabled": "true",
            "pkceMethod": "S256",
            "syncMode": "IMPORT",
            "defaultScope": "openid profile email",
            "validateSignature": "true",
            "useJwksUrl": "true",
        },
    }


#: ADR-112 Amendment 3 (b): Keycloak's record of a first sign-in through the organisation that
#: the flow refused (step 28 (e)'s *Deny Access*), kept by the realm's events for
#: `ARRIVAL_EVENTS_SECONDS` and read by Admin -> People to offer the join. Measured on Keycloak
#: 26.0: its `identity_provider_identity` is the brokered username and nothing else names the
#: person, so the provider's username-template mapper below puts their id there too.
ARRIVAL_EVENT = "IDENTITY_PROVIDER_FIRST_LOGIN_ERROR"
#: Seven days: long enough for an administrator to act on a refusal, short enough that the record
#: of who tried to sign in (with their address) is not kept beyond its use.
ARRIVAL_EVENTS_SECONDS = 7 * 24 * 3600


def organisation_provider_mappers(alias: str) -> list[dict[str, Any]]:
    """`ORGANISATION_ARRIVAL_ATTRIBUTES`, as Keycloak's hardcoded-attribute mappers on the
    provider, applied once, when the person first arrives; and two username-template mappers
    (ADR-112 Amendment 3 (b)): the brokered username becomes "<preferred_username> <sub>", so a
    refused arrival's record carries the organisation's id for them — what a join is made with —
    while the new account's own username stays `preferred_username`, as before."""
    return [
        *(
            {
                "name": f"osprey-arrival-{attribute.replace('_', '-')}",
                "identityProviderAlias": alias,
                "identityProviderMapper": "hardcoded-attribute-idp-mapper",
                "config": {"attribute": attribute, "attribute.value": value, "syncMode": "IMPORT"},
            }
            for attribute, value in ORGANISATION_ARRIVAL_ATTRIBUTES.items()
        ),
        {
            "name": "osprey-arrival-identity",
            "identityProviderAlias": alias,
            "identityProviderMapper": "oidc-username-idp-mapper",
            "config": {"template": "${CLAIM.preferred_username} ${CLAIM.sub}",
                       "target": "BROKER_USERNAME", "syncMode": "IMPORT"},
        },
        {
            "name": "osprey-arrival-username",
            "identityProviderAlias": alias,
            "identityProviderMapper": "oidc-username-idp-mapper",
            "config": {"template": "${CLAIM.preferred_username}", "target": "LOCAL",
                       "syncMode": "IMPORT"},
        },
    ]  # fmt: skip


def render_realm(
    config: OspreyConfig, *, realm_name: str = "osprey", demo_analyst: bool = False
) -> dict[str, Any]:
    """The realm-import document. Pure — no secret and no password is in it, so this is safe to
    write into generated output and to diff.

    `demo_analyst`: `06_DECISIONS.md` ADR-050 objection 3/4's resolution — `harness/apply.py`'s
    `--demo-analyst` flag. Off by default, so a plain `apply` renders exactly the realm it did
    before this subject existed.
    """
    users = [
        {
            "username": VERIFY_SUBJECT,
            "enabled": True,
            "attributes": dict(_SUBJECT_ATTRIBUTES),
        },
        {
            # Disabled on purpose. The realm will still mint a token for this subject on
            # request — that is the finding ADR-043's amendment records — so the Conduit's own
            # pre-check is what must refuse it, and this subject is how the deploy proves it.
            "username": REVOKED_SUBJECT,
            "enabled": False,
            "attributes": dict(_SUBJECT_ATTRIBUTES),
        },
    ]
    if demo_analyst:
        users.append(
            {
                # No `credentials` block — see the module docstring's "Not in" paragraph.
                # `harness/keycloak_admin.py` sets the password after import, the same way it sets
                # the client secret.
                "username": DEMO_ANALYST_SUBJECT,
                "enabled": True,
                "attributes": dict(_DEMO_ANALYST_ATTRIBUTES),
                # Without these, Keycloak's own default `VERIFY_PROFILE` required action stops the
                # exit test's first interactive sign-in with an "Update Account Information" form —
                # measured directly, not assumed, running the real exit test end to end: a subject
                # created without a mapped email/name is exactly what a fresh admin-API user looks
                # like, and Keycloak's own new-user default demands them before issuing a token.
                # `.invalid` is the RFC 2606-reserved TLD for exactly this — guaranteed never a
                # real, deliverable domain.
                "email": "osprey-demo-analyst@ospreyflow.invalid",
                "emailVerified": True,
                "firstName": "Demo",
                "lastName": "Analyst",
            }
        )
        for username, attributes, last in (
            (DEMO_ENGINEER_SUBJECT, _DEMO_ENGINEER_ATTRIBUTES, "Engineer"),
            (DEMO_REPORT_VIEWER_SUBJECT, _DEMO_REPORT_VIEWER_ATTRIBUTES, "Report Viewer"),
        ):
            users.append(
                {
                    "username": username,
                    "enabled": True,
                    "attributes": dict(attributes),
                    "email": f"{username}@ospreyflow.invalid",
                    "emailVerified": True,
                    "firstName": "Demo",
                    "lastName": last,
                }
            )
        users.append(
            {
                "username": DEMO_ADMIN_SUBJECT,
                "enabled": True,
                "attributes": dict(_DEMO_ADMIN_ATTRIBUTES),
                "email": "osprey-demo-admin@ospreyflow.invalid",
                "emailVerified": True,
                "firstName": "Demo",
                "lastName": "Admin",
            }
        )
    return {
        "realm": realm_name,
        "displayName": realm_display_name(config),
        "loginTheme": LOGIN_THEME_NAME,
        "enabled": True,
        **sign_in_rules(config),
        **session_lifetime_rules(config),
        "clients": [
            {
                "clientId": CONDUIT_CLIENT_ID,
                "enabled": True,
                "publicClient": False,
                "serviceAccountsEnabled": True,
                "standardFlowEnabled": False,
                # The audience mapper here (not only on the Glass client) is what
                # `_audience_mapper`'s own docstring explains: the Conduit's own client-credentials
                # and token-exchange grants are checked by exactly the same `verify_aud`, and a
                # token missing it is refused regardless of which client minted it.
                "protocolMappers": [*_claim_mappers(), _audience_mapper()],
            },
            {
                "clientId": UNPRIVILEGED_CLIENT_ID,
                "enabled": True,
                "publicClient": False,
                "serviceAccountsEnabled": True,
                "standardFlowEnabled": False,
            },
            _glass_client(config),
        ],
        "users": users,
    }


def render_realm_json(
    config: OspreyConfig, *, realm_name: str = "osprey", demo_analyst: bool = False
) -> str:
    import json

    return (
        json.dumps(
            render_realm(config, realm_name=realm_name, demo_analyst=demo_analyst),
            indent=2,
            sort_keys=True,
        )
        + "\n"
    )
