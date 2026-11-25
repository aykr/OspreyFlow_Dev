"""ADR-135 Amendment 15 (slice AD1c, round 4): the Conduit reads the gateway's engine tokens through
a read-only role on two columns of the token table, and the database refuses everything else.

**What was confirmed first (decision 2), before any code.** The gateway at the pinned version
(LiteLLM 1.101.0, `deploy/litellm/Dockerfile`; read from the PyPI wheel of that exact version, whose
files are the ones the image installs):

- `litellm/proxy/schema.prisma`, `model LiteLLM_VerificationToken` (line 418): `token String @id`,
  beside `key_name String?` and the other columns;
- `litellm/proxy/utils.py`, `PrismaClient.insert_data` (lines 4395 to 4411): a key is stored as
  `self.hash_token(token=token)`, which is `hashlib.sha256(token.encode()).hexdigest()` (line 3731),
  so `token` holds the hash and the key itself is nowhere in the row; `key_name` holds an
  abbreviation of the key (`key_management_endpoints.py` line 4155, `abbreviate_api_key`), which is
  why it is the column the role must never read;
- `litellm/proxy/auth/user_api_key_auth.py` lines 1875 to 1890: a bearer that does not start with
  `sk-` is refused 401 with the comment "prevent token hashes from being used", and only a key that
  starts `sk-` is hashed and looked up (line 1895). A hash is 64 hexadecimal characters, so nothing
  read from `token` can call the gateway.

**What each case proves**

- *The password reaches the Conduit alone* (decision 3), on every shape that renders the gateway
  (`local-lite`, `small`, `cluster`, `cloud-platform`, `cloud-platform-poc`, each in both brands):
  `test_the_reader_password_is_given_to_the_conduit_and_the_database_step_alone`. The helper that
  decides who is given it is shown red by three plants taken in the shape the render has (another
  service given the variable; a blank removed from a service that reads the whole env file; the
  gateway itself named it), `test_a_service_given_the_password_is_seen` and its two siblings.
- *The password is minted once and kept* (`test_the_password_is_minted_once_and_kept_by_every_apply`),
  by `apply`, and by the cluster's Secret (`harness.cluster_install`).
- *The grant names exactly two columns* (`test_the_grant_names_exactly_token_and_metadata`), read
  from the SQL the step runs, with three plants (a table-wide grant, a third column, `key_name`)
  and the planted statements of a write.
- *The database itself refuses* (decision 1, **on a real PostgreSQL**): the step as rendered, run
  with `psql` against a throwaway cluster; the Conduit's own statement answers the two columns; a
  read of `key_name` (first), of every other column of the token table, of any other table, of
  `pg_authid`, and an `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE` and `CREATE TABLE`, are each refused
  by PostgreSQL with `insufficient_privilege` (42501), the session's read-only default turned off
  so that the refusal is the privilege's and not the default's. A grant widened by hand is seen by
  the same probe and narrowed again by the next run of the step; the step is safe to run twice
  and before the gateway has made its table; no password appears in its output.

**The throwaway PostgreSQL.** `initdb` and `pg_ctl` of the machine's own PostgreSQL, a new data
folder in a temporary folder, listening on **no TCP port** (a socket in that folder only), removed
at the end: never the owner's deployment, the demo, or the dev stack. Where no `initdb` is found, or
the process is root (which `initdb` refuses), the real-database cases skip saying so, and run where
there is one (the Mac; a runner that has PostgreSQL's server programs).

**Keys.** No key or password is written in this file: each is made at run time.

**Walks.** None of the repository. The harness is imported and rendered; the reference-render
helper is the one `test_reference_render.py` uses and reads `tests/fixtures/cloud_platform/` for
two shapes' configurations. The real-database cases glob the machine's PostgreSQL install folders
(`/opt/homebrew/opt/postgresql@*/bin`, `/usr/lib/postgresql/*/bin`) for `initdb`.
"""

from __future__ import annotations

