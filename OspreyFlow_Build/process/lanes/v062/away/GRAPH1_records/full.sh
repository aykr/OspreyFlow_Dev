#!/bin/sh
# GRAPH1 review (catchup/graph): the unit's fuller run, inside d246_ns.sh from OspreyFlow_Core. $1 names the record file.
# Each command's summary lines go to $1; each command's whole output to $1.<n>.log. A failure does not stop the next.
OUT="$1"; shift
: > "$OUT"
N=0
step() {
  N=$((N+1))
  echo "== [$N] $*" >> "$OUT"
  sh -c "$*" > "$OUT.$N.log" 2>&1
  code=$?
  grep -E 'Test Files|Tests  |passed|failed|error|Error|PASS|FAIL|problems|✘|skipped|flaky' "$OUT.$N.log" | grep -v 'rootlesskit' | tail -25 >> "$OUT"
  echo "-- exit $code" >> "$OUT"
}
step "npm exec --workspace apps/workspace -- vitest run src/matrix/MatrixView.budget.test.tsx"
step "mkdir -p /tmp/plain; TMPDIR=/tmp/plain npm test --workspace apps/pages"
step "npm test --workspace packages/glass-shared"
step "npm test --workspace apps/workspace"
step "npm run lint"
step "npm run typecheck"
step "node scripts/no_react_check.mjs"
step "node scripts/version_isolation_check.mjs"
step "npm exec --workspace apps/pages -- playwright test --config test/govuk/playwright.config.ts"
step "npm run test:keyboard --workspace apps/pages"
step "npm run test:csp --workspace apps/pages -- live-graph.spec.ts --project chromium"
step "ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py"
step "ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 uv run --frozen ruff check ."
step "make -C ../OspreyFlow_Build licence-check PY=$(pwd)/.venv/bin/python"
echo "== done" >> "$OUT"
