#!/usr/bin/env bash
# WS4b-perf: the comparison's runs, one after another, never two at once: a warm-up of each Sigma 4 tree (discarded,
# a fresh tree's first run is slow: WS4a's report), then three rounds of Sigma 3, Sigma 4 before the fix, Sigma 4 after.
set -u
T=/home/ospreyflow_build/ws4b-perf-tools/perf_run.sh
$T s4before-warmup /home/ospreyflow_build/away-ws4b
$T s4after-warmup /home/ospreyflow_build/away-ws4b-perf
for i in 1 2 3; do
  $T s3-run$i /home/ospreyflow_build/away-ws4a
  $T s4before-run$i /home/ospreyflow_build/away-ws4b
  $T s4after-run$i /home/ospreyflow_build/away-ws4b-perf
done
echo "chain done $(date -u +%T)"
