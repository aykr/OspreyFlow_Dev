#!/usr/bin/env bash
# WS4b-perf, after review's change to labelSides: the unit suite, the canvas-look comparison and the keyboard suite again.
set -u
OUT=/home/ospreyflow_build/away-ws4b-perf/OspreyFlow_Build/process/lanes/v062/away/WS4B_PERF_records/suite2
mkdir -p "$OUT"
R=/home/ospreyflow_build/away-ws4b-perf
run() {
  local name=$1; shift
  local log="$OUT/$name.log"
  echo "== $name at $(git -C $R rev-parse --short HEAD), tree $(git -C $R status --porcelain | wc -l) changed, start $(date -u +%T), load $(cut -d' ' -f1-3 /proc/loadavg)" > "$log"
  REPO=$R bash /home/ospreyflow_build/osprey-d246/d246_ns.sh env OSPREY_PORTS_SLOT=22 sh -c "cd apps/workspace && $*" >> "$log" 2>&1
  echo "exit $? end $(date -u +%T)" >> "$log"
  sed -i 's/\x1b\[[0-9;]*m//g' "$log"
}
run test "npm run test"
run canvas-compare "npx playwright test --config keyboard/canvas-compare.config.ts --workers=1 --reporter=line"
run test-keyboard "npm run test:keyboard"
echo "suite2 done $(date -u +%T)"
