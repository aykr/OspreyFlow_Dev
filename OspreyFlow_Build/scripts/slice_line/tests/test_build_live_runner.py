"""The owner's plan of 28 November 2026 (the owed live tests, PLAN_LIVE_PAY.md), the build account's side: `live` takes a
tar of a bundle of exactly main's tip and the list of owed files, and a detached job runs those files on exactly that
commit, group by group, each with ci.yml's stores in this account's rootless Docker, and commits each file's counts
(passed, failed, errors, skipped) and the log on build-results. Group C (a whole stack) is not run until the owner
decides. It pays nothing: the Mac's `owed.py pay` reads the result.

The world is test_build_runner's (bw): git and pytest real, the owed files tiny real test files; docker, uv and npm
stood in (the stand-in docker logs every call and refuses as the real one does). The job enters no namespace and
starts no forwarder here (NAMESPACE "direct", FORWARD off), and does not wait for stores that are not there.
"""
from __future__ import annotations

import io
import json
import os
import socket
import subprocess
import sys
import tarfile
import time

import pytest

from test_build_runner import KEEP, WRAP, bw, done, forced, jobs, sh  # noqa: F401  (bw is a fixture)

VALUES = {"POSTGRES_PASSWORD": "pgfixturevalue", "ARCADEDB_ROOT_PASSWORD": "adbfixturevalue",
          "CLICKHOUSE_PASSWORD": "chfixturevalue", "AZURE_STORAGE_KEY": "azfixturevalue",
          "AWS_ACCESS_KEY_ID": "awsidvalue", "AWS_SECRET_ACCESS_KEY": "awssecretvalue"}
CI = f"""env:
  UV_PYTHON: "3.12"
jobs:
  conformance:
    services:
      arcadedb:
        image: arcadedata/arcadedb:26.10.1
      clickhouse:
        image: clickhouse/clickhouse-server:25.8.33.6
        env:
          CLICKHOUSE_PASSWORD: {VALUES['CLICKHOUSE_PASSWORD']}
      valkey:
        image: valkey/valkey:8.0
      postgres:
        image: postgres:16
        env:
          POSTGRES_PASSWORD: {VALUES['POSTGRES_PASSWORD']}
      opensearch:
        image: opensearchproject/opensearch:2.17.1
    env:
      ARCADEDB_ROOT_PASSWORD: {VALUES['ARCADEDB_ROOT_PASSWORD']}
      AZURE_STORAGE_KEY: {VALUES['AZURE_STORAGE_KEY']}
    steps:
      - run: |
          docker run -d --name azurite -p 10000:10000 mcr.microsoft.com/azure-storage/azurite:3.35.0 azurite-blob
          docker run -d --name objectstore -p 9000:8333 \\
            -e AWS_ACCESS_KEY_ID={VALUES['AWS_ACCESS_KEY_ID']} -e AWS_SECRET_ACCESS_KEY={VALUES['AWS_SECRET_ACCESS_KEY']} \\
            chrislusf/seaweedfs:4.48 server -s3
  conformance-model:
    steps:
      - run: |
          docker run -d --name ollama ollama/ollama@sha256:{'a' * 64}
          pull_and_verify qwen2.5:0.5b-instruct a8b0c5157701
          pull_and_verify all-minilm:22m-l6-v2-fp16 1b226e2802db
          docker run -d --name speaches ghcr.io/speaches-ai/speaches@sha256:{'b' * 64}
          curl -sf -X POST "http://localhost:8001/v1/models/Systran/faster-whisper-tiny.en" >/dev/null
          expected="0d3d19a32d3338f10357c0889762bd8d64bbdeba"
          docker run -d --name litellm ghcr.io/berriai/litellm@sha256:{'c' * 64}
"""
FILES = {
    "OspreyFlow_Build/pytest.ini": "[pytest]\n",
    "OspreyFlow_Core/deploy/compose/litellm_config.yaml": "model_list: []\n",
    "OspreyFlow_Build/tests/test_ok.py": "def test_one():\n    assert True\n\ndef test_two():\n    assert True\n",
    "OspreyFlow_Build/tests/test_red.py": (
        "import os\n\ndef test_green():\n    assert True\n\n"
        "def test_red():\n    print('the store said', os.environ.get('POSTGRES_PASSWORD'))\n    assert False\n"),
    "OspreyFlow_Build/tests/test_skips.py": "import pytest\n\n@pytest.mark.skip(reason='slow only')\ndef test_s():\n    pass\n",
    "OspreyFlow_Build/tests/test_shape.py": (
        "import os, subprocess\n\n"
        "def test_the_shape_that_runs_it():\n"
        "    assert os.environ['OSPREYFLOW_RUN_SLOW'] == '1' and 'CI' not in os.environ\n"
        "    assert os.environ['POSTGRES_PORT'] == '58432' and os.environ['VALKEY_PORT'] == '56379'\n"
        "    assert os.environ['MINIO_ENDPOINT'] == 'localhost:59000'\n"
        "    assert os.environ['POSTGRES_PASSWORD'] == 'pgfixturevalue'\n"
        "    assert subprocess.run(['docker', 'ps'], capture_output=True).returncode != 0\n"),
    "OspreyFlow_Build/tests/services/api/test_kc.py": (
        "import os\n\ndef test_realm():\n    assert os.environ['OSPREY_TEST_KEYCLOAK_URL'] == 'http://localhost:8082'\n"),
    "OspreyFlow_Build/tests/conformance/model_port/test_models.py": (
        "import os\n\ndef test_litellm():\n    assert os.environ['LITELLM_PORT'] == '54000'\n"
        "    assert os.environ['POSTGRES_PORT'] == '59992'\n"),
    "OspreyFlow_Build/tests/harness/test_stack.py": "def test_stack():\n    assert True\n",
}
OWED = ["tests/test_ok.py", "tests/test_red.py", "tests/test_skips.py", "tests/test_shape.py",
        "tests/services/api/test_kc.py", "tests/conformance/model_port/test_models.py", "tests/harness/test_stack.py"]
