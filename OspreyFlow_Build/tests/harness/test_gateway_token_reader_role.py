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

**Round 10 (the round-9 verifier's two findings, both the owner's).**

- *PUBLIC's defaults* (row 1): each database the render makes takes CONNECT and TEMPORARY from PUBLIC and
  grants CONNECT to its own roles by name; EXECUTE on functions in `litellm`'s `public` schema is taken
  from PUBLIC, with default privileges for new ones. Each refusal is the database's own (42501) on a
  real PostgreSQL as both logins: the reader connecting to the Conduit's and Keycloak's databases,
  creating a temporary table, running a function made before and after the step; every service still
  connects; `test_each_revoke_is_what_closes_its_door` takes each revoke out of the rendered step and
  shows the same probe let through (rule 15); a revoke a managed login may not make is said in words on
  the step's error output and stops nothing.
- *The verifier in the pinned image* (row 2): `test_the_verifier_command_runs_in_the_pinned_image` runs
  the step's own command in `postgres:16.4` by its registry digest, checks it against a verifier
  recomputed in Python, and logs a role in with it on a database that took it. The one `docker run` is
  exempt from `tests/local_docker_guard.py` (D234's pattern) until the server's container checks are
  live (patch 52).

**Round 11 (the round-10 verifier's three findings, all the owner's).**

- *Row 1: `superset` counts* (the owner, 25 November 2026): every database the deployment's code makes
  on the server takes CONNECT and TEMPORARY from PUBLIC. `census` reads them from where each is made
  (the render's two, Superset's entrypoint, the restore) and `test_the_census_finds_*` fails for a
  maker with no revoke, no grant by name, or (for a literal name) no closing; shown red by five plants
  in `test_the_census_sees_a_database_made_without_the_revokes`. The entrypoint's and the restore's
  closings are run on a real PostgreSQL (the reader, the other roles and the mart's reader are
  refused; the login Superset connects as keeps both), each with its revoke taken out (rule 15), and a
  refusal on a managed login is said in words.
- *Row 2:* `test_a_function_the_login_may_not_take_execute_on_is_said_in_words` (the functions words),
  `test_default_privileges_a_login_may_not_set_are_said_in_words_once_each` (both `\\if :ERROR` blocks,
  the statement made one the database refuses), and the step's own login's default privileges
  (`test_a_default_privilege_of_the_steps_own_login_*`, `test_the_logins_default_privilege_is_*`).
  Each was shown red by removing the line it covers from the render.
- *Row 3:* `test_a_healthy_run_says_none_of_the_closing_words` (superuser and managed login, the
  gateway's step and Keycloak's), red for `\\elif :db_open` -> `\\else` and `\\elif true`, and
  `\\if :functions_open` -> `\\if true` (`test_the_healthy_run_check_sees_words_planted_*`).

**Keys.** No key or password is written in this file: each is made at run time.

**Walks.** None of the repository (the one `docker run` mounts nothing). The harness is imported and rendered; the reference-render
helper is the one `test_reference_render.py` uses and reads `tests/fixtures/cloud_platform/` for
two shapes' configurations. The real-database cases look for `initdb` as the helper does (`PATH`,
Homebrew's `postgresql@*`, `/usr/lib/postgresql/*`).
"""

from __future__ import annotations

import asyncio
import os
import re
import secrets
import subprocess
import types
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import asyncpg
import harness
import pytest
import yaml
from harness.apply import _env_pairs, gateway_secret_lines, keep_existing_secrets
from harness.render import _GATEWAY_DATABASE_SQL, GATEWAY_DB_PASSWORD
from tools import reference_render as ref

from tests.gateway_reader_database import (
    CONDUIT_DATABASE,
    LOGINS,
    MART_READER,
    PLANTED_FUNCTION,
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
            # Round 10: a database's CONNECT given by name before PUBLIC's is taken away.
            'GRANT CONNECT ON DATABASE :"db" TO CURRENT_USER;',
            'GRANT CONNECT ON DATABASE :"db" TO litellm;',
            f'GRANT CONNECT ON DATABASE :"db" TO {ROLE};',
            'GRANT CONNECT ON DATABASE :"db" TO keycloak;',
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
#: gateway's, outside this round), the reader's verifier, and (round 10) the two database names the
#: closing of PUBLIC's defaults is about (`db`, `cdb` set from the environment's database name; `mart`,
#: the report mart's reader's name): names, never a password.
VERIFIER_VARIABLES = {"pw", "rv", "db", "mart"}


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


# --- round 10, row 1: PUBLIC's defaults are taken away from every database the render makes ----------
#
# PostgreSQL gives PUBLIC CONNECT and TEMPORARY on every database and EXECUTE on every function, and
# one role's REVOKE cannot take them from itself alone. Left in place the token reader could log in to
# the Conduit's and Keycloak's databases (and read their catalogues), make temporary tables, and run any
# function granted to PUBLIC: more than Amendment 15's "SELECT on exactly two columns ... and nothing
# else". So each database the render makes takes CONNECT and TEMPORARY from PUBLIC and grants CONNECT
# to its own roles by name: `litellm` to the gateway's role and the reader; Keycloak's to Keycloak's;
# the Conduit's to the step's own login and the report mart's reader (Superset reads the mart through
# it: read in `services/report_sync/mart.py`, `ensure_reader`, and `deploy/superset`). In `litellm`,
# EXECUTE on functions is taken from PUBLIC, and for new ones by default privileges.
#
# Each case below is the database's own refusal (42501), on a real PostgreSQL, as each login a
# deployment has. Rule 15: `test_each_revoke_is_what_closes_its_door` runs the step with one revoke taken
# out and shows the same probe let through, so none of the refusals is a probe that cannot see.

KEYCLOAK_DATABASE = "keycloak"
REFUSED = asyncpg.InsufficientPrivilegeError


@pytest.fixture(scope="module")
def keycloak_database(cluster: Cluster) -> Step:
    """Keycloak's own step, run twice (it runs at every `up`)."""
    keycloak = Step(cluster, "keycloak-db")
    for _ in range(2):
        done = keycloak.run()
        assert done.returncode == 0, done.stderr
    return keycloak


def as_role(
    cluster: Cluster,
    user: str,
    password: str,
    database: str,
    sql: str = "SELECT 1",
    *,
    read_only_off: bool = True,
) -> Any:
    """Run `sql` in `database` as `user` (the session's read-only default turned off, so that a
    refusal is the privilege's own). Raises PostgreSQL's own error."""

    async def go() -> Any:
        settings = {"default_transaction_read_only": "off"} if read_only_off else {}
        conn = await cluster.connect(user, password, database, **settings)
        try:
            return await conn.fetch(sql)
        finally:
            await conn.close()

    return asyncio.run(go())


@pytest.mark.parametrize("database", [CONDUIT_DATABASE, KEYCLOAK_DATABASE])
def test_the_reader_cannot_connect_to_the_conduits_or_keycloaks_database(
    cluster: Cluster,
    step: Step,
    gateway_database: dict[str, str],
    keycloak_database: Step,
    database: str,
) -> None:
    with pytest.raises(REFUSED):
        as_role(cluster, ROLE, step.reader_password, database)


def test_the_reader_cannot_make_a_temporary_table(
    cluster: Cluster, step: Step, gateway_database: dict[str, str]
) -> None:
    with pytest.raises(REFUSED):
        as_role(cluster, ROLE, step.reader_password, "litellm", "CREATE TEMP TABLE planted (x int)")


def test_the_reader_cannot_run_a_function_made_before_the_step(
    cluster: Cluster, step: Step, gateway_database: dict[str, str]
) -> None:
    """The gateway's own role made it before the step's last run, so PUBLIC held EXECUTE on it."""
    with pytest.raises(REFUSED):
        as_role(cluster, ROLE, step.reader_password, "litellm", f"SELECT {PLANTED_FUNCTION}()")


def test_the_reader_cannot_run_a_function_made_after_the_step(
    cluster: Cluster, step: Step, gateway_database: dict[str, str]
) -> None:
    """The gateway's own role makes one now (default privileges, which the step set): PUBLIC does not
    get EXECUTE on it, nor does the reader."""

    async def make() -> None:
        conn = await cluster.connect("litellm", step.db_password, "litellm")
        try:
            await conn.execute(
                "CREATE OR REPLACE FUNCTION public.osprey_planted_after() RETURNS int "
                "LANGUAGE sql AS 'SELECT 1'"
            )
        finally:
            await conn.close()

    asyncio.run(make())
    with pytest.raises(REFUSED):
        as_role(cluster, ROLE, step.reader_password, "litellm", "SELECT osprey_planted_after()")
    # The owner of the function still runs it (the refusal is the reader's, not a broken function).
    assert as_role(cluster, "litellm", step.db_password, "litellm", "SELECT osprey_planted_after()")


def test_every_service_still_connects_as_it_did(
    cluster: Cluster, step: Step, gateway_database: dict[str, str], keycloak_database: Step
) -> None:
    """None loses its own connection: the gateway's role to its database, Keycloak's to its own, the
    login the Conduit's services connect as to all three, the report mart's reader to the Conduit's
    database, and the token reader to the gateway's (after both steps have run)."""
    assert as_role(cluster, "litellm", step.db_password, "litellm")
    assert as_role(cluster, "keycloak", keycloak_database.keycloak_password, KEYCLOAK_DATABASE)
    for database in (CONDUIT_DATABASE, KEYCLOAK_DATABASE, "litellm"):
        assert as_role(cluster, cluster.step_login, cluster.step_password, database), database
    assert as_role(cluster, MART_READER, cluster.mart_password, CONDUIT_DATABASE)
    assert as_role(cluster, ROLE, step.reader_password, "litellm", "SELECT token FROM "
                   f'"{TABLE}"')  # fmt: skip


def test_public_holds_nothing_on_any_database_the_render_makes(
    cluster: Cluster, step: Step, gateway_database: dict[str, str], keycloak_database: Step
) -> None:
    """Read from the catalogue, as the server's own superuser: PUBLIC holds no CONNECT and no
    TEMPORARY on `litellm`, Keycloak's or the Conduit's database, and no EXECUTE on a function in
    `litellm`'s `public` schema."""

    async def read() -> tuple[list[str], int]:
        conn = await cluster.connect("postgres", cluster.superuser_password, "litellm")
        try:
            open_to_public = await conn.fetch(
                "SELECT d.datname FROM pg_database d, "
                "aclexplode(COALESCE(d.datacl, acldefault('d', d.datdba))) a "
                "WHERE a.grantee = 0 AND a.privilege_type IN ('CONNECT', 'TEMPORARY') "
                "AND d.datname = ANY($1)",
                ["litellm", KEYCLOAK_DATABASE, CONDUIT_DATABASE],
            )
            functions = await conn.fetchval(
                "SELECT count(*) FROM pg_proc p, "
                "aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) a "
                "WHERE p.pronamespace = 'public'::regnamespace AND a.grantee = 0 "
                "AND a.privilege_type = 'EXECUTE'"
            )
            return sorted(r["datname"] for r in open_to_public), functions
        finally:
            await conn.close()

    databases, functions = asyncio.run(read())
    assert databases == [], f"PUBLIC still holds CONNECT or TEMPORARY on {databases}"
    assert functions == 0, "PUBLIC still holds EXECUTE on a function in litellm's public schema"


def test_the_steps_are_safe_to_run_again_after_the_closing(
    cluster: Cluster, step: Step, gateway_database: dict[str, str], keycloak_database: Step
) -> None:
    for each in (step, keycloak_database, step):
        done = each.run()
        assert done.returncode == 0, done.stderr
    assert as_role(cluster, MART_READER, cluster.mart_password, CONDUIT_DATABASE)
    with pytest.raises(REFUSED):
        as_role(cluster, ROLE, step.reader_password, CONDUIT_DATABASE)


# Each plant takes ONE statement out of the rendered step (the text the render writes, as compose
# runs it) and runs the same probe the cases above run. A probe that is still refused is blind.
CLOSE_DATABASES = 'REVOKE CONNECT, TEMPORARY ON DATABASE :"db" FROM PUBLIC;'
CLOSE_EXISTING_FUNCTIONS = "REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;"
CLOSE_NEW_FUNCTIONS = (
    "ALTER DEFAULT PRIVILEGES FOR ROLE litellm REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;"
)


@pytest.mark.parametrize("login", LOGINS)
@pytest.mark.parametrize(
    ("statement", "probe"),
    [
        (CLOSE_DATABASES, "connect_to_the_conduits_database"),
        (CLOSE_DATABASES, "connect_to_keycloaks_database"),
        (CLOSE_DATABASES, "make_a_temporary_table"),
        (CLOSE_EXISTING_FUNCTIONS, "run_a_function_made_before"),
        (CLOSE_NEW_FUNCTIONS, "run_a_function_made_after"),
    ],
)
def test_each_revoke_is_what_closes_its_door(
    login: str, statement: str, probe: str, tmp_path_factory: pytest.TempPathFactory
) -> None:
    """Rule 15, on a real PostgreSQL: the step with the one statement taken out (the rendered text,
    the statement as it is written there) lets the probe through. So the refusal in each case above
    is that statement's, and the probe could have seen its absence. Run on the first PostgreSQL the
    machine has, as each login."""
    with (
        server_first(server_bins()[0]),
        running_postgres(tmp_path_factory.mktemp("ad1c-plant")) as running,
    ):
        planted = Cluster(running, login)
        planted.start()
        gateway, keycloak = Step(planted), Step(planted, "keycloak-db")
        assert statement in gateway.script, (
            f"the statement the plant removes is not in the rendered step: {statement}"
        )
        for each in (gateway, keycloak):
            each.script = each.script.replace(statement, "SELECT 1;")
        assert keycloak.run().returncode == 0
        make_database(planted, gateway)
        reader = gateway.reader_password
        sql = {
            "connect_to_the_conduits_database": (CONDUIT_DATABASE, "SELECT 1"),
            "connect_to_keycloaks_database": (KEYCLOAK_DATABASE, "SELECT 1"),
            "make_a_temporary_table": ("litellm", "CREATE TEMP TABLE planted (x int)"),
            "run_a_function_made_before": ("litellm", f"SELECT {PLANTED_FUNCTION}()"),
            "run_a_function_made_after": ("litellm", "SELECT osprey_planted_after()"),
        }[probe]
        if probe == "run_a_function_made_after":

            async def make() -> None:
                conn = await planted.connect("litellm", gateway.db_password, "litellm")
                try:
                    await conn.execute(
                        "CREATE FUNCTION public.osprey_planted_after() RETURNS int "
                        "LANGUAGE sql AS 'SELECT 1'"
                    )
                finally:
                    await conn.close()

            asyncio.run(make())
        try:
            as_role(planted, ROLE, reader, *sql)
        except REFUSED:
            pytest.fail(
                f"the probe {probe} was refused with the statement taken out: it cannot see its absence"
            )


@pytest.mark.parametrize("name", ["litellm-db", "keycloak-db"])
def test_the_rendered_step_closes_the_databases_it_makes_on_every_shape(name: str) -> None:
    """Read from every rendered shape (the compose file and the chart): each database step carries
    the revoke, reads the Conduit's database name and the mart reader's name that the SQL needs, and
    is given both (a step that reads a variable it is not given would close nothing and say so)."""
    for shape in (*COMPOSE_SHAPES, *CHART_SHAPES):
        document = rendered(shape, "ospreyflow")
        text, given = step_text_and_variables(shape, document, name)
        if text is None:
            continue  # this shape has no such step (a lite shape holds no gateway)
        assert CLOSE_DATABASES in text, f"{shape}: {name} does not take PUBLIC's defaults away"
        assert f"mart={MART_READER}" in text, f"{shape}: {name} names no mart reader"
        for variable in ("OSPREY_POSTGRES_DB",):
            assert variable in text, f"{shape}: {name} does not read {variable}"
            assert variable in given, f"{shape}: {name} reads {variable} and is not given it"


def step_text_and_variables(
    shape: str, document: dict[str, Any], name: str
) -> tuple[str | None, set[str]]:
    """The text of a database step and the names of the variables it is given, in a compose file
    (a service) or a chart (an init container of the service it runs before)."""
    if shape in COMPOSE_SHAPES:
        service = document["services"].get(name)
        if service is None:
            return None, set()
        return str(service["command"][0]), set(service.get("environment") or {})
    for workload in document["workloads"]:
        for container in workload.get("initContainers", []):
            if container["name"] == name:
                text = "\n".join(str(part) for part in container.get("args", []))
                return text, {e["name"] for e in container.get("env", [])}
    return None, set()


def test_the_step_check_sees_a_variable_the_step_is_not_given() -> None:
    """Rule 15, in the shape the compose render has: the environment loses the variable."""
    document = rendered("small", "ospreyflow")
    del document["services"]["litellm-db"]["environment"]["OSPREY_POSTGRES_DB"]
    text, given = step_text_and_variables("small", document, "litellm-db")
    assert text is not None and "OSPREY_POSTGRES_DB" in text
    assert "OSPREY_POSTGRES_DB" not in given


def test_the_mart_readers_name_is_the_one_the_deployment_writes() -> None:
    """The step names the reader as a literal; `harness.reporting` writes the name the services read.
    They must be one name (a change to either alone would close the Conduit's database to Superset's
    reader until report-sync next started)."""
    from harness.render import MART_READER as in_the_step
    from harness.reporting import reporting_env

    config = ref.config_for("cluster", "ospreyflow")  # reporting is on there
    assert f"REPORT_MART_READER={in_the_step}" in reporting_env(config)


def test_a_revoke_the_login_may_not_make_is_said_in_words_and_stops_nothing(
    tmp_path_factory: pytest.TempPathFactory,
) -> None:
    """A managed server's login does not own every database (here the Conduit's is owned by the
    server's superuser, and the login is no member of it): its REVOKE is refused or does nothing.
    The step says so in words on its error output, names the database, exits 0, and the gateway's own
    role and database are made. The warning shows only what is true: PUBLIC does still hold it."""
    with running_postgres(tmp_path_factory.mktemp("ad1c-managed-refusal")) as running:
        planted = Cluster(running, "managed")
        planted.start()

        async def hand_over() -> None:
            conn = await planted.connect("postgres", planted.superuser_password, "postgres")
            try:
                await conn.execute(f"ALTER DATABASE {CONDUIT_DATABASE} OWNER TO postgres")
            finally:
                await conn.close()

        asyncio.run(hand_over())
        refused = Step(planted)
        done = refused.run()
        assert done.returncode == 0, done.stderr
        assert CONDUIT_DATABASE in done.stderr
        assert "could not take" in done.stderr and "PUBLIC" in done.stderr, done.stderr
        assert as_role(planted, "litellm", refused.db_password, "litellm")
        for secret in (refused.reader_password, refused.db_password, planted.superuser_password):
            assert secret not in refused.output


def test_a_report_mart_reader_made_after_the_closing_is_given_connect_by_name(
    cluster: Cluster, step: Step, gateway_database: dict[str, str]
) -> None:
    """Superset reads the mart as a role report-sync makes (`Mart.ensure_reader`), in the Conduit's
    database, which PUBLIC no longer opens: a reader made after the step ran is given `CONNECT` by
    the same call, so it connects. Red on the code before: the role was granted the mart's schema and
    never the database, and relied on PUBLIC's CONNECT."""
    from services.report_sync.mart import Mart

    login, password = cluster.step_login, cluster.step_password
    reader, reader_password = f"reader_{secrets.token_hex(4)}", secrets.token_urlsafe(16)

    async def go() -> list[Any]:
        mart = await Mart.connect(
            f"postgresql://{login}:{password}@{cluster.host}:{cluster.port}/{CONDUIT_DATABASE}"
        )
        try:
            await mart.ensure_reader(reader, reader_password)
        finally:
            await mart.close()
        conn = await cluster.connect(reader, reader_password, CONDUIT_DATABASE)
        try:
            return list(await conn.fetch("SELECT 1"))
        finally:
            await conn.close()

    assert asyncio.run(go())


# --- round 10, row 2: the step's verifier command, run in the pinned image ---------------------------
#
# The reader's SCRAM-SHA-256 verifier is made by Perl (`Digest::SHA`, `MIME::Base64`) inside the pinned
# `postgres:16.4` image. Every real-database case above runs the step with the host's `sh`, `perl` and
# `psql`, so none of them shows the image does what the host does: if the image's Perl could not make
# the verifier, the step would fall back to no password and exit 0, the role could never log in, and
# `clear-orphans` could never read the token table on a real deployment, silently. This case runs the
# step's own command (`harness.render.verifier_check_script`: the text the compose file holds, then a
# `printf` of what it made) in the pinned image, `docker run --rm --network none`, no mount, and checks
#
#   1. it exits 0 and prints a verifier of the right shape;
#   2. the verifier equals one **recomputed in Python** (`hashlib.pbkdf2_hmac`, `hmac`) for the same
#      password and the salt it printed, so it is the right verifier and not any string of the shape;
#   3. a PostgreSQL that is given it as a role's password logs the role in with the password and
#      refuses another (the database that took it, on the private server).
#
# The one command is exempt from the Docker guard (`tests/local_docker_guard.py`, the owner's ruling of
# 25 November 2026, in D234's pattern: matched on its whole shape and on this file; every other docker
# call stays refused) and comes out when the server's container checks are live (patch 52).
# Rule 15, red first: `test_the_verifier_check_sees_*` plant what the real call can print (nothing, the
# step's fallback line when `Digest::SHA` is missing, another password's verifier, a wrong iteration
# count, a tampered salt or key), each shown refused by `verifier_faults`; and the same command was
# run by hand in an image with no `Digest::SHA` (`alpine`, no Perl at all) and printed nothing.

VERIFIER_PATTERN = re.compile(
    r"SCRAM-SHA-256\$(\d+):([A-Za-z0-9+/]+={0,2})\$([A-Za-z0-9+/]+={0,2}):([A-Za-z0-9+/]+={0,2})"
)


def recomputed_verifier(password: str, salt: bytes, iterations: int = 4096) -> str:
    """The verifier PostgreSQL stores (RFC 7677; `scram_build_secret`) for `password` and `salt`,
    made here in Python and not by the code under test."""
    import base64
    import hashlib
    import hmac

    salted = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, iterations)
    stored = hashlib.sha256(hmac.new(salted, b"Client Key", "sha256").digest()).digest()
    server = hmac.new(salted, b"Server Key", "sha256").digest()
    encoded = [base64.b64encode(x).decode() for x in (salt, stored, server)]
    return f"SCRAM-SHA-256${iterations}:{encoded[0]}${encoded[1]}:{encoded[2]}"


