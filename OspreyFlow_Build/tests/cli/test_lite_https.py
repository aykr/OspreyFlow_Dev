"""A Lite install answers over HTTPS with its own certificate authority, and says once what the
person must do to trust it (backlog B20; the owner's ruling of 1 December 2026; `harness.local_ca`).

* A Lite install, and a named one, are given an `https://` address on a `.localhost` name:
  `test_a_lite_install_answers_over_https`, `test_a_named_lite_install_answers_over_https`.
* After the install, the words name `pki/root.pem` in the deployment's folder and say plainly that
  the browser or system must trust it once, and print no secret (not the root's key, not
  `deployment.env`'s contents): `test_a_finished_lite_install_says_which_root_to_trust_once`. No
  such words where the deployment has no authority of its own:
  `test_no_trust_words_without_an_authority`.
* The port checked before a Lite install is the one it will publish (443), not the checkout's:
  `test_a_lite_install_checks_the_port_it_will_publish`.
* What `osprey.yaml` holds when it names no address is still the schema's own default:
  `test_an_unnamed_origin_is_the_schemas_default`.
* After a restore (R13, the owner's ruling of 2 December 2026: no backup carries the authority's
  key), the words say the deployment answers with its own install's authority and which root to
  trust once more; not on a dry run or a failed restore, and nothing without an authority:
  `test_a_restore_says_which_root_to_trust_once_more`,
  `test_no_trust_words_after_a_restore_without_an_authority`.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from .conftest import Rig


def _authority(deployment: Path) -> Path:
    """What `harness.apply` leaves in the deployment's folder on Lite over HTTPS (stood for here,
    with placeholder text: the apply is faked)."""
    pki = deployment / "pki"
    pki.mkdir(parents=True, exist_ok=True)
    (pki / "root.pem").write_text("placeholder root certificate\n", encoding="utf-8")
    (pki / "root-key.pem").write_text("placeholder SECRETKEYBYTES\n", encoding="utf-8")
    return pki / "root.pem"


def test_a_lite_install_answers_over_https(rig: Rig) -> None:
    assert rig("install", "--mode", "lite", "--yes", "--force") == 0
    network = rig.config()["network"]
    assert network == {"public_origin": "https://ospreyflow.localhost"}


def test_a_named_lite_install_answers_over_https() -> None:
    from ospreyflow import deployments

    assert deployments.default_address("alpha", 8090) == "https://alpha.localhost:8090"


def test_a_finished_lite_install_says_which_root_to_trust_once(
    rig: Rig, capsys: pytest.CaptureFixture[str]
) -> None:
    root = _authority(rig.deployment)
    (rig.deployment / "deployment.env").write_text("OSPREY_PASSWORD=hunter2hunter2\n", "utf-8")
    assert rig("install", "--mode", "lite", "--yes", "--force") == 0
    out = capsys.readouterr().out
    assert "https://ospreyflow.localhost" in out
    assert str(root) in out
    assert "trust" in out and "once" in out
    assert "holds no secret" in out
    assert "SECRETKEYBYTES" not in out and "hunter2" not in out
    assert str(root.parent / "root-key.pem") not in out


def test_no_trust_words_without_an_authority(rig: Rig, capsys: pytest.CaptureFixture[str]) -> None:
    assert rig("install", "--mode", "lite", "--yes", "--force") == 0
    assert "root.pem" not in capsys.readouterr().out


def test_an_unnamed_origin_is_the_schemas_default() -> None:
    from ospreyflow import home

    from schemas.deployment import DEFAULT_PUBLIC_ORIGIN

    assert home.UNNAMED_ORIGIN == DEFAULT_PUBLIC_ORIGIN


def test_a_lite_install_checks_the_port_it_will_publish(
    rig: Rig, capsys: pytest.CaptureFixture[str]
) -> None:
    """The checkout's `osprey.yaml` says plain HTTP on 80; the install writes HTTPS on 443, so 443
    is the port checked: busy 443 stops it, busy 80 does not."""
    rig.probes.busy_ports = {443}
    assert rig("install", "--mode", "lite", "--yes", "--force") == 1
    assert "Nothing was installed" in capsys.readouterr().out
    rig.probes.busy_ports = {80}
    assert rig("install", "--mode", "lite", "--yes", "--force") == 0


def test_a_restore_says_which_root_to_trust_once_more(
    rig: Rig, capsys: pytest.CaptureFixture[str]
) -> None:
    """R13 (the owner's ruling of 2 December 2026): no backup carries the authority's key, so the
    deployment a set is restored into answers with its own authority, made by its install, not the
    one the set was taken under; the restore says so, and which root to trust once more. Not on a
    dry run (no `--yes`), not where the restore failed, and nothing where there is no authority."""
    root = _authority(rig.deployment)
    rig.install_deployment()
    assert rig("restore", "/tmp/a-set") == 0
    assert "root.pem" not in capsys.readouterr().out
    assert rig("restore", "/tmp/a-set", "--yes") == 0
    out = capsys.readouterr().out
    assert "No backup carries this deployment's certificate authority key" in out
    assert str(root) in out and "trust" in out and "once" in out
    assert "SECRETKEYBYTES" not in out and str(root.parent / "root-key.pem") not in out
    rig.runner.fail["harness.restore"] = 1
    assert rig("restore", "/tmp/a-set", "--yes") == 1
    assert "root.pem" not in capsys.readouterr().out


def test_no_trust_words_after_a_restore_without_an_authority(
    rig: Rig, capsys: pytest.CaptureFixture[str]
) -> None:
    rig.install_deployment()
    assert rig("restore", "/tmp/a-set", "--yes") == 0
    assert "root.pem" not in capsys.readouterr().out
