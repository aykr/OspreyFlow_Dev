"""A report's figures as each reader is shown them (FS6; R99, R100; the draft ADR-152 Amendment 7, decision 5; rules 3 and 7; rule 4:
every read path here has its access case).

A report stores no figure: each block's is computed when read, as the reader, through the ports' own access-filtered reads, and the
block says "withheld" only when the analytics port's `any_withheld` says so. The fakes answer as the adapters do (rule 15): the
analytics fake counts only events the reader may view and answers `any_withheld` from the ones they may not; the graph fake counts and
matches only nodes the reader may view.

Each invariant and the case that fails without it:
- an event block over time is the reader's own trend, its count, and "withheld" when the port says so; a cleared reader is not told
  (`test_an_event_block_over_time_says_withheld_only_when_some_are`);
- each event view uses its port read: a count, by day and hour, a breakdown by a property, on the map
  (`test_each_event_view_reads_its_port`);
- an item block counts what the reader may see; a breakdown past its cap is refused in words, never cut (rule 2)
  (`test_an_item_block_counts_what_the_reader_may_see`);
- a dossier block the reader may not read is left out entirely; one they may read is its summary
  (`test_a_dossier_block_is_left_out_for_a_reader_who_may_not_read_it`);
- a published version is read as published, unchanged by later edits; withdrawn, it is gone (`test_a_published_version_is_read_as_published`).
- a published report's dossier block is the dossier's newest publication by the report's own, frozen; a dossier never published
  is left out, and later changes to it change nothing (`test_a_published_report_shows_only_dossier_versions_published_by_then`,
  red before: the working dossier shown).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from typing import Any

import pytest
from services.api.report_canvas import Block, InMemoryReports, NotPublishedError, with_block
from services.api.report_canvas_service import ReportCanvasService

from ontology.handling import load_uk_le_scheme, principal_may_view
from schemas.analytics import (
    EventListResult,
    GeoBin,
    Histogram,
    HistogramBucket,
    HistogramBucketing,
    TrendPoint,
    TrendResult,
)
from schemas.domain import Handling, Principal
from schemas.explore import TypeCounts
from tests.services.api.test_dossier_service import SECRET_SOURCE, VANCE, _Graph, _service

SCHEME = load_uk_le_scheme()
CASE = "case-fenwick"
PRIYA = Principal(id="acct-priya", clearance="SECRET", org_unit="unit-1")
OLU = Principal(id="acct-olu", clearance="OFFICIAL", org_unit="unit-1")
NOW = datetime(2026, 12, 6, 15, 0, tzinfo=UTC)


def _h(classification: str) -> Handling:
    return Handling(classification=classification, handling_code="P", owning_unit="unit-1", originator="unit-1")


class _Analytics:
    """Calls in March: four OFFICIAL and one SECRET (the 9th); one SECRET call in June; an OFFICIAL email and a SECRET meeting in March.
    A reader is counted only the events they may view, and every read answers from the events its request's filter selects (the edge
    type, the window, ends included, as the adapter's `WHERE` does): a fake that ignored the filter could not be shown wrong for
    `any_withheld` saying "withheld" of a block whose own events are all the reader's (rule 15)."""

    def __init__(self) -> None:
        self.events = [(datetime(2026, 3, 2 + n, 9, tzinfo=UTC), _h("OFFICIAL"), "CALLED") for n in range(4)]
        self.events.append((datetime(2026, 3, 9, 22, tzinfo=UTC), _h("SECRET"), "CALLED"))
        self.events.append((datetime(2026, 6, 1, 8, tzinfo=UTC), _h("SECRET"), "CALLED"))
        self.events.append((datetime(2026, 3, 3, 10, tzinfo=UTC), _h("OFFICIAL"), "EMAILED"))
        self.events.append((datetime(2026, 3, 4, 10, tzinfo=UTC), _h("SECRET"), "MET"))
        self.asked: list[tuple[str, Any]] = []

    def _selected(self, flt: Any) -> list[tuple[datetime, Handling, str]]:
        """The events the filter names: its edge types, and its window with both ends included."""
        chosen = []
        for at, h, kind in self.events:
            if flt.edge_types and kind not in flt.edge_types:
                continue
            if flt.window is not None and (at < flt.window.valid_from or (flt.window.valid_to is not None and at > flt.window.valid_to)):
                continue
            chosen.append((at, h, kind))
        return chosen

    def _seen(self, who: Principal, flt: Any) -> list[datetime]:
        return [at for at, h, _ in self._selected(flt) if principal_may_view(h, who, SCHEME)]

    async def any_withheld(self, req: Any, who: Principal) -> bool:
        self.asked.append(("withheld", req.filter))
        return any(not principal_may_view(h, who, SCHEME) for _, h, _ in self._selected(req.filter))

    async def trend(self, req: Any, who: Principal) -> TrendResult:
        self.asked.append(("trend", req.filter))
        seen = self._seen(who, req.filter)
        return TrendResult(interval="week", measure="count", points=[TrendPoint(period_start=datetime(2026, 3, 2, tzinfo=UTC), value=len(seen))],
                           total=len(seen), events=len(seen), classifications=sorted({h.classification for at, h, _ in self._selected(req.filter) if at in seen}))  # fmt: skip

    async def list_events(self, req: Any, who: Principal) -> EventListResult:
        self.asked.append(("list", req.filter))
        return EventListResult(total=len(self._seen(who, req.filter)), events=[])

    async def histogram(self, req: Any, who: Principal) -> Histogram:
        self.asked.append(("histogram", req.bucketing))
        seen = self._seen(who, req.filter)
        if req.bucketing is HistogramBucketing.WEEKDAY_HOUR:
            buckets = [HistogramBucket(weekday=at.weekday(), hour=at.hour, count=1) for at in seen]
        else:
            buckets = [HistogramBucket(label="F", count=len(seen))]
        return Histogram(bucketing=req.bucketing, buckets=buckets, total=len(seen))

    async def geo_bins(self, req: Any, who: Principal) -> list[GeoBin]:
        self.asked.append(("geo", req.precision))
        return [GeoBin(cell_id="c1", centroid_lon=-1.5, centroid_lat=54.0, count=len(self._seen(who, req.filter)))]