#: uv stood in: `uv sync --frozen` makes a venv whose python is this test run's own (it has pytest).
UV = f"""#!/bin/sh
[ "$1 $2" = 'sync --frozen' ] || exit 2
mkdir -p .venv/bin && printf '#!/bin/sh\\nexec {sys.executable} "$@"\\n' > .venv/bin/python && chmod +x .venv/bin/python
"""
#: The idp realm writer stood in, for the Keycloak group: the tree's tools.idp_test_realm.
REALM_TOOL = "import sys\nif '--write-realm' in sys.argv:\n    open(sys.argv[sys.argv.index('--write-realm') + 1], 'w').write('{}')\n"
LIVE_WRAP = WRAP.replace("sys.exit(runner.main(sys.argv[3:]))",
                         "runner.NAMESPACE = 'direct'\nrunner.FORWARD = False\nrunner.LIVE_WAIT = False\n"
                         "sys.exit(runner.main(sys.argv[3:]))")
DOCKER_LEFT = """#!/bin/sh
echo "$DOCKER_HOST $*" >> "$FAKE_DOCKER_LOG"
[ "$DOCKER_HOST" = "unix://$XDG_RUNTIME_DIR/docker.sock" ] || exit 1
if [ "$1" = info ]; then echo '["name=rootless"]'; fi
if [ "$1" = ps ] && [ -n "$FAKE_LEFT" ]; then echo 0123456789ab; fi
exit 0
"""


@pytest.fixture
def lw(bw):
    """bw, with main's tip carrying the owed files, CI's store settings and the realm tool; the live wrapper."""
    w = bw
    files = {**FILES, ".github/workflows/ci.yml": CI, "OspreyFlow_Core/tools/__init__.py": "",
             "OspreyFlow_Core/tools/idp_test_realm.py": REALM_TOOL}
    for rel, text in files.items():
        (w["mac"] / rel).parent.mkdir(parents=True, exist_ok=True)
        (w["mac"] / rel).write_text(text)
    sh("git add -A && git commit -qm 'the owed files'", w["mac"], w["env"])
    w["main"] = sh(["git", "rev-parse", "main"], w["mac"], w["env"])
    fake = w["tmp"] / "bin"
    (fake / "uv").write_text(UV)
    (fake / "docker").write_text(DOCKER_LEFT)
    w["wrap"].write_text(LIVE_WRAP)
    w["harness"].write_text(json.dumps({"keep": KEEP + ["FAKE_LEFT"]}))
    return w


