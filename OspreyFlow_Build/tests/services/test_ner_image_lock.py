"""The recogniser image installs a locked set, every package by hash, as Laurium's does (CI run on group 2,
`b5d70780a`, 4 December 2026).

`services/ner/requirements.txt` pinned only stanza, fastapi, starlette, uvicorn and filelock, so every
other package was whatever PyPI held on the day of the build. On 4 December `opentelemetry-api` 1.46.0
arrived: FastAPI 0.146.0's own telemetry calls its `get_logger` the old way, so every request to the
recogniser answered 500 (conformance-recognise, 4 of 4), with nothing in this repository changed. The
3 December image held 1.45.3 and answered. Now `requirements.txt` is compiled from `requirements.in` with
hashes and installed with `--require-hashes`, torch included, so a build takes exactly the set it was
proved with."""

from __future__ import annotations

import re
from pathlib import Path

from tools.licence_check import _instructions

CORE = Path(__file__).resolve().parents[3] / "OspreyFlow_Core"
NER = CORE / "services" / "ner"


def _installs(dockerfile: str) -> list[str]:
    return [
        part
        for instruction in _instructions(dockerfile)
        for part in instruction.split("&&")
        if "pip install" in part
    ]


def test_every_pip_install_in_the_image_is_by_hash() -> None:
    installs = _installs((NER / "Dockerfile").read_text(encoding="utf-8"))
    assert installs
    for part in installs:
        assert "--require-hashes" in part and "-r " in part and "--no-deps" in part, (
            part
        )


def test_the_check_fails_for_an_install_by_name() -> None:
    planted = (NER / "Dockerfile").read_text(
        encoding="utf-8"
    ) + "\nRUN pip install torch==2.14.1\n"
    assert any("--require-hashes" not in part for part in _installs(planted))


def _locked(name: str) -> dict[str, str]:
    """Each requirement of a compiled lock and its version, each with at least one hash."""
    text = (NER / name).read_text(encoding="utf-8")
    blocks = re.split(r"\n(?=[A-Za-z0-9])", text)
    found: dict[str, str] = {}
    for block in blocks:
        head = block.split(" ", 1)[0].strip()
        if not head or head.startswith("#") or "==" not in head:
            continue
        assert "--hash=sha256:" in block, f"{head} has no hash"
        package, version = head.split("==", 1)
        found[package.lower()] = version
    return found


def test_the_lock_holds_every_package_the_image_needs_by_hash() -> None:
    locked = _locked("requirements.txt")
    for package in (
        "stanza",
        "fastapi",
        "starlette",
        "uvicorn",
        "filelock",
        "torch",
        "numpy",
        "protobuf",
    ):
        assert package in locked, package
    assert locked["torch"] == "2.14.1+cpu"


def test_the_lock_holds_the_telemetry_the_recogniser_was_proved_with() -> None:
    """The fault of 4 December, named: FastAPI 0.146.0 with opentelemetry-api 1.46.0 answers 500."""
    locked = _locked("requirements.txt")
    assert locked["fastapi"] == "0.146.0"
    assert locked["opentelemetry-api"] == "1.45.3"


def test_the_licence_gates_own_tool_is_locked_by_hash() -> None:
    assert _locked("licence-gate.txt")["pip-licenses"] == "5.5.5"
