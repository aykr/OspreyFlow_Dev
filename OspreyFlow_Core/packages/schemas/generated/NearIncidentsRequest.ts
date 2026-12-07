// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type InvestigationScope = string;
export type DatasetScopes = string[];
export type ValidFrom = string;
export type ValidTo = string | null;
export type NodeId = string;
export type NodeIds = NodeId[];
export type EdgeTypes = string[];
export type EdgeId = string;
export type EdgeIds = EdgeId[];
export type EventIds = string[];
export type WeekdayHours = WeekdayHour[] | null;
export type Weekday = number;
export type Hour = number;
export type Scopes = string[];
export type EdgeIds1 = EdgeId[];
/**
 * @minItems 3
 * @maxItems 500
 */
export type Boundary = [BoundaryCorner, BoundaryCorner, BoundaryCorner, ...BoundaryCorner[]];
export type Lat = number;
export type Lon = number;
export type ToleranceMinutes = number;
export type MinIncidents = number;
export type Offset = number;
export type Limit = number;

/**
 * Who was read inside `boundary` within `tolerance_minutes` of an incident.
 *
 * Each event `incidents` admits is one incident, at its `occurred_at`. Each event `sightings`
 * admits that has a position is one read, whose **source** end is the subject (a vehicle or a
 * person "present at" a camera). A subject is near an incident when one of its reads lies inside
 * the boundary or on its edge, and its time is within the tolerance of the incident's, before or
 * after, ends included. Both filters are applied as every analytics read's filter is, with the
 * reader's own access in the adapter's `WHERE`, so a read or an incident the reader may not see
 * is never matched. Both name one case.
 */
export interface NearIncidentsRequest {
  incidents: EventFilter;
  sightings: EventFilter;
  boundary: Boundary;
  tolerance_minutes?: ToleranceMinutes;
  min_incidents?: MinIncidents;
  offset?: Offset;
  limit?: Limit;
  [k: string]: unknown;
}
/**
 * Restricts the event population a method aggregates over. Every
 * field here is a predicate the adapter applies inside its own `WHERE`
 * clause before aggregation, never after (`03_CONDUIT_MIDDLEWARE.md`
 * §6) — `04_VAULT_BACKEND.md` §2 partitions the event tables by
 * `(investigation_scope, month)`, which is why scope is required rather
 * than optional.
 */
export interface EventFilter {
  investigation_scope: InvestigationScope;
  dataset_scopes?: DatasetScopes;
  window?: Interval | null;
  node_ids?: NodeIds;
  edge_types?: EdgeTypes;
  edge_ids?: EdgeIds;
  event_ids?: EventIds;
  value_filters?: ValueFilters;
  weekday_hours?: WeekdayHours;
  inherited?: InheritedEvents | null;
  [k: string]: unknown;
}
export interface Interval {
  valid_from: ValidFrom;
  valid_to?: ValidTo;
  [k: string]: unknown;
}
export interface ValueFilters {
  [k: string]: string[];
}
/**
 * One cell of the weekly view (ADR-130 decision 2): the weekday (0 = Monday) and the hour
 * (0-23), read in UTC, the numbering the `weekday_hour` histogram buckets by.
 */
export interface WeekdayHour {
  weekday: Weekday;
  hour: Hour;
  [k: string]: unknown;
}
/**
 * Events read from other cases beside the case's own (ADR-084 Amendment 2). Since L3.2 no
 * case reads another's (ADR-144 Amendment 1): the Conduit sets `EventFilter.inherited` to `None`
 * on every read and discards a caller's value. The shape is kept for the analytics port, which
 * still honours it: an event under one of `scopes` counts only if its link is one of
 * `edge_ids`, inside `window` when one is given, under the access filter as the case's own.
 */
export interface InheritedEvents {
  scopes?: Scopes;
  edge_ids?: EdgeIds1;
  window?: Interval | null;
  [k: string]: unknown;
}
/**
 * One corner of a boundary, WGS84, as the map's typed form takes it: latitude, longitude.
 */
export interface BoundaryCorner {
  lat: Lat;
  lon: Lon;
  [k: string]: unknown;
}
