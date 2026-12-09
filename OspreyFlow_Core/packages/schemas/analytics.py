"""`AnalyticsPort` request and response shapes — `spec/00_ARCHITECTURE.md` §2.2,
`spec/01_DOMAIN_MODEL.md` §3 and the new §9 it gained alongside this module.

Columnar aggregation over event-shaped data. `EventRecord` is the row the
staging pipeline writes to Parquet (`01_DOMAIN_MODEL.md` §3: "the analytics
store holds the event rows") — one per call, message, transaction or
sighting, summarised in the graph as a single weighted edge. Every read
method takes an `EventFilter` the adapter injects into its `WHERE` clause
before aggregating; there is no `raw_sql` escape hatch, deliberately
(`00_ARCHITECTURE.md` §2.2) — an arbitrary SQL string cannot be
access-filtered, the same reason `GraphPort` never accepts free-form
Gremlin (ADR-003).

TypeScript types are generated from these (`generate_ts.py`); a drift
between the two fails the build (`tools/schemas_check.py`).
"""

from __future__ import annotations

from collections.abc import Callable, Iterable
from datetime import datetime
from enum import StrEnum
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from schemas.domain import EdgeId, Handling, Interval, NodeId

# --- The event record (01_DOMAIN_MODEL.md §3) ---------------------------


class EventRecord(BaseModel):
    """One row in the analytics store. `edge_id` ties it back to the
    summarised graph edge it is one occurrence of; `handling` is carried
    per row (not looked up via `edge_id`) so a filtered query never has to
    join back to the graph store to know what it may not show."""

    event_id: str
    edge_id: EdgeId
    edge_type: str
    source_id: NodeId
    target_id: NodeId
    occurred_at: datetime
    duration_s: float | None = None
    cell_site: str | None = None
    lat: float | None = Field(default=None, ge=-90, le=90)
    lon: float | None = Field(default=None, ge=-180, le=180)
    direction: str | None = None
    properties: dict[str, Any] = Field(default_factory=dict)
    investigation_scope: str
    handling: Handling
    #: ADR-010 Amendment 3 decision 1: each end node's handling, carried per row for the same
    #: reason as `handling` (the link's), so no read joins back to the graph store. `None` is not
    #: known, and an event with an end not known is read by no one, the most cleared reader
    #: included (decision 3). A writer sets both to the end nodes' handlings as the graph store
    #: holds them (decision 5); a node's later re-mark reaches them through
    #: `AnalyticsPort.set_end_handling`, in the background (decision 7).
    source_handling: Handling | None = None
    target_handling: Handling | None = None
    #: The Studio load that wrote this event (ADR-127 decision 6), so a reverted load's events can
    #: be removed (`AnalyticsPort.retract_load`). `None` for an event from another writer: a seeder,
    #: a manual edit, or one written before the column existed.
    load_id: str | None = None

    @model_validator(mode="after")
    def _lat_lon_travel_together(self) -> EventRecord:
        if (self.lat is None) != (self.lon is None):
            raise ValueError("lat and lon must be both present or both null")
        return self


def with_end_handlings(
    events: Iterable[EventRecord], handling_of: Callable[[str], Handling | None]
) -> list[EventRecord]:
    """The events with each end's handling set from `handling_of(node_id)` (ADR-010 Amendment 3
    decision 5): for a writer that knows the nodes it wrote, as the graph store holds them. An end
    `handling_of` answers `None` for is not known, so its event is read by no one (decision 3)."""
    return [
        e.model_copy(
            update={
                "source_handling": handling_of(e.source_id),
                "target_handling": handling_of(e.target_id),
            }
        )
        for e in events
    ]


class EndHandlingPass(BaseModel):
    """One pass of the Conduit's loop over the analytics store (ADR-010 Amendment 3 decision 7): the
    nodes whose requests were applied, the nodes some of whose events were reconciled to their
    recorded marking, and each node that failed with the kind of its failure (an exception's class
    name, never a value). A failed node's request is kept, so its events stay read by no one, and
    the next pass tries it again."""

    applied: list[str] = Field(default_factory=list)
    reconciled: list[str] = Field(default_factory=list)
    failed: dict[str, str] = Field(default_factory=dict)


# --- The geometry reference partition (03_CONDUIT_MIDDLEWARE.md §5.1) ---


class GeometryKind(StrEnum):
    """A known-gaps closure: `GeometryRecord` was
    point-only through Phase 2/5 Checkpoint 3c. `POLYGON` is the boundary/jurisdiction shape a
    `Location` with no single point (a ward, an administrative area — see
    `packages/ontology/default.yaml`'s own "a jurisdiction... must be able
    to carry none at all" allowance for `geometry_ref`) can now carry."""

    POINT = "point"
    POLYGON = "polygon"


