// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type NodeId = string;
export type Incidents = number;
export type Days = number;
export type IncidentEventId = string;
export type IncidentAt = string;
export type ReadAt = string;
export type Lat = number;
export type Lon = number;
export type Matches = NearMatch[];

export interface NearSubject {
  node_id: NodeId;
  incidents: Incidents;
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