def verifier_faults(printed: str, password: str) -> list[str]:
    """What is wrong with the text the verifier command printed, for `password`: nothing printed, a
    shape that is not a verifier, an iteration count other than 4096, a verifier that is not the one
    recomputed here for the salt it carries. `[]` when it is right."""
    import base64

    if not printed.strip():
        return ["nothing was printed: no verifier was made"]
    found = VERIFIER_PATTERN.fullmatch(printed)
    if found is None:
        return [f"what was printed is not a SCRAM-SHA-256 verifier: {printed[:40]!r}"]
    iterations, salt = int(found.group(1)), base64.b64decode(found.group(2))
    if iterations != 4096:
        return [f"{iterations} iterations, not 4096"]
    if len(salt) != 16:
        return [f"a salt of {len(salt)} bytes, not 16"]
    if printed != recomputed_verifier(password, salt, iterations):
        return ["the verifier is not the one recomputed for this password and this salt"]
    return []


def run_the_step_verifier_on_the_host(password: str, **environment: str) -> Any:
    """The same command on the host's `sh` and `perl` (not docker): for the plants, and as the control
    that `verifier_faults` accepts a verifier the host makes."""
    import subprocess

    from harness.render import verifier_check_script

    return subprocess.run(  # noqa: S603
        ["sh", "-c", verifier_check_script()],
        capture_output=True,
        text=True,
        env={"PATH": os.environ["PATH"], VARIABLE: password, **environment},
        check=False,
    )


