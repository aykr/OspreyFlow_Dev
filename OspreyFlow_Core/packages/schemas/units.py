"""A person's units, and the one check every unit test goes through (the owner's ruling R89,
5 December 2026; `06_DECISIONS.md` ADR-145 Amendment 21).

**A person's units are a list, held to exactly one in 0.7.5.** People in several units are R92, a
later release. Every check asking "is this record's unit one of this person's units?" (a case's,
a dataset's, a restricted record's owning unit or originator, an alert routed to a unit) goes
through `unit_among`, or, where the check is built into a store's own query (rule 3), through the
list `units_of` gives, so when a person can hold several units only `units_of` changes. The checks
on the paths the access model touched go through it; `test_units.py` names the files held to it.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Protocol


class HoldsAUnit(Protocol):
    """Anything that carries a person's unit as `org_unit`: a `Principal`, or a person's directory
    record."""

    @property
    def org_unit(self) -> str | None: ...


class UnitsNotOneError(ValueError):
    """A person given no unit, or more than one: in 0.7.5 a person is in exactly one unit."""


def held_to_one(units: Sequence[str]) -> list[str]:
    """`units` as stored: a list of exactly one unit, its name trimmed. Anything else is refused,
    so no store ever holds a person with no unit, or with two before R92 allows it."""
    cleaned = [unit.strip() for unit in units]
    if len(cleaned) != 1 or not cleaned[0]:
        raise UnitsNotOneError("a person is in exactly one unit")
    return cleaned


def units_of(person: HoldsAUnit) -> list[str]:
    """The person's units: today their one unit as a list of one, or none when they have none, or
    when their unit is not on the organisation's declared list (`Principal.org_unit_declared`,
    which `get_principal` sets): such a person opens nothing (the owner's answer to Q5)."""
    if not getattr(person, "org_unit_declared", True):
        return []
    unit = person.org_unit
    return [unit] if unit else []


def unit_among(record_unit: str | None, person: HoldsAUnit) -> bool:
    """The one check: the record's unit is among the person's units. A record with no unit is in
    nobody's."""
    return record_unit is not None and record_unit in units_of(person)
