"""WS4b-perf: one bounded experiment. Applies an experiment's edits to the tree (measurement only), copies the probe in
if asked, runs perf_run.sh alone, then restores every file by md5 and removes the probe. Never commits.

usage: python3 experiment.py <experiment> <label> <repo> [spec ...]
"""

import hashlib
import os
import pathlib
import shutil
import subprocess
import sys

TOOLS = pathlib.Path(__file__).resolve().parent
CANVAS = "OspreyFlow_Core/apps/workspace/src/canvas/GlassCanvas.tsx"

COUNT = [
    (
        CANVAS,
        "        nodeReducer: (nodeId, data, attrs) => {\n",
        "        nodeReducer: (nodeId, data, attrs) => {\n"
        "          { const c = (window as any).__WS4B_COUNTS__; if (c) c.node += 1; }\n",
    ),
    (
        CANVAS,
        "        edgeReducer: (edgeId, data, raw) => {\n",
        "        edgeReducer: (edgeId, data, raw) => {\n"
        "          { const c = (window as any).__WS4B_COUNTS__; if (c) c.edge += 1; }\n",
    ),
]
DEMOTE = [
    (
        CANVAS,
        "      currentSigma = sigma;\n",
        "      currentSigma = sigma;\n"
        "      // WS4b-perf experiment (measurement only): the reducers treated as reading item state, not graph state.\n"
        '      (sigma as any).internals.nodeStyleAnalysis.dependency = "item-state";\n'
        '      (sigma as any).edgeStyleAnalysis.dependency = "item-state";\n',
    ),
]

COUNT_S3 = [  # the same counters in WS4a's Sigma 3 canvas, whose reducers take two arguments
    (
        CANVAS,
        "        nodeReducer: (nodeId, data) => {\n",
        "        nodeReducer: (nodeId, data) => {\n"
        "          { const c = (window as any).__WS4B_COUNTS__; if (c) c.node += 1; }\n",
    ),
    (
        CANVAS,
        "        edgeReducer: (edgeId, data) => {\n",
        "        edgeReducer: (edgeId, data) => {\n"
        "          { const c = (window as any).__WS4B_COUNTS__; if (c) c.edge += 1; }\n",
    ),
]

SETTINGS = "OspreyFlow_Core/apps/workspace/src/canvas/sigmaSettings.ts"
NO_EDGE_EVENTS = [(SETTINGS, "  enableEdgeEvents: true,", "  enableEdgeEvents: false,")]
NO_LABELS = [(SETTINGS, "  renderLabels: true,", "  renderLabels: false,")]
NO_EDGE_LABELS = [(SETTINGS, "  renderEdgeLabels: true,", "  renderEdgeLabels: false,")]

PRIMS = "OspreyFlow_Core/apps/workspace/src/canvas/sigmaPrimitives.ts"
FILL_ONLY = [(PRIMS, "    layers: [\n      // A dot has no picture: its colour fills it. A tile's picture covers the fill entirely.\n      layerFill(),\n",
              "    layers: [\n      layerFill(),\n    ],\n    unusedLayers: [\n")]
PLAIN_LINKS = [(PRIMS, "      layerPlain({ color: { attribute: \"plainColor\", default: TRANSPARENT } }),\n      // An attribute of 0",
                "      layerPlain({ color: { attribute: \"plainColor\", default: TRANSPARENT } }),\n    ],\n    unusedLayers: [\n      // An attribute of 0")]
PICK8 = [(SETTINGS, "  stagePadding: 80,", "  stagePadding: 80,\n  pickingDownSizingRatio: 8,")]

EXPERIMENTS = {
    "none": [],
    "count": COUNT,
    "count-s3": COUNT_S3,
    "demote": DEMOTE,
    "count+demote": COUNT + DEMOTE,
    "demote+noedgeevents": DEMOTE + NO_EDGE_EVENTS,
    "demote+nolabels": DEMOTE + NO_LABELS,
    "demote+fillonly": DEMOTE + FILL_ONLY,
    "demote+pick8": DEMOTE + PICK8,
    "noedgeevents": NO_EDGE_EVENTS,
    "pick8": PICK8,
    "plainlinks": PLAIN_LINKS,
    "plainlinks+noedgeevents": PLAIN_LINKS + NO_EDGE_EVENTS,
    "demote+noedgelabels": DEMOTE + NO_EDGE_LABELS,
    "demote+nolabels+noedgelabels+noedgeevents": DEMOTE + NO_LABELS + NO_EDGE_LABELS + NO_EDGE_EVENTS,
}


def md5(p: pathlib.Path) -> str:
    return hashlib.md5(p.read_bytes()).hexdigest()


def main() -> int:
    name, label, repo, *specs = sys.argv[1:]
    root = pathlib.Path(repo).expanduser().resolve()
    edits = EXPERIMENTS[name]
    files = sorted({f for f, _, _ in edits})
    originals = {f: (root / f).read_bytes() for f in files}
    sums = {f: md5(root / f) for f in files}
    probes = [pathlib.Path(s).name for s in specs if pathlib.Path(s).name.startswith("ws4bperf-")]
    probe_dsts = [root / "OspreyFlow_Core/apps/workspace/perf" / p for p in probes]
    use_probe = bool(probes)
    notes = [f"experiment {name}: {len(edits)} edits in {files or 'no file'}; probe {'in' if use_probe else 'not used'}"]
    try:
        texts = {f: (root / f).read_text() for f in files}
        for f, old, new in edits:
            assert texts[f].count(old) == 1, f"edit site not unique in {f}: {old!r}"
            texts[f] = texts[f].replace(old, new)
        for f in files:
            (root / f).write_text(texts[f])
        for p, dst in zip(probes, probe_dsts):
            shutil.copy(TOOLS / p, dst)
        run = subprocess.run(
            [str(TOOLS / "perf_run.sh"), label, str(root), *specs],
            env={"PATH": "/home/ospreyflow_build/.local/node/bin:/usr/bin:/bin", "HOME": str(pathlib.Path.home()),
                 "PERF_ENV": os.environ.get("PERF_ENV", "")},
        )
        notes.append(f"perf_run exit {run.returncode}")
    finally:
        for f in files:
            (root / f).write_bytes(originals[f])
        for dst in probe_dsts:
            if dst.exists():
                dst.unlink()
    restored = all(md5(root / f) == sums[f] for f in files)
    notes.append(f"restored by md5: {restored}; probes removed: {not any(d.exists() for d in probe_dsts)}")
    status = subprocess.run(["git", "-C", str(root), "status", "--porcelain"], capture_output=True, text=True).stdout
    notes.append(f"tree after: {len(status.splitlines())} changed paths")
    log = pathlib.Path(
        "/home/ospreyflow_build/away-ws4b-perf/OspreyFlow_Build/process/lanes/v062/away/WS4B_PERF_records/runs"
    ) / f"{label}.log"
    with log.open("a") as fh:
        fh.write("\n".join(notes) + "\n")
    print("\n".join(notes))
    return 0 if restored else 1


if __name__ == "__main__":
    sys.exit(main())
