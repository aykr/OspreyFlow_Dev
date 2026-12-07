"""The promotion record and the layer-merge read grant (ADR-143 decisions 8 and 10; Amendment 2
decision 1; ADR-145 Amendment 4 decision 11; L3.4).

**One row per promotion**, the promotion's own load ledger: its `load_id`, trigger
(`analyst_promotion` from a board, `layer_merge` for a removed case's layer), the case and board it
came from, the dataset it goes into and the layer it comes from, who proposed it and when, its
status and review, the element ids it carries (a revert needs nothing else), the board items those
are, the highest marking among its items and the dataset's unit. What an item *is* stays on the
element, read through the reader's own principal (rule 3). One thing more is held: what it left out
and why, with each item's label as the proposer saw it on the sheet, given back to the proposer
alone (`Promotions.view`), never to a reviewer or the Studio's list.

**Statuses.** `awaiting_review` (the dataset's policy asks for a second person), `committed` (the
load written), `rejected` (with a reason), `reverted` (by the operator command). A decision is
written only from the status it was read with, so of two reviewers at once one wins and the other is
told (`decide` returns `False`).

**The merge read grant** (Amendment 2 decision 1): opening *Merge into the dataset* for a removed
case's layer records a grant to that Author for that layer; the merge reads the layer only through
an open grant of its own; the grant closes when the merge closes (committed, rejected or cancelled)
and is never reopened. Audited by the route.

**Admin's ageing seam** (ADR-145 Amendment 6, `promotion_ageing.WaitingPromotions`): through
`WaitingFromStore`, `waiting_for_review(reader)` lists a waiting promotion only to one who
`may_review` it (admin's rule: an Author of the dataset's home case holding `review_promotions`, or
the unit's administrator, of the dataset's **current** unit and cleared to its **current** highest
marking), the eligible datasets passed **into this store's query** (rule 3); `all_waiting()` is the
sweep's. `test_waiting_promotions_contract.py` holds it to the contract.
"""

from __future__ import annotations

import json
import logging
from collections.abc import Awaitable, Callable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import datetime
from typing import Any, Literal, Protocol

import asyncpg

logger = logging.getLogger(__name__)

Status = Literal["awaiting_review", "committed", "rejected", "reverted"]
#: `submitted_merge`: FC11's merge of verified submitted data (R94), one load like the others.
Trigger = Literal["analyst_promotion", "layer_merge", "drawn_merge", "submitted_merge"]


@dataclass(frozen=True)
class PromotionRecord:
    id: str
    load_id: str
    trigger: Trigger
    case_id: str
    board_id: str | None
    dataset_id: str
    layer_id: str
    proposed_by: str
    proposed_at: datetime
    status: Status
    #: The highest marking among its items, and the dataset's unit, for the seam's reader filter.
    marking: str
    unit: str
    node_ids: tuple[str, ...] = ()
    edge_ids: tuple[str, ...] = ()
    item_ids: tuple[str, ...] = ()
    #: (item id, label, why), in the order the sheet listed them (rule 2).
    left_out: tuple[tuple[str, str, str], ...] = ()
    reviewed_by: str | None = None
    reviewed_at: datetime | None = None
    reason: str | None = None
    #: A layer merge's grant, closed with it.
    grant_id: str | None = None


@dataclass(frozen=True)
class MergeMatchRow:
    """A drawn dataset's merge (L3.9): one chosen match, written with the load as a scored,
    `inferred` `SAME_AS` (rule 5). `handling` is the stricter of its two ends' as read when it was
    chosen (JSON), checked again at an approval. `edge_id` is the link the load wrote."""

    drawn: str
    loaded: str
    score: float
    handling: str
    edge_id: str | None = None


@dataclass(frozen=True)
class CopyRow:
    """A drawn merge's retyped item (ADR-143 Amendment 7): a drawn element written by the load as
    a new element of the mapped `type` in the target, as chosen. `properties`, `handling` and
    `provenance` are the copy's, as JSON: its handling is its original's, never lower. A link's
    `source` and `target` are its ends as drawn; an end itself copied is written as that copy.
    `original_properties` is the original's as read when chosen (JSON), checked again at an
    approval. `written_id` is the element the load wrote; `same_as_id` a node's `SAME_AS` back to
    its original."""

    kind: str
    original: str
    type: str
    properties: str
    handling: str
    provenance: str
    original_properties: str
    source: str | None = None
    target: str | None = None
    written_id: str | None = None
    same_as_id: str | None = None


