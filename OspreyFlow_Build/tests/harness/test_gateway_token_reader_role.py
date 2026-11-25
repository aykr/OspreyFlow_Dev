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

**The throwaway PostgreSQL, through slice AD1d's one helper** (`tests/private_postgres.py`,
`running_postgres`): a private server in a temporary folder on a loopback port the port guard does
not reserve, removed at the end; never the owner's deployment, the demo, or the dev stack. The set-up
on top of it (the logins, the step, the gateway's table) is `tests/gateway_reader_database.py`. Every
case runs on **each PostgreSQL version the machine has** (a Mac may hold 14 and 15; the pinned image is
16.4) and as **each login a deployment has**: the bootstrap superuser, and the managed shape (a
login with `CREATEROLE` and `CREATEDB` and no superuser, running the step as the cloud-platform render
rewrites it). A server more permissive than the real one hides a fault for the real one (rule 15):
the round-4 verifier found the step stopping the gateway on a managed server, which no case could see
because every case ran as the bootstrap superuser. Where no `initdb` is found, or the process is root,
the real-database cases skip saying so.

**The step names no attribute a managed login may not set** (`test_the_step_names_no_attribute_a_
managed_login_may_not_set`, shown red by five plants), and `test_a_reader_role_the_login_may_not_
alter_does_not_stop_the_gateway` shows the step exiting 0 when the reader role cannot be changed.
One refusal cannot hold on a managed server before PostgreSQL 15 (a table made in `public`: only the
schema's owner can take PUBLIC's grant away); that case skips there, in words, and is reported.

**Round 6: the reader's password is in no SQL the server is sent** (the round-5 verifier's finding).
psql puts `:'rpw'` into the statement it sends, and PostgreSQL logs a statement it refuses in full
(and every statement under `log_statement`): the password reached the server's log. The step now
sends a SCRAM-SHA-256 verifier made in the step itself, and the password is read only by the
command that makes it. Each case below runs on the private server with `log_statement = 'all'` and
`log_min_error_statement = error`:

- `test_no_log_line_holds_the_reader_password` (on success: the step rerun, every run so far) and,
  for a refused statement, `test_a_reader_role_the_login_may_not_alter_does_not_stop_the_gateway`
  (the log holds the refused `ALTER ROLE`, and not the password); each red on round 5's step;
- `test_the_log_check_sees_a_password_a_statement_carried` (rule 15: the reader of the log finds a
  password a statement carried); `test_the_reader_holds_a_scram_verifier_and_its_password_is_not_
  stored_plainly`; the reader still logs in with the password (every real-database case);
- `test_no_statement_of_the_step_carries_the_reader_password` and its plants, read from the rendered
  step: no psql variable, `-v` or `printenv` carries it, and no variable sent in a statement but the
  gateway's own `pw` and the verifier `rv`.

**Not this round's, and said:** the gateway's own role's password (`ALTER ROLE litellm ... :'pw'`)
is sent the same way and logged the same way; so is Keycloak's. Neither is the reader's, and no
case here claims them: the log checks look for the reader's password alone.

**Keys.** No key or password is written in this file: each is made at run time.

**Walks.** None of the repository. The harness is imported and rendered; the reference-render
helper is the one `test_reference_render.py` uses and reads `tests/fixtures/cloud_platform/` for
two shapes' configurations. The real-database cases look for `initdb` as the helper does (`PATH`,
Homebrew's `postgresql@*`, `/usr/lib/postgresql/*`).
"""

from __future__ import annotations

import asyncio
import re
import secrets
from collections.abc import Iterator
from typing import Any

import asyncpg
import pytest
import yaml
from harness.apply import _env_pairs, gateway_secret_lines, keep_existing_secrets
from harness.render import _GATEWAY_DATABASE_SQL, GATEWAY_DB_PASSWORD
from tools import reference_render as ref

from tests.gateway_reader_database import (
    LOGINS,
    TABLE,
    Cluster,
    Step,
    server_bins,
    server_first,
)
from tests.gateway_reader_database import (
    gateway_database as make_database,
)
from tests.private_postgres import running_postgres

VARIABLE = "OSPREY_LITELLM_TOKENS_READ_PASSWORD"
ROLE = "litellm_token_reader"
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
    """The step that makes the role has the variable by name, **optional** (`:-`: a deployment from
    before the role holds none, and a required name would refuse its upgrade, which never mints a
    secret; with it empty the role keeps no password and the Conduit says to run `apply`), and the
    gateway's own database password is still given to the gateway and the step."""
    document = rendered("small", "ospreyflow")
    step = document["services"]["litellm-db"]["environment"]
    assert step[VARIABLE].startswith("${" + VARIABLE + ":-")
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


