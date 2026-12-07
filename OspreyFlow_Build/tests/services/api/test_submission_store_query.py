"""Rule 3 for submitted data (review3's M1, `2026-12-06_2211_review-f1-submissions-rule3.md`; the conductor's word of
6 December 2026, 22:13; `spec/06_DECISIONS.md` ADR-134 decision 4): which submissions a reader gets is decided in the
submission store's query, as the reader, never by reading every row of the case into the Conduit and dropping the ones they
may not view. Each row keeps its element's handlings; `get` and `of_case` filter on them in their `WHERE`. The Python rule
(`packs.item_visible`) is the one the query is held to, in both stores.

What a mistake would do, and the case that catches it:
- the query and the Python rule disagreeing on some handling (a restricted code outside its unit, a classification or a code
  the scheme does not know, an element resting on two handlings of which one is hidden), in `of_case` or in `get` —
  `test_the_query_and_the_python_rule_agree_on_every_handling`;
- the merger's queue filtering its state after retrieval, or not at all — `test_the_queue_state_is_in_the_same_query`;
- a hidden submission answered otherwise than a missing one (S1's oracle at the store) —
  `test_a_hidden_submission_is_answered_as_a_missing_one`;
- a row whose handlings are not known (made before this) readable by anyone; an edit's new marking not reaching the row; the
  start-up fill writing over a known row — `test_unknown_handlings_are_viewable_by_no_one_until_filled`;
- a link type proposal (B6's FC8 part 2, `kind = 'type_proposal'`) escaping the query's filter, or taken by the fill, which
  reads the graph — `test_a_type_proposal_is_filtered_by_what_it_rests_on_and_never_filled`.

Shown red with the clause neutralised (`~/v075-scripts/b3subs/plants.py`): each store's filter replaced by "true".

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

import contextlib
import itertools
from collections.abc import AsyncIterator

import asyncpg
import pytest
from services.api.config import PostgresConfig
from services.api.packs import item_visible
from services.api.submissions import InMemorySubmissionStore, PostgresSubmissionStore, SubmissionStore

from conduit_common.identity import new_id
from ontology.handling import load_uk_le_scheme
from schemas.domain import Handling, Principal

SCHEME = load_uk_le_scheme()
CASE = "c-query"
DS = "ds-query"
ADDER, VERIFIER = "acct-adder", "acct-verifier"


def _h(classification: str = "OFFICIAL", code: str = "P", unit: str = "unit-1", originator: str = "unit-1") -> Handling:
    return Handling(classification=classification, handling_code=code, owning_unit=unit, originator=originator)


#: The eight handlings and five readers `test_dossier_store.py` holds dossiers to.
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


@contextlib.asynccontextmanager
async def _schema() -> AsyncIterator[str]:
    base = PostgresConfig.from_env().dsn
    schema = f"submissions_q_{new_id().lower()}"
    admin = await asyncpg.connect(base)
    await admin.execute(f'CREATE SCHEMA "{schema}"')
    try:
        yield f"{base}{'&' if '?' in base else '?'}search_path={schema}"
    finally:
        await admin.execute(f'DROP SCHEMA "{schema}" CASCADE')
        await admin.close()


@pytest.fixture(params=["memory", pytest.param("postgres", marks=pytest.mark.store)])
async def store(request: pytest.FixtureRequest) -> AsyncIterator[SubmissionStore]:
    if request.param == "memory":
        yield InMemorySubmissionStore()
        return
    async with _schema() as url:
        held = await PostgresSubmissionStore.connect(url)
        try:
            yield held
        finally:
            await held.close()


async def _add(store: SubmissionStore, *handlings: Handling, case: str = CASE) -> str:
    item = new_id()
    await store.add(item, case_id=case, dataset_id=DS, by=ADDER, handlings=list(handlings))
    return item


async def test_the_query_and_the_python_rule_agree_on_every_handling(store: SubmissionStore) -> None:
    combos = [(h,) for h in HANDLINGS] + list(itertools.combinations(HANDLINGS, 2)) + [()]
    items = {await _add(store, *combo): combo for combo in combos}
    for reader in READERS:
        expected = {i for i, combo in items.items() if item_visible(list(combo), reader, SCHEME)}
        assert {s.item_id for s in await store.of_case(CASE, reader, SCHEME)} == expected, reader.id
        got = {i for i in items if await store.get(i, reader, SCHEME) is not None}
        assert got == expected, reader.id
    # Each reader sees some and misses some, so neither answer is all or nothing by accident.
    assert all(0 < len({i for i, c in items.items() if item_visible(list(c), r, SCHEME)}) < len(items)
               for r in READERS[:4])  # fmt: skip


async def test_the_queue_state_is_in_the_same_query(store: SubmissionStore) -> None:
    reader = READERS[0]
    seen_verified, seen_added = await _add(store, _h()), await _add(store, _h())
    hidden_verified = await _add(store, _h("SECRET"))
    for item in (seen_verified, hidden_verified):
        await store.verify(item, by=VERIFIER, comment="Checked")
    assert [s.item_id for s in await store.of_case(CASE, reader, SCHEME, state="verified")] == [seen_verified]
    assert {s.item_id for s in await store.of_case(CASE, reader, SCHEME)} == {seen_verified, seen_added}
    assert {s.item_id for s in await store.of_case(CASE, READERS[1], SCHEME, state="verified")} == {
        seen_verified,
        hidden_verified,
    }
    assert await store.of_case("c-another", READERS[1], SCHEME) == []


async def test_a_hidden_submission_is_answered_as_a_missing_one(store: SubmissionStore) -> None:
    reader = READERS[0]
    hidden = await _add(store, _h("SECRET"))
    assert await store.get(hidden, reader, SCHEME) is None
    assert await store.get("no-such-item", reader, SCHEME) is None
    assert await store.get(hidden, READERS[1], SCHEME) is not None
    # The store's own unscoped read, for write-side checks, still holds it.
    assert (await store.state_of(hidden)) is not None


async def test_unknown_handlings_are_viewable_by_no_one_until_filled(store: SubmissionStore) -> None:
    item = await _add(store, _h())
    if isinstance(store, InMemorySubmissionStore):
        del store.handlings[item]
    else:
        async with store._pool.acquire() as conn:  # type: ignore[attr-defined]
            await conn.execute("UPDATE submission_states SET handlings = NULL WHERE item_id = $1", item)
    assert await store.unfilled() == [(item, CASE)]
    for reader in READERS:
        assert await store.get(item, reader, SCHEME) is None, reader.id
        assert await store.of_case(CASE, reader, SCHEME) == [], reader.id
    assert await store.fill_handlings(item, [_h("SECRET")])
    assert not await store.fill_handlings(item, [_h()])  # a known row is never written over by the fill
    assert await store.unfilled() == []
    assert await store.get(item, READERS[0], SCHEME) is None
    assert await store.get(item, READERS[1], SCHEME) is not None
    # An edit's new marking reaches the row.
    await store.set_handlings(item, [_h("TOP SECRET")])
    assert await store.get(item, READERS[1], SCHEME) is None


async def test_a_type_proposal_is_filtered_by_what_it_rests_on_and_never_filled(store: SubmissionStore) -> None:
    # B6's FC8 part 2 (B3's answer (a)): a link type proposal is a submission of its own kind. The same query filters it by
    # the handlings it rests on; the start-up fill, which reads the graph, never takes it.
    plain, marked = new_id(), new_id()
    await store.add(plain, case_id=CASE, dataset_id=DS, by=ADDER, handlings=[], kind="type_proposal")
    await store.add(marked, case_id=CASE, dataset_id=DS, by=ADDER, handlings=[_h("SECRET")], kind="type_proposal")
    element = await _add(store, _h())
    held = await store.get(plain, READERS[0], SCHEME)
    assert held is not None and held.kind == "type_proposal"
    assert {s.item_id for s in await store.of_case(CASE, READERS[0], SCHEME)} == {plain, element}
    assert {s.item_id for s in await store.of_case(CASE, READERS[1], SCHEME)} == {plain, marked, element}
    assert (await store.get(element, READERS[0], SCHEME)).kind == "element"  # type: ignore[union-attr]
    if isinstance(store, InMemorySubmissionStore):
        del store.handlings[plain]
    else:
        async with store._pool.acquire() as conn:  # type: ignore[attr-defined]
            await conn.execute("UPDATE submission_states SET handlings = NULL WHERE item_id = $1", plain)
    assert await store.unfilled() == []


async def test_a_rows_handlings_are_replaced_only_from_what_was_read(store: SubmissionStore) -> None:
    # The start-up sync refreshes a stale row (an end raised outside the board's edit, as a load may), and never writes over
    # a change made since it read the row.
    item = await _add(store, _h())
    assert await store.handlings_of(item) == [_h()]
    assert await store.handlings_of("no-such-item") is None
    assert (item, CASE, [_h()]) in await store.element_handlings()
    assert not await store.replace_handlings(item, [_h("SECRET")], [_h("TOP SECRET")])  # not what the row holds
    assert await store.handlings_of(item) == [_h()]
    assert await store.replace_handlings(item, [_h()], [_h(), _h("SECRET")])
    assert await store.get(item, READERS[0], SCHEME) is None
    assert await store.get(item, READERS[1], SCHEME) is not None
