// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type DatasetId = string;
export type Unit = string;
export type Role = string;
export type Works = ("load" | "cases" | "reports")[];
export type Roles = DatasetAccessRole[];

/**
 * Who can work on a dataset (R125; the prototype's "Access is by unit and role, never one
 * person at a time"): its owning unit, and each built-in role that opens it. Never a person, a
 * name or a count of people.
 */
export interface DatasetAccess {
  dataset_id: DatasetId;
  unit: Unit;
  roles: Roles;
}
/**
 * One built-in role that opens a dataset, and the work it does there, read from its own
 * rights.
 */
export interface DatasetAccessRole {
  role: Role;
  works: Works;
}
