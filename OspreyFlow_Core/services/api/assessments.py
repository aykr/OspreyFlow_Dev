"""Assessment objects — `01_DOMAIN_MODEL.md` §5, `06_DECISIONS.md` ADR-046 (accepted), Phase 8
Stage 4b. `Judgement`/`IntelligenceGap`/`Assumption` persistence, investigation-scoped
control-plane metadata, the same "small, relational, not graph content" shape `sites.py`/
`investigations.py`/`pattern_store.py` already are — Postgres, idempotent bootstrap SQL, no
migration framework.

**Backend only.** No Glass surface here (Stage 4c, `02_GLASS_FRONTEND.md` §9) and no export-gate
change (Stage 4d/4e) — ADR-046's own export requirement (an exported judgement's `supporting`
citations independently checked against the *exporting analyst's* own access) belongs to Stage 4d,
named here so a future reader does not go looking for it in this module.

**`owning_unit`-scoped like `sites.py`, not owner-only like `pattern_store.py`.** A judgement
belongs to an investigation multiple analysts in the same unit can read and write — the same
`principal.org_unit == investigation.owning_unit` authorization boundary
`services/api/investigations.py`'s own module docstring establishes, not a single-owner object.
`get_authorized`/`list_authorized` below filter `owning_unit` in the query itself
(`tools/authorized_query_check.py`), the *ownership* half of access; `06_DECISIONS.md` ADR-046's
own per-citation hide rule is a second, independent check below that, exactly the two-check
composition `alerts.py`'s own `get_authorized`/`evidence_available` split already establishes.

**ADR-046's access rule, and its one disclosed limitation.** "A judgement is hidden from a viewer,
in full, when that viewer's access does not cover at least one of its own `supporting`
references" — `_all_visible` below is the one function both `list_visible_judgements` (the
hide-in-full filter) and the citation checks read. **Only a `NodeId` citation can be positively
confirmed visible today** — `GraphPort` has no `get_edge`, and no document store exists yet
(a disclosed gap). An `EdgeId`/`DocumentId` citation
(`Judgement.supporting`/`contradicting`'s own docstring in `schemas/domain.py`) therefore always
reads as unreadable — the same fail-closed default this codebase already applies wherever it
cannot positively confirm access, not a new posture invented here.

**The invisible-judgement defect, found and fixed rather than left as the disclosed limitation
above implied it could safely stay.** The limitation above, read carelessly, sounds like a
narrowing of *content* ("an edge/document citation isn't verifiable *yet*"). What it actually was,
before this fix, was a silent *save-time* failure wearing a read-time disclosure: `save` below
never checked a `supporting` citation's own resolvability at all, so a judgement citing only an
`EdgeId`/`DocumentId` saved cleanly and then vanished from every future read, permanently,
including for its own author — the same "clean, confident, wrong answer" shape `08_
ACCEPTANCE_SCENARIOS.md`'s own "What B1-B3 prove" section already warns is the worst failure a
filtering mistake can take. **Fixed by moving the check to `save`, not by building the read paths
this stage does not own.** `GraphPort.get_edge` and a document store are real, separately-scoped
work, already disclosed; building either
here would be exactly the kind of unscoped expansion `CLAUDE.md`'s own "don't design for
hypothetical future requirements" rule warns against. What this stage *can* do without either is
turn a silent failure into a loud one — the same posture `02_GLASS_FRONTEND.md` §4.1 already
requires of `manualAssertion`/`expandNode`/`explainCluster`/the pathfinder's own error state: a
client-side call that fails must never be dropped silently. `save` now refuses, by name, any
`supporting` citation it cannot positively confirm as a visible graph node — the analyst learns at
the point of writing, not never.

**The review-flag loop.** `flag_judgements_citing_superseded_node` is the function
`services/extract/writer.py`'s `confirm_node`/`retract_node` and `services/api/supersede.py`'s
`submit_supersede_node`/`run_supersede_node_job` each call, optionally, immediately after a real
`supersede_node` succeeds — `01_DOMAIN_MODEL.md` §5's own literal text ("When a supporting node is
later split, corrected or retracted, every judgement resting on it is flagged for review") names
`supporting` only; a `contradicting` citation's own content change is **not** flagged by this
function — a narrower, disclosed scope decision, not an oversight. An unreadable (not
content-changed) `contradicting` reference is a
*different* trigger, flagged lazily the first time a read discovers it
(`_flag_unreadable_contradicting_lazily` below) — there is no proactive, scheduled scan for this in
Stage 4b, the same "re-flags only on process restart"-class timing gap Phase 5a's own reverse-index
disclosure already accepted for a different feature, disclosed here for this one."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Literal

import asyncpg
from pydantic import BaseModel

from ports.graph import GraphPort
from schemas.domain import Assumption, IntelligenceGap, Judgement, Principal
from schemas.units import units_of

_BOOTSTRAP_SQL = """
CREATE TABLE IF NOT EXISTS judgements (
    id TEXT PRIMARY KEY,
    investigation_id TEXT NOT NULL,
    owning_unit TEXT NOT NULL,
    statement TEXT NOT NULL,
    probability_band TEXT NOT NULL,
    supporting TEXT[] NOT NULL,
    contradicting TEXT[] NOT NULL,
    author TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    flagged_for_review BOOLEAN NOT NULL DEFAULT FALSE,
    flag_reason TEXT
);
CREATE INDEX IF NOT EXISTS judgements_investigation_id_idx ON judgements (investigation_id);
CREATE INDEX IF NOT EXISTS judgements_owning_unit_idx ON judgements (owning_unit);

