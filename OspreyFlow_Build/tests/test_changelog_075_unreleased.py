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


def test_the_notes_first_lines_say_fresh_install_only_and_no_upgrade_from_0_7_0() -> None:
    """Ruling R19 (the owner, 2 December 2026): 0.7.5 is fresh install only, with no upgrade from 0.7.0, although 0.7.0's notes
    said one was intended; the notes say so plainly in their first lines. The first lines are the section's first paragraph, before
    anything else it says; the refusal itself is `harness.fresh_only`'s (`tests/harness/test_fresh_only.py`)."""
    first = re.sub(r"\s+", " ", _unreleased().strip().split("\n\n", 1)[0])
    assert "0.7.5 is a fresh install only" in first, first
    assert "There is no upgrade from 0.7.0" in first, first
    assert "0.7.0's notes said an upgrade from 0.7.0 was intended" in first, first
    # 0.7.0's notes still say what they said: the 0.7.5 notes correct them, they do not rewrite a released section.
    released = CHANGELOG.read_text(encoding="utf-8").split("## v0.7.0", 1)[1]
    assert "An upgrade\n  from 0.7.0 is intended." in released


def test_the_release_check_still_finds_no_release_in_unreleased() -> None:
    """The sites' release check reads the first `## vX.Y.Z — date` heading: Unreleased must not hold one."""
    assert not re.search(r"^## v\d", _unreleased(), re.MULTILINE)


def test_the_notes_say_the_arcadedb_advisory_is_not_reachable_and_the_upgrade_waits() -> None:
    """R249 and ADR-101 Amendment 3: CVE-2026-119577 is named, with why it is not reachable here
    (HTTP only; no wire-protocol server started) and that the store's upgrade waits for 0.7.6."""
    notes = _unreleased()
    assert "CVE-2026-119577" in notes
    assert "wire protocols" in notes
    assert "26.10.1" in notes and "0.7.6" in notes
