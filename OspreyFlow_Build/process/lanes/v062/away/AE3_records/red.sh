#!/usr/bin/env bash
# AE3 red: the build's changes set aside (copied here), the tree at the tests' commit, the acceptance tests run, the build put back.
set -u
REPO=/home/ospreyflow_build/away-misc
B=/home/ospreyflow_build/.cache/ae3-red
cd "$REPO"
rm -rf "$B/keep" && mkdir -p "$B/keep"
FILES=$(cat "$B/tracked.txt" "$B/untracked.txt" | sort -u)
for f in $FILES; do mkdir -p "$B/keep/$(dirname "$f")"; [ -e "$f" ] && cp -p "$f" "$B/keep/$f"; done
for f in $FILES; do
  if git cat-file -e "HEAD:$f" 2>/dev/null; then git show "HEAD:$f" > "$f"; else rm -f "$f"; fi
done
echo "== the tree with the build set aside: git status"; git status --short
cd OspreyFlow_Core
REPO=$REPO nice -n 19 bash ~/osprey-d246/d246_ns.sh npm exec --workspace apps/pages -- vitest run test/govuk/chart-export.test.ts 2>&1 | grep -v rootlesskit | tail -40
REPO=$REPO nice -n 19 bash ~/osprey-d246/d246_ns.sh npm exec --workspace packages/glass-shared -- vitest run src/export/chartMark.test.ts src/export/pngMark.test.ts 2>&1 | grep -v rootlesskit | tail -15
cd "$REPO"
for f in $FILES; do if [ -e "$B/keep/$f" ]; then cp -p "$B/keep/$f" "$f"; else rm -f "$f"; fi; done
echo "== restored: git status"; git status --short
