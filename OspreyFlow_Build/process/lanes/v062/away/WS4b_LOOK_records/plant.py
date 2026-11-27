#!/usr/bin/env python3
"""WS4b-look: planted faults at the real call site (rule 15), one at a time. Each plant replaces exact texts in the
product's files, runs its check (a Playwright spec through pw.sh, or the link labels' measurement through measure.sh;
both in D246's namespace at nice 19), and restores every file, checked by md5.

usage: plant.py <plant set> [name …]     (a set below; with names, only those plants)
"""
import hashlib
import pathlib
import subprocess
import sys

ROOT = pathlib.Path("/home/ospreyflow_build/away-ws4b-look")
WS = ROOT / "OspreyFlow_Core/apps/workspace"
RECORDS = ROOT / "OspreyFlow_Build/process/lanes/v062/away/WS4b_LOOK_records"

GLASS = "src/canvas/GlassCanvas.tsx"
LAYER = "src/canvas/linkLabelLayer.ts"
SETTINGS = "src/canvas/sigmaSettings.ts"
ATTACH = "      const linkLabels = attachLinkLabelLayer(sigma, () => activePalette().textPrimary);\n"

# name: ([(file, the text, the plant), …], check). A check is ("pw", config, spec…), ("vt", test file…) or ("measure",).
SETS = {
    "export": {
        "no-drawing-at-the-call": (
            [(GLASS, "return captureChartImage(sigma, mark, canvasDrawingRef.current ?? undefined);",
              "return captureChartImage(sigma, mark);")],
            ("pw", "playwright", "export-links.spec.ts"),
        ),
        "edge-reducer-not-adopted": (
            [("src/export/chartExport.ts", "  fields.edgeReducer = drawing.edgeReducer;\n", "")],
            ("pw", "playwright", "export-links.spec.ts"),
        ),
        "no-redraw-after-adopting": (
            [("src/export/chartExport.ts", "  fields.edgeReducer = drawing.edgeReducer;\n  renderer.refresh();\n",
              "  fields.edgeReducer = drawing.edgeReducer;\n")],
            ("pw", "playwright", "export-links.spec.ts"),
        ),
    },
    "labels": {
        # The tree before item 2 (b46df516f): Sigma 4 writes its own link labels, and there is no layer.
        "sigma-4-labels-no-layer": (
            [(SETTINGS, "  renderEdgeLabels: false,\n", "  renderEdgeLabels: true,\n"),
             (GLASS, ATTACH, "      const linkLabels = { detach: () => {}, drawFor: (_c: unknown, _r: unknown) => {} };\n")],
            ("measure",),
        ),
        "no-layer": (
            [(GLASS, ATTACH, "      const linkLabels = { detach: () => {}, drawFor: (_c: unknown, _r: unknown) => {} };\n")],
            ("measure",),
        ),
        "sigma-4-labels-as-well": (
            [(SETTINGS, "  renderEdgeLabels: false,\n", "  renderEdgeLabels: true,\n")],
            ("measure",),
        ),
        "on-the-line": (
            [(LAYER, "context.fillText(label, -textLength / 2, lineSize / 2 + LINK_LABEL_SIZE);",
              "context.fillText(label, -textLength / 2, LINK_LABEL_SIZE / 3);")],
            ("measure",),
        ),
        "line-size-not-given": (
            [(GLASS, "            lineSize: isSelected ? Math.max(attrs.size * 2, 4) : faint ? Math.min(attrs.size, 0.5) : attrs.size,\n", "")],
            ("measure",),
        ),
        "size-12": (
            [(LAYER, "export const LINK_LABEL_SIZE = 14;", "export const LINK_LABEL_SIZE = 12;")],
            ("measure",),
        ),
        "secondary-text": (
            [(GLASS, ATTACH, ATTACH.replace("textPrimary", "textSecondary"))],
            ("measure",),
        ),
        "hovered-not-kept": (
            [(LAYER, "    hovered = node;\n", "    void node;\n")],
            ("measure",),
        ),
    },
    "units": {
        "hovered-not-kept": (
            [(LAYER, "    hovered = node;\n", "    void node;\n")],
            ("vt", "src/canvas/linkLabelLayer.test.ts"),
        ),
        "sigma-4-labels-as-well": (
            [(SETTINGS, "  renderEdgeLabels: false,\n", "  renderEdgeLabels: true,\n")],
            ("vt", "src/canvas/linkLabelLayer.test.ts"),
        ),
        "upside-down": (
            [(LAYER, "    else angle = Math.asin(dx / d) + Math.PI / 2;", "    else angle = Math.atan2(dy, dx);")],
            ("vt", "src/canvas/linkLabelLayer.test.ts"),
        ),
        "no-ellipsis": (
            [(LAYER, "  if (textLength > d) {", "  if (textLength < 0) {")],
            ("vt", "src/canvas/linkLabelLayer.test.ts"),
        ),
        "listener-left-on": (
            [(LAYER, "      sigma.removeListener(\"enterNode\", enter);\n", "")],
            ("vt", "src/canvas/linkLabelLayer.test.ts"),
        ),
        "above-the-line": (
            [(LAYER, "context.fillText(label, -textLength / 2, lineSize / 2 + LINK_LABEL_SIZE);",
              "context.fillText(label, -textLength / 2, -(lineSize / 2 + LINK_LABEL_SIZE));")],
            ("pw", "playwright", "link-labels.spec.ts"),
        ),
        "labels-not-in-the-export": (
            [(GLASS, "        drawOver: (context, renderer) => linkLabels.drawFor(context, renderer),\n", "")],
            ("pw", "playwright", "link-labels.spec.ts"),
        ),
        "not-redrawn-after-render": (
            [(LAYER, "  sigma.on(\"afterRender\", draw);\n", "")],
            ("pw", "playwright", "link-labels.spec.ts"),
        ),
    },
    # After review (WS4b-look): the new cases' plants, and the tree before item 2 against item 2's tests.
    "review": {
        "community-links-not-in-the-export": (
            [(GLASS, "          communityLinkLayer.drawFor(context, renderer as never);\n", "")],
            ("pw", "playwright", "export-links.spec.ts"),
        ),
        "node-reducer-not-adopted": (
            [("src/export/chartExport.ts", "  fields.nodeReducer = drawing.nodeReducer;\n", "")],
            ("pw", "playwright", "export-links.spec.ts"),
        ),
        "secondary-text": (
            [(GLASS, ATTACH, ATTACH.replace("textPrimary", "textSecondary"))],
            ("pw", "playwright", "link-labels.spec.ts"),
        ),
        "line-size-not-given": (
            [(GLASS, "            lineSize: isSelected ? Math.max(attrs.size * 2, 4) : faint ? Math.min(attrs.size, 0.5) : attrs.size,\n", "")],
            ("pw", "playwright", "link-labels.spec.ts"),
        ),
        "line-size-not-scaled": (
            [(LAYER, "      sigma.scaleSize(link.lineSize ?? 0.5),", "      link.lineSize ?? 0.5,")],
            ("vt", "src/canvas/linkLabelLayer.test.ts"),
        ),
        "node-size-not-scaled": (
            [(LAYER, "      { x: a.x, y: a.y, size: sigma.scaleSize(from.size) },", "      { x: a.x, y: a.y, size: from.size },")],
            ("vt", "src/canvas/linkLabelLayer.test.ts"),
        ),
        "before-item-2-keyboard": (
            [(SETTINGS, "  renderEdgeLabels: false,\n", "  renderEdgeLabels: true,\n"),
             (GLASS, ATTACH, "      const linkLabels = { detach: () => {}, drawFor: (_c: unknown, _r: unknown) => {} };\n")],
            ("pw", "playwright", "link-labels.spec.ts"),
        ),
        "before-item-2-units": (
            [(SETTINGS, "  renderEdgeLabels: false,\n", "  renderEdgeLabels: true,\n")],
            ("vt", "src/canvas/linkLabelLayer.test.ts"),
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
            edits, check = plants[name]
            kept: dict[pathlib.Path, tuple[str, str]] = {}
            ok = True
            for rel, old, new in edits:
                path = WS / rel
                if path not in kept:
                    kept[path] = (path.read_text(), md5(path))
                text = path.read_text()
                if text.count(old) != 1:
                    out.write(f"== {name}: the text to plant over is in {rel} {text.count(old)} times, not once: not run\n")
                    ok = False
                    break
                path.write_text(text.replace(old, new))
            try:
                if ok:
                    out.write(f"== plant {name}: " + "; ".join(f"{p.relative_to(WS)} {b} -> {md5(p)}" for p, (_, b) in kept.items()) + "\n")
                    out.flush()
                    if check[0] == "pw":
                        cmd = ["bash", str(RECORDS / "pw.sh"), f"plant-{sys.argv[1]}-{name}", *check[1:]]
                    elif check[0] == "vt":
                        cmd = ["bash", str(RECORDS / "vt.sh"), f"plant-{sys.argv[1]}-{name}", *check[1:]]
                    else:
                        cmd = ["bash", str(RECORDS / "measure.sh"), f"plant-{name}"]
                    result = subprocess.run(cmd, capture_output=True, text=True)
                    out.write(result.stdout)
            finally:
                for path, (text, before) in kept.items():
                    path.write_text(text)
                    out.write(f"   {path.relative_to(WS)} restored by md5: {md5(path) == before}\n")
                out.flush()
    print(log.read_text())
    return 0


if __name__ == "__main__":
    sys.exit(main())
