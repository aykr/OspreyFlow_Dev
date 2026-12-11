"""Add the launcher's sign-in to a Keycloak that is already running.

`06_DECISIONS.md` ADR-051. A realm import runs only when Keycloak first starts against an empty
database, so a deployment applied before the launcher had a sign-in holds a realm with no
`osprey-demo-admin` subject, and re-rendering `realm.json` changes nothing there. This registers
it through the admin API, from the **same
rendered realm** a fresh `apply --demo-analyst` builds (`harness.realm.render_realm`), so a running
deployment cannot drift from a new one.

Safe to run again. An existing client or subject is left alone; the demo admin's password is kept
if `deployment.env` already names one (Keycloak's database is not persisted, so after a restart the
subject is gone while the file still names a password, and running this makes the file true again).
The password is written to `deployment.env` only after Keycloak has accepted it, and is never
printed.

    python -m harness.register_sign_in            # from the repository root, PYTHONPATH=.:packages
"""

from __future__ import annotations

import argparse
from collections.abc import Mapping
from pathlib import Path

from harness import keycloak_admin
from harness.keycloak_admin import RealmConfigurationFailed
from harness.realm import (
    DEMO_ADMIN_SUBJECT,
    DEMO_ANALYST_SUBJECT,
    DEMO_ENGINEER_SUBJECT,
    DEMO_REPORT_VIEWER_SUBJECT,
    GLASS_CLIENT_ID,
    LOGIN_THEME_NAME,
    PAGES_CLIENT_ID,
    PAGES_CLIENT_SECRET_KEY,
    RETIRED_CLIENT_IDS,
    SUPERSET_CLIENT_ID,
    WITHDRAWN_DEMO_ROLES,
    generate_client_secret,
    glass_client,
    organisation_provider,
    organisation_provider_mappers,
    organisation_redirect_uris,
    organisation_sign_in_flows,
    pages_client,
    realm_display_name,
    render_realm,
    session_lifetime_rules,
    sign_in_rules,
    superset_client,
)
from harness.render import DEFAULT_CONFIG_PATH, DEFAULT_OUT_ROOT, load_config, write_private
from harness.site import (
    answer_localhost_with_loopback,
    answer_the_deployment_here,
    deployment_origins,
    sites,
    trust_the_local_ca_in,
)
from schemas.deployment import OspreyConfig, Profile, generated_folder

ADMIN_PASSWORD_KEY = "OSPREY_KEYCLOAK_ADMIN_PASSWORD"
DEMO_ANALYST_PASSWORD_KEY = "OSPREY_DEMO_ANALYST_PASSWORD"
#: The Conduit's confidential-client secret, written by `apply` (ADR-114 Amendment 32).
CONDUIT_SECRET_KEY = "OSPREY_OIDC_CLIENT_SECRET"
#: The organisation's client secret for its identity provider (ADR-114 Amendment 33 decision 4),
#: from the installer's environment, kept in `deployment.env` by `apply`.
ORGANISATION_SECRET_KEY = "OSPREY_ORG_SIGN_IN_SECRET"
DEMO_ADMIN_PASSWORD_KEY = "OSPREY_DEMO_ADMIN_PASSWORD"
#: ADR-114 Amendment 33, "Step 33": said by every registration while joining by email is on.
TRUST_EMAIL_LINE = (
    "WARNING: organisation sign-in joins by email (sign_in.organisation.trust_email): a person "
    "arriving through the organisation is joined to the OspreyFlow account holding the same email "
    "address. Anyone who can make the organisation's provider give that address takes the account "
    'over (the 2023 "nOAuth" account takeovers). Keep it on only with the security officer\'s '
    "sign-off that every address is verified."
)
#: ADR-113 decision 8: the two personas added beside the analyst and the admin.
DEMO_PERSONA_PASSWORD_KEYS = {
    DEMO_ENGINEER_SUBJECT: "OSPREY_DEMO_ENGINEER_PASSWORD",
    DEMO_REPORT_VIEWER_SUBJECT: "OSPREY_DEMO_REPORT_VIEWER_PASSWORD",
}


