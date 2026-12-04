// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type Confirm = string;

/**
 * `POST /v1/admin/datasets/{dataset_id}/cases/{investigation_id}/delete`: the delete dry run's
 * `confirm` (the security batch's S8, AD3j). Anything else is refused as no dry run.
 */
export interface LayerDeleteInput {
  confirm?: Confirm;
}
