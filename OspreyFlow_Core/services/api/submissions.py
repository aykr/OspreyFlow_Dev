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

Rule 3 (review3's M1, the conductor's word of 6 December 2026, 22:13): which submissions a reader
gets is decided in this store's query, as the reader. Each row keeps its element's handlings as its
adder wrote them (`add`), refreshed when the element is edited (`set_handlings`); `get` and
`of_case` take the reader and the scheme and filter with `viewable_handlings_sql` in their `WHERE`,
so a submission the reader may not view is never handed to the Conduit, and a hidden one is answered
exactly as a missing one. A row whose handlings are not known yet (one made before this, until the
start-up fill reads its element: `submission_handlings.py`) is viewable by no one: fail closed. The
graph read as the reader stays the second line (`boards.readable_content`): it catches an element
reclassified since, and the case's datasets. `state_of` is the store's own unscoped read, for the
board's and the promotions' write-side checks alone: never passed to a reader.

Who may act on which case (rule 4's routes) is the Conduit's gate before it calls here.
"""

from __future__ import annotations

import json
from collections.abc import Sequence
from dataclasses import dataclass, replace
from datetime import UTC, datetime
from typing import Literal, Protocol

import asyncpg

from ontology.errors import HandlingSchemeError
from ontology.handling import HandlingScheme, principal_may_view
from schemas.domain import Handling, Principal

from .handling_sql import viewable_handlings_sql

SubmissionStateName = Literal["added", "verified", "merged"]
#: `merge_given_back`: a merge's claim given back because its load failed (FC11).
SubmissionAction = Literal["added", "verified", "rejected", "merged", "merge_given_back"]
#: What a submission's id names (B6's FC8 part 2 question, B3's answer (a), 6 December 2026): a
#: graph element drawn on a board, or a case's link type proposal (`LinkTypeService`). Both are
#: filtered in the store's query by the handlings they rest on (a proposal resting on nothing gives
#: `[]`); the kind says which second line the Conduit reads as the reader: the graph, or the
#: proposal service.
SubmissionKind = Literal["element", "type_proposal"]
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
    kind: SubmissionKind = "element"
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


def handlings_visible(
    handlings: Sequence[Handling] | None, reader: Principal, scheme: HandlingScheme
) -> bool:
    """The Python rule the store's query is held to (`packs.item_visible`'s): the reader may view
    every handling the element rests on; a handling the scheme does not know is not viewable, and
    handlings not known yet (`None`) are viewable by no one (fail closed)."""
    if handlings is None:
        return False
    try:
        return all(principal_may_view(h, reader, scheme) for h in handlings)
    except HandlingSchemeError:
        return False


class SubmissionStore(Protocol):
    async def add(
        self,
        item_id: str,
        *,
        case_id: str,
        dataset_id: str,
        by: str,
        handlings: Sequence[Handling] | None,
        kind: SubmissionKind = "element",
    ) -> Submission: ...
    async def get(
        self, item_id: str, reader: Principal, scheme: HandlingScheme
    ) -> Submission | None: ...
    async def state_of(self, item_id: str) -> Submission | None: ...
    async def set_handlings(self, item_id: str, handlings: Sequence[Handling]) -> None: ...
    async def unfilled(self) -> list[tuple[str, str]]: ...
    async def fill_handlings(self, item_id: str, handlings: Sequence[Handling]) -> bool: ...
    async def handlings_of(self, item_id: str) -> list[Handling] | None: ...
    async def element_handlings(self) -> list[tuple[str, str, list[Handling] | None]]: ...
    async def replace_handlings(
        self, item_id: str, expected: Sequence[Handling], handlings: Sequence[Handling]
    ) -> bool: ...
    async def verify(
        self, item_id: str, *, by: str, comment: str, pictures: Sequence[str] = ()
    ) -> Submission: ...
    async def reject(self, item_id: str, *, by: str, reason: str) -> Submission: ...
    async def merge(self, item_id: str, *, by: str) -> Submission: ...
    async def merge_given_back(self, item_id: str, *, by: str, words: str) -> bool: ...
    async def promoted(self, item_ids: Sequence[str], *, by: str, promotion_id: str) -> int: ...
    async def sent_back(self, item_id: str, *, by: str, words: str) -> bool: ...
    async def of_case(
        self,
        case_id: str,
        reader: Principal,
        scheme: HandlingScheme,
        *,
        state: SubmissionStateName | None = None,
    ) -> list[Submission]: ...
    async def history(self, item_id: str) -> list[SubmissionEvent]: ...
    async def take_back_type_proposal(self, item_id: str, *, case_id: str) -> bool: ...


class InMemorySubmissionStore:
    """The contract's in-memory store: no await between a read and its write, so a transition is
    atomic in one event loop."""

    def __init__(self) -> None:
        self.items: dict[str, Submission] = {}
        self.events: list[SubmissionEvent] = []
        #: Each item's element's handlings; absent is not known yet (fail closed).
        self.handlings: dict[str, list[Handling]] = {}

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

    async def add(
        self,
        item_id: str,
        *,
        case_id: str,
        dataset_id: str,
        by: str,
        handlings: Sequence[Handling] | None,
        kind: SubmissionKind = "element",
    ) -> Submission:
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
            kind=kind,
        )
        self.items[item_id] = made
        if handlings is not None:  # `None` is not known yet: viewable by no one
            self.handlings[item_id] = list(handlings)
        self._record(item_id, "added", by, now)
        return made

    async def get(
        self, item_id: str, reader: Principal, scheme: HandlingScheme
    ) -> Submission | None:
        held = self.items.get(item_id)
        if held is None or not handlings_visible(self.handlings.get(item_id), reader, scheme):
            return None
        return held

    async def state_of(self, item_id: str) -> Submission | None:
        """The store's own unscoped read, for write-side checks alone: never passed to a reader."""
        return self.items.get(item_id)

    async def set_handlings(self, item_id: str, handlings: Sequence[Handling]) -> None:
        """The element was edited: its handlings as now written."""
        if item_id in self.items:
            self.handlings[item_id] = list(handlings)

    async def unfilled(self) -> list[tuple[str, str]]:
        """The elements whose handlings are not known yet, `(item_id, case_id)`, for the start-up
        fill (which reads the graph, so a type proposal is never among them)."""
        return sorted(
            (i, s.case_id)
            for i, s in self.items.items()
            if i not in self.handlings and s.kind == "element"
        )

    async def fill_handlings(self, item_id: str, handlings: Sequence[Handling]) -> bool:
        """The start-up fill: an item's handlings, only where not known yet. Whether it wrote."""
        if item_id not in self.items or item_id in self.handlings:
            return False
        self.handlings[item_id] = list(handlings)
        return True

    async def handlings_of(self, item_id: str) -> list[Handling] | None:
        """The row's handlings, unscoped: for the board's refresh and the sync alone, never passed
        to a reader. `None` for an item not held, or one whose handlings are not known yet."""
        held = self.handlings.get(item_id)
        return None if held is None else list(held)

    async def element_handlings(self) -> list[tuple[str, str, list[Handling] | None]]:
        """Each element's row, `(item_id, case_id, handlings or None)`, for the start-up sync."""
        return sorted(
            (i, s.case_id, None if i not in self.handlings else list(self.handlings[i]))
            for i, s in self.items.items()
            if s.kind == "element"
        )

    async def replace_handlings(
        self, item_id: str, expected: Sequence[Handling], handlings: Sequence[Handling]
    ) -> bool:
        """The row's handlings replaced, only while it still holds `expected` (what its writer
        read), so a change made since is never written over. Whether it wrote."""
        if self.handlings.get(item_id) != list(expected):
            return False
        self.handlings[item_id] = list(handlings)
        return True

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

    async def merge_given_back(self, item_id: str, *, by: str, words: str) -> bool:
        """FC11: a merge claims each item (`merge`) before its load commits; a load that fails gives
        each claim back, *Verified* again with its verification kept, said in its history. Only a
        claim `by` made: never another merger's, a promotion's, or an item not merged. Whether it
        moved."""
        held = self.items.get(item_id)
        if held is None or held.state != "merged" or held.merged_by != by:
            return False
        now = datetime.now(UTC)
        self.items[item_id] = replace(held, state="verified", merged_by=None, merged_at=None)
        self._record(item_id, "merge_given_back", by, now, words)
        return True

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

    async def of_case(
        self,
        case_id: str,
        reader: Principal,
        scheme: HandlingScheme,
        *,
        state: SubmissionStateName | None = None,
    ) -> list[Submission]:
        return sorted(
            (
                s
                for s in self.items.values()
                if s.case_id == case_id
                and (state is None or s.state == state)
                and handlings_visible(self.handlings.get(s.item_id), reader, scheme)
            ),
            key=lambda s: (s.added_at, s.item_id),
        )

    async def history(self, item_id: str) -> list[SubmissionEvent]:
        return [e for e in self.events if e.item_id == item_id]

    async def take_back_type_proposal(self, item_id: str, *, case_id: str) -> bool:
        """C-0503 (review2's M1): a `type_proposal` row taken back, its history
        with it, when the board's new type it rests on was not drawn. Only that kind, only while
        *Added*, and only named with its own case: another case's row, a verified one or an
        element's is refused and kept. Called by `draw_link`'s undo alone. Whether a row went."""
        held = self.items.get(item_id)
        if (
            held is None
            or held.kind != "type_proposal"
            or held.state != "added"
            or held.case_id != case_id
        ):
            return False
        del self.items[item_id]
        self.handlings.pop(item_id, None)
        self.events = [e for e in self.events if e.item_id != item_id]
        return True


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
    -- The element's handlings as its adder wrote them (rule 3: the reader's filter is this
    -- table's query). NULL is not known yet, viewable by no one.
    handlings JSONB,
    kind TEXT NOT NULL DEFAULT 'element' CHECK (kind IN ('element', 'type_proposal')),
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
-- A table made before the reader's filter moved into the query (review3's M1) gains its column; a
-- row it holds is not known (NULL, viewable by no one) until the start-up fill reads its element.
ALTER TABLE submission_states ADD COLUMN IF NOT EXISTS handlings JSONB;
ALTER TABLE submission_states ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'element'
    CHECK (kind IN ('element', 'type_proposal'));
