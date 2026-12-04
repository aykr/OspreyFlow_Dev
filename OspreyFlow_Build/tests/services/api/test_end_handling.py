"""Lane a1, ADR-010 Amendment 3 decision 7 (D445 decision 7, the owner's choice): a node's marking changed after its
events were written reaches them afterwards, in the background, and the window between is the one the record names.

- The board's edit of a drawn item raised in place (`PATCH /v1/investigations/{case}/board-items/{item}`) records a
  request in the analytics store; until the Conduit's loop applies it, an event naming the item is read by no one,
  never at the old marking; applied, it is read by no one below the new one
  (`test_raising_a_drawn_item_reaches_its_events_once_the_loop_applies_it`).
- A failed pass loses nothing: the request stays, the events stay hidden, and the next pass applies it
  (`test_a_failed_pass_keeps_its_requests_for_the_next`).
- A node that fails is retried every pass and counted on Admin -> System until it is applied, and the others in the
  pass are applied all the same (`test_a_failing_node_is_retried_and_counted_where_an_administrator_sees_it`).
- A request that cannot be recorded fails the write in words, after a few tries, never silently
  (`test_a_request_that_cannot_be_recorded_fails_in_words`).
- The loop is started with the Conduit (`test_the_conduit_starts_the_loop`).

The analytics store is the real DuckDB adapter; the graph and the stores are `test_boards.py`'s, which refuse what the
real ones refuse. Synthetic data only."""

from __future__ import annotations

# ruff: noqa: F811 - `world` is a fixture, taken by name

import asyncio
from collections.abc import Iterator
from datetime import UTC, datetime
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from services.api import end_handling
from services.api.app import app

from adapters.analytics_duckdb.testing import duckdb_adapter
from ontology.handling import load_uk_le_scheme
from schemas.analytics import EndHandlingPass, EventFilter, EventRecord, HistogramBucketing, HistogramRequest
from schemas.domain import Handling, Principal
from tests.services.api.test_admin_routes import ADMIN, _system_as, client  # noqa: F401 (the fixture)
from tests.services.api.test_boards import K, _as, _board, _item, world  # noqa: F401 (the fixture)

OFFICIAL_READER = Principal(id="reader-o", clearance="OFFICIAL", org_unit="unit-1")
SENSITIVE_READER = Principal(id="reader-os", clearance="OFFICIAL-SENSITIVE", org_unit="unit-1")
SECRET_READER = Principal(id="reader-s", clearance="SECRET", org_unit="unit-1")


def _h(classification: str) -> Handling:
    return Handling(classification=classification, handling_code="P", owning_unit="unit-1", originator="unit-1")


def _sighting(target: str) -> EventRecord:
    return EventRecord(
        event_id="ev-1", edge_id="e-1", edge_type="PRESENT_AT", source_id="handset-1", target_id=target,
        occurred_at=datetime(2026, 11, 4, 9, tzinfo=UTC), investigation_scope=K, handling=_h("OFFICIAL"),
        source_handling=_h("OFFICIAL"), target_handling=_h("OFFICIAL"),
    )  # fmt: skip


@pytest.fixture
def analytics(world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch) -> Iterator[Any]:
    loop = asyncio.new_event_loop()
    context = duckdb_adapter([], load_uk_le_scheme())
    adapter = loop.run_until_complete(context.__aenter__())
    monkeypatch.setattr(app.state, "analytics", adapter, raising=False)
    yield SimpleNamespace(adapter=adapter, run=loop.run_until_complete)
    loop.run_until_complete(context.__aexit__(None, None, None))
    loop.close()


def _counted(store: SimpleNamespace, reader: Principal) -> int:
    request = HistogramRequest(filter=EventFilter(investigation_scope=K), bucketing=HistogramBucketing.CATEGORICAL,
                               field="target_id")  # fmt: skip
    return int(store.run(store.adapter.histogram(request, reader)).total)


