"""`pytest.mark.faulthandler_timeout(seconds)`: one test's own stack-dump timeout, in place of `pytest.ini`'s.

`pytest.ini`'s `faulthandler_timeout = 300` (the owner's ruling of 29 November 2026) arms pytest's own faulthandler
before each test: a test still running after 300 s has every thread's stack written to stderr, so a silent gate names
the test it is stuck in. pytest has no per-test form of it, and a test known to be slow but not stuck must not trip it.
Tripping it is not harmless: on 10 December 2026 (run 48489267558, conformance (stores), 07:34 to 07:39 UTC) the dump of
a main thread inside native code (`File "<shim>"`) ended the whole run with SIGSEGV (exit 139), 300 s into a test that
was slow, not stuck.

A test carrying the mark has the same timer re-armed, at the start of its setup, for its own number of seconds, writing
to the same stderr copy pytest uses; pytest's own wrapper still cancels it once the test is over. With no mark, or with
`pytest.ini`'s timeout off (`-o faulthandler_timeout=0`, as some CI jobs run), nothing changes.
`tests/test_faulthandler_timeout.py` shows a mark-less sleep past the ini's timeout dumped, and the marked one not.
"""

from __future__ import annotations

import faulthandler
from collections.abc import Iterator

import pytest

# pytest's own stash key for the stderr copy its faulthandler plugin writes to (`_pytest/faulthandler.py`, pytest 9).
from _pytest.faulthandler import fault_handler_stderr_fd_key, get_timeout_config_value


def pytest_configure(config: pytest.Config) -> None:
    config.addinivalue_line(
        "markers",
        "faulthandler_timeout(seconds): this test's own stack-dump timeout in place of pytest.ini's "
        "(tests/faulthandler_timeout.py); the test says why it needs it",
    )


@pytest.fixture(autouse=True)
def _own_faulthandler_timeout(request: pytest.FixtureRequest) -> Iterator[None]:
    mark = request.node.get_closest_marker("faulthandler_timeout")
    if mark is None or get_timeout_config_value(request.config) <= 0:
        yield
        return
    seconds = float(mark.args[0])
    if seconds <= 0:
        raise pytest.UsageError("pytest.mark.faulthandler_timeout takes a number of seconds above 0")
    faulthandler.dump_traceback_later(seconds, file=request.config.stash[fault_handler_stderr_fd_key])
    yield