class _CountingGraph(_Graph):
    async def type_counts(self, principal: Principal) -> TypeCounts:
        counts: dict[str, int] = {}
        for node in self.nodes.values():
            if principal_may_view(node.handling, principal, SCHEME):
                counts[node.type] = counts.get(node.type, 0) + 1
        return TypeCounts(nodes=counts)

    async def match_count(self, pattern: Any, principal: Principal, *, ceiling: int) -> int:
        kind = pattern.nodes[0].entity_type
        n = sum(1 for x in self.nodes.values() if x.type == kind and principal_may_view(x.handling, principal, SCHEME))
        return min(n, ceiling)

    async def match(self, pattern: Any, principal: Principal) -> Any:
        from schemas.domain import Subgraph

        kind = pattern.nodes[0].entity_type
        return Subgraph(nodes=[x for x in self.nodes.values() if x.type == kind and principal_may_view(x.handling, principal, SCHEME)], edges=[])


def _world(graph: _CountingGraph | None = None) -> tuple[ReportCanvasService, InMemoryReports, _Analytics, Any]:
    graph = graph or _CountingGraph(VANCE, SECRET_SOURCE)
    dossiers = _service(graph)
    analytics = _Analytics()
    store = InMemoryReports()
    ids = iter(f"r-{n}" for n in range(100))
    service = ReportCanvasService(store, analytics, graph, SCHEME, dossiers=dossiers, now=lambda: NOW, new_id=lambda: next(ids))
    return service, store, analytics, dossiers


def _calls(view: str = "over_time", **more: object) -> Block:
    return Block(id=f"b-{view}", source="event", kind="CALLED", view=view, date_from=date(2026, 3, 1), date_to=date(2026, 4, 30), **more)  # type: ignore[arg-type]


async def test_an_event_block_over_time_says_withheld_only_when_some_are() -> None:
    service, store, analytics, _ = _world()
    report = await service.start(CASE, PRIYA, "Throw-over weeks")
    await service.add_block(CASE, report.id, PRIYA, _calls())
    olu = await service.read(CASE, report.id, OLU)
    (block,) = olu.blocks
    assert (block.title, block.total, block.withheld) == ("CALLED: over time, by week", 4, True)
    assert [p.value for p in block.points] == [4]
    assert block.marking == "OFFICIAL"
    priya = await service.read(CASE, report.id, PRIYA)
    assert (priya.blocks[0].total, priya.blocks[0].withheld, priya.blocks[0].marking, priya.marking) == (5, False, "SECRET", "SECRET")
    # The case's own events, the block's kind and dates, in every read.
    trend_filter = next(f for k, f in analytics.asked if k == "trend")
    assert (trend_filter.investigation_scope, trend_filter.edge_types, trend_filter.inherited) == (CASE, ["CALLED"], None)
    assert trend_filter.window is not None and trend_filter.window.valid_from == datetime(2026, 3, 1, tzinfo=UTC)


