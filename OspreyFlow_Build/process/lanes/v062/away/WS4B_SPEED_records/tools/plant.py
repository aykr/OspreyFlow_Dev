"""WS4b-speed: plants (rule 15). Each plant edits one file of the product, runs the tests meant to catch it, records
whether they went red, and restores the file by md5. Never commits.

usage: python3 plant.py <set> [plant ...]     sets: q2, q4; with no plant named, every plant in the set
"""

import hashlib
import pathlib
import subprocess
import sys

R = pathlib.Path("/home/ospreyflow_build/away-ws4b-speed")
TOOLS = pathlib.Path(__file__).resolve().parent
RUNS = TOOLS.parent / "runs"
WS = "OspreyFlow_Core/apps/workspace"
DEP = f"{WS}/src/canvas/reducerDependency.ts"
CAM = "OspreyFlow_Core/packages/glass-shared/src/canvas/cameraMoves.ts"
CANVAS = f"{WS}/src/canvas/GlassCanvas.tsx"
SETTINGS = f"{WS}/src/canvas/sigmaSettings.ts"

KEYBOARD = ("keyboard", "keyboard/canvas-reducer-passes.spec.ts")
UNIT_Q2 = ("unit", "src/canvas/reducerDependency.test.ts src/canvas/cameraMoves.test.ts")

PLANTS = {
    "q2": {
        "no-declaration": (DEP, "  if (nodes?.dependency !== \"graph-state\" || edges?.dependency !== \"graph-state\") return false;\n",
                           "  return false;\n", [KEYBOARD, UNIT_Q2]),
        "field-moved": (DEP, "  const nodes = fields.internals?.nodeStyleAnalysis;\n",
                        "  const nodes = (fields.internals as { nodeStyles?: { dependency?: unknown } } | undefined)?.nodeStyles;\n",
                        [KEYBOARD]),
        "no-stop-refresh": (CANVAS, "      const detachStopRefresh = refreshNodesWhenCameraStops(sigma);\n",
                            "      const detachStopRefresh = () => undefined;\n", [KEYBOARD]),
        "no-idle-check": (CAM, "    if (camera.isAnimating() || !sigma.getGraphState().isIdle) {\n",
                          "    if (camera.isAnimating()) {\n", [UNIT_Q2]),
        "detach-keeps-timer": (CAM, "    if (pending !== null) timers.clear(pending);\n    pending = null;\n  };\n}",
                               "  };\n}", [UNIT_Q2]),
    },
    # refreshEndpoints' plants (q2 no-endpoints; review no-endpoint-wiring, endpoints-unbatched) were removed with it on
    # review: their logs stay in runs/ (plants-q2.log, plants-review.log).
    "review": {
        # Q4's wiring at the call site (review item 3): the first frame's setting left as the constant's.
        "no-initial-picking": (CANVAS, "          enableEdgeEvents: picksLinks(zoomBandForRatio(1), graph.size, selectedEdgeRef.current !== null || pathHasLinksRef.current),\n",
                               "          enableEdgeEvents: true,\n", [("keyboard", "keyboard/canvas-link-picking.spec.ts")]),
        # ... and never synced after (band changes, a chosen link, the view's size).
        "no-picking-sync": (CANVAS, "      syncPickingRef.current = () =>\n        syncLinkPicking(sigma, graph.size, selectedEdgeRef.current !== null || pathHasLinksRef.current);\n",
                            "      syncPickingRef.current = () => false;\n", [("keyboard", "keyboard/canvas-link-picking.spec.ts")]),
        # A link drawn by itself not counted (review item 2).
        "alone-ignored": (CANVAS, "        syncLinkPicking(sigma, graph.size, selectedEdgeRef.current !== null || pathHasLinksRef.current);\n",
                          "        syncLinkPicking(sigma, graph.size, false);\n", [("keyboard", "keyboard/canvas-link-picking.spec.ts")]),
        # The stop refresh nodes only, as before review (review item 5).
        "stop-nodes-only": (CAM, "      sigma.refresh({ partialGraph: { nodes: graph.nodes(), edges: graph.edges() }, skipIndexation: true, schedule: true });\n",
                            "      sigma.refresh({ partialGraph: { nodes: graph.nodes() }, skipIndexation: true, schedule: true });\n",
                            [("keyboard", "keyboard/canvas-reducer-passes.spec.ts"), UNIT_Q2]),
    },
    "q4": {
        "band-only": (f"{WS}/src/canvas/linkPicking.ts", "  return !drawsCommunityLinks(band, linkCount);\n",
                      "  void linkCount;\n  return !(band === \"overview\" || band === \"structure\");\n",
                      [("keyboard", "keyboard/canvas-link-picking.spec.ts"), ("unit", "src/canvas/linkPicking.test.ts")]),
        "never-synced": (f"{WS}/src/canvas/linkPicking.ts", "  sigma.setSetting(\"enableEdgeEvents\", want);\n  return true;\n",
                         "  return false;\n", [("unit", "src/canvas/linkPicking.test.ts")]),
    },
}


def md5(p: pathlib.Path) -> str:
    return hashlib.md5(p.read_bytes()).hexdigest()


def run(label: str, kind: str, target: str) -> int:
    if kind == "unit":
        return subprocess.call(["bash", str(TOOLS / "ws_run.sh"), label, f"npx vitest run {target}"],
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    env = {"PW_CONFIG": "keyboard/playwright.config.ts", "PATH": "/usr/bin:/bin"}
    import os
    return subprocess.call(["bash", str(TOOLS / "perf_run.sh"), label, str(R), target],
                           env=dict(os.environ, **env), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def main() -> int:
    group = sys.argv[1]
    names = sys.argv[2:] or list(PLANTS[group])
    summary = []
    for name in names:
        rel, old, new, checks = PLANTS[group][name]
        f = R / rel
        original = f.read_bytes()
        h = md5(f)
        text = original.decode()
        if text.count(old) != 1:
            summary.append(f"{name}: anchor found {text.count(old)} times in {rel}: NOT PLANTED")
            continue
        try:
            f.write_text(text.replace(old, new))
            for kind, target in checks:
                label = f"plant-{group}-{name}-{kind}"
                rc = run(label, kind, target)
                log = (RUNS / f"{label}.log").read_text(errors="replace")
                reds = [l.strip() for l in log.splitlines() if l.strip().startswith(("×", "✘"))]
                # The runners' own exit is their summary's, not the tests': red is read from the cases.
                summary.append(f"{name} [{kind}]: {'RED' if reds else 'green (not caught)'}; red cases: {reds or 'none'}")
        finally:
            f.write_bytes(original)
            summary.append(f"{name}: {rel} restored by md5: {md5(f) == h}")
    out = RUNS / f"plants-{group}.log"
    with open(out, "a") as log:
        log.write("\n".join(summary) + "\n")
    print("\n".join(summary))
    return 0


if __name__ == "__main__":
    sys.exit(main())