def test_raising_a_drawn_item_reaches_its_events_once_the_loop_applies_it(analytics: SimpleNamespace) -> None:
    made = _item(_board())
    analytics.run(analytics.adapter.load_events([_sighting(made["element_id"])]))
    assert _counted(analytics, OFFICIAL_READER) == 1

    raised = _as("alice").patch(f"/v1/investigations/{K}/board-items/{made['item_id']}",
                                json={"marking": "OFFICIAL-SENSITIVE"})  # fmt: skip
    assert raised.status_code == 200, raised.text
    # Waiting: read by no one, not at the old marking (the review's must-fix 2, fail closed).
    assert (_counted(analytics, OFFICIAL_READER), _counted(analytics, SENSITIVE_READER)) == (0, 0)

    assert analytics.run(end_handling.apply_once(analytics.adapter)).applied == [made["element_id"]]
    assert _counted(analytics, OFFICIAL_READER) == 0
    assert _counted(analytics, SENSITIVE_READER) == 1


def test_an_edit_that_keeps_the_marking_records_no_request(analytics: SimpleNamespace) -> None:
    made = _item(_board())
    kept = _as("alice").patch(f"/v1/investigations/{K}/board-items/{made['item_id']}", json={"label": "Taller"})
    assert kept.status_code == 200, kept.text
    assert analytics.run(end_handling.apply_once(analytics.adapter)).applied == []


class _Flaky:
    """The real store, whose apply fails the first `fails` times, as a store that is briefly away does."""

    def __init__(self, inner: Any, fails: int) -> None:
        self.inner, self.fails = inner, fails

    async def apply_end_handling_requests(self) -> Any:
        if self.fails:
            self.fails -= 1
            raise ConnectionError("the analytics store did not answer")
        return await self.inner.apply_end_handling_requests()

    async def request_end_handling(self, requests: Any) -> None:
        if self.fails:
            self.fails -= 1
            raise ConnectionError("the analytics store did not answer")
        await self.inner.request_end_handling(requests)


def test_a_failed_pass_keeps_its_requests_for_the_next(analytics: SimpleNamespace, caplog: Any) -> None:
    analytics.run(analytics.adapter.load_events([_sighting("p-1")]))
    analytics.run(analytics.adapter.request_end_handling([("p-1", _h("SECRET"))]))
    flaky = _Flaky(analytics.adapter, fails=1)
    book = end_handling.EndHandlingBook()
    assert analytics.run(end_handling.apply_once(flaky, book)).applied == []
    assert "could not be carried" in caplog.text
    assert book.health()[0] is False
    assert (_counted(analytics, OFFICIAL_READER), _counted(analytics, SECRET_READER)) == (0, 0)  # waiting, not lost
    assert analytics.run(end_handling.apply_once(flaky, book)).applied == ["p-1"]
    assert (_counted(analytics, OFFICIAL_READER), _counted(analytics, SECRET_READER)) == (0, 1)
    assert book.health() == (True, None)


def test_a_request_that_cannot_be_recorded_fails_in_words(analytics: SimpleNamespace) -> None:
    flaky = _Flaky(analytics.adapter, fails=end_handling.REQUEST_TRIES)
    with pytest.raises(end_handling.EndHandlingNotRecorded, match="not yet carried to its events"):
        analytics.run(end_handling.request_after_write(flaky, [("p-1", _h("SECRET"))]))
    recovered = _Flaky(analytics.adapter, fails=end_handling.REQUEST_TRIES - 1)
    analytics.run(end_handling.request_after_write(recovered, [("p-1", _h("SECRET"))]))


def test_the_conduit_starts_the_loop() -> None:
    """The loop is a task of the Conduit's lifespan, cancelled at shutdown with the others."""
    source = (Path(__file__).resolve().parents[4] / "OspreyFlow_Core/services/api/app.py").read_text(encoding="utf-8")
    flat = " ".join(source.split())
    assert "end_handling_task = asyncio.create_task( end_handling.run_every(" in flat
    assert "end_handling_task.cancel()" in source