async def test_withheld_is_decided_over_the_events_the_blocks_own_filter_selects() -> None:
    """`any_withheld` is asked of the block's own events (its kind, its dates), as the adapter's `WHERE` does, never of every event the
    case holds: a hidden SECRET meeting, a hidden call in June or one on the 9th says nothing of a block that does not name it (rule 3's
    other face: a yes that tells of data the block never read). The fake answers from the filter's own events; red before, when it
    answered from them all and said "withheld" of every block below."""
    service, _, analytics, _ = _world()
    report = await service.start(CASE, PRIYA, "Withheld by filter")
    blocks = {
        "emailed": _calls("count").model_copy(update={"id": "emailed", "kind": "EMAILED"}),  # its one event is OFFICIAL
        "to-the-8th": _calls("count").model_copy(update={"id": "to-the-8th", "date_to": date(2026, 3, 8)}),  # the SECRET call is the 9th
        "to-the-9th": _calls("count").model_copy(update={"id": "to-the-9th", "date_to": date(2026, 3, 9)}),  # the 9th, ends included
        "june": _calls("count").model_copy(update={"id": "june", "date_from": date(2026, 6, 1), "date_to": date(2026, 6, 30)}),
        "met": _calls("count").model_copy(update={"id": "met", "kind": "MET"}),
        "none": _calls("count").model_copy(update={"id": "none", "kind": "SPOKE"}),  # no event at all
    }
    for block in blocks.values():
        await service.add_block(CASE, report.id, PRIYA, block)
    for reader, expected in (
        (OLU, {"emailed": False, "to-the-8th": False, "to-the-9th": True, "june": True, "met": True, "none": False}),
        (PRIYA, dict.fromkeys(blocks, False)),
    ):
        read = await service.read(CASE, report.id, reader)
        assert {b.block.id: b.withheld for b in read.blocks} == expected, reader.id
    # Each block asked with its own filter: the fake was shown the edge type and the window, and answered from them.
    asked = {tuple(f.edge_types): f for k, f in analytics.asked if k == "withheld"}
    assert {"EMAILED", "MET", "SPOKE", "CALLED"} == {kinds[0] for kinds in asked}


async def test_each_event_view_reads_its_port() -> None:
    service, _, analytics, _ = _world()
    report = await service.start(CASE, PRIYA, "Views")
    for view, more in (("count", {}), ("day_hour", {}), ("breakdown", {"property": "wing"}), ("map", {})):
        await service.add_block(CASE, report.id, PRIYA, _calls(view, **more))
    read = await service.read(CASE, report.id, OLU)
    by = {b.block.view: b for b in read.blocks}
    assert by["count"].total == 4
    assert len(by["day_hour"].points) == 4 and by["day_hour"].points[0].label.startswith("Mon")
    assert [(p.label, p.value) for p in by["breakdown"].points] == [("F", 4)]
    assert by["map"].total == 4
    assert all(b.withheld for b in read.blocks)
    kinds = {k for k, _ in analytics.asked}
    assert {"list", "histogram", "geo", "withheld"} <= kinds


async def test_an_item_block_counts_what_the_reader_may_see() -> None:
    from tests.services.api.test_dossier_service import _node

    graph = _CountingGraph(VANCE, SECRET_SOURCE, _node("node-2", "Fairlop, Dominic"))
    service, _, _, _ = _world(graph)
    report = await service.start(CASE, PRIYA, "People")
    await service.add_block(CASE, report.id, PRIYA, Block(id="p", source="item", kind="Person", view="count"))
    await service.add_block(CASE, report.id, PRIYA, Block(id="w", source="item", kind="Person", view="breakdown", property="name"))
    olu = await service.read(CASE, report.id, OLU)
    assert olu.blocks[0].total == 2 and olu.blocks[0].withheld is False  # no item answer is ever "withheld"
    assert sorted(p.label for p in olu.blocks[1].points) == ["Fairlop, Dominic", "Vance, Ryan"]
    assert (await service.read(CASE, report.id, PRIYA)).blocks[0].total == 3
    service.BREAKDOWN_CAP = 1
    capped = await service.read(CASE, report.id, OLU)
    assert capped.blocks[1].points == [] and capped.blocks[1].note == "Too many items to break down here. Choose a count."


