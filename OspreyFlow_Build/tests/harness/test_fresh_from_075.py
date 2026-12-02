"""0.7.5 is the baseline (the owner's rulings of 1 December 2026: "No backward compatibility. 0.7.5 is the baseline for what
follows"; backlog row 84, B14: "remove the 0.6.x-only upgrade steps and their tests"). Slice D6.

A deployment of 0.6.x, or of 0.7.0, is not moved onto 0.7.5 or later: it is the fresh-install case, refused in the words
`harness.fresh_only` says before anything is changed (an `ospreyflow update`, an install over it, the cloud runbook). A
deployment at 0.7.5 or later moves as before. No product code names 0.6.0 as the baseline any more.

Which test fails if it is broken: `test_a_06x_or_070_deployment_is_the_fresh_install_case` (the baseline left at 0.6.0, so a
0.6.x deployment is updated onto 0.7.5), `test_a_move_from_075_on_is_allowed` (the baseline set past the release),
`test_no_product_code_names_the_06_baseline` (a 0.6.x-only step left in place).
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest
from harness import fresh_only

CORE = Path(__file__).resolve().parents[3] / "OspreyFlow_Core"


@pytest.mark.parametrize(
    "installed", ["v0.6.0", "v0.6.1", "v0.7.0", "v0.7.0-dev", None, "dev-abc1234"]
)
def test_a_06x_or_070_deployment_is_the_fresh_install_case(installed: str | None) -> None:
    assert fresh_only.FRESH_FROM == "v0.7.5"
    why = fresh_only.refusal(installed, "v0.7.5")
    assert why is not None and why.startswith("v0.7.5 is installed fresh;"), why


@pytest.mark.parametrize(
    ("installed", "installing"),
    [("v0.7.5", "v0.7.6"), ("v0.7.5-dev", "v0.7.5"), ("v0.7.6", "v0.8.0")],
)
def test_a_move_from_075_on_is_allowed(installed: str, installing: str) -> None:
    assert fresh_only.refusal(installed, installing) is None


def test_no_product_code_names_the_06_baseline() -> None:
    """The harness, the command and the scripts name no 0.6.0 baseline: not as the release installed fresh, not as a version
    an update may start from."""
    found = []
    for folder in ("harness", "cli", "scripts"):
        for path in (CORE / folder).rglob("*.py"):
            text = path.read_text(encoding="utf-8")
            for n, line in enumerate(text.splitlines(), start=1):
                if re.search(r"v0\.6\.0 is installed fresh|FRESH_FROM = \"v0\.6", line):
                    found.append(f"{path.relative_to(CORE)}:{n}")
    assert found == []
