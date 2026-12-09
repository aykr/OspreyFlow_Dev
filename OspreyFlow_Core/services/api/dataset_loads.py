"""The whole-dataset load (slice IS6b1; the owner's word of 29 November 2026 and his answers L1 to
L8 of that day; ADR-141 Amendment 2 points 1 and 2, and Amendment 4, approved by the owner and not
yet applied; `spec/09_INGEST_STUDIO.md` section 1.2, "The whole-dataset load").

A person starts a load of a dataset from a case. It runs **the pipelines of the dataset the
starter can see** (`pipelines_of` over their own listing, as the dataset map reads them), **each at
its deployed version, one at a time, in the stored order, as the starter**, through
`run_recipe_as`'s two halves (`begin_run`, `continue_run`) with the trigger `dataset_load`,
under every refusal Run now has.

**The rules, each a function below, so its test can remove it alone:**

- **The order's number** (`refuse_an_order_that_moved_on`): the start names the number of the
  stored order the person read; any other number, behind or ahead, is refused in words, with
  nothing run.
- **An order through a pipeline the starter cannot see** (`refuse_an_order_through_hidden`): any
  stored link from a pipeline the load would run to an identifier that is not one of the starter's
  pipelines of this dataset refuses the whole load, before anything runs, in **one sentence**
  (`HIDDEN_ORDER_REFUSAL`) that names no pipeline and counts none, the same whatever the hidden part
  is. That one test covers "directly or through others": a chain through the starter's own
  pipelines reaches the hidden one by its own direct link, and a chain through a hidden one starts
  with a direct link to it. A link to an identifier no pipeline has any longer refuses in the same
  words, since telling the two apart would say which hidden pipelines exist (rule 3). It is judged
  on the stored links and the listing alone, before any pipeline is read for its version, so the
  reads and their timing are the same whatever is hidden. A hidden pipeline that only runs after
  the starter's is a link held by a pipeline not in the plan, and is never looked at.
- **A cycle among the starter's own** (`refuse_a_visible_cycle`): refused in the save's words
  naming the pipelines in it (`refuse_a_cycle`), 422 `run_order_cycle`.
- **The plan** (`plan_steps`): each pipeline mapped to its deployed version (never the status of
  the listing, which is the latest version, a draft for a reopened pipeline), or "not run: not
  deployed"; one whose source is above the starter's clearance is "not run" in Run now's words.
- **The order of running** (`order_of_running`): one at a time; a pipeline is ready when every
  pipeline it runs after has run; among the ready ones, by name with case ignored, then by
  identifier (Kahn's order with that key). With no order stored, all run by name.
- **What a failure stops** (`waits_for`): a pipeline that failed, was refused at its own start (a
  quota, files changed since Test) or is not deployed stops only the pipelines set to run after it,
  directly or through another; each says which of the pipelines it runs after it waited for.
- **One load at a time** of one unit's pipelines in a dataset (`DatasetLoadStore.start`): a second
  start while one is running is refused, naming who started it and when; another unit's load is
  neither checked nor named. A running load whose heartbeat is older than `HEARTBEAT_BOUND` (its
  Conduit stopped part way) does not hold the next one.

**The record** is written before the first run (every step "waiting"), each step again as it
starts ("running") and as it ends, and the load once more when it finishes, so a load that dies
part way shows where. A refused start leaves no record, only its audit entry.
"""

from __future__ import annotations

import asyncio
import base64
import contextlib
import heapq
import json
import logging
from collections.abc import Awaitable, Callable, Collection, Iterable, Mapping, Sequence
from dataclasses import asdict, dataclass, field, replace
from datetime import UTC, datetime, timedelta
from typing import Any, ClassVar, Literal, Protocol

import asyncpg

from conduit_common.identity import new_id
from ontology.handling import HandlingScheme, principal_may_view
from schemas.dataset_load import (
    DatasetLoadReport,
    DatasetLoadSeed,
    DatasetLoadStepView,
    DatasetLoadSummary,
)
from schemas.domain import Handling, Principal
from schemas.ingest import StudioRecipeDraft
from schemas.units import unit_among

from .dataset_run_order import (
    RunOrderRefused,
    StoredRunOrder,
    links_the_reader_sees,
    pipelines_of,
    refuse_a_cycle,
)
from .recipe_run import RecipeRunDeps, begin_run, continue_run
from .run_quotas import QuotaRefused
from .run_source import SourceChangedSinceVerifyError
from .studio_map import resolve_source_handling

log = logging.getLogger(__name__)

#: The one sentence for every order through a pipeline the starter cannot see (Amendment 4 item 6;
#: the owner's answer L4 (a)): it names no pipeline, counts none, and is the same whatever is
#: hidden.
HIDDEN_ORDER_REFUSAL = (
    "This dataset cannot be loaded as a whole by you. Its run order depends on work you cannot "
    "start. Ask the people who manage the dataset."
)

#: Run now's words for a source above the loader's clearance
#: (`app._source_above_clearance_handler`).
ABOVE_CLEARANCE = (
    "This source is marked above your clearance, so you cannot load it. A loader cleared for its "
    "marking must run it."
)
HANDLING_INCOMPLETE = (
    "This pipeline's source has no complete marking, so it cannot be loaded. Complete its marking "
    "and deploy it again."
)

