"""`HeldRowStore` — the quarantine a failing pre-commit rule holds rows in (`06_DECISIONS.md`
ADR-109 ruling 1: a pre-commit rule that errors or overruns its budget fails closed). A held row
never reached the graph; it waits here, as read, with its original row number, until a reviewer
releases it (it is loaded then, provenance unchanged) or rejects it.

**Access control in the query (rule 3).** A held row is source content at the marking its recipe
would have given it, so every read filters on that marking in the `WHERE` clause — the same two
axes the adapters' `AccessFilter` compiles (classification within clearance; a restricted handling
code only to a principal who may receive it from their own unit) — and on the dataset. A row the
reader may not see is neither listed nor counted, and a decision on one is refused as not found.

**A held row is the dataset's** (WP-DS item 3 and Q1; ADR-140 Amendment 25): it is read and
decided by `dataset_id`, the run's dataset, and no case is written. A table made before keeps its
`investigation_id` column, and what is in it, for the migration; it no longer refuses a row
without one.
"""

from __future__ import annotations

import json
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any, Protocol

import asyncpg

from ontology.handling import HandlingScheme
from schemas.domain import Handling, HeldRow, HeldRowStatus, Principal

from .dataset_scope import reach_clause
from .typology_rules import private_rule_sql

_BOOTSTRAP_SQL = """
CREATE TABLE IF NOT EXISTS held_rows (
    id TEXT PRIMARY KEY,
    recipe_id TEXT NOT NULL,
    recipe_version INTEGER NOT NULL,
    load_id TEXT NOT NULL,
    source TEXT NOT NULL,
    row_index INTEGER NOT NULL,
    row_content JSONB NOT NULL,
    rule_id TEXT NOT NULL,
    reason TEXT NOT NULL,
    handling JSONB NOT NULL,
    handling_classification TEXT NOT NULL,
    handling_code TEXT NOT NULL,
    owning_unit TEXT NOT NULL,
    originator TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'held',
    held_at TIMESTAMPTZ NOT NULL,
    decided_by TEXT,
    decided_at TIMESTAMPTZ,
    decision_reason TEXT,
    dataset_id TEXT
);
CREATE INDEX IF NOT EXISTS held_rows_dataset_idx ON held_rows (dataset_id, status);
DO $$ BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'held_rows' AND column_name = 'investigation_id'
          AND table_schema = current_schema()
    ) THEN
        ALTER TABLE held_rows ALTER COLUMN investigation_id DROP NOT NULL;
    END IF;
END $$;
"""

_COLUMNS = (
    "id, dataset_id, recipe_id, recipe_version, load_id, source, row_index, row_content, "
    "rule_id, reason, handling, status, held_at, decided_by, decided_at, decision_reason"
)


class HeldRowNotFoundError(Exception):
    """No such held row in this dataset that the reader may see — or it was already decided."""


def handling_sql(
    scheme: HandlingScheme, principal: Principal, position: int
) -> tuple[str, list[object]]:
    """`AND (...)` keeping a read to markings `principal` may read, parameters from `$position` —
    `adapters/analytics_duckdb/access_filter.py`'s predicate, for Postgres. An unknown clearance
    reads nothing; a restricted code needs receiving and the reader's unit as owner or originator.
    Returns three bound values; the caller passes `principal.org_unit` as the fourth, at the call
    itself, so the principal is seen in the query (ADR-041's gate)."""
    order = scheme.classification
    allowed = order[: order.index(principal.clearance) + 1] if principal.clearance in order else []
    restricted = sorted(
        c for c, d in scheme.handling_codes.items() if d.dissemination == "restricted"
    )
    receivable = [c for c in principal.receivable_handling_codes if c in restricted]
    p = position
    clause = (
        f" AND handling_classification = ANY(${p}::text[])"
        f" AND (NOT (handling_code = ANY(${p + 1}::text[]))"
        f" OR (handling_code = ANY(${p + 2}::text[])"
        f" AND (owning_unit = ${p + 3} OR originator = ${p + 3})))"
    )
    return clause, [allowed, restricted, receivable]


def _row_to_held(row: asyncpg.Record) -> HeldRow:
    def _json(value: object) -> object:
        return json.loads(value) if isinstance(value, str) else value

    return HeldRow(
        id=row["id"],
        dataset_id=row["dataset_id"],
        recipe_id=row["recipe_id"],
        recipe_version=row["recipe_version"],
        load_id=row["load_id"],
        source=row["source"],
        row_index=row["row_index"],
        row=_json(row["row_content"]),  # type: ignore[arg-type]
        rule_id=row["rule_id"],
        reason=row["reason"],
        handling=Handling.model_validate(_json(row["handling"])),
        status=row["status"],
        held_at=row["held_at"],
        decided_by=row["decided_by"],
        decided_at=row["decided_at"],
        decision_reason=row["decision_reason"],
    )


