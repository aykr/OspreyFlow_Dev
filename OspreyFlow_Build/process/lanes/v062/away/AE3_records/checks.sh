#!/bin/sh
# AE3's checks (the brief's list), run inside d246_ns.sh from OspreyFlow_Core. Each step's exit is written.
step() { echo "== $*"; sh -c "$*"; echo "== exit $?"; }
step 'mkdir -p /tmp/plain; TMPDIR=/tmp/plain npm test --workspace apps/pages 2>&1 | tail -8'
step 'npm test --workspace packages/glass-shared 2>&1 | tail -4'
step 'npm exec --workspace apps/workspace -- vitest run src/export 2>&1 | tail -4'
step 'npm run lint 2>&1 | tail -15'
step 'npm run typecheck 2>&1 | tail -15'
step 'node scripts/no_react_check.mjs'
step 'node scripts/version_isolation_check.mjs'
step 'node scripts/same_drawing_versions_check.mjs'
step 'cd apps/pages && npx playwright test --config test/govuk/playwright.config.ts chart-export.spec.ts keyboard/live-graph.spec.ts live-graph.spec.ts live-graph-suppression.spec.ts --reporter=line 2>&1 | tail -6'
step 'ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/AE3 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_assessment_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_same_drawing_versions.py ../OspreyFlow_Build/tests/glass_trees/test_version_isolation_check.py ../OspreyFlow_Build/tests/glass_trees/test_no_sigma_page_merges_in_the_window.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_live_graph_scenario.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py 2>&1 | tail -25'
step 'ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/AE3 uv run --frozen ruff check . 2>&1 | tail -3'
step 'npm run test:csp --workspace apps/pages -- live-graph.spec.ts --project chromium 2>&1 | tail -6'
step 'ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/AE3 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_cases_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_pack_trends_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_document_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_boards_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py 2>&1 | tail -4'
echo "== done"
