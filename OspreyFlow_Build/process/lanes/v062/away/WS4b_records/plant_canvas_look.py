"""WS4b (rule 15): canvas-look's link measurement shown red at its real call sites, each plant applied, the spec run and
the file restored byte for byte: (1) the spec not asking for links alone (its new check must say a node is still
drawn); (2) WS4a's own plant, links hidden past zoom 1.2 at the edge reducer (the contrast must fall)."""
import subprocess
W = "/home/ospreyflow_build/away-ws4b/OspreyFlow_Core/apps/workspace/"
LOG = "/home/ospreyflow_build/ws4b-tools/plant_canvas_look.log"
PLANTS = [
    ("the spec never asks for links alone", "keyboard/canvas-look.spec.ts",
     "  await page.evaluate(() => window.__CANVAS__!.linksOnly(true));\n", ""),
    ("links hidden past zoom 1.2 at the edge reducer", "src/canvas/GlassCanvas.tsx",
     "          if (!drawnByItselfRef.current(edgeId, ratio)) return { ...data, visibility: \"hidden\" as const };",
     "          if (!drawnByItselfRef.current(edgeId, ratio) || ratio > 1.2) return { ...data, visibility: \"hidden\" as const };"),
]
out = open(LOG, "w")
for name, path, old, new in PLANTS:
    original = open(W + path).read()
    assert original.count(old) == 1, name
    try:
        open(W + path, "w").write(original.replace(old, new))
        r = subprocess.run("/home/ospreyflow_build/ws4b-tools/spec_run.sh plant-look keyboard/canvas-look.spec.ts", shell=True, capture_output=True, text=True)
        full = open("/home/ospreyflow_build/ws4b-tools/spec-plant-look.log").read()
        out.write(f"== {name}\n{r.stdout}")
        out.write("".join(l + "\n" for l in full.splitlines() if "link contrast" in l or "Received:" in l or "a node is still drawn" in l))
        out.flush()
    finally:
        open(W + path, "w").write(original)
    assert open(W + path).read() == original
out.close()
print(open(LOG).read())
