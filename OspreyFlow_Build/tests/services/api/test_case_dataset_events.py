"""The Conduit's analytics port counts, for a case, the events of the datasets it reads (WP-DS item 4; ADR-140
Amendment 25, approved; `services/api/event_scope.py`'s `CaseDatasetEvents`).

A load carries no case: its events are written under its dataset's scope. What a mistake would do, and the case that
catches it:

- a case's read not given its datasets, so no event loaded since WP-DS is seen in any case
  (`test_a_cases_read_is_given_the_datasets_it_reads`, both shapes the port is called with);
- a request naming a dataset's events into a read, another unit's among them (rule 3:
  `test_a_dataset_scope_a_caller_sent_is_replaced_by_the_cases_own`);
- a scope that is no case's given another's datasets (`test_a_scope_no_case_has_reads_itself_alone`);
- a call that is not a read changed, or a capability the adapter lacks offered
  (`test_every_other_call_and_attribute_is_the_adapters_own`).

The adapters' half (the scope clause) is the conformance suite's: `tests/conformance/analytics_port/test_suite.py`.
"""

from __future__ import annotations

import asyncio
from typing import Any

import pytest
from schemas.analytics import EventFilter, HistogramRequest
from schemas.domain import Principal
from services.api.event_scope import CaseDatasetEvents, with_case_datasets

READER = Principal(id="r-1", clearance="SECRET", org_unit="unit-1", roles=["analyst"])


class _Datasets:
    def __init__(self) -> None:
        self.cases = {"case-1": ["ds-prison", "layer-case-1"], "case-2": ["ds-port"]}

    async def ids_of_case(self, investigation_id: str) -> list[str]:
        return list(self.cases.get(investigation_id, []))


class _Adapter:
    """Keeps what each call was given."""

    def __init__(self) -> None:
        self.asked: list[Any] = []
        self.version = "fake-1"

    async def histogram(self, req: HistogramRequest, principal: Principal) -> str:
        self.asked.append(req)
        return "histogram"

    async def list_events_for(self, event_filter: EventFilter, principal: Principal) -> str:
        self.asked.append(event_filter)
        return "listed"

    async def append(self, events: list[str]) -> int:
        self.asked.append(events)
        return len(events)


def _port() -> tuple[CaseDatasetEvents, _Adapter]:
    inner = _Adapter()
    return CaseDatasetEvents(inner, _Datasets()), inner


def test_a_cases_read_is_given_the_datasets_it_reads() -> None:
    port, inner = _port()
    asyncio.run(port.histogram(HistogramRequest(filter=EventFilter(investigation_scope="case-1"),
                                                interval_seconds=3600), READER))  # fmt: skip
    asyncio.run(port.list_events_for(EventFilter(investigation_scope="case-2"), READER))
    first, second = inner.asked
    assert first.filter.dataset_scopes == ["ds-prison", "layer-case-1"]
    assert second.dataset_scopes == ["ds-port"]


def test_a_dataset_scope_a_caller_sent_is_replaced_by_the_cases_own() -> None:
    port, inner = _port()
    sent = EventFilter(investigation_scope="case-2", dataset_scopes=["ds-prison", "another-units"])
    asyncio.run(port.list_events_for(sent, READER))
    assert inner.asked[0].dataset_scopes == ["ds-port"]


def test_a_scope_no_case_has_reads_itself_alone() -> None:
    port, inner = _port()
    sent = EventFilter(investigation_scope="ds-prison", dataset_scopes=["ds-port"])
    asyncio.run(port.list_events_for(sent, READER))
    assert inner.asked[0].dataset_scopes == []


def test_every_other_call_and_attribute_is_the_adapters_own() -> None:
    port, inner = _port()
    assert asyncio.run(port.append(["e-1", "e-2"])) == 2 and inner.asked == [["e-1", "e-2"]]
    assert port.version == "fake-1"
    with pytest.raises(AttributeError):
        port.bulk_load  # noqa: B018 - a capability the adapter lacks is lacking here too
    assert with_case_datasets(port, _Datasets()) is port