CREATE TABLE IF NOT EXISTS intelligence_gaps (
    id TEXT PRIMARY KEY,
    investigation_id TEXT NOT NULL,
    owning_unit TEXT NOT NULL,
    question TEXT NOT NULL,
    raised_by TEXT NOT NULL,
    linked_entities TEXT[] NOT NULL,
    status TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS intelligence_gaps_investigation_id_idx
    ON intelligence_gaps (investigation_id);

CREATE TABLE IF NOT EXISTS assumptions (
    id TEXT PRIMARY KEY,
    investigation_id TEXT NOT NULL,
    owning_unit TEXT NOT NULL,
    statement TEXT NOT NULL,
    if_false_impact TEXT NOT NULL,
    linked_judgements TEXT[] NOT NULL,
    created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS assumptions_investigation_id_idx ON assumptions (investigation_id);
"""


class NoSupportingReferenceError(Exception):
    """`01_DOMAIN_MODEL.md` §5: "a judgement cannot be saved without at least one supporting
    reference" — A13's own literal assertion."""


class UnverifiableCitationError(Exception):
    """The invisible-judgement defect's own fix: a `supporting` citation `save` cannot positively
    confirm as a visible graph node — an `EdgeId`, a `DocumentId`, a typo, or a node this principal
    genuinely cannot see — is refused at the point of writing, named specifically, rather than
    accepted and silently hidden forever by `judgement_visible_to`'s own hide-in-full rule at every
    future read."""

    def __init__(self, judgement_id: str, citation_ids: list[str]) -> None:
        self.judgement_id = judgement_id
        self.citation_ids = citation_ids
        joined = ", ".join(citation_ids)
        super().__init__(
            f"judgement {judgement_id}: citation(s) {joined} could not be confirmed as a visible "
            "graph node and were refused. Only a node citation can be verified today — an edge or "
            "document citation is not yet supported (a disclosed gap "
            "entry) — and a node this principal cannot currently see cannot be cited as evidence "
            "either."
        )


class JudgementNotFoundError(Exception):
    """Also raised — deliberately, not a 403 — when the judgement exists but `owning_unit` does
    not match the calling principal's own `org_unit`: the same existence-leak discipline
    `SiteNotFoundError`/`InvestigationNotFoundError` already establish."""


class GapNotFoundError(Exception):
    """Same existence-leak discipline as `JudgementNotFoundError`."""


class AssumptionNotFoundError(Exception):
    """Same existence-leak discipline as `JudgementNotFoundError`."""


def _row_to_judgement(row: asyncpg.Record) -> Judgement:
    return Judgement(
        id=row["id"],
        investigation_id=row["investigation_id"],
        statement=row["statement"],
        probability_band=row["probability_band"],
        supporting=list(row["supporting"]),
        contradicting=list(row["contradicting"]),
        author=row["author"],
        created_at=row["created_at"],
        flagged_for_review=row["flagged_for_review"],
        flag_reason=row["flag_reason"],
    )


def _row_to_gap(row: asyncpg.Record) -> IntelligenceGap:
    return IntelligenceGap(
        id=row["id"],
        investigation_id=row["investigation_id"],
        question=row["question"],
        raised_by=row["raised_by"],
        linked_entities=list(row["linked_entities"]),
        status=row["status"],
        created_at=row["created_at"],
    )


def _row_to_assumption(row: asyncpg.Record) -> Assumption:
    return Assumption(
        id=row["id"],
        investigation_id=row["investigation_id"],
        statement=row["statement"],
        if_false_impact=row["if_false_impact"],
        linked_judgements=list(row["linked_judgements"]),
        created_at=row["created_at"],
    )


class JudgementStore:
    def __init__(self, pool: asyncpg.Pool) -> None:
        self._pool = pool

    @classmethod
    async def connect(cls, dsn: str) -> JudgementStore:
        # `min_size`/`max_size` — `hotlists.py::HotlistStore.connect`'s own comment has the full
        # Stage 6c connection-ceiling reasoning.
        pool = await asyncpg.create_pool(dsn=dsn, min_size=1, max_size=5)
        async with pool.acquire() as conn:
            await conn.execute(_BOOTSTRAP_SQL)
        return cls(pool)

    async def close(self) -> None:
        await self._pool.close()

    async def save(self, judgement: Judgement, principal: Principal, graph: GraphPort) -> Judgement:
        """`01_DOMAIN_MODEL.md` §5's own evidence-link constraint, enforced here — the one place
        every route saving a judgement must go through — not left to a model-level validator that
        cannot distinguish a legitimate in-progress edit from a genuinely empty save.

        **Also the invisible-judgement defect's own fix.** Every `supporting` citation is checked
        against `graph` as `principal` (the author) *before* the write, not only at read: a
        citation `save` cannot positively confirm as a visible node — an `EdgeId`, a `DocumentId`,
        a typo, or a node even the author cannot see — is refused here, loudly, rather than
        accepted and left for `judgement_visible_to` to hide permanently and silently at every
        future read."""
        if not judgement.supporting:
            raise NoSupportingReferenceError(judgement.id)
        unverifiable = await _unverifiable_citations(graph, principal, judgement.supporting)
        if unverifiable:
            raise UnverifiableCitationError(judgement.id, unverifiable)
        async with self._pool.acquire() as conn:
            await conn.execute(
                "INSERT INTO judgements (id, investigation_id, owning_unit, statement, "
                "probability_band, supporting, contradicting, author, created_at, "
                "flagged_for_review, flag_reason) "
                "VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) "
                "ON CONFLICT (id) DO UPDATE SET statement = EXCLUDED.statement, "
                "probability_band = EXCLUDED.probability_band, "
                "supporting = EXCLUDED.supporting, contradicting = EXCLUDED.contradicting",
                judgement.id,
                judgement.investigation_id,
                principal.org_unit,
                judgement.statement,
                judgement.probability_band,
                judgement.supporting,
                judgement.contradicting,
                judgement.author,
                judgement.created_at,
                judgement.flagged_for_review,
                judgement.flag_reason,
            )
        return judgement

    async def get(self, judgement_id: str) -> Judgement:
        """No authorization check here — the raw record lookup, `get_authorized`'s own base, the
        same `sites.py::SiteStore.get` shape."""
        async with self._pool.acquire() as conn:
            row = await conn.fetchrow("SELECT * FROM judgements WHERE id = $1", judgement_id)
        if row is None:
            raise JudgementNotFoundError(judgement_id)
        return _row_to_judgement(row)

    async def get_authorized(self, judgement_id: str, principal: Principal) -> Judgement:
        """`owning_unit` filtered in the query itself — `tools/authorized_query_check.py`'s own
        shape, `sites.py::get_authorized`'s twin. This is the *ownership* check only; ADR-046's
        own per-citation hide rule is a separate, second check (`judgement_visible_to` below)."""
        async with self._pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT * FROM judgements WHERE id = $1 AND owning_unit = ANY($2::text[])",
                judgement_id,
                units_of(principal),
            )
        if row is None:
            raise JudgementNotFoundError(judgement_id)
        return _row_to_judgement(row)

    async def list_for_investigation(
        self, investigation_id: str, principal: Principal
    ) -> list[Judgement]:
        """`owning_unit`-scoped, the same ownership half `get_authorized` checks — ADR-046's own
        per-citation hide rule is layered on top by `list_visible_judgements`, not here."""
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT * FROM judgements WHERE investigation_id = $1 "
                "AND owning_unit = ANY($2::text[]) "
                "ORDER BY created_at",
                investigation_id,
                units_of(principal),
            )
        return [_row_to_judgement(row) for row in rows]

    async def list_citing(self, referent_id: str) -> list[Judgement]:
        """Every judgement, across every investigation and unit, whose `supporting` or
        `contradicting` list names `referent_id` — the review-flag loop's own lookup
        (`flag_judgements_citing_superseded_node`). Deliberately unscoped by `owning_unit`: a
        judgement citing a node that is being corrected must be found and flagged regardless of
        which unit owns the judgement, the same "the evaluator's own unscoped read" shape
        `06_DECISIONS.md` ADR-038's own addendum already establishes for a different mechanism —
        finding a row and disclosing it to a principal are different steps, and this function only
        ever finds and flags, never returns judgement content to an unauthorised reader."""
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT * FROM judgements WHERE $1 = ANY(supporting) OR $1 = ANY(contradicting)",
                referent_id,
            )
        return [_row_to_judgement(row) for row in rows]

    async def flag_for_review(self, judgement_id: str, *, reason: str) -> None:
        """Idempotent — flagging an already-flagged judgement a second time (a different citation
        superseded, or a second unreadable `contradicting` discovered) leaves the original
        `flag_reason` in place rather than overwriting it, so the first reason a reviewer would
        need to see is not silently lost under a second one."""
        async with self._pool.acquire() as conn:
            await conn.execute(
                "UPDATE judgements SET flagged_for_review = TRUE, "
                "flag_reason = COALESCE(flag_reason, $2) WHERE id = $1",
                judgement_id,
                reason,
            )


