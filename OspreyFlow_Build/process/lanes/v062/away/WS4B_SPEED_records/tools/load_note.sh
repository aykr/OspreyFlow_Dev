#!/usr/bin/env bash
# WS4b-speed: one line on the machine's load and every other test process (the brief: another away session, ws4blook,
# runs tests on this machine; its load is noted in each run). Test processes are counted by the folder they run from
# (where it can be read) and CPU by account, so another account's jobs (the early runner's) show too.
others=$(for p in $(pgrep -f 'playwright|vite|chrom|vitest' 2>/dev/null); do readlink /proc/$p/cwd 2>/dev/null || echo unreadable; done | sed "s#^$HOME/##" | cut -d/ -f1 | sort | uniq -c | tr -s ' ' | tr '\n' ';')
byuser=$(ps -eo user:20,pcpu --no-headers | awk '{c[$1]+=$2} END {for (u in c) if (c[u] >= 20) printf "%s %d%%; ", u, c[u]}')
look=$(pgrep -fc 'away-ws4b-look' || true)
echo "load $(cut -d' ' -f1-3 /proc/loadavg); test processes by folder: ${others:-none}; processes naming away-ws4b-look: $look; CPU by account (>=20%, lifetime average): ${byuser:-none}; claude sessions: $(pgrep -fc '(^|/)claude(-ayan)?( |$)' || true)"
