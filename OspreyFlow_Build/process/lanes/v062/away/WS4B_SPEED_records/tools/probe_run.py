"""WS4b-speed: one probe run. Copies the named probe specs into the tree's perf/ (or keyboard/) folder, applies any
measurement-only edits named, runs perf_run.sh alone, then removes the probes and restores every edited file by md5,
recording the restore in the run's log. Never commits.

usage: python3 probe_run.py <label> <repo> [--edit NAME ...] [--config CONFIG] <probe.spec.ts> ...
  a probe is a file in ../probes, copied beside CONFIG (default perf/playwright.config.ts)
"""

import hashlib
import os
import pathlib
import shutil
import subprocess
import sys

TOOLS = pathlib.Path(__file__).resolve().parent
PROBES = TOOLS.parent / "probes"
RUNS = TOOLS.parent / "runs"
CANVAS = "OspreyFlow_Core/apps/workspace/src/canvas/GlassCanvas.tsx"
SETTINGS = "OspreyFlow_Core/apps/workspace/src/canvas/sigmaSettings.ts"

EDITS = {
    # The reducers' calls counted (WS4b-perf's E1 counter), for a probe that reads window.__WS4B_COUNTS__.
    "count": [
        (CANVAS, "        nodeReducer: (nodeId, data, attrs) => {\n",
         "        nodeReducer: (nodeId, data, attrs) => {\n"
         "          { const c = (window as any).__WS4B_COUNTS__; if (c) c.node += 1; }\n"),
        (CANVAS, "        edgeReducer: (edgeId, data, raw) => {\n",
         "        edgeReducer: (edgeId, data, raw) => {\n"
         "          { const c = (window as any).__WS4B_COUNTS__; if (c) c.edge += 1; }\n"),
    ],
    # The renderer on the window, for a probe that watches its refreshes (measurement only).
    "expose": [(CANVAS, "      currentSigma = sigma;\n", "      currentSigma = sigma;\n      (window as any).__SIGMA__ = sigma;\n")],
    # Link picking everywhere, as before Q4 (a control for a Q4 probe).
    "picking-always": [(f"OspreyFlow_Core/apps/workspace/src/canvas/linkPicking.ts",
                        "  return linksDrawnAlone || !drawsCommunityLinks(band, linkCount);\n",
                        "  void band; void linkCount; void linksDrawnAlone; return true;\n")],
    "pick4": [(SETTINGS, "  enableEdgeEvents: true,", "  pickingDownSizingRatio: 4,\n  enableEdgeEvents: true,")],
    "pick8": [(SETTINGS, "  enableEdgeEvents: true,", "  pickingDownSizingRatio: 8,\n  enableEdgeEvents: true,")],
}


def md5(path: pathlib.Path) -> str:
    return hashlib.md5(path.read_bytes()).hexdigest()


def main() -> int:
    args = sys.argv[1:]
    label, repo = args[0], pathlib.Path(args[1])
    rest = args[2:]
    edits: list[str] = []
    config = "perf/playwright.config.ts"
    probes: list[str] = []
    i = 0
    while i < len(rest):
        if rest[i] == "--edit":
            edits.append(rest[i + 1]); i += 2
        elif rest[i] == "--config":
            config = rest[i + 1]; i += 2
        else:
            probes.append(rest[i]); i += 1
    ws = repo / "OspreyFlow_Core/apps/workspace"
    dest_dir = ws / pathlib.Path(config).parent
    before: dict[pathlib.Path, str] = {}
    saved: dict[pathlib.Path, bytes] = {}
    copied: list[pathlib.Path] = []
    try:
        for name in edits:
            for rel, old, new in EDITS[name]:
                f = repo / rel
                if f not in saved:
                    saved[f] = f.read_bytes(); before[f] = md5(f)
                text = f.read_text()
                if text.count(old) != 1:
                    raise SystemExit(f"edit {name}: anchor found {text.count(old)} times in {rel}")
                f.write_text(text.replace(old, new))
        for p in probes:
            target = dest_dir / pathlib.Path(p).name
            if target.exists():
                raise SystemExit(f"{target} exists already")
            shutil.copy(PROBES / p, target); copied.append(target)
        specs = [str(pathlib.Path(config).parent / pathlib.Path(p).name) for p in probes]
        env = dict(os.environ, PW_CONFIG=config)
        if edits:
            env["PERF_ENV"] = (env.get("PERF_ENV", "") + f" WS4B_SPEED_EDITS={'+'.join(edits)}").strip()
        rc = subprocess.call(["bash", str(TOOLS / "perf_run.sh"), label, str(repo), *specs], env=env)
    finally:
        for c in copied:
            c.unlink(missing_ok=True)
        for f, data in saved.items():
            f.write_bytes(data)
        ok = all(md5(f) == h for f, h in before.items()) and not any(c.exists() for c in copied)
        with open(RUNS / f"{label}.log", "a") as log:
            log.write(f"probe_run: edits {edits or 'none'}; probes {probes}; removed and restored by md5: {ok}\n")
        print(f"restored by md5: {ok}")
    return rc


if __name__ == "__main__":
    sys.exit(main())