class IntelligenceGapStore:
    def __init__(self, pool: asyncpg.Pool) -> None:
        self._pool = pool

    @classmethod
    async def connect(cls, dsn: str) -> IntelligenceGapStore:
        pool = await asyncpg.create_pool(dsn=dsn, min_size=1, max_size=5)
        async with pool.acquire() as conn:
            await conn.execute(_BOOTSTRAP_SQL)
        return cls(pool)

    async def close(self) -> None:
        await self._pool.close()

    async def save(self, gap: IntelligenceGap, principal: Principal) -> IntelligenceGap:
        async with self._pool.acquire() as conn:
            await conn.execute(
                "INSERT INTO intelligence_gaps (id, investigation_id, owning_unit, question, "
                "raised_by, linked_entities, status, created_at) "
                "VALUES ($1, $2, $3, $4, $5, $6, $7, $8) "
                "ON CONFLICT (id) DO UPDATE SET question = EXCLUDED.question, "
                "linked_entities = EXCLUDED.linked_entities, status = EXCLUDED.status",
                gap.id,
                gap.investigation_id,
                principal.org_unit,
                gap.question,
                gap.raised_by,
                gap.linked_entities,
                gap.status,
                gap.created_at,
            )
        return gap

    async def get_authorized(self, gap_id: str, principal: Principal) -> IntelligenceGap:
        async with self._pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT * FROM intelligence_gaps WHERE id = $1 AND owning_unit = ANY($2::text[])",
                gap_id,
                units_of(principal),
            )
        if row is None:
            raise GapNotFoundError(gap_id)
        return _row_to_gap(row)

    async def list_for_investigation(
        self, investigation_id: str, principal: Principal
    ) -> list[IntelligenceGap]:
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT * FROM intelligence_gaps WHERE investigation_id = $1 "
                "AND owning_unit = ANY($2::text[]) "
                "ORDER BY created_at",
                investigation_id,
                units_of(principal),
            )
        return [_row_to_gap(row) for row in rows]


