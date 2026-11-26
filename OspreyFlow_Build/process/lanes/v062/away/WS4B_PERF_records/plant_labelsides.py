"""WS4b-perf: plants in `labelSides` (src/canvas/labelStyle.ts), each run against labelStyle.test.ts and restored.

Each plant is a defect the cache could have, written into the function the canvas's reducer calls (rule 15): the
test that is meant to catch it must go red, and the file must be restored byte for byte (md5) afterwards.
usage: python3 plant_labelsides.py   (from the worktree's root)
"""

import hashlib
import pathlib
import subprocess
import sys

ROOT = pathlib.Path.cwd()
FILE = ROOT / "OspreyFlow_Core/apps/workspace/src/canvas/labelStyle.ts"
LOG = ROOT / "OspreyFlow_Build/process/lanes/v062/away/WS4B_PERF_records/plant_labelsides.log"
NS = pathlib.Path.home() / "osprey-d246/d246_ns.sh"

PLANTS = [
    (
        "the face-loaded listener left out",
        'fonts?.addEventListener("loadingdone", forget);',
        "void fonts;",
        "measures again once a face has finished loading",
    ),
    (
        "the cache keyed by the text alone, not its face",
        "widths.get(font)?.get(text);\n    if (width === undefined) {\n      if (kept >= limit) forget();\n"
        "      let inFace = widths.get(font);\n      if (inFace === undefined) {\n        inFace = new Map();\n"
        "        widths.set(font, inFace);",
        'widths.get("")?.get(text);\n    if (width === undefined) {\n      if (kept >= limit) forget();\n'
        '      let inFace = widths.get("");\n      if (inFace === undefined) {\n        inFace = new Map();\n'
        '        widths.set("", inFace);',
        "the same text in two faces apart",
    ),
    (
        "the edge test given a width it does not have (20 pixels)",
        "labelPlacement({ x, size, textWidth: 0, canvasWidth })",
        "labelPlacement({ x, size, textWidth: 20, canvasWidth })",
        "decides a label by the right-hand edge from its width, to the pixel",
    ),
    (
        "the listener never removed",
        'dispose: () => fonts?.removeEventListener("loadingdone", forget),',
        "dispose: () => {},",
        "stops listening for faces when the canvas is taken down",
    ),
    (
        "the count of kept widths never reset when it starts again",
        "    widths.clear();\n    kept = 0;\n",
        "    widths.clear();\n",
        "keeps no more widths than its bound, and starts again past it",
    ),
    (
        "the bound never applied",
        "if (kept >= limit) forget();",
        "if (kept < 0) forget();",
        "keeps no more widths than its bound, and starts again past it",
    ),
]


def md5(path: pathlib.Path) -> str:
    return hashlib.md5(path.read_bytes()).hexdigest()


def main() -> int:
    original = FILE.read_text()
    before = md5(FILE)
    out = [f"labelStyle.ts md5 before {before}"]
    ok = True
    try:
        for name, old, new, expected_red in PLANTS:
            assert original.count(old) == 1, f"plant site not unique: {old}"
            FILE.write_text(original.replace(old, new))
            run = subprocess.run(
                ["bash", str(NS), "sh", "-c", "cd apps/workspace && npx vitest run src/canvas/labelStyle.test.ts"],
                env={"REPO": str(ROOT), "PATH": "/usr/bin:/bin", "HOME": str(pathlib.Path.home())},
                capture_output=True,
                text=True,
            )
            text = run.stdout + run.stderr
            failed = [line.strip() for line in text.splitlines() if "×" in line]
            red = run.returncode != 0 and any(expected_red in line for line in failed)
            ok = ok and red
            out.append(f"== plant: {name}\n   exit {run.returncode}; red as expected: {red}")
            out.extend(f"   {line}" for line in failed)
    finally:
        FILE.write_text(original)
    after = md5(FILE)
    out.append(f"labelStyle.ts md5 after {after}; restored: {after == before}")
    LOG.write_text("\n".join(out) + "\n")
    print("\n".join(out))
    return 0 if ok and after == before else 1


if __name__ == "__main__":
    sys.exit(main())