async def test_a_dossier_block_is_left_out_for_a_reader_who_may_not_read_it() -> None:
    service, _, _, dossiers = _world()
    hidden = await dossiers.start(CASE, PRIYA, "A source names the supplier")
    await dossiers.add_item(CASE, hidden.id, PRIYA, "node-source", "for", "")
    shown = await dossiers.start(CASE, PRIYA, "Vance runs the supply")
    report = await service.start(CASE, PRIYA, "Dossiers")
    for d in (hidden, shown):
        await service.add_block(CASE, report.id, PRIYA, Block(id=d.id, source="dossier", kind=d.id, view="summary"))
    olu = await service.read(CASE, report.id, OLU)
    assert [b.title for b in olu.blocks] == ["Vance runs the supply"]
    assert "A source names" not in olu.model_dump_json()
    assert len((await service.read(CASE, report.id, PRIYA)).blocks) == 2


async def test_a_published_version_is_read_as_published() -> None:
    service, store, _, _ = _world()
    report = await service.start(CASE, PRIYA, "Throw-over weeks")
    await service.add_block(CASE, report.id, PRIYA, _calls())
    await service.publish(CASE, report.id, PRIYA)
    await service.add_block(CASE, report.id, PRIYA, _calls("count"))
    published = await service.read_published(CASE, report.id, OLU)
    assert (published.version, len(published.blocks)) == (2, 1)
    assert [r.id for r in await service.published(CASE, OLU)] == [report.id]
    await service.withdraw(CASE, report.id, 2, PRIYA, "Superseded.")
    with pytest.raises(NotPublishedError):
        await service.read_published(CASE, report.id, OLU)
    assert await service.published(CASE, OLU) == []
    _ = with_block  # the store's transitions are the service's


async def test_a_published_report_shows_only_dossier_versions_published_by_then() -> None:
    """The F2/C4 clearing review's M2 (R100, FS6 "frozen"): a published report's dossier block is the dossier's newest live
    publication made at or before the report's own, read frozen. A dossier never published is left out, and nothing done to
    the dossier after the report was published changes the published read. The draft still shows the working dossier."""
    from datetime import timedelta

    from ontology.yardstick import load_phia_yardstick

    service, _, _, dossiers = _world()
    labels = load_phia_yardstick().labels()
    clock = [NOW]
    dossiers._now = service._now = lambda: clock[0]
    working = await dossiers.start(CASE, PRIYA, "Working theory, never published")
    await dossiers.conclude(CASE, working.id, PRIYA, "Not yet.", labels[2])
    closed = await dossiers.start(CASE, PRIYA, "Vance runs the supply")
    await dossiers.conclude(CASE, closed.id, PRIYA, "Calls and the cell search agree.", labels[3])
    await dossiers.close(CASE, closed.id, PRIYA, "supported")
    await dossiers.publish(CASE, closed.id, PRIYA)
    report = await service.start(CASE, PRIYA, "Supply")
    for d in (working, closed):
        await service.add_block(CASE, report.id, PRIYA, Block(id=d.id, source="dossier", kind=d.id, view="summary"))
    clock[0] = NOW + timedelta(hours=1)
    await service.publish(CASE, report.id, PRIYA)

    def shown(view: Any) -> list[tuple[str, str | None, str | None]]:
        return [(b.title, b.status, b.confidence) for b in view.blocks]

    frozen = [("Vance runs the supply", "Supported", labels[3])]
    for reader in (OLU, PRIYA):
        assert shown(await service.read_published(CASE, report.id, reader)) == frozen
    assert "never published" not in (await service.read_published(CASE, report.id, OLU)).model_dump_json()
    # Later: the working dossier is closed and published, the published one reopened, changed and published again.
    clock[0] = NOW + timedelta(hours=2)
    await dossiers.close(CASE, working.id, PRIYA, "not_supported")
    await dossiers.publish(CASE, working.id, PRIYA)
    await dossiers.reopen(CASE, closed.id, PRIYA)
    await dossiers.conclude(CASE, closed.id, PRIYA, "The search found nothing.", labels[1])
    await dossiers.close(CASE, closed.id, PRIYA, "not_supported")
    await dossiers.publish(CASE, closed.id, PRIYA)
    for reader in (OLU, PRIYA):
        assert shown(await service.read_published(CASE, report.id, reader)) == frozen
    # The draft is the working canvas: every dossier as it stands now.
    assert [b.title for b in (await service.read(CASE, report.id, PRIYA)).blocks] == [
        "Working theory, never published", "Vance runs the supply",
    ]  # fmt: skip