class AssumptionStore:
    def __init__(self, pool: asyncpg.Pool) -> None:
        self._pool = pool

    @classmethod
    async def connect(cls, dsn: str) -> AssumptionStore:
        pool = await asyncpg.create_pool(dsn=dsn, min_size=1, max_size=5)
        async with pool.acquire() as conn:
            await conn.execute(_BOOTSTRAP_SQL)
        return cls(pool)

    async def close(self) -> None:
        await self._pool.close()

    async def save(self, assumption: Assumption, principal: Principal) -> Assumption:
        async with self._pool.acquire() as conn:
            await conn.execute(
                "INSERT INTO assumptions (id, investigation_id, owning_unit, statement, "
                "if_false_impact, linked_judgements, created_at) "
                "VALUES ($1, $2, $3, $4, $5, $6, $7) "
                "ON CONFLICT (id) DO UPDATE SET statement = EXCLUDED.statement, "
                "if_false_impact = EXCLUDED.if_false_impact, "
                "linked_judgements = EXCLUDED.linked_judgements",
                assumption.id,
                assumption.investigation_id,
                principal.org_unit,
                assumption.statement,
                assumption.if_false_impact,
                assumption.linked_judgements,
                assumption.created_at,
            )
        return assumption

    async def get_authorized(self, assumption_id: str, principal: Principal) -> Assumption:
        async with self._pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT * FROM assumptions WHERE id = $1 AND owning_unit = ANY($2::text[])",
                assumption_id,
                units_of(principal),
            )
        if row is None:
            raise AssumptionNotFoundError(assumption_id)
        return _row_to_assumption(row)

    async def list_for_investigation(
        self, investigation_id: str, principal: Principal
    ) -> list[Assumption]:
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT * FROM assumptions WHERE investigation_id = $1 "
                "AND owning_unit = ANY($2::text[]) "
                "ORDER BY created_at",
                investigation_id,
                units_of(principal),
            )
        return [_row_to_assumption(row) for row in rows]


