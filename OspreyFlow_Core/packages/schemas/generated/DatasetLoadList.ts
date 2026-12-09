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
export type Name = string;
export type Items = number | null;
export type Links = number | null;
export type Withheld = boolean;
export type Loads = DatasetLoadSummary[];
export type NextBefore = string | null;

/**
 * A page of the dataset's loads the reader may see, newest first. `next_before` is the cursor
 * of the next page, `None` when there is none: a page is never a bare slice (rule 2).
 */
export interface DatasetLoadList {
  loads: Loads;
  next_before?: NextBefore;
}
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
  seed?: DatasetLoadSeed | null;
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
  withheld?: Withheld;
}
