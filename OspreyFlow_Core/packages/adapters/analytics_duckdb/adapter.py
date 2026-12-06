"""`AnalyticsDuckDBAdapter` — full `AnalyticsPort` over DuckDB (`local-lite`
profile, `spec/04_VAULT_BACKEND.md` §2).

Every method compiles an `EventFilter` plus the access predicate
(`access_filter.py`) into one `WHERE` clause before it aggregates — never
fetches broadly and filters after (`00_ARCHITECTURE.md` §2.2). There is no
`raw_sql` method; every dimension a caller can ask for is expressed through
`EventFilter`, `HistogramBucketing` and `CrossFilterDimension`.
"""

from __future__ import annotations

import asyncio
import json
import math
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from typing import Any, cast

import duckdb

from ontology.handling import HandlingScheme
from ports.analytics import (
    AmountTotalOutOfRange,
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

from . import proximity
from .access_filter import (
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
from .alert_facts import (
    FACT_COLUMNS,
    HANDLING_COLUMNS,
    alert_predicate,
    counted_handlings,
    fact_rows,
    series_expression,
)
from .schema import EVENT_COLUMNS

#: Event columns a `CATEGORICAL` dimension may bucket by directly. Anything
#: else is looked up inside the JSON `properties` column — validated as a
#: safe identifier first, the same defence-in-depth as the graph adapter's
#: `groovy_identifier`.
_TOP_LEVEL_FIELDS = frozenset({"edge_type", "source_id", "target_id", "cell_site", "direction"})


def _safe_field_name(field: str) -> str:
    """A caller's field name, checked before it is interpolated into SQL; refused in the port's
    words (`AnalyticsFieldRefused`), which never carry the name sent."""
    if not field.replace("_", "").isalnum() or not field:
        raise AnalyticsFieldRefused
    return field


def _field_expression(field: str) -> str:
    name = _safe_field_name(field)
    if name in _TOP_LEVEL_FIELDS:
        return name
    return f"json_extract_string(properties, '$.{name}')"


def _row_to_event(row: tuple[object, ...]) -> EventRecord:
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
    raw = properties
    parsed = json.loads(raw) if isinstance(raw, str) else (raw or {})
    return EventRecord(
        event_id=cast(str, event_id),
        edge_id=cast(str, edge_id),
        edge_type=cast(str, edge_type),
        source_id=cast(str, source_id),
        target_id=cast(str, target_id),
        occurred_at=_as_utc(occurred_at),
        duration_s=cast(float | None, duration_s),
        cell_site=cast(str | None, cell_site),
        lat=cast(float | None, lat),
        lon=cast(float | None, lon),
        direction=cast(str | None, direction),
        properties=cast(dict[str, Any], parsed),
        investigation_scope=cast(str, investigation_scope),
        handling=Handling(
            classification=cast(str, classification),
            handling_code=cast(str, handling_code),
            owning_unit=cast(str, owning_unit),
            originator=cast(str, originator),
        ),
        load_id=cast(str | None, load_id),
        source_handling=end_handling_of(ends[:4]),
        target_handling=end_handling_of(ends[4:]),
    )


def _as_utc(value: object) -> datetime:
    """DuckDB hands a naive timestamp back for a TIMESTAMP column; events are written in UTC."""
    return cast(datetime, value).replace(tzinfo=UTC)


#: ADR-130 decision 2: the weekly histogram's cells, one expression each, shared by the histogram
#: and the `weekday_hours` predicate so the two cannot drift. UTC; weekday 0 = Monday.
_WEEKDAY_SQL = "CAST(isodow(occurred_at) AS INTEGER) - 1"
_HOUR_SQL = "CAST(hour(occurred_at) AS INTEGER)"


#: Event ids per statement when a refresh sets events aside (`withdraw_events_by_id`).
_WITHDRAW_CHUNK = 1_000


def _decimal_amount(field: str | None) -> str:
    """A declared amount as a decimal of 38 digits, 9 after the point, as the ClickHouse adapter
    reads it, so a total a rule compares is the same on both (0.1 and 0.2 make 0.3). One that is not
    such a decimal (1e30, inf) is NULL, no amount."""
    if field is None:
        return "CAST(NULL AS DECIMAL(38, 9))"
    return f"TRY_CAST(TRY_CAST({_field_expression(field)} AS DOUBLE) AS DECIMAL(38, 9))"


class AnalyticsDuckDBAdapter:
    def __init__(self, con: duckdb.DuckDBPyConnection, handling_scheme: HandlingScheme) -> None:
        # `occurred_at` is a plain TIMESTAMP holding UTC. DuckDB converts an aware time to the
        # connection's zone on the way in, so the zone is fixed to UTC here — otherwise a machine
        # off UTC stores every event shifted and reads it back as UTC, an hour (or more) out
        # (found building ADR-109 phase A; `test_event_time_zone.py`).
        con.execute("SET TimeZone = 'UTC'")
        self._con = con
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
        if event_filter.edge_types:
            placeholders = ",".join("?" for _ in event_filter.edge_types)
            clauses.append(f"edge_type IN ({placeholders})")
            params.extend(event_filter.edge_types)
        if event_filter.edge_ids:
            placeholders = ",".join("?" for _ in event_filter.edge_ids)
            clauses.append(f"edge_id IN ({placeholders})")
            params.extend(event_filter.edge_ids)
        if event_filter.event_ids:
            placeholders = ",".join("?" for _ in event_filter.event_ids)
            clauses.append(f"event_id IN ({placeholders})")
            params.extend(event_filter.event_ids)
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
        # **A7's item-category half — round 13cdc.** Values are parameterised; only the *column*
        # is interpolated, and `_field_expression` validates it as a safe identifier first, which
        # is the same guard `cross_filter`'s own dimensions already rely on.
        #
        # An empty value list would compile to `IN ()`, which is a syntax error in DuckDB and
        # would otherwise surface as a 500 on an empty facet selection; it is skipped, so
        # "no values chosen for this field" means "do not restrict by this field" rather than
        # "match nothing". That is what a filter bar with a facet expanded and nothing ticked
        # means to an analyst.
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
        """FS6: the port's docstring. One `EXISTS`, nothing counted or returned but its yes or
        no."""
        filter_pred = self._event_filter_predicate(req.filter)
        access_pred = self._access.event_predicate(principal)
        row = self._con.execute(
            f"SELECT EXISTS (SELECT 1 FROM events WHERE ({filter_pred.where}) AND ({NOT_WAITING}) "
            f"AND NOT ({access_pred.where}))",
            [*filter_pred.params, *access_pred.params],
        ).fetchone()
        return bool(row[0]) if row else False

    def _count(self, predicate: SqlPredicate) -> int:
        row = self._con.execute(
            f"SELECT COUNT(*) FROM events WHERE {predicate.where}", predicate.params
        ).fetchone()
        return int(row[0]) if row else 0

    # --- histogram ---------------------------------------------------------

    async def histogram(self, req: HistogramRequest, principal: Principal) -> Histogram:
        predicate = self._predicate(req.filter, principal)
        if req.bucketing is HistogramBucketing.FIXED_INTERVAL:
            return self._fixed_interval_histogram(predicate, req.interval_seconds)
        if req.bucketing is HistogramBucketing.WEEKDAY_HOUR:
            return self._weekday_hour_histogram(predicate)
        assert req.field is not None  # enforced by HistogramRequest's own validator
        return self._categorical_histogram(predicate, req.field)

    # --- trend (ADR-113) ----------------------------------------------------------------------

    async def trend(self, req: TrendRequest, principal: Principal) -> TrendResult:
        predicate = self._predicate(req.filter, principal)
        unit = "week" if req.interval is TrendInterval.WEEK else "month"
        period = f"date_trunc('{unit}', occurred_at)"
        series = (
            "NULL"
            if req.group_by is None
            else f"CAST({_field_expression(req.group_by)} AS VARCHAR)"
        )
        # The bounds are checked on what the reader can see, before anything is aggregated, so a
        # refusal is never a partial answer and a hidden event cannot tip a trend over its bound.
        periods, groups = self._con.execute(
            f"SELECT COUNT(DISTINCT {period}), COUNT(DISTINCT {series}) FROM events "
            f"WHERE {predicate.where}",
            predicate.params,
        ).fetchone() or (0, 0)
        if periods > req.max_periods:
            raise TrendLimitExceeded("periods", req.max_periods, int(periods))
        if groups > req.max_series:
            raise TrendLimitExceeded("series", req.max_series, int(groups))
        if req.measure is TrendMeasure.SUM:
            assert req.measure_field is not None  # enforced by TrendRequest's own validator
            number = f"TRY_CAST({_field_expression(req.measure_field)} AS DOUBLE)"
            value, unvalued = f"COALESCE(SUM({number}), 0)", f"COUNT(*) - COUNT({number})"
        else:
            value, unvalued = "COUNT(*)", "0"
        rows = self._con.execute(
            f"SELECT {period} AS period, {series} AS series, {value} AS value, COUNT(*) AS n, "
            f"{unvalued} AS unvalued FROM events WHERE {predicate.where} "
            "GROUP BY period, series ORDER BY period, series NULLS FIRST",
            predicate.params,
        ).fetchall()
        classifications = [
            str(c)
            for (c,) in self._con.execute(
                f"SELECT DISTINCT handling_classification FROM events WHERE {predicate.where} "
                "ORDER BY 1",
                predicate.params,
            ).fetchall()
        ]
        handlings = [
            CountedHandling(
                classification=str(c), handling_code=str(h), owning_unit=str(u), originator=str(o)
            )
            for c, h, u, o in self._con.execute(
                "SELECT DISTINCT handling_classification, handling_code, owning_unit, originator "
                f"FROM events WHERE {predicate.where} ORDER BY 1, 2, 3, 4",
                predicate.params,
            ).fetchall()
        ]
        points = [
            TrendPoint(
                period_start=(p if p.tzinfo else p.replace(tzinfo=UTC)),
                series=None if g is None else str(g),
                value=float(v),
            )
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
        predicate = alert_predicate(req, principal, self._access)
        unit = "week" if req.interval is TrendInterval.WEEK else "month"
        period = f"date_trunc('{unit}', raised_at)"
        series = series_expression(req)
        periods, groups = self._con.execute(
            f"SELECT COUNT(DISTINCT {period}), COUNT(DISTINCT {series}) FROM alert_facts "
            f"WHERE {predicate.where}",
            predicate.params,
        ).fetchone() or (0, 0)
        if periods > req.max_periods:
            raise TrendLimitExceeded("periods", req.max_periods, int(periods))
        if groups > req.max_series:
            raise TrendLimitExceeded("series", req.max_series, int(groups))
        rows = self._con.execute(
            f"SELECT {period} AS period, {series} AS series, COUNT(*) AS n FROM alert_facts "
            f"WHERE {predicate.where} GROUP BY period, series ORDER BY period, series NULLS FIRST",
            predicate.params,
        ).fetchall()
        counted = counted_handlings(predicate.where)
        handlings = [
            CountedHandling(
                classification=str(c), handling_code=str(h), owning_unit=str(u), originator=str(o)
            )
            for c, h, u, o in self._con.execute(
                "SELECT DISTINCT handling_classification, handling_code, owning_unit, originator "
                f"FROM alert_fact_handlings WHERE {counted} ORDER BY 1, 2, 3, 4",
                predicate.params,
            ).fetchall()
        ]
        points = [
            TrendPoint(
                period_start=(p if p.tzinfo else p.replace(tzinfo=UTC)),
                series=None if g is None else str(g),
                value=float(n),
            )
            for p, g, n in rows
        ]
        return TrendResult(
            interval=req.interval,
            measure=TrendMeasure.COUNT,
            points=points,
            series=sorted({pt.series for pt in points if pt.series is not None}),
            total=float(sum(pt.value for pt in points)),
            events=int(sum(r[2] for r in rows)),
            classifications=sorted({h.classification for h in handlings}),
            handlings=handlings,
        )

    async def load_alert_facts(self, facts: Sequence[AlertFact]) -> None:
        """Each fact replaces what was kept for its alert, in one transaction."""
        if not facts:
            return
        ids = [f.alert_id for f in facts]
        marks = ",".join("?" for _ in ids)
        self._con.execute("BEGIN TRANSACTION")
        try:
            self._con.execute(f"DELETE FROM alert_facts WHERE alert_id IN ({marks})", ids)
            self._con.execute(f"DELETE FROM alert_fact_handlings WHERE alert_id IN ({marks})", ids)
            fact_rows_, rows = fact_rows(facts)
            self._con.executemany(
                f"INSERT INTO alert_facts ({FACT_COLUMNS}) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                fact_rows_,
            )
            if rows:
                self._con.executemany(
                    f"INSERT INTO alert_fact_handlings ({HANDLING_COLUMNS}) VALUES (?,?,?,?,?,?,?)",
                    rows,
                )
        except Exception:
            self._con.execute("ROLLBACK")
            raise
        self._con.execute("COMMIT")

    def _fixed_interval_histogram(
        self, predicate: SqlPredicate, interval_seconds: int | None
    ) -> Histogram:
        assert interval_seconds is not None
        rows = self._con.execute(
            "SELECT CAST(floor(epoch(occurred_at) / ?) AS BIGINT) AS bucket, COUNT(*) AS cnt "
            f"FROM events WHERE {predicate.where} GROUP BY bucket ORDER BY bucket",
            [interval_seconds, *predicate.params],
        ).fetchall()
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

    def _weekday_hour_histogram(self, predicate: SqlPredicate) -> Histogram:
        rows = self._con.execute(
            f"SELECT {_WEEKDAY_SQL} AS weekday, "
            f"{_HOUR_SQL} AS hour, COUNT(*) AS cnt "
            f"FROM events WHERE {predicate.where} GROUP BY weekday, hour "
            "ORDER BY weekday, hour",
            predicate.params,
        ).fetchall()
        buckets = [
            HistogramBucket(weekday=weekday, hour=hour, count=count)
            for weekday, hour, count in rows
        ]
        return Histogram(
            bucketing=HistogramBucketing.WEEKDAY_HOUR,
            buckets=buckets,
            total=sum(b.count for b in buckets),
        )

    def _categorical_histogram(self, predicate: SqlPredicate, field: str) -> Histogram:
        expr = _field_expression(field)
        rows = self._con.execute(
            f"SELECT {expr} AS label, COUNT(*) AS cnt FROM events "
            f"WHERE {predicate.where} GROUP BY label ORDER BY label",
            predicate.params,
        ).fetchall()
        buckets = [HistogramBucket(label=label, count=count) for label, count in rows]
        return Histogram(
            bucketing=HistogramBucketing.CATEGORICAL,
            buckets=buckets,
            total=sum(b.count for b in buckets),
        )

    # --- geo_bins ------------------------------------------------------------

    async def geo_bins(self, req: GeoBinRequest, principal: Principal) -> list[GeoBin]:
        """Sinusoidal-projection binning (`x = lon * cos(lat)`, gridded
        uniformly in `x`/`lat`): a degree of longitude at 55°N is about
        57% the width, on the ground, of one at the equator, so a plain
        equal-*degree* grid gives the UK materially narrower bins than the
        US at the same precision, and a cross-region density comparison —
        exactly what a heat map is for — reads wrong. Gridding uniformly
        in `lon / cos(lat)` instead of raw `lon` keeps bin *area*
        comparable across latitudes; each row's own latitude sets its
        longitude bin width, not a single global one."""
        predicate = self._predicate(req.filter, principal)
        step = 180.0 / (2**req.precision)
        rows = self._con.execute(
            "SELECT CAST(floor(lat / ?) AS BIGINT) AS lat_bin, "
            "CAST(floor(lon / (? / cos(radians(lat)))) AS BIGINT) AS lon_bin, COUNT(*) AS cnt "
            f"FROM events WHERE ({predicate.where}) AND lat IS NOT NULL AND lon IS NOT NULL "
            "GROUP BY lat_bin, lon_bin ORDER BY lat_bin, lon_bin",
            [step, step, *predicate.params],
        ).fetchall()
        result = []
        for lat_bin, lon_bin, count in rows:
            center_lat = max(min((lat_bin + 0.5) * step, 90.0), -90.0)
            # Clamped, not left to blow up: cos(lat) -> 0 approaching the
            # poles, which this platform's UK/US deployments never reach,
            # but a defensive floor keeps a stray point from producing an
            # infinite or nonsensical bin width instead of a wide one.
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

    # --- sightings (Stage 4f, B18's own snail trail) --------------------------

    #: A defensive cap, not a corpus-scale one — `list_sightings` is scoped to one entity's own
    #: `node_ids` restriction over an already-brushed window (`SightingRequest`'s own docstring),
    #: a population that practically never approaches this, unlike `geo_bins`'s genuine
    #: corpus-wide concern. Capped rather than left unbounded anyway — silently truncated here
    #: (documented, not typed as `limit_exceeded`): a partial
    #: snail trail is still a legible one, and the caller-scoped `EventFilter` this method requires
    #: makes reaching the cap itself the signal something is mis-scoped, not ordinary use.
    _MAX_SIGHTINGS = 5000

    async def list_sightings(self, req: SightingRequest, principal: Principal) -> list[Sighting]:
        predicate = self._predicate(req.filter, principal)
        rows = self._con.execute(
            "SELECT occurred_at, lat, lon FROM events "
            f"WHERE ({predicate.where}) AND lat IS NOT NULL AND lon IS NOT NULL "
            "ORDER BY occurred_at ASC LIMIT ?",
            [*predicate.params, self._MAX_SIGHTINGS],
        ).fetchall()
        # DuckDB returns naive `datetime`s regardless of the column's own TIMESTAMPTZ-shaped
        # storage — reattached here, the same `tz=UTC` fix-up `_fixed_interval_histogram` already
        # applies to its own `datetime.fromtimestamp` construction, above.
        return [
            Sighting(occurred_at=occurred_at.replace(tzinfo=UTC), lat=lat, lon=lon)
            for occurred_at, lat, lon in rows
        ]

    # --- who was near, and seen together (0.7.5 piece 6; `proximity.py`) ----------------------

    async def near_incidents(
        self, req: NearIncidentsRequest, principal: Principal
    ) -> NearIncidentsResult:
        found = self._predicate(req.incidents, principal)
        proximity.refuse_past("incidents", self._count(found), proximity.NEAR_INCIDENTS_OPTIONS)
        incidents = [
            proximity.Incident(event_id=e, node_id=n, at=_as_utc(t))
            for e, n, t in self._con.execute(
                f"SELECT event_id, source_id, occurred_at FROM events WHERE {found.where}",
                found.params,
            ).fetchall()
        ]
        if not incidents:
            return proximity.empty_near(req)
        bounds, bound_params = proximity.read_bounds(req, incidents)
        reads = self._predicate(req.sightings, principal)
        reads = SqlPredicate(f"({reads.where}) AND {bounds}", [*reads.params, *bound_params])
        proximity.refuse_past("sightings", self._count(reads), proximity.NEAR_SIGHTINGS_OPTIONS)
        found_reads = self._reads(reads)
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
        proximity.refuse_past("sightings", self._count(reads), proximity.TOGETHER_SIGHTINGS_OPTIONS)
        found_reads = self._reads(reads)
        return await asyncio.to_thread(proximity.together, req, found_reads)

    def _reads(self, predicate: SqlPredicate) -> list[proximity.Read]:
        return [
            proximity.Read(subject=s, place=p, at=_as_utc(t), lat=lat, lon=lon)
            for s, p, t, lat, lon in self._con.execute(
                "SELECT source_id, target_id, occurred_at, lat, lon FROM events "
                f"WHERE {predicate.where}",
                predicate.params,
            ).fetchall()
        ]

    # --- containment (owner rulings R9 (c) and R10, round 13cf) -----------------

    async def geocode_events(
        self, req: GeocodeRequest, principal: Principal
    ) -> list[GeocodedEvent]:
        if req.filter.inherited is not None:
            # A write to the case's own events: a parent's events are read-only to a branch
            # (ADR-084 Amendment 2), and would otherwise be read here and silently left unwritten.
            raise ValueError("geocode_events writes a case's own events; it takes no inherited")
        prop = _safe_field_name(req.property)
        resolved_version = (
            req.version if req.version is not None else self._current_partition_version()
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
        # Covering, not `ST_Contains`: a point on an edge two cells share is inside the site, so it
        # must land somewhere, and `MIN` over the covering refs makes "somewhere" deterministic.
        rows = self._con.execute(
            "WITH ev AS ("
            "  SELECT event_id, edge_id, edge_type, source_id, target_id, occurred_at, lat, lon, "
            "         handling_classification, handling_code, owning_unit, originator, "
            f"         json_extract_string(properties, '$.{prop}') AS previous "
            f"  FROM events WHERE ({event_pred.where}) AND lat IS NOT NULL AND lon IS NOT NULL"
            f"{marked_sql}"
            "), cell AS ("
            "  SELECT geometry_ref, geometry FROM geometries "
            f"  WHERE kind = ? AND version = ? AND geometry_ref IN ({ref_placeholders}) "
            f"  AND ({geometry_access.where})"
            "), hit AS ("
            "  SELECT ev.event_id, MIN(cell.geometry_ref) AS geometry_ref FROM ev JOIN cell "
            "  ON ST_Covers(cell.geometry, ST_Point(ev.lon, ev.lat)) GROUP BY ev.event_id"
            ") "
            "SELECT ev.event_id, ev.edge_id, ev.edge_type, ev.source_id, ev.target_id, "
            "       ev.occurred_at, hit.geometry_ref, ev.previous, ev.handling_classification, "
            "       ev.handling_code, ev.owning_unit, ev.originator "
            "FROM ev LEFT JOIN hit USING (event_id) ORDER BY ev.event_id",
            [
                *event_pred.params,
                *marked_params,
                GeometryKind.POLYGON.value,
                resolved_version,
                *refs,
                *geometry_access.params,
            ],
        ).fetchall()

        values = set(req.cells.values())
        geocoded: list[GeocodedEvent] = []
        to_set: list[list[object]] = []
        to_clear: list[list[object]] = []
        for row in rows:
            event_id, edge_id, edge_type, source_id, target_id, occurred_at, ref, previous = row[:8]
            if ref is None:
                # Not covered. Only a value this call owns is cleared: an event geocoded into some
                # *other* site's cell keeps that claim.
                if previous in values:
                    to_clear.append([event_id, req.filter.investigation_scope])
                continue
            value = req.cells[ref]
            if previous != value:
                to_set.append([json.dumps({prop: value}), event_id, req.filter.investigation_scope])
            geocoded.append(
                GeocodedEvent(
                    event_id=event_id,
                    edge_id=edge_id,
                    edge_type=edge_type,
                    source_id=source_id,
                    target_id=target_id,
                    occurred_at=cast(datetime, occurred_at).replace(tzinfo=UTC),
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
        if to_set:
            self._con.executemany(
                "UPDATE events SET properties = json_merge_patch(COALESCE(properties, '{}'), ?) "
                "WHERE event_id = ? AND investigation_scope = ?",
                to_set,
            )
        if to_clear:
            self._con.executemany(
                "UPDATE events SET properties = json_merge_patch(properties, "
                f"'{{\"{prop}\": null}}') WHERE event_id = ? AND investigation_scope = ?",
                to_clear,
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
        baseline_count = self._count(self._predicate(baseline_filter, principal))
        comparison_count = self._count(self._predicate(comparison_filter, principal))

        baseline_buckets = self._bucket_count(
            req.baseline_window, req.bucketing, req.interval_seconds
        )
        comparison_buckets = self._bucket_count(
            req.comparison_window, req.bucketing, req.interval_seconds
        )
        baseline_rate = baseline_count / baseline_buckets
        comparison_rate = comparison_count / comparison_buckets
        ratio = None if baseline_count == 0 else comparison_count / baseline_count

        return BaselineResult(
            baseline_count=baseline_count,
            comparison_count=comparison_count,
            baseline_rate_per_bucket=baseline_rate,
            comparison_rate_per_bucket=comparison_rate,
            ratio=ratio,
        )

    # --- cross_filter --------------------------------------------------------

    async def cross_filter(
        self, req: CrossFilterRequest, principal: Principal
    ) -> dict[str, Histogram]:
        predicate = self._predicate(req.filter, principal)
        result: dict[str, Histogram] = {}
        for dimension in req.dimensions:
            if dimension.bucketing is HistogramBucketing.FIXED_INTERVAL:
                result[dimension.name] = self._fixed_interval_histogram(
                    predicate, dimension.interval_seconds
                )
            elif dimension.bucketing is HistogramBucketing.WEEKDAY_HOUR:
                result[dimension.name] = self._weekday_hour_histogram(predicate)
            else:
                assert dimension.field is not None
                result[dimension.name] = self._categorical_histogram(predicate, dimension.field)
        return result

    # --- list_events (ADR-089) -------------------------------------------------

    async def list_events(self, req: EventListRequest, principal: Principal) -> EventListResult:
        predicate = self._predicate(req.filter, principal)
        total = self._count(predicate)
        rows = self._con.execute(
            "SELECT event_id, edge_id, edge_type, source_id, target_id, occurred_at, duration_s, "
            "cell_site, lat, lon, direction, properties, investigation_scope, "
            "handling_classification, handling_code, owning_unit, originator, load_id, "
            f"{', '.join(END_HANDLING_COLUMNS)} "
            f"FROM events WHERE {predicate.where} "
            "ORDER BY occurred_at DESC, event_id DESC LIMIT ? OFFSET ?",
            [*predicate.params, req.limit, req.offset],
        ).fetchall()
        return EventListResult(total=total, events=[_row_to_event(row) for row in rows])

    # --- first_seen (ADR-087) --------------------------------------------------

    async def first_seen(self, req: FirstSeenRequest, principal: Principal) -> FirstSeenResult:
        predicate = self._predicate(req.filter, principal)
        node_rows = self._con.execute(
            "SELECT id, MIN(occurred_at) AS first FROM ("
            f"  SELECT source_id AS id, occurred_at FROM events WHERE {predicate.where}"
            "  UNION ALL "
            f"  SELECT target_id AS id, occurred_at FROM events WHERE {predicate.where}"
            ") GROUP BY id",
            [*predicate.params, *predicate.params],
        ).fetchall()
        edge_rows = self._con.execute(
            "SELECT edge_id, MIN(occurred_at) FROM events "
            f"WHERE {predicate.where} GROUP BY edge_id",
            predicate.params,
        ).fetchall()
        return FirstSeenResult(
            nodes={node_id: _as_utc(first) for node_id, first in node_rows},
            edges={edge_id: _as_utc(first) for edge_id, first in edge_rows},
        )

    # --- event_frequency (ADR-133 decision 1, stage (b)) -------------------------------------

    async def event_frequency(self, req: FrequencyRequest, principal: Principal) -> FrequencyResult:
        predicate = self._predicate(req.filter, principal)
        subjects = req.filter.node_ids
        marks = ",".join("?" for _ in subjects)
        amount = _decimal_amount(req.amount_property)
        # Each event once per subject it touches: an event to itself is one event, not two.
        touched = (
            f"SELECT source_id AS node, occurred_at, {amount} AS amount FROM events "
            f"WHERE {predicate.where} AND source_id IN ({marks}) "
            "UNION ALL "
            f"SELECT target_id AS node, occurred_at, {amount} AS amount FROM events "
            f"WHERE {predicate.where} AND target_id IN ({marks}) AND target_id <> source_id"
        )
        params = [*predicate.params, *subjects, *predicate.params, *subjects]
        try:
            rows = self._con.execute(
                "SELECT node, MAX(n), MAX(total), MAX(ABS(guard)) FROM ("
                "  SELECT node, COUNT(*) OVER span AS n, SUM(amount) OVER span AS total, "
                # A DOUBLE beside the decimal, which cannot overflow, to refuse a total past the
                # limit; the decimal window's own overflow is the same refusal.
                "  SUM(CAST(amount AS DOUBLE)) OVER span AS guard "
                f"  FROM ({touched}) "
                "  WINDOW span AS (PARTITION BY node ORDER BY occurred_at "
                f"  RANGE BETWEEN INTERVAL {int(req.span_days)} DAY PRECEDING AND CURRENT ROW)"
                ") GROUP BY node",
                params,
            ).fetchall()
        except duckdb.OutOfRangeException as overflow:
            raise AmountTotalOutOfRange from overflow
        refuse_an_amount_total_out_of_range(*(guard for *_, guard in rows))
        # The first ever: the same filter and access step without the window's start.
        window = req.filter.window
        unbounded = self._predicate(req.filter.model_copy(update={"window": None}), principal)
        upper, upper_params = "", list[object]()
        if window is not None and window.valid_to is not None:
            upper, upper_params = " AND occurred_at <= ?", [window.valid_to]
        firsts = dict(
            self._con.execute(
                "SELECT node, MIN(occurred_at) FROM ("
                f"  SELECT source_id AS node, occurred_at FROM events "
                f"  WHERE {unbounded.where}{upper} AND source_id IN ({marks}) "
                "  UNION ALL "
                f"  SELECT target_id AS node, occurred_at FROM events "
                f"  WHERE {unbounded.where}{upper} AND target_id IN ({marks})"
                ") GROUP BY node",
                [*unbounded.params, *upper_params, *subjects,
                 *unbounded.params, *upper_params, *subjects],
            ).fetchall()
        )  # fmt: skip
        found = {
            node: (int(n), None if total is None else float(total)) for node, n, total, _ in rows
        }
        return FrequencyResult(
            nodes={
                node: NodeFrequency(
                    most_in_span=found.get(node, (0, None))[0],
                    largest_total=found.get(node, (0, None))[1],
                    first_at=_as_utc(first),
                )
                for node, first in firsts.items()
            }
        )

    # --- account_activity (ADR-133 decision 2, stage (c)) -------------------------------------

    async def account_activity(self, req: ActivityRequest, principal: Principal) -> ActivityResult:
        window = req.filter.window
        assert window is not None and window.valid_from is not None and window.valid_to is not None
        # The filter and the access step without the window, bounded above by the window's end:
        # the baseline and the last movement before the window lie before its start.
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
            "AND target_id <> source_id"
        )
        start, baseline_start = (
            window.valid_from,
            window.valid_from - timedelta(days=req.baseline_days),
        )
        try:
            rows = self._con.execute(
                "SELECT node, "
                "COUNT(*) FILTER (WHERE occurred_at >= ?), "
                "SUM(amount) FILTER (WHERE occurred_at >= ?), "
                "COUNT(*) FILTER (WHERE occurred_at < ? AND occurred_at >= ?), "
                "SUM(amount) FILTER (WHERE occurred_at < ? AND occurred_at >= ?), "
                "MIN(occurred_at) FILTER (WHERE occurred_at >= ?), "
                "MAX(occurred_at) FILTER (WHERE occurred_at < ?), "
                # A plain SUM of a DECIMAL(38, 9) can wrap silently past its range: a DOUBLE
                # beside it, which cannot, refuses such a total instead (ADR-133 Amendment 10).
                "SUM(CAST(amount AS DOUBLE)) FILTER (WHERE occurred_at >= ?), "
                "SUM(CAST(amount AS DOUBLE)) FILTER (WHERE occurred_at < ? AND occurred_at >= ?) "
                f"FROM ({touched}) GROUP BY node",
                [start, start, start, baseline_start, start, baseline_start, start, start,
                 start, start, baseline_start,
                 *unbounded.params, window.valid_to, *subjects,
                 *unbounded.params, window.valid_to, *subjects],
            ).fetchall()  # fmt: skip
        except duckdb.OutOfRangeException as overflow:
            raise AmountTotalOutOfRange from overflow
        refuse_an_amount_total_out_of_range(*(t for row in rows for t in row[7:]))
        return ActivityResult(
            nodes={
                node: NodeActivity(
                    recent_count=int(recent),
                    recent_total=None if recent_total is None else float(recent_total),
                    baseline_count=int(baseline),
                    baseline_total=None if baseline_total is None else float(baseline_total),
                    first_in_window=None if first is None else _as_utc(first),
                    last_before_window=None if last is None else _as_utc(last),
                )
                for node, recent, recent_total, baseline, baseline_total, first, last, *_ in rows
            }
        )

    # --- writes -------------------------------------------------------------

    async def load_events(self, records: Sequence[EventRecord]) -> None:
        if not records:
            return
        self._con.executemany(
            "INSERT INTO events (event_id, edge_id, edge_type, source_id, target_id, "
            "occurred_at, duration_s, cell_site, lat, lon, direction, properties, "
            "investigation_scope, handling_classification, handling_code, owning_unit, "
            f"originator, load_id, {', '.join(END_HANDLING_COLUMNS)}) "
            f"VALUES ({', '.join('?' for _ in range(26))})",
            [
                [
                    r.event_id,
                    r.edge_id,
                    r.edge_type,
                    r.source_id,
                    r.target_id,
                    r.occurred_at,
                    r.duration_s,
                    r.cell_site,
                    r.lat,
                    r.lon,
                    r.direction,
                    json.dumps(r.properties),
                    r.investigation_scope,
                    r.handling.classification,
                    r.handling.handling_code,
                    r.handling.owning_unit,
                    r.handling.originator,
                    r.load_id,
                    *end_handling_values(r.source_handling),
                    *end_handling_values(r.target_handling),
                ]
                for r in records
            ],
        )

    # --- a node's later re-mark (ADR-010 Amendment 3 decision 7) ---------------------------------

    async def request_end_handling(
        self, requests: Sequence[tuple[NodeId, Handling | None]]
    ) -> None:
        if not requests:
            return
        self._con.executemany(
            "INSERT INTO end_handling_requests (seq, node_id, handling_classification, "
            "handling_code, owning_unit, originator) VALUES (?, ?, ?, ?, ?, ?)",
            [[next_request_seq(), node_id, *end_handling_values(handling)]
             for node_id, handling in requests],
        )  # fmt: skip

    async def apply_end_handling_requests(self) -> EndHandlingPass:
        """`AnalyticsPort.apply_end_handling_requests`: each node's latest request carried in a
        transaction of its own (`_carry`), then the reconciliation (`_reconcile`); a node that fails
        is reported and kept, the rest done all the same."""
        latest = self._con.execute(
            "SELECT node_id, seq, handling_classification, handling_code, owning_unit, originator "
            "FROM end_handling_requests QUALIFY row_number() OVER "
            "(PARTITION BY node_id ORDER BY seq DESC) = 1 ORDER BY node_id"
        ).fetchall()
        done = EndHandlingPass()
        for node_id, seq, *handling in latest:
            try:
                self._carry(node_id, seq, handling)
                done.applied.append(node_id)
            except Exception as e:  # noqa: BLE001 - one node's failure is reported, never the pass's
                done.failed[node_id] = type(e).__name__
        self._reconcile(done)
        return done

    def _carry(self, node_id: str, seq: int, handling: Sequence[object]) -> None:
        """One node's request: its events at either end, set aside included, take the handling; it
        is recorded as the node's marking; its requests up to this one are removed. One transaction:
        a failure leaves the request, so the events stay read by no one."""
        self._con.execute("BEGIN TRANSACTION")
        try:
            for table in ("events", "withdrawn_events"):
                for end in ("source", "target"):
                    columns = ", ".join(f"{column} = ?" for column in end_columns(end))
                    self._con.execute(
                        f"UPDATE {table} SET {columns} WHERE {end}_id = ?", [*handling, node_id]
                    )
            self._con.execute("DELETE FROM node_end_handlings WHERE node_id = ?", [node_id])
            self._con.execute(
                f"INSERT INTO node_end_handlings (seq, node_id, {', '.join(MARKING_COLUMNS)}) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                [seq, node_id, *handling],
            )
            self._con.execute(
                "DELETE FROM end_handling_requests WHERE node_id = ? AND seq <= ?", [node_id, seq]
            )
        except Exception:
            self._con.execute("ROLLBACK")
            raise
        self._con.execute("COMMIT")

    def _reconcile(self, done: EndHandlingPass) -> None:
        """Every event whose end differs from its node's recorded marking takes the join of the two
        (`reconciled_end`), node by node; a pair already joined is left as it is. A node that fails
        is given a request at its recorded marking, so its events are read by no one until a pass
        carries it, and is reported."""
        found: dict[str, set[tuple[str, str, tuple[object, ...], tuple[object, ...]]]] = {}
        for table in ("events", "withdrawn_events"):
            for end in ("source", "target"):
                written_cols = [f"e.{c}" for c in end_columns(end)]
                recorded_cols = [f"n.{c}" for c in MARKING_COLUMNS]
                rows = self._con.execute(
                    f"SELECT DISTINCT n.node_id, {', '.join([*recorded_cols, *written_cols])} "
                    f"FROM {table} e JOIN node_end_handlings n ON e.{end}_id = n.node_id "
                    f"WHERE {differs(written_cols, recorded_cols)}"
                ).fetchall()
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
                self._reconcile_node(node_id, changes)
                done.reconciled.append(node_id)
            except Exception as e:  # noqa: BLE001 - one node's failure is reported, never the pass's
                done.failed[node_id] = type(e).__name__
                recorded = next(iter(found[node_id]))[2]
                try:
                    self._con.executemany(
                        "INSERT INTO end_handling_requests (seq, node_id, handling_classification, "
                        "handling_code, owning_unit, originator) VALUES (?, ?, ?, ?, ?, ?)",
                        [[next_request_seq(), node_id, *recorded]],
                    )
                except Exception:  # noqa: BLE001, S110 - reported above; the store is away
                    pass

    def _reconcile_node(
        self, node_id: str, changes: Sequence[tuple[str, str, list[object], tuple[object, ...]]]
    ) -> None:
        self._con.execute("BEGIN TRANSACTION")
        try:
            for table, end, target, written in changes:
                columns = ", ".join(f"{column} = ?" for column in end_columns(end))
                where, params = matching(end_columns(end), written)
                self._con.execute(
                    f"UPDATE {table} SET {columns} WHERE {end}_id = ? AND {where}",
                    [*target, node_id, *params],
                )
        except Exception:
            self._con.execute("ROLLBACK")
            raise
        self._con.execute("COMMIT")

    async def retract_load(self, load_id: str) -> int:
        """`AnalyticsPort.retract_load`: the rows this load wrote, by its id alone, those a refresh
        set aside included (ADR-110 Amendment 8 point 1). A row with no `load_id` is `NULL`, which
        `= ?` never matches, so unattributed events stay."""
        removed = self._con.execute(
            "DELETE FROM events WHERE load_id = ? RETURNING event_id", [load_id]
        ).fetchall()
        aside = self._con.execute(
            "DELETE FROM withdrawn_events WHERE load_id = ? RETURNING event_id", [load_id]
        ).fetchall()
        return len(removed) + len(aside)

    async def withdraw_events_by_id(self, event_ids: Sequence[str], load_id: str) -> int:
        """`AnalyticsPort.withdraw_events_by_id`: exactly these events moved to `withdrawn_events`,
        marked with `load_id`, in one transaction; no access step. An event already set aside is not
        in `events`, so it stays with the load that set it aside."""
        ids = list(dict.fromkeys(event_ids))
        if not ids:
            return 0
        moved = 0
        self._con.execute("BEGIN TRANSACTION")
        try:
            # In bounded chunks, one transaction: no statement grows with the rows withdrawn.
            for start in range(0, len(ids), _WITHDRAW_CHUNK):
                chunk = ids[start : start + _WITHDRAW_CHUNK]
                placeholders = ",".join("?" for _ in chunk)
                self._con.execute(
                    f"INSERT INTO withdrawn_events ({EVENT_COLUMNS}, withdrawn_by_load) "
                    f"SELECT {EVENT_COLUMNS}, ? FROM events WHERE event_id IN ({placeholders})",
                    [load_id, *chunk],
                )
                moved += len(
                    self._con.execute(
                        f"DELETE FROM events WHERE event_id IN ({placeholders}) RETURNING event_id",
                        chunk,
                    ).fetchall()
                )
            self._con.execute("COMMIT")
        except BaseException:
            self._con.execute("ROLLBACK")
            raise
        return moved

    async def restore_withdrawn_events(self, load_id: str) -> int:
        """`AnalyticsPort.restore_withdrawn_events`: the events `load_id` set aside, moved back
        exactly as they were, in one transaction."""
        self._con.execute("BEGIN TRANSACTION")
        try:
            self._con.execute(
                f"INSERT INTO events ({EVENT_COLUMNS}) "
                f"SELECT {EVENT_COLUMNS} FROM withdrawn_events WHERE withdrawn_by_load = ?",
                [load_id],
            )
            moved = self._con.execute(
                "DELETE FROM withdrawn_events WHERE withdrawn_by_load = ? RETURNING event_id",
                [load_id],
            ).fetchall()
            self._con.execute("COMMIT")
        except BaseException:
            self._con.execute("ROLLBACK")
            raise
        return len(moved)

    async def events_of_load_among(self, load_id: str, event_ids: Sequence[str]) -> set[str]:
        """`AnalyticsPort.events_of_load_among`: by `event_id` and `load_id`, no access step."""
        ids = list(dict.fromkeys(event_ids))
        if not ids:
            return set()
        placeholders = ",".join("?" for _ in ids)
        rows = self._con.execute(
            "SELECT DISTINCT event_id FROM events "
            f"WHERE load_id = ? AND event_id IN ({placeholders})",
            [load_id, *ids],
        ).fetchall()
        return {str(row[0]) for row in rows}

    # --- the geometry reference partition -----------------------------------

    async def load_geometries(self, records: Sequence[GeometryRecord]) -> None:
        if not records:
            return
        self._con.executemany(
            "INSERT INTO geometries (geometry_ref, version, kind, lon, lat, source_crs, "
            "source_x, source_y, geometry, handling_classification, handling_code, "
            "owning_unit, originator) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ST_GeomFromWKB(?), ?, ?, ?, ?)",
            [
                [
                    r.geometry_ref,
                    r.version,
                    r.kind.value,
                    r.lon,
                    r.lat,
                    r.source_crs,
                    r.source_x,
                    r.source_y,
                    r.geometry_wkb,
                    r.handling.classification,
                    r.handling.handling_code,
                    r.handling.owning_unit,
                    r.handling.originator,
                ]
                for r in records
            ],
        )

    async def retract_geometries(self, geometry_refs: Sequence[str], *, version: int) -> int:
        """`AnalyticsPort.retract_geometries`: these refs at this version, whatever the marking."""
        if not geometry_refs:
            return 0
        placeholders = ",".join("?" for _ in geometry_refs)
        removed = self._con.execute(
            f"DELETE FROM geometries WHERE version = ? AND geometry_ref IN ({placeholders}) "
            "RETURNING geometry_ref",
            [version, *geometry_refs],
        ).fetchall()
        return len(removed)

    def _current_partition_version(self) -> int | None:
        row = self._con.execute("SELECT MAX(version) FROM geometries").fetchone()
        return None if row is None or row[0] is None else int(row[0])

    #: Shared by every geometry read below — `ST_AsWKB(geometry)` is `NULL`
    #: for a point row (whose `geometry` column is itself `NULL`), so
    #: `_row_to_geometry` below never has to branch on `kind` to know
    #: whether to read it.
    _GEOMETRY_SELECT_COLUMNS = (
        "geometry_ref, version, kind, lon, lat, source_crs, source_x, source_y, "
        "ST_AsWKB(geometry), handling_classification, handling_code, owning_unit, originator"
    )

    @staticmethod
    def _row_to_geometry(row: tuple[object, ...]) -> GeometryRecord:
        # `row` is `tuple[object, ...]` because DuckDB's own driver returns an untyped tuple —
        # these `cast`s assert what `_GEOMETRY_SELECT_COLUMNS`' own column order guarantees at
        # runtime, matching each field's real DuckDB column type; they change no behaviour, only
        # what mypy can see.
        return GeometryRecord(
            geometry_ref=cast(str, row[0]),
            version=cast(int, row[1]),
            kind=GeometryKind(cast(str, row[2])),
            lon=cast("float | None", row[3]),
            lat=cast("float | None", row[4]),
            source_crs=cast("str | None", row[5]),
            source_x=cast("float | None", row[6]),
            source_y=cast("float | None", row[7]),
            geometry_wkb=cast(bytes, row[8]) if row[8] is not None else None,
            handling=Handling(
                classification=cast(str, row[9]),
                handling_code=cast(str, row[10]),
                owning_unit=cast(str, row[11]),
                originator=cast(str, row[12]),
            ),
        )

    def _geometry_rows(
        self, geometry_refs: Sequence[str], principal: Principal, version: int | None
    ) -> list[GeometryRecord]:
        resolved_version = version if version is not None else self._current_partition_version()
        if resolved_version is None or not geometry_refs:
            return []
        placeholders = ",".join("?" for _ in geometry_refs)
        access_pred = self._access.predicate(principal)
        rows = self._con.execute(
            f"SELECT {self._GEOMETRY_SELECT_COLUMNS} FROM geometries "
            f"WHERE geometry_ref IN ({placeholders}) AND version = ? AND ({access_pred.where})",
            [*geometry_refs, resolved_version, *access_pred.params],
        ).fetchall()
        return [self._row_to_geometry(row) for row in rows]

    async def get_geometry(
        self, geometry_ref: str, principal: Principal, *, version: int | None = None
    ) -> GeometryRecord | None:
        rows = self._geometry_rows([geometry_ref], principal, version)
        return rows[0] if rows else None

    async def get_geometries(
        self, geometry_refs: Sequence[str], principal: Principal, *, version: int | None = None
    ) -> list[GeometryRecord]:
        return self._geometry_rows(list(geometry_refs), principal, version)

    async def list_boundaries(
        self, principal: Principal, *, version: int | None = None
    ) -> list[GeometryRecord]:
        """The "select an existing boundary" read path (Phase 5's known-gaps closure) — every
        `kind = polygon` row at the resolved partition version, access-
        filtered exactly like every other geometry read. `geometry_ref` is
        not known in advance the way `get_geometry`'s caller already has
        one, so this cannot reuse `_geometry_rows`'s `IN (...)` shape."""
        resolved_version = version if version is not None else self._current_partition_version()
        if resolved_version is None:
            return []
        access_pred = self._access.predicate(principal)
        rows = self._con.execute(
            f"SELECT {self._GEOMETRY_SELECT_COLUMNS} FROM geometries "
            f"WHERE kind = ? AND version = ? AND ({access_pred.where})",
            [GeometryKind.POLYGON.value, resolved_version, *access_pred.params],
        ).fetchall()
        return [self._row_to_geometry(row) for row in rows]
