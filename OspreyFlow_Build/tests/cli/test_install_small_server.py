"""`ospreyflow install --mode small --config install.yaml`, run on a server of your own with a
`server:` section and no `--cloud` (`06_DECISIONS.md` ADR-114 Amendment 33 decision 1, unit 4).

Driven through `ospreyflow.main.main` with the fakes of `conftest.py`: a runner that records each
step, and probes standing in for the machine (each of which can be told to refuse, rule 15).

What a mistake would do, and the case that catches it:
- the self-contained Small still refused as it was before this amendment, or installed as Lite —
  `test_small_on_a_server_with_its_own_certificate_installs_without_cloud`;
- a refusal that names only the two ways that existed before (`--cloud`, the first boot's managed
  services) — `test_small_with_no_server_cloud_or_external_is_refused_naming_all_three`;
- `server:` beside `--cloud` built in the cloud anyway —
  `test_server_and_the_cloud_flag_together_are_refused`;
- the install going ahead past a refused certificate or a machine that cannot run it —
  `test_a_refused_certificate_stops_the_install_before_anything_runs`;
- the answers' `demo_packs` accepted and silently not loaded (as found on the first server, 4
  November 2026), or loaded before the first administrator who becomes their Author exists —
  `test_the_chosen_demo_packs_load_after_the_first_administrator_exists`.
"""

from __future__ import annotations

from pathlib import Path

import pytest
import yaml

from .conftest import Rig

SERVER_ANSWERS = {
    "mode": "small",
    "server": {
        "address": "https://osprey.example.internal",
        "certificate": "/etc/ospreyflow/tls/osprey.crt",
        "key": "/etc/ospreyflow/tls/osprey.key",
        "ca": "/etc/ospreyflow/tls/org-root.pem",
        "ingest": "/srv/ospreyflow/ingest",
    },
    "admin_email": "ops@example.internal",
    "components": {"dashboards": False},
}


def _answers(tmp_path: Path, answers: dict[str, object] = SERVER_ANSWERS) -> Path:
    path = tmp_path / "install.yaml"
    path.write_text(yaml.safe_dump(answers), encoding="utf-8")
    return path