def _read_env(env_path: Path) -> dict[str, str]:
    try:
        text = env_path.read_text(encoding="utf-8")
    except OSError as error:
        raise RealmConfigurationFailed(
            f"cannot read {env_path.name} ({error}) — apply the deployment first, or point "
            "--out-root at the folder that holds its deployment.env"
        ) from error
    values: dict[str, str] = {}
    for line in text.splitlines():
        name, _, value = line.partition("=")
        if name and not name.startswith("#"):
            values[name.strip()] = value.strip()
    return values


def _write_env_value(env_path: Path, key: str, value: str) -> None:
    lines = env_path.read_text(encoding="utf-8").splitlines()
    replaced = False
    for index, line in enumerate(lines):
        if line.partition("=")[0].strip() == key:
            lines[index] = f"{key}={value}"
            replaced = True
    if not replaced:
        lines.append(f"{key}={value}")
    # Whole or not at all, 600, through a link to its target (every writer of deployment.env).
    write_private(env_path, "\n".join(lines) + "\n")


def register(*, issuer: str, realm: str, env_path: Path, config: OspreyConfig) -> list[str]:
    """Returns one plain-language line per thing done. Raises `RealmConfigurationFailed` naming
    what Keycloak refused, or that it could not be reached — those are different next steps."""
    values = _read_env(env_path)
    admin_password = values.get(ADMIN_PASSWORD_KEY)
    if not admin_password:
        raise RealmConfigurationFailed(
            f"{env_path.name} has no {ADMIN_PASSWORD_KEY} — it was not written by `apply`"
        )
    try:
        token = keycloak_admin.admin_token(
            issuer=issuer, admin_user="admin", admin_password=admin_password
        )
    except keycloak_admin.AdminLoginRefused as error:
        folder = env_path.parent
        raise RealmConfigurationFailed(
            f"Keycloak refused the administrator password in {env_path.name}. That usually means "
            "the running Keycloak was started from an earlier render of the deployment than the "
            f"one now in {folder.name}/, so the file and Keycloak disagree. To bring them back in "
            f"step, recreate Keycloak from the current file:\n\n"
            f"    docker compose -f {folder}/compose.yaml --env-file {folder}/{env_path.name} "
            "up -d --force-recreate keycloak\n\n"
            "then run this again. Keycloak keeps nothing between recreations, so any account "
            "created after its first start is gone and has to be created again."
        ) from error

    rendered = render_realm(config, realm_name=realm, demo_analyst=True)
    (admin,) = [u for u in rendered["users"] if u["username"] == DEMO_ADMIN_SUBJECT]
    lines = ensure_identity(issuer=issuer, realm=realm, token=token, config=config, values=values)
    lines.append(
        f"account {DEMO_ADMIN_SUBJECT}: "
        + keycloak_admin.ensure_user(issuer=issuer, realm=realm, token=token, user=admin)
    )

    password = values.get(DEMO_ADMIN_PASSWORD_KEY) or generate_client_secret()
    keycloak_admin.set_user_password(
        issuer=issuer,
        realm=realm,
        token=token,
        username=DEMO_ADMIN_SUBJECT,
        password=password,
    )
    _write_env_value(env_path, DEMO_ADMIN_PASSWORD_KEY, password)
    lines.append(f"password for {DEMO_ADMIN_SUBJECT} set; it is in {env_path.name}")

    # The demo analyst's password is set through the admin API once, by `apply`, and Keycloak keeps
    # nothing between restarts, so a restart drops it while the file still names it. Only when the
    # deployment was applied with a demo analyst (the file names a password): none is invented.
    analyst_password = values.get(DEMO_ANALYST_PASSWORD_KEY)
    if analyst_password:
        (analyst,) = [u for u in rendered["users"] if u["username"] == DEMO_ANALYST_SUBJECT]
        lines.append(
            f"account {DEMO_ANALYST_SUBJECT}: "
            + keycloak_admin.ensure_user(issuer=issuer, realm=realm, token=token, user=analyst)
        )
        keycloak_admin.set_user_password(
            issuer=issuer,
            realm=realm,
            token=token,
            username=DEMO_ANALYST_SUBJECT,
            password=analyst_password,
        )
        lines.append(f"password for {DEMO_ANALYST_SUBJECT} set; it is in {env_path.name}")
        # ADR-113 decision 8, on a demonstration deployment only (the analyst's password marks
        # one): the two further personas, each with its own password, made once and kept.
        for username, key in DEMO_PERSONA_PASSWORD_KEYS.items():
            (persona,) = [u for u in rendered["users"] if u["username"] == username]
            lines.append(
                f"account {username}: "
                + keycloak_admin.ensure_user(issuer=issuer, realm=realm, token=token, user=persona)
            )
            persona_password = values.get(key) or generate_client_secret()
            keycloak_admin.set_user_password(
                issuer=issuer,
                realm=realm,
                token=token,
                username=username,
                password=persona_password,
            )
            _write_env_value(env_path, key, persona_password)
            lines.append(f"password for {username} set; it is in {env_path.name}")
    # Roles a ruling took away from a demo account — the one removal registration makes.
    for username, roles in WITHDRAWN_DEMO_ROLES.items():
        lines.append(
            f"account {username}: "
            + keycloak_admin.withdraw_roles(
                issuer=issuer, realm=realm, token=token, username=username, roles=roles
            )
        )
    return lines


