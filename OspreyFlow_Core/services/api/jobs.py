"""A minimal job queue — `spec/03_CONDUIT_MIDDLEWARE.md` §2: "Queue is
Valkey Streams in `local-lite`... Job state, progress and failure are
first-class: every job is addressable, has a progress stream, and reports
partial results where partial results are meaningful." `GET /v1/jobs/{id}/
events` (§3.3) is the read side this backs; `PatternQuery`'s "large
results return a job id" is the existing pattern this reuses rather than
inventing a second shape (§3.3, the same pattern `supersede_node`
already set).

**Deliberately not a `QueuePort`.** `03_CONDUIT_MIDDLEWARE.md` §2 names a
`QueuePort` behind which Valkey Streams and NATS JetStream (`cluster`)
are interchangeable, but that is a fourth-tier-crossing abstraction on the
same footing as `GraphPort`/`AnalyticsPort`/`ComputePort`/`ModelPort` —
ADR-001 names exactly those four as the ports separating the tiers, and a
`QueuePort` is not one of them. This module is Conduit-internal plumbing
for one worker pool's job shape, not a new Vault-crossing boundary, so it
gets a focused test module (`tests/services/api/test_worker.py`, which
exercises `JobQueue` directly) rather than a `tests/conformance/` suite.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any, Literal

from pydantic import BaseModel
from valkey.asyncio import Valkey

from conduit_common.identity import new_id
from conduit_common.valkey_compat import reply as _reply

JobState = Literal["pending", "running", "done", "failed"]

#: A day, as `03_CONDUIT_MIDDLEWARE.md` §4 once gave a working set (it no longer expires: a case's
#: items stay until removed, R96): a job record is not the case's, and does not live on unwatched.
JOB_TTL_SECONDS = 24 * 60 * 60


class JobRecord(BaseModel):
    id: str
    job_type: str
    state: JobState
    submitted_at: datetime
    payload: dict[str, Any]
    result: dict[str, Any] | None = None
    error: str | None = None
    #: A running job's stage, in words a person can read (ADR-151 decision 4); kept through each
    #: later state change.
    progress: str | None = None
    #: When a worker took it (ADR-151: a job still running long past its own limit was abandoned by
    #: a worker that stopped, since nothing reclaims a pending entry).
    started_at: datetime | None = None


def _job_key(job_id: str) -> str:
    return f"job:{job_id}"


def _queue_key(job_type: str) -> str:
    return f"jobs:{job_type}"


class JobQueue:
    """One Valkey Stream per `job_type` (`jobs:{job_type}`) carries the
    work items; `job:{id}` is a JSON hash-of-one carrying status, polled
    by `GET /v1/jobs/{id}/events` rather than pushed — this phase does not
    yet have a caller needing the SSE progress stream `03_CONDUIT_MIDDLEWARE
    .md` §3.3 also names, so `JobRecord` is written whole on each state
    change rather than as an incremental progress log."""

    def __init__(self, client: Valkey) -> None:
        self._client = client

    def stream_key(self, job_type: str) -> str:
        """The Valkey Stream key a `job_type`'s entries live on — exposed so
        `services/api/worker.py`'s consumer-group loop reads from exactly
        the key `submit` writes to, without duplicating the naming
        convention in a second module."""
        return _queue_key(job_type)

    async def submit(
        self, job_type: str, payload: dict[str, Any], *, job_id: str | None = None
    ) -> str:
        """`job_id` is given by a caller that must name the job before it is queued (ADR-151's
        one-at-a-time claim); otherwise a new one is made."""
        job_id = job_id or new_id()
        record = JobRecord(
            id=job_id,
            job_type=job_type,
            state="pending",
            submitted_at=datetime.now(UTC),
            payload=payload,
        )
        await self._save(record)
        await _reply(self._client.xadd(_queue_key(job_type), {"job_id": job_id}))
        return job_id

    async def get_status(self, job_id: str) -> JobRecord | None:
        raw = await _reply(self._client.get(_job_key(job_id)))
        if raw is None:
            return None
        return JobRecord.model_validate_json(raw)

    async def mark_running(self, job_id: str) -> None:
        await self._transition(job_id, state="running")
        existing = await self.get_status(job_id)
        if existing is not None:
            await self._save(existing.model_copy(update={"started_at": datetime.now(UTC)}))

    async def mark_done(self, job_id: str, result: dict[str, Any]) -> None:
        await self._transition(job_id, state="done", result=result)

    async def mark_failed(self, job_id: str, error: str) -> None:
        await self._transition(job_id, state="failed", error=error)

    async def mark_progress(self, job_id: str, progress: str) -> None:
        """A running job's stage, written whole as every change is (ADR-151 decision 4)."""
        existing = await self.get_status(job_id)
        if existing is None:
            raise KeyError(f"no job record for {job_id!r}")
        await self._save(existing.model_copy(update={"progress": progress}))

    async def _transition(
        self,
        job_id: str,
        *,
        state: JobState,
        result: dict[str, Any] | None = None,
        error: str | None = None,
    ) -> None:
        existing = await self.get_status(job_id)
        if existing is None:
            raise KeyError(f"no job record for {job_id!r}")
        updated = existing.model_copy(update={"state": state, "result": result, "error": error})
        await self._save(updated)

    async def _save(self, record: JobRecord) -> None:
        await _reply(
            self._client.set(_job_key(record.id), record.model_dump_json(), ex=JOB_TTL_SECONDS)
        )
