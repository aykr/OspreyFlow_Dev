#!/usr/bin/env bash
# WS4b: WS4a's canvas-look comparison run N times (WS4a's compare_runs.sh, on ~/away-ws4b), each run with the load and commit.
# usage: compare_runs.sh <label> <n> [extra playwright args]
set -u
LABEL=$1; N=$2; shift 2; EXTRA="$*"
R=/home/ospreyflow_build/away-ws4b
LOG=/home/ospreyflow_build/ws4b-tools/compare-$LABEL.log
: > "$LOG"
for i in $(seq 1 "$N"); do
  echo "== run $i of $N, $LABEL, $(git -C "$R" rev-parse --short HEAD) (tree $(git -C "$R" status --porcelain | wc -l) changed files), start $(date -u +%T), load $(cut -d' ' -f1-3 /proc/loadavg)" >> "$LOG"
  REPO=$R bash /home/ospreyflow_build/osprey-d246/d246_ns.sh env OSPREY_PORTS_SLOT=22 sh -c "cd apps/workspace && npx playwright test --config keyboard/canvas-compare.config.ts --workers=1 --reporter=line $EXTRA" > "$LOG.run$i" 2>&1
  echo "exit $?" >> "$LOG"
  grep -E "canvas-compare |passed|failed|flaky|Error:|✘|  [0-9]+\) " "$LOG.run$i" | grep -v rootlesskit | cut -c1-260 >> "$LOG"
  echo "   end $(date -u +%T), load $(cut -d' ' -f1-3 /proc/loadavg)" >> "$LOG"
done
