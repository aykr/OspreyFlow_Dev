"""Superset's start for OspreyFlow (`06_DECISIONS.md` ADR-111 Amendment 2): make the metadata
database if it is missing, close it to PUBLIC, migrate it, register the reporting mart as Superset's
one data source (read through the read-only login), then serve. Idempotent: every restart repeats it
harmlessly.

**The metadata database is closed to PUBLIC** (ADR-135 Amendment 15 decision 1, AD1c round 11: the
owner's ruling of 25 November 2026 that this database counts as one the deployment makes).
PostgreSQL gives PUBLIC `CONNECT` and `TEMPORARY` on every database, so any login on the server
(the gateway's token reader included) could log in to it and make temporary tables. It is made
here, on the same server, with the Conduit's login, so it is closed here: the login (the one
Superset connects to it as) keeps `CONNECT` by name, **granted first** so that a refused revoke
never costs Superset its own connection, and PUBLIC loses both. The catalogue is asked afterwards,
and the words below are said only when PUBLIC does still hold one (a managed server's login may not
own the database). Nothing here stops Superset: a refusal is said in words on the error output and
the start goes on.
"""

import os
import subprocess
import sys
from typing import Any
from urllib.parse import quote

#: The statements, one each so that a test can take one out. `{db}` is the database's name quoted
#: as an identifier; the grant comes before the revoke.
GRANT_TO_LOGIN = "GRANT CONNECT ON DATABASE {db} TO CURRENT_USER"
REVOKE_FROM_PUBLIC = "REVOKE CONNECT, TEMPORARY ON DATABASE {db} FROM PUBLIC"
#: Whether PUBLIC still holds `CONNECT` or `TEMPORARY` on the database (the catalogue, not the
#: statements' own answers: a revoke by a login that does not own the database may only warn).
PUBLIC_STILL_HOLDS = (
    "SELECT EXISTS (SELECT FROM pg_database d, "
    "aclexplode(COALESCE(d.datacl, acldefault('d', d.datdba))) a "
    "WHERE d.datname = '{literal}' AND a.grantee = 0 "
    "AND a.privilege_type IN ('CONNECT', 'TEMPORARY'))"
)


def close_to_public(cur: Any, name: str) -> None:
    """Take `CONNECT` and `TEMPORARY` on the database `name` from PUBLIC and grant `CONNECT` to the
    login this cursor is connected as. Safe to run twice. Says on the error output, in words, what
    it could not do, and never raises."""
    db = '"' + name.replace('"', '""') + '"'
    for statement in (GRANT_TO_LOGIN, REVOKE_FROM_PUBLIC):
        try:
            cur.execute(statement.format(db=db))
        except Exception:  # noqa: BLE001, S110 - a refusal is read from the catalogue below
            pass
    try:
        cur.execute(PUBLIC_STILL_HOLDS.format(literal=name.replace("'", "''")))
        open_to_public = bool(cur.fetchone()[0])
    except Exception:  # noqa: BLE001
        open_to_public = True
    if open_to_public:
        print(
            "this login could not take CONNECT and TEMPORARY from PUBLIC on the database "
            f"{name}, so every role can still connect to it and make temporary tables there, and "
            f"Superset is not stopped. A login that owns {name} can run REVOKE CONNECT, TEMPORARY "
            f"ON DATABASE {name} FROM PUBLIC.",
            file=sys.stderr,
        )


def superset(*args: str) -> None:
    subprocess.run(["superset", *args], check=True)


def main() -> None:
    import psycopg2  # in Superset's own image only (`Dockerfile`)

    host = os.environ.get("POSTGRES_HOST", "postgres")
    port = int(os.environ.get("POSTGRES_PORT", "5432"))
    user, password = os.environ["POSTGRES_USER"], os.environ["POSTGRES_PASSWORD"]
    metadata = os.environ.get("SUPERSET_METADATA_DB", "superset")
    # A managed server's TLS requirement and a password its secret store made (`05_DEPLOYMENT.md`
    # §3a).
    sslmode = os.environ.get("POSTGRES_SSLMODE") or None

    conn = psycopg2.connect(
        user=user,
        host=host,
        port=port,
        password=password,
        dbname=os.environ.get("POSTGRES_DB", "ospreyflow"),
        sslmode=sslmode,
    )
    conn.autocommit = True  # CREATE DATABASE cannot run inside a transaction
    with conn.cursor() as cur:
        cur.execute("SELECT 1 FROM pg_database WHERE datname = %s", (metadata,))
        if cur.fetchone() is None:
            cur.execute(f'CREATE DATABASE "{metadata}"')
        close_to_public(cur, metadata)
    conn.close()

    superset("db", "upgrade")
    superset("init")
    reader = os.environ.get("REPORT_MART_READER", "osprey_reports_reader")
    reader_password = os.environ["REPORT_MART_READER_PASSWORD"]
    mart_db = os.environ.get("POSTGRES_DB", "ospreyflow")
    mart = (
        f"postgresql+psycopg2://{quote(reader, safe='')}:{quote(reader_password, safe='')}"
        f"@{host}:{port}/{mart_db}" + (f"?sslmode={sslmode}" if sslmode else "")
    )
    superset("set-database-uri", "--database_name", "OspreyFlow reports", "--uri", mart)
    # ADR-111 Amendment 3: the guest role and the Conduit's service user, after the mart is a
    # source.
    subprocess.run([sys.executable, "/app/osprey_setup.py"], check=True)

    sys.stdout.flush()
    # fmt: off
    os.execvp("gunicorn", [
        "gunicorn", "--workers", "2", "--worker-class", "gthread", "--threads", "4",
        "--timeout", "120", "--bind", "0.0.0.0:8088", "superset.app:create_app()",
    ])
    # fmt: on


if __name__ == "__main__":
    main()
