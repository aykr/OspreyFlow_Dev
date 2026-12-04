"""The job worker's graph carries every dataset's live types, as the Conduit's does (security batch
S9; batch 1's ready report, item 4; ADR-140 Amendment 24, draft, decision 6; backlog B1).

A job (a merge, a supersede) writes a node of a dataset's own type through the worker's graph; the
graph adapter refuses a type absent from the schema applied to it. The Conduit wraps its graph in
`DatasetTypesGraph` and learns each live model at start, at *Make live* and at each run's start;
the worker did none of it, so a worker started before a type's *Make live* refused every job on
that type until it restarted.

What a mistake would do, and the case that catches it:
- the worker's graph not wrapped, or no live model learnt at start:
  `test_the_worker_graph_starts_with_every_live_model`;
- a type made live after the worker started not learnt before its next job:
  `test_a_type_made_live_after_the_worker_started_is_in_the_schema_before_the_next_job`;
- the worker's own `main` building its graph some other way: `test_worker_main_builds_its_graph_so`.
"""

from __future__ import annotations

import inspect
from types import SimpleNamespace
from typing import Any

from services.api import worker_main
from services.api.target_models import CORE_TYPES_FOR_TESTS, InMemoryTargetModelStore
from services.api.worker import JobWorker, worker_graph

from ontology.loader import load_default_ontology
from schemas.dataset_model import ModelExtension, TargetModelDraftInput
from schemas.domain import OntologySchema, Principal

ENGINEER = Principal(id="d.engineer", clearance="OFFICIAL", org_unit="unit-1")
BERTH = ModelExtension(name="Berth", kind="entity_type", added_in=1, pole_class="location")
QUAY = ModelExtension(name="Quay", kind="entity_type", added_in=1, pole_class="location")


class _Graph:
    """Each schema applied, in order, and a transaction that does nothing."""

    def __init__(self) -> None:
        self.applied: list[OntologySchema] = []

    async def apply_schema(self, schema: OntologySchema) -> str:
        self.applied.append(schema)
        return "applied"

    async def begin_transaction(self) -> str:
        return "tx"

    async def commit_transaction(self, tx: Any) -> None:
        return None

    async def rollback_transaction(self, tx: Any) -> None:
        return None


class _Jobs:
    def __init__(self) -> None:
        self.done: list[str] = []

    async def get_status(self, job_id: str) -> Any:
        return SimpleNamespace(payload={"job": job_id})

    async def mark_running(self, job_id: str) -> None:
        return None

    async def mark_done(self, job_id: str, result: Any) -> None:
        self.done.append(job_id)

    async def mark_failed(self, job_id: str, error: str) -> None:
        raise AssertionError(error)


def _names(schema: OntologySchema) -> set[str]:
    return {t.name for t in schema.entity_types}


async def _live(store: InMemoryTargetModelStore, dataset: str, ext: ModelExtension) -> None:
    await store.open_draft(dataset, ENGINEER)
    await store.save_draft(dataset, TargetModelDraftInput(extensions=[ext]), ENGINEER)
    live = [m for m in await store.versions(dataset) if m.state == "draft"]
    await store.make_live(dataset, live[-1].version, ENGINEER)


async def test_the_worker_graph_starts_with_every_live_model() -> None:
    store = InMemoryTargetModelStore(core_types=CORE_TYPES_FOR_TESTS)
    await _live(store, "ds-a", BERTH)
    inner = _Graph()
    _, before_each = await worker_graph(inner, load_default_ontology(), store)
    assert {"Berth", "Person"} <= _names(inner.applied[-1])
    assert callable(before_each)


async def test_a_type_made_live_after_the_worker_started_is_in_the_schema_before_the_next_job() -> (
    None
):
    store = InMemoryTargetModelStore(core_types=CORE_TYPES_FOR_TESTS)
    inner = _Graph()
    graph, before_each = await worker_graph(inner, load_default_ontology(), store)
    seen: list[set[str]] = []

    async def handler(payload: Any, *, graph: Any, tx: Any) -> dict[str, str]:
        # What the store would judge this job's write against.
        seen.append(_names(inner.applied[-1]))
        return {}

    jobs = _Jobs()
    worker = JobWorker(None, jobs, graph, before_each=before_each)  # type: ignore[arg-type]
    await _live(store, "ds-b", QUAY)  # made live after the worker started
    await worker._process("merge", "job-1", handler)
    assert jobs.done == ["job-1"]
    assert "Quay" in seen[0]


def test_worker_main_builds_its_graph_so() -> None:
    """The process itself: `main` builds its graph through `worker_graph` and gives the worker its
    step, not a bare adapter."""
    source = inspect.getsource(worker_main.main)
    assert "worker_graph(" in source
    assert "before_each=" in source


class _FailingJobs(_Jobs):
    """Records a failed job instead of refusing it."""

    def __init__(self) -> None:
        super().__init__()
        self.failed: list[tuple[str, str]] = []

    async def mark_failed(self, job_id: str, error: str) -> None:
        self.failed.append((job_id, error))


async def test_a_learn_that_fails_marks_the_job_failed_not_stuck_running() -> None:
    """The security batch's review, item 4: `before_each` (a Postgres read, then perhaps a schema
    apply) ran after `mark_running` and outside the job's `try`, so a failure left the job running
    for ever, its stream entry never acknowledged. It now fails the job, as a handler's failure
    does, and the handler is never called."""
    called: list[str] = []

    async def handler(payload: Any, *, graph: Any, tx: Any) -> dict[str, str]:
        called.append("handler")
        return {}

    async def learn_fails() -> None:
        raise ConnectionError("the model store could not be read")

    jobs = _FailingJobs()
    worker = JobWorker(None, jobs, _Graph(), before_each=learn_fails)  # type: ignore[arg-type]
    await worker._process("merge", "job-1", handler)
    assert [job for job, _ in jobs.failed] == ["job-1"]
    assert "could not be read" in jobs.failed[0][1]
    assert (jobs.done, called) == ([], [])
