#!/usr/bin/env bash
# WS4b-perf E9: the perf suite itself (the gate), with the reducers demoted, then demoted with picking at an eighth (measurement only).
set -u
X=/home/ospreyflow_build/ws4b-perf-tools/experiment.py
python3 $X demote e9-suite-demote /home/ospreyflow_build/away-ws4b-perf
python3 $X demote+pick8 e9-suite-demote+pick8 /home/ospreyflow_build/away-ws4b-perf
echo "e9 done $(date -u +%T)"
