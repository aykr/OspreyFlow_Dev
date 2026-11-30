#!/usr/bin/env bash
# WS4b-perf E8: the first frame traced with the link program one plain layer, then that and link picking off (measurement only).
set -u
X=/home/ospreyflow_build/ws4b-perf-tools/experiment.py
PERF_ENV="WS4B_TRACE_PHASE=load" python3 $X plainlinks e8-trace-load-plainlinks /home/ospreyflow_build/away-ws4b-perf perf/ws4bperf-trace.spec.ts
PERF_ENV="WS4B_TRACE_PHASE=load" python3 $X plainlinks+noedgeevents e8-trace-load-plainlinks+noedgeevents /home/ospreyflow_build/away-ws4b-perf perf/ws4bperf-trace.spec.ts
echo "e8 done $(date -u +%T)"