#: How often a running load writes its heartbeat, whatever its step is doing.
HEARTBEAT_EVERY = timedelta(seconds=60)
#: A running load whose last heartbeat is older than this is read as "did not finish" and does not
#: hold the next start. **Why this bound:** the heartbeat is written every `HEARTBEAT_EVERY` while a
#: load's task is alive, on its own timer, whatever a pipeline's run is doing, so a slow pipeline
#: never lets it go stale; thirty beats missed in a row means the task, or its Conduit, is gone. The
#: bound is not the length of a run (the ledger's runs have no ceiling), so it holds for any run.
HEARTBEAT_BOUND = timedelta(minutes=30)

StepOutcome = Literal["waiting", "running", "ran", "failed", "not_run"]
#: Why a step was not run, or failed: `not_deployed`, `waits_for` (a pipeline it runs after did not
#: run), `refused` (its own start refused: a quota, an incomplete marking), `files_changed` (since
#: Test), `above_clearance`, `failed` (the run failed).
StepReason = Literal[
    "not_deployed", "waits_for", "refused", "files_changed", "above_clearance", "failed"
]
LoadStatus = Literal["running", "finished"]


class DatasetLoadRefused(Exception):
    """A start refused in words, before anything ran and with no load recorded. `reason` is the
    code the audit keeps (never the words)."""

    def __init__(self, words: str, *, status: int, error: str, reason: str) -> None:
        super().__init__(words)
        self.status = status
        self.error = error
        self.reason = reason


@dataclass(frozen=True)
class LoadStep:
    """One pipeline of a load: what it is, at which version, and what became of it."""

    pipeline_id: str
    label: str
    #: The deployed version run; `None` for a pipeline that is not deployed.
    version: int | None
    #: The pipelines of the plan it runs after (never one the starter cannot see).
    runs_after: list[str]
    outcome: StepOutcome = "waiting"
    reason: StepReason | None = None
    #: The pipeline of the plan it waited for, when it is not run because of one.
    waited_for: str | None = None
    #: The words of a step not run (never a failed run's own text, which is the ledger's).
    words: str | None = None
    #: The ledger's run, when one was started or refused there.
    run_id: str | None = None


@dataclass(frozen=True)
class SeedRecord:
    """A demo seed's load (the owner's R208, B5 (a); `spec/09_INGEST_STUDIO.md` section 1.2, "A
    demo seed's load"): the seed by its dataset's name, and the distinct items and links it wrote
    in that run."""

    name: str
    items: int
    links: int
    #: The distinct markings of every element the seed wrote (the review of 21e545aea, S1): the
    #: counts include each, so they are shown only to a reader who may view every one, as a
    #: person's load's are (`load_records.may_see_counts`). Never sent on the wire.
    markings: list[Handling] = field(default_factory=list)


@dataclass(frozen=True)
class DatasetLoad:
    """One load, whole. `owning_unit` is the starter's unit, whose pipelines it runs. `seed` is set
    for a load a demo seed wrote, which has no steps."""

    load_id: str
    dataset_id: str
    investigation_id: str
    owning_unit: str
    started_by: str
    started_at: datetime
    heartbeat_at: datetime
    order_version: int
    order_stored: bool
    status: LoadStatus
    steps: list[LoadStep] = field(default_factory=list)
    finished_at: datetime | None = None
    seed: SeedRecord | None = None

    def is_running(self, *, fresh_after: datetime) -> bool:
        """Running, and its task still beating: a load whose Conduit stopped is not."""
        return self.status == "running" and self.heartbeat_at >= fresh_after


class LoadAlreadyRunning(DatasetLoadRefused):
    def __init__(self, running: DatasetLoad) -> None:
        when = running.started_at.astimezone(UTC).strftime("%d %B %Y at %H:%M UTC")
        super().__init__(
            f"This dataset is already being loaded: {running.started_by} started a load of your "
            f"unit's pipelines on {when}. Wait for it to finish, then load it again.",
            status=409,
            error="dataset_load_running",
            reason="already_running",
        )
        self.running = running


# --------------------------------------------------------------------------------- the rules


def refuse_an_order_that_moved_on(stored: StoredRunOrder | None, expected: int) -> None:
    """The start names the number of the order its person read; any other is refused in words
    giving the number it is now, who saved it and when, and nothing of what is in it."""
    now = 0 if stored is None else stored.version
    if expected == now:
        return
    if stored is None:
        words = (
            f"you meant version {expected} of the run order, but none has been saved (it is now "
            "version 0): read it again before loading the dataset"
        )
    else:
        saved = stored.saved_at.astimezone(UTC).strftime("%d %B %Y at %H:%M UTC")
        words = (
            f"you meant version {expected} of the run order, but it is now version {now}, saved "
            f"by {stored.saved_by} on {saved}: read it again before loading the dataset"
        )
    raise DatasetLoadRefused(words, status=409, error="run_order_refused", reason="order_moved_on")


