"""`harness.apply --progress` (R191, what `ospreyflow install` passes unless given `--quiet`): each
stage said as it starts and as it ends with the time it took, the build said "N of M" one image at
a time, and Docker's own build and start output shown as it is made. Without it, today's apply:
nothing said between the stages and the output kept, shown only on a failure.

Drives the real `harness.apply` and the real `_run`, with `docker compose` stood in for by a script
that prints what it was asked and, like Docker, exits non-zero for a service it cannot build (the
fake refuses as well as grants: rule 15). The preflight checks and the steps that need a running
deployment are stood in for, as `test_apply_search_rebuild.py` does.

What a mistake would do, and the case that catches it:
- the stages out of order, untimed, or not saying a stage that ran —
  `test_the_stages_are_said_in_order_each_with_its_time`;
- the build output captured under `--progress`, or shown without it —
  `test_docker_output_is_shown_as_it_is_made_under_progress_and_kept_without_it`;
- a failed build under `--progress` losing its words — `test_a_failed_build_names_the_service`.
"""

from __future__ import annotations

import sys
from collections.abc import Iterator
from pathlib import Path
from types import SimpleNamespace

import pytest
from harness import apply
from harness.preflight.result import passed

#: Stands in for `docker compose ...`: prints what it was asked, and fails the `build` of the
#: service named in `FAIL_BUILD`, as Docker does for a Dockerfile that does not build.
FAKE_DOCKER = (
    "import os, sys\n"
    "args = sys.argv[1:]\n"
    "print('docker: ' + ' '.join(args), flush=True)\n"
    "if 'build' in args and args[-1] == os.environ.get('FAIL_BUILD'):\n"
    "    print('error: the Dockerfile does not build', flush=True)\n"
    "    sys.exit(1)\n"
)


def _ticks() -> Iterator[float]:
    now = 0.0
    while True:
        yield now
        now += 3.0


def _install(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, *flags: str, models: bool = False
) -> int:
    tmp_path.mkdir(parents=True, exist_ok=True)
    stub = tmp_path / "docker.py"
    stub.write_text(FAKE_DOCKER, encoding="utf-8")
    monkeypatch.setattr(apply, "_compose", lambda _f: [sys.executable, str(stub)])
    ticks = _ticks()
    monkeypatch.setattr(apply, "_clock", lambda: next(ticks))
    monkeypatch.setattr(apply, "answer_localhost_with_loopback", lambda: None)
    monkeypatch.setattr(apply, "ALL_CHECKS", [SimpleNamespace(check=lambda _c: passed("ports"))])
    monkeypatch.setattr(apply, "uploads_ready", lambda _f: "ready")
    monkeypatch.setattr(apply, "stores_moved", lambda _f, _h: SimpleNamespace(services=[]))
    monkeypatch.setattr(apply, "wait_for_health", lambda _f, **_k: {"api": "healthy"})
    monkeypatch.setattr(apply, "move_model_keys_into_gateway", lambda _f: "none")
    monkeypatch.setattr(apply, "grant_service_account_roles", lambda **_k: None)
    monkeypatch.setattr(apply, "set_demo_analyst_password", lambda **_k: None)
    monkeypatch.setattr(apply, "set_demo_admin_password", lambda **_k: None)
    monkeypatch.setattr(apply.model_downloads, "commands", lambda _f: ["ollama-models"] if models else [])
    config = tmp_path / "osprey.yaml"
    config.write_text("components:\n  search: opensearch\n", encoding="utf-8")
    argv = ["--config", str(config), "--out-root", str(tmp_path / "generated"), "--build",
            "--skip-verify", "--demo-analyst", *flags]  # fmt: skip
    return apply.main(argv)


def _said(capsys: pytest.CaptureFixture[str]) -> list[str]:
    return [line for line in capsys.readouterr().out.splitlines() if line.startswith("apply: ")]


def test_the_stages_are_said_in_order_each_with_its_time(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    assert _install(tmp_path, monkeypatch, "--progress", models=True) == 0
    said = _said(capsys)
    builds = [line for line in said if line.startswith("apply: build ")]
    m = len(builds) // 2
    assert m >= 2, "the checkout's compose file builds several images"
    stages = [
        line.removeprefix("apply: ")
        for line in said
        if not line.startswith(("apply: build ", "apply: downloading"))
        and " ready in " not in line
    ]
    assert stages == [
        "render",
        "render done in 3s",
        "preflight",
        "preflight done in 3s",
        "start",
        "start done in 3s",
        stages[6],  # the model download, with its sizes
        "model download done in 3s",
        "demo accounts",
        "demo accounts done in 3s",
        "search rebuild",
        "search rebuild done in 3s",
    ]
    assert stages[6].startswith("model download: ")
    assert "size not known" in stages[6] or " GB)" in stages[6]
    # The build is said one image at a time, "N of M", between preflight and start.
    for n in range(1, m + 1):
        assert builds[2 * n - 2].startswith(f"apply: build {n} of {m}: ")
        assert builds[2 * n - 1] == f"apply: build {n} of {m} done in 3s"
    where = {line: i for i, line in enumerate(said)}
    assert where["apply: preflight done in 3s"] < where[builds[0]] < where["apply: start"]


def test_docker_output_is_shown_as_it_is_made_under_progress_and_kept_without_it(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    assert _install(tmp_path, monkeypatch, "--progress") == 0
    shown = capsys.readouterr().out
    assert "docker: build --pull" in shown
    assert "docker: up -d --wait" in shown
    assert "docker: exec" in shown and "rebuild_search_index" in shown

    assert _install(tmp_path / "again", monkeypatch) == 0
    quiet = capsys.readouterr().out
    assert "docker:" not in quiet, "without --progress the output is kept, as before"
    assert not any(line.startswith("apply: ") and "done in" in line for line in quiet.splitlines())
    assert "apply: render" not in quiet and "apply: build 1 of" not in quiet


def test_a_failed_build_names_the_service(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setenv("FAIL_BUILD", "api")
    assert _install(tmp_path, monkeypatch, "--progress") == 1
    said = capsys.readouterr()
    assert "the Dockerfile does not build" in said.out, "Docker's own words, shown as made"
    assert "FAILED at stage 'build'" in said.err
    assert "api exited 1" in said.err


def test_a_live_command_still_stops_at_its_timeout(monkeypatch: pytest.MonkeyPatch) -> None:
    """Shown as it is made, a command is still stopped at its timeout, as a kept one is (`subprocess.run`'s): a hung `up --wait` or
    build must not hang the install (the coordinator's review of R191). Red with the live path reading until the command ends."""
    import subprocess
    import threading
    import time

    monkeypatch.setattr(apply, "_PROGRESS", apply.Progress(True))
    outcome: dict[str, object] = {}

    def run() -> None:
        started = time.monotonic()
        try:
            apply._run([sys.executable, "-c", "import time; print('working', flush=True); time.sleep(30)"],
                       stage="up", timeout=1, live=True)  # fmt: skip
            outcome["result"] = "returned"
        except subprocess.TimeoutExpired:
            outcome["result"] = "timed out"
        outcome["seconds"] = time.monotonic() - started

    worker = threading.Thread(target=run, daemon=True)
    worker.start()
    worker.join(timeout=10)
    assert not worker.is_alive(), "the live command ran on past its timeout"
    assert outcome["result"] == "timed out" and float(str(outcome["seconds"])) < 10
