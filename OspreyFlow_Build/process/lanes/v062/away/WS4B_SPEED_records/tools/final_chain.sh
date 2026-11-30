#!/usr/bin/env bash
# WS4b-speed: after review's fixes, at one commit, one run at a time: the canvas-look comparison, the three probes at the
# real call sites (texture, sweep, picking), the suites (vitest with the budget files, keyboard, a11y), then Q6's perf
# chain (q6_chain.sh, which needs the tree clean).
set -u
R=/home/ospreyflow_build/away-ws4b-speed
T=$R/OspreyFlow_Build/process/lanes/v062/away/WS4B_SPEED_records/tools
cd "$R"
bash "$T/ws_run.sh" f-canvas-compare "npx playwright test --config keyboard/canvas-compare.config.ts --workers=1 --reporter=line" > /dev/null 2>&1
bash "$T/compare_counts.sh" "$R/OspreyFlow_Build/process/lanes/v062/away/WS4B_SPEED_records/runs/f-canvas-compare.log" > "$R/OspreyFlow_Build/process/lanes/v062/away/WS4B_SPEED_records/runs/f-canvas-compare.counts.log" 2>&1
python3 "$T/probe_run.py" f-texture "$R" ws4bspeed-texture.spec.ts > /dev/null 2>&1
python3 "$T/probe_run.py" f-sweep "$R" --edit count ws4bspeed-sweep.spec.ts > /dev/null 2>&1
python3 "$T/probe_run.py" f-picking "$R" --edit expose ws4bspeed-picking.spec.ts > /dev/null 2>&1
bash "$T/ws_run.sh" f-test "npm run test" > /dev/null 2>&1
bash "$T/ws_run.sh" f-test-keyboard "npm run test:keyboard" > /dev/null 2>&1
bash "$T/ws_run.sh" f-test-a11y "npm run test:a11y" > /dev/null 2>&1
echo "final checks done $(date -u +%T)"
bash "$T/q6_chain.sh"
echo "final chain done $(date -u +%T)"