def ensure_identity(
    *, issuer: str, realm: str, token: str, config: OspreyConfig, values: Mapping[str, str]
) -> list[str]:
    """What every deployment's identity provider needs beyond its realm import, demo accounts aside
    (ADR-114 Amendment 16): Lite's registration, Small's server and a cluster's install all run it,
    so none can miss a part — Small once missed Superset's sign-in, registered only beside the demo
    accounts. `values` are the deployment's settings and secrets (its env file, or a cluster's
    Secret). Safe to run again."""
    lines: list[str] = []
    keycloak_admin.ensure_unmanaged_attributes(issuer=issuer, realm=realm, token=token)
    lines.append(
        keycloak_admin.ensure_realm_sign_in_rules(
            issuer=issuer, realm=realm, token=token, rules=sign_in_rules(config)
        )
    )
    lifetimes = session_lifetime_rules(config)
    if lifetimes:  # R261: at the default nothing is read, written or said
        lines.append(
            keycloak_admin.ensure_realm_session_lifetimes(
                issuer=issuer, realm=realm, token=token, rules=lifetimes
            )
        )
    if config.mail is not None:
        # ADR-114 Amendment 5: invitations and resets by email. Written each time — Keycloak never
        # gives the password back to compare with.
        lines.append(
            keycloak_admin.ensure_realm_mail(
                issuer=issuer, realm=realm, token=token, mail=config.mail,
                password=values.get("OSPREY_SMTP_PASSWORD"),
            )
        )  # fmt: skip
    conduit_secret = values.get(CONDUIT_SECRET_KEY)
    if conduit_secret:
        # ADR-114 Amendment 32: a wiped or re-imported realm holds a secret Keycloak made, so the
        # Conduit can act for nobody (rules, hotlists, list screening) until this is set again.
        lines.append(
            keycloak_admin.ensure_conduit_client_secret(
                issuer=issuer, realm=realm, token=token, client_secret=conduit_secret
            )
        )
    else:
        lines.append(
            "the Conduit's client credential left as it is: the deployment's settings name none"
        )
    lines.append(
        keycloak_admin.ensure_service_account_roles(issuer=issuer, realm=realm, token=token)
    )
    # ADR-050 Amendment 2: the Glass's client gives no refresh token — on a realm imported before
    # the rendered client said so too. Its addresses are brought to the deployment's own as well.
    lines.append(
        f"sign-in client {GLASS_CLIENT_ID}: "
        + keycloak_admin.ensure_client(
            issuer=issuer, realm=realm, token=token, client=glass_client(config)
        )
    )
    superset_secret = values.get("SUPERSET_OIDC_CLIENT_SECRET")
    if config.reporting.superset and superset_secret:
        # ADR-111 Amendment 2: Superset's sign-in, only when the deployment runs Superset — its
        # setting, not a secret `deployment.env` may still hold from before it was turned off (the
        # address is written only while it is on). Its address as `reporting_env` writes it.
        origin = values.get("SUPERSET_PUBLIC_ORIGIN") or sites(config).dashboards
        lines.append(
            f"sign-in client {SUPERSET_CLIENT_ID}: "
            + keycloak_admin.ensure_client(
                issuer=issuer, realm=realm, token=token,
                client={**superset_client(origin), "secret": superset_secret},
            )
        )  # fmt: skip
    pages_secret = values.get(PAGES_CLIENT_SECRET_KEY)
    if pages_secret:
        # ADR-152 decision 4, ADR-050 Amendment 4: the page service's own confidential client, its
        # secret set from the env file `apply` minted it into. A deployment whose file holds none
        # (not yet applied since this existed) is left as it is, as Superset's is.
        lines.append(
            f"sign-in client {PAGES_CLIENT_ID}: "
            + keycloak_admin.ensure_client(
                issuer=issuer, realm=realm, token=token,
                client={**pages_client(config), "secret": pages_secret},
            )
        )  # fmt: skip
    provider = organisation_provider(config)
    if provider is not None:
        # ADR-114 Amendment 33 decision 4: the organisation's identity provider, its secret set
        # from the deployment's settings — again after a wipe or a re-import, which lose it.
        organisation_secret = values.get(ORGANISATION_SECRET_KEY)
        if organisation_secret:
            # Step 28 (e): the first sign-in the provider names, made before it names it — an
            # arrival whose email an account already holds is refused in words, never joined;
            # Step 33: or, where the deployment opted in (trust_email), joined by email.
            flow, unwanted = organisation_sign_in_flows(config)
            lines.append(
                keycloak_admin.ensure_first_sign_in_flow(
                    issuer=issuer, realm=realm, token=token, flow=flow,
                )
            )  # fmt: skip
            lines.append(
                keycloak_admin.ensure_identity_provider(
                    issuer=issuer, realm=realm, token=token, provider=provider,
                    mappers=organisation_provider_mappers(provider["alias"]),
                    client_secret=organisation_secret,
                )
            )  # fmt: skip
            if unwanted is not None:
                # Step 33: joining by email turned off (or never on) leaves no join flow behind,
                # removed once the provider names the refusal instead.
                removed = keycloak_admin.remove_first_sign_in_flow(
                    issuer=issuer, realm=realm, token=token, alias=unwanted
                )
                if removed:
                    lines.append(removed)
            if provider["trustEmail"]:
                lines.append(TRUST_EMAIL_LINE)
            # ADR-112 Amendment 3 (b): the realm's record of a refused arrival, which Admin ->
            # People reads to offer the join.
            lines.append(
                keycloak_admin.ensure_arrival_events(issuer=issuer, realm=realm, token=token)
            )
            redirect, logout = organisation_redirect_uris(config, realm_name=realm)
            lines.append(
                f"the organisation registers: redirect URI {redirect}; post-logout redirect URI "
                f"{logout}"
            )
        else:
            lines.append(
                f"organisation sign-in {provider['alias']} left as it is: the deployment's "
                f"settings hold no client credential for it ({ORGANISATION_SECRET_KEY}). Add "
                "it to deployment.env, then run ospreyflow repair-sign-in --no-demo-accounts"
            )
    for retired in RETIRED_CLIENT_IDS:
        outcome = keycloak_admin.remove_client(
            issuer=issuer, realm=realm, token=token, client_id=retired
        )
        lines.append(f"retired sign-in client {retired}: {outcome}")
    lines.append(
        keycloak_admin.ensure_realm_look(
            issuer=issuer,
            realm=realm,
            token=token,
            theme=LOGIN_THEME_NAME,
            # FC17 part 3 (R102): the realm is named by the setting, so the emails and the
            # sign-in page's title say the service's name.
            display_name=realm_display_name(config),
        )
    )
    return lines


