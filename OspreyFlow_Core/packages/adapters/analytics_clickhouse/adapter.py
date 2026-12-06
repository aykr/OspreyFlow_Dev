"""`AnalyticsClickHouseAdapter` — full `AnalyticsPort` over ClickHouse (the Enterprise profile,
ADR-114 decision 9: the analytics store a cluster of Conduits shares, where DuckDB is in-process).

The DuckDB adapter's queries, method for method, in ClickHouse's SQL: every method compiles an
`EventFilter` plus the same access predicate (`analytics_duckdb/access_filter.py`, unchanged — it
is plain SQL both engines read) into one `WHERE` clause before it aggregates, never filtering a
result afterwards (`00_ARCHITECTURE.md` §2.2). Values travel as typed parameters (`client.py`).

Where ClickHouse differs, and what is done about it:

- A JSON property absent or `null` reads as `NULL`, a string as itself, anything else as its JSON
  text — what DuckDB's `json_extract_string` gives (`_field_expression`).
- `ST_Covers` is `pointInPolygon` plus an explicit test for a point on a ring (`_COVERED`).
- An update is a mutation, run synchronously (`mutations_sync = 2`), so a read straight after a
  `geocode_events` sees what it wrote, as it does on DuckDB.
- `MAX` over no rows is `0` in ClickHouse, not `NULL`; `maxOrNull` keeps "no partition yet".
"""

from __future__ import annotations

import asyncio
import json
import math
import struct
from collections.abc import Sequence
from datetime import UTC, date, datetime, timedelta
from typing import Any, cast

from adapters.analytics_duckdb import proximity
from adapters.analytics_duckdb.access_filter import (
    END_HANDLING_COLUMNS,
    MARKING_COLUMNS,
    NOT_WAITING,
    AccessFilter,
    SqlPredicate,
    differs,
    end_columns,
    end_handling_of,
    end_handling_values,
    matching,
    next_request_seq,
    reconciled_end,
)
from adapters.analytics_duckdb.alert_facts import (
    FACT_COLUMNS,
    HANDLING_COLUMNS,
    alert_predicate,
    counted_handlings,
    fact_rows,
    series_expression,
)
from ontology.handling import HandlingScheme
from ports.analytics import (
    AnalyticsFieldRefused,
    TrendLimitExceeded,
    refuse_an_amount_total_out_of_range,
)
from schemas.analytics import (
    ActivityRequest,
    ActivityResult,
    AlertFact,
    AlertTrendRequest,
    BaselineRequest,
    BaselineResult,
    CountedHandling,
    CrossFilterRequest,
    EndHandlingPass,
    EventFilter,
    EventListRequest,
    EventListResult,
    EventRecord,
    FirstSeenRequest,
    FirstSeenResult,
    FrequencyRequest,
    FrequencyResult,
    GeoBin,
    GeoBinRequest,
    GeocodedEvent,
    GeocodeRequest,
    GeometryKind,
    GeometryRecord,
    Histogram,
    HistogramBucket,
    HistogramBucketing,
    HistogramRequest,
    NearIncidentsRequest,
    NearIncidentsResult,
    NodeActivity,
    NodeFrequency,
    SeenTogetherRequest,
    SeenTogetherResult,
    Sighting,
    SightingRequest,
    TrendInterval,
    TrendMeasure,
    TrendPoint,
    TrendRequest,
    TrendResult,
    WithheldRequest,
)
from schemas.domain import Handling, Interval, NodeId, Principal

from .client import ClickHouseClient, utc_text
from .schema import EVENT_COLUMNS

#: The same columns a `CATEGORICAL` dimension may bucket by directly as the DuckDB adapter's.
_TOP_LEVEL_FIELDS = frozenset({"edge_type", "source_id", "target_id", "cell_site", "direction"})

_EVENT_COLUMNS = EVENT_COLUMNS

_SYNC = " SETTINGS mutations_sync = 2"


def _safe_field_name(field: str) -> str:
    """A caller's field name, checked before it is interpolated into SQL; refused in the port's
    words (`AnalyticsFieldRefused`), which never carry the name sent."""
    if not field.replace("_", "").isalnum() or not field:
        raise AnalyticsFieldRefused
    return field


def _property(name: str) -> str:
    """A JSON property as DuckDB's `json_extract_string` reads it."""
    return (
        f"multiIf(JSONType(properties, '{name}') = 'String', "
        f"JSONExtractString(properties, '{name}'), "
        f"JSONType(properties, '{name}') = 'Null', NULL, "
        f"JSONExtractRaw(properties, '{name}'))"
    )


def _field_expression(field: str) -> str:
    name = _safe_field_name(field)
    if name in _TOP_LEVEL_FIELDS:
        return name
    return _property(name)


def _decimal_amount(field: str | None) -> str:
    """A declared amount as a decimal of 38 digits, 9 after the point, as the DuckDB adapter reads
    it, so a total a rule compares is the same on both: read from the number's shortest text (0.1
    and 0.2 make 0.3). One that is not such a decimal (1e30, inf) is NULL, no amount: summed and
    counted as none. Running sums are Decimal256, so no total wraps (ADR-133 Amendment 10)."""
    if field is None:
        return "CAST(NULL AS Nullable(Decimal128(9)))"
    # Rounded to 9 places first (as DuckDB's cast to DECIMAL(38, 9) rounds), so a tenth digit is
    # never truncated here and rounded there.
    return f"toDecimal128OrNull(toString(round(toFloat64OrNull({_field_expression(field)}), 9)), 9)"


def _time(value: object) -> datetime:
    """ClickHouse's JSON gives a `DateTime64` as `YYYY-MM-DD hh:mm:ss.ffffff`, in the column's
    zone (UTC), and a `Date` as `YYYY-MM-DD`."""
    text = cast(str, value)
    if len(text) == 10:
        return datetime.combine(date.fromisoformat(text), datetime.min.time(), tzinfo=UTC)
    return datetime.fromisoformat(text).replace(tzinfo=UTC)


def _row_to_event(row: Sequence[Any]) -> EventRecord:
    (
        event_id,
        edge_id,
        edge_type,
        source_id,
        target_id,
        occurred_at,
        duration_s,
        cell_site,
        lat,
        lon,
        direction,
        properties,
        investigation_scope,
        classification,
        handling_code,
        owning_unit,
        originator,
        load_id,
        *ends,
    ) = row
    return EventRecord(
        event_id=event_id,
        edge_id=edge_id,
        edge_type=edge_type,
        source_id=source_id,
        target_id=target_id,
        occurred_at=_time(occurred_at),
        duration_s=duration_s,
        cell_site=cell_site,
        lat=lat,
        lon=lon,
        direction=direction,
        properties=json.loads(properties) if properties else {},
        investigation_scope=investigation_scope,
        handling=Handling(
            classification=classification,
            handling_code=handling_code,
            owning_unit=owning_unit,
            originator=originator,
        ),
        load_id=load_id,
        source_handling=end_handling_of(ends[:4]),
        target_handling=end_handling_of(ends[4:]),
    )


def as_multipolygon(wkb: bytes) -> bytes:
    """A Polygon's WKB as a MultiPolygon of one; a MultiPolygon's unchanged. Anything else is not
    a boundary a cell can be, and is refused rather than stored unreadable."""
    if len(wkb) < 5 or wkb[0] not in (0, 1):
        raise ValueError("not WKB: no byte order mark")
    order = "<" if wkb[0] == 1 else ">"
    (kind,) = struct.unpack(f"{order}I", wkb[1:5])
    if kind == 6:
        return wkb
    if kind == 3:
        return bytes([wkb[0]]) + struct.pack(f"{order}II", 6, 1) + wkb
    raise ValueError(f"a boundary must be a Polygon or MultiPolygon, not WKB type {kind}")