async def test_an_item_count_and_an_event_tables_ends_set_the_blocks_marking() -> None:
    """The F2/C4 clearing review's M3 (b): a block's marking floors at what it shows. An item count is marked at the highest of
    what it counted, so a count of a SECRET item never leaves the report at the scheme's lowest. An event table names each event's
    ends, so their classifications count as well as the events'. Red before: the count had no marking, and the table was marked
    OFFICIAL while naming a SECRET person."""
    from schemas.analytics import EventRecord

    service, _, analytics, _ = _world()
    report = await service.start(CASE, PRIYA, "People and calls")
    await service.add_block(CASE, report.id, PRIYA, Block(id="p", source="item", kind="Person", view="count"))
    priya = await service.read(CASE, report.id, PRIYA)
    (count,) = priya.blocks
    assert (count.total, count.marking, priya.marking) == (2, "SECRET", "SECRET")
    olu = await service.read(CASE, report.id, OLU)
    assert (olu.blocks[0].total, olu.blocks[0].marking) == (1, "OFFICIAL")

    async def one_call(req: Any, who: Principal) -> EventListResult:
        row = EventRecord(
            event_id="ev-1", edge_id="e-1", edge_type="CALLED", source_id=VANCE.id, target_id=SECRET_SOURCE.id,
            occurred_at=datetime(2026, 3, 2, 9, tzinfo=UTC), investigation_scope=CASE, handling=_h("OFFICIAL"),
        )  # fmt: skip
        return EventListResult(total=1, events=[row])

    analytics.events = analytics.events[:4]  # the calls themselves all OFFICIAL
    analytics.list_events = one_call  # type: ignore[method-assign]
    table = await service.start(CASE, PRIYA, "Calls")
    await service.add_block(CASE, table.id, PRIYA, _calls("table"))
    shown = (await service.read(CASE, table.id, PRIYA)).blocks[0]
    assert shown.rows[0][1:] == ["Vance, Ryan", "Source 41"]
    assert shown.marking == "SECRET"
    hidden = (await service.read(CASE, table.id, OLU)).blocks[0]
    assert (hidden.rows[0][2], hidden.marking) == ("An item", "OFFICIAL")


async def test_a_hidden_dossier_block_leaves_no_trace_in_the_count_or_a_move() -> None:
    """The F2/C4 clearing review's M4 (rule 3): with a dossier block OLU may not read between two blocks they may, the case's list
    counts the blocks OLU is shown, and *Move down* changes places with the next block OLU is shown, the hidden one keeping its
    place. Red before: the list counted three, and the move swapped OLU's block with the hidden one, which OLU saw as no change."""
    service, _, _, dossiers = _world()
    hidden = await dossiers.start(CASE, PRIYA, "A source names the supplier")
    await dossiers.add_item(CASE, hidden.id, PRIYA, "node-source", "for", "")
    report = await service.start(CASE, PRIYA, "Supply")
    first = Block(id="b-first", source="event", kind="CALLED", view="count", x=0, y=0)
    # Its id is the route's own kind, `b-…`, never the dossier's (the N-fixes review's S4): a shown set keyed on the block's id
    # in place of the dossier it names would be found out.
    secret = Block(id="b-hidden", source="dossier", kind=hidden.id, view="summary", x=0, y=4)
    last = Block(id="b-last", source="event", kind="CALLED", view="over_time", x=0, y=8)
    for block in (first, secret, last):
        await service.add_block(CASE, report.id, PRIYA, block)
    (row,) = await service.list_reports(CASE, OLU)
    assert row.blocks == 2
    assert (await service.list_reports(CASE, PRIYA))[0].blocks == 3
    moved = await service.reorder_block(CASE, report.id, OLU, "b-first", "down")
    assert [b.block.id for b in moved.blocks] == ["b-last", "b-first"]
    held = {b.id: (b.x, b.y) for b in (await service.store.latest(CASE, report.id)).content.blocks}  # type: ignore[union-attr]
    assert held == {"b-first": (0, 8), "b-hidden": (0, 4), "b-last": (0, 0)}


