"""The gateway's database on a private PostgreSQL, set up by the step the render really writes (slice
AD1c, ADR-135 Amendment 15): the shared machinery of `tests/harness/test_gateway_token_reader_role.py`
and `tests/services/api/test_orphaned_engine_tokens_are_cleared.py`.

**What it is.** `running_postgres` (`tests/private_postgres.py`, slice AD1d's one helper) starts a
throwaway server; this module sets it up like a deployment's: a login the `litellm-db` step runs as,
the step itself (the script `harness.render` writes into the compose file, with the host and port made
the private server's), and the gateway's own table made as the gateway's own role, in the pinned
schema's shape (`LiteLLM_VerificationToken`). It is not a test and holds no `test_*` function.

**Two logins, because a deployment has two.** `superuser` is the bootstrap login of a server of one's
own. `managed` is what a managed PostgreSQL gives the namespace (`harness/cloud_platform`,
`_grant_what_it_owns`): a login with `CREATEROLE` and `CREATEDB` and **no superuser**, running the
step as the cloud-platform render rewrites it (it grants itself the gateway's role first). A server
more permissive than the real one hides a fault for the real one (rule 15), so every case that runs the
step is run as both.

**Passwords.** The private server trusts every connection, which would let a wrong password through;
`require_passwords` rewrites its `pg_hba.conf` (in the helper's own temporary folder) to `md5`, which
accepts a password however the server stored it, and reloads it by SQL. Every password is made at run
time (`secrets`): none is written in any file.
"""

from __future__ import annotations

import asyncio
import contextlib
import hashlib
import os
import re
import secrets
import subprocess
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import asyncpg
import pytest
from harness.cloud_platform import _grant_what_it_owns
from harness.render import (
    GATEWAY_DB_PASSWORD,
    GATEWAY_TOKENS_READ_PASSWORD,
)
from tools import reference_render as ref

from tests.private_postgres import PrivatePostgres, bin_dirs

TABLE = "LiteLLM_VerificationToken"
#: The Conduit's own database on the shared server, and the login a BI tool reads the report mart as
#: (`harness.render`'s defaults for the two names the steps are given).
CONDUIT_DATABASE = "osprey"
MART_READER = "osprey_reports_reader"
#: A function the gateway's own role made before the step ran (PostgreSQL grants EXECUTE on a new
#: function to PUBLIC), and one it makes after.
PLANTED_FUNCTION = "osprey_planted_before"
LOGINS = ("superuser", "managed")
#: The columns of the real table that matter here, in the shape Prisma makes them (the pinned
#: schema's `LiteLLM_VerificationToken`), and a second table of the gateway's.
TABLE_SQL = f"""
CREATE TABLE "{TABLE}" (
    token text PRIMARY KEY, key_name text, key_alias text, spend double precision DEFAULT 0,
    expires timestamp, models text[], user_id text, team_id text, metadata jsonb DEFAULT '{{}}'
);
CREATE TABLE "LiteLLM_UserTable" (user_id text PRIMARY KEY, user_email text);
"""


def server_bins() -> list[Path | None]:
    """Every distinct PostgreSQL server the machine has (the helper's own search: `PATH`, then the
    machine's install folders), so a case can be run on each version found: the pinned image is 16.4
    and a Mac may hold 14 and 15, which differ in who may create in the `public` schema. `[None]`
    when there is none (the helper then skips the test, saying so)."""
    found: dict[Path, Path] = {}
    for directory in bin_dirs():
        found.setdefault((directory / "initdb").resolve().parent, directory)
    return list(found.values()) or [None]


@contextlib.contextmanager
def server_first(directory: Path | None) -> Iterator[None]:
    """`directory` put first on `PATH` for the `with` block, so the helper starts that version's
    server and the step's `psql` is its own."""
    if directory is None:
        yield
        return
    with pytest.MonkeyPatch.context() as patch:
        patch.setenv("PATH", f"{directory}{os.pathsep}{os.environ.get('PATH', '')}")
        yield


def abbreviated(key: str) -> str:
    """What the gateway stores in `key_name`: part of the key (`abbreviate_api_key`)."""
    return f"{key[:4]}...{key[-4:]}"