def test_the_verifier_check_accepts_what_the_host_makes() -> None:
    """The control: the check is not a no (every plant below is refused for its own reason)."""
    password = secrets.token_urlsafe(16)
    done = run_the_step_verifier_on_the_host(password)
    assert done.returncode == 0, done.stderr
    assert verifier_faults(done.stdout, password) == []


def test_the_verifier_check_sees_a_command_that_prints_nothing() -> None:
    """Plant 1, the shape the real call has when the step's Perl cannot make the verifier."""
    assert verifier_faults("", secrets.token_urlsafe(16)) == [
        "nothing was printed: no verifier was made"
    ]


def test_the_verifier_check_sees_an_image_without_digest_sha(
    tmp_path_factory: pytest.TempPathFactory,
) -> None:
    """Plant 2, the real shape: the step's own command, run where `Digest::SHA` cannot be loaded (a
    folder first on Perl's path holds a module of that name that dies, as an image without it does:
    `Can't locate Digest/SHA.pm`). The command exits 0 (the step never stops), prints nothing to
    stdout, and says on stderr that the role has no password: what `clear-orphans` would find on a
    real deployment, silently. The check refuses it."""
    shadow = tmp_path_factory.mktemp("no-digest-sha") / "Digest"
    shadow.mkdir()
    (shadow / "SHA.pm").write_text('die "Can\'t locate Digest/SHA.pm in \\@INC\\n";\n', "utf-8")
    password = secrets.token_urlsafe(16)
    done = run_the_step_verifier_on_the_host(password, PERL5LIB=str(shadow.parent))
    assert done.returncode == 0, done.stderr
    assert "the token reader role has no password" in done.stderr
    assert verifier_faults(done.stdout, password) == ["nothing was printed: no verifier was made"]


