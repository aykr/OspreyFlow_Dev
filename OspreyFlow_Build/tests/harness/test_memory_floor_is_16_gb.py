"""The local-lite memory floor is 16 GB, as the specification says it (FLOOR1, build PL14).

`05_DEPLOYMENT.md` §1 and §3 say **16 GB**, and the code read it as 16 GiB. GitHub's 16 GB runner
measured what that costs (exit-tests run #3): "the container runtime has 15.6GiB of memory
configured and the local-lite profile's floor is 16.0GiB". An ordinary 16 GB machine reports the
same, so the full install was refused on the minimum its own documents name.

The memory probe is `PreflightContext`'s own seam (this machine's RAM cannot be changed by a test):
an integer of bytes, which is what the real `docker info` reading returns.
"""

from __future__ import annotations

from pathlib import Path

import pytest
from harness.preflight import memory
from harness.preflight.context import PreflightContext
from harness.preflight.result import CheckResult, Status
from harness.profiles import (
    LITE_STORE_MEMORY,
    LOCAL_LITE_FLOOR_BYTES,
    PROFILE_FLOORS,
    arcadedb_heap_gib,
    arcadedb_java_memory_opts,
)

from schemas.deployment import OspreyConfig

GIB = 1024**3

#: Run #3's own figure: what GitHub's 16 GB runner reports to Docker.
A_16_GB_MACHINE = int(15.6 * GIB)
A_SMALLER_MACHINE = int(14.0 * GIB)


def _check(tmp_path: Path, runtime_bytes: int) -> CheckResult:
    config = OspreyConfig.model_validate({"profile": "local-lite"})
    context = PreflightContext(
        config=config,
        out_dir=tmp_path,
        memory_probe=lambda: runtime_bytes,
        host_memory_probe=lambda: 32 * GIB,
    )
    return memory.check(context)


def test_the_local_lite_floor_is_16_decimal_gb() -> None:
    assert LOCAL_LITE_FLOOR_BYTES == 16 * 10**9
    assert PROFILE_FLOORS["local-lite"] == 16 * 10**9


def test_a_runtime_reporting_15_6_gib_passes(tmp_path: Path) -> None:
    result = _check(tmp_path, A_16_GB_MACHINE)

    assert result.status is Status.PASS, result.what_is_wrong
    assert "profile floor: 16 GB" in result.detail
    assert "container runtime memory: 15.6GiB" in result.detail


def test_a_runtime_reporting_14_gib_fails(tmp_path: Path) -> None:
    assert _check(tmp_path, A_SMALLER_MACHINE).status is Status.FAIL


def test_the_refusal_names_the_floor_as_16_gb(tmp_path: Path) -> None:
    result = _check(tmp_path, A_SMALLER_MACHINE)

    assert "the local-lite profile's floor is 16 GB." in result.what_is_wrong
    assert "14.9GiB" not in result.what_is_wrong
    assert "profile floor: 16 GB" in result.detail
    # The runtime's own figure stays as it is measured.
    assert "14.0GiB" in result.what_is_wrong


def test_arcadedbs_maximum_heap_for_local_lite_is_still_8_gib() -> None:
    """The heap is derived from the floor, and 16 * 10**9 bytes is 14.9 GiB: halved and truncated
    in GiB that is 7. The floor's spelling changed, not the server ArcadeDB runs on."""
    assert arcadedb_heap_gib("local-lite") == 8
    assert "-Xmx8G" in arcadedb_java_memory_opts("local-lite").split()
    assert LITE_STORE_MEMORY.graph_heap_gib == 8


@pytest.mark.parametrize("profile", ["cluster", "cloud-platform"])
def test_the_cloud_profiles_floors_are_still_16_gib(profile: str) -> None:
    assert PROFILE_FLOORS[profile] == 16 * 1024**3
