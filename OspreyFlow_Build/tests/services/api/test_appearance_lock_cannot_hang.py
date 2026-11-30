"""The appearance file's lock never hangs a *Themes* change either (Scenario TH, row TH10; slice
AD4a1, on slice CO3m's fix of 29 November 2026).

*Themes* takes the same lock as *Models* and *Maps* (`services/api/model_admin._Exclusive`), on
`.appearance.lock` beside the file. CO3m found that a cancelled wait for it, under the old lock,
closed the file descriptor on the event loop while a worker thread was still blocked in `flock` on
it: on macOS the loop then stops until the lock is released, for good where the holder runs on the
same loop; on Linux the thread is left blocked in `flock` for as long as the lock is held. A change
is cancelled whenever the person's request is dropped or the Conduit stops, so it reaches this.

**Deterministic, as CO3m's own test is.** The wait is watched at `fcntl.flock` itself (the real
call site), cancelled only once it is known to have found the lock held (and, where it waits in a
thread, once that thread has had `SETTLE` to be inside the kernel), while a holder on the same loop
keeps the lock. Each race runs in a child process under a watchdog that writes every thread's stack,
so a frozen loop is a red naming its line, never a hung suite.

**Red on record (rule 15).** `test_the_check_is_red_with_the_lock_as_it_was_before_co3m` runs the
same child with the lock as it was before CO3m's fix (a blocking `flock` in a worker thread, the
descriptor closed on the loop when cancelled), planted at the real call site
(`appearance_admin._Exclusive`), and requires the child to fail: on Linux by the thread it leaves
blocked, on macOS by the loop it stops.
"""

from __future__ import annotations

import asyncio
import contextlib
import faulthandler
import fcntl
import os
import subprocess
import sys
import threading
from pathlib import Path

import pytest

#: The real call, kept before any case watches it.
_REAL_FLOCK = fcntl.flock
LOCK_FILE = ".appearance.lock"
SETTLE = 0.5
PATIENCE = 5.0
WATCHDOG = 30.0


class _WatchedFlock:
    """`fcntl.flock` watched where `_Exclusive` calls it (as CO3m's test watches it): `reached` once
    a wait has found the lock held, and `parked`, the threads inside a blocking call now."""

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


class _BeforeCo3m:
    """The lock as it was before CO3m's fix (`model_admin.py` at 213ec63f7, `_Exclusive`): a
    blocking `flock` in a worker thread, the descriptor closed on the loop when the wait is
    cancelled. Planted only by the red case."""

    def __init__(self, folder: Path, name: str = ".models.lock", *, wait_seconds: float | None = None) -> None:
        self._lock = asyncio.Lock()
        self._path = folder / name
        self._fd: int | None = None
        self.wait_seconds = wait_seconds

    async def __aenter__(self) -> None:
        await self._lock.acquire()
        fd: int | None = None
        try:
            self._path.parent.mkdir(parents=True, exist_ok=True)
            fd = os.open(self._path, os.O_RDWR | os.O_CREAT, 0o600)
            await asyncio.to_thread(fcntl.flock, fd, fcntl.LOCK_EX)
            self._fd = fd
        except BaseException:
            if fd is not None:
                os.close(fd)
            self._lock.release()
            raise

    async def __aexit__(self, *_exc: object) -> None:
        try:
            if self._fd is not None:
                fcntl.flock(self._fd, fcntl.LOCK_UN)
                os.close(self._fd)
                self._fd = None
        finally:
            self._lock.release()