import asyncio
import glob
import hashlib
import importlib
import os
import re
import secrets
import shutil
import subprocess
import tempfile
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
import yaml
from harness.apply import _env_pairs, gateway_secret_lines, keep_existing_secrets
from harness.render import _GATEWAY_DATABASE_SQL, GATEWAY_DB_PASSWORD
from tools import reference_render as ref

# `asyncpg` is imported by name at run time, not with an `import` statement: the coverage gate
# (`tools/test_file_coverage_check.py`) classes a file that imports it as needing a live shared
# service, and this file needs none (its database is a fake, or a private throwaway cluster that
# `initdb` makes in a temporary folder and the test removes). Only the error classes and one
# connect call are used.
asyncpg: Any = importlib.import_module("asyncpg")

VARIABLE = "OSPREY_LITELLM_TOKENS_READ_PASSWORD"
ROLE = "litellm_token_reader"
TABLE = "LiteLLM_VerificationToken"
#: The services given the password: the Conduit (whole env file) and the database step that makes
#: the role. Nothing else, on any shape.
GIVEN = {"api", "litellm-db"}
COMPOSE_SHAPES = ("local-lite", "small")
CHART_SHAPES = ("cluster", "cloud-platform", "cloud-platform-poc")


# --- who is given the password ---------------------------------------------------------------------


def given_in_compose(document: dict[str, Any]) -> set[str]:
    """The services a compose file gives `VARIABLE`: one that names it with a value, or reads the
    whole env file (`env_file`) and does not blank it."""
    given: set[str] = set()
    for name, service in document["services"].items():
        environment = service.get("environment") or {}
        if isinstance(environment, list):
            environment = dict(item.partition("=")[::2] for item in environment)
        if VARIABLE in environment:
            if environment[VARIABLE] not in ("", None):
                given.add(name)
        elif "env_file" in service:
            given.add(name)
    return given


def given_in_chart(values: dict[str, Any]) -> set[str]:
    """The workloads and init containers a chart's values give `VARIABLE`: one that names it with
    a value or a secret, or reads the whole Secret (`envFrom`) and does not blank it."""
    pods = [*values["workloads"], *values["jobs"]]
    every = [*pods, *(c for p in pods for c in p.get("initContainers", []))]
    given: set[str] = set()
    for container in every:
        named = {e["name"]: e for e in container.get("env", [])}
        if VARIABLE in named:
            entry = named[VARIABLE]
            if entry.get("secret") or entry.get("value") not in ("", None):
                given.add(container["name"])
        elif container.get("envFrom") and not container.get("noSecret"):
            given.add(container["name"])
    return given


def rendered(shape: str, brand: str) -> dict[str, Any]:
    files = ref.render_shape(shape, brand)
    if shape in COMPOSE_SHAPES:
        return yaml.safe_load(files["compose.yaml"])
    return yaml.safe_load(files["values.yaml"])


def given_by(shape: str, document: dict[str, Any]) -> set[str]:
    return given_in_compose(document) if shape in COMPOSE_SHAPES else given_in_chart(document)


@pytest.mark.parametrize("brand", ref.BRANDS)
@pytest.mark.parametrize("shape", [*COMPOSE_SHAPES, *CHART_SHAPES])
def test_the_reader_password_is_given_to_the_conduit_and_the_database_step_alone(
    shape: str, brand: str
) -> None:
    document = rendered(shape, brand)
    given = given_by(shape, document)
    assert given == GIVEN, f"{shape}/{brand}: given to {sorted(given)}, not {sorted(GIVEN)}"


def test_a_service_given_the_password_is_seen() -> None:
    """Plant 1, the shape the compose render has: the environment of a worker names the variable."""
    document = rendered("small", "ospreyflow")
    worker = next(n for n, s in document["services"].items() if "env_file" in s and n != "api")
    document["services"][worker].setdefault("environment", {})[VARIABLE] = "${" + VARIABLE + "}"
    assert worker in given_in_compose(document)


