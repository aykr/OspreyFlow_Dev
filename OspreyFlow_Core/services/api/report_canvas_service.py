"""A report's figures as each reader is shown them (FS6; the owner's rulings R99 and R100; the
draft ADR-152 Amendment 7, decision 5). The store and its transitions are `report_canvas.py`.

**Nothing here is stored.** Each block's figures are computed when the report is read, as the
reader, through the ports' own access-filtered reads (rule 3): the analytics port's `trend`,
`list_events`, `histogram` and `geo_bins` for a kind of event, over the case's own events
(`own_events_only`), the block's kind and its dates; the graph's `type_counts`, `match_count` and
`match` for a kind of item, over the case's own datasets: every canvas route names the case, so the
reader it hands here is already scoped to it (`app.get_principal`, `dataset_scope.scope_to_case`;
the F2/C4 review's S7); the dossiers' own rule for a dossier. A reader is shown only what they
may see, and every count is of that (rule 7).

**Withheld, never zero** (R99): an event block asks the port's `any_withheld`, a yes or no decided
in the adapter's query (ADR-134 decision 4's trace), and says so in words. An item block says
nothing of what is withheld: no port answers it, and a count never pretends to.

**A dossier block the reader may not read is left out entirely** (rule 3), as a cited dossier is.

**A published report's dossiers are as published** (R100; the F2/C4 clearing review's M2): read
as published, a dossier block is the dossier's newest live publication made at or before the
report's own, frozen (`DossierService.published_as_of`); with none, it is left out.

**Never cut** (rule 2): a breakdown or a table of items is matched only when the graph's own count
is below its cap; past it, the block says so in words and draws no figure.

**The marking** of an event block is the highest classification the reader was counted, and for
a table also of the ends it names; of an item count, the highest of the items counted (past the
breakdown's cap, the reader's clearance: marked high, never low); of an item table or breakdown,
the highest of the items shown; of a dossier, its own; a report's is the highest of its blocks',
and the scheme's lowest when nothing is shown (the F2/C4 clearing review's M3 (b)).
"""

from __future__ import annotations

from collections import Counter
from collections.abc import Awaitable, Callable, Iterable
from datetime import UTC, datetime, time, timedelta
from typing import Any, Literal

from pydantic import BaseModel, Field

from conduit_common.identity import new_id as make_id
from ontology.handling import HandlingScheme
from ports.analytics import AnalyticsPort, TrendLimitExceeded
from ports.graph import GraphPort
from schemas.analytics import (
    EventFilter,
    EventListRequest,
    GeoBinRequest,
    HistogramBucketing,
    HistogramRequest,
    TrendInterval,
    TrendRequest,
    WithheldRequest,
)
from schemas.domain import Interval, PatternNode, PatternQuery, Principal

from .dossier_service import STATUS_WORDS, DossierService
from .dossiers import clean_text
from .event_scope import own_events_only
from .evidence_brief import display_name
from .report_canvas import (
    NO_SUCH_DOSSIER,
    VIEW_WORDS,
    Block,
    NotPublishedError,
    ReportContent,
    ReportNotFoundError,
    ReportPublication,
    ReportRefusal,
    ReportStorage,
    ReportVersionNotFoundError,
    StoredReportVersion,
    started,
    tidied,
    with_block,
    with_block_changed,
    with_block_moved,
    with_block_reordered,
    with_title,
    without_block,
)
from .trends import highest

WEEKDAYS = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
TITLE_VIEW = {
    "over_time": "over time, by week",
    "day_hour": "by day and hour",
    "map": "on the map",
    "table": "a table",
    "count": "a count",
}


class FigurePoint(BaseModel):
    label: str
    value: float


class BlockFigures(BaseModel):
    """One block as its reader is shown it."""

    block: Block
    title: str
    total: int | None = None
    points: list[FigurePoint] = Field(default_factory=list)
    rows: list[list[str]] = Field(default_factory=list)
    #: R99: some of what the block counts is above the reader's access (events only).
    withheld: bool = False
    marking: str | None = None
    #: Said in words in place of a figure (a breakdown past its cap).
    note: str | None = None
    #: Said beside a table that draws fewer rows than it holds (rule 2: never cut silently).
    cut: str | None = None
    #: A dossier block's summary.
    status: str | None = None
    confidence: str | None = None