def test_the_verifier_check_sees_a_verifier_that_is_not_this_passwords() -> None:
    password, salt = secrets.token_urlsafe(16), secrets.token_bytes(16)
    right = recomputed_verifier(password, salt)
    assert verifier_faults(right, password) == []
    assert verifier_faults(recomputed_verifier(secrets.token_urlsafe(16), salt), password)
    assert verifier_faults(recomputed_verifier(password, salt, 1000), password) == [
        "1000 iterations, not 4096"
    ]
    assert verifier_faults(recomputed_verifier(password, secrets.token_bytes(8)), password)
    # A tampered key or salt, and a verifier cut short, are the same refusal.
    assert verifier_faults(right[:-4] + "AAAA", password)
    assert verifier_faults(right[:-12], password)
    assert verifier_faults("plain-text-" + password, password)


def test_the_verifier_command_runs_in_the_pinned_image(
    tmp_path_factory: pytest.TempPathFactory,
) -> None:
    """The step's own verifier command, in the pinned `postgres:16.4` image (by its registry digest),
    prints the verifier recomputed in Python for the same password and salt, and a PostgreSQL that
    takes it as a role's password logs the role in with that password and with no other."""
    import subprocess

    from harness.render import verifier_check_script

    from tests.local_docker_guard import VERIFIER_IMAGE, VERIFIER_VARIABLE

    password = secrets.token_urlsafe(16)
    command = [
        "docker", "run", "--rm", "--network", "none",
        "-e", f"{VERIFIER_VARIABLE}={password}",
        VERIFIER_IMAGE, "sh", "-c", verifier_check_script(),
    ]  # fmt: skip
    try:
        done = subprocess.run(  # noqa: S603
            command, capture_output=True, text=True, check=False, timeout=300
        )
    except FileNotFoundError:
        pytest.skip("the docker CLI is not on this machine's PATH")
    if done.returncode == 125 and "Cannot connect to the Docker daemon" in done.stderr:
        pytest.skip("the Docker daemon is not running on this machine")
    assert done.returncode == 0, (
        f"the step's verifier command did not run in {VERIFIER_IMAGE}: exit {done.returncode}, "
        f"{done.stderr.replace(password, '<password>')[-300:]}"
    )
    assert "the token reader role has no password" not in done.stderr, done.stderr[-300:]
    printed = done.stdout
    assert verifier_faults(printed, password) == [], (
        f"the image's command printed {printed[:30]!r}...: {verifier_faults(printed, password)}"
    )
    assert password not in printed and password not in done.stderr

    with running_postgres(tmp_path_factory.mktemp("ad1c-verifier")) as running:
        server = Cluster(running, "superuser")
        server.start()
        role = f"verifier_{secrets.token_hex(4)}"

        async def go() -> None:
            conn = await server.connect("postgres", server.superuser_password, "postgres")
            try:
                # A verifier given as the password is stored as it is (the same statement the step
                # sends): the server holds no plain password.
                await conn.execute(f"CREATE ROLE {role} LOGIN PASSWORD '{printed}'")
            finally:
                await conn.close()
            own = await server.connect(role, password, "postgres")
            try:
                assert await own.fetchval("SELECT current_user") == role
            finally:
                await own.close()
            with pytest.raises(asyncpg.InvalidPasswordError):
                await server.connect(role, secrets.token_urlsafe(16), "postgres")

        asyncio.run(go())


