"""The models-file lock never hangs the background sweep or a *Models* request (slice CO3m; the
owner, 29 November 2026).

**The fault** (cause (a), in the product): `_Exclusive` waited for `fcntl.flock` in a worker
thread, and a cancelled wait closed the file descriptor on the event loop while that thread was
still blocked in `flock` on it. On macOS that `close` waits for the `flock` to return, so the loop
stops until the lock is released, and for good where its holder runs on the same loop (a holder is
a second open file description on `.models.lock`: another `_Exclusive`, in this process or
another). On Linux the `close` returns at once, and the thread is left blocked in `flock` for as
long as the lock is held. `ModelAdmin.close()` cancels the sweep, so a Conduit or a test stopping
while the sweep waited reached it.

**Deterministic, never by repetition.** Each race is driven on purpose: the wait is watched at
`fcntl.flock` itself (the real call site), cancelled only once it is known to have found the lock
held (and, where it waits in a thread, once that thread has had `SETTLE` to be inside the kernel),
while a holder on the same loop keeps the lock. The cancel races run in a child process under a
watchdog that writes every thread's stack, so a frozen loop is a red naming its line, never a hung
suite. No other case here ever cancels a wait while it holds the lock, so no case can freeze.

What is then proved: a second holder waits its turn, or is refused in words after the wait (30 s),
and the refusal changes nothing; the sweep skips a pass it cannot lock and takes the next; start
never waits for ever; and the lock is released on every error and cancel.
"""

from __future__ import annotations

import asyncio
import contextlib
import errno
import faulthandler
import fcntl
import logging
import os
import subprocess
import sys
import threading
from collections.abc import Callable, Coroutine, Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from services.api import model_admin as model_admin_module
from services.api.app import app, get_principal
from services.api.model_admin import (
    CHECK_LIFE,
    SETTINGS_FILE,
    GatewayAdmin,
    ModelAdmin,
    ModelAdminRefused,
    ModelSettingsFile,
    _Exclusive,
)

from schemas.deployment import ModelProviderConfig
from schemas.model_admin import EngineLimits
from tests.services.api.test_model_admin_routes import (
    ADMIN,
    GEMINI,
    GOOD,
    MASTER,
    World,
    added,
)

#: The words of the refusal, and its status: the settings are someone else's for the moment, not a
#: fault.
BUSY_WORDS = (
    "The model settings are being changed by someone else, so nothing was changed. "
    "Try again shortly."
)
BUSY_STATUS = 409

#: The lock file `ModelAdmin` holds, beside the models file.
LOCK_FILE = ".models.lock"
#: The real call, kept before any case watches it.
_REAL_FLOCK = fcntl.flock
#: How long a thread that has announced its blocking `flock` is given to be inside the kernel.
SETTLE = 0.5
#: How long a case waits for something that should take milliseconds, before it says it never came.
PATIENCE = 5.0
#: A child whose event loop has stopped writes every thread's stack and exits after this long.
WATCHDOG = 30.0


