#!/usr/bin/env python3
"""The build account's container checks and seats (the owner's file 017, items 1 and 2; the owner's answers of 24
and 25 November 2026): the forced command of the Mac's key to `ospreyflow_build` on the test server. No shell, six
verbs in all:

    (forced command)  checks <ID>     a git bundle on standard input, of exactly main's tip and one slice's tip (sent
                                      by early_warning.py at the moment it sends the early warning); the candidate is
                                      built as the Mac's merge builds it and checked in a detached job; prints
                                      {"state": "started", "id": <16 hex>, "holds_main": <main>} and returns at once
    (forced command)  gate <ID>       the owner's ask of 26 November 2026, item 2: a git bundle on standard input of
                                      exactly one ref, HEAD, the merge commit the Mac's merge made and will land (its
                                      first parent main as the Mac had it); today's full gate run on exactly that
                                      commit in a detached job, the merge made nowhere else; prints {"state": "started",
                                      "id": <16 hex>, "holds_main": <main>} and returns at once
    (forced command)  live            the owner's plan of 28 November 2026 (the owed live tests): one tar on standard
                                      input, of exactly in.bundle (one ref, refs/heads/main: main's tip as the Mac has
                                      it) and owed.txt (the owed live test files, one a line, each a file of that
                                      commit); the files run on exactly that commit in a detached job, group by group,
                                      each group with ci.yml's stores in this account's rootless Docker; prints
                                      {"state": "started", "id": <16 hex>, "holds_main": <main>, "owed": <n>} and
                                      returns at once. Its result (each file's tests: passed, failed, errors, skipped)
                                      and log go to `live/<COMMIT>/<ID>.json` and `.log` on build-results. It pays
                                      nothing: the Mac's owed.py pay reads it
    (forced command)  start <ID> builder|verifier
                                      017-2: one tar on standard input, of exactly in.bundle (main and lane/slice-<ID>)
                                      and order.json (the seat, part, round, prompt, model, effort, account and the
                                      records it reads); the seat's trees made in this account's clone, the seat run
                                      in a detached tmux session (seat-<ID>-<seat>) on the seats' own tmux server
                                      (tmux -L ospreyflow-seats), with the account's own environment, one seat
                                      per part; prints
                                      {"state": "started", "slice", "seat", "id"} and returns at once
    (forced command)  status <ID> builder|verifier
                                      the seat's state (none, running, done, failed, stopped), its id, tip, main,
                                      times and exit code, nothing else
    (forced command)  stop <ID> builder|verifier
                                      ends the seat's session; its work so far stays as committed
    runner.py _seat <ID> <seat>       the seat itself, in its tmux session: the line's run_seat.py on the order, then
                                      its result and records committed on the clone's seat-results branch (never
                                      reachable over SSH)
    runner.py _fwd <port>=<ip>:<port>... -- <command...>
                                      a live job's forwarder, inside its namespace (never reachable over SSH)
    runner.py _work                   the jobs, one at a time, as systemd-run starts them (never reachable over SSH:
                                      the forced command takes no arguments and reads only SSH_ORIGINAL_COMMAND)

SSH_ORIGINAL_COMMAND is matched whole; no part of it reaches a shell. Anything else is refused, and logged in
refusals.log by its reason and its length, never its text.

A job: a shared clone of this runner's own bare copy (data/source.git) at main's tip; `git merge --no-ff` of the
slice's tip; the slice's waiting scan rows applied in the merge commit (as merge_slice.py and the early warning do);
CI's Python (`uv sync --frozen`) and `npm ci`; then the container checks, TARGETS below, each the tree's gate lists.
They run in this account's own rootless Docker and nowhere else: the job sets DOCKER_HOST to this account's socket
itself (never taken from the caller), and nothing runs unless the system Docker's socket does not answer and
`docker info` answers as rootless.

A gate job: a shared clone at exactly the commit received (never merged here: the Mac made it, and main moves only to
it); CI's Python and Node, checked against the commit's own ci.yml, `uv sync --frozen` and `npm ci`; the closed store
ports and the merger's slot, as the Mac's gate sets them; then one make per target, each `ci` prerequisite but
core-check and client-name-check (its hashed list never leaves the Mac), each of Core's `check` targets (harness-a11y
only once proved here), and make test. Its result is in the early warning's shape (passed_targets, failing, not_run),
at `gates/<ID>/<COMMIT>.json` beside its log, so the Mac runs only what it does not prove, as for a counted early
warning. What the gate checks is the commit's own Makefiles: nothing here names a target.

A seat's work goes back the same way: the builder's commits on the clone's lane/slice-<ID>, and each seat's result
(seats/<ID>/<seat>-<id>.json, with the records it wrote) on the clone's local branch seat-results.

Results go back only through the backup repository: each is one JSON file, `results/<ID>/<TIP>.json`, committed by
plumbing on the local branch `build-results` of this account's clone (~/ospreyflow), which the backup timer pushes.
Nothing here pushes, and nothing is ever answered over SSH but "started" or a refusal. A result:
    {state, id, runner, slice, tip, main, tree, verdict, words, passed_targets, failing {targets, tests},
     not_run {targets}, steps [{target, exit, seconds}], seconds, finished}
verdict: "pass" (every container check the tree's gate lists ran and exited 0), "fail", "conflict" or "error"
(`words` says why; nothing counts).

Standard library only, Python 3.8 or later. Installed as the early warning's runner is: bin/ and data/ side by side
(data/ is fixed beside the code, never taken from the environment).
"""
from __future__ import annotations

import fcntl
import json
import os
import re
import secrets
import shutil
import socket
import subprocess
import sys
import time
from pathlib import Path

RUNNER = "bc-1"
HERE = Path(__file__).resolve().parent
WORK = HERE.parent / "data"
SOURCE = WORK / "source.git"
JOBS = WORK / "jobs"
REFUSALS = WORK / "refusals.log"
CLONE = Path.home() / "ospreyflow"
RESULTS_BRANCH = "build-results"
#: A part's name as the early warning sends it (protocol.SLICE_PATTERN), a capital first: AD1c, PL7f, IS5a0.
SLICE = re.compile(r"\A[A-Z][A-Za-z0-9]{0,15}\Z")
SHA = re.compile(r"\A[0-9a-f]{40}\Z")
SEAT_VERBS = ("start", "stop", "status")  # 017-2
MAX_BUNDLE = 2 * 1024 ** 3
MAX_QUEUE = 20
#: How a job is started: systemd-run in the account's own user manager (it outlives the SSH session, under the
#: account's caps), or "direct" (the line's tests). WORKER is the command that runs the jobs.
LAUNCH = "systemd-run"
WORKER = [sys.executable, str(Path(__file__).resolve()), "_work"]
#: (makefile folder, gate target, target): the gate's container checks, in the order they run.
TARGETS = (
    [("OspreyFlow_Build", "ci", t) for t in ("opentofu-check", "chart-check", "cp-policy-check")]
    + [("OspreyFlow_Core", "check", t) for t in (
        "trivy", "trivy-image-ingest", "trivy-image-api", "trivy-image-workspace", "trivy-image-harness",
        "trivy-image-ner", "trivy-image-worker", "trivy-image-report-sync", "trivy-image-superset",
        "trivy-image-laurium", "harness-a11y")]
)
#: harness-a11y runs here only once demo-server has proved its browser runs in this account (the owner's answer of
#: 25 November 2026): this file, beside the runner and root's as the code is, says so. Without it the check is not
#: run, the result does not name it, and the Mac keeps it.
A11Y_READY = HERE / "harness-a11y.ready"
TARGET_SECONDS = 3600
#: The gate job (the owner's ask of 26 November 2026, item 2). The Mac's gate's closed store ports and its lane, as
#: merge_slice.OFFLINE_PORTS and GATE_LANE give them; the targets that never run here (client-name-check reads the
#: owner's hashed client list, which never leaves the Mac); make test's slowest steps are bounded by TEST_SECONDS.
GATE_OFFLINE_PORTS = {"ARCADEDB_HTTP_PORT": "59991", "POSTGRES_PORT": "59992", "VALKEY_PORT": "59993",
                      "CLICKHOUSE_HTTP_PORT": "59994"}
GATE_LANE = "merger"
MAC_KEEPS = {"client-name-check": "the owner's hashed client list never leaves the Mac"}
TEST_SECONDS = 3 * 3600
GATES_PATH = "gates/%s/%s"
MAX_LOG = 8 * 1024 ** 2
FAILED_TEST = re.compile(r"^(?:FAILED|ERROR) (\S+)|^\s*(?:FAIL|\u2718|\u00d7)\s+(\S+.*)$")
MAKE_ERROR = re.compile(r"^make(?:\[\d+\])?: \*\*\* \[(?:[^\]]*?:\s*)?([\w./-]+)\] Error \d+")
DOCKER_SKIP = re.compile(r"^SKIPPED \[\d+\] ([^:\s]+):\d+: a server-only test: it calls the docker CLI")
ANSI = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]")
SYSTEM_SOCKETS = ("/var/run/docker.sock", "/run/docker.sock")
#: What a job keeps of its own environment; DOCKER_HOST is set by the job itself. Under systemd-run (as installed) a
#: job starts from the build account's own user environment, not its caller's: the forced command hands it nothing,
#: and its PATH is the account's own (demo-server, 26 November 2026). Only LAUNCH = "direct", the tests' stand-in,
#: starts it from the caller's.
KEPT = ("PATH", "HOME", "LANG", "XDG_RUNTIME_DIR", "USER", "LOGNAME")
#: A seat's environment (demo-server, 26 November 2026): the build account's own, as a job's is, never the SSH
#: session's (whose PATH lacks ~/.local/bin, where uv and trivy are). It is read from the account's user manager, the
#: environment systemd-run gives a job, and only KEPT of it is kept. A seat does not start without its PATH.
OWN_ENV = ["systemctl", "--user", "show-environment"]
#: A seat's tmux server: its own socket, never the account's default server, which the away sessions share
#: (demo-server, 26 November 2026). Watched from root: sudo -u ospreyflow_build tmux -L ospreyflow-seats ls.
TMUX = "tmux"
SEAT_SOCKET = "ospreyflow-seats"


class Stop(Exception):
    def __init__(self, verdict: str, words: str):
        super().__init__(words)
        self.verdict, self.words = verdict, words


def now() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def say(data: dict, code: int) -> int:
    print(json.dumps(data), flush=True)
    return code


def refuse(reason: str, received: str | None = None, **words) -> int:
    WORK.mkdir(parents=True, exist_ok=True)
    with REFUSALS.open("a") as fh:
        fh.write("%s\t%s\t%s\n" % (now(), reason, len(received) if received is not None else "-"))
    return say({"state": "refused", "reason": reason, **words}, 3)


def git_env() -> dict:
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_") or k.startswith("GIT_CONFIG")}
    env.update(GIT_AUTHOR_NAME="ospreyflow_build", GIT_AUTHOR_EMAIL="build@ospreyflow-test.invalid",
               GIT_COMMITTER_NAME="ospreyflow_build", GIT_COMMITTER_EMAIL="build@ospreyflow-test.invalid")
    return env