async def _unverifiable_citations(
    graph: GraphPort, principal: Principal, ref_ids: list[str]
) -> list[str]:
    """Every id in `ref_ids` that `GraphPort.get_node` cannot confirm as a real, visible node for
    `principal` — the same `alerts.py::evidence_available` shape, naming *which* citation failed
    rather than only that one did, so `save` (below) can refuse loudly and `judgement_visible_to`
    can still refuse silently at read for the *access*-limited case (a real node the current viewer
    specifically cannot see) that `save`'s own check, run as the author, cannot catch."""
    unverifiable: list[str] = []
    for ref_id in ref_ids:
        if await graph.get_node(ref_id, principal) is None:
            unverifiable.append(ref_id)
    return unverifiable


async def _all_visible(graph: GraphPort, principal: Principal, ref_ids: list[str]) -> bool:
    """`06_DECISIONS.md` ADR-046's own per-citation check — every id must resolve to a real,
    visible node for the whole list to count as visible. An empty list is vacuously visible
    (nothing to hide behind); callers of this function for `supporting` never pass one, since
    `JudgementStore.save` already refuses to store a judgement with no supporting references."""
    return not await _unverifiable_citations(graph, principal, ref_ids)


async def resolve_superseded_citation(
    graph: GraphPort, principal: Principal, ref_id: str
) -> str | None:
    """The successor of a citation the *system* superseded, or `None` if there isn't one.

    **Owner ruling R7, 27 September 2026 — TENTATIVE** (`06_DECISIONS.md` ADR-046's addendum has
    it in that state, pending the owner's own usability walkthrough).

    This follows the pointer `GraphPort.supersede_edge`'s own contract already told callers to
    follow — "it is expected to follow the `superseded_by` pointer, not be silently rewritten" —
    which nothing had ever done. `include_superseded=True` lifts only the superseded exclusion:
    classification and `handling_code` still apply underneath, so this cannot surface a revision
    to a principal who could not have seen the record in the first place.

    Returns `None` for an id that does not resolve even with the exclusion lifted, which is the
    genuinely-unverifiable case ADR-046's hide-in-full rule is *for*."""
    superseded = await graph.get_node(ref_id, principal, include_superseded=True)
    if superseded is None:
        return None
    return superseded.audit.superseded_by


async def citation_display_map(
    graph: GraphPort, principal: Principal, ref_ids: list[str]
) -> dict[str, str]:
    """`{old id: successor id}` for every citation this principal can only reach as a superseded
    revision. Empty for a judgement whose citations are all current, which is almost all of them —
    so the common path costs one `get_node` per citation exactly as before."""
    resolved: dict[str, str] = {}
    for ref_id in ref_ids:
        if await graph.get_node(ref_id, principal) is not None:
            continue
        successor = await resolve_superseded_citation(graph, principal, ref_id)
        if successor is not None:
            resolved[ref_id] = successor
    return resolved