async def _olu_fills_and_tidies(
    plant: bool,
) -> tuple[list[str], dict[str, tuple[int, int, int, int]], tuple[int, int] | None, int]:
    """PRIYA starts a report of 22 event blocks, with or without a dossier block OLU may not read (planted at 6,0, where Tidy would
    put OLU's second block). OLU then adds two blocks, the 23rd and 24th they are shown, and a third, refused at 24; then tidies.
    Returns what OLU was told of each add, the places of the blocks OLU is shown after Tidy, the hidden block's place, and how many
    blocks PRIYA, cleared for every one, is shown in the case's list. The hidden block's id is `b-hidden`, never the dossier's (S4)."""
    service, _, _, dossiers = _world()
    report = await service.start(CASE, PRIYA, "Supply")
    hidden_id = None
    if plant:
        hidden = await dossiers.start(CASE, PRIYA, "A source names the supplier")
        await dossiers.add_item(CASE, hidden.id, PRIYA, "node-source", "for", "")
        hidden_id = "b-hidden"
        await service.add_block(CASE, report.id, PRIYA, Block(id="b-hidden", source="dossier", kind=hidden.id, view="summary", x=6, y=0))
    for n in range(22):
        await service.add_block(CASE, report.id, PRIYA, Block(id=f"b-{n:02}", source="event", kind="CALLED", view="count", x=0, y=n))
    told: list[str] = []
    for n in range(22, 25):
        try:
            await service.add_block(CASE, report.id, OLU, Block(id=f"b-{n:02}", source="event", kind="CALLED", view="count", x=0, y=n))
            told.append("added")
        except Exception as refusal:  # noqa: BLE001 - what OLU is told, whatever its type
            told.append(f"{type(refusal).__name__}: {refusal}")
    tidied = await service.tidy(CASE, report.id, OLU)
    places = {b.block.id: (b.block.x, b.block.y, b.block.w, b.block.h) for b in tidied.blocks}
    held = (await service.store.latest(CASE, report.id)).content.blocks  # type: ignore[union-attr]
    hidden_at = next(((b.x, b.y) for b in held if b.id == hidden_id), None)
    (row,) = await service.list_reports(CASE, PRIYA)
    return told, places, hidden_at, row.blocks


async def test_a_hidden_dossier_block_is_neither_counted_by_the_cap_nor_laid_out_by_tidy() -> None:
    """The F2/C4 re-clearing's N1 (rule 3): the 24-block cap counts, and Tidy lays out, only the blocks the person is shown, so OLU,
    below the dossier's clearance, is told and given exactly what they would be with no hidden block there, and the hidden block keeps
    its place. Red before: OLU, shown 23, was refused "at most 24 blocks"; and Tidy put the hidden block at (6, 0), OLU's second block
    at (0, 4)."""
    plain = await _olu_fills_and_tidies(plant=False)
    planted = await _olu_fills_and_tidies(plant=True)
    assert plain[0] == ["added", "added", "ReportRefusal: A report can hold at most 24 blocks."]
    assert planted[0] == plain[0]
    assert planted[1] == plain[1]
    assert (plain[1]["b-00"], plain[1]["b-01"]) == ((0, 0, 6, 4), (6, 0, 6, 4))
    assert planted[2] == (6, 0)
    assert (plain[3], planted[3]) == (24, 25)  # PRIYA is shown the hidden block, and OLU's 24


class _LongAnalytics(_Analytics):
    """105 weeks of calls with no dates on the block: a trend past its periods is refused, as the adapters refuse it
    (`TrendLimitExceeded`, the bound in `TrendRequest.max_periods`)."""

    def __init__(self) -> None:
        super().__init__()
        start = datetime(2024, 1, 1, 9, tzinfo=UTC)
        self.events = [(start + timedelta(weeks=n), _h("OFFICIAL"), "CALLED") for n in range(105)]

    async def trend(self, req: Any, who: Principal) -> TrendResult:
        from ports.analytics import TrendLimitExceeded

        seen = self._seen(who, req.filter)
        first, last = min(seen), max(seen)
        weeks = (last - first).days // 7 + 1
        months = (last.year - first.year) * 12 + last.month - first.month + 1
        periods = weeks if req.interval == "week" else months
        if periods > req.max_periods:
            raise TrendLimitExceeded("periods", req.max_periods, periods)
        return await super().trend(req, who)


