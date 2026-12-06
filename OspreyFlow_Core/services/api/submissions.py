"""Submitted data's states (FS1; the owner's ruling R94 of 5 December 2026; the draft ADR-143
Amendment 10 and ADR-145 Amendment 23 in B3's `2026-12-05_b3-fs1-adr-draft-R94.md`, built to and not
landed until the owner says).

Each item an analyst submits (a board's item, relationship, new type or "same as") has one state:
*Added*, by its adder; *Verified*, by another person, with a comment; *Merged*, by a holder of
*Merge submitted data*, never the adder or the verifier. A rejection, by anyone but the adder, from
*Added* or *Verified*, returns the item to *Added* with its reason; every step stays in the item's
history. The two-person rule is the store's, per item, whatever the caller's rights: the Postgres
table holds it as checks too, so no caller can write an item verified or merged by its adder. A
state changes only from the state it was read in, so of two people acting at once one wins and the
other is refused (the same rule as `promotion_store.py`'s decisions).

The store keeps states and history only. Who may act on which case (rules 3 and 4) is the Conduit's
gate before it calls here: Load data's queue is the Conduit's, which reads each case of the caller's
own case list (`of_case`) and each item through the graph as the caller (`app.py`'s `_queued`).
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass, replace
from datetime import UTC, datetime
from typing import Literal, Protocol

import asyncpg

SubmissionStateName = Literal["added", "verified", "merged"]
SubmissionAction = Literal["added", "verified", "rejected", "merged"]
RefusalCode = Literal[
    "exists", "not_found", "own_item", "wrong_state", "words_required", "too_long"
]

#: A verifier's comment and a rejection's reason, at most (the draft Amendment 10, point 1).
COMMENT_MAX = 2000
#: Who a migrated item that was already promoted was merged by: the promotion that wrote it, before
#: R94 kept a merger.
MIGRATED = "migration"
#: Who an item the old promotion flow loaded is merged by: that promotion (the FS1 review, M2). Its
#: reviewer is the one in the item's history.
PROMOTED = "promotion"


@dataclass(frozen=True)
class Submission:
    item_id: str
    case_id: str
    dataset_id: str
    state: SubmissionStateName
    added_by: str
    added_at: datetime
    verified_by: str | None = None
    verified_at: datetime | None = None
    verified_comment: str | None = None
    merged_by: str | None = None
    merged_at: datetime | None = None
    #: The last rejection: who, when and why (every one is in the history).
    rejected_by: str | None = None
    rejected_at: datetime | None = None
    rejected_reason: str | None = None
    #: Made by FS1's migration: an item held before submitted data began (M2's switch reads it).
    migrated: bool = False
    #: R127 Q4's review, M1 (b): the node's pictures its verifier read at *Verify*, by item id,
    #: sorted; only these ride into its merge. Cleared with the verification.
    verified_pictures: tuple[str, ...] = ()


@dataclass(frozen=True)
class SubmissionEvent:
    item_id: str
    action: SubmissionAction
    by: str
    at: datetime
    words: str | None = None


#: The owner's Q2 (B3's R94 draft), ruled as R127 (6 December 2026): the old promotion flow no
#: longer takes an item drawn after submitted data began, which reaches a dataset by Verify and
#: Merge; what was in flight keeps it (an item the migration made, and a promotion already
#: recorded, which is decided as before: the switch is asked when a load is recorded). The one
#: switch; `promotable` is the one check that reads it (the FS1 review, M2).
NEW_ITEMS_MAY_BE_PROMOTED = False


def registers(kind: str) -> bool:
    """The owner's R127, Q4 (R94, "each with its artefact"): whether a board item of this kind is
    submitted data of its own. A picture is not: it goes with its drawn node, verified and merged
    with it, and makes no submission. Every other kind, those to come included, is its own."""
    return kind != "picture"


def promotable(held: Submission | None) -> bool:
    """Whether the old promotion flow may take this item: any item while the switch is open; with
    it closed, only one held before submitted data began (the migration's). An item with no
    submission is refused then too: it is not known to be older."""
    return NEW_ITEMS_MAY_BE_PROMOTED or (held is not None and held.migrated)


class SubmissionRefused(Exception):
    """A transition the rules refuse, said in words (`str(refusal)`), with a code for the Conduit to
    map."""

    def __init__(self, code: RefusalCode, words: str) -> None:
        super().__init__(words)
        self.code = code


def _words(text: str, *, required: str) -> str:
    cleaned = " ".join(text.split())
    if not cleaned:
        raise SubmissionRefused("words_required", required)
    if len(cleaned) > COMMENT_MAX:
        raise SubmissionRefused("too_long", f"Keep it to {COMMENT_MAX:,} characters or fewer.")
    return cleaned


def _not_found() -> SubmissionRefused:
    return SubmissionRefused("not_found", "There is no such submitted item.")


def _check_verify(held: Submission, by: str) -> None:
    if held.added_by == by:
        raise SubmissionRefused(
            "own_item", "You added this item, so another person must verify it."
        )
    if held.state != "added":
        raise SubmissionRefused("wrong_state", _not_waiting(held, "verified"))


def _check_reject(held: Submission, by: str) -> None:
    if held.added_by == by:
        raise SubmissionRefused(
            "own_item", "You added this item, so another person must decide whether to reject it."
        )
    if held.state == "merged":
        raise SubmissionRefused(
            "wrong_state", "This item has been merged, so it can no longer be rejected."
        )


def _check_merge(held: Submission, by: str) -> None:
    if held.added_by == by:
        raise SubmissionRefused("own_item", "You added this item, so another person must merge it.")
    if held.verified_by == by:
        raise SubmissionRefused(
            "own_item", "You verified this item, so a third person must merge it."
        )
    if held.state != "verified":
        raise SubmissionRefused("wrong_state", _not_waiting(held, "merged"))


def _not_waiting(held: Submission, to: str) -> str:
    if held.state == "merged":
        return "This item has already been merged."
    if to == "merged":
        return "Only a verified item can be merged. This one is waiting to be verified."
    return "This item is not waiting to be verified. Someone may have acted on it already."


class SubmissionStore(Protocol):
    async def add(self, item_id: str, *, case_id: str, dataset_id: str, by: str) -> Submission: ...
    async def get(self, item_id: str) -> Submission | None: ...
    async def verify(
        self, item_id: str, *, by: str, comment: str, pictures: Sequence[str] = ()
    ) -> Submission: ...
    async def reject(self, item_id: str, *, by: str, reason: str) -> Submission: ...
    async def merge(self, item_id: str, *, by: str) -> Submission: ...
    async def promoted(self, item_ids: Sequence[str], *, by: str, promotion_id: str) -> int: ...
    async def sent_back(self, item_id: str, *, by: str, words: str) -> bool: ...
    async def of_case(self, case_id: str) -> list[Submission]: ...
    async def history(self, item_id: str) -> list[SubmissionEvent]: ...


class InMemorySubmissionStore:
    """The contract's in-memory store: no await between a read and its write, so a transition is
    atomic in one event loop."""

    def __init__(self) -> None:
        self.items: dict[str, Submission] = {}
        self.events: list[SubmissionEvent] = []

    def _held(self, item_id: str) -> Submission:
        held = self.items.get(item_id)
        if held is None:
            raise _not_found()
        return held

    def _record(
        self,
        item_id: str,
        action: SubmissionAction,
        by: str,
        at: datetime,
        words: str | None = None,
    ) -> None:
        self.events.append(
            SubmissionEvent(item_id=item_id, action=action, by=by, at=at, words=words)
        )

    async def add(self, item_id: str, *, case_id: str, dataset_id: str, by: str) -> Submission:
        if item_id in self.items:
            raise SubmissionRefused("exists", "This item has already been added.")
        now = datetime.now(UTC)
        made = Submission(
            item_id=item_id,
            case_id=case_id,
            dataset_id=dataset_id,
            state="added",
            added_by=by,
            added_at=now,
        )
        self.items[item_id] = made
        self._record(item_id, "added", by, now)
        return made

    async def get(self, item_id: str) -> Submission | None:
        return self.items.get(item_id)

    async def verify(
        self, item_id: str, *, by: str, comment: str, pictures: Sequence[str] = ()
    ) -> Submission:
        held = self._held(item_id)
        _check_verify(held, by)
        words = _words(comment, required="Say why the item is right: a comment is required.")
        now = datetime.now(UTC)
        done = replace(
            held,
            state="verified",
            verified_by=by,
            verified_at=now,
            verified_comment=words,
            verified_pictures=tuple(sorted(set(pictures))),
        )
        self.items[item_id] = done
        self._record(item_id, "verified", by, now, words)
        return done

    async def reject(self, item_id: str, *, by: str, reason: str) -> Submission:
        held = self._held(item_id)
        _check_reject(held, by)
        words = _words(reason, required="Say why the item is rejected: a reason is required.")
        now = datetime.now(UTC)
        done = replace(
            held,
            state="added",
            verified_by=None,
            verified_at=None,
            verified_comment=None,
            verified_pictures=(),
            rejected_by=by,
            rejected_at=now,
            rejected_reason=words,
        )
        self.items[item_id] = done
        self._record(item_id, "rejected", by, now, words)
        return done

    async def merge(self, item_id: str, *, by: str) -> Submission:
        held = self._held(item_id)
        _check_merge(held, by)
        now = datetime.now(UTC)
        done = replace(held, state="merged", merged_by=by, merged_at=now)
        self.items[item_id] = done
        self._record(item_id, "merged", by, now)
        return done

    async def sent_back(self, item_id: str, *, by: str, words: str) -> bool:
        """An edit by its adder that a verification landed under (the FS1 recheck, S-B): a
        *Verified* item goes back to *Added*, its verification cleared, said in its history as a
        rejection by the adder with `words`. Anything else is left as it is. Whether it moved."""
        held = self.items.get(item_id)
        if held is None or held.state != "verified":
            return False
        now = datetime.now(UTC)
        self.items[item_id] = replace(
            held,
            state="added",
            verified_by=None,
            verified_at=None,
            verified_comment=None,
            verified_pictures=(),
        )
        self._record(item_id, "rejected", by, now, words)
        return True

    async def promoted(self, item_ids: Sequence[str], *, by: str, promotion_id: str) -> int:
        """The old flow's load (`promotions.py`): each item it wrote, not merged yet, is *Merged* by
        the promotion, so it leaves the merge queue; the reviewer is in its history. Returns how
        many moved."""
        now, moved = datetime.now(UTC), 0
        for item_id in dict.fromkeys(item_ids):
            held = self.items.get(item_id)
            if held is None or held.state == "merged":
                continue
            self.items[item_id] = replace(held, state="merged", merged_by=PROMOTED, merged_at=now)
            self._record(item_id, "merged", by, now, f"Loaded by promotion {promotion_id}")
            moved += 1
        return moved

    async def of_case(self, case_id: str) -> list[Submission]:
        return sorted(
            (s for s in self.items.values() if s.case_id == case_id),
            key=lambda s: (s.added_at, s.item_id),
        )

    async def history(self, item_id: str) -> list[SubmissionEvent]:
        return [e for e in self.events if e.item_id == item_id]


_BOOTSTRAP_SQL = f"""
CREATE TABLE IF NOT EXISTS submission_states (
    item_id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL,
    dataset_id TEXT NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('added', 'verified', 'merged')),
    added_by TEXT NOT NULL,
    added_at TIMESTAMPTZ NOT NULL,
    verified_by TEXT,
    verified_at TIMESTAMPTZ,
    verified_comment TEXT CHECK (char_length(verified_comment) <= {COMMENT_MAX}),
    merged_by TEXT,
    merged_at TIMESTAMPTZ,
    rejected_by TEXT,
    rejected_at TIMESTAMPTZ,
    rejected_reason TEXT CHECK (char_length(rejected_reason) <= {COMMENT_MAX}),
    migrated BOOLEAN NOT NULL DEFAULT false,
    verified_pictures TEXT[] NOT NULL DEFAULT '{{}}',
    -- R94's two-person rule, held by the table whatever writes to it.
    CONSTRAINT submission_verified_by_another CHECK (
        state <> 'verified'
        OR (verified_by IS NOT NULL AND verified_by <> added_by AND verified_comment IS NOT NULL)
    ),
    CONSTRAINT submission_merged_by_a_third CHECK (
        state <> 'merged'
        OR (merged_by IS NOT NULL AND merged_by <> added_by
            AND merged_by IS DISTINCT FROM verified_by)
    )
);
-- A table made before M2's switch (the FS1 review) gains its column; a row it holds is not the
-- migration's, which is the safe reading with the switch closed.
ALTER TABLE submission_states ADD COLUMN IF NOT EXISTS migrated BOOLEAN NOT NULL DEFAULT false;
-- R127 Q4's review, M1 (b): a table made before it gains the pictures its verifications read.
ALTER TABLE submission_states
    ADD COLUMN IF NOT EXISTS verified_pictures TEXT[] NOT NULL DEFAULT '{{}}';