#: How a rule hold's reason began before L2.8b: the finding's own words followed, naming what the
#: deployer read, which a reviewer of the row may not see (ADR-146 decision 10).
_OLD_MATCH_REASON = "it matched: "


async def _without_finding_words(conn: asyncpg.Connection, held: list[HeldRow]) -> list[HeldRow]:
    """A row held before L2.8b with its reason the finding's words is shown as the rule's name alone
    (fail closed; the orchestrator's ruling on L2.8b's Q2). The name is the case's rule's, read by
    id; where it cannot be read, "the rule"."""
    old = [h for h in held if h.reason.startswith(_OLD_MATCH_REASON)]
    if not old:
        return held
    names: dict[str, str] = {}
    try:
        names = {
            r["id"]: r["name"]
            for r in await conn.fetch(
                # R208 (3): a private rule's name is its owner's alone; no held row names it.
                "SELECT id, name FROM typology_rules WHERE id = ANY($1::text[]) "
                f"AND NOT {private_rule_sql()}",
                sorted({h.rule_id for h in old}),
            )
        }
    except asyncpg.UndefinedTableError:
        names = {}
    return [
        h.model_copy(
            update={
                "reason": f"it matched “{names[h.rule_id]}”"
                if h.rule_id in names
                else "it matched the rule"
            }
        )  # fmt: skip
        if h.reason.startswith(_OLD_MATCH_REASON)
        else h
        for h in held
    ]


#: A held row's reason to a reviewer who may not open its rule's case: it names no rule (ADR-140
#: Amendment 26, draft, the owner's ruling (c) of 11 December 2026).
WITHHELD_RULE_REASON = "a rule of a case you cannot open held it"


class RuleCases(Protocol):
    """What `named_for_reader` asks of the rule store (`TypologyRuleStore.rule_cases`)."""

    async def rule_cases(self, rule_ids: Sequence[str]) -> dict[str, str | None]: ...


async def named_for_reader(
    held: list[HeldRow], reader: Principal, rules: RuleCases, investigations: Any
) -> list[HeldRow]:
    """`held` as `reader` may be told it (ADR-140 Amendment 26, draft, ruling (c); rule 7). Since
    a load is judged by the rules of every case reading its dataset, a row can be held by a rule of
    a case its reviewer may not open. That row is still listed and decided, as the dataset's, but
    its reason names no rule and its `rule_id` is emptied, by the same test as the run's notes: the
    reviewer may open the rule's case as a Viewer (`InvestigationStore.get_authorized`). A
    whole-deployment rule is named, as before. A rule that cannot be read, or a case store that
    refuses, withholds (fail closed). The stored row is unchanged."""
    from .investigations import AccessLevel, InsufficientAccessError, InvestigationNotFoundError

    if not held:
        return held
    cases = await rules.rule_cases(sorted({h.rule_id for h in held}))
    opens: dict[str, bool] = {}
    for case in sorted({c for c in cases.values() if c is not None}):
        try:
            await investigations.get_authorized(case, reader, need=AccessLevel.VIEWER)
            opens[case] = True
        except (InvestigationNotFoundError, InsufficientAccessError):
            opens[case] = False

    def named(row: HeldRow) -> bool:
        if row.rule_id not in cases:
            return False
        case = cases[row.rule_id]
        return case is None or opens.get(case, False)

    return [
        h if named(h) else h.model_copy(update={"reason": WITHHELD_RULE_REASON, "rule_id": ""})
        for h in held
    ]