class GeometryRecord(BaseModel):
    """One row in the analytics store's geometry reference partition —
    `03_CONDUIT_MIDDLEWARE.md` §5.1: "the geometry column lives in the
    analytics store where spatial predicates are cheap, and the graph
    holds the Location node with a reference to it." `geometry_ref` is
    that reference's value: for a `POINT` row, produced by the
    `geometry_ref`/`grid_ref` Knowledge Adapters (`01_DOMAIN_MODEL.md`
    §7.1) as a deterministic hash of `(source_crs, source_x, source_y)` —
    the same source coordinate always yields the same ref, so a recipe
    re-run never mints a second row for the same point.

    Never written on a graph `Location` node directly — putting geometry
    on the graph node would make spatial filtering a traversal, the wrong
    shape of query. A `Location.geometry_ref` property (a plain string)
    points at exactly one row here; the row itself carries the reprojected
    WGS84 point and the retained original, the same `value_raw` discipline
    every other Knowledge Adapter follows.

    No `investigation_scope` here, unlike `EventRecord`: reference/gazetteer
    data is versioned as a whole rather than scoped per investigation
    (`03_CONDUIT_MIDDLEWARE.md` §5.1's "reference partition") — a gazetteer
    refresh loads a new `version` of the *whole* partition rather than
    merging into the previous one, and every prior version's rows are
    retained (never overwritten) so an investigation can still resolve
    against the gazetteer version that was in force when a place name was
    matched. `AnalyticsPort.get_geometry`/`get_geometries` default to the
    partition's current version (the highest `version` present) and accept
    an explicit older one to pin a historical read.

    `handling` **is** carried per row, unlike the note this docstring used
    to make — this partition now has a real,
    access-controlled read path, and geometry is not uniformly public
    reference data: a site's own control-point/grid geometry (the HMP
    case) is exactly as sensitive as the `Location` entities it backs, so
    it needs the same per-row handling discipline `EventRecord` already
    has, checked by the same `AccessFilter` (`01_DOMAIN_MODEL.md` §2.2).

    **`kind` discriminates `POINT` from `POLYGON` (Phase 5's known-gaps closure).** A `POINT`
    row carries `lon`/`lat` (and, optionally, the retained original
    `source_crs`/`source_x`/`source_y`) and no `geometry_wkb`. A `POLYGON`
    row — a boundary with no single point — carries `geometry_wkb` (WKB
    bytes; the DuckDB adapter stores/reads these via its `spatial`
    extension's `ST_GeomFromWKB`/`ST_AsWKB`) and no `lon`/`lat`. The two
    shapes are mutually exclusive, enforced below, rather than a `POLYGON`
    row carrying a meaningless centroid or a `POINT` row carrying an unused
    WKB column."""

    #: **`geometry_wkb` is base64 on the wire — round 13cf.** Pydantic's default JSON encoding for
    #: `bytes` is UTF-8, which raises on real WKB (`invalid utf-8 sequence`), so no `POLYGON` row
    #: could ever cross HTTP. None had: nothing returned one until site cells became
    #: polygons (owner ruling R9), when `POST /v1/analytics/geometries` for a cell would 500.
    model_config = ConfigDict(ser_json_bytes="base64", val_json_bytes="base64")

    geometry_ref: str
    version: int = Field(ge=1)
    kind: GeometryKind = GeometryKind.POINT
    lon: float | None = Field(default=None, ge=-180, le=180)
    lat: float | None = Field(default=None, ge=-90, le=90)
    source_crs: str | None = None
    source_x: float | None = None
    source_y: float | None = None
    geometry_wkb: bytes | None = None
    handling: Handling

    @model_validator(mode="after")
    def _kind_and_payload_agree(self) -> GeometryRecord:
        if self.kind is GeometryKind.POINT:
            if self.lon is None or self.lat is None:
                raise ValueError("a point GeometryRecord requires both lon and lat")
            if self.geometry_wkb is not None:
                raise ValueError("a point GeometryRecord must not carry geometry_wkb")
        else:
            if self.geometry_wkb is None:
                raise ValueError("a polygon GeometryRecord requires geometry_wkb")
            if self.lon is not None or self.lat is not None:
                raise ValueError("a polygon GeometryRecord must not carry lon/lat")
        return self


# --- Shared scoping for every read method --------------------------------


class InheritedEvents(BaseModel):
    """Events read from other cases beside the case's own (ADR-084 Amendment 2). Since L3.2 no
    case reads another's (ADR-144 Amendment 1): the Conduit sets `EventFilter.inherited` to `None`
    on every read and discards a caller's value. The shape is kept for the analytics port, which
    still honours it: an event under one of `scopes` counts only if its link is one of
    `edge_ids`, inside `window` when one is given, under the access filter as the case's own."""

    scopes: list[str] = Field(default_factory=list)
    edge_ids: list[EdgeId] = Field(default_factory=list)
    #: ADR-128 decision 2: the window the other cases' events are read inside, both ends included.
    #: `None`: every one. Applies to those events only.
    window: Interval | None = None


#: The weekly view's cells: seven weekdays by twenty-four hours.
MAX_WEEKDAY_HOURS = 168


class WeekdayHour(BaseModel):
    """One cell of the weekly view (ADR-130 decision 2): the weekday (0 = Monday) and the hour
    (0-23), read in UTC, the numbering the `weekday_hour` histogram buckets by."""

    weekday: int = Field(ge=0, le=6)
    hour: int = Field(ge=0, le=23)


