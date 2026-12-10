"""`pytest.mark.faulthandler_timeout` (`tests/faulthandler_timeout.py`) governs: a test sleeping past `pytest.ini`'s
stack-dump timeout is dumped without the mark and is not with it (0.7.5 UX item 3; `CLAUDE.md` rules 12 and 15).

Each case runs pytest in a child process on a planted test, with the plugin loaded as `tests/conftest.py` loads it and
the ini's timeout scaled down from 300 s to 2 s (and the mark's from 600 s to 6 s), so the case takes seconds. The plant
is the real shape: a mark on a test function whose time goes in native code (`time.sleep`), as the storyline test's
goes in waits on the live stores. The same was shown once at full scale, 330 s against 300 s and 600 s (the hand-back
report of 10 December 2026).
"""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

BUILD = Path(__file__).resolve().parents[1]
DUMPED = "Timeout (0:00:02)!"

PLANT = """
import time

import pytest


@pytest.mark.faulthandler_timeout({mark})
def test_marked():
    time.sleep(3)


def test_unmarked():
    time.sleep(3)
"""


def _run(tmp_path: Path, which: str, *, mark: str = "6", ini_timeout: str = "2") -> subprocess.CompletedProcess[str]:
    (tmp_path / "test_plant.py").write_text(PLANT.format(mark=mark))
    (tmp_path / "pytest.ini").write_text("[pytest]\n")
    env = {**os.environ, "PYTHONPATH": os.pathsep.join([str(BUILD), os.environ.get("PYTHONPATH", "")])}
    return subprocess.run(
        [sys.executable, "-m", "pytest", "-p", "tests.faulthandler_timeout", "-o", f"faulthandler_timeout={ini_timeout}",
         "-p", "no:cacheprovider", "-q", f"test_plant.py::{which}"],
        cwd=tmp_path, env=env, capture_output=True, text=True, timeout=60, check=False,
    )  # fmt: skip


def test_a_test_with_no_mark_is_dumped_at_the_ini_timeout(tmp_path: Path) -> None:
    run = _run(tmp_path, "test_unmarked")
    assert run.returncode == 0, run.stdout + run.stderr
    assert DUMPED in run.stderr, run.stderr


def test_a_marked_test_runs_past_the_ini_timeout_undumped(tmp_path: Path) -> None:
    run = _run(tmp_path, "test_marked")
    assert run.returncode == 0, run.stdout + run.stderr
    assert "Timeout (" not in run.stderr, run.stderr


def test_a_marked_test_is_still_dumped_at_its_own_timeout(tmp_path: Path) -> None:
    run = _run(tmp_path, "test_marked", mark="1")
    assert run.returncode == 0, run.stdout + run.stderr
    assert "Timeout (0:00:01)!" in run.stderr, run.stderr


def test_the_mark_arms_nothing_when_the_ini_timeout_is_off(tmp_path: Path) -> None:
    run = _run(tmp_path, "test_marked", mark="1", ini_timeout="0")
    assert run.returncode == 0, run.stdout + run.stderr
    assert "Timeout (" not in run.stderr, run.stderr
