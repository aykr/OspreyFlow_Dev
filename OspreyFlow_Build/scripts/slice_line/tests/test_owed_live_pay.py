"""The owner's plan of 28 November 2026 (PLAN_LIVE_PAY.md), the Mac's side: `owed.py live` sends main's tip and the owed
files to the build account's runner, and `owed.py pay [--dry-run]` reads that run's result from the backup repository
and pays each owed file whose own run passed, per file (the owner's decision 1). A file whose tests all skipped is not
paid (decision 2a), nor one that failed, one in group C, or one a merge after the tested commit left unrun; a result
that is not the runner's own finished run of that id and commit, or a commit not on main, pays nothing. The merge
gate and live_step.yaml are not involved.

The world is test_server_seat's (sw): the line's own, with the real build_server/runner.py behind a fake ssh and a real
backup repository; the runner's tools stood in (docker, uv, npm) and its job entering no namespace (as in
test_build_live_runner).
"""
from __future__ import annotations

import json
import os
import subprocess
import time

import pytest

from test_build_live_runner import CI, DOCKER_LEFT, FILES, LIVE_WRAP, REALM_TOOL, UV, VALUES
from test_build_runner import KEEP
from test_gates import SYSPY, owe, owed_check, sh, world  # noqa: F401  (world is a fixture)
from test_server_seat import GIT_ID, fake, sw  # noqa: F401  (sw is a fixture)

OWED_OK = "tests/test_ok.py"
OWED_RED = "tests/test_red.py"
OWED_SKIP = "tests/test_skips.py"
OWED_B = "tests/conformance/model_port/test_models.py"
OWED_C = "tests/harness/test_stack.py"


@pytest.fixture
def lp(sw):
    w = sw
    tools = w["tmp"] / "livetools"
    tools.mkdir()
    for name, text in (("uv", UV), ("npm", "#!/bin/sh\n[ \"$1\" = ci ] || exit 2\n"), ("docker", DOCKER_LEFT)):
        (tools / name).write_text(text)
        (tools / name).chmod(0o755)
    wrap = w["tmp"] / "live_wrap.py"
    wrap.write_text(LIVE_WRAP)
    harness = w["tmp"] / "live_harness.json"
    harness.write_text(json.dumps({"keep": KEEP + list(GIT_ID) + ["FAKE_LEFT"]}))
    fake(w, wrap=str(wrap), harness=str(harness),
         keep={**GIT_ID, "PATH": f"{tools}{os.pathsep}{os.environ['PATH']}", "FAKE_DOCKER_LOG": str(w["tmp"] / "docker.log")})
    files = {**FILES, ".github/workflows/ci.yml": CI, "OspreyFlow_Core/tools/__init__.py": "",
             "OspreyFlow_Core/tools/idp_test_realm.py": REALM_TOOL}
    for rel, text in files.items():
        (w["repo"] / rel).parent.mkdir(parents=True, exist_ok=True)
        (w["repo"] / rel).write_text(text)
    sh("git add -A OspreyFlow_Build/tests OspreyFlow_Build/pytest.ini OspreyFlow_Core .github "
       "&& git commit -qm 'the owed files'", w["repo"], w["env"])
    w["merged"] = main_sha(w)
    return w


def main_sha(w):
    return sh("git rev-parse main", w["repo"]).stdout.strip()


def owed_py(w, *args):
    return sh([w["py"], str(w["lines"] / "owed.py"), *args], w["repo"], w["env"], check=False)


def finished(w, rid, seconds=120):
    f = w["build"] / "data" / "jobs" / rid / "result.json"
    end = time.monotonic() + seconds
    while not f.exists():
        assert time.monotonic() < end, f"run {rid} never finished"
        time.sleep(0.2)
    sh(["git", "-C", str(w["clone"]), "push", "-q", "--force", str(w["backup"]), "refs/heads/*:refs/heads/*"],
       w["tmp"], w["env"])                                                       # the backup timer
    return json.loads(f.read_text())


def send(w, *owing):
    for i, (tests, merge) in enumerate(owing):
        owe(w, f"S{i}", tests, f"2026-11-28T0{i}:00:00Z", merge=merge)
    p = owed_py(w, "live")
    assert p.returncode == 0 and "Sent: run" in p.stdout, p.stdout + p.stderr
    run = json.loads((w["data"] / "live-runs.jsonl").read_text().splitlines()[-1])
    assert run["commit"] == main_sha(w), run
    return run


ALL = [OWED_OK, OWED_RED, OWED_SKIP, OWED_B, OWED_C]


def test_pay_pays_exactly_the_files_whose_own_run_passed_and_the_dry_run_writes_nothing(lp):
    w = lp
    run = send(w, (ALL, w["merged"]))
    finished(w, run["id"])
    p = owed_py(w, "pay", "--dry-run")
    assert p.returncode == 0, p.stdout + p.stderr
    assert f"would pay: {OWED_OK}" in p.stdout and f"would pay: {OWED_B}" in p.stdout, p.stdout
    assert f"still owed: {OWED_RED}   (1 failed" in p.stdout, p.stdout
    assert f"still owed: {OWED_SKIP}   (every test skipped (slow only))" in p.stdout, p.stdout
    assert f"still owed: {OWED_C}" in p.stdout and "decides" in p.stdout, p.stdout
    assert not (w["data"] / "live-paid.json").exists(), "the dry run wrote"
    p = owed_py(w, "pay")
    assert p.returncode == 0 and "2 paid, 3 still owed" in p.stdout, p.stdout + p.stderr
    paid = json.loads((w["data"] / "live-paid.json").read_text())
    assert sorted(paid) == sorted([OWED_OK, OWED_B]), paid
    assert paid[OWED_OK]["merge"] == run["commit"] and paid[OWED_OK]["tested_at"].endswith("Z"), paid
    p = owed_check(w)
    assert p.returncode == 1 and OWED_OK not in p.stdout and OWED_RED in p.stdout and OWED_C in p.stdout, p.stdout