# --- round 11 (the round-10 verifier's three findings, all the owner's) --------------------------------
#
# Row 1: **`superset` counts** (the owner, 25 November 2026, about 16:20 UTC): Superset's metadata
# database is made on the same server by the deployment's own code (`deploy/superset/osprey_entrypoint.py`,
# with the Conduit's login), so it takes CONNECT and TEMPORARY from PUBLIC as the others do. The way the
# round-10 step knew its databases was a list of three written by hand; this round reads them from where
# each is made (`census`), so a database added without the revokes is red.
#
# Row 2: the two parts of the EXECUTE closing nothing exercised: the refusal words, and the default
# privileges of the step's own login.
#
# Row 3: the words are "only ever true": a healthy run holds none of them.
#
# **Walks.** `census` walks `OspreyFlow_Core/` (every folder but `tests`, `node_modules`, virtual
# environments and caches), reading `.py`, `.sql`, `.sh`, `.tpl`, `.yaml` and `.yml` files for the
# statement that makes a database. Nothing else is walked.

CORE = Path(harness.__file__).resolve().parents[1]
ENTRYPOINT = CORE / "deploy/superset/osprey_entrypoint.py"
RESTORE = CORE / "harness/restore.py"
RENDER = CORE / "harness/render.py"
CENSUS_SUFFIXES = {".py", ".sql", ".sh", ".tpl", ".yaml", ".yml"}
CENSUS_SKIPS = {"node_modules", ".venv", "venv", "__pycache__", ".git", "tests", "test"}
MAKES_A_DATABASE = re.compile(r"\bCREATE DATABASE\b[ \t]+(?:IF NOT EXISTS[ \t]+)?([^\s;'\)]+)")
THE_REVOKE = re.compile(r"REVOKE CONNECT, TEMPORARY ON DATABASE\s+\S+\s+FROM PUBLIC")
#: What a raw-string pattern holds: a statement the code reads (`harness.cloud_platform` rewrites the
#: step's `CREATE DATABASE` with a pattern), not one it sends.
ANOTHER_ENGINE = re.compile(r"\bENGINE\b|ON CLUSTER|clickhouse", re.IGNORECASE)
A_PATTERN = re.compile(r"""\br["'].*CREATE DATABASE""")


@dataclass(frozen=True)
class Maker:
    """A file that makes a PostgreSQL database, and the names it gives (a name that is a variable
    holds `{` or `%`)."""

    path: str
    names: tuple[str, ...]
    text: str


def census(root: Path) -> list[Maker]:
    """Every file under `root` that sends `CREATE DATABASE` to PostgreSQL, found by reading the files
    (not a list). Another engine's (a statement with `ENGINE` or `ON CLUSTER` near it, or in a path
    that names ClickHouse) and a pattern the code reads are not makers."""
    found: list[Maker] = []
    for folder, directories, files in os.walk(root):
        directories[:] = sorted(d for d in directories if d not in CENSUS_SKIPS)
        for name in sorted(files):
            path = Path(folder) / name
            if path.suffix not in CENSUS_SUFFIXES or "clickhouse" in str(path).lower():
                continue
            text = path.read_text(encoding="utf-8", errors="replace")
            if "CREATE DATABASE" not in text:
                continue
            lines = text.splitlines()
            names = []
            for number, line in enumerate(lines):
                near = "\n".join(lines[max(0, number - 1) : number + 3])
                code = line.split("  #")[0]  # a comment is prose, not a statement
                if code.lstrip().startswith("#") or A_PATTERN.search(code):
                    continue
                if ANOTHER_ENGINE.search(near):
                    continue
                names += [m.group(1).strip('"') for m in MAKES_A_DATABASE.finditer(code)]
            if names:
                found.append(Maker(str(path.relative_to(root)), tuple(names), text))
    return found


def census_faults(makers: list[Maker]) -> list[str]:
    """What is missing from each maker's own text: the revoke, the grant that keeps the login its
    connection, and, for a database named by a literal, a closing for that name."""
    faults = []
    for maker in makers:
        if not THE_REVOKE.search(maker.text):
            faults.append(
                f"{maker.path} makes {maker.names} and never takes CONNECT and TEMPORARY from PUBLIC"
            )
        if "GRANT CONNECT ON DATABASE" not in maker.text:
            faults.append(f"{maker.path} makes {maker.names} and grants CONNECT to no one by name")
        for name in maker.names:
            if "{" not in name and "%" not in name and f'name="{name}"' not in maker.text:
                faults.append(f"{maker.path}: the database {name} is made and closed nowhere")
    return faults


def test_the_census_finds_the_databases_the_code_makes_and_each_is_closed_to_public() -> None:
    makers = census(CORE)
    found = {m.path: set(m.names) for m in makers}
    # The census can see: it reaches each place the deployment is known to make one (a blind census
    # would also report no fault).
    assert {"keycloak", "litellm"} <= found.get("harness/render.py", set()), found
    assert "deploy/superset/osprey_entrypoint.py" in found, found
    assert "harness/restore.py" in found, found
    assert census_faults(makers) == [], census_faults(makers)


def plant_tree(root: Path, files: dict[str, str]) -> list[Maker]:
    for name, text in files.items():
        (root / name).parent.mkdir(parents=True, exist_ok=True)
        (root / name).write_text(text, encoding="utf-8")
    return census(root)


def test_the_census_sees_a_database_made_without_the_revokes(tmp_path: Path) -> None:
    """Rule 15: each plant is the real file's text with one thing taken out, or a new maker in the shape
    the code writes (an f-string through a cursor; a step's `SELECT 'CREATE DATABASE ...'`)."""
    entry = ENTRYPOINT.read_text(encoding="utf-8")
    render = RENDER.read_text(encoding="utf-8")
    restore = RESTORE.read_text(encoding="utf-8")
    assert THE_REVOKE.search(entry), "the entrypoint holds no revoke to take out"
    assert 'name="keycloak"' in render
    planted = {
        "entrypoint without its revoke": {
            "deploy/osprey_entrypoint.py": THE_REVOKE.sub("SELECT 1", entry)
        },
        "restore without its revoke": {"harness/restore.py": THE_REVOKE.sub("SELECT 1", restore)},
        "render with Keycloak's closing gone": {
            "harness/render.py": render.replace('name="keycloak"', 'name="kc"')
        },
        "a new maker": {
            "services/new/make.py": "cur.execute(f'CREATE DATABASE \"{name}\"')\n",
        },
        "a new step": {
            "harness/steps.py": "SQL = \"SELECT 'CREATE DATABASE extra OWNER extra'\"\n",
        },
    }
    for what, files in planted.items():
        root = tmp_path / what.replace(" ", "-")
        assert census_faults(plant_tree(root, files)), f"{what}: the census is blind to it"
    # And what is not a maker is none: another engine's, a pattern the code reads.
    quiet = plant_tree(
        tmp_path / "quiet",
        {
            "a/clickhouse_schema.py": 'sql = "CREATE DATABASE IF NOT EXISTS x"  # ClickHouse\n',
            "b/rewrite.py": 'import re\nre.sub(r"(SELECT \'CREATE DATABASE (\\w+)\')", "", a)\n',
        },
    )
    assert quiet == []