def step_command(name: str = "litellm-db") -> str:
    """The `litellm-db` step (or Keycloak's, `keycloak-db`) as the compose render writes it: the
    rendered command itself, with compose's `$$` made `$`."""
    document = ref_compose()
    return str(document["services"][name]["command"][0]).replace("$$", "$")


def ref_compose() -> dict[str, Any]:
    import yaml

    return yaml.safe_load(ref.render_shape("small", "ospreyflow")["compose.yaml"])


class Cluster:
    """The private server, with the logins the step runs as and the passwords every login has."""

    def __init__(self, running: PrivatePostgres, login: str) -> None:
        assert login in LOGINS, login
        self.running = running
        self.login = login
        self.bin = bin_dirs()[0]
        #: The server's major version, read once it is up (`start`).
        self.major = 0
        self.superuser_password = secrets.token_urlsafe(16)
        self.managed_password = secrets.token_urlsafe(16)
        self.mart_password = secrets.token_urlsafe(16)

    @property
    def host(self) -> str:
        return self.running.host

    @property
    def port(self) -> int:
        return self.running.port

    @property
    def step_login(self) -> str:
        return "postgres" if self.login == "superuser" else "managed"

    @property
    def step_password(self) -> str:
        return self.superuser_password if self.login == "superuser" else self.managed_password

    @property
    def server_log(self) -> str:
        """Everything the private server has logged so far (its own file, in the helper's folder)."""
        path = self.running.folder / "server.log"
        return path.read_text(encoding="utf-8", errors="replace") if path.is_file() else ""

    def connect(self, user: str, password: str | None, database: str, **settings: str) -> Any:
        return asyncpg.connect(
            host=self.host,
            port=self.port,
            user=user,
            password=password,
            database=database,
            server_settings=settings or None,
            timeout=10,
        )

    def start(self) -> None:
        """The logins made while the server still trusts everyone; then passwords are required, the
        file rewritten and the server told over the connection already open."""

        async def make() -> None:
            conn = await self.connect("postgres", None, "postgres")
            try:
                self.major = int(await conn.fetchval("SHOW server_version_num")) // 10000
                await conn.execute(f"ALTER ROLE postgres PASSWORD '{self.superuser_password}'")
                await conn.execute(
                    "CREATE ROLE managed LOGIN CREATEROLE CREATEDB NOSUPERUSER "
                    f"PASSWORD '{self.managed_password}'"
                )
                # The Conduit's own database, owned by the login the steps run as, and the login a BI
                # tool reads the report mart as: both made before any step, as a deployment's are
                # (the image makes the database; report-sync makes the reader).
                await conn.execute(f"CREATE DATABASE {CONDUIT_DATABASE} OWNER {self.step_login}")
                await conn.execute(
                    f"CREATE ROLE {MART_READER} LOGIN PASSWORD '{self.mart_password}'"
                )
                (self.running.data_dir / "pg_hba.conf").write_text(
                    "host all all 127.0.0.1/32 md5\nlocal all all reject\n", encoding="utf-8"
                )
                # Every statement the server is sent, and every refused one with its text, is written
                # to its log: what a deployment's server may do (`log_statement` is an operator's
                # setting; `log_min_error_statement = error` is PostgreSQL's own default). A case
                # reads the log for a password (ADR-135 Amendment 15, decision 3: never "logged").
                await conn.execute("ALTER SYSTEM SET log_statement = 'all'")
                await conn.execute("ALTER SYSTEM SET log_min_error_statement = 'error'")
                await conn.execute("SELECT pg_reload_conf()")
            finally:
                await conn.close()

        asyncio.run(make())