class EventFilter(BaseModel):
    """Restricts the event population a method aggregates over. Every
    field here is a predicate the adapter applies inside its own `WHERE`
    clause before aggregation, never after (`03_CONDUIT_MIDDLEWARE.md`
    §6) — `04_VAULT_BACKEND.md` §2 partitions the event tables by
    `(investigation_scope, month)`, which is why scope is required rather
    than optional."""

    investigation_scope: str
    #: WP-DS item 4 (ADR-140 Amendment 25, approved): a load carries no case, and its events are
    #: written under its dataset's scope. A case reads its own events and those of these scopes,
    #: the datasets it reads, under every other predicate here. Set by the Conduit from the case's
    #: own datasets, never taken from a request (rule 3). Empty reads the scope alone.
    dataset_scopes: list[str] = Field(default_factory=list)
    window: Interval | None = None
    node_ids: list[NodeId] = Field(default_factory=list)
    edge_types: list[str] = Field(default_factory=list)
    #: Only events on these links (ADR-089: the emails behind one link). Empty does not restrict.
    edge_ids: list[EdgeId] = Field(default_factory=list)
    #: Only these events, by `event_id` (ADR-089: the one email being extracted from). Empty does
    #: not restrict. A column of its own, not a `value_filters` entry: `value_filters` reads an
    #: unrecognised name as a key inside `properties`, where no event carries its own id.
    event_ids: list[str] = Field(default_factory=list)
    #: **Restrict by a field's value, not merely aggregate over it — round 13cdc.**
    #:
    #: `08_ACCEPTANCE_SCENARIOS.md` A7 filters reports "to one residential sub-unit and one item
    #: category". The sub-unit half is `node_ids`; the item-category half had nothing — that
    #: document's own "Known gap" section recorded it. `cross_filter`'s categorical dimensions
    #: *display* a field's distinct values; they never let a caller restrict to one.
    #:
    #: `{field: [value, ...]}`. Values within one field are **OR**-ed (an item category is one of
    #: these), fields are **AND**-ed (this sub-unit *and* this category) — the shape a filter bar
    #: with several facets actually has. Equality only: nothing fuzzy, no ranges, no negation,
    #: because A7 needs none of them and each is a separate decision about what an analyst is
    #: asserting when they click a facet.
    #:
    #: A field may be a top-level event column or a key inside the JSON `properties` blob; the
    #: adapter resolves which and validates the name as a safe identifier first, the same
    #: defence-in-depth `cross_filter`'s own dimensions already use. The predicate is compiled
    #: **into** the adapter's `WHERE` clause alongside the access filter, never applied after
    #: retrieval (`03_CONDUIT_MIDDLEWARE.md` §6, `CLAUDE.md` rule 2).
    value_filters: dict[str, list[str]] = Field(default_factory=dict)
    #: **A brush on the weekly view's cells (ADR-130 decision 2).** Only events whose weekday and
    #: hour (UTC, weekday 0 = Monday: the weekly histogram's own cells) are one of these count.
    #: `None` does not restrict; an empty list matches nothing, because "no cells chosen" is a
    #: deliberate selection of nothing, unlike an expanded facet with nothing ticked.
    #: A list is de-duplicated, keeping the order of first appearance, and holds at most the 168
    #: real cells (7 days x 24 hours): a longer one is refused, not thinned (ADR-130 Amendment 1).
    weekday_hours: list[WeekdayHour] | None = None
    #: Other cases' events (ADR-084 Amendment 2); always `None` from the Conduit since L3.2, which
    #: reads the case's own events only.
    inherited: InheritedEvents | None = None

    @field_validator("weekday_hours")
    @classmethod
    def _cells_are_distinct_and_at_most_168(
        cls, cells: list[WeekdayHour] | None
    ) -> list[WeekdayHour] | None:
        if cells is None:
            return None
        if len(cells) > MAX_WEEKDAY_HOURS:
            raise ValueError(
                f"weekday_hours holds at most {MAX_WEEKDAY_HOURS} cells (7 days x 24 hours); "
                f"got {len(cells)}"
            )
        distinct: dict[tuple[int, int], WeekdayHour] = {}
        for cell in cells:
            distinct.setdefault((cell.weekday, cell.hour), cell)
        return list(distinct.values())


class HistogramBucketing(StrEnum):
    """`02_GLASS_FRONTEND.md` §3.4: the timeline's two temporal modes.
    `CATEGORICAL` is what lets `cross_filter` bucket a dimension that
    isn't time at all — an item type or a cell identifier."""

    FIXED_INTERVAL = "fixed_interval"
    WEEKDAY_HOUR = "weekday_hour"
    CATEGORICAL = "categorical"


class HistogramRequest(BaseModel):
    filter: EventFilter
    bucketing: HistogramBucketing = HistogramBucketing.FIXED_INTERVAL
    interval_seconds: int | None = Field(default=None, gt=0)
    field: str | None = None  # the `EventRecord`/`properties` field to bucket by; CATEGORICAL only

    @model_validator(mode="after")
    def _bucketing_needs_its_own_parameter(self) -> HistogramRequest:
        if self.bucketing is HistogramBucketing.FIXED_INTERVAL and self.interval_seconds is None:
            raise ValueError("interval_seconds is required for fixed_interval bucketing")
        if self.bucketing is HistogramBucketing.CATEGORICAL and self.field is None:
            raise ValueError("field is required for categorical bucketing")
        return self


class HistogramBucket(BaseModel):
    """Exactly one label shape is populated, matching the request's
    `bucketing`: `start`/`end` for `fixed_interval`, `weekday`/`hour` for
    `weekday_hour`, `label` for `categorical`."""

    start: datetime | None = None
    end: datetime | None = None
    weekday: int | None = Field(default=None, ge=0, le=6)  # 0 = Monday
    hour: int | None = Field(default=None, ge=0, le=23)
    label: str | None = None
    count: int = Field(ge=0)


