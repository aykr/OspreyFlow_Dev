#!/usr/bin/env bash
# WS4b-look: one vitest run of the named files from the workspace, through D246's namespace at nice 19, logged.
# usage: vt.sh <log name> <test file…>
set -u
NAME=$1; shift
R=/home/ospreyflow_build/away-ws4b-look
LOG=$R/OspreyFlow_Build/process/lanes/v062/away/WS4b_LOOK_records/$NAME.log
echo "== $NAME at $(git -C "$R" rev-parse --short HEAD) (changed files outside the records: $(git -C "$R" status --porcelain | grep -vc WS4b_LOOK_records)), start $(date -u +%T), load $(cut -d' ' -f1-3 /proc/loadavg)" > "$LOG"
REPO=$R nice -n 19 bash /home/ospreyflow_build/osprey-d246/d246_ns.sh sh -c "cd apps/workspace && npx vitest run $*" >> "$LOG" 2>&1
echo "exit $? end $(date -u +%T)" >> "$LOG"
grep -E "^ *(×|✓|FAIL)|Tests +[0-9]|Test Files|AssertionError|Expected|Received" "$LOG" | grep -v rootlesskit | head -30