def load_entrypoint(*, replace: tuple[str, str] | None = None) -> types.ModuleType:
    """Superset's entrypoint as a module (it reads nothing and connects to nothing on import), with one
    piece of its text replaced when a case plants a fault."""
    text = ENTRYPOINT.read_text(encoding="utf-8")
    if replace is not None:
        assert replace[0] in text, f"the entrypoint does not hold {replace[0]!r}"
        text = text.replace(*replace)
    module = types.ModuleType("osprey_entrypoint_under_test")
    exec(compile(text, str(ENTRYPOINT), "exec"), module.__dict__)  # noqa: S102
    return module


class Cursor:
    """What the entrypoint's psycopg2 cursor does (`execute`, `fetchone`), over an asyncpg connection
    to the private server: PostgreSQL's own refusals reach the caller as exceptions, as psycopg2's do."""

    def __init__(self, loop: asyncio.AbstractEventLoop, conn: Any) -> None:
        self.loop, self.conn, self.rows = loop, conn, []

    def execute(self, sql: str) -> None:
        self.rows = self.loop.run_until_complete(self.conn.fetch(sql))

    def fetchone(self) -> Any:
        return self.rows[0]


def run_entrypoint_closing(
    cluster: Cluster, module: types.ModuleType, database: str, *, login: str | None = None
) -> None:
    """The entrypoint's closing run on the private server, as `login` (the step's by default), the way
    the entrypoint runs it: connected to the Conduit's database."""
    loop = asyncio.new_event_loop()
    try:
        user = login or cluster.step_login
        password = cluster.superuser_password if user == "postgres" else cluster.step_password
        conn = loop.run_until_complete(cluster.connect(user, password, CONDUIT_DATABASE))
        try:
            module.close_to_public(Cursor(loop, conn), database)
        finally:
            loop.run_until_complete(conn.close())
    finally:
        loop.close()


def make_superset_database(cluster: Cluster, name: str = "superset") -> None:
    """What the entrypoint does first: the step's own login makes the metadata database."""

    async def make() -> None:
        conn = await cluster.connect(cluster.step_login, cluster.step_password, CONDUIT_DATABASE)
        try:
            await conn.execute(f'CREATE DATABASE "{name}"')
        finally:
            await conn.close()

    asyncio.run(make())


@pytest.fixture(scope="module")
def superset_database(
    cluster: Cluster, step: Step, gateway_database: dict[str, str], keycloak_database: Step
) -> str:
    """The metadata database made, and the entrypoint's closing run on it twice (it runs at every
    start of Superset)."""
    make_superset_database(cluster)
    module = load_entrypoint()
    run_entrypoint_closing(cluster, module, "superset")
    run_entrypoint_closing(cluster, module, "superset")
    return "superset"


def test_the_reader_and_every_other_role_cannot_log_in_to_the_superset_database(
    cluster: Cluster,
    step: Step,
    keycloak_database: Step,
    superset_database: str,
) -> None:
    for user, password in (
        (ROLE, step.reader_password),
        ("litellm", step.db_password),
        ("keycloak", keycloak_database.keycloak_password),
        (MART_READER, cluster.mart_password),
    ):
        with pytest.raises(REFUSED):
            as_role(cluster, user, password, superset_database)


def test_the_reader_cannot_make_a_temporary_table_in_the_superset_database_and_superset_still_works(
    cluster: Cluster, step: Step, superset_database: str
) -> None:
    # TEMPORARY is the second door: a role that cannot connect cannot reach it, so it is shown on the
    # catalogue too (PUBLIC holds neither), and the login Superset connects as keeps both.
    async def read() -> list[str]:
        conn = await cluster.connect("postgres", cluster.superuser_password, "postgres")
        try:
            rows = await conn.fetch(
                "SELECT a.privilege_type FROM pg_database d, "
                "aclexplode(COALESCE(d.datacl, acldefault('d', d.datdba))) a "
                "WHERE d.datname = $1 AND a.grantee = 0",
                superset_database,
            )
            return sorted(r["privilege_type"] for r in rows)
        finally:
            await conn.close()

    assert asyncio.run(read()) == []
    assert as_role(
        cluster, cluster.step_login, cluster.step_password, superset_database,
        "CREATE TEMP TABLE planted (x int)",
    ) == []  # fmt: skip
    assert as_role(
        cluster, cluster.step_login, cluster.step_password, superset_database, "SELECT 1"
    )


def test_the_entrypoints_closing_says_nothing_when_it_succeeds(
    cluster: Cluster, superset_database: str, capsys: pytest.CaptureFixture[str]
) -> None:
    run_entrypoint_closing(cluster, load_entrypoint(), superset_database)
    seen = capsys.readouterr()
    assert "could not" not in seen.out + seen.err, seen


@pytest.mark.parametrize("probe", ["connect", "temporary"])
def test_the_entrypoints_revoke_is_what_closes_its_door(
    probe: str, tmp_path_factory: pytest.TempPathFactory
) -> None:
    """Rule 15, on a real PostgreSQL: the entrypoint with its revoke taken out (its text, as written)
    lets the reader connect to the metadata database; and the revoke alone is what takes TEMPORARY."""
    with (
        server_first(server_bins()[0]),
        running_postgres(tmp_path_factory.mktemp("ad1c-superset-plant")) as running,
    ):
        planted = Cluster(running, "superuser")
        planted.start()
        gateway = Step(planted)
        assert gateway.run().returncode == 0
        make_superset_database(planted)
        revoke = THE_REVOKE.search(ENTRYPOINT.read_text(encoding="utf-8"))
        assert revoke is not None
        run_entrypoint_closing(
            planted, load_entrypoint(replace=(revoke.group(0), "SELECT 1")), "superset"
        )
        sql = "SELECT 1" if probe == "connect" else "CREATE TEMP TABLE planted (x int)"
        try:
            as_role(planted, MART_READER, planted.mart_password, "superset", sql)
        except REFUSED:
            pytest.fail(
                "a role was refused with the revoke taken out: the probe cannot see its absence"
            )


def test_a_login_that_may_not_close_the_superset_database_says_so_in_words(
    tmp_path_factory: pytest.TempPathFactory, capsys: pytest.CaptureFixture[str]
) -> None:
    """A managed server's login that does not own the database cannot revoke from PUBLIC: the closing
    says so on the error output, naming the database, and raises nothing (Superset still starts)."""
    with running_postgres(tmp_path_factory.mktemp("ad1c-superset-refusal")) as running:
        planted = Cluster(running, "managed")
        planted.start()

        async def other_owner() -> None:
            conn = await planted.connect("postgres", planted.superuser_password, "postgres")
            try:
                await conn.execute('CREATE DATABASE "superset"')
            finally:
                await conn.close()

        asyncio.run(other_owner())
        run_entrypoint_closing(planted, load_entrypoint(), "superset")
        seen = capsys.readouterr()
        words = seen.out + seen.err
        assert (
            "superset" in words and "could not take CONNECT and TEMPORARY from PUBLIC" in words
        ), words
        assert planted.managed_password not in words and planted.superuser_password not in words