class Histogram(BaseModel):
    bucketing: HistogramBucketing
    buckets: list[HistogramBucket]
    total: int = Field(ge=0)


class GeoBinRequest(BaseModel):
    """`precision` sets the bin size — higher is finer, each step halving
    the latitude span a bin covers (not a geohash: no base-32 cell-id
    encoding, and bins are equal-*area* via a sinusoidal projection, not
    equal-degree — see `adapters/analytics_duckdb`). Binning happens here,
    server-side, so a heat map never ships a million raw points to the
    Glass (`00_ARCHITECTURE.md` §1.1)."""

    filter: EventFilter
    precision: int = Field(ge=1, le=12)


class GeoBin(BaseModel):
    cell_id: str
    centroid_lon: float = Field(ge=-180, le=180)
    centroid_lat: float = Field(ge=-90, le=90)
    count: int = Field(ge=0)


class SightingRequest(BaseModel):
    """B18's own backend dependency, found genuinely missing while building it, not assumed to
    exist — `AnalyticsPort` had `histogram`/`geo_bins`/`cross_filter`, all aggregate-shaped, and no
    method returning ordered, timestamped, per-entity points at all. `filter.node_ids` names the
    one entity; `filter.window` is the brush window `02_GLASS_FRONTEND.md` §3.5's own "Snail trail"
    row scopes the track to. Raw points, not server-side binned like `geo_bins` — deliberately: a
    snail trail is one entity's own sighting history inside an already-brushed window, not a
    corpus-wide density query, so the "never ship a million points" concern `geo_bins`'s own
    docstring names does not apply at this scale."""

    filter: EventFilter


class Sighting(BaseModel):
    occurred_at: datetime
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)


class GeocodeRequest(BaseModel):
    """**A1's "incidents geocode into cells" — owner rulings R9 and R10, round 13cf.**

    Which of `cells`' polygons covers each event's own point, for the events `filter` admits. The
    answer is *recorded*, not only returned: each event covered by a polygon gets
    `properties[property] = cells[geometry_ref]`. That is R10's event half; the graph edge half
    is the caller's, since this port does not write the graph. An event whose `property` holds one
    of `cells`' values and is no longer covered has it removed, so a redraw that moves an incident
    out of a cell does not leave a stale claim. Events with no point are never touched.

    Covering, not strict containment: a point on the edge two cells share is covered by both, and
    the lexicographically smallest `geometry_ref` wins, so the answer is deterministic rather than
    arbitrary. Only `POLYGON` rows at the resolved partition `version` are used.

    Access, as for every read here: an event the principal cannot see is neither geocoded nor
    returned, and a polygon they cannot see covers nothing. An event above the drawing analyst's
    clearance therefore stays ungeocoded until a cleared analyst redraws. That is stated in 08's
    A1 note rather than hidden.

    `at_least` (ADR-010 Amendment 2) names a classification: only an event marked at or above it
    is geocoded, asked in the adapter's own query. An event below it is not returned, written or
    cleared. A site grid asks for its cells' marking, since the value written on an event is read
    at the event's marking. One the scheme does not define is refused; `None` asks nothing."""

    filter: EventFilter
    cells: dict[str, str] = Field(min_length=1)
    property: str = "site_cell"
    version: int | None = Field(default=None, ge=1)
    at_least: str | None = None


class GeocodedEvent(BaseModel):
    """One event the request covered, with what its `property` held before this call.
    `previous_value == value` means the call changed nothing for that event, which is how a caller
    keeps a redraw idempotent."""

    event_id: str
    edge_id: EdgeId
    edge_type: str
    source_id: NodeId
    target_id: NodeId
    occurred_at: datetime
    geometry_ref: str
    value: str
    previous_value: str | None = None
    #: The event's own handling. Anything a caller derives from this answer (R10's edge from the
    #: incident's subject to the cell) is at least as restricted as the incident it came from.
    handling: Handling


class FirstSeenRequest(BaseModel):
    """When each node and each link first appears under a filter (ADR-087): the earliest event
    *within* `filter.window` (not the earliest ever), per node id at either end and per edge id.
    The timeline's playback lights things up in this order."""

    filter: EventFilter


class FirstSeenResult(BaseModel):
    nodes: dict[NodeId, datetime] = Field(default_factory=dict)
    edges: dict[EdgeId, datetime] = Field(default_factory=dict)


class EventListRequest(BaseModel):
    """A page of the events a filter describes, newest first (ADR-089): the emails behind one
    link, read fifty at a time with the total said so the list can page."""

    filter: EventFilter
    offset: int = Field(default=0, ge=0)
    limit: int = Field(default=50, ge=1, le=200)


class WithheldRequest(BaseModel):
    """FS6 (R99: "withheld figures are said, never shown as zero"; the draft ADR-152 Amendment 7,
    decision 5): whether any event the filter names is one the reader may not see. The answer is a
    yes or no, never how many (ADR-134 decision 4's accepted trace)."""

    filter: EventFilter


class EventListResult(BaseModel):
    total: int = Field(ge=0)
    events: list[EventRecord] = Field(default_factory=list)


class BaselineRequest(BaseModel):
    """Compares a comparison window against a baseline window over the
    same filter and bucketing. The HMP finding — four cells at ~52% of
    incidents — is a baseline comparison, not a raw count."""

    filter: EventFilter
    baseline_window: Interval
    comparison_window: Interval
    bucketing: HistogramBucketing = HistogramBucketing.FIXED_INTERVAL
    interval_seconds: int | None = Field(default=None, gt=0)
    field: str | None = None