-- R127 Q4's review, M1 (b): a table made before it gains the pictures its verifications read.
ALTER TABLE submission_states
    ADD COLUMN IF NOT EXISTS verified_pictures TEXT[] NOT NULL DEFAULT '{{}}';
CREATE INDEX IF NOT EXISTS submission_states_by_case ON submission_states (case_id);
CREATE INDEX IF NOT EXISTS submission_states_queue ON submission_states (dataset_id)
    WHERE state = 'verified';
CREATE TABLE IF NOT EXISTS submission_events (
    id BIGSERIAL PRIMARY KEY,
    item_id TEXT NOT NULL REFERENCES submission_states (item_id),
    action TEXT NOT NULL CHECK (
        action IN ('added', 'verified', 'rejected', 'merged', 'merge_given_back')
    ),
    by_account TEXT NOT NULL,
    at TIMESTAMPTZ NOT NULL,
    words TEXT
);
-- FC11: a table made before the merge gains its one new action, a claim given back; once, where
-- the check lacks it (review3's S2: widening locks the table and re-checks every row), as the
-- promotions table's own check is widened.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid
        WHERE t.relname = 'submission_events' AND t.relnamespace = current_schema()::regnamespace
        AND c.contype = 'c' AND pg_get_constraintdef(c.oid) LIKE '%merge_given_back%'
    ) THEN
        ALTER TABLE submission_events DROP CONSTRAINT IF EXISTS submission_events_action_check;
        ALTER TABLE submission_events ADD CONSTRAINT submission_events_action_check
            CHECK (action IN ('added', 'verified', 'rejected', 'merged', 'merge_given_back'));
    END IF;
