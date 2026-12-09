"""The review queue — `spec/09_INGEST_STUDIO.md` §7: "Extraction produces candidates, not graph.
The review queue is where a human turns one into the other." `extraction_candidates` is a
Postgres-backed registry, the same instance and bootstrap-on-connect pattern
`services/api/studio_recipes.py`'s `studio_recipes` table already establishes — a candidate spans
sessions and people exactly the way a recipe draft does, so it is a row from the moment extraction
runs, not Glass-side state.

**Run extraction, then persist candidates — never write to `GraphPort` here.** `run_extraction`
calls `ModelPort.extract()`, `services/extract/candidates.extract_candidates` turns the result into
`ExtractionCandidate`s, and this module stores them `pending`. Nothing in this path touches the
graph; `accept_candidate` is the one function here that does, via `services/extract/writer.
write_candidate`.

**Accept, reject and confirm/retract are four different actions, not two.** `accept`/`reject`
operate on a *candidate row* that has never touched the graph (`reject` simply marks the row and
is retained — `09_INGEST_STUDIO.md` §7 — never deleted); `confirm`/`retract`
(`services/extract/writer.py`) operate on a *graph node* `accept` already created, promoting it
from `inferred` to `asserted` or reversing that. Conflating "accept" with "confirm" would make
every accepted candidate silently asserted the moment a human first saw it, which is exactly the
automatic promotion this codebase forbids.

**No threshold or filter accept, by construction, not by a checked rule.** `09_INGEST_STUDIO.md`
§7: "No bulk accept above a confidence threshold. Not as a default, not as a setting."
`accept_candidate`/`reject_candidate` both take exactly one `candidate_id`, and the one multi-id
surface that exists — `DocumentContentService.accept_all`, ADR-108 ruling Q1's "one run is one
decision" — takes an explicit, enumerated list of ids a person looked at, never a filter, a
document-wide flag or a threshold. There is still no code path that accepts by confidence.

**A document's own raw text, since Phase 6a Stage 4.** `run_extraction`'s `text` argument used to
be discarded once candidates were built — nothing anywhere served a document's text back by id.
`document_texts` (a sibling table to `extraction_candidates`, same pool, same `owning_unit`-scoped
shape) exists for exactly one consumer: `services/api/dossier.py`'s own assembly of "message
content renders with the entity spans... highlighted in place" (`08_ACCEPTANCE_SCENARIOS.md` B6).
"""

from __future__ import annotations

import json
from collections.abc import Sequence
from contextlib import nullcontext
from datetime import UTC, datetime
from enum import StrEnum
from typing import Any, cast

import asyncpg
from pydantic import BaseModel, ConfigDict, Field
from services.extract.candidates import ExtractionCandidate, extract_candidates
from services.extract.profile import DEFAULT_CONFIDENCE_FLOOR, ExtractionProfile, build_schema
from services.extract.recognised import recognised_candidates
from services.extract.writer import write_candidate

from adapters.extract_laurium.composed import laurium_reads
from ports.graph import GraphPort
from ports.model import ModelPort
from ports.recognise import RecognisePort
from schemas.domain import Grading, Handling, NodeId, OntologySchema, Principal
from schemas.model import ExtractionRequest

from .dataset_scope import reach_clause, refuse_in_a_composite_case, view_clause