async def judgement_visible_to(
    judgement: Judgement, principal: Principal, graph: GraphPort
) -> bool:
    """`06_DECISIONS.md` ADR-046: "A judgement is hidden from a viewer, in full, when that
    viewer's access does not cover at least one of its own `supporting` references." Only
    `supporting` gates visibility — an unreadable `contradicting` reference never hides the
    judgement (the companion behaviour `_flag_unreadable_contradicting_lazily` records instead).

    **Narrowed by owner ruling R7 (TENTATIVE, 27 September 2026): hide-in-full is about
    *permission*, not about supersession.** Found by running Scenario A against a rendered
    deployment through the analyst's own door — retracting a node supersedes it with a *new* id,
    the judgement's `supporting` still names the old one, and this function then read that as an
    unverifiable citation and hid the judgement entirely. The analyst was never shown the review
    flag `01_DOMAIN_MODEL.md` §5 promises; the judgement simply vanished. Two rules each correct
    alone composing into a third nobody specified.

    So a citation the *system* superseded still counts as visible — it resolves forward, and
    `list_visible_judgements` supplies the successor for display. A citation the principal is not
    *permitted* to verify still hides the judgement in full, unchanged, which is the case ADR-046
    actually analysed and decided."""
    for ref_id in judgement.supporting:
        if await graph.get_node(ref_id, principal) is not None:
            continue
        if await resolve_superseded_citation(graph, principal, ref_id) is not None:
            continue
        return False
    return True


async def _flag_unreadable_contradicting_lazily(
    judgement: Judgement, principal: Principal, graph: GraphPort, store: JudgementStore
) -> None:
    """Read-triggered, not proactively scanned — the disclosed timing gap this module's own
    docstring names. Only ever flags; never un-flags, and never blocks the read that triggered
    it — the judgement itself still renders to `principal` (it is `contradicting`, not
    `supporting`, that is unreadable)."""
    if judgement.flagged_for_review:
        return
    if not await _all_visible(graph, principal, judgement.contradicting):
        await store.flag_for_review(
            judgement.id, reason="an unreadable contradicting reference was found at read time"
        )


async def list_visible_judgements(
    store: JudgementStore, investigation_id: str, principal: Principal, graph: GraphPort
) -> list[Judgement]:
    """The one function a route should call to render the Judgements tab (§9,
    `02_GLASS_FRONTEND.md`) — composes the ownership check (`list_for_investigation`), ADR-046's
    own hide-in-full filter, and the lazy `contradicting`-unreadable flag in one pass."""
    candidates = await store.list_for_investigation(investigation_id, principal)
    visible: list[Judgement] = []
    for judgement in candidates:
        if not await judgement_visible_to(judgement, principal, graph):
            continue
        await _flag_unreadable_contradicting_lazily(judgement, principal, graph, store)
        # R7 (tentative): the citation itself is never rewritten — `supporting` keeps naming the
        # revision the analyst actually cited, because the judgement asserted something about the
        # evidence *as it stood*. What the tab renders instead is this map, computed at read time
        # and stored nowhere.
        resolved = await citation_display_map(graph, principal, judgement.supporting)
        visible.append(
            judgement.model_copy(update={"resolved_citations": resolved}) if resolved else judgement
        )
    return visible


# --- a gap's and an assumption's links, as their reader may see them (rule 3) -------------------
#
# The access fault `tests/services/api/test_assessment_links_access.py` proved (25 November 2026):
# the gaps and assumptions routes returned every stored link, so a reader was sent the id of a
# node, or of a judgement, they may not see. A link the reader may not see is now left out
# entirely: no count, no placeholder, no sign it exists. That is exactly how a judgement whose
# evidence the reader cannot see is hidden (ADR-046), and it uses the same step. Whether a node may
# be seen is the graph adapter's answer to `get_node` as the reader; the Conduit only keeps what
# that answer allows. A save is refused, as a judgement's unverifiable citation is, when the saver
# cannot confirm a link.