@dataclass(frozen=True)
class LayerGrant:
    id: str
    layer_id: str
    case_id: str
    dataset_id: str
    holder: str
    opened_at: datetime
    closed_at: datetime | None = None


class PromotionStore(Protocol):
    #: The record, and a drawn merge's matches with it, written together (L3.9).
    async def add(
        self,
        record: PromotionRecord,
        *,
        matches: Sequence[MergeMatchRow] = (),
        copies: Sequence[CopyRow] = (),
    ) -> None: ...
    async def get(self, promotion_id: str) -> PromotionRecord | None: ...
    async def by_load(self, load_id: str) -> PromotionRecord | None: ...
    #: Rule 3: `markings`, when given, the markings the reader reaches, applied in the query.
    async def of_board(
        self, case_id: str, board_id: str, *, markings: Sequence[str] | None = None
    ) -> list[PromotionRecord]: ...
    #: An item of an open promotion edited to a higher marking: the promotion's marking rises
    #: with it, so every reader filter (the lists, *Details*, and the seam's `waiting(markings=…)`)
    #: reads it as it is now.
    async def raise_marking(
        self, case_id: str, item_id: str, marking: str, ranked: Sequence[str]
    ) -> None: ...
    #: The promotions still waiting that come from `layer_id`.
    async def waiting_from_layer(self, layer_id: str) -> list[PromotionRecord]: ...
    #: Rule 3: `markings`, when given, the markings the reader reaches, applied in the query.
    async def into(
        self, dataset_id: str, *, markings: Sequence[str] | None = None
    ) -> list[PromotionRecord]: ...
    #: The board items an open promotion of the case carries (one item, one open promotion).
    async def pending_item_ids(self, case_id: str) -> set[str]: ...
    async def close_grants_for_layer(self, layer_id: str, at: datetime) -> None: ...
    #: A removed case's layer deleted: so a later revert of a promotion from it takes its elements
    #: out with the layer, even when every item of it had been promoted.
    async def mark_layer_deleted(self, layer_id: str, at: datetime) -> None: ...
    async def layer_deleted(self, layer_id: str) -> bool: ...
    async def decide(
        self,
        promotion_id: str,
        *,
        was: Status,
        now: Status,
        by: str | None,
        at: datetime,
        reason: str | None = None,
    ) -> bool: ...
    async def waiting(
        self, *, dataset_ids: Sequence[str] | None = None, markings: Sequence[str] | None = None
    ) -> list[PromotionRecord]: ...
    #: The datasets with a promotion waiting, and nothing of the promotions themselves.
    async def waiting_dataset_ids(self) -> list[str]: ...
    async def open_grant(self, grant: LayerGrant) -> None: ...
    async def grant(self, grant_id: str) -> LayerGrant | None: ...
    #: Closes an open grant; True only for the call that closed it, so a merge claims its grant
    #: once (of two at once, one wins), as `decide` does a decision.
    async def close_grant(self, grant_id: str, at: datetime) -> bool: ...
    #: A drawn dataset's merge (L3.9): its chosen matches, and the links its load wrote for them.
    async def add_matches(self, promotion_id: str, rows: Sequence[MergeMatchRow]) -> None: ...
    async def matches_of(self, promotion_id: str) -> list[MergeMatchRow]: ...
    async def set_match_edges(self, promotion_id: str, edge_ids: Sequence[str]) -> None: ...
    #: Its retyped items (Amendment 7), and the elements its load wrote for them.
    async def copies_of(self, promotion_id: str) -> list[CopyRow]: ...
    #: Every committed drawn merge's written copies, as (kind, element id): the grading change's
    #: drawn items beside the board registry's (ADR-143 decision 11).
    async def committed_copies(self) -> list[tuple[str, str]]: ...
    async def set_copy_ids(
        self, promotion_id: str, written: Sequence[tuple[str, str | None]]
    ) -> None: ...


