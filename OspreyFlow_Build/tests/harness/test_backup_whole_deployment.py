"""The backup carries the whole deployment (`06_DECISIONS.md` ADR-114 Amendment 3, B2e): every Postgres
database — the dashboards' own `superset` beside `ospreyflow` — with the roles they grant to, and the
realm's people and dashboard identities with their ids; the restore brings each back in an order a
fresh server accepts.

Found before this was written: the backup dumped one database, so a restore would have lost every
Superset dashboard; and Keycloak runs with no persistent store, so no backup held anyone's account —
restoring the cases without the people who hold their grants locks everyone out.

What a mistake would do, and the case that catches it:
- a database left out of the set — `test_every_database_is_dumped_and_the_roles_with_them`;
- a database that dumped nothing passed as a backup — `test_an_empty_dump_of_any_database_is_refused`;
- the identity file readable by anyone, or the dashboards' setting or Superset's key lost —
  `test_the_identity_item_is_the_owners_alone_and_carries_report_syncs_dashboards`;
- a restore refused by a fresh server for a missing role or database, or one that puts the old
  deployment's role passwords over the new one's (found at B2e: the Conduit and Superset were
  refused at sign-in) — `test_restore_replays_roles_first_and_creates_a_missing_database` and
  `test_every_database_is_dumped_and_the_roles_with_them`;
- Superset's dump loaded over the schema the fresh install's Superset made for itself, which a
  `--clean` dump cannot clear because it drops only what it made (found at B4's replacement:
  Superset 6.1 built fresh has `slices_table_id_fkey`, the same revision reached by upgrading from
  4.1 has not, and `DROP CONSTRAINT tables_pkey` was refused) —
  `test_a_database_the_fresh_install_made_is_replaced_whole_before_its_dump_is_loaded`;
- the people not brought back, or their passwords not set again —
  `test_restore_brings_the_identity_back_and_sets_the_dashboards_setting`.

Found taking the owner's backup before the replacement: the data volume holds the Ingest Studio's
published-recipes repository (`<data>/recipes`, a git repository) beside the analytics file, and no
item carried it; and `docker cp` into a container leaves a file owned by the host's user, so a
restored analytics file was read-only to the Conduit, which runs as `osprey`:
- the recipes repository left out of the set — `test_the_published_recipes_repository_is_in_the_set`
  and `test_the_set_names_the_recipes_item`;
- a restored file the Conduit cannot write — `test_restored_files_are_handed_to_the_conduits_user`.

ADR-152 Amendment 6 point 3 added the appearance file and the logo to the set, read from the
Conduit's own volume through `docker compose` (ADMIN1b: this file's fake deployment had no `api`
to answer, so its two whole-set cases reached the real CLI and failed on CI):
- a set without the appearance files, or with other bytes than the Conduit holds, its lock file
  among them, or none from a stopped Conduit (a quiesced backup) —
  `test_the_whole_set_holds_the_appearance_files_byte_for_byte`;
- a set kept, silently without them, where there is no Conduit to read them from —
  `test_a_set_is_not_kept_where_the_appearance_cannot_be_read`;
- an appearance item in a fresh deployment's set — the two whole-set cases above those.
"""

from __future__ import annotations

import json
import shlex
import stat
import subprocess
import tarfile
from pathlib import Path
from typing import Any

import pytest
import yaml
from harness import backup, restore

ENV = (
    "POSTGRES_USER=osprey\nPOSTGRES_DB=ospreyflow\nOSPREY_KEYCLOAK_PORT=8081\n"
    "OSPREY_KEYCLOAK_ADMIN_PASSWORD=kc-admin-secret\n"
    'REPORT_SYNC_DASHBOARDS=[{"client_id": "osprey-dashboard-c", "secret": "s", "weeks": 12}]\n'
    "SUPERSET_SECRET_KEY=old-superset-key\n"
)


@pytest.fixture
def deployment(tmp_path: Path) -> Path:
    out = tmp_path / "deploy" / "local-lite"
    out.mkdir(parents=True)
    (out / "compose.yaml").write_text("services: {}\n", encoding="utf-8")
    (out / "deployment.env").write_text(ENV, encoding="utf-8")
    return out / "compose.yaml"


#: Where the render mounts the appearance volume in the Conduit's container: written out here, not
#: read from `harness.backup`, so a backup that reads another folder finds nothing.
APPEARANCE_IN_CONDUIT = "/run/osprey/appearance-settings"
#: A PNG's signature, then every byte value: a logo a text read would not bring back whole.
LOGO = b"\x89PNG\r\n\x1a\n" + bytes(range(256))


