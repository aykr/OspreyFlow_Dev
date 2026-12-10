"""Every command the installer prints for a named deployment runs as printed (item 1b of the 0.7.5
UX phase, defect 1; the owner's ruling R218).

An install with `--name sweep` ended "To build the map, run: ospreyflow map build <region> --unit
verify --name sweep", which the CLI's own parser refuses ("unrecognized arguments: --name sweep"):
`--name` belongs to the verb, before `map`'s action (`map add` has a `--name` of its own, the name
people see). `test_map_install.py` checked only the unnamed line, by its text.

So each case here takes the exact line the CLI prints, puts a real value in place of a
placeholder (`<region>` → `berkshire`), splits it as a shell would and hands it to the CLI's own
parser (`main._parser`), then asserts what it parses to: the verb, the action, and the deployment
the line names. A line that parses but would act on another deployment (no `--name` on a named
install) fails too.

What a mistake would do, and the case that catches it:
- the map line refused, or not naming the deployment, the unit or the region —
  `test_the_map_command_a_named_install_prints_parses_to_its_build`;
- the closing `status` and `open` lines likewise —
  `test_every_command_a_named_install_prints_parses_for_that_deployment`;
- the "already installed" refusal's `apply` and `start` —
  `test_the_already_installed_refusal_names_commands_that_parse`;
- the real-data refusal's `demo add`, which named no deployment —
  `test_the_real_data_refusal_names_a_demo_add_for_the_deployment_being_installed`;
- the Prison Intelligence pack's `apply` (its resolution check) —
  `test_the_pack_s_apply_command_names_the_deployment`.
"""

from __future__ import annotations

import argparse
import re
import shlex
from pathlib import Path
from types import SimpleNamespace

import pytest
import yaml
from ospreyflow import main as cli_main

from .test_named_deployments import Machine, machine  # noqa: F401

NAME = "sweep"
PLACEHOLDERS = {"<region>": "berkshire"}


def commands_in(text: str) -> list[str]:
    """Each `ospreyflow …` command in printed words, up to the punctuation that ends it."""
    return [m.strip() for m in re.findall(r"ospreyflow ([^,;`()\n]+?)(?=[,;`(]|\.(?:\s|$)|$)",
                                           text, flags=re.MULTILINE)]  # fmt: skip


def parsed(command: str) -> argparse.Namespace:
    for placeholder, value in PLACEHOLDERS.items():
        command = command.replace(placeholder, value)
    try:
        return cli_main._parser().parse_args(shlex.split(command))
    except SystemExit as refused:
        pytest.fail(f"the CLI's own parser refuses the printed command `ospreyflow {command}` "
                    f"(exit {refused.code})")  # fmt: skip


def packs(tmp_path: Path, *chosen: str) -> str:
    """An answers file choosing demo packs, as `install --config` reads it."""
    path = tmp_path / "answers.yaml"
    path.write_text(yaml.safe_dump({"mode": "lite", "demo_packs": list(chosen)}), encoding="utf-8")
    return str(path)


def names_the_deployment(command: str) -> None:
    args = parsed(command)
    assert getattr(args, "deployment_name", None) == NAME, (
        f"`ospreyflow {command}` parses, but acts on whichever deployment is the default, not "
        f"'{NAME}'"
    )


def test_the_map_command_a_named_install_prints_parses_to_its_build(
    machine: Machine,  # noqa: F811
    capsys: pytest.CaptureFixture[str],
    tmp_path: Path,
) -> None:
    assert machine.install(NAME, "--config", packs(tmp_path, "hmp")) == 0
    out = capsys.readouterr().out
    (line,) = [x for x in out.splitlines() if x.startswith("To build the map, run: ")]
    (command,) = commands_in(line)
    args = parsed(command)
    assert (args.verb, args.action, args.region) == ("map", "build", "berkshire")
    assert args.unit == "verify"
    assert args.deployment_name == NAME


def test_every_command_a_named_install_prints_parses_for_that_deployment(
    machine: Machine,  # noqa: F811
    capsys: pytest.CaptureFixture[str],
) -> None:
    assert machine.install(NAME) == 0
    out = capsys.readouterr().out
    commands = commands_in(out)
    verbs = {parsed(c).verb for c in commands}
    assert {"status", "open", "map"} <= verbs, commands  # the closing lines, all seen
    for command in commands:
        if command.endswith("--help lists the regions"):
            continue
        if command.startswith("map build --help"):
            parsed(command)  # a help line names no deployment, and needs none
            continue
        names_the_deployment(command)


def test_the_already_installed_refusal_names_commands_that_parse(
    machine: Machine,  # noqa: F811
    capsys: pytest.CaptureFixture[str],
) -> None:
    assert machine.install(NAME) == 0
    capsys.readouterr()
    assert machine.install(NAME, "--force") == 1
    commands = commands_in(capsys.readouterr().err)
    assert {parsed(c).verb for c in commands} == {"apply", "start"}, commands
    for command in commands:
        names_the_deployment(command)


def test_the_real_data_refusal_names_a_demo_add_for_the_deployment_being_installed(
    machine: Machine,  # noqa: F811
    capsys: pytest.CaptureFixture[str],
    tmp_path: Path,
) -> None:
    assert machine.install(NAME, "--config", packs(tmp_path, "enron")) == 1
    commands = commands_in(capsys.readouterr().err)
    adds = [c for c in commands if c.startswith("demo add")]
    assert adds, commands
    for command in adds:
        args = parsed(command)
        assert (args.verb, args.action, args.pack) == ("demo", "add", "enron")
        names_the_deployment(command)


def test_the_pack_s_apply_command_names_the_deployment() -> None:
    target = SimpleNamespace(name=NAME, named=True)
    ctx = SimpleNamespace(target=target, named_env=lambda: None, deployment=None, config_path=None)
    (command,) = commands_in(cli_main._pack_target(ctx)["apply_command"])  # type: ignore[arg-type]
    assert parsed(command).verb == "apply"
    names_the_deployment(command)
