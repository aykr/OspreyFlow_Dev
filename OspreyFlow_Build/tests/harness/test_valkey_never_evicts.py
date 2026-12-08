"""Valkey never evicts a key on its own (ADR-124 Amendment 4; ADR-007 Amendment 1's Cost; the owner's R160 (a)).

A working set's access index is a few keys beside the bodies, and a case's ready mark is a key beside the case's own: a key
evicted on its own under memory pressure would leave the index short of its bodies, or a case marked ready whose items are
gone, which no check sees. So every Valkey this repository starts runs `--maxmemory-policy noeviction`, and a full Valkey
refuses a write instead, which an operator sees. A managed Valkey (the cluster profile) is the operator's to set; the
administration guide says so.

What a mistake here would do, and the case that catches it (rule 12):
- the harness's rendered compose (`harness/render.py`, what `ospreyflow start` runs) starting Valkey without the policy:
  `test_the_harness_starts_valkey_without_eviction`;
- the developer compose (`deploy/compose/dev.yaml`, what `make dev-up` runs) doing the same:
  `test_the_dev_compose_starts_valkey_without_eviction`;
- the check itself passing a command that lacks the policy, or sets another: `test_the_check_fails_for_a_valkey_that_evicts`
  (the plants beside it, rule 15, in the real command's shape).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
import yaml
from harness.render import compose_services, service_images

from schemas.deployment import OspreyConfig

CORE = Path(__file__).resolve().parents[3] / "OspreyFlow_Core"


def _evicts(service: dict[str, Any]) -> str | None:
    """What is wrong with this Valkey service's command, or None when it never evicts."""
    command = service.get("command")
    if isinstance(command, str):
        command = command.split()
    if not command:
        return "no command, so the image's default policy"
    words = [str(w) for w in command]
    if "--maxmemory-policy" not in words:
        return f"no --maxmemory-policy in {words}"
    policy = words[words.index("--maxmemory-policy") + 1 : words.index("--maxmemory-policy") + 2]
    if policy != ["noeviction"]:
        return f"--maxmemory-policy {policy[0] if policy else '(none)'}"
    return None


def test_the_harness_starts_valkey_without_eviction() -> None:
    config = OspreyConfig.model_validate({})
    valkey = compose_services(config, service_images(config))["valkey"]
    assert _evicts(valkey) is None


def test_the_dev_compose_starts_valkey_without_eviction() -> None:
    dev = yaml.safe_load((CORE / "deploy" / "compose" / "dev.yaml").read_text(encoding="utf-8"))
    assert _evicts(dev["services"]["valkey"]) is None


@pytest.mark.parametrize(
    ("command", "said"),
    [
        (["valkey-server"], "no --maxmemory-policy in ['valkey-server']"),
        (["valkey-server", "--maxmemory-policy", "allkeys-lru"], "--maxmemory-policy allkeys-lru"),
        ("valkey-server --maxmemory-policy volatile-ttl", "--maxmemory-policy volatile-ttl"),
        (None, "no command, so the image's default policy"),
    ],
)
def test_the_check_fails_for_a_valkey_that_evicts(command: Any, said: str) -> None:
    service: dict[str, Any] = {"image": "valkey/valkey:8.0"}
    if command is not None:
        service["command"] = command
    assert _evicts(service) == said