class InMemoryPromotionStore:
    def __init__(self) -> None:
        self.records: dict[str, PromotionRecord] = {}
        self.grants: dict[str, LayerGrant] = {}
        self.deleted_layers: dict[str, datetime] = {}
        self.matches: dict[str, list[MergeMatchRow]] = {}
        self.copies: dict[str, list[CopyRow]] = {}

    async def mark_layer_deleted(self, layer_id: str, at: datetime) -> None:
        self.deleted_layers.setdefault(layer_id, at)

    async def layer_deleted(self, layer_id: str) -> bool:
        return layer_id in self.deleted_layers

    async def add(
        self,
        record: PromotionRecord,
        *,
        matches: Sequence[MergeMatchRow] = (),
        copies: Sequence[CopyRow] = (),
    ) -> None:
        self.records[record.id] = record
        if matches:
            self.matches[record.id] = list(matches)
        if copies:
            self.copies[record.id] = list(copies)

    async def get(self, promotion_id: str) -> PromotionRecord | None:
        return self.records.get(promotion_id)

    async def by_load(self, load_id: str) -> PromotionRecord | None:
        return next((r for r in self.records.values() if r.load_id == load_id), None)

    async def of_board(
        self, case_id: str, board_id: str, *, markings: Sequence[str] | None = None
    ) -> list[PromotionRecord]:
        return sorted(
            (
                r
                for r in self.records.values()
                if r.case_id == case_id
                and r.board_id == board_id
                and (markings is None or r.marking in markings)
            ),
            key=lambda r: (r.proposed_at, r.id),
        )

    async def raise_marking(
        self, case_id: str, item_id: str, marking: str, ranked: Sequence[str]
    ) -> None:
        for rid, r in list(self.records.items()):
            if (
                r.case_id == case_id
                and r.status == "awaiting_review"
                and item_id in r.item_ids
                and marking in ranked
                and (r.marking not in ranked or ranked.index(marking) > ranked.index(r.marking))
            ):
                self.records[rid] = replace(r, marking=marking)

    async def waiting_from_layer(self, layer_id: str) -> list[PromotionRecord]:
        return [
            r for r in self.records.values()
            if r.layer_id == layer_id and r.status == "awaiting_review"
        ]  # fmt: skip

    async def into(
        self, dataset_id: str, *, markings: Sequence[str] | None = None
    ) -> list[PromotionRecord]:
        return sorted(
            (
                r
                for r in self.records.values()
                if r.dataset_id == dataset_id and (markings is None or r.marking in markings)
            ),
            key=lambda r: (r.proposed_at, r.id),
            reverse=True,
        )

    async def pending_item_ids(self, case_id: str) -> set[str]:
        return {
            i
            for r in self.records.values()
            if r.case_id == case_id and r.status == "awaiting_review"
            for i in r.item_ids
        }

    async def close_grants_for_layer(self, layer_id: str, at: datetime) -> None:
        for grant_id, grant in list(self.grants.items()):
            if grant.layer_id == layer_id and grant.closed_at is None:
                self.grants[grant_id] = replace(grant, closed_at=at)

    async def decide(
        self,
        promotion_id: str,
        *,
        was: Status,
        now: Status,
        by: str | None,
        at: datetime,
        reason: str | None = None,
    ) -> bool:
        held = self.records.get(promotion_id)
        if held is None or held.status != was:
            return False
        if now == "reverted":
            self.records[promotion_id] = replace(held, status=now)
        else:
            self.records[promotion_id] = replace(
                held, status=now, reviewed_by=by, reviewed_at=at, reason=reason
            )
        return True

    async def waiting(
        self, *, dataset_ids: Sequence[str] | None = None, markings: Sequence[str] | None = None
    ) -> list[PromotionRecord]:
        return sorted(
            (
                r
                for r in self.records.values()
                if r.status == "awaiting_review"
                and (dataset_ids is None or r.dataset_id in dataset_ids)
                and (markings is None or r.marking in markings)
            ),
            key=lambda r: (r.proposed_at, r.id),
        )

    async def waiting_dataset_ids(self) -> list[str]:
        return sorted(
            {r.dataset_id for r in self.records.values() if r.status == "awaiting_review"}
        )

    async def open_grant(self, grant: LayerGrant) -> None:
        self.grants[grant.id] = grant

    async def grant(self, grant_id: str) -> LayerGrant | None:
        return self.grants.get(grant_id)

    async def close_grant(self, grant_id: str, at: datetime) -> bool:
        held = self.grants.get(grant_id)
        if held is None or held.closed_at is not None:
            return False
        self.grants[grant_id] = replace(held, closed_at=at)
        return True

    async def add_matches(self, promotion_id: str, rows: Sequence[MergeMatchRow]) -> None:
        self.matches[promotion_id] = list(rows)

    async def matches_of(self, promotion_id: str) -> list[MergeMatchRow]:
        return list(self.matches.get(promotion_id, []))

    async def set_match_edges(self, promotion_id: str, edge_ids: Sequence[str]) -> None:
        held = self.matches.get(promotion_id, [])
        if len(held) != len(edge_ids):
            raise ValueError("one link for each match")
        self.matches[promotion_id] = [replace(r, edge_id=e) for r, e in zip(held, edge_ids)]

    async def copies_of(self, promotion_id: str) -> list[CopyRow]:
        return list(self.copies.get(promotion_id, []))

    async def committed_copies(self) -> list[tuple[str, str]]:
        return sorted(
            {
                (c.kind, c.written_id)
                for pid, rows in self.copies.items()
                if pid in self.records and self.records[pid].status == "committed"
                for c in rows
                if c.written_id
            }
        )

    async def set_copy_ids(
        self, promotion_id: str, written: Sequence[tuple[str, str | None]]
    ) -> None:
        held = self.copies.get(promotion_id, [])
        if len(held) != len(written):
            raise ValueError("one element for each copy")
        self.copies[promotion_id] = [
            replace(r, written_id=w, same_as_id=same) for r, (w, same) in zip(held, written)
        ]


