"""Every hashed requirements file an image installs names a wheel for linux/amd64 and for linux/arm64 for each
package (release 0.7.5, 9 December 2026).

`services/ner/requirements.txt` held one hash for `markupsafe` 3.0.3, the x86_64 wheel. On an Apple Silicon Mac
Docker Desktop builds `osprey/ner:local` for linux/arm64, pip picks the aarch64 wheel and `--require-hashes`
refuses it, so `ospreyflow install --mode lite` failed there. No runner here is arm64, so this reads which
platform each hash belongs to from `tests/fixtures/wheel_platforms.json`, which `tools/wheel_platforms.py`
writes from the indexes. The record is offline here; a hash the record does not hold fails the test, so a
changed requirements file cannot pass until the record is regenerated."""

from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

from tools.licence_check import _instructions
from tools.wheel_platforms import RECORD, SOURCES, classify, parse

CORE = Path(__file__).resolve().parents[3] / "OspreyFlow_Core"


def gaps(requirements: str, classes: dict[str, str]) -> list[str]:
    """What is missing, one line each: a package with no linux/amd64 wheel hash, none for linux/arm64, or a
    hash whose platform the record does not know (`any` wheels count for both)."""
    out: list[str] = []
    for name, (version, hashes) in parse(requirements).items():
        found = {classes.get(h, "unknown") for h in hashes}
        if "unknown" in found:
            out.append(f"{name}=={version}: a hash the record does not know (regenerate it)")
        if not found & {"x86_64", "any"}:
            out.append(f"{name}=={version}: no linux/amd64 wheel hash")
        if not found & {"aarch64", "any"}:
            out.append(f"{name}=={version}: no linux/arm64 wheel hash")
    return out


def _record() -> dict[str, dict[str, str]]:
    data: dict[str, dict[str, str]] = json.loads(RECORD.read_text(encoding="utf-8"))
    return data


@pytest.mark.parametrize("source", SOURCES)
def test_each_hashed_requirement_covers_amd64_and_arm64(source: str) -> None:
    text = (CORE / source).read_text(encoding="utf-8")
    assert not gaps(text, _record()[source]), source


def test_the_sources_are_every_hashed_install_of_every_image() -> None:
    found: set[str] = set()
    for dockerfile in CORE.glob("**/Dockerfile"):
        if "node_modules" in dockerfile.parts:
            continue
        for instruction in _instructions(dockerfile.read_text(encoding="utf-8")):
            for part in instruction.split("&&"):
                if "pip install" in part and "--require-hashes" in part:
                    for name in re.findall(r"-r\s+(\S+)", part):
                        found.add(
                            (dockerfile.parent / name).relative_to(CORE).as_posix()
                        )
    assert found == set(SOURCES)


def test_the_check_fails_for_the_markupsafe_shape() -> None:
    """The shape of the fault, as the file holds it: one hash, the x86_64 wheel."""
    planted = (
        "markupsafe==3.0.3 \\\n"
        "    --hash=sha256:d6dd0be5b5b189d31db7cda48b91d7e0a9795f31430b7f271219ab30f1d3ac9d\n"
    )
    classes = {"d6dd0be5b5b189d31db7cda48b91d7e0a9795f31430b7f271219ab30f1d3ac9d": "x86_64"}
    assert gaps(planted, classes) == ["markupsafe==3.0.3: no linux/arm64 wheel hash"]


def test_the_check_fails_for_a_hash_the_record_lacks() -> None:
    planted = "x==1 \\\n    --hash=sha256:" + "0" * 64 + "\n"
    assert any("does not know" in line for line in gaps(planted, {}))


def test_the_check_passes_for_a_pure_python_wheel() -> None:
    planted = "x==1 \\\n    --hash=sha256:" + "1" * 64 + "\n"
    assert gaps(planted, {"1" * 64: "any"}) == []


@pytest.mark.parametrize(
    ("wheel", "minor", "expected"),
    [
        ("markupsafe-3.0.3-cp312-cp312-manylinux2014_aarch64.manylinux_2_17_aarch64.manylinux_2_28_aarch64.whl", 12, "aarch64"),
        ("markupsafe-3.0.3-cp312-cp312-manylinux2014_x86_64.manylinux_2_17_x86_64.manylinux_2_28_x86_64.whl", 12, "x86_64"),
        ("markupsafe-3.0.3-cp312-cp312-musllinux_1_2_aarch64.whl", 12, "other"),
        ("markupsafe-3.0.3-cp311-cp311-manylinux2014_aarch64.whl", 12, "other"),
        ("protobuf-7.36.2-cp310-abi3-manylinux2014_aarch64.whl", 12, "aarch64"),
        ("torch-2.14.1+cpu-cp312-cp312-manylinux_2_28_aarch64.whl", 12, "aarch64"),
        ("torch-2.14.1+cpu-cp312-cp312-linux_s390x.whl", 12, "other"),
        ("anyio-4.16.0-py3-none-any.whl", 12, "any"),
        ("six-1.16.0-py2.py3-none-any.whl", 12, "any"),
    ],
)
def test_classify_reads_the_wheel_name(wheel: str, minor: int, expected: str) -> None:
    assert classify(wheel, minor) == expected