_BOOTSTRAP_SQL = """
CREATE TABLE IF NOT EXISTS extraction_candidates (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    properties TEXT NOT NULL,
    confidence DOUBLE PRECISION NOT NULL,
    model TEXT NOT NULL,
    locator TEXT NOT NULL,
    excerpt_hash TEXT NOT NULL,
    handling TEXT NOT NULL,
    status TEXT NOT NULL,
    owning_unit TEXT NOT NULL,
    created_by TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    reviewed_by TEXT,
    reviewed_at TIMESTAMPTZ,
    node_id TEXT
);
-- ADR-143 Amendment 1: a candidate kept for a mark made by hand belongs to the case's analyst
-- layer, and is read only under a case that reads it. NULL: the unit's, as before.
ALTER TABLE extraction_candidates ADD COLUMN IF NOT EXISTS dataset_id TEXT;
-- ADR-144 decision 4 (L3.2's Q2): a proposal from a case view's conversation, read only through
-- that view. NULL: read as before.
ALTER TABLE extraction_candidates ADD COLUMN IF NOT EXISTS view_id TEXT;
-- FC10 (R94; C-0529): a finding placed on a board keeps the board and the drawn item it became; a
-- dismissal keeps its reason. NULL for every row before.
ALTER TABLE extraction_candidates ADD COLUMN IF NOT EXISTS placed_board_id TEXT;
ALTER TABLE extraction_candidates ADD COLUMN IF NOT EXISTS placed_item_id TEXT;
ALTER TABLE extraction_candidates ADD COLUMN IF NOT EXISTS review_reason TEXT;
"""

# Phase 6a Stage 4 (B6, the Dossier): `run_extraction`'s own `text` argument was discarded once
# candidates were built, and nothing anywhere served a document's raw text back by id — the
# Dossier's own "message content renders... in place" (`08_ACCEPTANCE_SCENARIOS.md` B6) needs
# exactly that. A sibling table, not a new store/dependency: same pool, same
# `owning_unit`-scoped shape `extraction_candidates` already establishes.
_DOCUMENT_TEXT_BOOTSTRAP_SQL = """
CREATE TABLE IF NOT EXISTS document_texts (
    document_id TEXT PRIMARY KEY,
    text TEXT NOT NULL,
    owning_unit TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL
);
-- The search index feed's outbox for a Document's text (ADR-150 decision 3): written in the text's
-- own transaction, drained by the indexer.
CREATE TABLE IF NOT EXISTS search_text_pending (
    ref BIGSERIAL PRIMARY KEY,
    document_id TEXT NOT NULL
);
"""


class CandidateStatus(StrEnum):
    PENDING = "pending"
    ACCEPTED = "accepted"
    REJECTED = "rejected"
    #: FC10 (R94; C-0529): a document's finding a person placed on their board, where it is
    #: submitted data (Added); it is never accepted.
    PLACED = "placed"


class ExtractionCandidateNotFoundError(Exception):
    """Also raised — deliberately, not a 403 — when the candidate exists but
    `principal.org_unit` does not match `owning_unit`: the same existence-leak discipline
    `StudioRecipeNotFoundError`/`SiteNotFoundError` already apply."""


class CandidateNotPendingError(Exception):
    """Raised by `accept_candidate`/`reject_candidate` against a candidate whose `status` has
    already moved past `pending` — a candidate is reviewed exactly once."""


#: What only the engine's own writes set, by entity type (the owner's rule, 26 November 2026).
#: `object_ref` names a file in the media store, which the reader serves to whoever can see the
#: Document; `media_kind` says how that file is read.
_ENGINE_ONLY_PROPERTIES: dict[str, tuple[str, ...]] = {"Document": ("object_ref", "media_kind")}


class EngineOnlyPropertyError(Exception):
    """Raised by `accept_candidate` for a finding that would set such a property, whether the model
    extracted it or the person accepting it gave it. The words name the entity type and the
    properties only, never a value: no file's reference, dataset or marking."""

    def __init__(self, entity_type: str, names: Sequence[str]) -> None:
        super().__init__(
            f"only the platform sets {' and '.join(names)} on a {entity_type}, "
            "so this finding cannot be accepted"
        )


class DocumentNotFoundError(Exception):
    """Also raised — deliberately, not a 403 — when the document's text exists but
    `principal.org_unit` does not match its own `owning_unit`: the same existence-leak discipline
    `ExtractionCandidateNotFoundError` already applies."""