class ReportView(BaseModel):
    id: str
    version: int
    latest_version: int
    title: str
    marking: str
    blocks: list[BlockFigures]
    published: list[int] = Field(default_factory=list)
    started_by: str
    made_by: str
    made_by_name: str | None = None
    made_at: datetime


class ReportSummary(BaseModel):
    id: str
    title: str
    blocks: int
    version: int
    published: bool
    last_by: str
    last_by_name: str | None = None
    last_at: datetime


class PublishedReport(BaseModel):
    id: str
    version: int
    title: str
    #: The report's marking as this reader reads it, frozen as published (R155, Published 1 (a)):
    #: the same as their published read's, so a row never says less than the read shows.
    marking: str
    published_by: str
    published_by_name: str | None = None
    published_at: datetime


Names = Callable[[Iterable[str]], Awaitable[dict[str, str]]]


def _cut(shown: int, held: int) -> str | None:
    """What a table says when it draws fewer rows than it holds (rule 2)."""
    return f"The first {shown:,} of {held:,}." if held > shown else None


#: Told of each change as soon as it is stored, before its figures are worked out: the route's
#: audit, so a change is recorded even when its figures then fail (the F2/C4 clearing review's M5).
Written = Callable[[StoredReportVersion], Awaitable[None]]


async def _no_names(_who: Iterable[str]) -> dict[str, str]:
    return {}


