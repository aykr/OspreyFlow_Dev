"""`ospreyflow status` says when *Admin › Themes* has put `osprey.yaml`'s appearance out of force
(`06_DECISIONS.md` ADR-152 Amendment 6 point 10, the owner's answer 9, its sentence in `status`
approved on 29 November 2026; Scenario TH, row TH25; slice AD4a2). It asks the Conduit's own code in
its container (`python -m services.api.appearance_admin show --json`, as `ospreyflow map` asks
`map_admin`) and compares the Themes keys in force with the ones in this folder's `osprey.yaml`, the
file the operator edits. `ospreyflow appearance show|reset` wraps the module.
"""

from __future__ import annotations

import json
from typing import Any

import pytest
import yaml

from .conftest import BASE_CONFIG, Rig

SHOW = ["python", "-m", "services.api.appearance_admin", "show", "--json"]
SENTENCE = (
    "osprey.yaml's appearance is not in force: Admin › Themes changed it on 2026-11-28. "
    "To put osprey.yaml back in charge: ospreyflow appearance reset."
)


def _ps(*rows: tuple[str, str, str]) -> str:
    return "\n".join(json.dumps({"Service": s, "State": st, "Health": h}) for s, st, h in rows)


def _shown(from_: str, themes: dict[str, Any], day: str | None = "2026-11-28") -> str:
    return json.dumps({
        "in_force_from": from_, "changed_on": day if from_ != "osprey.yaml" else None,
        "themes": {"service_name": None, "organisation": None, "phase": "none", "banner_text": None, **themes},
        "brand": "govuk", "govuk_identity": False, "logo": None,
    })  # fmt: skip


def _installed(rig: Rig, appearance: dict[str, Any]) -> None:
    (rig.product / "osprey.yaml").write_text(
        yaml.safe_dump({**BASE_CONFIG, "appearance": {"brand": "govuk", **appearance}}), encoding="utf-8"
    )
    rig.install_deployment()
    rig.ps_output = _ps(("api", "running", "healthy"))


def test_status_says_when_the_appearance_file_overrides_osprey_yaml(
    rig: Rig, capsys: pytest.CaptureFixture[str]
) -> None:
    _installed(rig, {"service_name": "Supplier deliveries", "phase": "beta"})
    rig.responses["show"] = [(0, _shown("Admin › Themes", {"service_name": "Order tracking", "phase": "beta"}))]
    assert rig("status") == 0
    out = capsys.readouterr().out
    assert SENTENCE in out
    asked = [c for c in rig.captured if "services.api.appearance_admin" in c]
    assert asked and asked[-1][-len(SHOW):] == SHOW
    assert asked[-1][asked[-1].index("exec"):][:3] == ["exec", "-T", "api"]


def test_status_says_nothing_when_they_agree_or_osprey_yaml_is_in_force(
    rig: Rig, capsys: pytest.CaptureFixture[str]
) -> None:
    _installed(rig, {"service_name": "Order tracking"})
    rig.responses["show"] = [(0, _shown("Admin › Themes", {"service_name": "Order tracking"}))]
    assert rig("status") == 0
    assert "not in force" not in capsys.readouterr().out
    rig.responses["show"] = [(0, _shown("osprey.yaml", {"service_name": "Order tracking"}))]
    assert rig("status") == 0
    assert "not in force" not in capsys.readouterr().out


def test_brand_and_identity_are_not_compared(rig: Rig, capsys: pytest.CaptureFixture[str]) -> None:
    """They are osprey.yaml's always (point 4), so they never make the file differ."""
    _installed(rig, {"service_name": "Order tracking", "govuk_identity": True})
    rig.responses["show"] = [(0, _shown("Admin › Themes", {"service_name": "Order tracking"}))]
    assert rig("status") == 0
    assert "not in force" not in capsys.readouterr().out


@pytest.mark.parametrize("answer", [(1, "the Conduit is not running"), (0, "not json"), (0, "")])
def test_status_is_unchanged_when_the_conduit_cannot_say(
    rig: Rig, capsys: pytest.CaptureFixture[str], answer: tuple[int, str]
) -> None:
    _installed(rig, {"service_name": "Supplier deliveries"})
    rig.responses["show"] = [answer]
    assert rig("status") == 0
    out = capsys.readouterr().out
    assert "api: running, healthy" in out and "not in force" not in out


def test_status_does_not_ask_a_conduit_that_is_not_running(rig: Rig) -> None:
    _installed(rig, {"service_name": "Supplier deliveries"})
    rig.ps_output = _ps(("api", "exited", ""))
    assert rig("status") == 1
    assert not [c for c in rig.captured if "services.api.appearance_admin" in c]


def test_the_appearance_verb_runs_the_conduits_own_code(
    rig: Rig, capsys: pytest.CaptureFixture[str]
) -> None:
    _installed(rig, {})
    rig.responses["show"] = [(0, "osprey.yaml's appearance is in force.\n")]
    assert rig("appearance", "show") == 0
    assert "osprey.yaml's appearance is in force." in capsys.readouterr().out
    assert rig("appearance", "reset") == 0
    reset = rig.runner.calls[-1].argv
    assert reset[reset.index("services.api.appearance_admin") + 1 :][:2] == ["reset", "--by"]
    assert reset[reset.index("exec"):][:3] == ["exec", "-T", "api"]
