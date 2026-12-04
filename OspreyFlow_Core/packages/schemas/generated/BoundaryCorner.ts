// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type Lat = number;
export type Lon = number;

/**
 * One corner of a boundary, WGS84, as the map's typed form takes it: latitude, longitude.
 */
export interface BoundaryCorner {
  lat: Lat;
  lon: Lon;
  [k: string]: unknown;
}
