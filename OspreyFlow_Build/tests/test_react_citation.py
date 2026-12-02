"""`tests/react_citation.py`: a citation of the deleted React workspace is withdrawn, and nothing else is (rule 15)."""

from __future__ import annotations

import pytest

from tests import react_citation


@pytest.mark.parametrize(
    "cited",
    [
        "apps/workspace/src/admin/sections/People.tsx",
        "OspreyFlow_Core/apps/workspace/src/App.tsx",
        "apps/workspace/keyboard/fixtures/pid_intel_reports_map.json",
    ],
)
def test_a_citation_of_the_deleted_folder_is_withdrawn(cited: str) -> None:
    assert react_citation.withdrawn(cited)


@pytest.mark.parametrize(
    "cited",
    [
        "apps/pages/server/admin/people.ts",
        "OspreyFlow_Core/packages/glass-shared/src/questions/answerActions.ts",
        "apps/harness/src/App.tsx",
        "apps/workspaces/src/a.ts",
        "spec/08_ACCEPTANCE_SCENARIOS.md",
        "services/api/apps/workspace.py",
    ],
)
def test_every_other_citation_is_still_checked(cited: str) -> None:
    assert not react_citation.withdrawn(cited)
