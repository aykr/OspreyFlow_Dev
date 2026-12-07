// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type Period = "7d" | "30d" | "all";
export type Since = string | null;
export type Kind = "pipeline" | "merged" | "other" | "none";
export type Name = string | null;
export type Items = number;
export type LastLoaded = string | null;
export type Sources = ItemsFromSource[];
export type TotalItems = number;
export type Pipeline = string;
export type RunId = string;
export type Trigger = "manual" | "schedule" | "watch" | "release" | "source_refresh" | "external" | "dataset_load";
export type Slot = string | null;
export type StartedAt = string;
export type FinishedAt = string | null;
export type Outcome = "running" | "succeeded" | "failed" | "refused" | "blocked" | "skipped" | "missed";
export type RunAs = string;
export type Withheld = boolean;
export type RowsRead = number | null;
export type NodesCreated = number | null;
export type NodesReferenced = number | null;
export type EdgesCreated = number | null;
export type RowsRejected = number | null;
export type RowsHeld = number | null;
export type LoadId = string | null;
export type Failure = string | null;
export type File = string | null;
export type WallMs = number;
export type RowsRead1 = number;
export type RowsStaged = number | null;
export type ParquetBytes = number | null;
export type ObjectStoreBytes = number | null;
export type GraphWrites = number;
export type LinksMerged = number | null;
export type RowsWithdrawn = number | null;
export type Runs = ProvenanceRun[];

/**
 * `GET /v1/datasets/{id}/provenance`.
 */
export interface DatasetProvenance {
  period: Period;
  since?: Since;
  sources: Sources;
  total_items: TotalItems;
  runs: Runs;
}
/**
 * One row of *Where the items come from*. `kind`: a pipeline the reader may see (`name` its
 * name), what was merged from analysts' cases, other loads (a pipeline the reader's listing does
 * not hold, a gazetteer, a site's grid: never named), or what no load wrote (drawn or typed).
 * `last_loaded`: a pipeline's latest finished run, else none.
 */
export interface ItemsFromSource {
  kind: Kind;
  name?: Name;
  items: Items;
  last_loaded?: LastLoaded;
}
/**
 * A run of the period: its pipeline's name, and the run as the run ledger shows it to the
 * reader (counts withheld where they may not view its source).
 */
export interface ProvenanceRun {
  pipeline: Pipeline;
  run: ScheduleRunView;
}
/**
 * One row of the run ledger as the Admin area shows it (ADR-110 decisions 6 and 8). Where the
 * reader may not view the source, `withheld` is set and the counts and the failure's words are
 * left out: a count of what a load wrote is a read (rule 3).
 */
export interface ScheduleRunView {
  run_id: RunId;
  trigger: Trigger;
  slot?: Slot;
  started_at: StartedAt;
  finished_at?: FinishedAt;
  outcome: Outcome;
  run_as: RunAs;
  withheld?: Withheld;
  rows_read?: RowsRead;
  nodes_created?: NodesCreated;
  nodes_referenced?: NodesReferenced;
  edges_created?: EdgesCreated;
  rows_rejected?: RowsRejected;
  rows_held?: RowsHeld;
  load_id?: LoadId;
  failure?: Failure;
  file?: File;
  metering?: RunMetering | null;
  links_merged?: LinksMerged;
  rows_withdrawn?: RowsWithdrawn;
  [k: string]: unknown;
}
/**
 * What a run cost (ADR-110 Amendment 6 point 9, ADR-141 decision 2;
 * `services/ingest/metering.py` has how each is counted). `None` is *not measured*, never 0:
 * rows staged and bytes written to Parquet are a staged run's (ADR-140 Amendment 12), `None` for
 * any other. Counts of the run's own rows and writes: a route withholds them as it withholds
 * every count (rule 3).
 */
export interface RunMetering {
  wall_ms: WallMs;
  rows_read: RowsRead1;
  rows_staged?: RowsStaged;
  parquet_bytes?: ParquetBytes;
  object_store_bytes?: ObjectStoreBytes;
  graph_writes: GraphWrites;
  [k: string]: unknown;
}
