#!/usr/bin/env bash
# WS4b-look, after review: the whole suite again on the final code, then the link labels' measurement, the comparison's
# pictures, and the perf suite twice (for the record only: nothing in this round is for speed; WS4b-perf's figures are
# the comparison). One step after another, nothing else of mine running and nothing edited during it.
set -u
R=/home/ospreyflow_build/away-ws4b-look
REC=$R/OspreyFlow_Build/process/lanes/v062/away/WS4b_LOOK_records
OUT=$REC/suite2
mkdir -p "$OUT"
run() {
  local name=$1; local dir=$2; shift 2
  local log="$OUT/$name.log"
  echo "== $name at $(git -C $R rev-parse --short HEAD), changed files outside the records $(git -C $R status --porcelain | grep -vc WS4b_LOOK_records), start $(date -u +%T), load $(cut -d' ' -f1-3 /proc/loadavg), other test processes $(pgrep -fc 'playwright|vite|chrom' || true)" > "$log"
  REPO=$R nice -n 19 bash /home/ospreyflow_build/osprey-d246/d246_ns.sh env OSPREY_PORTS_SLOT=23 sh -c "cd $dir && $*" >> "$log" 2>&1
  echo "exit $? end $(date -u +%T)" >> "$log"
  sed -i 's/\x1b\[[0-9;]*m//g' "$log"
}
run typecheck . "npm run typecheck"
run lint . "npm run lint"
run test apps/workspace "npm run test"
bash "$REC/measure.sh" final > /dev/null
bash "$REC/shots.sh" final > /dev/null
run test-keyboard apps/workspace "npm run test:keyboard"
run test-a11y apps/workspace "npm run test:a11y"
run test-perf-1 apps/workspace "npx playwright test --config perf/playwright.config.ts --workers=1 --reporter=line"
run test-perf-2 apps/workspace "npx playwright test --config perf/playwright.config.ts --workers=1 --reporter=line"
echo "suite2 done $(date -u +%T)" >> "$OUT/done.txt"
