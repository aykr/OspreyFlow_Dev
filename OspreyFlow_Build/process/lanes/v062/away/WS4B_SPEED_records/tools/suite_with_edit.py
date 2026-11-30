"""WS4b-speed: a command in apps/workspace (ws_run.sh) with probe_run.py's measurement-only edits applied for the run,
every edited file restored by md5 afterwards and the restore recorded in the run's log. Never commits.

usage: python3 suite_with_edit.py <label> <edit>[+<edit>...] <command...>     (edit "none" for none)
"""

import hashlib
import pathlib
import subprocess
import sys

TOOLS = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(TOOLS))
from probe_run import EDITS  # noqa: E402

R = pathlib.Path("/home/ospreyflow_build/away-ws4b-speed")


def md5(p: pathlib.Path) -> str:
    return hashlib.md5(p.read_bytes()).hexdigest()


def main() -> int:
    label, edits, command = sys.argv[1], sys.argv[2], " ".join(sys.argv[3:])
    names = [] if edits == "none" else edits.split("+")
    saved: dict[pathlib.Path, tuple[bytes, str]] = {}
    try:
        for name in names:
            for rel, old, new in EDITS[name]:
                f = R / rel
                if f not in saved:
                    saved[f] = (f.read_bytes(), md5(f))
                text = f.read_text()
                if text.count(old) != 1:
                    raise SystemExit(f"edit {name}: anchor found {text.count(old)} times in {rel}")
                f.write_text(text.replace(old, new))
        rc = subprocess.call(["bash", str(TOOLS / "ws_run.sh"), label, command])
    finally:
        for f, (data, _) in saved.items():
            f.write_bytes(data)
        ok = all(md5(f) == h for f, (_, h) in saved.items())
        with open(TOOLS.parent / "runs" / f"{label}.log", "a") as log:
            log.write(f"suite_with_edit: edits {names or 'none'}; restored by md5: {ok}\n")
    return rc


if __name__ == "__main__":
    sys.exit(main())
