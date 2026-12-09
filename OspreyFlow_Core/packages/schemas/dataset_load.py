"""A whole-dataset load on the wire (slice IS6b1; ADR-141 Amendment 2 points 1 and 2 and
Amendment 4; `spec/09_INGEST_STUDIO.md` section 1.2, "The whole-dataset load").

A person starts a load of a dataset from a case: every pipeline of the dataset they can see, run
one at a time in the stored order, as them. The start names the number of the stored order the
person read, and its answer says only that the load is running and how it is known. Reading the
load back is the report's (slice IS6b2).
"""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from .admin import ScheduleRunView

#: At most this many loads a page of the list (rule 2: a larger limit is refused, never cut).
MAX_LOADS_A_PAGE = 50

LoadState = Literal["running", "finished", "did_not_finish"]
StepState = Literal["waiting", "running", "ran", "failed", "not_run", "stopped_part_way"]


class DatasetLoadStart(BaseModel):
    """A start: the number of the stored run order the person read (0 when none is stored). It is
    required and a whole number, never a string or a flag, so a client that sends none cannot skip
    the check that the order has not moved on."""

    model_config = ConfigDict(extra="forbid")

    expected_order_version: int = Field(strict=True, ge=0)


class DatasetLoadStarted(BaseModel):
    """The start's answer: the load's identifier and that it is running, and nothing else (what it
    runs is the report's, read as the reader may see it)."""

    model_config = ConfigDict(extra="forbid")

    load_id: str
    status: Literal["running"] = "running"


class DatasetLoadStepView(BaseModel):
    """One step of a load as the reader reads it: the pipeline by its name in their own listing,
    the version run, the outcome in words, and its run's counts as the ledger gives them to this
    reader (`counts`, withheld where the run wrote at a marking they may not view)."""

    model_config = ConfigDict(extra="forbid")

    pipeline_id: str
    label: str
    version: int | None
    outcome: StepState
    outcome_words: str
    waited_for: str | None = None
    #: The ledger's view of the step's run for this reader; `None` when no run was made, or when
    #: it could not be read (then `counts_words` says so).
    counts: ScheduleRunView | None = None
    #: Why no count is shown, in words: withheld, or could not be read. `None` when shown or when
    #: no run was made.
    counts_words: str | None = None


class DatasetLoadSeed(BaseModel):
    """A load a demo seed wrote, not a person's pipelines (the owner's R208, B5 (a);
    `spec/09_INGEST_STUDIO.md` section 1.2, "A demo seed's load"): the seed by its dataset's name,
    and the distinct items and links it wrote in that run. **Withheld** (the review of 21e545aea,
    S1; rules 3 and 7) for a reader who may not view every marking the seed wrote at, as a person's
    load's counts are: `items` and `links` are then `None`, never 0."""

    model_config = ConfigDict(extra="forbid")

    name: str
    items: int | None = Field(default=None, ge=0)
    links: int | None = Field(default=None, ge=0)
    withheld: bool = False


class DatasetLoadReport(BaseModel):
    """One load's report (IS6b2; ADR-141 Amendment 4 item 8): what ran, what failed and where it
    stopped, all of it pipelines the reader can see."""

    model_config = ConfigDict(extra="forbid")

    load_id: str
    dataset_id: str
    started_by: str
    started_at: datetime
    finished_at: datetime | None = None
    order_version: int
    order_stored: bool
    order_words: str
    status: LoadState
    status_words: str
    ran: int
    failed: int
    not_run: int
    summary_words: str
    where_it_stopped: list[str]
    steps: list[DatasetLoadStepView]
    #: Set for a demo seed's load, which has no steps; `None` for a person's.
    seed: DatasetLoadSeed | None = None


class DatasetLoadSummary(BaseModel):
    """One load in the dataset's list."""

    model_config = ConfigDict(extra="forbid")

    load_id: str
    started_by: str
    started_at: datetime
    finished_at: datetime | None = None
    status: LoadState
    status_words: str
    ran: int
    failed: int
    not_run: int
    #: Set for a demo seed's load, which has no steps; `None` for a person's.
    seed: DatasetLoadSeed | None = None


class DatasetLoadList(BaseModel):
    """A page of the dataset's loads the reader may see, newest first. `next_before` is the cursor
    of the next page, `None` when there is none: a page is never a bare slice (rule 2)."""

    model_config = ConfigDict(extra="forbid")

    loads: list[DatasetLoadSummary]
    next_before: str | None = None


ALL_MODELS: tuple[type[BaseModel], ...] = (
    DatasetLoadStart,
    DatasetLoadStarted,
    DatasetLoadStepView,
    DatasetLoadSeed,
    DatasetLoadReport,
    DatasetLoadSummary,
    DatasetLoadList,
)
