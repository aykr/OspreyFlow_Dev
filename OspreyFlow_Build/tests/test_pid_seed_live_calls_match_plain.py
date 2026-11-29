"""CO3l: the live-call guard, run where the fast `test` job collects it.

`tests/ingest/test_pid_seed_live_calls_match.py` is pure (it reads `test_pid_seed_live.py` as syntax
and imports the seed module, which opens nothing), but it sits in `tests/ingest`, which `make test`
and CI's `test` job both `--ignore` because most of that folder needs the stores. A later slice that
adds a required keyword-only argument to a `seed_pid` coroutine would therefore pass `make test` and
`make ci` untouched, and the guard would first fail in GitHub's conformance job after the push.

This module re-exports every case of the guard under this path, which the fast jobs do collect, so
the guard runs there too. It carries no logic of its own: a case added to the guard is picked up
here with no edit. (The folder carve-out in the Makefile and `ci.yml` is the owner's file and would
be the other way; this does not need it.)

**Files read:** none beyond the guard's own one (`tests/ingest/test_pid_seed_live.py`); no folder is
walked.
"""

from __future__ import annotations

from importlib import import_module

_guard = import_module("tests.ingest.test_pid_seed_live_calls_match")

globals().update({n: f for n, f in vars(_guard).items() if n.startswith("test_") and callable(f)})


def test_this_path_carries_every_case_of_the_guard() -> None:
    """Vacuity guard: an empty re-export would be green for the wrong reason."""
    cases = {n for n, f in vars(_guard).items() if n.startswith("test_") and callable(f)}
    assert len(cases) >= 7, cases
    assert cases <= set(globals()), cases - set(globals())
