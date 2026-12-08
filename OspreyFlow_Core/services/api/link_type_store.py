"""Where analyst-proposed relationship types are kept (ADR-090): the control-plane store, never
the shared ontology and never the graph. One row per proposal, and one row for the overlay's
revision, which rises at every promotion and retirement.

**Who sees a proposal.** An administrator reads and acts on the proposals of their own unit only
(`*_authorized`: `owning_unit = principal.org_unit` in the query, ADR-090 decision 5); one from
another unit is not found, exactly as a missing one. The reads with no principal are the Conduit's
own: composing the ontology at start-up and after a decision, and finding what a case may use,
whose callers have already checked the case.
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime

import asyncpg

from schemas.domain import Principal

from .link_types import LinkTypeProposal, ProposalNotFoundError, ProposalStatus

__all__ = ["LinkTypeProposalStore", "ProposalNotFoundError"]

_SQL = """
CREATE TABLE IF NOT EXISTS link_type_proposals (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    label TEXT,
    from_types TEXT[] NOT NULL,
    to_types TEXT[] NOT NULL,
    directed BOOLEAN NOT NULL,
    colour TEXT,
    thickness INTEGER,
    investigation_id TEXT NOT NULL,
    owning_unit TEXT NOT NULL,
    proposed_by TEXT NOT NULL,
    proposed_at TIMESTAMPTZ NOT NULL,
    reason TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN
        ('pending', 'promoted', 'rejected', 'withdrawn', 'merged', 'retired', 'accepted')),
    decided_by TEXT,
    decided_at TIMESTAMPTZ,
    decision_reason TEXT,
    basis TEXT CHECK (basis IS NULL OR basis IN ('direct', 'probabilistic')),
    promoted_name TEXT,
    direct_since TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS link_type_proposals_case_idx
    ON link_type_proposals (investigation_id, status);
CREATE INDEX IF NOT EXISTS link_type_proposals_name_idx ON link_type_proposals (name, status);
CREATE TABLE IF NOT EXISTS link_type_overlay (
    singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
    revision INTEGER NOT NULL
);
INSERT INTO link_type_overlay (singleton, revision) VALUES (TRUE, 0) ON CONFLICT DO NOTHING;
-- ADR-099 Amendment 3: the dataset a proposal belongs to; none for one made before it.
ALTER TABLE link_type_proposals ADD COLUMN IF NOT EXISTS dataset_id TEXT;
CREATE INDEX IF NOT EXISTS link_type_proposals_dataset_idx
    ON link_type_proposals (dataset_id, status);
-- ADR-143 decision 9: `accepted` on the dataset's Model tab. The check is replaced whole, so a
-- table made before it takes the new status too.
ALTER TABLE link_type_proposals DROP CONSTRAINT IF EXISTS link_type_proposals_status_check;
ALTER TABLE link_type_proposals ADD CONSTRAINT link_type_proposals_status_check CHECK (status IN
    ('pending', 'promoted', 'rejected', 'withdrawn', 'merged', 'retired', 'accepted'));
