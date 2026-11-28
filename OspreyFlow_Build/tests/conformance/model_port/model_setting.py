"""Which model the pipeline tests call, chosen by one setting and never by who is running them
(slice CO3g; the owner, 27 November 2026, option (a)).

- **Unset or empty** (a developer, `make conformance-model`, `make golden-set`, a lane's stack): the
  model `06_DECISIONS.md` ADR-020 pins, `CONFORMANCE_MODEL`, and the golden set's recall test runs.
- **`OSPREY_CONFORMANCE_SETTING=ci`** (CI's `conformance-model` job alone): the pipeline tests call
  `CI_PIPELINE_MODEL`, and the recall test is skipped with `RECALL_SKIP_REASON`. It is not held to
  the small model's figure: that model checks that the pipeline works, and says nothing of how well
  anything is extracted. The deployment model's recall is release evidence
  (`tests/golden/release_evidence.py`).
- **Any other value is refused.** A mistyped setting must neither skip the recall test nor run
  another model without saying so.

`CI`, `GITHUB_ACTIONS` and the runner's name are not read here.
"""

from __future__ import annotations

import os
from collections.abc import Mapping

from adapters.model_litellm import CI_PIPELINE_MODEL, CONFORMANCE_MODEL

SETTING = "OSPREY_CONFORMANCE_SETTING"
CI = "ci"
RECALL_SKIP_REASON = (
    "recall is measured on the deployment model as release evidence (the owner, 27 November)"
)


class UnknownConformanceSetting(ValueError):
    """`OSPREY_CONFORMANCE_SETTING` holds something other than nothing or `ci`."""


def under_ci_setting(environment: Mapping[str, str] | None = None) -> bool:
    value = (os.environ if environment is None else environment).get(SETTING, "")
    if value == "":
        return False
    if value == CI:
        return True
    raise UnknownConformanceSetting(
        f"{SETTING}={value!r} is not a setting: leave it unset, or set it to {CI!r} (CI's "
        "conformance-model job alone)"
    )


def pipeline_model(environment: Mapping[str, str] | None = None) -> str:
    """The model a test of the pipeline calls: that a document goes in and a conforming, located
    answer comes out, never how good the answer is."""
    return CI_PIPELINE_MODEL if under_ci_setting(environment) else CONFORMANCE_MODEL
