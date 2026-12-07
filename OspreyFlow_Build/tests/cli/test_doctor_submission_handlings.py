"""`ospreyflow doctor` says how many submissions are waiting for their handlings (review3's second S2). A submission whose
handlings the Conduit's start-up sync could not read is viewable by no one, its own adder included, and the sync says so only
in its log; the doctor says it to a person. Through the real verb, with the installed deployment's answer stood in by the
probes (nothing reaches a deployment).

What a mistake would do, and the case that catches it:
- a waiting count never said, or said as a failure that stops an install —
  `test_the_doctor_says_how_many_submissions_wait_as_a_warning`;
- a count said where none waits, or where no deployment answered — `test_none_waiting_is_said_and_no_deployment_says_nothing`;
- the probe misreading the module's line — `test_the_probe_reads_the_status_line`.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

import pytest
from ospreyflow.doctor import SystemProbes, submission_handlings_checks

from .conftest import Rig


def test_the_doctor_says_how_many_submissions_wait_as_a_warning(
    rig: Rig, capsys: pytest.CaptureFixture[str]
) -> None:
    rig.probes.submissions_waiting = lambda: 3  # type: ignore[attr-defined]
    rig("doctor")
    out = capsys.readouterr().out
    assert "3 submitted items are waiting for their markings" in out
    assert "Admin › Units" in out
    (check,) = submission_handlings_checks(3)
    assert not check.ok and check.warn


def test_none_waiting_is_said_and_no_deployment_says_nothing() -> None:
    (none,) = submission_handlings_checks(0)
    assert none.ok
    (one,) = submission_handlings_checks(1)
    assert "1 submitted item is waiting for its marking" in one.says
    assert submission_handlings_checks(None) == []
    assert SystemProbes(None).submissions_waiting() is None


def test_the_probe_reads_the_status_line(monkeypatch: pytest.MonkeyPatch) -> None:
    probes = SystemProbes(["docker", "compose"])
    said: list[list[str]] = []

    def run(argv: list[str]) -> str | None:
        said.append(argv)
        return "waiting 7\n"

    monkeypatch.setattr(probes, "_run", run)
    assert probes.submissions_waiting() == 7
    assert said[0][-2:] == ["services.api.submission_handlings", "status"]
    monkeypatch.setattr(probes, "_run", lambda argv: "something else")
    assert probes.submissions_waiting() is None