class BaselineResult(BaseModel):
    baseline_count: int = Field(ge=0)
    comparison_count: int = Field(ge=0)
    baseline_rate_per_bucket: float = Field(ge=0)
    comparison_rate_per_bucket: float = Field(ge=0)
    ratio: float | None = None  # null when baseline_count is 0 — never divide to guess


class CrossFilterDimension(BaseModel):
    """One entry in a `CrossFilterRequest` — a named histogram computed
    against the same filter, so the timeline, the map and the histogram
    panel restrict in lockstep (`08_ACCEPTANCE_SCENARIOS.md` A3)."""

    name: str
    bucketing: HistogramBucketing
    interval_seconds: int | None = Field(default=None, gt=0)
    field: str | None = None

    @model_validator(mode="after")
    def _bucketing_needs_its_own_parameter(self) -> CrossFilterDimension:
        if self.bucketing is HistogramBucketing.FIXED_INTERVAL and self.interval_seconds is None:
            raise ValueError("interval_seconds is required for fixed_interval bucketing")
        if self.bucketing is HistogramBucketing.CATEGORICAL and self.field is None:
            raise ValueError("field is required for categorical bucketing")
        return self


class CrossFilterRequest(BaseModel):
    filter: EventFilter
    dimensions: list[CrossFilterDimension] = Field(min_length=1)


# --- Who was near, and seen together (0.7.5 piece 6; the owner's rulings R30 and R33) -----------
#
# The Conduit's matching of reads to incidents, so the page never filters (the owner's ruling of
# 27 November 2026). The "convoy" family of `MotifType` (`schemas/compute.py`) names the pattern
# over a graph `Subgraph`; this is the same idea over the analytics store's events, where the
# reads and the incidents are, read through the same event filter as every other analytics read.

#: R33: the person sets the tolerance, 15 minutes unless they choose another.
DEFAULT_TOLERANCE_MINUTES = 15
#: A minute to a day. A tolerance past a day is no longer "near in time".
MAX_TOLERANCE_MINUTES = 24 * 60
#: The most corners a boundary may have: a drawn shape, or the typed form's lines.
MAX_BOUNDARY_CORNERS = 500


class BoundaryCorner(BaseModel):
    """One corner of a boundary, WGS84, as the map's typed form takes it: latitude, longitude."""

    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)


def _tolerance() -> Any:
    return Field(default=DEFAULT_TOLERANCE_MINUTES, ge=1, le=MAX_TOLERANCE_MINUTES)


class NearIncidentsRequest(BaseModel):
    """Who was read inside `boundary` within `tolerance_minutes` of an incident.

    Each event `incidents` admits is one incident, at its `occurred_at`. Each event `sightings`
    admits that has a position is one read, whose **source** end is the subject (a vehicle or a
    person "present at" a camera). A subject is near an incident when one of its reads lies inside
    the boundary or on its edge, and its time is within the tolerance of the incident's, before or
    after, ends included. Both filters are applied as every analytics read's filter is, with the
    reader's own access in the adapter's `WHERE`, so a read or an incident the reader may not see
    is never matched. Both name one case."""

    incidents: EventFilter
    sightings: EventFilter
    boundary: list[BoundaryCorner] = Field(min_length=3, max_length=MAX_BOUNDARY_CORNERS)
    tolerance_minutes: int = _tolerance()
    #: Only subjects near at least this many incidents ("more than once" is 2), asked of the store
    #: so the page never filters (the owner's ruling of 27 November 2026). `total` counts these.
    min_incidents: int = Field(default=1, ge=1)
    offset: int = Field(default=0, ge=0)
    limit: int = Field(default=50, ge=1, le=200)

    @field_validator("boundary")
    @classmethod
    def _the_shape_drawn(cls, corners: list[BoundaryCorner]) -> list[BoundaryCorner]:
        """A closed boundary (the first corner again at the end) and a repeated corner (a double
        press) are each dropped: a corner repeated is no edge. Three different corners must remain,
        and the shape may not cross the 180th meridian, which a flat map of degrees cannot draw."""
        shape: list[BoundaryCorner] = []
        for corner in corners:
            if not shape or corner != shape[-1]:
                shape.append(corner)
        while len(shape) > 1 and shape[-1] == shape[0]:
            shape.pop()
        if len(shape) < 3:
            raise ValueError("a boundary needs at least three different corners")
        if max(c.lon for c in shape) - min(c.lon for c in shape) > 180:
            raise ValueError("a boundary may not cross the 180th meridian")
        return shape

    @model_validator(mode="after")
    def _one_case(self) -> NearIncidentsRequest:
        if self.incidents.investigation_scope != self.sightings.investigation_scope:
            raise ValueError("the incidents and the reads must be of one case")
        return self


class NearMatch(BaseModel):
    """One incident a subject was near, and the subject's read nearest in time to it (the earlier
    read on a tie), with that read's position."""

    incident_event_id: str
    #: The incident event's source end: the incident itself, in the demo's shape.
    incident_node_id: NodeId
    incident_at: datetime
    read_at: datetime
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)


class NearSubject(BaseModel):
    node_id: NodeId
    #: How many distinct incidents it was read near.
    incidents: int = Field(ge=1)
    #: On how many days those incidents fell, by each incident's UTC date.
    days: int = Field(ge=1)
    #: One per incident, in incident time order.
    matches: list[NearMatch] = Field(default_factory=list)


