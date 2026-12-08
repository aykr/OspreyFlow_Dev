"""Environment configuration for the Conduit's API process.

Every setting is read from the environment, never hardcoded and never
carried in `osprey.yaml` at this layer — `05_DEPLOYMENT.md` §7: "Secrets
from the environment or a secret manager, never in `osprey.yaml`". Default
values throughout match `packages/adapters/graph_arcadedb/client.py` and
`services/ingest/staging.py`'s own defaults, and `deploy/compose/dev.yaml`
(`make dev-up`) stands up services on exactly those defaults, so the whole
stack runs locally with zero env configuration.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from typing import Any, Literal
from urllib.parse import quote

from schemas.deployment import ModelsConfig
from schemas.domain import GRADING_PARTS, GradingSchemeAnswer

from .alerts import DisclosurePolicy, disclosure_policy_from_value
from .export import ExportManifestPolicy, export_manifest_policy_from_value


def _env_float(name: str, default: float) -> float:
    value = os.environ.get(name)
    return float(value) if value else default


#: Where a Conduit run from a checkout keeps its analytics store: the Data folder, never the product
#: tree (ADR-054). Relative to the product folder, where `make` and the seeds run
#: from; the Data folder is its sibling. The seeds
#: and the pre-flight check carry the same string, and `tests/test_data_folder.py` fails if any of
#: them drifts. A deployment sets `ANALYTICS_DB_PATH` itself.
DEFAULT_ANALYTICS_DB_PATH = "../OspreyFlow_Data/_local-runtime/analytics.duckdb"


#: How often the subscription client pings Valkey on an otherwise quiet connection, in seconds, so a
#: dead connection is found though no read times out (R46).
SUBSCRIPTION_HEALTH_CHECK_SECONDS = 30


@dataclass(frozen=True)
class ValkeyConfig:
    """The deployment's own Valkey, or a cloud's managed one (`05_DEPLOYMENT.md` §3b), reached with
    its password (`VALKEY_PASSWORD`) and over TLS (`VALKEY_TLS`)."""

    host: str
    port: int
    db: int
    password: str | None = field(default=None, repr=False)
    tls: bool = False

    @classmethod
    def from_env(cls) -> ValkeyConfig:
        return cls(
            host=os.environ.get("VALKEY_HOST", "localhost"),
            port=int(os.environ.get("VALKEY_PORT", "6379")),
            db=int(os.environ.get("VALKEY_DB", "0")),
            password=os.environ.get("VALKEY_PASSWORD") or None,
            tls=os.environ.get("VALKEY_TLS", "").lower() in {"1", "true", "yes"},
        )

    def client_kwargs(self) -> dict[str, Any]:
        """What the Conduit and the worker both open Valkey with."""
        kwargs: dict[str, Any] = {"host": self.host, "port": self.port, "db": self.db}
        if self.password is not None:
            kwargs["password"] = self.password
        if self.tls:
            kwargs["ssl"] = True
        return kwargs

    def subscription_kwargs(self) -> dict[str, Any]:
        """What the Conduit's client for subscriptions opens Valkey with: the same, with no read
        timeout and a health check (R46, the owner, 3 December 2026). The library reads with a
        5-second timeout by default (`valkey` 6.2.0), and a subscription waits on a quiet channel
        for as long as a live graph stands open: under that timeout every stream ended 5 seconds
        after its snapshot. The health check (a ping every 30 seconds) still finds a dead
        connection."""
        return {
            **self.client_kwargs(),
            "socket_timeout": None,
            "health_check_interval": SUBSCRIPTION_HEALTH_CHECK_SECONDS,
        }

    @property
    def url(self) -> str:
        return f"redis://{self.host}:{self.port}/{self.db}"


@dataclass(frozen=True)
class PostgresConfig:
    host: str
    port: int
    user: str
    password: str
    database: str
    #: A managed server's TLS requirement (`05_DEPLOYMENT.md` §3a): `require`, `verify-full`…
    sslmode: str | None = None

    @classmethod
    def from_env(cls) -> PostgresConfig:
        return cls(
            host=os.environ.get("POSTGRES_HOST", "localhost"),
            # 5433, not Postgres's usual 5432: deploy/compose/dev.yaml publishes
            # on 5433 to avoid colliding with a native Postgres already bound to
            # 127.0.0.1:5432 on some dev machines. CI's own Postgres service
            # still uses 5432 and sets POSTGRES_PORT explicitly to override this.
            port=int(os.environ.get("POSTGRES_PORT", "5433")),
            user=os.environ.get("POSTGRES_USER", "osprey"),
            password=os.environ.get("POSTGRES_PASSWORD", "playwithdata123"),
            database=os.environ.get("POSTGRES_DB", "ospreyflow"),
            sslmode=os.environ.get("POSTGRES_SSLMODE") or None,
        )

    @property
    def dsn(self) -> str:
        """Every part escaped: a password a cloud's secret store made may hold any character."""
        user, password = quote(self.user, safe=""), quote(self.password, safe="")
        tls = f"?sslmode={quote(self.sslmode, safe='')}" if self.sslmode else ""
        return (
            f"postgresql://{user}:{password}@{self.host}:{self.port}/"
            f"{quote(self.database, safe='')}{tls}"
        )