def refuse_an_order_through_hidden(
    stored_links: Mapping[str, Iterable[str]], visible: Collection[str]
) -> None:
    """Refuses, in the one sentence, any stored link from a pipeline the load would run to one that
    is not the starter's to see (or that no longer exists)."""
    for pipeline, after in stored_links.items():
        if pipeline in visible and any(q not in visible for q in after):
            raise DatasetLoadRefused(
                HIDDEN_ORDER_REFUSAL,
                status=409,
                error="dataset_load_refused",
                reason="order_through_hidden",
            )


def refuse_a_visible_cycle(
    stored_links: Mapping[str, Iterable[str]], visible: Mapping[str, StudioRecipeDraft]
) -> None:
    """A stored cycle among the starter's own pipelines (one a release import, or a save made
    before the rule, could leave), refused in the save's words naming them."""
    try:
        refuse_a_cycle(
            links_the_reader_sees(stored_links, visible), {p: r.label for p, r in visible.items()}
        )
    except RunOrderRefused as refused:
        raise DatasetLoadRefused(
            str(refused), status=refused.status, error=refused.error, reason="cycle"
        ) from refused


def judge_the_order(
    stored: StoredRunOrder | None,
    expected: int,
    visible: Mapping[str, StudioRecipeDraft],
) -> dict[str, list[str]]:
    """The order's three refusals, before anything is read for a version; the links the load
    follows (all among the starter's pipelines) when none refuses."""
    refuse_an_order_that_moved_on(stored, expected)
    links = {} if stored is None else stored.runs_after
    refuse_an_order_through_hidden(links, visible)
    refuse_a_visible_cycle(links, visible)
    return links_the_reader_sees(links, visible)


def order_of_running(labels: Mapping[str, str], links: Mapping[str, Iterable[str]]) -> list[str]:
    """Every pipeline of `labels`, one at a time: a pipeline after everything it runs after, and
    among the ready ones the first by name (case ignored), then by identifier. `links` are acyclic
    (`judge_the_order`); a link to a pipeline not in `labels` is not followed."""
    after = {p: {q for q in links.get(p, ()) if q in labels and q != p} for p in labels}
    followers: dict[str, list[str]] = {p: [] for p in labels}
    for p, qs in after.items():
        for q in qs:
            followers[q].append(p)
    waiting = {p: len(qs) for p, qs in after.items()}
    ready = [(labels[p].casefold(), p) for p, n in waiting.items() if n == 0]
    heapq.heapify(ready)
    out: list[str] = []
    while ready:
        _, p = heapq.heappop(ready)
        out.append(p)
        for f in followers[p]:
            waiting[f] -= 1
            if waiting[f] == 0:
                heapq.heappush(ready, (labels[f].casefold(), f))
    if len(out) != len(labels):  # pragma: no cover - judge_the_order refuses a cycle first
        raise ValueError("the links make a cycle")
    return out


def plan_steps(
    visible: Mapping[str, StudioRecipeDraft],
    deployed: Mapping[str, StudioRecipeDraft | None],
    links: Mapping[str, list[str]],
    *,
    starter: Principal,
    scheme: HandlingScheme,
) -> list[LoadStep]:
    """The steps in the order they will run, each at its deployed version or "not deployed", and
    one whose source is above the starter's clearance already "not run"."""
    steps: list[LoadStep] = []
    for pid in order_of_running({p: r.label for p, r in visible.items()}, links):
        label, recipe = visible[pid].label, deployed.get(pid)
        step = LoadStep(pipeline_id=pid, label=label, version=None, runs_after=links.get(pid, []))
        if recipe is None:
            step = replace(
                step, outcome="not_run", reason="not_deployed", words="not run: not deployed"
            )
        else:
            step = replace(step, version=recipe.version)
            try:
                above = not principal_may_view(resolve_source_handling(recipe), starter, scheme)
            except Exception:  # noqa: BLE001 - an incomplete marking is refused, never loaded
                step = replace(step, outcome="not_run", reason="refused", words=HANDLING_INCOMPLETE)
            else:
                if above:
                    step = replace(
                        step, outcome="not_run", reason="above_clearance", words=ABOVE_CLEARANCE
                    )
        steps.append(step)
    return steps


def waits_for(step: LoadStep, done: Mapping[str, LoadStep]) -> LoadStep | None:
    """A step not run because of a pipeline it runs after, with words naming that pipeline; `None`
    when every pipeline it runs after ran. The first such pipeline in the order of running."""
    for earlier in done.values():
        if earlier.pipeline_id not in step.runs_after or earlier.outcome == "ran":
            continue
        if earlier.reason == "not_deployed":
            why = "which is not deployed"
        elif earlier.outcome == "failed":
            why = "which failed"
        else:
            why = "which was not run"
        return replace(
            step,
            outcome="not_run",
            reason="waits_for",
            waited_for=earlier.pipeline_id,
            words=f"not run: runs after {earlier.label}, {why}",
        )
    return None


# --------------------------------------------------------------------------------- the run

CheckFiles = Callable[[StudioRecipeDraft], Awaitable[None]]