_BOOTSTRAP_SQL = """
CREATE TABLE IF NOT EXISTS promotions (
    id TEXT PRIMARY KEY,
    load_id TEXT NOT NULL UNIQUE,
    trigger TEXT NOT NULL CHECK (trigger IN ('analyst_promotion', 'layer_merge')),
    case_id TEXT NOT NULL,
    board_id TEXT,
    dataset_id TEXT NOT NULL,
    layer_id TEXT NOT NULL,
    proposed_by TEXT NOT NULL,
    proposed_at TIMESTAMPTZ NOT NULL,
    status TEXT NOT NULL
        CHECK (status IN ('awaiting_review', 'committed', 'rejected', 'reverted')),
    marking TEXT NOT NULL,
    unit TEXT NOT NULL,
    node_ids TEXT[] NOT NULL DEFAULT '{}',
    edge_ids TEXT[] NOT NULL DEFAULT '{}',
    item_ids TEXT[] NOT NULL DEFAULT '{}',
    left_out JSONB NOT NULL DEFAULT '[]',
    reviewed_by TEXT,
    reviewed_at TIMESTAMPTZ,
    reason TEXT,
    grant_id TEXT
);
CREATE INDEX IF NOT EXISTS promotions_by_board ON promotions (case_id, board_id);
CREATE INDEX IF NOT EXISTS promotions_by_dataset ON promotions (dataset_id, proposed_at);
CREATE INDEX IF NOT EXISTS promotions_waiting ON promotions (unit, proposed_at)
    WHERE status = 'awaiting_review';
CREATE TABLE IF NOT EXISTS promotion_layer_grants (
    id TEXT PRIMARY KEY,
    layer_id TEXT NOT NULL,
    case_id TEXT NOT NULL,
    dataset_id TEXT NOT NULL,
    holder TEXT NOT NULL,
    opened_at TIMESTAMPTZ NOT NULL,
    closed_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS promotion_deleted_layers (
    layer_id TEXT PRIMARY KEY,
    deleted_at TIMESTAMPTZ NOT NULL
);
-- ADR-143 Amendment 2 decision 6 (L3.9): the trigger `drawn_merge`, allowed once. The catalogue is
-- read first, so a start with it in place takes no lock on the table (CARRIES row 22's lesson).
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid
        WHERE t.relname = 'promotions' AND t.relnamespace = current_schema()::regnamespace
        AND c.contype = 'c' AND pg_get_constraintdef(c.oid) LIKE '%submitted_merge%'
    ) THEN
        ALTER TABLE promotions DROP CONSTRAINT IF EXISTS promotions_trigger_check;
        ALTER TABLE promotions ADD CONSTRAINT promotions_trigger_check
            CHECK (trigger IN ('analyst_promotion', 'layer_merge', 'drawn_merge',
                               'submitted_merge'));
    END IF;
END $$;
-- A drawn dataset's merge: its chosen matches, in the order chosen, and the link each became.
CREATE TABLE IF NOT EXISTS promotion_matches (
    promotion_id TEXT NOT NULL REFERENCES promotions (id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    drawn TEXT NOT NULL,
    loaded TEXT NOT NULL,
    score DOUBLE PRECISION NOT NULL,
    handling JSONB NOT NULL,
    edge_id TEXT,
    PRIMARY KEY (promotion_id, position)
);
-- A drawn dataset's merge: its retyped items (ADR-143 Amendment 7), each written as a new element.
CREATE TABLE IF NOT EXISTS promotion_copies (
    promotion_id TEXT NOT NULL REFERENCES promotions (id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('node', 'link')),
    original TEXT NOT NULL,
    type TEXT NOT NULL,
    properties JSONB NOT NULL,
    handling JSONB NOT NULL,
    provenance JSONB NOT NULL,
    original_properties JSONB NOT NULL,
    source TEXT,
    target TEXT,
    written_id TEXT,
    same_as_id TEXT,
    PRIMARY KEY (promotion_id, position)
);
"""

