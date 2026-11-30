#!/usr/bin/env bash
# WS4b-perf: the workspace's perf suite (or one spec of it) through D246's namespace, alone, one worker, with the tree,
# the commit, the load and the other processes recorded. usage: perf_run.sh <label> <repo> [spec...]
#   PERF_ENV="A=1 B=2" perf_run.sh ...   passes those variables to the run (recorded in the log's head)
set -u
LABEL=$1; R=$2; shift 2; SPECS=${*:-perf/perf.spec.ts perf/community-links.spec.ts}
OUT=/home/ospreyflow_build/away-ws4b-perf/OspreyFlow_Build/process/lanes/v062/away/WS4B_PERF_records/runs
LOG=$OUT/$LABEL.log
{
echo "== $LABEL: repo $R, $(git -C "$R" rev-parse --short HEAD) on $(git -C "$R" rev-parse --abbrev-ref HEAD), tree $(git -C "$R" status --porcelain | wc -l) changed files"
git -C "$R" status --porcelain | sed 's/^/   changed: /'
echo "   sigma $(node -p "require('$R/OspreyFlow_Core/node_modules/sigma/package.json').version")  specs: $SPECS  workers 1  env: ${PERF_ENV:-none}"
echo "   start $(date -u +%T), load $(cut -d' ' -f1-3 /proc/loadavg); playwright/vite/chrome processes before: $(pgrep -fc 'playwright|vite|chrom' || true); claude sessions: $(pgrep -fc '(^|/)claude(-ayan)?( |$)' || true)"
} > "$LOG"
REPO=$R bash /home/ospreyflow_build/osprey-d246/d246_ns.sh env OSPREY_PORTS_SLOT=22 ${PERF_ENV:-} sh -c "cd apps/workspace && npx playwright test --config perf/playwright.config.ts $SPECS --workers=1 --reporter=list" >> "$LOG" 2>&1
echo "exit $? end $(date -u +%T), load $(cut -d' ' -f1-3 /proc/loadavg)" >> "$LOG"
grep -E "^== |perf first frame|perf sweep|passed|failed|✘|✓|exit " "$LOG" | grep -v rootlesskit | cut -c1-260
