"""The `cloud-platform` profile's proof-of-concept shape, `cloud_platform.shape: poc`
(`spec/06_DECISIONS.md` ADR-148 Amendment 5): one ArcadeDB and one ClickHouse whose Keeper runs
inside the server, no PodDisruptionBudgets, the Ingest root on a claim of its own, and the install
and decommission runbooks rendered for the deployment. The standard shape stays as P7 built it.

What a mistake would do, and the case that catches it (rule 12):
- a poc that still runs a Keeper StatefulSet, or a ClickHouse with no Keeper to reach (its
  Replicated database cannot start) — `test_the_clickhouse_server_runs_its_own_keeper`;
- uploads filling the disk the settings files and recipes live on —
  `test_the_ingest_root_is_on_a_claim_of_its_own`;
- a shape setting that changes the standard render — `test_the_standard_shape_is_the_default`;
- a production namespace in the poc shape, which would run one copy of each store and call it
  production — `test_the_poc_shape_is_refused_in_production`.
"""

from __future__ import annotations

import base64
import re
import tomllib
from pathlib import Path
from typing import Any

import pytest
import yaml
from harness.cloud_platform.runbooks import command_blocks
from harness.render import render
from pydantic import ValidationError
from tools.cp_policy_check import FIXTURES, _resolver

from schemas.deployment import OspreyConfig


def _config(name: str = "poc", **changes: Any) -> OspreyConfig:
    raw = yaml.safe_load((FIXTURES / f"{name}.yaml").read_text(encoding="utf-8"))
    for key, value in changes.items():
        raw[key] = {**raw.get(key, {}), **value} if isinstance(value, dict) else value
    return OspreyConfig.model_validate(raw)


def _artefacts(config: OspreyConfig) -> dict[str, str]:
    return render(config, resolver=_resolver).artefacts


def _values(config: OspreyConfig) -> dict[str, Any]:
    return yaml.safe_load(_artefacts(config)["values.yaml"])


@pytest.fixture(scope="module")
def poc() -> dict[str, Any]:
    return _values(_config())


