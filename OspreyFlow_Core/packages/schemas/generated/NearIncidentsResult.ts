// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type State = "inferred";
export type ToleranceMinutes = number;
export type Incidents = number;
export type Total = number;
export type NodeId = string;
export type Incidents1 = number;
export type Days = number;
export type IncidentEventId = string;
export type IncidentAt = string;
export type ReadAt = string;
export type Lat = number;
export type Lon = number;
export type Matches = NearMatch[];
export type Subjects = NearSubject[];

/**
 * `state` is always `inferred`: near in time and place is a reason to look, not evidence (the
 * brief's section 4). `tolerance_minutes` is the one used, for the page to show (R33).
 * `incidents` counts the incidents the reader may see; `total` the subjects near at least one;
 * `subjects` is the page asked for, most incidents first, then most days, then by id.
 */
export interface NearIncidentsResult {
  state?: State;
  tolerance_minutes: ToleranceMinutes;
  incidents: Incidents;
  total: Total;
  subjects?: Subjects;
  [k: string]: unknown;
}
export interface NearSubject {
  node_id: NodeId;
  incidents: Incidents1;
  days: Days;
  matches?: Matches;
  [k: string]: unknown;
}
/**
 * One incident a subject was near, and the subject's read nearest in time to it (the earlier
 * read on a tie), with that read's position.
 */
export interface NearMatch {
  incident_event_id: IncidentEventId;
  incident_node_id: NodeId;
  incident_at: IncidentAt;
  read_at: ReadAt;
  lat: Lat;
  lon: Lon;
  [k: string]: unknown;
}
