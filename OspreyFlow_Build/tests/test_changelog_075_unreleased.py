"""0.7.5's release notes, as they are built up under *Unreleased* (0.7.5 foundation, slice P8).

The owner's ruling of 1 December 2026: the cloud-platform shape is out of 0.7.5 because it needs organisation sign-in (Entra); its
installer refusal stays as it is, and the release notes say so as a known build gap. The notes also say what a person must know first:
the pages are the front end on every install, React and the default look are gone, there is no upgrade from 0.6.x or 0.7.0, and a laptop
trusts its own root once.

Which test fails if it is broken: each case, by the sentence the notes no longer hold (red before the section was written).
"""

from __future__ import annotations

import re

from tools.layout import CORE

CHANGELOG = CORE / "CHANGELOG.md"


def _unreleased() -> str:
    text = CHANGELOG.read_text(encoding="utf-8")
    match = re.search(r"^## Unreleased\n(.*?)(?=^## v\d)", text, re.MULTILINE | re.DOTALL)
    assert match, "the CHANGELOG has an Unreleased section before its first release"
    return match.group(1)


def test_the_notes_name_the_cloud_platform_shape_as_a_known_build_gap() -> None:
    notes = _unreleased()
    assert "**Known build gap: the cloud-platform shape.**" in notes
    assert "organisation sign-in" in notes


def test_the_notes_say_what_a_person_must_know_first() -> None:
    notes = _unreleased()
    for words in (
        "The server-rendered pages are the front end, on every install",
        "React is removed",
        "0.7.5 is a fresh install",
        "trust it once",
    ):
        assert words in notes, words


def test_the_release_check_still_finds_no_release_in_unreleased() -> None:
    """The sites' release check reads the first `## vX.Y.Z — date` heading: Unreleased must not hold one."""
    assert not re.search(r"^## v\d", _unreleased(), re.MULTILINE)