class _Recorded:
    def __init__(self) -> None:
        self.requests: list[tuple[str, Handling | None]] = []

    async def request_end_handling(self, requests: Any) -> None:
        self.requests.extend(requests)


async def test_a_gazetteer_place_raised_and_copied_again_requests_its_copys_new_marking() -> None:
    """A case holds a copy of a place at OFFICIAL; the gazetteer's place is raised to SECRET and copied again. The
    store joins the two (never lower), so the copy is SECRET now, and its events are requested to follow. A copy
    written again unchanged requests nothing."""
    from services.api.case_gazetteers import copy_id, copy_places

    from tests.services.api.test_case_gazetteers_routes import GAZ, PLACE, _Graph, _node

    scheme = load_uk_le_scheme()
    held_copy = _node(copy_id(PLACE.id, "case-a"), "case-a", gazetteer=GAZ, name="Cranford")
    unchanged = _Recorded()
    await copy_places(_Graph([PLACE, held_copy]), scheme, gazetteer=GAZ, case_dataset="case-a", by="eng",
                      unit="unit-1", analytics=unchanged)  # fmt: skip
    assert unchanged.requests == []

    raised = _Recorded()
    secret_place = PLACE.model_copy(update={"handling": PLACE.handling.model_copy(update={"classification": "SECRET"})})
    await copy_places(_Graph([secret_place, held_copy]), scheme, gazetteer=GAZ, case_dataset="case-a", by="eng",
                      unit="unit-1", analytics=raised)  # fmt: skip
    assert raised.requests == [(held_copy.id, held_copy.handling.model_copy(update={"classification": "SECRET"}))]


class _OneNodeFails:
    """A store whose pass reports `p-1` failed `times` times (as the adapter reports a node whose update failed), the
    other node applied; then `p-1` applied."""

    def __init__(self, times: int) -> None:
        self.times = times

    async def apply_end_handling_requests(self) -> EndHandlingPass:
        if self.times:
            self.times -= 1
            return EndHandlingPass(applied=["p-2"], failed={"p-1": "ConnectionError"})
        return EndHandlingPass(applied=["p-1"])

    async def request_end_handling(self, requests: Any) -> None:  # pragma: no cover - not asked here
        raise AssertionError


def test_a_failing_node_is_retried_and_counted_where_an_administrator_sees_it(
    client: Any, monkeypatch: pytest.MonkeyPatch, caplog: Any
) -> None:
    """The review's must-fix 2: a node that fails is retried each pass, counted on Admin -> System (the line
    "Marking changes reaching events", not ok, with the count and the tries in words, never a node id or a marking),
    and the line is ok again once it is applied. Red before: one failing node stopped the whole pass, with a log line
    alone."""
    book = end_handling.EndHandlingBook()
    monkeypatch.setattr(end_handling, "BOOK", book)
    store = _OneNodeFails(times=2)
    loop = asyncio.new_event_loop()
    try:
        for _ in range(2):
            assert loop.run_until_complete(end_handling.apply_once(store)).applied == ["p-2"]
        assert "p-1" not in caplog.text and "1 node" in caplog.text
        line = {c["name"]: c for c in _system_as(client, monkeypatch, ADMIN).json()["components"]}[
            end_handling.SYSTEM_LINE
        ]
        assert line["ok"] is False
        assert "1 node" in line["detail"] and "2 tries" in line["detail"] and "read by no one" in line["detail"]
        assert "p-1" not in line["detail"]
        assert loop.run_until_complete(end_handling.apply_once(store)).applied == ["p-1"]
        line = {c["name"]: c for c in _system_as(client, monkeypatch, ADMIN).json()["components"]}[
            end_handling.SYSTEM_LINE
        ]
        assert line["ok"] is True and line["detail"] is None
    finally:
        loop.close()