#: `01_DOMAIN_MODEL.md` §8.2: measured at ~41s for a 5,000-degree node —
#: "a request that takes 41 seconds is not a reasonable synchronous
#: operation". Default set well under that, on the side of routing a
#: correction job-based too early rather than too late; a deployment with
#: a slower store tunes it down further, not up.
DEFAULT_SUPERSEDE_JOB_DEGREE_THRESHOLD = 500


def _on_or_off(name: str, raw: str | None) -> bool:
    """`on` or `off`, in any case; unset or empty is `on`. Anything else is refused by name, since a
    typo must not leave a switch the operator meant to turn off turned on."""
    value = (raw or "on").strip().lower() or "on"
    if value not in ("on", "off"):
        raise ValueError(f"{name} must be 'on' or 'off', not {raw!r}")
    return value == "on"


@dataclass(frozen=True)
class MonitoringSettings:
    """`osprey.yaml`'s `monitoring` section as the Conduit reads it (`06_DECISIONS.md` ADR-133
    ruling 3), from the rendered `deployment.env`. Fails closed, as ADR-038's disclosure policy
    does: only exactly `team` widens a new hotlist's audience, and only exactly `true` (or nothing
    set, the schema's default) lets an owner choose."""

    hotlist_audience: Literal["only_me", "team"] = "only_me"
    hotlist_audience_editable: bool = True

    @classmethod
    def from_env(cls) -> MonitoringSettings:
        audience = os.environ.get("OSPREY_HOTLIST_AUDIENCE")
        editable = os.environ.get("OSPREY_HOTLIST_AUDIENCE_EDITABLE")
        return cls(
            hotlist_audience="team" if audience == "team" else "only_me",
            hotlist_audience_editable=True if editable is None else editable == "true",
        )


class GradingSchemeUnknown(ValueError):
    """`OSPREY_GRADING_SCHEME` names no scheme, or a scheme file's without its grades: the Conduit
    does not start, rather than offer grades of a scheme the deployment did not choose."""


@dataclass(frozen=True)
class GradingSettings:
    """`osprey.yaml`'s `grading.scheme` as the Conduit reads it (ADR-143 decision 11 and Amendment
    6), from the rendered `deployment.env`: a built-in scheme by name (`GRADING_PARTS`, the one
    list), or a scheme file's name with its grades in `OSPREY_GRADING_GRADES`, which the render
    writes from the file. Nothing set is the schema's default, 5x5x5 (a deployment rendered before
    the setting existed graded in it). Anything else fails closed: refused, and the Conduit does
    not start, since a guessed scheme would grade every new drawn item wrongly."""

    grades: GradingSchemeAnswer = field(default_factory=lambda: GradingSchemeAnswer.of("5x5x5"))

    @property
    def scheme(self) -> str:
        return self.grades.scheme

    @classmethod
    def of(cls, scheme: str) -> GradingSettings:
        return cls(grades=GradingSchemeAnswer.of(scheme))

    @classmethod
    def from_env(cls) -> GradingSettings:
        raw = os.environ.get("OSPREY_GRADING_SCHEME")
        if raw is None:
            return cls()
        if raw in GRADING_PARTS:
            return cls.of(raw)
        given = os.environ.get("OSPREY_GRADING_GRADES")
        if not given:
            raise GradingSchemeUnknown(
                f"OSPREY_GRADING_SCHEME is {raw!r}: neither a built-in scheme "
                f"({', '.join(GRADING_PARTS)}) nor a scheme file's (OSPREY_GRADING_GRADES is unset)"
            )
        try:
            grades = GradingSchemeAnswer.model_validate_json(given)
        except ValueError as bad:
            raise GradingSchemeUnknown(f"OSPREY_GRADING_GRADES is not a scheme: {bad}") from None
        if grades.scheme != raw:
            raise GradingSchemeUnknown(
                f"OSPREY_GRADING_GRADES is {grades.scheme}'s, not {raw}'s, the scheme named"
            )
        return cls(grades=grades)


