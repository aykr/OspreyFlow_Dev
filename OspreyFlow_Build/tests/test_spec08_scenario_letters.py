"""Each scenario letter heads one `## Scenario` section of `spec/08_ACCEPTANCE_SCENARIOS.md` (the conductor's C-0953, 7 December 2026).

Two sections under one letter make every id they share name two behaviours: PB1 to PB13 meant both FC12's Published and slice IS5e1's
Publish, and C-0929's rename to PD met slice IS4b's pipeline drawer (review3's M1 of 09:52). Each section's own guard pins its own
section, so none could see the other: this one reads every heading.

`KNOWN_DUPLICATES` are the letters two sections shared before this guard was written, left for the conductor's decision, never added to
without one: the guard fails on any other letter shared, and on a known one no longer shared, so the list cannot go stale (rule 15).
"""

from __future__ import annotations

import re
from collections import Counter

from tools.layout import REPO

SPEC = REPO / "spec" / "08_ACCEPTANCE_SCENARIOS.md"
HEADING = re.compile(r"^## Scenario ([A-Z][A-Z0-9]*)\b", re.MULTILINE)

#: Shared before this guard (found 7 December 2026), each awaiting the conductor's word on which section is renamed:
#: CN, slice IS5f1's Connect and slice RM4a's Connection strength; MP, slice IS2d's proposed link types and slices GG5b1-2's case map.
KNOWN_DUPLICATES = frozenset({"CN", "MP"})


def shared_letters(text: str) -> set[str]:
    """The letters that head more than one `## Scenario` section of the text."""
    return {letter for letter, n in Counter(HEADING.findall(text)).items() if n > 1}


def problems(text: str, known: frozenset[str] = KNOWN_DUPLICATES) -> list[str]:
    shared = shared_letters(text)
    found = [f"Scenario {letter} heads more than one section" for letter in sorted(shared - known)]
    found += [f"Scenario {letter} is listed as shared but heads one section now: take it off KNOWN_DUPLICATES" for letter in sorted(known - shared)]
    return found


def test_each_scenario_letter_heads_one_section() -> None:
    assert problems(SPEC.read_text(encoding="utf-8")) == []


def test_a_letter_heading_two_sections_is_reported() -> None:
    """Red with a duplicate planted in the shape the real one took: a second section under a letter another already heads."""
    real = SPEC.read_text(encoding="utf-8")
    planted = real + "\n## Scenario PU — Published again (a planted duplicate)\n\n| PU1 | x | x | x | GOV.UK |\n"
    assert problems(planted) == ["Scenario PU heads more than one section"]
    # The same shape C-0929 made: PD, which IS4b's drawer heads, given to a second section.
    assert "PD" in shared_letters(real + "\n## Scenario PD — Published\n")


def test_a_known_duplicate_no_longer_shared_must_leave_the_list() -> None:
    text = "## Scenario AB — one\n\n## Scenario CD — two\n"
    assert problems(text, frozenset({"AB"})) == ["Scenario AB is listed as shared but heads one section now: take it off KNOWN_DUPLICATES"]
    assert problems("## Scenario AB — one\n## Scenario AB — two\n", frozenset()) == ["Scenario AB heads more than one section"]