class NearIncidentsResult(BaseModel):
    """`state` is always `inferred`: near in time and place is a reason to look, not evidence (the
    brief's section 4). `tolerance_minutes` is the one used, for the page to show (R33).
    `incidents` counts the incidents the reader may see; `total` the subjects near at least one;
    `subjects` is the page asked for, most incidents first, then most days, then by id."""

    state: Literal["inferred"] = "inferred"
    tolerance_minutes: int
    incidents: int = Field(ge=0)
    total: int = Field(ge=0)
    subjects: list[NearSubject] = Field(default_factory=list)


class SeenTogetherRequest(BaseModel):
    """When the two `subjects` were read at the same place (the same target: the camera) within
    `tolerance_minutes` of each other. A subject's reads are the events `sightings` admits whose
    source end it is, with a position. `sightings.node_ids` must be empty: the subjects are named
    here, and only here."""

    sightings: EventFilter
    subjects: list[NodeId] = Field(min_length=2, max_length=2)
    tolerance_minutes: int = _tolerance()
    offset: int = Field(default=0, ge=0)
    limit: int = Field(default=50, ge=1, le=200)

    @model_validator(mode="after")
    def _two_subjects_named_once(self) -> SeenTogetherRequest:
        if self.subjects[0] == self.subjects[1]:
            raise ValueError("the two subjects must be different")
        if self.sightings.node_ids:
            raise ValueError(
                "the subjects are named in `subjects`; sightings.node_ids must be empty"
            )
        return self


class TogetherSighting(BaseModel):
    """A read of each subject at the same place within the tolerance: the first subject's time,
    the second's, and the place (the first subject's read position). No camera id is sent: the
    page names the place by the case's place at that position (R37)."""

    first_at: datetime
    second_at: datetime
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)


class SeenTogetherResult(BaseModel):
    """`state` is always `inferred`. `total` counts every such pair the reader may see;
    `together` is the page asked for, earliest first."""

    state: Literal["inferred"] = "inferred"
    tolerance_minutes: int
    subjects: list[NodeId]
    total: int = Field(ge=0)
    together: list[TogetherSighting] = Field(default_factory=list)


ProximityOption = Literal[
    "narrow_the_window",
    "draw_a_smaller_boundary",
    "choose_fewer_incidents",
    "choose_a_smaller_tolerance",
]


class ProximityLimitExceededBody(BaseModel):
    """The 409 a question past its bound answers (rule 2): what was past it, the bound, how many the
    reader may see, and what to do instead. Never a part answer."""

    error: Literal["limit_exceeded"] = "limit_exceeded"
    cap_kind: Literal["incidents", "sightings", "pairs"]
    cap: int
    would_be: int
    #: Only what would answer this refusal: it depends on the question and on what was past its
    #: bound (seen together has no boundary and no incidents).
    options: list[ProximityOption]


class ProximityNotAvailableBody(BaseModel):
    """The 501 who was near and seen together answer until security fix A1 lands (the owner's
    ruling R47, 3 December 2026): until an event carries its ends' marking, a read the reader may
    see would name an item they may not. The same for every request, so it tells nothing of the
    case or the body; the page says the reads are not available yet."""

    error: Literal["not_available_yet"] = "not_available_yet"


ALL_MODELS: tuple[type[BaseModel], ...] = (
    EventRecord,
    GeometryRecord,
    EventFilter,
    HistogramRequest,
    HistogramBucket,
    Histogram,
    GeoBinRequest,
    GeoBin,
    SightingRequest,
    Sighting,
    GeocodeRequest,
    GeocodedEvent,
    BaselineRequest,
    BaselineResult,
    CrossFilterDimension,
    CrossFilterRequest,
    FirstSeenRequest,
    FirstSeenResult,
    EventListRequest,
    EventListResult,
    BoundaryCorner,
    NearIncidentsRequest,
    NearMatch,
    NearSubject,
    NearIncidentsResult,
    SeenTogetherRequest,
    TogetherSighting,
    SeenTogetherResult,
    ProximityLimitExceededBody,
    ProximityNotAvailableBody,
)


# --- Trends (`06_DECISIONS.md` ADR-113 decisions 1 and 2) ---------------------------------------


class TrendInterval(StrEnum):
    WEEK = "week"
    MONTH = "month"


class TrendMeasure(StrEnum):
    COUNT = "count"
    SUM = "sum"


class TrendRequest(BaseModel):
    """A closed trend definition, counted as the reader: events per period, optionally split into
    series by a field, as a count or as the sum of a numeric property. No expression language."""

    filter: EventFilter
    interval: TrendInterval = TrendInterval.WEEK
    measure: TrendMeasure = TrendMeasure.COUNT
    #: The property summed; required for `sum`, refused for `count`.
    measure_field: str | None = None
    #: `edge_type`, another top-level field, or a property key; none for a single series.
    group_by: str | None = None
    #: Bounds past which the port refuses with `TrendLimitExceeded` rather than cut (rule 2).
    max_periods: int = Field(default=104, gt=0)
    max_series: int = Field(default=12, gt=0)

    @model_validator(mode="after")
    def _measure_needs_its_field(self) -> TrendRequest:
        if self.measure is TrendMeasure.SUM and not self.measure_field:
            raise ValueError("measure_field is required for a sum")
        if self.measure is TrendMeasure.COUNT and self.measure_field:
            raise ValueError("measure_field is only for a sum")
        return self


