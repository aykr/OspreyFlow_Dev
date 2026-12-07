"""The licence gate's recorded declared texts (R106 and R119, the owner, 6 December 2026): `pypdfium2`
5.15.2 declares "BSD-3-Clause, Apache-2.0, dependency licenses", which the gate's expression parser
does not read. Its own code is BSD-3-Clause or Apache-2.0; the libraries its `libpdfium.so` carries
are listed in the licence register's row P3, FreeType's FTL and libjpeg-turbo's IJG terms among them,
which R119 rules R106 covers. The entry admits that package, at that version, declaring exactly that
text, and nothing else.

Each plant is the row pip-licenses gives the gate (`find_offenders`' input): the distribution's name,
its version, and its metadata's `License` field as the wheel writes it."""

from __future__ import annotations

import pytest

from tools import licence_check

DECLARED = "BSD-3-Clause, Apache-2.0, dependency licenses"


def _row(name: str, version: str, licence: str) -> dict[str, str]:
    return {"Name": name, "Version": version, "License": licence}


REAL = _row("pypdfium2", "5.15.2", DECLARED)


def test_the_entries_are_the_one_the_owner_ruled_on() -> None:
    assert set(licence_check.RECORDED_DECLARED_TEXTS) == {("pypdfium2", "5.15.2")}
    text, ruling = licence_check.RECORDED_DECLARED_TEXTS[("pypdfium2", "5.15.2")]
    assert text == DECLARED and "R119" in ruling and "P3" in ruling


def test_without_its_entry_the_gate_refuses_it() -> None:
    """Red first: the row really fails the gate's own reading, so the entry is what admits it."""
    assert not licence_check.is_allowed(REAL["License"], package=REAL["Name"])
    assert not licence_check.recorded(REAL)


def test_the_recorded_package_at_its_version_declaring_that_text_passes() -> None:
    assert licence_check.find_offenders([REAL]) == []


def test_another_version_fails_again() -> None:
    moved = {**REAL, "Version": "5.15.3"}
    assert licence_check.find_offenders([moved]) == [moved]


def test_another_package_declaring_the_same_text_fails() -> None:
    planted = _row("pypdfium3", "5.15.2", DECLARED)
    assert licence_check.find_offenders([planted]) == [planted]


@pytest.mark.parametrize(
    "declared",
    [
        DECLARED + ", GPL-3.0-or-later",
        "BSD-3-Clause, Apache-2.0, dependency licenses, LGPL-2.1",
        "BSD-3-Clause, Apache-2.0",
        "UNKNOWN",
        "",
    ],
)
def test_the_package_declaring_anything_but_the_recorded_text_fails(
    declared: str,
) -> None:
    """The entry stands for the text it was read for; a release declaring something else is judged
    afresh. A GPL or LGPL term planted here fails by the exact match alone (the text is not the
    recorded one), not by the GPL clauses: those are proved by
    `test_an_entry_recorded_with_a_gpl_term_admits_nothing`."""
    planted = _row("pypdfium2", "5.15.2", declared)
    offenders = licence_check.find_offenders([planted])
    if licence_check.is_allowed(declared, package="pypdfium2"):
        # A plain allowed expression ("BSD-3-Clause, Apache-2.0" may read as one) passes on its own
        # reading, never by the entry.
        assert not licence_check.declared_as_recorded(planted)
    else:
        assert offenders == [planted]


def test_the_name_is_matched_as_pip_licenses_writes_it() -> None:
    assert licence_check.find_offenders([_row("PyPDFium2", "5.15.2", DECLARED)]) == []



@pytest.mark.parametrize("term", ["GPL-3.0-or-later", "LGPL-2.1-only", "AGPL-3.0"])
def test_an_entry_recorded_with_a_gpl_term_admits_nothing(
    term: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The GPL and LGPL clauses' own case (the SITE-STEP2 review's S7, rule 15): an entry whose
    recorded text itself carries a GPL term, as a mistaken reading would record it, admits nothing,
    even for a package declaring exactly that text. The exact match passes here, so only those
    clauses can refuse it; shown red on 6 December 2026 with both clauses taken out of
    `declared_as_recorded` (the package admitted)."""
    text = f"BSD-3-Clause, {term}"
    entry = (text, "planted")
    monkeypatch.setitem(licence_check.RECORDED_DECLARED_TEXTS, ("pypdfium2", "5.15.2"), entry)
    planted = _row("pypdfium2", "5.15.2", text)
    assert not licence_check.declared_as_recorded(planted)
    assert licence_check.find_offenders([planted]) == [planted]