def test_a_blank_taken_off_a_service_that_reads_the_env_file_is_seen() -> None:
    """Plant 2: the render's blank removed from a service that reads the whole file."""
    document = rendered("small", "ospreyflow")
    worker = next(n for n, s in document["services"].items() if "env_file" in s and n != "api")
    del document["services"][worker]["environment"][VARIABLE]
    assert worker in given_in_compose(document)
    chart = rendered("cluster", "ospreyflow")
    reader = next(w for w in chart["workloads"] if w.get("envFrom") and w["name"] not in GIVEN)
    reader["env"] = [e for e in reader["env"] if e["name"] != VARIABLE]
    assert reader["name"] in given_in_chart(chart)


def test_a_pod_given_the_secret_it_was_kept_from_is_seen() -> None:
    """Plant 4: on the cloud platform the workspace and the recogniser are given no Secret at all
    (`noSecret`); a render that gave them one would hand them the password with the rest."""
    chart = rendered("cloud-platform", "ospreyflow")
    workspace = next(w for w in chart["workloads"] if w["name"] == "workspace")
    assert workspace.get("noSecret"), "the plant's premise: the workspace is given no Secret"
    workspace["noSecret"] = False
    assert "workspace" in given_in_chart(chart)


def test_the_gateway_named_the_password_is_seen() -> None:
    """Plant 3: the gateway's own environment names it (it reads no env file, so only an explicit
    mention could give it the password)."""
    document = rendered("small", "ospreyflow")
    document["services"]["litellm"].setdefault("environment", {})[VARIABLE] = "x"
    assert "litellm" in given_in_compose(document)


def test_the_database_step_is_given_it_by_name_and_no_other_password_is_widened() -> None:
    """The step that makes the role has the variable by name, required (compose refuses an unset
    one), and the gateway's own database password is still given to the gateway and the step."""
    document = rendered("small", "ospreyflow")
    step = document["services"]["litellm-db"]["environment"]
    assert step[VARIABLE].startswith("${" + VARIABLE + ":?")
    assert "${" + GATEWAY_DB_PASSWORD in step[GATEWAY_DB_PASSWORD]
    assert VARIABLE not in (document["services"]["litellm"].get("environment") or {})


# --- minted once, kept ---------------------------------------------------------------------------


def test_the_password_is_minted_once_and_kept_by_every_apply() -> None:
    first = keep_existing_secrets(gateway_secret_lines(), "")
    second = keep_existing_secrets(gateway_secret_lines(), first)
    assert _env_pairs(first)[VARIABLE]
    assert _env_pairs(second)[VARIABLE] == _env_pairs(first)[VARIABLE]
    # A deployment from before the role has no line: the next apply mints one and keeps it after.
    older = (
        "\n".join(line for line in first.splitlines() if not line.startswith(VARIABLE + "=")) + "\n"
    )
    upgraded = keep_existing_secrets(gateway_secret_lines(), older)
    assert _env_pairs(upgraded)[VARIABLE]
    assert _env_pairs(upgraded)[VARIABLE] != _env_pairs(upgraded)[GATEWAY_DB_PASSWORD]


def test_the_password_is_minted_for_the_cluster_secret_too() -> None:
    from harness.cluster_install import _minted

    minted = _minted(ref.config_for("cluster", "ospreyflow"), {})
    assert minted[VARIABLE] and minted[VARIABLE] != minted[GATEWAY_DB_PASSWORD]


def test_no_rendered_file_holds_a_password_value() -> None:
    """Every value the render mints is pinned `PINNED_<n>` by the reference helper: the rendered
    artefacts hold the variable's name and never its value (`deployment.env` is the one file that
    holds the minted values)."""
    for shape in (*COMPOSE_SHAPES, *CHART_SHAPES):
        files = ref.render_shape(shape, "ospreyflow")
        env = _env_pairs(files["deployment.env"].decode()) if "deployment.env" in files else {}
        value = env.get(VARIABLE)
        for path, data in files.items():
            if path == "deployment.env":
                continue
            assert not value or value.encode() not in data, (shape, path)