class TrendPoint(BaseModel):
    period_start: datetime
    #: The series this point belongs to; none when the trend has a single series.
    series: str | None = None
    value: float


class CountedHandling(BaseModel):
    """One distinct handling among the events a trend counted: what a reader of a frozen snapshot
    must be able to view (ADR-113 Amendment 1) — the restricted code and its units, not only the
    classification."""

    classification: str
    handling_code: str
    owning_unit: str
    originator: str


class TrendResult(BaseModel):
    interval: TrendInterval
    measure: TrendMeasure
    points: list[TrendPoint]
    #: The series present, ordered; empty for a single-series trend.
    series: list[str] = Field(default_factory=list)
    total: float
    #: Events counted.
    events: int = Field(ge=0)
    #: Events whose summed property was missing or not a number — counted, said, never guessed.
    unvalued: int = Field(default=0, ge=0)
    #: The distinct classifications among the events counted, so a snapshot can be marked at the
    #: highest of them (ADR-113 decision 4). Only what the reader could see.
    classifications: list[str] = Field(default_factory=list)
    #: Each distinct handling among the events counted, once. Only what the reader could see.
    handlings: list[CountedHandling] = Field(default_factory=list)


ALL_MODELS = (*ALL_MODELS, TrendRequest, TrendPoint, CountedHandling, TrendResult)


# --- Alert trends (`06_DECISIONS.md` ADR-134 decision 3) ------------------------------------------

AlertFactKind = Literal["typology", "hotlist", "monitor", "analyst", "drawn_watch"]
#: Who may count an alert, as the one queue decides it (`services/api/alerts.py` `queue_scope`): a
#: typology alert is its case's; a hotlist or monitor alert is its owner's, and its owner's team's
#: when it is shared with them.
#: `routed` (ADR-146 decision 8): a rule's alert routed to a named team, counted in its case for
#: the team's members alone (`team` holds the team's role id).
AlertFactAudience = Literal["case", "team", "owner", "routed"]
#: What an alert trend may split by or filter on: a closed list, never a property name.
AlertTrendField = Literal["rule", "typology", "severity", "outcome"]
ALERT_TREND_FIELDS: tuple[AlertTrendField, ...] = ("rule", "typology", "severity", "outcome")
#: The rule key that counts every hotlist together, and every monitor together (decision 2).
HOTLISTS_RULE, MONITORS_RULE = "hotlists", "monitors"


class AlertFact(BaseModel):
    """One alert as the analytics store keeps it for alert trends (ADR-134 decision 3): written by
    the Conduit whenever the alert is raised or changes, replacing what was kept for it before.

    `handlings` is every handling the alert rests on — each node, link and transaction it cites —
    as they were when it was raised. A reader counts the alert only if they may view all of them
    (rule 3, all or nothing, in the query). `None` means they are not known (an alert raised before
    this was kept): such an alert is counted for no one, never guessed. An empty list is an alert
    that cites nothing (a `notify` stub), counted for its audience alone."""

    alert_id: str = Field(min_length=1)
    #: ADR-146 Amendment 7 (the orchestrator's review, item 6, and the owner's ruling of 12 November
    #: 2026): an alert with citations is kept as one row per set of its citations, each its own
    #: `fact_id`, counted for the readers who may read exactly that set (its own `handlings` the
    #: alert's core and the set's; `hidden_from` each citation outside it), with the outcome those
    #: readers are shown. So a reader counts it once, as the queue shows it to them, or not at all.
    #: Left out, the alert's own id: an alert without citations is one row, as before.
    fact_id: str | None = None
    #: Each citation outside this row's set, as its handlings: the row is counted for no reader who
    #: may view every handling of any one of them (they are counted by another row).
    hidden_from: list[list[Handling]] = Field(default_factory=list)
    #: The case a typology alert belongs to; a hotlist or monitor alert may name none.
    investigation_scope: str | None = None
    kind: AlertFactKind
    #: `typology:<rule id>` for a typology alert, `hotlists` or `monitors` for the others.
    rule: str = Field(min_length=1)
    typology: str | None = None
    severity: Literal["high", "medium", "low"]
    #: `open`, `claimed`, one of the closing reasons (`true_positive` — a true match —,
    #: `false_positive`, `duplicate`, `no_further_action`, `referred`), or `closed` (taken back, no
    #: outcome).
    outcome: Literal[
        "open", "claimed", "true_positive", "false_positive", "duplicate", "no_further_action",
        "referred", "closed",
    ]  # fmt: skip
    raised_at: datetime
    owner_id: str
    audience: AlertFactAudience
    team: str | None = None
    dataset_id: str | None = None
    handlings: list[Handling] | None = None


class AlertTrendRequest(BaseModel):
    """Alerts raised per week or month, optionally split by one field and narrowed by up to five
    equalities — a closed definition, counted as the reader (ADR-134 decision 3)."""

    #: The case read: its typology alerts, and the hotlist and monitor alerts the reader may see.
    investigation_scope: str
    window: Interval
    interval: TrendInterval = TrendInterval.WEEK
    group_by: AlertTrendField | None = None
    filters: dict[AlertTrendField, list[str]] = Field(default_factory=dict)
    max_periods: int = Field(default=104, gt=0)
    max_series: int = Field(default=12, gt=0)

    @field_validator("filters")
    @classmethod
    def _at_most_five(cls, value: dict[str, list[str]]) -> dict[str, list[str]]:
        if sum(len(v) for v in value.values()) > 5:
            raise ValueError("an alert trend takes at most five equalities")
        return value


