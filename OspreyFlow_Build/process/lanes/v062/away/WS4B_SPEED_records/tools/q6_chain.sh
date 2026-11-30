#!/usr/bin/env bash
# WS4b-speed (Q6): the perf suite (perf/perf.spec.ts, perf/community-links.spec.ts, unchanged) on this branch, three runs,
# interleaved with three of the tree before this round (WS4b-perf's tip, 0a1c38a0d: its four changed product files
# checked out for the run and HEAD's restored after, verified by `git diff`), so a drift over the hour falls on both
# alike. A warm-up run of each first, discarded (a fresh tree's first run is slow: WS4a's report). One run at a time.
# Alone if it can be: before each run it waits, up to 20 minutes, until no other test process (Playwright, Vite, Chrome,
# vitest) is running, and records what it waited for; each run's log records the load and the other processes at its
# start, every 30 s during it, and at its end (perf_run.sh, load_note.sh).
set -u
R=/home/ospreyflow_build/away-ws4b-speed
T=$R/OspreyFlow_Build/process/lanes/v062/away/WS4B_SPEED_records/tools
W=$R/OspreyFlow_Build/process/lanes/v062/away/WS4B_SPEED_records/runs/q6-waits.log
BASE=0a1c38a0d
FILES="OspreyFlow_Core/apps/workspace/src/canvas/GlassCanvas.tsx OspreyFlow_Core/apps/workspace/src/canvas/sigmaPrimitives.ts OspreyFlow_Core/packages/glass-shared/src/canvas/cameraMoves.ts OspreyFlow_Core/packages/glass-shared/src/canvas/chunkedTextureRefresh.ts"
cd "$R"
wait_alone() {
  local waited=0
  while [ "$(pgrep -fc 'playwright|vite|chrom|vitest' || true)" -gt 0 ] && [ $waited -lt 1200 ]; do
    sleep 15; waited=$((waited + 15))
  done
  echo "$1: waited ${waited} s for other test processes; at start $(bash $T/load_note.sh)" >> "$W"
}
run_base() {
  git checkout "$BASE" -- $FILES
  wait_alone "$1"
  bash "$T/perf_run.sh" "$1" "$R" > /dev/null 2>&1
  git checkout HEAD -- $FILES
  if git diff --quiet HEAD -- OspreyFlow_Core; then echo "$1: HEAD's files restored (git diff clean)" >> "$W"; else echo "$1: RESTORE FAILED" >> "$W"; exit 1; fi
}
run_branch() {
  wait_alone "$1"
  bash "$T/perf_run.sh" "$1" "$R" > /dev/null 2>&1
}
git diff --quiet HEAD -- OspreyFlow_Core || { echo "q6: the tree has changes; not run" >> "$W"; exit 1; }
echo "q6 chain at $(git rev-parse --short HEAD), base $BASE, start $(date -u +%T)" >> "$W"
run_base q6-base-warmup
run_branch q6-warmup
for i in 1 2 3; do
  run_base "q6-base-run$i"
  run_branch "q6-run$i"
done
echo "q6 chain done $(date -u +%T)" >> "$W"