async def run_the_load(
    load: DatasetLoad,
    *,
    store: DatasetLoadStore,
    deps: RecipeRunDeps,
    starter: Principal,
    recipes: Mapping[str, StudioRecipeDraft],
    check_files: CheckFiles,
    on_finish: Callable[[DatasetLoad], Awaitable[None]],
) -> DatasetLoad:
    """Runs the plan step by step, as `starter` (the principal the start resolved, scoped to the
    case, and never another), and finishes the record. `recipes`: each step's deployed version,
    fixed when the load started."""
    beat = asyncio.create_task(_beat(store, load.load_id))
    done: dict[str, LoadStep] = {}
    steps = list(load.steps)
    try:
        for index, step in enumerate(steps):
            if step.outcome == "waiting":
                step = waits_for(step, done) or await _run_one(
                    load,
                    index,
                    step,
                    steps,
                    store,
                    deps,
                    starter,
                    recipes[step.pipeline_id],
                    check_files,
                )
            steps[index] = step
            done[step.pipeline_id] = step
            await store.write_steps(load.load_id, steps, now=datetime.now(UTC))
        finished = await store.finish(load.load_id, steps, now=datetime.now(UTC))
    finally:
        beat.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await beat
    await on_finish(finished)
    return finished


async def _run_one(
    load: DatasetLoad,
    index: int,
    step: LoadStep,
    steps: list[LoadStep],
    store: DatasetLoadStore,
    deps: RecipeRunDeps,
    starter: Principal,
    recipe: StudioRecipeDraft,
    check_files: CheckFiles,
) -> LoadStep:
    steps[index] = replace(step, outcome="running")
    await store.write_steps(load.load_id, steps, now=datetime.now(UTC))
    try:
        await check_files(recipe)
    except SourceChangedSinceVerifyError as changed:
        return replace(step, outcome="not_run", reason="files_changed", words=str(changed))
    except Exception:  # noqa: BLE001 - a file that cannot be read now fails the step, in the log
        log.exception(
            "dataset load %s: the files of %s could not be checked", load.load_id, recipe.recipe_id
        )
        return replace(step, outcome="failed", reason="failed")
    # `run_recipe_as`'s two halves, as the external run calls them, so the step keeps its run's id.
    try:
        run_id, started_at = await begin_run(
            deps,
            principal=starter,
            recipe=recipe,
            investigation_id=load.investigation_id,
            trigger="dataset_load",
        )
    except QuotaRefused as refused:
        # `begin_run` recorded the refusal in the ledger, as the starter's, before raising.
        return replace(step, outcome="not_run", reason="refused", words=str(refused))
    except Exception:  # noqa: BLE001 - a start that could not be recorded fails the step alone
        log.exception(
            "dataset load %s: pipeline %s could not start", load.load_id, recipe.recipe_id
        )
        return replace(step, outcome="failed", reason="failed")
    steps[index] = replace(step, outcome="running", run_id=run_id)
    await store.write_steps(load.load_id, steps, now=datetime.now(UTC))
    try:
        await continue_run(
            deps,
            run_id=run_id,
            started_at=started_at,
            principal=starter,
            recipe=recipe,
            investigation_id=load.investigation_id,
            source_location=None,
            trigger="dataset_load",
        )
    except Exception:  # noqa: BLE001 - the ledger has the failure in words; the rest carry on
        log.exception("dataset load %s: pipeline %s failed", load.load_id, recipe.recipe_id)
        return replace(step, outcome="failed", reason="failed", run_id=run_id)
    return replace(step, outcome="ran", run_id=run_id)


async def _beat(store: DatasetLoadStore, load_id: str) -> None:
    while True:
        await asyncio.sleep(HEARTBEAT_EVERY.total_seconds())
        try:
            await store.beat(load_id, now=datetime.now(UTC))
        except Exception:  # noqa: BLE001 - a missed beat is read as a stopped load, never raised
            log.exception("dataset load %s: the heartbeat could not be written", load_id)


# --------------------------------------------------------------------------------- the stores


class DatasetLoadStore(Protocol):
    async def start(self, load: DatasetLoad, *, fresh_after: datetime) -> DatasetLoad: ...
    async def write_steps(
        self, load_id: str, steps: Sequence[LoadStep], *, now: datetime
    ) -> None: ...
    async def beat(self, load_id: str, *, now: datetime) -> None: ...
    async def finish(
        self, load_id: str, steps: Sequence[LoadStep], *, now: datetime
    ) -> DatasetLoad: ...
    async def get(self, load_id: str) -> DatasetLoad | None: ...
    async def of_dataset(self, dataset_id: str) -> list[DatasetLoad]: ...


def _running_of(
    loads: Iterable[DatasetLoad], dataset_id: str, unit: str, fresh_after: datetime
) -> DatasetLoad | None:
    for held in loads:
        if (held.dataset_id, held.owning_unit) == (dataset_id, unit) and held.is_running(
            fresh_after=fresh_after
        ):
            return held
    return None


