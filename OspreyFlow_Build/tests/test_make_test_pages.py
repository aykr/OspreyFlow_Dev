"""`make test-pages`: the front end's own suite, which every 0.7.5 page batch adds to (slice K4).

Before 0.7.5 the page service's tests ran in neither `make` nor CI. This target runs them: the page service's vitest
(the kit under `apps/pages/test/kit`, recorded Conduit answers, no store, no container), its type check, and the
GOV.UK tree's scenario tests. Which test fails if the target is lost or narrowed: this one, by the command it no
longer runs. That the target fails when a page test fails was shown by planting a failing test (K4's commit).
"""

from __future__ import annotations

import subprocess
from pathlib import Path

BUILD = Path(__file__).resolve().parents[1]


def _dry_run() -> str:
    done = subprocess.run(
        ["make", "-n", "test-pages"], cwd=BUILD, capture_output=True, text=True, check=False
    )
    assert done.returncode == 0, done.stderr
    return done.stdout


def test_make_test_pages_runs_the_page_service_tests() -> None:
    assert "npm run test --workspace apps/pages" in _dry_run()


def test_make_test_pages_type_checks_the_page_service() -> None:
    assert "tsc -p apps/pages/tsconfig.build.json --noEmit" in _dry_run()


def test_make_test_pages_runs_the_govuk_tree_scenarios() -> None:
    assert "../OspreyFlow_Build/tests/glass_trees" in _dry_run()