def order(w, owed=OWED, refs=("refs/heads/main",), extra=None) -> bytes:
    b = w["tmp"] / "live.bundle"
    b.unlink(missing_ok=True)
    sh(["git", "bundle", "create", "-q", str(b), *refs], w["mac"], w["env"])
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w") as tf:
        for name, data in [("in.bundle", b.read_bytes()), ("owed.txt", ("\n".join(owed) + "\n").encode()),
                           *(extra or [])]:
            info = tarfile.TarInfo(name)
            info.size = len(data)
            tf.addfile(info, io.BytesIO(data))
    return buf.getvalue()


def live(w, **kw):
    code, said = forced(w, "live", order(w, **kw))
    assert code == 0 and said["state"] == "started", said
    return said


def on_results(w, path):
    return sh(["git", "show", f"build-results:{path}"], w["clone"], w["env"])


def test_a_live_job_runs_each_owed_file_on_exactly_main_and_reports_each_files_own_counts(lw):
    w = lw
    said = live(w)
    assert said["holds_main"] == w["main"] and said["owed"] == len(OWED)
    r = done(w, said["id"], seconds=120)
    assert r["kind"] == "live" and r["commit"] == w["main"] and r["runner"] == "bc-1", r
    f = r["files"]
    assert f["tests/test_ok.py"] == {"group": "A", "tests": 2, "passed": 2, "failed": 0, "errors": 0, "skipped": 0,
                                     "skips": []}, f
    assert f["tests/test_red.py"]["passed"] == 1 and f["tests/test_red.py"]["failed"] == 1, f
    assert f["tests/test_skips.py"]["skipped"] == 1 and f["tests/test_skips.py"]["passed"] == 0, f
    assert f["tests/test_skips.py"]["skips"] == ["slow only"], f
    assert f["tests/test_shape.py"]["passed"] == 1, (f, (w["data"] / "jobs" / said["id"] / "log.txt").read_text()[-3000:])
    assert f["tests/services/api/test_kc.py"]["passed"] == 1, f
    assert f["tests/conformance/model_port/test_models.py"] == {**f["tests/conformance/model_port/test_models.py"],
                                                                "group": "B", "passed": 1, "failed": 0}, f
    assert r["verdict"] == "fail", r                     # test_red.py failed (and test_skips.py ran nothing)


def test_group_c_is_not_run_and_stays_owed(lw):
    r = done(lw, live(lw)["id"], seconds=120)
    assert "tests/harness/test_stack.py" not in r["files"], r
    assert "decides" in r["not_run"]["tests/harness/test_stack.py"], r


def test_its_result_and_log_go_back_only_through_the_backup_branch_with_no_fixture_value(lw):
    w = lw
    said = live(w)
    r = done(w, said["id"], seconds=120)
    path = f"live/{w['main']}/{said['id']}"
    assert json.loads(on_results(w, path + ".json"))["files"] == r["files"]
    log = on_results(w, path + ".log")
    assert "the store said [a CI fixture value]" in log, log[-2000:]
    for v in VALUES.values():
        assert v not in log and v not in on_results(w, path + ".json"), v
        assert v not in (w["docker_log"].read_text() if w["docker_log"].exists() else ""), v
    assert sh(["git", "ls-remote", str(w["origin"])], w["tmp"], w["env"]).count("refs/heads/") == 1  # nothing pushed