@dataclass(frozen=True)
class ApiConfig:
    valkey: ValkeyConfig
    postgres: PostgresConfig
    oidc_jwks_url: str
    oidc_audience: str | None
    oidc_issuer: str | None
    oidc_algorithms: tuple[str, ...]
    oidc_jwks_ttl_seconds: float
    #: `06_DECISIONS.md` ADR-043 — OAuth2 Token Exchange (RFC 8693). `None` (the default, no
    #: environment variable set) means this deployment has not configured exchange:
    #: `PrincipalResolver.resolve_for_owner` then has no path to a non-requester owner and
    #: `services/api/app.py`'s `_principal_for_owner` falls back to the pre-ADR-043 behaviour
    #: (resolves only the requester's own id) rather than raising — the same
    #: "narrower-but-honest" default ADR-036 already commits this codebase to elsewhere, not a
    #: hard requirement every existing deployment/test must satisfy to keep working.
    oidc_token_exchange_url: str | None
    #: The Conduit's own confidential client — ADR-043's own "what that configuration must be":
    #: scoped by the realm's own policy to exchange for an arbitrary subject and nothing broader.
    oidc_token_exchange_client_id: str | None
    oidc_token_exchange_client_secret: str | None
    supersede_job_degree_threshold: int
    #: `osprey.yaml` itself is never a secret (`05_DEPLOYMENT.md` §7) — only
    #: its *path* is environment configuration, the same way a connector's
    #: recipe path is. Relative to the process's working directory, which
    #: `deploy/compose/dev.yaml` and CI both run from the repo root.
    osprey_config_path: str
    #: A persistent (not `:memory:`) DuckDB file. `analytics_duckdb/testing.py`'s own
    #: docstring records
    #: the longer-term intent (Parquet in object storage); this is the
    #: deliberately narrower, already-conformance-tested native-table store
    #: standing in for it, a stated and recorded deferral (this phase's plan
    #: and end-of-checkpoint audit), not silently dropped. The parent
    #: directory is created if it doesn't exist — `deploy/compose/dev.yaml`
    #: bind-mounts nothing for this, since DuckDB is embedded, not a service.
    analytics_db_path: str
    #: `06_DECISIONS.md` ADR-038 — deployment-level, read once at process start, never a per-
    #: request or per-hotlist setting. `services/api/alerts.py::disclosure_policy_from_value`
    #: is what actually enforces the fail-closed default; this field only carries whatever that
    #: function resolved, once, here.
    hotlist_alert_policy: DisclosurePolicy
    #: `06_DECISIONS.md` ADR-045 — deployment-level, the same shape as `hotlist_alert_policy`
    #: above, with the *opposite* fail-closed default (`export_manifest_policy_from_value`'s own
    #: docstring has the reasoning): unset/empty/unrecognised means `disclose`, not `omit`.
    export_manifest_policy: ExportManifestPolicy

    #: The IdP's own admin users endpoint, used **only** to read a target principal's `enabled`
    #: status before exchanging for them — ADR-043's amendment of 24 September 2026. A separate
    #: grant from the impersonation one on purpose: the containment this closes is that Keycloak
    #: will mint a token for a *disabled* subject, and a pre-check that shared the impersonation
    #: grant would be checking with the same authority that fails open.
    #:
    #: `None` leaves the pre-check off and the exchange behaves exactly as before, which is what
    #: keeps every existing deployment and test working unchanged.
    oidc_admin_users_url: str | None = None
    #: `components.analytics_engine` (ADR-114 decision 9): `duckdb` or `clickhouse`, opened by
    #: `services/api/analytics_store.py`, which refuses anything else.
    analytics_engine: str = "duckdb"
    #: `OSPREY_POST_INGEST_RESOLUTION` (ADR-127 Amendment 33): `on` (the default) enqueues a
    #: resolution job after a load that made a node of a resolvable type (ADR-025's hook); `off`
    #: enqueues none. An analyst's own "Resolve now" is unaffected.
    post_ingest_resolution: bool = True

    @classmethod
    def from_env(cls) -> ApiConfig:
        jwks_url = os.environ.get("OIDC_JWKS_URL")
        if not jwks_url:
            raise RuntimeError(
                "OIDC_JWKS_URL is not set — Principal resolution has no key source. "
                "Point it at an IdP's JWKS endpoint (http/https only — a bare local file "
                "is not a supported scheme)."
            )
        algorithms = tuple(
            a.strip() for a in os.environ.get("OIDC_ALGORITHMS", "RS256").split(",") if a.strip()
        )
        return cls(
            valkey=ValkeyConfig.from_env(),
            postgres=PostgresConfig.from_env(),
            oidc_jwks_url=jwks_url,
            oidc_audience=os.environ.get("OIDC_AUDIENCE") or None,
            oidc_issuer=os.environ.get("OIDC_ISSUER") or None,
            oidc_algorithms=algorithms,
            oidc_jwks_ttl_seconds=_env_float("OIDC_JWKS_TTL_SECONDS", 300.0),
            oidc_token_exchange_url=os.environ.get("OIDC_TOKEN_EXCHANGE_URL") or None,
            oidc_token_exchange_client_id=os.environ.get("OIDC_TOKEN_EXCHANGE_CLIENT_ID") or None,
            oidc_admin_users_url=os.environ.get("OIDC_ADMIN_USERS_URL") or None,
            oidc_token_exchange_client_secret=(
                os.environ.get("OIDC_TOKEN_EXCHANGE_CLIENT_SECRET") or None
            ),
            supersede_job_degree_threshold=int(
                os.environ.get(
                    "SUPERSEDE_JOB_DEGREE_THRESHOLD", str(DEFAULT_SUPERSEDE_JOB_DEGREE_THRESHOLD)
                )
            ),
            osprey_config_path=os.environ.get("OSPREY_CONFIG_PATH", "osprey.yaml"),
            analytics_db_path=os.environ.get("ANALYTICS_DB_PATH", DEFAULT_ANALYTICS_DB_PATH),
            analytics_engine=os.environ.get("OSPREY_ANALYTICS_ENGINE", "duckdb"),
            post_ingest_resolution=_on_or_off(
                "OSPREY_POST_INGEST_RESOLUTION", os.environ.get("OSPREY_POST_INGEST_RESOLUTION")
            ),
            hotlist_alert_policy=disclosure_policy_from_value(
                os.environ.get("HOTLIST_ALERT_POLICY")
            ),
            export_manifest_policy=export_manifest_policy_from_value(
                os.environ.get("EXPORT_MANIFEST_POLICY")
            ),
        )