"""

_COLUMNS = (
    "id, name, label, from_types, to_types, directed, colour, thickness, investigation_id, "
    "owning_unit, proposed_by, proposed_at, reason, status, decided_by, decided_at, "
    "decision_reason, basis, promoted_name, direct_since, dataset_id"
)


def _row(record: asyncpg.Record) -> LinkTypeProposal:
    data = dict(record)
    data["from_types"] = list(data["from_types"])
    data["to_types"] = list(data["to_types"])
    return LinkTypeProposal.model_validate(data)


class LinkTypeProposalStore:
    def __init__(self, pool: asyncpg.Pool) -> None:
        self._pool = pool

    @classmethod
    async def connect(cls, dsn: str) -> LinkTypeProposalStore:
        pool = await asyncpg.create_pool(dsn=dsn, min_size=1, max_size=4)
        async with pool.acquire() as conn, conn.transaction():
            await conn.execute("SELECT pg_advisory_xact_lock(90090)")
            await conn.execute(_SQL)
        return cls(pool)

    async def close(self) -> None:
        await self._pool.close()

    async def create(self, proposal: LinkTypeProposal) -> None:
        async with self._pool.acquire() as conn:
            await conn.execute(
                f"INSERT INTO link_type_proposals ({_COLUMNS}) VALUES "
                "($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)",
                *_values(proposal),
            )

    async def all(self) -> list[LinkTypeProposal]:
        """Every proposal, for composing the ontology in force (the Conduit's own read)."""
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                f"SELECT {_COLUMNS} FROM link_type_proposals ORDER BY proposed_at, id"
            )
        return [_row(r) for r in rows]

    async def pending_for_cases(self, investigation_ids: Sequence[str]) -> list[LinkTypeProposal]:
        """Pending proposals made in these cases."""
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                f"SELECT {_COLUMNS} FROM link_type_proposals "
                "WHERE investigation_id = ANY($1::text[]) AND status = 'pending' "
                "ORDER BY proposed_at, id",
                list(investigation_ids),
            )
        return [_row(r) for r in rows]

    async def named_in_case(
        self, investigation_id: str, names: Sequence[str] | None
    ) -> list[LinkTypeProposal]:
        """This case's own proposals of these names (every name for `None`), whatever their
        status, oldest first: what the case may say of its own types (ADR-143 decision 9)."""
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                f"SELECT {_COLUMNS} FROM link_type_proposals WHERE investigation_id = $1 "
                "AND ($2::text[] IS NULL OR name = ANY($2::text[])) ORDER BY proposed_at, id",
                investigation_id,
                None if names is None else list(names),
            )
        return [_row(r) for r in rows]

    async def accepted_for_datasets(self, dataset_ids: Sequence[str]) -> list[LinkTypeProposal]:
        """The proposals accepted into these datasets' models on the Model tab."""
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                f"SELECT {_COLUMNS} FROM link_type_proposals "
                "WHERE dataset_id = ANY($1::text[]) AND status = 'accepted' "
                "ORDER BY proposed_at, id",
                list(dataset_ids),
            )
        return [_row(r) for r in rows]

    async def for_dataset(self, dataset_id: str) -> list[LinkTypeProposal]:
        """The Model tab's list: every proposal of this dataset, newest first. The dataset is in
        the query, so another dataset's proposal is never read (rule 3)."""
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                f"SELECT {_COLUMNS} FROM link_type_proposals WHERE dataset_id = $1 "
                "ORDER BY proposed_at DESC, id",
                dataset_id,
            )
        return [_row(r) for r in rows]

    async def get_for_dataset(self, proposal_id: str, dataset_id: str) -> LinkTypeProposal:
        """One proposal of this dataset; another dataset's is not found, as a missing one."""
        async with self._pool.acquire() as conn:
            row = await conn.fetchrow(
                f"SELECT {_COLUMNS} FROM link_type_proposals WHERE id = $1 AND dataset_id = $2",
                proposal_id,
                dataset_id,
            )
        if row is None:
            raise ProposalNotFoundError(proposal_id)
        return _row(row)

    async def get_for_case(self, proposal_id: str, investigation_id: str) -> LinkTypeProposal:
        """One proposal made in this case; another case's is not found, as a missing one."""
        async with self._pool.acquire() as conn:
            row = await conn.fetchrow(
                f"SELECT {_COLUMNS} FROM link_type_proposals "
                "WHERE id = $1 AND investigation_id = $2",
                proposal_id,
                investigation_id,
            )
        if row is None:
            raise ProposalNotFoundError(proposal_id)
        return _row(row)

    async def discard(self, proposal_id: str, investigation_id: str) -> bool:
        """A proposal taken back before anyone could act on it (review2's M1: a board's new type
        whose link was not drawn). Only a pending one, and only named with its own case: another
        case's, or a decided one, is kept. Whether a row went."""
        async with self._pool.acquire() as conn:
            done = await conn.execute(
                "DELETE FROM link_type_proposals "
                "WHERE id = $1 AND investigation_id = $2 AND status = 'pending'",
                proposal_id,
                investigation_id,
            )
        return str(done).endswith(" 1")

    async def reopen(self, proposal_id: str) -> bool:
        """FC11: a merge that fails after accepting a type gives the proposal back to pending, its
        decision cleared, and so any proposal the acceptance merged into it, so it can be merged
        again. Only from accepted or merged; anything else is left as it is. Whether it moved."""
        async with self._pool.acquire() as conn:
            done = await conn.execute(
                "UPDATE link_type_proposals SET status = 'pending', decided_by = NULL, "
                "decided_at = NULL, decision_reason = NULL, basis = NULL "
                "WHERE id = $1 AND status IN ('accepted', 'merged')",
                proposal_id,
            )
        return str(done).endswith(" 1")

    async def give_back(self, before: LinkTypeProposal) -> None:
        """An acceptance's claim undone: every decision field as it was read, while the row is
        still `accepted` (ADR-143 decision 9)."""
        async with self._pool.acquire() as conn:
            await conn.execute(
                "UPDATE link_type_proposals SET status = $2, decided_by = $3, decided_at = $4, "
                "decision_reason = $5, basis = $6, promoted_name = $7, direct_since = $8 "
                "WHERE id = $1 AND status = 'accepted'",
                before.id,
                before.status.value,
                before.decided_by,
                before.decided_at,
                before.decision_reason,
                before.basis,
                before.promoted_name,
                before.direct_since,
            )

    async def pending_named(self, names: Sequence[str]) -> list[LinkTypeProposal]:
        """Pending proposals of these names, for a case whose view holds one of their links."""
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                f"SELECT {_COLUMNS} FROM link_type_proposals "
                "WHERE name = ANY($1::text[]) AND status = 'pending' ORDER BY proposed_at, id",
                list(names),
            )
        return [_row(r) for r in rows]

    async def get(self, proposal_id: str) -> LinkTypeProposal:
        async with self._pool.acquire() as conn:
            row = await conn.fetchrow(
                f"SELECT {_COLUMNS} FROM link_type_proposals WHERE id = $1", proposal_id
            )
        if row is None:
            raise ProposalNotFoundError(proposal_id)
        return _row(row)

    async def get_authorized(self, proposal_id: str, principal: Principal) -> LinkTypeProposal:
        async with self._pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT id, name, label, from_types, to_types, directed, colour, thickness, "
                "investigation_id, owning_unit, proposed_by, proposed_at, reason, status, "
                "decided_by, decided_at, decision_reason, basis, promoted_name, direct_since, "
                "dataset_id "
                "FROM link_type_proposals WHERE id = $1 AND owning_unit = $2",
                proposal_id,
                principal.org_unit,
            )
        if row is None:
            raise ProposalNotFoundError(proposal_id)
        return _row(row)

    async def list_authorized(
        self, principal: Principal, *, without_dataset: bool = False
    ) -> list[LinkTypeProposal]:
        """The proposals of the administrator's own unit, newest first. `without_dataset` keeps to
        those that name no dataset (`dataset_id IS NULL`): the administrator's list since L2.7. A
        proposal naming one is decided on its dataset's Model tab, whose words are withheld above
        the reader's clearance (ADR-143 Amendment 4), so it is never listed here."""
        clause = " AND dataset_id IS NULL" if without_dataset else ""
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT id, name, label, from_types, to_types, directed, colour, thickness, "
                "investigation_id, owning_unit, proposed_by, proposed_at, reason, status, "
                "decided_by, decided_at, decision_reason, basis, promoted_name, direct_since, "
                "dataset_id "
                f"FROM link_type_proposals WHERE owning_unit = $1{clause} "
                "ORDER BY proposed_at DESC, id",
                principal.org_unit,
            )
        return [_row(r) for r in rows]

    async def decide(
        self,
        proposal_id: str,
        *,
        status: ProposalStatus,
        by: str,
        at: datetime,
        reason: str,
        basis: str | None = None,
        promoted_name: str | None = None,
        direct_since: datetime | None = None,
        only_from: ProposalStatus | None = None,
    ) -> bool:
        """Records a decision. With `only_from`, only while the proposal still has that status, so
        of two decisions at once one wins and the other is told (ADR-143 decision 9); answers
        whether it was written."""
        async with self._pool.acquire() as conn:
            done = await conn.execute(
                "UPDATE link_type_proposals SET status = $2, decided_by = $3, decided_at = $4, "
                "decision_reason = $5, basis = COALESCE($6, basis), "
                "promoted_name = COALESCE($7, promoted_name), "
                "direct_since = COALESCE($8, direct_since) "
                "WHERE id = $1 AND ($9::text IS NULL OR status = $9::text)",
                proposal_id,
                status.value,
                by,
                at,
                reason,
                basis,
                promoted_name,
                direct_since,
                only_from.value if only_from is not None else None,
            )
        return str(done).endswith(" 1")

    async def bump_revision(self) -> int:
        async with self._pool.acquire() as conn:
            value = await conn.fetchval(
                "UPDATE link_type_overlay SET revision = revision + 1 RETURNING revision"
            )
        return int(value)

    async def revision(self) -> int:
        async with self._pool.acquire() as conn:
            return int(await conn.fetchval("SELECT revision FROM link_type_overlay"))


def _values(p: LinkTypeProposal) -> tuple[object, ...]:
    return (
        p.id, p.name, p.label, p.from_types, p.to_types, p.directed, p.colour, p.thickness,
        p.investigation_id, p.owning_unit, p.proposed_by, p.proposed_at, p.reason, p.status.value,
        p.decided_by, p.decided_at, p.decision_reason, p.basis, p.promoted_name, p.direct_since,
        p.dataset_id,
    )  # fmt: skip
