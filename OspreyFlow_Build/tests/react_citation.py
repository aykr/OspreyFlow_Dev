"""A citation of the deleted React workspace is history, and no check holds it to a source any more.

0.7.5 slice D3 deleted the React workspace (the owner's ruling F3 of 1 December 2026: React is removed from the product
entirely), and its follow-up removed the copy of it the scenario guards had read (`tests/fixtures/react_record`): no React
source is kept in the repository for tests. `spec/08_ACCEPTANCE_SCENARIOS.md` still records which React file each page's
behaviour was first read from; that is a record of what was, and a scenario guard passes over such a citation instead of
reporting it as a file that is not there. Every other citation is still read and held to its words.

Which test fails if it is broken: `tests/test_react_citation.py` shows a citation of the deleted folder withdrawn and one of
the page service, the shared package or a deleted folder of another name still checked (rule 15).
"""

from __future__ import annotations

#: The deleted folder, as a citation writes it (from `OspreyFlow_Core`).
DELETED = "apps/workspace/"


def withdrawn(name: str) -> bool:
    """Whether the cited path `name` (from `OspreyFlow_Core`, or with `OspreyFlow_Core/` before it) is in the deleted folder."""
    return name.strip().removeprefix("OspreyFlow_Core/").startswith(DELETED)