class _Holder:
    """Another holder in this same process: its own open file description on the lock file, as a
    second `_Exclusive` has. Taken without waiting, so taking it also proves nobody else holds
    it."""

    def __init__(self, folder: Path) -> None:
        folder.mkdir(parents=True, exist_ok=True)
        fd = os.open(folder / LOCK_FILE, os.O_RDWR | os.O_CREAT, 0o600)
        try:
            _REAL_FLOCK(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BaseException:
            os.close(fd)
            raise
        self._fd: int | None = fd
        self._guard = threading.Lock()

    def release(self) -> None:
        with self._guard:
            if self._fd is not None:
                os.close(self._fd)
                self._fd = None


def _is_free(folder: Path) -> bool:
    try:
        _Holder(folder).release()
    except BlockingIOError:
        return False
    return True


async def _until(met: Callable[[], bool], what: str, within: float = PATIENCE) -> None:
    loop = asyncio.get_running_loop()
    deadline = loop.time() + within
    while not met():
        assert loop.time() < deadline, what
        await asyncio.sleep(0.01)


async def _answers_while_held[T](work: Coroutine[Any, Any, T], release: Callable[[], None]) -> T:
    """`work`'s answer while the lock is still held. A wait that never ends is **not cancelled**
    (on macOS that is the fault itself, and would freeze this loop): the holder is released, the
    work left to finish, and the case fails saying so."""
    task = asyncio.ensure_future(work)
    done, _ = await asyncio.wait({task}, timeout=PATIENCE)
    if not done:
        release()
        with contextlib.suppress(Exception):
            await task
        pytest.fail(
            f"still waiting for the models-file lock after {PATIENCE:.0f} s: it never answers "
            "while another holds it"
        )
    return await task


def _admin(folder: Path, world: World, **options: Any) -> ModelAdmin:
    http = httpx.AsyncClient(base_url="http://litellm:4000", transport=world.gateway.transport(),
                             headers={"Authorization": f"Bearer {MASTER}"})  # fmt: skip
    return ModelAdmin(
        installed=world.installed,
        settings_file=ModelSettingsFile(folder),
        gateway=GatewayAdmin(http),
        audit=world.audit,
        **options,
    )


# --- the cancel races, each in a child process -------------------------------------------------


class _WatchedFlock:
    """`fcntl.flock` watched where `_Exclusive` calls it: `reached` once a wait has found the lock
    held (a blocking call about to enter the kernel, or a non-blocking one refused), and `parked`,
    the threads or loop inside a blocking call now."""

    def __init__(self) -> None:
        self.reached = threading.Event()
        self.parked = 0
        self._guard = threading.Lock()

    def __call__(self, fd: int, operation: int) -> None:
        if operation == fcntl.LOCK_EX:
            with self._guard:
                self.parked += 1
            self.reached.set()
            try:
                _REAL_FLOCK(fd, operation)
            finally:
                with self._guard:
                    self.parked -= 1
            return
        try:
            _REAL_FLOCK(fd, operation)
        except BlockingIOError:
            self.reached.set()
            raise


async def _the_wait_to_be_under_way(watch: _WatchedFlock) -> None:
    await _until(watch.reached.is_set, "the wait for the lock never reached flock")
    # The known point: a thread that announced its blocking call is by now inside the kernel.
    await asyncio.sleep(SETTLE)


async def _scenario_two_holders(folder: Path, watch: _WatchedFlock) -> None:
    """Two `_Exclusive` on one folder in one process: the second's wait is cancelled while the
    first, on this same loop, keeps the lock."""
    first, second = _Exclusive(folder), _Exclusive(folder)
    async with first:

        async def wait_for_it() -> None:
            async with second:
                raise AssertionError("the second holder took a lock the first still held")

        waiting = asyncio.create_task(wait_for_it())
        await _the_wait_to_be_under_way(watch)
        waiting.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await waiting
        await asyncio.sleep(0.1)  # the loop goes on, and the holder with it
        assert waiting.cancelled(), "the cancelled wait did not end as cancelled"
        parked = watch.parked
    try:
        assert parked == 0, (
            f"{parked} thread(s) left blocked in flock after the wait was cancelled, for as "
            "long as the lock is held"
        )
    finally:
        await asyncio.sleep(0.2)  # a thread left behind takes the lock now, and returns
    assert _is_free(folder), "the lock is still held after its holder and the cancelled wait ended"
    async with second:  # and the cancelled waiter's own lock was released
        assert not _is_free(folder)
    assert _is_free(folder)


async def _scenario_sweep_and_close(folder: Path, watch: _WatchedFlock) -> None:
    """The real call sites: `start()` starts the sweep, the sweep waits for a lock a holder on this
    loop keeps, and `close()` cancels it."""
    world = World(folder.parent / "world")
    admin = _admin(folder, world, sweep_seconds=0.01)
    await admin.start()
    holder = _Holder(folder)  # before any await: the sweep has not run yet
    try:
        await _the_wait_to_be_under_way(watch)
        await admin.close()
        await asyncio.sleep(0.1)
        parked = watch.parked
        assert parked == 0, (
            f"{parked} thread(s) left blocked in flock after close() cancelled the sweep"
        )
    finally:
        holder.release()
        await asyncio.sleep(0.2)
    assert _is_free(folder), "the lock is still held after close()"


SCENARIOS = {"two-holders": _scenario_two_holders, "sweep-and-close": _scenario_sweep_and_close}


def _child(scenario: str, folder: Path) -> None:
    watch = _WatchedFlock()
    fcntl.flock = watch  # type: ignore[assignment]  # this child process alone
    faulthandler.dump_traceback_later(WATCHDOG, exit=True)
    asyncio.run(SCENARIOS[scenario](folder, watch))
    faulthandler.cancel_dump_traceback_later()
    print("ok")


@pytest.mark.parametrize("scenario", sorted(SCENARIOS))
def test_a_cancelled_wait_never_stops_the_loop_nor_leaves_a_thread_waiting(
    scenario: str, tmp_path: Path
) -> None:
    ran = subprocess.run(
        [sys.executable, "-m", __name__, scenario, str(tmp_path / "model-settings")],
        capture_output=True,
        text=True,
        timeout=WATCHDOG + 90,
        check=False,
        cwd=Path(__file__).resolve().parents[3],
        env={**os.environ, "PYTHONPATH": os.pathsep.join(p for p in sys.path if p)},
    )
    assert ran.returncode == 0 and ran.stdout.strip().endswith("ok"), (
        f"{scenario}: the child did not finish (exit {ran.returncode}). A 'Timeout' dump below is "
        f"the event loop stopped, at the line named:\n{ran.stderr[-6000:]}"
    )


# --- a second holder waits its turn, or is refused in words ------------------------------------


def test_the_wait_for_the_models_file_is_thirty_seconds(tmp_path: Path) -> None:
    assert model_admin_module.LOCK_WAIT_SECONDS == 30.0
    # As the Conduit and the command line build it, naming no wait of their own.
    assert _admin(tmp_path / "settings", World(tmp_path))._exclusive.wait_seconds == 30.0


async def test_a_second_holder_waits_its_turn(tmp_path: Path) -> None:
    world = World(tmp_path)
    await added(world.admin, GEMINI)
    holder = _Holder(world.folder)
    asyncio.get_running_loop().call_later(0.3, holder.release)
    try:
        await _answers_while_held(
            world.admin.set_defaults("admin-1", {"extraction": "gemini"}), holder.release
        )
    finally:
        holder.release()
    assert world.admin.settings.defaults == {"extraction": "gemini"}
    assert _is_free(world.folder)


class _PausedGateway(httpx.AsyncBaseTransport):
    """The stand-in gateway, able to hold one answer back: a change that keeps the lock for the
    length of a slow gateway call, which is legitimate (`GatewayAdmin._call`, 30 s)."""

    def __init__(self, inner: httpx.AsyncBaseTransport) -> None:
        self._inner = inner
        self.armed = False
        self.reached = asyncio.Event()
        self.go = asyncio.Event()

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        if self.armed:
            self.reached.set()
            await self.go.wait()
        return await self._inner.handle_async_request(request)


@pytest.mark.parametrize("where", ["the same Conduit", "a second holder in the same process"])
async def test_a_change_made_while_another_waits_on_the_gateway_is_refused_in_words(
    where: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(model_admin_module, "LOCK_WAIT_SECONDS", 0.2, raising=False)
    world = World(tmp_path)
    await added(world.admin, GEMINI)
    paused = _PausedGateway(world.gateway.transport())
    http = httpx.AsyncClient(base_url="http://litellm:4000", transport=paused,
                             headers={"Authorization": f"Bearer {MASTER}"})  # fmt: skip
    holding = ModelAdmin(installed=world.installed, settings_file=ModelSettingsFile(world.folder),
                         gateway=GatewayAdmin(http), audit=world.audit)  # fmt: skip
    asking = holding if where == "the same Conduit" else _admin(world.folder, world)
    paused.armed = True
    slow = asyncio.create_task(
        holding.set_limits("admin-1", "gemini", EngineLimits(requests_per_minute=7))
    )
    try:
        await _until(paused.reached.is_set, "the first change never reached the gateway")
        with pytest.raises(ModelAdminRefused) as refused:
            await _answers_while_held(
                asking.set_defaults("admin-2", {"extraction": "gemini"}), paused.go.set
            )
        assert (refused.value.words, refused.value.status) == (BUSY_WORDS, BUSY_STATUS)
    finally:
        paused.go.set()
        await slow  # the change that held the lock is not disturbed
    assert world.admin.settings.limits["gemini"].requests_per_minute == 7
    assert world.admin.settings.defaults == {}
    await asking.set_defaults("admin-2", {"extraction": "gemini"})  # try again shortly: it takes
    assert world.admin.settings.defaults == {"extraction": "gemini"}


#: Every *Models* route that changes something, with a body it takes.
CHANGES: list[tuple[str, str, dict[str, Any] | None]] = [
    ("PUT", "engines/gemini", {"provider": {**GEMINI, "label": "Another label"}}),
    ("DELETE", "engines/gemini", None),
    ("PUT", "defaults", {"defaults": {"extraction": "gemini"}}),
    # ADR-135 Amendment 17: Ask's model, one that is installed (the extraction model).
    ("PUT", "ask", {"model": "granite4:tiny-h"}),
    ("PUT", "engines/gemini/key", {"key": GOOD}),
    ("DELETE", "engines/gemini/key", None),
    ("PUT", "engines/gemini/limits", {"limits": {"requests_per_minute": 3}}),
    (
        "POST",
        "checks",
        {"provider": {"name": "openai", "roles": {"extraction": "gpt-4o-mini"}}, "key": GOOD},
    ),  # fmt: skip
    ("POST", "checks/some-check/add", None),
    ("DELETE", "checks/some-check", None),
]


@pytest.fixture
def served(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[World]:
    monkeypatch.setattr(model_admin_module, "LOCK_WAIT_SECONDS", 0.2, raising=False)
    world = World(tmp_path)
    asyncio.run(added(world.admin, GEMINI))
    app.state.model_admin = world.admin
    app.dependency_overrides[get_principal] = lambda: ADMIN
    yield world
    app.dependency_overrides.clear()
    app.state.model_admin = None


def test_every_models_change_is_refused_in_words_and_changes_nothing(served: World) -> None:
    changing = {
        (method, route.path)
        for route in app.routes
        if getattr(route, "path", "").startswith("/v1/admin/models")
        for method in getattr(route, "methods", set())
        if method != "GET" and not route.path.endswith("/test")  # the test takes no lock
    }
    assert len(CHANGES) == len(changing), changing
    client = TestClient(app)
    models_file = served.folder / SETTINGS_FILE
    before = models_file.read_bytes()
    asked, written = len(served.gateway.seen), len(served.audit.entries)
    holder = _Holder(served.folder)
    # A request that waits for ever is not cancelled: the holder lets go, and it answers late.
    late = threading.Timer(PATIENCE * 3, holder.release)
    late.start()
    try:
        for method, path, body in CHANGES:
            answer = client.request(method, f"/v1/admin/models/{path}", json=body)
            assert answer.status_code == BUSY_STATUS, (method, path, answer.status_code)
            assert answer.json()["detail"] == {
                "error": "model_admin_refused",
                "detail": BUSY_WORDS,
            }, (method, path)
        # Reading takes no lock, so *Models* is still shown.
        assert client.get("/v1/admin/models").status_code == 200
    finally:
        late.cancel()
        holder.release()
    assert models_file.read_bytes() == before
    assert len(served.gateway.seen) == asked, "a refused change asked something of the gateway"
    # ADR-135 Amendment 2 decision 7: each refused change is audited with its words, and no key.
    rows = served.audit.entries[written:]
    assert [r.outcome for r in rows] == [f"refused: {BUSY_WORDS}"] * len(CHANGES)
    assert GOOD not in " ".join(r.model_dump_json() for r in rows)


# --- the sweep and start -------------------------------------------------------------------------


async def test_the_sweep_skips_a_pass_it_cannot_lock_and_takes_a_later_one(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    monkeypatch.setattr(model_admin_module, "LOCK_WAIT_SECONDS", 0.05, raising=False)
    caplog.set_level(logging.INFO, logger=model_admin_module.__name__)
    world = World(tmp_path)
    clock = [datetime.now(UTC)]
    admin = _admin(world.folder, world, sweep_seconds=0.01, now=lambda: clock[0])
    gemini = ModelProviderConfig.model_validate(GEMINI)
    result = await admin.check("admin-1", gemini, SecretStr(GOOD))
    assert result.ok and result.check
    clock[0] += CHECK_LIFE + timedelta(minutes=1)  # lapsed: the sweep has work to do
    under_way: list[int] = [0]
    most: list[int] = [0]
    sweep = admin.sweep_checks

    async def counted() -> None:
        under_way[0] += 1
        most[0] = max(most[0], under_way[0])
        try:
            await sweep()
        finally:
            under_way[0] -= 1

    monkeypatch.setattr(admin, "sweep_checks", counted)
    await admin.start()
    holder = _Holder(world.folder)  # before any await: the sweep has not run yet

    def skipped() -> int:
        return sum("skipped a pass" in r.getMessage() for r in caplog.records)

    try:
        await _until(
            lambda: skipped() >= 3,
            "the sweep never skipped a pass: it is still waiting for the lock another holds",
        )
        assert most[0] == 1, "passes piled up"
        assert admin._sweeping is not None and not admin._sweeping.done()
        assert result.check in admin.settings.checks  # a skipped pass changes nothing
        assert not [e for e in world.audit.entries if e.action == "engine_check_expired"]
        holder.release()
        await _until(lambda: not admin.settings.checks, "no later pass removed the lapsed check")
    finally:
        holder.release()
        await asyncio.sleep(0.2)
        await admin.close()
    expired = [e.engine for e in world.audit.entries if e.action == "engine_check_expired"]
    assert expired == ["gemini"]
    assert _is_free(world.folder)


async def test_start_does_not_wait_for_ever_and_reconciles_once_the_lock_is_free(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(model_admin_module, "LOCK_WAIT_SECONDS", 0.1, raising=False)
    world = World(tmp_path)
    admin = _admin(world.folder, world, retry_seconds=0.05, sweep_seconds=60.0)
    holder = _Holder(world.folder)
    try:
        await _answers_while_held(admin.start(), holder.release)
        retry = admin._retrying
        assert retry is not None and not retry.done(), "nothing will try again"
        holder.release()
        await _until(retry.done, "the retry never reconciled once the lock was free")
    finally:
        holder.release()
        await asyncio.sleep(0.2)
        await admin.close()
    assert _is_free(world.folder)


# --- released on every error -------------------------------------------------------------------


async def _taken_again(lock: _Exclusive, folder: Path) -> None:
    """Nobody holds the file, and the same `_Exclusive` takes it again: neither its file lock nor
    its in-process lock was kept."""
    assert _is_free(folder), "the file lock was not released"

    async def again() -> None:
        async with lock:
            assert not _is_free(folder)

    task = asyncio.create_task(again())
    done, _ = await asyncio.wait({task}, timeout=PATIENCE)
    assert done, "the in-process lock was not released"
    await task


async def test_the_lock_is_released_when_the_change_raises(tmp_path: Path) -> None:
    lock = _Exclusive(tmp_path)
    with pytest.raises(RuntimeError):
        async with lock:
            raise RuntimeError("the change failed")
    await _taken_again(lock, tmp_path)


async def test_the_lock_is_released_when_the_lock_file_cannot_be_opened(tmp_path: Path) -> None:
    folder = tmp_path / "settings"
    folder.write_text("a file where the folder should be", encoding="utf-8")
    lock = _Exclusive(folder)
    with pytest.raises(OSError):
        async with lock:
            pass
    folder.unlink()
    folder.mkdir()
    await _taken_again(lock, folder)


@pytest.mark.parametrize("failing", ["taking", "releasing"])
async def test_the_lock_is_released_when_flock_itself_fails(
    failing: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    broken = [True]

    def flock(fd: int, operation: int) -> None:
        releasing = bool(operation & fcntl.LOCK_UN)
        if broken[0] and releasing == (failing == "releasing"):
            raise OSError(errno.ENOLCK, "no locks available")
        _REAL_FLOCK(fd, operation)

    monkeypatch.setattr(model_admin_module.fcntl, "flock", flock)
    lock = _Exclusive(tmp_path)
    with pytest.raises(OSError, match="no locks available"):
        async with lock:
            pass
    broken[0] = False
    await _taken_again(lock, tmp_path)


if __name__ == "__main__":
    _child(sys.argv[1], Path(sys.argv[2]))