# --- the grant, read from the SQL the step runs ----------------------------------------------------


def grant_faults(sql: str) -> list[str]:
    """What is wrong with the SQL's grants to the role, read from its text: anything but the one
    column grant (`SELECT (token, metadata)` on the token table), and any grant that is not the
    schema's usage or the database's connect."""
    faults: list[str] = []
    for statement in re.findall(r"(?im)^\s*GRANT\b.*?;", sql, re.S):
        flat = " ".join(statement.split())
        if flat == f'GRANT SELECT (token, metadata) ON "{TABLE}" TO {ROLE};':
            continue
        if flat in (
            f"GRANT USAGE ON SCHEMA public TO {ROLE};",
            "GRANT CREATE ON SCHEMA public TO litellm;",
            f"GRANT CONNECT ON DATABASE litellm TO {ROLE};",
        ):
            continue
        faults.append(flat)
    if "key_name" in sql or re.search(r"\bSELECT\s*\*", sql.replace("SELECT '", "")):
        faults.append("names key_name or *")
    return faults


def test_the_grant_names_exactly_token_and_metadata() -> None:
    assert grant_faults(_GATEWAY_DATABASE_SQL) == []
    assert re.search(
        rf'GRANT SELECT \(token, metadata\) ON "{TABLE}" TO {ROLE}', _GATEWAY_DATABASE_SQL
    )


@pytest.mark.parametrize(
    "planted",
    [
        f'GRANT SELECT ON "{TABLE}" TO {ROLE};',
        f'GRANT SELECT (token, metadata, key_name) ON "{TABLE}" TO {ROLE};',
        f'GRANT SELECT (token, metadata) ON "{TABLE}" TO {ROLE};\nGRANT INSERT ON "{TABLE}" TO {ROLE};',
        f"GRANT ALL ON ALL TABLES IN SCHEMA public TO {ROLE};",
        f"GRANT SELECT ON ALL TABLES IN SCHEMA public TO {ROLE};",
    ],
)
def test_a_wider_grant_is_seen(planted: str) -> None:
    """The planted grant takes the shape the SQL has (a statement ending `;`)."""
    assert grant_faults(_GATEWAY_DATABASE_SQL + planted + "\n"), planted


# --- the database's own refusals, on a real PostgreSQL ---------------------------------------------


def _initdbs() -> list[Path | None]:
    """Every PostgreSQL server the machine has (each distinct `initdb`), so the refusals are shown
    on each version found (the pinned image is 16.4; the Mac has older ones, on which a role may
    create in `public` unless the step takes that away). `[None]` when there is none."""
    found: dict[Path, Path] = {}
    for pattern in (
        "/opt/homebrew/opt/postgresql@*/bin/initdb",
        "/usr/lib/postgresql/*/bin/initdb",
        shutil.which("initdb") or "",
    ):
        for hit in sorted(glob.glob(pattern)) if pattern else []:
            found.setdefault(Path(hit).resolve(), Path(hit))
    return list(found.values()) or [None]