def _identity_only(
    *, issuer: str, realm: str, values: Mapping[str, str], config: OspreyConfig
) -> list[str]:
    admin_password = values.get(ADMIN_PASSWORD_KEY)
    if not admin_password:
        raise RealmConfigurationFailed(f"no {ADMIN_PASSWORD_KEY} — it was not written by `apply`")
    token = keycloak_admin.admin_token(
        issuer=issuer, admin_user="admin", admin_password=admin_password
    )
    return ensure_identity(issuer=issuer, realm=realm, token=token, config=config, values=values)


def print_summary(lines: list[str], env_path: Path) -> None:
    print("Sign-in registered on the running identity provider:")
    for line in lines:
        print(f"  - {line}")
    print(
        f"\n  Sign in as {DEMO_ADMIN_SUBJECT} for the Admin console. Its password is the value of "
        f"{DEMO_ADMIN_PASSWORD_KEY}\n  in {env_path}. It is not printed here."
    )


def deployment_env_path(out_root: Path, folder: str | None, config: OspreyConfig) -> Path:
    """The deployment's `deployment.env`: under `folder` when one is named, else under the
    deployment's own rendered folder, `deployment.name` or the profile (ADR-132 Amendment 1)."""
    return out_root / (folder or generated_folder(config)) / "deployment.env"