CREATE INDEX IF NOT EXISTS submission_states_by_case ON submission_states (case_id);
CREATE INDEX IF NOT EXISTS submission_states_queue ON submission_states (dataset_id)
    WHERE state = 'verified';
CREATE TABLE IF NOT EXISTS submission_events (
    id BIGSERIAL PRIMARY KEY,
    item_id TEXT NOT NULL REFERENCES submission_states (item_id),
    action TEXT NOT NULL CHECK (action IN ('added', 'verified', 'rejected', 'merged')),
    by_account TEXT NOT NULL,
    at TIMESTAMPTZ NOT NULL,
    words TEXT
);
CREATE INDEX IF NOT EXISTS submission_events_by_item ON submission_events (item_id, id);
"""

#: FS1's migration: each board item a deployment already holds, not withdrawn, becomes a submission
#: once: one promoted *Merged* (by the promotion that wrote it, `MIGRATED`), the rest *Added* by
#: their author. Run at every start under the lock; an item already held is left alone (`ON CONFLICT
#: DO NOTHING`), so a second start migrates nothing twice. `$1` is whether this is the first start:
#: only then are the items marked `migrated` (held before submitted data began).
_MIGRATE_BOARD_ITEMS_SQL = f"""
WITH made AS (
    INSERT INTO submission_states
        (item_id, case_id, dataset_id, state, added_by, added_at, merged_by, merged_at, migrated)
    SELECT item_id, case_id, dataset_id,
           CASE WHEN promoted_at IS NULL THEN 'added' ELSE 'merged' END,
           author, created_at,
           CASE WHEN promoted_at IS NULL THEN NULL ELSE '{MIGRATED}' END,
           promoted_at, $1::boolean
    FROM board_items
    WHERE withdrawn_at IS NULL
    ON CONFLICT (item_id) DO NOTHING
    RETURNING item_id, state, added_by, added_at, merged_by, merged_at
)
INSERT INTO submission_events (item_id, action, by_account, at)
SELECT item_id, 'added', added_by, added_at FROM made
UNION ALL
SELECT item_id, 'merged', merged_by, merged_at FROM made WHERE state = 'merged'
"""

#: R127 Q4: a picture makes no submission (`registers`). Run after the migration at every start,
#: under the same lock, this is the one place that rule is held for the table: it removes the rows
#: FS1 made for pictures before Q4, and any the migration just made, their events first.
_DROP_PICTURE_SUBMISSIONS_SQL = """
DELETE FROM submission_events
    WHERE item_id IN (SELECT item_id FROM board_items WHERE kind = 'picture');
