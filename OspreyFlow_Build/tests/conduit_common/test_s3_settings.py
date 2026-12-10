"""Every S3 client the deployment builds, on the server's own cloud identity (`05_DEPLOYMENT.md`
§3a, ADR-114 Amendment 10).

pyarrow uses the cloud's default credential chain — an EC2 instance role — only when it is given no
key at all: an empty string is sent as a key. So `MINIO_CREDENTIALS=instance` must reach each client
as `None`, with the region the bucket lives in; and without it, Lite's keys must still be sent as
they are. Checked at each real call site, through the settings pyarrow itself reports.
"""

from __future__ import annotations

import ast
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from adapters.media_objectstore import MediaStoreConfig, ObjectStoreMediaStore
from schemas.sources import S3ConnectionSettings
from services.api import app as app_module
from services.api import connector_reads
from services.api.connector_reads import cloud_s3_store
from services.api.list_connector import ParquetListRows
from services.api.object_transfer import store_from_env
from services.api.site_images import site_image_storage_config
from services.api.tile_cache import tile_cache_storage_config
from services.ingest.staging import ObjectStorageConfig, filesystem


def _settings(store: Any) -> dict[str, Any]:
    return store.__reduce__()[1][0]  # type: ignore[no-any-return]


def _every_client() -> dict[str, Any]:
    return {
        "media": ObjectStoreMediaStore(MediaStoreConfig.from_env())._fs,
        "staging": filesystem(ObjectStorageConfig.from_env()),
        "site images": filesystem(site_image_storage_config()),
        "tile cache": filesystem(tile_cache_storage_config()),
        "backup transfer": store_from_env(),
    }


def test_on_an_instance_role_no_client_sends_a_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MINIO_CREDENTIALS", "instance")
    monkeypatch.setenv("MINIO_ENDPOINT", "s3.eu-west-2.amazonaws.com")
    monkeypatch.setenv("MINIO_REGION", "eu-west-2")
    monkeypatch.setenv("MINIO_USE_SSL", "true")
    # A key left over in the environment must not win over the role.
    monkeypatch.setenv("MINIO_ACCESS_KEY", "left-over")
    monkeypatch.setenv("MINIO_SECRET_KEY", "left-over")
    for name, client in _every_client().items():
        settings = _settings(client)
        assert (settings["access_key"], settings["secret_key"]) == (None, None), name
        assert settings["region"] == "eu-west-2", name
        assert settings["scheme"] == "https", name