ALL_MODELS = (*ALL_MODELS, AlertFact, AlertTrendRequest)


class CaseEventHolder(BaseModel):
    investigation_id: str
    name: str | None = None


class CaseEvents(BaseModel):
    """Whether a case holds events this reader may count, and — when it holds none — which other
    cases the reader can open read one of its datasets and do (ADR-099 Amendment 9). Events stay
    with the case they were loaded into (decision 7); this only says where they are. A case the
    reader cannot open is never named, and an event they may not see makes no case a holder."""

    has_events: bool
    held_by: list[CaseEventHolder] = Field(default_factory=list)


ALL_MODELS = (*ALL_MODELS, CaseEventHolder, CaseEvents)


# --- Frequency and amount conditions (06_DECISIONS.md ADR-133 decision 1, stage (b)) ------------

#: The longest span a frequency condition counts within: a year and a day, as a typology's window.
FREQUENCY_SPAN_DAYS_MAX = 366
#: The most subjects one frequency read asks about; more is the caller's to refuse (rule 2).
FREQUENCY_NODES_MAX = 1000


class FrequencyRequest(BaseModel):
    """How often each of `filter.node_ids` took part in an event, for a rule's frequency or amount
    condition (ADR-133 decision 1): "3 or more times in 7 days", "a total of an amount over X in
    D days", "the first time ever".

    `filter.node_ids` are the subjects, at either end of an event; a caller passes only nodes it
    has read as `principal` (a rule's subjects are matched as its own author). `filter.window`
    bounds the events counted. Within it, for each subject, the most events — and the largest total
    of `amount_property` — in any span of `span_days` days ending at one of its events. The access
    step is in the query (rule 3): an event the principal may not see adds nothing to a count or a
    total, and cannot be a subject's first."""

    filter: EventFilter
    span_days: int = Field(ge=1, le=FREQUENCY_SPAN_DAYS_MAX)
    #: A declared numeric property of the counted link type, summed; `None` counts only.
    amount_property: str | None = None

    @field_validator("filter")
    @classmethod
    def _names_its_subjects(cls, value: EventFilter) -> EventFilter:
        if not value.node_ids:
            raise ValueError("a frequency is counted for named nodes; name at least one")
        if len(value.node_ids) > FREQUENCY_NODES_MAX:
            raise ValueError(
                f"a frequency is counted for at most {FREQUENCY_NODES_MAX:,} nodes at once"
            )
        return value


class NodeFrequency(BaseModel):
    """One subject's answer. `most_in_span` and `largest_total` are over the request's window;
    `first_at` is the subject's earliest visible event at all, up to the window's end (its start is
    not applied), so "the first time ever" is `first_at` falling inside the window."""

    most_in_span: int = Field(ge=0)
    largest_total: float | None = None
    first_at: datetime | None = None


class FrequencyResult(BaseModel):
    """Every subject asked about that has at least one visible event up to the window's end; a
    subject with none is absent."""

    nodes: dict[NodeId, NodeFrequency] = Field(default_factory=dict)


ALL_MODELS = (*ALL_MODELS, FrequencyRequest, NodeFrequency, FrequencyResult)


# --- An account against its own past (06_DECISIONS.md ADR-133 decision 2, stage (c)) ------------


class ActivityRequest(BaseModel):
    """Each of `filter.node_ids`' movements in `filter.window` (ends included) and in the
    `baseline_days` before it, and its last movement before the window — what the AML templates "a
    dormant account reactivated" and "a sudden rise in velocity" compare an account with. A subject
    is at either end of an event, an event to itself counted once. The access step is in the query
    (rule 3): an event the principal may not see is no movement, in either window or before."""

    filter: EventFilter
    baseline_days: int = Field(ge=1, le=FREQUENCY_SPAN_DAYS_MAX)
    #: A declared numeric property of the counted link type, summed; `None` counts only.
    amount_property: str | None = None

    @field_validator("filter")
    @classmethod
    def _names_its_subjects_and_a_window(cls, value: EventFilter) -> EventFilter:
        if not value.node_ids:
            raise ValueError("activity is read for named nodes; name at least one")
        if len(value.node_ids) > FREQUENCY_NODES_MAX:
            raise ValueError(f"activity is read for at most {FREQUENCY_NODES_MAX:,} nodes at once")
        window = value.window
        if window is None or window.valid_from is None or window.valid_to is None:
            raise ValueError("activity is read over a window with both ends")
        return value


class NodeActivity(BaseModel):
    """One subject's answer: counts and totals in the window and in the baseline before it; its
    first movement in the window; its last before the window, however long before."""

    recent_count: int = Field(ge=0)
    recent_total: float | None = None
    baseline_count: int = Field(ge=0)
    baseline_total: float | None = None
    first_in_window: datetime | None = None
    last_before_window: datetime | None = None


class ActivityResult(BaseModel):
    """Every subject with at least one visible movement up to the window's end; one with none is
    absent, not zero."""

    nodes: dict[NodeId, NodeActivity] = Field(default_factory=dict)


ALL_MODELS = (*ALL_MODELS, ActivityRequest, NodeActivity, ActivityResult)