class Step:
    """The `litellm-db` step run with `psql` against the private server as the cluster's login. Its
    output is kept so that a test can look for a password in it."""

    def __init__(self, cluster: Cluster, name: str = "litellm-db") -> None:
        self.cluster = cluster
        self.name = name
        self.db_password = secrets.token_urlsafe(16)
        self.reader_password = secrets.token_urlsafe(16)
        self.keycloak_password = secrets.token_urlsafe(16)
        script = step_command(name)
        if cluster.login == "managed":
            # What the cloud-platform render does to the same SQL for a managed server.
            container: dict[str, Any] = {"args": [script]}
            _grant_what_it_owns(container)  # rewrites the container's `args` in place
            script = container["args"][0]
        assert re.search(r"psql -h postgres -p 5432 ", script), script
        self.script = script.replace(
            "-h postgres -p 5432 ", f"-h {cluster.host} -p {cluster.port} "
        )
        self.output = ""

    def run(self) -> subprocess.CompletedProcess[str]:
        env = {
            "PATH": f"{self.cluster.bin}:{os.environ['PATH']}",
            "OSPREY_POSTGRES_USER": self.cluster.step_login,
            "PGPASSWORD": self.cluster.step_password,
            GATEWAY_DB_PASSWORD: self.db_password,
            GATEWAY_TOKENS_READ_PASSWORD: self.reader_password,
            "OSPREY_KEYCLOAK_DB_PASSWORD": self.keycloak_password,
            "OSPREY_POSTGRES_DB": CONDUIT_DATABASE,
        }
        done = subprocess.run(  # noqa: S603
            ["sh", "-c", self.script], capture_output=True, text=True, env=env, check=False
        )
        self.output += done.stdout + done.stderr
        return done


def make_gateway_table(
    cluster: Cluster, step: Step, tagged: dict[str, str] | None = None
) -> dict[str, str]:
    """The gateway's table made as the gateway's own role (as the gateway does at its first start),
    with one tagged token and one not tagged, and a second table of the gateway's. `tagged` is an
    engine name to the key whose hash is stored under its tag; one is made at run time when empty.
    Returns the first planted key, its hash and its abbreviation."""
    engines = tagged or {"gemini": "sk-" + secrets.token_hex(16)}
    first = next(iter(engines.items()))
    key = first[1]
    row = {
        "key": key,
        "hash": hashlib.sha256(key.encode()).hexdigest(),
        "abbreviated": abbreviated(key),
    }

    async def make() -> None:
        owner = await cluster.connect("litellm", step.db_password, "litellm")
        try:
            await owner.execute(TABLE_SQL)
            await owner.execute(
                f"CREATE FUNCTION public.{PLANTED_FUNCTION}() RETURNS int LANGUAGE sql "
                "AS 'SELECT 1'"
            )
            # What a deployment from before the step's default privileges holds: a function PUBLIC
            # may run, however it got there (the step's earlier run has set the defaults by now, so
            # the grant is made by name: it is the shape the `REVOKE ... ON ALL FUNCTIONS` must see).
            await owner.execute(f"GRANT EXECUTE ON FUNCTION public.{PLANTED_FUNCTION}() TO PUBLIC")
            for engine, engine_key in engines.items():
                await owner.execute(
                    f'INSERT INTO "{TABLE}" (token, key_name, key_alias, metadata) '
                    "VALUES ($1,$2,$3,$4)",
                    hashlib.sha256(engine_key.encode()).hexdigest(),
                    abbreviated(engine_key),
                    "an-alias",
                    f'{{"osprey_engine": "{engine}"}}',
                )
            other = "sk-" + secrets.token_hex(16)
            await owner.execute(
                f'INSERT INTO "{TABLE}" (token, key_name, key_alias, metadata) '
                "VALUES ($1,$2,$3,'{}')",
                hashlib.sha256(other.encode()).hexdigest(),
                abbreviated(other),
                "not-ours",
            )
            await owner.execute(
                'INSERT INTO "LiteLLM_UserTable" VALUES ($1, $2)', "u1", "someone@example.org"
            )
        finally:
            await owner.close()

    asyncio.run(make())
    return row


def gateway_database(
    cluster: Cluster, step: Step, tagged: dict[str, str] | None = None
) -> dict[str, str]:
    """The step run before the gateway has made its table (as on a first start), the table made as
    the gateway's own role, and the step run again (the next `up`)."""
    first = step.run()
    assert first.returncode == 0, first.stderr
    row = make_gateway_table(cluster, step, tagged)
    second = step.run()
    assert second.returncode == 0, second.stderr
    return row
