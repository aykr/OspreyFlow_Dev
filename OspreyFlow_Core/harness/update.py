"""`ospreyflow update` (ADR-114 decision 13, Amendment 6 point 1, Amendment 8).

`update [--to vX.Y.Z] [--yes]` moves a release install to a newer release: it refuses a deployment
that builds from its checkout, finds the release and its `versions.lock`, checks every owned image's
signature, refuses a local change the release would overwrite, backs up every store, keeps a
rollback point, checks out the release's tag, brings the deployment's files up to date from it,
pins every image by the lock's digest, pulls, starts, and verifies. A failure after the backup rolls
back: the old commit and files put back, the stores emptied and the backup restored, the old
version verified — or, if that fails too, exactly where things stand is said.

Between the pull and the start, a deployment whose stores' data is not yet in their named volumes
has it moved there once (`harness.store_volumes`, ADR-114 Amendment 35). A move that fails rolls
back without emptying anything: the move never replaces a container of the deployment's, so the old
version starts on its own data, which never left where it was.

`--check` asks the user repository's GitHub releases from the machine this runs on and writes the
notice the Conduit reads (`state/update.json`); the deployment itself never calls out. The version
checked is the one the deployment was rendered with (`OSPREY_RELEASE_VERSION` in its
`deployment.env`), not whatever the checkout has moved to since.
"""

from __future__ import annotations

import argparse
import contextlib
import fcntl
import json
import os
import shutil
import subprocess
import sys
import tempfile
from collections.abc import Callable, Iterator, Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import yaml

from harness import fresh_only, ingest_uploads, model_downloads, search_rebuild, store_volumes
from harness.atomic import replace_whole
from harness.keycloak_theme import clear_theme_cache
from harness.release import (
    GITHUB_API,
    ReleaseRefused,
    check_for_update,
    checkout_version,
    find_release,
    github_repository,
    is_version,
    newer,
    origin_url,
    read_notice,
    write_notice,
)
from harness.signatures import (
    SIGNED_SERVICES,
    Cosign,
    Identity,
    Keyless,
    SignatureRefused,
    verify_release,
)

REPO_ROOT = Path(__file__).resolve().parents[1]


def deployed_version(directory: Path, repo_root: Path) -> str:
    """The version the deployment was rendered with; the checkout's if it does not say (rendered
    before B5)."""
    try:
        lines = (directory / "deployment.env").read_text(encoding="utf-8").splitlines()
    except OSError:
        lines = []
    for line in lines:
        if line.startswith("OSPREY_RELEASE_VERSION="):
            value = line.split("=", 1)[1].strip()
            if value:
                return value
    return checkout_version(repo_root)


def _now() -> str:
    return datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def check(directory: Path, repo_root: Path, *, github_api: str = GITHUB_API) -> int:
    current = deployed_version(directory, repo_root)
    try:
        repository = github_repository(origin_url(repo_root))
    except ReleaseRefused as refused:
        write_notice(directory, {
            "current": current, "checked_at": _now(), "latest": None, "update_available": False,
            "notes": None, "url": None, "problem": str(refused),
        })  # fmt: skip
        print(f"ospreyflow: {refused}", file=sys.stderr)
        return 1
    notice = check_for_update(current, repository, now=_now(), api_base=github_api)
    write_notice(directory, notice)
    if notice["problem"]:
        print(f"ospreyflow: the update check did not answer: {notice['problem']}", file=sys.stderr)
        return 1
    latest = notice["latest"]
    if notice["update_available"]:
        print(f"OspreyFlow {latest} is available (this deployment is {current}).")
        if notice["notes"]:
            print()
            print(notice["notes"])
            print()
        print("Update with: ospreyflow update")
    elif current.startswith("dev-") or current.endswith("-dev"):
        print(
            f"This deployment builds from its checkout ({current}); it moves with git pull and "
            f"ospreyflow start --build. The newest release is {latest}."
        )
    else:
        print(f"Up to date: {current} is the newest release.")
    return 0


# --- update -------------------------------------------------------------------------------------

Run = Callable[[Sequence[str]], tuple[int, str]]


#: The restarts a files pass found needed, kept in the deployment's `state/` until done (refresh
#: writes it, `start --build` and `update` clear it after their restarts; ADR-114 Amendment 39).
PENDING_RESTARTS = "refresh-pending.json"
#: The open lock an `update` hands its `--files-only` child, by descriptor number: the child is a
#: process of its own, and would otherwise find its own parent's lock held and refuse.
LOCK_FD_VARIABLE = "OSPREYFLOW_REFRESH_LOCK_FD"
#: The deployments this process holds the lock of: how deeply, and by which descriptor.
_HELD: dict[Path, list[int]] = {}


class ChangeUnderWay(Exception):
    """Another refresh or update of the deployment holds its lock, or this account cannot open
    it."""