# --- the step names no attribute a login that is not a superuser may not set ----------------------

#: What PostgreSQL refuses to a login that is not a superuser, even when the attribute is turned
#: *off* in an `ALTER ROLE` (a managed server's login is not one; `harness/cloud_platform`,
#: `_grant_what_it_owns`): `SUPERUSER`, `REPLICATION` and `BYPASSRLS` are named only by a superuser
#: (PostgreSQL 16: only by a role that holds them), and `CREATEDB` and `CREATEROLE` only by a login
#: that holds them. A new role has none of them by default, so the step names none.
FORBIDDEN_ATTRIBUTES = re.compile(
    r"\b(NO)?(SUPERUSER|REPLICATION|BYPASSRLS|CREATEDB|CREATEROLE|INHERIT)\b", re.IGNORECASE
)


def role_attribute_faults(sql: str) -> list[str]:
    """Every `CREATE ROLE`/`ALTER ROLE` of the SQL (the text a `\\gexec` sends included) that names an
    attribute a managed server's login may not set, read from the SQL the step runs."""
    faults: list[str] = []
    for line in sql.splitlines():
        if re.search(r"\b(CREATE|ALTER)\s+ROLE\b", line, re.IGNORECASE):
            for found in FORBIDDEN_ATTRIBUTES.finditer(line):
                faults.append(f"{line.strip()} names {found.group(0)}")
    return faults


def test_the_step_names_no_attribute_a_managed_login_may_not_set() -> None:
    assert role_attribute_faults(_GATEWAY_DATABASE_SQL) == []
    # The role is still made, with a login and the read-only default, and its password still set
    # from the environment by psql's own quoting.
    assert f"CREATE ROLE {ROLE} LOGIN" in _GATEWAY_DATABASE_SQL
    assert f"ALTER ROLE {ROLE} PASSWORD :'rv'" in _GATEWAY_DATABASE_SQL


@pytest.mark.parametrize(
    "planted",
    [
        f"ALTER ROLE {ROLE} WITH LOGIN NOSUPERUSER NOCREATEDB PASSWORD :'rv';",
        f"ALTER ROLE {ROLE} NOREPLICATION;",
        f"ALTER ROLE {ROLE} WITH NOBYPASSRLS;",
        f"ALTER ROLE {ROLE} NOINHERIT;",
        f"SELECT 'CREATE ROLE {ROLE} LOGIN NOCREATEROLE' WHERE true\\gexec",
    ],
)
def test_an_attribute_a_managed_login_may_not_set_is_seen(planted: str) -> None:
    """Rule 15: planted in the shape the SQL has, one statement to a line."""
    assert role_attribute_faults(_GATEWAY_DATABASE_SQL + planted + "\n"), planted


# --- the password is never in any SQL the server is sent (round 6, row 1) ------------------------------
#
# psql substitutes `:'name'` as a quoted literal into the statement it sends, and PostgreSQL writes a
# statement it refuses (and, with `log_statement`, every statement) to its log, in full. A password
# given that way is in the log, on a managed server in the provider's. The step therefore sends a
# SCRAM-SHA-256 *verifier* made on the client; the password itself is read only by the command that
# makes the verifier, from the environment.