def git(args: list, cwd: Path = SOURCE, check: bool = True, env: dict | None = None, input: str | None = None) -> str:
    p = subprocess.run(["git", *args], cwd=str(cwd), capture_output=True, text=True, env=env or git_env(), input=input)
    if check and p.returncode != 0:
        raise Stop("error", "git %s failed: %s" % (args[0], (p.stderr or p.stdout).strip()[:200]))
    return p.stdout.strip()


# ------------------------------------------------------------------ the forced command


def receive(dest: Path) -> bool:
    """Standard input into dest, up to MAX_BUNDLE; False when it is larger."""
    n = 0
    with dest.open("wb") as fh:
        while True:
            chunk = sys.stdin.buffer.read(1 << 20)
            if not chunk:
                return True
            n += len(chunk)
            if n > MAX_BUNDLE:
                return False
            fh.write(chunk)


def pending() -> list:
    """The jobs received and not yet done, oldest first."""
    if not JOBS.is_dir():
        return []
    jobs = [j for j in JOBS.iterdir() if (j / "job.json").is_file() and not (j / "result.json").exists()]
    return sorted(jobs, key=lambda j: (j / "job.json").stat().st_mtime_ns)


def launch(rid: str) -> None:
    env = {k: v for k, v in os.environ.items() if k in KEPT}
    out = subprocess.DEVNULL
    if LAUNCH == "direct":
        subprocess.Popen(WORKER, env=env, stdin=out, stdout=out, stderr=out, start_new_session=True)
    else:
        subprocess.run(["systemd-run", "--user", "--quiet", "--collect", "--unit", "build-checks-" + rid, *WORKER],
                       env=env, stdin=out, stdout=out, stderr=out)


def do_checks(slice_id: str) -> int:
    WORK.mkdir(parents=True, exist_ok=True)
    if not SOURCE.is_dir():
        git(["init", "-q", "--bare", str(SOURCE)], cwd=WORK)
    if len(pending()) >= MAX_QUEUE:
        return refuse("busy", words="%d jobs are waiting" % MAX_QUEUE)
    rid = secrets.token_hex(8)
    job = JOBS / rid
    job.mkdir(parents=True)
    bundle = job / "in.bundle"
    try:
        if not receive(bundle):
            return refuse("too-large")
        heads = {}
        for line in git(["bundle", "list-heads", str(bundle)], check=False).splitlines():
            sha, _, ref = line.partition(" ")
            heads[ref] = sha
        others = [r for r in heads if r != "refs/heads/main"]
        if "refs/heads/main" not in heads or len(others) != 1 or not others[0].startswith("refs/heads/") or \
                not all(SHA.match(h) for h in heads.values()):
            return refuse("bundle-shape", words="a bundle of exactly main and one slice branch")
        if subprocess.run(["git", "bundle", "verify", "-q", str(bundle)], cwd=str(SOURCE), capture_output=True,
                          env=git_env()).returncode != 0:
            return refuse("bundle-prerequisites")
        git(["fetch", "-q", str(bundle), "+refs/heads/*:refs/jobs/%s/*" % rid])
        main, tip = heads["refs/heads/main"], heads[others[0]]
        git(["update-ref", "refs/heads/main", main])  # what this copy holds, for the Mac's next, smaller bundle
        (job / "job.json").write_text(json.dumps({"slice": slice_id, "tip": tip, "main": main, "received": now()}))
    except Stop:
        return refuse("bundle-unreadable")
    finally:
        if bundle.exists():
            bundle.unlink()
        if not (job / "job.json").exists():
            shutil.rmtree(job, ignore_errors=True)
    launch(rid)
    return say({"state": "started", "id": rid, "holds_main": main}, 0)


def do_gate(slice_id: str) -> int:
    """The owner's ask of 26 November 2026, item 2: a bundle of exactly HEAD, a merge commit whose first parent is main
    as the Mac had it; today's full gate on exactly that commit, in a detached job, as `checks` runs its job."""
    WORK.mkdir(parents=True, exist_ok=True)
    if not SOURCE.is_dir():
        git(["init", "-q", "--bare", str(SOURCE)], cwd=WORK)
    if len(pending()) >= MAX_QUEUE:
        return refuse("busy", words="%d jobs are waiting" % MAX_QUEUE)
    rid = secrets.token_hex(8)
    job = JOBS / rid
    job.mkdir(parents=True)
    bundle = job / "in.bundle"
    try:
        if not receive(bundle):
            return refuse("too-large")
        heads = {}
        for line in git(["bundle", "list-heads", str(bundle)], check=False).splitlines():
            sha, _, ref = line.partition(" ")
            heads[ref] = sha
        if list(heads) != ["HEAD"] or not SHA.match(heads["HEAD"]):
            return refuse("bundle-shape", words="a bundle of exactly one ref, HEAD: the merge commit to gate")
        if subprocess.run(["git", "bundle", "verify", "-q", str(bundle)], cwd=str(SOURCE), capture_output=True,
                          env=git_env()).returncode != 0:
            return refuse("bundle-prerequisites")
        git(["fetch", "-q", str(bundle), "HEAD:refs/jobs/%s/gate" % rid])
        commit = heads["HEAD"]
        parents = git(["rev-list", "--parents", "-n", "1", commit]).split()[1:]
        if len(parents) != 2:
            return refuse("bundle-shape", words="HEAD is not a merge commit (main and the slice's tip)")
        main = parents[0]
        git(["update-ref", "refs/heads/main", main])  # what this copy holds, for the Mac's next, smaller bundle
        (job / "job.json").write_text(json.dumps({"kind": "gate", "slice": slice_id, "commit": commit, "main": main,
                                                  "tip": parents[1], "received": now()}))
    except Stop:
        return refuse("bundle-unreadable")
    finally:
        if bundle.exists():
            bundle.unlink()
        if not (job / "job.json").exists():
            for ref in git(["for-each-ref", "--format=%(refname)", "refs/jobs/%s/" % rid], check=False).split():
                git(["update-ref", "-d", ref], check=False)
            shutil.rmtree(job, ignore_errors=True)
    launch(rid)
    return say({"state": "started", "id": rid, "holds_main": main}, 0)


def forced(cmd: str) -> int:
    parts = cmd.split(" ")
    if len(parts) == 2 and parts[0] == "checks" and SLICE.match(parts[1]):
        return do_checks(parts[1])
    if len(parts) == 2 and parts[0] == "gate" and SLICE.match(parts[1]):
        return do_gate(parts[1])
    if parts == ["live"]:
        return do_live()
    if len(parts) == 3 and parts[0] in SEAT_VERBS and SLICE.match(parts[1]) and parts[2] in SEAT_KINDS:
        return {"start": do_start, "stop": seat_stop, "status": seat_status}[parts[0]](parts[1], parts[2])
    return refuse("shape", cmd)


# ------------------------------------------------------------------ 017-2: seats on this server

#: Each seat's folder: its order, its status, its records, and the trees it works in (the builder's worktree of the
#: clone on lane/slice-<ID>; the verifier's, detached at the tip; main's tree beside them).
SEATS = WORK / "seats"
SEAT_KINDS = ("builder", "verifier")
SEAT_RESULTS_BRANCH = "seat-results"
MAX_ORDER = 1024 ** 2
ORDER_KEYS = {"seat", "slice", "round", "prompt", "model", "effort", "account", "records"}
RECORD_NAME = re.compile(r"\A[a-z][a-z0-9-]{0,40}\.json\Z")
#: How a seat is run: the line's own run_seat.py, given the order (its --order mode), from the seat's main tree, made
#: at exactly the main the Mac sent with the order; never the copy in the clone's own working tree, which the runner
#: never checks out and so stays as first cloned (GG3a's verifier, 26 November 2026: the clone's older run_seat.py
#: had no --order and read the order's path as a seat). SEAT_RUN is None but in the line's tests, which stand it in.
SEAT_LINE = "OspreyFlow_Build/scripts/slice_line/run_seat.py"
SEAT_RUN = None
SEAT_WORKER = [sys.executable, str(Path(__file__).resolve()), "_seat"]


def seat_dir(slice_id: str, seat: str) -> Path:
    return SEATS / ("%s-%s" % (slice_id, seat))


def seat_session(slice_id: str, seat: str) -> str:
    return "seat-%s-%s" % (slice_id, seat)


def seat_tmux(*args: str) -> list:
    """A tmux command on the seats' own server (SEAT_SOCKET), never the account's default one."""
    return [TMUX, "-L", SEAT_SOCKET, *args]


def seat_env() -> dict:
    """The build account's own environment for a seat (OWN_ENV, its user manager's), KEPT of it only. Raises Stop
    when it cannot be read or names no PATH: a seat never starts with the SSH session's."""
    try:
        p = subprocess.run(OWN_ENV, capture_output=True, text=True, timeout=30,
                           env={k: v for k, v in os.environ.items() if k in KEPT})
    except (OSError, subprocess.TimeoutExpired) as e:
        raise Stop("no-own-environment", "the account's own environment could not be read (%s)" % type(e).__name__)
    if p.returncode != 0:
        raise Stop("no-own-environment", "the account's own environment could not be read (exit %d)" % p.returncode)
    env = {}
    for line in p.stdout.splitlines():
        k, eq, v = line.partition("=")
        if eq and k in KEPT and not v.startswith("$'"):
            env[k] = v
    if not env.get("PATH"):
        raise Stop("no-own-environment", "the account's own environment names no PATH")
    return env


