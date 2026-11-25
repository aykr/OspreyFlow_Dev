"""A test that calls the docker CLI skips at once, in words, where local stacks are off
(`tests/local_docker_guard.py`; CARRIES, 10 November 2026: Docker Desktop started on the owner's
Mac from a local run of `test_workspace_proxy.py`).

Each case runs an inner pytest session wired through this suite's own `conftest.py`, with the
switch in a lease dir of its own and a `PATH` whose only `docker` is a stand-in that records being
started. So the real docker CLI is never reachable from these tests, guarded or not, and "the
stand-in was started" is what an unguarded run looks like.
- At collection (`test_image_references.py`'s `docker info`), in a test, through `sh -c`, and in
  a child process: `test_a_docker_call_skips_in_words_and_starts_nothing`.
- Without the switch, nothing is changed: `test_without_the_switch_the_call_goes_through`.
- The shapes a docker call takes: `test_the_shapes_of_a_docker_call`.
"""

from __future__ import annotations

import os
import re
import secrets
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

import pytest

from tests import local_docker_guard
from tests.local_docker_guard import starts_docker

BUILD = Path(__file__).resolve().parents[1]

INNER = {
    "test_at_collection.py": (
        "import subprocess\n"
        "DAEMON = subprocess.run(['docker', 'info'], capture_output=True).returncode == 0\n"
        "def test_collected():\n"
        "    assert DAEMON\n"
    ),
    "test_in_a_test.py": (
        "import subprocess\n"
        "def test_builds():\n"
        "    subprocess.run(['docker', 'build', '-q', '.'], check=True)\n"
        "def test_through_a_shell():\n"
        "    subprocess.run(['sh', '-c', 'docker version'], check=True)\n"
    ),
    "test_in_a_child.py": (
        "import subprocess, sys\n"
        "def test_child():\n"
        "    done = subprocess.run(['make', '-v'], capture_output=True, text=True)\n"
        "    assert done.returncode == 0\n"
        "def test_a_python_child():\n"
        "    # The real shape: a child Python process (python -m harness.apply) shelling out.\n"
        '    code = \'import subprocess; print(subprocess.run(["docker", "info"]).returncode)\'\n'
        "    done = subprocess.run([sys.executable, '-c', code], capture_output=True, text=True)\n"
        "    assert done.stdout.strip() == '1' and 'refused: a server-only test' in done.stderr\n"
    ),
}


def _inner(tmp_path: Path, *, switch: bool) -> tuple[subprocess.CompletedProcess[str], Path]:
    lease = tmp_path / "lease"
    lease.mkdir()
    if switch:
        (lease / "no-local-stacks").touch()
    stand_in = tmp_path / "bin"
    stand_in.mkdir()
    ran = tmp_path / "docker-was-started"
    (stand_in / "docker").write_text(f'#!/bin/sh\necho "$@" >> {ran}\nexit 0\n', encoding="utf-8")
    (stand_in / "docker").chmod(0o755)
    suite = tmp_path / "suite"
    suite.mkdir()
    (suite / "conftest.py").write_text(
        "from tests.conftest import pytest_configure, pytest_plugins  # noqa: F401\n",
        encoding="utf-8",
    )
    for name, body in INNER.items():
        (suite / name).write_text(body, encoding="utf-8")
    env = {
        **os.environ,
        "OSPREY_LEASE_DIR": str(lease),
        "PATH": f"{stand_in}{os.pathsep}/usr/bin{os.pathsep}/bin",
        "PYTHONPATH": os.pathsep.join([str(BUILD), os.environ.get("PYTHONPATH", "")]),
    }
    done = subprocess.run(  # noqa: S603 - this interpreter, an inner pytest of our own
        [sys.executable, "-m", "pytest", "-p", "no:cacheprovider", "-rs", "-q", str(suite)],
        capture_output=True,
        text=True,
        env=env,
        cwd=tmp_path,
        timeout=120,
        check=False,
    )
    return done, ran


def test_a_docker_call_skips_in_words_and_starts_nothing(tmp_path: Path) -> None:
    done, ran = _inner(tmp_path, switch=True)
    out = done.stdout + done.stderr
    assert not ran.exists(), f"the docker stand-in was started: {ran.read_text()}\n{out}"
    assert "2 passed, 3 skipped" in out, out  # the child refused, and a call not docker's run
    said = [line for line in out.splitlines() if line.startswith("SKIPPED")]
    assert len(said) == 3 and all(
        "a server-only test: it calls the docker CLI" in x for x in said
    ), out
    assert "(docker build -q .)" in out and "(sh -c docker version)" in out, out  # the call, named
    assert "no-local-stacks" in out and "stack_lease.sh offline|live" in out, out


def test_without_the_switch_the_call_goes_through(tmp_path: Path) -> None:
    done, ran = _inner(tmp_path, switch=False)
    out = done.stdout + done.stderr
    assert ran.exists(), out
    assert "skipped" not in out, out
    # The stand-in answers 0 throughout; the Python child expects a refusal and so fails.
    assert "1 failed, 4 passed" in out, out


