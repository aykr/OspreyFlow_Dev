"""`ospreyflow install` shows its progress (R191): each stage said as it starts and as it ends with
the time it took, Docker's own output shown as it is made, and `--quiet` for scripts and CI, which
is the install as it was before: nothing beyond what the steps themselves print.

What a mistake would do, and the case that catches it:
- `--quiet` printing a progress line, or asking the apply for progress —
  `test_quiet_prints_exactly_what_an_install_printed_before_progress`, which holds the output and
  the apply's argv to what the install's real call site produced at the commit before progress
  (`GOLDEN_QUIET`, taken by running this same scenario there, not written by hand);
- the default install saying nothing, or its stages out of order or untimed —
  `test_the_default_install_says_each_pack_load_with_its_time`;
- the apply not being asked for progress by default —
  `test_the_default_install_asks_the_apply_for_progress` (the stages inside the apply, and the
  streaming of Docker's output, are `tests/harness/test_apply_progress.py`'s).
"""

from __future__ import annotations

import os
from collections.abc import Iterator
from pathlib import Path

import pytest
import yaml

from .conftest import Rig, make_python_stub

#: What the stub interpreter prints for every step: its own arguments, so the output shows the real
#: argv the install built at the real call site, as the real runner streams them.
STUB = 'echo "step: $*"'

#: The install of `_install` below, as it printed at the commit before progress existed, with the
#: product's folder written `<product>`.
GOLDEN_QUIET = (
    '✔ Docker is installed.\n'
    '✔ Docker is running.\n'
    '✔ Docker Compose version 5 is available (version 2 or later is needed).\n'
    '✔ Docker has 34.0 GB of memory; OspreyFlow needs at least 16 GB (32 GB is comfortable).\n'
    '✔ 500 GB of disk is free here; OspreyFlow needs at least 60 GB plus the demo packs you choose.\n'
    '✔ Git is installed.\n'
    '✔ uv is installed.\n'
    '✔ Port 443 is free.\n'
    'Wrote <product>/osprey.yaml.\n'
    'step: -m harness.apply --build --demo-analyst\n'
    'step: -m harness.register_sign_in\n'
    'step: -m scripts.seed_internal hmp --stop-api\n'
    'step: -m scripts.seed_internal fixture-corp --stop-api\n'
    '\n'
    'OspreyFlow is installed. Open it at https://ospreyflow.localhost\n'
    'Sign in with the accounts in <product>/deploy/generated/local-lite/deployment.env\n'
    'Look after it with: ospreyflow status, ospreyflow open\n'
)


def _clock() -> Iterator[float]:
    now = 0.0
    while True:
        yield now
        now += 2.0


def _install(rig: Rig, tmp_path: Path, capsys: pytest.CaptureFixture[str], *flags: str) -> str:
    answers = tmp_path / "answers.yaml"
    answers.write_text(
        yaml.safe_dump({"mode": "lite", "demo_packs": ["hmp", "fixture-corp"]}), encoding="utf-8"
    )
    make_python_stub(rig.product, STUB)
    rig.use_real_runner = True
    assert rig("install", "--mode", "lite", "--config", str(answers), "--force", *flags) == 0
    return capsys.readouterr().out.replace(str(rig.product), "<product>")


@pytest.mark.skipif(os.name == "nt", reason="the interpreter is stubbed with a shell script")
def test_quiet_prints_exactly_what_an_install_printed_before_progress(
    rig: Rig, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    assert _install(rig, tmp_path, capsys, "--quiet") == GOLDEN_QUIET


@pytest.mark.skipif(os.name == "nt", reason="the interpreter is stubbed with a shell script")
def test_the_default_install_asks_the_apply_for_progress(
    rig: Rig, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    out = _install(rig, tmp_path, capsys)
    assert "step: -m harness.apply --build --progress --demo-analyst" in out


@pytest.mark.skipif(os.name == "nt", reason="the interpreter is stubbed with a shell script")
def test_the_default_install_says_each_pack_load_with_its_time(
    rig: Rig, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    ticks = _clock()
    rig.clock = lambda: next(ticks)
    lines = _install(rig, tmp_path, capsys).splitlines()
    said = [line for line in lines if line.startswith("install: ")]
    assert said == [
        # R207: the map fonts and planetiler are fetched before the build.
        "install: fetch the map fonts",
        "install: fetch the map fonts done in 2s",
        "install: fetch planetiler",
        "install: fetch planetiler done in 2s",
        "install: load the hmp demo pack",
        "install: load the hmp demo pack done in 2s",
        "install: load the fixture-corp demo pack",
        "install: load the fixture-corp demo pack done in 2s",
    ]
    # In order among the steps: each load is said before its own seed runs and after the sign-in.
    sign_in = next(i for i, x in enumerate(lines) if "harness.register_sign_in" in x)
    first = lines.index("install: load the hmp demo pack")
    assert sign_in < first < lines.index("install: load the hmp demo pack done in 2s")
    assert "seed_internal hmp" in lines[first + 1]


def test_quiet_asks_the_apply_for_no_progress_by_either_route(rig: Rig) -> None:
    python = str(rig.product / ".venv" / "bin" / "python")
    assert rig("install", "--mode", "lite", "--yes", "--force", "--quiet") == 0
    assert rig.runner.argvs()[0] == [python, "-m", "harness.apply", "--build", "--demo-analyst"]
    rig.runner.calls.clear()
    rig.tags_at_head = "v0.5.0\n"
    assert rig("install", "--mode", "lite", "--yes", "--force", "--quiet") == 0
    lock = str(rig.product / ".install" / "release.lock")
    stepped = [c.argv for c in rig.runner.calls if c.argv[0] == python]
    assert stepped[1] == [python, "-m", "harness.apply", "--images-from", lock, "--demo-analyst"]