async def test_a_block_over_more_weeks_than_a_trend_draws_says_so_and_never_fails() -> None:
    """The F2/C4 clearing review's M5: an event block's marking is not taken from a weekly trend, so a block with no dates over
    105 weeks of events still reads: its count, and over time the bound said in words (rule 2), never an exception, on the draft
    and on the published read. Red before: `TrendLimitExceeded` on every read."""
    service, _, _, _ = _world()
    service._analytics = _LongAnalytics()  # type: ignore[assignment]
    report = await service.start(CASE, PRIYA, "Two years of calls")
    await service.add_block(CASE, report.id, PRIYA, Block(id="n", source="event", kind="CALLED", view="count"))
    await service.add_block(CASE, report.id, PRIYA, Block(id="w", source="event", kind="CALLED", view="over_time"))
    await service.publish(CASE, report.id, PRIYA)
    for read in (await service.read(CASE, report.id, PRIYA), await service.read_published(CASE, report.id, OLU)):
        count, weekly = read.blocks
        assert (count.total, count.marking) == (105, "OFFICIAL")
        assert weekly.points == [] and weekly.marking == "OFFICIAL"
        assert weekly.note == "Too many weeks to draw by week here (more than 104). Narrow the dates."


async def test_a_table_past_its_twenty_rows_says_so_and_an_item_note_asks_for_no_dates() -> None:
    """The F2/C4 clearing review's S7 (rule 2): a table draws its first twenty rows and says "The first 20 of N" beside them,
    never cut silently, for events and for items alike; and an item block, which has no dates, is never told to narrow them.
    Red before: twenty rows and nothing said, and "Narrow the dates" on an item breakdown."""
    from schemas.analytics import EventRecord

    from tests.services.api.test_dossier_service import _node

    people = [_node(f"node-p{n:02d}", f"Person {n:02d}") for n in range(25)]
    service, _, analytics, _ = _world(_CountingGraph(*people))
    report = await service.start(CASE, PRIYA, "Many")
    await service.add_block(CASE, report.id, PRIYA, Block(id="t", source="item", kind="Person", view="table"))

    async def many_calls(req: Any, who: Principal) -> EventListResult:
        rows = [EventRecord(event_id=f"ev-{n}", edge_id=f"e-{n}", edge_type="CALLED", source_id="node-p00", target_id="node-p01",
                            occurred_at=datetime(2026, 3, 2, 9, tzinfo=UTC), investigation_scope=CASE, handling=_h("OFFICIAL"))
                for n in range(min(req.limit, 30))]  # fmt: skip
        return EventListResult(total=30, events=rows)

    analytics.list_events = many_calls  # type: ignore[method-assign]
    await service.add_block(CASE, report.id, PRIYA, _calls("table"))
    items, events = (await service.read(CASE, report.id, PRIYA)).blocks
    assert (len(items.rows), items.total, items.cut) == (20, 25, "The first 20 of 25.")
    assert (len(events.rows), events.total, events.cut) == (20, 30, "The first 20 of 30.")
    service.BREAKDOWN_CAP = 1
    await service.add_block(CASE, report.id, PRIYA, Block(id="b", source="item", kind="Person", view="breakdown", property="name"))
    capped = (await service.read(CASE, report.id, PRIYA)).blocks[-1]
    assert capped.note == "Too many items to break down here. Choose a count."


async def test_a_published_reports_row_is_marked_as_its_read_is_for_that_reader() -> None:
    """The owner's R155, Published 1 (a) (rule 3): each report's row on Published shows its marking as worked out for the reader,
    the same as that reader's read of it, frozen as published. Red before: the row carried no marking."""
    service, _, _, _ = _world()
    report = await service.start(CASE, PRIYA, "Throw-over weeks")
    await service.add_block(CASE, report.id, PRIYA, _calls())  # four OFFICIAL calls and one SECRET
    await service.publish(CASE, report.id, PRIYA)
    for reader, marking in ((PRIYA, "SECRET"), (OLU, "OFFICIAL")):
        (row,) = await service.published(CASE, reader)
        assert row.marking == marking
        assert row.marking == (await service.read_published(CASE, report.id, reader)).marking
