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
export type Property = string;
export type Version = number | null;
export type AtLeast = string | null;

/**
 * **A1's "incidents geocode into cells" — owner rulings R9 and R10, round 13cf.**
 *
 * Which of `cells`' polygons covers each event's own point, for the events `filter` admits. The
 * answer is *recorded*, not only returned: each event covered by a polygon gets
 * `properties[property] = cells[geometry_ref]`. That is R10's event half; the graph edge half
 * is the caller's, since this port does not write the graph. An event whose `property` holds one
 * of `cells`' values and is no longer covered has it removed, so a redraw that moves an incident
 * out of a cell does not leave a stale claim. Events with no point are never touched.
 *
 * Covering, not strict containment: a point on the edge two cells share is covered by both, and
 * the lexicographically smallest `geometry_ref` wins, so the answer is deterministic rather than
 * arbitrary. Only `POLYGON` rows at the resolved partition `version` are used.
 *
 * Access, as for every read here: an event the principal cannot see is neither geocoded nor
 * returned, and a polygon they cannot see covers nothing. An event above the drawing analyst's
 * clearance therefore stays ungeocoded until a cleared analyst redraws. That is stated in 08's
 * A1 note rather than hidden.
 *
 * `at_least` (ADR-010 Amendment 2) names a classification: only an event marked at or above it
 * is geocoded, asked in the adapter's own query. An event below it is not returned, written or
 * cleared. A site grid asks for its cells' marking, since the value written on an event is read
 * at the event's marking. One the scheme does not define is refused; `None` asks nothing.
 */
export interface GeocodeRequest {
  filter: EventFilter;
  cells: Cells;
  property?: Property;
  version?: Version;
  at_least?: AtLeast;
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
export interface Cells {
  [k: string]: string;
}