class ExtractionProfileInput(BaseModel):
    """The wire shape of `services/extract/profile.ExtractionProfile` — a `BaseModel` so FastAPI
    can validate a request body with it; `ExtractionProfile` itself stays a plain class since
    nothing about it needs (de)serialisation outside this one request boundary."""

    entity_types: list[str]
    default_confidence_floor: float = Field(default=DEFAULT_CONFIDENCE_FLOOR, ge=0.0, le=1.0)
    confidence_floors: dict[str, float] = Field(default_factory=dict)
    adapters: dict[str, dict[str, str]] = Field(default_factory=dict)

    def to_profile(self) -> ExtractionProfile:
        return ExtractionProfile(
            self.entity_types,
            default_confidence_floor=self.default_confidence_floor,
            confidence_floors=self.confidence_floors,
            adapters=self.adapters,
        )


class RunExtractionRequest(BaseModel):
    """`model` is required, not defaulted to any particular pin — `ADR-005`: extraction model
    choice is always the caller's, never this module's own opinion (`packages/schemas/model.py`'s
    own docstring makes the same point about `ExtractionRequest.model`).

    `document_id` names a Document the server already holds (the owner's A12 ruling of 5 December
    2026): an upload or an email, read in the case as the reader. The id the findings carry, their
    marking and the text are the server's own record of it, never the request's; a body still
    giving `text` or `handling` (the old contract) is refused (422), so no caller is left believing
    the text they sent was the text read."""

    model_config = ConfigDict(extra="forbid")

    document_id: str
    profile: ExtractionProfileInput
    model: str


class AcceptCandidateRequest(BaseModel):
    properties_override: dict[str, Any] | None = None


class BulkAcceptRequest(BaseModel):
    """ADR-108 ruling Q1: an explicit, enumerated list of ids a person reviewed and accepts as one
    decision. Deliberately not a filter, a document-wide flag or a confidence threshold —
    `09_INGEST_STUDIO.md` §7's ban on those stands."""

    candidate_ids: list[str]


class NodeIdResponse(BaseModel):
    node_id: NodeId


class RejectedResponse(BaseModel):
    status: str = "rejected"


#: A mark made by hand is kept with `model` "analyst:<the maker's account>" (FC10 step 1).
HAND_MODEL_PREFIX = "analyst:"


class ExtractionCandidateRecord(ExtractionCandidate):
    """`ExtractionCandidate` (`services/extract/candidates.py`) plus the review-queue's own
    lifecycle fields — a candidate before it has been accepted or rejected is still just an
    `ExtractionCandidate` with `status=pending`, so this extends rather than wraps it."""

    status: CandidateStatus
    owning_unit: str
    #: Always stored; sent only to its own holder (`as_read_by`), `None` to anyone else (rule 7).
    created_by: str | None
    created_at: datetime
    reviewed_by: str | None = None
    reviewed_at: datetime | None = None
    node_id: NodeId | None = None
    #: ADR-143 Amendment 1: set for a mark made by hand (the case's analyst layer); `None` for a
    #: model's candidate, read by the unit as before.
    dataset_id: str | None = None
    #: The case view whose conversation proposed it (ADR-144 decision 4); read only through that
    #: view (`dataset_scope.view_clause`). `None` for every other candidate.
    view_id: str | None = None
    #: FC10: the board a placed finding went to, and the drawn item it became (set once drawn).
    placed_board_id: str | None = None
    placed_item_id: str | None = None
    #: FC10: why it was dismissed, if the person said.
    review_reason: str | None = None


def as_read_by(record: ExtractionCandidateRecord, reader: Principal) -> ExtractionCandidateRecord:
    """A finding as it leaves the Conduit for `reader` (landing C3's clearance, M2, its re-check and
    the conductor's ruling on `created_by`; rules 3 and 7): a board is its maker's own, so the board
    and the item a placed finding became go to its placer alone; and an account goes to its own
    holder alone: the one that placed or dismissed it (`reviewed_by`), the one that made it
    (`created_by`), and a hand mark's maker named in its `model` (`analyst:<id>`, to anyone else
    `analyst`). A page says who by the directory's name. Every route that sends a finding sends it
    through this: the findings list and the conversation of questions."""
    update: dict[str, object] = {}
    if record.reviewed_by != reader.id:
        update.update(placed_board_id=None, placed_item_id=None, reviewed_by=None)
    if record.created_by != reader.id:
        update["created_by"] = None
        if record.model.startswith(HAND_MODEL_PREFIX):
            update["model"] = HAND_MODEL_PREFIX.rstrip(":")
    return record.model_copy(update=update) if update else record


