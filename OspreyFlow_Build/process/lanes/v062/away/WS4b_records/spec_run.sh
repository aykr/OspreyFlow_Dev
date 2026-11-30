#!/usr/bin/env bash
# WS4b: one keyboard spec (or a grep of them) through D246's namespace, with the load and commit recorded.
# usage: spec_run.sh <label> <spec path relative to apps/workspace> [config]
set -u
LABEL=$1; SPEC=$2; CONFIG=${3:-keyboard/playwright.config.ts}
R=/home/ospreyflow_build/away-ws4b
LOG=/home/ospreyflow_build/ws4b-tools/spec-$LABEL.log
echo "== $LABEL: $SPEC, $(git -C "$R" rev-parse --short HEAD) (tree $(git -C "$R" status --porcelain | wc -l) changed files), start $(date -u +%T), load $(cut -d' ' -f1-3 /proc/loadavg)" > "$LOG"
REPO=$R bash /home/ospreyflow_build/osprey-d246/d246_ns.sh env OSPREY_PORTS_SLOT=22 sh -c "cd apps/workspace && npx playwright test --config $CONFIG $SPEC --workers=1 --reporter=line" >> "$LOG" 2>&1
echo "exit $? end $(date -u +%T)" >> "$LOG"
grep -E "passed|failed|Error:|Expected|Received|✘|  [0-9]+\) " "$LOG" | grep -v rootlesskit | cut -c1-240
