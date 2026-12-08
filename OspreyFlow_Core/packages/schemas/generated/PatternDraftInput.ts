// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type Name = string;
export type DatasetId = string;
export type PatternId = string;
export type MaxMatches = number;
export type Severity = "low" | "medium" | "high";

/**
 * ADR-146 Amendment 9 decision 4 (R113, part 5): a rule over several items, drafted in the rule
 * editor from one of its writer's own saved patterns (the query builder's), on one of the case's
 * own datasets, chosen at the first save and never changed.
 */
export interface PatternDraftInput {
  name: Name;
  dataset_id: DatasetId;
  pattern_id: PatternId;
  max_matches?: MaxMatches;
  severity?: Severity;
  [k: string]: unknown;
}