def _is_free(folder: Path) -> bool:
    fd = os.open(folder / LOCK_FILE, os.O_RDWR | os.O_CREAT, 0o600)
    try:
        _REAL_FLOCK(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        return False
    finally:
        os.close(fd)
    return True


async def _scenario(folder: Path, watch: _WatchedFlock) -> None:
    """Two replicas on one folder in one process, as the real Conduit builds them: the first holds
    the lock inside a change (its write held by the test), on this same loop; the second's change
    waits for it and is cancelled, as a dropped request is."""
    from services.api.appearance_admin import AppearanceAdmin, AppearanceFile

    from schemas.appearance import ThemesSettings
    from schemas.deployment import AppearanceConfig

    from tests.services.api.test_appearance_admin import InMemoryAudit

    one = AppearanceAdmin(installed=AppearanceConfig(), settings_file=AppearanceFile(folder),
                          audit=InMemoryAudit())  # fmt: skip
    two = AppearanceAdmin(installed=AppearanceConfig(), settings_file=AppearanceFile(folder),
                          audit=InMemoryAudit())  # fmt: skip
    at_write, go = asyncio.Event(), threading.Event()
    real_save = one._file.save
    loop = asyncio.get_running_loop()

    def held_save(settings: object) -> None:
        loop.call_soon_threadsafe(at_write.set)
        go.wait(WATCHDOG)
        real_save(settings)

    one._file.save = held_save  # type: ignore[method-assign]
    first = asyncio.create_task(one.change("admin-1", ThemesSettings(service_name="Orders")))
    await asyncio.wait_for(at_write.wait(), PATIENCE)
    watch.reached.clear()
    waiting = asyncio.create_task(two.change("admin-2", ThemesSettings(service_name="Deliveries")))
    deadline = loop.time() + PATIENCE
    while not watch.reached.is_set():
        assert loop.time() < deadline, "the second change never reached flock"
        await asyncio.sleep(0.01)
    await asyncio.sleep(SETTLE)  # a thread that announced its blocking call is now in the kernel
    waiting.cancel()
    with contextlib.suppress(asyncio.CancelledError):
        await waiting
    await asyncio.sleep(0.1)  # the loop goes on, and the holder with it
    assert waiting.cancelled(), "the cancelled change did not end as cancelled"
    parked = watch.parked
    go.set()
    await asyncio.wait_for(first, PATIENCE)
    try:
        assert parked == 0, (
            f"{parked} thread(s) left blocked in flock after the change was cancelled, for as long "
            "as the lock is held"
        )
    finally:
        await asyncio.sleep(0.2)  # a thread left behind takes the lock now, and returns
    assert _is_free(folder), "the lock is still held after its holder and the cancelled wait ended"
    # The cancelled replica changes the appearance once the lock is free: nothing of it was kept.
    made = await asyncio.wait_for(two.change("admin-2", ThemesSettings(service_name="Deliveries")), PATIENCE)
    assert made.before is not None and made.before.service_name == "Orders"
    assert _is_free(folder)


def _child(folder: Path, planted: bool) -> None:
    if planted:
        from services.api import appearance_admin

        appearance_admin._Exclusive = _BeforeCo3m  # type: ignore[assignment,misc]
    watch = _WatchedFlock()
    fcntl.flock = watch  # type: ignore[assignment]  # this child process alone
    faulthandler.dump_traceback_later(WATCHDOG, exit=True)
    asyncio.run(_scenario(folder, watch))
    faulthandler.cancel_dump_traceback_later()
    print("ok")


def _run_child(tmp_path: Path, planted: bool) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, "-m", __name__, str(tmp_path / "appearance-settings"), "planted" if planted else "fixed"],
        capture_output=True,
        text=True,
        timeout=WATCHDOG + 90,
        check=False,
        cwd=Path(__file__).resolve().parents[3],
        env={**os.environ, "PYTHONPATH": os.pathsep.join(p for p in sys.path if p)},
    )


def test_a_cancelled_wait_for_the_appearance_lock_never_stops_the_loop(tmp_path: Path) -> None:
    ran = _run_child(tmp_path, planted=False)
    assert ran.returncode == 0 and ran.stdout.strip().endswith("ok"), (
        f"the child did not finish (exit {ran.returncode}). A 'Timeout' dump below is the event "
        f"loop stopped, at the line named:\n{ran.stderr[-6000:]}"
    )


def test_the_check_is_red_with_the_lock_as_it_was_before_co3m(tmp_path: Path) -> None:
    """Rule 15: the same child, the old lock planted at `appearance_admin._Exclusive`, fails, for
    the reason the check names (a thread left in `flock`, or the loop stopped), not by another."""
    ran = _run_child(tmp_path, planted=True)
    assert ran.returncode != 0, "the check passed with the lock as it was before CO3m's fix"
    said = ran.stderr
    assert "left blocked in flock" in said or "Timeout" in said, said[-6000:]


@pytest.mark.parametrize("name", ["_Exclusive"])
def test_themes_takes_the_lock_co3m_fixed(name: str) -> None:
    """Not a copy of it: the one class, so a later fix to it is a fix here too."""
    from services.api import appearance_admin, model_admin

    assert getattr(appearance_admin, name) is getattr(model_admin, name)


if __name__ == "__main__":
    _child(Path(sys.argv[1]), sys.argv[2] == "planted")