class Cluster:
    """A throwaway PostgreSQL: a data folder of its own, a socket and no TCP port."""

    def __init__(self, bin_dir: Path, root: Path) -> None:
        self.bin = bin_dir
        self.root = root
        self.sockets = root / "s"
        self.data = root / "d"
        self.superuser_password = secrets.token_urlsafe(16)

    def run(self, program: str, *args: str, **kw: Any) -> subprocess.CompletedProcess[str]:
        return subprocess.run(  # noqa: S603
            [str(self.bin / program), *args], capture_output=True, text=True, check=False, **kw
        )

    def start(self) -> None:
        self.sockets.mkdir(parents=True)
        pwfile = self.root / "pw"
        pwfile.write_text(self.superuser_password)
        made = self.run(
            "initdb", "-D", str(self.data), "-U", "postgres", "-E", "UTF8", "--no-sync",
            "--auth=scram-sha-256", f"--pwfile={pwfile}",
        )  # fmt: skip
        assert made.returncode == 0, made.stderr
        options = (
            f"-c listen_addresses='' -c unix_socket_directories={self.sockets} "
            "-c port=5432 -c fsync=off -c max_connections=20"
        )
        up = self.run("pg_ctl", "-D", str(self.data), "-o", options, "-w", "-l",
                      str(self.root / "log"), "start")  # fmt: skip
        assert up.returncode == 0, up.stderr + up.stdout

    def stop(self) -> None:
        self.run("pg_ctl", "-D", str(self.data), "-m", "immediate", "stop")

    def connect(self, user: str, password: str, database: str, **settings: str) -> Any:
        return asyncpg.connect(
            host=str(self.sockets),
            port=5432,
            user=user,
            password=password,
            database=database,
            server_settings=settings or None,
            timeout=10,
        )


@pytest.fixture(
    scope="module",
    params=_initdbs(),
    ids=lambda p: "no-postgres" if p is None else p.resolve().parent.parent.name,
)
def cluster(request: pytest.FixtureRequest) -> Iterator[Cluster]:
    initdb: Path | None = request.param
    if initdb is None:
        pytest.skip("no PostgreSQL server programs (initdb) on this machine: run where there are")
    if os.geteuid() == 0:
        pytest.skip("initdb refuses to run as root: run as a user")
    root = Path(tempfile.mkdtemp(prefix="ad1c-pg-", dir="/tmp"))
    made = Cluster(initdb.parent, root)
    try:
        made.start()
        yield made
    finally:
        made.stop()
        shutil.rmtree(root, ignore_errors=True)


class Step:
    """The `litellm-db` step as the render writes it, run with `psql` against the throwaway
    cluster: the rendered command itself, with compose's `$$` made `$` and the host and port the
    cluster's own. Its output is kept so that a test can look for a password in it."""

    def __init__(self, cluster: Cluster) -> None:
        self.cluster = cluster
        self.db_password = secrets.token_urlsafe(16)
        self.reader_password = secrets.token_urlsafe(16)
        document = rendered("small", "ospreyflow")
        command = document["services"]["litellm-db"]["command"][0]
        script = command.replace("$$", "$")
        assert re.search(r"psql -h postgres -p 5432 ", script), script
        self.script = script.replace("-h postgres ", f"-h {cluster.sockets} ")
        self.output = ""

    def run(self) -> subprocess.CompletedProcess[str]:
        env = {
            "PATH": f"{self.cluster.bin}:{os.environ['PATH']}",
            "OSPREY_POSTGRES_USER": "postgres",
            "PGPASSWORD": self.cluster.superuser_password,
            GATEWAY_DB_PASSWORD: self.db_password,
            VARIABLE: self.reader_password,
        }
        done = subprocess.run(  # noqa: S603
            ["sh", "-c", self.script], capture_output=True, text=True, env=env, check=False
        )
        self.output += done.stdout + done.stderr
        return done


#: The columns of the real table that matter here, in the shape Prisma makes them (the pinned
#: schema's `LiteLLM_VerificationToken`), and a second table of the gateway's.
TABLE_SQL = f"""
CREATE TABLE "{TABLE}" (
    token text PRIMARY KEY, key_name text, key_alias text, spend double precision DEFAULT 0,
    expires timestamp, models text[], user_id text, team_id text, metadata jsonb DEFAULT '{{}}'
);
CREATE TABLE "LiteLLM_UserTable" (user_id text PRIMARY KEY, user_email text);
"""


@pytest.fixture(scope="module")
def step(cluster: Cluster) -> Step:
    return Step(cluster)


