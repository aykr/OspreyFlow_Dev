"""WS4b cases 4 and 8 (rule 15): one setting planted at the top level of the options at each real call site, where
Sigma 4 ignores it; the read-back spec must go red. Each plant is applied, the spec run, and the file restored
byte for byte; the typecheck's verdict on each plant is recorded too (the plant is cast, as a hurried port would)."""
import subprocess
import sys

W = "/home/ospreyflow_build/away-ws4b/OspreyFlow_Core/apps/workspace/"
LOG = "/home/ospreyflow_build/ws4b-tools/plant_settings.log"

PLANTS = [
    (
        "case 4: the canvas's hideEdgesOnMove at the top level",
        "src/canvas/GlassCanvas.tsx",
        "        settings: GLASS_SIGMA_SETTINGS,\n      });",
        "        settings: (({ hideEdgesOnMove: _moved, ...rest }) => rest)(GLASS_SIGMA_SETTINGS),\n        ...({ hideEdgesOnMove: true } as object),\n      });",
    ),
    (
        "case 8: the Studio preview's itemSizesReference at the top level",
        "src/ingest/map/MapCanvas.tsx",
        "      settings: STUDIO_PREVIEW_SIGMA_SETTINGS,\n    });",
        "      settings: (({ itemSizesReference: _moved, ...rest }) => rest)(STUDIO_PREVIEW_SIGMA_SETTINGS),\n      ...({ itemSizesReference: \"screen\" } as object),\n    });",
    ),
]


def run(cmd):
    return subprocess.run(cmd, shell=True, capture_output=True, text=True)


out = open(LOG, "w")
for name, path, old, new in PLANTS:
    original = open(W + path).read()
    assert original.count(old) == 1, name
    try:
        open(W + path, "w").write(original.replace(old, new))
        out.write(f"== {name}\n")
        tsc = run("cd /home/ospreyflow_build/away-ws4b/OspreyFlow_Core && nice -n 19 npx tsc --noEmit -p . 2>&1 | grep -c 'error TS'")
        out.write(f"typecheck errors with the plant: {tsc.stdout.strip()}\n")
        spec = run("/home/ospreyflow_build/ws4b-tools/spec_run.sh plant-settings keyboard/sigma-settings.spec.ts")
        out.write(spec.stdout)
        full = open("/home/ospreyflow_build/ws4b-tools/spec-plant-settings.log").read()
        for line in full.splitlines():
            if "hideEdgesOnMove" in line or "itemSizesReference" in line:
                out.write("  " + line.strip()[:200] + "\n")
        out.flush()
    finally:
        open(W + path, "w").write(original)
    assert open(W + path).read() == original
out.write("== restored; the spec again:\n")
out.write(run("/home/ospreyflow_build/ws4b-tools/spec_run.sh settings-after-plants keyboard/sigma-settings.spec.ts").stdout)
out.close()
print(open(LOG).read())
