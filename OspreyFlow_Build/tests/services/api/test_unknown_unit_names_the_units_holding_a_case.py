"""R207: a command-line map build refused for a unit that holds nothing here names the units that
hold a case, so the operator is not left guessing (`ospreyflow map build <region> --unit …`).

The words list unit names only (never a case, a count or a person), sorted, from the investigations
table's `owning_unit`: a unit that holds only a dataset is not listed (a dataset is not a case), and
a gazetteer's own dataset is not a unit's data, as `units_held` already holds. With no case anywhere
the refusal says so, in place of an empty list.

The store is a stand-in for the Conduit's Postgres store that answers the two queries the real one
is asked **as the database would**: the datasets query honours its `NOT LIKE` on the gazetteer
prefix (rule 15: a fake that ignored it could not show the exclusion red), and the investigations
query answers from its own rows.

What a mistake would do, and the case that catches it:
- an empty or unsorted list, or a dataset-only unit listed as holding a case —
  `test_the_refusal_lists_only_units_that_hold_a_case_sorted`;
- a gazetteer's unit listed — `test_a_gazetteer_s_unit_is_not_listed`;
- nothing said when no case exists — `test_with_no_case_anywhere_the_refusal_says_so`;
- the command-line check not passing the cases to the words — `test_the_command_line_check_...`.
"""

from __future__ import annotations

from typing import Any

import pytest
from services.api.map_places import (
    UnknownUnit,
    case_units,
    check_unit,
    check_unit_from_env,
    units_held,
)


class _Connection:
    def __init__(self, datasets: list[tuple[str, str]], cases: list[str]) -> None:
        self._datasets, self._cases = datasets, cases

    async def fetch(self, sql: str, *args: Any) -> list[dict[str, str]]:
        if "FROM datasets" in sql:
            prefix = str(args[0]).removesuffix("%") if "NOT LIKE" in sql else None
            return [
                {"owning_unit": unit}
                for ident, unit in self._datasets
                if prefix is None or not ident.startswith(prefix)
            ]
        if "FROM investigations" in sql:
            return [{"owning_unit": unit} for unit in self._cases]
        raise AssertionError(sql)


class _Acquire:
    def __init__(self, connection: _Connection) -> None:
        self._connection = connection

    async def __aenter__(self) -> _Connection:
        return self._connection

    async def __aexit__(self, *_exc: object) -> None:
        return None


class _Pool:
    def __init__(self, connection: _Connection) -> None:
        self._connection = connection

    def acquire(self) -> _Acquire:
        return _Acquire(self._connection)


class _Store:
    closed = False

    def __init__(self, datasets: list[tuple[str, str]], cases: list[str]) -> None:
        self.pool = _Pool(_Connection(datasets, cases))
        self.datasets = {}

    async def close(self) -> None:
        self.closed = True

    async def egress_of(self, _ids: list[str]) -> dict[str, Any]:
        return {}


def _store() -> _Store:
    return _Store(
        datasets=[
            ("d-1", "hmp-hollywood"),
            ("d-2", "dataset-only-unit"),
            ("gazetteer-osm-rutland", "gazetteer-only-unit"),
        ],
        cases=["verify", "hmp-hollywood", "hmp-hollywood", "administration"],
    )


async def test_the_refusal_lists_only_units_that_hold_a_case_sorted() -> None:
    store = _store()
    with pytest.raises(UnknownUnit) as raised:
        check_unit("nowhere", await units_held(store), cases=await case_units(store))
    words = str(raised.value)
    assert words.startswith("No case or dataset in this deployment is held by the unit 'nowhere'")
    assert words.endswith("Units that hold a case: administration, hmp-hollywood, verify.")
    assert "dataset-only-unit" not in words


async def test_a_gazetteer_s_unit_is_not_listed() -> None:
    store = _store()
    assert "gazetteer-only-unit" not in await units_held(store)
    assert await case_units(store) == {"verify", "hmp-hollywood", "administration"}
    with pytest.raises(UnknownUnit) as raised:
        check_unit("gazetteer-only-unit", await units_held(store), cases=await case_units(store))
    assert "gazetteer-only-unit'" in str(raised.value)  # the unit named, as asked
    assert not str(raised.value).endswith("gazetteer-only-unit.")


async def test_with_no_case_anywhere_the_refusal_says_so() -> None:
    store = _Store(datasets=[("d-1", "hmp-hollywood")], cases=[])
    with pytest.raises(UnknownUnit) as raised:
        check_unit("nowhere", await units_held(store), cases=await case_units(store))
    assert str(raised.value).endswith("No unit holds a case yet.")
    assert "Units that hold a case" not in str(raised.value)


def test_a_check_given_no_cases_says_what_it_always_has() -> None:
    with pytest.raises(UnknownUnit) as raised:
        check_unit("unit-9", {"unit-1"})
    assert str(raised.value) == (
        "No case or dataset in this deployment is held by the unit 'unit-9', so a gazetteer "
        "cannot be built for it. Name a unit that holds one."
    )


async def test_the_command_line_check_names_the_units_that_hold_a_case() -> None:
    store = _store()

    async def connect(_dsn: str) -> _Store:
        return store

    with pytest.raises(UnknownUnit) as raised:
        await check_unit_from_env("dataset-only-unit-typo", region="rutland", connect=connect)
    assert str(raised.value).endswith("Units that hold a case: administration, hmp-hollywood, verify.")
    assert store.closed
    # A unit that holds a case is admitted, and a unit that holds only a dataset still is (today).
    await check_unit_from_env("verify", region="rutland", connect=connect)
    await check_unit_from_env("dataset-only-unit", region="rutland", connect=connect)