class DismissBody(BaseModel):
    """FC10: Dismiss, with the person's reason if they give one."""

    model_config = ConfigDict(extra="forbid")

    reason: str | None = Field(default=None, max_length=500)


class PlaceFindingBody(BaseModel):
    """FC10 (R94; C-0529): *Place on the board*: which of the placer's own boards, and the marking
    and grading every drawn item is given (never defaulted for them)."""

    model_config = ConfigDict(extra="forbid")

    board_id: str = Field(min_length=1)
    marking: str = Field(min_length=1)
    grading: Grading


class DocumentFinding(ExtractionCandidateRecord):
    """A finding as the findings list says it (FC10): who placed or dismissed it, by name; and, for
    a suggestion, whether an item of its type holding one of its identifiers is already in the
    case's datasets as the reader reads them (C-0529 Q2 (a): exact; never said of what they may not
    read). `in_dataset` is `None` for a finding no longer a suggestion."""

    reviewed_by_name: str | None = None
    in_dataset: bool | None = None


def _row_to_record(row: asyncpg.Record) -> ExtractionCandidateRecord:
    data = dict(row)
    return ExtractionCandidateRecord(
        id=data["id"],
        document_id=data["document_id"],
        entity_type=data["entity_type"],
        properties=json.loads(data["properties"]),
        confidence=data["confidence"],
        model=data["model"],
        locator=data["locator"],
        excerpt_hash=data["excerpt_hash"],
        handling=Handling.model_validate(json.loads(data["handling"])),
        status=CandidateStatus(data["status"]),
        owning_unit=data["owning_unit"],
        created_by=data["created_by"],
        created_at=data["created_at"],
        reviewed_by=data["reviewed_by"],
        reviewed_at=data["reviewed_at"],
        node_id=data["node_id"],
        dataset_id=data.get("dataset_id"),
        view_id=data.get("view_id"),
        placed_board_id=data.get("placed_board_id"),
        placed_item_id=data.get("placed_item_id"),
        review_reason=data.get("review_reason"),
    )