@dataclass(frozen=True)
class DeploymentModels:
    """The models the Conduit uses for analysts' work — `06_DECISIONS.md` ADR-095. Chosen on the
    setup harness's Models screen, written to `osprey.yaml` and rendered into the deployment's
    environment; a Conduit started without them (a developer's own run) uses the models the product
    ships with. Never the conformance suite's: `test_deployment_models.py` scans for that."""

    extraction: str
    vision: str
    transcription: str
    embedding: str
    #: R129: Ask the case's and Ask to search's own model (landing M step 2).
    ask: str = ""
    #: ADR-135 Amendment 17: the installed local models (`OSPREY_LOCAL_MODELS`), among which
    #: *Admin › Models* chooses Ask's. Empty: the extraction and Ask models (`installed_models`).
    installed: tuple[str, ...] = ()

    @property
    def installed_models(self) -> tuple[str, ...]:
        """The installed local models, the extraction and Ask models always among them, once
        each."""
        names: list[str] = []
        for name in (self.extraction, self.ask, *self.installed):
            if name and name not in names:
                names.append(name)
        return tuple(names)

    @classmethod
    def from_env(cls) -> DeploymentModels:
        shipped = ModelsConfig()
        return cls(
            extraction=os.environ.get("OSPREY_EXTRACTION_MODEL", shipped.extraction),
            vision=os.environ.get("OSPREY_VISION_MODEL", shipped.vision),
            transcription=os.environ.get("OSPREY_TRANSCRIPTION_MODEL", shipped.transcription),
            embedding=os.environ.get("OSPREY_EMBEDDING_MODEL", shipped.embedding),
            ask=os.environ.get("OSPREY_ASK_MODEL", shipped.ask),
            installed=tuple(
                name.strip()
                for name in os.environ.get("OSPREY_LOCAL_MODELS", "").split(",")
                if name.strip()
            ),
        ).with_installed()

    def with_installed(self) -> DeploymentModels:
        """The same models with `installed` filled: what `OSPREY_LOCAL_MODELS` said, the extraction
        and Ask models always among them (a render before Amendment 17 has no such line)."""
        from dataclasses import replace

        return replace(self, installed=self.installed_models)