class InMemoryDatasetLoadStore:
    """The same rules with no Postgres, for tests and a process without one. `start` has no await
    between the check for a running load and the write, so two starts cannot both land."""

    def __init__(self) -> None:
        self._held: dict[str, DatasetLoad] = {}

    async def start(self, load: DatasetLoad, *, fresh_after: datetime) -> DatasetLoad:
        running = _running_of(self._held.values(), load.dataset_id, load.owning_unit, fresh_after)
        if running is not None:
            raise LoadAlreadyRunning(running)
        self._held[load.load_id] = load
        return load

    async def write_steps(self, load_id: str, steps: Sequence[LoadStep], *, now: datetime) -> None:
        self._held[load_id] = replace(self._held[load_id], steps=list(steps), heartbeat_at=now)

    async def beat(self, load_id: str, *, now: datetime) -> None:
        self._held[load_id] = replace(self._held[load_id], heartbeat_at=now)

    async def finish(
        self, load_id: str, steps: Sequence[LoadStep], *, now: datetime
    ) -> DatasetLoad:
        done = replace(
            self._held[load_id], steps=list(steps), status="finished", finished_at=now,
            heartbeat_at=now,
        )  # fmt: skip
        self._held[load_id] = done
        return done

    async def get(self, load_id: str) -> DatasetLoad | None:
        return self._held.get(load_id)

    async def of_dataset(self, dataset_id: str) -> list[DatasetLoad]:
        return sorted(
            (h for h in self._held.values() if h.dataset_id == dataset_id),
            key=lambda h: (h.started_at, h.load_id),
            reverse=True,
        )


def _steps_json(steps: Sequence[LoadStep]) -> str:
    return json.dumps([asdict(s) for s in steps])


def _seed_json(seed: SeedRecord | None) -> str | None:
    if seed is None:
        return None
    return json.dumps(
        {
            "name": seed.name, "items": seed.items, "links": seed.links,
            "markings": [m.model_dump(mode="json") for m in seed.markings],
        }
    )  # fmt: skip


def _seed_of(raw: Any) -> SeedRecord | None:
    if not raw:
        return None
    return SeedRecord(
        name=raw["name"], items=raw["items"], links=raw["links"],
        markings=[Handling.model_validate(m) for m in raw.get("markings", [])],
    )  # fmt: skip


def _load_row(row: Any) -> DatasetLoad:
    steps = row["steps"]
    steps = json.loads(steps) if isinstance(steps, str) else steps
    seed = row["seed"]
    seed = json.loads(seed) if isinstance(seed, str) else seed
    return DatasetLoad(
        load_id=row["load_id"],
        dataset_id=row["dataset_id"],
        investigation_id=row["investigation_id"],
        owning_unit=row["owning_unit"],
        started_by=row["started_by"],
        started_at=row["started_at"],
        heartbeat_at=row["heartbeat_at"],
        order_version=row["order_version"],
        order_stored=row["order_stored"],
        status=row["status"],
        steps=[LoadStep(**s) for s in steps],
        finished_at=row["finished_at"],
        seed=_seed_of(seed),
    )


