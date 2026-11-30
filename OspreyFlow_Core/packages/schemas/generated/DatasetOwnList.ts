// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type Id = string;
export type DatasetId = string;
export type Name = string;
export type KeyColumn = string;
export type CreatedBy = string;
export type CreatedAt = string;

/**
 * A reference list a dataset created without a *Make live* (IS2c2; X6), kept with the
 * dataset: one of its own lists from then on, for its imports and its Lookups as much as a list
 * its live domain model names.
 */
export interface DatasetOwnList {
  id: Id;
  dataset_id: DatasetId;
  name: Name;
  key_column: KeyColumn;
  created_by: CreatedBy;
  created_at: CreatedAt;
  [k: string]: unknown;
}
