#!/usr/bin/env bash
# WS4b-speed: the workspace's perf suite (or named specs) through D246's namespace, one worker, with the tree, the
# commit, the load and the other test processes recorded at the start, every 30 s during, and at the end.
# usage: perf_run.sh <label> <repo> [spec...]    PERF_ENV="A=1" passes variables to the run (recorded).
#        PW_CONFIG=keyboard/playwright.config.ts perf_run.sh ...   another Playwright config (default the perf one)
set -u
LABEL=$1; R=$2; shift 2; SPECS=${*:-perf/perf.spec.ts perf/community-links.spec.ts}
CONFIG=${PW_CONFIG:-perf/playwright.config.ts}
T=/home/ospreyflow_build/away-ws4b-speed/OspreyFlow_Build/process/lanes/v062/away/WS4B_SPEED_records/tools
LOG=/home/ospreyflow_build/away-ws4b-speed/OspreyFlow_Build/process/lanes/v062/away/WS4B_SPEED_records/runs/$LABEL.log
{
echo "== $LABEL: repo $R, $(git -C "$R" rev-parse --short HEAD) on $(git -C "$R" rev-parse --abbrev-ref HEAD), $(git -C "$R" status --porcelain -uno | wc -l) changed tracked files"
git -C "$R" status --porcelain -uno | sed 's/^/   changed: /'
echo "   sigma $(node -p "require('$R/OspreyFlow_Core/node_modules/sigma/package.json').version")  config $CONFIG  specs: $SPECS  workers 1  env: ${PERF_ENV:-none}"
echo "   start $(date -u +%T), $(bash $T/load_note.sh)"
} > "$LOG"
( while sleep 30; do echo "   [during $(date -u +%T)] $(bash $T/load_note.sh)"; done ) > "$LOG.load" &
MON=$!
REPO=$R bash /home/ospreyflow_build/osprey-d246/d246_ns.sh env OSPREY_PORTS_SLOT=22 ${PERF_ENV:-} sh -c "cd apps/workspace && npx playwright test --config $CONFIG $SPECS --workers=1 --reporter=list" >> "$LOG" 2>&1
RC=$?
kill $MON 2>/dev/null
cat "$LOG.load" >> "$LOG"; rm -f "$LOG.load"
echo "exit $RC end $(date -u +%T), $(bash $T/load_note.sh)" >> "$LOG"
sed -i 's/\x1b\[[0-9;]*m//g' "$LOG"
grep -E "^== |perf first frame|perf sweep|probe|passed|failed|✘|✓|exit " "$LOG" | grep -v rootlesskit | cut -c1-260