_X, _Y = "assumeNotNull(ev.lon)", "assumeNotNull(ev.lat)"


def _on_ring(ring: str) -> str:
    """The point on one of the ring's segments: collinear with it (cross product nought, within
    rounding) and between its ends."""
    a, b = f"{ring}[i]", f"{ring}[i + 1]"
    cross = f"(({b}.1 - {a}.1) * ({_Y} - {a}.2) - ({b}.2 - {a}.2) * ({_X} - {a}.1))"
    length2 = f"(pow({b}.1 - {a}.1, 2) + pow({b}.2 - {a}.2, 2))"
    dot = f"(({_X} - {a}.1) * ({b}.1 - {a}.1) + ({_Y} - {a}.2) * ({b}.2 - {a}.2))"
    return (
        f"arrayExists(i -> abs({cross}) <= 1e-12 * greatest(1, {length2}) "
        f"AND {dot} >= 0 AND {dot} <= {length2}, range(1, length({ring})))"
    )


#: `ST_Covers`: each event's point inside or on some polygon's outer ring, and strictly inside
#: none of its holes. `pointInPolygon` alone is not enough — whether it counts a point on the ring
#: depends on the edge (measured, ClickHouse 25.8: a point on a cell's east edge at lon -0.1 was
#: outside it), so the ring is tested for the point explicitly.
_COVERED = (
    f"arrayExists(p -> (pointInPolygon(({_X}, {_Y}), p[1]) OR {_on_ring('p[1]')}) AND NOT "
    f"arrayExists(h -> pointInPolygon(({_X}, {_Y}), h) AND NOT {_on_ring('h')}, "
    "arrayPopFront(p)), cell.shape)"
)


#: ADR-130 decision 2: the weekly histogram's cells, one expression each, shared by the histogram
#: and the `weekday_hours` predicate so the two cannot drift. UTC; weekday 0 = Monday.
_WEEKDAY_SQL = "toInt32(toDayOfWeek(occurred_at)) - 1"
_HOUR_SQL = "toInt32(toHour(occurred_at))"


#: Event ids per statement when a refresh sets events aside (`withdraw_events_by_id`).
_WITHDRAW_CHUNK = 1_000


