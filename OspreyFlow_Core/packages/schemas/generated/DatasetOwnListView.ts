// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type Id = string;
export type Name = string;
export type KeyColumn = string | null;
export type Version = number | null;

/**
 * `GET /v1/datasets/{dataset_id}/reference-lists` (IS2c2): one of the dataset's own lists,
 * created without a Make live or named by its live domain model, with the highest version of
 * its rows kept, `None` before its first rows.
 */
export interface DatasetOwnListView {
  id: Id;
  name: Name;
  key_column?: KeyColumn;
  version?: Version;
  [k: string]: unknown;
}
