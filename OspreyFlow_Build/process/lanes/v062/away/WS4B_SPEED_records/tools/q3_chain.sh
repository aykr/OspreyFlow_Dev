#!/usr/bin/env bash
# WS4b-speed (Q3): the smallest drawn node's hover and click at pickingDownSizingRatio 2 (Sigma's default), 4 and 8, at
# the fitted view and at the overview band; then the keyboard suite (its pointer specs and hit-targets.spec.ts with it)
# at 4 and at 8, and at 2 (the branch as it is). One run at a time, never two at once.
set -u
R=/home/ospreyflow_build/away-ws4b-speed
T=$R/OspreyFlow_Build/process/lanes/v062/away/WS4B_SPEED_records/tools
cd "$R"
for zoom in 1 3; do
  for pick in 2 4 8; do
    edits="--edit expose"
    [ "$pick" != 2 ] && edits="$edits --edit pick$pick"
    PERF_ENV="WS4B_ZOOM=$zoom" python3 "$T/probe_run.py" "q3-smallnode-zoom$zoom-pick$pick" "$R" $edits --config keyboard/playwright.config.ts ws4bspeed-smallnode.spec.ts > /dev/null 2>&1
  done
done
python3 "$T/suite_with_edit.py" q3-keyboard-pick4 pick4 "npm run test:keyboard" > /dev/null 2>&1
python3 "$T/suite_with_edit.py" q3-keyboard-pick8 pick8 "npm run test:keyboard" > /dev/null 2>&1
python3 "$T/suite_with_edit.py" q3-keyboard-pick2 none "npm run test:keyboard" > /dev/null 2>&1
echo "q3 chain done $(date -u +%T)"
