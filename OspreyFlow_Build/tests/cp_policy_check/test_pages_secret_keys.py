"""The page service holds its own key of our Secret and no other (ADR-148 Amendment 5 point 22; CI run 47090313947's
cp-policy-check, 3 December 2026).

Since 0.7.5 slice P1 every deployment renders the page service, the cloud-platform chart included, and the chart gives it one
key of `ospreyflow-secrets` by name: its own session secret, `OSPREY_PAGES_SESSION_SECRET` (`harness/pages_service.py`). The
check's default-deny list had no `pages` row, so the check refused that key on every profile. The row names that key alone; any
other key of ours, and the Secret whole, stay refused for the page service.

Helm-free: the rule's own function over a Deployment in the shape the chart renders the page service.
"""

from __future__ import annotations

from typing import Any

from tools.cp_policy_check import _whole_secret

SECRET = "ospreyflow-secrets"


def _pages(*keys: str, whole: bool = False) -> tuple[dict[str, Any], dict[str, Any]]:
    container: dict[str, Any] = {
        "name": "pages",
        "env": [{"name": key, "valueFrom": {"secretKeyRef": {"name": SECRET, "key": key}}} for key in keys],
    }
    if whole:
        container["envFrom"] = [{"secretRef": {"name": SECRET}}]
    spec = {"containers": [container]}
    doc = {
        "kind": "Deployment",
        "metadata": {"name": "pages"},
        "spec": {"template": {"metadata": {"labels": {"app.kubernetes.io/name": "pages"}}, "spec": spec}},
    }
    return doc, spec


def _found(doc: dict[str, Any], spec: dict[str, Any]) -> list[tuple[str, str]]:
    return [(v.rule, v.detail) for v in _whole_secret(doc, spec, SECRET, frozenset())]


def test_the_page_service_may_hold_its_own_session_secret() -> None:
    assert _found(*_pages("OSPREY_PAGES_SESSION_SECRET")) == []


def test_any_other_key_of_ours_is_refused_to_the_page_service() -> None:
    assert _found(*_pages("OSPREY_PAGES_SESSION_SECRET", "ARCADEDB_ROOT_PASSWORD")) == [
        ("whole-secret", f"is given {SECRET}'s ARCADEDB_ROOT_PASSWORD")
    ]
    # Its client secret is the realm's (REALM_SECRETS), which the cloud profile does not make: refused here too.
    assert _found(*_pages("OSPREY_PAGES_CLIENT_SECRET")) == [
        ("whole-secret", f"is given {SECRET}'s OSPREY_PAGES_CLIENT_SECRET")
    ]


def test_the_whole_secret_is_refused_to_the_page_service() -> None:
    assert ("whole-secret", f"reads {SECRET} whole") in _found(*_pages(whole=True))