class ExtractionCandidateStore:
    def __init__(self, pool: asyncpg.Pool) -> None:
        self._pool = pool

    @classmethod
    async def connect(cls, dsn: str) -> ExtractionCandidateStore:
        # `min_size`/`max_size` — `hotlists.py::HotlistStore.connect`'s own comment has the full
        # Stage 6c connection-ceiling reasoning.
        pool = await asyncpg.create_pool(dsn=dsn, min_size=1, max_size=5)
        async with pool.acquire() as conn:
            await conn.execute(_BOOTSTRAP_SQL)
            await conn.execute(_DOCUMENT_TEXT_BOOTSTRAP_SQL)
        return cls(pool)

    async def close(self) -> None:
        await self._pool.close()

    async def store(
        self,
        candidates: list[ExtractionCandidate],
        principal: Principal,
        *,
        dataset_id: str | None = None,
        view_id: str | None = None,
    ) -> list[ExtractionCandidateRecord]:
        now = datetime.now(UTC)
        records = [
            ExtractionCandidateRecord(
                **candidate.model_dump(),
                status=CandidateStatus.PENDING,
                owning_unit=principal.org_unit,
                created_by=principal.id,
                created_at=now,
                dataset_id=dataset_id,
                view_id=view_id,
            )
            for candidate in candidates
        ]
        if not records:
            return records
        async with self._pool.acquire() as conn:
            await conn.executemany(
                "INSERT INTO extraction_candidates (id, document_id, entity_type, properties, "
                "confidence, model, locator, excerpt_hash, handling, status, owning_unit, "
                "created_by, created_at, dataset_id, view_id) VALUES ($1, $2, $3, $4, $5, $6, $7, "
                "$8, $9, $10, $11, $12, $13, $14, $15)",
                [
                    (
                        r.id,
                        r.document_id,
                        r.entity_type,
                        json.dumps(r.properties),
                        r.confidence,
                        r.model,
                        r.locator,
                        r.excerpt_hash,
                        r.handling.model_dump_json(),
                        r.status.value,
                        r.owning_unit,
                        r.created_by,
                        r.created_at,
                        r.dataset_id,
                        r.view_id,
                    )
                    for r in records
                ],
            )
        return records

    async def list_for_document(
        self, document_id: str, principal: Principal
    ) -> list[ExtractionCandidateRecord]:
        """Scoped to `principal.org_unit` — a candidate row is Postgres state with no `Handling`
        of its own to filter by (it has never touched `GraphPort`), so `owning_unit` is this
        store's own access boundary, the same as `StudioRecipeStore.list_drafts`. A mark made by
        hand is kept in its case's analyst layer, and read only under a case that reads it
        (ADR-143 Amendment 1, `reach_clause`)."""
        reach, params = reach_clause(principal, 3)
        in_view, view_params = view_clause(3 + len(params))
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT * FROM extraction_candidates WHERE document_id = $1 "
                "AND owning_unit = ANY($2::text[])"
                f"{reach}{in_view} ORDER BY created_at",
                document_id,
                principal.units,
                *params,
                *view_params,
            )
        return [_row_to_record(row) for row in rows]

    async def get_authorized(
        self, candidate_id: str, principal: Principal
    ) -> ExtractionCandidateRecord:
        """`owning_unit` is filtered in the query itself, not after fetch — the same
        `list_for_document`'s own shape, and the same access-control-in-the-adapter reasoning
        even though this store
        is Conduit-internal Postgres, not one of the four ports: a bare `SELECT *` pulls every
        column of a candidate derived from an intelligence document into process memory for a
        principal who is not cleared for it, before anything checks, from where it can reach a log
        line, an exception trace or a debugger. the units in the `WHERE` mean that row is never
        fetched at all for a principal outside it — existence and content are refused by the same
        query, not a query followed by a Python-side check that already holds what it's about to
        reject. The same case limit as `list_for_document`."""
        reach, params = reach_clause(principal, 3)
        in_view, view_params = view_clause(3 + len(params))
        async with self._pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT * FROM extraction_candidates WHERE id = $1 "
                "AND owning_unit = ANY($2::text[])"
                f"{reach}{in_view}",
                candidate_id,
                principal.units,
                *params,
                *view_params,
            )
        if row is None:
            raise ExtractionCandidateNotFoundError(candidate_id)
        return _row_to_record(row)

    async def mark_reviewed(
        self,
        candidate_id: str,
        principal: Principal,
        *,
        status: CandidateStatus,
        node_id: NodeId | None,
        reason: str | None = None,
    ) -> None:
        """A finding reviewed once (FC10): only from pending, in the one `UPDATE`, so two reviews at
        once never both land; the loser is `CandidateNotPendingError`."""
        async with self._pool.acquire() as conn:
            done = await conn.execute(
                "UPDATE extraction_candidates SET status = $1, reviewed_by = $2, "
                "reviewed_at = $3, node_id = $4, review_reason = $5 "
                "WHERE id = $6 AND status = 'pending'",
                status.value,
                principal.id,
                datetime.now(UTC),
                node_id,
                reason,
                candidate_id,
            )
        if done != "UPDATE 1":
            raise CandidateNotPendingError(candidate_id)

    async def claim_placement(
        self, candidate_id: str, principal: Principal, *, board_id: str
    ) -> None:
        """FC10: the finding taken for placing on `board_id` by `principal`, only from pending, in
        one `UPDATE`: of two places at once, one claims and the other is `CandidateNotPendingError`.
        The caller has already read it as `principal` (`get_authorized`)."""
        async with self._pool.acquire() as conn:
            done = await conn.execute(
                "UPDATE extraction_candidates SET status = 'placed', reviewed_by = $1, "
                "reviewed_at = $2, placed_board_id = $3 WHERE id = $4 AND status = 'pending'",
                principal.id,
                datetime.now(UTC),
                board_id,
                candidate_id,
            )
        if done != "UPDATE 1":
            raise CandidateNotPendingError(candidate_id)

    async def set_placed_item(self, candidate_id: str, item_id: str) -> None:
        """FC10: the drawn item a claimed finding became; from then on the placement stands."""
        async with self._pool.acquire() as conn:
            await conn.execute(
                "UPDATE extraction_candidates SET placed_item_id = $1 "
                "WHERE id = $2 AND status = 'placed' AND placed_item_id IS NULL",
                item_id,
                candidate_id,
            )

    async def give_back_placement(self, candidate_id: str) -> None:
        """FC10: a claim whose drawing was refused or failed is a suggestion again; one already
        drawn (`placed_item_id` set) is left as it is."""
        async with self._pool.acquire() as conn:
            await conn.execute(
                "UPDATE extraction_candidates SET status = 'pending', reviewed_by = NULL, "
                "reviewed_at = NULL, placed_board_id = NULL "
                "WHERE id = $1 AND status = 'placed' AND placed_item_id IS NULL",
                candidate_id,
            )

    async def store_document_text(self, document_id: str, text: str, principal: Principal) -> None:
        """Upsert, not insert-only — `run_extraction` re-run against the same `document_id` (a
        different profile, a second model) re-stores the same text rather than failing on a
        primary-key conflict a caller has no reason to expect from an idempotent-looking action."""
        async with self._pool.acquire() as conn, conn.transaction():
            await conn.execute(
                "INSERT INTO document_texts (document_id, text, owning_unit, created_at) "
                "VALUES ($1, $2, $3, $4) ON CONFLICT (document_id) DO UPDATE SET "
                "text = EXCLUDED.text, owning_unit = EXCLUDED.owning_unit, "
                "created_at = EXCLUDED.created_at",
                document_id,
                text,
                principal.org_unit,
                datetime.now(UTC),
            )
            # ADR-150 decision 3: the text's own search document follows, in this transaction.
            await conn.execute(
                "INSERT INTO search_text_pending (document_id) VALUES ($1)", document_id
            )

    # --- the search index feed's reads (ADR-150): the indexer's alone, never a route's ----------

    async def pending_text_index(self, limit: int) -> list[tuple[int, str]]:
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT ref, document_id FROM search_text_pending ORDER BY ref LIMIT $1", limit
            )
        return [(int(r["ref"]), str(r["document_id"])) for r in rows]

    async def clear_pending_text_index(self, refs: Sequence[int]) -> None:
        async with self._pool.acquire() as conn:
            await conn.execute("DELETE FROM search_text_pending WHERE ref = ANY($1)", list(refs))

    async def texts_for_index(self, document_ids: Sequence[str]) -> dict[str, tuple[str, str]]:
        """Each Document's text and the unit that may read it, unfiltered, for the indexer alone
        (ADR-150 decision 3): the text's document carries the unit, and the query side filters by
        it as `get_document_text` does."""
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT document_id, text, owning_unit FROM document_texts "
                "WHERE document_id = ANY($1)",
                list(document_ids),
            )
        return {str(r["document_id"]): (str(r["text"]), str(r["owning_unit"])) for r in rows}

    async def get_document_text(self, document_id: str, principal: Principal) -> str:
        """The reader's units in the query's `WHERE` itself, the same `get_authorized` shape —
        existence and content refused by the same query, not a fetch followed by a check."""
        async with self._pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT text FROM document_texts WHERE document_id = $1 "
                "AND owning_unit = ANY($2::text[])",
                document_id,
                principal.units,
            )
        if row is None:
            raise DocumentNotFoundError(document_id)
        return cast(str, row["text"])