class PostgresDatasetLoadStore:
    """The table `dataset_loads` (the owner's word of 29 November 2026 under D225 item 6): one row
    a load, its steps in JSONB. A start's check for a running load and its insert are one
    transaction under an advisory lock on (dataset, unit), as a run order's save is, so two starts
    of one unit's load cannot both land; another unit's start takes another lock."""

    BOOTSTRAP_SQL: ClassVar[str] = """
    CREATE TABLE IF NOT EXISTS dataset_loads (
        load_id TEXT PRIMARY KEY,
        dataset_id TEXT NOT NULL,
        investigation_id TEXT NOT NULL,
        owning_unit TEXT NOT NULL,
        started_by TEXT NOT NULL,
        started_at TIMESTAMPTZ NOT NULL,
        heartbeat_at TIMESTAMPTZ NOT NULL,
        finished_at TIMESTAMPTZ,
        order_version INTEGER NOT NULL CHECK (order_version >= 0),
        order_stored BOOLEAN NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('running', 'finished')),
        steps JSONB NOT NULL
    );
    CREATE INDEX IF NOT EXISTS dataset_loads_of_dataset
        ON dataset_loads (dataset_id, started_at DESC);
    -- R208 (B5 (a)): a demo seed's load, which has no steps; NULL for every load a person started.
    ALTER TABLE dataset_loads ADD COLUMN IF NOT EXISTS seed JSONB;
    """

    _COLUMNS = (
        "load_id, dataset_id, investigation_id, owning_unit, started_by, started_at, "
        "heartbeat_at, finished_at, order_version, order_stored, status, steps, seed"
    )

    def __init__(self, pool: asyncpg.Pool) -> None:
        self._pool = pool

    @classmethod
    async def connect(cls, dsn: str) -> PostgresDatasetLoadStore:
        pool = await asyncpg.create_pool(dsn=dsn, min_size=1, max_size=4)
        async with pool.acquire() as conn:
            await conn.execute(cls.BOOTSTRAP_SQL)
        return cls(pool)

    async def close(self) -> None:
        await self._pool.close()

    async def start(self, load: DatasetLoad, *, fresh_after: datetime) -> DatasetLoad:
        async with self._pool.acquire() as conn, conn.transaction():
            await conn.execute(
                "SELECT pg_advisory_xact_lock(hashtext('dataset_loads:' || $1 || ':' || $2))",
                load.dataset_id,
                load.owning_unit,
            )
            row = await conn.fetchrow(
                f"SELECT {self._COLUMNS} FROM dataset_loads WHERE dataset_id = $1 "
                "AND owning_unit = $2 AND status = 'running' AND heartbeat_at >= $3 "
                "ORDER BY started_at DESC LIMIT 1",
                load.dataset_id,
                load.owning_unit,
                fresh_after,
            )
            if row is not None:
                raise LoadAlreadyRunning(_load_row(row))
            await conn.execute(
                f"INSERT INTO dataset_loads ({self._COLUMNS}) "
                "VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13::jsonb)",
                load.load_id,
                load.dataset_id,
                load.investigation_id,
                load.owning_unit,
                load.started_by,
                load.started_at,
                load.heartbeat_at,
                load.finished_at,
                load.order_version,
                load.order_stored,
                load.status,
                _steps_json(load.steps),
                _seed_json(load.seed),
            )
        return load

    async def write_steps(self, load_id: str, steps: Sequence[LoadStep], *, now: datetime) -> None:
        async with self._pool.acquire() as conn:
            await conn.execute(
                "UPDATE dataset_loads SET steps = $2::jsonb, heartbeat_at = $3 WHERE load_id = $1",
                load_id,
                _steps_json(steps),
                now,
            )

    async def beat(self, load_id: str, *, now: datetime) -> None:
        async with self._pool.acquire() as conn:
            await conn.execute(
                "UPDATE dataset_loads SET heartbeat_at = $2 WHERE load_id = $1 "
                "AND status = 'running'",
                load_id,
                now,
            )

    async def finish(
        self, load_id: str, steps: Sequence[LoadStep], *, now: datetime
    ) -> DatasetLoad:
        async with self._pool.acquire() as conn:
            row = await conn.fetchrow(
                "UPDATE dataset_loads SET steps = $2::jsonb, status = 'finished', "
                "finished_at = $3, "
                f"heartbeat_at = $3 WHERE load_id = $1 RETURNING {self._COLUMNS}",
                load_id,
                _steps_json(steps),
                now,
            )
        return _load_row(row)

    async def get(self, load_id: str) -> DatasetLoad | None:
        async with self._pool.acquire() as conn:
            row = await conn.fetchrow(
                f"SELECT {self._COLUMNS} FROM dataset_loads WHERE load_id = $1", load_id
            )
        return _load_row(row) if row is not None else None

    async def of_dataset(self, dataset_id: str) -> list[DatasetLoad]:
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                f"SELECT {self._COLUMNS} FROM dataset_loads WHERE dataset_id = $1 "
                "ORDER BY started_at DESC, load_id DESC",
                dataset_id,
            )
        return [_load_row(r) for r in rows]


# --------------------------------------------------------------------------------- the start


async def plan_a_load(
    *,
    dataset_id: str,
    investigation_id: str,
    starter: Principal,
    expected_order_version: int,
    listing: Iterable[StudioRecipeDraft],
    stored: StoredRunOrder | None,
    deployed_of: Callable[[str], Awaitable[StudioRecipeDraft | None]],
    scheme: HandlingScheme,
) -> tuple[DatasetLoad, dict[str, StudioRecipeDraft]]:
    """The load as it will run, judged before anything runs: the order's refusals first, on the
    stored links and the listing alone; then each of the starter's pipelines read for its deployed
    version; then the steps. Returns the record to write and each step's deployed version."""
    visible = pipelines_of(listing, dataset_id)
    links = judge_the_order(stored, expected_order_version, visible)
    deployed = {pid: await deployed_of(pid) for pid in sorted(visible)}
    steps = plan_steps(visible, deployed, links, starter=starter, scheme=scheme)
    now = datetime.now(UTC)
    load = DatasetLoad(
        load_id=new_id(),
        dataset_id=dataset_id,
        investigation_id=investigation_id,
        owning_unit=starter.org_unit or "",
        started_by=starter.id,
        started_at=now,
        heartbeat_at=now,
        order_version=0 if stored is None else stored.version,
        order_stored=stored is not None,
        status="running",
        steps=steps,
    )
    return load, {pid: r for pid, r in deployed.items() if r is not None}


async def record_a_seed(
    store: DatasetLoadStore,
    *,
    dataset_id: str,
    investigation_id: str,
    seeder: Principal,
    seed: SeedRecord,
    at: datetime | None = None,
) -> DatasetLoad | None:
    """A demo seed's load, recorded (R208, B5 (a)): one finished load with no steps, the seed's
    name and what it wrote, through the store's own `start` (a Studio load's record's call). A seed
    that wrote nothing (run again over a store that holds its data: its own "already here") records
    nothing and gets `None`, so a second run never adds a second record for nothing."""
    if seed.items == 0 and seed.links == 0:
        return None
    when = at or datetime.now(UTC)
    load = DatasetLoad(
        load_id=new_id(), dataset_id=dataset_id, investigation_id=investigation_id,
        owning_unit=seeder.org_unit or "", started_by=seeder.id, started_at=when,
        heartbeat_at=when, order_version=0, order_stored=False, status="finished",
        steps=[], finished_at=when, seed=seed,
    )  # fmt: skip
    return await store.start(load, fresh_after=when)


