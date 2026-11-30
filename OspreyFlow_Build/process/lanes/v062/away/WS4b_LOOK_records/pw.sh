#!/usr/bin/env bash
# WS4b-look: one Playwright run from the workspace, through D246's namespace at nice 19, logged with its commit, tree and
# load. Never two at once (the caller waits for one before the next).
# usage: pw.sh <log name> <config: playwright (the keyboard suite) | canvas-compare> [playwright args…]
set -u
NAME=$1; CONF=$2; shift 2
R=/home/ospreyflow_build/away-ws4b-look
LOG=$R/OspreyFlow_Build/process/lanes/v062/away/WS4b_LOOK_records/$NAME.log
{
  echo "== $NAME at $(git -C "$R" rev-parse --short HEAD) (changed files outside the records: $(git -C "$R" status --porcelain | grep -vc WS4b_LOOK_records)), start $(date -u +%T), load $(cut -d' ' -f1-3 /proc/loadavg)"
  echo "   other test processes before the run: $(pgrep -fc 'playwright|vite|chrom' || true)"
} > "$LOG"
REPO=$R nice -n 19 bash /home/ospreyflow_build/osprey-d246/d246_ns.sh env OSPREY_PORTS_SLOT=23 sh -c "cd apps/workspace && npx playwright test --config keyboard/$CONF.config.ts --workers=1 --reporter=line $*" >> "$LOG" 2>&1
echo "exit $? end $(date -u +%T), load $(cut -d' ' -f1-3 /proc/loadavg)" >> "$LOG"
grep -E "canvas-compare |passed|failed|Error:|Expected|Received|^\s+[-+] " "$LOG" | grep -v rootlesskit | head -60