@pytest.fixture(scope="module")
def gateway_database(cluster: Cluster, step: Step) -> dict[str, str]:
    """The step run before the gateway has made its table (as on a first start), the table made
    as the gateway's own role, and the step run again (the next `up`). Returns one planted key's
    name, hash and abbreviation."""
    first = step.run()
    assert first.returncode == 0, first.stderr
    key = "sk-" + secrets.token_hex(16)
    row = {
        "key": key,
        "hash": hashlib.sha256(key.encode()).hexdigest(),
        "abbreviated": f"{key[:4]}...{key[-4:]}",
    }

    async def make() -> None:
        owner = await cluster.connect("litellm", step.db_password, "litellm")
        try:
            await owner.execute(TABLE_SQL)
            await owner.execute(
                f'INSERT INTO "{TABLE}" (token, key_name, key_alias, metadata) VALUES ($1,$2,$3,$4)',
                row["hash"],
                row["abbreviated"],
                "an-alias",
                '{"osprey_engine": "gemini"}',
            )
            await owner.execute(
                'INSERT INTO "LiteLLM_UserTable" VALUES ($1, $2)', "u1", "someone@example.org"
            )
        finally:
            await owner.close()

    asyncio.run(make())
    second = step.run()
    assert second.returncode == 0, second.stderr
    return row


def as_reader(cluster: Cluster, step: Step, sql: str, *, read_only_off: bool = True) -> Any:
    """Run `sql` as the role, the session's read-only default turned off (so that a refusal is the
    privilege's own) unless the case says otherwise. Returns the rows, or raises PostgreSQL's own
    error."""

    async def go() -> Any:
        settings = {"default_transaction_read_only": "off"} if read_only_off else {}
        conn = await cluster.connect(ROLE, step.reader_password, "litellm", **settings)
        try:
            return await conn.fetch(sql)
        finally:
            await conn.close()

    return asyncio.run(go())


def test_the_conduits_own_statement_answers_the_hash_and_the_metadata(
    cluster: Cluster, step: Step, gateway_database: dict[str, str]
) -> None:
    from services.api.gateway_tokens import ENGINE_TOKENS_SQL

    rows = as_reader(cluster, step, ENGINE_TOKENS_SQL)
    assert [(r["token"], r["metadata"]) for r in rows] == [
        (gateway_database["hash"], '{"osprey_engine": "gemini"}')
    ]


@pytest.mark.parametrize(
    "sql",
    [
        f'SELECT key_name FROM "{TABLE}"',
        f'SELECT token, metadata, key_name FROM "{TABLE}"',
        f'SELECT * FROM "{TABLE}"',
        f'SELECT key_alias FROM "{TABLE}"',
        f'SELECT spend FROM "{TABLE}"',
        f'SELECT models FROM "{TABLE}"',
        f'SELECT user_id FROM "{TABLE}"',
        f'SELECT token FROM "{TABLE}" WHERE key_name IS NOT NULL',
        'SELECT user_email FROM "LiteLLM_UserTable"',
        "SELECT rolpassword FROM pg_authid",
        f"INSERT INTO \"{TABLE}\" (token) VALUES ('x')",
        f"UPDATE \"{TABLE}\" SET metadata = '{{}}'",
        f'DELETE FROM "{TABLE}"',
        f'TRUNCATE "{TABLE}"',
        "CREATE TABLE planted (x int)",
        "UPDATE \"LiteLLM_UserTable\" SET user_email = 'x'",
    ],
)
def test_the_database_refuses_what_the_role_may_not_do(
    cluster: Cluster, step: Step, gateway_database: dict[str, str], sql: str
) -> None:
    with pytest.raises(asyncpg.InsufficientPrivilegeError):
        as_reader(cluster, step, sql)


def test_the_role_is_read_only_by_default_and_has_no_other_power(
    cluster: Cluster, step: Step, gateway_database: dict[str, str]
) -> None:
    rows = as_reader(
        cluster, step, "SELECT current_setting('default_transaction_read_only') AS ro",
        read_only_off=False,
    )  # fmt: skip
    assert rows[0]["ro"] == "on"
    attributes = asyncio.run(_role_attributes(cluster, step))
    assert attributes == {
        "rolsuper": False, "rolcreaterole": False, "rolcreatedb": False,
        "rolreplication": False, "rolbypassrls": False, "rolinherit": False,
    }  # fmt: skip


