"""A person's units (R89): a list held to exactly one, and the one check every unit test goes
through (`schemas.units`, `06_DECISIONS.md` ADR-145 Amendment 21)."""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from schemas.domain import Principal
from schemas.units import UnitsNotOneError, held_to_one, unit_among, units_of

CORE = Path(__file__).resolve().parents[3] / "OspreyFlow_Core"


def _person(unit: str) -> Principal:
    return Principal(id="p1", clearance="OFFICIAL", org_unit=unit)


def test_a_persons_units_are_their_one_unit_as_a_list_of_one() -> None:
    assert units_of(_person("Intelligence unit, North")) == ["Intelligence unit, North"]


def test_the_record_is_reached_only_when_its_unit_is_among_the_persons_units() -> None:
    person = _person("north")
    assert unit_among("north", person)
    assert not unit_among("south", person)
    assert not unit_among(None, person)
    assert not unit_among("", person)


@pytest.mark.parametrize("units", [[], ["a", "b"], [" "], [""]])
def test_a_person_with_no_unit_or_two_is_refused_when_stored(units: list[str]) -> None:
    with pytest.raises(UnitsNotOneError, match="exactly one unit"):
        held_to_one(units)


def test_a_stored_unit_is_trimmed() -> None:
    assert held_to_one(["  north "]) == ["north"]


#: The access filters that ask a record's unit of the person (ARCH rule 3: in the query). Each takes
#: the person's units from `units_of`, never `principal.org_unit` itself, so when a person may hold
#: several units (R92) no filter is left asking for one.
_FILTERS = (
    "packages/adapters/graph_arcadedb/access_filter.py",
    "packages/adapters/analytics_duckdb/access_filter.py",
    "packages/adapters/analytics_duckdb/alert_facts.py",
)


@pytest.mark.parametrize("path", _FILTERS)
def test_each_access_filter_asks_the_persons_units_through_the_one_helper(path: str) -> None:
    source = (CORE / path).read_text(encoding="utf-8")
    assert "principal.org_unit" not in source
    assert "units_of(principal)" in source


#: The access lane's review S4: the Conduit's checks of a record's unit against a person's, on the
#: paths the access model touched, go through the helper too. A hand comparison of a person's
#: `org_unit` with a record's owning unit or originator, anywhere in the Conduit or the packages, is
#: refused; and the reads of these stores ask the person's units as a list (`= ANY(...)`).
_HAND_COMPARISON = re.compile(
    r"(owning_unit|originator)\b[^\n]*(==|!=)[^\n]*\.org_unit\b"
    r"|\.org_unit\b[^\n]*(==|!=)[^\n]*(owning_unit|originator)"
)
_READ_BY_ONE_UNIT = re.compile(r'"SELECT[^"]*owning_unit = \$\d')
_STORES_READ_AS_THE_PERSON = (
    "services/api/investigations.py",
    "services/api/datasets.py",
    "services/api/sites.py",
    "services/api/assessments.py",
    "services/api/review.py",
)


def test_no_unit_is_compared_by_hand_in_the_conduit_or_the_packages() -> None:
    found = [
        f"{path.relative_to(CORE)}:{n}"
        for root in ("services", "packages")
        for path in (CORE / root).rglob("*.py")
        for n, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1)
        if _HAND_COMPARISON.search(line) and not line.lstrip().startswith(("#", "`"))
    ]
    assert found == []


@pytest.mark.parametrize("path", _STORES_READ_AS_THE_PERSON)
def test_each_store_read_as_the_person_asks_their_units_as_a_list(path: str) -> None:
    source = (CORE / path).read_text(encoding="utf-8")
    assert _READ_BY_ONE_UNIT.findall(source) == []
