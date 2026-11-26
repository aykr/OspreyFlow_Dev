#!/usr/bin/env bash
# WS4b-perf, on review: E1's counts on the tree before the fix (the control), then community links' every step timed
# (E10 again, the spec's own steps), on this branch. One at a time.
set -u
X=/home/ospreyflow_build/ws4b-perf-tools/experiment.py
python3 $X count e1-count-s4before /home/ospreyflow_build/away-ws4b perf/ws4bperf-probe.spec.ts
python3 $X none e10b-zoomfull-s4after /home/ospreyflow_build/away-ws4b-perf perf/ws4bperf-zoomfull.spec.ts
echo "e11 done $(date -u +%T)"
