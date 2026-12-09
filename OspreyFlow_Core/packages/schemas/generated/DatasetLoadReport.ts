// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type LoadId = string;
export type DatasetId = string;
export type StartedBy = string;
export type StartedAt = string;
export type FinishedAt = string | null;
export type OrderVersion = number;
export type OrderStored = boolean;
export type OrderWords = string;
export type Status = "running" | "finished" | "did_not_finish";
export type StatusWords = string;
export type Ran = number;
export type Failed = number;
export type NotRun = number;
export type SummaryWords = string;
export type WhereItStopped = string[];
export type PipelineId = string;
export type Label = string;
export type Version = number | null;
export type Outcome = "waiting" | "running" | "ran" | "failed" | "not_run" | "stopped_part_way";
export type OutcomeWords = string;
export type WaitedFor = string | null;
export type RunId = string;
export type Trigger = "manual" | "schedule" | "watch" | "release" | "source_refresh" | "external" | "dataset_load";
export type Slot = string | null;
export type StartedAt1 = string;
export type FinishedAt1 = string | null;
export type Outcome1 = "running" | "succeeded" | "failed" | "refused" | "blocked" | "skipped" | "missed";
export type RunAs = string;
export type Withheld = boolean;
export type RowsRead = number | null;
export type NodesCreated = number | null;
export type NodesReferenced = number | null;
export type EdgesCreated = number | null;
export type RowsRejected = number | null;
export type RowsHeld = number | null;
export type LoadId1 = string | null;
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
export type CountsWords = string | null;
export type Steps = DatasetLoadStepView[];
export type Name = string;
export type Items = number | null;
export type Links = number | null;
export type Withheld1 = boolean;

/**
 * One load's report (IS6b2; ADR-141 Amendment 4 item 8): what ran, what failed and where it
 * stopped, all of it pipelines the reader can see.
 */
export interface DatasetLoadReport {
  load_id: LoadId;
  dataset_id: DatasetId;
  started_by: StartedBy;
  started_at: StartedAt;
  finished_at?: FinishedAt;
  order_version: OrderVersion;
  order_stored: OrderStored;
  order_words: OrderWords;
  status: Status;
  status_words: StatusWords;
  ran: Ran;
  failed: Failed;
  not_run: NotRun;
  summary_words: SummaryWords;
  where_it_stopped: WhereItStopped;
  steps: Steps;
  seed?: DatasetLoadSeed | null;
}
/**
 * One step of a load as the reader reads it: the pipeline by its name in their own listing,
 * the version run, the outcome in words, and its run's counts as the ledger gives them to this
 * reader (`counts`, withheld where the run wrote at a marking they may not view).
 */
export interface DatasetLoadStepView {
  pipeline_id: PipelineId;
  label: Label;
  version: Version;
  outcome: Outcome;
  outcome_words: OutcomeWords;
  waited_for?: WaitedFor;
  counts?: ScheduleRunView | null;
  counts_words?: CountsWords;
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
  started_at: StartedAt1;
  finished_at?: FinishedAt1;
  outcome: Outcome1;
  run_as: RunAs;
  withheld?: Withheld;
  rows_read?: RowsRead;
  nodes_created?: NodesCreated;
  nodes_referenced?: NodesReferenced;
  edges_created?: EdgesCreated;
  rows_rejected?: RowsRejected;
  rows_held?: RowsHeld;
  load_id?: LoadId1;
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
/**
 * A load a demo seed wrote, not a person's pipelines (the owner's R208, B5 (a);
 * `spec/09_INGEST_STUDIO.md` section 1.2, "A demo seed's load"): the seed by its dataset's name,
 * and the distinct items and links it wrote in that run. **Withheld** (the review of 21e545aea,
 * S1; rules 3 and 7) for a reader who may not view every marking the seed wrote at, as a person's
 * load's counts are: `items` and `links` are then `None`, never 0.
 */
export interface DatasetLoadSeed {
  name: Name;
  items?: Items;
  links?: Links;
  withheld?: Withheld1;
}