def seat_alive(slice_id: str, seat: str) -> bool:
    """The seat's session is running: its tmux session (or, launched directly, its process group)."""
    if LAUNCH == "direct":
        pid = (read_json(seat_dir(slice_id, seat) / "pid.json") or {}).get("pid")
        if not isinstance(pid, int):
            return False
        try:
            os.killpg(pid, 0)
            return True
        except OSError:
            return False
    return subprocess.run(seat_tmux("has-session", "-t", "=" + seat_session(slice_id, seat)),
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0


def read_json(p: Path):
    try:
        return json.loads(p.read_text())
    except (OSError, ValueError):
        return None


def set_status(slice_id: str, seat: str, **fields) -> dict:
    d = seat_dir(slice_id, seat)
    st = {**(read_json(d / "status.json") or {}), **fields, "at": now()}
    tmp = d / "status.json.tmp"
    tmp.write_text(json.dumps(st) + "\n")
    tmp.replace(d / "status.json")
    return st


def read_order(tar_path: Path, slice_id: str, seat: str, into: Path):
    """The tar's two members, and nothing else: in.bundle and order.json, each a regular file. The order checked key by
    key; Stop("order-shape") otherwise."""
    import tarfile
    try:
        with tarfile.open(str(tar_path), "r:") as tf:
            members = tf.getmembers()
            names = sorted(m.name for m in members)
            if names != ["in.bundle", "order.json"] or not all(m.isreg() for m in members):
                raise Stop("order-shape", "a tar of in.bundle and order.json, regular files, nothing else")
            by = {m.name: m for m in members}
            if by["order.json"].size > MAX_ORDER:
                raise Stop("order-shape", "order.json is larger than %d bytes" % MAX_ORDER)
            order = json.loads(tf.extractfile(by["order.json"]).read().decode())
            with (into / "in.bundle").open("wb") as out:
                shutil.copyfileobj(tf.extractfile(by["in.bundle"]), out)
    except (tarfile.TarError, ValueError, UnicodeDecodeError, OSError):
        raise Stop("order-shape", "not a readable tar with a JSON order") from None
    ok = (isinstance(order, dict) and set(order) <= ORDER_KEYS and order.get("seat") == seat
          and order.get("slice") == slice_id and isinstance(order.get("round"), int) and order["round"] >= 1
          and isinstance(order.get("prompt"), str) and order["prompt"].strip()
          and re.fullmatch(r"[a-z0-9.-]{1,40}", str(order.get("model", "")))
          and re.fullmatch(r"[a-z]{1,16}", str(order.get("effort", "")))
          and re.fullmatch(r"[a-z][a-z0-9-]{0,30}", str(order.get("account", "")))
          and isinstance(order.get("records", {}), dict)
          and all(RECORD_NAME.match(k) and isinstance(v, (dict, list)) for k, v in order.get("records", {}).items()))
    if not ok:
        raise Stop("order-shape", "the order's keys or values are not an order's")
    return order


def clone_git(args: list, check: bool = True) -> str:
    return git(args, cwd=CLONE, check=check)


def do_start(slice_id: str, seat: str) -> int:
    WORK.mkdir(parents=True, exist_ok=True)
    if not SOURCE.is_dir():
        git(["init", "-q", "--bare", str(SOURCE)], cwd=WORK)
    for other in SEAT_KINDS:
        if seat_alive(slice_id, other):
            return refuse("seat-running", words="the %s of %s is running" % (other, slice_id))
    try:
        env = seat_env()
    except Stop as e:
        return refuse(e.verdict, words=e.words)
    d = seat_dir(slice_id, seat)
    d.mkdir(parents=True, exist_ok=True)
    rid = secrets.token_hex(8)
    tar_path = d / "in.tar"
    branch = "refs/heads/lane/slice-%s" % slice_id
    try:
        if not receive(tar_path):
            return refuse("too-large")
        order = read_order(tar_path, slice_id, seat, d)
        heads = {}
        for line in git(["bundle", "list-heads", str(d / "in.bundle")], check=False).splitlines():
            sha, _, ref = line.partition(" ")
            heads[ref] = sha
        if sorted(heads) != sorted(["refs/heads/main", branch]) or not all(SHA.match(h) for h in heads.values()):
            raise Stop("bundle-shape", "a bundle of exactly main and lane/slice-%s" % slice_id)
        if subprocess.run(["git", "bundle", "verify", "-q", str(d / "in.bundle")], cwd=str(SOURCE),
                          capture_output=True, env=git_env()).returncode != 0:
            raise Stop("bundle-prerequisites", "")
        git(["fetch", "-q", str(d / "in.bundle"), "+refs/heads/*:refs/seats/%s/*" % rid])
        git(["update-ref", "refs/heads/main", heads["refs/heads/main"]])
        main, tip = heads["refs/heads/main"], heads[branch]
        clone_git(["fetch", "-q", str(SOURCE), "+refs/seats/%s/*:refs/line/seats/%s/*" % (rid, rid)])
        have = clone_git(["rev-parse", "-q", "--verify", branch], check=False)
        if have and have != tip and subprocess.run(["git", "merge-base", "--is-ancestor", have, tip], cwd=str(CLONE),
                                                   env=git_env()).returncode != 0:
            raise Stop("server-ahead", "this clone's lane/slice-%s holds work the Mac has not fetched (%s): the Mac "
                                       "fetches it from the backup repository first" % (slice_id, have[:10]))
        trees = {}
        for name, ref in (("main", main), ("wt" if seat == "builder" else "vt", tip)):
            t = d / name
            if t.exists():
                if clone_git(["-C", str(t), "status", "--porcelain"], check=False):
                    raise Stop("dirty-tree", "%s has uncommitted work from an earlier seat; the owner looks" % t)
                clone_git(["worktree", "remove", "--force", str(t)], check=False)
                shutil.rmtree(t, ignore_errors=True)
            trees[name] = t
        clone_git(["worktree", "prune"], check=False)
        if seat == "builder":
            clone_git(["update-ref", branch, tip, *([have] if have else [])])
            clone_git(["worktree", "add", "-q", str(trees["wt"]), "lane/slice-%s" % slice_id])
        else:
            clone_git(["worktree", "add", "-q", "--detach", str(trees["vt"]), tip])
        clone_git(["worktree", "add", "-q", "--detach", str(trees["main"]), main])
        (d / "records").mkdir(exist_ok=True)
        for name, value in order.get("records", {}).items():
            (d / "records" / name).write_text(json.dumps(value, indent=1) + "\n")
        order.update(id=rid, main=main, tip=tip, trees={k: str(v) for k, v in trees.items()}, received=now())
        (d / "order.json").write_text(json.dumps(order, indent=1) + "\n")
    except Stop as e:
        return refuse(e.verdict, words=e.words)
    finally:
        for f in ("in.tar", "in.bundle"):
            if (d / f).exists():
                (d / f).unlink()
    for f in ("result.json", "pid.json"):
        if (d / f).exists():
            (d / f).unlink()
    set_status(slice_id, seat, state="running", id=rid, tip=tip, main=main, started=now(), finished=None)
    launch_seat(slice_id, seat, env)
    return say({"state": "started", "slice": slice_id, "seat": seat, "id": rid}, 0)


def launch_seat(slice_id: str, seat: str, env: dict) -> None:
    """The seat started with exactly env (seat_env: the account's own), in its own tmux server. `env -i` sets it
    whatever environment that server was started with."""
    out = subprocess.DEVNULL
    if LAUNCH == "direct":
        p = subprocess.Popen([*SEAT_WORKER, slice_id, seat], env=env, stdin=out, stdout=out, stderr=out,
                             start_new_session=True)
        (seat_dir(slice_id, seat) / "pid.json").write_text(json.dumps({"pid": p.pid}))
    else:
        subprocess.run(seat_tmux("new-session", "-d", "-s", seat_session(slice_id, seat), "--", "/usr/bin/env", "-i",
                                 *("%s=%s" % kv for kv in sorted(env.items())), *SEAT_WORKER, slice_id, seat),
                       env=env, stdin=out, stdout=out, stderr=out)


def seat_command(order: dict) -> list:
    """run_seat.py in its --order mode, from the seat's main tree (the main the Mac sent), not the clone's own."""
    if SEAT_RUN:
        return list(SEAT_RUN)
    return [sys.executable, str(Path(order["trees"]["main"]) / SEAT_LINE), "--order"]


def run_seat(slice_id: str, seat: str) -> int:
    """The seat itself (in its tmux session): the line's run_seat.py on the order, then its result and its records
    committed on seat-results, and the status set."""
    d = seat_dir(slice_id, seat)
    order = read_json(d / "order.json") or {}
    t0 = time.monotonic()
    with (d / "seat.log").open("w") as log:
        code = subprocess.run([*seat_command(order), str(d / "order.json")], cwd=order.get("trees", {}).get(
            "wt" if seat == "builder" else "vt", str(d)), stdout=log, stderr=log).returncode
    st = read_json(d / "status.json") or {}
    if st.get("state") == "stopped":
        return 0
    tip = clone_git(["rev-parse", "refs/heads/lane/slice-%s" % slice_id], check=False) if seat == "builder" \
        else order.get("tip")
    result = {"state": "done", "id": order.get("id"), "runner": RUNNER, "slice": slice_id, "seat": seat,
              "round": order.get("round"), "main": order.get("main"), "tip_before": order.get("tip"), "tip": tip,
              "exit": code, "seconds": int(time.monotonic() - t0), "finished": now(),
              "session": read_json(d / "records" / "session.json"),
              "records": {p.name: read_json(p) for p in sorted((d / "records").glob("*.json"))}}
    try:
        commit_result(SEAT_RESULTS_BRANCH, "seats/%s/%s-%s.json" % (slice_id, seat, order.get("id")), result,
                      "seat: %s's %s, round %s, at %s: exit %s (%s)" % (slice_id, seat, order.get("round"),
                                                                       str(tip)[:10], code, order.get("id")))
        state = "done" if code == 0 else "failed"
    except Exception as e:  # noqa: BLE001 - a result it cannot record is the runner's fault, said in the status
        state, result = "failed", {**result, "words": "the result could not be recorded: %s" % type(e).__name__}
    (d / "result.json").write_text(json.dumps(result, indent=1) + "\n")
    set_status(slice_id, seat, state=state, finished=now(), exit=code, tip=tip)
    return 0


def seat_status(slice_id: str, seat: str) -> int:
    st = read_json(seat_dir(slice_id, seat) / "status.json")
    if not st:
        return say({"state": "none", "slice": slice_id, "seat": seat}, 0)
    if st.get("state") == "running" and not seat_alive(slice_id, seat):
        st = set_status(slice_id, seat, state="failed", finished=now(),
                        words="the seat's session ended without its result")
    keep = ("state", "id", "tip", "main", "started", "finished", "exit", "words")
    return say({"slice": slice_id, "seat": seat, **{k: st[k] for k in keep if st.get(k) is not None}}, 0)


def seat_stop(slice_id: str, seat: str) -> int:
    st = read_json(seat_dir(slice_id, seat) / "status.json")
    if not st or st.get("state") != "running":
        return refuse("not-running", words="no %s of %s is running" % (seat, slice_id))
    set_status(slice_id, seat, state="stopped", finished=now())
    if LAUNCH == "direct":
        pid = (read_json(seat_dir(slice_id, seat) / "pid.json") or {}).get("pid")
        if isinstance(pid, int):
            try:
                os.killpg(pid, 15)
            except OSError:
                pass
    else:
        subprocess.run(seat_tmux("kill-session", "-t", "=" + seat_session(slice_id, seat)), stdout=subprocess.DEVNULL,
                       stderr=subprocess.DEVNULL)
    return say({"state": "stopped", "slice": slice_id, "seat": seat, "id": st.get("id")}, 0)


# ------------------------------------------------------------------ Docker: this account's own, never the system's


def own_socket() -> str:
    run = os.environ.get("XDG_RUNTIME_DIR") or "/run/user/%d" % os.getuid()
    return "unix://%s/docker.sock" % run.rstrip("/")


def answers(path: str) -> bool:
    s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    s.settimeout(2)
    try:
        s.connect(path)
        return True
    except OSError:
        return False
    finally:
        s.close()


def job_env() -> dict:
    """The job's environment: the few plain variables (KEPT) of the environment it started in, which under systemd-run
    is the build account's own, never the forced command's caller's; and DOCKER_HOST this account's own socket."""
    env = {k: v for k, v in os.environ.items() if k in KEPT}
    env["DOCKER_HOST"] = own_socket()
    return env


def docker_check(env: dict) -> None:
    """Nothing runs unless Docker is this account's rootless daemon: the system Docker's socket not answering, and
    `docker info` on the job's own DOCKER_HOST answering as rootless."""
    for path in SYSTEM_SOCKETS:
        if answers(path):
            raise Stop("error", "the system Docker's socket %s answers this account; nothing was run" % path)
    p = subprocess.run(["docker", "info", "--format", "{{json .SecurityOptions}}"], capture_output=True, text=True,
                       env=env)
    if p.returncode != 0 or "rootless" not in p.stdout:
        raise Stop("error", "docker info does not answer as rootless on this account's socket (%s); nothing was run"
                   % (p.stderr or p.stdout).strip()[:160])


# ------------------------------------------------------------------ the candidate, as the Mac's merge builds it


def gate_targets(tree: Path, folder: str, gate: str) -> list:
    """The prerequisites of `gate` in the tree's own Makefile (one line, `gate: a b c`)."""
    try:
        text = (tree / folder / "Makefile").read_text()
    except OSError:
        return []
    m = re.search(r"^%s:([^\n=]*)$" % re.escape(gate), text, re.M)
    return m.group(1).split() if m else []


def apply_scan_rows(tree: Path, slice_id: str) -> None:
    """merge_slice.apply_scan_rows' change to the merge commit: the rows appended, the rows file removed, amended."""
    rows_file = tree / ("OspreyFlow_Build/process/lanes/v062/scan_rows/%s.tsv" % slice_id)
    if not rows_file.is_file():
        return
    lines = [ln for ln in rows_file.read_text().splitlines() if ln.strip() and not ln.startswith("#")]
    map_file = tree / "OspreyFlow_Build/scripts/slice_line/scan_map.tsv"
    text = map_file.read_text()
    map_file.write_text(text + ("" if text.endswith("\n") else "\n") + "".join(ln + "\n" for ln in lines))
    git(["add", "--", str(map_file.relative_to(tree))], cwd=tree)
    git(["rm", "-q", "--", str(rows_file.relative_to(tree))], cwd=tree)
    git(["commit", "-q", "--amend", "--no-edit"], cwd=tree)


def candidate(tree: Path, main: str, slice_id: str, tip: str) -> str:
    """The candidate checked out at `tree` (a shared clone of the runner's copy, no remote kept); its tree hash."""
    git(["clone", "-q", "--shared", "--no-checkout", str(SOURCE), str(tree)], cwd=WORK)
    git(["-C", str(tree), "remote", "remove", "origin"], cwd=WORK)
    git(["-C", str(tree), "checkout", "-q", "--detach", main], cwd=WORK)
    msg = "merge: slice %s (build checks) %s\n\nSlice-Merge: %s\nSlice-Tip: %s" % (slice_id, tip[:10], slice_id, tip)
    m = subprocess.run(["git", "merge", "--no-ff", "-q", "-m", msg, tip], cwd=str(tree), capture_output=True,
                       text=True, env=git_env())
    if m.returncode != 0:
        raise Stop("conflict", "the slice does not merge cleanly onto main")
    apply_scan_rows(tree, slice_id)
    return git(["rev-parse", "HEAD^{tree}"], cwd=tree)


def environment(tree: Path, env: dict, log) -> dict:
    """The tree's own environment, as the gate's: CI's Python (`uv sync --frozen`) and `npm ci` in Core."""
    py = re.findall(r"^\s*UV_PYTHON:\s*[\"']?([0-9][0-9.]*)", (tree / ".github/workflows/ci.yml").read_text(), re.M)
    if len(set(py)) != 1:
        raise Stop("error", "ci.yml names %d UV_PYTHON values; exactly one is needed" % len(set(py)))
    env = {**env, "UV_PYTHON": py[0]}
    for cmd in (["uv", "sync", "--frozen"], ["npm", "ci", "--no-audit", "--no-fund"]):
        log.write("\n$ %s\n" % " ".join(cmd))
        log.flush()
        p = subprocess.run(cmd, cwd=str(tree / "OspreyFlow_Core"), stdout=log, stderr=subprocess.STDOUT, env=env)
        if p.returncode != 0:
            raise Stop("error", "building the environment failed at: %s" % " ".join(cmd[:2]))
    return env


def run_targets(tree: Path, env: dict, log, result: dict) -> None:
    steps, passed, failing, not_run = [], [], [], []
    for folder, gate, target in TARGETS:
        if target not in gate_targets(tree, folder, gate):
            not_run.append({"name": target, "why": "not in this tree's %s" % gate})
            continue
        if target == "harness-a11y" and not A11Y_READY.is_file():
            not_run.append({"name": target, "why": "not proved on this server (no bin/harness-a11y.ready); the Mac keeps it"})
            continue
        log.write("\n$ make -C %s %s\n" % (folder, target))
        log.flush()
        t0 = time.monotonic()
        try:
            code = subprocess.run(["make", "-C", folder, target], cwd=str(tree), stdout=log, stderr=subprocess.STDOUT,
                                  env=env, timeout=TARGET_SECONDS).returncode
        except subprocess.TimeoutExpired:
            code = 124
        steps.append({"target": target, "exit": code, "seconds": int(time.monotonic() - t0)})
        (passed if code == 0 else failing).append(target)
    result.update(steps=steps, passed_targets=passed, failing={"targets": failing, "tests": []},
                  not_run={"targets": not_run})
    result["verdict"] = "pass" if steps and not failing else "fail"
    if not steps:
        result.update(verdict="error", words="the tree's gate lists none of the container checks")


# ------------------------------------------------------------------ the gate job: today's full gate on one commit


def ci_value(tree: Path, pattern: str, what: str) -> str:
    try:
        found = set(re.findall(pattern, (tree / ".github/workflows/ci.yml").read_text(), re.M))
    except OSError:
        found = set()
    if len(found) != 1:
        raise Stop("error", "ci.yml names %d %s values; the gate needs exactly one" % (len(found), what))
    return found.pop()


def lane_slot(tree: Path, lane: str = GATE_LANE) -> str:
    try:
        lines = (tree / "OspreyFlow_Build/scripts/lane_ports.tsv").read_text().splitlines()
    except OSError:
        lines = []
    for ln in lines:
        parts = ln.split("\t")
        if not ln.startswith("#") and len(parts) >= 2 and parts[0] == lane:
            return parts[1].strip()
    raise Stop("error", "lane_ports.tsv gives the %s lane no slot" % lane)


def closed_ports_in_use() -> list:
    """The Mac's gate's closed store ports must be closed here too: a listener on one is a store the gate could reach."""
    used = []
    for name, port in GATE_OFFLINE_PORTS.items():
        with socket.socket() as sk:
            sk.settimeout(1)
            if sk.connect_ex(("127.0.0.1", int(port))) == 0:
                used.append("%s %s" % (name, port))
    return used


def gate_tree(tree: Path, commit: str) -> str:
    """Exactly the commit received, checked out as a clone of its own; its tree hash."""
    git(["clone", "-q", "--shared", "--no-checkout", str(SOURCE), str(tree)], cwd=WORK)
    git(["-C", str(tree), "remote", "remove", "origin"], cwd=WORK)
    git(["-C", str(tree), "checkout", "-q", "--detach", commit], cwd=WORK)
    if git(["rev-parse", "HEAD"], cwd=tree) != commit:
        raise Stop("error", "the checkout is not the commit received")
    return git(["rev-parse", "HEAD^{tree}"], cwd=tree)


def gate_env(tree: Path, env: dict, log) -> dict:
    """merge_slice.ci_env's environment, built here: CI's Node major on PATH, CI's Python for uv, the closed store
    ports, the merger's slot; then `uv sync --frozen` and `npm ci` (environment()) and the venv's Python checked."""
    major = ci_value(tree, r"node-version:\s*[\"']?(\d+)", "node-version")
    said = subprocess.run(["node", "--version"], capture_output=True, text=True, env=env)
    if said.returncode != 0 or not said.stdout.startswith("v%s." % major):
        raise Stop("error", "this account's node is %s, not ci.yml's Node %s" % (said.stdout.strip() or "missing", major))
    used = closed_ports_in_use()
    if used:
        raise Stop("error", "a closed store port is listening on this server (%s): nothing was run" % ", ".join(used))
    env = {**env, **GATE_OFFLINE_PORTS, "OSPREY_PORTS_SLOT": lane_slot(tree)}
    env = environment(tree, env, log)
    py = tree / "OspreyFlow_Core/.venv/bin/python"
    said = subprocess.run([str(py), "--version"], capture_output=True, text=True) if py.is_file() else None
    if not said or not (said.stdout + said.stderr).strip().startswith("Python %s." % env["UV_PYTHON"]):
        raise Stop("error", "the gate's venv is not ci.yml's Python %s" % env["UV_PYTHON"])
    return env


def gate_steps(tree: Path, result: dict) -> list:
    """(name, target, command) for each target today's full gate runs, from the commit's own Makefiles: each `ci`
    prerequisite but core-check, each of Core's `check` targets for core-check, and make test. What never runs here
    is named not run, and the Mac runs it."""
    steps, not_run = [], result["not_run"]["targets"]
    for t in gate_targets(tree, "OspreyFlow_Build", "ci"):
        if t == "core-check":
            for ct in gate_targets(tree, "OspreyFlow_Core", "check"):
                if ct == "harness-a11y" and not A11Y_READY.is_file():
                    not_run.append({"name": ct, "why": "not proved on this server (no bin/harness-a11y.ready)"})
                else:
                    steps.append(("make -C ../OspreyFlow_Core " + ct, ct, ["make", "-C", "../OspreyFlow_Core", ct]))
        elif t in MAC_KEEPS:
            not_run.append({"name": t, "why": MAC_KEEPS[t]})
        else:
            steps.append(("make " + t, t, ["make", t]))
    steps.append(("make test", "test", ["make", "test"]))
    return steps


def run_gate_steps(tree: Path, env: dict, log, logpath: Path, result: dict) -> None:
    """One make per target, so each target's own exit is known; named passed only when it exited 0 with no failing
    test or failed make target in its output, and nothing in it skipped as a server-only docker test."""
    failing = result["failing"]
    env_test = {**env, "PYTEST_ADDOPTS": "-rfEs"}
    for name, target, cmd in gate_steps(tree, result):
        log.write("\n$ %s\n" % name)
        log.flush()
        start = logpath.stat().st_size
        t0 = time.monotonic()
        try:
            code = subprocess.run(cmd, cwd=str(tree / "OspreyFlow_Build"), stdout=log, stderr=subprocess.STDOUT,
                                  env=env_test, timeout=TEST_SECONDS if target == "test" else TARGET_SECONDS).returncode
        except subprocess.TimeoutExpired:
            code = 124
            log.write("\nTIMED OUT: %s\n" % name)
        log.flush()
        with logpath.open("rb") as fh:
            fh.seek(start)
            lines = [ANSI.sub("", ln) for ln in fh.read().decode(errors="replace").splitlines()]
        bad = skipped = False
        for ln in lines:
            m = MAKE_ERROR.match(ln)
            if m:
                bad = True
                if m.group(1) not in failing["targets"]:
                    failing["targets"].append(m.group(1))
                continue
            m = FAILED_TEST.match(ln)
            if m:
                bad = True
                n = (m.group(1) or m.group(2) or "").strip()
                if n and n not in failing["tests"]:
                    failing["tests"].append(n)
            m = DOCKER_SKIP.match(ln)
            if m:
                skipped = True
                if m.group(1) not in result["not_run"]["docker_skipped"]:
                    result["not_run"]["docker_skipped"].append(m.group(1))
        result["steps"].append({"target": target, "exit": code, "seconds": int(time.monotonic() - t0)})
        if code != 0 and target != "test" and target not in failing["targets"]:
            failing["targets"].append(target)
        if code == 0 and not bad and (target == "test" or not skipped):
            result["passed_targets"].append(target)
    result["verdict"] = "pass" if all(x["exit"] == 0 for x in result["steps"]) and not failing["targets"] \
        and not failing["tests"] else "fail"


def run_gate(job: Path, meta: dict) -> dict:
    result = {"state": "done", "kind": "gate", "id": job.name, "runner": RUNNER, "slice": meta["slice"],
              "commit": meta["commit"], "main": meta["main"], "tip": meta["tip"], "tree": None, "verdict": "error",
              "words": "", "passed_targets": [], "failing": {"targets": [], "tests": []},
              "not_run": {"targets": [], "test_files": [], "docker_skipped": []}, "steps": [],
              "log": (GATES_PATH % (meta["slice"], meta["commit"])) + ".log"}
    t0 = time.monotonic()
    tree = job / "tree"
    logpath = job / "log.txt"
    with logpath.open("w") as log:
        try:
            env = job_env()
            docker_check(env)
            result["tree"] = gate_tree(tree, meta["commit"])
            run_gate_steps(tree, gate_env(tree, env, log), log, logpath, result)
        except Stop as e:
            result.update(verdict=e.verdict, words=e.words, passed_targets=[])
        except Exception as e:  # noqa: BLE001 - any other fault is the runner's, never the slice's
            result.update(verdict="error", words="the runner failed: %s" % type(e).__name__, passed_targets=[])
    result["seconds"] = int(time.monotonic() - t0)
    result["finished"] = now()
    if not result.get("words"):
        result.pop("words")
    shutil.rmtree(tree, ignore_errors=True)  # the log stays, for the owner
    for ref in git(["for-each-ref", "--format=%(refname)", "refs/jobs/%s/" % job.name], check=False).split():
        git(["update-ref", "-d", ref], check=False)
    return result


def write_gate_result(job: Path, result: dict) -> None:
    """The gate's log (its last MAX_LOG bytes), then its result: the Mac takes the result, which names the log."""
    path = GATES_PATH % (result["slice"], result["commit"])
    log = job / "log.txt"
    data = log.read_bytes()[-MAX_LOG:] if log.exists() else b""
    msg = "gate: %s at %s on main %s: %s (%s)" % (result["slice"], result["commit"][:10], str(result["main"])[:10],
                                                  result["verdict"], result["id"])
    commit_result(RESULTS_BRANCH, path + ".log", data.decode(errors="replace"), msg + ", its log")
    commit_result(RESULTS_BRANCH, path + ".json", result, msg)


# ------------------------------------------------------------------ live: the owed live tests, on throwaway stores

#: The owner's plan of 28 November 2026 (PLAN_LIVE_PAY.md): the live test files the Mac's line owes, run on exactly
#: main's tip, each group with the stores it needs, in this account's rootless Docker; the Mac's `owed.py pay` reads
#: the result and pays each file whose own run passed. Nothing here pays anything: it only runs and reports.
LIVE_PATH = "live/%s/%s"  # live/<COMMIT>/<ID>.json and .log on build-results
OWED_NAME = re.compile(r"\Atests/[A-Za-z0-9_][A-Za-z0-9_./-]*\.py\Z")
MAX_OWED = 4000
MAX_OWED_BYTES = 1024 ** 2
LIVE_SECONDS = 4 * 3600  # one group's pytest at most
READY_SECONDS = 600  # one group's stores, ready and set up, at most
LIVE_LABEL = "ospreyflow-build-live"  # every container of a live job carries it, with the job's id
#: The groups (LIVE_PLAN.md section 3; the owner's decisions of 28 November 2026). B: ci.yml's conformance-model and
#: conformance-model-vision files, with the pinned models. C: a whole stack (the harness's images, a deployment): not
#: run here until the owner decides, so its files are named "not run" and stay owed. A: every other file, with
#: ci.yml's conformance stores.
GROUP_B = ("tests/conformance/model_port/", "tests/golden/", "tests/ingest/test_pipeline_graph.py",
           "tests/scenarios/test_witness_statement_extraction.py",
           "tests/scenarios/test_phase6_extraction_and_resolution.py")
GROUP_C = ("tests/harness/", "tests/conformance/recognise_port/",
           "tests/scenarios/test_phase8_exit_criterion_end_to_end.py", "tests/scenarios/test_phase8_exit_over_the_wire.py")
GROUP_C_WHY = "group C (a whole stack): not run here until the owner decides (28 November 2026); it stays owed"
#: Each store as ci.yml runs it: its image read from the commit's own ci.yml (`pin`, a pattern), its settings as
#: ci.yml's, on the job's own network under its alias, with no port published and its data on a tmpfs; served to the
#: tests on the namespace's own localhost at `local`, a port the port guard does not reserve (CI's 2480, 5432 and 6379
#: are a deployment's or stack a's on the Mac), with the *_HOST variables CI sets set to localhost and those it leaves
#: unset left unset (away/live-A's final runner, 26 November 2026). `down`: what the tests are told when the store is
#: not in the group's set (a closed port). `secrets`: the published fixture values it takes, by name, never written.
STORES = {
    "postgres": {"pin": r"image:\s*(postgres:\S+)", "port": 5432, "local": 58432,
                 "args": ["--tmpfs", "/var/lib/postgresql/data:rw,size=4g", "-e", "POSTGRES_USER=osprey",
                          "-e", "POSTGRES_DB=ospreyflow", "-e", "POSTGRES_PASSWORD"],
                 "cmd": ["-c", "max_connections=400", "-c", "fsync=off"],
                 "up": {"POSTGRES_HOST": "localhost", "POSTGRES_PORT": "58432", "POSTGRES_USER": "osprey",
                        "POSTGRES_DB": "ospreyflow"},
                 "down": {"POSTGRES_HOST": "localhost", "POSTGRES_PORT": "59992"}, "secrets": ["POSTGRES_PASSWORD"]},
    "arcadedb": {"pin": r"image:\s*(arcadedata/arcadedb:\S+)", "port": 2480, "local": 52480,
                 "args": ["-e", "JAVA_OPTS", "-e", "ARCADEDB_OPTS_MEMORY=-Xms1G -Xmx4G"],
                 "up": {"ARCADEDB_HOST": "localhost", "ARCADEDB_HTTP_PORT": "52480"},
                 "down": {"ARCADEDB_HOST": "localhost", "ARCADEDB_HTTP_PORT": "59991"},
                 "secrets": ["ARCADEDB_ROOT_PASSWORD"]},
    "valkey": {"pin": r"image:\s*(valkey/valkey:\S+)", "port": 6379, "local": 56379,
               "args": ["--tmpfs", "/data:rw,size=1g"],
               "up": {"VALKEY_HOST": "localhost", "VALKEY_PORT": "56379"},
               "down": {"VALKEY_HOST": "localhost", "VALKEY_PORT": "59993"}},
    "clickhouse": {"pin": r"image:\s*(clickhouse/clickhouse-server:\S+)", "port": 8123, "local": 58123,
                   "args": ["--tmpfs", "/var/lib/clickhouse:rw,size=4g", "-e", "CLICKHOUSE_USER=osprey",
                            "-e", "CLICKHOUSE_PASSWORD", "-e", "CLICKHOUSE_DEFAULT_ACCESS_MANAGEMENT=1",
                            "--ulimit", "nofile=262144:262144"],
                   "up": {"CLICKHOUSE_HTTP_PORT": "58123", "CLICKHOUSE_USER": "osprey"},
                   "down": {"CLICKHOUSE_HTTP_PORT": "59994"}, "secrets": ["CLICKHOUSE_PASSWORD"]},
    "opensearch": {"pin": r"image:\s*(opensearchproject/opensearch:\S+)", "port": 9200, "local": 9200,
                   "args": ["-e", "discovery.type=single-node", "-e", "DISABLE_SECURITY_PLUGIN=true",
                            "-e", "DISABLE_INSTALL_DEMO_CONFIG=true", "-e", "OPENSEARCH_JAVA_OPTS=-Xms512m -Xmx512m"],
                   "up": {}, "down": {"OPENSEARCH_PORT": "59999"}},
    "objectstore": {"pin": r"(chrislusf/seaweedfs:\S+)", "port": 8333, "local": 59000,
                    "args": ["--tmpfs", "/data:rw,size=4g", "-e", "AWS_ACCESS_KEY_ID", "-e", "AWS_SECRET_ACCESS_KEY",
                             "-e", "WEED_MASTER_VOLUME_GROWTH_COPY_1=1"],
                    "cmd": ["server", "-s3", "-dir=/data", "-s3.port=8333", "-volume.max=1000",
                            "-master.volumeSizeLimitMB=1024", "-master.volumePreallocate=false"],
                    "up": {"MINIO_ENDPOINT": "localhost:59000"}, "down": {"MINIO_ENDPOINT": "localhost:59995"},
                    "secrets": ["AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY"]},
    "azurite": {"pin": r"(mcr\.microsoft\.com/azure-storage/azurite:\S+)", "port": 10000, "local": 10000,
                "args": [], "cmd": ["azurite-blob", "--blobHost", "0.0.0.0", "--loose=false"],
                "up": {"AZURE_STORAGE_ACCOUNT": "devstoreaccount1",
                       "AZURE_BLOB_ENDPOINT": "http://127.0.0.1:10000/devstoreaccount1"},
                "down": {}, "secrets": ["AZURE_STORAGE_KEY"]},
    # Keycloak as `make idp-test` starts it (port 8082 and the issuer http://localhost:8082, the repository's own
    # realm), only for a group whose files name OSPREY_TEST_KEYCLOAK_URL.
    "keycloak": {"pin": None, "image": "quay.io/keycloak/keycloak:26.0", "port": 8080, "local": 8082,
                 "args": ["-e", "KC_BOOTSTRAP_ADMIN_USERNAME=admin", "-e", "KC_BOOTSTRAP_ADMIN_PASSWORD=admin",
                          "-e", "KC_HEALTH_ENABLED=true"],
                 "cmd": ["start-dev", "--import-realm", "--features=token-exchange"],
                 "up": {"OSPREY_TEST_KEYCLOAK_URL": "http://localhost:8082"}, "down": {}},
    # Group B's models, as ci.yml's conformance-model jobs pull them (each image by its digest, each model checked
    # against its pinned manifest or commit: ADR-020). The tests reach them only through LiteLLM, which reaches Ollama
    # and speaches by their aliases on the job's network (deploy/compose/litellm_config.yaml).
    "ollama": {"pin": r"(ollama/ollama@sha256:[0-9a-f]{64})", "port": 11434, "local": None, "args": [],
               "up": {}, "down": {}},
    "speaches": {"pin": r"(ghcr\.io/speaches-ai/speaches@sha256:[0-9a-f]{64})", "port": 8000, "local": None,
                 "args": [], "up": {}, "down": {}},
    "litellm": {"pin": r"(ghcr\.io/berriai/litellm@sha256:[0-9a-f]{64})", "port": 4000, "local": 54000,
                "args": ["-e", "LITELLM_MASTER_KEY=sk-ospreyflow-dev", "-v", "{tree}/OspreyFlow_Core/deploy/compose/litellm_config.yaml:/app/config.yaml:ro"],
                "cmd": ["--config", "/app/config.yaml", "--port", "4000"],
                "up": {"LITELLM_HOST": "localhost", "LITELLM_PORT": "54000"},
                "down": {"LITELLM_HOST": "localhost", "LITELLM_PORT": "59996"}},
}
GROUP_STORES = {"A": ["postgres", "arcadedb", "valkey", "clickhouse", "opensearch", "objectstore", "azurite"],
                "B": ["arcadedb", "valkey", "ollama", "speaches", "litellm"]}
#: The models group B pulls, each checked against its pinned manifest (ollama list's ID) or commit (ADR-020), read from
#: ci.yml's conformance-model jobs; the vision model only when a vision file is owed.
MODEL_PIN = re.compile(r"pull_and_verify\s+(\S+)\s+([0-9a-f]{12})")
VISION_PIN = re.compile(r"ollama pull (moondream:\S+)[\s\S]*?expected=\"([0-9a-f]{12})\"")
WHISPER_PIN = re.compile(r"/v1/models/(Systran/faster-whisper-[\w.-]+)\"[\s\S]*?expected=\"([0-9a-f]{40})\"")
#: The published fixture values the stores take, read from ci.yml's conformance job by name (away/live-A's
#: ci_secrets.py): into the stores' and the tests' environment only, never an argument, a log or a result.
SECRET_PATTERNS = {
    "POSTGRES_PASSWORD": r"^\s*POSTGRES_PASSWORD:\s*(\S+)\s*$",
    "ARCADEDB_ROOT_PASSWORD": r"^\s*ARCADEDB_ROOT_PASSWORD:\s*(\S+)\s*$",
    "CLICKHOUSE_PASSWORD": r"^\s*CLICKHOUSE_PASSWORD:\s*(\S+)\s*$",
    "AZURE_STORAGE_KEY": r"^\s*AZURE_STORAGE_KEY:\s*(\S+)\s*$",
    "AWS_ACCESS_KEY_ID": r"-e\s+AWS_ACCESS_KEY_ID=(\S+)",
    "AWS_SECRET_ACCESS_KEY": r"-e\s+AWS_SECRET_ACCESS_KEY=(\S+)",
}
#: How the job's pytest enters this account's rootless Docker's network namespace, where each store is on localhost and
#: nothing of the host's is (away/live-A, LIVE_A_REPORT.md section 3): nsenter on rootlesskit's child, a private mount
#: namespace whose /etc/hosts is a plain one (bound over the namespace's view only; the host's file is untouched), then
#: back to this account's own uid and gid, at nice 19. "direct" (the line's tests): no namespace.
NAMESPACE = "rootlesskit"
#: The forwarder serving each store on the namespace's loopback; False in the line's tests, which start no store.
FORWARD = True
#: Whether the job waits for its stores and sets them up; False in the line's tests.
LIVE_WAIT = True


def live_group(name: str) -> str:
    if name.startswith(GROUP_C):
        return "C"
    return "B" if name.startswith(GROUP_B) else "A"


def read_live_order(tar_path: Path, into: Path) -> list:
    """The tar's two members, and nothing else: in.bundle and owed.txt (one owed file a line, each a test file's path
    relative to OspreyFlow_Build). Stop("order-shape") otherwise."""
    import tarfile
    try:
        with tarfile.open(str(tar_path), "r:") as tf:
            members = tf.getmembers()
            names = sorted(m.name for m in members)
            if names != ["in.bundle", "owed.txt"] or not all(m.isreg() for m in members):
                raise Stop("order-shape", "a tar of in.bundle and owed.txt, regular files, nothing else")
            by = {m.name: m for m in members}
            if by["owed.txt"].size > MAX_OWED_BYTES:
                raise Stop("order-shape", "owed.txt is larger than %d bytes" % MAX_OWED_BYTES)
            owed = tf.extractfile(by["owed.txt"]).read().decode().split("\n")
            with (into / "in.bundle").open("wb") as out:
                shutil.copyfileobj(tf.extractfile(by["in.bundle"]), out)
    except (tarfile.TarError, UnicodeDecodeError, OSError):
        raise Stop("order-shape", "not a readable tar") from None
    owed = [x for x in owed if x]
    if not owed or len(owed) > MAX_OWED or len(set(owed)) != len(owed) or not all(OWED_NAME.match(x) and ".." not in x
                                                                                 for x in owed):
        raise Stop("order-shape", "owed.txt names 1 to %d different test files under tests/, one a line" % MAX_OWED)
    return owed


def do_live() -> int:
    """`live`: a tar of in.bundle (exactly one ref, refs/heads/main: main's tip as the Mac has it) and owed.txt; the
    owed files run on exactly that commit in a detached job. Each name must be a file of that commit."""
    WORK.mkdir(parents=True, exist_ok=True)
    if not SOURCE.is_dir():
        git(["init", "-q", "--bare", str(SOURCE)], cwd=WORK)
    if len(pending()) >= MAX_QUEUE:
        return refuse("busy", words="%d jobs are waiting" % MAX_QUEUE)
    rid = secrets.token_hex(8)
    job = JOBS / rid
    job.mkdir(parents=True)
    order = job / "in.tar"
    bundle = job / "in.bundle"
    commit = None
    try:
        if not receive(order):
            return refuse("too-large")
        try:
            owed = read_live_order(order, job)
        except Stop as e:
            return refuse(e.verdict, words=e.words)
        heads = {}
        for line in git(["bundle", "list-heads", str(bundle)], check=False).splitlines():
            sha, _, ref = line.partition(" ")
            heads[ref] = sha
        if list(heads) != ["refs/heads/main"] or not SHA.match(heads["refs/heads/main"]):
            return refuse("bundle-shape", words="a bundle of exactly one ref, refs/heads/main: the commit to run on")
        if subprocess.run(["git", "bundle", "verify", "-q", str(bundle)], cwd=str(SOURCE), capture_output=True,
                          env=git_env()).returncode != 0:
            return refuse("bundle-prerequisites")
        commit = heads["refs/heads/main"]
        git(["fetch", "-q", str(bundle), "refs/heads/main:refs/jobs/%s/live" % rid])
        missing = [x for x in owed if subprocess.run(
            ["git", "cat-file", "-e", "%s:OspreyFlow_Build/%s" % (commit, x)], cwd=str(SOURCE),
            capture_output=True, env=git_env()).returncode != 0]
        if missing:
            return refuse("order-shape", words="%d owed names are not files of %s, e.g. %s" % (len(missing), commit[:10],
                                                                                           missing[0]))
        git(["update-ref", "refs/heads/main", commit])  # what this copy holds, for the Mac's next, smaller bundle
        (job / "owed.json").write_text(json.dumps(owed))
        (job / "job.json").write_text(json.dumps({"kind": "live", "commit": commit, "owed": len(owed),
                                                  "received": now()}))
    except Stop:
        return refuse("bundle-unreadable")
    finally:
        for f in (order, bundle):
            if f.exists():
                f.unlink()
        if not (job / "job.json").exists():
            for ref in git(["for-each-ref", "--format=%(refname)", "refs/jobs/%s/" % rid], check=False).split():
                git(["update-ref", "-d", ref], check=False)
            shutil.rmtree(job, ignore_errors=True)
    launch(rid)
    return say({"state": "started", "id": rid, "holds_main": commit, "owed": len(owed)}, 0)


def live_secrets(tree: Path) -> dict:
    """The published fixture values, by name, from the commit's own ci.yml conformance job."""
    text = (tree / ".github/workflows/ci.yml").read_text()
    start = re.search(r"^  conformance:\s*$", text, re.M)
    if not start:
        raise Stop("error", "ci.yml has no conformance job to take the stores' settings from")
    rest = text[start.end():]
    end = re.search(r"^  [a-z][a-z0-9-]*:\s*$", rest, re.M)
    job = rest[:end.start()] if end else rest
    out, missing = {}, []
    for name, pattern in SECRET_PATTERNS.items():
        m = re.search(pattern, job, re.M)
        if m:
            out[name] = m.group(1).strip().strip("\"'")
        else:
            missing.append(name)
    if missing:
        raise Stop("error", "ci.yml's conformance job does not give %s" % ", ".join(missing))
    out["JAVA_OPTS"] = "-Darcadedb.server.rootPassword=%s -Darcadedb.gremlin.engine=groovy" % out["ARCADEDB_ROOT_PASSWORD"]
    return out


def live_image(tree: Path, store: str) -> str:
    spec = STORES[store]
    if spec.get("pin") is None:
        return spec["image"]
    found = set(re.findall(spec["pin"], (tree / ".github/workflows/ci.yml").read_text()))
    if len(found) != 1:
        raise Stop("error", "ci.yml names %d images for %s; the live run needs exactly one" % (len(found), store))
    return found.pop()


def redact(text: str, values: dict) -> str:
    for v in sorted({v for v in values.values() if len(v) >= 4}, key=len, reverse=True):
        text = text.replace(v, "[a CI fixture value]")
    return text


def namespace_prefix(job: Path) -> list:
    """The command prefix that runs a command inside this account's rootless Docker's network namespace (NAMESPACE)."""
    if NAMESPACE == "direct":
        return ["nice", "-n", "19"]
    run = os.environ.get("XDG_RUNTIME_DIR") or "/run/user/%d" % os.getuid()
    try:
        pid = (Path(run) / "dockerd-rootless" / "child_pid").read_text().strip()
    except OSError:
        raise Stop("error", "this account's rootless Docker names no child process (dockerd-rootless/child_pid)") from None
    hosts = job / "hosts"
    hosts.write_text("127.0.0.1\tlocalhost\n::1\tlocalhost ip6-localhost ip6-loopback\n127.0.1.1\t%s\n"
                     % socket.gethostname())
    return ["nsenter", "-U", "--preserve-credentials", "-n", "-t", pid, "unshare", "-m", "--propagation", "private",
            "sh", "-c", 'h=$1; u=$2; g=$3; shift 3; mount --bind "$h" /etc/hosts && exec unshare --user '
                        '--map-user="$u" --map-group="$g" "$@"',
            "sh", str(hosts), str(os.getuid()), str(os.getgid()), "nice", "-n", "19"]


#: What runs inside the namespace, with the tree's own Python (its venv: asyncpg is there): each store answering,
#: ArcadeDB's `ospreyflow` database made (CI_REDS_REPORT: test_reports.py needs it), Keycloak's realm configured as
#: `make idp-test` configures it, then pytest. Its argv: the stores, then "--", then pytest's arguments.
LIVE_DRIVER = r'''
import asyncio, base64, json, os, socket, subprocess, sys, time, urllib.error, urllib.request
E = os.environ
split = sys.argv.index("--")
stores = [s for s in sys.argv[1:split] if s]
deadline = time.monotonic() + float(E.get("LIVE_READY_SECONDS", "600"))
def http_ok(url, data=None, auth=None, ok_codes=()):
    req = urllib.request.Request(url, data=data)
    if auth:
        req.add_header("Authorization", "Basic " + base64.b64encode(auth.encode()).decode())
        req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            return 200 <= r.status < 300
    except urllib.error.HTTPError as e:
        return e.code in ok_codes
    except OSError:
        return False
async def pg():
    import asyncpg
    try:
        c = await asyncpg.connect(host="localhost", port=int(E["POSTGRES_PORT"]), user=E["POSTGRES_USER"],
                                  password=E["POSTGRES_PASSWORD"], database=E["POSTGRES_DB"], timeout=5)
    except Exception:
        return False
    try:
        return await c.fetchval("SHOW max_connections") == "400"
    finally:
        await c.close()
def valkey():
    try:
        with socket.create_connection(("localhost", int(E["VALKEY_PORT"])), timeout=5) as s:
            s.sendall(b"PING\r\n")
            return s.recv(16).startswith(b"+PONG")
    except OSError:
        return False
def arcadedb():
    base = "http://localhost:%s/api/v1" % E["ARCADEDB_HTTP_PORT"]
    if not http_ok(base + "/ready"):
        return False
    auth = "root:" + E["ARCADEDB_ROOT_PASSWORD"]
    http_ok(base + "/server", json.dumps({"command": "create database ospreyflow"}).encode(), auth)
    req = urllib.request.Request(base + "/exists/ospreyflow")
    req.add_header("Authorization", "Basic " + base64.b64encode(auth.encode()).decode())
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            return json.load(r).get("result") is True
    except (OSError, ValueError):
        return False
CHECKS = {
    "postgres": lambda: asyncio.run(pg()), "arcadedb": arcadedb, "valkey": valkey,
    "clickhouse": lambda: http_ok("http://localhost:%s/ping" % E["CLICKHOUSE_HTTP_PORT"]),
    "opensearch": lambda: http_ok("http://localhost:9200/_cluster/health"),
    "objectstore": lambda: http_ok("http://%s/healthz" % E["MINIO_ENDPOINT"]),
    "azurite": lambda: http_ok("http://127.0.0.1:10000/", ok_codes=(400, 403)),
    "keycloak": lambda: http_ok("http://localhost:8082/realms/master"),
    "litellm": lambda: http_ok("http://localhost:%s/health/liveliness" % E["LITELLM_PORT"]),
    "ollama": lambda: True, "speaches": lambda: True,
}
if E.get("LIVE_WAIT", "1") == "1":
    t0 = time.monotonic()
    for s in stores:
        while not CHECKS[s]():
            if time.monotonic() > deadline:
                sys.exit("%s did not answer in time" % s)
            time.sleep(2)
        print("%s ready at %.0f s" % (s, time.monotonic() - t0), flush=True)
    if "keycloak" in stores:
        p = subprocess.run([sys.executable, "-m", "tools.idp_test_realm", "--configure", "--issuer",
                            "http://localhost:8082"], env={**E, "PYTHONPATH": ".:packages:../OspreyFlow_Build"})
        if p.returncode != 0:
            sys.exit("the Keycloak realm could not be configured")
os.execv(sys.executable, [sys.executable, "-m", "pytest", *sys.argv[split + 1:]])
'''


def forward(job: Path, targets: dict) -> list:
    """The forwarder's command prefix: `runner.py _fwd <local>=<ip>:<port>... --`, serving each store on the
    namespace's own loopback while the command runs; nothing when FORWARD is off (the line's tests)."""
    if not FORWARD or not targets:
        return []
    return [sys.executable, "-I", str(Path(__file__).resolve()), "_fwd",
            *("%d=%s" % (local, to) for local, to in sorted(targets.items())), "--"]


def fwd_main(argv: list) -> int:
    """`runner.py _fwd <port>=<host>:<port>... -- <command...>`: each port served on 127.0.0.1 and ::1 of the namespace
    it runs in, piped to its container, while the command runs; its exit status, the command's."""
    import asyncio

    async def pipe(r, w):
        try:
            while True:
                data = await r.read(65536)
                if not data:
                    break
                w.write(data)
                await w.drain()
        except OSError:
            pass
        finally:
            w.close()

    def handler(host, port):
        async def handle(r, w):
            try:
                ur, uw = await asyncio.open_connection(host, port)
            except OSError:
                w.close()
                return
            await asyncio.gather(pipe(r, uw), pipe(ur, w))
        return handle

    async def run():
        split = argv.index("--")
        servers = []
        for spec in argv[:split]:
            port, _, to = spec.partition("=")
            host, to_port = to.rsplit(":", 1)
            for h in ("127.0.0.1", "::1"):
                servers.append(await asyncio.start_server(handler(host, int(to_port)), h, int(port)))
        proc = await asyncio.create_subprocess_exec(*argv[split + 1:])
        rc = await proc.wait()
        for s in servers:
            s.close()
        return rc

    return asyncio.run(run())


def docker(env: dict, *args, check: bool = True, log=None) -> str:
    p = subprocess.run(["docker", *args], capture_output=True, text=True, env=env)
    if log is not None and p.returncode != 0:
        log.write("$ docker %s: exit %d\n" % (args[0], p.returncode))
    if check and p.returncode != 0:
        raise Stop("error", "docker %s failed: %s" % (args[0], (p.stderr or p.stdout).strip()[:200]))
    return p.stdout.strip()


def live_stores(tree: Path, group: str, files: list) -> list:
    stores = list(GROUP_STORES[group])
    if group == "A" and any("OSPREY_TEST_KEYCLOAK_URL" in (tree / "OspreyFlow_Build" / f).read_text(errors="replace")
                            for f in files):
        stores.append("keycloak")
    return stores


def start_store(tree: Path, job: Path, env: dict, net: str, store: str, values: dict, log) -> str:
    spec = STORES[store]
    name = "build-live-%s-%s" % (job.name, store)
    args = [a.replace("{tree}", str(tree)) for a in spec["args"]]
    if store == "keycloak":
        realm = job / "realm.json"
        p = subprocess.run([str(tree / "OspreyFlow_Core/.venv/bin/python"), "-m", "tools.idp_test_realm",
                            "--write-realm", str(realm)], cwd=str(tree / "OspreyFlow_Core"), stdout=log,
                           stderr=subprocess.STDOUT, env={**env, "PYTHONPATH": ".:packages:../OspreyFlow_Build"})
        if p.returncode != 0:
            raise Stop("error", "the Keycloak realm could not be written")
        args += ["-v", "%s:/opt/keycloak/data/import/realm.json:ro" % realm]
    log.write("$ docker run %s (%s)\n" % (store, live_image(tree, store)))
    log.flush()
    docker({**env, **values}, "run", "-d", "--name", name, "--label", "%s=%s" % (LIVE_LABEL, job.name),
           "--network", net, "--network-alias", store, *args, live_image(tree, store), *spec.get("cmd", []))
    return name


def pull_models(tree: Path, env: dict, names: dict, files: list, log) -> None:
    """Group B's models into its throwaway Ollama and speaches, each checked against its pinned manifest or commit."""
    ci = (tree / ".github/workflows/ci.yml").read_text()
    models = MODEL_PIN.findall(ci)
    if any(f.endswith("test_suite_vision.py") for f in files):
        models += VISION_PIN.findall(ci)
    whisper = WHISPER_PIN.findall(ci)
    if len(models) < 2 or len(whisper) != 1:
        raise Stop("error", "ci.yml's conformance-model jobs do not name the pinned models")
    deadline = time.monotonic() + READY_SECONDS
    while subprocess.run(["docker", "exec", names["ollama"], "ollama", "list"], capture_output=True,
                         env=env).returncode != 0:
        if time.monotonic() > deadline:
            raise Stop("error", "the throwaway Ollama did not answer")
        time.sleep(2)
    for model, manifest in models:
        log.write("$ ollama pull %s\n" % model)
        log.flush()
        docker(env, "exec", names["ollama"], "ollama", "pull", model)
        listed = docker(env, "exec", names["ollama"], "ollama", "list")
        got = [ln.split()[1] for ln in listed.splitlines()[1:] if ln.split() and ln.split()[0] == model]
        if got != [manifest]:
            raise Stop("error", "%s resolved to manifest %s, not ADR-020's %s" % (model, got, manifest))
    model, commit = whisper[0]
    pull = "import urllib.request; urllib.request.urlopen(urllib.request.Request('http://localhost:8000/v1/models/%s', method='POST'), timeout=900)" % model
    deadline = time.monotonic() + READY_SECONDS
    while subprocess.run(["docker", "exec", names["speaches"], "python", "-c", pull], capture_output=True,
                         env=env).returncode != 0:
        if time.monotonic() > deadline:
            raise Stop("error", "the throwaway speaches did not pull %s" % model)
        time.sleep(5)
    path = "/home/ubuntu/.cache/huggingface/hub/models--%s/snapshots/%s" % (model.replace("/", "--"), commit)
    if subprocess.run(["docker", "exec", names["speaches"], "test", "-d", path], env=env).returncode != 0:
        raise Stop("error", "%s did not resolve to ADR-020's commit %s" % (model, commit))


def junit_counts(xml: Path, files: list) -> dict:
    """Each file's tests from pytest's junit: passed, failed, errors, skipped, and the first skip reasons."""
    import xml.etree.ElementTree as ET
    out = {f: {"tests": 0, "passed": 0, "failed": 0, "errors": 0, "skipped": 0, "skips": []} for f in files}
    mods = sorted(((f[:-3].replace("/", "."), f) for f in files), key=lambda m: -len(m[0]))
    try:
        root = ET.parse(str(xml)).getroot()
    except (OSError, ET.ParseError):
        return out
    for case in root.iter("testcase"):
        cls = case.get("classname") or case.get("name") or ""
        owner = next((f for m, f in mods if cls == m or cls.startswith(m + ".")), None)
        if owner is None:
            continue
        c = out[owner]
        c["tests"] += 1
        if case.find("failure") is not None:
            c["failed"] += 1
        elif case.find("error") is not None:
            c["errors"] += 1
        elif case.find("skipped") is not None:
            c["skipped"] += 1
            if len(c["skips"]) < 5:
                c["skips"].append((case.find("skipped").get("message") or "")[:200])
        else:
            c["passed"] += 1
    return out


def run_live_group(tree: Path, job: Path, env: dict, values: dict, group: str, files: list, log) -> dict:
    """One group: its stores up on the job's own network, its files run with pytest inside the namespace, its
    containers removed and counted."""
    t0 = time.monotonic()
    net = "build-live-%s-%s" % (job.name, group.lower())
    stores = live_stores(tree, group, files)
    info = {"group": group, "files": len(files), "stores": stores, "exit": None, "seconds": 0, "left": None}
    names = {}
    junit = job / ("junit-%s.xml" % group)
    try:
        docker(env, "network", "create", "--label", "%s=%s" % (LIVE_LABEL, job.name), net)
        for s in stores:
            names[s] = start_store(tree, job, env, net, s, values, log)
        targets = {}
        for s, name in names.items():
            if STORES[s]["local"]:
                ip = docker(env, "inspect", "-f", "{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}", name)
                targets[STORES[s]["local"]] = "%s:%d" % (ip, STORES[s]["port"])
        if group == "B" and LIVE_WAIT:
            pull_models(tree, env, names, files, log)
        test_env = live_test_env(job, env, values, stores)
        cmd = [*namespace_prefix(job), *forward(job, targets), str(tree / "OspreyFlow_Core/.venv/bin/python"), "-I",
               "-c", LIVE_DRIVER, *stores, "--", "-c", "../OspreyFlow_Build/pytest.ini", "-p", "no:cacheprovider",
               "-q", "-rfEs", "--junitxml=%s" % junit, *("../OspreyFlow_Build/%s" % f for f in files)]
        log.write("\n$ group %s: %d files, stores %s\n" % (group, len(files), ",".join(stores) or "none"))
        log.flush()
        try:
            info["exit"] = subprocess.run(cmd, cwd=str(tree / "OspreyFlow_Core"), stdout=log, stderr=subprocess.STDOUT,
                                          env=test_env, timeout=LIVE_SECONDS + READY_SECONDS).returncode
        except subprocess.TimeoutExpired:
            info["exit"] = 124
    finally:
        for name in names.values():
            subprocess.run(["docker", "rm", "-fv", name], capture_output=True, env=env)
        subprocess.run(["docker", "network", "rm", net], capture_output=True, env=env)
        left = subprocess.run(["docker", "ps", "-aq", "--filter", "label=%s=%s" % (LIVE_LABEL, job.name)],
                              capture_output=True, text=True, env=env)
        info["left"] = len(left.stdout.split()) if left.returncode == 0 else None
        info["seconds"] = int(time.monotonic() - t0)
    info["counts"] = junit_counts(junit, files)
    return info


def live_test_env(job: Path, env: dict, values: dict, stores: list) -> dict:
    """The tests' environment: this account's plain variables, a refusing docker first on PATH and DOCKER_HOST naming no
    socket (no test starts a container), a no-local-stacks lease, each store's settings when it is up and its closed
    port when it is not, the published fixture values by name, and the shape that runs the slow tests
    (OSPREYFLOW_RUN_SLOW=1, the owner's decision of 28 November 2026). CI is never set: with CI=true the port guard
    stands aside, and here it stays on."""
    shim, lease, tmp, base = job / "no-docker", job / "lease", job / "tmp", job / "pytest"
    for d in (shim, lease, tmp, base):
        d.mkdir(exist_ok=True)
    (shim / "docker").write_text("#!/bin/sh\necho 'refused: no container is started by a live test on the build "
                                 "account' >&2\nexit 1\n")
    (shim / "docker").chmod(0o755)
    (lease / "no-local-stacks").write_text("the build account's live run: no container from a test\n")
    out = {k: v for k, v in env.items() if k in KEPT and k != "DOCKER_HOST"}
    out.update(PATH=os.pathsep.join([str(shim), env.get("PATH", "/usr/bin:/bin")]), TMPDIR=str(tmp),
               PYTEST_DEBUG_TEMPROOT=str(base), OSPREY_LEASE_DIR=str(lease),
               DOCKER_HOST="unix://%s/no-docker.sock" % job, OSPREYFLOW_RUN_SLOW="1",
               LIVE_READY_SECONDS=str(READY_SECONDS), LIVE_WAIT="1" if LIVE_WAIT else "0",
               LITELLM_HOST="localhost", LITELLM_PORT="59996")
    for name, spec in STORES.items():
        out.update(spec["up"] if name in stores else spec["down"])
    out.update({k: v for k, v in values.items() if k != "JAVA_OPTS"})
    return out


def run_live(job: Path, meta: dict) -> dict:
    owed = json.loads((job / "owed.json").read_text())
    result = {"state": "done", "kind": "live", "id": job.name, "runner": RUNNER, "commit": meta["commit"],
              "tree": None, "verdict": "error", "words": "", "groups": [], "files": {}, "not_run": {},
              "log": (LIVE_PATH % (meta["commit"], job.name)) + ".log"}
    t0 = time.monotonic()
    tree = job / "tree"
    values = {}
    with (job / "log.txt").open("w") as log:
        try:
            env = job_env()
            docker_check(env)
            result["tree"] = gate_tree(tree, meta["commit"])
            values = live_secrets(tree)
            env = environment(tree, env, log)
            by = {}
            for f in owed:
                g = live_group(f)
                if g == "C":
                    result["not_run"][f] = GROUP_C_WHY
                else:
                    by.setdefault(g, []).append(f)
            for g in sorted(by):
                info = run_live_group(tree, job, env, values, g, by[g], log)
                counts = info.pop("counts")
                for f, c in counts.items():
                    result["files"][f] = {"group": g, **c}
                result["groups"].append(info)
            left = [g["group"] for g in result["groups"] if g["left"] != 0]
            if left:
                result.update(verdict="error", words="containers left after group(s) %s" % ", ".join(left))
            else:
                red = [f for f, c in result["files"].items() if c["failed"] or c["errors"] or not c["tests"]]
                result["verdict"] = "fail" if red else "pass"
        except Stop as e:
            result.update(verdict=e.verdict, words=e.words)
        except Exception as e:  # noqa: BLE001 - any other fault is the runner's
            result.update(verdict="error", words="the runner failed: %s" % type(e).__name__)
    result["seconds"] = int(time.monotonic() - t0)
    result["finished"] = now()
    if not result.get("words"):
        result.pop("words")
    shutil.rmtree(tree, ignore_errors=True)
    for ref in git(["for-each-ref", "--format=%(refname)", "refs/jobs/%s/" % job.name], check=False).split():
        git(["update-ref", "-d", ref], check=False)
    log = job / "log.txt"
    if log.exists() and values:
        log.write_text(redact(log.read_text(errors="replace"), values))
    return result


def write_live_result(job: Path, result: dict) -> None:
    """The run's log (its last MAX_LOG bytes, the fixture values taken out), then its result."""
    path = LIVE_PATH % (result["commit"], result["id"])
    log = job / "log.txt"
    data = log.read_bytes()[-MAX_LOG:] if log.exists() else b""
    paid = sum(1 for c in result.get("files", {}).values() if c["passed"] and not c["failed"] and not c["errors"])
    msg = "live: %d owed files at %s: %s, %d with no failure (%s)" % (
        len(result.get("files", {})) + len(result.get("not_run", {})), str(result["commit"])[:10], result["verdict"],
        paid, result["id"])
    commit_result(RESULTS_BRANCH, path + ".log", data.decode(errors="replace"), msg + ", its log")
    commit_result(RESULTS_BRANCH, path + ".json", result, msg)


# ------------------------------------------------------------------ results, on the local branch the backup takes


def result_path(slice_id: str, tip: str) -> str:
    return "results/%s/%s.json" % (slice_id, tip)


def write_result(result: dict) -> None:
    """A check's result, committed on the clone's build-results branch."""
    msg = "build checks: %s at %s on main %s: %s (%s)" % (result["slice"], result["tip"][:10], str(result["main"])[:10],
                                                         result["verdict"], result["id"])
    commit_result(RESULTS_BRANCH, result_path(result["slice"], result["tip"]), result, msg)


def commit_result(branch: str, path: str, result: dict, msg: str) -> None:
    """One JSON file committed on the clone's local branch by plumbing alone: no checkout, and never the clone's own
    index. One writer at a time (the results lock)."""
    WORK.mkdir(parents=True, exist_ok=True)
    with (WORK / "results.lock").open("w") as fh:
        fcntl.flock(fh, fcntl.LOCK_EX)
        text = result if isinstance(result, str) else json.dumps(result, indent=1) + "\n"
        blob = git(["hash-object", "-w", "--stdin"], cwd=CLONE, input=text)
        index = WORK / "results.index"
        if index.exists():
            index.unlink()
        env = {**git_env(), "GIT_INDEX_FILE": str(index)}
        parent = git(["rev-parse", "-q", "--verify", "refs/heads/%s" % branch], cwd=CLONE, check=False)
        if parent:
            git(["read-tree", parent], cwd=CLONE, env=env)
        git(["update-index", "--add", "--cacheinfo", "100644,%s,%s" % (blob, path)], cwd=CLONE, env=env)
        tree = git(["write-tree"], cwd=CLONE, env=env)
        commit = git(["commit-tree", tree, *(["-p", parent] if parent else []), "-m", msg], cwd=CLONE)
        git(["update-ref", "refs/heads/%s" % branch, commit, *([parent] if parent else [])], cwd=CLONE)
        index.unlink()


def run_one(job: Path) -> dict:
    meta = json.loads((job / "job.json").read_text())
    if meta.get("kind") == "gate":
        return run_gate(job, meta)
    if meta.get("kind") == "live":
        return run_live(job, meta)
    result = {"state": "done", "id": job.name, "runner": RUNNER, "slice": meta["slice"], "tip": meta["tip"],
              "main": meta["main"], "tree": None, "verdict": "error", "words": "", "passed_targets": [],
              "failing": {"targets": [], "tests": []}, "not_run": {"targets": []}, "steps": []}
    t0 = time.monotonic()
    tree = job / "tree"
    with (job / "log.txt").open("w") as log:
        try:
            env = job_env()
            docker_check(env)
            result["tree"] = candidate(tree, meta["main"], meta["slice"], meta["tip"])
            run_targets(tree, environment(tree, env, log), log, result)
        except Stop as e:
            result.update(verdict=e.verdict, words=e.words, passed_targets=[])
        except Exception as e:  # noqa: BLE001 - any other fault is the runner's, never the slice's
            result.update(verdict="error", words="the runner failed: %s" % type(e).__name__, passed_targets=[])
    result["seconds"] = int(time.monotonic() - t0)
    result["finished"] = now()
    if not result.get("words"):
        result.pop("words")
    shutil.rmtree(tree, ignore_errors=True)  # the log stays, for the owner
    for ref in git(["for-each-ref", "--format=%(refname)", "refs/jobs/%s/" % job.name], check=False).split():
        git(["update-ref", "-d", ref], check=False)
    return result


def work() -> int:
    """Every pending job, one at a time, under the one lock; looked for again after the lock is let go, so a job
    received meanwhile is never left waiting."""
    WORK.mkdir(parents=True, exist_ok=True)
    while True:
        with (WORK / "lock").open("w") as fh:
            try:
                fcntl.flock(fh, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except OSError:
                return 0
            for job in pending():
                try:
                    r = run_one(job)
                    if r.get("kind") == "gate":
                        write_gate_result(job, r)
                    elif r.get("kind") == "live":
                        write_live_result(job, r)
                    else:
                        write_result(r)
                except Exception as e:  # noqa: BLE001 - a job it cannot read or record never stops the rest
                    r = {"state": "done", "id": job.name, "verdict": "error",
                         "words": "the job could not be run or recorded: %s" % type(e).__name__}
                (job / "result.json").write_text(json.dumps(r, indent=1) + "\n")
        if not pending():
            return 0


def main(argv: list) -> int:
    if argv == ["_work"] and "SSH_ORIGINAL_COMMAND" not in os.environ:
        return work()
    if argv[:1] == ["_fwd"] and "--" in argv and "SSH_ORIGINAL_COMMAND" not in os.environ:
        return fwd_main(argv[1:])
    if len(argv) == 3 and argv[0] == "_seat" and "SSH_ORIGINAL_COMMAND" not in os.environ and SLICE.match(argv[1]) \
            and argv[2] in SEAT_KINDS:
        return run_seat(argv[1], argv[2])
    return forced(os.environ.get("SSH_ORIGINAL_COMMAND", ""))


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
