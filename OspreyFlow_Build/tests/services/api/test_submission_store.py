"""The submission store's contract (FS1; the owner's ruling R94 of 5 December 2026; the draft ADR-143 Amendment 10, B3's
`2026-12-05_b3-fs1-adr-draft-R94.md`; rule 1: this suite before either store), run against the in-memory store and the Postgres
store alike.

Each invariant and the case that fails without it:
- an item added is *Added*, by its adder, and its history says so (`test_an_added_item_is_added_by_its_adder`);
- *Verified* only from *Added*, by another person, with a comment (`test_verify_is_another_persons_with_a_comment`);
- a rejection returns the item to *Added* with its reason, by anyone but the adder, from either state, and the history keeps it
  (`test_a_rejection_returns_the_item_to_added_with_its_reason`);
- *Merged* only from *Verified*, by neither the adder nor the verifier (`test_merge_is_a_third_persons_on_a_verified_item`);
- a state changes only from the state it was read in: of two people acting at once, one wins and the other is refused
  (`test_two_people_at_once_one_wins`);
- (Postgres) when both have read the item before either writes, the second write finds the state changed and is refused,
  never applied over the first (`test_a_write_holds_to_the_state_it_read`);
- a case's items are read with their states, and nothing of another case (what Load data's queue
  reads, case by case) (`test_a_cases_items_are_read_with_their_states`);
- the refusals are in words, never a code alone, and an unknown item is said as one (`test_each_refusal_is_said_in_words`);
- (Postgres) board items already in a deployment are migrated at the store's first start: a promoted one *Merged*, the rest
  *Added* by their author, a withdrawn one not at all, each viewable by no one until its handlings are filled
  (`test_the_board_items_already_held_are_migrated`);
- (Postgres) a table made before the `handlings` column gains it, its rows unknown until filled
  (`test_a_table_made_before_the_reader_filter_gains_its_column`).

Who reads which submission (rule 3, in the store's query) is `test_submission_store_query.py`'s.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

import asyncio
import contextlib
from collections.abc import AsyncIterator
from datetime import UTC, datetime

import asyncpg
import pytest
from services.api.board_store import BoardItem, PostgresBoardItemStore
from services.api.config import PostgresConfig
from services.api.submissions import (
    COMMENT_MAX,
    PROMOTED,
    InMemorySubmissionStore,
    PostgresSubmissionStore,
    SubmissionRefused,
    SubmissionStore,
)

from conduit_common.identity import new_id
from ontology.handling import load_uk_le_scheme
from schemas.domain import Handling, Principal

CASE = "c-wharf"
DS = "ds-quay"
ADDER, VERIFIER, MERGER = "acct-adder", "acct-verifier", "acct-merger"
SCHEME = load_uk_le_scheme()
#: An element every reader below may view, and a reader of the case (who reads what is
#: `test_submission_store_query.py`'s).
SEEN = [Handling(classification="OFFICIAL", handling_code="P", owning_unit="unit-1", originator="unit-1")]
READER = Principal(id="acct-reader", clearance="OFFICIAL", org_unit="unit-1")


@contextlib.asynccontextmanager
async def _schema() -> AsyncIterator[str]:
    """A Postgres schema of its own, dropped after."""
    base = PostgresConfig.from_env().dsn
    schema = f"submissions_{new_id().lower()}"
    admin = await asyncpg.connect(base)
    await admin.execute(f'CREATE SCHEMA "{schema}"')
    try:
        yield f"{base}{'&' if '?' in base else '?'}search_path={schema}"
    finally:
        await admin.execute(f'DROP SCHEMA "{schema}" CASCADE')
        await admin.close()


@pytest.fixture
async def dsn() -> AsyncIterator[str]:
    async with _schema() as url:
        yield url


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


async def _added(store: SubmissionStore, item: str = "i-1", dataset: str = DS) -> None:
    await store.add(item, case_id=CASE, dataset_id=dataset, by=ADDER, handlings=SEEN)


async def _refused(code: str, act: object) -> SubmissionRefused:
    with pytest.raises(SubmissionRefused) as caught:
        await act  # type: ignore[misc]
    assert caught.value.code == code, caught.value
    return caught.value


async def test_an_added_item_is_added_by_its_adder(store: SubmissionStore) -> None:
    await _added(store)
    held = await store.state_of("i-1")
    assert held is not None
    assert not held.migrated  # drawn after submitted data began (M2's switch)
    assert (held.state, held.added_by, held.case_id, held.dataset_id) == ("added", ADDER, CASE, DS)
    assert [(e.action, e.by) for e in await store.history("i-1")] == [("added", ADDER)]
    await _refused("exists", store.add("i-1", case_id=CASE, dataset_id=DS, by=ADDER, handlings=SEEN))


async def test_verify_is_another_persons_with_a_comment(store: SubmissionStore) -> None:
    await _added(store)
    await _refused("own_item", store.verify("i-1", by=ADDER, comment="Looks right"))
    for blank in ("", "   "):
        await _refused("words_required", store.verify("i-1", by=VERIFIER, comment=blank))
    await _refused("too_long", store.verify("i-1", by=VERIFIER, comment="x" * (COMMENT_MAX + 1)))
    assert (await store.state_of("i-1")).state == "added"  # type: ignore[union-attr]
    done = await store.verify("i-1", by=VERIFIER, comment="  Matches the custody record  ")
    assert (done.state, done.verified_by, done.verified_comment) == ("verified", VERIFIER, "Matches the custody record")
    # Only from Added: a verified item is not verified again.
    await _refused("wrong_state", store.verify("i-1", by="acct-other", comment="Again"))



async def test_r127_q4_verify_records_the_pictures_its_verifier_read(store: SubmissionStore) -> None:
    """R127 Q4's review, M1 (b): *Verify* keeps which of the node's pictures its verifier read, and
    only those ride into the merge; a rejection or a send-back clears them with the verification."""
    await _added(store)
    done = await store.verify("i-1", by=VERIFIER, comment="Matches", pictures=["p-2", "p-1"])
    assert done.verified_pictures == ("p-1", "p-2")
    held = await store.state_of("i-1")
    assert held is not None and held.verified_pictures == ("p-1", "p-2")
    back = await store.reject("i-1", by=VERIFIER, reason="Wrong man")
    assert back.verified_pictures == ()
    await store.verify("i-1", by=VERIFIER, comment="Matches", pictures=["p-1"])
    assert await store.sent_back("i-1", by=ADDER, words="Changed")
    again = await store.state_of("i-1")
    assert again is not None and again.verified_pictures == ()


async def test_a_rejection_returns_the_item_to_added_with_its_reason(store: SubmissionStore) -> None:
    await _added(store)
    await _refused("own_item", store.reject("i-1", by=ADDER, reason="Mine"))
    await _refused("words_required", store.reject("i-1", by=VERIFIER, reason=" "))
    back = await store.reject("i-1", by=VERIFIER, reason="The date is wrong")
    assert (back.state, back.rejected_by, back.rejected_reason) == ("added", VERIFIER, "The date is wrong")
    await store.verify("i-1", by=VERIFIER, comment="Date fixed")
    again = await store.reject("i-1", by=MERGER, reason="Wrong dataset")
    assert (again.state, again.verified_by, again.verified_comment) == ("added", None, None)
    assert (again.rejected_by, again.rejected_reason) == (MERGER, "Wrong dataset")
    assert [(e.action, e.by, e.words) for e in await store.history("i-1")] == [
        ("added", ADDER, None),
        ("rejected", VERIFIER, "The date is wrong"),
        ("verified", VERIFIER, "Date fixed"),
        ("rejected", MERGER, "Wrong dataset"),
    ]


async def test_a_promotion_moves_its_items_to_merged(store: SubmissionStore) -> None:
    """M2 (the FS1 review): an item the old promotion flow loads is *Merged* by that promotion, so
    it leaves the merge queue and FC11's merge cannot load it twice. The reviewer is the one in the
    history; the state names the promotion, as a migrated promoted item names the migration."""
    await _added(store, "i-1")
    await _added(store, "i-2")
    await store.verify("i-2", by=VERIFIER, comment="Checked")
    moved = await store.promoted(["i-1", "i-2", "i-unknown"], by=MERGER, promotion_id="pr-1")
    assert moved == 2
    for item in ("i-1", "i-2"):
        held = await store.state_of(item)
        assert held is not None
        assert (held.state, held.merged_by) == ("merged", PROMOTED)
        last = (await store.history(item))[-1]
        assert (last.action, last.by, last.words) == ("merged", MERGER, "Loaded by promotion pr-1")
    assert [s.item_id for s in await store.of_case(CASE, READER, SCHEME) if s.state == "verified"] == []
    await _refused("wrong_state", store.merge("i-2", by="acct-other"))
    # Promoted twice (a revert and a new promotion): nothing moves again.
    assert await store.promoted(["i-1"], by=MERGER, promotion_id="pr-2") == 0


async def test_an_item_changed_while_being_verified_is_sent_back(store: SubmissionStore) -> None:
    """The FS1 recheck, S-B: a verification that landed between an edit's check and its write is
    of content its verifier never saw, so the edit sends the item back to *Added*, said in its
    history. An item not *Verified* is left as it is."""
    await _added(store)
    assert not await store.sent_back("i-1", by=ADDER, words="Changed while it was being verified")
    await store.verify("i-1", by=VERIFIER, comment="Checked")
    assert await store.sent_back("i-1", by=ADDER, words="Changed while it was being verified")
    held = await store.state_of("i-1")
    assert held is not None
    assert (held.state, held.verified_by, held.verified_comment) == ("added", None, None)
    last = (await store.history("i-1"))[-1]
    assert (last.action, last.by, last.words) == (
        "rejected",
        ADDER,
        "Changed while it was being verified",
    )


async def test_merge_is_a_third_persons_on_a_verified_item(store: SubmissionStore) -> None:
    await _added(store)
    await _refused("wrong_state", store.merge("i-1", by=MERGER))
    await store.verify("i-1", by=VERIFIER, comment="Checked")
    await _refused("own_item", store.merge("i-1", by=ADDER))
    await _refused("own_item", store.merge("i-1", by=VERIFIER))
    merged = await store.merge("i-1", by=MERGER)
    assert (merged.state, merged.merged_by) == ("merged", MERGER)
    await _refused("wrong_state", store.merge("i-1", by="acct-other"))
    await _refused("wrong_state", store.reject("i-1", by="acct-other", reason="Too late"))


async def test_a_merge_s_claim_is_given_back_when_its_load_fails(store: SubmissionStore) -> None:
    """FC11 (R94; ADR-143 Am. 10 decision 7): a merge claims each item (*Merged*, by the merger,
    two-person rule and all) before its load commits, so two merges at once cannot both load one
    item; a load that then fails gives each claim back: *Verified* again, its verification kept,
    the giving back said in its history, and the item in the queue again. Only the merger's own
    claim is given back: not another merger's, not a promotion's, and not an item never merged."""
    await _added(store, "i-1")
    await _added(store, "i-2")
    await store.verify("i-1", by=VERIFIER, comment="Checked")
    await store.verify("i-2", by=VERIFIER, comment="Checked too")
    await store.merge("i-1", by=MERGER)
    # Not merged yet: nothing to give back.
    assert not await store.merge_given_back("i-2", by=MERGER, words="The load failed")
    # Another merger's claim is theirs.
    assert not await store.merge_given_back("i-1", by="acct-other", words="The load failed")
    assert await store.merge_given_back("i-1", by=MERGER, words="The load failed, and nothing was written.")
    held = await store.state_of("i-1")
    assert held is not None
    assert (held.state, held.verified_by, held.verified_comment, held.merged_by, held.merged_at) == (
        "verified", VERIFIER, "Checked", None, None,
    )  # fmt: skip
    assert [(e.action, e.by, e.words) for e in await store.history("i-1")][-2:] == [
        ("merged", MERGER, None),
        ("merge_given_back", MERGER, "The load failed, and nothing was written."),
    ]
    assert sorted(s.item_id for s in await store.of_case(CASE, READER, SCHEME, state="verified")) == ["i-1", "i-2"]
    # Given back once: not again; and a promotion's *Merged* is never given back by a merger.
    assert not await store.merge_given_back("i-1", by=MERGER, words="Again")
    assert await store.promoted(["i-2"], by=MERGER, promotion_id="pr-1") == 1
    assert not await store.merge_given_back("i-2", by=MERGER, words="The load failed")
    assert (await store.state_of("i-2")).state == "merged"  # type: ignore[union-attr]
    # The claim can be made again after it was given back.
    assert (await store.merge("i-1", by=MERGER)).state == "merged"


@pytest.mark.store
async def test_a_table_made_before_the_merge_takes_a_claim_given_back(dsn: str) -> None:
    """FC11: a deployment's events table made before the merge checks the four old actions alone;
    its next start widens the check, so a claim given back is recorded there too (not only in a
    table made fresh, whose `CREATE` already names it)."""
    first = await PostgresSubmissionStore.connect(dsn)
    await first.close()
    old = await asyncpg.connect(dsn)
    try:
        await old.execute(
            "ALTER TABLE submission_events DROP CONSTRAINT submission_events_action_check; "
            "ALTER TABLE submission_events ADD CONSTRAINT submission_events_action_check "
            "CHECK (action IN ('added', 'verified', 'rejected', 'merged'))"
        )
    finally:
        await old.close()
    store = await PostgresSubmissionStore.connect(dsn)
    try:
        await _added(store)
        await store.verify("i-1", by=VERIFIER, comment="Checked")
        await store.merge("i-1", by=MERGER)
        assert await store.merge_given_back("i-1", by=MERGER, words="The load failed")
        assert (await store.history("i-1"))[-1].action == "merge_given_back"
    finally:
        await store.close()


@pytest.mark.store
async def test_a_start_leaves_the_events_check_alone_once_it_is_wide(dsn: str) -> None:
    """Review3's S2: widening the events check takes an ACCESS EXCLUSIVE lock and re-validates every row, so it is done
    once, where the check lacks the new action, as the promotions table's own widening is; a later start leaves the
    constraint as it is (the same constraint, not one dropped and made again)."""

    async def constraint_oid() -> int:
        conn = await asyncpg.connect(dsn)
        try:
            return int(await conn.fetchval(
                "SELECT c.oid FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid "
                "WHERE t.relname = 'submission_events' AND c.conname = 'submission_events_action_check' "
                "AND t.relnamespace = current_schema()::regnamespace"
            ))
        finally:
            await conn.close()

    first = await PostgresSubmissionStore.connect(dsn)
    await first.close()
    made = await constraint_oid()
    again = await PostgresSubmissionStore.connect(dsn)
    await again.close()
    assert await constraint_oid() == made


async def test_two_people_at_once_one_wins(store: SubmissionStore) -> None:
    await _added(store)
    await store.verify("i-1", by=VERIFIER, comment="Checked")
    results = await asyncio.gather(
        store.merge("i-1", by=MERGER), store.reject("i-1", by="acct-other", reason="No"), return_exceptions=True
    )
    won = [r for r in results if not isinstance(r, BaseException)]
    lost = [r for r in results if isinstance(r, SubmissionRefused)]
    assert len(won) == 1 and len(lost) == 1, results
    assert lost[0].code == "wrong_state"


async def test_a_cases_items_are_read_with_their_states(store: SubmissionStore) -> None:
    """What Load data's queue reads, case by case (`app.py`'s `_queued`): every item of the case,
    each with its state, and nothing of another case."""
    await _added(store, "i-1")
    await _added(store, "i-2")
    await _added(store, "i-3", dataset="ds-other")
    await store.verify("i-1", by=VERIFIER, comment="Checked")
    await store.verify("i-3", by=VERIFIER, comment="Checked")
    held = {s.item_id: s.state for s in await store.of_case(CASE, READER, SCHEME)}
    assert held == {"i-1": "verified", "i-2": "added", "i-3": "verified"}
    assert await store.of_case("c-another", READER, SCHEME) == []


async def test_a_type_proposal_row_is_taken_back_only_while_added_in_its_own_case(store: SubmissionStore) -> None:
    """C-0503 (the conductor, 05:04; review2's M1): the board's new type whose link was not drawn takes back its own row, and
    nothing else: another case's row, a verified one and an element's row are each refused and kept, history and all."""
    for item, case in (("tp-here", CASE), ("tp-elsewhere", "c-other"), ("tp-verified", CASE)):
        await store.add(item, case_id=case, dataset_id=DS, by=ADDER, handlings=[], kind="type_proposal")
    await store.verify("tp-verified", by=VERIFIER, comment="A kind of link the model lacks")
    await _added(store, "el-1")
    assert await store.take_back_type_proposal("tp-elsewhere", case_id=CASE) is False
    assert await store.take_back_type_proposal("tp-verified", case_id=CASE) is False
    assert await store.take_back_type_proposal("el-1", case_id=CASE) is False
    assert await store.take_back_type_proposal("tp-none", case_id=CASE) is False
    for kept, state in (("tp-elsewhere", "added"), ("tp-verified", "verified"), ("el-1", "added")):
        held = await store.state_of(kept)
        assert held is not None and held.state == state, kept
        assert await store.history(kept), kept
    assert await store.take_back_type_proposal("tp-here", case_id=CASE) is True
    assert await store.state_of("tp-here") is None
    assert await store.history("tp-here") == []
    assert "tp-here" not in [s.item_id for s in await store.of_case(CASE, READER, SCHEME)]


async def test_each_refusal_is_said_in_words(store: SubmissionStore) -> None:
    await _added(store)
    for code, act in (
        ("own_item", store.verify("i-1", by=ADDER, comment="x")),
        ("words_required", store.verify("i-1", by=VERIFIER, comment="")),
        ("wrong_state", store.merge("i-1", by=MERGER)),
        ("not_found", store.verify("i-none", by=VERIFIER, comment="x")),
    ):
        refused = await _refused(code, act)
        assert len(str(refused)) > 15 and " " in str(refused), (code, str(refused))
        assert code not in str(refused), (code, str(refused))


@pytest.mark.store
async def test_the_board_items_already_held_are_migrated(dsn: str) -> None:
    at = datetime(2026, 11, 20, tzinfo=UTC)
    items = await PostgresBoardItemStore.connect(dsn)
    try:
        for item_id, more in (("b-open", {}), ("b-promoted", {}), ("b-gone", {})):
            await items.add(BoardItem(item_id=item_id, board_id="b-1", case_id=CASE, kind="node", element_id=f"e-{item_id}",
                                      author=ADDER, dataset_id=DS, created_at=at, **more), None)  # fmt: skip
        await items.mark_promoted(CASE, ["b-promoted"], at)
        await items.withdraw(CASE, ["b-gone"], by=ADDER, at=at)
    finally:
        await items.close()
    store = await PostgresSubmissionStore.connect(dsn)
    try:
        open_ = await store.state_of("b-open")
        promoted = await store.state_of("b-promoted")
        assert open_ is not None and (open_.state, open_.added_by) == ("added", ADDER)
        assert promoted is not None and promoted.state == "merged"
        # M2's switch reads this: an item held before submitted data began is the migration's.
        assert open_.migrated and promoted.migrated
        assert await store.state_of("b-gone") is None
        # Their handlings are not known until the start-up fill reads their elements (rule 3: no
        # reader sees them meanwhile).
        assert await store.unfilled() == [("b-open", CASE), ("b-promoted", CASE)]
        assert await store.get("b-open", READER, SCHEME) is None
    finally:
        await store.close()
    # A second start migrates nothing twice.
    again = await PostgresSubmissionStore.connect(dsn)
    try:
        assert [e.action for e in await again.history("b-open")] == ["added"]
    finally:
        await again.close()



@pytest.mark.store
async def test_r127_q4_the_migration_makes_no_picture_submission_and_removes_one_made_before(
    dsn: str,
) -> None:
    """R127 Q4: a picture goes with its node, so no start gives a picture item a submission, and
    a start after FS1's first removes the picture rows (and their events) that FS1 made."""
    at = datetime(2026, 11, 20, tzinfo=UTC)
    items = await PostgresBoardItemStore.connect(dsn)
    try:
        await items.add(BoardItem(item_id="b-node", board_id="b-1", case_id=CASE, kind="node", element_id="e-node",
                                  author=ADDER, dataset_id=DS, created_at=at), None)  # fmt: skip
        await items.add(BoardItem(item_id="b-pic", board_id="b-1", case_id=CASE, kind="picture", element_id="e-pic",
                                  author=ADDER, dataset_id=DS, created_at=at, source="doc-1", target="e-node"), None)  # fmt: skip
    finally:
        await items.close()
    store = await PostgresSubmissionStore.connect(dsn)
    try:
        assert await store.state_of("b-node") is not None
        assert await store.state_of("b-pic") is None
        # As FS1 made it before Q4: the picture's own row and its event.
        await store.add("b-pic", case_id=CASE, dataset_id=DS, by=ADDER, handlings=SEEN)
        assert await store.state_of("b-pic") is not None
    finally:
        await store.close()
    again = await PostgresSubmissionStore.connect(dsn)
    try:
        assert await again.state_of("b-pic") is None
        assert await again.history("b-pic") == []
        assert (await again.state_of("b-node")) is not None
    finally:
        await again.close()


@pytest.mark.store
async def test_a_write_holds_to_the_state_it_read(dsn: str) -> None:
    """Both transitions read the verified item before either writes (each read waits until both have read), so only the write
    held to the state it read stops the second from being applied over the first."""
    store = await PostgresSubmissionStore.connect(dsn)
    try:
        await _added(store)
        await store.verify("i-1", by=VERIFIER, comment="Checked")
        original = store._held
        reads = 0
        both_read = asyncio.Event()

        async def held_after_both_read(conn: asyncpg.Connection, item_id: str):  # type: ignore[no-untyped-def]
            nonlocal reads
            got = await original(conn, item_id)
            reads += 1
            if reads <= 2:
                if reads == 2:
                    both_read.set()
                await asyncio.wait_for(both_read.wait(), timeout=10)
            return got

        store._held = held_after_both_read  # type: ignore[method-assign]
        results = await asyncio.gather(
            store.merge("i-1", by=MERGER), store.reject("i-1", by="acct-other", reason="No"), return_exceptions=True
        )
        won = [r for r in results if not isinstance(r, BaseException)]
        lost = [r for r in results if isinstance(r, SubmissionRefused)]
        assert len(won) == 1 and len(lost) == 1, results
        assert lost[0].code == "wrong_state"
        assert [e.action for e in await store.history("i-1")].count("merged") + [
            e.action for e in await store.history("i-1")
        ].count("rejected") == 1
    finally:
        await store.close()


@pytest.mark.store
async def test_the_table_refuses_what_the_two_person_rule_refuses(dsn: str) -> None:
    """S1 (the FS1 review): the table's own checks, planted by SQL that bypasses the store, so a
    write from anywhere is refused: verified by its adder or with no comment, merged by its adder
    or by its verifier. Each check is shown red by its removal (`b3fs1/check_plants.sh`)."""
    store = await PostgresSubmissionStore.connect(dsn)
    try:
        await _added(store)
        await store.verify("i-1", by=VERIFIER, comment="Checked")
    finally:
        await store.close()
    conn = await asyncpg.connect(dsn)
    try:
        for planted in (
            "UPDATE submission_states SET verified_by = added_by WHERE item_id = 'i-1'",
            "UPDATE submission_states SET verified_comment = NULL WHERE item_id = 'i-1'",
            "UPDATE submission_states SET state = 'merged', merged_by = added_by, "
            "merged_at = now() WHERE item_id = 'i-1'",
            "UPDATE submission_states SET state = 'merged', merged_by = verified_by, "
            "merged_at = now() WHERE item_id = 'i-1'",
        ):
            with pytest.raises(asyncpg.CheckViolationError):
                await conn.execute(planted)
    finally:
        await conn.close()


@pytest.mark.store
async def test_a_write_holds_to_the_verification_it_read(dsn: str) -> None:
    """S2 (the FS1 review): the merger reads the item *Verified* by one person; before they write,
    it is rejected and verified again by another. Its state is *Verified* as read, but not by the
    verification they read: the merge is refused in words, never applied over it."""
    store = await PostgresSubmissionStore.connect(dsn)
    try:
        await _added(store)
        await store.verify("i-1", by=VERIFIER, comment="Checked")
        original = store._held
        meanwhile = True

        async def changed_after_the_read(conn: asyncpg.Connection, item_id: str):  # type: ignore[no-untyped-def]
            nonlocal meanwhile
            got = await original(conn, item_id)
            if meanwhile:
                meanwhile = False
                await store.reject("i-1", by="acct-other", reason="The date is wrong")
                await store.verify("i-1", by="acct-third", comment="Date fixed")
            return got

        store._held = changed_after_the_read  # type: ignore[method-assign]
        refused = await _refused("wrong_state", store.merge("i-1", by=MERGER))
        assert str(refused)
        store._held = original  # type: ignore[method-assign]
        held = await store.state_of("i-1")
        assert held is not None and (held.state, held.verified_by) == ("verified", "acct-third")
        assert "merged" not in [e.action for e in await store.history("i-1")]
    finally:
        await store.close()


@pytest.mark.store
async def test_a_refusal_by_the_table_is_said_in_words(
    dsn: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    """S2 (the FS1 review): should a check of the store's ever miss, the table's refusal reaches
    the caller as a refusal in words (`wrong_state`), never as a database error."""
    from services.api import submissions as submissions_module

    store = await PostgresSubmissionStore.connect(dsn)
    try:
        await _added(store)
        await store.verify("i-1", by=VERIFIER, comment="Checked")
        monkeypatch.setattr(submissions_module, "_check_merge", lambda held, by: None)
        refused = await _refused("wrong_state", store.merge("i-1", by=VERIFIER))
        assert str(refused)
    finally:
        await store.close()


@pytest.mark.store
async def test_an_item_given_its_submission_at_a_later_start_is_not_the_migrations(
    dsn: str,
) -> None:
    """The FS1 recheck, S-D: `migrated` means held before submitted data began, so only the first
    start's migration sets it. An item whose submission write failed, given one at a later start,
    is an ordinary *Added* one, and with the owner's Q2 switch closed it goes by Verify and Merge."""
    first = await PostgresSubmissionStore.connect(dsn)  # submitted data begins
    await first.close()
    items = await PostgresBoardItemStore.connect(dsn)
    try:
        await items.add(BoardItem(item_id="b-late", board_id="b-1", case_id=CASE, kind="node",
                                  element_id="e-late", author=ADDER, dataset_id=DS,
                                  created_at=datetime.now(UTC)), None)  # fmt: skip
    finally:
        await items.close()
    store = await PostgresSubmissionStore.connect(dsn)
    try:
        late = await store.state_of("b-late")
        assert late is not None and (late.state, late.added_by) == ("added", ADDER)
        assert not late.migrated
    finally:
        await store.close()


@pytest.mark.store
async def test_a_table_made_before_the_switch_gains_its_column(dsn: str) -> None:
    """The FS1 recheck, M-2: a submission table made by FS1 before its `migrated` column (as
    `45b339c9d` made it) gains the column at start, and a row it held reads as not the
    migration's. Shown red by the start-up ALTER removed (`b3fs1/recheck_plants.py`)."""
    made = await PostgresSubmissionStore.connect(dsn)
    await made.close()
    conn = await asyncpg.connect(dsn)
    try:
        await conn.execute("ALTER TABLE submission_states DROP COLUMN migrated")
        await conn.execute(
            "INSERT INTO submission_states (item_id, case_id, dataset_id, state, added_by, added_at) "
            "VALUES ('i-old', $1, $2, 'added', $3, now())",
            CASE,
            DS,
            ADDER,
        )
    finally:
        await conn.close()
    store = await PostgresSubmissionStore.connect(dsn)
    try:
        held = await store.state_of("i-old")
        assert held is not None and held.state == "added" and not held.migrated
    finally:
        await store.close()


@pytest.mark.store
async def test_a_table_made_before_the_reader_filter_gains_its_column(dsn: str) -> None:
    """Review3's M1: a submission table made before its `handlings` column gains it at start, and a
    row it held is viewable by no one until the start-up fill reads its element. Shown red by the
    start-up ALTER removed (`b3subs/plants.py`)."""
    made = await PostgresSubmissionStore.connect(dsn)
    await made.close()
    conn = await asyncpg.connect(dsn)
    try:
        await conn.execute("ALTER TABLE submission_states DROP COLUMN handlings")
        await conn.execute(
            "INSERT INTO submission_states (item_id, case_id, dataset_id, state, added_by, added_at) "
            "VALUES ('i-old', $1, $2, 'added', $3, now())",
            CASE,
            DS,
            ADDER,
        )
    finally:
        await conn.close()
    store = await PostgresSubmissionStore.connect(dsn)
    try:
        assert await store.unfilled() == [("i-old", CASE)]
        assert await store.get("i-old", READER, SCHEME) is None
        assert await store.fill_handlings("i-old", SEEN)
        held = await store.get("i-old", READER, SCHEME)
        assert held is not None and held.state == "added"
    finally:
        await store.close()



@pytest.mark.store
async def test_the_waiting_count_and_the_registrys_resting_on_leave_withdrawn_items_out(dsn: str) -> None:
    """Review3's re-check, S2: `ospreyflow doctor`'s count (`waiting_count`) is of rows a restart can fill, so a withdrawn
    item's unknown row is not counted. And the registry's `resting_on` (the window's refresh) finds the live items whose
    element or end is a given node."""
    from services.api.submission_handlings import waiting_count

    items = await PostgresBoardItemStore.connect(dsn)
    store = await PostgresSubmissionStore.connect(dsn)
    try:
        for item_id, kind, element, ends in (("i-live", "node", "e-1", (None, None)), ("i-gone", "node", "e-2", (None, None)),
                                             ("i-link", "link", "e-3", ("e-1", "e-9"))):  # fmt: skip
            await items.add(BoardItem(item_id=item_id, board_id="b-1", case_id=CASE, kind=kind, element_id=element,  # type: ignore[arg-type]
                                      author=ADDER, dataset_id=DS, created_at=datetime.now(UTC), source=ends[0],
                                      target=ends[1]), None)  # fmt: skip
            await store.add(item_id, case_id=CASE, dataset_id=DS, by=ADDER, handlings=None)
        await items.withdraw(CASE, ["i-gone"], by=ADDER, at=datetime.now(UTC))
        assert await waiting_count(dsn) == 2
        assert sorted(i.item_id for i in await items.resting_on(["e-1"])) == ["i-link", "i-live"]
        assert [i.item_id for i in await items.resting_on(["e-9"])] == ["i-link"]  # by its target end too
        assert await items.resting_on(["e-2"]) == []
        assert await items.resting_on([]) == []
    finally:
        await store.close()
        await items.close()