def test_the_entrypoint_closes_the_metadata_database_it_makes_before_it_migrates(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """`main`, run with psycopg2, the `superset` commands and `gunicorn` faked: after it makes the
    database (named by `SUPERSET_METADATA_DB`) the closing statements are sent for that name, before
    any migration, at every start (the database already exists on the second one)."""
    import sys

    sent: list[str] = []
    seen: list[str] = []
    exists = {"yes": False}

    class FakeCursor:
        def __enter__(self) -> FakeCursor:
            return self

        def __exit__(self, *exc: object) -> None:
            return None

        def execute(self, sql: str, params: Any = None) -> None:
            sent.append(sql)

        def fetchone(self) -> Any:
            last = sent[-1]
            if last.startswith("SELECT 1 FROM pg_database"):
                return (1,) if exists["yes"] else None
            return (False,)  # the catalogue: PUBLIC holds nothing

    class FakeConnection:
        autocommit = False

        def cursor(self) -> FakeCursor:
            return FakeCursor()

        def close(self) -> None:
            return None

    fake = types.ModuleType("psycopg2")
    fake.connect = lambda **kw: FakeConnection()  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "psycopg2", fake)
    for name, value in {
        "POSTGRES_USER": "osprey",
        "POSTGRES_PASSWORD": "throwaway",
        "SUPERSET_METADATA_DB": "my_settings",
        "REPORT_MART_READER_PASSWORD": "throwaway",
    }.items():
        monkeypatch.setenv(name, value)
    entry = load_entrypoint()
    monkeypatch.setattr(entry.subprocess, "run", lambda argv, **kw: seen.append(" ".join(argv)))
    monkeypatch.setattr(entry.os, "execvp", lambda *a: seen.append("gunicorn"))
    for second in (False, True):
        sent.clear()
        seen.clear()
        exists["yes"] = second
        entry.main()
        made = [i for i, q in enumerate(sent) if q.startswith("CREATE DATABASE")]
        assert bool(made) is not second, sent
        for statement in (entry.GRANT_TO_LOGIN, entry.REVOKE_FROM_PUBLIC):
            assert statement.format(db='"my_settings"') in sent, sent
        assert sent.index(entry.REVOKE_FROM_PUBLIC.format(db='"my_settings"')) > (made or [-1])[0]
        assert seen[0].startswith("superset db upgrade"), seen


# The restore makes a database too (`harness/restore.py`: every database of the backed-up server, made
# empty before its dump is loaded). It closes what it makes the same way, and the next `up` grants the
# services by name again.


def restore_closing_run(cluster: Cluster, database: str) -> subprocess.CompletedProcess[str]:
    """The command `restore` sends, run with `psql` as the step's login on the private server."""
    from harness import restore

    command = restore.public_closing_command(database)
    return subprocess.run(  # noqa: S603
        [
            str(cluster.bin / "psql"), "-h", cluster.host, "-p", str(cluster.port),
            "-U", cluster.step_login, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-Atc", command,
        ],
        capture_output=True, text=True, check=False,
        env={"PATH": os.environ["PATH"], "PGPASSWORD": cluster.step_password},
    )  # fmt: skip


def test_a_database_the_restore_makes_is_closed_and_its_own_role_keeps_its_connection(
    cluster: Cluster, step: Step, keycloak_database: Step, gateway_database: dict[str, str]
) -> None:
    made = f"restored_{secrets.token_hex(3)}"

    async def make() -> None:
        conn = await cluster.connect(cluster.step_login, cluster.step_password, CONDUIT_DATABASE)
        try:
            await conn.execute(f'CREATE DATABASE "{made}"')
            await conn.execute(f"CREATE ROLE {made} LOGIN PASSWORD 'p-{made}'")
        finally:
            await conn.close()

    asyncio.run(make())
    done = restore_closing_run(cluster, made)
    assert done.returncode == 0, done.stderr
    with pytest.raises(REFUSED):
        as_role(cluster, ROLE, step.reader_password, made)
    with pytest.raises(REFUSED):
        as_role(cluster, MART_READER, cluster.mart_password, made)
    assert as_role(cluster, made, f"p-{made}", made)  # a role of the database's own name
    assert as_role(cluster, cluster.step_login, cluster.step_password, made)


def test_the_restores_revoke_is_what_closes_its_door(
    cluster: Cluster, step: Step, gateway_database: dict[str, str], monkeypatch: pytest.MonkeyPatch
) -> None:
    from harness import restore

    real = restore.public_closing_command
    revoke = THE_REVOKE.search(real("x"))
    assert revoke is not None
    made = f"plant_{secrets.token_hex(3)}"

    async def make() -> None:
        conn = await cluster.connect(cluster.step_login, cluster.step_password, CONDUIT_DATABASE)
        try:
            await conn.execute(f'CREATE DATABASE "{made}"')
        finally:
            await conn.close()

    asyncio.run(make())
    monkeypatch.setattr(
        restore,
        "public_closing_command",
        lambda d: real(d).replace(revoke.group(0).replace("x", d), "SELECT 1"),
    )
    assert restore_closing_run(cluster, made).returncode == 0
    try:
        as_role(cluster, MART_READER, cluster.mart_password, made)
    except REFUSED:
        pytest.fail("the revoke was taken out and the role was refused: the probe cannot see it")


