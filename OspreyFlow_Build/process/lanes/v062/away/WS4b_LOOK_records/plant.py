#!/usr/bin/env python3
"""WS4b-look: planted faults at the real call site (rule 15), one at a time. Each plant replaces one exact text in one
file, runs the named Playwright spec through pw.sh (D246's namespace, nice 19), and restores the file, checked by md5.

usage: plant.py <plant set> [name …]     (a set below; with names, only those plants)
"""
import hashlib
import pathlib
import subprocess
import sys

ROOT = pathlib.Path("/home/ospreyflow_build/away-ws4b-look")
WS = ROOT / "OspreyFlow_Core/apps/workspace"
RECORDS = ROOT / "OspreyFlow_Build/process/lanes/v062/away/WS4b_LOOK_records"

# name: (file, the text, the plant, config, the spec and its arguments)
SETS = {
    "export": {
        "no-drawing-at-the-call": (
            "src/canvas/GlassCanvas.tsx",
            "return captureChartImage(sigma, mark, canvasDrawingRef.current ?? undefined);",
            "return captureChartImage(sigma, mark);",
            "playwright", "export-links.spec.ts",
        ),
        "edge-reducer-not-adopted": (
            "src/export/chartExport.ts",
            "  fields.edgeReducer = drawing.edgeReducer;\n",
            "",
            "playwright", "export-links.spec.ts",
        ),
        "no-redraw-after-adopting": (
            "src/export/chartExport.ts",
            "  fields.edgeReducer = drawing.edgeReducer;\n  renderer.refresh();\n",
            "  fields.edgeReducer = drawing.edgeReducer;\n",
            "playwright", "export-links.spec.ts",
        ),
    },
}


def md5(path: pathlib.Path) -> str:
    return hashlib.md5(path.read_bytes()).hexdigest()


def main() -> int:
    plants = SETS[sys.argv[1]]
    names = sys.argv[2:] or list(plants)
    log = RECORDS / f"plant_{sys.argv[1]}.log"
    with log.open("a") as out:
        for name in names:
            rel, old, new, config, *spec = plants[name]
            path = WS / rel
            before = md5(path)
            text = path.read_text()
            if text.count(old) != 1:
                out.write(f"== {name}: the text to plant over is in {rel} {text.count(old)} times, not once: not run\n")
                continue
            path.write_text(text.replace(old, new))
            out.write(f"== plant {name} in {rel} ({before} -> {md5(path)})\n")
            out.flush()
            try:
                result = subprocess.run(
                    ["bash", str(RECORDS / "pw.sh"), f"plant-{sys.argv[1]}-{name}", config, *spec],
                    capture_output=True, text=True,
                )
                out.write(result.stdout)
            finally:
                path.write_text(text)
                out.write(f"   restored by md5: {md5(path) == before}\n")
                out.flush()
    print(log.read_text())
    return 0


if __name__ == "__main__":
    sys.exit(main())