def _a_small_without_demo_accounts(config: OspreyConfig, env_path: Path) -> bool:
    """A Small deployment whose settings hold no demo administrator's password: installed with
    `--no-demo-accounts` (every Small server is), so given none later."""
    if config.profile is not Profile.SMALL:
        return False
    try:
        return DEMO_ADMIN_PASSWORD_KEY not in _read_env(env_path)
    except RealmConfigurationFailed:
        return False


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument(
        "--profile", default=None,
        help="the rendered folder; default: the deployment's own (deployment.name or profile)",
    )  # fmt: skip
    parser.add_argument("--config", type=Path, default=DEFAULT_CONFIG_PATH)
    parser.add_argument("--out-root", type=Path, default=DEFAULT_OUT_ROOT)
    parser.add_argument(
        "--keycloak-url", default=None, help="Default: the deployment's identity origin."
    )
    parser.add_argument("--realm", default="osprey")
    parser.add_argument(
        "--no-demo-accounts", action="store_true",
        help="a server's install: the identity provider's settings only, no demo account",
    )  # fmt: skip
    args = parser.parse_args(argv)

    env_path = deployment_env_path(args.out_root, args.profile, load_config(args.config))
    if not args.no_demo_accounts and _a_small_without_demo_accounts(
        load_config(args.config), env_path
    ):
        # ADR-114 Amendment 33 (drop 2): a Small server is installed with no demo account and is
        # reached over a network; a repair or a rebuild (`start --build`) never adds one.
        print("This Small deployment has no demo accounts; none is made.")
        args.no_demo_accounts = True
    answer_localhost_with_loopback()
    # ADR-114 Amendment 33 decision 2: a server's own names, here, with its certificate trusted.
    answer_the_deployment_here(load_config(args.config))
    # B20: on Lite over HTTPS, the root of the deployment's own authority trusted here.
    trust_the_local_ca_in(env_path.parent)
    if args.no_demo_accounts:
        try:
            lines = _identity_only(
                issuer=args.keycloak_url or deployment_origins(env_path)[1],
                realm=args.realm,
                values=_read_env(env_path),
                config=load_config(args.config),
            )
        except RealmConfigurationFailed as error:
            print(f"Could not configure sign-in: {error}")
            return 1
        print("Sign-in configured on the running identity provider:")
        for line in lines:
            print(f"  - {line}")
        return 0
    try:
        lines = register(
            issuer=args.keycloak_url or deployment_origins(env_path)[1],
            realm=args.realm,
            env_path=env_path,
            config=load_config(args.config),
        )
    except RealmConfigurationFailed as error:
        print(f"Could not register sign-in: {error}")
        return 1
    print_summary(lines, env_path)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
