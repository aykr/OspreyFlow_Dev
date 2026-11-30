#!/usr/bin/env bash
# WS4b-perf E7: the first frame traced with link picking off, then with picking at an eighth (measurement only).
set -u
X=/home/ospreyflow_build/ws4b-perf-tools/experiment.py
PERF_ENV="WS4B_TRACE_PHASE=load" python3 $X noedgeevents e7-trace-load-noedgeevents /home/ospreyflow_build/away-ws4b-perf perf/ws4bperf-trace.spec.ts
PERF_ENV="WS4B_TRACE_PHASE=load" python3 $X pick8 e7-trace-load-pick8 /home/ospreyflow_build/away-ws4b-perf perf/ws4bperf-trace.spec.ts
echo "e7 done $(date -u +%T)"