def test_small_on_a_server_with_its_own_certificate_installs_without_cloud(
    rig: Rig, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    answers = _answers(tmp_path)
    assert rig("install", "--mode", "small", "--config", str(answers), "--force") == 0
    config = rig.config()
    assert config["profile"] == "small"
    assert "external" not in config
    network = config["network"]
    assert isinstance(network, dict)
    assert network["public_origin"] == "https://osprey.example.internal"
    assert network["tls"] == {
        "certificate": "/etc/ospreyflow/tls/osprey.crt",
        "key": "/etc/ospreyflow/tls/osprey.key",
        "ca": "/etc/ospreyflow/tls/org-root.pem",
    }
    # The server's own checks ran — the certificate among them — not Lite's nor the cloud's.
    asked = rig.probes.asked
    assert ("certificate", "/etc/ospreyflow/tls/osprey.crt") in asked
    assert ("port-everywhere", 443) in asked
    python = str(rig.product / ".venv" / "bin" / "python")
    apply, identity, admin = rig.runner.argvs()
    assert apply == [python, "-m", "harness.apply", "--build", "--progress"]  # no demo accounts on a server
    assert identity == [python, "-m", "harness.register_sign_in", "--profile", "small",
                        "--no-demo-accounts"]  # fmt: skip
    assert admin[:3] == [python, "-m", "harness.first_admin"]
    assert admin[admin.index("--email") + 1] == "ops@example.internal"
    assert "--code-file" not in admin  # the code is printed once on this terminal
    out = capsys.readouterr().out
    assert "https://osprey.example.internal" in out
    # What the organisation's DNS must point at this server (dashboards off: two names).
    assert "osprey.example.internal, id.osprey.example.internal" in out
    assert "bi.osprey.example.internal" not in out
    assert not any("tofu" in argv for argv in rig.runner.argvs())


def test_small_with_no_server_cloud_or_external_is_refused_naming_all_three(
    rig: Rig, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    answers = _answers(tmp_path, {"mode": "small"})
    assert rig("install", "--mode", "small", "--config", str(answers), "--yes") == 1
    said = capsys.readouterr().err
    assert "server:" in said and "--cloud aws" in said and "external:" in said
    assert "first boot" in said
    assert rig.runner.calls == []


def test_server_and_the_cloud_flag_together_are_refused(
    rig: Rig, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    answers = _answers(tmp_path)
    assert rig("install", "--mode", "small", "--config", str(answers), "--cloud", "aws") == 1
    said = capsys.readouterr().err
    assert "--cloud" in said and "server:" in said and "not both" in said
    assert rig.runner.calls == []


def test_a_refused_certificate_stops_the_install_before_anything_runs(
    rig: Rig, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    rig.probes.certificate_says = (1, "refused: the key does not match the certificate\n")
    answers = _answers(tmp_path)
    before = (rig.product / "osprey.yaml").read_text(encoding="utf-8")
    assert rig("install", "--mode", "small", "--config", str(answers), "--force") == 1
    out = capsys.readouterr().out
    assert "✘" in out and "does not match" in out and "Nothing was installed" in out
    assert rig.runner.calls == []
    assert (rig.product / "osprey.yaml").read_text(encoding="utf-8") == before


def test_the_chosen_demo_packs_load_after_the_first_administrator_exists(
    rig: Rig, tmp_path: Path
) -> None:
    """The answers' `demo_packs` load as Lite's do, each into its own case, once the stack is up
    and the first administrator — the case's Author on a deployment with no demo accounts — is
    made. Before 4 November 2026 the server install never read them, and said nothing."""
    answers = _answers(tmp_path, {**SERVER_ANSWERS, "demo_packs": ["operation-ledger", "hmp"]})
    assert rig("install", "--mode", "small", "--config", str(answers), "--force") == 0
    names = [" ".join(argv) for argv in rig.runner.argvs()]
    seeds = [c.argv[c.argv.index("scripts.seed_internal") + 1] for c in
             rig.runner.with_word("scripts.seed_internal")]  # fmt: skip
    assert seeds == ["ledger", "hmp"]
    first_seed = names.index(next(n for n in names if "seed_internal" in n))
    assert first_seed > names.index(next(n for n in names if "harness.first_admin" in n))


# ---- ADR-114 Amendment 33 drop 2: memory measured once (unit 5), organisation sign-in (unit 7) -----


def test_memory_auto_is_measured_once_and_written_to_osprey_yaml(
    rig: Rig, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """Decision 6: `server.memory_gib: auto` takes what Docker reports, once, at install, and writes
    the number to `resources.memory_gib`, so the render reads a number and never the machine."""
    rig.probes.info = {**(rig.probes.info or {}), "MemTotal": 68_719_476_736}  # 64 GiB
    server = {**SERVER_ANSWERS["server"], "memory_gib": "auto"}  # type: ignore[dict-item]
    answers = _answers(tmp_path, {**SERVER_ANSWERS, "server": server})
    assert rig("install", "--mode", "small", "--config", str(answers), "--force") == 0
    assert rig.config()["resources"] == {"memory_gib": 64}
    assert "64 GiB" in capsys.readouterr().out
    # A number given is written as it is, and Docker is not asked.
    rig.probes.info = {**(rig.probes.info or {}), "MemTotal": 1}
    given = _answers(tmp_path, {**SERVER_ANSWERS,
                                "server": {**SERVER_ANSWERS["server"], "memory_gib": 48}})  # type: ignore[dict-item]  # fmt: skip
    assert rig("install", "--mode", "small", "--config", str(given), "--force") == 1  # memory floor
    rig.probes.info = {**(rig.probes.info or {}), "MemTotal": 34_000_000_000}
    assert rig("install", "--mode", "small", "--config", str(given), "--force") == 0
    assert rig.config()["resources"] == {"memory_gib": 48}


def test_organisation_sign_in_install_prints_what_the_organisation_registers(
    rig: Rig, tmp_path: Path, capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    """Decision 4: the provider reaches `osprey.yaml` by name and address; the install stops at the
    doctor without its secret in the terminal, and with it prints the two addresses to register."""
    organisation = {"alias": "org", "label": "Example Organisation account",
                    "issuer": "https://login.example.internal/realms/org", "client_id": "osprey"}  # fmt: skip
    answers = _answers(tmp_path, {**SERVER_ANSWERS, "sign_in": {"organisation": organisation}})
    monkeypatch.delenv("OSPREY_ORG_SIGN_IN_SECRET", raising=False)
    assert rig("install", "--mode", "small", "--config", str(answers), "--force") == 1
    assert "OSPREY_ORG_SIGN_IN_SECRET" in capsys.readouterr().out
    assert rig.runner.argvs() == []
    monkeypatch.setenv("OSPREY_ORG_SIGN_IN_SECRET", "a-test-value")
    assert rig("install", "--mode", "small", "--config", str(answers), "--force") == 0
    governance = rig.config()["governance"]
    assert governance["organisation_sign_in"] == "org"  # type: ignore[index]
    assert governance["organisation_provider"]["issuer"] == organisation["issuer"]  # type: ignore[index]
    out = capsys.readouterr().out
    endpoint = "https://id.osprey.example.internal/realms/osprey/broker/org/endpoint"
    assert endpoint in out and f"{endpoint}/logout_response" in out
    assert "a-test-value" not in out


def test_an_install_that_joins_by_email_warns_at_the_doctor_and_again_at_the_end(
    rig: Rig, tmp_path: Path, capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    """ADR-114 Amendment 33, "Step 33": the setting reaches `osprey.yaml`, and the install says the
    takeover risk twice — among the doctor's checks, and after the addresses to register."""
    organisation = {"alias": "org", "label": "Example Organisation account",
                    "issuer": "https://login.example.internal/realms/org", "client_id": "osprey",
                    "trust_email": True}  # fmt: skip
    answers = _answers(tmp_path, {**SERVER_ANSWERS, "sign_in": {"organisation": organisation}})
    monkeypatch.setenv("OSPREY_ORG_SIGN_IN_SECRET", "a-test-value")
    assert rig("install", "--mode", "small", "--config", str(answers), "--force") == 0
    assert rig.config()["governance"]["organisation_provider"]["trust_email"] is True  # type: ignore[index]
    out = capsys.readouterr().out
    assert out.count("nOAuth") == 2, out
    assert out.rindex("nOAuth") > out.index("logout_response")