_COLUMNS = (
    "id, load_id, trigger, case_id, board_id, dataset_id, layer_id, proposed_by, proposed_at, "
    "status, marking, unit, node_ids, edge_ids, item_ids, left_out, reviewed_by, reviewed_at, "
    "reason, grant_id"
)
_GRANT_COLUMNS = "id, layer_id, case_id, dataset_id, holder, opened_at, closed_at"


def _record(row: Any) -> PromotionRecord:
    held = {k: row[k] for k in _COLUMNS.split(", ")}
    left = held.pop("left_out")
    left = json.loads(left) if isinstance(left, str) else left
    return PromotionRecord(
        **{k: v for k, v in held.items() if k not in ("node_ids", "edge_ids", "item_ids")},
        node_ids=tuple(held["node_ids"] or ()),
        edge_ids=tuple(held["edge_ids"] or ()),
        item_ids=tuple(held["item_ids"] or ()),
        left_out=tuple(tuple(x) for x in left or ()),
    )


async def _insert_matches(conn: Any, promotion_id: str, rows: Sequence[MergeMatchRow]) -> None:
    await conn.executemany(
        "INSERT INTO promotion_matches (promotion_id, position, drawn, loaded, score, handling) "
        "VALUES ($1, $2, $3, $4, $5, $6::jsonb)",
        [(promotion_id, n, r.drawn, r.loaded, r.score, r.handling) for n, r in enumerate(rows)],
    )


#: Every committed drawn merge's written copies (the grading change reads it too, from its own
#: process: `scripts.grading_change`).
COMMITTED_COPIES_SQL = (
    "SELECT DISTINCT c.kind, c.written_id FROM promotion_copies c "
    "JOIN promotions p ON p.id = c.promotion_id "
    "WHERE p.status = 'committed' AND c.written_id IS NOT NULL ORDER BY c.kind, c.written_id"
)


async def _insert_copies(conn: Any, promotion_id: str, rows: Sequence[CopyRow]) -> None:
    await conn.executemany(
        "INSERT INTO promotion_copies (promotion_id, position, kind, original, type, properties, "
        "handling, provenance, original_properties, source, target) "
        "VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9::jsonb, $10, $11)",
        [
            (promotion_id, n, r.kind, r.original, r.type, r.properties, r.handling,
             r.provenance, r.original_properties, r.source, r.target)
            for n, r in enumerate(rows)
        ],
    )  # fmt: skip