#: Whether the reader may view every one of a load's markings (`load_records.may_see_counts` for
#: the reader and the scheme, as the route builds it).
MayView = Callable[[Sequence[Handling]], bool]


def _seed_view(load: DatasetLoad, may_view: MayView | None) -> DatasetLoadSeed | None:
    """A seed's load on the wire: its name always; its counts only for a reader who may view every
    marking it wrote at (the review of 21e545aea, S1; rules 3 and 7), withheld as a person's load's
    are. With no marking recorded, or no judge given, nothing shows the counts are viewable, so
    they are withheld."""
    s = load.seed
    if s is None:
        return None
    if may_view is None or not s.markings or not may_view(s.markings):
        return DatasetLoadSeed(name=s.name, items=None, links=None, withheld=True)
    return DatasetLoadSeed(name=s.name, items=s.items, links=s.links, withheld=False)


#: A demo seed's load's report: it ran no pipeline and no run order.
SEED_ORDER_WORDS = "Loaded by the demo seed, not by a pipeline."


def counts_of(load: DatasetLoad) -> dict[str, int]:
    """How many of the load's steps ran, failed and were not run: all of them the starter's."""
    outcomes = [s.outcome for s in load.steps]
    return {
        "ran": outcomes.count("ran"),
        "failed": outcomes.count("failed"),
        "not_run": outcomes.count("not_run"),
    }


# --------------------------------------------------------------------------------- the report
# Slice IS6b2 (ADR-141 Amendment 4 item 8): a load read back, only by a reader who can see every
# pipeline in it, each run's counts as the ledger gives them to that reader.

COUNTS_WITHHELD = "Its counts are withheld: its run wrote rows at a marking you may not view."
COUNTS_UNREADABLE = "Its counts could not be read from the record of its run."
#: Catch-up review, 29 November 2026 (rule 3): a step refused because its files changed keeps Run
#: now's words, which name the files; the ledger gives a run's file only to a reader who may view
#: its source, so the names are said to the load's starter alone, and to anyone else only this.
FILES_CHANGED_FOR_OTHERS = (
    "not run: its files have changed since Test checked them. Nothing of it was loaded."
)

_STATUS_WORDS = {"running": "Running", "finished": "Finished", "did_not_finish": "Did not finish"}


def may_read(load: DatasetLoad, visible: Collection[str], reader: Principal) -> bool:
    """Whether `reader` may see the load at all: their own listing holds every pipeline in its
    plan. A load with no step holds none they cannot see, and is still its starter's unit's, so
    it is shown only to that unit."""
    if not load.steps:
        return unit_among(load.owning_unit, reader)
    return all(step.pipeline_id in visible for step in load.steps)


def state_of(
    load: DatasetLoad, *, now: datetime
) -> Literal["running", "finished", "did_not_finish"]:
    """Finished; running while its heartbeat is within the bound; otherwise it did not finish
    (its Conduit stopped part way). Never running past the bound."""
    if load.status == "finished":
        return "finished"
    return "running" if load.is_running(fresh_after=now - HEARTBEAT_BOUND) else "did_not_finish"


def _step_outcome(step: LoadStep, stopped: bool) -> tuple[str, str]:
    if stopped and step.outcome == "running":
        return "stopped_part_way", "stopped part way"
    if stopped and step.outcome == "waiting":
        return "not_run", "not run: the load did not finish"
    if step.outcome == "waiting":
        return "waiting", "waiting to run"
    if step.outcome in ("ran", "running"):
        return step.outcome, step.outcome
    if step.outcome == "failed":
        return "failed", "failed"
    words = step.words or ""
    if not words:
        return "not_run", "not run"
    return "not_run", words if words.startswith("not run") else f"not run: {words}"


def _where_it_stopped(steps: Sequence[LoadStep], labels: Mapping[str, str]) -> list[str]:
    """For each pipeline that failed or was not run at its own start, the pipelines it stopped,
    directly or through another, in the order they were planned."""
    by_id = {s.pipeline_id: s for s in steps}

    def root_of(step: LoadStep) -> str:
        seen: set[str] = set()
        while (
            step.reason == "waits_for" and step.waited_for in by_id and step.pipeline_id not in seen
        ):
            seen.add(step.pipeline_id)
            step = by_id[step.waited_for]
        return step.pipeline_id

    lines: list[str] = []
    for step in steps:
        if not (
            step.outcome == "failed" or (step.outcome == "not_run" and step.reason != "waits_for")
        ):
            continue
        stopped = [
            labels[s.pipeline_id]
            for s in steps
            if s.reason == "waits_for" and s.pipeline_id != step.pipeline_id
            and root_of(s) == step.pipeline_id
        ]  # fmt: skip
        name = labels[step.pipeline_id]
        if step.outcome == "failed":
            head, after = f"{name} failed", "so these were not run"
        else:
            head, after = f"{name} was not run", "so these were not run either"
        lines.append(
            f"{head}, {after}: {', '.join(stopped)}." if stopped
            else f"{head}. It stopped no other pipeline."
        )  # fmt: skip
    return lines