@pytest.mark.parametrize(
    ("args", "docker"),
    [
        (["docker", "build", "."], True),
        (["/usr/local/bin/docker", "info"], True),
        ("docker compose -p x down -v", True),
        (b"docker version", True),
        (["sh", "-c", "docker build -q ."], True),
        (["bash", "-c", "docker info"], True),
        ([Path("/usr/local/bin/docker"), "info"], True),
        (["env", "FOO=1", "docker", "info"], True),
        (["sudo", "-u", "ci", "docker", "ps"], True),
        (["timeout", "60", "docker", "build", "."], True),
        (["timeout", "-s", "KILL", "60", "env", "docker", "info"], True),
        (["bash", "-e", "-o", "pipefail", "-c", "set -e; docker info"], True),
        (["sh", "-lc", "cd x && docker build ."], True),
        ("DOCKER_BUILDKIT=1 docker build .", True),
        ("make x | docker load", True),
        (["env", "git", "status"], False),
        (["timeout", "5", "sleep", "1"], False),
        (["sh", "-c", "echo docker"], False),
        (["sudo", "-u", "docker", "id"], False),
        (["git", "status"], False),
        (["sh", "-c", "make test"], False),
        (["dockerd-rootless.sh"], False),
        ("", False),
        ([], False),
    ],
)
def test_the_shapes_of_a_docker_call(args: object, docker: bool) -> None:
    assert starts_docker(args) is docker


def test_the_switch_is_read_where_stack_lease_reads_it(tmp_path: Path) -> None:
    assert local_docker_guard.switch_path({"OSPREY_LEASE_DIR": str(tmp_path)}) == (
        tmp_path / "no-local-stacks"
    )
    assert local_docker_guard.switch_path({}) == Path.home() / ".ospreyflow" / "no-local-stacks"