class AnalyticsClickHouseAdapter:
    def __init__(self, client: ClickHouseClient, handling_scheme: HandlingScheme) -> None:
        self._ch = client
        self._access = AccessFilter(handling_scheme)
        self._scheme = handling_scheme

    # --- shared predicate compilation ------------------------------------

    def _event_filter_predicate(self, event_filter: EventFilter) -> SqlPredicate:
        clauses = ["investigation_scope = ?"]
        params: list[object] = [event_filter.investigation_scope]
        inherited = event_filter.inherited
        if inherited is not None and inherited.scopes and inherited.edge_ids:
            # ADR-084 Amendment 2: a branch's parents' events, on the links the branch holds only.
            scopes = ",".join("?" for _ in inherited.scopes)
            edges = ",".join("?" for _ in inherited.edge_ids)
            # ADR-128 decision 2: a branch made from what is lit reads its parents' events inside
            # its window only, ends included; its own events are not held to it.
            held = ""
            held_params: list[object] = []
            if inherited.window is not None:
                held = " AND occurred_at >= ?"
                held_params.append(inherited.window.valid_from)
                if inherited.window.valid_to is not None:
                    held += " AND occurred_at <= ?"
                    held_params.append(inherited.window.valid_to)
            clauses = [
                f"(investigation_scope = ? OR (investigation_scope IN ({scopes}) "
                f"AND edge_id IN ({edges}){held}))"
            ]
            params.extend(inherited.scopes)
            params.extend(inherited.edge_ids)
            params.extend(held_params)
        if event_filter.dataset_scopes:
            # WP-DS item 4 (ADR-140 Amendment 25): a load carries no case, its events are written
            # under its dataset's scope, and a case reads those of the datasets it reads too, under
            # every predicate below and the access filter. Its parameters follow the scope clause's.
            datasets = ",".join("?" for _ in event_filter.dataset_scopes)
            clauses[0] = f"({clauses[0]} OR investigation_scope IN ({datasets}))"
            params.extend(event_filter.dataset_scopes)
        if event_filter.window is not None:
            clauses.append("occurred_at >= ?")
            params.append(event_filter.window.valid_from)
            if event_filter.window.valid_to is not None:
                clauses.append("occurred_at <= ?")
                params.append(event_filter.window.valid_to)
        if event_filter.node_ids:
            placeholders = ",".join("?" for _ in event_filter.node_ids)
            clauses.append(f"(source_id IN ({placeholders}) OR target_id IN ({placeholders}))")
            params.extend(event_filter.node_ids)
            params.extend(event_filter.node_ids)
        for column, values in (
            ("edge_type", event_filter.edge_types),
            ("edge_id", event_filter.edge_ids),
            ("event_id", event_filter.event_ids),
        ):
            if values:
                clauses.append(f"{column} IN ({','.join('?' for _ in values)})")
                params.extend(values)
        if event_filter.weekday_hours is not None:
            # ADR-130 decision 2: the weekly histogram's own cells (UTC, 0 = Monday), applied
            # here in the WHERE. An empty set is "no cell chosen" and matches nothing.
            if not event_filter.weekday_hours:
                clauses.append("1 = 0")
            else:
                cell = f"({_WEEKDAY_SQL} = ? AND {_HOUR_SQL} = ?)"
                cells = " OR ".join(cell for _ in event_filter.weekday_hours)
                clauses.append(f"({cells})")
                for chosen in event_filter.weekday_hours:
                    params.extend([chosen.weekday, chosen.hour])
        # An empty value list does not restrict (the DuckDB adapter's reasoning, unchanged).
        for field, values in sorted(event_filter.value_filters.items()):
            if not values:
                continue
            placeholders = ",".join("?" for _ in values)
            clauses.append(f"{_field_expression(field)} IN ({placeholders})")
            params.extend(values)
        return SqlPredicate(" AND ".join(clauses), params)

    def _predicate(self, event_filter: EventFilter, principal: Principal) -> SqlPredicate:
        filter_pred = self._event_filter_predicate(event_filter)
        # ADR-010 Amendment 3 decision 2: the event's own handling and both its ends'; decision 7:
        # none naming a node whose re-mark is waiting.
        access_pred = self._access.event_predicate(principal)
        return SqlPredicate(
            f"({filter_pred.where}) AND ({access_pred.where}) AND ({NOT_WAITING})",
            [*filter_pred.params, *access_pred.params],
        )

    async def any_withheld(self, req: WithheldRequest, principal: Principal) -> bool:
        """FS6: the port's docstring. One row at most, nothing counted or returned but its yes or
        no."""
        filter_pred = self._event_filter_predicate(req.filter)
        access_pred = self._access.event_predicate(principal)
        rows = await self._ch.rows(
            f"SELECT 1 FROM events WHERE ({filter_pred.where}) AND ({NOT_WAITING}) "
            f"AND NOT ({access_pred.where}) LIMIT 1",
            [*filter_pred.params, *access_pred.params],
        )
        return bool(rows)

    async def _count(self, predicate: SqlPredicate) -> int:
        rows = await self._ch.rows(
            f"SELECT count() FROM events WHERE {predicate.where}", predicate.params
        )
        return int(rows[0][0]) if rows else 0

    # --- histogram ---------------------------------------------------------

    async def histogram(self, req: HistogramRequest, principal: Principal) -> Histogram:
        predicate = self._predicate(req.filter, principal)
        if req.bucketing is HistogramBucketing.FIXED_INTERVAL:
            return await self._fixed_interval_histogram(predicate, req.interval_seconds)
        if req.bucketing is HistogramBucketing.WEEKDAY_HOUR:
            return await self._weekday_hour_histogram(predicate)
        assert req.field is not None  # enforced by HistogramRequest's own validator
        return await self._categorical_histogram(predicate, req.field)

    # --- trend (ADR-113) ----------------------------------------------------------------------

    async def trend(self, req: TrendRequest, principal: Principal) -> TrendResult:
        predicate = self._predicate(req.filter, principal)
        # ISO weeks start on Monday, as DuckDB's `date_trunc('week', …)` does.
        period = (
            "toMonday(occurred_at)"
            if req.interval is TrendInterval.WEEK
            else "toStartOfMonth(occurred_at)"
        )
        series = "NULL" if req.group_by is None else _field_expression(req.group_by)
        # The bounds on what the reader can see, before anything is aggregated (as DuckDB's).
        bounds = await self._ch.rows(
            f"SELECT uniqExact({period}), count(DISTINCT {series}) FROM events "
            f"WHERE {predicate.where}",
            predicate.params,
        )
        periods, groups = (int(bounds[0][0]), int(bounds[0][1])) if bounds else (0, 0)
        if periods > req.max_periods:
            raise TrendLimitExceeded("periods", req.max_periods, periods)
        if groups > req.max_series:
            raise TrendLimitExceeded("series", req.max_series, groups)
        if req.measure is TrendMeasure.SUM:
            assert req.measure_field is not None  # enforced by TrendRequest's own validator
            number = f"toFloat64OrNull({_field_expression(req.measure_field)})"
            value, unvalued = f"coalesce(sum({number}), 0)", f"count() - count({number})"
        else:
            value, unvalued = "count()", "0"
        rows = await self._ch.rows(
            f"SELECT {period} AS period, {series} AS series, {value} AS value, count() AS n, "
            f"{unvalued} AS unvalued FROM events WHERE {predicate.where} "
            "GROUP BY period, series ORDER BY period, series ASC NULLS FIRST",
            predicate.params,
        )
        classifications = [
            str(c)
            for (c,) in await self._ch.rows(
                f"SELECT DISTINCT handling_classification FROM events WHERE {predicate.where} "
                "ORDER BY 1",
                predicate.params,
            )
        ]
        handlings = [
            CountedHandling(
                classification=str(c), handling_code=str(h), owning_unit=str(u), originator=str(o)
            )
            for c, h, u, o in await self._ch.rows(
                "SELECT DISTINCT handling_classification, handling_code, owning_unit, originator "
                f"FROM events WHERE {predicate.where} ORDER BY 1, 2, 3, 4",
                predicate.params,
            )
        ]
        points = [
            TrendPoint(period_start=_time(p), series=None if g is None else str(g), value=float(v))
            for p, g, v, _, _ in rows
        ]
        return TrendResult(
            interval=req.interval,
            measure=req.measure,
            points=points,
            series=sorted({pt.series for pt in points if pt.series is not None}),
            total=float(sum(pt.value for pt in points)),
            events=int(sum(r[3] for r in rows)),
            unvalued=int(sum(r[4] for r in rows)),
            classifications=classifications,
            handlings=handlings,
        )

    # --- alert trends (ADR-134 decision 3) --------------------------------------------------------

    async def alert_trend(self, req: AlertTrendRequest, principal: Principal) -> TrendResult:
        """The DuckDB adapter's, over the same predicate (`alert_facts.py`)."""
        predicate = alert_predicate(req, principal, self._access)
        period = (
            "toMonday(raised_at)"
            if req.interval is TrendInterval.WEEK
            else "toStartOfMonth(raised_at)"
        )
        series = series_expression(req)
        bounds = await self._ch.rows(
            f"SELECT uniqExact({period}), count(DISTINCT {series}) FROM alert_facts "
            f"WHERE {predicate.where}",
            predicate.params,
        )
        periods, groups = (int(bounds[0][0]), int(bounds[0][1])) if bounds else (0, 0)
        if periods > req.max_periods:
            raise TrendLimitExceeded("periods", req.max_periods, periods)
        if groups > req.max_series:
            raise TrendLimitExceeded("series", req.max_series, groups)
        rows = await self._ch.rows(
            f"SELECT {period} AS period, {series} AS series, count() AS n FROM alert_facts "
            f"WHERE {predicate.where} GROUP BY period, series "
            "ORDER BY period, series ASC NULLS FIRST",
            predicate.params,
        )
        counted = counted_handlings(predicate.where)
        handlings = [
            CountedHandling(
                classification=str(c), handling_code=str(h), owning_unit=str(u), originator=str(o)
            )
            for c, h, u, o in await self._ch.rows(
                "SELECT DISTINCT handling_classification, handling_code, owning_unit, originator "
                f"FROM alert_fact_handlings WHERE {counted} ORDER BY 1, 2, 3, 4",
                predicate.params,
            )
        ]
        points = [
            TrendPoint(period_start=_time(p), series=None if g is None else str(g), value=float(n))
            for p, g, n in rows
        ]
        return TrendResult(
            interval=req.interval,
            measure=TrendMeasure.COUNT,
            points=points,
            series=sorted({pt.series for pt in points if pt.series is not None}),
            total=float(sum(pt.value for pt in points)),
            events=int(sum(int(r[2]) for r in rows)),
            classifications=sorted({h.classification for h in handlings}),
            handlings=handlings,
        )

    async def load_alert_facts(self, facts: Sequence[AlertFact]) -> None:
        """Each fact replaces what was kept for its alert: its rows deleted (the mutation waited
        for), then written again. Proven on a real ClickHouse by the analytics port's conformance
        suite (`test_an_alert_kept_per_set_of_its_citations_is_counted_once_for_each_reader`, run
        on a leased test stack)."""
        if not facts:
            return
        ids = [f.alert_id for f in facts]
        for table in ("alert_facts", "alert_fact_handlings"):
            await self._ch.command(
                f"ALTER TABLE {table} DELETE WHERE has(?, alert_id)" + _SYNC, [ids]
            )
        # The DuckDB store's rows, column for column (`alert_facts.fact_rows`): one per set of an
        # alert's citations, each citation outside the set a group of its own.
        rows, handling_rows = fact_rows(facts)
        names = [c.strip() for c in FACT_COLUMNS.split(",")]
        await self._ch.insert(
            "alert_facts",
            [
                {**dict(zip(names, row, strict=True)), "raised_at": utc_text(row[7])}  # type: ignore[arg-type]
                for row in rows
            ],
        )
        handling_names = [c.strip() for c in HANDLING_COLUMNS.split(",")]
        await self._ch.insert(
            "alert_fact_handlings",
            [dict(zip(handling_names, row, strict=True)) for row in handling_rows],
        )

    async def _fixed_interval_histogram(
        self, predicate: SqlPredicate, interval_seconds: int | None
    ) -> Histogram:
        assert interval_seconds is not None
        rows = await self._ch.rows(
            "SELECT toInt64(floor(toUnixTimestamp64Micro(occurred_at) / 1000000 / ?)) AS bucket, "
            f"count() AS cnt FROM events WHERE {predicate.where} GROUP BY bucket ORDER BY bucket",
            [interval_seconds, *predicate.params],
        )
        buckets = [
            HistogramBucket(
                start=datetime.fromtimestamp(bucket * interval_seconds, tz=UTC),
                end=datetime.fromtimestamp((bucket + 1) * interval_seconds, tz=UTC),
                count=count,
            )
            for bucket, count in rows
        ]
        return Histogram(
            bucketing=HistogramBucketing.FIXED_INTERVAL,
            buckets=buckets,
            total=sum(b.count for b in buckets),
        )

    async def _weekday_hour_histogram(self, predicate: SqlPredicate) -> Histogram:
        rows = await self._ch.rows(
            f"SELECT {_WEEKDAY_SQL} AS weekday, "
            f"{_HOUR_SQL} AS hour, count() AS cnt "
            f"FROM events WHERE {predicate.where} GROUP BY weekday, hour "
            "ORDER BY weekday, hour",
            predicate.params,
        )
        buckets = [
            HistogramBucket(weekday=weekday, hour=hour, count=count)
            for weekday, hour, count in rows
        ]
        return Histogram(
            bucketing=HistogramBucketing.WEEKDAY_HOUR,
            buckets=buckets,
            total=sum(b.count for b in buckets),
        )

    async def _categorical_histogram(self, predicate: SqlPredicate, field: str) -> Histogram:
        expr = _field_expression(field)
        rows = await self._ch.rows(
            f"SELECT {expr} AS label, count() AS cnt FROM events "
            f"WHERE {predicate.where} GROUP BY label ORDER BY label",
            predicate.params,
        )
        buckets = [HistogramBucket(label=label, count=count) for label, count in rows]
        return Histogram(
            bucketing=HistogramBucketing.CATEGORICAL,
            buckets=buckets,
            total=sum(b.count for b in buckets),
        )

    # --- geo_bins ------------------------------------------------------------

    async def geo_bins(self, req: GeoBinRequest, principal: Principal) -> list[GeoBin]:
        """The DuckDB adapter's sinusoidal (equal-area) binning; its docstring has why."""
        predicate = self._predicate(req.filter, principal)
        step = 180.0 / (2**req.precision)
        rows = await self._ch.rows(
            "SELECT toInt64(floor(lat / ?)) AS lat_bin, "
            "toInt64(floor(lon / (? / cos(radians(lat))))) AS lon_bin, count() AS cnt "
            f"FROM events WHERE ({predicate.where}) AND lat IS NOT NULL AND lon IS NOT NULL "
            "GROUP BY lat_bin, lon_bin ORDER BY lat_bin, lon_bin",
            [step, step, *predicate.params],
        )
        result = []
        for lat_bin, lon_bin, count in rows:
            center_lat = max(min((lat_bin + 0.5) * step, 90.0), -90.0)
            lon_step = step / max(math.cos(math.radians(center_lat)), 1e-6)
            result.append(
                GeoBin(
                    cell_id=f"{req.precision}:{lat_bin}:{lon_bin}",
                    centroid_lat=center_lat,
                    centroid_lon=max(min((lon_bin + 0.5) * lon_step, 180.0), -180.0),
                    count=count,
                )
            )
        return result

    # --- sightings -----------------------------------------------------------

    #: The DuckDB adapter's defensive cap, for the same reason (its comment has it).
    _MAX_SIGHTINGS = 5000

    async def list_sightings(self, req: SightingRequest, principal: Principal) -> list[Sighting]:
        predicate = self._predicate(req.filter, principal)
        rows = await self._ch.rows(
            "SELECT occurred_at, lat, lon FROM events "
            f"WHERE ({predicate.where}) AND lat IS NOT NULL AND lon IS NOT NULL "
            "ORDER BY occurred_at ASC LIMIT ?",
            [*predicate.params, self._MAX_SIGHTINGS],
        )
        return [Sighting(occurred_at=_time(t), lat=lat, lon=lon) for t, lat, lon in rows]

    # --- who was near, and seen together (0.7.5 piece 6), as the DuckDB adapter's ---------------

    async def near_incidents(
        self, req: NearIncidentsRequest, principal: Principal
    ) -> NearIncidentsResult:
        found = self._predicate(req.incidents, principal)
        proximity.refuse_past(
            "incidents", await self._count(found), proximity.NEAR_INCIDENTS_OPTIONS
        )
        incidents = [
            proximity.Incident(event_id=e, node_id=n, at=_time(t))
            for e, n, t in await self._ch.rows(
                f"SELECT event_id, source_id, occurred_at FROM events WHERE {found.where}",
                found.params,
            )
        ]
        if not incidents:
            return proximity.empty_near(req)
        bounds, bound_params = proximity.read_bounds(req, incidents)
        reads = self._predicate(req.sightings, principal)
        reads = SqlPredicate(f"({reads.where}) AND {bounds}", [*reads.params, *bound_params])
        proximity.refuse_past(
            "sightings", await self._count(reads), proximity.NEAR_SIGHTINGS_OPTIONS
        )
        found_reads = await self._reads(reads)
        # Off the event loop: the matching is plain Python over up to the bound's reads.
        return await asyncio.to_thread(proximity.near, req, incidents, found_reads)

    async def seen_together(
        self, req: SeenTogetherRequest, principal: Principal
    ) -> SeenTogetherResult:
        # The subjects go in as the filter's own `node_ids`, as every analytics read names a node,
        # so security fix A1's check on a named node reaches this read too; the reads are then
        # narrowed to those whose source end is a subject.
        named = req.sightings.model_copy(update={"node_ids": list(req.subjects)})
        reads = self._predicate(named, principal)
        reads = SqlPredicate(
            f"({reads.where}) AND source_id IN (?, ?) AND lat IS NOT NULL AND lon IS NOT NULL",
            [*reads.params, *req.subjects],
        )
        proximity.refuse_past(
            "sightings", await self._count(reads), proximity.TOGETHER_SIGHTINGS_OPTIONS
        )
        found_reads = await self._reads(reads)
        return await asyncio.to_thread(proximity.together, req, found_reads)

    async def _reads(self, predicate: SqlPredicate) -> list[proximity.Read]:
        return [
            proximity.Read(subject=s, place=p, at=_time(t), lat=float(lat), lon=float(lon))
            for s, p, t, lat, lon in await self._ch.rows(
                "SELECT source_id, target_id, occurred_at, lat, lon FROM events "
                f"WHERE {predicate.where}",
                predicate.params,
            )
        ]

    # --- containment ---------------------------------------------------------

    async def geocode_events(
        self, req: GeocodeRequest, principal: Principal
    ) -> list[GeocodedEvent]:
        if req.filter.inherited is not None:
            raise ValueError("geocode_events writes a case's own events; it takes no inherited")
        prop = _safe_field_name(req.property)
        resolved_version = (
            req.version if req.version is not None else await self._current_partition_version()
        )
        if resolved_version is None:
            return []
        event_pred = self._predicate(req.filter, principal)
        # ADR-010 Amendment 2: asked beside the access filter, so an event marked below
        # `at_least` is never read, and so is neither written nor cleared.
        marked_sql, marked_params = "", list[str]()
        if req.at_least is not None:
            marked_params = self._scheme.at_or_above(req.at_least)
            places = ",".join("?" for _ in marked_params)
            marked_sql = f" AND handling_classification IN ({places})"
        geometry_access = self._access.predicate(principal)
        refs = sorted(req.cells)
        ref_placeholders = ",".join("?" for _ in refs)
        # Covering, and `min` over the covering refs, as the DuckDB adapter (its comment has why).
        rows = await self._ch.rows(
            "WITH ev AS ("
            "  SELECT event_id, edge_id, edge_type, source_id, target_id, occurred_at, lat, lon, "
            "         handling_classification, handling_code, owning_unit, originator, properties, "
            f"         {_property(prop)} AS previous "
            f"  FROM events WHERE ({event_pred.where}) AND lat IS NOT NULL AND lon IS NOT NULL"
            f"{marked_sql}"
            "), cell AS ("
            "  SELECT geometry_ref, "
            "         readWKBMultiPolygon(unhex(assumeNotNull(multi_wkb_hex))) AS shape "
            "  FROM geometries "
            f"  WHERE kind = ? AND version = ? AND geometry_ref IN ({ref_placeholders}) "
            f"  AND ({geometry_access.where}) AND multi_wkb_hex IS NOT NULL"
            "), hit AS ("
            "  SELECT ev.event_id AS event_id, min(cell.geometry_ref) AS geometry_ref "
            f"  FROM ev CROSS JOIN cell WHERE {_COVERED} GROUP BY ev.event_id"
            ") "
            "SELECT ev.event_id, ev.edge_id, ev.edge_type, ev.source_id, ev.target_id, "
            "       ev.occurred_at, hit.geometry_ref, ev.previous, ev.handling_classification, "
            "       ev.handling_code, ev.owning_unit, ev.originator, ev.properties "
            "FROM ev LEFT JOIN hit ON ev.event_id = hit.event_id ORDER BY ev.event_id "
            "SETTINGS join_use_nulls = 1",
            [
                *event_pred.params,
                *marked_params,
                GeometryKind.POLYGON.value,
                resolved_version,
                *refs,
                *geometry_access.params,
            ],
        )

        values = set(req.cells.values())
        geocoded: list[GeocodedEvent] = []
        rewritten: dict[str, str] = {}
        for row in rows:
            event_id, edge_id, edge_type, source_id, target_id, occurred_at, ref, previous = row[:8]
            properties = json.loads(row[12]) if row[12] else {}
            if ref is None:
                # Not covered: only a value this call owns is cleared (the DuckDB adapter's rule).
                if previous in values:
                    properties.pop(prop, None)
                    rewritten[event_id] = json.dumps(properties)
                continue
            value = req.cells[ref]
            if previous != value:
                properties[prop] = value
                rewritten[event_id] = json.dumps(properties)
            geocoded.append(
                GeocodedEvent(
                    event_id=event_id,
                    edge_id=edge_id,
                    edge_type=edge_type,
                    source_id=source_id,
                    target_id=target_id,
                    occurred_at=_time(occurred_at),
                    geometry_ref=ref,
                    value=value,
                    previous_value=previous,
                    handling=Handling(
                        classification=row[8],
                        handling_code=row[9],
                        owning_unit=row[10],
                        originator=row[11],
                    ),
                )
            )
        if rewritten:
            ids = sorted(rewritten)
            # One mutation for the lot: each event's whole new properties, chosen by its id.
            await self._ch.command(
                "ALTER TABLE events UPDATE properties = transform(event_id, ?, ?, properties) "
                "WHERE investigation_scope = ? AND has(?, event_id)" + _SYNC,
                [ids, [rewritten[i] for i in ids], req.filter.investigation_scope, ids],
            )
        return geocoded

    # --- baseline ------------------------------------------------------------

    @staticmethod
    def _bucket_seconds(bucketing: HistogramBucketing, interval_seconds: int | None) -> float:
        if bucketing is HistogramBucketing.FIXED_INTERVAL:
            assert interval_seconds is not None
            return float(interval_seconds)
        if bucketing is HistogramBucketing.WEEKDAY_HOUR:
            return 3600.0
        raise ValueError("categorical bucketing has no fixed bucket size")

    @classmethod
    def _bucket_count(
        cls, window: Interval, bucketing: HistogramBucketing, interval_seconds: int | None
    ) -> int:
        if bucketing is HistogramBucketing.CATEGORICAL:
            return 1
        end = window.valid_to or window.valid_from
        duration = max((end - window.valid_from).total_seconds(), 0.0)
        seconds = cls._bucket_seconds(bucketing, interval_seconds)
        return max(math.ceil(duration / seconds), 1)

    async def baseline(self, req: BaselineRequest, principal: Principal) -> BaselineResult:
        baseline_filter = req.filter.model_copy(update={"window": req.baseline_window})
        comparison_filter = req.filter.model_copy(update={"window": req.comparison_window})
        baseline_count = await self._count(self._predicate(baseline_filter, principal))
        comparison_count = await self._count(self._predicate(comparison_filter, principal))
        baseline_buckets = self._bucket_count(
            req.baseline_window, req.bucketing, req.interval_seconds
        )
        comparison_buckets = self._bucket_count(
            req.comparison_window, req.bucketing, req.interval_seconds
        )
        return BaselineResult(
            baseline_count=baseline_count,
            comparison_count=comparison_count,
            baseline_rate_per_bucket=baseline_count / baseline_buckets,
            comparison_rate_per_bucket=comparison_count / comparison_buckets,
            ratio=None if baseline_count == 0 else comparison_count / baseline_count,
        )

    # --- cross_filter --------------------------------------------------------

    async def cross_filter(
        self, req: CrossFilterRequest, principal: Principal
    ) -> dict[str, Histogram]:
        predicate = self._predicate(req.filter, principal)
        result: dict[str, Histogram] = {}
        for dimension in req.dimensions:
            if dimension.bucketing is HistogramBucketing.FIXED_INTERVAL:
                result[dimension.name] = await self._fixed_interval_histogram(
                    predicate, dimension.interval_seconds
                )
            elif dimension.bucketing is HistogramBucketing.WEEKDAY_HOUR:
                result[dimension.name] = await self._weekday_hour_histogram(predicate)
            else:
                assert dimension.field is not None
                result[dimension.name] = await self._categorical_histogram(
                    predicate, dimension.field
                )
        return result

    # --- list_events (ADR-089) -------------------------------------------------

    async def list_events(self, req: EventListRequest, principal: Principal) -> EventListResult:
        predicate = self._predicate(req.filter, principal)
        total = await self._count(predicate)
        rows = await self._ch.rows(
            f"SELECT {_EVENT_COLUMNS} FROM events WHERE {predicate.where} "
            "ORDER BY occurred_at DESC, event_id DESC LIMIT ? OFFSET ?",
            [*predicate.params, req.limit, req.offset],
        )
        return EventListResult(total=total, events=[_row_to_event(row) for row in rows])

    # --- first_seen (ADR-087) --------------------------------------------------

    async def first_seen(self, req: FirstSeenRequest, principal: Principal) -> FirstSeenResult:
        predicate = self._predicate(req.filter, principal)
        node_rows = await self._ch.rows(
            "SELECT id, min(occurred_at) AS first FROM ("
            f"  SELECT source_id AS id, occurred_at FROM events WHERE {predicate.where}"
            "  UNION ALL "
            f"  SELECT target_id AS id, occurred_at FROM events WHERE {predicate.where}"
            ") GROUP BY id",
            [*predicate.params, *predicate.params],
        )
        edge_rows = await self._ch.rows(
            "SELECT edge_id, min(occurred_at) FROM events "
            f"WHERE {predicate.where} GROUP BY edge_id",
            predicate.params,
        )
        return FirstSeenResult(
            nodes={node_id: _time(first) for node_id, first in node_rows},
            edges={edge_id: _time(first) for edge_id, first in edge_rows},
        )

    # --- event_frequency (ADR-133 decision 1, stage (b)), as the DuckDB adapter's ---------------

    async def event_frequency(self, req: FrequencyRequest, principal: Principal) -> FrequencyResult:
        predicate = self._predicate(req.filter, principal)
        subjects = req.filter.node_ids
        marks = ",".join("?" for _ in subjects)
        amount = _decimal_amount(req.amount_property)
        # Each event once per subject it touches: an event to itself is one event, not two.
        touched = (
            f"SELECT source_id AS node, occurred_at AS at, {amount} AS amount "
            f"FROM events WHERE {predicate.where} AND source_id IN ({marks}) "
            "UNION ALL "
            f"SELECT target_id AS node, occurred_at AS at, {amount} AS amount FROM events "
            f"WHERE {predicate.where} AND target_id IN ({marks}) AND target_id != source_id"
        )
        # An event's span is every event of its subject from span_days before it up to and including
        # its own instant, ties included, as DuckDB's RANGE … CURRENT ROW counts it. ClickHouse
        # refuses a RANGE offset of 2^31 or more (25 days in milliseconds is past it; L2.10's live
        # run, ClickHouse 25.8), so: each event's running count, non-null amounts and sum up to and
        # with its instant (a RANGE frame with no offset), less the running figures of the last
        # instant strictly before `at - span_days` (an ASOF JOIN on the DateTime64 itself, exact to
        # the microsecond the column holds). Sorting, not pairing: n log n per subject. The sums are
        # Decimal, so the subtraction is exact.
        days = int(req.span_days)
        rows = await self._ch.rows(
            f"WITH touched AS ({touched}), "
            "running AS ("
            "  SELECT node, at, count() OVER w AS c, count(amount) OVER w AS nn, "
            "  sum(toDecimal256(ifNull(amount, toDecimal128(0, 9)), 9)) OVER w AS s "
            "  FROM touched "
            "  WINDOW w AS (PARTITION BY node ORDER BY at "
            "  RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)"
            ") "
            "SELECT a.node, max(a.c - b.c), "
            "max(if(a.nn = b.nn, CAST(NULL AS Nullable(Float64)), toFloat64(a.s - b.s))), "
            # Decimal256 cannot wrap; a span's total past the limit is refused all the same, as the
            # DuckDB adapter must refuse it (ADR-133 Amendment 10).
            "max(abs(toFloat64(a.s - b.s))) "
            f"FROM (SELECT node, at - INTERVAL {days} DAY AS cut, c, nn, s FROM running) AS a "
            "ASOF LEFT JOIN running AS b ON a.node = b.node AND a.cut > b.at "
            # An event with nothing before its span joins no row: its figures less zeros.
            "GROUP BY a.node SETTINGS join_use_nulls = 0",
            [*predicate.params, *subjects, *predicate.params, *subjects],
        )
        window = req.filter.window
        unbounded = self._predicate(req.filter.model_copy(update={"window": None}), principal)
        upper, upper_params = "", list[object]()
        if window is not None and window.valid_to is not None:
            upper, upper_params = " AND occurred_at <= ?", [window.valid_to]
        firsts = await self._ch.rows(
            "SELECT node, min(occurred_at) FROM ("
            f"  SELECT source_id AS node, occurred_at FROM events "
            f"  WHERE {unbounded.where}{upper} AND source_id IN ({marks}) "
            "  UNION ALL "
            f"  SELECT target_id AS node, occurred_at FROM events "
            f"  WHERE {unbounded.where}{upper} AND target_id IN ({marks})"
            ") GROUP BY node",
            [*unbounded.params, *upper_params, *subjects,
             *unbounded.params, *upper_params, *subjects],
        )  # fmt: skip
        refuse_an_amount_total_out_of_range(*(None if g is None else float(g) for *_, g in rows))
        found = {
            str(node): (int(n), None if total is None else float(total))
            for node, n, total, _ in rows
        }
        return FrequencyResult(
            nodes={
                str(node): NodeFrequency(
                    most_in_span=found.get(str(node), (0, None))[0],
                    largest_total=found.get(str(node), (0, None))[1],
                    first_at=_time(first),
                )
                for node, first in firsts
            }
        )

    # --- account_activity (ADR-133 decision 2, stage (c)) -------------------------------------

    async def account_activity(self, req: ActivityRequest, principal: Principal) -> ActivityResult:
        window = req.filter.window
        assert window is not None and window.valid_from is not None and window.valid_to is not None
        unbounded = self._predicate(req.filter.model_copy(update={"window": None}), principal)
        subjects = req.filter.node_ids
        marks = ",".join("?" for _ in subjects)
        amount = _decimal_amount(req.amount_property)
        touched = (
            f"SELECT source_id AS node, occurred_at, {amount} AS amount FROM events "
            f"WHERE {unbounded.where} AND occurred_at <= ? AND source_id IN ({marks}) "
            "UNION ALL "
            f"SELECT target_id AS node, occurred_at, {amount} AS amount FROM events "
            f"WHERE {unbounded.where} AND occurred_at <= ? AND target_id IN ({marks}) "
            "AND target_id != source_id"
        )
        start = window.valid_from
        baseline_start = start - timedelta(days=req.baseline_days)
        recent, before = "occurred_at >= ?", "occurred_at < ? AND occurred_at >= ?"
        rows = await self._ch.rows(
            f"SELECT node, countIf({recent}), "
            f"sumIf(toDecimal256(amount, 9), {recent} AND amount IS NOT NULL), "
            f"countIf({recent} AND amount IS NOT NULL), "
            f"countIf({before}), sumIf(toDecimal256(amount, 9), {before} AND amount IS NOT NULL), "
            f"countIf({before} AND amount IS NOT NULL), "
            "minIf(occurred_at, occurred_at >= ?), maxIf(occurred_at, occurred_at < ?), "
            "countIf(occurred_at < ?) "
            f"FROM ({touched}) GROUP BY node",
            [start, start, start,
             start, baseline_start, start, baseline_start, start, baseline_start,
             start, start, start,
             *unbounded.params, window.valid_to, *subjects,
             *unbounded.params, window.valid_to, *subjects],
        )  # fmt: skip
        # A sumIf over amounts none of which is present is NULL, not 0: no total to refuse.
        refuse_an_amount_total_out_of_range(
            *(None if t is None else float(t) for row in rows for t in (row[2], row[5]))
        )
        nodes: dict[str, NodeActivity] = {}
        for row in rows:
            node, n_recent, t_recent, a_recent, n_base, t_base, a_base, first, last, n_before = row
            # ClickHouse's sumIf over no amount present is NULL (over no row at all, 0), and
            # minIf/maxIf of nothing a zero date: each read through its count, so an absent total or
            # time is `None` as the contract says.
            nodes[str(node)] = NodeActivity(
                recent_count=int(n_recent),
                recent_total=float(t_recent) if int(a_recent) else None,
                baseline_count=int(n_base),
                baseline_total=float(t_base) if int(a_base) else None,
                first_in_window=_time(first) if int(n_recent) else None,
                last_before_window=_time(last) if int(n_before) else None,
            )
        return ActivityResult(nodes=nodes)

    # --- writes -------------------------------------------------------------

    async def load_events(self, records: Sequence[EventRecord]) -> None:
        await self._ch.insert(
            "events",
            [
                {
                    "event_id": r.event_id,
                    "edge_id": r.edge_id,
                    "edge_type": r.edge_type,
                    "source_id": r.source_id,
                    "target_id": r.target_id,
                    "occurred_at": utc_text(r.occurred_at),
                    "duration_s": r.duration_s,
                    "cell_site": r.cell_site,
                    "lat": r.lat,
                    "lon": r.lon,
                    "direction": r.direction,
                    "properties": json.dumps(r.properties),
                    "investigation_scope": r.investigation_scope,
                    "handling_classification": r.handling.classification,
                    "handling_code": r.handling.handling_code,
                    "owning_unit": r.handling.owning_unit,
                    "originator": r.handling.originator,
                    "load_id": r.load_id,
                    **dict(
                        zip(
                            END_HANDLING_COLUMNS,
                            [
                                *end_handling_values(r.source_handling),
                                *end_handling_values(r.target_handling),
                            ],
                            strict=True,
                        )
                    ),
                }
                for r in records
            ],
        )

    # --- a node's later re-mark (ADR-010 Amendment 3 decision 7) ---------------------------------

    async def request_end_handling(
        self, requests: Sequence[tuple[NodeId, Handling | None]]
    ) -> None:
        if not requests:
            return
        await self._ch.insert(
            "end_handling_requests",
            [
                dict(
                    zip(
                        ("seq", "node_id", "handling_classification", "handling_code",
                         "owning_unit", "originator"),
                        [next_request_seq(), node_id, *end_handling_values(handling)],
                        strict=True,
                    )
                )
                for node_id, handling in requests
            ],
        )  # fmt: skip

    async def apply_end_handling_requests(self) -> EndHandlingPass:
        """Each node's latest request (`LIMIT 1 BY`: an `argMax` would skip a request whose handling
        is not known, its columns being `NULL`), carried node by node (`_carry`) by synchronous
        mutations, as this adapter's other updates are; then the reconciliation (`_reconcile`). A
        node that fails is reported and kept, the rest done all the same."""
        latest = await self._ch.rows(
            "SELECT node_id, seq, handling_classification, handling_code, owning_unit, originator "
            "FROM end_handling_requests ORDER BY node_id, seq DESC LIMIT 1 BY node_id"
        )
        done = EndHandlingPass()
        for node_id, seq, *handling in latest:
            try:
                await self._carry(node_id, int(seq), handling)
                done.applied.append(node_id)
            except Exception as e:  # noqa: BLE001 - one node's failure is reported, never the pass's
                done.failed[node_id] = type(e).__name__
        await self._reconcile(done)
        return done

    async def _carry(self, node_id: str, seq: int, handling: Sequence[object]) -> None:
        """One node's request, in the order that survives a stop part-way (no transactions here):
        the events first, then the recorded marking, then the requests removed, so a stop before
        the last step leaves the request, its events read by no one, for the next pass to repeat."""
        for table in ("events", "withdrawn_events"):
            for end in ("source", "target"):
                columns = ", ".join(f"{column} = ?" for column in end_columns(end))
                await self._ch.command(
                    f"ALTER TABLE {table} UPDATE {columns} WHERE {end}_id = ?" + _SYNC,
                    [*handling, node_id],
                )
        await self._ch.insert(
            "node_end_handlings",
            [
                dict(
                    zip(
                        ("seq", "node_id", *MARKING_COLUMNS), [seq, node_id, *handling], strict=True
                    )
                )
            ],  # fmt: skip
        )
        await self._ch.command(
            "ALTER TABLE node_end_handlings DELETE WHERE node_id = ? AND seq < ?" + _SYNC,
            [node_id, seq],
        )
        await self._ch.command(
            "ALTER TABLE end_handling_requests DELETE WHERE node_id = ? AND seq <= ?" + _SYNC,
            [node_id, seq],
        )

    async def _reconcile(self, done: EndHandlingPass) -> None:
        """As the DuckDB adapter's: every event whose end differs from its node's recorded marking
        (the latest row a node) takes the join of the two, node by node, and only where the join
        changes something, so a pass with nothing to change runs no mutation."""
        recorded_now = (
            f"(SELECT node_id, {', '.join(MARKING_COLUMNS)} FROM node_end_handlings "
            "ORDER BY node_id, seq DESC LIMIT 1 BY node_id)"
        )
        found: dict[str, set[tuple[str, str, tuple[object, ...], tuple[object, ...]]]] = {}
        for table in ("events", "withdrawn_events"):
            for end in ("source", "target"):
                written_cols = [f"e.{c}" for c in end_columns(end)]
                recorded_cols = [f"n.{c}" for c in MARKING_COLUMNS]
                rows = await self._ch.rows(
                    f"SELECT DISTINCT n.node_id, {', '.join([*recorded_cols, *written_cols])} "
                    f"FROM {table} AS e INNER JOIN {recorded_now} AS n ON e.{end}_id = n.node_id "
                    f"WHERE {differs(written_cols, recorded_cols)}"
                )
                for node_id, *values in rows:
                    if node_id in done.failed:
                        continue
                    found.setdefault(node_id, set()).add(
                        (table, end, tuple(values[:4]), tuple(values[4:]))
                    )
        for node_id in sorted(found):
            changes = [
                (table, end, target, written)
                for table, end, node, written in sorted(found[node_id], key=repr)
                if (target := reconciled_end(node, written, self._scheme)) is not None
            ]
            if not changes:
                continue
            try:
                for table, end, target, written in changes:
                    columns = ", ".join(f"{column} = ?" for column in end_columns(end))
                    where, params = matching(end_columns(end), written)
                    await self._ch.command(
                        f"ALTER TABLE {table} UPDATE {columns} WHERE {end}_id = ? AND {where}"
                        + _SYNC,
                        [*target, node_id, *params],
                    )
                done.reconciled.append(node_id)
            except Exception as e:  # noqa: BLE001 - one node's failure is reported, never the pass's
                done.failed[node_id] = type(e).__name__
                recorded_marking = list(next(iter(found[node_id]))[2])
                try:
                    await self.request_end_handling([(node_id, end_handling_of(recorded_marking))])
                except Exception:  # noqa: BLE001, S110 - reported above; the store is away
                    pass

    async def retract_load(self, load_id: str) -> int:
        """`AnalyticsPort.retract_load`: the rows this load wrote, by its id alone. A row with no
        `load_id` is `NULL`, which `= ?` never matches, so unattributed events stay. The mutation
        is waited for (`_SYNC`), so a read straight after sees none of them."""
        (row,) = await self._ch.rows("SELECT count() FROM events WHERE load_id = ?", [load_id])
        removed = int(row[0])
        if removed:
            await self._ch.command("ALTER TABLE events DELETE WHERE load_id = ?" + _SYNC, [load_id])
        # ADR-110 Amendment 8 point 1: those set aside too, so no restore brings them back.
        (row,) = await self._ch.rows(
            "SELECT count() FROM withdrawn_events WHERE load_id = ?", [load_id]
        )
        aside = int(row[0])
        if aside:
            await self._ch.command(
                "ALTER TABLE withdrawn_events DELETE WHERE load_id = ?" + _SYNC, [load_id]
            )
        return removed + aside

    async def withdraw_events_by_id(self, event_ids: Sequence[str], load_id: str) -> int:
        """`AnalyticsPort.withdraw_events_by_id`: exactly these events copied to `withdrawn_events`,
        marked with `load_id`, then deleted from `events` (the mutation waited for). ClickHouse has
        no transaction across the two, so each step is safe to repeat: an event already copied is
        not copied again, and a rerun after a failure between them finishes the move."""
        unique = list(dict.fromkeys(event_ids))
        moved = 0
        # In bounded chunks: no statement grows with the rows withdrawn.
        for start in range(0, len(unique), _WITHDRAW_CHUNK):
            ids = unique[start : start + _WITHDRAW_CHUNK]
            (row,) = await self._ch.rows("SELECT count() FROM events WHERE has(?, event_id)", [ids])
            found = int(row[0])
            if found:
                await self._ch.command(
                    # The ids bound once (`WITH`): the parameters ride in the request's URL.
                    f"INSERT INTO withdrawn_events ({EVENT_COLUMNS}, withdrawn_by_load) "
                    f"WITH ? AS ids SELECT {EVENT_COLUMNS}, ? FROM events WHERE has(ids, event_id) "
                    "AND event_id NOT IN "
                    "(SELECT event_id FROM withdrawn_events WHERE has(ids, event_id))",
                    [ids, load_id],
                )
                await self._ch.command(
                    "ALTER TABLE events DELETE WHERE has(?, event_id)" + _SYNC, [ids]
                )
            moved += found
        return moved

    async def restore_withdrawn_events(self, load_id: str) -> int:
        """`AnalyticsPort.restore_withdrawn_events`: the events `load_id` set aside, copied back as
        they were, then deleted from `withdrawn_events`; each step safe to repeat, as above. Read
        and copied in bounded chunks, by event id: no statement grows with the events restored."""
        moved = 0
        after = ""
        while True:
            page = await self._ch.rows(
                "SELECT DISTINCT event_id FROM withdrawn_events "
                "WHERE withdrawn_by_load = ? AND event_id > ? ORDER BY event_id LIMIT ?",
                [load_id, after, _WITHDRAW_CHUNK],
            )
            ids = [str(r[0]) for r in page]
            if not ids:
                break
            await self._ch.command(
                f"INSERT INTO events ({EVENT_COLUMNS}) "
                f"WITH ? AS ids SELECT {EVENT_COLUMNS} FROM withdrawn_events "
                "WHERE withdrawn_by_load = ? AND has(ids, event_id) "
                "AND event_id NOT IN (SELECT event_id FROM events WHERE has(ids, event_id))",
                [ids, load_id],
            )
            moved += len(ids)
            after = ids[-1]
        if moved:
            await self._ch.command(
                "ALTER TABLE withdrawn_events DELETE WHERE withdrawn_by_load = ?" + _SYNC, [load_id]
            )
        return moved

    async def events_of_load_among(self, load_id: str, event_ids: Sequence[str]) -> set[str]:
        """`AnalyticsPort.events_of_load_among`: by `event_id` and `load_id`, no access step.
        Unproven on a real ClickHouse: the coordinator's live run is its first."""
        ids = list(dict.fromkeys(event_ids))
        if not ids:
            return set()
        rows = await self._ch.rows(
            "SELECT DISTINCT event_id FROM events WHERE load_id = ? AND has(?, event_id)",
            [load_id, ids],
        )
        return {str(row[0]) for row in rows}

    # --- the geometry reference partition -----------------------------------

    async def load_geometries(self, records: Sequence[GeometryRecord]) -> None:
        await self._ch.insert(
            "geometries",
            [
                {
                    "geometry_ref": r.geometry_ref,
                    "version": r.version,
                    "kind": r.kind.value,
                    "lon": r.lon,
                    "lat": r.lat,
                    "source_crs": r.source_crs,
                    "source_x": r.source_x,
                    "source_y": r.source_y,
                    "wkb_hex": r.geometry_wkb.hex() if r.geometry_wkb is not None else None,
                    "multi_wkb_hex": (
                        as_multipolygon(r.geometry_wkb).hex()
                        if r.geometry_wkb is not None and r.kind is GeometryKind.POLYGON
                        else None
                    ),
                    "handling_classification": r.handling.classification,
                    "handling_code": r.handling.handling_code,
                    "owning_unit": r.handling.owning_unit,
                    "originator": r.handling.originator,
                }
                for r in records
            ],
        )

    async def retract_geometries(self, geometry_refs: Sequence[str], *, version: int) -> int:
        """`AnalyticsPort.retract_geometries`: these refs at this version, whatever their marking.
        Counted first (a mutation reports no count), then deleted; the delete is waited for
        (`_SYNC`), so a read straight after sees none of them. Unproven here: no ClickHouse was
        available to run it, so the coordinator's live run is its first."""
        refs = list(dict.fromkeys(geometry_refs))
        if not refs:
            return 0
        (row,) = await self._ch.rows(
            "SELECT count() FROM geometries WHERE version = ? AND has(?, geometry_ref)",
            [version, refs],
        )
        removed = int(row[0])
        if removed:
            await self._ch.command(
                "ALTER TABLE geometries DELETE WHERE version = ? AND has(?, geometry_ref)" + _SYNC,
                [version, refs],
            )
        return removed

    async def _current_partition_version(self) -> int | None:
        rows = await self._ch.rows("SELECT maxOrNull(version) FROM geometries")
        return None if not rows or rows[0][0] is None else int(rows[0][0])

    _GEOMETRY_SELECT_COLUMNS = (
        "geometry_ref, version, kind, lon, lat, source_crs, source_x, source_y, wkb_hex, "
        "handling_classification, handling_code, owning_unit, originator"
    )

    @staticmethod
    def _row_to_geometry(row: Sequence[Any]) -> GeometryRecord:
        return GeometryRecord(
            geometry_ref=row[0],
            version=row[1],
            kind=GeometryKind(row[2]),
            lon=row[3],
            lat=row[4],
            source_crs=row[5],
            source_x=row[6],
            source_y=row[7],
            geometry_wkb=bytes.fromhex(row[8]) if row[8] is not None else None,
            handling=Handling(
                classification=row[9],
                handling_code=row[10],
                owning_unit=row[11],
                originator=row[12],
            ),
        )

    async def _geometry_rows(
        self, geometry_refs: Sequence[str], principal: Principal, version: int | None
    ) -> list[GeometryRecord]:
        resolved_version = (
            version if version is not None else await self._current_partition_version()
        )
        if resolved_version is None or not geometry_refs:
            return []
        placeholders = ",".join("?" for _ in geometry_refs)
        access_pred = self._access.predicate(principal)
        rows = await self._ch.rows(
            f"SELECT {self._GEOMETRY_SELECT_COLUMNS} FROM geometries "
            f"WHERE geometry_ref IN ({placeholders}) AND version = ? AND ({access_pred.where})",
            [*geometry_refs, resolved_version, *access_pred.params],
        )
        return [self._row_to_geometry(row) for row in rows]

    async def get_geometry(
        self, geometry_ref: str, principal: Principal, *, version: int | None = None
    ) -> GeometryRecord | None:
        rows = await self._geometry_rows([geometry_ref], principal, version)
        return rows[0] if rows else None

    async def get_geometries(
        self, geometry_refs: Sequence[str], principal: Principal, *, version: int | None = None
    ) -> list[GeometryRecord]:
        return await self._geometry_rows(list(geometry_refs), principal, version)

    async def list_boundaries(
        self, principal: Principal, *, version: int | None = None
    ) -> list[GeometryRecord]:
        resolved_version = (
            version if version is not None else await self._current_partition_version()
        )
        if resolved_version is None:
            return []
        access_pred = self._access.predicate(principal)
        rows = await self._ch.rows(
            f"SELECT {self._GEOMETRY_SELECT_COLUMNS} FROM geometries "
            f"WHERE kind = ? AND version = ? AND ({access_pred.where})",
            [GeometryKind.POLYGON.value, resolved_version, *access_pred.params],
        )
        return [self._row_to_geometry(row) for row in rows]
