#!/usr/bin/env python3
"""The live tests owed (process/lanes/v062/slice-line/README.md, "The live step"): computed, never kept by hand.

While the owner's live_step.yaml has the merge script's live step off, a slice whose change reaches live test files
merges on the offline gates, and its merge record (`records/<ID>/merged.json`, `live_step.not_run`) names each live
file not run. Each is owed until a live run that passed has run it since (`live-paid.json`, written by the merge
script's live step when it is on: it runs every owed file beside the ones its change reaches). A release is refused
while anything is owed.

    owed.py           list what is owed
    owed.py check     exit 1, naming each owed file, while anything is owed or the records cannot be read;
                      the release paths call this (OspreyFlow_Build/tools/release_local.py,
                      OspreyFlow_Build/scripts/publish_user_repo_update.sh)
    owed.py live [--only <file>...]
                      the owner's plan of 28 November 2026 (PLAN_LIVE_PAY.md): send main's tip and the owed files to
                      the build account's runner (`live`), which runs them, group by group, on throwaway stores; the
                      run's id is kept in live-runs.jsonl. The merge gate and live_step.yaml are not involved.
                      --only: just these owed files (each must be owed now), as the apply's one real run sends them.
    owed.py pay [--dry-run] [<run id>]
                      read that run's result (the last one sent, unless named) from the backup repository and pay each
                      owed file whose own run passed: at least one test passed and none failed or errored (a file whose
                      tests all skipped is not paid: the owner, 28 November 2026). A file is paid only when the merge
                      that left it unrun is in the commit the run tested, so a merge after that commit leaves its
                      files owed. --dry-run says what it would pay and writes nothing.

The standard library only for list and check, so the system's python3 runs them; `live` uses the line's own ssh
setting (early_warning.py's), with the line's python.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path

DATA = Path(os.environ.get("OSPREY_SLICE_HOME") or Path.home() / ".ospreyflow" / "slice-line")
PAID = "live-paid.json"
#: The owner's own file (the line's data folder: no agent writes it): owed files he releases by one ruling, one a line,
#: `<test file>\t<YYYY-MM-DD>\t<the ruling's words>` (the owner, 30 November 2026: files the server cannot run as it is).
#: A released file is not owed; it is never counted as paid, and list and check name it as released.
RELEASED = "live_released.tsv"


def released(data: Path = DATA) -> dict[str, str]:
    """The owner's released files -> his ruling's date and words; {} when the file is absent. A line not in the shape is
    refused by raising Unreadable, so a malformed list never releases anything by accident."""
    f = data / RELEASED
    if not f.exists() or f.is_symlink():
        return {}
    out: dict[str, str] = {}
    for n, line in enumerate(f.read_text().splitlines(), 1):
        if not line.strip() or line.startswith("#"):
            continue
        parts = line.split("\t")
        if len(parts) != 3 or not parts[0].startswith("tests/") or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", parts[1]) \
                or not parts[2].strip():
            raise Unreadable(f"{f}: line {n} is not `<test file>\\t<YYYY-MM-DD>\\t<ruling>`")
        out[parts[0]] = f"{parts[1]}: {parts[2].strip()}"
    return out


class Unreadable(Exception):
    pass


def _json(path: Path) -> dict:
    try:
        data = json.loads(path.read_text())
    except (OSError, ValueError) as e:
        raise Unreadable(f"{path} cannot be read ({e})")
    if not isinstance(data, dict):
        raise Unreadable(f"{path} is not a JSON object")
    return data


def outstanding(data: Path = DATA) -> tuple[dict[str, dict], list[str]]:
    """Each owed file -> the latest merge that left it unrun ({slice, merge, at}), and the records that could not be
    read (a reader that cannot tell must not say nothing is owed)."""
    owing: dict[str, dict] = {}
    problems: list[str] = []
    for f in sorted((data / "records").glob("*/merged.json")):
        try:
            rec = _json(f)
            live = rec.get("live_step") or {}
            if not isinstance(live, dict) or not isinstance(live.get("not_run", []), list):
                raise Unreadable(f"{f}: live_step is not a record of files not run")
            for t in live.get("not_run", []):
                was = owing.get(t)
                if was is None or str(rec.get("at", "")) > was["at"]:
                    owing[t] = {"slice": rec.get("slice", f.parent.name), "merge": rec.get("merge", ""),
                                "at": str(rec.get("at", ""))}
        except Unreadable as e:
            problems.append(str(e))
    paid: dict = {}
    if (data / PAID).exists():
        try:
            paid = _json(data / PAID)
        except Unreadable as e:
            problems.append(str(e))
    try:
        let_go = released(data)
    except Unreadable as e:
        problems.append(str(e))
        let_go = {}
    return {t: o for t, o in owing.items() if t not in let_go
            and not (isinstance(paid.get(t), dict) and str(paid[t].get("at", "")) > o["at"])}, problems


def record_paid(tests: list[str], merge: str, log: str, data: Path = DATA, tested_at: str | None = None) -> None:
    """A live run that passed ran these files: each is paid as of now (and, from a build-account run, the time of the
    commit it tested)."""
    path = data / PAID
    paid = _json(path) if path.exists() else {}
    at = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    for t in tests:
        paid[t] = {"at": at, "merge": merge, "log": log, **({"tested_at": tested_at} if tested_at else {})}
    tmp = path.with_name(f".{PAID}.{os.getpid()}.tmp")
    tmp.write_text(json.dumps(paid, indent=1, sort_keys=True) + "\n")
    os.replace(tmp, path)


# ------------------------------------------------------------------ the owed live tests on the build account

HERE = Path(__file__).resolve().parent
LIVE_RUNS = "live-runs.jsonl"
HELD = "build-gate-held.json"  # what the build account's copy holds (build_gate.py's), for a smaller bundle
BUILD_BACKUP = "build_backup"  # server_gate.py's: the owner's file naming the backup repository
BUILD_CACHE = "build-backup.git"
BUILD_BRANCH = "build-results"
BUILD_RUNNER = "bc-1"
RUN_ID = re.compile(r"\A[0-9a-f]{16}\Z")
SHA = re.compile(r"\A[0-9a-f]{40}\Z")


class NotPaid(Exception):
    pass


def _git(args: list[str], cwd: Path | None = None, timeout: int = 600) -> subprocess.CompletedProcess:
    return subprocess.run(["git", *args], cwd=str(cwd) if cwd else None, capture_output=True, text=True,
                          timeout=timeout)


def repo() -> Path:
    """The main checkout of the repository this script belongs to (common.main_checkout's way)."""
    p = _git(["rev-parse", "--path-format=absolute", "--git-common-dir"], HERE)
    if p.returncode != 0:
        raise NotPaid("this script is not in a git checkout")
    return Path(p.stdout.strip()).parent


def contains(commit: str, merge: str, where: Path) -> bool:
    return bool(SHA.match(merge or "")) and _git(["merge-base", "--is-ancestor", merge, commit], where).returncode == 0


def send(data: Path = DATA, only: list[str] | None = None) -> int:
    """`owed.py live [--only <file>...]`: main's tip and the owed files (or just those named) to the build account's
    `live` verb."""
    import io
    import tarfile
    import tempfile
    sys.path.insert(0, str(HERE))
    import early_warning as ew  # the line's ssh setting and call, as build_gate.py uses them
    owed, problems = outstanding(data)
    if problems:
        raise NotPaid("the records cannot be read, so what is owed is not known: " + "; ".join(problems))
    if only is not None:
        not_owed = sorted(set(only) - set(owed))
        if not only or not_owed:
            raise NotPaid("--only names files that are not owed now: %s" % (", ".join(not_owed) or "none named"))
        owed = {t: owed[t] for t in only}
    if not owed:
        print("No live test is owed: nothing sent.")
        return 0
    try:
        bs = ew.load_setting(ew.BUILD_SETTING) if ew.BUILD_SETTING.is_file() else None
    except ew.Refused:
        bs = None
    if not bs:
        raise NotPaid("no usable build setting (build-server.json)")
    where = repo()
    main = _git(["rev-parse", "refs/heads/main"], where).stdout.strip()
    held = (_json(data / HELD) if (data / HELD).is_file() else {}).get("main", "")
    with tempfile.TemporaryDirectory(prefix="owed-live-") as d:
        b = Path(d) / "live.bundle"
        args = ["bundle", "create", "-q", str(b), "refs/heads/main"]
        if SHA.match(held or "") and held != main and contains(main, held, where):
            args.append("^" + held)
        p = _git(args, where, timeout=1800)
        if p.returncode != 0:
            raise NotPaid("main's bundle could not be made: " + p.stderr.strip()[:200])
        buf = io.BytesIO()
        with tarfile.open(fileobj=buf, mode="w") as tf:
            for name, blob in (("in.bundle", b.read_bytes()), ("owed.txt", ("\n".join(sorted(owed)) + "\n").encode())):
                info = tarfile.TarInfo(name)
                info.size = len(blob)
                tf.addfile(info, io.BytesIO(blob))
        order = Path(d) / "live.tar"
        order.write_bytes(buf.getvalue())
        with order.open("rb") as fh:
            code, said = ew.ssh(bs, ["live"], stdin=fh, timeout=1800)
    if not said or said.get("state") != "started" or not RUN_ID.match(str(said.get("id", ""))):
        raise NotPaid("the build account did not start the run: %s" % ((said or {}).get("reason")
                                                                        or (said or {}).get("words") or f"ssh exit {code}"))
    if said.get("holds_main") != main:
        raise NotPaid(f"the build account holds {said.get('holds_main')}, not main's tip {main}")
    with (data / LIVE_RUNS).open("a") as fh:
        fh.write(json.dumps({"id": said["id"], "commit": main, "owed": len(owed), "at": time.strftime(
            "%Y-%m-%dT%H:%M:%SZ", time.gmtime())}) + "\n")
    tmp = data / f".{HELD}.{os.getpid()}.tmp"
    tmp.write_text(json.dumps({"main": main, "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}) + "\n")
    os.replace(tmp, data / HELD)
    print(f"Sent: run {said['id']}, {len(owed)} owed files on main {main[:10]}. When it is done (about 1 h 45 min "
          f"for group A, more with B), `owed.py pay --dry-run` says what it pays.")
    return 0


def the_run(data: Path, rid: str | None) -> dict:
    try:
        runs = [json.loads(x) for x in (data / LIVE_RUNS).read_text().splitlines() if x.strip()]
    except (OSError, ValueError):
        raise NotPaid(f"no run sent ({LIVE_RUNS} cannot be read)") from None
    found = [r for r in runs if rid is None or r.get("id") == rid]
    if not found:
        raise NotPaid(f"no run {rid} was sent from this Mac")
    return found[-1]


def fetch_result(data: Path, run: dict) -> dict:
    """The run's result as the backup repository holds it now, checked to be the build runner's own for this run."""
    f = data / BUILD_BACKUP
    try:
        lines = [x.strip() for x in f.read_text().splitlines() if x.strip()] if f.is_file() and not f.is_symlink() else []
    except OSError:
        lines = []
    if len(lines) != 1 or lines[0].startswith("-"):
        raise NotPaid(f"no backup repository named (the owner's file {BUILD_BACKUP})")
    cache = data / BUILD_CACHE
    if not cache.is_dir() and _git(["init", "-q", "--bare", str(cache)]).returncode != 0:
        raise NotPaid("the backup's cache could not be made")
    if _git(["--git-dir", str(cache), "fetch", "-q", "--no-tags", "--", lines[0],
             f"+refs/heads/{BUILD_BRANCH}:refs/heads/{BUILD_BRANCH}"]).returncode != 0:
        raise NotPaid("the backup repository could not be fetched")
    path = f"live/{run['commit']}/{run['id']}.json"
    p = _git(["--git-dir", str(cache), "show", f"refs/heads/{BUILD_BRANCH}:{path}"])
    if p.returncode != 0:
        raise NotPaid(f"the backup holds no result of run {run['id']} yet (it is running, or the backup timer has not "
                      "pushed it)")
    try:
        r = json.loads(p.stdout)
    except ValueError:
        raise NotPaid("the run's result is not JSON") from None
    if not isinstance(r, dict) or r.get("runner") != BUILD_RUNNER or r.get("kind") != "live" or \
            r.get("state") != "done" or r.get("id") != run["id"] or r.get("commit") != run["commit"]:
        raise NotPaid("the result is not the build runner's finished live run of this id and commit")
    if r.get("verdict") not in ("pass", "fail"):
        raise NotPaid(f"the run has no verdict to pay from ({r.get('verdict')}: {r.get('words', '')})")
    if any(g.get("left") != 0 for g in r.get("groups", [])):
        raise NotPaid("the run left containers behind; nothing from it is paid")
    if not isinstance(r.get("files"), dict):
        raise NotPaid("the result names no files")
    return r


def pay(argv: list[str], data: Path = DATA) -> int:
    """`owed.py pay [--dry-run] [<run id>]`."""
    dry = "--dry-run" in argv
    named = [a for a in argv if a != "--dry-run"]
    if len(named) > 1 or (named and not RUN_ID.match(named[0])):
        raise NotPaid("usage: owed.py pay [--dry-run] [<run id>]")
    run = the_run(data, named[0] if named else None)
    r = fetch_result(data, run)
    where = repo()
    if _git(["merge-base", "--is-ancestor", run["commit"], "refs/heads/main"], where).returncode != 0:
        raise NotPaid(f"the run tested {run['commit'][:10]}, which is not on main")
    owed, problems = outstanding(data)
    if problems:
        raise NotPaid("the records cannot be read, so what is owed is not known: " + "; ".join(problems))
    payable, kept = [], []
    for t, o in sorted(owed.items()):
        c = r["files"].get(t)
        if c is None:
            kept.append((t, (r.get("not_run") or {}).get(t) or "not in this run (owed since it was sent)"))
        elif not contains(run["commit"], o.get("merge", ""), where):
            kept.append((t, f"owed by {o.get('slice')}'s merge {str(o.get('merge'))[:10]}, which is not in the commit "
                            "the run tested"))
        elif not c.get("tests"):
            kept.append((t, "no test of it was collected"))
        elif c.get("failed") or c.get("errors"):
            kept.append((t, f"{c.get('failed', 0)} failed, {c.get('errors', 0)} errors"))
        elif not c.get("passed"):
            kept.append((t, "every test skipped (%s)" % "; ".join(c.get("skips") or [])[:200]))
        else:
            payable.append(t)
    for t in payable:
        print(f"{'would pay' if dry else 'paid'}: {t}")
    for t, why in kept:
        print(f"still owed: {t}   ({why})")
    if not dry and payable:
        ct = _git(["show", "-s", "--format=%ct", run["commit"]], where).stdout.strip()
        tested_at = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(int(ct))) if ct.isdigit() else None
        record_paid(payable, run["commit"], r.get("log", ""), data, tested_at=tested_at)
    print(f"{len(payable)} {'would be paid' if dry else 'paid'}, {len(kept)} still owed, from run {run['id']} on "
          f"{run['commit'][:10]}.")
    return 0


def main(argv: list[str]) -> int:
    if argv[1:2] in (["live"], ["pay"]):
        try:
            if argv[1] == "pay":
                return pay(argv[2:])
            if argv[2:] and argv[2] != "--only":
                raise NotPaid("usage: owed.py live [--only <file>...]")
            return send(only=argv[3:] if argv[2:3] == ["--only"] else None)
        except NotPaid as e:
            print(f"Refused: {e}", file=sys.stderr)
            return 1
    owed, problems = outstanding()
    for p in problems:
        print(f"owed.py: {p}", file=sys.stderr)
    for t, o in sorted(owed.items()):
        print(f"owed: {t}   (slice {o['slice']}, merge {o['merge'][:10]}, {o['at']})")
    if argv[1:2] == ["check"]:
        if problems:
            print("Refused: the slice line's records cannot be read, so what live tests are owed is not known.",
                  file=sys.stderr)
            return 1
        if owed:
            print(f"Refused: {len(owed)} live test files are owed (merged while the live step was off) and have not "
                  "run since. A release waits until every one has run green: turn the live step on "
                  "(OspreyFlow_Build/process/lanes/v062/live_step.yaml) and the next merge runs them.", file=sys.stderr)
            return 1
        print("No live test is owed.")
    elif not owed:
        print("No live test is owed.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