#: The psql variables the step sends in a statement: the gateway's own role (its password is the
#: gateway's, outside this round) and the reader's verifier.
VERIFIER_VARIABLES = {"pw", "rv"}


def plaintext_faults(script: str) -> list[str]:
    """Where the rendered step could hand the reader's password to psql or the server: a psql
    variable set from it (`-v`, `\\set`, `printenv`), or its name anywhere outside the one command
    that makes the verifier (`$ENV{...}` in the heredoc that ends at `PL`)."""
    faults: list[str] = []
    outside = re.sub(r"<<'PL'\n.*?\nPL\n", "", script, flags=re.DOTALL)
    for line in outside.splitlines():
        if VARIABLE in line:
            faults.append(f"names the password outside the verifier's command: {line.strip()}")
        if "printenv" in line:
            faults.append(f"reads an environment variable into psql: {line.strip()}")
    sql = script.split("<<'SQL'", 1)[-1]
    for found in re.finditer(r":'(\w+)'", sql):
        if found.group(1) not in VERIFIER_VARIABLES:
            faults.append(f"sends the psql variable {found.group(1)!r}, which is not a verifier")
    return faults


def test_no_statement_of_the_step_carries_the_reader_password() -> None:
    from tests.gateway_reader_database import step_command

    assert plaintext_faults(step_command()) == []
    assert "SCRAM-SHA-256" in step_command(), "the verifier is not made in the step itself"


@pytest.mark.parametrize(
    "planted",
    [
        # The step as it was in round 5, in the shape it had.
        f"\\set rpw `printenv {VARIABLE}`\nALTER ROLE {ROLE} PASSWORD :'rpw';\n",
        f"ALTER ROLE {ROLE} PASSWORD :'rpw';\n",
        f"\\set rv `printenv {VARIABLE}`\n",
    ],
)
def test_a_password_sent_in_a_statement_is_seen(planted: str) -> None:
    """Rule 15: the plants are the lines the step had, put before the rendered step's closing
    `SQL`; and the password named on psql's command line."""
    from tests.gateway_reader_database import step_command

    script = step_command()
    head, tail = script.rsplit("\nSQL", 1)
    assert plaintext_faults(head + "\n" + planted + "SQL" + tail), planted
    on_the_command_line = script.replace(" <<'SQL'", f' -v rpw="${VARIABLE}" <<' + "'SQL'", 1)
    assert plaintext_faults(on_the_command_line)


# --- the database's own refusals, on a real PostgreSQL ---------------------------------------------


@pytest.fixture(
    scope="module",
    params=[(login, found) for found in server_bins() for login in LOGINS],
    ids=lambda p: f"{p[0]}-" + ("no-postgres" if p[1] is None else p[1].resolve().parent.name),
)
def cluster(
    request: pytest.FixtureRequest, tmp_path_factory: pytest.TempPathFactory
) -> Iterator[Cluster]:
    """A private PostgreSQL (`tests/private_postgres.py`) of each version the machine has, the step
    run as each login a deployment has: the bootstrap superuser, and the managed shape (`CREATEROLE`
    and `CREATEDB`, no superuser)."""
    login, directory = request.param
    with (
        server_first(directory),
        running_postgres(tmp_path_factory.mktemp("ad1c-role")) as running,
    ):
        made = Cluster(running, login)
        made.start()
        yield made


@pytest.fixture(scope="module")
def step(cluster: Cluster) -> Step:
    return Step(cluster)


@pytest.fixture(scope="module")
def gateway_database(cluster: Cluster, step: Step) -> dict[str, str]:
    """The step run before the gateway has made its table (as on a first start), the table made
    as the gateway's own role, and the step run again (the next `up`). Returns one planted key's
    name, hash and abbreviation."""
    return make_database(cluster, step)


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
    if sql.startswith("CREATE TABLE") and cluster.login == "managed" and cluster.major < 15:
        pytest.skip(
            "before PostgreSQL 15 every role may create in `public` (PUBLIC's grant), and only the "
            "schema's owner can revoke it: a managed login does not own `public` there, so the step "
            "cannot take it away. The role stays read-only by default and reads and writes none of "
            "the gateway's data; the pinned image (16.4) and every server from 15 refuse it"
        )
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
        "rolreplication": False, "rolbypassrls": False,
    }  # fmt: skip


