"""The bundle's docs layer builds on the workspace image this machine has (slice BUNDLE1, PL13).

`python -m tools.osprey_bundle --images` layers the docs site onto the workspace image, whose
reference is the pull-mode one (`ghcr.io/ospreyflow/workspace:<sha>`) but which is the local build,
retagged. `docker build --pull` sends Docker to the registry for that base: where the image is not
published the registry refuses (403 Forbidden, exit-tests run #3, 30 November 2026) and no bundle
with images can be built.

No Docker runs here: `subprocess.run` is replaced by a recorder, which reads the Dockerfile while
the call is in progress, because the function removes it afterwards. What this file cannot show is
what Docker itself does with those arguments; the bundle exit test
(`tests/harness/test_bundle_exit_test.py`) builds for real.
"""

from __future__ import annotations

import subprocess
from pathlib import Path

import pytest
from harness.render import OWNED_IMAGE_REGISTRY
from tools import osprey_bundle


def test_the_docs_layer_builds_on_the_local_image_without_asking_the_registry(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    base = f"{OWNED_IMAGE_REGISTRY}/workspace:0123456"
    docs_dir = tmp_path / "docs-site"
    docs_dir.mkdir()
    calls: list[tuple[list[str], str]] = []

    def record(argv: list[str], **_kwargs: object) -> subprocess.CompletedProcess[str]:
        dockerfile = Path(argv[argv.index("-f") + 1])
        calls.append((list(argv), dockerfile.read_text(encoding="utf-8")))
        return subprocess.CompletedProcess(argv, 0, "", "")

    monkeypatch.setattr(osprey_bundle.subprocess, "run", record)

    osprey_bundle._docker_build_docs_layer(base, docs_dir, base)

    ((argv, dockerfile_text),) = calls
    assert argv[:2] == ["docker", "build"]
    assert [a for a in argv if a == "--pull" or a.startswith("--pull=")] == []
    from_lines = [line for line in dockerfile_text.splitlines() if line.startswith("FROM ")]
    assert from_lines == [f"FROM {base}"]
    # The context is the docs directory alone: apart from `-f` and `-t` with their values, it is
    # the one argument, so no second context (`--build-context`) can reach the layer either.
    rest = argv[2:]
    options: dict[str, str] = {}
    for flag in ("-f", "-t"):
        at = rest.index(flag)
        options[flag] = rest[at + 1]
        del rest[at : at + 2]
    assert rest == [str(docs_dir)]
    assert options["-t"] == base
