// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type Id = string;
export type Name = string;
export type KeyColumn = string | null;
export type Version = number | null;
export type Rows = number | null;
export type ChangedAt = string | null;
export type UsedBy = string[] | null;

/**
 * `GET /v1/datasets/{dataset_id}/reference-lists` (IS2c2): one of the dataset's own lists,
 * created without a Make live or named by its live domain model, with the highest version of
 * its rows kept, `None` before its first rows. R125 (the prototype's Reference lists: Rows, Used
 * by, Changed): `rows` the rows of that version and `changed_at` when it was kept, both `None`
 * before its first rows (a list's rows carry no marking of their own and are read by whoever
 * reads the dataset, so the count is the reader's whole); `used_by` the labels of the dataset's
 * pipelines that look it up, as the recipe store lists them for the reader (its own `WHERE`),
 * and `None`, withheld, for a reader who may not read pipelines (no `edit_pipelines`).
 */
export interface DatasetOwnListView {
  id: Id;
  name: Name;
  key_column?: KeyColumn;
  version?: Version;
  rows?: Rows;
  changed_at?: ChangedAt;
  used_by?: UsedBy;
  [k: string]: unknown;
}