class HeldRowStore:
    def __init__(self, pool: asyncpg.Pool, scheme: HandlingScheme) -> None:
        self._pool = pool
        self._scheme = scheme

    @classmethod
    async def connect(cls, dsn: str, scheme: HandlingScheme) -> HeldRowStore:
        pool = await asyncpg.create_pool(dsn=dsn, min_size=1, max_size=4)
        async with pool.acquire() as conn:
            await conn.execute(_BOOTSTRAP_SQL)
        return cls(pool, scheme)

    async def close(self) -> None:
        await self._pool.close()

    async def hold(self, rows: Sequence[HeldRow]) -> None:
        async with self._pool.acquire() as conn:
            await conn.executemany(
                f"INSERT INTO held_rows ({_COLUMNS}, handling_classification, handling_code, "
                "owning_unit, originator) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, "
                "$12, $13, $14, $15, $16, $17, $18, $19, $20)",
                [
                    (
                        r.id,
                        r.dataset_id,
                        r.recipe_id,
                        r.recipe_version,
                        r.load_id,
                        r.source,
                        r.row_index,
                        json.dumps(r.row),
                        r.rule_id,
                        r.reason,
                        r.handling.model_dump_json(),
                        r.status,
                        r.held_at,
                        r.decided_by,
                        r.decided_at,
                        r.decision_reason,
                        r.handling.classification,
                        r.handling.handling_code,
                        r.handling.owning_unit,
                        r.handling.originator,
                    )
                    for r in rows
                ],
            )

    async def list_authorized(
        self, dataset_ids: Sequence[str], principal: Principal, *, status: HeldRowStatus = "held"
    ) -> list[HeldRow]:
        """The rows of `dataset_ids` of this status that `principal` may read: a route's one
        dataset, or the datasets a case reads (its report's held figures)."""
        marking, marking_params = handling_sql(self._scheme, principal, 3)
        reach, extra = reach_clause(principal, 7)
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                f"SELECT {_COLUMNS} FROM held_rows WHERE dataset_id = ANY($1::text[]) "
                f"AND status = $2{marking}{reach} ORDER BY held_at, row_index",
                list(dataset_ids),
                status,
                *marking_params,
                principal.org_unit,
                *extra,
            )
            return await _without_finding_words(conn, [_row_to_held(r) for r in rows])

    async def left_out_for(
        self, dataset_ids: Sequence[str], principal: Principal, *, status: HeldRowStatus = "held"
    ) -> bool:
        """Whether `list_authorized` leaves out any row of this status in these datasets: a yes or
        no, never a count (SE8b: what a report's ledger row says as `withheld` for its held
        figures). The same marking and reach clauses as `list_authorized`, counted beside every row
        of the datasets in one query, so the two cannot be asked differently."""
        marking, marking_params = handling_sql(self._scheme, principal, 3)
        reach, extra = reach_clause(principal, 7)
        async with self._pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT count(*) AS every,"
                f" count(*) FILTER (WHERE true{marking}{reach}) AS readable"
                " FROM held_rows WHERE dataset_id = ANY($1::text[]) AND status = $2",
                list(dataset_ids),
                status,
                *marking_params,
                principal.org_unit,
                *extra,
            )
        return row is not None and row["every"] > row["readable"]

    async def get_authorized(self, held_id: str, dataset_id: str, principal: Principal) -> HeldRow:
        marking, marking_params = handling_sql(self._scheme, principal, 3)
        reach, extra = reach_clause(principal, 7)
        async with self._pool.acquire() as conn:
            row = await conn.fetchrow(
                f"SELECT {_COLUMNS} FROM held_rows WHERE id = $1 AND dataset_id = $2"
                f"{marking}{reach}",
                held_id,
                dataset_id,
                *marking_params,
                principal.org_unit,
                *extra,
            )
            if row is None:
                raise HeldRowNotFoundError(held_id)
            (held,) = await _without_finding_words(conn, [_row_to_held(row)])
        return held

    async def discard_for_load(self, load_id: str, *, discarded_by: str, at: datetime) -> int:
        """Rejects the rows of a load that are still held, because the load was reverted and a row
        released into a dataset where its load no longer exists would be one nothing could explain
        (ADR-127 Amendment 5). Not scoped to a reader: it removes the load's own rows, as the revert
        removes its own elements. Rows already released or rejected are left as decided. Idempotent:
        a second call finds none still held and returns 0."""
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                "UPDATE held_rows SET status = 'rejected', decided_by = $2, decided_at = $3, "
                "decision_reason = $4 WHERE load_id = $1 AND status = 'held' RETURNING id",
                load_id,
                discarded_by,
                at,
                f"load {load_id} was reverted",
            )
        return len(rows)

    async def decide_for_reader(
        self,
        held_ids: Sequence[str],
        dataset_id: str,
        principal: Principal,
        *,
        status: HeldRowStatus,
        reason: str | None,
    ) -> list[HeldRow]:
        """Releases or rejects exactly these held rows, each still held and readable by the
        reviewer; any other id is refused whole (nothing decided), so a decision is never partial
        without saying so."""
        marking, marking_params = handling_sql(self._scheme, principal, 7)
        reach, extra = reach_clause(principal, 11)
        async with self._pool.acquire() as conn, conn.transaction():
            rows = await conn.fetch(
                "UPDATE held_rows SET status = $3, decided_by = $4, decided_at = $5, "
                f"decision_reason = $6 WHERE id = ANY($1::text[]) AND dataset_id = $2 "
                f"AND status = 'held'{marking}{reach} RETURNING {_COLUMNS}",
                list(held_ids),
                dataset_id,
                status,
                principal.id,
                datetime.now(UTC),
                reason,
                *marking_params,
                principal.org_unit,
                *extra,
            )
            if len(rows) != len(set(held_ids)):
                raise HeldRowNotFoundError(
                    ", ".join(sorted(set(held_ids) - {r["id"] for r in rows}))
                )
        return [_row_to_held(r) for r in rows]


__all__ = ["HeldRowNotFoundError", "HeldRowStore", "handling_sql"]
