// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type Version = number;
export type State = "draft" | "live" | "previous";
export type Extensions = string[];
export type PrincipalId = string;
export type MadeLiveAt = string | null;
export type RevertedFrom = number | null;
export type Versions = ModelVersionSummary[];

/**
 * `GET /v1/datasets/{dataset_id}/model/versions` (IS2c1; X6): the versions made live, newest
 * first.
 */
export interface ModelVersions {
  versions?: Versions;
  [k: string]: unknown;
}
/**
 * One version of a dataset's domain model as its history lists it (IS2c1; ADR-152 decision
 * 11 row X6): a version made live, live now or previous, never a draft (the open one is
 * `GET …/model`'s; a discarded one leaves no trace).
 */
export interface ModelVersionSummary {
  version: Version;
  state: State;
  packs?: Packs;
  extensions?: Extensions;
  made_live_by?: PrincipalId | null;
  made_live_at?: MadeLiveAt;
  reverted_from?: RevertedFrom;
  [k: string]: unknown;
}
export interface Packs {
  [k: string]: number;
}