#: The two ways the appearance read goes into the `api` service, each followed by its script.
EXEC_IN_API = ["exec", "-T", "api", "sh", "-c"]
ONE_OFF_API = ["run", "--rm", "--no-deps", "-T", "--entrypoint", "sh", "api", "-c"]
_BACKUPS_OWN_RUN = backup._run


def _answer_for_the_api(
    monkeypatch: pytest.MonkeyPatch, compose_file: Path, volume: Path, *, running: bool = True
) -> list[list[str]]:
    """Docker's part of the appearance read, faked at `backup._run`, the one seam it reaches
    Docker through (every other store is faked a level up). The Conduit's script is run for real,
    its folder being `volume`, by the backup's own runner. What the real CLI refuses is refused in
    its words, as a non-zero exit: a service the compose file does not name, and `exec` into one
    that is not running. Any other command fails the case. Returns each way in it was asked."""
    asked: list[list[str]] = []

    def run(command: list[str], *, item: str, **_kwargs: Any) -> str:
        head = backup._compose(compose_file)
        assert command[: len(head)] == head, command
        way, script = command[len(head) : -1], command[-1]
        assert way in (EXEC_IN_API, ONE_OFF_API), command
        asked.append(way)
        if "api" not in yaml.safe_load(compose_file.read_text(encoding="utf-8"))["services"]:
            script = f"echo {shlex.quote('no such service: api')} >&2; exit 1"
        elif way == EXEC_IN_API and not running:
            script = f"echo {shlex.quote('service \"api\" is not running')} >&2; exit 1"
        else:
            script = script.replace(APPEARANCE_IN_CONDUIT, str(volume))
        return _BACKUPS_OWN_RUN(["sh", "-c", script], item=item)

    monkeypatch.setattr(backup, "_run", run)
    return asked