async def run_extraction(
    model: ModelPort,
    ontology: OntologySchema,
    store: ExtractionCandidateStore,
    *,
    document_id: str,
    text: str,
    profile: ExtractionProfile,
    handling: Handling,
    principal: Principal,
    extraction_model: str,
    datasets: Sequence[str] | None = None,
    dataset_id: str | None = None,
    window_chars: int = 40_000,
    overlap_chars: int = 2_000,
    laurium_may_read: bool = False,
) -> list[ExtractionCandidateRecord]:
    """`09_INGEST_STUDIO.md` §4 end to end: builds the schema from the profile, calls
    `ModelPort.extract()`, turns the result into candidates, and persists them `pending` — no
    graph write anywhere in this function (`module docstring`).

    Also persists `text` itself (`store_document_text`, Phase 6a Stage 4) — previously discarded
    the moment candidates were built, leaving nothing for the Dossier's own "message content
    renders... in place" to render against.

    A text longer than one window (`WINDOW_CHARS`) is read window by window, overlapping, and the
    findings joined, each located in the whole text (ADR-095 decision 2): nothing is cut unread."""
    schema = build_schema(profile, ontology)
    candidates: list[ExtractionCandidate] = []
    seen: set[tuple[str, str]] = set()
    for offset, window in text_windows(text, window_chars, overlap_chars):
        # ADR-135 Amendment 9: document extraction into the review queue is the one call Laurium
        # serves, when the deployment chose it; its route alone passes `laurium_may_read`. Email
        # extraction and a document's content call this too, and stay Deep read.
        with laurium_reads() if laurium_may_read else nullcontext():
            result = await model.extract(
                ExtractionRequest(
                    document_id=document_id,
                    text=window,
                    json_schema=schema,
                    model=extraction_model,
                    handling=handling,
                    # ADR-136: the datasets the text comes from; not given is `none`.
                    datasets=list(datasets) if datasets is not None else None,
                )
            )
        for found in extract_candidates(result, profile, ontology, window, handling):
            located = _shifted(found, offset)
            key = (located.entity_type, located.locator)
            if key not in seen:  # a mention inside the overlap is seen by both windows
                seen.add(key)
                candidates.append(located)
    await store.store_document_text(document_id, text, principal)
    # `dataset_id`: the review queue keeps a finding in its Document's dataset (the review of 5
    # December 2026, M1), so no finding is left with none, in reach of every case.
    return await store.store(candidates, principal, dataset_id=dataset_id)