class PostgresPromotionStore:
    def __init__(self, pool: asyncpg.Pool) -> None:
        self._pool = pool

    @classmethod
    async def connect(cls, dsn: str) -> PostgresPromotionStore:
        pool = await asyncpg.create_pool(dsn=dsn, min_size=1, max_size=4)
        async with pool.acquire() as conn:
            await conn.execute(_BOOTSTRAP_SQL)
        return cls(pool)

    async def close(self) -> None:
        await self._pool.close()

    async def add(
        self,
        record: PromotionRecord,
        *,
        matches: Sequence[MergeMatchRow] = (),
        copies: Sequence[CopyRow] = (),
    ) -> None:
        async with self._pool.acquire() as conn, conn.transaction():
            await conn.execute(
                f"INSERT INTO promotions ({_COLUMNS}) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, "
                "$10, $11, $12, $13, $14, $15, $16::jsonb, $17, $18, $19, $20)",
                record.id, record.load_id, record.trigger, record.case_id, record.board_id,
                record.dataset_id, record.layer_id, record.proposed_by, record.proposed_at,
                record.status, record.marking, record.unit, list(record.node_ids),
                list(record.edge_ids), list(record.item_ids),
                json.dumps([list(x) for x in record.left_out]), record.reviewed_by,
                record.reviewed_at, record.reason, record.grant_id,
            )  # fmt: skip
            if matches:
                await _insert_matches(conn, record.id, matches)
            if copies:
                await _insert_copies(conn, record.id, copies)

    async def get(self, promotion_id: str) -> PromotionRecord | None:
        async with self._pool.acquire() as conn:
            row = await conn.fetchrow(
                f"SELECT {_COLUMNS} FROM promotions WHERE id = $1", promotion_id
            )
        return _record(row) if row is not None else None

    async def by_load(self, load_id: str) -> PromotionRecord | None:
        async with self._pool.acquire() as conn:
            row = await conn.fetchrow(
                f"SELECT {_COLUMNS} FROM promotions WHERE load_id = $1", load_id
            )
        return _record(row) if row is not None else None

    async def of_board(
        self, case_id: str, board_id: str, *, markings: Sequence[str] | None = None
    ) -> list[PromotionRecord]:
        # The reader's clearance is in the WHERE clause (rule 3), never applied after the read.
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                f"SELECT {_COLUMNS} FROM promotions WHERE case_id = $1 AND board_id = $2 "
                "AND ($3::text[] IS NULL OR marking = ANY($3::text[])) "
                "ORDER BY proposed_at, id",
                case_id,
                board_id,
                list(markings) if markings is not None else None,
            )
        return [_record(r) for r in rows]

    async def raise_marking(
        self, case_id: str, item_id: str, marking: str, ranked: Sequence[str]
    ) -> None:
        if marking not in ranked:
            return
        # Every marking strictly below the new one, in the scheme's order: the row rises only
        # from one of those, in one statement (never lowered, never raced into a lower one).
        lower = list(ranked[: list(ranked).index(marking)])
        async with self._pool.acquire() as conn:
            await conn.execute(
                "UPDATE promotions SET marking = $3 WHERE case_id = $1 "
                "AND status = 'awaiting_review' AND $2 = ANY(item_ids) "
                "AND marking = ANY($4::text[])",
                case_id,
                item_id,
                marking,
                lower,
            )

    async def waiting_from_layer(self, layer_id: str) -> list[PromotionRecord]:
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                f"SELECT {_COLUMNS} FROM promotions WHERE layer_id = $1 "
                "AND status = 'awaiting_review' ORDER BY proposed_at, id",
                layer_id,
            )
        return [_record(r) for r in rows]

    async def into(
        self, dataset_id: str, *, markings: Sequence[str] | None = None
    ) -> list[PromotionRecord]:
        # The reader's clearance is in the WHERE clause (rule 3), never applied after the read.
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                f"SELECT {_COLUMNS} FROM promotions WHERE dataset_id = $1 "
                "AND ($2::text[] IS NULL OR marking = ANY($2::text[])) "
                "ORDER BY proposed_at DESC, id DESC",
                dataset_id,
                list(markings) if markings is not None else None,
            )
        return [_record(r) for r in rows]

    async def pending_item_ids(self, case_id: str) -> set[str]:
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT DISTINCT unnest(item_ids) AS item_id FROM promotions "
                "WHERE case_id = $1 AND status = 'awaiting_review'",
                case_id,
            )
        return {str(r["item_id"]) for r in rows}

    async def mark_layer_deleted(self, layer_id: str, at: datetime) -> None:
        async with self._pool.acquire() as conn:
            await conn.execute(
                "INSERT INTO promotion_deleted_layers (layer_id, deleted_at) VALUES ($1, $2) "
                "ON CONFLICT (layer_id) DO NOTHING",
                layer_id,
                at,
            )

    async def layer_deleted(self, layer_id: str) -> bool:
        async with self._pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT 1 FROM promotion_deleted_layers WHERE layer_id = $1", layer_id
            )
        return row is not None

    async def close_grants_for_layer(self, layer_id: str, at: datetime) -> None:
        async with self._pool.acquire() as conn:
            await conn.execute(
                "UPDATE promotion_layer_grants SET closed_at = $2 "
                "WHERE layer_id = $1 AND closed_at IS NULL",
                layer_id,
                at,
            )

    async def decide(
        self,
        promotion_id: str,
        *,
        was: Status,
        now: Status,
        by: str | None,
        at: datetime,
        reason: str | None = None,
    ) -> bool:
        async with self._pool.acquire() as conn:
            if now == "reverted":
                done = await conn.execute(
                    "UPDATE promotions SET status = $3 WHERE id = $1 AND status = $2",
                    promotion_id, was, now,
                )  # fmt: skip
            else:
                done = await conn.execute(
                    "UPDATE promotions SET status = $3, reviewed_by = $4, reviewed_at = $5, "
                    "reason = $6 WHERE id = $1 AND status = $2",
                    promotion_id, was, now, by, at, reason,
                )  # fmt: skip
        return str(done).endswith(" 1")

    async def waiting(
        self, *, dataset_ids: Sequence[str] | None = None, markings: Sequence[str] | None = None
    ) -> list[PromotionRecord]:
        # The reader's filter is in the WHERE clause (rule 3): a promotion of a dataset the reader
        # may not review, or whose items are marked above their clearance (the dataset's highest
        # marking may be none, or lowered while it waits), is never read out of the table for them.
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                f"SELECT {_COLUMNS} FROM promotions WHERE status = 'awaiting_review' "
                "AND ($1::text[] IS NULL OR dataset_id = ANY($1::text[])) "
                "AND ($2::text[] IS NULL OR marking = ANY($2::text[])) "
                "ORDER BY proposed_at, id",
                list(dataset_ids) if dataset_ids is not None else None,
                list(markings) if markings is not None else None,
            )
        return [_record(r) for r in rows]

    async def waiting_dataset_ids(self) -> list[str]:
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT DISTINCT dataset_id FROM promotions WHERE status = 'awaiting_review' "
                "ORDER BY dataset_id"
            )
        return [r["dataset_id"] for r in rows]

    async def open_grant(self, grant: LayerGrant) -> None:
        async with self._pool.acquire() as conn:
            await conn.execute(
                f"INSERT INTO promotion_layer_grants ({_GRANT_COLUMNS}) "
                "VALUES ($1, $2, $3, $4, $5, $6, $7)",
                grant.id, grant.layer_id, grant.case_id, grant.dataset_id, grant.holder,
                grant.opened_at, grant.closed_at,
            )  # fmt: skip

    async def grant(self, grant_id: str) -> LayerGrant | None:
        async with self._pool.acquire() as conn:
            row = await conn.fetchrow(
                f"SELECT {_GRANT_COLUMNS} FROM promotion_layer_grants WHERE id = $1", grant_id
            )
        return LayerGrant(**{k: row[k] for k in _GRANT_COLUMNS.split(", ")}) if row else None

    async def close_grant(self, grant_id: str, at: datetime) -> bool:
        async with self._pool.acquire() as conn:
            done = await conn.execute(
                "UPDATE promotion_layer_grants SET closed_at = $2 "
                "WHERE id = $1 AND closed_at IS NULL",
                grant_id,
                at,
            )
        return bool(done == "UPDATE 1")

    async def add_matches(self, promotion_id: str, rows: Sequence[MergeMatchRow]) -> None:
        async with self._pool.acquire() as conn:
            await _insert_matches(conn, promotion_id, rows)

    async def matches_of(self, promotion_id: str) -> list[MergeMatchRow]:
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT drawn, loaded, score, handling::text AS handling, edge_id "
                "FROM promotion_matches WHERE promotion_id = $1 ORDER BY position",
                promotion_id,
            )
        return [MergeMatchRow(**dict(r)) for r in rows]

    async def set_match_edges(self, promotion_id: str, edge_ids: Sequence[str]) -> None:
        async with self._pool.acquire() as conn, conn.transaction():
            held = await conn.fetchval(
                "SELECT count(*) FROM promotion_matches WHERE promotion_id = $1", promotion_id
            )
            if held != len(edge_ids):
                raise ValueError("one link for each match")
            await conn.executemany(
                "UPDATE promotion_matches SET edge_id = $3 WHERE promotion_id = $1 "
                "AND position = $2",
                [(promotion_id, n, e) for n, e in enumerate(edge_ids)],
            )

    async def copies_of(self, promotion_id: str) -> list[CopyRow]:
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT kind, original, type, properties::text AS properties, "
                "handling::text AS handling, provenance::text AS provenance, "
                "original_properties::text AS original_properties, source, target, written_id, "
                "same_as_id FROM promotion_copies WHERE promotion_id = $1 ORDER BY position",
                promotion_id,
            )
        return [CopyRow(**dict(r)) for r in rows]

    async def committed_copies(self) -> list[tuple[str, str]]:
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(COMMITTED_COPIES_SQL)
        return [(r["kind"], r["written_id"]) for r in rows]

    async def set_copy_ids(
        self, promotion_id: str, written: Sequence[tuple[str, str | None]]
    ) -> None:
        async with self._pool.acquire() as conn, conn.transaction():
            held = await conn.fetchval(
                "SELECT count(*) FROM promotion_copies WHERE promotion_id = $1", promotion_id
            )
            if held != len(written):
                raise ValueError("one element for each copy")
            await conn.executemany(
                "UPDATE promotion_copies SET written_id = $3, same_as_id = $4 "
                "WHERE promotion_id = $1 AND position = $2",
                [(promotion_id, n, w, same) for n, (w, same) in enumerate(written)],
            )