class UnverifiableLinkError(Exception):
    """A gap's linked entity, or an assumption's linked judgement, that the saver cannot confirm:
    absent, or there but not theirs to see. The two are refused alike, and only ids the saver sent
    are named, so the refusal tells them nothing they did not type (the judgement rule's own
    discipline, `UnverifiableCitationError`)."""

    def __init__(self, link_ids: list[str]) -> None:
        self.link_ids = link_ids
        super().__init__(
            f"link(s) {', '.join(link_ids)} could not be confirmed as something you may see "
            "in this case"
        )


async def _reference_visible(graph: GraphPort, principal: Principal, ref_id: str) -> bool:
    """One reference as `judgement_visible_to` reads each `supporting` one: visible when the graph
    gives it to this principal, or when the system superseded it and its successor resolves (owner
    ruling R7). Not permitted, or not there, is not visible."""
    if await graph.get_node(ref_id, principal) is not None:
        return True
    return await resolve_superseded_citation(graph, principal, ref_id) is not None


async def visible_judgement_ids(
    store: JudgementStore, investigation_id: str, principal: Principal, graph: GraphPort
) -> set[str]:
    """The ids of the judgements `GET .../judgements` shows this reader in this case: the same
    ownership query and ADR-046 rule as `list_visible_judgements`, without its lazy review flag
    (reading assumptions writes nothing)."""
    candidates = await store.list_for_investigation(investigation_id, principal)
    return {j.id for j in candidates if await judgement_visible_to(j, principal, graph)}


async def list_visible_gaps(
    store: IntelligenceGapStore, investigation_id: str, principal: Principal, graph: GraphPort
) -> list[IntelligenceGap]:
    """The case's gaps for this reader, each with only the linked entities they may see."""
    gaps = await store.list_for_investigation(investigation_id, principal)
    served: list[IntelligenceGap] = []
    for gap in gaps:
        kept = [
            ref for ref in gap.linked_entities if await _reference_visible(graph, principal, ref)
        ]
        served.append(gap.model_copy(update={"linked_entities": kept}))
    return served


async def list_visible_assumptions(
    store: AssumptionStore,
    judgements: JudgementStore,
    investigation_id: str,
    principal: Principal,
    graph: GraphPort,
) -> list[Assumption]:
    """The case's assumptions for this reader, each with only the linked judgements they are
    shown."""
    assumptions = await store.list_for_investigation(investigation_id, principal)
    if not any(a.linked_judgements for a in assumptions):
        return assumptions
    shown = await visible_judgement_ids(judgements, investigation_id, principal, graph)
    return [
        a.model_copy(update={"linked_judgements": [j for j in a.linked_judgements if j in shown]})
        for a in assumptions
    ]


async def confirm_gap_links(
    graph: GraphPort, principal: Principal, linked_entities: list[str]
) -> None:
    """Refuses, before anything is written, a linked entity the saver cannot confirm as a node they
    may see: the check a judgement's `supporting` citations get (`_unverifiable_citations`)."""
    unverifiable = await _unverifiable_citations(graph, principal, linked_entities)
    if unverifiable:
        raise UnverifiableLinkError(unverifiable)


async def confirm_assumption_links(
    judgements: JudgementStore,
    investigation_id: str,
    principal: Principal,
    graph: GraphPort,
    linked_judgements: list[str],
) -> None:
    """Refuses, before anything is written, a linked judgement the saver is not shown in this
    case."""
    if not linked_judgements:
        return
    shown = await visible_judgement_ids(judgements, investigation_id, principal, graph)
    unknown = [j for j in linked_judgements if j not in shown]
    if unknown:
        raise UnverifiableLinkError(unknown)


async def flag_judgements_citing_superseded_node(store: JudgementStore, node_id: str) -> list[str]:
    """The review-flag loop's own hook — `01_DOMAIN_MODEL.md` §5: "When a supporting node is later
    split, corrected or retracted, every judgement resting on it is flagged for review." Called
    immediately after a real `GraphPort.supersede_node` succeeds
    (`services/extract/writer.py::confirm_node`/`retract_node`,
    `services/api/supersede.py::submit_supersede_node`/`run_supersede_node_job`, each optionally,
    via a `judgement_store` parameter that defaults to `None` so every existing caller and test of
    those four functions is unaffected). Matches `supporting` only, per the spec's own literal
    text — a `contradicting` citation's own content change is not flagged here, a narrower,
    disclosed scope decision.

    Returns the flagged judgement ids, so a caller (a route, a test) can report exactly what was
    affected rather than trusting the write happened."""
    citing = await store.list_citing(node_id)
    flagged: list[str] = []
    for judgement in citing:
        if node_id not in judgement.supporting:
            continue
        await store.flag_for_review(judgement.id, reason=f"cited node {node_id} was superseded")
        flagged.append(judgement.id)
    return flagged


