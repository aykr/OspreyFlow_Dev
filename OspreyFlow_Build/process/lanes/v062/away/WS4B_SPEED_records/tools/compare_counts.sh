#!/usr/bin/env bash
# WS4b-speed: the canvas-look comparison's per-scene pixel counts from a run's log, against WS4b's at ff41c0b49
# (WS4b_records/compare-final.log). Prints IDENTICAL, or the differing lines. usage: compare_counts.sh <run log>
A=/home/ospreyflow_build/away-ws4b-speed/OspreyFlow_Build/process/lanes/v062/away
grep -oE "^canvas-compare [a-z-]+: .*differ at all" "$A/WS4b_records/compare-final.log" | sort > "$1.ws4b-counts"
grep -oE "^canvas-compare [a-z-]+: .*differ at all" "$1" | sort > "$1.counts"
echo "scenes: WS4b $(wc -l < "$1.ws4b-counts"), this run $(wc -l < "$1.counts")"
if diff "$1.ws4b-counts" "$1.counts"; then echo IDENTICAL; fi
rm -f "$1.ws4b-counts" "$1.counts"
