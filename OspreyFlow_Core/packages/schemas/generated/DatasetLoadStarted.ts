// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type LoadId = string;
export type Status = "running";

/**
 * The start's answer: the load's identifier and that it is running, and nothing else (what it
 * runs is the report's, read as the reader may see it).
 */
export interface DatasetLoadStarted {
  load_id: LoadId;
  status?: Status;
}