# --- admin's ageing seam (ADR-145 Amendment 6) ---------------------------------------------------


class _Datasets(Protocol):
    async def egress_of(self, dataset_ids: Sequence[str]) -> dict[str, Any]: ...


@dataclass
class WaitingFromStore:
    """`promotion_ageing.WaitingPromotions` (admin's seam), answered from this store.

    A promotion is listed to a reader only if they `may_review` it (admin's `promotion_ageing.
    may_review`, handed in so this module imports nothing of admin's), asked of each dataset with a
    promotion waiting **as it stands now**: its current owning unit and highest marking (from
    `datasets`), and its home case's Authors (`authors_of`), custom roles by their current rights
    (`custom`). The datasets the reader may review are then passed into the store's own query, so
    no other promotion is read for them (rule 3). `pending` builds admin's record."""

    store: PromotionStore
    datasets: _Datasets
    pending: Callable[..., Any]
    may_review: Callable[..., bool]
    authors_of: Callable[[str], Awaitable[Sequence[str]]]
    scheme: Any
    custom: Callable[[], Awaitable[Mapping[str, Any]]] | None = None
    recorded: bool = field(default=True)

    async def _as_pending(self, records: Sequence[PromotionRecord]) -> list[Any]:
        held = await self.datasets.egress_of(sorted({r.dataset_id for r in records}))
        out = []
        for r in records:
            dataset = held.get(r.dataset_id)
            if dataset is None:
                # A deleted dataset's waiting promotions are rejected with it; one left is said,
                # never dropped without a word (rule 2).
                logger.warning(
                    "promotion %s waits for dataset %s, which is no longer held: not listed",
                    r.id, r.dataset_id,
                )  # fmt: skip
                continue
            out.append(
                self.pending(
                    promotion_id=r.id, load_id=r.load_id, dataset_id=r.dataset_id,
                    dataset_name=dataset.name, dataset_unit=dataset.owning_unit,
                    proposed_by=r.proposed_by, proposed_at=r.proposed_at,
                    dataset_marking=dataset.highest_marking,
                    # The highest current marking of its items (`marking`, raised by
                    # `raise_marking` when an item is re-marked while it waits): admin's seam asks
                    # it of every reader (CARRIES row 46, L2.7).
                    items_marking=r.marking,
                )
            )  # fmt: skip
        return out

    async def reviewable_datasets(self, reader: Any) -> list[str]:
        """The datasets with a promotion waiting that `reader` may review, now."""
        ids = await self.store.waiting_dataset_ids()
        held = await self.datasets.egress_of(ids)
        custom = await self.custom() if self.custom is not None else None
        out = []
        for dataset_id in ids:
            dataset = held.get(dataset_id)
            if dataset is None:
                continue
            probe = self.pending(
                promotion_id="", load_id="", dataset_id=dataset_id, dataset_name=dataset.name,
                dataset_unit=dataset.owning_unit, proposed_by="", proposed_at=None,
                dataset_marking=dataset.highest_marking,
                # The dataset's probe: each promotion's own items' marking is asked in the store's
                # query (`markings`, the WHERE), the only item filter of `waiting_for_review`, not
                # here, so one marked promotion does not hide the dataset's others.
                items_marking=None,
            )  # fmt: skip
            authors = await self.authors_of(dataset_id)
            if self.may_review(reader.id, reader.roles, reader.clearance, reader.org_unit, probe,
                               authors, custom, self.scheme):  # fmt: skip
                out.append(dataset_id)
        return out

    def _reached(self, reader: Any) -> list[str]:
        """The markings `reader`'s clearance reaches, by the scheme's dominance rule."""
        return [m for m in self.scheme.classification if self.scheme.clears(reader.clearance, m)]

    async def waiting_for_review(self, reader: Any) -> list[Any]:
        # Both in the query: the datasets the reader may review, and the items' own marking, which
        # the dataset's highest marking does not bound once that is none or lowered (rule 3).
        return await self._as_pending(
            await self.store.waiting(
                dataset_ids=await self.reviewable_datasets(reader), markings=self._reached(reader)
            )
        )

    async def all_waiting(self) -> list[Any]:
        return await self._as_pending(await self.store.waiting())