END $$;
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
    "merged_by, merged_at, rejected_by, rejected_at, rejected_reason, migrated, kind, "
    "verified_pictures"
)


def _row(record: asyncpg.Record) -> Submission:
    held = dict(record)
    held["verified_pictures"] = tuple(held.get("verified_pictures") or ())
    return Submission(**held)


def _handlings_json(handlings: Sequence[Handling]) -> str:
    return json.dumps([h.model_dump(mode="json") for h in handlings])


def _handlings_from(held: str | list[object]) -> list[Handling]:
    raw = json.loads(held) if isinstance(held, str) else held
    return [Handling.model_validate(h) for h in raw]


def _viewable(reader: Principal, scheme: HandlingScheme, position: int) -> tuple[str, list[object]]:
    """The reader's filter for this table's `WHERE`: handlings known, and every one viewable."""
    sql, params = viewable_handlings_sql("handlings", reader, scheme, position)
    return f"handlings IS NOT NULL AND {sql}", params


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

    async def add(
        self,
        item_id: str,
        *,
        case_id: str,
        dataset_id: str,
        by: str,
        handlings: Sequence[Handling] | None,
        kind: SubmissionKind = "element",
    ) -> Submission:
        now = datetime.now(UTC)
        async with self._pool.acquire() as conn, conn.transaction():
            record = await conn.fetchrow(
                "INSERT INTO submission_states "
                "(item_id, case_id, dataset_id, state, added_by, added_at, handlings, kind) "
                "VALUES ($1, $2, $3, 'added', $4, $5, $6::jsonb, $7) "
                "ON CONFLICT (item_id) DO NOTHING "
                f"RETURNING {_COLUMNS}",  # noqa: S608
                item_id,
                case_id,
                dataset_id,
                by,
                now,
                None if handlings is None else _handlings_json(handlings),
                kind,
            )
            if record is None:
                raise SubmissionRefused("exists", "This item has already been added.")
            await self._record(conn, item_id, "added", by, now)
        return _row(record)

    async def get(
        self, item_id: str, reader: Principal, scheme: HandlingScheme
    ) -> Submission | None:
        viewable, params = _viewable(reader, scheme, 2)
        async with self._pool.acquire() as conn:
            record = await conn.fetchrow(
                f"SELECT {_COLUMNS} FROM submission_states "  # noqa: S608
                f"WHERE item_id = $1 AND {viewable}",
                item_id,
                *params,
            )
        return None if record is None else _row(record)

    async def state_of(self, item_id: str) -> Submission | None:
        """The store's own unscoped read, for write-side checks alone: never passed to a reader."""
        async with self._pool.acquire() as conn:
            record = await conn.fetchrow(
                f"SELECT {_COLUMNS} FROM submission_states WHERE item_id = $1",  # noqa: S608
                item_id,
            )
        return None if record is None else _row(record)

    async def set_handlings(self, item_id: str, handlings: Sequence[Handling]) -> None:
        async with self._pool.acquire() as conn:
            await conn.execute(
                "UPDATE submission_states SET handlings = $2::jsonb WHERE item_id = $1",
                item_id,
                _handlings_json(handlings),
            )

    async def unfilled(self) -> list[tuple[str, str]]:
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT item_id, case_id FROM submission_states "
                "WHERE handlings IS NULL AND kind = 'element' ORDER BY item_id"
            )
        return [(r["item_id"], r["case_id"]) for r in rows]

    async def fill_handlings(self, item_id: str, handlings: Sequence[Handling]) -> bool:
        async with self._pool.acquire() as conn:
            done = await conn.fetchval(
                "UPDATE submission_states SET handlings = $2::jsonb "
                "WHERE item_id = $1 AND handlings IS NULL RETURNING item_id",
                item_id,
                _handlings_json(handlings),
            )
        return done is not None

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

    async def merge_given_back(self, item_id: str, *, by: str, words: str) -> bool:
        """As the in-memory store's, in one transaction: only from *Merged* by `by`."""
        now = datetime.now(UTC)
        async with self._pool.acquire() as conn, conn.transaction():
            moved = await conn.fetchval(
                "UPDATE submission_states SET state = 'verified', merged_by = NULL, "
                "merged_at = NULL WHERE item_id = $1 AND state = 'merged' AND merged_by = $2 "
                "RETURNING item_id",
                item_id,
                by,
            )
            if moved is None:
                return False
            await self._record(conn, item_id, "merge_given_back", by, now, words)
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

    async def handlings_of(self, item_id: str) -> list[Handling] | None:
        async with self._pool.acquire() as conn:
            held = await conn.fetchval(
                "SELECT handlings FROM submission_states WHERE item_id = $1", item_id
            )
        return None if held is None else _handlings_from(held)

    async def element_handlings(self) -> list[tuple[str, str, list[Handling] | None]]:
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT item_id, case_id, handlings FROM submission_states "
                "WHERE kind = 'element' ORDER BY item_id"
            )
        return [
            (
                r["item_id"],
                r["case_id"],
                None if r["handlings"] is None else _handlings_from(r["handlings"]),
            )
            for r in rows
        ]

    async def replace_handlings(
        self, item_id: str, expected: Sequence[Handling], handlings: Sequence[Handling]
    ) -> bool:
        async with self._pool.acquire() as conn:
            done = await conn.fetchval(
                "UPDATE submission_states SET handlings = $2::jsonb "
                "WHERE item_id = $1 AND handlings = $3::jsonb RETURNING item_id",
                item_id,
                _handlings_json(handlings),
                _handlings_json(expected),
            )
        return done is not None

    async def of_case(
        self,
        case_id: str,
        reader: Principal,
        scheme: HandlingScheme,
        *,
        state: SubmissionStateName | None = None,
    ) -> list[Submission]:
        """The case's submissions the reader may view, decided in this query (rule 3); with
        `state`, those in it alone (the merger's queue: `verified`), in the same query."""
        viewable, params = _viewable(reader, scheme, 3)
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                f"SELECT {_COLUMNS} FROM submission_states "  # noqa: S608
                f"WHERE case_id = $1 AND ($2::text IS NULL OR state = $2) AND {viewable} "
                "ORDER BY added_at, item_id",
                case_id,
                state,
                *params,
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

    async def take_back_type_proposal(self, item_id: str, *, case_id: str) -> bool:
        """C-0503 (review2's M1): a `type_proposal` row taken back, its history
        with it, when the board's new type it rests on was not drawn. Only that kind, only while
        *Added*, and only named with its own case: another case's row, a verified one or an
        element's is refused and kept. Called by `draw_link`'s undo alone. Whether a row went."""
        async with self._pool.acquire() as conn, conn.transaction():
            # The row is held first, as the take-back may have it; its events go before it, since
            # they refer to it (the table's foreign key refuses the other order).
            held = await conn.fetchval(
                "SELECT item_id FROM submission_states WHERE item_id = $1 AND case_id = $2 "
                "AND kind = 'type_proposal' AND state = 'added' FOR UPDATE",
                item_id,
                case_id,
            )
            if held is None:
                return False
            await conn.execute("DELETE FROM submission_events WHERE item_id = $1", item_id)
            await conn.execute("DELETE FROM submission_states WHERE item_id = $1", item_id)
        return True