class ReportCanvasService:
    #: The most items a breakdown or a table matches; past it, the block says so (rule 2).
    BREAKDOWN_CAP = 1000
    #: The rows a table draws; past them it says "The first 20 of N" (rule 2; review S7).
    TABLE_ROWS = 20
    #: The months an event block's marking is counted over (a hundred years): past them, the
    #: block is marked at the reader's clearance (review M5).
    MARKING_MONTHS = 1200

    def __init__(
        self,
        store: ReportStorage,
        analytics: AnalyticsPort,
        graph: GraphPort,
        scheme: HandlingScheme,
        *,
        dossiers: DossierService,
        names: Names = _no_names,
        now: Callable[[], datetime] = lambda: datetime.now(UTC),
        new_id: Callable[[], str] = make_id,
    ) -> None:
        self.store = store
        self._analytics = analytics
        self._graph = graph
        self._scheme = scheme
        self._dossiers = dossiers
        self._names = names
        self._now = now
        self._new_id = new_id

    # --- figures --------------------------------------------------------------------------

    def _filter(self, case_id: str, block: Block) -> EventFilter:
        window = None
        if block.date_from is not None or block.date_to is not None:
            start = block.date_from or datetime(1970, 1, 1, tzinfo=UTC).date()
            end = (
                datetime.combine(block.date_to, time(), tzinfo=UTC) + timedelta(days=1)
                if block.date_to
                else None
            )
            window = Interval(valid_from=datetime.combine(start, time(), tzinfo=UTC), valid_to=end)
        return own_events_only(
            EventFilter(investigation_scope=case_id, edge_types=[block.kind], window=window)
        )

    def _title(self, block: Block) -> str:
        if block.view == "breakdown":
            return f"{block.kind}: breakdown by {block.property}"
        return f"{block.kind}: {TITLE_VIEW.get(block.view, VIEW_WORDS[block.view])}"

    async def _event_marking(self, flt: EventFilter, reader: Principal) -> str | None:
        """The highest classification the reader is counted in the block's events: from a count
        by month, which a block's dates rarely take past its bound (the F2/C4 clearing review's
        M5: never from the weekly trend, whose 104 weeks a block with no dates passes in two
        years). Past even that bound, the reader's clearance: marked high, never low."""
        try:
            counted = await self._analytics.trend(
                TrendRequest(
                    filter=flt, interval=TrendInterval.MONTH, max_periods=self.MARKING_MONTHS
                ),
                reader,
            )
        except TrendLimitExceeded:
            return reader.clearance
        return highest(counted.classifications, self._scheme.classification)

    async def _event_figures(self, case_id: str, block: Block, reader: Principal) -> BlockFigures:
        flt = self._filter(case_id, block)
        marking = await self._event_marking(flt, reader)
        withheld = await self._analytics.any_withheld(WithheldRequest(filter=flt), reader)
        figures = BlockFigures(
            block=block, title=self._title(block), withheld=withheld, marking=marking
        )
        if block.view == "over_time":
            try:
                trend = await self._analytics.trend(
                    TrendRequest(filter=flt, interval=TrendInterval.WEEK), reader
                )
            except TrendLimitExceeded as bound:
                # Rule 2: past the trend's bound the block says so in words and draws nothing.
                figures.note = (
                    f"Too many weeks to draw by week here (more than {bound.cap}). "
                    "Narrow the dates."
                )
                return figures
            figures.total = trend.events
            figures.points = [
                FigurePoint(label=p.period_start.strftime("%-d %b"), value=p.value)
                for p in trend.points
            ]
        elif block.view == "count":
            listed = await self._analytics.list_events(
                EventListRequest(filter=flt, limit=1), reader
            )
            figures.total = listed.total
        elif block.view == "table":
            listed = await self._analytics.list_events(
                EventListRequest(filter=flt, limit=self.TABLE_ROWS), reader
            )
            figures.total = listed.total
            ends = sorted({i for e in listed.events for i in (e.source_id, e.target_id)})
            read = await self._graph.get_nodes(ends, reader)
            named = {n.id: display_name(n) for n in read}
            # Review M3 (b): the table names its ends, so their markings count as the events' do.
            shown = [n.handling.classification for n in read]
            if figures.marking is not None:
                shown.append(figures.marking)
            figures.marking = highest(shown, self._scheme.classification)
            figures.rows = [
                [e.occurred_at.strftime("%-d %b %Y %H:%M"), named.get(e.source_id, "An item"),
                 named.get(e.target_id, "An item")]
                for e in listed.events
            ]  # fmt: skip
            figures.cut = _cut(len(figures.rows), listed.total)
        elif block.view == "day_hour":
            hist = await self._analytics.histogram(
                HistogramRequest(filter=flt, bucketing=HistogramBucketing.WEEKDAY_HOUR), reader
            )
            figures.total = hist.total
            figures.points = [
                FigurePoint(label=f"{WEEKDAYS[b.weekday or 0]} {b.hour or 0:02d}:00", value=b.count)
                for b in hist.buckets
                if b.count
            ]
        elif block.view == "breakdown":
            hist = await self._analytics.histogram(
                HistogramRequest(
                    filter=flt, bucketing=HistogramBucketing.CATEGORICAL, field=block.property
                ),
                reader,
            )
            figures.total = hist.total
            figures.points = [
                FigurePoint(label=b.label or "Not recorded", value=b.count) for b in hist.buckets
            ]
        elif block.view == "map":
            bins = await self._analytics.geo_bins(GeoBinRequest(filter=flt, precision=6), reader)
            figures.total = sum(b.count for b in bins)
            figures.points = [FigurePoint(label=b.cell_id, value=b.count) for b in bins]
        return figures

    async def _item_figures(self, block: Block, reader: Principal) -> BlockFigures:
        figures = BlockFigures(block=block, title=self._title(block))
        pattern = PatternQuery(nodes=[PatternNode(var="n", entity_type=block.kind)], edges=[],
                               limit=self.BREAKDOWN_CAP)  # fmt: skip
        if block.view == "count":
            counts = await self._graph.type_counts(reader)
            figures.total = counts.nodes.get(block.kind, 0)
            figures.marking = await self._count_marking(pattern, figures.total, reader)
            return figures
        count = await self._graph.match_count(pattern, reader, ceiling=self.BREAKDOWN_CAP)
        if count >= self.BREAKDOWN_CAP:
            # An item block has no dates (review S7): it is never told to narrow them.
            figures.note = "Too many items to break down here. Choose a count."
            return figures
        matched = await self._graph.match(pattern, reader)
        nodes = [n for n in matched.nodes if n.type == block.kind]
        figures.total = len(nodes)
        figures.marking = highest(
            [n.handling.classification for n in nodes], self._scheme.classification
        )
        if block.view == "breakdown":
            values = Counter(
                str(n.properties.get(block.property or "", "Not recorded")) for n in nodes
            )
            figures.points = [
                FigurePoint(label=label, value=n)
                for label, n in sorted(values.items(), key=lambda kv: (-kv[1], kv[0]))
            ]
        else:
            figures.rows = [[display_name(n), n.type] for n in nodes[: self.TABLE_ROWS]]
            figures.cut = _cut(len(figures.rows), len(nodes))
        return figures

    async def _count_marking(
        self, pattern: PatternQuery, total: int, reader: Principal
    ) -> str | None:
        """An item count's marking (review M3 (b)): the highest of the items it counted, read as
        the reader. Past the breakdown's cap they are not read one by one, and the count is marked
        at the reader's clearance, the most it can hold for them: marked high, never low."""
        if total == 0:
            return None
        if total >= self.BREAKDOWN_CAP:
            return reader.clearance
        matched = await self._graph.match(pattern, reader)
        kind = pattern.nodes[0].entity_type
        return highest(
            [n.handling.classification for n in matched.nodes if n.type == kind],
            self._scheme.classification,
        )

    async def _dossier_figures(
        self, case_id: str, block: Block, reader: Principal, published_at: datetime | None
    ) -> BlockFigures | None:
        if published_at is not None:
            # The F2/C4 clearing review's M2 (R100): a published report shows the dossier's
            # newest live publication made by the report's own, frozen; never a working version.
            frozen = await self._dossiers.published_as_of(case_id, block.kind, reader, published_at)
            if frozen is None:
                return None  # not published by then, or not this reader's: left out entirely
            view = frozen
        elif await self._dossiers.title(case_id, block.kind, reader) is None:
            return None  # rule 3: left out entirely
        else:
            view = await self._dossiers.read(case_id, block.kind, reader)
        conclusion = view.conclusion
        return BlockFigures(
            block=block, title=view.hypothesis, marking=view.marking,
            status=STATUS_WORDS[view.status],
            confidence=conclusion.confidence if conclusion is not None else None,
        )  # fmt: skip

    async def _figures(
        self,
        case_id: str,
        content: ReportContent,
        reader: Principal,
        published_at: datetime | None = None,
    ) -> list[BlockFigures]:
        out: list[BlockFigures] = []
        for block in content.blocks:
            if block.source == "event":
                out.append(await self._event_figures(case_id, block, reader))
            elif block.source == "item":
                out.append(await self._item_figures(block, reader))
            else:
                shown = await self._dossier_figures(case_id, block, reader, published_at)
                if shown is not None:
                    out.append(shown)
        return out

    async def _view(
        self,
        case_id: str,
        held: StoredReportVersion,
        latest: int,
        reader: Principal,
        published_at: datetime | None = None,
    ) -> ReportView:
        blocks = await self._figures(case_id, held.content, reader, published_at)
        names = await self._names({held.made_by})
        published = sorted(
            p.version
            for p in await self.store.publications(case_id)
            if p.report_id == held.report_id and p.withdrawn_at is None
        )
        return ReportView(
            id=held.report_id, version=held.version, latest_version=latest,
            title=held.content.title,
            marking=highest([b.marking for b in blocks if b.marking], self._scheme.classification)
            or self._scheme.classification[0],
            blocks=blocks, published=published, started_by=held.started_by,
            made_by=held.made_by, made_by_name=names.get(held.made_by), made_at=held.made_at,
        )  # fmt: skip

    # --- reading --------------------------------------------------------------------------

    async def _latest(self, case_id: str, report_id: str) -> StoredReportVersion:
        held = await self.store.latest(case_id, report_id)
        if held is None:
            raise ReportNotFoundError
        return held

    async def read(
        self, case_id: str, report_id: str, reader: Principal, version: int | None = None
    ) -> ReportView:
        latest = await self._latest(case_id, report_id)
        held = latest
        if version is not None:
            found = await self.store.version(case_id, report_id, version)
            if found is None:
                raise ReportVersionNotFoundError
            held = found
        return await self._view(case_id, held, latest.version, reader)

    def _shown(self, content: ReportContent, readable: set[str]) -> set[str]:
        """The ids of the blocks this reader is shown: every event and item block, and a dossier
        block whose dossier they may read (rule 3; the F2/C4 clearing review's M4)."""
        return {b.id for b in content.blocks if b.source != "dossier" or b.kind in readable}

    async def list_reports(self, case_id: str, reader: Principal) -> list[ReportSummary]:
        """Each report's newest version, its blocks counted as this reader is shown them: a
        dossier block they may not read is not counted (review M4)."""
        readable = (await self._dossiers.seen_by(case_id, reader)).readable
        live = {
            p.report_id for p in await self.store.publications(case_id) if p.withdrawn_at is None
        }
        rows = await self.store.list_latest(case_id)
        names = await self._names({r.made_by for r in rows})
        return [
            ReportSummary(
                id=r.report_id,
                title=r.content.title,
                blocks=len(self._shown(r.content, readable)),
                version=r.version,
                published=r.report_id in live,
                last_by=r.made_by,
                last_by_name=names.get(r.made_by),
                last_at=r.made_at,
            )  # fmt: skip
            for r in rows
        ]

    async def published(self, case_id: str, reader: Principal) -> list[PublishedReport]:
        out: list[PublishedReport] = []
        for p in await self.store.publications(case_id):
            if p.withdrawn_at is not None:
                continue
            held = await self.store.version(case_id, p.report_id, p.version)
            if held is None:
                continue
            names = await self._names({p.published_by})
            # R155, Published 1 (a): worked out as this reader's published read works it out.
            read = await self._view(case_id, held, held.version, reader, p.published_at)
            out.append(
                PublishedReport(
                    id=p.report_id,
                    version=p.version,
                    title=held.content.title,
                    marking=read.marking,
                    published_by=p.published_by,
                    published_by_name=names.get(p.published_by),
                    published_at=p.published_at,
                )  # fmt: skip
            )
        return out

    async def read_published(self, case_id: str, report_id: str, reader: Principal) -> ReportView:
        # The F2/C4 clearing review's S2: one answer on Published for a draft and for no report, so
        # no draft is told to exist (rule 3).
        try:
            await self._latest(case_id, report_id)
        except ReportNotFoundError:
            raise NotPublishedError from None
        live = [
            p
            for p in await self.store.publications(case_id)
            if p.report_id == report_id and p.withdrawn_at is None
        ]
        if not live:
            raise NotPublishedError
        newest = max(live, key=lambda p: p.version)
        held = await self.store.version(case_id, report_id, newest.version)
        if held is None:
            raise NotPublishedError
        # A published read tells nothing of a later version (R100, as the dossiers' review S3),
        # and its dossiers are as published by the report's own publication (review M2).
        return await self._view(case_id, held, held.version, reader, newest.published_at)

    # --- changes --------------------------------------------------------------------------

    async def _change(
        self,
        case_id: str,
        report_id: str,
        principal: Principal,
        change: Callable[[ReportContent], ReportContent],
        written: Written | None = None,
    ) -> ReportView:
        async def apply(content: ReportContent) -> ReportContent:
            return change(content)

        held = await self.store.change(case_id, report_id, principal.id, self._now(), apply)
        if written is not None:
            await written(held)
        return await self._view(case_id, held, held.version, principal)

    async def start(
        self, case_id: str, principal: Principal, title: str, written: Written | None = None
    ) -> ReportView:
        held = await self.store.create(
            case_id, self._new_id(), principal.id, self._now(), started(title)
        )
        if written is not None:
            await written(held)
        return await self._view(case_id, held, 1, principal)

    async def set_title(
        self,
        case_id: str,
        report_id: str,
        principal: Principal,
        title: str,
        written: Written | None = None,
    ) -> ReportView:
        return await self._change(
            case_id, report_id, principal, lambda c: with_title(c, title), written
        )

    async def add_block(
        self,
        case_id: str,
        report_id: str,
        principal: Principal,
        block: Block,
        written: Written | None = None,
    ) -> ReportView:
        # The re-clearing's N1: the cap counts the blocks the adder is shown, never a hidden one.
        readable = (await self._dossiers.seen_by(case_id, principal)).readable
        # The N-fixes review's M1 (rule 3): a dossier block names a dossier the adder may read. One
        # they may not and one not in the case are refused in the same words.
        if block.source == "dossier" and block.kind not in readable:
            raise ReportRefusal(NO_SUCH_DOSSIER)
        return await self._change(
            case_id,
            report_id,
            principal,
            lambda c: with_block(c, block, self._shown(c, readable)),
            written,
        )

    async def remove_block(
        self,
        case_id: str,
        report_id: str,
        principal: Principal,
        block_id: str,
        written: Written | None = None,
    ) -> ReportView:
        # The N-fixes review's M2: a block the person is not shown is not found.
        readable = (await self._dossiers.seen_by(case_id, principal)).readable
        return await self._change(
            case_id,
            report_id,
            principal,
            lambda c: without_block(c, block_id, self._shown(c, readable)),
            written,
        )

    async def change_block(
        self,
        case_id: str,
        report_id: str,
        principal: Principal,
        block_id: str,
        written: Written | None = None,
        **changes: Any,
    ) -> ReportView:
        readable = (await self._dossiers.seen_by(case_id, principal)).readable
        return await self._change(
            case_id,
            report_id,
            principal,
            lambda c: with_block_changed(c, block_id, self._shown(c, readable), **changes),
            written,
        )

    async def move_block(
        self, case_id: str, report_id: str, principal: Principal, block_id: str,
        x: int, y: int, w: int, h: int,
        written: Written | None = None,
    ) -> ReportView:  # fmt: skip
        readable = (await self._dossiers.seen_by(case_id, principal)).readable
        return await self._change(
            case_id,
            report_id,
            principal,
            lambda c: with_block_moved(c, block_id, self._shown(c, readable), x, y, w, h),
            written,
        )

    async def reorder_block(
        self, case_id: str, report_id: str, principal: Principal, block_id: str,
        direction: Literal["up", "down"],
        written: Written | None = None,
    ) -> ReportView:  # fmt: skip
        # Review M4: the neighbour is the next block the mover is shown; a hidden one stays.
        readable = (await self._dossiers.seen_by(case_id, principal)).readable
        return await self._change(
            case_id, report_id, principal,
            lambda c: with_block_reordered(c, block_id, direction, self._shown(c, readable)),
            written,
        )  # fmt: skip

    async def tidy(
        self, case_id: str, report_id: str, principal: Principal, written: Written | None = None
    ) -> ReportView:
        # The re-clearing's N1: only the blocks the tidier is shown are laid out.
        readable = (await self._dossiers.seen_by(case_id, principal)).readable
        return await self._change(
            case_id, report_id, principal, lambda c: tidied(c, self._shown(c, readable)), written
        )

    async def publish(
        self, case_id: str, report_id: str, principal: Principal
    ) -> ReportPublication:
        latest = await self._latest(case_id, report_id)
        return await self.store.publish(
            case_id, report_id, latest.version, principal.id, self._now()
        )

    async def withdraw(
        self, case_id: str, report_id: str, version: int, principal: Principal, reason: str
    ) -> ReportPublication:
        await self._latest(case_id, report_id)
        cleaned = clean_text(reason, "reason")
        return await self.store.withdraw(
            case_id, report_id, version, principal.id, self._now(), cleaned
        )


__all__ = [
    "BlockFigures",
    "FigurePoint",
    "PublishedReport",
    "ReportCanvasService",
    "ReportSummary",
    "ReportView",
]
