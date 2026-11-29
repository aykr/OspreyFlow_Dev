#!/bin/sh
# AD3b's checks (the brief's list), run inside d246_ns.sh from OspreyFlow_Core.
step() { echo "== $*"; sh -c "$*"; echo "== exit $?"; }
PY='ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/AD3b uv run --frozen'
step 'mkdir -p /tmp/plain; TMPDIR=/tmp/plain npm test --workspace apps/pages 2>&1 | grep -E "Test Files|Tests |FAIL" | tail -12'
step 'npm test --workspace packages/glass-shared 2>&1 | grep -E "Test Files|Tests "'
step 'npm run lint 2>&1 | tail -5'
step 'npm run typecheck 2>&1 | tail -5'
step 'node scripts/no_react_check.mjs'
step 'node scripts/version_isolation_check.mjs'
step "$PY python -m scripts.page_goldens --check 2>&1 | grep -v -i deprecat | grep -v TestClient"
step "$PY pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py ../OspreyFlow_Build/tests/test_doc_citations_check.py ../OspreyFlow_Build/tests/glass_trees/test_page_goldens.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_alert_monitoring_scenario.py 2>&1 | tail -6"
step "$PY ruff check . 2>&1 | tail -3"
echo "== done"
