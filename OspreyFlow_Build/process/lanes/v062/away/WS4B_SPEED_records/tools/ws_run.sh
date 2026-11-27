#!/usr/bin/env bash
# WS4b-speed: one command in apps/workspace through D246's namespace (nice 19), logged with the commit, the tree's
# changed files and the load. usage: ws_run.sh <label> <command...>
set -u
LABEL=$1; shift
R=/home/ospreyflow_build/away-ws4b-speed
T=$R/OspreyFlow_Build/process/lanes/v062/away/WS4B_SPEED_records/tools
LOG=$R/OspreyFlow_Build/process/lanes/v062/away/WS4B_SPEED_records/runs/$LABEL.log
{
echo "== $LABEL at $(git -C $R rev-parse --short HEAD), $(git -C $R status --porcelain -uno | wc -l) changed tracked files: $(git -C $R status --porcelain -uno | awk '{print $2}' | tr '\n' ' ')"
echo "   start $(date -u +%T), $(bash $T/load_note.sh)"
echo "   command: $*"
} > "$LOG"
REPO=$R bash /home/ospreyflow_build/osprey-d246/d246_ns.sh env OSPREY_PORTS_SLOT=22 sh -c "cd apps/workspace && $*" >> "$LOG" 2>&1
RC=$?
echo "exit $RC end $(date -u +%T), $(bash $T/load_note.sh)" >> "$LOG"
sed -i 's/\x1b\[[0-9;]*m//g' "$LOG"
tail -25 "$LOG" | cut -c1-240
