#!/usr/bin/env bash
# WS4b-look: the canvas-look comparison once (WS4b's compare_shots.sh, on this worktree), with the JSON reporter so each
# scene's drawn picture (the spec's own `<scene>-actual.png` attachment) is kept and written out beside the log.
# usage: shots.sh <label> [grep]
set -u
LABEL=$1; GREP=${2:-}
R=/home/ospreyflow_build/away-ws4b-look
OUTDIR=$R/OspreyFlow_Build/process/lanes/v062/away/WS4b_LOOK_records/shots-$LABEL
mkdir -p "$OUTDIR"
EXTRA=""
[ -n "$GREP" ] && EXTRA="--grep '$GREP'"
echo "== $LABEL, $(git -C "$R" rev-parse --short HEAD) (changed files outside the records: $(git -C "$R" status --porcelain | grep -vc WS4b_LOOK_records)), start $(date -u +%T), load $(cut -d' ' -f1-3 /proc/loadavg), other test processes $(pgrep -fc 'playwright|vite|chrom' || true)" > "$OUTDIR/log.txt"
REPO=$R nice -n 19 bash /home/ospreyflow_build/osprey-d246/d246_ns.sh env OSPREY_PORTS_SLOT=23 PLAYWRIGHT_JSON_OUTPUT_NAME=$OUTDIR/report.json sh -c "cd apps/workspace && npx playwright test --config keyboard/canvas-compare.config.ts --workers=1 --reporter=line,json $EXTRA" > "$OUTDIR/run.txt" 2>&1
echo "exit $? end $(date -u +%T)" >> "$OUTDIR/log.txt"
grep -E "canvas-compare |passed|failed" "$OUTDIR/run.txt" | cut -c1-200 >> "$OUTDIR/log.txt"
python3 - "$OUTDIR" <<'PY'
import base64, json, sys, os
out = sys.argv[1]
try:
    report = json.load(open(os.path.join(out, "report.json")))
except Exception as e:
    print("no report:", e); sys.exit(0)
def walk(suite):
    for spec in suite.get("specs", []):
        for t in spec.get("tests", []):
            for r in t.get("results", []):
                for a in r.get("attachments", []):
                    if a.get("name", "").endswith("-actual.png") and a.get("body"):
                        open(os.path.join(out, a["name"]), "wb").write(base64.b64decode(a["body"]))
    for s in suite.get("suites", []):
        walk(s)
for s in report.get("suites", []):
    walk(s)
os.remove(os.path.join(out, "report.json"))
print("written:", sorted(f for f in os.listdir(out) if f.endswith(".png")))
PY
cat "$OUTDIR/log.txt"