def test_the_restore_closes_each_database_it_makes_before_loading_its_dump(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """In the order the restore runs them, with `psql` faked (the real command is run above): made,
    closed, the catalogue asked, then loaded. A refusal of the closing is said in words and stops
    nothing; the dump is loaded."""
    from harness import restore

    out = tmp_path / "deploy" / "local-lite"
    out.mkdir(parents=True)
    (out / "compose.yaml").write_text("services: {}\n", encoding="utf-8")
    (out / "deployment.env").write_text(
        "POSTGRES_USER=osprey\nPOSTGRES_DB=ospreyflow\n", encoding="utf-8"
    )
    order: list[str] = []
    refuse = {"on": False}

    def run(command: list[str], **kwargs: Any) -> subprocess.CompletedProcess[Any]:
        if "-Atc" in command:
            sql = command[-1]
            if sql.startswith("select datname"):
                return subprocess.CompletedProcess(command, 0, stdout="ospreyflow\n", stderr="")
            if sql.startswith("CREATE DATABASE"):
                order.append("made")
            elif "REVOKE CONNECT" in sql:
                order.append("closed")
                if refuse["on"]:
                    return subprocess.CompletedProcess(
                        command, 1, stdout="", stderr="permission denied"
                    )
            elif sql.startswith("SELECT EXISTS"):
                order.append("asked")
                return subprocess.CompletedProcess(
                    command, 0, stdout="t\n" if refuse["on"] else "f\n", stderr=""
                )
            return subprocess.CompletedProcess(command, 0, stdout="", stderr="")
        order.append("loaded")
        return subprocess.CompletedProcess(command, 0, stdout=b"", stderr=b"")

    monkeypatch.setattr(restore.subprocess, "run", run)
    dump = tmp_path / "superset.sql"
    dump.write_text("CREATE TABLE dashboards ();\n", encoding="utf-8")
    restore.restore_postgres_all(out / "compose.yaml", [dump], None)
    assert order == ["made", "closed", "asked", "loaded"], order
    assert "could not take" not in capsys.readouterr().err
    order.clear()
    refuse["on"] = True
    restore.restore_postgres_all(out / "compose.yaml", [dump], None)
    assert order == ["made", "closed", "asked", "loaded"], order
    words = capsys.readouterr().err
    assert "superset" in words and "could not take CONNECT and TEMPORARY from PUBLIC" in words, (
        words
    )


# --- row 2: the EXECUTE closing's refusal words, and the step's own login's default privileges --------

THE_WORDS = (
    "could not take",
    "could not set the default privileges",
    "does not exist on this server",
)
FUNCTIONS_WORDS = "could not take EXECUTE on the functions"
DEFAULTS_WORDS = "could not set the default privileges"
LOGIN_DEFAULTS = "ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;"
GATEWAY_DEFAULTS = (
    "ALTER DEFAULT PRIVILEGES FOR ROLE litellm REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;"
)
READER_DEFAULTS = (
    f"ALTER DEFAULT PRIVILEGES FOR ROLE litellm REVOKE EXECUTE ON FUNCTIONS FROM {ROLE};"
)


def the_words_in(output: str) -> list[str]:
    return [w for w in THE_WORDS if w in output]


def test_a_function_the_login_may_not_take_execute_on_is_said_in_words(
    tmp_path_factory: pytest.TempPathFactory,
) -> None:
    """A function the server's superuser made in the gateway's database: PUBLIC holds EXECUTE on it and
    the managed login, which does not own it, cannot take that away. The step says so, names the
    database, exits 0 and the gateway's role still connects."""
    with running_postgres(tmp_path_factory.mktemp("ad1c-functions-refusal")) as running:
        planted = Cluster(running, "managed")
        planted.start()
        refused = Step(planted)
        assert refused.run().returncode == 0

        async def somebody_elses_function() -> None:
            conn = await planted.connect("postgres", planted.superuser_password, "litellm")
            try:
                await conn.execute(
                    "CREATE FUNCTION public.osprey_not_the_logins() RETURNS int LANGUAGE sql AS 'SELECT 1'"
                )
            finally:
                await conn.close()

        asyncio.run(somebody_elses_function())
        done = refused.run()
        assert done.returncode == 0, done.stderr
        assert FUNCTIONS_WORDS in done.stderr and "litellm" in done.stderr, done.stderr
        assert as_role(planted, "litellm", refused.db_password, "litellm")
        for secret in (refused.reader_password, refused.db_password, planted.managed_password):
            assert secret not in refused.output


@pytest.mark.parametrize("statement", [GATEWAY_DEFAULTS, LOGIN_DEFAULTS])
def test_default_privileges_a_login_may_not_set_are_said_in_words_once_each(
    statement: str, tmp_path_factory: pytest.TempPathFactory
) -> None:
    """The statement made one the database refuses (the same statement for a role the managed login is
    no member of: `permission denied to change default privileges`): the words follow it, once, the
    step exits 0 and the gateway's role connects. Red with that statement's `\\if :ERROR` block gone."""
    with running_postgres(tmp_path_factory.mktemp("ad1c-defaults-refusal")) as running:
        planted = Cluster(running, "managed")
        planted.start()
        refused = Step(planted)
        assert statement in refused.script, statement
        refused.script = refused.script.replace(
            statement,
            "ALTER DEFAULT PRIVILEGES FOR ROLE postgres REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;",
        )
        done = refused.run()
        assert done.returncode == 0, done.stderr
        assert done.stderr.count(DEFAULTS_WORDS) == 1, done.stderr
        assert as_role(planted, "litellm", refused.db_password, "litellm")


def test_a_default_privilege_of_the_steps_own_login_is_what_keeps_a_function_it_makes_from_the_reader(
    cluster: Cluster, step: Step, gateway_database: dict[str, str]
) -> None:
    """A function the step's own login makes **after** the step has run: PUBLIC would hold EXECUTE on it
    (the PostgreSQL default); the reader is refused."""
    name = f"osprey_by_the_login_{secrets.token_hex(3)}"

    async def make() -> None:
        conn = await cluster.connect(cluster.step_login, cluster.step_password, "litellm")
        try:
            await conn.execute(
                f"CREATE FUNCTION public.{name}() RETURNS int LANGUAGE sql AS 'SELECT 1'"
            )
        finally:
            await conn.close()

    asyncio.run(make())
    with pytest.raises(REFUSED):
        as_role(cluster, ROLE, step.reader_password, "litellm", f"SELECT {name}()")
    assert as_role(
        cluster, cluster.step_login, cluster.step_password, "litellm", f"SELECT {name}()"
    )


def test_the_logins_default_privilege_is_what_closes_its_door(
    tmp_path_factory: pytest.TempPathFactory,
) -> None:
    """Rule 15: the step without that one statement lets the reader run a function the login makes."""
    for login in LOGINS:
        with (
            server_first(server_bins()[0]),
            running_postgres(tmp_path_factory.mktemp("ad1c-login-defaults")) as running,
        ):
            planted = Cluster(running, login)
            planted.start()
            gateway = Step(planted)
            assert LOGIN_DEFAULTS in gateway.script
            gateway.script = gateway.script.replace(LOGIN_DEFAULTS, "SELECT 1;")
            make_database(planted, gateway)

            async def make() -> None:
                conn = await planted.connect(planted.step_login, planted.step_password, "litellm")
                try:
                    await conn.execute(
                        "CREATE FUNCTION public.osprey_by_the_login() RETURNS int LANGUAGE sql AS 'SELECT 1'"
                    )
                finally:
                    await conn.close()

            asyncio.run(make())
            try:
                as_role(
                    planted,
                    ROLE,
                    gateway.reader_password,
                    "litellm",
                    "SELECT osprey_by_the_login()",
                )
            except REFUSED:
                pytest.fail(
                    f"{login}: refused with the statement taken out: the probe cannot see it"
                )


# --- row 3: the closing words are only ever true ----------------------------------------------------------


def test_a_healthy_run_says_none_of_the_closing_words(
    cluster: Cluster, step: Step, gateway_database: dict[str, str], keycloak_database: Step
) -> None:
    """Every revoke succeeds (the bootstrap superuser, and the managed shape on a database it owns): the
    step's output holds none of the words that say a revoke was refused, on the first run and the
    rerun, for the gateway's step and Keycloak's."""
    for each in (step, keycloak_database, step):
        before = len(each.output)
        done = each.run()
        assert done.returncode == 0, done.stderr
        assert the_words_in(each.output[before:]) == [], each.output[before:]


HEALTHY_PLANTS = [
    pytest.param(
        "\\elif :db_open\n", "\\else\n", "a catalogue check replaced by `\\else`", id="else"
    ),
    pytest.param("\\elif :db_open\n", "\\elif true\n", "the db_open check dropped", id="no-check"),
    pytest.param(
        "\\if :functions_open\n", "\\if true\n", "the functions check dropped", id="functions"
    ),
]


@pytest.mark.parametrize(("old", "new", "what"), HEALTHY_PLANTS)
def test_the_healthy_run_check_sees_words_planted_into_the_steps_text(
    cluster: Cluster, step: Step, gateway_database: dict[str, str], old: str, new: str, what: str
) -> None:
    """Rule 15: the same healthy run, on the step with the check changed, prints the words: so the case
    above is red for each change."""
    planted = Step(cluster)
    planted.db_password, planted.reader_password = step.db_password, step.reader_password
    assert old in planted.script, f"{what}: the step does not hold {old!r}"
    planted.script = planted.script.replace(old, new)
    done = planted.run()
    assert done.returncode == 0, done.stderr
    assert the_words_in(planted.output) != [], f"{what}: the words did not appear on a healthy run"
