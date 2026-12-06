"""The saved results' store contract (FS3; the owner's ruling R96: "computed results kept only when saved, with their inputs"; R97
Decision 3: a trend or a pattern becomes a saved result a dossier cites; rule 1: this suite before either store), run against the
in-memory store and the Postgres store alike.

A saved result is what an analysis found, kept with what was asked: a "How are these connected?" answer, a query's matches, or a
trend's figures. It is computed in the Conduit as the person saving it, never taken from a request, and never changed afterwards.

Each invariant and the case that fails without it:
- a result round-trips whole: its kind, title, inputs, what was found, what it rests on, who saved it and when
  (`test_a_result_round_trips`);
- the case's results list in the order saved, and cases do not share (`test_results_list_in_order_and_cases_do_not_share`);
- rule 3 in the store's query: a result is listed or read only when it rests on handlings this reader may view, the query and the
  Python rule agreeing on every handling (`test_the_query_and_the_python_rule_agree_on_who_reads_a_result`);
- nothing can change a saved result: the store has no update, and saving the same id twice is refused
  (`test_a_saved_result_is_never_changed`).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

import contextlib
import itertools
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta

import asyncpg
import pytest
from services.api.config import PostgresConfig
from services.api.dossiers import entry_viewable
from services.api.saved_results import (
    InMemorySavedResults,
    SavedResult,
    SavedResultStorage,
    SavedResultStore,
)

from conduit_common.identity import new_id
from ontology.handling import load_uk_le_scheme
from schemas.domain import Handling, Principal

SCHEME = load_uk_le_scheme()
NOW = datetime(2026, 12, 6, 14, 0, tzinfo=UTC)


@contextlib.asynccontextmanager
async def _schema() -> AsyncIterator[str]:
    base = PostgresConfig.from_env().dsn
    schema = f"results_{new_id().lower()}"
    admin = await asyncpg.connect(base)
    await admin.execute(f'CREATE SCHEMA "{schema}"')
    try:
        yield f"{base}{'&' if '?' in base else '?'}search_path={schema}"
    finally:
        await admin.execute(f'DROP SCHEMA "{schema}" CASCADE')
        await admin.close()


@pytest.fixture(params=["memory", pytest.param("postgres", marks=pytest.mark.store)])
async def store(request: pytest.FixtureRequest) -> AsyncIterator[SavedResultStorage]:
    if request.param == "memory":
        yield InMemorySavedResults()
        return
    async with _schema() as url:
        made = await SavedResultStore.connect(url)
        try:
            yield made
        finally:
            await made.close()


def _h(classification: str = "OFFICIAL", code: str = "P", unit: str = "unit-1", originator: str = "unit-1") -> Handling:
    return Handling(classification=classification, handling_code=code, owning_unit=unit, originator=originator)


def _result(case: str, *handlings: Handling, title: str = "How are these connected?", at: datetime = NOW) -> SavedResult:
    return SavedResult(
        id=new_id(), investigation_id=case, kind="connections", title=title, summary="4 steps",
        inputs={"source": "n-vance", "target": "n-pryce"}, found={"degree": 4, "paths": []},
        node_ids=["n-vance", "n-pryce"], handlings=list(handlings), saved_by="acct-priya", saved_at=at,
    )  # fmt: skip


async def test_a_result_round_trips(store: SavedResultStorage) -> None:
    case = new_id()
    saved = _result(case, _h("SECRET"))
    await store.save(saved)
    assert await store.get(case, saved.id) == saved
    assert await store.get(new_id(), saved.id) is None


async def test_results_list_in_order_and_cases_do_not_share(store: SavedResultStorage) -> None:
    case, other = new_id(), new_id()
    later = _result(case, _h(), title="Later", at=NOW + timedelta(hours=1))
    earlier = _result(case, _h(), title="Earlier")
    for r in (later, earlier, _result(other, _h(), title="Elsewhere")):
        await store.save(r)
    reader = Principal(id="r", clearance="OFFICIAL", org_unit="unit-1")
    assert [r.title for r in await store.readable(case, reader, SCHEME)] == ["Earlier", "Later"]


HANDLINGS = [
    _h(), _h("SECRET"), _h("TOP SECRET"), _h(code="R"), _h(code="R", unit="unit-2", originator="unit-2"),
    _h(code="R", unit="unit-2", originator="unit-1"), _h("NOT A CLASSIFICATION"), _h(code="NOT-A-CODE"),
]  # fmt: skip
READERS = [
    Principal(id="o", clearance="OFFICIAL", org_unit="unit-1"),
    Principal(id="s", clearance="SECRET", org_unit="unit-1"),
    Principal(id="s-r", clearance="SECRET", org_unit="unit-1", receivable_handling_codes=["R"]),
    Principal(id="s-r2", clearance="SECRET", org_unit="unit-2", receivable_handling_codes=["R"]),
    Principal(id="unknown", clearance="NOT A CLEARANCE", org_unit="unit-1"),
]


async def test_the_query_and_the_python_rule_agree_on_who_reads_a_result(store: SavedResultStorage) -> None:
    from services.api.dossiers import StoredEntry

    case = new_id()
    expected: dict[str, list[Handling]] = {}
    for combo in [(h,) for h in HANDLINGS] + list(itertools.combinations(HANDLINGS, 2)) + [()]:
        saved = _result(case, *combo)
        await store.save(saved)
        expected[saved.id] = list(combo)
    for reader in READERS:
        want = {
            i for i, hs in expected.items()
            if entry_viewable(StoredEntry(id="x", kind="result", side="for", ref=i, handlings=hs), reader, SCHEME)
        }  # fmt: skip
        assert {r.id for r in await store.readable(case, reader, SCHEME)} == want, reader.id
        for result_id, _ in expected.items():
            got = await store.readable_one(case, result_id, reader, SCHEME)
            assert (got is not None) == (result_id in want), (reader.id, result_id)


async def test_a_saved_result_is_never_changed(store: SavedResultStorage) -> None:
    case = new_id()
    saved = _result(case, _h())
    await store.save(saved)
    with pytest.raises(ValueError, match="already saved"):
        await store.save(saved.model_copy(update={"title": "Changed"}))
    got = await store.get(case, saved.id)
    assert got is not None and got.title == "How are these connected?"
    assert not hasattr(store, "update") and not hasattr(store, "delete")
