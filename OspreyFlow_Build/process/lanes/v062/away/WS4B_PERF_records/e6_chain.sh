#!/usr/bin/env bash
# WS4b-perf E6: a Chrome trace of the first frame (navigation to readyAt's poll answering), Sigma 4 then Sigma 3, alone.
set -u
X=/home/ospreyflow_build/ws4b-perf-tools/experiment.py
PERF_ENV="WS4B_TRACE_PHASE=load" python3 $X none e6-trace-load-s4after /home/ospreyflow_build/away-ws4b-perf perf/ws4bperf-trace.spec.ts
PERF_ENV="WS4B_TRACE_PHASE=load" python3 $X none e6-trace-load-s3 /home/ospreyflow_build/away-ws4a perf/ws4bperf-trace.spec.ts
echo "e6 done $(date -u +%T)"