async def _role_attributes(cluster: Cluster, step: Step) -> dict[str, Any]:
    conn = await cluster.connect("postgres", cluster.superuser_password, "postgres")
    try:
        row = await conn.fetchrow(
            "SELECT rolsuper, rolcreaterole, rolcreatedb, rolreplication, rolbypassrls "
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


def test_the_gateways_own_role_and_database_work_after_the_step(
    cluster: Cluster, step: Step, gateway_database: dict[str, str]
) -> None:
    """The step as each login runs it leaves the gateway what it needs: its own role logs in with
    the password the step set, owns its database, and made and writes its own table."""

    async def read() -> tuple[str, int]:
        conn = await cluster.connect("litellm", step.db_password, "litellm")
        try:
            owner = await conn.fetchval(
                "SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname = 'litellm'"
            )
            return owner, await conn.fetchval(f'SELECT count(*) FROM "{TABLE}"')
        finally:
            await conn.close()

    owner, rows = asyncio.run(read())
    assert owner == "litellm"
    assert rows >= 1


# --- the server's own log, on a real PostgreSQL (round 6, row 1) -------------------------------------


def logged(cluster: Cluster, secret: str) -> list[str]:
    """The lines of the private server's log that hold `secret`, with `log_statement = 'all'` and
    `log_min_error_statement = error` (the cluster sets both): `[]` when none does."""
    return [line.strip()[:60] for line in cluster.server_log.splitlines() if secret in line]


def test_no_log_line_holds_the_reader_password(
    cluster: Cluster, step: Step, gateway_database: dict[str, str]
) -> None:
    """The step run again here (a rerun at the next `up`), and every run so far: the password is in
    no line of the server's log, on success. The role does get a password (it logs in, below), and
    the log does hold the step's statements (the check is not blind)."""
    assert step.run().returncode == 0
    assert f"ALTER ROLE {ROLE}" in cluster.server_log, "the server's log holds no step statement"
    assert logged(cluster, step.reader_password) == [], "the reader's password is in the log"
    assert as_reader(cluster, step, 'SELECT token FROM "LiteLLM_VerificationToken"')


def test_the_log_check_sees_a_password_a_statement_carried(cluster: Cluster) -> None:
    """Rule 15: a password sent in a statement, as round 5's step sent the reader's, is found in the
    log by the check above (the same server, the same reader of the log)."""
    planted = secrets.token_urlsafe(16)

    async def send() -> None:
        conn = await cluster.connect("postgres", cluster.superuser_password, "postgres")
        try:
            await conn.execute(
                f"CREATE ROLE planted_{secrets.token_hex(4)} LOGIN PASSWORD '{planted}'"
            )
        finally:
            await conn.close()

    asyncio.run(send())
    assert logged(cluster, planted), "a password in a logged statement was not seen in the log"


def test_the_reader_holds_a_scram_verifier_and_its_password_is_not_stored_plainly(
    cluster: Cluster, step: Step, gateway_database: dict[str, str]
) -> None:
    async def stored() -> str:
        conn = await cluster.connect("postgres", cluster.superuser_password, "postgres")
        try:
            return str(
                await conn.fetchval("SELECT rolpassword FROM pg_authid WHERE rolname = $1", ROLE)
            )
        finally:
            await conn.close()

    verifier = asyncio.run(stored())
    assert re.fullmatch(
        r"SCRAM-SHA-256\$4096:[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+", verifier
    ), "the role's password is not a SCRAM-SHA-256 verifier"
    assert step.reader_password not in verifier


def test_a_reader_role_the_login_may_not_alter_does_not_stop_the_gateway(
    tmp_path_factory: pytest.TempPathFactory,
) -> None:
    """The step never stops the gateway on a managed server (the comment on the SQL says so): a
    reader role that already exists with an attribute the managed login may not touch (made by a
    superuser, as a managed server's own operator might) is refused by PostgreSQL, and the step
    still exits 0 with the gateway's role and database made. On a server of one's own the same
    step runs as a superuser and sets it right; nothing here widens what the role can read."""
    with running_postgres(tmp_path_factory.mktemp("ad1c-role-planted")) as running:
        planted = Cluster(running, "managed")
        planted.start()

        async def plant() -> None:
            conn = await planted.connect("postgres", planted.superuser_password, "postgres")
            try:
                await conn.execute(f"CREATE ROLE {ROLE} LOGIN SUPERUSER")
            finally:
                await conn.close()

        asyncio.run(plant())
        planted_step = Step(planted)
        done = planted_step.run()
        assert done.returncode == 0, done.stderr

        async def gateway_role_works() -> str:
            conn = await planted.connect("litellm", planted_step.db_password, "litellm")
            try:
                return str(await conn.fetchval("SELECT current_user"))
            finally:
                await conn.close()

        assert asyncio.run(gateway_role_works()) == "litellm"
        for secret in (planted_step.reader_password, planted_step.db_password):
            assert secret not in planted_step.output
        # The refused statement is in the server's log in full (`log_min_error_statement = error`):
        # the log shows it was refused, and holds no password of the reader's.
        refused = [
            line for line in planted.server_log.splitlines()
            if "STATEMENT:" in line and f"ALTER ROLE {ROLE}" in line
        ]  # fmt: skip
        assert refused, "the refusal and its statement were not logged: the check below is blind"
        assert logged(planted, planted_step.reader_password) == [], (
            "the reader's password is in the server's log, in the statement it refused"
        )


# --- a deployment from before the role: no password given (AD1c round 8) ---------------------------


@pytest.mark.parametrize("login", ["superuser", "managed"])
def test_with_no_password_given_the_step_exits_0_and_the_role_cannot_log_in(
    login: str, tmp_path_factory: pytest.TempPathFactory
) -> None:
    """A deployment made before the role holds no password for it, and `ospreyflow update` and
    `start --build` mint none (ADR-114 Amendment 39), so the compose file gives the step an empty
    one (`${...:-}`). On a real PostgreSQL, as each login a deployment has: the step still exits 0
    (the gateway's own role and database are made, as it needs), says in words that the role has no
    password, leaves the role with **none stored** (it cannot log in, whatever is tried), and the
    Conduit's own statement is refused for want of a login, never answered. Red if the step were to
    stop on it, to store an empty password, or to leave the role able to log in."""
    with running_postgres(tmp_path_factory.mktemp("ad1c-role-nopassword")) as running:
        bare = Cluster(running, login)
        bare.start()
        bare_step = Step(bare)
        bare_step.reader_password = ""
        done = bare_step.run()
        assert done.returncode == 0, done.stderr
        assert "the token reader role has no password" in done.stderr

        async def look() -> tuple[object, str]:
            conn = await bare.connect("postgres", bare.superuser_password, "postgres")
            try:
                stored = await conn.fetchval(
                    "SELECT rolpassword FROM pg_authid WHERE rolname = $1", ROLE
                )
            finally:
                await conn.close()
            own = await bare.connect("litellm", bare_step.db_password, "litellm")
            try:
                return stored, str(await own.fetchval("SELECT current_user"))
            finally:
                await own.close()

        stored, gateways_own = asyncio.run(look())
        assert stored is None, "the role was given a stored password"
        assert gateways_own == "litellm"  # the gateway's own role and database work
        for attempt in ("", secrets.token_urlsafe(16)):
            with pytest.raises((asyncpg.InvalidPasswordError, OSError, asyncpg.PostgresError)):
                asyncio.run(bare.connect(ROLE, attempt, "litellm"))
