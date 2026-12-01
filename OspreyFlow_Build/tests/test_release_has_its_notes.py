"""The released version has its notes (RL2 item 5; ADR-114 decision 13): where `OspreyFlow_Core/VERSION` is a bare tag,
`CHANGELOG.md` has its dated section with a body, as `scripts.changelog_check` (which the release workflow runs before
anything is built) reads it. Between releases (`-dev`) there is nothing to check.

Planted at the shape the check really reads (the file's own text): `test_a_tag_with_no_section_is_red`."""
from __future__ import annotations

from pathlib import Path

import pytest
from scripts.changelog_check import ChangelogRefused, release_notes

CORE = Path(__file__).resolve().parents[2] / "OspreyFlow_Core"


def test_the_released_version_has_its_notes() -> None:
    version = (CORE / "VERSION").read_text(encoding="utf-8").strip()
    if version.endswith("-dev"):
        pytest.skip(f"VERSION is {version}: between releases, no section is due")
    notes = release_notes((CORE / "CHANGELOG.md").read_text(encoding="utf-8"), version)
    assert notes.strip(), version


def test_a_tag_with_no_section_is_red() -> None:
    log = (CORE / "CHANGELOG.md").read_text(encoding="utf-8")
    with pytest.raises(ChangelogRefused):
        release_notes(log, "v9.9.9")
