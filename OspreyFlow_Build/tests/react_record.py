"""The React workspace's record: the files of it that the specification and these tests cite, kept word for word
(`tests/fixtures/react_record/`, its README says from which commit).

0.7.5 slice D3 deleted the React workspace (`OspreyFlow_Core/apps/workspace`; the owner's ruling F3 of 1 December 2026). The
scenarios in `spec/08_ACCEPTANCE_SCENARIOS.md` still say which React source each page's behaviour was read from, and the scenario
tests still hold those quoted words to the source: a citation of a path under the deleted folder is read from the record here,
never from the product tree, which no longer has it. A path the record does not hold is not found, as before.
"""

from __future__ import annotations

from pathlib import Path

#: The record's folder: each file at its path below the deleted folder.
RECORD = Path(__file__).resolve().parent / "fixtures" / "react_record"
#: The deleted folder, as a citation writes it (from `OspreyFlow_Core`).
DELETED = "apps/workspace/"


def find(name: str) -> Path | None:
    """The record's copy of the cited file `name` (`apps/workspace/...`, or with `OspreyFlow_Core/` before it), or `None`."""
    rel = name.removeprefix("OspreyFlow_Core/")
    if not rel.startswith(DELETED):
        return None
    path = RECORD / rel.removeprefix(DELETED)
    return path if path.is_file() else None


def path(rel: str) -> Path:
    """The record's copy of `rel`, a path below the deleted folder (`src/help/RolesHelpPage.tsx`)."""
    return RECORD / rel


def cited(core: Path, name: str) -> Path:
    """Where a cited file is read from: the record's copy for a path under the deleted folder, else `core / name`."""
    return find(name) or core / name
