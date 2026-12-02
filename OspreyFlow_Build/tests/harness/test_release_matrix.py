"""Every image a pulled deployment names from the release's own registry is one the release builds
(`.github/workflows/release.yml`'s matrix) — ADR-114 Amendment 8 point 10, Amendment 10 point 6.

Found 14 October 2026: Superset was named `osprey/superset:local` in pull mode, an image that exists
only where it was built, and the release built none; nothing compared the two lists.
"""

from __future__ import annotations

import re

import yaml
from harness.render import OWNED_IMAGE_REGISTRY, REPO_ROOT, render

from schemas.deployment import OspreyConfig
from tests.harness.test_cluster_render import _resolver, cluster_config

RELEASE = REPO_ROOT / ".github" / "workflows" / "release.yml"


def _built_by_the_release() -> set[str]:
    workflow = yaml.safe_load(RELEASE.read_text(encoding="utf-8"))
    matrix = workflow["jobs"]["images"]["strategy"]["matrix"]["include"]
    return {entry["service"] for entry in matrix}


def _owned(text: str) -> set[str]:
    return set(re.findall(re.escape(OWNED_IMAGE_REGISTRY) + r"/([a-z0-9-]+):", text))


def test_a_pulled_small_deployment_names_only_images_the_release_builds() -> None:
    config = OspreyConfig.model_validate(
        {"profile": "small", "reporting": {"sync": True, "superset": True},
         "network": {"public_origin": "https://osprey.example.org"}}
    )
    compose = render(config, resolver=_resolver).artefacts["compose.yaml"]
    named = _owned(compose)
    assert {"api", "pages", "superset"} <= named and "workspace" not in named
    assert named <= _built_by_the_release()


def test_a_cluster_names_only_images_the_release_builds() -> None:
    values = render(cluster_config(), resolver=_resolver).artefacts["values.yaml"]
    named = _owned(values)
    assert {"api", "pages", "worker", "report-sync", "superset", "ner"} <= named
    assert "workspace" not in named
    assert named <= _built_by_the_release()


def test_every_action_the_release_shares_with_ci_is_at_the_version_ci_proves() -> None:
    """The release has never run; `ci.yml` runs on every push, so an action reference there is
    known to resolve. `aquasecurity/trivy-action@0.24.0` here had no such tag (only `v0.24.0`),
    and the first tag would have failed at its first scan (found 15 October 2026)."""
    import re

    from tools.layout import CORE, ROOT

    uses = re.compile(r"uses:\s*([\w.-]+/[\w.-]+)@(\S+)")
    ci = dict(uses.findall((ROOT / ".github" / "workflows" / "ci.yml").read_text(encoding="utf-8")))
    release = uses.findall(
        (CORE / ".github" / "workflows" / "release.yml").read_text(encoding="utf-8")
    )
    differing = [(action, ref, ci[action]) for action, ref in release if action in ci and ref != ci[action]]
    assert differing == [], f"release.yml uses another version than ci.yml: {differing}"


def test_the_release_job_logs_in_before_it_asks_the_registry_for_digests() -> None:
    """A new package on ghcr.io is private until its owner opens it, so the first release's own
    images answered an anonymous digest lookup with 401 and the lock was refused (v0.1.0's first
    run, 15 October 2026). The job that writes the lock logs in first, as the image jobs do."""
    steps = yaml.safe_load(RELEASE.read_text(encoding="utf-8"))["jobs"]["release"]["steps"]
    names = [s.get("uses", s.get("name", "")) for s in steps]
    login = next((i for i, n in enumerate(names) if n.startswith("docker/login-action")), None)
    lock = next(i for i, n in enumerate(names) if "versions.lock" in n)
    assert login is not None and login < lock, names
