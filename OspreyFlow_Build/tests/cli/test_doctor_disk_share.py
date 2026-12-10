"""R228, item 6: the doctor says, before building, when the disk would be too full for OpenSearch.

Run 3 r2's pack-walkthroughs failed with OpenSearch 403 `index_create_block_exception` at
the search index stage. The disk's *share* in use is what OpenSearch blocks on (flood stage
95%, high 90%), and the doctor's `disk` check compares free bytes only. The harness's preflight
(`harness/preflight/disk.py`) holds the same verdict for the container runtime's own
filesystem; this package may not import it (ADR-114 decision 3), so the constants are copied
and the last test fails if they differ.
"""

from __future__ import annotations

from pathlib import Path

from harness.preflight import disk as harness_disk
from harness.preflight.context import PreflightContext
from ospreyflow import doctor
from ospreyflow.doctor import Check, run_doctor

from .conftest import FakeProbes

GB = 10**9
TOTAL = 1000 * GB


def _checks(probes: FakeProbes, tmp_path: Path) -> dict[str, Check]:
    return {c.name: c for c in run_doctor("lite", probes, product=tmp_path)}


def _at(share_after_growth: float, total: int = TOTAL) -> FakeProbes:
    probes = FakeProbes()
    used = round(total * share_after_growth) - doctor.PROJECTED_GROWTH_BYTES
    probes.usage = (total, used, total - used)
    probes.disk_gb = (total - used) / GB  # the old `disk` check's own figure: free bytes
    return probes


def test_96_percent_after_the_build_is_refused_with_what_to_free(tmp_path: Path) -> None:
    check = _checks(_at(0.96), tmp_path)["disk-share"]
    assert not check.ok and not check.warn
    assert "96%" in check.says and "95%" in check.says
    # 96% of 1000 GB is exactly 10 GB over the flood stage.
    assert check.fix.startswith("Free about 10 GB"), check.fix


def test_91_percent_is_a_warning_that_goes_on(tmp_path: Path) -> None:
    check = _checks(_at(0.91), tmp_path)["disk-share"]
    assert check.ok and check.warn
    assert "91%" in check.says and "90%" in check.says and check.fix.startswith("Free about")


def test_80_percent_and_the_twins_just_under_each_threshold_say_no_warning(tmp_path: Path) -> None:
    for share in (0.80, 0.899):
        assert "disk-share" not in _checks(_at(share), tmp_path), share  # nothing is said at all
    just_under_flood = _checks(_at(0.949), tmp_path)["disk-share"]
    assert just_under_flood.ok and just_under_flood.warn


def test_a_very_large_disk_over_95_percent_is_refused_though_the_free_bytes_are_plenty(
    tmp_path: Path,
) -> None:
    """The twin the free-bytes check alone passes: 100 TB at 96% leaves 4 TB free."""
    checks = _checks(_at(0.96, total=100_000 * GB), tmp_path)
    assert checks["disk"].ok, "the old check passes it"
    assert not checks["disk-share"].ok


def test_the_two_places_agree_on_the_thresholds_and_the_projection() -> None:
    assert doctor.OPENSEARCH_FLOOD_STAGE == harness_disk.OPENSEARCH_FLOOD_STAGE
    assert doctor.OPENSEARCH_HIGH_WATERMARK == harness_disk.OPENSEARCH_HIGH_WATERMARK
    assert (
        doctor.PROJECTED_GROWTH_BYTES
        == PreflightContext.__dataclass_fields__["projected_staging_bytes"].default
    )
