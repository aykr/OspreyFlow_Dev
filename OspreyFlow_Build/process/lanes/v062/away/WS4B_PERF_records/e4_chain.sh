#!/usr/bin/env bash
# WS4b-perf E4: with the reducers demoted (E2), which per-frame drawing costs the GPU time: one trace each, alone.
set -u
X=/home/ospreyflow_build/ws4b-perf-tools/experiment.py
R=/home/ospreyflow_build/away-ws4b-perf
for e in demote demote+noedgeevents demote+nolabels demote+noedgelabels demote+nolabels+noedgelabels+noedgeevents; do
  python3 $X "$e" "e4-trace-$e" $R perf/ws4bperf-trace.spec.ts
done
echo "e4 done $(date -u +%T)"