DELETE FROM submission_states
    WHERE item_id IN (SELECT item_id FROM board_items WHERE kind = 'picture');
"""

_COLUMNS = (
    "item_id, case_id, dataset_id, state, added_by, added_at, "
    "verified_by, verified_at, verified_comment, "
    "merged_by, merged_at, rejected_by, rejected_at, rejected_reason, migrated, "
    "verified_pictures"
)


def _row(record: asyncpg.Record) -> Submission:
    held = dict(record)
    held["verified_pictures"] = tuple(held.get("verified_pictures") or ())
    return Submission(**held)


class PostgresSubmissionStore:
    def __init__(self, pool: asyncpg.Pool) -> None:
        self._pool = pool

    @classmethod
    async def connect(cls, dsn: str) -> PostgresSubmissionStore:
        pool = await asyncpg.create_pool(dsn=dsn, min_size=1, max_size=4)
        async with pool.acquire() as conn, conn.transaction():
            await conn.execute("SELECT pg_advisory_xact_lock(94094)")
            # The start that makes the table is when submitted data begins: only its migration's
            # items were held before it (`migrated`, which the owner's Q2 switch reads). A later
            # start's migration gives an item whose submission write failed an ordinary *Added*
            # row (the FS1 recheck, S-D).
            first = await conn.fetchval("SELECT to_regclass('submission_states')") is None
            await conn.execute(_BOOTSTRAP_SQL)
            if await conn.fetchval("SELECT to_regclass('board_items')") is not None:
                await conn.execute(_MIGRATE_BOARD_ITEMS_SQL, first)
                await conn.execute(_DROP_PICTURE_SUBMISSIONS_SQL)
        return cls(pool)

    async def close(self) -> None:
        await self._pool.close()

    async def _held(self, conn: asyncpg.Connection, item_id: str) -> Submission:
        record = await conn.fetchrow(
            f"SELECT {_COLUMNS} FROM submission_states WHERE item_id = $1",  # noqa: S608
            item_id,
        )
        if record is None:
            raise _not_found()
        return _row(record)

    async def add(self, item_id: str, *, case_id: str, dataset_id: str, by: str) -> Submission:
        now = datetime.now(UTC)
        async with self._pool.acquire() as conn, conn.transaction():
            record = await conn.fetchrow(
                "INSERT INTO submission_states "
                "(item_id, case_id, dataset_id, state, added_by, added_at) "
                "VALUES ($1, $2, $3, 'added', $4, $5) ON CONFLICT (item_id) DO NOTHING "
                f"RETURNING {_COLUMNS}",  # noqa: S608
                item_id,
                case_id,
                dataset_id,
                by,
                now,
            )
            if record is None:
                raise SubmissionRefused("exists", "This item has already been added.")
            await self._record(conn, item_id, "added", by, now)
        return _row(record)

    async def get(self, item_id: str) -> Submission | None:
        async with self._pool.acquire() as conn:
            record = await conn.fetchrow(
                f"SELECT {_COLUMNS} FROM submission_states WHERE item_id = $1",  # noqa: S608
                item_id,
            )
        return None if record is None else _row(record)

    async def _record(
        self,
        conn: asyncpg.Connection,
        item_id: str,
        action: SubmissionAction,
        by: str,
        at: datetime,
        words: str | None = None,
    ) -> None:
        await conn.execute(
            "INSERT INTO submission_events (item_id, action, by_account, at, words) "
            "VALUES ($1, $2, $3, $4, $5)",
            item_id,
            action,
            by,
            at,
            words,
        )

    async def _move(
        self,
        item_id: str,
        by: str,
        check: object,
        expected: Sequence[str],
        sets: str,
        args: Sequence[object],
        action: SubmissionAction,
        words: str | None,
    ) -> Submission:
        """Read, check, then write only from what was read: the state, and the verification and
        rejection it held (the FS1 review, S2: a state that went away and came back by another
        person's acts is not the one read). A write that finds the item moved meanwhile reads it
        again and is refused as the new state says. Should the table's own checks refuse what the
        store's let through, that is a refusal in words too, never a database error."""
        now = datetime.now(UTC)
        n = 4 + len(args)
        async with self._pool.acquire() as conn, conn.transaction():
            held = await self._held(conn, item_id)
            check(held, by)  # type: ignore[operator]
            try:
                record = await conn.fetchrow(
                    f"UPDATE submission_states SET {sets} "  # noqa: S608
                    f"WHERE item_id = $1 AND state = $2 "
                    f"AND verified_at IS NOT DISTINCT FROM ${n + 1} "
                    f"AND rejected_at IS NOT DISTINCT FROM ${n + 2} RETURNING {_COLUMNS}",
                    item_id,
                    held.state,
                    by,
                    now,
                    *args,
                    held.verified_at,
                    held.rejected_at,
                )
            except asyncpg.CheckViolationError as refused:
                raise SubmissionRefused(
                    "wrong_state", "This item has changed since you read it. Read it again."
                ) from refused
            if record is None:
                moved = await self._held(conn, item_id)
                check(moved, by)  # type: ignore[operator]
                raise SubmissionRefused(
                    "wrong_state",
                    _not_waiting(moved, "merged" if action == "merged" else "verified"),
                )
            if held.state not in expected:  # pragma: no cover - the check refuses first
                raise SubmissionRefused("wrong_state", _not_waiting(held, action))
            await self._record(conn, item_id, action, by, now, words)
        return _row(record)

    async def verify(
        self, item_id: str, *, by: str, comment: str, pictures: Sequence[str] = ()
    ) -> Submission:
        words = _words(comment, required="Say why the item is right: a comment is required.")
        return await self._move(
            item_id,
            by,
            _check_verify,
            ("added",),
            "state = 'verified', verified_by = $3, verified_at = $4, verified_comment = $5, "
            "verified_pictures = $6",
            (words, sorted(set(pictures))),
            "verified",
            words,
        )

    async def reject(self, item_id: str, *, by: str, reason: str) -> Submission:
        words = _words(reason, required="Say why the item is rejected: a reason is required.")
        return await self._move(
            item_id,
            by,
            _check_reject,
            ("added", "verified"),
            "state = 'added', verified_by = NULL, verified_at = NULL, verified_comment = NULL, "
            "verified_pictures = '{}', rejected_by = $3, rejected_at = $4, rejected_reason = $5",
            (words,),
            "rejected",
            words,
        )

    async def merge(self, item_id: str, *, by: str) -> Submission:
        return await self._move(
            item_id,
            by,
            _check_merge,
            ("verified",),
            "state = 'merged', merged_by = $3, merged_at = $4",
            (),
            "merged",
            None,
        )

    async def sent_back(self, item_id: str, *, by: str, words: str) -> bool:
        """As the in-memory store's, in one transaction."""
        now = datetime.now(UTC)
        async with self._pool.acquire() as conn, conn.transaction():
            moved = await conn.fetchval(
                "UPDATE submission_states SET state = 'added', verified_by = NULL, "
                "verified_at = NULL, verified_comment = NULL, verified_pictures = '{}' "
                "WHERE item_id = $1 AND state = 'verified' RETURNING item_id",
                item_id,
            )
            if moved is None:
                return False
            await self._record(conn, item_id, "rejected", by, now, words)
        return True

    async def promoted(self, item_ids: Sequence[str], *, by: str, promotion_id: str) -> int:
        """As the in-memory store's, in one transaction."""
        now = datetime.now(UTC)
        async with self._pool.acquire() as conn, conn.transaction():
            rows = await conn.fetch(
                "UPDATE submission_states SET state = 'merged', merged_by = $2, merged_at = $3 "
                "WHERE item_id = ANY($1::text[]) AND state <> 'merged' RETURNING item_id",
                list(dict.fromkeys(item_ids)),
                PROMOTED,
                now,
            )
            for row in rows:
                await self._record(
                    conn, row["item_id"], "merged", by, now, f"Loaded by promotion {promotion_id}"
                )
        return len(rows)

    async def of_case(self, case_id: str) -> list[Submission]:
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                f"SELECT {_COLUMNS} FROM submission_states "  # noqa: S608
                "WHERE case_id = $1 ORDER BY added_at, item_id",
                case_id,
            )
        return [_row(r) for r in rows]

    async def history(self, item_id: str) -> list[SubmissionEvent]:
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT item_id, action, by_account AS by, at, words FROM submission_events "
                "WHERE item_id = $1 ORDER BY id",
                item_id,
            )
        return [SubmissionEvent(**dict(r)) for r in rows]
