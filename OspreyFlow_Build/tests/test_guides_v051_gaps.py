"""What v0.5.1 shipped that the guides had not said (the docs lane's step 5 sweep, part 8), each held to the code that
does it (rule 12):

- the architecture guide and the administration guide's opening name the shared-platform profile, and the
  administration guide §14 says how a namespace there moves to a new release.

Until 0.7.5 slice D3 two more cases held user guide §2 (a refresh keeps you signed in and where you were) and §3 (the slim
GOV.UK top) to the React workspace's code. The React workspace is deleted (the owner's ruling F3 of 1 December 2026), and
those cases with it.
"""

from __future__ import annotations

import re
from pathlib import Path

CORE = Path(__file__).resolve().parents[2] / "OspreyFlow_Core"


def fold(text: str) -> str:
    return re.sub(r"\s+", " ", text)


def guide(name: str) -> str:
    return fold((CORE / "docs" / f"{name}-guide.md").read_text(encoding="utf-8"))


def test_the_shared_platform_profile_is_named_where_the_modes_are() -> None:
    profiles = (CORE / "cli" / "ospreyflow" / "deployments.py").read_text(encoding="utf-8")
    assert 'PROFILE_NAMES = ("local-lite", "small", "cluster", "cloud-platform")' in profiles
    assert "is a profile of its own, `cloud-platform` (the administration guide's section 6a)" in guide("architecture")
    profile = (CORE / "harness" / "cloud_platform" / "profile.yaml").read_text(encoding="utf-8")
    assert "build_args: {CONDUIT_JAVA: omitted}" in profile and "laurium: {dockerfile: services/laurium/Dockerfile" in profile
    assert ("There the Conduit's image is built without Java (so no basemap is built on the platform), and the second "
            "extraction engine, Laurium, has an image of its own.") in guide("architecture")  # fmt: skip
    admin = guide("administration")
    assert "and a namespace on an organisation's own shared Kubernetes platform (`cloud-platform`, section 6a)" in admin


def test_section_14_says_how_a_shared_platform_namespace_moves_to_a_new_release() -> None:
    admin = guide("administration")
    assert "**Moving to a new release (poc shape).** v0.6.0 itself is installed fresh" in admin
    assert "For a release after v0.6.0 there is no separate upgrade runbook." in admin
    runbook = (CORE / "harness" / "cloud_platform" / "runbooks.py").read_text(encoding="utf-8")
    install = runbook[runbook.index("def render_install(") : runbook.index("def _seed_section(")]
    step = install[install.index("## 5. The deployment") :]
    block = step[step.index("```bash") : step.index("```", step.index("```bash") + 7)]
    assert 'helm upgrade --install "$RELEASE" "$CHART"' in block, "INSTALL.md's deployment step moves it with helm upgrade --install"
    assert "- **The standard shape's runbooks**, as the poc shape has." in admin, "§6a.10 still lists them as coming"
    row = "| A namespace on a shared platform (`cloud-platform`), the poc shape | As section 6a.1's *Moving to a new release* says"
    section = admin[admin.index("## 14. Updates") : admin.index("**Checking for a newer release.**")]
    assert row in section and "The standard shape's runbooks are *coming* (section 6a.10) |" in section
