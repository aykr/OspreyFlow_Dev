// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type Name = string;
export type KeyColumn = string;

/**
 * `POST /v1/datasets/{dataset_id}/reference-lists` (IS2c2; ADR-152 decision 11 row X6): a
 * reference list of the dataset's own, created without a *Make live*: its name and the column
 * that identifies a row. Its rows come later, from one of the dataset's own files.
 */
export interface DatasetOwnListInput {
  name: Name;
  key_column: KeyColumn;
}