#: ADR-098 decision 2: how much text one call to the recogniser reads (its sidecar refuses past
#: 200,000 characters) and how much two windows share, so a name across a boundary is whole in one.
RECOGNISE_WINDOW_CHARS = 100_000
RECOGNISE_OVERLAP_CHARS = 1_000


async def run_recognition(
    recogniser: RecognisePort,
    ontology: OntologySchema,
    store: ExtractionCandidateStore,
    *,
    document_id: str,
    text: str,
    handling: Handling,
    principal: Principal,
) -> list[ExtractionCandidateRecord]:
    """The fast pass (ADR-098 decision 2): the recogniser's findings as pending candidates, the
    same review queue the model's go to, and the text kept for the reader's marks. A long text is
    read window by window and each finding located in the whole; a mention in the overlap counts
    once. Nothing reaches the graph here (rule 5)."""
    found: list[ExtractionCandidate] = []
    seen: set[tuple[str, str]] = set()
    for offset, window in text_windows(text, RECOGNISE_WINDOW_CHARS, RECOGNISE_OVERLAP_CHARS):
        result = await recogniser.recognise(window)
        for candidate in recognised_candidates(result, window, document_id, handling, ontology):
            located = _shifted(candidate, offset)
            key = (located.entity_type, located.locator)
            if key not in seen:
                seen.add(key)
                found.append(located)
    await store.store_document_text(document_id, text, principal)
    return await store.store(found, principal)


#: ADR-095 decision 2: how much text one extraction call reads, and how much two neighbouring
#: windows share, so a name across a boundary is whole in one of them. About 11,000 tokens of
#: English, well inside the 32,768-token context the extraction model is served with, which also
#: holds the schema and the answer. `run_extraction`'s defaults are these.
WINDOW_CHARS = 40_000
OVERLAP_CHARS = 2_000


