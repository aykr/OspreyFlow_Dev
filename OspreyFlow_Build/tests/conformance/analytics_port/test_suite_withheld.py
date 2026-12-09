"""`AnalyticsPort.any_withheld` conformance (FS6; the owner's ruling R99, "withheld figures are said, never shown as zero"; the draft
ADR-152 Amendment 7, decision 5; ADR-134 decision 4's accepted trace, a yes or no and never how many; rule 1: this suite before either
adapter), parametrised over `ANALYTICS_PORT_ADAPTERS`, DuckDB and ClickHouse alike.

The question one report block asks: among the case's events that match its filter, is there one this reader may not see? The answer is
**a yes or no, nothing else**: no count, no bucket, no id. It is decided in the adapter's own query, the event filter (with the case's
scope) and the access predicate in one `WHERE`, the predicate negated. An event outside the filter, another case's included, never
counts as withheld, so the answer tells of nothing beyond the case's own data.

Each invariant and the case that fails without it:
- a reader below the source's level is told "yes"; a cleared reader "no"; the answer is a bool alone
  (`test_a_reader_below_the_sources_level_is_told_yes_and_a_cleared_reader_no`);
- a restricted handling code outside the reader's unit is withheld; inside it, not (`test_a_restricted_code_outside_the_unit_is_withheld`);
- an event the reader may see but with an end they may not is withheld, as every read leaves it out (`test_a_hidden_end_is_withheld`);
- the filter bounds the question: another case's event, another kind of event, or one outside the dates is never withheld
  (`test_only_events_the_filter_names_can_be_withheld`).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from datetime import UTC, datetime

import pytest

from schemas.analytics import EventFilter, EventRecord, WithheldRequest
from schemas.domain import Interval, Principal
from tests.conformance.analytics_port.test_suite import CLEARED, INVESTIGATION, OFFICIAL, _event, _handling
from tests.conformance.registry import ANALYTICS_PORT_ADAPTERS, AnalyticsAdapterFactory

pytestmark = pytest.mark.parametrize("factory", ANALYTICS_PORT_ADAPTERS, ids=str)

MARCH = datetime(2026, 3, 10, 9, 0, tzinfo=UTC)


def _calls(**kwargs: object) -> WithheldRequest:
    return WithheldRequest(filter=EventFilter(investigation_scope=INVESTIGATION, edge_types=["CALLED"], **kwargs))  # type: ignore[arg-type]


async def test_a_reader_below_the_sources_level_is_told_yes_and_a_cleared_reader_no(factory: AnalyticsAdapterFactory) -> None:
    events = [
        _event(occurred_at=MARCH, edge_type="CALLED"),
        _event(occurred_at=MARCH, edge_type="CALLED"),
        _event(occurred_at=MARCH, edge_type="CALLED", classification="SECRET"),
    ]
    async with factory.context(events) as adapter:
        below = await adapter.any_withheld(_calls(), OFFICIAL)
        cleared = await adapter.any_withheld(_calls(), CLEARED)
    assert below is True and cleared is False  # a bool alone: no count, no bucket


async def test_a_restricted_code_outside_the_unit_is_withheld(factory: AnalyticsAdapterFactory) -> None:
    events = [_event(occurred_at=MARCH, edge_type="CALLED", handling_code="R", owning_unit="unit-2", originator="unit-2")]
    inside = Principal(id="r-1", clearance="SECRET", org_unit="unit-2", receivable_handling_codes=["R"])
    outside = Principal(id="r-2", clearance="SECRET", org_unit="unit-1", receivable_handling_codes=["R"])
    async with factory.context(events) as adapter:
        assert await adapter.any_withheld(_calls(), outside) is True
        assert await adapter.any_withheld(_calls(), inside) is False


async def test_a_hidden_end_is_withheld(factory: AnalyticsAdapterFactory) -> None:
    visible_link = _event(occurred_at=MARCH, edge_type="CALLED", source_id="n-secret")
    hidden_end: EventRecord = visible_link.model_copy(update={"source_handling": _handling("SECRET")})
    async with factory.context([hidden_end]) as adapter:
        assert await adapter.any_withheld(_calls(), OFFICIAL) is True
        assert await adapter.any_withheld(_calls(), CLEARED) is False


async def test_only_events_the_filter_names_can_be_withheld(factory: AnalyticsAdapterFactory) -> None:
    events = [
        _event(occurred_at=MARCH, edge_type="CALLED"),
        _event(occurred_at=MARCH, edge_type="CALLED", classification="SECRET", investigation_scope="case-2"),
        _event(occurred_at=MARCH, edge_type="VISITED", classification="SECRET"),
        _event(occurred_at=datetime(2026, 6, 1, tzinfo=UTC), edge_type="CALLED", classification="SECRET"),
    ]
    march = Interval(valid_from=datetime(2026, 3, 1, tzinfo=UTC), valid_to=datetime(2026, 3, 31, tzinfo=UTC))
    async with factory.context(events) as adapter:
        assert await adapter.any_withheld(_calls(window=march), OFFICIAL) is False
        # Without the dates, the June call is in the case's calls: withheld.
        assert await adapter.any_withheld(_calls(), OFFICIAL) is True