def test_a_file_a_merge_after_the_tested_commit_left_unrun_stays_owed(lp):
    w = lp
    run = send(w, ([OWED_OK], w["merged"]))
    finished(w, run["id"])
    sh("echo later > later.txt && git add later.txt && git commit -qm 'a later merge'", w["repo"], w["env"])
    owe(w, "S9", [OWED_OK], "2026-11-28T09:00:00Z", merge=main_sha(w))   # it left test_ok.py unrun again
    p = owed_py(w, "pay")
    assert "still owed: tests/test_ok.py" in p.stdout and "not in the commit the run tested" in p.stdout, p.stdout
    assert not (w["data"] / "live-paid.json").exists()
    assert owed_check(w).returncode == 1


def test_a_run_on_a_commit_not_on_main_pays_nothing(lp):
    w = lp
    run = send(w, ([OWED_OK], w["merged"]))
    finished(w, run["id"])
    sh("git reset -q --hard HEAD~1", w["repo"], w["env"])                 # main no longer holds the tested commit
    p = owed_py(w, "pay")
    assert p.returncode == 1 and "not on main" in p.stderr, p.stdout + p.stderr
    assert not (w["data"] / "live-paid.json").exists()


@pytest.mark.parametrize("edit, words", [
    (lambda r: {**r, "runner": "ew-1"}, "not the build runner's"),
    (lambda r: {**r, "kind": "gate"}, "not the build runner's"),
    (lambda r: {**r, "id": "0" * 16}, "not the build runner's"),
    (lambda r: {**r, "verdict": "error", "words": "the runner failed"}, "no verdict to pay from"),
    (lambda r: {**r, "groups": [{**g, "left": 1} for g in r["groups"]]}, "left containers"),
], ids=["another-runner", "another-kind", "another-id", "an-error", "containers-left"])
def test_a_result_that_is_not_the_runners_own_finished_run_pays_nothing(lp, edit, words):
    w = lp
    run = send(w, ([OWED_OK], w["merged"]))
    finished(w, run["id"])
    path = f"live/{run['commit']}/{run['id']}.json"
    r = json.loads(sh(["git", "show", f"build-results:{path}"], w["clone"], w["env"]).stdout)
    edited = w["tmp"] / "edited"
    sh(["git", "clone", "-q", "-b", "build-results", str(w["backup"]), str(edited)], w["tmp"], w["env"])
    (edited / path).write_text(json.dumps(edit(r)))
    sh(["git", "-C", str(edited), "commit", "-qam", "edited"], w["tmp"], w["env"])
    sh(["git", "-C", str(edited), "push", "-q", "origin", "build-results"], w["tmp"], w["env"])
    p = owed_py(w, "pay")
    assert p.returncode == 1 and words in p.stderr, p.stdout + p.stderr
    assert not (w["data"] / "live-paid.json").exists()


def test_pay_before_the_backup_holds_the_result_says_so_and_pays_nothing(lp):
    w = lp
    first = send(w, ([OWED_RED], w["merged"]))
    finished(w, first["id"])                                             # the backup holds an earlier run's result
    fake(w, no_backup=True)
    p = owed_py(w, "live")
    assert p.returncode == 0, p.stderr
    p = owed_py(w, "pay")
    assert p.returncode == 1 and "holds no result" in p.stderr, p.stdout + p.stderr


def test_unreadable_records_refuse_both_sending_and_paying(lp):
    w = lp
    d = w["data"] / "records/S1"
    d.mkdir(parents=True, exist_ok=True)
    (d / "merged.json").write_text("{not json")
    p = owed_py(w, "live")
    assert p.returncode == 1 and "cannot be read" in p.stderr, p.stderr


def test_live_sends_exactly_main_and_the_owed_list_and_no_fixture_value_reaches_the_mac(lp):
    w = lp
    run = send(w, ([OWED_OK, OWED_C], w["merged"]))
    r = finished(w, run["id"])
    assert sorted(r["files"]) == [OWED_OK] and list(r["not_run"]) == [OWED_C], r
    assert "live" in (w["tmp"] / "ssh.log").read_text().split()
    log = sh(["git", "show", f"build-results:{r['log']}"], w["clone"], w["env"]).stdout
    for v in VALUES.values():
        assert v not in log


def test_check_and_list_still_run_with_the_systems_python_alone(lp):
    w = lp
    owe(w, "S0", [OWED_OK], "2026-11-28T00:00:00Z", merge=w["merged"])
    p = sh([SYSPY, "-I", str(w["lines"] / "owed.py"), "check"], w["repo"], w["env"], check=False)
    assert p.returncode == 1 and OWED_OK in p.stdout, p.stdout + p.stderr


def test_live_only_sends_just_the_files_named_each_owed_now(lp):
    w = lp
    owe(w, "S0", [OWED_OK, OWED_RED], "2026-11-28T00:00:00Z", merge=w["merged"])
    p = owed_py(w, "live", "--only", OWED_OK, "tests/test_not_owed.py")
    assert p.returncode == 1 and "not owed now: tests/test_not_owed.py" in p.stderr, p.stdout + p.stderr
    assert not (w["data"] / "live-runs.jsonl").exists()
    p = owed_py(w, "live", "--only", OWED_OK)
    assert p.returncode == 0 and "1 owed files" in p.stdout, p.stdout + p.stderr
    run = json.loads((w["data"] / "live-runs.jsonl").read_text().splitlines()[-1])
    r = finished(w, run["id"])
    assert sorted(r["files"]) == [OWED_OK], r
