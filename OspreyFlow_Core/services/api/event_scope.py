"""Which events a read in a case may count: the case's own, and nothing else (ADR-144 Amendment 1).

Before L3.2 a case made from another also counted, on the links it held, the events of the cases it
came from (ADR-084 Amendment 2). No case is made from another now, and the upgrade turns every such
case into a view of its original (ADR-144 decision 6), so a read counts its own case's events
alone.

`EventFilter.inherited` stays a field the analytics port understands, so this module still sets
it on every read, to nothing, and whatever a caller sent in it is discarded: a request body can
never name another case's events into a read.
"""

from __future__ import annotations

import inspect
from typing import Any, Protocol

from pydantic import BaseModel

from schemas.analytics import EventFilter
from schemas.domain import Principal

from .investigations import InvestigationStore

#: The case store a reader of events is given. An alias rather than a `Protocol` restating
#: `get_authorized`: a body-less `*authorized*` method in `services/api` reads, to
#: `tools/authorized_query_check.py`, as a fetch-then-check, and the gate is right to ask.
CaseRecords = InvestigationStore


def own_events_only(event_filter: EventFilter) -> EventFilter:
    """`event_filter` for its case alone: anything a caller put in `inherited` is dropped."""
    return event_filter.model_copy(update={"inherited": None})


async def link_event_filter(
    investigations: CaseRecords | None,
    event_filter: EventFilter,
    edge_id: str,
    principal: Principal,
) -> EventFilter:
    """The events behind one link the caller can see in the case: the case's own."""
    return own_events_only(event_filter)


class DatasetsOfCase(Protocol):
    """What `CaseDatasetEvents` asks of the dataset store: the datasets a case reads."""

    async def ids_of_case(self, investigation_id: str) -> list[str]: ...


class CaseDatasetEvents:
    """The Conduit's `AnalyticsPort` (WP-DS item 4; ADR-140 Amendment 25, approved): the adapter
    itself, with every read through an `EventFilter` counting the events of the datasets its case
    reads as well as the case's own. A load carries no case: its events are written under its
    dataset's scope, so a case would otherwise see no event loaded into what it reads.

    The datasets are the case's own (`ids_of_case` of the filter's `investigation_scope`), never
    what a caller sent: `dataset_scopes` is overwritten on every call, so a request body cannot
    name another dataset's events into a read (rule 3). A scope that is no case's (a dataset's
    own, in Load data) reads that scope alone. Each event is still judged by the adapter's access
    filter. Every other call goes to the adapter unchanged, and a capability the adapter lacks is
    lacking here too, as `DatasetStampingGraph` does for the graph."""

    def __init__(self, inner: Any, datasets: DatasetsOfCase | None) -> None:
        self._inner = inner
        self._datasets = datasets

    @property
    def inner(self) -> Any:
        return self._inner

    async def _scoped(self, event_filter: EventFilter) -> EventFilter:
        case = event_filter.investigation_scope
        read = await self._datasets.ids_of_case(case) if self._datasets is not None and case else []
        return event_filter.model_copy(update={"dataset_scopes": [d for d in read if d != case]})

    async def _with_datasets(self, value: Any) -> Any:
        if isinstance(value, EventFilter):
            return await self._scoped(value)
        carried = getattr(value, "filter", None)
        if isinstance(value, BaseModel) and isinstance(carried, EventFilter):
            return value.model_copy(update={"filter": await self._scoped(carried)})
        return value

    def __getattr__(self, name: str) -> Any:
        attribute = getattr(self._inner, name)
        if not inspect.iscoroutinefunction(attribute):
            return attribute

        async def call(*args: Any, **kwargs: Any) -> Any:
            given = [await self._with_datasets(a) for a in args]
            named = {k: await self._with_datasets(v) for k, v in kwargs.items()}
            return await attribute(*given, **named)

        return call


def with_case_datasets(analytics: Any, datasets: DatasetsOfCase | None) -> Any:
    """`analytics` wrapped once in `CaseDatasetEvents` (never twice)."""
    return (
        analytics
        if isinstance(analytics, CaseDatasetEvents)
        else CaseDatasetEvents(analytics, datasets)
    )