def new_judgement(
    *,
    investigation_id: str,
    statement: str,
    probability_band: str,
    supporting: list[str],
    contradicting: list[str] | None = None,
    author: str,
) -> Judgement:
    """A thin constructor, not a route — assigns `id`/`created_at` the same way every other
    `new_id()`/`datetime.now(UTC)` call site in this package already does, so a route handler
    builds the model the same way a test fixture does."""
    from conduit_common.identity import new_id

    return Judgement(
        id=new_id(),
        investigation_id=investigation_id,
        statement=statement,
        probability_band=probability_band,
        supporting=supporting,
        contradicting=contradicting or [],
        author=author,
        created_at=datetime.now(UTC),
    )


def new_gap(
    *,
    investigation_id: str,
    question: str,
    raised_by: str,
    linked_entities: list[str] | None = None,
    status: Literal["open", "tasked", "answered", "closed"] = "open",
) -> IntelligenceGap:
    """`new_judgement`'s own twin, for the same reason: a thin constructor, not a route, so Stage
    4c's route handler builds the model the same way a test fixture does."""
    from conduit_common.identity import new_id

    return IntelligenceGap(
        id=new_id(),
        investigation_id=investigation_id,
        question=question,
        raised_by=raised_by,
        linked_entities=linked_entities or [],
        status=status,
        created_at=datetime.now(UTC),
    )


def new_assumption(
    *,
    investigation_id: str,
    statement: str,
    if_false_impact: str,
    linked_judgements: list[str] | None = None,
) -> Assumption:
    """`new_judgement`'s own twin, for the same reason."""
    from conduit_common.identity import new_id

    return Assumption(
        id=new_id(),
        investigation_id=investigation_id,
        statement=statement,
        if_false_impact=if_false_impact,
        linked_judgements=linked_judgements or [],
        created_at=datetime.now(UTC),
    )


class SaveJudgementRequest(BaseModel):
    """The wire shape for the Stage 4c route (`services/api/app.py`'s own `POST
    /v1/investigations/{investigation_id}/judgements`). `investigation_id` here is *not* trusted —
    the route always uses the path's own `AuthorizedInvestigationDep`-verified id instead, the same
    "never trust a body-supplied scope over the authorized path" discipline `create_site`
    (`services/api/app.py`) already establishes; this field exists only so a caller building the
    body from `Judgement.model_dump()` does not need to strip it out first."""

    investigation_id: str
    statement: str
    probability_band: str
    supporting: list[str]
    contradicting: list[str] = []


class SaveGapRequest(BaseModel):
    """`SaveJudgementRequest`'s own twin for `IntelligenceGap` — same "path wins over body" rule."""

    investigation_id: str
    question: str
    linked_entities: list[str] = []
    status: Literal["open", "tasked", "answered", "closed"] = "open"


class SaveAssumptionRequest(BaseModel):
    """`SaveJudgementRequest`'s own twin for `Assumption` — same "path wins over body" rule."""

    investigation_id: str
    statement: str
    if_false_impact: str
    linked_judgements: list[str] = []


class JudgementListResponse(BaseModel):
    judgements: list[Judgement]


class IntelligenceGapListResponse(BaseModel):
    gaps: list[IntelligenceGap]


class AssumptionListResponse(BaseModel):
    assumptions: list[Assumption]


__all__ = [
    "AssumptionListResponse",
    "AssumptionNotFoundError",
    "AssumptionStore",
    "GapNotFoundError",
    "IntelligenceGapListResponse",
    "IntelligenceGapStore",
    "JudgementListResponse",
    "JudgementNotFoundError",
    "JudgementStore",
    "NoSupportingReferenceError",
    "SaveAssumptionRequest",
    "SaveGapRequest",
    "SaveJudgementRequest",
    "UnverifiableCitationError",
    "flag_judgements_citing_superseded_node",
    "judgement_visible_to",
    "list_visible_judgements",
    "new_assumption",
    "new_gap",
    "new_judgement",
]