def _by_name(values: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {w["name"]: w for w in values["workloads"]}


# ---- the setting ------------------------------------------------------------------------------


def test_the_standard_shape_is_the_default() -> None:
    """Naming the standard shape renders exactly what leaving it out does, so every P7 deployment
    is unchanged."""
    for name in ("development", "production"):
        raw = yaml.safe_load((FIXTURES / f"{name}.yaml").read_text(encoding="utf-8"))
        assert "shape" not in raw["cloud_platform"]
        named = _config(name, cloud_platform={**raw["cloud_platform"], "shape": "standard"})
        assert _artefacts(named) == _artefacts(_config(name))


def test_the_poc_shape_is_refused_in_production() -> None:
    raw = yaml.safe_load((FIXTURES / "poc.yaml").read_text(encoding="utf-8"))
    raw["cloud_platform"]["environment"] = "production"
    with pytest.raises(ValidationError, match="shape: poc is a development namespace's"):
        OspreyConfig.model_validate(raw)


def test_a_shape_the_profile_does_not_know_is_refused() -> None:
    raw = yaml.safe_load((FIXTURES / "poc.yaml").read_text(encoding="utf-8"))
    raw["cloud_platform"]["shape"] = "tiny"
    with pytest.raises(ValidationError):
        OspreyConfig.model_validate(raw)


# ---- the stores -------------------------------------------------------------------------------


def test_one_arcadedb_one_clickhouse_and_no_keeper_of_its_own(poc: dict[str, Any]) -> None:
    workloads = _by_name(poc)
    assert workloads["arcadedb"]["replicas"] == 1
    assert workloads["clickhouse"]["replicas"] == 1
    assert "clickhouse-keeper" not in workloads
    assert "keeper.xml" not in poc["files"]


def test_the_clickhouse_server_runs_its_own_keeper(poc: dict[str, Any]) -> None:
    """The cluster's ClickHouse holds a Replicated database, which needs a Keeper: in this shape
    the server runs one itself (`keeper_server` in its own configuration), a Raft of one, its log
    on the server's own claim, and the server's `zookeeper` is that Keeper."""
    config = poc["files"]["clickhouse.xml"]
    keeper = re.search(r"<keeper_server>(.*?)</keeper_server>", config, re.S)
    assert keeper, config
    assert "<tcp_port>9181</tcp_port>" in keeper.group(1)
    assert "<server_id>1</server_id>" in keeper.group(1)
    assert keeper.group(1).count("<server>") == 1
    claim = next(c for c in _by_name(poc)["clickhouse"]["claims"] if c["name"] == "data")
    for path in re.findall(r"<(?:log|snapshot)_storage_path>([^<]+)<", keeper.group(1)):
        assert path.startswith(claim["mountPath"] + "/"), path
    zookeeper = re.search(r"<zookeeper>(.*?)</zookeeper>", config, re.S)
    assert zookeeper and re.findall(r"<host>([^<]+)</host>", zookeeper.group(1)) == ["127.0.0.1"]
    assert "<port>9181</port>" in zookeeper.group(1)
    assert "clickhouse-keeper" not in config


def test_no_disruption_budgets(poc: dict[str, Any]) -> None:
    assert not [w["name"] for w in poc["workloads"] if "disruptionBudget" in w]


# ---- the Ingest root --------------------------------------------------------------------------


def test_the_ingest_root_is_on_a_claim_of_its_own(poc: dict[str, Any]) -> None:
    """ADR-148 Amendment 5: uploads and the drop folder on a disk of their own, so they cannot fill
    the one the settings files and the recipes are on; the other shared folders stay where P7 put
    them."""
    api = _by_name(poc)["api"]
    ingest = [s for s in api["shared"] if s["mountPath"].startswith("/var/lib/osprey/ingest")]
    assert ingest and all(s.get("claim") == "ingest" for s in ingest)
    # A folder on its claim, not the claim's root, which holds the file system's lost+found.
    assert all(s["subPath"].startswith("ingest") for s in ingest)
    others = [s for s in api["shared"] if s not in ingest]
    assert others and not [s for s in others if "claim" in s]
    claims = poc["storage"]["claims"]
    assert [c["name"] for c in claims] == ["ingest"]
    assert claims[0]["size"]
    # Only the shape adds it: the standard shape's values carry no claims of their own.
    assert "claims" not in _values(_config("development"))["storage"]


# ---- the runbooks -----------------------------------------------------------------------------


@pytest.fixture(scope="module")
def runbooks() -> dict[str, str]:
    artefacts = _artefacts(_config())
    return {name: artefacts[name] for name in ("INSTALL.md", "DECOMMISSION.md")}


def test_the_runbooks_are_rendered_for_the_poc_shape_alone() -> None:
    assert {"INSTALL.md", "DECOMMISSION.md"} <= set(_artefacts(_config()))
    assert not {"INSTALL.md", "DECOMMISSION.md"} & set(_artefacts(_config("development")))


def test_a_platform_block_is_left_to_the_platform() -> None:
    from harness.cloud_platform.runbooks import command_blocks

    text = "x\n```bash\necho everywhere\n```\n\n```bash platform\necho there\n```\n```sh\nno\n```\n"
    assert command_blocks(text, on_the_platform=True) == ["echo everywhere\n", "echo there\n"]
    assert command_blocks(text, on_the_platform=False) == ["echo everywhere\n"]


@pytest.mark.parametrize("on_the_platform", [True, False], ids=["platform", "rehearsal"])
def test_every_block_is_shell_that_parses_and_never_exits_the_shell(
    runbooks: dict[str, str], on_the_platform: bool, tmp_path: Any
) -> None:
    """Pasted into one shell by a person, or run as one script by the rehearsal: each parses, and
    none ends the person's shell (`exit`) on a failure; `false` stops a script run with `set -e`."""
    import subprocess

    from harness.cloud_platform.runbooks import command_blocks

    for name, text in runbooks.items():
        blocks = command_blocks(text, on_the_platform=on_the_platform)
        assert blocks, name
        script = tmp_path / f"{name}.sh"
        script.write_text("".join(blocks), encoding="utf-8")
        done = subprocess.run(["bash", "-n", str(script)], capture_output=True, text=True)
        assert done.returncode == 0, (name, done.stderr)
        assert not re.search(r"(^|[;&|{ ])exit\b", "".join(blocks), re.M), name


def test_the_rehearsal_reaches_no_aws_account_and_no_terraform(runbooks: dict[str, str]) -> None:
    """What the kind rehearsal runs never calls the AWS command line or Terraform: those are the
    platform's blocks, which it stands in for."""
    from harness.cloud_platform.runbooks import command_blocks

    for name, text in runbooks.items():
        rehearsed = "".join(command_blocks(text, on_the_platform=False))
        assert not re.search(r"(^|\s)(aws|tofu|terraform)\s", rehearsed, re.M), name
        assert (
            re.search(r"(^|\s)aws\s", "".join(command_blocks(text, on_the_platform=True)))
            or name == "INSTALL.md"
        )


def test_the_runbooks_carry_the_deployment_s_own_names(runbooks: dict[str, str]) -> None:
    for text in runbooks.values():
        assert "export NS=ospreyflow-poc " in text
    assert "123456789012.dkr.ecr.eu-west-2.amazonaws.com" in runbooks["INSTALL.md"]


def test_the_decommission_removes_every_claim_the_render_makes(
    poc: dict[str, Any], runbooks: dict[str, str]
) -> None:
    """`helm uninstall` keeps every claim. The runbook removes the StatefulSets' claims by the
    release's label (the StatefulSet controller gives each claim its selector's labels, the
    release's among them) and the kept claims by name; the decommission check (its last block)
    names anything still left, the disks among them."""
    text = runbooks["DECOMMISSION.md"]
    assert 'delete pvc -l app.kubernetes.io/instance="$RELEASE"' in text
    names = ["ospreyflow-shared", *(f"ospreyflow-{c['name']}" for c in poc["storage"]["claims"])]
    line = next(x for x in text.splitlines() if "delete pvc ospreyflow-shared" in x)
    assert all(n in line.split() for n in names), line
    last = command_blocks(text, on_the_platform=False)[-1]
    assert "-m harness.cloud_platform.decommission_check" in last
    assert (
        text.index("helm uninstall") < text.index("delete pvc") < text.index("decommission_check")
    )


_LATER = re.compile(r"^```bash later\n(.*?)^```\n", re.S | re.M)

#: What the runbooks read from the operator's shell and never set themselves: each named in the
#: runbook's own words as something to give (`STATE`, `DISKS`, ...), or bash's and the system's.
_GIVEN = {
    "BASH_VERSION", "TMPDIR", "OSPREY_CURL_OPTS", "STATE", "DISKS", "CLUSTER_ACCOUNT",
    "BACKUP_RETENTION_DAYS", "TF_MODULE", "BACKUPS",
}  # fmt: skip


def test_every_variable_a_runbook_reads_is_one_it_sets_or_asks_for(
    runbooks: dict[str, str],
) -> None:
    """R1's reading of P7b's decommission: `s3://$PREFIXbackups/` is read by bash as the variable
    `PREFIXbackups`, which is empty, so the last backup was named `s3://backups/...` and the
    bucket in steps 7 and 9 was `""`; the line after it repeated the same text, so its check could
    not fail. Every `$NAME` in either runbook, as bash reads the name (the longest run of word
    characters), is a variable the runbook sets, or one it asks the operator for; the text after
    a variable is fenced off by `${NAME}` where a word character follows."""
    for name, text in runbooks.items():
        blocks = "".join(command_blocks(text, on_the_platform=True) + _LATER.findall(text))
        set_here = set(re.findall(r"(?:^|[\s;(]|export )([A-Za-z_]\w*)=", blocks, re.M))
        set_here |= set(re.findall(r"\bfor ([A-Za-z_]\w*) in\b", blocks))
        set_here |= set(re.findall(r"\bread -r ([A-Za-z_]\w*)", blocks))
        read = set(re.findall(r"\$\{?([A-Za-z_]\w*)", text))
        assert read - set_here - _GIVEN == set(), name


def test_the_last_backup_is_named_in_the_backups_bucket(
    runbooks: dict[str, str], tmp_path: Any
) -> None:
    """The decommission's step 2, run under bash as written, with a `kubectl` that answers as a
    finished backup Job does: `LAST_BACKUP` names the set in `<prefix>backups`, the bucket the
    decommission keeps (rule 12: the line's own `case` check could not see the empty name)."""
    import subprocess
    import sys

    text = runbooks["DECOMMISSION.md"]
    step = text[text.index("## 2.") : text.index("## 3.")]
    (block,) = command_blocks(step, on_the_platform=False)
    stub = tmp_path / "kubectl"
    stub.write_text(
        "#!/bin/sh\n"
        'case "$*" in *"get cronjob"*) exit 1;; *"-o jsonpath={.status.succeeded}"*) echo 1;; esac\n'
    )
    stub.chmod(0o755)
    done = subprocess.run(
        ["bash", "-c", f'set -e\n{block}\necho "$LAST_BACKUP"'],
        capture_output=True,
        text=True,
        env={
            "PATH": f"{tmp_path}:/usr/bin:/bin",
            "NS": "ospreyflow-poc",
            "PREFIX": "ospreyflow-poc-1a2b3c4d-",
            "PY": sys.executable,
        },
    )
    assert done.returncode == 0, done.stderr
    assert re.fullmatch(
        r"s3://ospreyflow-poc-1a2b3c4d-backups/sets/\d{8}T\d{6}Z/",
        done.stdout.strip().splitlines()[-1],
    ), done.stdout


def test_the_entra_registrations_are_asked_for_before_the_deployment(
    runbooks: dict[str, str],
) -> None:
    """R1's reading of the install: step 6 said "Before step 5, the client's Entra administrator
    registers ...", read after step 5 by anyone running the blocks in order. The registrations,
    with the tenant and both application ids, are asked for in what the install needs, before its
    first block."""
    text = runbooks["INSTALL.md"]
    needs = text[text.index("**What it needs.**") : text.index("## 1.")]
    for named in (
        "00000000-1111-4222-8333-444444444444",
        "bbbbbbbb-cccc-4ddd-8eee-ffffffffffff",
        "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
    ):
        assert named in needs, named
    assert "Before step 5" not in text[text.index("## 5.") :]


def test_a_block_for_later_is_never_in_the_sequence(runbooks: dict[str, str], tmp_path: Any) -> None:
    """R1's reading: both runbooks say "run each block in order", yet the decommission's step 9
    (when the retention ends: the kept backups bucket emptied and deleted, its key scheduled for
    deletion) was a `bash platform` block in that order, so a platform team following it to the
    letter would destroy the retained last backup at the decommission itself; and the install's way
    back in (only when no administrator is left) stood in the sequence too. Each is fenced
    `bash later`: in neither sequence, still shell that parses, and the runbook says what the fence
    means before its first block."""
    import subprocess

    for name, marker in (
        ("DECOMMISSION.md", "aws kms schedule-key-deletion"),
        ("INSTALL.md", "rollout status deploy/api --timeout 10m"),
    ):
        text = runbooks[name]
        for on_the_platform in (True, False):
            for block in command_blocks(text, on_the_platform=on_the_platform):
                if marker not in block:
                    continue
                # The ADR-148 audit's ruling 3 (v0.5.2): the decommission's step 7 destroys the backups
                # in order only when the operator chose it, a block that refuses without the choice;
                # never by default, and the removal is inside that branch alone.
                assert name == "DECOMMISSION.md", name
                assert ': "${BACKUPS:?' in block and 'if [ "$BACKUPS" = destroy ]; then' in block
                branch = block.split('if [ "$BACKUPS" = destroy ]; then', 1)
                assert marker not in branch[0] and marker in branch[1], name
        held = [b for b in _LATER.findall(text) if marker in b]
        assert len(held) == 1, name
        script = tmp_path / "later.sh"
        script.write_text(held[0], encoding="utf-8")
        assert subprocess.run(["bash", "-n", str(script)]).returncode == 0, name
        assert text.index("`bash later`") < text.index("```bash"), name


def test_the_install_check_says_what_its_curl_options_are(runbooks: dict[str, str]) -> None:
    """Step 7's `OSPREY_CURL_OPTS` was named nowhere: a team whose ingress certificate is not
    publicly trusted had no way to know it is where curl's `--cacert` goes."""
    text = runbooks["INSTALL.md"]
    step = text[text.index("## 7.") :]
    prose = step[: step.index("```")]
    assert "OSPREY_CURL_OPTS" in prose and "--cacert" in prose


def test_the_install_says_how_the_ospreyflow_command_is_installed(runbooks: dict[str, str]) -> None:
    """R1 on kind, install block 2: "no ospreyflow command: put .venv/bin on PATH". `uv sync --frozen`
    makes `.venv` from the checkout's own project, and the command is another package (`cli/`, which
    `install.sh` installs with `uv tool install`), so `.venv/bin/ospreyflow` never exists and the
    runbook's own remedy could not work."""
    core = Path(__file__).resolve().parents[3] / "OspreyFlow_Core"
    root = tomllib.loads((core / "pyproject.toml").read_text())
    assert "ospreyflow" not in root.get("project", {}).get("scripts", {})  # the premise: not in .venv
    text = runbooks["INSTALL.md"]
    assert ".venv/bin/ospreyflow" not in text
    assert "put .venv/bin on PATH" not in text
    needs = text[text.index("**What it needs.**") : text.index("## 1.")]
    block = command_blocks(text, on_the_platform=False)[1]
    for words in (needs, block):
        assert "uv tool install ./cli" in words and "~/.local/bin" in words


def test_the_install_ends_with_what_only_the_real_tenant_can_show(runbooks: dict[str, str]) -> None:
    """R1 signed in through a stand-in for Entra ID (the owner's ruling, 13 November 2026): its tokens
    were minted beside it, so nothing about the client's own tenant was shown. The install ends with a
    section, marked as such, of what the platform team checks against the real tenant, each item named,
    and none of it in the sequence of blocks (it needs a person at a browser). Only the poc's
    optional seed (step 9, ADR-148 Amendment 14, `bash later`, outside the order) may follow it."""
    text = runbooks["INSTALL.md"]
    assert "## 8. Against the client's real tenant" in text
    section = text[text.index("## 8. Against the client's real tenant") :]
    after = section[3:].split("\n## ", 1)
    if len(after) == 2:
        assert after[1].startswith("9. Optional: spec 08's acceptance data"), after[1][:80]
        section = after[0]
    assert "```" not in section
    for item in ("requestedAccessTokenVersion", "AADSTS50105", "guest", "200 groups", "no role",
                 "OFFICIAL", "signing key"):
        assert item in section, item


def test_no_command_needs_more_than_a_namespace_s_rights(runbooks: dict[str, str]) -> None:
    """The client's team is the namespace's tenant: no block lists or changes anything cluster-wide
    (volumes, every kind there is), and the disks are read from the account, by the claims'
    namespace tag, in a block of the platform's (the self-review of P7b, point 2)."""
    for name, text in runbooks.items():
        # One logical line a command, continuations joined, wherever in the line it stands.
        everything = "".join(command_blocks(text, on_the_platform=True)).replace("\\\n", " ")
        everything = re.sub(r'echo "[^"]*"', "echo", everything)  # words said, not commands run
        assert not re.search(r"kubectl (get|delete) (pv|persistentvolume)s?\b", everything), name
        assert "--namespaced" not in everything, name
        kubectl = re.findall(
            r"(?<!-v )\bkubectl (?!api-resources|config|auth)([^\n|;)]*)", everything
        )
        assert kubectl, name
        for command in kubectl:
            assert '-n "$NS"' in command, (name, command)
        for command in re.findall(r"(?<!-v )\bhelm (?!version)([^\n|;)]*)", everything):
            assert '-n "$NS"' in command, (name, command)
        # Every AWS call names its region: without one, the profile's default answers, and an
        # empty answer from the wrong region reads as nothing there.
        for command in re.findall(r"\baws ([a-z0-9]+ [a-z-]+[^\n|;)]*)", everything):
            assert '--region "$REGION"' in command, (name, command)
    platform = "".join(command_blocks(runbooks["DECOMMISSION.md"], on_the_platform=True))
    rehearsal = "".join(command_blocks(runbooks["DECOMMISSION.md"], on_the_platform=False))
    assert "aws ec2 describe-volumes" in platform and "aws ec2" not in rehearsal


def test_the_install_signs_in_to_the_registry_and_pins_before_it_installs(
    runbooks: dict[str, str],
) -> None:
    """Between the push and the install: the registry's sign-in before the push (the platform's
    block), and a pinned render after it, so the values name ours by the digest the registry holds
    (decision 8), before `helm` reads them; then the check that the Conduit reads Entra ID's
    sign-in (P10 part 2: no sign-in service of ours, the first administrators named in the
    settings)."""
    text = runbooks["INSTALL.md"]
    order = [
        text.index('"$CONFIG" --allow-unpinned\n```'),
        text.index("aws ecr get-login-password"),
        text.index("ospreyflow images push"),
        text.index('-m harness.render --config "$CONFIG"\n```\n\n## 5'),
        text.index("helm upgrade --install"),
        text.index("printenv OSPREY_IDENTITY_PROVIDER"),
    ]
    assert order == sorted(order), order
    assert "aws ecr get-login-password" in "".join(command_blocks(text, on_the_platform=True))
    assert "aws ecr" not in "".join(command_blocks(text, on_the_platform=False))


def test_the_install_runbook_signs_in_with_entra_and_runs_no_realm_step(
    runbooks: dict[str, str],
) -> None:
    """P7b's install runbook, step 6, on Entra ID (ADR-148 Amendment 8; the orchestrator's ruling):
    the client's app registrations and the first administrators the settings name, a check that
    the Conduit reads Entra's settings, and nothing of the realm (no identity module, no
    Keycloak)."""
    text = runbooks["INSTALL.md"]
    step = text[text.index("## 6.") : text.index("## 7.")]
    # The two registrations are asked for before step 5, in what the install needs (R1;
    # `test_the_entra_registrations_are_asked_for_before_the_deployment`).
    named = (
        "00000000-1111-4222-8333-444444444444",  # the tenant
        "50000000-0000-4000-8000-000000000001",  # the first administrator
    )
    assert [n for n in named if n not in step] == []
    assert "printenv OSPREY_IDENTITY_PROVIDER" in step
    assert "keycloak" not in text.lower() and "cloud_platform.identity" not in text


def test_the_install_runbook_says_how_to_recover_when_no_administrator_is_left(
    runbooks: dict[str, str],
) -> None:
    """The orchestrator's review of P10 part 2, item 4(c): an administrator locked out of Admin is
    recovered by naming a person in `first_administrators`, rendering again and restarting the
    Conduit, which gives each one named Admin at start when nobody can manage people (the second
    review's amended ruling; `seed_first_administrators`; its live case,
    `test_when_nobody_can_manage_people_the_named_first_administrators_get_admin_again`)."""
    text = runbooks["INSTALL.md"]
    step = text[text.index("## 6.") : text.index("## 7.")]
    recovery = step[step.index("If no administrator is left") :]
    assert "cloud_platform.claims.first_administrators" in recovery
    assert "only when nobody can manage people" in " ".join(recovery.split())
    assert "grant_first_administrator" in recovery
    # R1: the list is in the ConfigMap, so a render and a restart alone read the old list; the
    # recovery renders pinned, installs the values, then waits for the Conduit.
    (block,) = _LATER.findall(recovery)  # in no sequence: only when no administrator is left
    lines = block.splitlines()
    assert [i for i, x in enumerate(lines) if "harness.render" in x] == [0], block
    assert "--allow-unpinned" not in block
    assert lines[1].startswith('helm upgrade --install "$RELEASE" "$CHART" -n "$NS" -f "$FOLDER/values.yaml"')
    assert 'kubectl -n "$NS" rollout status deploy/api' in lines[-1]
    assert "(step 4)" in recovery


# ---- CPU limits (the orchestrator's D2c finding on LimitRanges) --------------------------------


def _cpu(quantity: str) -> float:
    return float(quantity[:-1]) / 1000 if quantity.endswith("m") else float(quantity)


def test_every_poc_container_names_a_cpu_limit_at_or_above_its_request(poc: dict[str, Any]) -> None:
    """A LimitRange's default CPU limit is given to exactly the containers that name none, and a
    ResourceQuota on `limits.cpu` refuses a pod with none; so in the poc shape, which goes onto the
    client's namespace before their team has said which they set, each container names its own."""
    for pod in [*poc["workloads"], *poc["jobs"]]:
        for container in [pod, *pod.get("initContainers", [])]:
            resources = container["resources"]
            assert "cpu" in resources["limits"], container["name"]
            assert _cpu(resources["limits"]["cpu"]) >= _cpu(resources["requests"]["cpu"])


def test_the_standard_shape_names_no_cpu_limit() -> None:
    values = _values(_config("development"))
    for pod in [*values["workloads"], *values["jobs"]]:
        for container in [pod, *pod.get("initContainers", [])]:
            assert "cpu" not in container["resources"]["limits"], container["name"]


def test_a_cpu_limit_below_its_request_is_refused_in_words(monkeypatch: pytest.MonkeyPatch) -> None:
    import harness.cloud_platform as cp
    from harness.cloud_platform import CloudPlatformNotRenderable
    from harness.cloud_platform.settings import load_profile

    profile = load_profile()
    low = profile.model_copy(
        update={"poc": profile.poc.model_copy(update={"cpu_limits": {"default": "50m"}})}
    )
    monkeypatch.setattr(cp, "load_profile", lambda: low)
    with pytest.raises(CloudPlatformNotRenderable, match="CPU limit 50m is below its request"):
        _artefacts(_config())


def test_a_poc_that_does_not_search_with_opensearch_makes_no_domain() -> None:
    """The owner's ruling of 13 November 2026 (v0.5.2) gives the poc shape its OpenSearch domain
    (`test_cloud_platform_opensearch.py`); one that searches with PostgreSQL's own still makes none,
    and no pod reads the domain's address (it supersedes Amendment 5's "the poc makes none")."""
    plain = _artefacts(_config(components={"search": "postgres-fulltext"}))
    assert "terraform/opensearch.tf" not in plain
    assert not [n for n, t in plain.items() if n.startswith("terraform/") and "opensearch" in t]
    assert "OPENSEARCH_URL" not in plain["values.yaml"]
    assert "terraform/opensearch.tf" in _artefacts(_config())


def test_the_lock_names_only_the_images_a_poc_pod_runs() -> None:
    """The self-review of P7b, point 11: the poc shape runs no Keeper of its own, so its lock names
    none (and a pinned render need not resolve one); the standard shape's still does."""
    lock = yaml.safe_load(_artefacts(_config())["versions.lock"])
    services = {entry["service"] for entry in lock["images"]}
    assert "clickhouse-keeper" not in services and "clickhouse" in services
    standard = yaml.safe_load(_artefacts(_config("development"))["versions.lock"])
    assert "clickhouse-keeper" in {entry["service"] for entry in standard["images"]}


def test_the_standard_shape_leaves_the_configuration_s_copy_as_it_was() -> None:
    """The orchestrator's review: the values carry the deployment's own configuration, whose
    ConfigMap's checksum restarts every pod when it changes. A P7 deployment upgraded to this
    release must not restart for a setting it never wrote, so the default shape is left out of
    the copy; a poc deployment's copy names its shape."""
    for name in ("development", "production"):
        copy_ = yaml.safe_load(_values(_config(name))["files"]["osprey.yaml"])
        assert "shape" not in copy_["cloud_platform"], name
    assert (
        yaml.safe_load(_values(_config())["files"]["osprey.yaml"])["cloud_platform"]["shape"]
        == "poc"
    )


def test_the_install_checks_the_certificate_secret_the_settings_name() -> None:
    """R1's reading: `cloud_platform.tls_secret` names a Secret the platform's team makes, and step
    2 checked every other Secret the deployment reads but that one, so a missing certificate first
    showed at step 7 as curl's TLS error. Named, it is checked with the rest; not named, the
    platform's wildcard is used and nothing is checked."""
    poc = yaml.safe_load((FIXTURES / "poc.yaml").read_text(encoding="utf-8"))
    poc["cloud_platform"]["tls_secret"] = "ospreyflow-poc-certificate"
    named = render(OspreyConfig.model_validate(poc), resolver=_resolver).artefacts["INSTALL.md"]
    step = named[named.index("## 2.") : named.index("## 3.")]
    (check,) = [b for b in command_blocks(step, on_the_platform=False) if "get secret" in b]
    assert "ospreyflow-poc-certificate" in check.splitlines()[0]
    unnamed = _artefacts(_config())["INSTALL.md"]
    assert "certificate" not in unnamed[unnamed.index("## 2.") : unnamed.index("## 3.")]


# ---- the values, pinned (install step 4) ------------------------------------------------------

_OURS = "ghcr.io/ospreyflow/"
_REGISTRY = "123456789012.dkr.ecr.eu-west-2.amazonaws.com/"


def _registry_only(ref: str) -> str | None:
    """As a release's build machine finds them at install step 4: ours are in the namespace's registry
    (step 3 pushed them) and not at ghcr.io for an unpublished head, nor where ghcr.io is out of reach."""
    return None if ref.startswith(_OURS) else _resolver(ref)


def test_the_pinned_render_needs_ours_only_in_the_namespace_s_registry() -> None:
    """R1 on kind, install block 8: the pinned render refused ghcr.io/ospreyflow/*'s digests, which it
    asked for before taking each of ours from the registry's copy instead. Every test's resolver
    answered any reference, so none could see it (rule 15: the fake refuses what the real one does)."""
    artefacts = render(_config(), resolver=_registry_only).artefacts
    values = yaml.safe_load(artefacts["values.yaml"])
    images = {w["name"]: w["image"] for w in values["workloads"]}
    lock = {e["service"]: e for e in yaml.safe_load(artefacts["versions.lock"])["images"]}
    for name in ("api", "workspace", "worker"):
        reference, digest = images[name].split("@")
        assert reference.startswith(_REGISTRY + "ospreyflow/"), images[name]
        assert digest == _resolver(reference), images[name]
        # The lock names the image whose digest it records: the registry's copy, as the values pin.
        assert lock[name]["repository"] == reference.rsplit(":", 1)[0], lock[name]
        assert lock[name]["digest"] == digest


def test_the_pinned_render_before_the_push_names_the_registry_s_copies() -> None:
    """Before step 3's push the registry holds none of ours: refused, naming the copies it lacks."""
    from harness.render import UnpinnedImagesError

    with pytest.raises(UnpinnedImagesError) as refused:
        render(_config(), resolver=lambda ref: None if "/ospreyflow/" in ref else _resolver(ref))
    assert _REGISTRY + "ospreyflow/api:" in str(refused.value)
    assert _OURS not in str(refused.value)


def test_the_decommission_removes_a_restore_s_jobs_before_the_claims(runbooks: dict[str, str]) -> None:
    """R1 on kind, finding 12: step 4 waited ten minutes and failed on `databases-arcadedb-0`. A restore's
    Jobs are applied from `helm template`, not installed, so `helm uninstall` leaves them, and their
    finished pods still name the claims, which Kubernetes then keeps (`kubernetes.io/pvc-protection`).
    Step 3 removes the release's Jobs and waits for their pods to go, before step 4 removes a claim."""
    text = runbooks["DECOMMISSION.md"]
    blocks = command_blocks(text, on_the_platform=False)
    jobs = next(i for i, b in enumerate(blocks) if "delete job" in b)
    claims = next(i for i, b in enumerate(blocks) if "delete pvc" in b)
    assert jobs < claims
    line = next(x for x in blocks[jobs].splitlines() if "delete job" in x)
    assert '-l app.kubernetes.io/instance="$RELEASE"' in line
    assert "--cascade=foreground" in line and "--wait" in line  # their pods gone, not only the Jobs
    step3 = text[text.index("## 3. The workloads") : text.index("## 4. The claims")]
    assert "pvc-protection" in step3 or "keeps a claim" in step3


def test_every_workload_that_serves_a_port_says_when_it_is_ready(poc: dict[str, Any]) -> None:
    """R1 on kind, finding 14: the Conduit and the Glass had no readiness probe (no compose healthcheck to
    translate), so a pod was ready the moment its container started: every `rollout status` and the
    install's `helm --wait` passed before either listened, and after a restore the door answered 503."""
    unready = [w["name"] for w in poc["workloads"] if w.get("ports") and not w.get("probe")]
    assert unready == []
    by_name = _by_name(poc)
    assert "127.0.0.1:8000/healthz" in " ".join(by_name["api"]["probe"]["exec"])
    assert "127.0.0.1:8080/" in " ".join(by_name["workspace"]["probe"]["exec"])



def test_the_install_says_how_many_connections_the_managed_postgres_must_allow(
    runbooks: dict[str, str],
) -> None:
    """R1 on kind, finding 15, and the owner's decisions of 13 November 2026: the managed PostgreSQL
    allows 1000, set in its parameter group, which covers the least it must allow with Superset and
    the report sync rendered (v0.5.2) and an upgrade in progress. The figures are counted here a
    second time on purpose, from the clients' own numbers, so dropping a term from runbooks.py's
    floor (Superset's, or the upgrade's) is red; the Conduit's are ADR-114 Amendment 43's, taken
    from `harness.profiles` where they are."""
    import importlib

    from harness.cloud_platform import runbooks as rb

    profiles = importlib.import_module("harness.profiles")
    for name in ("CONDUIT_POOL_CEILING", "RUNNING_LOADS_ALLOWED", "GATEWAY_POOL_MAX", "OPERATOR_RESERVE"):
        if hasattr(profiles, name):
            assert getattr(rb, name) == getattr(profiles, name), name
    # Superset's own worker count, as its entrypoint starts it.
    entrypoint = (Path(rb.__file__).parents[2] / "deploy/superset/osprey_entrypoint.py").read_text()
    assert f'"--workers", "{rb.SUPERSET_WORKERS}"' in entrypoint
    def least(superset: int, report_sync: int) -> int:
        conduits = 3 * (220 + 20)  # an update's old and new Conduit, and the worker's stores
        superset_copy = 2 * (5 + 10) + 8  # two gunicorn workers at SQLAlchemy's 5 + 10; 8 mart queries
        upgrade = 2  # every Deployment's old and new copies side by side during an upgrade
        return conduits + 10 + 20 + upgrade * (superset * superset_copy + report_sync * 4)

    from harness.cloud_platform import DEVELOPMENT_REPLICAS
    from harness.cluster import REPLICAS

    # The render's own copies (the owner, 13 Nov: one of each on poc; production's two).
    assert (DEVELOPMENT_REPLICAS["superset"], DEVELOPMENT_REPLICAS["report-sync"]) == (1, 1)
    assert least(1, 1) == 834 and least(2, 2) == 918
    assert rb.least_for(False) == least(1, 1)
    assert rb.least_for(True) == least(REPLICAS["superset"], REPLICAS["report-sync"])
    assert rb.POSTGRES_MAX_CONNECTIONS == 1000  # the owner's figure (13 November 2026)
    assert rb.POSTGRES_MAX_CONNECTIONS >= max(rb.least_for(False), rb.least_for(True))
    needs = runbooks["INSTALL.md"]
    needs = needs[needs.index("**What it needs.**") : needs.index("## 1.")]
    assert "`max_connections` of 1000" in needs
    assert "least it must allow in this\nshape is 834" in needs and "166 to spare" in needs
    assert "(918)" in needs and "more room" in needs
    assert "Amendment 43" in needs and "db.t4g.large" in needs
    # The client's environments repository: the UK public sector client's cloud-platform-terraform-rds-instance module.
    assert (
        'db_parameter = [{ name = "max_connections", value = "1000", '
        'apply_method = "pending-reboot" }]'
    ) in needs
    assert "at creation" in needs and "reboot" in needs


@pytest.mark.parametrize("fixture", ["poc", "development", "production"])
def test_the_rendered_rds_sets_max_connections_to_1000_in_its_parameter_group(fixture: str) -> None:
    """The parameter group in our Terraform, attached to the instance, family postgres16:
    max_connections is static in PostgreSQL, so pending-reboot; the class every shape's."""
    files = _artefacts(_config(fixture))
    terraform = "\n".join(t for n, t in files.items() if n.startswith("terraform/"))
    group = re.search(r'resource "aws_db_parameter_group" "postgres" \{(.*?)\n\}', terraform, re.S)
    assert group, "no aws_db_parameter_group"
    body = group.group(1)
    assert re.search(r'family\s*=\s*"postgres16"', body)
    parameter = re.search(r"parameter \{(.*?)\}", body, re.S)
    assert parameter
    assert re.search(r'name\s*=\s*"max_connections"', parameter.group(1))
    assert re.search(r'value\s*=\s*"1000"', parameter.group(1))
    assert re.search(r'apply_method\s*=\s*"pending-reboot"', parameter.group(1))
    instance = re.search(r'resource "aws_db_instance" "postgres" \{(.*?)\n\}', terraform, re.S)
    assert instance
    assert re.search(
        r"parameter_group_name\s*=\s*aws_db_parameter_group\.postgres\.name", instance.group(1)
    )
    assert re.search(r'instance_class\s*=\s*"db\.t4g\.large"', instance.group(1))


SUPERSET_APP = "cccccccc-dddd-4eee-8fff-000000000000"


def _reporting_on() -> OspreyConfig:
    raw = _config().model_dump(mode="json", exclude_none=True)
    raw["reporting"] = {"sync": True, "superset": True}
    raw["cloud_platform"]["claims"]["superset_client_id"] = SUPERSET_APP
    return OspreyConfig.model_validate(raw)


def test_with_reporting_on_the_install_says_what_entra_s_administrator_registers_and_where_secrets_go() -> None:
    """ADR-148 Amendments 9-11: Superset's registration (its redirect, its secret, the API's scope) and
    the API's Dashboard.Read app role, before step 2, whose Terraform asks for their secrets; the
    reports section after sign-in, its restart a later block; Power BI an option, not a step."""
    artefacts = _artefacts(_reporting_on())
    install = artefacts["INSTALL.md"]
    before = install[: install.index("## 1.")]
    bi = next(line for line in install.splitlines() if "/oauth-authorized/entra" in line)
    assert "https://bi." in bi
    assert SUPERSET_APP in before and "superset_oidc_client_secret" in before
    assert "`Dashboard.Read`" in before and "`report_sync_dashboards` is `[]`" in before
    reports = install[install.index("## 6a. Reports") : install.index("## 7. Check")]
    assert "Admin › Dashboards" in reports and "report_sync_dashboards" in reports
    assert "an option, not a step" in reports and "osprey_reports" in reports
    assert "`superset`" in reports and "`litellm`" in reports
    ordered = "\n".join(command_blocks(install, on_the_platform=True))
    assert "rollout restart deploy/report-sync" not in ordered  # a `bash later` block
    secrets = artefacts["terraform/secrets.tf"]
    for given in ("superset_oidc_client_secret", "report_sync_dashboards"):
        assert f'variable "{given}"' in secrets and f'random_password" "{given}"' not in secrets
    assert re.search(r"REPORT_SYNC_DASHBOARDS\s+= var\.report_sync_dashboards", secrets)


@pytest.mark.parametrize("id_uri", [None, "api://ospreyflow.client.example"], ids=["id-uri-default", "id-uri-set"])
@pytest.mark.parametrize("reporting", [True, False], ids=["reporting-on", "reporting-off"])
def test_the_install_says_how_an_orchestrator_is_granted_the_run_role(reporting: bool, id_uri: str | None) -> None:
    """ADR-148 Amendment 20: before step 1, with reporting or without, the client's Entra
    administrator is told to define `OspreyFlow.Run` on the API's registration and grant it to the
    orchestrator's own, which is the client's and not counted among the deployment's."""
    from principal_auth import RUN_APP_ROLE

    config = _reporting_on() if reporting else _config()
    if id_uri:
        raw = config.model_dump(mode="json", exclude_none=True)
        raw["cloud_platform"]["claims"]["api_id_uri"] = id_uri
        config = OspreyConfig.model_validate(raw)
    install = _artefacts(config)["INSTALL.md"]
    before = " ".join(install[: install.index("## 1.")].split())
    assert f"an app role `{RUN_APP_ROLE}` (allowed member types: Applications)" in before
    assert "application permission with admin consent" in before
    assert "not one of this deployment's counted registrations" in before
    claims = config.cloud_platform.claims  # type: ignore[union-attr]
    # the API's application ID URI, `api_id_uri` where one is set, never api://<id> by force
    scope = f"{id_uri or 'api://' + claims.api_client_id}/.default"
    assert f"`OSPREY_TOKEN_SCOPE` to `{scope}`" in before
    token_url = f"https://login.microsoftonline.com/{claims.tenant_id}/oauth2/v2.0/token"
    assert f"`OSPREY_TOKEN_URL` set to `{token_url}`" in before


def test_without_reporting_the_install_says_nothing_of_it() -> None:
    install = _artefacts(_config())["INSTALL.md"]
    assert "## 6a. Reports" not in install and "oauth-authorized" not in install
    assert "Dashboard.Read" not in install and "Power BI" not in install