def lock_path(directory: Path) -> Path:
    """Beside the deployment, keyed by its resolved folder, so two names for it share one lock."""
    real = directory.resolve()
    return real.parent / f".{real.name}.refresh-lock"


def _inherited(path: Path) -> int | None:
    """The lock a parent `update` handed this process, believed only when the descriptor is that
    very file and flocks (it shares the parent's open file, so it does while the parent holds
    it)."""
    raw = os.environ.get(LOCK_FD_VARIABLE, "")
    if not raw.isdigit():
        return None
    descriptor = int(raw)
    try:
        held, on_disk = os.fstat(descriptor), os.stat(path)
        if (held.st_dev, held.st_ino) != (on_disk.st_dev, on_disk.st_ino):
            return None
        fcntl.flock(descriptor, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        return None
    return descriptor


def _opened(path: Path) -> int:
    """The lock opened **read-only** (`flock` needs no write access, so one a run under sudo left
    root's stops no later run); made `644` on the open file if new, whatever the umask."""
    try:
        descriptor = os.open(path, os.O_RDONLY | os.O_CREAT | os.O_EXCL, 0o644)
    except FileExistsError:
        pass
    except OSError as cannot:  # the folder another account's, or a read-only file system
        raise ChangeUnderWay(
            f"The refresh lock {path} cannot be made ({cannot.strerror}): this account may not "
            f"write {path.parent} (a run under sudo can leave it root's), so nothing was changed. "
            "Give the folder back to this account, then run this again."
        ) from None
    else:
        os.fchmod(descriptor, 0o644)
        return descriptor
    try:
        return os.open(path, os.O_RDONLY)
    except PermissionError:
        raise ChangeUnderWay(
            f"The refresh lock {path} belongs to another account (a run under sudo) and this "
            "one cannot open it, so nothing was changed. Remove it as that account (sudo rm "
            f"{path}), then run this again."
        ) from None


@contextlib.contextmanager
def one_change(directory: Path) -> Iterator[None]:
    """One refresh or update of a deployment at a time, **for the whole of it**: `start --build`'s
    files pass, build, stores' move, `up` and restarts, and `update`'s backup, files step, pull,
    stores' move, `up`, restarts and rollback (the orchestrator's review of c5209b1, item 7). Two
    would share one stage, move the stores together and clear each other's pending record."""
    key = directory.resolve()
    if key in _HELD:
        _HELD[key][0] += 1
        try:
            yield
        finally:
            _HELD[key][0] -= 1
        return
    path = lock_path(directory)
    descriptor = _inherited(path)
    owned = descriptor is None
    if descriptor is None:
        descriptor = _opened(path)
        try:
            fcntl.flock(descriptor, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            os.close(descriptor)
            raise ChangeUnderWay(
                "another refresh or update of this deployment is under way, so nothing was "
                "changed; wait for it to finish, then run this again."
            ) from None
    _HELD[key] = [1, descriptor]
    try:
        yield
    finally:
        _HELD.pop(key, None)
        if owned:
            os.close(descriptor)


def held_lock(directory: Path) -> int | None:
    """The descriptor of the lock this process holds for `directory`, if it holds it."""
    held = _HELD.get(directory.resolve())
    return held[1] if held else None


class UpdateFailed(Exception):
    """A step of an update (or of its rollback) that did not finish, and why."""

    def __init__(self, step: str, why: str) -> None:
        super().__init__(f"{step}: {why}")
        self.step = step
        self.why = why


@dataclass
class Host:
    """What an update does to the world. `real_host` is the machine's; a test gives its own."""

    run: Run
    cosign: Cosign
    identity: Callable[[str], Identity]
    backup: Callable[[], Path]
    restore: Callable[[Path], None]
    files_up_to_date: Callable[[], dict[str, bool]]
    find_release: Callable[[str | None], dict[str, str]]
    #: `update --from` (Amendment 8 point 10): unpack a bundle, and check and load it offline.
    #: `None` uses `harness.bundle` with this host's runner and cosign.
    open_bundle: Callable[[Path], dict[str, Any]] | None = None
    check_bundle: Callable[[Path, Identity], dict[str, tuple[str, str]]] | None = None


def _compose_argv(directory: Path) -> list[str]:
    return [
        "docker", "compose", "--env-file", str(directory / "deployment.env"),
        "-f", str(directory / "compose.yaml"),
    ]  # fmt: skip


def _repository(ref: str) -> str:
    """`ghcr.io/acme/api:tag` and `ghcr.io/acme/api@sha256:…` are both `ghcr.io/acme/api`."""
    name = ref.split("@", 1)[0]
    head, _, last = name.rpartition("/")
    return f"{head}/{last.split(':', 1)[0]}" if head else last.split(":", 1)[0]


def _lock_digests(lock_text: str) -> dict[str, str]:
    entries = (yaml.safe_load(lock_text) or {}).get("images") or []
    return {
        str(e["repository"]): str(e["digest"])
        for e in entries
        if isinstance(e, dict) and str(e.get("digest", "")).startswith("sha256:")
    }


def _split_banner(text: str) -> tuple[str, dict[str, Any]]:
    at = text.find("\nname:") + 1
    return text[:at], yaml.safe_load(text) or {}


def pin_images(directory: Path, lock_text: str, references: dict[str, str] | None = None) -> None:
    """Each service whose image the lock names runs the release's: by the lock's digest, or (from a
    bundle) by the reference it was loaded as. The lock is written."""
    path = directory / "compose.yaml"
    banner, document = _split_banner(path.read_text(encoding="utf-8"))
    wanted = references or {r: f"{r}@{d}" for r, d in _lock_digests(lock_text).items()}
    for service in (document.get("services") or {}).values():
        image = service.get("image") if isinstance(service, dict) else None
        if isinstance(image, str) and _repository(image) in wanted:
            service["image"] = wanted[_repository(image)]
    path.write_text(
        banner + yaml.safe_dump(document, sort_keys=False, default_flow_style=False),
        encoding="utf-8",
    )
    (directory / "versions.lock").write_text(lock_text, encoding="utf-8")


def _builds_from_checkout(directory: Path) -> bool:
    document = yaml.safe_load((directory / "compose.yaml").read_text(encoding="utf-8")) or {}
    return any(
        isinstance(s, dict) and "build" in s for s in (document.get("services") or {}).values()
    )


def verify_lock(cosign: Cosign, lock: str, signature: str, identity: Identity) -> None:
    """The release's lock against its own signature (Amendment 8 point 11), before any image."""
    with tempfile.TemporaryDirectory(prefix="ospreyflow-lock-") as folder:
        lock_path = Path(folder) / "versions.lock"
        signature_path = Path(folder) / "versions.lock.sigstore.json"
        lock_path.write_text(lock, encoding="utf-8")
        signature_path.write_text(signature, encoding="utf-8")
        cosign.verify_blob(lock_path, signature_path, identity)


def _ok(host: Host, argv: Sequence[str], step: str) -> str:
    code, said = host.run(argv)
    if code != 0:
        last = [line for line in said.splitlines() if line.strip()]
        raise UpdateFailed(step, last[-1] if last else f"exit {code}")
    return said


def verify_running(
    host: Host, directory: Path, lock_text: str | None, image_ids: dict[str, str] | None = None
) -> None:
    """Every service running and healthy (a one-shot step finished cleanly counts), and each owned
    container running the image the lock names — or, from a bundle, every container running the
    image ID it was checked as (`image_ids`)."""
    said = _ok(host, [*_compose_argv(directory), "ps", "--all", "--format", "json"], "verify")
    rows = [json.loads(line) for line in said.splitlines() if line.strip().startswith("{")]
    if not rows:
        raise UpdateFailed("verify", "nothing is running")
    for row in rows:
        state, health = str(row.get("State")), str(row.get("Health") or "")
        finished = state == "exited" and int(row.get("ExitCode") or 0) == 0
        if not finished and (state != "running" or health not in ("", "healthy")):
            raise UpdateFailed("verify", f"{row.get('Service')} is {state} {health}".strip())
    if lock_text is None:
        return
    digests = _lock_digests(lock_text)
    document = yaml.safe_load((directory / "compose.yaml").read_text(encoding="utf-8")) or {}
    services = document.get("services") or {}
    if image_ids is not None:
        for row in rows:
            name = str(row.get("Service"))
            repository = _repository(str((services.get(name) or {}).get("image", "")))
            if repository not in image_ids:
                continue
            running = _ok(
                host, ["docker", "inspect", "--format", "{{.Image}}", str(row["Name"])], "verify"
            ).strip()
            if running != image_ids[repository]:
                raise UpdateFailed(
                    "verify", f"{name} runs another image than the one checked ({running})"
                )
        return
    for row in rows:
        name = str(row.get("Service"))
        image = (services.get(name) or {}).get("image", "")
        repository = _repository(str(image))
        if repository not in digests or not any(
            repository.endswith(f"/{s}") for s in SIGNED_SERVICES
        ):
            continue
        image_id = _ok(
            host, ["docker", "inspect", "--format", "{{.Image}}", str(row["Name"])], "verify"
        )
        repo_digests = _ok(
            host,
            ["docker", "image", "inspect", "--format", "{{json .RepoDigests}}", image_id.strip()],
            "verify",
        )  # fmt: skip
        wanted = f"{repository}@{digests[repository]}"
        if wanted not in json.loads(repo_digests or "[]"):
            raise UpdateFailed("verify", f"{name} runs another image than the release's {wanted}")


#: What `update` may write in the deployment's folder; all kept at the rollback point.
_KEPT_DIRECTORIES = ("keycloak-theme",)


def _keep_rollback_point(directory: Path, version: str, commit: str) -> Path:
    point = directory / "rollback" / f"{version}-{datetime.now(UTC).strftime('%Y%m%dT%H%M%SZ')}"
    # Private before anything is copied in: `copy2` gives deployment.env's copy its 600 only once it
    # is done (the orchestrator's review of ad4bef7).
    point.mkdir(parents=True, mode=0o700)
    point.chmod(0o700)  # whatever the umask took off
    for item in directory.iterdir():
        if item.is_file():
            shutil.copy2(item, point / item.name)
        elif item.name in _KEPT_DIRECTORIES:
            shutil.copytree(item, point / item.name)
    (point / ".commit").write_text(commit, encoding="utf-8")
    return point


def _put_back(directory: Path, point: Path) -> None:
    for item in directory.iterdir():
        if item.is_file() and not (point / item.name).exists():
            item.unlink()
    for item in point.iterdir():
        if item.name == ".commit":
            continue
        if item.is_dir():
            shutil.rmtree(directory / item.name, ignore_errors=True)
            shutil.copytree(item, directory / item.name)
        elif item.name.endswith(".env"):
            # The secrets back whole or not at all, a symlink kept a link (every writer of
            # deployment.env goes through harness.atomic).
            replace_whole(directory / item.name, item.read_bytes(), mode=0o600)
        else:
            _copy_not_a_secret(item, directory)


def _copy_not_a_secret(item: Path, directory: Path) -> None:
    """A put-back file that holds no secret, copied in place so that a container mounting it on its
    own keeps seeing it. Refuses an env file, which must go through `replace_whole`: the one copy
    the scan of every writer allows (`tests/harness/test_env_writers_whole.py`)."""
    if item.name.endswith(".env"):
        raise ValueError(f"{item.name} holds secrets: it is replaced whole, never copied in place")
    shutil.copy2(item, directory / item.name)


def _conflicts(host: Host, repo: Path, tag: str) -> list[str]:
    said = _ok(host, ["git", "-C", str(repo), "status", "--porcelain"], "look at the checkout")
    changed = [line[3:].strip() for line in said.splitlines() if line.strip()]
    return [
        path for path in changed
        if host.run(["git", "-C", str(repo), "diff", "--quiet", "HEAD", tag, "--", path])[0] != 0
    ]  # fmt: skip


@dataclass
class _Prepared:
    """A release ready to apply: checked, its tag fetched, and how its images are named."""

    tag: str
    lock: str
    references: dict[str, str] | None  # None: by the lock's digests
    image_ids: dict[str, str] | None  # from a bundle: what each container must run
    pull: bool


def _prepare_online(host: Host, repo: Path, release: dict[str, Any]) -> _Prepared:
    tag, lock = release["tag"], release["lock"]
    verify_lock(host.cosign, lock, release.get("lock_signature", ""), host.identity(tag))
    verify_release(lock, host.identity(tag), host.cosign)
    _ok(host, ["git", "-C", str(repo), "fetch", "--tags", "origin"], "fetch the release's tag")
    return _Prepared(tag, lock, None, None, pull=True)


def _prepare_bundle(host: Host, repo: Path, release: dict[str, Any]) -> _Prepared:
    from harness.bundle import check_bundle as check_offline

    tag, root = release["tag"], Path(release["root"])
    identity = host.identity(tag)
    if host.check_bundle is not None:
        images = host.check_bundle(root, identity)
    else:
        images = check_offline(root, identity, host.cosign, host.run)
    source = str(root / "source.bundle")
    _ok(host, ["git", "-C", str(repo), "fetch", source, f"refs/tags/{tag}:refs/tags/{tag}"],
        "take the release's source from the bundle")  # fmt: skip
    return _Prepared(
        tag, release["lock"], {r: local for r, (local, _) in images.items()},
        {r: image_id for r, (_, image_id) in images.items()}, pull=False,
    )  # fmt: skip


def apply_update(
    directory: Path,
    repo: Path,
    host: Host,
    *,
    to: str | None = None,
    bundle: Path | None = None,
    confirm: Callable[[str], bool],
) -> int:
    """0 updated (or already current), 1 refused or failed and rolled back, 2 rollback failed.
    Under the deployment's lock for the whole of it, its files step's child included."""
    try:
        with one_change(directory):
            return _apply_update(directory, repo, host, to=to, bundle=bundle, confirm=confirm)
    except ChangeUnderWay as refused:
        print(f"ospreyflow: {refused}", file=sys.stderr)
        return 1


def _apply_update(
    directory: Path,
    repo: Path,
    host: Host,
    *,
    to: str | None,
    bundle: Path | None,
    confirm: Callable[[str], bool],
) -> int:
    from harness.bundle import BundleRefused
    from harness.bundle import open_bundle as unpack

    if _builds_from_checkout(directory):
        print(
            "ospreyflow: this deployment builds from its checkout; it moves with git pull and "
            "ospreyflow start --build, not with a release.",
            file=sys.stderr,
        )
        return 1
    current = deployed_version(directory, repo)
    if not is_version(current):
        print(f"ospreyflow: this deployment ({current}) is not a release.", file=sys.stderr)
        return 1
    try:
        if bundle is not None:
            opener = host.open_bundle or (
                lambda path: unpack(path, directory.parent / ".update-bundle")
            )
            release: dict[str, Any] = opener(bundle)
        else:
            release = host.find_release(to)
    except (ReleaseRefused, BundleRefused) as refused:
        print(f"ospreyflow: {refused}", file=sys.stderr)
        return 1
    tag = release["tag"]
    if tag == current:
        print(f"Already at {current}; nothing to do.")
        return 0
    if not newer(tag, current):
        print(
            f"ospreyflow: {tag} is older than {current}; update moves forward only.",
            file=sys.stderr,
        )
        return 1
    # The baseline is installed fresh (`harness.fresh_only`, v0.7.5): an earlier deployment never
    # moves onto it.
    if (why := fresh_only.refusal(current, tag)) is not None:
        print(f"ospreyflow: {why} Nothing was changed.", file=sys.stderr)
        return 1
    try:
        prepared = (_prepare_bundle if bundle is not None else _prepare_online)(host, repo, release)
        conflicts = _conflicts(host, repo, tag)
        if conflicts:
            raise UpdateFailed(
                "check the checkout",
                "changes of this machine's own to files the release also changes: "
                + ", ".join(conflicts)
                + ". Commit or undo them first.",
            )
    except (SignatureRefused, UpdateFailed, BundleRefused) as refused:
        print(f"ospreyflow: {refused}. Nothing was changed.", file=sys.stderr)
        return 1
    if not confirm(
        f"Update from {current} to {tag}? Every store is backed up first, and a failure puts "
        f"{current} and its data back. The deployment is unavailable while it runs."
    ):
        print("Nothing was changed.")
        return 1
    # ADR-114 Amendment 33, "as found on the first server": the upload folder the Conduit's to write
    # before anything is changed, by the running version's own Conduit image, which is here.
    try:
        ingest_uploads.prepare(directory / "compose.yaml", run=host.run)
    except ingest_uploads.UploadFolderRefused as refused:
        print(f"ospreyflow: {refused} Nothing was changed.", file=sys.stderr)
        return 1
    commit = _ok(host, ["git", "-C", str(repo), "rev-parse", "HEAD"], "read the checkout").strip()
    try:
        backup = host.backup()
    except UpdateFailed as failed:
        print(
            f"ospreyflow: the backup did not finish ({failed}). Nothing was changed.",
            file=sys.stderr,
        )
        return 1
    point = _keep_rollback_point(directory, current, commit)
    compose = _compose_argv(directory)
    up = [*compose, "up", "-d", "--wait", *([] if prepared.pull else ["--pull", "never"])]
    moved = store_volumes.Moved()
    try:
        _ok(host, ["git", "-C", str(repo), "checkout", "--quiet", tag], "check out the release")
        pulls_before = model_downloads.commands(directory / "compose.yaml")
        changed = host.files_up_to_date()
        pin_images(directory, prepared.lock, prepared.references)
        if prepared.pull:
            _ok(host, [*compose, "pull"], "pull the release's images")
        never = () if prepared.pull else ("--pull", "never")
        # ADR-114 Amendment 35: the stores' data moved into their named volumes, once, after the
        # backup and before anything starts, so a failure rolls back.
        moved = store_volumes.move(directory / "compose.yaml", run=host.run, up_extra=never)
        # Defect 9 (ADR-114 Amendment 33): the release's `up` would make `ollama-models` again for
        # a changed pull, but start the gateway and the Conduit on the new model beside it.
        steps = model_downloads.steps_to_fetch(pulls_before, directory / "compose.yaml")
        for argv in model_downloads.fetch_argvs(compose, steps, force=False, extra=never):
            _ok(host, argv, f"fetch the new model ({', '.join(steps)}; ospreyflow logs has why)")
        _ok(host, up, "start the release")
        # `proxy_changed` names the models' proxy (LiteLLM); `routing_changed` the front proxy's
        # routing table (ADR-132 Amendment 2).
        restarts = (
            ("litellm", "proxy_changed"),
            ("proxy", "routing_changed"),
            ("keycloak", "theme_changed"),
        )
        for service, flag in restarts:
            if changed.get(flag) and service == "keycloak":
                # The theme's gzip copies outlive a restart (`harness/keycloak_theme.py`).
                _ok(host, clear_theme_cache(compose), "start the release")
            if changed.get(flag):
                _ok(host, [*compose, "restart", service], "start the release")
                _ok(host, up, "start the release")
        # Every restart the files called for is done: the files pass's record of them, kept until
        # now so an update killed before its restarts leaves them owed (ADR-114 Amendment 39).
        (directory / "state" / PENDING_RESTARTS).unlink(missing_ok=True)
        verify_running(host, directory, prepared.lock, prepared.image_ids)
        # The CARRIES row "an upgrade must rebuild when the mapping changes" (ADR-150 decision 4):
        # where it searches with OpenSearch, the index made again from the graph, or the update
        # fails and is rolled back.
        if search_rebuild.renders_opensearch(directory / "compose.yaml"):
            _ok(host, search_rebuild.rebuild_argv(compose), "rebuild the search index")
    except store_volumes.StoresNotMoved as failed:
        print(
            f"ospreyflow: the update to {tag} failed at 'move the stores to named volumes': "
            f"{failed.words(rollback=True)}",
            file=sys.stderr,
        )
        # The move never replaces a container of the deployment's: the old version's data never
        # left where it was.
        return _roll_back_untouched(host, directory, repo, point, commit, backup, current)
    except UpdateFailed as failed:
        print(
            f"ospreyflow: the update to {tag} failed at '{failed.step}': {failed.why}",
            file=sys.stderr,
        )
        return _roll_back(host, directory, repo, point, commit, backup, current, made=moved.made)
    notice = read_notice(directory / "state")
    if notice is not None:
        latest = notice.get("latest")
        notice.update(current=tag, update_available=bool(latest) and newer(str(latest), tag))
        write_notice(directory, notice)
    print(f"Updated to {tag}. The backup taken before it is {backup}.")
    if moved.removal_words():
        print(moved.removal_words())
    return 0


def verify_for_install(host: Host, tag: str, out: Path) -> int:
    """`install` on a release tag (Amendment 8 point 10): that release found, its lock and every
    owned image verified, and the lock written for `harness.apply --images-from`."""
    try:
        release = host.find_release(tag)
        if release["tag"] != tag:
            raise ReleaseRefused(f"GitHub answered {release['tag']} when asked for {tag}")
        verify_lock(host.cosign, release["lock"], release.get("lock_signature", ""),
                    host.identity(tag))  # fmt: skip
        verify_release(release["lock"], host.identity(tag), host.cosign)
    except (ReleaseRefused, SignatureRefused) as refused:
        print(f"ospreyflow: {refused}. Nothing was installed.", file=sys.stderr)
        return 1
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(release["lock"], encoding="utf-8")
    print(f"{tag}: the lock and every owned image are signed by the release workflow.")
    return 0


def make_bundle_for(
    repo: Path,
    host: Host,
    out: Path,
    *,
    to: str | None,
    write: Callable[..., Path] | None = None,
    platform: str | None = None,
) -> int:
    """`update --make-bundle` (Amendment 8 point 10): a release verified online, written to one
    file for a deployment that cannot reach GitHub or a registry — with `platform`'s images
    (build order step 29; `linux/amd64` if not given), whatever this machine's own platform."""
    from harness.bundle import DEFAULT_PLATFORM, BundleRefused, bundle_platform, make_bundle

    try:
        platform = bundle_platform(platform or DEFAULT_PLATFORM)
        release = host.find_release(to)
        tag = release["tag"]
        verify_lock(host.cosign, release["lock"], release.get("lock_signature", ""),
                    host.identity(tag))  # fmt: skip
        verify_release(release["lock"], host.identity(tag), host.cosign)
        (write or make_bundle)(out, release, repo, host.run, host.cosign, platform=platform)
    except (ReleaseRefused, SignatureRefused, BundleRefused) as refused:
        print(f"ospreyflow: {refused}. No bundle was written.", file=sys.stderr)
        return 1
    print(
        f"Wrote {out} ({tag}, for {platform}). On a {platform} machine to update, run: "
        f"ospreyflow update --from {out.name}"
    )
    return 0


def _roll_back_untouched(
    host: Host, directory: Path, repo: Path, point: Path, commit: str, backup: Path, version: str
) -> int:
    """ADR-114 Amendment 35 point 4: the stores' move failed before any store started on a named
    volume, so every store's data is still in its own volume, as the old version left it. The old
    commit and files are put back and the old version started on that data; nothing is emptied
    and nothing restored."""
    compose = _compose_argv(directory)
    try:
        _ok(
            host, ["git", "-C", str(repo), "checkout", "--quiet", commit], "put the old commit back"
        )
        _put_back(directory, point)
        _ok(host, [*compose, "up", "-d", "--wait"], "start the old version")
        verify_running(host, directory, None)
    except UpdateFailed as failed:
        print(
            f"ospreyflow: The rollback did not finish, at '{failed.step}': {failed.why}. The "
            f"deployment's files are those of {version} (kept in {point}); its data was never "
            f"moved and is still in its own volumes, and the backup {backup} holds it too. Start "
            "it with: ospreyflow start",
            file=sys.stderr,
        )
        return 2
    print(
        f"ospreyflow: rolled back to {version} on its own data, which was never moved; nothing "
        f"was restored. The backup taken before the update is {backup}.",
        file=sys.stderr,
    )
    return 1


def _roll_back(
    host: Host,
    directory: Path,
    repo: Path,
    point: Path,
    commit: str,
    backup: Path,
    version: str,
    *,
    made: Sequence[str] = (),
) -> int:
    compose = _compose_argv(directory)
    try:
        _ok(
            host, ["git", "-C", str(repo), "checkout", "--quiet", commit], "put the old commit back"
        )
        _put_back(directory, point)
        if not backup.exists():
            raise UpdateFailed("restore the backup", f"the backup {backup} is not there")
        # A backup restores into an empty deployment (harness.restore): the stores are emptied only
        # now, with the old images back and the backup on disk.
        _ok(host, [*compose, "down", "-v"], "empty the stores")
        # ADR-114 Amendment 35 point 4: the named volumes a move filled before a later step failed,
        # which the old compose file does not declare and `down -v` leaves; the backup is what is
        # restored.
        store_volumes.remove_made(host.run, made)
        _ok(host, [*compose, "up", "-d", "--wait"], "start the old version")
        host.restore(backup)
        verify_running(host, directory, None)
    except UpdateFailed as failed:
        print(
            f"ospreyflow: The rollback did not finish, at '{failed.step}': {failed.why}. The "
            f"deployment's files are those of {version} (kept in {point}); its data is in the "
            f"backup {backup}. Restore it by hand: ospreyflow restore {backup} --yes",
            file=sys.stderr,
        )
        return 2
    print(
        f"ospreyflow: rolled back to {version}, with its data restored from {backup}.",
        file=sys.stderr,
    )
    return 1


#: How `scripts.refresh` is told the deployment to act on (its `DEPLOYMENT_DIR_VARIABLE`).
DEPLOYMENT_DIR = "OSPREYFLOW_DEPLOYMENT_DIR"


def _subprocess(
    argv: Sequence[str],
    cwd: Path | None = None,
    env: Mapping[str, str] | None = None,
    pass_fds: Sequence[int] = (),
) -> tuple[int, str]:
    try:
        done = subprocess.run(
            list(argv), capture_output=True, text=True, check=False, cwd=cwd, timeout=7200,
            env=env, pass_fds=tuple(pass_fds),
        )  # fmt: skip
    except (OSError, subprocess.SubprocessError) as failed:
        return 1, str(failed)
    return done.returncode, (done.stdout + done.stderr).strip()


def _settings(directory: Path, repo: Path) -> tuple[Path, list[str]]:
    """The `osprey.yaml` `harness.backup` and `harness.restore` read for this deployment, and the
    arguments that name it to them (ADR-114 Amendment 38 decision 9), as `ospreyflow backup` and
    `restore` do: none for the checkout's own (rendered under `deploy/generated/`, read from the
    checkout's `osprey.yaml`); a deployment kept by name (ADR-138), its own `osprey.yaml` and the
    folder it is rendered under."""
    if directory.parent.resolve() == (repo / "deploy" / "generated").resolve():
        return repo / "osprey.yaml", []
    config = directory / "osprey.yaml"
    return config, ["--config", str(config), "--generated-root", str(directory.parent)]


def _backup_root(directory: Path, config_path: Path) -> tuple[Path, str | None]:
    """Where the update's backup is written: `harness.backup.default_out_root` for the settings
    the backup reads and the deployment's folder's name (ADR-114 Amendment 37), so never inside
    the checkout, which `harness.backup` refuses; and the backup's notice when those settings name
    no folder (decision 2), which an explicit `--out-root` keeps the backup itself from saying."""
    from harness.backup import backups_folder, default_out_root
    from harness.render import load_config

    config = load_config(config_path)
    return default_out_root(config, directory.name), backups_folder(config)[1]


def real_host(
    directory: Path, repo: Path, *, github_api: str = GITHUB_API, repository: str | None = None
) -> Host:
    python = [sys.executable]

    def run(argv: Sequence[str]) -> tuple[int, str]:
        return _subprocess(argv, cwd=repo)

    config_path, pointed = _settings(directory, repo)

    def backup() -> Path:
        root, notice = _backup_root(directory, config_path)
        if notice:
            print(f"ospreyflow: {notice}", file=sys.stderr)
        before = set(root.iterdir()) if root.is_dir() else set()
        _ok_real(run, [*python, "-m", "harness.backup", "--profile", directory.name, *pointed,
                       "--out-root", str(root)], "back up every store")  # fmt: skip
        made = sorted(set(root.iterdir()) - before) if root.is_dir() else []
        if not made:
            raise UpdateFailed("back up every store", "no backup set was written")
        return made[-1]

    def restore(path: Path) -> None:
        _ok_real(run, [*python, "-m", "harness.restore", str(path), "--profile", directory.name,
                       *pointed, "--yes"], "restore the backup")  # fmt: skip

    def files() -> dict[str, bool]:
        # The deployment named to refresh, never left for it to find (ADR-114 Amendment 39): a
        # deployment kept by name is not the checkout's own (ADR-138).
        def run_here(argv: Sequence[str]) -> tuple[int, str]:
            env = {**os.environ, DEPLOYMENT_DIR: str(directory)}
            env.pop(LOCK_FD_VARIABLE, None)
            held = held_lock(directory)
            if held is None:
                return _subprocess(argv, cwd=repo, env=env)
            # The child under this update's own lock, handed on rather than refused (item 7).
            env[LOCK_FD_VARIABLE] = str(held)
            return _subprocess(argv, cwd=repo, env=env, pass_fds=(held,))

        said = _ok_real(
            run_here,
            [*python, "-m", "scripts.refresh", "--files-only"],
            "bring the files up to date",
        )
        lines = said.splitlines()
        # ADR-095 Amendment 4: the files step's notices of retired models, echoed as said.
        for line in lines[:-1]:
            if line.startswith("refresh: models."):
                print(line, flush=True)
        changed = json.loads(lines[-1])
        return {str(k): bool(v) for k, v in changed.items()}

    def identity(tag: str) -> Identity:
        # An offline checkout's origin may be no GitHub address; `--repository` names it then.
        if repository is not None:
            owner, _, name = repository.partition("/")
        else:
            owner, name = github_repository(origin_url(repo))
        return Keyless(owner, name, tag)

    def release(tag: str | None) -> dict[str, str]:
        return find_release(github_repository(origin_url(repo)), tag, api_base=github_api)

    return Host(run=run, cosign=Cosign(), identity=identity, backup=backup, restore=restore,
                files_up_to_date=files, find_release=release)  # fmt: skip


def _ok_real(run: Run, argv: Sequence[str], step: str) -> str:
    code, said = run(argv)
    if code != 0:
        last = [line for line in said.splitlines() if line.strip()]
        raise UpdateFailed(step, last[-1] if last else f"exit {code}")
    return said


def main(argv: Sequence[str] | None = None, *, repo_root: Path = REPO_ROOT) -> int:
    parser = argparse.ArgumentParser(prog="ospreyflow update", description=__doc__)
    parser.add_argument("--deployment", type=Path, required=True)
    parser.add_argument("--check", action="store_true", help="say whether a newer release exists")
    parser.add_argument(
        "--github-api", default=GITHUB_API, help="the GitHub API's address (GitHub Enterprise)"
    )
    parser.add_argument("--to", help="a release to move to; the newest if not given")
    parser.add_argument("--yes", action="store_true", help="ask nothing")
    parser.add_argument(
        "--make-bundle", type=Path, metavar="FILE",
        help="write the release, verified, to one file for a machine that cannot reach GitHub",
    )  # fmt: skip
    parser.add_argument(
        "--platform", metavar="OS/ARCH",
        help="with --make-bundle: the platform whose images the bundle carries, from any machine "
        "(linux/amd64 if not given; a release is built for linux/amd64 and linux/arm64)",
    )  # fmt: skip
    parser.add_argument("--from", dest="bundle", type=Path, metavar="FILE",
                        help="update from a file --make-bundle wrote, with no network")  # fmt: skip
    parser.add_argument(
        "--repository", help="owner/repo of the user repository, when the origin does not say"
    )
    parser.add_argument("--verify-install", metavar="TAG", help=argparse.SUPPRESS)
    parser.add_argument("--lock-out", type=Path, help=argparse.SUPPRESS)
    args = parser.parse_args(argv)
    if args.platform is not None and args.make_bundle is None:
        parser.error("--platform names a bundle's platform, so it goes with --make-bundle FILE")
    if args.check:
        return check(args.deployment, repo_root, github_api=args.github_api)
    host = real_host(
        args.deployment, repo_root, github_api=args.github_api, repository=args.repository
    )
    if args.verify_install is not None:
        out = args.lock_out or Path(".install/release.lock")
        return verify_for_install(host, args.verify_install, out)
    if args.make_bundle is not None:
        return make_bundle_for(
            repo_root, host, args.make_bundle.resolve(), to=args.to, platform=args.platform
        )

    def confirm(question: str) -> bool:
        if args.yes:
            return True
        return input(f"{question} Continue? [y/N] ").strip().lower() in ("y", "yes")

    bundle = args.bundle.resolve() if args.bundle is not None else None
    return apply_update(
        args.deployment, repo_root, host, to=args.to, bundle=bundle, confirm=confirm
    )


if __name__ == "__main__":
    raise SystemExit(main())
