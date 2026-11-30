#!/usr/bin/env bash
# WS4b-perf: the workspace's unit, keyboard and a11y suites on this branch, one after another, nothing edited meanwhile.
set -u
OUT=/home/ospreyflow_build/away-ws4b-perf/OspreyFlow_Build/process/lanes/v062/away/WS4B_PERF_records/suite
mkdir -p "$OUT"
R=/home/ospreyflow_build/away-ws4b-perf
for step in test test:keyboard test:a11y; do
  LOG="$OUT/${step/:/-}.log"
  echo "== npm run $step at $(git -C $R rev-parse --short HEAD), tree $(git -C $R status --porcelain | grep -vc WS4B_PERF_records) changed outside the records, start $(date -u +%T), load $(cut -d' ' -f1-3 /proc/loadavg)" > "$LOG"
  REPO=$R bash /home/ospreyflow_build/osprey-d246/d246_ns.sh env OSPREY_PORTS_SLOT=22 sh -c "cd apps/workspace && npm run $step" >> "$LOG" 2>&1
  echo "exit $? end $(date -u +%T)" >> "$LOG"
done
echo "suite done $(date -u +%T)"
