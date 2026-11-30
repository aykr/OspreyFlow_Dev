// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type LoadId = string;
export type StartedBy = string;
export type StartedAt = string;
export type FinishedAt = string | null;
export type Status = "running" | "finished" | "did_not_finish";
export type StatusWords = string;
export type Ran = number;
export type Failed = number;
export type NotRun = number;

/**
 * One load in the dataset's list.
 */
export interface DatasetLoadSummary {
  load_id: LoadId;
  started_by: StartedBy;
  started_at: StartedAt;
  finished_at?: FinishedAt;
  status: Status;
  status_words: StatusWords;
  ran: Ran;
  failed: Failed;
  not_run: NotRun;
}