def test_each_group_starts_cis_stores_with_no_port_published_and_removes_them(lw):
    w = lw
    said = live(w)
    done(w, said["id"], seconds=120)
    calls = w["docker_log"].read_text().splitlines()
    runs = [c for c in calls if " run -d " in f" {c.split(' ', 1)[1]} "]
    images = {c.split()[-1] if c.split()[-1].count(":") or "@" in c else c for c in runs}
    for image in ("postgres:16", "arcadedata/arcadedb:26.10.1", "valkey/valkey:8.0", "clickhouse/clickhouse-server:25.8.33.6",
                  "opensearchproject/opensearch:2.17.1", "chrislusf/seaweedfs:4.48",
                  "mcr.microsoft.com/azure-storage/azurite:3.35.0", "quay.io/keycloak/keycloak:26.0",
                  f"ollama/ollama@sha256:{'a' * 64}", f"ghcr.io/speaches-ai/speaches@sha256:{'b' * 64}",
                  f"ghcr.io/berriai/litellm@sha256:{'c' * 64}"):
        assert any(image in c for c in runs), (image, runs)
    for c in runs:
        assert f"--label ospreyflow-build-live={said['id']}" in c and f"--network build-live-{said['id']}-" in c, c
        assert " -p " not in f" {c} " and "--publish" not in c, c
    for c in runs:
        name = c.split("--name ", 1)[1].split()[0]
        assert any(f" rm -fv {name}" in x for x in calls), name
    assert sum(" network create " in f" {c} " for c in calls) == 2 == sum(" network rm " in f" {c} " for c in calls)


def test_containers_left_after_a_group_make_the_run_an_error_that_pays_nothing(lw):
    w = lw
    code, said = forced(w, "live", order(w), FAKE_LEFT="1")
    r = done(w, said["id"], seconds=120)
    assert r["verdict"] == "error" and "containers left" in r["words"], r
    assert all(g["left"] == 1 for g in r["groups"]), r


def test_nothing_runs_unless_docker_is_this_accounts_own_rootless_daemon(lw, tmp_path):
    w = lw
    sock = f"/tmp/bcl-{os.getpid()}.sock"                                  # short: a unix socket path is limited
    s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    s.bind(sock)
    s.listen(1)
    try:
        code, said = forced(w, "live", order(w), harness={"sockets": [sock], "keep": KEEP + ["FAKE_LEFT"]})
        r = done(w, said["id"], seconds=60)
    finally:
        s.close()
        os.unlink(sock)
    assert r["verdict"] == "error" and "system Docker" in r["words"] and not r["files"], r
    calls = w["docker_log"].read_text() if w["docker_log"].exists() else ""
    assert " run -d " not in calls, "a store was started with the system Docker answering"


@pytest.mark.parametrize("make, reason", [
    (lambda w: b"not a tar", "order-shape"),
    (lambda w: order(w, extra=[("more.txt", b"x")]), "order-shape"),
    (lambda w: order(w, owed=["../secrets.py"]), "order-shape"),
    (lambda w: order(w, owed=["src/not_a_test.py"]), "order-shape"),
    (lambda w: order(w, owed=["Makefile"]), "order-shape"),          # a file of the commit, but not a test under tests/
    (lambda w: order(w, owed=[]), "order-shape"),
    (lambda w: order(w, owed=["tests/test_ok.py", "tests/test_ok.py"]), "order-shape"),
    (lambda w: order(w, owed=["tests/test_not_there.py"]), "order-shape"),
    (lambda w: order(w, refs=("refs/heads/main", "refs/heads/lane/slice-S1")), "bundle-shape"),
], ids=["not-a-tar", "a-third-member", "dot-dot", "not-under-tests", "a-file-not-a-test", "empty", "twice", "not-in-the-commit", "two-refs"])
def test_a_live_order_of_any_other_shape_is_refused_logged_and_runs_nothing(lw, make, reason):
    w = lw
    code, said = forced(w, "live", make(w))
    assert code == 3 and said["state"] == "refused" and said["reason"] == reason, said
    assert jobs(w) == [], "a job was made"
    assert reason in (w["data"] / "refusals.log").read_text()


def test_live_takes_no_words(lw):
    code, said = forced(lw, "live now", order(lw))
    assert code == 3 and said["reason"] == "shape", said
