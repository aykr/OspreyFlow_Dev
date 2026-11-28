#!/usr/bin/env bash
# WS4b-look: the link labels measured against WS4a's Sigma 3 references (ws4blook-labels.spec.ts), once. The spec is
# copied into the workspace's keyboard folder for the run and taken out after (it is a measurement, not a product
# test); its pictures and figures land in labels-<label>/.
# usage: measure.sh <label>
set -u
LABEL=$1
R=/home/ospreyflow_build/away-ws4b-look
REC=$R/OspreyFlow_Build/process/lanes/v062/away/WS4b_LOOK_records
OUT=$REC/labels-$LABEL
mkdir -p "$OUT"
cp "$REC/ws4blook-labels.spec.ts" "$R/OspreyFlow_Core/apps/workspace/keyboard/ws4blook-labels.spec.ts"
echo "== labels $LABEL at $(git -C "$R" rev-parse --short HEAD) (changed files outside the records, the probe included: $(git -C "$R" status --porcelain | grep -vc WS4b_LOOK_records)), start $(date -u +%T), load $(cut -d' ' -f1-3 /proc/loadavg), other test processes $(pgrep -fc 'playwright|vite|chrom' || true)" > "$OUT/log.txt"
REPO=$R nice -n 19 bash /home/ospreyflow_build/osprey-d246/d246_ns.sh env OSPREY_PORTS_SLOT=23 WS4BLOOK_OUT=$OUT sh -c "cd apps/workspace && npx playwright test --config keyboard/playwright.config.ts --workers=1 --reporter=line ws4blook-labels.spec.ts" > "$OUT/run.txt" 2>&1
echo "exit $? end $(date -u +%T)" >> "$OUT/log.txt"
rm -f "$R/OspreyFlow_Core/apps/workspace/keyboard/ws4blook-labels.spec.ts"
grep -E "ws4b-look labels|passed|failed" "$OUT/run.txt" | cut -c1-400 >> "$OUT/log.txt"
cat "$OUT/log.txt"