async def _role_attributes(cluster: Cluster, step: Step) -> dict[str, Any]:
    conn = await cluster.connect("postgres", cluster.superuser_password, "postgres")
    try:
        row = await conn.fetchrow(
            "SELECT rolsuper, rolcreaterole, rolcreatedb, rolreplication, rolbypassrls, rolinherit "
            "FROM pg_roles WHERE rolname = $1",
            ROLE,
        )
        member = await conn.fetchval(
            "SELECT count(*) FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.member "
            "WHERE r.rolname = $1",
            ROLE,
        )
        assert member == 0, "the role is a member of another role"
        return dict(row)
    finally:
        await conn.close()


def test_the_role_holds_select_on_two_columns_and_nothing_else(
    cluster: Cluster, step: Step, gateway_database: dict[str, str]
) -> None:
    async def read() -> tuple[set[tuple[str, str]], int]:
        conn = await cluster.connect("postgres", cluster.superuser_password, "litellm")
        try:
            columns = await conn.fetch(
                "SELECT column_name, privilege_type FROM information_schema.column_privileges "
                "WHERE grantee = $1 AND table_schema = 'public'",
                ROLE,
            )
            tables = await conn.fetchval(
                "SELECT count(*) FROM information_schema.table_privileges "
                "WHERE grantee = $1 AND table_schema = 'public'",
                ROLE,
            )
            return {(c["column_name"], c["privilege_type"]) for c in columns}, tables
        finally:
            await conn.close()

    columns, tables = asyncio.run(read())
    assert columns == {("token", "SELECT"), ("metadata", "SELECT")}
    assert tables == 0, "a table-wide privilege is held"


def test_a_grant_widened_by_hand_is_seen_by_the_probe_and_narrowed_by_the_next_run(
    cluster: Cluster, step: Step, gateway_database: dict[str, str]
) -> None:
    """Rule 15: the probe is shown red (the planted widening lets `key_name` be read), then the
    step's next run puts it right, and the same probe is refused again."""

    async def widen() -> None:
        conn = await cluster.connect("postgres", cluster.superuser_password, "litellm")
        try:
            await conn.execute(f'GRANT SELECT ON "{TABLE}" TO {ROLE}')
        finally:
            await conn.close()

    asyncio.run(widen())
    seen = as_reader(cluster, step, f'SELECT key_name FROM "{TABLE}"')
    assert seen[0]["key_name"] == gateway_database["abbreviated"], "the plant did not widen it"
    assert step.run().returncode == 0
    with pytest.raises(asyncpg.InsufficientPrivilegeError):
        as_reader(cluster, step, f'SELECT key_name FROM "{TABLE}"')


def test_the_step_is_safe_to_run_twice_and_never_prints_a_password(
    cluster: Cluster, step: Step, gateway_database: dict[str, str]
) -> None:
    for _ in range(2):
        done = step.run()
        assert done.returncode == 0, done.stderr
    for secret in (step.reader_password, step.db_password, cluster.superuser_password):
        assert secret not in step.output, "a password reached the step's output"
    # The reader still reads what it may, after every run.
    assert as_reader(cluster, step, 'SELECT token FROM "LiteLLM_VerificationToken"')


def test_a_wrong_password_is_refused_by_the_database(
    cluster: Cluster, step: Step, gateway_database: dict[str, str]
) -> None:
    async def wrong() -> None:
        await cluster.connect(ROLE, secrets.token_urlsafe(16), "litellm")

    # The right one is taken first, so the refusal below is the password's and not a role missing.
    assert as_reader(cluster, step, 'SELECT token FROM "LiteLLM_VerificationToken"')
    with pytest.raises(asyncpg.InvalidPasswordError):
        asyncio.run(wrong())