@pytest.fixture
def api_volume(deployment: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """The deployment has an `api` service, and this folder is its appearance volume: empty, as
    on a fresh deployment, until a case puts files in it."""
    deployment.write_text("services:\n  api: {}\n", encoding="utf-8")
    volume = tmp_path / "appearance-volume"
    volume.mkdir()
    _answer_for_the_api(monkeypatch, deployment, volume)
    return volume


def _fake_postgres(databases: dict[str, str], seen: list[list[str]]) -> Any:
    def run(command: list[str], *, item: str, capture: bool = True) -> str:
        seen.append(command)
        tail = command[command.index("postgres") + 1 :] if "postgres" in command else command
        if tail[:1] == ["pg_dumpall"]:
            assert "--no-role-passwords" in tail, "a role's password belongs to the deployment"
            return "CREATE ROLE osprey_reports_reader;\n"
        if tail[:1] == ["psql"]:
            return "\n".join(databases) + "\n"
        if tail[:1] == ["pg_dump"]:
            return databases[tail[-1]]
        raise AssertionError(command)

    return run


def test_every_database_is_dumped_and_the_roles_with_them(deployment: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    seen: list[list[str]] = []
    dbs = {"ospreyflow": "CREATE TABLE investigations ();\n", "superset": "CREATE TABLE dashboards ();\n"}
    monkeypatch.setattr(backup, "_run", _fake_postgres(dbs, seen))
    written = backup.backup_postgres_all(deployment, deployment.parent / "set" / "postgres")
    assert sorted(p.name for _item, p in written) == ["dump.sql", "roles.sql", "superset.sql"]
    assert {item for item, _p in written} == {"postgres", "postgres-roles"}
    assert (deployment.parent / "set" / "postgres" / "superset.sql").read_text() == dbs["superset"]


def test_an_empty_dump_of_any_database_is_refused(deployment: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    dbs = {"ospreyflow": "CREATE TABLE investigations ();\n", "superset": "-- nothing\n"}
    monkeypatch.setattr(backup, "_run", _fake_postgres(dbs, []))
    with pytest.raises(backup.BackupFailed, match="superset"):
        backup.backup_postgres_all(deployment, deployment.parent / "set" / "postgres")


def test_the_identity_item_is_the_owners_alone_and_carries_report_syncs_dashboards(
    deployment: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    asked: dict[str, str] = {}

    def token(*, issuer: str, admin_user: str, admin_password: str) -> str:
        asked.update(issuer=issuer, password=admin_password)
        return "t"

    monkeypatch.setattr(backup.keycloak_admin, "admin_token", token)
    monkeypatch.setattr(backup.identity, "export_identity",
                        lambda **kw: {"format": 1, "realm": kw["realm"], "people": [], "dashboards": []})  # fmt: skip
    path = backup.backup_identity(deployment, deployment.parent / "set" / "identity" / "realm.json")
    assert asked == {"issuer": "http://127.0.0.1:8081", "password": "kc-admin-secret"}
    assert stat.S_IMODE(path.stat().st_mode) == 0o600
    held = json.loads(path.read_text(encoding="utf-8"))
    assert held["realm"] == "osprey"
    assert json.loads(held["report_sync_dashboards"])[0]["client_id"] == "osprey-dashboard-c"
    # Superset encrypts fields of its own database with this key; restored under a fresh install's
    # new key it could not read them ("Invalid decryption key", found at B2e).
    assert held["superset_secret_key"] == "old-superset-key"


def test_restore_replays_roles_first_and_creates_a_missing_database(
    deployment: Path, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    calls: list[tuple[list[str], str]] = []

    def run(command: list[str], **kwargs: Any) -> subprocess.CompletedProcess[str]:
        stdin = kwargs.get("stdin")
        if stdin is not None:
            # What the real `subprocess.run` does with a stdin it is given: asks for its file
            # descriptor. An in-memory buffer has none (`io.UnsupportedOperation: fileno`), which is
            # how the first live restore failed at B2e while this fake read the buffer happily.
            stdin.fileno()
        body = stdin.read() if stdin is not None else kwargs.get("input") or b""
        calls.append((command, body.decode() if isinstance(body, bytes) else body))
        out = "ospreyflow\n" if "-Atc" in command else ""
        return subprocess.CompletedProcess(command, 0, stdout=out, stderr="")

    monkeypatch.setattr(restore.subprocess, "run", run)
    folder = tmp_path / "set" / "postgres"
    folder.mkdir(parents=True)
    (folder / "roles.sql").write_text(
        "CREATE ROLE osprey_reports_reader;\n"
        "ALTER ROLE osprey_reports_reader WITH NOSUPERUSER LOGIN PASSWORD 'SCRAM-SHA-256$4096:old';\n"
        "ALTER ROLE osprey WITH SUPERUSER LOGIN PASSWORD 'md5old';\n",
        encoding="utf-8",
    )
    (folder / "dump.sql").write_text("CREATE TABLE investigations ();\n", encoding="utf-8")
    (folder / "superset.sql").write_text("CREATE TABLE dashboards ();\n", encoding="utf-8")
    restore.restore_postgres_all(deployment, [folder / "dump.sql", folder / "superset.sql"], folder / "roles.sql")
    sent = [body for _c, body in calls]
    assert sent[0].startswith("CREATE ROLE"), "roles before any database"
    # Found at B2e: replaying the old hashes locked the Conduit and Superset out of the fresh
    # server, whose passwords are the new deployment.env's.
    assert "PASSWORD" not in sent[0] and "old" not in sent[0]
    assert "ALTER ROLE osprey_reports_reader WITH NOSUPERUSER LOGIN" in sent[0], "the rest kept"
    created = [c for c, _b in calls if any("CREATE DATABASE" in part for part in c)]
    assert len(created) == 1 and any('"superset"' in part for part in created[0])
    targets = [c[-1] for c, body in calls if body.startswith("CREATE TABLE")]
    assert targets == ["ospreyflow", "superset"]


def test_a_database_the_fresh_install_made_is_replaced_whole_before_its_dump_is_loaded(
    deployment: Path, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    # Each database's schema: who made it. The fresh install's Superset made its own; Postgres
    # refuses a dump's `--clean` drops over a schema the dump did not make, as the real one did.
    schema = {"ospreyflow": "conduit", "superset": "fresh-superset", "postgres": ""}
    loaded: list[str] = []

    def run(command: list[str], **kwargs: Any) -> subprocess.CompletedProcess[Any]:
        if "-Atc" in command:
            sql = command[-1]
            target = command[command.index("-d") + 1]
            assert target == "postgres", "a database is dropped or made from another one"
            if sql.startswith("DROP DATABASE"):
                assert "WITH (FORCE)" in sql, "the running Superset holds connections to it"
                schema.pop(sql.split('"')[1])
            elif sql.startswith("CREATE DATABASE"):
                schema[sql.split('"')[1]] = ""
            return subprocess.CompletedProcess(command, 0, stdout="\n".join(schema) + "\n", stderr="")
        database = command[-1]
        if schema.get(database) == "fresh-superset":
            return subprocess.CompletedProcess(
                command, 3, stdout=b"", stderr=b"ERROR:  cannot drop constraint tables_pkey on table public.tables"
            )
        loaded.append(database)
        return subprocess.CompletedProcess(command, 0, stdout=b"", stderr=b"")

    monkeypatch.setattr(restore.subprocess, "run", run)
    folder = tmp_path / "set" / "postgres"
    folder.mkdir(parents=True)
    (folder / "dump.sql").write_text("CREATE TABLE investigations ();\n", encoding="utf-8")
    (folder / "superset.sql").write_text("CREATE TABLE dashboards ();\n", encoding="utf-8")
    restore.restore_postgres_all(deployment, [folder / "dump.sql", folder / "superset.sql"], None)
    assert loaded == ["ospreyflow", "superset"]
    # The deployment's own database is the Conduit's, whose schema is this commit's own and which
    # the running Conduit is connected to: it is loaded over, as B2e and B3 proved live, not dropped.
    assert schema["ospreyflow"] == "conduit"


def test_restore_brings_the_identity_back_and_sets_the_dashboards_setting(
    deployment: Path, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    imported: list[dict[str, Any]] = []
    registered: list[Path] = []
    monkeypatch.setattr(restore.keycloak_admin, "admin_token", lambda **kw: "t")
    monkeypatch.setattr(restore.identity, "import_identity",
                        lambda **kw: imported.append(kw["identity"]) or {"people": 4, "dashboards": 1, "replaced": 4})  # fmt: skip
    monkeypatch.setattr(restore, "_register_sign_in", lambda env_path: registered.append(env_path))
    env = deployment.parent / "deployment.env"
    env.write_text("POSTGRES_USER=osprey\nOSPREY_KEYCLOAK_ADMIN_PASSWORD=new\nREPORT_SYNC_DASHBOARDS=[]\n"
                   "SUPERSET_SECRET_KEY=fresh-key\n", encoding="utf-8")  # fmt: skip
    held = tmp_path / "realm.json"
    held.write_text(json.dumps({"format": 1, "realm": "osprey", "people": [], "dashboards": [],
                                "report_sync_dashboards": '[{"client_id": "osprey-dashboard-c"}]',
                                "superset_secret_key": "old-superset-key"}),
                    encoding="utf-8")  # fmt: skip
    summary = restore.restore_identity(deployment, held)
    assert summary["people"] == 4 and imported and registered == [env]
    lines = env.read_text(encoding="utf-8").splitlines()
    assert 'REPORT_SYNC_DASHBOARDS=[{"client_id": "osprey-dashboard-c"}]' in lines
    assert sum(line.startswith("REPORT_SYNC_DASHBOARDS=") for line in lines) == 1
    assert [line for line in lines if line.startswith("SUPERSET_SECRET_KEY=")] == [
        "SUPERSET_SECRET_KEY=old-superset-key"
    ], "the key the restored dashboards were encrypted with"


def test_the_published_recipes_repository_is_in_the_set(
    deployment: Path, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    asked: list[list[str]] = []

    def run(command: list[str], **kwargs: Any) -> subprocess.CompletedProcess[str]:
        asked.append(command)
        source, target = command[-2], Path(command[-1])
        if not source.endswith("/var/lib/osprey/data/recipes"):
            return subprocess.CompletedProcess(command, 1, stdout="", stderr=f"Error response from daemon: Could not find the file {source.partition(':')[2]} in container osprey-small-api-1")
        (target / ".git").mkdir(parents=True)
        (target / ".git" / "HEAD").write_text("ref: refs/heads/main\n", encoding="utf-8")
        (target / "recipes").mkdir()
        (target / "recipes" / "r1.yaml").write_text("id: r1\n", encoding="utf-8")
        return subprocess.CompletedProcess(command, 0, stdout="", stderr="")

    monkeypatch.setattr(backup.subprocess, "run", run)
    archive = backup.backup_recipes(deployment, tmp_path / "set" / "recipes" / "recipes.tar.gz",
                                    container_path="/var/lib/osprey/data/recipes", work_dir=tmp_path / "set")  # fmt: skip
    assert archive is not None and asked[0][-2] == "api:/var/lib/osprey/data/recipes"
    with tarfile.open(archive, "r:gz") as held:
        names = set(held.getnames())
    assert {"recipes/.git/HEAD", "recipes/recipes/r1.yaml"} <= names, "the history travels too"
    assert not (tmp_path / "set" / ".recipes-staging").exists()
    none = backup.backup_recipes(deployment, tmp_path / "other.tar.gz",
                                 container_path="/elsewhere/recipes", work_dir=tmp_path)  # fmt: skip
    assert none is None, "a deployment that never published has no repository, which is not an error"


def test_the_set_names_the_recipes_item(
    deployment: Path, monkeypatch: pytest.MonkeyPatch, tmp_path: Path, api_volume: Path
) -> None:
    def touch(path: Path) -> Path:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b"x")
        return path

    monkeypatch.setattr(backup, "_conduit_is_running", lambda compose_file: False)
    monkeypatch.setattr(backup, "git_sha", lambda: "abc")
    monkeypatch.setattr(backup, "schema_versions", lambda: {"ontology": "13"})
    monkeypatch.setattr(backup, "CONFIGURATION_SOURCES", ())
    monkeypatch.setattr(backup, "backup_graph_store", lambda c, d, **kw: touch(d))
    monkeypatch.setattr(backup, "backup_postgres_all", lambda c, f: [("postgres", touch(f / "dump.sql"))])
    monkeypatch.setattr(backup, "backup_identity", lambda c, d: touch(d))
    # ADR-135 Amendment 2: a deployment whose Models were never changed has no models file.
    monkeypatch.setattr(backup, "backup_models_file", lambda c, d: None)
    monkeypatch.setattr(backup, "backup_maps_file", lambda c, d: None)
    monkeypatch.setattr(backup, "backup_object_store", lambda c, d, **kw: touch(d))
    monkeypatch.setattr(backup, "backup_analytics", lambda c, d, **kw: touch(d))
    seen: dict[str, str] = {}
    monkeypatch.setattr(backup, "backup_recipes",
                        lambda c, d, **kw: seen.update(path=kw["container_path"]) or touch(d))  # fmt: skip
    target = backup.run_backup(compose_file=deployment, out_root=tmp_path / "sets", profile="local-lite",
                               database="ospreyflow", analytics_container_path="/var/lib/osprey/data/analytics.duckdb",
                               require_quiesced=False)  # fmt: skip
    manifest = json.loads((target / "manifest.json").read_text(encoding="utf-8"))
    assert "recipes" in {entry["item"] for entry in manifest["files"]}
    assert "appearance" not in {entry["item"] for entry in manifest["files"]}, "a fresh deployment"
    assert seen["path"] == "/var/lib/osprey/data/recipes", "where the renderer puts the repository"


def test_restored_files_are_handed_to_the_conduits_user(
    deployment: Path, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    ran: list[list[str]] = []
    monkeypatch.setattr(restore, "_run", lambda command, **kw: ran.append(command) or "")
    database = tmp_path / "analytics.duckdb"
    database.write_bytes(b"duck")
    restore.restore_analytics(deployment, database, container_path="/var/lib/osprey/data/analytics.duckdb")
    staging = tmp_path / "held"
    (staging / "recipes" / ".git").mkdir(parents=True)
    archive = tmp_path / "recipes.tar.gz"
    with tarfile.open(archive, "w:gz") as tar:
        tar.add(staging / "recipes", arcname="recipes")
    restore.restore_recipes(deployment, archive, container_path="/var/lib/osprey/data/recipes", work_dir=tmp_path)
    copies = [c for c in ran if "cp" in c]
    owners = [c for c in ran if "chown" in c]
    assert [c[-1] for c in copies] == ["api:/var/lib/osprey/data/analytics.duckdb", "api:/var/lib/osprey/data/recipes"]
    assert len(owners) == 2
    for chown, path in zip(owners, ("/var/lib/osprey/data/analytics.duckdb", "/var/lib/osprey/data/recipes"), strict=True):
        assert chown[chown.index("run"):][:6] == ["run", "--rm", "--no-deps", "--user", "root", "--entrypoint"]
        assert chown[-3:] == ["-R", "osprey:osprey", path]
        assert ran.index(chown) > ran.index(next(c for c in copies if c[-1].endswith(path))), "after the copy"


def test_a_clickhouse_deployment_is_refused_in_words_before_anything_is_written(tmp_path: Path) -> None:
    """ADR-114 decision 9: the set does not yet copy ClickHouse, so a backup of a deployment whose
    events are there is refused, not taken without them (rule 2: never a silent partial)."""
    out_root = tmp_path / "sets"
    with pytest.raises(backup.BackupFailed) as refused:
        backup.run_backup(
            compose_file=tmp_path / "compose.yaml", out_root=out_root, profile="small",
            database="osprey", analytics_container_path="/data/analytics.duckdb",
            require_quiesced=False, analytics_engine="clickhouse",
        )
    assert refused.value.item == "analytics"
    assert "ClickHouse" in refused.value.detail
    assert not out_root.exists()


def test_a_deployment_on_a_managed_database_is_refused_in_words_before_anything_is_written(
    tmp_path: Path,
) -> None:
    """05 §3a: the cloud's own backups protect a managed database; a dump from inside the server
    would be a second, unscheduled copy no one restores from — and `compose exec postgres` has no
    container to run in."""
    out_root = tmp_path / "sets"
    with pytest.raises(backup.BackupFailed) as refused:
        backup.run_backup(
            compose_file=tmp_path / "compose.yaml", out_root=out_root, profile="small",
            database="osprey", analytics_container_path="/data/analytics.duckdb",
            require_quiesced=False, managed_postgres="osprey-db.abc.eu-west-2.rds.amazonaws.com",
        )
    assert refused.value.item == "postgres"
    assert "osprey-db.abc.eu-west-2.rds.amazonaws.com" in refused.value.detail
    assert "cloud's own backups" in refused.value.detail
    assert not out_root.exists()


# --- the weights file is part of the set (ADR-120 Amendment 5, decision 2) ---------------------

WEIGHTS_RELATIVE = "config/weights.yaml"
SHIPPED_WEIGHTS = backup.REPO_ROOT / "packages" / "ontology" / "weights" / "default.yaml"


def test_the_weights_file_is_among_the_configuration_sources() -> None:
    """ADR-120 Amendment 5, decision 2. Violated by a backup that copies the ontology and the
    handling scheme but not `packages/ontology/weights/default.yaml`: a restore into a checkout
    whose weights file differs then has nothing in the set to compare it against, and stored
    weights name a version (`parameter_set`) the set cannot show. The source is the shipped file,
    under `config/weights.yaml` beside `config/ontology.yaml`."""
    sources = dict(backup.CONFIGURATION_SOURCES)

    assert WEIGHTS_RELATIVE in sources
    assert sources[WEIGHTS_RELATIVE] == SHIPPED_WEIGHTS
    assert sources[WEIGHTS_RELATIVE].is_file()


def test_a_backup_set_holds_the_weights_file_and_its_checksum(
    deployment: Path, monkeypatch: pytest.MonkeyPatch, tmp_path: Path, api_volume: Path
) -> None:
    """ADR-120 Amendment 5, decision 2. Violated by a set whose manifest or directory lacks the
    weights file, or holds one that is not the byte-for-byte copy the checksum names. Runs the
    real `run_backup` with every store faked and the real configuration sources, less
    `osprey.yaml` (the owner's own, which a unit test has no business reading)."""

    def touch(path: Path) -> Path:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b"x")
        return path

    kept = tuple(item for item in backup.CONFIGURATION_SOURCES if item[0] != "config/osprey.yaml")
    monkeypatch.setattr(backup, "CONFIGURATION_SOURCES", kept)
    monkeypatch.setattr(backup, "_conduit_is_running", lambda compose_file: False)
    monkeypatch.setattr(backup, "git_sha", lambda: "abc")
    monkeypatch.setattr(backup, "backup_graph_store", lambda c, d, **kw: touch(d))
    monkeypatch.setattr(
        backup, "backup_postgres_all", lambda c, f: [("postgres", touch(f / "dump.sql"))]
    )
    monkeypatch.setattr(backup, "backup_identity", lambda c, d: touch(d))
    # ADR-135 Amendment 2: a deployment whose Models were never changed has no models file.
    monkeypatch.setattr(backup, "backup_models_file", lambda c, d: None)
    monkeypatch.setattr(backup, "backup_maps_file", lambda c, d: None)
    monkeypatch.setattr(backup, "backup_object_store", lambda c, d, **kw: touch(d))
    monkeypatch.setattr(backup, "backup_analytics", lambda c, d, **kw: touch(d))
    monkeypatch.setattr(backup, "backup_recipes", lambda c, d, **kw: touch(d))

    target = backup.run_backup(
        compose_file=deployment,
        out_root=tmp_path / "sets",
        profile="local-lite",
        database="ospreyflow",
        analytics_container_path="/var/lib/osprey/data/analytics.duckdb",
        require_quiesced=False,
    )

    manifest = json.loads((target / "manifest.json").read_text(encoding="utf-8"))
    entries = {entry["path"]: entry for entry in manifest["files"]}
    assert WEIGHTS_RELATIVE in entries
    assert entries[WEIGHTS_RELATIVE]["item"] == "configuration"
    assert (target / WEIGHTS_RELATIVE).read_bytes() == SHIPPED_WEIGHTS.read_bytes()
    assert entries[WEIGHTS_RELATIVE]["sha256"] == backup._digest(target / WEIGHTS_RELATIVE)[1]
    assert "appearance" not in {entry["item"] for entry in manifest["files"]}, "a fresh deployment"


# --- the appearance file and the logo are part of the set (ADR-152 Amendment 6 point 3) --------


def _every_other_store_faked(monkeypatch: pytest.MonkeyPatch) -> None:
    """Every item of `run_backup` but the appearance, which is left to run as it is."""

    def touch(path: Path) -> Path:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b"x")
        return path

    monkeypatch.setattr(backup, "CONFIGURATION_SOURCES", ())
    monkeypatch.setattr(backup, "_conduit_is_running", lambda compose_file: False)
    monkeypatch.setattr(backup, "git_sha", lambda: "abc")
    monkeypatch.setattr(backup, "backup_graph_store", lambda c, d, **kw: touch(d))
    monkeypatch.setattr(
        backup, "backup_postgres_all", lambda c, f: [("postgres", touch(f / "dump.sql"))]
    )
    monkeypatch.setattr(backup, "backup_identity", lambda c, d: touch(d))
    monkeypatch.setattr(backup, "backup_models_file", lambda c, d: None)
    monkeypatch.setattr(backup, "backup_maps_file", lambda c, d: None)
    monkeypatch.setattr(backup, "backup_object_store", lambda c, d, **kw: touch(d))
    monkeypatch.setattr(backup, "backup_analytics", lambda c, d, **kw: touch(d))
    monkeypatch.setattr(backup, "backup_recipes", lambda c, d, **kw: touch(d))


def _take_a_set(deployment: Path, out_root: Path) -> Path:
    return backup.run_backup(
        compose_file=deployment,
        out_root=out_root,
        profile="local-lite",
        database="ospreyflow",
        analytics_container_path="/var/lib/osprey/data/analytics.duckdb",
        require_quiesced=False,
    )


@pytest.mark.parametrize("conduit_running", [True, False], ids=["running", "stopped"])
def test_the_whole_set_holds_the_appearance_files_byte_for_byte(
    deployment: Path,
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    api_volume: Path,
    conduit_running: bool,
) -> None:
    held = {
        "appearance.yaml": b"phase: live\nservice_name: Order tracking\n",
        "appearance-logo.png": LOGO,
    }
    for name, data in held.items():
        (api_volume / name).write_bytes(data)
    (api_volume / ".appearance.lock").write_bytes(b"")
    _every_other_store_faked(monkeypatch)
    asked = _answer_for_the_api(monkeypatch, deployment, api_volume, running=conduit_running)

    target = _take_a_set(deployment, tmp_path / "sets")

    manifest = json.loads((target / "manifest.json").read_text(encoding="utf-8"))
    entries = {e["path"]: e for e in manifest["files"] if e["item"] == "appearance"}
    assert set(entries) == {f"config/appearance/{name}" for name in held}
    for name, data in held.items():
        path = target / "config" / "appearance" / name
        assert path.read_bytes() == data, name
        assert entries[f"config/appearance/{name}"]["sha256"] == backup._digest(path)[1]
    assert sorted(p.name for p in (target / "config" / "appearance").iterdir()) == sorted(held)
    assert asked == ([EXEC_IN_API] if conduit_running else [EXEC_IN_API, ONE_OFF_API])


def test_a_set_is_not_kept_where_the_appearance_cannot_be_read(
    deployment: Path, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """The compose file here names no service at all, so Docker has no `api` to run or to enter:
    the backup fails in words and keeps nothing (rule 2)."""
    _every_other_store_faked(monkeypatch)
    _answer_for_the_api(monkeypatch, deployment, tmp_path / "no-volume")
    with pytest.raises(backup.BackupFailed, match="no such service: api") as refused:
        _take_a_set(deployment, tmp_path / "sets")
    assert refused.value.item == "appearance"
    assert list((tmp_path / "sets").iterdir()) == []


def test_schema_versions_record_the_weights_files_latest_version(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """ADR-120 Amendment 5, decision 2. Violated by a manifest whose `schema_versions` has no
    `weights` key, or one that records the first version, a fixed number or the file's length
    rather than its latest: the key is `weights`, a string like the other entries. Shown against
    the shipped file and against a planted two-version history, so a constant cannot pass."""
    import ontology.weights as weights_module
    from ontology.weights import load_weight_rules
    from tests.test_compare_vaults import _two_version_history

    monkeypatch.setattr(backup, "git_sha", lambda: "abc")

    shipped = backup.schema_versions()
    assert shipped["weights"] == str(load_weight_rules().version)

    monkeypatch.setattr(weights_module, "_DEFAULT_PATH", _two_version_history(tmp_path))
    planted = backup.schema_versions()
    assert planted["weights"] == "2"
    assert {"ontology", "handling_scheme", "git_sha"} <= set(planted), "the others are kept"


def test_a_backup_refuses_loudly_when_the_weights_file_is_missing_or_malformed(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """ADR-120 Amendment 6. Violated by a backup that records no weights version, or a made-up
    one, when the file it names cannot be read: a set that silently lacks it cannot be compared
    against later. `BackupFailed` names the weights file for a missing file and for a malformed
    one."""
    import ontology.weights as weights_module

    monkeypatch.setattr(backup, "git_sha", lambda: "abc")

    monkeypatch.setattr(weights_module, "_DEFAULT_PATH", tmp_path / "absent.yaml")
    with pytest.raises(backup.BackupFailed) as missing:
        backup.schema_versions()
    assert missing.value.item == "weights"
    assert "absent.yaml" in missing.value.detail

    broken = tmp_path / "broken.yaml"
    broken.write_text("versions: [not, a, version]\n", encoding="utf-8")
    monkeypatch.setattr(weights_module, "_DEFAULT_PATH", broken)
    with pytest.raises(backup.BackupFailed) as malformed:
        backup.schema_versions()
    assert malformed.value.item == "weights"
    assert "broken.yaml" in malformed.value.detail


def test_the_restore_check_does_not_read_the_weights_file(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """ADR-120 Amendment 6: a restore does not refuse, or crash, on the weights file. Violated by
    `check_schema_compatibility` going through a `schema_versions` that loads the weights file: a
    checkout whose file is missing or malformed would then fail the restore with an unrelated
    error before the ontology comparison. Compatible ontology completes; an incompatible one is
    still refused (the check still compares something)."""
    import ontology.weights as weights_module
    from ontology.loader import load_default_ontology

    monkeypatch.setattr(backup, "git_sha", lambda: "abc")
    monkeypatch.setattr(weights_module, "_DEFAULT_PATH", tmp_path / "absent.yaml")
    ontology = str(load_default_ontology().version)

    restore.check_schema_compatibility({"schema_versions": {"ontology": ontology}})

    with pytest.raises(restore.RestoreRefused):
        restore.check_schema_compatibility({"schema_versions": {"ontology": "0-not-this"}})


# --- a laptop install's own authority is in no set (R13, the owner's ruling of 2 December 2026)


def test_the_set_holds_no_part_of_the_deployments_own_certificate_authority(
    deployment: Path, monkeypatch: pytest.MonkeyPatch, tmp_path: Path, api_volume: Path
) -> None:
    """R13: a laptop install's authority (`pki/`, `harness.local_ca`) lives beside the compose file
    the backup reads, and the set carries none of it: no key by name or by its bytes, no `pki`
    folder, no manifest entry. After a restore the install makes a new authority
    (`test_local_ca.py::test_a_root_without_its_key_is_made_again_with_a_new_leaf`). Violated by
    any item that copies the deployment's folder, or its `pki/`, into the set. The real
    `run_backup`, every store faked but the configuration, which reads the deployment's folder."""
    from harness import local_ca

    folder = deployment.parent
    local_ca.ensure(folder / local_ca.FOLDER, ("ospreyflow.localhost", "id.ospreyflow.localhost"))
    (folder / "realm.json").write_text("{}\n", encoding="utf-8")
    secrets = {name: (folder / local_ca.FOLDER / name).read_bytes() for name in local_ca.PRIVATE}
    _every_other_store_faked(monkeypatch)
    # The configuration item runs as it is, less the owner's `osprey.yaml` (R14).
    kept = tuple(item for item in backup.CONFIGURATION_SOURCES if item[0] != "config/osprey.yaml")
    monkeypatch.setattr(backup, "CONFIGURATION_SOURCES", kept)

    target = _take_a_set(deployment, tmp_path / "sets")

    held = [path for path in target.rglob("*") if path.is_file()]
    assert (target / "config" / "compose.yaml").is_file(), "the configuration item ran"
    assert not [p for p in held if p.name in local_ca.MODES or local_ca.FOLDER in p.parts]
    for path in held:
        data = path.read_bytes()
        assert not [name for name, key in secrets.items() if key in data], path
    manifest = json.loads((target / "manifest.json").read_text(encoding="utf-8"))
    assert not [e["path"] for e in manifest["files"] if local_ca.FOLDER in Path(e["path"]).parts]