def test_with_keys_every_client_sends_them_as_before(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("MINIO_CREDENTIALS", raising=False)
    monkeypatch.delenv("MINIO_REGION", raising=False)
    monkeypatch.setenv("MINIO_ACCESS_KEY", "ospreyflow")
    monkeypatch.setenv("MINIO_SECRET_KEY", "s3cret")
    for name, client in _every_client().items():
        settings = _settings(client)
        assert (settings["access_key"], settings["secret_key"]) == ("ospreyflow", "s3cret"), name


def test_an_unknown_credentials_setting_is_refused_in_words(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("MINIO_CREDENTIALS", "role")
    with pytest.raises(ValueError, match="MINIO_CREDENTIALS is `keys` or `instance`"):
        _every_client()


def test_bucket_names_take_the_deployments_prefix(monkeypatch: pytest.MonkeyPatch) -> None:
    """S3 bucket names are global: a cloud deployment's are `<prefix><name>`, as OpenTofu made them."""
    monkeypatch.setenv("MINIO_BUCKET_PREFIX", "osprey-small-1a2b-")
    assert MediaStoreConfig.from_env().bucket == "osprey-small-1a2b-media"
    assert ObjectStorageConfig.from_env().bucket == "osprey-small-1a2b-staging"
    assert site_image_storage_config().bucket == "osprey-small-1a2b-site-images"
    assert tile_cache_storage_config().bucket == "osprey-small-1a2b-tile-cache"
    monkeypatch.delenv("MINIO_BUCKET_PREFIX")
    assert MediaStoreConfig.from_env().bucket == "ospreyflow-media"


#: Item 1 of the 0.7.5 UX phase (the owner's rulings R222 and R226): how long a call waits follows
#: who waits for it. A person's request: 5 s with no byte back, 3 s to connect. A job (install,
#: ingest, backup, seed, schedules): 30 s and 10 s. How many times a call is tried pyarrow does not
#: report back, so the media store's live suite holds that, by dropping the connection
#: (`tests/conformance/media_store/test_suite.py`).
WAITS = {"interactive": (5.0, 3.0), "background": (30.0, 10.0)}


def _waits(client: Any) -> tuple[float, float]:
    settings = _settings(client)
    return settings["request_timeout"], settings["connect_timeout"]


def test_each_client_waits_as_its_profile_says() -> None:
    """Every client type, built in each profile, reports that profile's limits."""
    cloud = S3ConnectionSettings(region="eu-west-2", bucket="synthetic-exports")
    for profile, waits in WAITS.items():
        built = {
            "media": ObjectStoreMediaStore(MediaStoreConfig.from_env(profile=profile))._fs,
            "staging": filesystem(ObjectStorageConfig.from_env(profile=profile)),
            "site images": filesystem(site_image_storage_config(profile=profile)),
            "tile cache": filesystem(tile_cache_storage_config(profile=profile)),
            # Read-only, on the deployment's own cloud identity; built with no network call.
            "cloud connector": cloud_s3_store(cloud, profile=profile).fs,
        }
        wrong = {name: _waits(client) for name, client in built.items() if _waits(client) != waits}
        assert wrong == {}, profile
    assert _waits(store_from_env()) == WAITS["background"]  # backup and restore: a job


#: Every call in the product that chooses a profile: (file, enclosing function, callee) and the
#: profile it names, or the name it passes on. A call site added, removed or changed shows here, by
#: its own place, against the table B-izi listed and the conductor confirmed (14:50 and 15:10).
PROFILE_SITES = sorted([
    # A person's request (`interactive`).
    # pictures, documents
    ("services/api/run_resources.py", "build_run_resources", "open_media_store", "'interactive'"),
    ("services/api/app.py", "lifespan", "from_env", "'interactive'"),  # a person's list rows
    ("services/api/app.py", "lifespan", "site_image_storage_config", "'interactive'"),
    ("services/api/app.py", "lifespan", "tile_cache_storage_config", "'interactive'"),
    ("services/api/app.py", "get_staging_storage", "from_env", "'interactive'"),  # Studio previews
    ("services/api/connector_reads.py", "_interactive_s3_store", "cloud_s3_store", "'interactive'"),
    # A job (`background`).
    ("services/api/app.py", "lifespan", "from_env", "'background'"),  # runs' and schedules' rows
    ("services/api/app.py", "lifespan._purge_day", "site_image_storage_config", "'background'"),
    ("services/api/app.py", "get_run_staging_storage", "from_env", "'background'"),
    ("services/api/run_resources.py", "build_run_resources", "from_env", "'background'"),
    ("services/api/run_resources.py", "build_run_resources", "open_media_store", "'background'"),
    ("services/api/pipeline_run.py", "run_published_pipeline", "from_env", "'background'"),
    ("services/api/map_admin.py", "__init__", "tile_cache_storage_config", "'background'"),
    ("services/api/prefetch.py", "prefetch_all", "tile_cache_storage_config", "'background'"),
    ("services/api/object_transfer.py", "store_from_env", "s3_timeouts", "'background'"),
    ("services/ingest/engine.py", "run_recipe", "from_env", "'background'"),
    ("services/ingest/staged_run.py", "run_staged_recipe", "from_env", "'background'"),
    ("scripts/seed_pid.py", "_seed_sites_into", "site_image_storage_config", "'background'"),
    ("scripts/seed_ledger_fixture.py", "_run", "open_media_store", "'background'"),
    ("packages/adapters/media_objectstore/testing.py", "object_store_media_store", "from_env",
     "'background'"),
    # Passed on from the caller.
    # Each client of the media store and of staging, for a read (the caller's profile) or a write
    # (`for_writing` of it, R228: `test_s3_write_profile.py` holds which uses write).
    ("packages/adapters/media_objectstore/__init__.py", "_client", "s3_timeouts", "profile"),
    ("services/ingest/staging.py", "filesystem", "s3_timeouts", "profile"),
    ("services/ingest/staging.py", "from_env", "named", "profile"),
    ("services/api/site_images.py", "site_image_storage_config", "named", "profile"),
    ("services/api/tile_cache.py", "tile_cache_storage_config", "named", "profile"),
    ("services/api/media_store.py", "open_media_store", "from_env", "profile"),
    ("services/api/connector_reads.py", "cloud_s3_store", "s3_timeouts", "profile"),
])
_CALLEES = {"open_media_store", "from_env", "named", "site_image_storage_config",
            "tile_cache_storage_config", "s3_timeouts", "cloud_s3_store"}  # fmt: skip
#: `from_env` and `named` are common names: only these classes' own.
_OWNERS = {"from_env": {"MediaStoreConfig", "ObjectStorageConfig", "cls"},
           "named": {"ObjectStorageConfig", "cls"}}  # fmt: skip


def _profile_sites() -> list[tuple[str, str, str, str]]:
    core = Path(__file__).resolve().parents[3] / "OspreyFlow_Core"
    found: list[tuple[str, str, str, str]] = []
    for folder in ("services", "packages", "scripts", "harness", "cli"):
        for path in sorted((core / folder).rglob("*.py")):
            rel = path.relative_to(core).as_posix()
            stack: list[str] = []

            def walk(node: ast.AST, rel: str = rel, stack: list[str] = stack) -> None:
                if isinstance(node, ast.FunctionDef | ast.AsyncFunctionDef):
                    stack.append(node.name)
                if isinstance(node, ast.Call):
                    func = node.func
                    name = func.attr if isinstance(func, ast.Attribute) else getattr(func, "id", "")
                    owner = (func.value.id if isinstance(func, ast.Attribute)
                             and isinstance(func.value, ast.Name) else None)  # fmt: skip
                    if name in _CALLEES and (name not in _OWNERS or owner in _OWNERS[name]):
                        named = next((k.value for k in node.keywords if k.arg == "profile"), None)
                        if named is None and name == "s3_timeouts" and node.args:
                            named = node.args[0]
                        shown = "(none)" if named is None else (
                            repr(named.value) if isinstance(named, ast.Constant)
                            else ast.unparse(named)
                        )  # fmt: skip
                        found.append((rel, ".".join(stack), name, shown))
                for child in ast.iter_child_nodes(node):
                    walk(child)
                if isinstance(node, ast.FunctionDef | ast.AsyncFunctionDef):
                    stack.pop()

            walk(ast.parse(path.read_text()))
    return sorted(found)


def test_every_call_site_names_the_profile_its_use_needs() -> None:
    """R226: a person's request in `interactive`, a job in `background`, named at each call site;
    a builder's default is never relied on. Every difference is listed, so a changed site is named
    by its own place, not hidden behind the first."""
    found = _profile_sites()
    assert [s for s in found if s not in PROFILE_SITES] == []  # new or changed
    assert [s for s in PROFILE_SITES if s not in found] == []  # gone or changed


def _state(**held: Any) -> Any:
    return SimpleNamespace(app=SimpleNamespace(state=SimpleNamespace(**held)))


def test_a_person_s_request_and_a_run_get_their_own_instances(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Where one client serves both, each use has its own (`app.py`'s getters)."""
    # The rule-list reader is a closure: what each getter hands it is recorded instead.
    monkeypatch.setattr(app_module.rule_editor, "rule_list_reader",
                        lambda **given: SimpleNamespace(rows_kept=given["rows_kept"]))
    person, run = ObjectStorageConfig(profile="interactive"), ObjectStorageConfig()
    rows = ParquetListRows(run)
    person_rows = ParquetListRows(person)
    state = _state(media="interactive store", run_media="background store", list_rows=rows,
                   person_list_rows=person_rows, datasets=None, target_models=None,
                   list_store=None)  # fmt: skip
    assert app_module.get_media(state) == "interactive store"
    assert app_module.get_run_media(state) == "background store"
    assert app_module.get_list_rows(state) is person_rows
    assert app_module.get_staging_storage(state).profile == "interactive"
    assert app_module.get_run_staging_storage(state).profile == "background"
    assert app_module.get_rule_lists(state).rows_kept is person_rows
    assert app_module.get_run_rule_lists(state).rows_kept is rows


#: The routes that start a run (ingest), and so take the run's own instances (`background`).
RUN_ROUTES = {"run_studio_recipe", "release_held_rows_route"}
_PERSON_GETTERS = {"get_media", "get_staging_storage", "get_rule_lists"}
_RUN_GETTERS = {"get_run_media", "get_run_staging_storage", "get_run_rule_lists"}


def _getters(dependant: Any) -> set[str]:
    names = {getattr(dependant.call, "__name__", "")}
    for sub in dependant.dependencies:
        names |= _getters(sub)
    return names


def test_a_run_route_takes_the_run_s_instances_and_every_other_route_a_person_s() -> None:
    wrong = []
    for route in app_module.app.routes:
        dependant = getattr(route, "dependant", None)
        if dependant is None:
            continue
        getters = _getters(dependant)
        name = route.endpoint.__name__  # type: ignore[attr-defined]
        if name in RUN_ROUTES and getters & _PERSON_GETTERS:
            wrong.append(f"{name}: {sorted(getters & _PERSON_GETTERS)}")
        if name not in RUN_ROUTES and getters & _RUN_GETTERS:
            wrong.append(f"{name}: {sorted(getters & _RUN_GETTERS)}")
    assert wrong == []
    taken = {
        route.endpoint.__name__  # type: ignore[attr-defined]
        for route in app_module.app.routes
        if getattr(route, "dependant", None) is not None
        and _getters(route.dependant) & _RUN_GETTERS  # type: ignore[attr-defined]
    }
    assert taken == RUN_ROUTES  # each run route reaches the run's instances at all


def test_test_connection_asks_the_bucket_as_a_person_and_a_read_as_a_job(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    settings = S3ConnectionSettings(region="eu-west-2", bucket="synthetic-exports")
    readers = connector_reads.Readers()
    asked = connector_reads._s3_store(readers, settings, for_a_person=True)
    read = connector_reads._s3_store(readers, settings)
    assert _waits(asked.fs) == WAITS["interactive"]  # type: ignore[attr-defined]
    assert _waits(read.fs) == WAITS["background"]  # type: ignore[attr-defined]
    # At the call site: *Test connection* lists the bucket through the person's own client.
    asked_with: list[str] = []
    monkeypatch.setattr(
        connector_reads, "list_folder", lambda store, *a, **k: asked_with.append(store)
    )
    connector_reads._check_cloud(settings, connector_reads.Readers(
        s3_store=lambda _s: "a job's", s3_test_store=lambda _s: "a person's"))  # type: ignore[arg-type,return-value]
    assert asked_with == ["a person's"]
    # A test's own stand-in for the bucket still serves both.
    standing_in = connector_reads.Readers(s3_store=lambda _s: "stand-in")  # type: ignore[arg-type,return-value]
    assert connector_reads._s3_store(standing_in, settings, for_a_person=True) == "stand-in"
