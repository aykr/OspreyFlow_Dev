// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type State = "inferred";
export type ToleranceMinutes = number;
export type NodeId = string;
export type Subjects = NodeId[];
export type Total = number;
export type FirstAt = string;
export type SecondAt = string;
export type Lat = number;
export type Lon = number;
export type Together = TogetherSighting[];

/**
 * `state` is always `inferred`. `total` counts every such pair the reader may see;
 * `together` is the page asked for, earliest first.
 */
export interface SeenTogetherResult {
  state?: State;
  tolerance_minutes: ToleranceMinutes;
  subjects: Subjects;
  total: Total;
  together?: Together;
  [k: string]: unknown;
}
/**
 * A read of each subject at the same place within the tolerance: the first subject's time,
 * the second's, and the place (the first subject's read position). No camera id is sent: the
 * page names the place by the case's place at that position (R37).
 */
export interface TogetherSighting {
  first_at: FirstAt;
  second_at: SecondAt;
  lat: Lat;
  lon: Lon;
  [k: string]: unknown;
}
