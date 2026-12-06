"""Load data's provenance report per dataset (FC15; the prototype of 5 December 2026, `provrep`):
where a dataset's items come from, by source, and the runs of a period. Counts only, each the
graph's as the reader (`GraphPort.dataset_items_by_load`): no item, id, label or property, and no
pipeline the reader's own listing does not hold, by name or id (rule 3). What changed through
submitted data is the promotions route's own answer, which the page reads beside this."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

from schemas.admin import ScheduleRunView

#: The report's periods: the last 7 days, the last 30, or since the dataset was made.
ProvenancePeriod = Literal["7d", "30d", "all"]


class ItemsFromSource(BaseModel):
    """One row of *Where the items come from*. `kind`: a pipeline the reader may see (`name` its
    name), what was merged from analysts' cases, other loads (a pipeline the reader's listing does
    not hold, a gazetteer, a site's grid: never named), or what no load wrote (drawn or typed).
    `last_loaded`: a pipeline's latest finished run, else none."""

    model_config = ConfigDict(extra="forbid")

    kind: Literal["pipeline", "merged", "other", "none"]
    name: str | None = None
    items: int
    last_loaded: datetime | None = None


class ProvenanceRun(BaseModel):
    """A run of the period: its pipeline's name, and the run as the run ledger shows it to the
    reader (counts withheld where they may not view its source)."""

    model_config = ConfigDict(extra="forbid")

    pipeline: str
    run: ScheduleRunView


class DatasetProvenance(BaseModel):
    """`GET /v1/datasets/{id}/provenance`."""

    model_config = ConfigDict(extra="forbid")

    period: ProvenancePeriod
    #: The period's start; none for since the dataset was made.
    since: datetime | None = None
    sources: list[ItemsFromSource]
    total_items: int
    runs: list[ProvenanceRun]


ALL_MODELS: tuple[type[BaseModel], ...] = (ItemsFromSource, ProvenanceRun, DatasetProvenance)