def _summary(outcomes: Sequence[str]) -> tuple[int, int, int, str]:
    ran, failed = outcomes.count("ran"), outcomes.count("failed")
    not_run = outcomes.count("not_run")
    return ran, failed, not_run, f"{ran} ran, {failed} failed, {not_run} not run"


#: What a step's run reads as for the reader: the ledger's view (`app._schedule_run_view`), or
#: an exception when its record could not be read, or `None` when the ledger holds no such run.
RunRead = Any


def report_for(
    load: DatasetLoad,
    *,
    labels: Mapping[str, str],
    runs: Mapping[str, RunRead],
    now: datetime,
    reader_id: str | None = None,
    may_view: MayView | None = None,
) -> DatasetLoadReport:
    """The report of a load the reader may read (`may_read` first): each step by its name in the
    reader's listing (`labels`), in the order it ran or was planned, its outcome in words, and its
    counts as the ledger gives them to this reader."""
    status = state_of(load, now=now)
    stopped = status == "did_not_finish"
    views: list[DatasetLoadStepView] = []
    for step in load.steps:
        outcome, words = _step_outcome(step, stopped)
        if step.reason == "files_changed" and reader_id != load.started_by:
            words = FILES_CHANGED_FOR_OTHERS
        counts, counts_words = None, None
        if step.run_id is not None:
            read = runs.get(step.run_id)
            if read is None or isinstance(read, BaseException):
                counts_words = COUNTS_UNREADABLE
            else:
                counts = read
                if read.withheld:
                    counts_words = COUNTS_WITHHELD
                elif outcome == "failed" and read.failure:
                    words = f"failed: {read.failure}"
        views.append(
            DatasetLoadStepView(
                pipeline_id=step.pipeline_id,
                label=labels[step.pipeline_id],
                version=step.version,
                outcome=outcome,  # type: ignore[arg-type]
                outcome_words=words,
                waited_for=step.waited_for,
                counts=counts,
                counts_words=counts_words,
            )  # fmt: skip
        )
    ran, failed, not_run, summary = _summary([v.outcome for v in views])
    return DatasetLoadReport(
        load_id=load.load_id,
        dataset_id=load.dataset_id,
        started_by=load.started_by,
        started_at=load.started_at,
        finished_at=load.finished_at,
        order_version=load.order_version,
        order_stored=load.order_stored,
        order_words=(
            SEED_ORDER_WORDS
            if load.seed is not None
            else f"The pipelines ran in version {load.order_version} of the run order."
            if load.order_stored
            else "No run order was stored, so the pipelines ran one at a time by name."
        ),
        status=status,
        status_words=_STATUS_WORDS[status],
        ran=ran,
        failed=failed,
        not_run=not_run,
        summary_words=summary,
        where_it_stopped=_where_it_stopped(load.steps, labels),
        steps=views,
        seed=_seed_view(load, may_view),
    )


def summary_of(
    load: DatasetLoad, *, now: datetime, may_view: MayView | None = None
) -> DatasetLoadSummary:
    """A load's line in the list: its starter, times, state and summary."""
    status = state_of(load, now=now)
    outcomes = [_step_outcome(s, status == "did_not_finish")[0] for s in load.steps]
    ran, failed, not_run, _ = _summary(outcomes)
    return DatasetLoadSummary(
        load_id=load.load_id, started_by=load.started_by, started_at=load.started_at,
        finished_at=load.finished_at, status=status, status_words=_STATUS_WORDS[status],
        ran=ran, failed=failed, not_run=not_run, seed=_seed_view(load, may_view),
    )  # fmt: skip


class CursorRefused(ValueError):
    """A `before` that is not a cursor this route gave."""


def cursor_of(load: DatasetLoad) -> str:
    raw = f"{load.started_at.astimezone(UTC).isoformat()}|{load.load_id}".encode()
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def _key_of_cursor(cursor: str) -> tuple[datetime, str]:
    try:
        raw = base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4)).decode()
        when, load_id = raw.split("|", 1)
        at = datetime.fromisoformat(when)
    except (ValueError, UnicodeDecodeError) as exc:
        raise CursorRefused(cursor) from exc
    if at.tzinfo is None or not load_id:
        raise CursorRefused(cursor)
    return at, load_id


def page_of(
    loads: Sequence[DatasetLoad], *, limit: int, before: str | None
) -> tuple[list[DatasetLoad], str | None]:
    """A page of `loads` (already only those the reader may see: filtered before it is cut),
    newest first, after the cursor `before`, and the cursor of the next page or `None`."""
    ordered = sorted(loads, key=lambda h: (h.started_at, h.load_id), reverse=True)
    if before is not None:
        key = _key_of_cursor(before)
        ordered = [h for h in ordered if (h.started_at, h.load_id) < key]
    page = ordered[:limit]
    return page, cursor_of(page[-1]) if len(ordered) > limit else None