def text_windows(text: str, window_chars: int, overlap_chars: int) -> list[tuple[int, str]]:
    """`text` as overlapping windows, each with its offset; every character is in one of them."""
    if len(text) <= window_chars:
        return [(0, text)]
    step = window_chars - overlap_chars
    starts = range(0, len(text) - overlap_chars, step)
    return [(start, text[start : start + window_chars]) for start in starts]


def _shifted(candidate: ExtractionCandidate, offset: int) -> ExtractionCandidate:
    """A candidate found in a window, its character span made a span of the whole text."""
    if offset == 0:
        return candidate
    start, end = candidate.locator.removeprefix("char span ").split("-")
    return candidate.model_copy(
        update={"locator": f"char span {int(start) + offset}-{int(end) + offset}"}
    )


async def accept_candidate(
    store: ExtractionCandidateStore,
    graph: GraphPort,
    candidate_id: str,
    principal: Principal,
    *,
    properties_override: dict[str, Any] | None = None,
) -> NodeId:
    """`09_INGEST_STUDIO.md` §7's "Edit" is folded into "Accept" here, as an optional property
    override applied on top of the candidate's own extracted+adapter-normalised properties — a
    deliberately minimal shape rather than a second, stateful draft-edit round trip (a
    disclosed gap). Writes through a fresh transaction, following the
    same begin/commit-or-rollback shape `services/api/working_set/service.py`'s manual
    link/split already established.

    Every accept path comes here, so the engine-only properties are refused here, on the properties
    as they would be written (`EngineOnlyPropertyError`)."""
    record = await store.get_authorized(candidate_id, principal)
    # ADR-099 Amendment 15: every accept path comes here (a document's, an email's, a question's),
    # and a composite is read-only; refused once the finding is read, before anything is written.
    await refuse_in_a_composite_case()
    if record.status is not CandidateStatus.PENDING:
        raise CandidateNotPendingError(candidate_id)

    properties = {**record.properties, **(properties_override or {})}
    # The key, not its value: a null is the caller setting it too.
    guarded = _ENGINE_ONLY_PROPERTIES.get(record.entity_type, ())
    if engine_only := [name for name in guarded if name in properties]:
        raise EngineOnlyPropertyError(record.entity_type, engine_only)

    candidate = ExtractionCandidate(
        id=record.id,
        document_id=record.document_id,
        entity_type=record.entity_type,
        properties=properties,
        confidence=record.confidence,
        model=record.model,
        locator=record.locator,
        excerpt_hash=record.excerpt_hash,
        handling=record.handling,
    )

    tx = await graph.begin_transaction()
    try:
        node_id = await write_candidate(graph, candidate, created_by=principal.id, tx=tx)
    except Exception:
        await graph.rollback_transaction(tx)
        raise
    await graph.commit_transaction(tx)

    await store.mark_reviewed(
        candidate_id, principal, status=CandidateStatus.ACCEPTED, node_id=node_id
    )
    return node_id


async def reject_candidate(
    store: ExtractionCandidateStore,
    candidate_id: str,
    principal: Principal,
    *,
    reason: str | None = None,
) -> None:
    """Dismiss (FC10's word for it): marked so, with who and, if given, why; nothing written."""
    record = await store.get_authorized(candidate_id, principal)
    await refuse_in_a_composite_case()  # ADR-099 Amendment 15
    if record.status is not CandidateStatus.PENDING:
        raise CandidateNotPendingError(candidate_id)
    await store.mark_reviewed(
        candidate_id, principal, status=CandidateStatus.REJECTED, node_id=None, reason=reason
    )


__all__ = [
    "AcceptCandidateRequest",
    "CandidateNotPendingError",
    "CandidateStatus",
    "DismissBody",
    "DocumentFinding",
    "PlaceFindingBody",
    "DocumentNotFoundError",
    "EngineOnlyPropertyError",
    "ExtractionCandidateNotFoundError",
    "ExtractionCandidateRecord",
    "ExtractionCandidateStore",
    "ExtractionProfileInput",
    "NodeIdResponse",
    "RejectedResponse",
    "RunExtractionRequest",
    "accept_candidate",
    "as_read_by",
    "reject_candidate",
    "run_extraction",
    "run_recognition",
]