def test_the_guard_puts_back_what_it_changed(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    (tmp_path / "no-local-stacks").touch()
    monkeypatch.setenv("OSPREY_LEASE_DIR", str(tmp_path))
    monkeypatch.setattr(local_docker_guard, "_installed", {})  # this session's own guard left alone
    popen, path = subprocess.Popen, os.environ["PATH"]
    try:
        local_docker_guard.install()
        shim_dir = Path(os.environ["PATH"].split(os.pathsep)[0])
        assert (shim_dir / "docker").is_file() and subprocess.Popen is not popen
        local_docker_guard.uninstall()
        assert not shim_dir.exists()
        assert os.environ["PATH"] == path and subprocess.Popen is popen
    finally:
        local_docker_guard.uninstall()
        subprocess.Popen, os.environ["PATH"] = popen, path  # type: ignore[misc]


# --- The one exempt command (the owner's ruling D234, 24 November 2026) -------------------------
#
# The Caddy test of PL7f (`tests/harness/test_page_addresses_caddy.py`) runs the proxy's own image
# once to validate every Caddyfile. Under the switch the guard refused that call too, so the real
# Caddy ran on no merge here. The owner exempted exactly that one command, matched on its whole
# shape as `subprocess.run` hands it to `Popen`, and nothing else: another image, a fourth mount, a
# mount that is not read-only, another network, no `--rm`, another test asking, another docker
# command in the same test, each stays refused. (Rule 15: the refusals are shown red with the
# exemption matched on the image alone, which is how they were first run.)

CADDY_TEST = "tests/harness/test_page_addresses_caddy.py"
ASKING = f"{CADDY_TEST}::test_the_real_caddy_loads_every_derived_case[x] (setup)"


def caddy_command(tmp: Path | str = "") -> list[str]:
    """The command as the Caddy test's `subprocess.run` hands it over (the same words)."""
    base = Path(tmp) if tmp else Path(tempfile.gettempdir()) / "pytest-of-someone" / "caddy0"
    return [
        "docker", "run", "--rm", "--network", "none",
        "-v", f"{base}/cases:/cases:ro",
        "-v", f"{base}/etc:/etc/caddy:ro",
        "-v", f"{base}/certs:/certs:ro",
        local_docker_guard.CADDY_IMAGE, "sh", "-c", local_docker_guard.CADDY_SCRIPT,
    ]  # fmt: skip


def _with(command: list[str], old: str, *new: str) -> list[str]:
    """`command` with the word `old` replaced by `new` (none: removed)."""
    at = command.index(old)
    return [*command[:at], *new, *command[at + 1 :]]


def _mount(command: list[str], which: str, value: str) -> list[str]:
    """`command` with the mount named `which` (cases, etc or certs) replaced by `value`."""
    target = {"cases": "/cases", "etc": "/etc/caddy", "certs": "/certs"}[which]
    at = next(i for i, word in enumerate(command) if word.endswith(f":{target}:ro"))
    return [*command[:at], value, *command[at + 1 :]]


def test_the_one_command_is_exempt_for_the_one_test() -> None:
    assert local_docker_guard.is_the_caddy_validation(caddy_command(), {}, ASKING)
    assert local_docker_guard.is_the_caddy_validation(
        caddy_command(), {"capture_output": True}, f"{CADDY_TEST}::test_x (call)"
    )


def _refused() -> list[tuple[str, list[str], dict[str, object], str]]:
    good = caddy_command()
    tmp = tempfile.gettempdir()
    image = local_docker_guard.CADDY_IMAGE
    sock = "/var/run/docker.sock"
    return [
        # A real fourth mount sits among the `-v` flags, before the image (`good[-4:]` is the
        # image, `sh`, `-c` and the script); after the image Docker would read it as the command.
        ("a fourth mount", [*good[:-4], "-v", f"{tmp}/x:/data:ro", *good[-4:]], {}, ASKING),
        (
            "a fourth mount, the docker socket",
            [*good[:-4], "-v", f"{sock}:/s:ro", *good[-4:]],
            {},
            ASKING,
        ),
        ("a mount that is writable", _mount(good, "cases", f"{tmp}/c/cases:/cases:rw"), {}, ASKING),
        ("a mount with no mode", _mount(good, "certs", f"{tmp}/c/certs:/certs"), {}, ASKING),
        (
            "the docker socket as a mount's source",
            _mount(good, "cases", f"{sock}:/cases:ro"),
            {},
            ASKING,
        ),
        (
            "a mount from the home folder",
            _mount(good, "etc", f"{Path.home()}:/etc/caddy:ro"),
            {},
            ASKING,
        ),
        (
            "a mount from a folder that climbs out",
            _mount(good, "etc", f"{tmp}/../etc:/etc/caddy:ro"),
            {},
            ASKING,
        ),
        (
            "a mount of a different target",
            _mount(good, "certs", f"{tmp}/c/certs:/other:ro"),
            {},
            ASKING,
        ),
        ("the network host", _with(good, "none", "host"), {}, ASKING),
        ("the network bridge", _with(good, "none", "bridge"), {}, ASKING),
        ("no network named", [*good[:3], *good[5:]], {}, ASKING),
        ("the network written as one word", [*good[:3], "--network=host", *good[5:]], {}, ASKING),
        ("no --rm", _with(good, "--rm"), {}, ASKING),
        (
            "another tag",
            _with(good, image, "caddy:2.11.3-alpine"),
            {},
            ASKING,
        ),
        ("the latest tag", _with(good, image, "caddy:latest"), {}, ASKING),
        ("another image", _with(good, image, "alpine"), {}, ASKING),
        ("a published port", _with(good, "--rm", "--rm", "-p", "80:80"), {}, ASKING),
        ("a privileged container", _with(good, "--rm", "--rm", "--privileged"), {}, ASKING),
        ("another script", [*good[:-1], "rm -rf /cases"], {}, ASKING),
        ("another program", [*good[:-3], "caddy", "validate", "--config", "/cases/x"], {}, ASKING),
        (
            "another docker command",
            ["docker", "image", "inspect", image],
            {},
            ASKING,
        ),
        (
            "the hash-password run",
            [
                "docker",
                "run",
                "--rm",
                "-i",
                image,
                "caddy",
                "hash-password",
            ],
            {},
            ASKING,
        ),
        ("docker by a full path", ["/usr/local/bin/docker", *good[1:]], {}, ASKING),
        ("a command string", " ".join(good), {}, ASKING),
        ("through a shell", ["sh", "-c", " ".join(good)], {}, ASKING),
        ("with a shell", good, {"shell": True}, ASKING),
        ("with an environment", good, {"env": {"DOCKER_HOST": "tcp://elsewhere:2375"}}, ASKING),
        ("with another executable", good, {"executable": "/bin/sh"}, ASKING),
        ("another test asking", good, {}, "tests/harness/test_other.py::test_x (call)"),
        ("a test of the same name elsewhere", good, {}, f"other/{CADDY_TEST}::test_x (call)"),
        ("a file that only starts with the name", good, {}, f"{CADDY_TEST}.bak::test_x (call)"),
        ("collection (no test running)", good, {}, ""),
        ("this test file asking", good, {}, "tests/test_local_docker_guard.py::test_x (call)"),
    ]


@pytest.mark.parametrize(
    ("name", "args", "kwargs", "asking"), _refused(), ids=[r[0] for r in _refused()]
)
def test_a_second_command_is_refused_while_the_exemption_is_in_place(
    name: str, args: object, kwargs: dict[str, object], asking: str
) -> None:
    assert not local_docker_guard.is_the_caddy_validation(args, kwargs, asking), name


def test_the_exempt_image_is_the_image_the_deployment_runs() -> None:
    """The guard names the image by its own constant; the test runs `PROXY_IMAGE`. If the proxy's
    tag moves and the exemption does not, the Caddy test's one command is refused: fail here, in
    words, first."""
    from harness.site import PROXY_IMAGE

    assert local_docker_guard.CADDY_IMAGE == PROXY_IMAGE, (
        "harness.site.PROXY_IMAGE changed: move tests/local_docker_guard.py's CADDY_IMAGE with it "
        "(the owner's exemption D234 names the pinned image)"
    )


def test_the_exemption_is_a_decision_with_a_comment_naming_the_issue_that_ends_it() -> None:
    text = (BUILD / "tests" / "local_docker_guard.py").read_text(encoding="utf-8")
    assert "017-1" in text, "the exemption must say it comes out when 017-1 lands"


CADDY_INNER = {
    CADDY_TEST: (
        "import subprocess, tempfile\n"
        "from pathlib import Path\n"
        "from tests.local_docker_guard import CADDY_IMAGE, CADDY_SCRIPT\n"
        "def cmd(extra=(), network='none', mode='ro'):\n"
        "    base = Path(tempfile.mkdtemp())\n"
        "    return ['docker', 'run', '--rm', '--network', network,\n"
        "            '-v', f'{base}/cases:/cases:ro', '-v', f'{base}/etc:/etc/caddy:ro',\n"
        "            '-v', f'{base}/certs:/certs:{mode}', *extra,\n"
        "            CADDY_IMAGE, 'sh', '-c', CADDY_SCRIPT]\n"
        "def test_the_exempt_command():\n"
        "    done = subprocess.run(cmd(), capture_output=True, text=True, check=False)\n"
        "    assert done.returncode == 0, done.stderr\n"
        "def test_a_fourth_mount():\n"
        "    command = cmd()\n"
        "    extra = ['-v', f'{tempfile.mkdtemp()}:/x:ro']\n"
        "    subprocess.run([*command[:-4], *extra, *command[-4:]], check=False)\n"
        "def test_another_network():\n"
        "    subprocess.run(cmd(network='host'), check=False)\n"
        "def test_a_writable_mount():\n"
        "    subprocess.run(cmd(mode='rw'), check=False)\n"
        "def test_another_command():\n"
        "    subprocess.run(['docker', 'image', 'inspect', CADDY_IMAGE], check=False)\n"
    ),
    "test_other.py": (
        "import subprocess, tempfile\n"
        "from pathlib import Path\n"
        "from tests.local_docker_guard import CADDY_IMAGE, CADDY_SCRIPT\n"
        "def test_the_same_command_from_another_test():\n"
        "    base = Path(tempfile.mkdtemp())\n"
        "    subprocess.run(['docker', 'run', '--rm', '--network', 'none',\n"
        "                    '-v', f'{base}/cases:/cases:ro', '-v', f'{base}/etc:/etc/caddy:ro',\n"
        "                    '-v', f'{base}/certs:/certs:ro',\n"
        "                    CADDY_IMAGE, 'sh', '-c', CADDY_SCRIPT],\n"
        "                   check=False)\n"
    ),
}


def _caddy_suite(
    tmp_path: Path, files: dict[str, str] | None = None
) -> tuple[Path, dict[str, str], Path]:
    """An inner suite holding the Caddy test's file name (or `files`), under the switch, with a
    stand-in `docker` as the only real one: (the suite, the environment, the file the stand-in
    records into)."""
    lease = tmp_path / "lease"
    lease.mkdir()
    (lease / "no-local-stacks").touch()
    stand_in = tmp_path / "bin"
    stand_in.mkdir()
    ran = tmp_path / "docker-was-started"
    (stand_in / "docker").write_text(f'#!/bin/sh\necho "$@" >> {ran}\nexit 0\n', encoding="utf-8")
    (stand_in / "docker").chmod(0o755)
    suite = tmp_path / "suite"
    (suite / "tests" / "harness").mkdir(parents=True)
    (suite / "conftest.py").write_text(
        "from tests.conftest import pytest_configure, pytest_plugins  # noqa: F401\n",
        encoding="utf-8",
    )
    # The real settings' own paths: an xdist worker is a fresh process, it imports what `-c` names.
    core = BUILD.parent / "OspreyFlow_Core"
    (suite / "pytest.ini").write_text(
        f"[pytest]\npythonpath = {BUILD} {core} {core}/packages {core}/cli\n", encoding="utf-8"
    )
    for name, body in (CADDY_INNER if files is None else files).items():
        (suite / name).parent.mkdir(parents=True, exist_ok=True)
        (suite / name).write_text(body, encoding="utf-8")
    env = {
        **os.environ,
        "OSPREY_LEASE_DIR": str(lease),
        "PATH": f"{stand_in}{os.pathsep}/usr/bin{os.pathsep}/bin",
        "PYTHONPATH": os.pathsep.join([str(BUILD), os.environ.get("PYTHONPATH", "")]),
    }
    return suite, env, ran


def _run_inner(suite: Path, env: dict[str, str], *args: str) -> str:
    done = subprocess.run(  # noqa: S603 - this interpreter, an inner pytest of our own
        [sys.executable, "-m", "pytest", "-p", "no:cacheprovider", "-rs", "-q", *args, str(suite)],
        capture_output=True,
        text=True,
        env=env,
        cwd=suite,
        timeout=120,
        check=False,
    )
    return done.stdout + done.stderr


def test_the_one_command_reaches_the_real_docker_and_every_other_stays_refused(
    tmp_path: Path,
) -> None:
    """End to end, through `subprocess.run` and the session's own wrapper: the Caddy test's one
    command starts the docker found on the real path (the stand-in records it; the refusing shim
    on the session's `PATH` does not), and the others are skipped in words and start nothing."""
    suite, env, ran = _caddy_suite(tmp_path)
    out = _run_inner(suite, env)
    assert "1 passed, 5 skipped" in out, out
    started = ran.read_text(encoding="utf-8").splitlines() if ran.exists() else []
    assert len(started) == 1 and started[0].startswith("run --rm --network none -v "), started
    assert "caddy:2.11.4-alpine sh -c" in started[0], started


def test_the_one_command_holds_under_the_merge_gates_own_run(tmp_path: Path) -> None:
    """The merge gate runs `make test` as `pytest -c <tree>/OspreyFlow_Build/pytest.ini -n auto
    --dist loadgroup` from a temporary copy of the tree, with `PYTEST_DEBUG_TEMPROOT` set to a
    temporary base of its own beside it (PL7f round 10: under xdist every worker's plugin put a
    second refusing `docker` in front of the controller's, and the one exempt call, handed "the
    docker on the `PATH` without this process's shim", found the controller's shim and was refused
    in all 40 of the Caddy test's cases). The same inner suite, run as the gate runs it: the one
    command still reaches the real docker, once, and the others are still refused."""
    suite, env, ran = _caddy_suite(tmp_path)
    temproot = tmp_path / "suite-pytest"
    temproot.mkdir()
    out = _run_inner(
        suite,
        {**env, "PYTEST_DEBUG_TEMPROOT": str(temproot)},
        "-c",
        str(suite / "pytest.ini"),
        "-n",
        "2",
        "--dist",
        "loadgroup",
    )
    assert "1 passed, 5 skipped" in out, out
    started = ran.read_text(encoding="utf-8").splitlines() if ran.exists() else []
    assert len(started) == 1 and started[0].startswith("run --rm --network none -v "), (
        started,
        out,
    )


def test_a_refusing_shim_left_by_a_parent_session_is_never_handed_out(tmp_path: Path) -> None:
    """The shape xdist makes at the call site: `PATH` leads with the controller's shim, then the
    worker's own. The real docker is the one after both; the controller's shim is not it."""
    switch = tmp_path / "no-local-stacks"
    switch.touch()
    controller = tmp_path / "osprey-no-docker-controller"
    worker = tmp_path / "osprey-no-docker-worker"
    real = tmp_path / "real"
    for folder in (controller, worker, real):
        folder.mkdir()
    local_docker_guard.refusing_docker(controller, switch)
    local_docker_guard.refusing_docker(worker, switch)
    (real / "docker").write_text("#!/bin/sh\nexit 0\n", encoding="utf-8")
    (real / "docker").chmod(0o755)
    path = os.pathsep.join([str(worker), str(controller), str(real), "/usr/bin", "/bin"])
    old = os.environ["PATH"]
    os.environ["PATH"] = path
    try:
        assert local_docker_guard.the_real_docker(worker) == str(real / "docker")
        os.environ["PATH"] = os.pathsep.join([str(worker), str(controller), "/usr/bin", "/bin"])
        found = local_docker_guard.the_real_docker(worker)
        assert found is None or "osprey-no-docker-" not in found, found
    finally:
        os.environ["PATH"] = old


# --- The second exempt command: the token reader's verifier, run in the pinned image (AD1c round 10) --
#
# `tests/harness/test_gateway_token_reader_role.py` runs the `litellm-db` step's own verifier command
# (`harness.render.verifier_check_script`) once in the pinned `postgres` image, and checks what it
# prints against a verifier recomputed in Python. Every other real-database case runs that step with the
# host's `sh`, `perl` and `psql`, so none of them would fail if the image's Perl could not make the
# verifier (the step then leaves the reader with no password and exits 0, and `clear-orphans` can never
# read on a real deployment). The owner (25 November 2026, about 13:40 UTC): do not wait for the server's
# container checks (patch 52's server half is installed only that night), use D234's pattern. So, as for
# the Caddy command, exactly one command, matched on its whole shape and on the test asking:
#
#     docker run --rm --network none -e OSPREY_LITELLM_TOKENS_READ_PASSWORD=<a throwaway password>
#         postgres:16.4@sha256:<the digest> sh -c <harness.render.verifier_check_script()>
#
# with no mount at all (it needs none). The planted second commands below are each refused, and each is
# shown let through by a widened match (rule 15), so the refusal is the shape's and not a coincidence.

VERIFIER_TEST = "tests/harness/test_gateway_token_reader_role.py"
VERIFIER_ASKING = f"{VERIFIER_TEST}::test_the_verifier_command_runs_in_the_pinned_image (call)"
PASSWORD = "Abcdefgh12345678_-xyz"


def verifier_script() -> str:
    from harness.render import verifier_check_script

    return verifier_check_script()


def verifier_command(password: str = PASSWORD) -> list[str]:
    """The command as the test's `subprocess.run` hands it over (the same words)."""
    return [
        "docker", "run", "--rm", "--network", "none",
        "-e", f"{local_docker_guard.VERIFIER_VARIABLE}={password}",
        local_docker_guard.VERIFIER_IMAGE, "sh", "-c", verifier_script(),
    ]  # fmt: skip


def test_the_verifier_command_is_exempt_for_its_one_test() -> None:
    assert local_docker_guard.is_the_verifier_check(verifier_command(), {}, VERIFIER_ASKING)
    assert local_docker_guard.is_the_verifier_check(
        verifier_command(secrets.token_urlsafe(16)),
        {"capture_output": True, "text": True},
        f"{VERIFIER_TEST}::test_x (setup)",
    )


def _any_run(args: list[str]) -> bool:
    return args[:5] == ["docker", "run", "--rm", "--network", "none"]


def _the_image_in_a_run(args: list[str]) -> bool:
    return args[:2] == ["docker", "run"] and local_docker_guard.VERIFIER_IMAGE in args


def _the_args_alone(args: list[str]) -> bool:
    return args == verifier_command()


def _any_docker(args: object) -> bool:
    return starts_docker(args)


def _verifier_refused() -> list[tuple[str, Any, dict[str, object], str, Any]]:
    good = verifier_command()
    image = local_docker_guard.VERIFIER_IMAGE
    tag, _, digest = image.partition("@")
    variable = local_docker_guard.VERIFIER_VARIABLE
    sock = "/var/run/docker.sock"
    swapped = digest[:-1] + ("0" if digest[-1] != "0" else "1")
    # (name, the args the wrapper receives, Popen's keyword arguments, the test asking, the widened
    # match that lets it through)
    return [
        ("another image", _with(good, image, "alpine"), {}, VERIFIER_ASKING, _any_run),
        ("the same tag with no digest", _with(good, image, tag), {}, VERIFIER_ASKING, _any_run),
        ("the latest tag", _with(good, image, "postgres:latest"), {}, VERIFIER_ASKING, _any_run),
        ("another tag", _with(good, image, "postgres:16.5"), {}, VERIFIER_ASKING, _any_run),
        (
            "another tag by the same digest",
            _with(good, image, f"postgres:16.5@{digest}"),
            {},
            VERIFIER_ASKING,
            _any_run,
        ),
        (
            "another digest",
            _with(good, image, f"{tag}@{swapped}"),
            {},
            VERIFIER_ASKING,
            _any_run,
        ),
        ("no --rm", _with(good, "--rm"), {}, VERIFIER_ASKING, _the_image_in_a_run),
        ("the network host", _with(good, "none", "host"), {}, VERIFIER_ASKING, _the_image_in_a_run),
        (
            "the network bridge",
            _with(good, "none", "bridge"),
            {},
            VERIFIER_ASKING,
            _the_image_in_a_run,
        ),
        ("no network named", [*good[:3], *good[5:]], {}, VERIFIER_ASKING, _the_image_in_a_run),
        (
            "the network written as one word",
            [*good[:3], "--network=host", *good[5:]],
            {},
            VERIFIER_ASKING,
            _the_image_in_a_run,
        ),
        (
            "a mount",
            _with(good, "-e", "-v", f"{tempfile.gettempdir()}/x:/data:ro", "-e"),
            {},
            VERIFIER_ASKING,
            _the_image_in_a_run,
        ),
        (
            "the docker socket as a mount",
            _with(good, "-e", "-v", f"{sock}:/s:ro", "-e"),
            {},
            VERIFIER_ASKING,
            _the_image_in_a_run,
        ),
        (
            "a mount written --mount",
            _with(good, "-e", "--mount", "type=bind,src=/,dst=/h", "-e"),
            {},
            VERIFIER_ASKING,
            _the_image_in_a_run,
        ),
        (
            "a second variable",
            _with(good, "-e", "-e", "OTHER=1", "-e"),
            {},
            VERIFIER_ASKING,
            _the_image_in_a_run,
        ),
        (
            "another variable's name",
            _with(good, f"{variable}={PASSWORD}", f"OTHER={PASSWORD}"),
            {},
            VERIFIER_ASKING,
            _the_image_in_a_run,
        ),
        (
            "the variable with no value (taken from the caller's environment)",
            _with(good, f"{variable}={PASSWORD}", variable),
            {},
            VERIFIER_ASKING,
            _the_image_in_a_run,
        ),
        (
            "the variable with an empty value",
            _with(good, f"{variable}={PASSWORD}", f"{variable}="),
            {},
            VERIFIER_ASKING,
            _the_image_in_a_run,
        ),
        (
            "a value that is not a password's characters",
            _with(good, f"{variable}={PASSWORD}", f"{variable}=$(id)"),
            {},
            VERIFIER_ASKING,
            _the_image_in_a_run,
        ),
        (
            "an env file",
            _with(good, "-e", "--env-file", "/etc/passwd", "-e"),
            {},
            VERIFIER_ASKING,
            _the_image_in_a_run,
        ),
        (
            "a published port",
            _with(good, "--rm", "--rm", "-p", "80:80"),
            {},
            VERIFIER_ASKING,
            _the_image_in_a_run,
        ),
        (
            "a privileged container",
            _with(good, "--rm", "--rm", "--privileged"),
            {},
            VERIFIER_ASKING,
            _the_image_in_a_run,
        ),
        (
            "another entrypoint",
            _with(good, "--rm", "--rm", "--entrypoint", "/bin/sh"),
            {},
            VERIFIER_ASKING,
            _the_image_in_a_run,
        ),
        (
            "another script",
            [*good[:-1], "rm -rf /"],
            {},
            VERIFIER_ASKING,
            _the_image_in_a_run,
        ),
        (
            "the script with a line added",
            [*good[:-1], good[-1] + "cat /etc/passwd\n"],
            {},
            VERIFIER_ASKING,
            _the_image_in_a_run,
        ),
        (
            "another program",
            [*good[:-3], "perl", "-e", "print 1"],
            {},
            VERIFIER_ASKING,
            _the_image_in_a_run,
        ),
        (
            "another docker command",
            ["docker", "image", "inspect", image],
            {},
            VERIFIER_ASKING,
            _any_docker,
        ),
        (
            "the Caddy command",
            caddy_command(),
            {},
            VERIFIER_ASKING,
            _any_docker,
        ),
        (
            "docker by a full path",
            ["/usr/local/bin/docker", *good[1:]],
            {},
            VERIFIER_ASKING,
            _any_docker,
        ),
        ("a command string", " ".join(good), {}, VERIFIER_ASKING, _any_docker),
        ("through a shell", ["sh", "-c", " ".join(good)], {}, VERIFIER_ASKING, _any_docker),
        ("with a shell", good, {"shell": True}, VERIFIER_ASKING, _the_args_alone),
        (
            "with an environment",
            good,
            {"env": {"DOCKER_HOST": "tcp://elsewhere:2375"}},
            VERIFIER_ASKING,
            _the_args_alone,
        ),
        (
            "with another executable",
            good,
            {"executable": "/bin/sh"},
            VERIFIER_ASKING,
            _the_args_alone,
        ),
        (
            "the Caddy test asking",
            good,
            {},
            f"{local_docker_guard.CADDY_TEST}::test_x (call)",
            _the_args_alone,
        ),
        (
            "another test asking",
            good,
            {},
            "tests/harness/test_other.py::test_x (call)",
            _the_args_alone,
        ),
        (
            "a test of the same name elsewhere",
            good,
            {},
            f"other/{VERIFIER_TEST}::test_x (call)",
            _the_args_alone,
        ),
        (
            "a file that only starts with the name",
            good,
            {},
            f"{VERIFIER_TEST}.bak::test_x (call)",
            _the_args_alone,
        ),
        ("collection (no test running)", good, {}, "", _the_args_alone),
        (
            "this test file asking",
            good,
            {},
            "tests/test_local_docker_guard.py::test_x (call)",
            _the_args_alone,
        ),
    ]


@pytest.mark.parametrize(
    ("name", "args", "kwargs", "asking", "widened"),
    _verifier_refused(),
    ids=[r[0] for r in _verifier_refused()],
)
def test_a_second_command_is_refused_beside_the_verifiers_exemption_and_a_widened_match_lets_it_through(
    name: str, args: Any, kwargs: dict[str, object], asking: str, widened: Any
) -> None:
    """Refused by the exemption as written (the shape, whole), and let through by the widened match
    that names the shape's one part the plant changes (rule 15): the refusal is that part's."""
    assert not local_docker_guard.is_the_verifier_check(args, kwargs, asking), name
    assert widened(args), f"{name}: the widened match does not let it through, so it proves nothing"


def test_the_two_exemptions_do_not_let_each_others_command_through() -> None:
    assert not local_docker_guard.is_the_caddy_validation(verifier_command(), {}, VERIFIER_ASKING)
    assert not local_docker_guard.is_the_caddy_validation(
        verifier_command(), {}, f"{CADDY_TEST}::test_x (call)"
    )
    assert not local_docker_guard.is_the_verifier_check(caddy_command(), {}, ASKING)


def test_the_verifier_image_is_the_pinned_one_and_the_script_is_the_steps_own() -> None:
    """The guard names the image by the pinned tag and its registry digest; the test runs the same
    constant. If `POSTGRES_IMAGE`'s tag moves and the exemption does not, the one command is refused:
    fail here, in words, first. (The digest is the registry's own index digest for the tag, read with
    `docker buildx imagetools inspect postgres:16.4` on 25 November 2026; the committed reference
    render's digests are stand-ins made from the reference's text, so it cannot be compared with.)"""
    from harness.render import POSTGRES_IMAGE

    tag, _, digest = local_docker_guard.VERIFIER_IMAGE.partition("@")
    assert tag == POSTGRES_IMAGE, (
        "harness.render.POSTGRES_IMAGE changed: move tests/local_docker_guard.py's VERIFIER_IMAGE "
        "with it (the owner's exemption names the pinned image)"
    )
    assert re.fullmatch(r"sha256:[0-9a-f]{64}", digest)
    assert "perl" in verifier_script() and "Digest::SHA" in verifier_script()


def test_the_verifiers_exemption_says_it_comes_out_when_52_is_live() -> None:
    text = (BUILD / "tests" / "local_docker_guard.py").read_text(encoding="utf-8")
    assert "when 52 is live" in text and "exemption comes out" in text


VERIFIER_INNER = {
    VERIFIER_TEST: (
        "import subprocess\n"
        "from harness.render import verifier_check_script\n"
        "from tests.local_docker_guard import VERIFIER_IMAGE, VERIFIER_VARIABLE\n"
        "def cmd(network='none', extra=(), image=VERIFIER_IMAGE):\n"
        "    return ['docker', 'run', '--rm', '--network', network, *extra,\n"
        f"            '-e', VERIFIER_VARIABLE + '={PASSWORD}',\n"
        "            image, 'sh', '-c', verifier_check_script()]\n"
        "def test_the_exempt_command():\n"
        "    done = subprocess.run(cmd(), capture_output=True, text=True, check=False)\n"
        "    assert done.returncode == 0, done.stderr\n"
        "def test_a_network():\n"
        "    subprocess.run(cmd(network='host'), check=False)\n"
        "def test_a_mount():\n"
        "    subprocess.run(cmd(extra=['-v', '/tmp:/x:ro']), check=False)\n"
        "def test_another_image():\n"
        "    subprocess.run(cmd(image='alpine'), check=False)\n"
        "def test_another_command():\n"
        "    subprocess.run(['docker', 'image', 'inspect', VERIFIER_IMAGE], check=False)\n"
    ),
    "tests/harness/test_other.py": (
        "import subprocess\n"
        "from harness.render import verifier_check_script\n"
        "from tests.local_docker_guard import VERIFIER_IMAGE, VERIFIER_VARIABLE\n"
        "def test_the_same_command_from_another_test():\n"
        "    subprocess.run(['docker', 'run', '--rm', '--network', 'none',\n"
        f"                    '-e', VERIFIER_VARIABLE + '={PASSWORD}',\n"
        "                    VERIFIER_IMAGE, 'sh', '-c', verifier_check_script()], check=False)\n"
    ),
}


def test_the_verifier_command_reaches_the_real_docker_and_every_other_stays_refused(
    tmp_path: Path,
) -> None:
    """End to end, through `subprocess.run` and the session's own wrapper: the verifier test's one
    command starts the docker found on the real path (the stand-in records it), and the others,
    including the same command from another test, are skipped in words and start nothing."""
    suite, env, ran = _caddy_suite(tmp_path, VERIFIER_INNER)
    out = _run_inner(suite, env)
    assert "1 passed, 5 skipped" in out, out
    # The stand-in writes its arguments with `echo`, and the script has many lines: one call is one
    # text that starts with `run`, and holds the one `run --rm` there is.
    started = ran.read_text(encoding="utf-8") if ran.exists() else ""
    assert started.startswith("run --rm --network none -e ") and started.count("run --rm") == 1, (
        started
    )
    assert local_docker_guard.VERIFIER_IMAGE in started, started


def test_the_verifier_command_holds_under_the_merge_gates_own_run(tmp_path: Path) -> None:
    """As the merge gate runs the suite (`-n`, `--dist loadgroup`, a temporary root of its own): the
    one command still reaches the real docker once, and the others are still refused."""
    suite, env, ran = _caddy_suite(tmp_path, VERIFIER_INNER)
    temproot = tmp_path / "suite-pytest"
    temproot.mkdir()
    out = _run_inner(
        suite,
        {**env, "PYTEST_DEBUG_TEMPROOT": str(temproot)},
        "-c",
        str(suite / "pytest.ini"),
        "-n",
        "2",
        "--dist",
        "loadgroup",
    )
    assert "1 passed, 5 skipped" in out, out
    started = ran.read_text(encoding="utf-8") if ran.exists() else ""
    assert started.startswith("run --rm --network none -e ") and started.count("run --rm") == 1, (
        started,
        out,
    )
